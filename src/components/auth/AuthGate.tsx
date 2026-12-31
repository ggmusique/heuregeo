import React, { useEffect, useState, Children } from "react";
import { supabase } from "../../services/supabase";
import { Button } from "../ui/Button";
import { GlassCard } from "../ui/GlassCard";
import { InstallAppEntry } from "../pwa/InstallAppEntry";
import { MIN_PASSWORD_LENGTH, validateSignupForm } from "../../lib/signupValidation";
import { formatProfileAddress, syncKmDomicileFromProfile } from "../../lib/profileAddress";
import {
  RESET_EMAIL_SENT_MESSAGE,
  getPasswordResetRedirectTo,
  isPasswordRecoveryLocation,
  passwordResetErrorMessage,
  validateNewPassword,
  validateResetEmail,
} from "../../lib/passwordReset";

interface Props {
  children: React.ReactElement;
}

const inputCls =
  "w-full p-3 rounded-xl bg-[var(--color-field)] border border-[var(--color-border)] text-[var(--color-text)] text-base";
const labelCls =
  "block text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-1.5";

function authErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const lower = raw.toLowerCase();

  if (lower.includes("invalid login credentials")) {
    return "Email ou mot de passe incorrect.";
  }
  if (lower.includes("user already registered")) {
    return "Inscription impossible. Vérifiez vos informations ou connectez-vous.";
  }
  if (lower.includes("email not confirmed")) {
    return "Confirmez votre email avant de vous connecter.";
  }
  if (lower.includes("password")) {
    return `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`;
  }
  return "Connexion impossible. Vérifiez vos informations et réessayez.";
}

export default function AuthGate({ children }: Props) {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [minDelayDone, setMinDelayDone] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [telephone, setTelephone] = useState("");
  const [adresse, setAdresse] = useState("");
  const [codePostal, setCodePostal] = useState("");
  const [ville, setVille] = useState("");
  const [mode, setMode] = useState("login"); // "login" | "signup" | "forgot"
  const [msg, setMsg] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(() =>
    typeof window !== "undefined" ? isPasswordRecoveryLocation(window.location) : false
  );
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const activeSession = data.session;
      if (activeSession?.user) {
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (userError || !userData.user) {
          await supabase.auth.signOut();
          setSession(null);
          setLoading(false);
          return;
        }
        // Vérifier que le profil existe encore (compte non supprimé)
        const { data: profile } = await supabase
          .from("profiles")
          .select("id")
          .eq("id", userData.user.id)
          .maybeSingle();
        if (!profile) {
          // Profil supprimé → déconnexion forcée
          await supabase.auth.signOut();
          setSession(null);
          setLoading(false);
          return;
        }
      }
      setSession(activeSession);
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(
      (event: string, newSession: any) => {
        if (event === "PASSWORD_RECOVERY") {
          setRecoveryMode(true);
        }
        setSession(newSession);
      }
    );

    const timer = setTimeout(() => setMinDelayDone(true), 2500);

    return () => {
      sub.subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");

    if (mode === "signup") {
      const validationError = validateSignupForm({
        email,
        password,
        passwordConfirm,
        prenom,
        nom,
        adresse,
        codePostal,
        ville,
      });
      if (validationError) {
        setMsg(validationError);
        return;
      }
    }

    try {
      setLoading(true);

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;

        const userId = data.user?.id ?? data.session?.user?.id;
        if (userId && data.session) {
          const payload = {
            prenom: prenom.trim(),
            nom: nom.trim(),
            telephone: telephone.trim() || null,
            adresse: adresse.trim(),
            code_postal: codePostal.trim(),
            ville: ville.trim(),
            profile_complete: true,
            updated_at: new Date().toISOString(),
          };
          let saved = false;
          for (let attempt = 0; attempt < 5 && !saved; attempt += 1) {
            const { data: updated, error: profileError } = await supabase
              .from("profiles")
              .update(payload)
              .eq("id", userId)
              .select("id")
              .maybeSingle();
            if (profileError) throw profileError;
            if (updated?.id) {
              saved = true;
              await syncKmDomicileFromProfile({
                features: {},
                previousAddress: "",
                nextAddress: formatProfileAddress({
                  adresse,
                  code_postal: codePostal,
                  ville,
                }),
                saveFeatures: async (features) => {
                  await supabase.from("profiles").update({ features }).eq("id", userId);
                },
              });
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 200));
          }
        } else {
          setMsg("Compte créé. Confirmez votre email, puis connectez-vous pour finaliser le profil.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
      }
    } catch (e: unknown) {
      setMsg(authErrorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    const validationError = validateResetEmail(email);
    if (validationError) {
      setMsg(validationError);
      return;
    }
    try {
      setAuthBusy(true);
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: getPasswordResetRedirectTo(window.location.origin),
      });
      if (error) throw error;
      setMsg(RESET_EMAIL_SENT_MESSAGE);
    } catch (e: unknown) {
      setMsg(passwordResetErrorMessage(e));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    const validationError = validateNewPassword(password, passwordConfirm);
    if (validationError) {
      setMsg(validationError);
      return;
    }
    try {
      setAuthBusy(true);
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setRecoveryMode(false);
      setPassword("");
      setPasswordConfirm("");
      window.history.replaceState({}, "", "/");
    } catch (e: unknown) {
      setMsg(authErrorMessage(e));
    } finally {
      setAuthBusy(false);
    }
  };

  if (loading || !minDelayDone) {
    return (
      <div data-testid="app-loading-screen" className="min-h-screen flex flex-col items-center justify-center bg-[var(--color-bg)] text-[var(--color-text)]">
        <div className="flex flex-col items-center gap-5">
          <div className="w-24 h-24 rounded-[28px] bg-[var(--color-accent-violet)] flex items-center justify-center shadow-modal">
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
          </div>
          <div className="text-center">
            <h1 className="text-5xl font-black text-[var(--color-text)] tracking-tight">Tracko</h1>
            <p className="text-[var(--color-text-muted)] text-xs mt-2 tracking-[0.2em] uppercase">Gérez vos heures &amp; km</p>
          </div>
          <div className="flex gap-2 mt-4">
            <span className="w-2 h-2 rounded-full bg-[var(--color-accent-violet)] animate-bounce" style={{ animationDelay: "0ms" }} />
            <span className="w-2 h-2 rounded-full bg-[var(--color-accent-violet)] animate-bounce" style={{ animationDelay: "150ms" }} />
            <span className="w-2 h-2 rounded-full bg-[var(--color-accent-violet)] animate-bounce" style={{ animationDelay: "300ms" }} />
          </div>
        </div>
      </div>
    );
  }

  if (recoveryMode) {
    return (
      <div data-testid="reset-password-form" className="min-h-screen flex items-center justify-center p-6 overflow-y-auto bg-[var(--color-bg)] text-[var(--color-text)]">
        <GlassCard color="violet" padding="lg" className="w-full max-w-md my-6">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-[var(--color-accent-violet)]/20 border border-[var(--color-border-violet)] flex items-center justify-center mx-auto mb-3">
              <span className="text-xl">⏱</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight">Tracko</h1>
            <h2 className="text-lg font-bold mt-3">Nouveau mot de passe</h2>
            <p className="text-sm text-[var(--color-text-muted)] mt-2">
              {session
                ? "Choisissez un nouveau mot de passe pour votre compte."
                : "Ce lien de réinitialisation est invalide ou expiré."}
            </p>
          </div>

          {session ? (
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <div>
                <label htmlFor="password" className={labelCls}>Nouveau mot de passe</label>
                <input
                  className={inputCls}
                  placeholder="••••••••"
                  type="password"
                  name="password"
                  id="password"
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                />
                <p className="text-[10px] text-[var(--color-text-dim)] mt-1">Minimum {MIN_PASSWORD_LENGTH} caractères</p>
              </div>
              <div>
                <label htmlFor="password_confirm" className={labelCls}>Confirmer le mot de passe</label>
                <input
                  className={inputCls}
                  placeholder="••••••••"
                  type="password"
                  name="password_confirm"
                  id="password_confirm"
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  value={passwordConfirm}
                  onChange={(e) => setPasswordConfirm(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <Button variant="primary" fullWidth loading={authBusy} disabled={authBusy} type="submit">
                Enregistrer le mot de passe
              </Button>
            </form>
          ) : (
            <Button
              variant="primary"
              fullWidth
              onClick={() => {
                setRecoveryMode(false);
                setMode("forgot");
                setMsg("");
                window.history.replaceState({}, "", "/");
              }}
            >
              Demander un nouveau lien
            </Button>
          )}

          {msg && (
            <p className="mt-4 text-sm text-[var(--color-text-muted)]">{msg}</p>
          )}
        </GlassCard>
      </div>
    );
  }

  if (!session) {
    const isSignup = mode === "signup";
    const isForgot = mode === "forgot";

    return (
      <div data-testid="login-form" className="min-h-screen flex items-center justify-center p-6 overflow-y-auto bg-[var(--color-bg)] text-[var(--color-text)]">
        <GlassCard color="violet" padding="lg" className="w-full max-w-md my-6">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-[var(--color-accent-violet)]/20 border border-[var(--color-border-violet)] flex items-center justify-center mx-auto mb-3">
              <span className="text-xl">⏱</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight">Tracko</h1>
            <h2 className="text-lg font-bold mt-3">
              {isForgot ? "Mot de passe oublié" : isSignup ? "Créer un compte" : "Connexion"}
            </h2>
            <p className="text-sm text-[var(--color-text-muted)] mt-2">
              {isForgot
                ? "Indiquez votre email. Nous vous enverrons un lien pour choisir un nouveau mot de passe."
                : isSignup
                ? "Renseignez votre profil et choisissez un mot de passe."
                : "Connectez-vous pour accéder à vos heures, bilans et acomptes."}
            </p>
          </div>

          {isForgot ? (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            <div>
              <label htmlFor="email" className={labelCls}>Email</label>
              <input
                className={inputCls}
                placeholder="votre@email.com"
                type="email"
                name="email"
                id="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
              />
            </div>
            <Button variant="primary" fullWidth loading={authBusy} disabled={authBusy} type="submit">
              Envoyer le lien
            </Button>
          </form>
          ) : (
          <form onSubmit={handleAuth} className="space-y-4">
            {isSignup && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="prenom" className={labelCls}>Prénom</label>
                    <input
                      className={inputCls}
                      placeholder="Prénom"
                      type="text"
                      name="prenom"
                      id="prenom"
                      required
                      value={prenom}
                      onChange={(e) => setPrenom(e.target.value)}
                      autoComplete="given-name"
                    />
                  </div>
                  <div>
                    <label htmlFor="nom" className={labelCls}>Nom</label>
                    <input
                      className={inputCls}
                      placeholder="Nom"
                      type="text"
                      name="nom"
                      id="nom"
                      required
                      value={nom}
                      onChange={(e) => setNom(e.target.value)}
                      autoComplete="family-name"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="telephone" className={labelCls}>Téléphone</label>
                  <input
                    className={inputCls}
                    placeholder="Optionnel"
                    type="tel"
                    name="telephone"
                    id="telephone"
                    value={telephone}
                    onChange={(e) => setTelephone(e.target.value)}
                    autoComplete="tel"
                  />
                </div>

                <div>
                  <label htmlFor="adresse" className={labelCls}>Adresse</label>
                  <input
                    className={inputCls}
                    placeholder="12 Rue Dupont"
                    type="text"
                    name="adresse"
                    id="adresse"
                    required
                    value={adresse}
                    onChange={(e) => setAdresse(e.target.value)}
                    autoComplete="street-address"
                  />
                  <p className="text-[10px] text-[var(--color-text-dim)] mt-1">Domicile utilisé pour les frais kilométriques</p>
                </div>

                <div className="grid grid-cols-[7rem_1fr] gap-3">
                  <div>
                    <label htmlFor="code_postal" className={labelCls}>Code postal</label>
                    <input
                      className={inputCls}
                      placeholder="75001"
                      type="text"
                      name="code_postal"
                      id="code_postal"
                      required
                      value={codePostal}
                      onChange={(e) => setCodePostal(e.target.value)}
                      autoComplete="postal-code"
                    />
                  </div>
                  <div>
                    <label htmlFor="ville" className={labelCls}>Ville</label>
                    <input
                      className={inputCls}
                      placeholder="Paris"
                      type="text"
                      name="ville"
                      id="ville"
                      required
                      value={ville}
                      onChange={(e) => setVille(e.target.value)}
                      autoComplete="address-level2"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label htmlFor="email" className={labelCls}>Email</label>
              <input
                className={inputCls}
                placeholder="votre@email.com"
                type="email"
                name="email"
                id="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
              />
            </div>

            <div>
              <label htmlFor="password" className={labelCls}>Mot de passe</label>
              <input
                className={inputCls}
                placeholder="••••••••"
                type="password"
                name="password"
                id="password"
                required
                minLength={isSignup ? MIN_PASSWORD_LENGTH : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isSignup ? "new-password" : "current-password"}
              />
              {isSignup && (
                <p className="text-[10px] text-[var(--color-text-dim)] mt-1">Minimum {MIN_PASSWORD_LENGTH} caractères</p>
              )}
            </div>

            {isSignup && (
              <div>
                <label htmlFor="password_confirm" className={labelCls}>Confirmer le mot de passe</label>
                <input
                  className={inputCls}
                  placeholder="••••••••"
                  type="password"
                  name="password_confirm"
                  id="password_confirm"
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  value={passwordConfirm}
                  onChange={(e) => setPasswordConfirm(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
            )}

            <Button variant="primary" fullWidth loading={loading} disabled={loading} type="submit">
              {isSignup ? "Créer un compte" : "Se connecter"}
            </Button>
          </form>
          )}

          {!isSignup && !isForgot && (
            <Button
              variant="ghost"
              fullWidth
              onClick={() => {
                setMode("forgot");
                setMsg("");
              }}
            >
              Mot de passe oublié
            </Button>
          )}

          <Button
            variant="ghost"
            fullWidth
            onClick={() => {
              setMode(isForgot || isSignup ? "login" : "signup");
              setMsg("");
            }}
          >
            {isForgot ? "Retour à la connexion" : isSignup ? "J'ai déjà un compte" : "Créer un compte"}
          </Button>

          {msg && (
            <p className="mt-4 text-sm text-[var(--color-text-muted)]">{msg}</p>
          )}
          <InstallAppEntry variant="login" />
        </GlassCard>
      </div>
    );
  }

  return React.cloneElement(Children.only(children), { user: session.user });
}
