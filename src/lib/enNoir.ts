export const EN_NOIR_NOTE_MAX = 160;

export function normalizeEnNoirNote(enNoir: boolean, note?: string | null): string | null {
  if (!enNoir) return null;
  const cleaned = (note ?? "").trim().slice(0, EN_NOIR_NOTE_MAX).replace(/[<>]/g, "");
  return cleaned || null;
}

export function summarizeEnNoir(
  missions: Array<{ en_noir?: boolean | null; duree?: number | null }> | null | undefined,
): { count: number; hours: number } {
  const flagged = (missions ?? []).filter((mission) => mission?.en_noir);
  return {
    count: flagged.length,
    hours: flagged.reduce((sum, mission) => sum + (Number(mission.duree) || 0), 0),
  };
}
