export const MIN_PASSWORD_LENGTH = 8;

export interface SignupFormValues {
  email: string;
  password: string;
  passwordConfirm: string;
  prenom: string;
  nom: string;
  adresse: string;
  codePostal: string;
  ville: string;
}

export function validateSignupForm(values: SignupFormValues): string | null {
  const email = values.email.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Adresse email invalide. Saisissez un email complet (ex : nom@domaine.fr).";
  }
  if (!values.prenom.trim() || !values.nom.trim()) {
    return "Le prénom et le nom sont obligatoires.";
  }
  if (!values.adresse.trim() || !values.codePostal.trim() || !values.ville.trim()) {
    return "L'adresse, le code postal et la ville sont obligatoires pour les frais kilométriques.";
  }
  if (values.password.length < MIN_PASSWORD_LENGTH) {
    return `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`;
  }
  if (values.password !== values.passwordConfirm) {
    return "Les mots de passe ne correspondent pas.";
  }
  return null;
}
