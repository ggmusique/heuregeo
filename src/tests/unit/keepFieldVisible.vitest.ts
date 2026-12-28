import { afterEach, describe, expect, it, vi } from "vitest";
import { keepFieldVisible, resizeTextarea } from "../../lib/keepFieldVisible";

describe("keepFieldVisible", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("agrandit le textarea pour montrer tout le texte", () => {
    const textarea = document.createElement("textarea");
    Object.defineProperty(textarea, "scrollHeight", { configurable: true, value: 96 });
    resizeTextarea(textarea);
    expect(textarea.style.height).toBe("96px");
  });

  it("fait descendre la page si le champ est sous le clavier", () => {
    const scrollBy = vi.fn();
    vi.stubGlobal("scrollBy", scrollBy);
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("visualViewport", {
      offsetTop: 0,
      height: 420,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    const field = document.createElement("textarea");
    field.getBoundingClientRect = () =>
      ({
        top: 460,
        bottom: 540,
        left: 0,
        right: 300,
        width: 300,
        height: 80,
        x: 0,
        y: 460,
        toJSON: () => ({}),
      }) as DOMRect;

    keepFieldVisible(field, 20);
    expect(scrollBy).toHaveBeenCalledWith(0, 140);
  });
});
