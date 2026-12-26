#!/usr/bin/env node
/**
 * Ping Supabase avec une vraie requête SQL via l'API REST.
 * Sert à générer de l'activité base de données et limiter la pause
 * automatique des projets Free après une période d'inactivité.
 *
 * Usage:
 *   node scripts/supabase-keep-alive.mjs
 *
 * Variables:
 *   VITE_SUPABASE_URL ou SUPABASE_URL
 *   VITE_SUPABASE_ANON_KEY ou SUPABASE_ANON_KEY
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadEnvFile(fileName) {
  const filePath = resolve(process.cwd(), fileName);
  if (!existsSync(filePath)) return;

  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === "") {
      process.env[key] = value;
    }
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const supabaseUrl = (
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  ""
).replace(/\/$/, "");
const anonKey =
  process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "";

if (!supabaseUrl || !anonKey) {
  console.error(
    "Keep-alive: VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY sont requis.",
  );
  process.exit(1);
}

const endpoint = `${supabaseUrl}/rest/v1/keep_alive?select=id&limit=1`;

const response = await fetch(endpoint, {
  method: "GET",
  headers: {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    Accept: "application/json",
  },
});

const bodyText = await response.text();

if (!response.ok) {
  console.error(
    `Keep-alive: échec HTTP ${response.status} sur la table keep_alive.`,
  );
  process.exit(1);
}

let rows;
try {
  rows = JSON.parse(bodyText);
} catch {
  console.error("Keep-alive: réponse JSON invalide.");
  process.exit(1);
}

if (!Array.isArray(rows) || rows.length === 0 || rows[0]?.id == null) {
  console.error("Keep-alive: aucune ligne lisible dans keep_alive.");
  process.exit(1);
}

console.log(`Keep-alive OK: requête keep_alive id=${rows[0].id}`);
