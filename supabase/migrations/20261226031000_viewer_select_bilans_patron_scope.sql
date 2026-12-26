-- Un viewer ne lit que les bilans de son owner ET de son patron_id.
DROP POLICY IF EXISTS "viewer_select_bilans" ON public.bilans_status_v2;
CREATE POLICY "viewer_select_bilans"
  ON public.bilans_status_v2
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'viewer'
        AND p.status = 'active'
        AND p.patron_id IS NOT NULL
        AND bilans_status_v2.user_id = p.owner_id
        AND bilans_status_v2.patron_id = p.patron_id
    )
  );
