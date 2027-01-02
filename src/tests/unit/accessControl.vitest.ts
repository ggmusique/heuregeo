/**
 * Régression : les trois contrôles d'accès de l'audit du 1er janvier 2027.
 * Ces tests lisent les fichiers livrés. La preuve SQL se fait sur une copie locale.
 */

import { describe, expect, it } from "vitest";

import migration from "../../../supabase/migrations/20270102120000_access_control_profiles_acomptes.sql?raw";
import auth from "../../../supabase/functions/_shared/auth.ts?raw";

describe("profil — un accès retiré ne se rétablit pas tout seul", () => {
  it("retire la policy qui autorisait à supprimer son propre profil", () => {
    expect(migration).toContain('DROP POLICY IF EXISTS "Utilisateur gère son propre profil"');
    expect(migration).toContain('CREATE POLICY "Utilisateur met à jour son propre profil"');
    expect(migration).toMatch(/FOR UPDATE[\s\S]*auth\.uid\(\) = id/);
    expect(migration).not.toMatch(/CREATE POLICY "Utilisateur met à jour son propre profil"[\s\S]*FOR ALL/);
  });

  it("force un compte owner neutre si la ligne est recréée", () => {
    expect(migration).toContain("NEW.role := 'owner'");
    expect(migration).toContain("NEW.owner_id := NULL");
    expect(migration).toContain("NEW.patron_id := NULL");
    expect(migration).toContain("NEW.status := 'active'");
    expect(migration).toContain("NEW.features := COALESCE(NEW.features, '{}'::jsonb) - v_key");
  });
});

describe("acompte — seules les semaines du même compte peuvent être marquées payées", () => {
  it("exige que la fiche patron appartienne au compte, à l'insertion et à la mise à jour", () => {
    const insert = migration.slice(migration.indexOf('CREATE POLICY "acomptes_insert_own"'));
    const update = migration.slice(migration.indexOf('CREATE POLICY "acomptes_update_own"'));
    for (const block of [insert, update]) {
      expect(block).toContain("p.user_id = auth.uid()");
      expect(block).toContain("patron_id IS NOT NULL");
    }
  });

  it("refuse apply_acompte et unapply_acompte si le patron n'appartient pas au compte", () => {
    expect(migration).toContain("apply_acompte: patron non autorisé");
    expect(migration).toContain("unapply_acompte: patron non autorisé");
    expect(migration).toContain("AND b.user_id = v_user_id");
    expect(migration).toContain("AND user_id = v_user_id");
  });
});

describe("origines — seuls le site actuel et le développement local sont acceptés", () => {
  it("ne garde pas les domaines qui ne servent pas l'application", () => {
    const fallback = auth.slice(auth.indexOf("export function getAllowedOrigins"));
    expect(fallback).toContain("https://heuregeov4-6.vercel.app");
    expect(fallback).not.toContain("https://heuregeo.com");
    expect(fallback).not.toContain("https://www.heuregeo.com");
    expect(fallback).not.toContain("https://heuregeo.vercel.app");
  });
});
