import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migrationSql = readFileSync(
  new URL("../../../supabase/migrations/20261226040000_audit_logs_record_id_text.sql", import.meta.url),
  "utf8",
);

test("audit_logs.record_id accepte les ids bigint et uuid", () => {
  assert.match(migrationSql, /ALTER COLUMN record_id TYPE text/i);
  assert.match(migrationSql, /v_record_id\s+text/i);
  assert.match(migrationSql, /NEW\.id::text/);
  assert.match(migrationSql, /OLD\.id::text/);
  assert.doesNotMatch(migrationSql, /::uuid/);
});
