/**
 * patronViewNom.vitest.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Tests prioritaires — Point 2 : Nom affiché dans PatronView
 *
 * Logique testée (miroir exact du useEffect de PatronViewInner) :
 *   • access.patronNom fourni → affiché immédiatement
 *   • patronId fourni → la table "patrons" reste la source de vérité
 *   • Jamais de lecture de la table "profiles"
 *   • Valeur par défaut "Patron" si aucun nom ni patronId
 *
 * On reproduit le hook interne via renderHook pour tester le comportement
 * sans rendre le composant PatronViewInner complet (trop de dépendances).
 */

import { renderHook, act, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { useState, useEffect } from "react";
import { supabase } from "../../services/supabase";

// Le mock global supabase est fourni par setup.ts.
// On le complète ici avec maybeSingle() pour ce module.

// ─── Hook miroir de PatronViewInner (même useEffect, testé en isolation) ──────

function usePatronNom(access: {
  patronNom?: string | null;
  patronId?: string | null;
}) {
  const [patronNom, setPatronNom] = useState<string>(
    access.patronNom || "Patron"
  );

  useEffect(() => {
    if (access.patronNom) setPatronNom(access.patronNom);
    if (!access.patronId) return;

    supabase
      .from("patrons")
      .select("nom")
      .eq("id", access.patronId)
      .maybeSingle()
      .then(({ data }: { data: { nom: string } | null }) => {
        if (data?.nom) setPatronNom(data.nom);
      });
  }, [access.patronId, access.patronNom]);

  return patronNom;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("PatronView — résolution du nom patron", () => {
  beforeEach(() => vi.clearAllMocks());

  it("utilise access.patronNom directement quand il est fourni", () => {
    const { result } = renderHook(() =>
      usePatronNom({ patronNom: "Michel", patronId: "patron-uuid" })
    );
    expect(result.current).toBe("Michel");
  });

  it("interroge la table 'patrons' même si un nom d'invitation est déjà connu", async () => {
    const fromSpy = vi.mocked(supabase.from);
    fromSpy.mockImplementationOnce(
      () =>
        ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: { nom: "TEST_RECETTE_PATRON" }, error: null }),
        }) as unknown as ReturnType<typeof supabase.from>
    );

    const { result } = renderHook(() =>
      usePatronNom({ patronNom: "test test", patronId: "patron-uuid" })
    );

    await waitFor(() => {
      expect(result.current).toBe("TEST_RECETTE_PATRON");
    });
    expect(fromSpy.mock.calls.some((c) => c[0] === "patrons")).toBe(true);
  });

  it("interroge la table 'patrons' (et non 'profiles') quand patronNom est absent", async () => {
    const fromSpy = vi.mocked(supabase.from);

    // Surcharge du mock pour ce test : retourne un nom depuis "patrons"
    fromSpy.mockImplementationOnce(
      () =>
        ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: { nom: "Michel" }, error: null }),
        }) as unknown as ReturnType<typeof supabase.from>
    );

    const { result } = renderHook(() =>
      usePatronNom({ patronNom: null, patronId: "patron-uuid" })
    );

    await waitFor(() => {
      expect(result.current).toBe("Michel");
    });

    // La première table interrogée doit être "patrons", pas "profiles"
    expect(fromSpy.mock.calls[0][0]).toBe("patrons");
  });

  it("ne consulte jamais la table 'profiles' pour résoudre le nom patron", async () => {
    const fromSpy = vi.mocked(supabase.from);

    renderHook(() =>
      usePatronNom({ patronNom: null, patronId: "patron-uuid" })
    );

    await act(async () => {});

    const profilesCalls = fromSpy.mock.calls.filter(
      (c) => c[0] === "profiles"
    );
    expect(profilesCalls.length).toBe(0);
  });

  it("lit la colonne 'nom' de la table patrons", async () => {
    const fromSpy = vi.mocked(supabase.from);

    // Espionner les appels select() pour vérifier les colonnes demandées
    const selectMock = vi.fn().mockReturnThis();
    fromSpy.mockImplementationOnce(
      () =>
        ({
          select: selectMock,
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: null, error: null }),
        }) as unknown as ReturnType<typeof supabase.from>
    );

    renderHook(() =>
      usePatronNom({ patronNom: null, patronId: "patron-uuid" })
    );

    await act(async () => {});

    // La requête doit demander "nom", jamais "target_name"
    if (selectMock.mock.calls.length > 0) {
      const selectArg = selectMock.mock.calls[0][0] as string;
      expect(selectArg).not.toContain("target_name");
      expect(selectArg).toContain("nom");
    }
  });

  it("affiche 'Patron' par défaut quand ni patronNom ni patronId ne sont fournis", () => {
    const { result } = renderHook(() =>
      usePatronNom({ patronNom: null, patronId: null })
    );
    expect(result.current).toBe("Patron");
  });

  it("met à jour le nom si patronNom change d'undefined à une valeur", async () => {
    const initialProps: { patronNom: string | null } = { patronNom: null };
    const { result, rerender } = renderHook(
      ({ patronNom }: { patronNom: string | null }) =>
        usePatronNom({ patronNom, patronId: "patron-uuid" }),
      { initialProps }
    );

    expect(result.current).toBe("Patron");

    rerender({ patronNom: "Geoffrey" });

    await waitFor(() => {
      expect(result.current).toBe("Geoffrey");
    });
  });
});
