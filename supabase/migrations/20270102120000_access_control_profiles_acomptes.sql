-- Contrôle d'accès : un compte ne peut plus se redonner un accès retiré,
-- s'attribuer le plan Pro, ni marquer comme payées les semaines d'un autre compte.
-- Aucune ligne métier n'est modifiée. À appliquer par Geo, après relecture.

-- ─── 1. Profil : plus de suppression de sa propre ligne ───────────────────────
-- La policy FOR ALL autorisait DELETE. La recréation contournait alors le
-- verrou des colonnes de droits, qui ne s'applique qu'à la mise à jour.

DROP POLICY IF EXISTS "Utilisateur gère son propre profil" ON public.profiles;

CREATE POLICY "Utilisateur met à jour son propre profil"
  ON public.profiles
  FOR UPDATE
  TO public
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- ─── 2. Profil : une insertion de sa propre ligne reste un compte owner neutre ─

CREATE OR REPLACE FUNCTION public.protect_profiles_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_protected_keys text[] := ARRAY[
    'plan',
    'export_pdf',
    'export_excel',
    'export_csv',
    'bilan_mois',
    'bilan_annee',
    'multi_patron',
    'historique_complet',
    'gps',
    'viewer_enabled'
  ];
  v_key text;
BEGIN
  -- Les fonctions SECURITY DEFINER et le service_role restent autorisés
  -- (invitations, admin_set_user_plan, révocation Edge).
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.is_admin := false;
    IF auth.uid() IS NOT NULL AND NEW.id = auth.uid() THEN
      -- Même si la ligne a été supprimée, la recréation ne rétablit ni le
      -- lien patron, ni le statut, ni le plan.
      NEW.role := 'owner';
      NEW.owner_id := NULL;
      NEW.patron_id := NULL;
      NEW.status := 'active';
      FOREACH v_key IN ARRAY v_protected_keys LOOP
        NEW.features := COALESCE(NEW.features, '{}'::jsonb) - v_key;
      END LOOP;
    ELSIF auth.uid() IS NOT NULL AND NEW.owner_id = auth.uid() THEN
      NEW.is_admin := false;
      IF NEW.role NOT IN ('patron', 'viewer') THEN
        RAISE EXCEPTION 'Rôle d''accès invalide';
      END IF;
      IF NEW.patron_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.patrons
        WHERE id = NEW.patron_id AND user_id = auth.uid()
      ) THEN
        RAISE EXCEPTION 'Patron non autorisé';
      END IF;
      FOREACH v_key IN ARRAY v_protected_keys LOOP
        NEW.features := COALESCE(NEW.features, '{}'::jsonb) - v_key;
      END LOOP;
    END IF;
    RETURN NEW;
  END IF;

  -- Mise à jour de son propre profil : colonnes de droits figées.
  IF auth.uid() IS NOT NULL AND NEW.id = auth.uid() THEN
    NEW.is_admin := OLD.is_admin;
    NEW.role := OLD.role;
    NEW.owner_id := OLD.owner_id;
    NEW.patron_id := OLD.patron_id;
    NEW.status := OLD.status;

    FOREACH v_key IN ARRAY v_protected_keys LOOP
      IF (NEW.features -> v_key) IS DISTINCT FROM (OLD.features -> v_key) THEN
        NEW.features := jsonb_set(
          COALESCE(NEW.features, '{}'::jsonb),
          ARRAY[v_key],
          COALESCE(OLD.features -> v_key, 'null'::jsonb),
          true
        );
        IF OLD.features -> v_key IS NULL THEN
          NEW.features := NEW.features - v_key;
        END IF;
      END IF;
    END LOOP;
    RETURN NEW;
  END IF;

  -- L'ouvrier peut révoquer / réactiver et régler l'accès agenda/dashboard
  -- du patron ou viewer lié, sans changer le rôle ni les droits admin.
  IF auth.uid() IS NOT NULL AND OLD.owner_id = auth.uid() THEN
    NEW.is_admin := OLD.is_admin;
    NEW.role := OLD.role;
    NEW.owner_id := OLD.owner_id;
    NEW.patron_id := OLD.patron_id;
    NEW.id := OLD.id;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profiles_privileged_columns() FROM PUBLIC, anon, authenticated;

-- ─── 3. Acompte : la fiche patron doit appartenir au compte ──────────────────

DROP POLICY IF EXISTS "acomptes_insert_own" ON public.acomptes;
CREATE POLICY "acomptes_insert_own"
  ON public.acomptes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND patron_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.patrons p
      WHERE p.id = patron_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "acomptes_update_own" ON public.acomptes;
CREATE POLICY "acomptes_update_own"
  ON public.acomptes
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND patron_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.patrons p
      WHERE p.id = patron_id AND p.user_id = auth.uid()
    )
  );

-- ─── 4. apply_acompte / unapply_acompte : semaines du même compte seulement ──
-- Reprend la fonction de 20270101180000 (année dans periode_index) et ajoute
-- le contrôle de propriété. Les deux migrations peuvent s'appliquer dans l'ordre.

CREATE OR REPLACE FUNCTION public.apply_acompte(p_acompte_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_id    uuid        := auth.uid();
  v_montant      numeric;
  v_patron_id    uuid;
  v_user_id      uuid;
  v_reste        numeric;
  v_besoin       numeric;
  v_dette        numeric;
  v_km           numeric;
  v_alloue       numeric;
  v_total_check  numeric;
  v_now          timestamptz := now();
  bilan_row      record;
  deleted_alloc  record;
  v_annee        int;
  v_semaine      int;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'apply_acompte: utilisateur non authentifié (auth.uid() IS NULL)';
  END IF;

  SELECT montant, patron_id, user_id
  INTO v_montant, v_patron_id, v_user_id
  FROM public.acomptes
  WHERE id = p_acompte_id
    AND user_id = v_caller_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'apply_acompte: acompte % non trouvé ou non autorisé pour user %',
      p_acompte_id, v_caller_id;
  END IF;

  IF v_patron_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.patrons
    WHERE id = v_patron_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'apply_acompte: patron non autorisé';
  END IF;

  IF v_montant IS NULL OR v_montant <= 0 THEN
    RAISE NOTICE 'apply_acompte: acompte % montant <= 0, skip', p_acompte_id;
    RETURN;
  END IF;

  UPDATE public.bilans_status_v2 b
  SET reste_a_percevoir = 0
  WHERE b.patron_id = v_patron_id
    AND b.user_id = v_user_id
    AND b.periode_type = 'semaine'
    AND COALESCE(b.paye, false) = true
    AND COALESCE(b.reste_a_percevoir, 0) > 0;

  FOR deleted_alloc IN
    DELETE FROM public.acompte_allocations aa
    WHERE aa.acompte_id = p_acompte_id
    RETURNING aa.bilan_id, aa.amount
  LOOP
    UPDATE public.bilans_status_v2 b
    SET
      acompte_consomme  = GREATEST(0, COALESCE(b.acompte_consomme, 0) - deleted_alloc.amount),
      reste_a_percevoir = GREATEST(0, COALESCE(b.reste_a_percevoir, 0) + deleted_alloc.amount),
      paye              = false,
      date_paiement     = NULL
    WHERE b.id = deleted_alloc.bilan_id
      AND b.user_id = v_user_id
      AND COALESCE(b.paye, false) = false;
  END LOOP;

  v_reste := v_montant;

  FOR bilan_row IN
    SELECT
      b.id,
      b.periode_index,
      COALESCE(b.ca_brut_periode, 0) AS ca_brut_periode,
      COALESCE(b.acompte_consomme, 0) AS acompte_consomme,
      COALESCE(b.reste_a_percevoir, 0) AS reste_a_percevoir
    FROM public.bilans_status_v2 b
    WHERE b.periode_type = 'semaine'
      AND b.patron_id = v_patron_id
      AND b.user_id = v_user_id
      AND COALESCE(b.paye, false) = false
    ORDER BY b.periode_index ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_reste <= 0;

    v_annee   := 2026 + FLOOR(bilan_row.periode_index / 100.0)::int;
    v_semaine := bilan_row.periode_index - (v_annee - 2026) * 100;

    SELECT COALESCE(SUM(fk.amount), 0)
    INTO v_km
    FROM public.frais_km fk
    JOIN public.missions m ON m.id = fk.mission_id
    WHERE fk.patron_id = v_patron_id
      AND fk.user_id = v_user_id
      AND m.user_id = v_user_id
      AND EXTRACT(WEEK FROM COALESCE(m.date_mission, m.date_iso::date)) = v_semaine
      AND EXTRACT(ISOYEAR FROM COALESCE(m.date_mission, m.date_iso::date)) = v_annee;

    v_dette := GREATEST(0, bilan_row.ca_brut_periode - bilan_row.acompte_consomme + COALESCE(v_km, 0));
    v_besoin := v_dette;
    CONTINUE WHEN v_besoin <= 0;

    v_alloue := LEAST(v_besoin, v_reste);

    IF v_alloue >= v_besoin THEN
      UPDATE public.bilans_status_v2
      SET
        acompte_consomme  = COALESCE(acompte_consomme, 0) + v_alloue,
        reste_a_percevoir = 0,
        paye              = true,
        date_paiement     = v_now
      WHERE id = bilan_row.id
        AND user_id = v_user_id;
    ELSE
      UPDATE public.bilans_status_v2
      SET
        acompte_consomme  = COALESCE(acompte_consomme, 0) + v_alloue,
        reste_a_percevoir = v_besoin - v_alloue,
        paye              = false,
        date_paiement     = NULL
      WHERE id = bilan_row.id
        AND user_id = v_user_id;
    END IF;

    INSERT INTO public.acompte_allocations
      (acompte_id, bilan_id, amount, patron_id, user_id, periode_type, periode_index, created_at)
    VALUES
      (p_acompte_id, bilan_row.id, v_alloue, v_patron_id, v_user_id, 'semaine', bilan_row.periode_index, v_now);

    v_reste := v_reste - v_alloue;
  END LOOP;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_total_check
  FROM public.acompte_allocations
  WHERE acompte_id = p_acompte_id;

  IF v_total_check > v_montant THEN
    RAISE EXCEPTION 'apply_acompte: allocation % exceeds montant % for acompte %',
      v_total_check, v_montant, p_acompte_id;
  END IF;

  RAISE NOTICE 'apply_acompte done: acompte %, montant %, alloue %, reste %',
    p_acompte_id, v_montant, v_total_check, GREATEST(0, v_montant - v_total_check);
END;
$function$;

CREATE OR REPLACE FUNCTION public.unapply_acompte(p_acompte_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_id uuid := auth.uid();
  v_montant numeric;
  v_patron_id uuid;
  v_user_id uuid;
  deleted_alloc record;
  v_total_annule numeric := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'unapply_acompte: utilisateur non authentifié (auth.uid() IS NULL)';
  END IF;

  SELECT montant, patron_id, user_id
  INTO v_montant, v_patron_id, v_user_id
  FROM public.acomptes
  WHERE id = p_acompte_id
    AND user_id = v_caller_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'unapply_acompte: acompte % non trouvé ou non autorisé pour user %',
      p_acompte_id, v_caller_id;
  END IF;

  IF v_patron_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.patrons
    WHERE id = v_patron_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'unapply_acompte: patron non autorisé';
  END IF;

  FOR deleted_alloc IN
    DELETE FROM public.acompte_allocations aa
    WHERE aa.acompte_id = p_acompte_id
    RETURNING aa.bilan_id, aa.amount
  LOOP
    UPDATE public.bilans_status_v2 b
    SET
      acompte_consomme = GREATEST(0, COALESCE(b.acompte_consomme, 0) - deleted_alloc.amount),
      reste_a_percevoir = CASE
        WHEN COALESCE(b.acompte_consomme, 0) - deleted_alloc.amount >= COALESCE(b.ca_brut_periode, 0)
          THEN COALESCE(b.reste_a_percevoir, 0)
        ELSE GREATEST(0, COALESCE(b.reste_a_percevoir, 0) + deleted_alloc.amount)
      END,
      paye = CASE
        WHEN COALESCE(b.acompte_consomme, 0) - deleted_alloc.amount >= COALESCE(b.ca_brut_periode, 0)
          THEN true
        ELSE false
      END,
      date_paiement = CASE
        WHEN COALESCE(b.acompte_consomme, 0) - deleted_alloc.amount >= COALESCE(b.ca_brut_periode, 0)
          THEN b.date_paiement
        ELSE NULL
      END
    WHERE b.id = deleted_alloc.bilan_id
      AND b.user_id = v_user_id;

    v_total_annule := v_total_annule + deleted_alloc.amount;
  END LOOP;

  RAISE NOTICE 'unapply_acompte done: acompte %, montant_annule %',
    p_acompte_id, v_total_annule;
END;
$function$;
