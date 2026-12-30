import { describe, expect, it } from "vitest";
import {
  resolveOwnerNameFromInvitation,
  resolvePatronNameFromInvitation,
} from "../../lib/patronInvitationNames";

describe("noms d'invitation patron", () => {
  it("quand l'ouvrier invite, le nom patron vient de la cible", () => {
    const invitation = {
      initiated_by: "owner",
      inviter_name: "test test",
      target_name: "Patron Recette",
    };

    expect(resolveOwnerNameFromInvitation(invitation)).toBe("test test");
    expect(resolvePatronNameFromInvitation(invitation)).toBe("Patron Recette");
  });

  it("quand le patron invite, son nom est celui de l'invitant", () => {
    const invitation = {
      initiated_by: "patron",
      inviter_name: "Patron Recette",
      target_name: "test test",
    };

    expect(resolveOwnerNameFromInvitation(invitation)).toBe("test test");
    expect(resolvePatronNameFromInvitation(invitation)).toBe("Patron Recette");
  });
});
