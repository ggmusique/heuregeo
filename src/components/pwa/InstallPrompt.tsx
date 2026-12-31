import { useEffect, useState } from "react";
import { Button } from "../ui/Button";
import { usePwaInstall } from "../../contexts/PwaInstallContext";

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="M8 7l4-4 4 4" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}

function HomePlusIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

function PhoneInstallIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M12 8v6" />
      <path d="M9.5 12.5L12 15l2.5-2.5" />
    </svg>
  );
}

function useInAppShell(): boolean {
  const [inApp, setInApp] = useState(false);

  useEffect(() => {
    const update = () => {
      setInApp(Boolean(document.querySelector("[data-testid='app-shell']")));
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return inApp;
}

export function InstallPrompt() {
  const { surface, isIpad, installing, copied, dismiss, install, copyLink } = usePwaInstall();
  const inApp = useInAppShell();

  if (surface === "hidden") return null;

  const bottomClass = inApp
    ? "bottom-[calc(6.5rem+env(safe-area-inset-bottom,0px))]"
    : "bottom-[calc(1rem+env(safe-area-inset-bottom,0px))]";

  if (surface === "chromium-prompt" || surface === "chromium-manual") {
    const canNativeInstall = surface === "chromium-prompt";
    return (
      <div
        data-testid="pwa-install-banner"
        className={`fixed left-4 right-4 z-[1100] md:left-1/2 md:right-auto md:w-[min(28rem,calc(100%-2rem))] md:-translate-x-1/2 ${bottomClass}`}
      >
        <div className="rounded-2xl border border-[var(--color-border-primary)] bg-[var(--color-surface)] p-4 shadow-modal backdrop-blur-card">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-primary)]/15 text-[var(--color-primary)]">
              <PhoneInstallIcon />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black text-[var(--color-text)]">Installer Tracko</p>
              <p className="mt-1 text-sm leading-snug text-[var(--color-text-muted)]">
                {canNativeInstall
                  ? "Ajoutez l'appli sur l'écran d'accueil. Un seul appui suffit."
                  : "Ouvrez le menu du navigateur, puis touchez « Installer l'application » ou « Ajouter à l'écran d'accueil »."}
              </p>
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={dismiss}
              className="min-h-11 flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-offset)] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)] transition-colors duration-150 hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]"
            >
              Plus tard
            </button>
            {canNativeInstall ? (
              <button
                type="button"
                onClick={() => void install()}
                disabled={installing}
                className="min-h-11 flex-1 rounded-xl border border-[var(--color-border-primary)] bg-[var(--color-primary)] px-4 py-2.5 text-xs font-black uppercase tracking-wide text-[var(--color-bg)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
              >
                {installing ? "Installation…" : "Installer l'appli"}
              </button>
            ) : (
              <button
                type="button"
                onClick={dismiss}
                className="min-h-11 flex-1 rounded-xl border border-[var(--color-border-primary)] bg-[var(--color-primary)] px-4 py-2.5 text-xs font-black uppercase tracking-wide text-[var(--color-bg)] transition-opacity duration-150 hover:opacity-90"
              >
                J'ai compris
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const safariGuide = surface === "ios-safari";

  return (
    <div
      data-testid={safariGuide ? "pwa-ios-guide" : "pwa-ios-open-safari"}
      className="fixed inset-0 z-[1100] flex items-end justify-center sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-title"
    >
      <button
        type="button"
        aria-label="Fermer"
        onClick={dismiss}
        className="absolute inset-0 bg-[var(--color-overlay)] backdrop-blur-overlay"
      />

      <div className="relative w-full max-w-md rounded-t-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-modal backdrop-blur-modal sm:rounded-[var(--radius-xl)] sm:pb-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p id="pwa-install-title" className="text-base font-black text-[var(--color-text)]">
              {safariGuide ? "Mettre Tracko sur l'écran d'accueil" : "Ouvrir le lien dans Safari"}
            </p>
            <p className="mt-1 text-sm leading-snug text-[var(--color-text-muted)]">
              {safariGuide
                ? "Deux gestes simples, comme pour une photo."
                : "Sur iPhone et iPad, l'installation se fait uniquement depuis Safari."}
            </p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Fermer"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-hover)] text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-text)]"
          >
            <span className="text-lg leading-none">✕</span>
          </button>
        </div>

        {safariGuide ? (
          <ol className="space-y-3">
            <li className="flex gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-offset)] p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] text-sm font-black text-[var(--color-bg)]">
                1
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[var(--color-text)]">Appuyez sur Partager</p>
                <p className="mt-0.5 text-sm text-[var(--color-text-muted)]">
                  {isIpad
                    ? "Le bouton est en haut de l'écran, à droite."
                    : "Le bouton est en bas de l'écran, au centre."}
                </p>
                <div className="mt-3 flex items-center gap-3 text-[var(--color-primary)]">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--color-border-primary)] bg-[var(--color-surface)]">
                    <ShareIcon />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wide">
                    {isIpad ? "En haut ↑" : "En bas ↓"}
                  </span>
                </div>
              </div>
            </li>
            <li className="flex gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-offset)] p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] text-sm font-black text-[var(--color-bg)]">
                2
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[var(--color-text)]">Puis « Sur l'écran d'accueil »</p>
                <p className="mt-0.5 text-sm text-[var(--color-text-muted)]">
                  Faites défiler la liste, touchez cette ligne, puis Ajouter.
                </p>
                <div className="mt-3 flex items-center gap-3 text-[var(--color-primary)]">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--color-border-primary)] bg-[var(--color-surface)]">
                    <HomePlusIcon />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wide">Sur l'écran d'accueil</span>
                </div>
              </div>
            </li>
          </ol>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-offset)] p-4">
              <p className="text-sm leading-snug text-[var(--color-text)]">
                1. Copiez le lien ci-dessous.
              </p>
              <p className="mt-2 text-sm leading-snug text-[var(--color-text)]">
                2. Ouvrez Safari, collez le lien, puis ajoutez Tracko à l'écran d'accueil.
              </p>
            </div>
            <p className="break-all rounded-xl border border-[var(--color-border)] bg-[var(--color-field)] px-3 py-2 text-xs text-[var(--color-text-muted)]">
              {typeof window !== "undefined" ? window.location.href : ""}
            </p>
            <Button variant="primary" fullWidth onClick={() => void copyLink()}>
              {copied ? "Lien copié" : "Copier le lien"}
            </Button>
          </div>
        )}

        <button
          type="button"
          onClick={dismiss}
          className="mt-4 min-h-11 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-offset)] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)] transition-colors duration-150 hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]"
        >
          Plus tard
        </button>
      </div>
    </div>
  );
}
