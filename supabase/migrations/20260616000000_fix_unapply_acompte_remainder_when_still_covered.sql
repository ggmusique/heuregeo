-- =============================================================================
-- Migration : Ne pas recréer de reste si d'autres acomptes couvrent la semaine
-- =============================================================================
-- unapply_acompte préserve déjà paye=true lorsque le solde d'acomptes après
-- annulation couvre encore le CA brut. Le reste à percevoir doit suivre la
-- même condition : l'allocation supprimée ne redevient impayée que si la
-- semaine n'est plus entièrement couverte.

CREATE OR REPLACE FUNCTION public.unapply_acompte(p_acompte_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
    WHERE b.id = deleted_alloc.bilan_id;

    v_total_annule := v_total_annule + deleted_alloc.amount;
  END LOOP;

  RAISE NOTICE 'unapply_acompte done: acompte %, montant_annule %',
    p_acompte_id, v_total_annule;
END;
$$;

GRANT EXECUTE ON FUNCTION public.unapply_acompte(uuid) TO authenticated;
