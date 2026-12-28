import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearChunkReloadFlag,
  importWithRetry,
  isChunkLoadError,
  reloadOnceForChunkError,
} from "../../lib/lazyWithRetry";

describe("lazyWithRetry", () => {
  const reload = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    reload.mockReset();
    vi.stubGlobal("location", { ...window.location, reload });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("reconnaît une erreur de chunk obsolète", () => {
    expect(isChunkLoadError(new Error("Failed to fetch dynamically imported module"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Unexpected token '<'"))).toBe(true);
    expect(isChunkLoadError(new Error("Patron introuvable"))).toBe(false);
  });

  it("recharge une seule fois puis laisse l'erreur remonter", async () => {
    const chunkError = new Error("Failed to fetch dynamically imported module");

    const pending = importWithRetry(() => Promise.reject(chunkError));
    await Promise.resolve();
    expect(reload).toHaveBeenCalledTimes(1);

    await expect(importWithRetry(() => Promise.reject(chunkError))).rejects.toThrow(
      "Failed to fetch dynamically imported module",
    );
    expect(reload).toHaveBeenCalledTimes(1);
    void pending;
  });

  it("n'avale pas une erreur métier", async () => {
    await expect(importWithRetry(() => Promise.reject(new Error("RLS")))).rejects.toThrow("RLS");
    expect(reload).not.toHaveBeenCalled();
  });

  it("autorise un nouveau rechargement après un démarrage réussi", () => {
    expect(reloadOnceForChunkError()).toBe(true);
    expect(reloadOnceForChunkError()).toBe(false);
    clearChunkReloadFlag();
    expect(reloadOnceForChunkError()).toBe(true);
  });
});
