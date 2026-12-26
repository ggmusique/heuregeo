-- audit_logs.record_id était en uuid, alors que bilans_status_v2, missions
-- et frais_divers ont un id bigint. Le trigger échouait donc en silence
-- pour ces tables. On stocke l'identifiant en texte, uuid ou nombre.

DROP VIEW IF EXISTS public.audit_logs_summary;

ALTER TABLE public.audit_logs
  ALTER COLUMN record_id TYPE text USING record_id::text;

CREATE OR REPLACE FUNCTION public.log_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_record_id  text;
  v_user_id    uuid;
  v_old_data   jsonb;
  v_new_data   jsonb;
BEGIN
  v_user_id := auth.uid();

  CASE TG_OP
    WHEN 'INSERT' THEN
      v_record_id := NEW.id::text;
      v_old_data  := NULL;
      v_new_data  := to_jsonb(NEW);
    WHEN 'UPDATE' THEN
      v_record_id := OLD.id::text;
      v_old_data  := to_jsonb(OLD);
      v_new_data  := to_jsonb(NEW);
    WHEN 'DELETE' THEN
      v_record_id := OLD.id::text;
      v_old_data  := to_jsonb(OLD);
      v_new_data  := NULL;
  END CASE;

  IF v_new_data IS NOT NULL THEN
    v_new_data := v_new_data
      - 'invite_token'
      - 'hashed_password'
      - 'reset_token';
  END IF;
  IF v_old_data IS NOT NULL THEN
    v_old_data := v_old_data
      - 'invite_token'
      - 'hashed_password'
      - 'reset_token';
  END IF;

  INSERT INTO public.audit_logs (
    table_name,
    record_id,
    operation,
    user_id,
    old_data,
    new_data
  ) VALUES (
    TG_TABLE_NAME,
    v_record_id,
    TG_OP,
    v_user_id,
    v_old_data,
    v_new_data
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;

EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'log_audit_event: échec insertion audit pour table=%, op=%, record=%: %',
    TG_TABLE_NAME, TG_OP, v_record_id, SQLERRM;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;

CREATE VIEW public.audit_logs_summary AS
SELECT
  al.id,
  al.table_name,
  al.record_id,
  al.operation,
  al.user_id,
  TRIM(COALESCE(p.prenom, '') || ' ' || COALESCE(p.nom, '')) AS user_name,
  al.created_at,
  al.ip_address,
  al.metadata
FROM public.audit_logs al
LEFT JOIN public.profiles p ON p.id = al.user_id;

COMMENT ON VIEW public.audit_logs_summary IS
  'Vue enrichie de l''audit trail avec informations utilisateur. Accès réservé admin via RLS.';
