-- Les codes d'invitation restent a 8 caracteres.
-- La colonne profiles.invite_code est varchar(8) et l'UI actuelle
-- n'accepte que 8 caracteres. Generer 12 caracteres casserait
-- l'inscription et la saisie des codes tant que le frontend n'est pas aligne.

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
