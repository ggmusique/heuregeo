/**
 * deleteUserEdge.vitest.ts
 * La Edge Function delete-user tourne sous Deno. On teste ici le même ordre :
 * le compte auth est supprimé avant le profil. Si auth échoue, le profil reste.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

interface DeleteUserDeps {
  getCallerProfile: (callerId: string) => Promise<{ is_admin: boolean } | null>;
  deleteAuthUser: (targetId: string) => Promise<{ error: Error | null }>;
  deleteProfile: (targetId: string) => Promise<{ error: Error | null }>;
}

async function deleteUserLogic(
  { callerId, targetUserId }: { callerId: string; targetUserId: string },
  deps: DeleteUserDeps
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!callerId) {
    return { status: 401, body: { error: "Non authentifié" } };
  }

  const callerProfile = await deps.getCallerProfile(callerId);
  if (!callerProfile?.is_admin) {
    return { status: 403, body: { error: "Accès réservé aux administrateurs" } };
  }

  if (!targetUserId) {
    return { status: 400, body: { error: "user_id manquant" } };
  }

  if (targetUserId === callerId) {
    return {
      status: 400,
      body: { error: "Vous ne pouvez pas supprimer votre propre compte" },
    };
  }

  const { error: authError } = await deps.deleteAuthUser(targetUserId);
  if (authError) {
    return { status: 500, body: { error: authError.message } };
  }

  const { error: deleteProfileError } = await deps.deleteProfile(targetUserId);
  if (deleteProfileError) {
    return { status: 500, body: { error: deleteProfileError.message } };
  }

  return { status: 200, body: { success: true } };
}

function makeDeps(overrides: Partial<DeleteUserDeps> = {}): DeleteUserDeps {
  return {
    getCallerProfile: vi.fn().mockResolvedValue({ is_admin: true }),
    deleteAuthUser: vi.fn().mockResolvedValue({ error: null }),
    deleteProfile: vi.fn().mockResolvedValue({ error: null }),
    ...overrides,
  };
}

describe("delete-user — logique métier Edge Function", () => {
  beforeEach(() => vi.clearAllMocks());

  it("retourne 200 { success: true } quand admin supprime un autre compte", async () => {
    const deps = makeDeps();
    const result = await deleteUserLogic(
      { callerId: "admin-uid", targetUserId: "target-uid" },
      deps
    );

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ success: true });
  });

  it("supprime le compte auth AVANT le profil", async () => {
    const deps = makeDeps();
    await deleteUserLogic(
      { callerId: "admin-uid", targetUserId: "target-uid" },
      deps
    );

    const authOrder = vi.mocked(deps.deleteAuthUser).mock.invocationCallOrder[0];
    const profileOrder = vi.mocked(deps.deleteProfile).mock.invocationCallOrder[0];
    expect(authOrder).toBeLessThan(profileOrder);
  });

  it("retourne 403 si l'appelant n'est pas administrateur", async () => {
    const deps = makeDeps({
      getCallerProfile: vi.fn().mockResolvedValue({ is_admin: false }),
    });
    const result = await deleteUserLogic(
      { callerId: "regular-uid", targetUserId: "target-uid" },
      deps
    );

    expect(result.status).toBe(403);
    expect(deps.deleteAuthUser).not.toHaveBeenCalled();
    expect(deps.deleteProfile).not.toHaveBeenCalled();
  });

  it("retourne 400 si l'admin tente de supprimer son propre compte", async () => {
    const deps = makeDeps();
    const result = await deleteUserLogic(
      { callerId: "admin-uid", targetUserId: "admin-uid" },
      deps
    );

    expect(result.status).toBe(400);
    expect(deps.deleteAuthUser).not.toHaveBeenCalled();
    expect(deps.deleteProfile).not.toHaveBeenCalled();
  });

  it("ne supprime pas le profil si la suppression auth échoue", async () => {
    const deps = makeDeps({
      deleteAuthUser: vi.fn().mockResolvedValue({ error: new Error("FK violation") }),
    });
    const result = await deleteUserLogic(
      { callerId: "admin-uid", targetUserId: "target-uid" },
      deps
    );

    expect(result.status).toBe(500);
    expect(deps.deleteProfile).not.toHaveBeenCalled();
  });
});
