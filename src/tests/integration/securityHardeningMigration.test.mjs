import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const revokeSql = readFileSync(
  new URL("../../../supabase/migrations/20261226030000_revoke_acompte_rpc_from_anon.sql", import.meta.url),
  "utf8",
);
const viewerSql = readFileSync(
  new URL("../../../supabase/migrations/20261226031000_viewer_select_bilans_patron_scope.sql", import.meta.url),
  "utf8",
);
const repairSql = readFileSync(
  new URL("../../../supabase/migrations/20261226032000_repair_syn_week41_overallocation.sql", import.meta.url),
  "utf8",
);

test("apply_acompte et unapply_acompte révoquent PUBLIC et anon", () => {
  assert.match(revokeSql, /REVOKE EXECUTE ON FUNCTION public\.apply_acompte\(uuid\) FROM PUBLIC/i);
  assert.match(revokeSql, /REVOKE EXECUTE ON FUNCTION public\.apply_acompte\(uuid\) FROM anon/i);
  assert.match(revokeSql, /REVOKE EXECUTE ON FUNCTION public\.unapply_acompte\(uuid\) FROM PUBLIC/i);
  assert.match(revokeSql, /REVOKE EXECUTE ON FUNCTION public\.unapply_acompte\(uuid\) FROM anon/i);
  assert.match(revokeSql, /GRANT EXECUTE ON FUNCTION public\.apply_acompte\(uuid\) TO authenticated/i);
  assert.match(revokeSql, /GRANT EXECUTE ON FUNCTION public\.unapply_acompte\(uuid\) TO authenticated/i);
});

test("viewer_select_bilans limite la lecture au patron du viewer", () => {
  assert.match(viewerSql, /p\.patron_id IS NOT NULL/i);
  assert.match(viewerSql, /bilans_status_v2\.patron_id = p\.patron_id/i);
  assert.match(viewerSql, /bilans_status_v2\.user_id = p\.owner_id/i);
});

test("la réparation semaine 41 déplace 33,75 € vers la semaine 42", () => {
  assert.match(repairSql, /amount = 367\.50/);
  assert.match(repairSql, /33\.75/);
  assert.match(repairSql, /acompte_consomme = 533\.75/);
});
