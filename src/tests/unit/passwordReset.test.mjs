import test from "node:test";
import assert from "node:assert/strict";
import {
  getPasswordResetRedirectTo,
  isPasswordRecoveryLocation,
  passwordResetErrorMessage,
  validateNewPassword,
  validateResetEmail,
} from "../../lib/passwordReset.ts";

test("validateResetEmail accepte un email complet", () => {
  assert.equal(validateResetEmail("lea@example.com"), null);
});

test("validateResetEmail refuse un email incomplet", () => {
  assert.match(validateResetEmail("lea@") ?? "", /email invalide/i);
});

test("validateNewPassword refuse un mot de passe trop court", () => {
  assert.match(validateNewPassword("1234567", "1234567") ?? "", /8 caractères/);
});

test("validateNewPassword refuse une confirmation differente", () => {
  assert.equal(
    validateNewPassword("motdepasse", "autre-mot-de-passe"),
    "Les mots de passe ne correspondent pas.",
  );
});

test("getPasswordResetRedirectTo pointe vers /reset-password", () => {
  assert.equal(
    getPasswordResetRedirectTo("https://heuregeov4-6.vercel.app"),
    "https://heuregeov4-6.vercel.app/reset-password",
  );
});

test("isPasswordRecoveryLocation detecte la route et le type recovery", () => {
  assert.equal(isPasswordRecoveryLocation({ pathname: "/reset-password" }), true);
  assert.equal(isPasswordRecoveryLocation({ pathname: "/", hash: "#type=recovery" }), true);
  assert.equal(isPasswordRecoveryLocation({ pathname: "/", search: "?type=recovery" }), true);
  assert.equal(isPasswordRecoveryLocation({ pathname: "/" }), false);
});

test("passwordResetErrorMessage masque le detail technique", () => {
  assert.equal(
    passwordResetErrorMessage(new Error("smtp exploded")),
    "Impossible d'envoyer l'email pour le moment. Réessayez plus tard.",
  );
  assert.match(passwordResetErrorMessage(new Error("rate limit")), /Trop de tentatives/);
});
