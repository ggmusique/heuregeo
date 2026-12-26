import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const vercelJson = JSON.parse(
  readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8"),
);
const authTs = readFileSync(
  new URL("../../../supabase/functions/_shared/auth.ts", import.meta.url),
  "utf8",
);

test("vercel.json renvoie les routes SPA vers index.html", () => {
  assert.ok(Array.isArray(vercelJson.rewrites));
  assert.equal(vercelJson.rewrites[0]?.source, "/(.*)");
  assert.equal(vercelJson.rewrites[0]?.destination, "/index.html");
});

test("la whitelist CORS autorise l'origine de production actuelle", () => {
  assert.match(authTs, /https:\/\/heuregeov4-6\.vercel\.app/);
});
