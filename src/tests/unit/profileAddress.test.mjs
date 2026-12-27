import test from "node:test";
import assert from "node:assert/strict";
import {
  buildKmDomicileFeatures,
  formatProfileAddress,
  isProfileAddressComplete,
  shouldSyncKmDomicileFromProfile,
  validateProfileAddress,
} from "../../lib/profileAddress.ts";

test("formatProfileAddress assemble rue, code postal et ville", () => {
  assert.equal(
    formatProfileAddress({ adresse: "12 Rue Dupont", code_postal: "75001", ville: "Paris" }),
    "12 Rue Dupont, 75001, Paris",
  );
});

test("validateProfileAddress refuse une adresse incomplete", () => {
  assert.equal(isProfileAddressComplete({ adresse: "12 Rue Dupont", code_postal: "", ville: "Paris" }), false);
  assert.match(
    validateProfileAddress({ adresse: "12 Rue Dupont", ville: "Paris" }) ?? "",
    /frais kilométriques/,
  );
});

test("shouldSyncKmDomicileFromProfile conserve un domicile km personnalise", () => {
  assert.equal(shouldSyncKmDomicileFromProfile({}, ""), true);
  assert.equal(
    shouldSyncKmDomicileFromProfile(
      { km_domicile_address: "12 Rue Dupont, 75001, Paris" },
      "12 Rue Dupont, 75001, Paris",
    ),
    true,
  );
  assert.equal(
    shouldSyncKmDomicileFromProfile(
      { km_domicile_address: "Autre domicile, 69001, Lyon" },
      "12 Rue Dupont, 75001, Paris",
    ),
    false,
  );
});

test("buildKmDomicileFeatures aligne les cles km plates et km_settings", () => {
  const next = buildKmDomicileFeatures({ plan: "pro" }, "12 Rue Dupont, 75001, Paris", {
    lat: 48.86,
    lng: 2.35,
  });
  assert.equal(next.km_domicile_address, "12 Rue Dupont, 75001, Paris");
  assert.equal(next.km_domicile_lat, 48.86);
  assert.equal(next.km_settings?.homeLng, 2.35);
  assert.equal(next.plan, "pro");
});
