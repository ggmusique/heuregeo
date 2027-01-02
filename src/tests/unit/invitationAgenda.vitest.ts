/**
 * Régression : statut d'invitation et agenda après une seconde invitation.
 * Ces tests lisent la migration livrée. La preuve SQL se fait sur une copie locale.
 */

import { describe, expect, it } from "vitest";

import migration from "../../../supabase/migrations/20270102140000_invitation_status_and_agenda.sql?raw";

describe("invitations — les deux noms du contrôle de statut sont retirés", () => {
  it("retire le nom court et le nom automatique avant d'élargir les statuts", () => {
    expect(migration).toContain("DROP CONSTRAINT IF EXISTS patron_invites_status_check");
    expect(migration).toContain("DROP CONSTRAINT IF EXISTS patron_invitations_status_check");
    expect(migration).toContain("'refused'::text");
    expect(migration).toContain("'cancelled'::text");
    expect(migration).toContain("'expired'::text");
  });
});

describe("accept_inapp_invitation — une seconde invitation ne change pas l'agenda en cours", () => {
  it("ne considère un lien comme actif que si le compte est encore autorisé", () => {
    expect(migration).toContain("AND status = 'active'");
    expect(migration).toContain("WHEN v_has_link THEN features");
    expect(migration).toContain("WHEN v_has_link THEN owner_id");
    expect(migration).toContain("WHEN v_has_link THEN patron_id");
  });

  it("reste réservée aux comptes connectés", () => {
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path = public");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.accept_inapp_invitation(uuid) FROM PUBLIC");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.accept_inapp_invitation(uuid) FROM anon");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.accept_inapp_invitation(uuid) TO authenticated");
  });
});
