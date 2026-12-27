import { MIN_PASSWORD_LENGTH } from "./signupValidation";

export const RESET_PASSWORD_PATH = "/reset-password";

export const RESET_EMAIL_SENT_MESSAGE =
  "Si un compte existe pour cet email, un lien de réinitialisation vient d'être envoyé.";

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validateResetEmail(email: string): string | null {
  if (!isValidEmail(email)) {
    return "Adresse email invalide. Saisissez un email complet (ex : nom@domaine.fr).";
  }
  return null;
}

export function validateNewPassword(password: string, passwordConfirm: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`;
  }
  if (password !== passwordConfirm) {
    return "Les mots de passe ne correspondent pas.";
  }
  return null;
}

export function getPasswordResetRedirectTo(origin: string): string {
  return `${origin.replace(/\/$/, "")}${RESET_PASSWORD_PATH}`;
}

export function isPasswordRecoveryLocation(locationLike: {
  pathname?: string;
  search?: string;
  hash?: string;
}): boolean {
  const path = locationLike.pathname ?? "";
  const hash = locationLike.hash ?? "";
  const search = locationLike.search ?? "";
  if (path.includes("reset-password")) return true;
  if (hash.includes("type=recovery")) return true;
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return params.get("type") === "recovery";
}

export function passwordResetErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const lower = raw.toLowerCase();
  if (lower.includes("rate") || lower.includes("too many") || lower.includes("security")) {
    return "Trop de tentatives. Réessayez dans quelques minutes.";
  }
  return "Impossible d'envoyer l'email pour le moment. Réessayez plus tard.";
}
