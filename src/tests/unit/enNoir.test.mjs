import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEnNoirNote, summarizeEnNoir } from "../../lib/enNoir.ts";

test("normalizeEnNoirNote ignore la note si la mission n'est pas un supplement client", () => {
  assert.equal(normalizeEnNoirNote(false, "Rester plus tard"), null);
});

test("normalizeEnNoirNote nettoie et borne la note", () => {
  assert.equal(normalizeEnNoirNote(true, "  Après 17h  "), "Après 17h");
  assert.equal(normalizeEnNoirNote(true, "   "), null);
});

test("summarizeEnNoir additionne seulement les missions marquees", () => {
  assert.deepEqual(
    summarizeEnNoir([
      { en_noir: true, duree: 8.5 },
      { en_noir: false, duree: 4 },
      { en_noir: true, duree: 2 },
    ]),
    { count: 2, hours: 10.5 },
  );
});
