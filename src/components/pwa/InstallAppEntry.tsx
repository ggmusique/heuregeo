import { usePwaInstall } from "../../contexts/PwaInstallContext";

interface InstallAppEntryProps {
  variant?: "settings" | "drawer" | "login";
}

export function InstallAppEntry({ variant = "settings" }: InstallAppEntryProps) {
  const { canOffer, surface, openGuide } = usePwaInstall();

  if (!canOffer) return null;
  if (variant === "login" && surface !== "hidden") return null;

  if (variant === "drawer") {
    return (
      <button
        type="button"
        data-testid="pwa-install-drawer"
        onClick={openGuide}
        className="mt-1 flex w-full items-center gap-3 rounded-[22px] border border-[var(--color-border)] bg-[var(--color-surface-offset)] px-4 py-4 text-[13px] font-black uppercase tracking-widest text-[var(--color-text)] transition-transform active:scale-[0.98]"
      >
        <span className="text-[20px] leading-none">📲</span>
        <span>Installer l'appli</span>
      </button>
    );
  }

  if (variant === "login") {
    return (
      <button
        type="button"
        data-testid="pwa-install-login"
        onClick={openGuide}
        className="mt-3 w-full text-center text-sm font-bold text-[var(--color-primary)] transition-opacity hover:opacity-80"
      >
        Installer l'appli sur l'écran d'accueil
      </button>
    );
  }

  return (
    <div
      data-testid="pwa-install-settings"
      className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-offset)] p-5"
    >
      <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-[var(--color-accent-violet)]">
        Application
      </p>
      <p className="text-sm text-[var(--color-text-muted)]">
        Ajoutez Tracko sur l'écran d'accueil pour l'ouvrir comme une vraie appli, sans passer par le navigateur.
      </p>
      <button
        type="button"
        onClick={openGuide}
        className="mt-4 min-h-11 w-full rounded-xl border border-[var(--color-border-primary)] bg-[var(--color-primary)] px-4 py-2.5 text-xs font-black uppercase tracking-wide text-[var(--color-bg)] transition-opacity duration-150 hover:opacity-90"
      >
        Installer l'appli
      </button>
    </div>
  );
}
