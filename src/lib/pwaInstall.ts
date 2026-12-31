export const INSTALL_DISMISS_KEY = "tracko-pwa-install-dismissed";
export const INSTALL_INSTALLED_KEY = "tracko-pwa-installed";
export const INSTALL_PROMPT_EVENT = "tracko-beforeinstallprompt";
export const APP_INSTALLED_EVENT = "tracko-appinstalled";

export type InstallSurface =
  | "hidden"
  | "chromium-prompt"
  | "chromium-manual"
  | "ios-safari"
  | "ios-other";

export interface NavigatorLike {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
}

export interface WindowLike {
  matchMedia?: (query: string) => { matches: boolean };
  navigator: NavigatorLike;
}

export interface BeforeInstallPromptEventLike extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export interface ResolveInstallInput {
  standalone: boolean;
  installed: boolean;
  dismissed: boolean;
  forceOpen: boolean;
  ios: boolean;
  iosSafari: boolean;
  android: boolean;
  chromium: boolean;
  canNativeInstall: boolean;
}

export interface RelatedAppLike {
  platform?: string;
  url?: string;
  id?: string;
}

export interface RelatedAppsNavigatorLike {
  getInstalledRelatedApps?: () => Promise<RelatedAppLike[]>;
}

const IOS_OTHER_BROWSERS = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|YaBrowser/i;
const IN_APP_BROWSERS =
  /FBAN|FBAV|FB_IAB|Instagram|Line\/|Twitter|WhatsApp|Snapchat|MicroMessenger|GSA\/|LinkedInApp|Pinterest|TikTok|BytedanceWebview|musical_ly/i;

let deferredPrompt: BeforeInstallPromptEventLike | null = null;
let captureStarted = false;
let captureWindow: Window | null = null;
let onBeforeInstallPrompt: ((event: Event) => void) | null = null;
let onAppInstalled: (() => void) | null = null;

export function isStandaloneMode(win: WindowLike): boolean {
  if (win.navigator.standalone === true) return true;
  try {
    if (win.matchMedia?.("(display-mode: standalone)").matches) return true;
    if (win.matchMedia?.("(display-mode: fullscreen)").matches) return true;
    if (win.matchMedia?.("(display-mode: minimal-ui)").matches) return true;
  } catch {
    return false;
  }
  return false;
}

export function isIosDevice(nav: NavigatorLike): boolean {
  const ua = nav.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1;
}

export function isIpadDevice(nav: NavigatorLike): boolean {
  const ua = nav.userAgent || "";
  if (/iPhone|iPod/.test(ua)) return false;
  if (/iPad/.test(ua)) return true;
  return nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1;
}

export function isAndroidDevice(ua: string): boolean {
  return /Android/i.test(ua);
}

export function isInAppBrowser(ua: string): boolean {
  return IN_APP_BROWSERS.test(ua);
}

export function isIosSafari(nav: NavigatorLike): boolean {
  if (!isIosDevice(nav)) return false;
  const ua = nav.userAgent || "";
  if (IOS_OTHER_BROWSERS.test(ua) || isInAppBrowser(ua)) return false;
  return /Safari/i.test(ua);
}

export function isIosNonSafari(nav: NavigatorLike): boolean {
  return isIosDevice(nav) && !isIosSafari(nav);
}

export function isChromiumFamily(ua: string): boolean {
  if (/CriOS|FxiOS|EdgiOS|OPiOS|Firefox/i.test(ua)) return false;
  return /Chrome|Chromium|Edg|SamsungBrowser|OPR/i.test(ua);
}

export function readInstallDismissed(
  storage: Pick<Storage, "getItem"> | null | undefined,
): boolean {
  try {
    return storage?.getItem(INSTALL_DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeInstallDismissed(
  storage: Pick<Storage, "setItem"> | null | undefined,
): void {
  try {
    storage?.setItem(INSTALL_DISMISS_KEY, "1");
  } catch {
    // Mode privé ou stockage indisponible : on ignore.
  }
}

export function readInstallInstalled(
  storage: Pick<Storage, "getItem"> | null | undefined,
): boolean {
  try {
    return storage?.getItem(INSTALL_INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeInstallInstalled(
  storage: Pick<Storage, "setItem"> | null | undefined,
): void {
  try {
    storage?.setItem(INSTALL_INSTALLED_KEY, "1");
  } catch {
    // Mode privé ou stockage indisponible : on ignore.
  }
}

export function clearInstallInstalled(
  storage: Pick<Storage, "removeItem"> | null | undefined,
): void {
  try {
    storage?.removeItem(INSTALL_INSTALLED_KEY);
  } catch {
    // Mode privé ou stockage indisponible : on ignore.
  }
}

export function supportsInstalledRelatedApps(
  nav: RelatedAppsNavigatorLike | Navigator | null | undefined,
): boolean {
  return typeof (nav as RelatedAppsNavigatorLike | null | undefined)?.getInstalledRelatedApps === "function";
}

export async function detectInstalledRelatedPwa(
  nav: RelatedAppsNavigatorLike | Navigator | null | undefined,
): Promise<boolean | null> {
  const relatedNav = nav as RelatedAppsNavigatorLike | null | undefined;
  if (!supportsInstalledRelatedApps(relatedNav) || !relatedNav?.getInstalledRelatedApps) return null;
  try {
    const apps = await relatedNav.getInstalledRelatedApps();
    if (!Array.isArray(apps)) return false;
    return apps.some((app) => !app?.platform || app.platform === "webapp");
  } catch {
    return null;
  }
}

export function resolveInstallSurface(input: ResolveInstallInput): InstallSurface {
  if (input.standalone || input.installed) return "hidden";
  if (input.dismissed && !input.forceOpen) return "hidden";

  if (input.ios) {
    return input.iosSafari ? "ios-safari" : "ios-other";
  }

  if (input.canNativeInstall) return "chromium-prompt";

  if (input.android && input.chromium) return "chromium-manual";

  if (input.forceOpen && input.chromium) return "chromium-manual";

  return "hidden";
}

export function canOfferInstall(
  input: Omit<ResolveInstallInput, "dismissed" | "forceOpen">,
): boolean {
  return (
    resolveInstallSurface({
      ...input,
      dismissed: false,
      forceOpen: true,
    }) !== "hidden"
  );
}

export function getDeferredInstallPrompt(): BeforeInstallPromptEventLike | null {
  return deferredPrompt;
}

export function clearDeferredInstallPrompt(): void {
  deferredPrompt = null;
}

export function captureInstallPromptEarly(win: Window = window): void {
  if (captureStarted || typeof win.addEventListener !== "function") return;
  captureStarted = true;
  captureWindow = win;

  onBeforeInstallPrompt = (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEventLike;
    clearInstallInstalled(win.localStorage);
    win.dispatchEvent(new Event(INSTALL_PROMPT_EVENT));
  };

  onAppInstalled = () => {
    deferredPrompt = null;
    writeInstallInstalled(win.localStorage);
    win.dispatchEvent(new Event(APP_INSTALLED_EVENT));
  };

  win.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
  win.addEventListener("appinstalled", onAppInstalled);
}

export function resetInstallPromptCaptureForTests(): void {
  if (captureWindow && onBeforeInstallPrompt) {
    captureWindow.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
  }
  if (captureWindow && onAppInstalled) {
    captureWindow.removeEventListener("appinstalled", onAppInstalled);
  }
  deferredPrompt = null;
  captureStarted = false;
  captureWindow = null;
  onBeforeInstallPrompt = null;
  onAppInstalled = null;
}
