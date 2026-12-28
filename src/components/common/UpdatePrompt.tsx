import { useEffect, useState } from "react";
import { registerSW } from "virtual:pwa-register";

declare const __APP_VERSION__: string;

export function UpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updateSW, setUpdateSW] = useState<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    const sw = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
      },
      onOfflineReady() {
      },
    });
    setUpdateSW(() => sw);
  }, []);

  if (!needRefresh) return null;

  const handleUpdate = () => {
    updateSW?.(true);
    window.location.reload();
  };

  return (
    <div className="fixed bottom-[calc(6.5rem+env(safe-area-inset-bottom,0px))] left-4 right-4 z-[1200] md:left-1/2 md:right-auto md:w-[min(28rem,calc(100%-2rem))] md:-translate-x-1/2">
      <div className="rounded-2xl border border-[var(--color-border-primary)] bg-[var(--color-surface)] p-4 shadow-modal backdrop-blur-card">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-primary)]/20">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--color-primary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                <polyline points="17 6 23 6 23 12" />
              </svg>
            </div>
            <div className="flex-1">
              <p className="text-sm font-black uppercase tracking-wide text-[var(--color-primary)]">
                Nouvelle version disponible
              </p>
              <p className="text-xs text-[var(--color-text-muted)]">
                Version {__APP_VERSION__}
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => setNeedRefresh(false)}
              className="flex-1 min-h-11 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-offset)] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]"
            >
              Plus tard
            </button>
            <button
              onClick={handleUpdate}
              className="flex-1 min-h-11 rounded-xl border border-[var(--color-border-primary)] bg-[var(--color-primary)] px-4 py-2.5 text-xs font-black uppercase tracking-wide text-[var(--color-bg)] transition-[opacity,background-color] duration-150 hover:opacity-90"
            >
              Mettre à jour
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
