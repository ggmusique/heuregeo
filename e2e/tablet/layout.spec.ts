// e2e/tablet/layout.spec.ts
// Régressions tablette : overflow, champs 16px, cibles 44px, dashboard 2 colonnes.

import { test, expect } from "@playwright/test";
import { waitForAppReady } from "../helpers/navigation";
import { captureScreen } from "../helpers/screenshot";

test.describe("Layout tablette", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await waitForAppReady(page);
  });

  test("1. Pas d'overflow horizontal sur iPad", async ({ page }, testInfo) => {
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(overflow, "Overflow horizontal détecté sur tablette").toBe(false);
    await captureScreen(page, "tablet-home-overflow", testInfo);
  });

  test("2. Les champs visibles ont une police d'au moins 16px", async ({ page }) => {
    const isAuthenticated = await page
      .locator('[data-testid="app-shell"]')
      .isVisible()
      .catch(() => false);

    if (!isAuthenticated) {
      test.skip(true, "Session absente — champs authentifiés non testables");
      return;
    }

    const smallFields = await page.evaluate(() => {
      return Array.from(document.querySelectorAll("input, select, textarea"))
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          const type = (el as HTMLInputElement).type;
          if (rect.width === 0 || rect.height === 0) return false;
          if (["checkbox", "radio", "hidden", "range", "file"].includes(type)) return false;
          return parseFloat(getComputedStyle(el).fontSize) < 16;
        })
        .map((el) => ({
          tag: el.tagName,
          fontSize: getComputedStyle(el).fontSize,
        }));
    });

    expect(smallFields, `Champs tablette < 16px: ${JSON.stringify(smallFields)}`).toHaveLength(0);
  });

  test("3. Dashboard tablette : KPI en 2 colonnes, pas d'overflow", async ({ page }, testInfo) => {
    const isAuthenticated = await page
      .locator('[data-testid="app-shell"]')
      .isVisible()
      .catch(() => false);

    if (!isAuthenticated) {
      test.skip(true, "Session absente");
      return;
    }

    await page.locator('[data-testid="mobile-navbar"]').getByRole("button", { name: /dashboard/i }).click();
    const kpis = page.locator(".dashboard-kpis");
    await expect(kpis).toBeVisible({ timeout: 8_000 });

    const columns = await kpis.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    expect(columns, "Les KPI tablette doivent être en 2 colonnes").toBe(2);

    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(overflow, "Overflow dashboard tablette").toBe(false);
    await captureScreen(page, "tablet-dashboard", testInfo);
  });

  test("4. Agenda : boutons précédent/suivant au moins 44px", async ({ page }) => {
    const isAuthenticated = await page
      .locator('[data-testid="app-shell"]')
      .isVisible()
      .catch(() => false);

    if (!isAuthenticated) {
      test.skip(true, "Session absente");
      return;
    }

    await page.getByRole("button", { name: "Menu" }).click();
    const agenda = page.getByRole("button", { name: /agenda/i });
    if (!(await agenda.isVisible().catch(() => false))) {
      test.skip(true, "Agenda non disponible pour ce compte");
      return;
    }
    await agenda.click();

    const prev = page.getByRole("button", { name: "Précédent" });
    await expect(prev).toBeVisible({ timeout: 8_000 });
    const box = await prev.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
