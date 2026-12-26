import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migrationSql = readFileSync(
  new URL(
    "../../../supabase/migrations/20261226020000_keep_alive_table.sql",
    import.meta.url,
  ),
  "utf8",
);

test("keep_alive active RLS et n'autorise que la lecture", () => {
  assert.match(migrationSql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(migrationSql, /GRANT SELECT ON TABLE public\.keep_alive TO anon, authenticated/i);
  assert.match(migrationSql, /FOR SELECT/i);
  assert.doesNotMatch(migrationSql, /FOR INSERT/i);
  assert.doesNotMatch(migrationSql, /FOR UPDATE/i);
  assert.doesNotMatch(migrationSql, /FOR DELETE/i);
  assert.doesNotMatch(migrationSql, /GRANT (INSERT|UPDATE|DELETE|ALL)/i);
});
