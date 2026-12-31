import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { PwaInstallProvider } from "../../contexts/PwaInstallContext";
import { InstallPrompt } from "../../components/pwa/InstallPrompt";
import {
  INSTALL_INSTALLED_KEY,
  resetInstallPromptCaptureForTests,
} from "../../lib/pwaInstall";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36";

function defineUA(value: string) {
  Object.defineProperty(navigator, "userAgent", {
    value,
    configurable: true,
    writable: true,
  });
}

function mockMatchMedia(standalone: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: standalone && query.includes("standalone"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

function mockRelatedApps(apps: Array<{ platform?: string; url?: string }> | undefined) {
  Object.defineProperty(navigator, "getInstalledRelatedApps", {
    configurable: true,
    writable: true,
    value: apps ? vi.fn().mockResolvedValue(apps) : undefined,
  });
}

function renderPrompt() {
  return render(
    <PwaInstallProvider>
      <InstallPrompt />
    </PwaInstallProvider>,
  );
}

describe("InstallPrompt", () => {
  beforeEach(() => {
    resetInstallPromptCaptureForTests();
    localStorage.clear();
    mockMatchMedia(false);
    mockRelatedApps(undefined);
    Object.defineProperty(navigator, "standalone", {
      value: false,
      configurable: true,
    });
  });

  afterEach(() => {
    resetInstallPromptCaptureForTests();
    localStorage.clear();
    mockRelatedApps(undefined);
    defineUA("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
  });

  it("montre le guide Safari sur iPhone", () => {
    defineUA(IPHONE_SAFARI);
    renderPrompt();
    expect(screen.getByTestId("pwa-ios-guide")).toBeInTheDocument();
    expect(screen.getByText(/Puis « Sur l'écran d'accueil »/)).toBeInTheDocument();
    expect(screen.getByText(/Appuyez sur Partager/)).toBeInTheDocument();
  });

  it("demande d'ouvrir Safari hors Safari iOS", () => {
    defineUA(IPHONE_CHROME);
    renderPrompt();
    expect(screen.getByTestId("pwa-ios-open-safari")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copier le lien/i })).toBeInTheDocument();
  });

  it("montre la banniere Android avec Installer l'appli apres beforeinstallprompt", async () => {
    defineUA(ANDROID_CHROME);
    renderPrompt();

    const event = new Event("beforeinstallprompt") as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
    };
    event.prompt = vi.fn().mockResolvedValue(undefined);
    event.userChoice = Promise.resolve({ outcome: "dismissed", platform: "web" });
    window.dispatchEvent(event);

    return waitFor(() => {
      expect(screen.getByTestId("pwa-install-banner")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Installer l'appli/i })).toBeInTheDocument();
    });
  });

  it("n'affiche rien si l'appli tourne deja en standalone", () => {
    defineUA(IPHONE_SAFARI);
    mockMatchMedia(true);
    renderPrompt();
    expect(screen.queryByTestId("pwa-ios-guide")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pwa-install-banner")).not.toBeInTheDocument();
  });

  it("n'affiche plus la banniere Android dans Chrome si Tracko est deja installe", () => {
    defineUA(ANDROID_CHROME);
    localStorage.setItem(INSTALL_INSTALLED_KEY, "1");
    renderPrompt();
    expect(screen.queryByTestId("pwa-install-banner")).not.toBeInTheDocument();
  });

  it("n'affiche plus la banniere Android si getInstalledRelatedApps trouve la PWA", async () => {
    defineUA(ANDROID_CHROME);
    mockRelatedApps([{ platform: "webapp", url: "/manifest.webmanifest" }]);
    renderPrompt();

    await waitFor(() => {
      expect(localStorage.getItem(INSTALL_INSTALLED_KEY)).toBe("1");
      expect(screen.queryByTestId("pwa-install-banner")).not.toBeInTheDocument();
    });
  });
});
