-- Suite de l'audit du 1er janvier 2027.
-- À appliquer après 20270102130000. Ne pas appliquer en production sans relecture.
--
-- 1. Le contrôle de statut des invitations peut porter deux noms :
--    patron_invites_status_check sur la base actuelle,
--    patron_invitations_status_check sur une base créée seulement par
--    20260511020000. Les deux sont retirés avant d'autoriser refused et cancelled.
-- 2. Accepter une invitation ne doit pas changer l'agenda de l'ouvrier déjà lié.
--    Un accès révoqué doit reprendre le lien de la nouvelle invitation.

-- ─── 1. Invitations : retirer les deux noms du contrôle de statut ────────────

ALTER TABLE public.patron_invitations
  DROP CONSTRAINT IF EXISTS patron_invites_status_check;
ALTER TABLE public.patron_invitations
  DROP CONSTRAINT IF EXISTS patron_invitations_status_check;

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

-- ─── 2. accept_inapp_invitation : le lien actif garde ses droits ─────────────

CREATE OR REPLACE FUNCTION public.accept_inapp_invitation(
  p_invitation_id uuid
) RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_inv       patron_invitations%ROWTYPE;
  v_features  jsonb;
  v_has_link  boolean;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non authentifié';
  END IF;

  SELECT * INTO v_inv FROM public.patron_invitations WHERE id = p_invitation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation introuvable';
  END IF;

  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'Invitation déjà traitée (statut : %)', v_inv.status;
  END IF;

  -- Seul le destinataire peut accepter :
  --   initiated_by='patron' → destinataire = owner (ouvrier)
  --   initiated_by='owner'  → destinataire = patron
  IF v_inv.initiated_by = 'patron' AND v_caller_id <> v_inv.owner_id THEN
    RAISE EXCEPTION 'Non autorisé';
  END IF;
  IF v_inv.initiated_by = 'owner' AND v_caller_id <> v_inv.patron_user_id THEN
    RAISE EXCEPTION 'Non autorisé';
  END IF;

  v_features := jsonb_build_object(
    'access_agenda',    v_inv.access_agenda,
    'access_dashboard', v_inv.access_dashboard
  );

  -- Un lien compte seulement s'il est encore actif.
  -- Un accès révoqué peut encore porter owner_id : il ne doit pas
  -- empêcher la nouvelle invitation de reprendre le lien.
  SELECT (
      owner_id IS NOT NULL
      AND patron_id IS NOT NULL
      AND status = 'active'
    )
    INTO v_has_link
    FROM public.profiles
   WHERE id = v_inv.patron_user_id;

  -- Lien déjà actif : on garde l'ouvrier, la fiche et les droits en cours.
  -- Les droits de la nouvelle invitation s'appliquent seulement quand
  -- le patron choisit cet ouvrier via switch_patron_context.
  -- Pas encore de lien actif : la nouvelle invitation pose le lien et les droits.
  UPDATE public.profiles
     SET owner_id   = CASE WHEN v_has_link THEN owner_id  ELSE v_inv.owner_id  END,
         patron_id  = CASE WHEN v_has_link THEN patron_id ELSE v_inv.patron_id END,
         role       = CASE WHEN v_has_link THEN role ELSE COALESCE(v_inv.invite_role, 'patron') END,
         status     = 'active',
         features   = CASE
                        WHEN v_has_link THEN features
                        ELSE COALESCE(features, '{}'::jsonb) || v_features
                      END,
         updated_at = now()
   WHERE id = v_inv.patron_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil du patron introuvable (id=%)', v_inv.patron_user_id;
  END IF;

  UPDATE public.patron_invitations
     SET status = 'accepted', updated_at = now()
   WHERE id = p_invitation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_inapp_invitation(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_inapp_invitation(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.accept_inapp_invitation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_inapp_invitation(uuid) TO service_role;
