import test from "node:test";
import assert from "node:assert/strict";
import { formatDateFR } from "../../utils/formatters.ts";

test("formatDateFR formate une date ISO simple", () => {
  assert.equal(formatDateFR("2026-02-13"), "13/02/2026");
});

test("formatDateFR formate un timestamp Postgres", () => {
  assert.equal(formatDateFR("2026-09-03T04:31:20.831+00:00"), "03/09/2026");
  assert.equal(formatDateFR("2026-10-22 14:04:41.322664+00"), "22/10/2026");
});
