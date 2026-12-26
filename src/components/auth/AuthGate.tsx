import React, { useEffect, useState, Children } from "react";
import { supabase } from "../../services/supabase";
import { Button } from "../ui/Button";
import { GlassCard } from "../ui/GlassCard";

interface Props {
  children: React.ReactElement;
}

function authErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const lower = raw.toLowerCase();

  if (lower.includes("invalid login credentials")) {
    return "Email ou mot de passe incorrect.";
  }
  if (lower.includes("user already registered")) {
    return "Un compte existe déjà avec cet email.";
  }
  if (lower.includes("email not confirmed")) {
    return "Confirmez votre email avant de vous connecter.";
  }
  if (lower.includes("password")) {
    return "Le mot de passe doit contenir au moins 6 caractères.";
  }
  return "Connexion impossible. Vérifiez vos informations et réessayez.";
}

export default function AuthGate({ children }: Props) {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [minDelayDone, setMinDelayDone] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState("login"); // "login" | "signup"
  const [msg, setMsg] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const activeSession = data.session;
      if (activeSession?.user) {
        // Vérifier que le profil existe encore (compte non supprimé)
        const { data: profile } = await supabase
          .from("profiles")
          .select("id")
          .eq("id", activeSession.user.id)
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
      (_event: any, newSession: any) => {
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
      const trimmedEmail = email.trim();
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setMsg("Adresse email invalide. Saisissez un email complet (ex : nom@domaine.fr).");
        return;
      }
      if (password.length < 6) {
        setMsg("Le mot de passe doit contenir au moins 6 caractères.");
        return;
      }
    }

    try {
      setLoading(true);

      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        setMsg("Compte créé. Vous pouvez maintenant vous connecter.");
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

  if (!session) {
    const isSignup = mode === "signup";

    return (
      <div data-testid="login-form" className="min-h-screen flex items-center justify-center p-6 bg-[var(--color-bg)] text-[var(--color-text)]">
        <GlassCard color="violet" padding="lg" className="w-full max-w-md">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-[var(--color-accent-violet)]/20 border border-[var(--color-border-violet)] flex items-center justify-center mx-auto mb-3">
              <span className="text-xl">⏱</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight">Tracko</h1>
            <h2 className="text-lg font-bold mt-3">{isSignup ? "Créer un compte" : "Connexion"}</h2>
            <p className="text-sm text-[var(--color-text-muted)] mt-2">
              {isSignup
                ? "Créez votre espace pour suivre vos heures, bilans et acomptes."
                : "Connectez-vous pour accéder à vos heures, bilans et acomptes."}
            </p>
          </div>

          <form onSubmit={handleAuth} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-1.5">
                Email
              </label>
              <input
                className="w-full p-3 rounded-xl bg-[var(--color-field)] border border-[var(--color-border)] text-[var(--color-text)] text-base"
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
              <label htmlFor="password" className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-1.5">
                Mot de passe
              </label>
              <input
                className="w-full p-3 rounded-xl bg-[var(--color-field)] border border-[var(--color-border)] text-[var(--color-text)] text-base"
                placeholder="••••••••"
                type="password"
                name="password"
                id="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isSignup ? "new-password" : "current-password"}
              />
              {isSignup && (
                <p className="text-[10px] text-[var(--color-text-dim)] mt-1">Minimum 6 caractères</p>
              )}
            </div>

            <Button variant="primary" fullWidth loading={loading} disabled={loading} type="submit">
              {isSignup ? "Créer un compte" : "Se connecter"}
            </Button>
          </form>

          <Button
            variant="ghost"
            fullWidth
            onClick={() => {
              setMode(isSignup ? "login" : "signup");
              setMsg("");
            }}
          >
            {isSignup ? "J'ai déjà un compte" : "Créer un compte"}
          </Button>

          {msg && (
            <p className="mt-4 text-sm text-[var(--color-text-muted)]">{msg}</p>
          )}
        </GlassCard>
      </div>
    );
  }

  return React.cloneElement(Children.only(children), { user: session.user });
}
