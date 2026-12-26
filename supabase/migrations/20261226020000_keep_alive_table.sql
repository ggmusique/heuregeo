-- Table minimale pour le ping anti-pause du projet Supabase (plan Free).
-- Aucune donnée métier. Lecture seule pour anon/authenticated.
-- Les écritures restent interdites côté client.

CREATE TABLE IF NOT EXISTS public.keep_alive (
  id integer PRIMARY KEY,
  note text NOT NULL DEFAULT 'ping'
);

INSERT INTO public.keep_alive (id, note)
VALUES (1, 'ping')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.keep_alive ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.keep_alive FROM PUBLIC;
REVOKE ALL ON TABLE public.keep_alive FROM anon, authenticated;
GRANT SELECT ON TABLE public.keep_alive TO anon, authenticated;

DROP POLICY IF EXISTS keep_alive_select ON public.keep_alive;
CREATE POLICY keep_alive_select
  ON public.keep_alive
  FOR SELECT
  TO anon, authenticated
  USING (true);
