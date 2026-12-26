-- Les RPC apply_acompte / unapply_acompte restent réservées aux utilisateurs connectés.
-- PUBLIC et anon ne doivent plus pouvoir les exécuter.

REVOKE EXECUTE ON FUNCTION public.apply_acompte(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.apply_acompte(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.apply_acompte(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.unapply_acompte(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.unapply_acompte(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.unapply_acompte(uuid) TO authenticated;
