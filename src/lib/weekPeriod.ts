import { getWeekAndYear, getWeekStartDate } from "../utils/dateUtils";
import type { WeekYear } from "../utils/dateUtils";

/**
 * Identité d'une semaine ISO, année comprise.
 *
 * Les semaines de 2026 ont été enregistrées sans année ("53", index 53) dans
 * bilans_status_v2, acompte_allocations et contract_reserve_movements. Elles
 * gardent cette forme. Les autres années portent la leur : "2027-W01".
 *
 * L'index reste chronologique d'une année à l'autre, car apply_acompte et le
 * calcul des impayés antérieurs comparent et trient sur periode_index :
 *   2025-W52 → -48, 2026-W53 → 53, 2027-W01 → 101.
 *
 * La fonction SQL apply_acompte décode cet index : garder les deux alignés.
 */
export const LEGACY_WEEK_YEAR = 2026;

const MAX_WEEK = 53;

export function weekToValue({ week, year }: WeekYear): string {
  return year === LEGACY_WEEK_YEAR ? String(week) : `${year}-W${String(week).padStart(2, "0")}`;
}

export function weekToIndex({ week, year }: WeekYear): number {
  return (year - LEGACY_WEEK_YEAR) * 100 + week;
}

export function indexToWeek(index: number): WeekYear {
  const yearOffset = Math.floor(index / 100);
  return { week: index - yearOffset * 100, year: LEGACY_WEEK_YEAR + yearOffset };
}

/** Retourne null si la valeur n'est pas une semaine (ex: "2026", "2026-04"). */
export function parseWeekValue(value: string | number | null | undefined): WeekYear | null {
  const match = /^(?:(\d{4})-W)?(\d{1,2})$/.exec(String(value ?? "").trim());
  if (!match) return null;
  const week = Number(match[2]);
  if (week < 1 || week > MAX_WEEK) return null;
  return { week, year: match[1] ? Number(match[1]) : LEGACY_WEEK_YEAR };
}

export function dateToWeekIndex(date: Date): number {
  return weekToIndex(getWeekAndYear(date));
}

export function isSameWeek(date: Date, { week, year }: WeekYear): boolean {
  const other = getWeekAndYear(date);
  return other.week === week && other.year === year;
}

/** Faux pour la semaine 53 des années ISO qui n'en ont que 52. */
export function weekExists({ week, year }: WeekYear): boolean {
  if (week < 1 || week > MAX_WEEK) return false;
  return isSameWeek(new Date(`${getWeekStartDate(week, year)}T12:00:00`), { week, year });
}

export function formatWeekName({ week, year }: WeekYear): string {
  return year === LEGACY_WEEK_YEAR ? String(week) : `${week} (${year})`;
}
