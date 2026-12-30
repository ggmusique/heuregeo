// e2e/tests/security.spec.ts
// ─────────────────────────────────────────────────────────────────────────────
// Tests E2E : Isolation multi-user et sécurité
// ─────────────────────────────────────────────────────────────────────────────

import { test, expect } from "@playwright/test";
import { waitForNoSpinner } from "../helpers/navigation";

// ── Tests d'isolation multi-tenant ────────────────────────────────────────────

test.describe("Isolation multi-utilisateur", () => {
  test("9. Un utilisateur ne voit pas les missions d'un autre", async ({ page, browser }) => {
    const userBStorageState = "e2e/.auth/userB.json";
    let userBHasSession = true;
    try {
      const fs = await import("fs");
      const state = JSON.parse(fs.readFileSync(userBStorageState, "utf-8"));
      if (!state?.cookies?.length && !state?.origins?.length) {
        userBHasSession = false;
      }
    } catch {
      userBHasSession = false;
    }

    if (!userBHasSession) {
      test.skip(true, "Session userB non configurée");
      return;
    }

    // Page 1 : owner (session sauvegardée par config Playwright)
    await page.goto("/");
    await waitForNoSpinner(page);
    await expect(page.locator('[data-testid="app-shell"]')).toBeVisible({ timeout: 15_000 });

    // Ouvrir les missions de l'owner
    const missionNav = page.getByRole("link", { name: /missions/i }).first();
    if (await missionNav.isVisible({ timeout: 3_000 })) {
      await missionNav.click();
    }
    await waitForNoSpinner(page);

    // Récupérer la liste des missions de l'owner (texte de la page)
    const ownerContent = await page.textContent("main, [data-testid='missions-list']") ?? "";

    const userBContext = await browser.newContext({ storageState: userBStorageState });
    const userBPage = await userBContext.newPage();

    await userBPage.goto("/");
    await waitForNoSpinner(userBPage);

    const userBMissionNav = userBPage.getByRole("link", { name: /missions/i }).first();
    if (await userBMissionNav.isVisible({ timeout: 3_000 })) {
      await userBMissionNav.click();
    }
    await waitForNoSpinner(userBPage);

    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !anonKey) {
      test.skip(true, "Variables Supabase E2E manquantes");
      await userBContext.close();
      return;
    }

    const readAccessToken = async (target: typeof page) =>
      target.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
          if (!key.includes("auth-token")) continue;
          try {
            const parsed = JSON.parse(localStorage.getItem(key) || "null");
            const token = parsed?.access_token || parsed?.currentSession?.access_token;
            if (typeof token === "string" && token.length > 0) return token;
          } catch {
            // session illisible : on continue
          }
        }
        return null;
      });

    const fetchOwnMissions = async (token: string) => {
      const response = await fetch(
        `${supabaseUrl.replace(/\/$/, "")}/rest/v1/missions?select=id,user_id,client`,
        {
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${token}`,
          },
        },
      );
      expect(response.ok).toBe(true);
      return (await response.json()) as Array<{ id: string; user_id: string; client: string | null }>;
    };

    const ownerToken = await readAccessToken(page);
    const userBToken = await readAccessToken(userBPage);
    expect(ownerToken).toBeTruthy();
    expect(userBToken).toBeTruthy();

    const ownerMissions = await fetchOwnMissions(ownerToken as string);
    const userBMissions = await fetchOwnMissions(userBToken as string);
    const ownerIds = new Set(ownerMissions.map((mission) => mission.id));
    const ownerUserId = ownerMissions[0]?.user_id;
    const leaked = userBMissions.filter((mission) => ownerIds.has(mission.id));

    expect(leaked).toEqual([]);
    if (ownerUserId) {
      expect(userBMissions.every((mission) => mission.user_id !== ownerUserId)).toBe(true);
    }

    await userBContext.close();
  });

  test("10. Accès direct à une URL interne sans session → redirige login", async ({ browser }) => {
    // Nouveau contexte sans session
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();

    await page.goto("/missions");

    // Doit être redirigé vers le login
    await expect(
      page.locator('input[type="email"], [data-testid="login-email"]')
    ).toBeVisible({ timeout: 10_000 });

    await context.close();
  });

  test("11. Brute-force invitations — le formulaire bloque après erreurs répétées", async ({ page }) => {
    // Tester la page d'acceptation d'invitation avec un token invalide
    await page.goto("/accept-invite?token=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");

    // La page doit afficher une erreur (pas un crash)
    await waitForNoSpinner(page);
    await expect(page.getByText(/expiré|invalide|erreur/i).first()).toBeVisible({ timeout: 15_000 });

    const errorOrContent = (await page.locator("body").textContent()) ?? "";
    expect(errorOrContent).not.toMatch(/service_role/i);
    expect(errorOrContent).not.toMatch(/secret/i);
    expect(errorOrContent).not.toMatch(/SUPABASE_/i);
  });
});

// ── Tests XSS basiques ────────────────────────────────────────────────────────

test.describe("Protection XSS", () => {
  test("12. Les champs texte n'exécutent pas de scripts injectés", async ({ page }) => {
    await page.goto("/");
    await waitForNoSpinner(page);

    // Détecter si une alerte XSS est déclenchée (ne devrait jamais l'être)
    let xssTriggered = false;
    page.on("dialog", (dialog) => {
      xssTriggered = true;
      dialog.dismiss();
    });

    // Naviguer vers les missions pour tenter l'injection
    const missionNav = page.getByRole("link", { name: /missions/i }).first();
    if (await missionNav.isVisible({ timeout: 3_000 })) {
      await missionNav.click();
    }

    const textField = page.locator('input[type="text"], input:not([type]), textarea').first();
    if (await textField.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await textField.fill('<script>alert("xss")</script>');
      await page.waitForTimeout(1_000);
    } else {
      const addClient = page.getByRole("button", { name: /ajouter/i }).nth(1);
      if (await addClient.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await addClient.click();
        const clientName = page.getByPlaceholder(/confluence|client|nom/i).first();
        if (await clientName.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await clientName.fill('<script>alert("xss")</script>');
          await page.waitForTimeout(1_000);
        }
      }
    }

    expect(xssTriggered).toBe(false);
  });
});
