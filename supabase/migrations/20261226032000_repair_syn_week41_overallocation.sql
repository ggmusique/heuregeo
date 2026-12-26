-- Réparation ciblée : semaine 41 SYN a reçu 33,75 € de trop
-- de l'acompte du 2026-10-16. Ce reliquat appartient à la semaine 42.
-- Idempotent : ne s'applique que si l'état historique est encore présent.

DO $$
DECLARE
  v_patron_id uuid := 'f8b0dbef-268a-404b-b1bd-f111cce43f4c';
  v_acompte_id uuid := 'ff4c69d0-a8bc-4627-a61c-76f9fba287f9';
  v_week41_bilan bigint;
  v_week42_bilan bigint;
  v_week41_user uuid;
  v_alloc_41 numeric;
  v_alloc_42 numeric;
BEGIN
  SELECT id, user_id INTO v_week41_bilan, v_week41_user
  FROM public.bilans_status_v2
  WHERE patron_id = v_patron_id
    AND periode_type = 'semaine'
    AND periode_index = 41
    AND ca_brut_periode = 367.50
  LIMIT 1;

  SELECT id INTO v_week42_bilan
  FROM public.bilans_status_v2
  WHERE patron_id = v_patron_id
    AND periode_type = 'semaine'
    AND periode_index = 42
    AND ca_brut_periode = 533.75
  LIMIT 1;

  IF v_week41_bilan IS NULL OR v_week42_bilan IS NULL THEN
    RETURN;
  END IF;

  SELECT amount INTO v_alloc_41
  FROM public.acompte_allocations
  WHERE acompte_id = v_acompte_id
    AND bilan_id = v_week41_bilan;

  SELECT COALESCE(SUM(amount), 0) INTO v_alloc_42
  FROM public.acompte_allocations
  WHERE bilan_id = v_week42_bilan;

  IF v_alloc_41 IS DISTINCT FROM 401.25 OR v_alloc_42 IS DISTINCT FROM 500 THEN
    RETURN;
  END IF;

  UPDATE public.acompte_allocations
  SET amount = 367.50
  WHERE acompte_id = v_acompte_id
    AND bilan_id = v_week41_bilan
    AND amount = 401.25;

  INSERT INTO public.acompte_allocations (
    acompte_id, bilan_id, patron_id, user_id, periode_type, periode_index, amount
  )
  VALUES (
    v_acompte_id, v_week42_bilan, v_patron_id, v_week41_user, 'semaine', 42, 33.75
  )
  ON CONFLICT (acompte_id, periode_type, periode_index) DO UPDATE
  SET amount = EXCLUDED.amount,
      bilan_id = EXCLUDED.bilan_id;

  UPDATE public.bilans_status_v2
  SET acompte_consomme = 367.50,
      reste_a_percevoir = 0,
      paye = true
  WHERE id = v_week41_bilan;

  UPDATE public.bilans_status_v2
  SET acompte_consomme = 533.75,
      reste_a_percevoir = 0,
      paye = true
  WHERE id = v_week42_bilan;
END
$$;
