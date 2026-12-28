// src/pages/AcceptInvitePage.tsx
// Page d'activation d'une invitation patron.
// Accessible via : https://heuregeo.app/accept-invite?token=<uuid>

import React, { useState, useEffect, useCallback } from "react";
import { supabase } from "../services/supabase";
import { verifyInviteToken, activatePatronAccess } from "../services/api/patronAccessApi";
import { Button } from "../components/ui/Button";
import {
  RESET_EMAIL_SENT_MESSAGE,
  getPasswordResetRedirectTo,
  passwordResetErrorMessage,
  validateResetEmail,
} from "../lib/passwordReset";

type InviteInfo = {
  invitation_id: string;
  owner_id: string;
  patron_id: string;
  patron_email: string;
  invite_expires: string;
};

type PageState = "loading" | "auth" | "confirm" | "activating" | "success" | "expired" | "error";

interface AcceptInvitePageProps {
  token: string;
}

export function AcceptInvitePage({ token }: AcceptInvitePageProps) {
  const [state, setState] = useState<PageState>("loading");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [invite, setInvite] = useState<InviteInfo | null>(null);

  // Formulaire auth
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [passwordConfirm, setPasswordConfirm] = useState<string>("");
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");
  const [forgotMode, setForgotMode] = useState(false);
  // null = les deux modes disponibles ; sinon le mode est verrouillé
  const [forcedAuthMode, setForcedAuthMode] = useState<"login" | "signup" | null>(null);
  const [authMsg, setAuthMsg] = useState<string>("");
  const [authLoading, setAuthLoading] = useState<boolean>(false);

  // ── Étape 1 : vérifier le token ──────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const p = await verifyInviteToken(token);
        if (!alive) return;

        if (!p) {
          setState("expired");
          return;
        }
        setInvite(p);
        // Pré-remplir l'email avec celui de l'invitation
        setEmail(p.patron_email);

        // Verifier si l'utilisateur est deja connecte
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          // ── Bug 1 : vérifier le rôle du compte connecté ────────────────
          const { data: profileData } = await supabase
            .from("profiles")
            .select("role")
            .eq("id", session.user.id)
            .maybeSingle();
          const role = profileData?.role as string | null | undefined;
          if (role && role !== "viewer") {
            setErrorMsg("Ce lien d'invitation ne peut pas être utilisé avec ce compte.");
            setState("error");
            return;
          }
          const sessionEmail = (session.user.email ?? "").trim().toLowerCase();
          const inviteEmail = (p.patron_email ?? "").trim().toLowerCase();
          if (inviteEmail && sessionEmail && sessionEmail !== inviteEmail) {
            setErrorMsg("Cette invitation est destinée à une autre adresse email.");
            setState("error");
            return;
          }
          setState("confirm");
        } else {
          // L'appel anonyme a patron_email_has_account est volontairement omis :
          // la RPC n'est plus executable sans connexion, et le formulaire
          // propose deja Connexion et Inscription.
          setState("auth");
        }
      } catch (err) {
        if (!alive) return;
        setErrorMsg((err as Error).message || "Erreur inattendue");
        setState("error");
      }
    })();
    return () => { alive = false; };
  }, [token]);

  // ── Étape 2 (bis) : confirmation explicite si déjà connecté ─────────────────
  const handleConfirmActivate = useCallback(async () => {
    setState("activating");
    try {
      await activatePatronAccess(token);
      setState("success");
    } catch (err) {
      setErrorMsg((err as Error).message || "Erreur lors de l'activation");
      setState("error");
    }
  }, [token]);

  // ── Étape 2 : auth puis activation ─────────────────────────────────────
  const handleAuth = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;
    setAuthMsg("");
    setAuthLoading(true);
    try {
      if (authMode === "signup") {
        if (password.length < 8) {
          throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
        }
        if (password !== passwordConfirm) {
          throw new Error("Les mots de passe ne correspondent pas.");
        }
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          setState("activating");
          await activatePatronAccess(token);
          setState("success");
        } else {
          setAuthMsg("✅ Compte cree — verifiez vos emails pour confirmer, puis reconnectez-vous via ce lien.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        setState("activating");
        await activatePatronAccess(token);
        setState("success");
      }
    } catch (err) {
      setAuthMsg("❌ " + ((err as Error).message || "Erreur d'authentification"));
    } finally {
      setAuthLoading(false);
    }
  }, [email, password, passwordConfirm, authMode, invite, token]);

  const handleForgotPassword = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg("");
    const validationError = validateResetEmail(email);
    if (validationError) {
      setAuthMsg("❌ " + validationError);
      return;
    }
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: getPasswordResetRedirectTo(window.location.origin),
      });
      if (error) throw error;
      setAuthMsg("✅ " + RESET_EMAIL_SENT_MESSAGE);
    } catch (err) {
      setAuthMsg("❌ " + passwordResetErrorMessage(err));
    } finally {
      setAuthLoading(false);
    }
  }, [email]);

  const handleGoToApp = useCallback(() => {
    window.location.href = window.location.origin;
  }, []);

  // ── Rendu ────────────────────────────────────────────────────────────────

  // Classes tokenisées — aucune couleur hardcodée
  const containerCls =
    "min-h-screen flex flex-col items-center justify-center bg-[var(--color-bg)] text-[var(--color-text)] px-4 py-8";
  const cardCls =
    "w-full max-w-md bg-[var(--color-surface)] rounded-2xl border border-[var(--color-border)] p-8 shadow-modal backdrop-blur-card";
  const inputCls =
    "w-full px-4 py-3 rounded-xl bg-[var(--color-bg-input)] border border-[var(--color-border)] " +
    "text-base font-medium text-[var(--color-text)] " +
    "focus:outline-none focus:border-[var(--color-border-primary)] focus:ring-1 focus:ring-[var(--color-border-primary)] " +
    "transition-colors placeholder:text-[var(--color-text-dim)]";


  if (state === "loading" || state === "activating") {
    return (
      <div className={containerCls}>
        <div className="flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[var(--color-accent-violet)]/20 border border-[var(--color-accent-violet)]/30 flex items-center justify-center">
            <span className="text-2xl">⏱</span>
          </div>
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-[var(--color-primary)] border-t-transparent" />
          <p className="text-[var(--color-text-muted)] text-sm">
            {state === "activating" ? "Activation de votre accès…" : "Vérification du lien…"}
          </p>
        </div>
      </div>
    );
  }

  if (state === "expired") {
    return (
      <div className={containerCls}>
        <div className={cardCls}>
          <div className="text-center space-y-4">
            <div className="text-4xl">⏰</div>
            <h1 className="text-xl font-black tracking-tight">Lien expiré ou invalide</h1>
            <p className="text-[var(--color-text-muted)] text-sm">
              Ce lien d&apos;invitation n&apos;est plus valide (expiré après 7 jours ou déjà utilisé).
            </p>
            <p className="text-[var(--color-text-muted)] text-sm">
              Demandez à votre employeur de vous renvoyer une invitation depuis Tracko.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className={containerCls}>
        <div className={cardCls}>
          <div className="text-center space-y-4">
            <div className="text-4xl">❌</div>
            <h1 className="text-xl font-black tracking-tight">Erreur</h1>
            <p className="text-[var(--color-text-muted)] text-sm">{errorMsg}</p>
            <Button variant="primary" fullWidth onClick={handleGoToApp}>
              Retour à l&apos;accueil
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (state === "confirm") {
    return (
      <div className={containerCls}>
        <div className={cardCls}>
          <div className="text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[var(--color-accent-violet)]/20 border border-[var(--color-border-violet)] flex items-center justify-center mx-auto shadow-xl">
              <span className="text-2xl">⏱</span>
            </div>
            <h1 className="text-xl font-black tracking-tight">Activer votre accès</h1>
            {invite && (
              <p className="text-[var(--color-text-muted)] text-sm">
                Vous êtes connecté. Cliquez sur le bouton ci-dessous pour activer votre accès patron.
              </p>
            )}
            <Button variant="primary" fullWidth onClick={handleConfirmActivate}>
              Activer mon accès →
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (state === "success") {    return (
      <div className={containerCls}>
        <div className={cardCls}>
          <div className="text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-[var(--color-badge-success-bg)] border border-[var(--color-border-green)] flex items-center justify-center mx-auto">
              <span className="text-3xl">✅</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-[var(--color-success)]">Accès activé !</h1>
            <p className="text-[var(--color-text-muted)] text-sm">
              Votre accès a été activé avec succès. Vous pouvez maintenant consulter vos heures et bilans.
            </p>
            <Button variant="primary" fullWidth onClick={handleGoToApp}>
              Accéder à l&apos;application →
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // state === "auth" : formulaire de connexion / inscription
  return (
    <div className={containerCls}>
      <div className={cardCls}>
        {/* Logo + titre */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-[var(--color-accent-violet)]/20 border border-[var(--color-border-violet)] flex items-center justify-center mx-auto mb-3 shadow-lg">
            <span className="text-xl">⏱</span>
          </div>
          <h1 className="text-xl font-black tracking-tight">Tracko</h1>
          <p className="text-[var(--color-text-muted)] text-xs mt-1">Activer mon accès patron</p>
        </div>

        <div className="mb-5 p-3 rounded-xl bg-[var(--color-badge-info-bg)] border border-[var(--color-border-cyan)] text-sm text-[var(--color-accent-cyan)]">
          {forcedAuthMode === "signup"
            ? "Aucun compte n'existe pour cette adresse. Créez un compte pour activer votre accès."
            : forcedAuthMode === "login"
            ? "Un compte existe déjà pour cette adresse. Connectez-vous pour activer votre accès."
            : "Vous avez reçu une invitation. Connectez-vous ou créez un compte pour activer votre accès."}
        </div>

        {/* Sélecteur mode — masqué si le mode est verrouillé */}
        {!forcedAuthMode && !forgotMode && (
        <div className="flex gap-1 mb-5 bg-[var(--color-surface-2)] rounded-xl p-1">
          {(["signup", "login"] as const).map((m) => (
            <Button
              key={m}
              type="button"
              variant={authMode === m ? "primary" : "ghost"}
              size="sm"
              className="flex-1 py-2 text-xs font-bold uppercase tracking-wider rounded-lg"
              onClick={() => { setAuthMode(m); setAuthMsg(""); }}
            >
              {m === "signup" ? "Créer un compte" : "Se connecter"}
            </Button>
          ))}
        </div>
        )}

        {forgotMode ? (
        <form onSubmit={handleForgotPassword} className="space-y-4">
          <p className="text-sm text-[var(--color-text-muted)]">
            Indiquez votre email. Nous vous enverrons un lien pour choisir un nouveau mot de passe.
          </p>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-1.5">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="votre@email.com"
              required
              disabled={authLoading || Boolean(invite?.patron_email)}
              readOnly={Boolean(invite?.patron_email)}
              autoComplete="email"
              className={inputCls}
            />
          </div>
          {authMsg && (
            <p className={"text-sm px-3 py-2 rounded-lg " + (authMsg.startsWith("✅") ? "bg-[var(--color-badge-success-bg)] text-[var(--color-success)]" : "bg-[var(--color-badge-danger-bg)] text-[var(--color-error)]")}>
              {authMsg}
            </p>
          )}
          <Button type="submit" variant="primary" fullWidth loading={authLoading} disabled={!email || authLoading}>
            Envoyer le lien
          </Button>
          <Button type="button" variant="ghost" fullWidth onClick={() => { setForgotMode(false); setAuthMsg(""); }}>
            Retour à la connexion
          </Button>
        </form>
        ) : (
        <form onSubmit={handleAuth} className="space-y-4">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-1.5">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="votre@email.com"
              required
              disabled={authLoading || Boolean(invite?.patron_email)}
              readOnly={Boolean(invite?.patron_email)}
              autoComplete="email"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-1.5">
              Mot de passe
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              minLength={authMode === "signup" ? 8 : undefined}
              disabled={authLoading}
              autoComplete={authMode === "signup" ? "new-password" : "current-password"}
              className={inputCls}
            />
            {authMode === "signup" && (
              <p className="text-[10px] text-[var(--color-text-dim)] mt-1">Minimum 8 caractères</p>
            )}
          </div>
          {authMode === "signup" && (
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-1.5">
                Confirmer le mot de passe
              </label>
              <input
                type="password"
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
                placeholder="••••••••"
                required
                minLength={8}
                disabled={authLoading}
                autoComplete="new-password"
                className={inputCls}
              />
            </div>
          )}

          {authMsg && (
            <p className={"text-sm px-3 py-2 rounded-lg " + (authMsg.startsWith("✅") ? "bg-[var(--color-badge-success-bg)] text-[var(--color-success)]" : "bg-[var(--color-badge-danger-bg)] text-[var(--color-error)]")}>
              {authMsg}
            </p>
          )}

          <Button type="submit" variant="primary" fullWidth loading={authLoading || !email || !password || (authMode === "signup" && !passwordConfirm)} disabled={!email || !password || (authMode === "signup" && !passwordConfirm)}>
            {authMode === "signup" ? "Créer mon compte et activer" : "Me connecter et activer"}
          </Button>
          {authMode === "login" && (
            <Button type="button" variant="ghost" fullWidth onClick={() => { setForgotMode(true); setAuthMsg(""); }}>
              Mot de passe oublié
            </Button>
          )}
        </form>
        )}
      </div>
    </div>
  );
}
