import { useState, useCallback, useEffect } from "react";
import { getCurrentUserOrNull } from "../services/authService";
import { normalizeBilanForWrite, computeStatutPaye, computeStatutSolde, computeConsommeCettePeriode, computeWeeklyAcompteState, computeStandardAcompteState } from "../lib/bilanEngine";
import { fetchWeeklyBilansHistory, fetchAcompteAllocationsByPatron, fetchWeeklyAcompteMetrics, fetchBilanByPeriodAndPatron, insertBilanRow, updateBilanRowById } from "../services/bilanRepository";
import { buildAllocByPatronWeek, buildAllocByWeek, normalizeHistoriqueRows, splitHistoriqueRows } from "../lib/bilanHistory";
import { PERIOD_TYPES } from "../constants/bilanPeriods";
import { computePeriodeIndex, computePeriodDates, buildGroupedData } from "../lib/bilanPeriods";
import { logBilanError } from "../utils/bilanLogger";
import { parseWeekValue } from "../lib/weekPeriod";
import { getWeekAndYear } from "../utils/dateUtils";
import type { Mission, FraisDivers } from "../types/entities";
import type { HistoriqueData } from "./useHistorique";
import { useBilanPeriod } from "./useBilanPeriod";
import { enrichWithWeather } from "./useBilanWeather";
import { computeKmItems, useBilanKm } from "./useBilanKm";
import { useBilanDB } from "./useBilanDB";
import { buildContractFeatures, calculateWeeklyBilan } from "../features/contracts";

export { normalizeBilanForWrite as normalizeBilanRow };

// ─── Re-exports types (compatibilité import existants) ─────────────────────────

export type { BilanKmItem, BilanKmResult, MissionWithWeather, BilanGroupedRow, BilanContent } from "../types/bilan";
export type { RebuildResult, RepairResult } from "./useBilanDB";
export type { UseBilanParams, UseBilanReturn } from "./useBilanTypes";

// ─── Constante ─────────────────────────────────────────────────

const GLOBAL_PATRON_ID = "00000000-0000-0000-0000-000000000000";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// Dimanche (fin) de la semaine ISO contenant `date`, au format "YYYY-MM-DD".
// Sert à classer chaque semaine ISO par rapport à contract_active_since.
function isoWeekEndIso(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const isoDay = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  d.setUTCDate(d.getUTCDate() + (7 - isoDay));
  return d.toISOString().split("T")[0];
}

interface WeeklyWorkedBucket {
  workedHours: number;
  weekEndIso: string;
}

function aggregateWorkedHoursByIsoWeek(missions: Mission[]): WeeklyWorkedBucket[] {
  const weeklyWorkedMap = new Map<string, WeeklyWorkedBucket>();

  missions.forEach((mission) => {
    const missionDate = mission.date_iso || mission.date_mission;
    if (!missionDate) return;

    const parsedDate = new Date(missionDate);
    if (Number.isNaN(parsedDate.getTime())) return;

    const { week, year } = getWeekAndYear(parsedDate);
    if (week <= 0 || year <= 0) return;

    const key = `${year}-${week}`;
    const existing = weeklyWorkedMap.get(key);
    weeklyWorkedMap.set(key, {
      workedHours: (existing?.workedHours ?? 0) + Number(mission.duree || 0),
      weekEndIso: existing?.weekEndIso ?? isoWeekEndIso(parsedDate),
    });
  });

  return Array.from(weeklyWorkedMap.values());
}

// ─── Hook ────────────────────────────────────────────────────

export function useBilan({
  missions,
  fraisDivers,
  patrons = [],
  getMissionsByWeek,
  getMissionsByPeriod,
  getFraisByWeek,
  getTotalFrais,
  getSoldeAvant,
  getAcomptesDansPeriode,
  getTotalAcomptesJusqua,
  triggerAlert,
  kmSettings = null,
  domicileLatLng = null,
  lieux = [],
  profileFeatures = null,
  isViewer = false,
  readOnly = false,
}: import("./useBilanTypes").UseBilanParams): import("./useBilanTypes").UseBilanReturn {
  const [showBilan, setShowBilan] = useState<boolean>(false);
  const [showPeriodModal, setShowPeriodModal] = useState<boolean>(false);
  const [bilanPaye, setBilanPaye] = useState<boolean>(false);
  const [bilanContent, setBilanContent] = useState<import("../types/bilan").BilanContent>({
    titre: "", totalE: 0, totalMissionsReel: 0, isSolde: false, totalH: 0, filteredData: [], groupedData: [], totalFrais: 0,
    fraisDivers: [], impayePrecedent: 0, resteCettePeriode: 0, resteAPercevoir: 0,
    soldeAcomptesAvant: 0, soldeAcomptesApres: 0, acomptesDansPeriode: 0, totalAcomptes: 0,
    acompteConsommePeriode: 0, allocAcompteDates: [], selectedPatronId: null, selectedPatronNom: "Tous les patrons (Global)",
    fraisKilometriques: { items: [], totalKm: 0, totalAmount: 0 },
  });

  const period = useBilanPeriod({ missions });
  const { bilanPeriodType, bilanPeriodValue } = period;

  const effectivePatronId = (pId: string | null | undefined) => pId || GLOBAL_PATRON_ID;
  const isGlobalPatronId = (pId: string | null | undefined) => !pId || pId === GLOBAL_PATRON_ID;
  const resolvePatronNom = (pId: string | null | undefined) => {
    if (isGlobalPatronId(pId)) return "Global";
    return patrons.find((x) => x.id === pId)?.nom || "Inconnu";
  };

  const db = useBilanDB({
    bilanPeriodType, bilanPeriodValue, bilanContent, patrons, triggerAlert,
    setBilanPaye, getMissionsByPeriod, getFraisByWeek, getTotalFrais,
  });

  const genererBilan = useCallback(
    async (patronId: string | null = null, clientId: string | null = null): Promise<boolean | void> => {
      if (!bilanPeriodValue) { triggerAlert?.("Sélectionnez une période."); return false; }
      if (bilanPeriodType === PERIOD_TYPES.SEMAINE && !getSoldeAvant) {
        triggerAlert?.("⚠️ getSoldeAvant manquant (useAcomptes)."); return false;
      }
      let runPatronId: string | null = patronId ?? bilanContent.selectedPatronId ?? null;
      try {
        const pId = effectivePatronId(runPatronId);
        const user = await getCurrentUserOrNull();
        if (!user) { triggerAlert?.("Utilisateur non connecté."); return false; }

        const contract = buildContractFeatures({ features: profileFeatures || {}, isViewer });
        const contractActiveSince = contract.source.isPro
          ? (profileFeatures?.contract_active_since ?? null)
          : null;
        const isPreActivationWeek = Boolean(
          contractActiveSince && bilanPeriodType === PERIOD_TYPES.SEMAINE && computePeriodDates(bilanPeriodType, bilanPeriodValue).finPeriode < contractActiveSince,
        );

        const filtered: Mission[] = getMissionsByPeriod(bilanPeriodType, bilanPeriodValue, runPatronId)
          .filter((m) => !clientId || m.client_id === clientId)
          .filter((m) => {
            if (!contractActiveSince) return true;
            if (bilanPeriodType !== PERIOD_TYPES.SEMAINE) return true;
            if (isPreActivationWeek) return true;
            const d = m.date_mission ?? m.date_iso;
            return !d || d >= contractActiveSince;
          })
          .sort((a, b) => new Date(a.date_iso!).getTime() - new Date(b.date_iso!).getTime());

        const totalMissions = filtered.reduce((s, m) => s + (m.montant || 0), 0);
        const totalH = filtered.reduce((s, m) => s + (m.duree || 0), 0);

        const weeklyWorkedBuckets = aggregateWorkedHoursByIsoWeek(filtered);
        const contractMetrics = contract.source.isPro && !isPreActivationWeek && bilanPeriodType !== PERIOD_TYPES.SEMAINE
          ? weeklyWorkedBuckets.reduce(
              (acc, bucket) => {
                // Garde d'activation au niveau de chaque semaine ISO : une semaine dont
                // la fin est antérieure à contract_active_since est traitée en mode free
                // (aucune mise en banque), même dans un bilan mois/année. Les missions
                // restent visibles et comptées dans les totaux.
                const isWeekPreActivation = Boolean(contractActiveSince && bucket.weekEndIso < contractActiveSince);
                const metrics = calculateWeeklyBilan(
                  { workedHours: bucket.workedHours },
                  isWeekPreActivation ? { ...contract, source: { ...contract.source, mode: "free", isPro: false } } : contract,
                );
                return {
                  workedHours: round2(acc.workedHours + metrics.workedHours),
                  quotaHours: round2(acc.quotaHours + metrics.quotaHours),
                  payableHours: round2(acc.payableHours + metrics.payableHours),
                  reserveHours: round2(acc.reserveHours + metrics.reserveHours),
                  overtimeHours: round2(acc.overtimeHours + metrics.overtimeHours),
                  quotaOverflowHours: round2(acc.quotaOverflowHours + metrics.quotaOverflowHours),
                };
              },
              {
                workedHours: 0,
                quotaHours: 0,
                payableHours: 0,
                reserveHours: 0,
                overtimeHours: 0,
                quotaOverflowHours: 0,
              },
            )
          : calculateWeeklyBilan({ workedHours: totalH }, isPreActivationWeek ? { ...contract, source: { ...contract.source, mode: "free", isPro: false } } : contract);
        const averageHourlyRate = totalH > 0 ? totalMissions / totalH : 0;
        const totalMissionsReel = totalMissions;
        const surplusGrossAmount = contract.source.isPro && !isPreActivationWeek
          ? Math.max(0, contractMetrics.payableHours * averageHourlyRate)
          : totalMissions;

        let fraisFiltres: FraisDivers[] = [];
        const selectedWeek = bilanPeriodType === PERIOD_TYPES.SEMAINE ? parseWeekValue(bilanPeriodValue) : null;
        if (selectedWeek) {
          fraisFiltres = getFraisByWeek(selectedWeek.week, runPatronId, selectedWeek.year);
        }
        const totalFrais = getTotalFrais(fraisFiltres);
        const { debutPeriode, finPeriode } = computePeriodDates(bilanPeriodType, bilanPeriodValue);
        const periodeIndex = computePeriodeIndex(bilanPeriodType, bilanPeriodValue);
        const caBrutPeriode = (contract.source.isPro && !isPreActivationWeek ? surplusGrossAmount : totalMissions) + totalFrais;

        if (caBrutPeriode === 0 && filtered.length === 0) {
          triggerAlert?.(`⚠️ Aucune mission pour ${resolvePatronNom(runPatronId) || "ce patron"} en ${period.formatCurrentPeriodLabel(bilanPeriodValue)}`);
          setShowPeriodModal(false); setShowBilan(false); return false;
        }

        let impayePrecedent = 0;
        if (bilanPeriodType === PERIOD_TYPES.SEMAINE) {
          impayePrecedent = await db.getImpayePrecedent(periodeIndex, runPatronId);
        }

        let weeklyPaymentStatus: Map<number, { paye: boolean; datePaiement: string | null; resteAPercevoir: number }> | undefined;
        if ((bilanPeriodType === PERIOD_TYPES.MOIS || bilanPeriodType === PERIOD_TYPES.ANNEE) && !isGlobalPatronId(runPatronId)) {
          try {
            const weeklyRows = await fetchWeeklyBilansHistory({ patronId: pId });
            const allocs = await fetchAcompteAllocationsByPatron({ patronId: pId });
            const normalizedRows = normalizeHistoriqueRows(weeklyRows, buildAllocByWeek(allocs), resolvePatronNom);
            weeklyPaymentStatus = new Map(
              normalizedRows.map((row) => [
                Number(row.periode_index),
                {
                  paye: row.paye === true,
                  datePaiement: row.date_paiement ?? null,
                  resteAPercevoir: Number(row.reste_a_percevoir ?? 0),
                },
              ]),
            );
          } catch {
            weeklyPaymentStatus = undefined;
          }
        }

        const groupedData = buildGroupedData(filtered, bilanPeriodType, weeklyPaymentStatus);

        let resteCettePeriode = 0, resteAPercevoir = 0, soldeAvantPeriode = 0;
        let soldeApresPeriode = 0, acompteConsomme = 0, acompteConsommePeriode = 0;
        let allocAcompteDates: string[] = [];
        const acomptesDansPeriode = bilanPeriodType === PERIOD_TYPES.SEMAINE
          ? getAcomptesDansPeriode(debutPeriode, finPeriode, runPatronId) : 0;
        let acomptesDansPeriodeCalc = acomptesDansPeriode;

        if (bilanPeriodType === PERIOD_TYPES.SEMAINE && !readOnly) {
          const metrics = await fetchWeeklyAcompteMetrics({ patronId: pId, periodeIndex, debutPeriode, finPeriode });
          const { allocCetteSemaine, totalAlloueJusqua, totalAlloueAvant,
            acompteConsommePeriode: acp, acomptesCumules, acomptesDansPeriode: adp } = metrics;
          allocAcompteDates = metrics.allocAcompteDates;
          acompteConsommePeriode = acp;
          acomptesDansPeriodeCalc = adp;
          const ws = computeWeeklyAcompteState({
            allocCetteSemaine, totalAlloueJusqua, totalAlloueAvant, acomptesCumules,
            acomptesDansPeriode: acomptesDansPeriodeCalc, impayePrecedent, caBrutPeriode,
          });
          acompteConsomme = ws.acompteConsomme; soldeAvantPeriode = ws.soldeAvantPeriode;
          soldeApresPeriode = ws.soldeApresPeriode; resteCettePeriode = ws.resteCettePeriode;
          resteAPercevoir = ws.resteAPercevoir;
        } else {
          // Chemin standard : calcul local via getSoldeAvant (pas de lecture acompte_allocations).
          // Obligatoire pour readOnly=true (ex: PatronView) où la RLS bloque la lecture cross-user.
          soldeAvantPeriode = getSoldeAvant(debutPeriode, runPatronId);
          const ss = computeStandardAcompteState({ soldeAvantPeriode, acomptesDansPeriode, caBrutPeriode });
          acompteConsomme = ss.acompteConsomme; resteCettePeriode = ss.resteCettePeriode;
          resteAPercevoir = ss.resteAPercevoir; soldeApresPeriode = ss.soldeApresPeriode;
        }

        const consommeCettePeriode = computeConsommeCettePeriode({
          bilanPeriodType, periodTypes: PERIOD_TYPES, acomptesDansPeriodeCalc,
          soldeAvantPeriode, acomptesDansPeriode, soldeApresPeriode,
        });
        const statutPaye = await db.getStatutPaiement(runPatronId);
        const patronNom = patrons.find((p) => p.id === runPatronId)?.nom || "Tous les patrons (Global)";

        let filteredWithWeather: import("../types/bilan").MissionWithWeather[] = filtered;
        if (bilanPeriodType === PERIOD_TYPES.SEMAINE && filtered.length > 0) {
          filteredWithWeather = await enrichWithWeather(filtered, lieux, domicileLatLng);
        }

        let fraisKm: import("../types/bilan").BilanKmResult = { items: [], totalKm: 0, totalAmount: 0 };
        const effectiveDomicile = domicileLatLng ?? (
          Number.isFinite(kmSettings?.km_domicile_lat) && Number.isFinite(kmSettings?.km_domicile_lng)
            ? { lat: kmSettings!.km_domicile_lat as number, lng: kmSettings!.km_domicile_lng as number }
            : null
        );
        if (kmSettings?.km_enable === true && bilanPeriodType === PERIOD_TYPES.SEMAINE && effectiveDomicile?.lat && effectiveDomicile?.lng) {
          fraisKm = computeKmItems(filtered, lieux, kmSettings, effectiveDomicile);
          resteAPercevoir = Math.max(0, resteAPercevoir + fraisKm.totalAmount);
          resteCettePeriode = resteAPercevoir;
        }

        const content: import("../types/bilan").BilanContent = {
          titre: period.formatCurrentPeriodLabel(bilanPeriodValue),
          totalE: caBrutPeriode, isSolde: false, totalH, filteredData: filteredWithWeather, groupedData,
          totalFrais: bilanPeriodType === PERIOD_TYPES.SEMAINE ? totalFrais : 0,
          fraisDivers: bilanPeriodType === PERIOD_TYPES.SEMAINE ? fraisFiltres : [],
          acompteConsommePeriode: bilanPeriodType === PERIOD_TYPES.SEMAINE ? acompteConsomme : 0,
          totalAcomptes: bilanPeriodType === PERIOD_TYPES.SEMAINE ? acompteConsomme : 0,
          allocAcompteDates: bilanPeriodType === PERIOD_TYPES.SEMAINE ? allocAcompteDates : [],
          acomptesDansPeriode: bilanPeriodType === PERIOD_TYPES.SEMAINE ? acomptesDansPeriode : 0,
          resteCettePeriode, resteAPercevoir, impayePrecedent,
          soldeAcomptesAvant: soldeAvantPeriode, soldeAcomptesApres: soldeApresPeriode,
          selectedPatronId: runPatronId, selectedPatronNom: patronNom,
          fraisKilometriques: fraisKm, lieux,
          totalMissionsReel,
          contractSummary: {
            mode: isPreActivationWeek ? "free" : contract.source.mode,
            quotaHours: contractMetrics.quotaHours,
            workedHours: contractMetrics.workedHours,
            contractualExternalHours: Math.max(0, contractMetrics.workedHours - contractMetrics.quotaOverflowHours),
            surplusHours: contractMetrics.quotaOverflowHours,
            payableHours: contractMetrics.payableHours,
            reserveHours: contractMetrics.reserveHours,
            quotaOverflowHours: contractMetrics.quotaOverflowHours,
            surplusRule: contract.surplusRule,
            surplusSplitPct: contract.surplusSplitPct,
            averageHourlyRate,
            surplusGrossAmount,
            acompteAppliedAmount: bilanPeriodType === PERIOD_TYPES.SEMAINE ? acompteConsomme : 0,
            fraisRemboursablesAmount: bilanPeriodType === PERIOD_TYPES.SEMAINE ? totalFrais : 0,
            fraisDeductiblesAmount: 0,
            appTotalAmount: Math.max(0, surplusGrossAmount - (bilanPeriodType === PERIOD_TYPES.SEMAINE ? acompteConsomme : 0) + (bilanPeriodType === PERIOD_TYPES.SEMAINE ? totalFrais : 0)),
            externalPaymentLabel: "payé par source externe",
            contractType: contract.contractType,
            reserveBalanceHours: 0,
          },
        };

        const isPaid = computeStatutPaye(statutPaye);
        const isSolde = computeStatutSolde(resteCettePeriode);
        content.isSolde = isSolde;

        if (bilanPeriodType === PERIOD_TYPES.SEMAINE) {
          const safe = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
          content.resteAPercevoir = content.resteCettePeriode = safe(resteCettePeriode);
        }

        setBilanContent(content); setBilanPaye(isPaid); setShowPeriodModal(false); setShowBilan(true);

        // Le reste affiché additionne les semaines impayées d'avant.
        // La ligne enregistrée ne garde que la dette de CETTE semaine :
        // apply_acompte lit reste_a_percevoir comme le besoin de la semaine seule.
        const resteSemaineEnregistre = bilanPeriodType === PERIOD_TYPES.SEMAINE
          ? Math.max(0, caBrutPeriode - acompteConsomme + (fraisKm.totalAmount || 0))
          : resteCettePeriode;

        if (!readOnly && !isGlobalPatronId(patronId)) {
          const existing = await fetchBilanByPeriodAndPatron({
            periodeType: bilanPeriodType, periodeValue: bilanPeriodValue, patronId: pId, columns: "id",
          });
          if (!existing?.id) {
            await insertBilanRow({
              user_id: user.id, periode_type: bilanPeriodType, periode_value: bilanPeriodValue,
              periode_index: periodeIndex, patron_id: pId, ca_brut_periode: caBrutPeriode,
              paye: false, date_paiement: null, acompte_consomme: acompteConsomme,
              reste_a_percevoir: resteSemaineEnregistre,
            });
          } else {
            await updateBilanRowById(existing.id, {
              ca_brut_periode: caBrutPeriode, periode_index: periodeIndex,
              acompte_consomme: acompteConsomme, reste_a_percevoir: isPaid ? 0 : resteSemaineEnregistre,
            });
          }
        }
      } catch (err) {
        logBilanError("generation_bilan", err, { patronId: runPatronId || null, periodType: bilanPeriodType, periodValue: bilanPeriodValue });
        triggerAlert?.("Erreur lors de la génération du bilan."); return false;
      }
    },
    [bilanPeriodValue, bilanPeriodType, getMissionsByPeriod, getFraisByWeek, getTotalFrais,
      getSoldeAvant, getAcomptesDansPeriode, db.getImpayePrecedent,
      getTotalAcomptesJusqua, db.getStatutPaiement, period.formatCurrentPeriodLabel,
      triggerAlert, patrons, kmSettings, domicileLatLng, lieux, profileFeatures, isViewer]
  );

  const { isRecalculatingKm, recalculerFraisKm } = useBilanKm({
    kmSettings, domicileLatLng, lieux, triggerAlert, genererBilan,
    bilanPeriodValue, filteredMissions: bilanContent.filteredData,
  });

  useEffect(() => {
    if (showBilan && bilanPeriodValue) genererBilan(bilanContent.selectedPatronId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bilanPeriodValue]);

  const fetchHistoriqueBilans = useCallback(
    async (patronId: string | null = null): Promise<HistoriqueData> => {
      const scopedPatronId =
        patronId && patronId !== GLOBAL_PATRON_ID ? patronId : null;
      try {
        const user = await getCurrentUserOrNull();
        if (!user) return { impayes: [], payes: [], all: [] };
        const data = await fetchWeeklyBilansHistory({ patronId: scopedPatronId });
        const allocs = await fetchAcompteAllocationsByPatron({ patronId: scopedPatronId });
        const rows = normalizeHistoriqueRows(data, buildAllocByPatronWeek(allocs), resolvePatronNom);
        return splitHistoriqueRows(rows);
      } catch {
        triggerAlert?.("Erreur chargement historique");
        return { impayes: [], payes: [], all: [] };
      }
    },
    [patrons, triggerAlert]
  );

  const autoPayerBilans = useCallback(
    async (patronId: string, montantAcompte: number): Promise<boolean> => {
      console.warn("autoPayerBilans est neutralisé: utiliser apply_acompte côté DB", { patronId, montantAcompte });
      triggerAlert?.("ℹ️ Auto-paiement front désactivé (source de vérité côté DB).");
      return false;
    },
    [triggerAlert]
  );

  return {
    showBilan, setShowBilan, showPeriodModal, setShowPeriodModal,
    bilanPeriodType: period.bilanPeriodType, setBilanPeriodType: period.setBilanPeriodType,
    bilanPeriodValue: period.bilanPeriodValue, setBilanPeriodValue: period.setBilanPeriodValue,
    availablePeriods: period.availablePeriods,
    bilanPaye, bilanContent,
    formatPeriodLabel: period.formatCurrentPeriodLabel,
    calculerPeriodesDisponibles: period.calculerPeriodesDisponibles,
    genererBilan, marquerCommePaye: db.marquerCommePaye, autoPayerBilans,
    fetchHistoriqueBilans,
    gotoPreviousWeek: period.gotoPreviousWeek, gotoNextWeek: period.gotoNextWeek,
    hasPreviousWeek: period.hasPreviousWeek, hasNextWeek: period.hasNextWeek,
    handleWeekChange: period.handleWeekChange,
    recalculerFraisKm, isRecalculatingKm,
    rebuildBilans: db.rebuildBilans, repairBilansDB: db.repairBilansDB,
  };
}
