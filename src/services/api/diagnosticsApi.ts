import { supabase } from "../supabase";
import { computePeriodDates } from "../../lib/bilanPeriods";
import { weekToIndex, weekToValue } from "../../lib/weekPeriod";
import { PERIOD_TYPES } from "../../constants/bilanPeriods";
import type { WeekYear } from "../../utils/dateUtils";

// ─── Types ───────────────────────────────────────────────────────────

export interface BilanStatusRow {
  ca_brut_periode: number | null;
  acompte_consomme: number | null;
  reste_a_percevoir: number | null;
  paye: boolean;
  date_paiement: string | null;
  periode_index: number;
  id: string;
}

export interface BilanStatusPrecedentRow {
  periode_index: number;
  reste_a_percevoir: number | null;
  paye: boolean;
}

export interface DiagAcompteRow {
  id: string;
  montant: number;
  date_acompte: string;
}

export interface DiagAllocationRow {
  acompte_id: string;
  amount: number;
  periode_index: number;
}

export interface DiagFraisKmRow {
  date_frais: string;
  distance_km: number;
  rate_per_km: number;
  amount: number;
  mission_id: string;
}

export interface UnpaidBilanRow {
  id: string;
  periode_index: number;
  periode_value: string;
  ca_brut_periode: number | null;
  reste_a_percevoir: number | null;
  patron_id: string;
}

// ─── Requêtes API ─────────────────────────────────────────────────

/** Bilan d'une semaine précise pour un patron donné. */
export const fetchBilanStatus = async (
  patronId: string,
  week: WeekYear
): Promise<{ data: BilanStatusRow | null; error: string | null }> => {
  const { data, error } = await supabase
    .from("bilans_status_v2")
    .select("ca_brut_periode, acompte_consomme, reste_a_percevoir, paye, date_paiement, periode_index, id")
    .eq("patron_id", patronId)
    .eq("periode_type", "semaine")
    .eq("periode_index", weekToIndex(week))
    .maybeSingle();

  return {
    data: data as BilanStatusRow | null,
    error: error ? `Bilan: ${error.message}` : null,
  };
};

/** Bilans des semaines précédentes non soldées pour un patron donné. */
export const fetchBilansPrecedents = async (
  patronId: string,
  beforeWeek: WeekYear
): Promise<{ data: BilanStatusPrecedentRow[]; error: string | null }> => {
  const { data, error } = await supabase
    .from("bilans_status_v2")
    .select("periode_index, reste_a_percevoir, paye")
    .eq("patron_id", patronId)
    .eq("periode_type", "semaine")
    .lt("periode_index", weekToIndex(beforeWeek))
    .or("paye.eq.false,reste_a_percevoir.gt.0");

  return {
    data: (data as BilanStatusPrecedentRow[]) ?? [],
    error: error ? `Précédents: ${error.message}` : null,
  };
};

/** Acomptes d'un patron (triés par date). */
export const fetchAcomptesDiag = async (
  patronId: string
): Promise<{ data: DiagAcompteRow[]; error: string | null }> => {
  const { data, error } = await supabase
    .from("acomptes")
    .select("id, montant, date_acompte")
    .eq("patron_id", patronId)
    .order("date_acompte");

  return {
    data: (data as DiagAcompteRow[]) ?? [],
    error: error ? `Acomptes: ${error.message}` : null,
  };
};

/** Allocations d'acomptes d'un patron (triées par semaine). */
export const fetchAcompteAllocationsDiag = async (
  patronId: string
): Promise<{ data: DiagAllocationRow[]; error: string | null }> => {
  const { data, error } = await supabase
    .from("acompte_allocations")
    .select("acompte_id, amount, periode_index")
    .eq("patron_id", patronId)
    .order("periode_index");

  return {
    data: (data as DiagAllocationRow[]) ?? [],
    error: error ? `Allocations: ${error.message}` : null,
  };
};

/** Frais kilométriques d'un patron sur une semaine ISO donnée. */
export const fetchFraisKmDiag = async (
  patronId: string,
  week: WeekYear
): Promise<{ data: DiagFraisKmRow[]; error: string | null }> => {
  const { debutPeriode, finPeriode } = computePeriodDates(PERIOD_TYPES.SEMAINE, weekToValue(week));
  const { data, error } = await supabase
    .from("frais_km")
    .select("date_frais, distance_km, rate_per_km, amount, mission_id")
    .eq("patron_id", patronId)
    .gte("date_frais", debutPeriode)
    .lte("date_frais", finPeriode)
    .order("date_frais");

  return {
    data: (data as DiagFraisKmRow[]) ?? [],
    error: error ? `Frais KM: ${error.message}` : null,
  };
};

/** Toutes les semaines non soldées (tous patrons) — pour le nettoyage des fantômes de test. */
export const fetchAllUnpaidWeeklyBilans = async (): Promise<{
  data: UnpaidBilanRow[];
  error: string | null;
}> => {
  const { data, error } = await supabase
    .from("bilans_status_v2")
    .select("id, periode_index, periode_value, ca_brut_periode, reste_a_percevoir, patron_id")
    .eq("periode_type", "semaine")
    .eq("paye", false)
    .order("periode_index", { ascending: true });

  return {
    data: (data as UnpaidBilanRow[]) ?? [],
    error: error ? `Impayés: ${error.message}` : null,
  };
};

/** Supprime une ligne de bilan (purge des fantômes de test). */
export const deleteBilanById = async (
  id: string
): Promise<{ error: string | null }> => {
  const { error } = await supabase.from("bilans_status_v2").delete().eq("id", id);
  return { error: error ? `Suppression: ${error.message}` : null };
};

export interface DiagMissionRow {
  id: string;
  client: string | null;
  lieu: string | null;
  date_mission: string | null;
  debut: string;
  fin: string;
  duree: number;
  montant: number;
  patron_id: string | null;
  lieu_id: string | null;
  client_id: string | null;
}

/** Missions d'un patron sur une semaine ISO donnée. */
export const fetchMissionsDiag = async (
  patronId: string,
  week: WeekYear
): Promise<{ data: DiagMissionRow[]; error: string | null }> => {
  const { debutPeriode, finPeriode } = computePeriodDates(PERIOD_TYPES.SEMAINE, weekToValue(week));
  const { data, error } = await supabase
    .from("missions")
    .select("id, client, lieu, date_mission, debut, fin, duree, montant, patron_id, lieu_id, client_id")
    .eq("patron_id", patronId)
    .gte("date_mission", debutPeriode)
    .lte("date_mission", finPeriode)
    .order("date_mission");

  return {
    data: (data as DiagMissionRow[]) ?? [],
    error: error ? `Missions: ${error.message}` : null,
  };
};