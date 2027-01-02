import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  APP_INSTALLED_EVENT,
  canOfferInstall,
  captureInstallPromptEarly,
  clearDeferredInstallPrompt,
  clearInstallInstalled,
  detectInstalledRelatedPwa,
  getDeferredInstallPrompt,
  INSTALL_PROMPT_EVENT,
  isAndroidDevice,
  isChromiumFamily,
  isIosDevice,
  isIosSafari,
  isIpadDevice,
  isStandaloneMode,
  readInstallDismissed,
  readInstallInstalled,
  resolveInstallSurface,
  supportsInstalledRelatedApps,
  writeInstallDismissed,
  writeInstallInstalled,
  type BeforeInstallPromptEventLike,
  type InstallSurface,
} from "../lib/pwaInstall";

export interface PwaInstallContextValue {
  surface: InstallSurface;
  canOffer: boolean;
  isIpad: boolean;
  promptEvent: BeforeInstallPromptEventLike | null;
  installing: boolean;
  copied: boolean;
  openGuide: () => void;
  dismiss: () => void;
  install: () => Promise<void>;
  copyLink: () => Promise<void>;
}

const PwaInstallContext = createContext<PwaInstallContextValue | undefined>(undefined);

function readNavigator() {
  if (typeof navigator === "undefined") {
    return { userAgent: "", platform: "", maxTouchPoints: 0, standalone: false };
  }
  return navigator as Navigator & { standalone?: boolean };
}

export function PwaInstallProvider({ children }: { children: React.ReactNode }) {
  const [standalone, setStandalone] = useState(() =>
    typeof window === "undefined" ? false : isStandaloneMode(window),
  );
  const [installed, setInstalled] = useState(() =>
    typeof window === "undefined" ? false : readInstallInstalled(window.localStorage),
  );
  const [relatedAppsChecked, setRelatedAppsChecked] = useState(() => {
    if (typeof navigator === "undefined") return true;
    if (typeof window !== "undefined" && readInstallInstalled(window.localStorage)) return true;
    return !supportsInstalledRelatedApps(navigator);
  });
  const [dismissed, setDismissed] = useState(() =>
    typeof window === "undefined" ? false : readInstallDismissed(window.localStorage),
  );
  const [forceOpen, setForceOpen] = useState(false);
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEventLike | null>(() =>
    getDeferredInstallPrompt(),
  );
  const [installing, setInstalling] = useState(false);
  const [copied, setCopied] = useState(false);

  const nav = readNavigator();
  const ios = isIosDevice(nav);
  const iosSafari = isIosSafari(nav);
  const android = isAndroidDevice(nav.userAgent || "");
  const chromium = isChromiumFamily(nav.userAgent || "");
  const isIpad = isIpadDevice(nav);

  useEffect(() => {
    captureInstallPromptEarly(window);

    const syncPrompt = () => {
      const nextPrompt = getDeferredInstallPrompt();
      setPromptEvent(nextPrompt);
      if (nextPrompt) {
        clearInstallInstalled(window.localStorage);
        setInstalled(false);
      }
    };
    const onInstalled = () => {
      writeInstallInstalled(window.localStorage);
      clearDeferredInstallPrompt();
      setPromptEvent(null);
      setInstalled(true);
      setForceOpen(false);
    };
    const onDisplayMode = () => setStandalone(isStandaloneMode(window));

    window.addEventListener(INSTALL_PROMPT_EVENT, syncPrompt);
    window.addEventListener(APP_INSTALLED_EVENT, onInstalled);
    window.addEventListener("appinstalled", onInstalled);

    const media = window.matchMedia?.("(display-mode: standalone)");
    media?.addEventListener?.("change", onDisplayMode);

    syncPrompt();
    onDisplayMode();

    let cancelled = false;
    void detectInstalledRelatedPwa(navigator).then((detected) => {
      if (cancelled) return;
      if (detected === true) {
        writeInstallInstalled(window.localStorage);
        setInstalled(true);
        setForceOpen(false);
      } else if (detected === false && isAndroidDevice(navigator.userAgent || "")) {
        // Desktop Chrome < 140 returns [] even when the PWA is installed; only Android is reliable.
        clearInstallInstalled(window.localStorage);
        setInstalled(false);
      }
      setRelatedAppsChecked(true);
    });

    return () => {
      cancelled = true;
      window.removeEventListener(INSTALL_PROMPT_EVENT, syncPrompt);
      window.removeEventListener(APP_INSTALLED_EVENT, onInstalled);
      window.removeEventListener("appinstalled", onInstalled);
      media?.removeEventListener?.("change", onDisplayMode);
    };
  }, []);

  const surface = !relatedAppsChecked
    ? "hidden"
    : resolveInstallSurface({
        standalone,
        installed,
        dismissed,
        forceOpen,
        ios,
        iosSafari,
        android,
        chromium,
        canNativeInstall: Boolean(promptEvent),
      });

  const canOffer =
    relatedAppsChecked &&
    canOfferInstall({
      standalone,
      installed,
      ios,
      iosSafari,
      android,
      chromium,
      canNativeInstall: Boolean(promptEvent),
    });

  const openGuide = useCallback(() => {
    setForceOpen(true);
  }, []);

  const dismiss = useCallback(() => {
    writeInstallDismissed(window.localStorage);
    setDismissed(true);
    setForceOpen(false);
  }, []);

  const install = useCallback(async () => {
    const event = promptEvent ?? getDeferredInstallPrompt();
    if (!event) return;
    setInstalling(true);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      clearDeferredInstallPrompt();
      setPromptEvent(null);
      if (choice.outcome === "accepted") {
        writeInstallInstalled(window.localStorage);
        setInstalled(true);
        setForceOpen(false);
      }
    } finally {
      setInstalling(false);
    }
  }, [promptEvent]);

  const copyLink = useCallback(async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }, []);

  const value = useMemo<PwaInstallContextValue>(
    () => ({
      surface,
      canOffer,
      isIpad,
      promptEvent,
      installing,
      copied,
      openGuide,
      dismiss,
      install,
      copyLink,
    }),
    [surface, canOffer, isIpad, promptEvent, installing, copied, openGuide, dismiss, install, copyLink],
  );

  return <PwaInstallContext.Provider value={value}>{children}</PwaInstallContext.Provider>;
}

export function usePwaInstall(): PwaInstallContextValue {
  const ctx = useContext(PwaInstallContext);
  if (!ctx) {
    throw new Error("usePwaInstall must be used within a PwaInstallProvider");
  }
  return ctx;
}
