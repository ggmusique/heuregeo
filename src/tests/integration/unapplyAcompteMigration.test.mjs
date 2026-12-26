import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migrationUrl = new URL(
  "../../../supabase/migrations/20260616000000_fix_unapply_acompte_remainder_when_still_covered.sql",
  import.meta.url,
);
const migrationSql = readFileSync(migrationUrl, "utf8");

test("unapply_acompte ne recrée pas de reste quand une autre allocation couvre encore la semaine", () => {
  const conditionalResteUpdate = /reste_a_percevoir\s*=\s*CASE\s+WHEN\s+COALESCE\(b\.acompte_consomme,\s*0\)\s*-\s*deleted_alloc\.amount\s*>=\s*COALESCE\(b\.ca_brut_periode,\s*0\)\s+THEN\s+COALESCE\(b\.reste_a_percevoir,\s*0\)\s+ELSE\s+GREATEST\(0,\s*COALESCE\(b\.reste_a_percevoir,\s*0\)\s*\+\s*deleted_alloc\.amount\)\s+END/i;

  assert.ok(
    conditionalResteUpdate.test(migrationSql),
    "si le solde d'acomptes après annulation couvre encore le CA, reste_a_percevoir doit rester inchangé; l'allocation annulée ne doit être réajoutée au reste que si la semaine n'est plus couverte",
  );
});
