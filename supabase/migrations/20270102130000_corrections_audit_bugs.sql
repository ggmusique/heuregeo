-- Corrections de l'audit du 1er janvier 2027.
-- À appliquer après 20270102120000. Ne pas appliquer en production sans relecture.
-- Le nom de fichier est postérieur à 20270102120000 pour qu'une base neuve
-- ne réécrase pas apply_acompte avec l'ancienne version du rollback.

-- ─── 1. Invitations : refus et annulation autorisés ──────────────────────────

ALTER TABLE public.patron_invitations
  DROP CONSTRAINT IF EXISTS patron_invites_status_check;

ALTER TABLE public.patron_invitations
  ADD CONSTRAINT patron_invites_status_check
  CHECK (status = ANY (ARRAY[
    'pending'::text,
    'accepted'::text,
    'revoked'::text,
    'refused'::text,
    'cancelled'::text,
    'expired'::text
  ]));

-- ─── 2. Lieux : un même nom peut exister sur deux comptes ────────────────────

ALTER TABLE public.lieux
  DROP CONSTRAINT IF EXISTS lieux_nom_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'lieux_user_id_nom_key'
      AND conrelid = 'public.lieux'::regclass
  ) THEN
    ALTER TABLE public.lieux
      ADD CONSTRAINT lieux_user_id_nom_key UNIQUE (user_id, nom);
  END IF;
END $$;

-- ─── 3. Suppression de compte : les données du compte partent avec lui ───────

ALTER TABLE public.missions DROP CONSTRAINT IF EXISTS missions_user_id_fkey;
ALTER TABLE public.missions
  ADD CONSTRAINT missions_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.patrons DROP CONSTRAINT IF EXISTS patrons_user_id_fkey;
ALTER TABLE public.patrons
  ADD CONSTRAINT patrons_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.clients DROP CONSTRAINT IF EXISTS clients_user_id_fkey;
ALTER TABLE public.clients
  ADD CONSTRAINT clients_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.lieux DROP CONSTRAINT IF EXISTS lieux_user_id_fkey;
ALTER TABLE public.lieux
  ADD CONSTRAINT lieux_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.bilans_status_v2 DROP CONSTRAINT IF EXISTS bilans_status_v2_user_id_fkey;
ALTER TABLE public.bilans_status_v2
  ADD CONSTRAINT bilans_status_v2_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.frais_divers DROP CONSTRAINT IF EXISTS frais_divers_user_id_fkey;
ALTER TABLE public.frais_divers
  ADD CONSTRAINT frais_divers_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'acomptes_user_id_fkey'
      AND conrelid = 'public.acomptes'::regclass
  ) THEN
    ALTER TABLE public.acomptes
      ADD CONSTRAINT acomptes_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'acompte_allocations_user_id_fkey'
      AND conrelid = 'public.acompte_allocations'::regclass
  ) THEN
    ALTER TABLE public.acompte_allocations
      ADD CONSTRAINT acompte_allocations_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_id_fkey'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_id_fkey
      FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_patrons_user_id ON public.patrons (user_id);
CREATE INDEX IF NOT EXISTS idx_clients_user_id ON public.clients (user_id);
CREATE INDEX IF NOT EXISTS idx_lieux_user_id ON public.lieux (user_id);
CREATE INDEX IF NOT EXISTS idx_bilans_status_v2_user_id ON public.bilans_status_v2 (user_id);
CREATE INDEX IF NOT EXISTS idx_frais_divers_user_id ON public.frais_divers (user_id);
CREATE INDEX IF NOT EXISTS idx_acomptes_user_id ON public.acomptes (user_id);
CREATE INDEX IF NOT EXISTS idx_acompte_allocations_user_id ON public.acompte_allocations (user_id);

-- ─── 4. apply_acompte : un second appel recalcule le même acompte ────────────
-- Le rollback retire d'abord les allocations de CET acompte, puis ne laisse
-- paye = true que si le reste encore couvert atteint le CA de la semaine.
-- Une semaine payée par un autre acompte reste donc payée.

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

REVOKE ALL ON FUNCTION public.apply_acompte(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_acompte(uuid) TO authenticated, service_role;
