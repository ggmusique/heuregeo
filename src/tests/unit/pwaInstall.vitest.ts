import { describe, expect, it } from "vitest";
import {
  canOfferInstall,
  clearInstallInstalled,
  detectInstalledRelatedPwa,
  readInstallInstalled,
  resolveInstallSurface,
  writeInstallInstalled,
  INSTALL_INSTALLED_KEY,
} from "../../lib/pwaInstall";

const androidTab = {
  standalone: false,
  installed: false,
  dismissed: false,
  forceOpen: false,
  ios: false,
  iosSafari: false,
  android: true,
  chromium: true,
  canNativeInstall: false,
};

describe("pwaInstall installed state", () => {
  it("masque le repli Android dans un onglet si l'appli est deja installee", () => {
    expect(resolveInstallSurface(androidTab)).toBe("chromium-manual");
    expect(resolveInstallSurface({ ...androidTab, installed: true, forceOpen: true })).toBe("hidden");
    expect(
      canOfferInstall({
        standalone: false,
        installed: true,
        ios: false,
        iosSafari: false,
        android: true,
        chromium: true,
        canNativeInstall: false,
      }),
    ).toBe(false);
  });

  it("ne masque pas le guide iPhone tant que l'appli n'est pas installee", () => {
    expect(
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
    ).toBe("ios-safari");
  });

  it("masque toujours l'UI en mode standalone", () => {
    expect(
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
    ).toBe("hidden");
  });

  it("memorise puis efface l'etat installe", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    };

    expect(readInstallInstalled(storage)).toBe(false);
    writeInstallInstalled(storage);
    expect(store.get(INSTALL_INSTALLED_KEY)).toBe("1");
    expect(readInstallInstalled(storage)).toBe(true);
    clearInstallInstalled(storage);
    expect(readInstallInstalled(storage)).toBe(false);
  });

  it("detecte une PWA via getInstalledRelatedApps", async () => {
    await expect(detectInstalledRelatedPwa({})).resolves.toBeNull();
    await expect(
      detectInstalledRelatedPwa({
        getInstalledRelatedApps: async () => [{ platform: "webapp", url: "/manifest.webmanifest" }],
      }),
    ).resolves.toBe(true);
    await expect(
      detectInstalledRelatedPwa({
        getInstalledRelatedApps: async () => [],
      }),
    ).resolves.toBe(false);
  });
});
