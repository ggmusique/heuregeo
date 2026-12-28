-- Durcissement sécurité : profils, audit, RPC, RLS viewer/patron.
-- Objectif : fermer les élévations de privilège sans casser les flux existants
-- (sauvegarde profil, invitations, acomptes, lectures patron/viewer actives).

-- ─── 1. Empêcher l'auto-élévation sur profiles ───────────────────────────────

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
      NEW.role := COALESCE(NULLIF(NEW.role, ''), 'owner');
      IF NEW.role = 'owner' THEN
        NEW.owner_id := NULL;
        NEW.patron_id := NULL;
      END IF;
    ELSIF auth.uid() IS NOT NULL AND NEW.owner_id = auth.uid() THEN
      NEW.is_admin := false;
      IF NEW.role NOT IN ('patron', 'viewer') THEN
        RAISE EXCEPTION 'Rôle d''accès invalide';
      END IF;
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

DROP TRIGGER IF EXISTS trg_protect_profiles_privileged_columns ON public.profiles;
CREATE TRIGGER trg_protect_profiles_privileged_columns
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profiles_privileged_columns();

REVOKE ALL ON FUNCTION public.protect_profiles_privileged_columns() FROM PUBLIC, anon, authenticated;

-- ─── 2. Vue d'audit : respecter le RLS de l'appelant ─────────────────────────

ALTER VIEW public.audit_logs_summary SET (security_invoker = true);
REVOKE ALL ON TABLE public.audit_logs_summary FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.audit_logs_summary TO authenticated, service_role;

-- ─── 3. Grants RPC : plus d'exécution publique par défaut ────────────────────

REVOKE ALL ON FUNCTION public.accept_inapp_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_inapp_invitation(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.activate_patron_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_patron_invite(text) TO authenticated;

REVOKE ALL ON FUNCTION public.cancel_inapp_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_inapp_invitation(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.create_inapp_invitation(text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_inapp_invitation(text, text, boolean, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.refuse_inapp_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refuse_inapp_invitation(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.switch_patron_context(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.switch_patron_context(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.search_by_invite_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_by_invite_code(text) TO authenticated;

REVOKE ALL ON FUNCTION public.patron_email_has_account(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.patron_email_has_account(text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_health_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_health_stats() TO authenticated;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.generate_invite_token() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_invite_code_trigger() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_audit_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.clean_reserve_on_mission_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- verify_patron_invite_token reste appelable avant connexion : le secret est le token.
REVOKE ALL ON FUNCTION public.verify_patron_invite_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_patron_invite_token(text) TO anon, authenticated;

-- ─── 4. search_path figé ────────────────────────────────────────────────────

ALTER FUNCTION public.is_admin() SET search_path = public;
ALTER FUNCTION public.handle_new_user() SET search_path = public;
ALTER FUNCTION public.generate_invite_token() SET search_path = public;
ALTER FUNCTION public.generate_invite_code_trigger() SET search_path = public;
ALTER FUNCTION public.set_updated_at() SET search_path = public;
ALTER FUNCTION public.update_updated_at_column() SET search_path = public;
ALTER FUNCTION public.trg_contract_reserve_movements_updated_at() SET search_path = public;

-- ─── 5. RPC : contrôles internes manquants ───────────────────────────────────

CREATE OR REPLACE FUNCTION public.search_by_invite_code(p_code text)
RETURNS TABLE(found_user_id uuid, found_prenom text, found_nom text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non authentifié';
  END IF;

  RETURN QUERY
    SELECT p.id, p.prenom::text, p.nom::text
    FROM public.profiles p
    WHERE upper(p.invite_code) = upper(trim(p_code))
    LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.patron_email_has_account(p_email text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM auth.users
      WHERE email = lower(trim(p_email))
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.activate_patron_invite(p_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv       public.patron_invitations%ROWTYPE;
  v_features  jsonb;
  v_email     text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non authentifié';
  END IF;

  SELECT * INTO v_inv
  FROM public.patron_invitations
  WHERE invite_token = p_token
    AND status = 'pending'
    AND invite_expires > now()
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation invalide ou expirée';
  END IF;

  SELECT email INTO v_email
  FROM auth.users
  WHERE id = auth.uid();

  IF v_inv.patron_email IS NOT NULL
     AND length(trim(v_inv.patron_email)) > 0
     AND lower(trim(COALESCE(v_email, ''))) <> lower(trim(v_inv.patron_email)) THEN
    RAISE EXCEPTION 'Cette invitation est destinée à une autre adresse email';
  END IF;

  v_features := jsonb_build_object(
    'access_agenda',    false,
    'access_dashboard', false
  );

  SELECT features INTO v_features
  FROM public.profiles
  WHERE id        = auth.uid()
    AND role      = v_inv.invite_role
    AND owner_id  = v_inv.owner_id
    AND patron_id = v_inv.patron_id
  LIMIT 1;

  IF v_features IS NULL THEN
    v_features := jsonb_build_object(
      'access_agenda',    false,
      'access_dashboard', false
    );
  END IF;

  INSERT INTO public.profiles (id, role, status, owner_id, patron_id, features, is_admin)
  VALUES (
    auth.uid(),
    v_inv.invite_role,
    'active',
    v_inv.owner_id,
    v_inv.patron_id,
    v_features,
    false
  )
  ON CONFLICT (id) DO UPDATE
    SET role      = v_inv.invite_role,
        status    = 'active',
        owner_id  = v_inv.owner_id,
        patron_id = v_inv.patron_id,
        features  = EXCLUDED.features;

  UPDATE public.patron_invitations
  SET status     = 'accepted',
      updated_at = now()
  WHERE id = v_inv.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.insert_reserve_movement(
  p_patron_id uuid,
  p_movement_type text,
  p_movement_source text,
  p_delta_hours numeric,
  p_movement_date timestamp with time zone DEFAULT now(),
  p_mission_id bigint DEFAULT NULL::bigint,
  p_period_type text DEFAULT NULL::text,
  p_period_value text DEFAULT NULL::text,
  p_comment text DEFAULT NULL::text,
  p_movement_key text DEFAULT NULL::text
)
RETURNS contract_reserve_movements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
declare
  v_user_id uuid := auth.uid();
  v_before numeric(8,2) := 0;
  v_after numeric(8,2);
  v_row public.contract_reserve_movements;
begin
  if v_user_id is null then
    raise exception 'auth.uid() is required';
  end if;

  if p_patron_id is not null and not exists (
    select 1
    from public.patrons
    where id = p_patron_id
      and user_id = v_user_id
  ) then
    raise exception 'patron non autorisé';
  end if;

  perform 1 from public.profiles where id = v_user_id for update;

  with locked as (
    select delta_hours
    from public.contract_reserve_movements
    where user_id = v_user_id
      and (
        (p_patron_id is null and patron_id is null)
        or patron_id = p_patron_id
      )
    for update
  )
  select coalesce(sum(delta_hours), 0)::numeric(8,2) into v_before
  from locked;

  v_after := (v_before + coalesce(p_delta_hours, 0))::numeric(8,2);

  insert into public.contract_reserve_movements (
    user_id,
    patron_id,
    movement_type,
    movement_source,
    delta_hours,
    movement_date,
    mission_id,
    period_type,
    period_value,
    comment,
    movement_key,
    balance_before_hours,
    balance_after_hours
  ) values (
    v_user_id,
    p_patron_id,
    p_movement_type,
    p_movement_source,
    p_delta_hours,
    coalesce(p_movement_date, now()),
    p_mission_id,
    p_period_type,
    p_period_value,
    p_comment,
    p_movement_key,
    v_before,
    v_after
  )
  returning * into v_row;

  return v_row;
end;
$$;

REVOKE ALL ON FUNCTION public.search_by_invite_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_by_invite_code(text) TO authenticated;
REVOKE ALL ON FUNCTION public.patron_email_has_account(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.patron_email_has_account(text) TO authenticated;
REVOKE ALL ON FUNCTION public.activate_patron_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_patron_invite(text) TO authenticated;
REVOKE ALL ON FUNCTION public.insert_reserve_movement(uuid, text, text, numeric, timestamptz, bigint, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.insert_reserve_movement(uuid, text, text, numeric, timestamptz, bigint, text, text, text, text) TO authenticated;

-- Les codes restent a 8 caracteres : la colonne est varchar(8) et l'UI
-- n'accepte que 8 caracteres. Les codes existants restent valides.
CREATE OR REPLACE FUNCTION public.generate_invite_code_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_code varchar(8);
BEGIN
  IF NEW.role NOT IN ('owner', 'patron') THEN
    RETURN NEW;
  END IF;
  IF NEW.invite_code IS NOT NULL AND NEW.invite_code <> '' THEN
    RETURN NEW;
  END IF;
  LOOP
    new_code := upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.profiles WHERE invite_code = new_code);
  END LOOP;
  NEW.invite_code := new_code;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_invite_code_trigger() FROM PUBLIC, anon, authenticated;

-- ─── 6. RLS viewer : accès actif + bon propriétaire ──────────────────────────

DROP POLICY IF EXISTS "viewer_select_missions" ON public.missions;
CREATE POLICY "viewer_select_missions"
  ON public.missions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'viewer'
        AND p.status = 'active'
        AND p.patron_id IS NOT NULL
        AND p.owner_id IS NOT NULL
        AND missions.patron_id = p.patron_id
        AND missions.user_id = p.owner_id
    )
  );

DROP POLICY IF EXISTS "viewer_select_acomptes" ON public.acomptes;
CREATE POLICY "viewer_select_acomptes"
  ON public.acomptes
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'viewer'
        AND p.status = 'active'
        AND p.patron_id IS NOT NULL
        AND p.owner_id IS NOT NULL
        AND acomptes.patron_id = p.patron_id
        AND acomptes.user_id = p.owner_id
    )
  );

DROP POLICY IF EXISTS "viewer_read_frais_divers_by_patron" ON public.frais_divers;
CREATE POLICY "viewer_read_frais_divers_by_patron"
  ON public.frais_divers
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'viewer'
        AND p.status = 'active'
        AND p.patron_id IS NOT NULL
        AND p.owner_id IS NOT NULL
        AND frais_divers.patron_id = p.patron_id
        AND frais_divers.user_id = p.owner_id
    )
  );

DROP POLICY IF EXISTS "viewer_read_frais_km_by_patron" ON public.frais_km;
CREATE POLICY "viewer_read_frais_km_by_patron"
  ON public.frais_km
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'viewer'
        AND p.status = 'active'
        AND p.patron_id IS NOT NULL
        AND p.owner_id IS NOT NULL
        AND frais_km.patron_id = p.patron_id
        AND frais_km.user_id = p.owner_id
    )
  );
