-- Restreindre la lecture clients/lieux des patrons et viewers
-- aux fiches déjà liées à leurs missions visibles.
-- Les noms restent affichés via missions.client / missions.lieu.

DROP POLICY IF EXISTS "patron_read_clients" ON public.clients;
CREATE POLICY "patron_read_clients"
  ON public.clients
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      JOIN public.missions m
        ON m.user_id = p.owner_id
       AND m.patron_id = p.patron_id
       AND m.client_id = clients.id
      WHERE p.id = auth.uid()
        AND p.role = 'patron'
        AND p.status = 'active'
        AND p.owner_id IS NOT NULL
        AND p.patron_id IS NOT NULL
    )
  );

DROP POLICY IF EXISTS "viewer_read_clients" ON public.clients;
CREATE POLICY "viewer_read_clients"
  ON public.clients
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      JOIN public.missions m
        ON m.user_id = p.owner_id
       AND m.patron_id = p.patron_id
       AND m.client_id = clients.id
      WHERE p.id = auth.uid()
        AND p.role = 'viewer'
        AND p.status = 'active'
        AND p.owner_id IS NOT NULL
        AND p.patron_id IS NOT NULL
    )
  );

DROP POLICY IF EXISTS "patron_read_lieux" ON public.lieux;
CREATE POLICY "patron_read_lieux"
  ON public.lieux
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      JOIN public.missions m
        ON m.user_id = p.owner_id
       AND m.patron_id = p.patron_id
       AND m.lieu_id = lieux.id
      WHERE p.id = auth.uid()
        AND p.role = 'patron'
        AND p.status = 'active'
        AND p.owner_id IS NOT NULL
        AND p.patron_id IS NOT NULL
    )
  );

DROP POLICY IF EXISTS "viewer_read_lieux" ON public.lieux;
CREATE POLICY "viewer_read_lieux"
  ON public.lieux
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      JOIN public.missions m
        ON m.user_id = p.owner_id
       AND m.patron_id = p.patron_id
       AND m.lieu_id = lieux.id
      WHERE p.id = auth.uid()
        AND p.role = 'viewer'
        AND p.status = 'active'
        AND p.owner_id IS NOT NULL
        AND p.patron_id IS NOT NULL
    )
  );
