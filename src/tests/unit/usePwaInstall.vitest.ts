import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { PwaInstallProvider, usePwaInstall } from "../../contexts/PwaInstallContext";
import {
  INSTALL_DISMISS_KEY,
  resetInstallPromptCaptureForTests,
} from "../../lib/pwaInstall";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36";

function wrapper({ children }: { children: ReactNode }) {
  return createElement(PwaInstallProvider, null, children);
}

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

describe("usePwaInstall", () => {
  beforeEach(() => {
    resetInstallPromptCaptureForTests();
    localStorage.clear();
    mockMatchMedia(false);
    Object.defineProperty(navigator, "standalone", {
      value: false,
      configurable: true,
    });
  });

  afterEach(() => {
    resetInstallPromptCaptureForTests();
    localStorage.clear();
    defineUA("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
  });

  it("affiche le guide iPhone Safari", () => {
    defineUA(IPHONE_SAFARI);
    const { result } = renderHook(() => usePwaInstall(), { wrapper });
    expect(result.current.surface).toBe("ios-safari");
    expect(result.current.canOffer).toBe(true);
  });

  it("masque tout en mode standalone", () => {
    defineUA(IPHONE_SAFARI);
    mockMatchMedia(true);
    const { result } = renderHook(() => usePwaInstall(), { wrapper });
    expect(result.current.surface).toBe("hidden");
    expect(result.current.canOffer).toBe(false);
  });

  it("memorise le refus et permet de rouvrir le guide", () => {
    defineUA(IPHONE_SAFARI);
    const { result } = renderHook(() => usePwaInstall(), { wrapper });

    act(() => {
      result.current.dismiss();
    });

    expect(localStorage.getItem(INSTALL_DISMISS_KEY)).toBe("1");
    expect(result.current.surface).toBe("hidden");
    expect(result.current.canOffer).toBe(true);

    act(() => {
      result.current.openGuide();
    });

    expect(result.current.surface).toBe("ios-safari");
  });

  it("passe en invite native Android quand beforeinstallprompt arrive", () => {
    defineUA(ANDROID_CHROME);
    const { result } = renderHook(() => usePwaInstall(), { wrapper });
    expect(result.current.surface).toBe("chromium-manual");

    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = new Event("beforeinstallprompt") as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
    };
    event.prompt = prompt;
    event.userChoice = Promise.resolve({ outcome: "accepted", platform: "web" });

    act(() => {
      window.dispatchEvent(event);
    });

    expect(result.current.surface).toBe("chromium-prompt");
    expect(result.current.promptEvent).toBeTruthy();
  });
});
