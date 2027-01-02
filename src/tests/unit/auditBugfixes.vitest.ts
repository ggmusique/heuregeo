/**
 * Régression des fonctions encore cassées après l'audit du 1er janvier 2027.
 * Ces tests lisent les fichiers livrés. La preuve SQL se fait sur une copie locale.
 */

import { describe, expect, it } from "vitest";

import migration from "../../../supabase/migrations/20270102130000_corrections_audit_bugs.sql?raw";
import deleteUser from "../../../supabase/functions/delete-user/index.ts?raw";
import inviteEmail from "../../../supabase/functions/send-patron-invite/index.ts?raw";
import planningEmail from "../../../supabase/functions/send-planning-email/index.ts?raw";
import dashboard from "../../components/dashboard/DashboardPanel.tsx?raw";
import vercel from "../../../vercel.json?raw";
import weather from "../../services/weatherService.ts?raw";

describe("invitations et lieux", () => {
  it("autorise refused, cancelled et expired", () => {
    expect(migration).toContain("'refused'::text");
    expect(migration).toContain("'cancelled'::text");
    expect(migration).toContain("'expired'::text");
  });

  it("rend le nom d'un lieu unique par compte", () => {
    expect(migration).toContain("DROP CONSTRAINT IF EXISTS lieux_nom_key");
    expect(migration).toContain("UNIQUE (user_id, nom)");
  });
});

describe("suppression de compte", () => {
  it("supprime auth.users avant le profil", () => {
    const authAt = deleteUser.indexOf("auth.admin.deleteUser");
    const profileAt = deleteUser.indexOf('.from("profiles")');
    expect(authAt).toBeGreaterThan(-1);
    expect(profileAt).toBeGreaterThan(authAt);
  });

  it("fait partir les données du compte avec auth.users", () => {
    expect(migration).toContain("FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE");
    expect(migration).toContain("FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE");
  });
});

describe("apply_acompte idempotent", () => {
  it("recalcule paye à partir du CA encore couvert, sans ignorer les semaines déjà payées", () => {
    const apply = migration.slice(migration.indexOf("CREATE OR REPLACE FUNCTION public.apply_acompte"));
    const rollback = apply.slice(
      apply.indexOf("FOR deleted_alloc IN"),
      apply.indexOf("v_reste := v_montant"),
    );
    expect(rollback).toContain("ca_brut_periode");
    expect(rollback).toContain("THEN true");
    expect(rollback).not.toContain("AND COALESCE(b.paye, false) = false");
    expect(apply).toContain("apply_acompte: patron non autorisé");
    expect(apply).toContain("AND b.user_id = v_user_id");
  });
});

describe("graphique et météo", () => {
  it("charge Chart.js depuis le bundle, plus depuis un CDN", () => {
    expect(dashboard).toContain('from "chart.js/auto"');
    expect(dashboard).not.toContain("cdnjs.cloudflare.com");
  });

  it("autorise l'API météo historique dans la CSP", () => {
    expect(weather).toContain("https://archive-api.open-meteo.com");
    expect(vercel).toContain("https://archive-api.open-meteo.com");
  });
});

describe("e-mails", () => {
  it("échappe les noms interpolés dans le HTML", () => {
    expect(inviteEmail).toContain("escapeHtml");
    expect(planningEmail).toContain("escapeHtml");
    expect(inviteEmail).not.toContain("${owner_nom}");
    expect(planningEmail).not.toContain("${employe_nom}");
  });
});
