import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../services/api/missionsApi");
vi.mock("../../services/authService");
vi.mock("../../services/bilanRepository");

import * as missionsApi from "../../services/api/missionsApi";
import * as authService from "../../services/authService";
import * as bilanRepository from "../../services/bilanRepository";
import { useBilanDB } from "../../hooks/useBilanDB";
import { useBilanPeriod } from "../../hooks/useBilanPeriod";
import { useMissions } from "../../hooks/useMissions";
import { splitHistoriqueRows } from "../../lib/bilanHistory";
import { buildGroupedData, computePeriodDates, computePeriodeIndex, formatPeriodLabel } from "../../lib/bilanPeriods";
import { indexToWeek, parseWeekValue, weekExists, weekToIndex, weekToValue } from "../../lib/weekPeriod";
import { buildPdfFilename } from "../../utils/pdfFilename";
import { isValidWeekValue } from "../../features/contracts/reserve/reserveGuards";
import type { HistoriqueRow } from "../../types/bilan";
import type { Mission } from "../../types/entities";

const mission = (id: string, date: string, montant: number) =>
  ({ id, date_iso: date, date_mission: date, montant, duree: 1, patron_id: "p1" }) as unknown as Mission;

const MISSIONS = [
  mission("s3-2026", "2026-01-13", 90),
  mission("s51-2026", "2026-12-14", 100),
  mission("s53-2026", "2026-12-30", 170),
  mission("s1-2027", "2027-01-05", 200),
  mission("s3-2027", "2027-01-19", 300),
];

const ids = (list: Mission[]) => list.map((m) => m.id);

describe("identité d'une semaine", () => {
  it("garde le format historique pour 2026 et ajoute l'année ensuite", () => {
    expect(weekToValue({ week: 53, year: 2026 })).toBe("53");
    expect(weekToValue({ week: 3, year: 2027 })).toBe("2027-W03");
    expect(weekToIndex({ week: 53, year: 2026 })).toBe(53);
  });

  it("ordonne les semaines dans le temps d'une année à l'autre", () => {
    const weeks = [
      { week: 1, year: 2025 }, { week: 52, year: 2025 }, { week: 1, year: 2026 },
      { week: 53, year: 2026 }, { week: 1, year: 2027 }, { week: 52, year: 2027 }, { week: 1, year: 2028 },
    ];
    const indexes = weeks.map(weekToIndex);
    expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);
    expect(indexes.map(indexToWeek)).toEqual(weeks);
    expect(weeks.map((w) => parseWeekValue(weekToValue(w)))).toEqual(weeks);
  });

  it("refuse une année, un mois ou un numéro impossible", () => {
    for (const value of ["2026", "2026-04", "0", "54", "2027-W54", "", null, undefined]) {
      expect(parseWeekValue(value)).toBeNull();
      expect(isValidWeekValue(value)).toBe(false);
    }
    expect(isValidWeekValue("2027-W03")).toBe(true);
  });

  it("sait que 2026 a 53 semaines et 2027 en a 52", () => {
    expect(weekExists({ week: 53, year: 2026 })).toBe(true);
    expect(weekExists({ week: 53, year: 2027 })).toBe(false);
  });
});

describe.each(["2026-12-30T12:00:00", "2027-01-01T12:00:00", "2027-01-20T12:00:00"])("bilans vus le %s", (today) => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(today));
    vi.mocked(missionsApi.fetchMissions).mockResolvedValue(MISSIONS);
    vi.mocked(authService.getCurrentUserOrNull).mockResolvedValue({ id: "u1" } as never);
  });
  afterEach(() => vi.useRealTimers());

  const loadMissions = async () => {
    const { result } = renderHook(() => useMissions());
    await act(async () => { await result.current.fetchMissions(); });
    return result.current;
  };

  it("retrouve les missions de la bonne année", async () => {
    const { getMissionsByPeriod } = await loadMissions();
    expect(ids(getMissionsByPeriod("semaine", "51"))).toEqual(["s51-2026"]);
    expect(ids(getMissionsByPeriod("semaine", "53"))).toEqual(["s53-2026"]);
    expect(ids(getMissionsByPeriod("semaine", "3"))).toEqual(["s3-2026"]);
    expect(ids(getMissionsByPeriod("semaine", "2027-W03"))).toEqual(["s3-2027"]);
  });

  it("calcule des dates qui ne dépendent pas du jour", () => {
    expect(computePeriodDates("semaine", "53")).toEqual({ debutPeriode: "2026-12-28", finPeriode: "2027-01-03" });
    expect(computePeriodDates("semaine", "2027-W03")).toEqual({ debutPeriode: "2027-01-18", finPeriode: "2027-01-24" });
  });

  it("reconstruire ne remet pas à zéro une semaine de 2026", async () => {
    vi.mocked(bilanRepository.fetchBilanByPeriodAndPatron).mockResolvedValue({ id: "row" });
    const { getMissionsByPeriod } = await loadMissions();
    const { result } = renderHook(() => useBilanDB({
      bilanPeriodType: "semaine", bilanPeriodValue: "51", bilanContent: {} as never, patrons: [],
      triggerAlert: undefined, setBilanPaye: vi.fn(), getMissionsByPeriod, getFraisByWeek: () => [], getTotalFrais: () => 0,
    }));
    await act(async () => { await result.current.rebuildBilans("p1", 51, 51, 2026); });
    expect(bilanRepository.updateBilanRowById).toHaveBeenCalledWith("row", { ca_brut_periode: 100, periode_index: 51 });
  });

  it("reconstruire 2027 vise les lignes de 2027 et ignore la semaine 53 inexistante", async () => {
    vi.mocked(bilanRepository.fetchBilanByPeriodAndPatron).mockResolvedValue(null);
    const { getMissionsByPeriod } = await loadMissions();
    const { result } = renderHook(() => useBilanDB({
      bilanPeriodType: "semaine", bilanPeriodValue: "51", bilanContent: {} as never, patrons: [],
      triggerAlert: undefined, setBilanPaye: vi.fn(), getMissionsByPeriod, getFraisByWeek: () => [], getTotalFrais: () => 0,
    }));
    await act(async () => { await result.current.rebuildBilans("p1", 3, 3, 2027); });
    await act(async () => { await result.current.rebuildBilans("p1", 53, 53, 2027); });
    expect(bilanRepository.insertBilanRow).toHaveBeenCalledTimes(1);
    expect(bilanRepository.insertBilanRow).toHaveBeenCalledWith(
      expect.objectContaining({ periode_value: "2027-W03", periode_index: 103, ca_brut_periode: 300 }),
    );
  });
});

describe("affichage des semaines de plusieurs années", () => {
  it("propose chaque semaine une fois, la plus récente d'abord", () => {
    const { result } = renderHook(() => useBilanPeriod({ missions: MISSIONS }));
    act(() => result.current.calculerPeriodesDisponibles());
    expect(result.current.availablePeriods).toEqual(["2027-W03", "2027-W01", "53", "51", "3"]);
  });

  it("nomme l'année à partir de 2027", () => {
    expect(formatPeriodLabel("semaine", "53")).toBe("Semaine 53");
    expect(formatPeriodLabel("semaine", "2027-W03")).toBe("Semaine 3 (2027)");
    expect(buildPdfFilename("Geoffrey", null, "semaine", "2027-W03")).toBe("Geoffrey semaine 3 2027.pdf");
  });

  it("ouvre la bonne semaine depuis un bilan mois et lit son propre paiement", () => {
    const rows = buildGroupedData([MISSIONS[3]!, MISSIONS[4]!], "mois", new Map([
      [3, { paye: true, datePaiement: "2026-02-01", resteAPercevoir: 0 }],
      [103, { paye: false, datePaiement: null, resteAPercevoir: 300 }],
    ]));
    expect(rows.map((r) => r.periodValue)).toEqual(["2027-W01", "2027-W03"]);
    expect(rows[1]?.paymentStatus).toBe("unpaid");
  });

  it("classe l'historique de la plus récente à la plus ancienne", () => {
    const row = (periode_value: string) =>
      ({ periode_value, periode_index: computePeriodeIndex("semaine", periode_value), paye: false }) as unknown as HistoriqueRow;
    const { impayes } = splitHistoriqueRows([row("53"), row("2027-W01"), row("3")]);
    expect(impayes.map((r) => r.periode_value)).toEqual(["2027-W01", "53", "3"]);
  });
});
