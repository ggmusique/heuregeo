-- periode_index porte l'année ISO de la semaine : (année - 2026) * 100 + semaine.
--   2026-W53 -> 53 (format historique), 2027-W01 -> 101.
-- Même encodage que src/lib/weekPeriod.ts.
--
-- Seul le calcul des frais km change : il cherchait les missions par numéro de
-- semaine et ne trouvait rien pour l'index 101. Aucune donnée n'est modifiée.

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

  IF v_montant IS NULL OR v_montant <= 0 THEN
    RAISE NOTICE 'apply_acompte: acompte % montant <= 0, skip', p_acompte_id;
    RETURN;
  END IF;

  UPDATE public.bilans_status_v2 b
  SET reste_a_percevoir = 0
  WHERE b.patron_id = v_patron_id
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
      WHERE id = bilan_row.id;
    ELSE
      UPDATE public.bilans_status_v2
      SET
        acompte_consomme  = COALESCE(acompte_consomme, 0) + v_alloue,
        reste_a_percevoir = v_besoin - v_alloue,
        paye              = false,
        date_paiement     = NULL
      WHERE id = bilan_row.id;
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
