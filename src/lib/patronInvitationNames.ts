export interface InvitationNameFields {
  initiated_by?: string | null;
  inviter_name?: string | null;
  target_name?: string | null;
}

/** Nom de l'ouvrier selon qui a initié l'invitation in-app. */
export function resolveOwnerNameFromInvitation(inv: InvitationNameFields): string {
  const name = inv.initiated_by === "owner" ? inv.inviter_name : inv.target_name;
  return name?.trim() || "Ouvrier";
}

/** Nom du patron selon qui a initié l'invitation in-app. */
export function resolvePatronNameFromInvitation(inv: InvitationNameFields): string {
  const name = inv.initiated_by === "owner" ? inv.target_name : inv.inviter_name;
  return name?.trim() || "";
}
