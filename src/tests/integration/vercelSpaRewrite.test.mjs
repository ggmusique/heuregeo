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
  assert.equal(vercelJson.rewrites[0]?.source, "/((?!assets/).*)");
  assert.equal(vercelJson.rewrites[0]?.destination, "/index.html");
});

test("vercel.json ne réécrit pas les fichiers /assets manquants en HTML", () => {
  const source = vercelJson.rewrites[0]?.source ?? "";
  const rewrite = new RegExp(`^${source}$`);
  assert.equal(rewrite.test("/assets/VueSaisie-oldhash.js"), false);
  assert.equal(rewrite.test("/saisie"), true);
});

test("la whitelist CORS autorise l'origine de production actuelle", () => {
  assert.match(authTs, /https:\/\/heuregeov4-6\.vercel\.app/);
});

test("la CSP n'autorise plus les scripts inline", () => {
  const csp = vercelJson.headers
    ?.flatMap((entry) => entry.headers ?? [])
    ?.find((header) => header.key === "Content-Security-Policy")
    ?.value;
  assert.equal(typeof csp, "string");
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
});
