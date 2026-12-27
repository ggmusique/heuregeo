import test from "node:test";
import assert from "node:assert/strict";
import { validateSignupForm } from "../../lib/signupValidation.ts";

const valid = {
  email: "lea@example.com",
  password: "motdepasse",
  passwordConfirm: "motdepasse",
  prenom: "Lea",
  nom: "Martin",
  adresse: "12 Rue Dupont",
  codePostal: "75001",
  ville: "Paris",
};

test("validateSignupForm accepte une inscription complete", () => {
  assert.equal(validateSignupForm(valid), null);
});

test("validateSignupForm refuse un mot de passe trop court", () => {
  assert.match(
    validateSignupForm({ ...valid, password: "1234567", passwordConfirm: "1234567" }) ?? "",
    /8 caractères/,
  );
});

test("validateSignupForm refuse une confirmation differente", () => {
  assert.equal(
    validateSignupForm({ ...valid, passwordConfirm: "autre-mot-de-passe" }),
    "Les mots de passe ne correspondent pas.",
  );
});

test("validateSignupForm refuse un profil sans nom", () => {
  assert.equal(
    validateSignupForm({ ...valid, nom: "  " }),
    "Le prénom et le nom sont obligatoires.",
  );
});

test("validateSignupForm refuse une adresse incomplete", () => {
  assert.equal(
    validateSignupForm({ ...valid, ville: "  " }),
    "L'adresse, le code postal et la ville sont obligatoires pour les frais kilométriques.",
  );
});
