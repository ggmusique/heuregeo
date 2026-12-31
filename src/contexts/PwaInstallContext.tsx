import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  canOfferInstall,
  captureInstallPromptEarly,
  clearDeferredInstallPrompt,
  getDeferredInstallPrompt,
  INSTALL_PROMPT_EVENT,
  isAndroidDevice,
  isChromiumFamily,
  isIosDevice,
  isIosSafari,
  isIpadDevice,
  isStandaloneMode,
  readInstallDismissed,
  resolveInstallSurface,
  writeInstallDismissed,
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

    const syncPrompt = () => setPromptEvent(getDeferredInstallPrompt());
    const onInstalled = () => {
      clearDeferredInstallPrompt();
      setPromptEvent(null);
      setStandalone(true);
      setForceOpen(false);
    };
    const onDisplayMode = () => setStandalone(isStandaloneMode(window));

    window.addEventListener(INSTALL_PROMPT_EVENT, syncPrompt);
    window.addEventListener("tracko-appinstalled", onInstalled);
    window.addEventListener("appinstalled", onInstalled);

    const media = window.matchMedia?.("(display-mode: standalone)");
    media?.addEventListener?.("change", onDisplayMode);

    syncPrompt();
    onDisplayMode();

    return () => {
      window.removeEventListener(INSTALL_PROMPT_EVENT, syncPrompt);
      window.removeEventListener("tracko-appinstalled", onInstalled);
      window.removeEventListener("appinstalled", onInstalled);
      media?.removeEventListener?.("change", onDisplayMode);
    };
  }, []);

  const surface = resolveInstallSurface({
    standalone,
    dismissed,
    forceOpen,
    ios,
    iosSafari,
    android,
    chromium,
    canNativeInstall: Boolean(promptEvent),
  });

  const canOffer = canOfferInstall({
    standalone,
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
        setStandalone(true);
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
