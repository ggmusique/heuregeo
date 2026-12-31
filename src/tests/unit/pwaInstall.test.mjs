import test from "node:test";
import assert from "node:assert/strict";
import {
  canOfferInstall,
  clearInstallInstalled,
  detectInstalledRelatedPwa,
  isAndroidDevice,
  isChromiumFamily,
  isInAppBrowser,
  isIosDevice,
  isIosNonSafari,
  isIosSafari,
  isIpadDevice,
  isStandaloneMode,
  readInstallDismissed,
  readInstallInstalled,
  resolveInstallSurface,
  writeInstallDismissed,
  writeInstallInstalled,
  INSTALL_DISMISS_KEY,
  INSTALL_INSTALLED_KEY,
} from "../../lib/pwaInstall.ts";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";
const IPHONE_WHATSAPP =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/24.1.78";
const IPAD_SAFARI =
  "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36";
const DESKTOP_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Safari/537.36";
const DESKTOP_FIREFOX =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0";

test("isIosDevice reconnait iPhone, iPad et iPadOS", () => {
  assert.equal(isIosDevice({ userAgent: IPHONE_SAFARI }), true);
  assert.equal(isIosDevice({ userAgent: IPAD_SAFARI }), true);
  assert.equal(
    isIosDevice({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 5 }),
    true,
  );
  assert.equal(isIosDevice({ userAgent: ANDROID_CHROME, platform: "Linux armv8l", maxTouchPoints: 5 }), false);
});

test("isIpadDevice distingue iPad et iPhone", () => {
  assert.equal(isIpadDevice({ userAgent: IPAD_SAFARI }), true);
  assert.equal(isIpadDevice({ userAgent: IPHONE_SAFARI }), false);
  assert.equal(
    isIpadDevice({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 5 }),
    true,
  );
});

test("isIosSafari est vrai uniquement pour Safari iOS", () => {
  assert.equal(isIosSafari({ userAgent: IPHONE_SAFARI }), true);
  assert.equal(isIosSafari({ userAgent: IPHONE_CHROME }), false);
  assert.equal(isIosSafari({ userAgent: IPHONE_WHATSAPP }), false);
  assert.equal(isIosNonSafari({ userAgent: IPHONE_CHROME }), true);
  assert.equal(isIosNonSafari({ userAgent: IPHONE_SAFARI }), false);
});

test("isInAppBrowser detecte WhatsApp et Facebook", () => {
  assert.equal(isInAppBrowser(IPHONE_WHATSAPP), true);
  assert.equal(isInAppBrowser("Mozilla/5.0 FBAN/FBIOS FBAV/400.0"), true);
  assert.equal(isInAppBrowser(IPHONE_SAFARI), false);
});

test("isAndroidDevice et isChromiumFamily", () => {
  assert.equal(isAndroidDevice(ANDROID_CHROME), true);
  assert.equal(isChromiumFamily(ANDROID_CHROME), true);
  assert.equal(isChromiumFamily(DESKTOP_CHROME), true);
  assert.equal(isChromiumFamily(IPHONE_CHROME), false);
  assert.equal(isChromiumFamily(DESKTOP_FIREFOX), false);
});

test("isStandaloneMode lit display-mode et navigator.standalone", () => {
  assert.equal(
    isStandaloneMode({
      navigator: { userAgent: IPHONE_SAFARI, standalone: true },
    }),
    true,
  );
  assert.equal(
    isStandaloneMode({
      navigator: { userAgent: ANDROID_CHROME },
      matchMedia: (query) => ({ matches: query.includes("standalone") }),
    }),
    true,
  );
  assert.equal(
    isStandaloneMode({
      navigator: { userAgent: ANDROID_CHROME },
      matchMedia: () => ({ matches: false }),
    }),
    false,
  );
});

test("resolveInstallSurface masque l'UI si l'appli est deja installee", () => {
  assert.equal(
    resolveInstallSurface({
      standalone: true,
      installed: false,
      dismissed: false,
      forceOpen: true,
      ios: true,
      iosSafari: true,
      android: false,
      chromium: false,
      canNativeInstall: false,
    }),
    "hidden",
  );
});

test("resolveInstallSurface masque le repli Android si l'appli est deja installee", () => {
  assert.equal(
    resolveInstallSurface({
      standalone: false,
      installed: true,
      dismissed: false,
      forceOpen: true,
      ios: false,
      iosSafari: false,
      android: true,
      chromium: true,
      canNativeInstall: false,
    }),
    "hidden",
  );
});

test("resolveInstallSurface masque l'UI apres un refus, sauf reouverture", () => {
  const base = {
    standalone: false,
    installed: false,
    dismissed: true,
    ios: false,
    iosSafari: false,
    android: true,
    chromium: true,
    canNativeInstall: true,
  };
  assert.equal(resolveInstallSurface({ ...base, forceOpen: false }), "hidden");
  assert.equal(resolveInstallSurface({ ...base, forceOpen: true }), "chromium-prompt");
});

test("resolveInstallSurface choisit le bon guide selon la plateforme", () => {
  assert.equal(
    resolveInstallSurface({
      standalone: false,
      installed: false,
      dismissed: false,
      forceOpen: false,
      ios: true,
      iosSafari: true,
      android: false,
      chromium: false,
      canNativeInstall: false,
    }),
    "ios-safari",
  );
  assert.equal(
    resolveInstallSurface({
      standalone: false,
      installed: false,
      dismissed: false,
      forceOpen: false,
      ios: true,
      iosSafari: false,
      android: false,
      chromium: false,
      canNativeInstall: false,
    }),
    "ios-other",
  );
  assert.equal(
    resolveInstallSurface({
      standalone: false,
      installed: false,
      dismissed: false,
      forceOpen: false,
      ios: false,
      iosSafari: false,
      android: true,
      chromium: true,
      canNativeInstall: true,
    }),
    "chromium-prompt",
  );
  assert.equal(
    resolveInstallSurface({
      standalone: false,
      installed: false,
      dismissed: false,
      forceOpen: false,
      ios: false,
      iosSafari: false,
      android: true,
      chromium: true,
      canNativeInstall: false,
    }),
    "chromium-manual",
  );
});

test("canOfferInstall reste vrai apres un refus pour retrouver le guide", () => {
  assert.equal(
    canOfferInstall({
      standalone: false,
      installed: false,
      ios: true,
      iosSafari: true,
      android: false,
      chromium: false,
      canNativeInstall: false,
    }),
    true,
  );
  assert.equal(
    canOfferInstall({
      standalone: true,
      installed: false,
      ios: true,
      iosSafari: true,
      android: false,
      chromium: false,
      canNativeInstall: false,
    }),
    false,
  );
  assert.equal(
    canOfferInstall({
      standalone: false,
      installed: true,
      ios: false,
      iosSafari: false,
      android: true,
      chromium: true,
      canNativeInstall: false,
    }),
    false,
  );
});

test("le refus d'installation est memorise dans le stockage", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
  assert.equal(readInstallDismissed(storage), false);
  writeInstallDismissed(storage);
  assert.equal(store.get(INSTALL_DISMISS_KEY), "1");
  assert.equal(readInstallDismissed(storage), true);
});

test("l'etat installe est memorise puis peut etre efface", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
  assert.equal(readInstallInstalled(storage), false);
  writeInstallInstalled(storage);
  assert.equal(store.get(INSTALL_INSTALLED_KEY), "1");
  assert.equal(readInstallInstalled(storage), true);
  clearInstallInstalled(storage);
  assert.equal(readInstallInstalled(storage), false);
});

test("detectInstalledRelatedPwa reconnait une PWA webapp installee", async () => {
  assert.equal(await detectInstalledRelatedPwa({}), null);
  assert.equal(
    await detectInstalledRelatedPwa({
      getInstalledRelatedApps: async () => [{ platform: "webapp", url: "/manifest.webmanifest" }],
    }),
    true,
  );
  assert.equal(
    await detectInstalledRelatedPwa({
      getInstalledRelatedApps: async () => [],
    }),
    false,
  );
  assert.equal(
    await detectInstalledRelatedPwa({
      getInstalledRelatedApps: async () => {
        throw new Error("unsupported");
      },
    }),
    null,
  );
});
