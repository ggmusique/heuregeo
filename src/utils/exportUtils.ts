import * as XLSX from "xlsx";
import { formatEuro, formatHeures, formatDateFR } from "./formatters";
import { summarizeEnNoir } from "../lib/enNoir";

/**
 * Utilitaires d'export (Excel, CSV)
 * Note: L'export PDF est géré par exportPDF_Pro.ts
 */

// ========== EXPORT EXCEL ==========

/**
 * Exporte les données du bilan vers un fichier Excel
 * @param {Object} bilanData - Données du bilan
 * @param {string} periodType - Type de période (semaine, mois, annee)
 * @param {string} periodValue - Valeur de la période
 * @param {string} periodLabel - Label formaté de la période
 * @param {Array} fraisDivers - Liste des frais divers
 */
export const exportToExcel = (
  bilanData: any,
  periodType: string,
  periodValue: string,
  periodLabel: string,
  fraisDivers: any[] = [],
  profile: any = null,
  labels: Record<string, string> = {}
): void => {
  // Validation des entrées
  if (!bilanData) {
    throw new Error("Données du bilan manquantes");
  }

  const { filteredData = [], totalH = 0, totalE = 0 } = bilanData;

  // Calcul des totaux
  let totalFrais = 0;
  if (periodType === "semaine" && Array.isArray(fraisDivers)) {
    totalFrais = fraisDivers.reduce(
      (sum: number, f: any) => sum + (parseFloat(f?.montant) || 0),
      0
    );
  }

  const grandTotal = totalE;
  const totalMissions = totalE - totalFrais;

  // Construction des coordonnées du profil
  const profileRows: any[][] = [];
  if (profile) {
    const fullName = [profile.prenom, profile.nom].filter(Boolean).join(" ");
    if (fullName) profileRows.push([fullName]);
    if (profile.adresse) profileRows.push([profile.adresse]);
    const cityLine = [profile.code_postal, profile.ville].filter(Boolean).join(" ");
    if (cityLine) profileRows.push([cityLine]);
    if (profile.telephone) profileRows.push([profile.telephone]);
    if (profileRows.length > 0) profileRows.push([]);
  }

  // Construction des données
  const data: any[][] = [
    ...profileRows,
    ["HEURES DE GEO"],
    [
      `BILAN ${(periodType || "").toUpperCase()} : ${(
        periodLabel || ""
      ).toUpperCase()}`,
    ],
    [],
    ["DATE", (labels.client || "CLIENT").toUpperCase(), (labels.lieu || "LIEU").toUpperCase(), "DEBUT", "FIN", "PAUSE", "DUREE", "MONTANT", "SUPPLEMENT CLIENT", "NOTE SUPPLEMENT"],
  ];

  // Ajouter les missions
  if (Array.isArray(filteredData)) {
    filteredData.forEach((m: any) => {
      if (!m) return;
      data.push([
        formatDateFR(m.date_iso) || "",
        (m.client || "").toUpperCase(),
        (m.lieu || "-").toUpperCase(),
        m.debut || "",
        m.fin || "",
        (m.pause || 0) + " min",
        formatHeures(m.duree || 0),
        formatEuro(m.montant || 0),
        m.en_noir ? "Supplément client" : "",
        m.en_noir ? (m.en_noir_note || "") : "",
      ]);
    });
  }

  // Ajouter les frais divers (semaine uniquement)
  if (
    totalFrais > 0 &&
    periodType === "semaine" &&
    Array.isArray(fraisDivers)
  ) {
    data.push([], ["FRAIS DIVERS"]);
    data.push(["Description", "Montant"]);
    fraisDivers.forEach((f: any) => {
      if (!f) return;
      data.push([f.description || "", formatEuro(f.montant || 0)]);
    });
    data.push(["TOTAL FRAIS", formatEuro(totalFrais)]);
  }

  // Ajouter les totaux
  data.push(
    [],
    ["", "", "", "", "", "TOTAL HEURES :", formatHeures(totalH), ""],
    ["", "", "", "", "", "TOTAL MISSIONS :", formatEuro(totalMissions), ""],
    ["", "", "", "", "", "TOTAL FRAIS :", "", formatEuro(totalFrais)],
    ["", "", "", "", "", "GRAND TOTAL :", "", formatEuro(grandTotal)]
  );

  const noirSummary = summarizeEnNoir(filteredData);
  if (noirSummary.count > 0) {
    data.push(["", "", "", "", "", "DONT SUPPLEMENT CLIENT :", formatHeures(noirSummary.hours), `${noirSummary.count} mission(s)`]);
  }

  if (bilanData?.contractSummary) {
    const c = bilanData.contractSummary;
    data.push(
      [],
      ["CONTRAT PRO"],
      ["Mode", c.mode],
      ["Quota hebdo", formatHeures(c.quotaHours)],
      ["Heures travaillées", formatHeures(c.workedHours)],
      ["Heures payables", formatHeures(c.payableHours)],
      ["Réserve période", formatHeures(c.reserveHours)],
      ["Dépassement quota", formatHeures(c.quotaOverflowHours)],
      ["Solde réserve", formatHeures(c.reserveBalanceHours)],
    );
  }

  if (Array.isArray(bilanData?.reserveMovements) && bilanData.reserveMovements.length > 0) {
    data.push([], ["MOUVEMENTS RÉSERVE"], ["Date", "Type", "Source", "Delta", "Commentaire"]);
    bilanData.reserveMovements.forEach((m: any) => {
      data.push([
        formatDateFR(m.date) || "",
        m.type || "",
        m.source || "",
        formatHeures(Number(m.deltaHours || 0)),
        m.comment || "",
      ]);
    });
  }

  // Créer et sauvegarder le fichier
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Bilan");

  const fileName = `Geo_${periodType || "export"}_${(periodValue || "").replace(
    /-/g,
    "_"
  )}.xlsx`;
  XLSX.writeFile(wb, fileName);
};

// ========== EXPORT CSV ==========

/**
 * Exporte les données du bilan vers un fichier CSV
 * @param {Object} bilanContent - Contenu du bilan
 * @param {string} periodType - Type de période
 * @param {string} periodValue - Valeur de la période
 * @param {boolean} includeFrais - Inclure les frais divers
 */
export const exportToCSV = (
  bilanContent: any,
  periodType: string,
  periodValue: string,
  includeFrais: boolean = false,
  labels: Record<string, string> = {}
): void => {
  // Validation des entrées
  if (!bilanContent) {
    throw new Error("Contenu du bilan manquant");
  }

  const filteredMissions = bilanContent.filteredData || [];

  if (filteredMissions.length === 0) {
    throw new Error("Aucune mission dans cette période");
  }

  // En-têtes
  const headers = [
    "Date",
    labels.client || "Client",
    labels.lieu   || "Lieu",
    "Début",
    "Fin",
    "Pause (min)",
    "Durée (heures)",
    "Montant (€)",
    "Supplément client",
    "Note supplément",
  ];

  // Lignes de données
  const rows = filteredMissions.map((m: any) => {
    if (!m) return [];
    return [
      formatDateFR(m.date_iso) || "",
      `"${(m.client || "").replace(/"/g, '""')}"`,
      `"${(m.lieu || "-").replace(/"/g, '""')}"`,
      m.debut || "",
      m.fin || "",
      m.pause || 0,
      (m.duree?.toFixed(2) || "0.00").replace(".", ","),
      (m.montant?.toFixed(2) || "0.00").replace(".", ","),
      m.en_noir ? "Supplément client" : "",
      `"${(m.en_noir && m.en_noir_note ? m.en_noir_note : "").replace(/"/g, '""')}"`,
    ];
  });

  // BOM UTF-8 pour Excel français
  const BOM = "\uFEFF";
  let csvContent = BOM;
  csvContent += headers.join(";") + "\n";
  csvContent += rows.map((row: any[]) => row.join(";")).join("\n");

  const noirSummary = summarizeEnNoir(filteredMissions);
  if (noirSummary.count > 0) {
    csvContent += `\nDont supplément client;${noirSummary.hours.toFixed(2).replace(".", ",")} h;${noirSummary.count} mission(s);inclus dans le total\n`;
  }

  // Ajouter les frais divers si demandé
  if (
    includeFrais &&
    periodType === "semaine" &&
    Array.isArray(bilanContent.fraisDivers) &&
    bilanContent.fraisDivers.length > 0
  ) {
    csvContent += "\n\nFRAIS DIVERS\n";
    csvContent += "Description;Montant (€);Date\n";

    const fraisRows = bilanContent.fraisDivers.map((f: any) => {
      if (!f) return [];
      return [
        `"${(f.description || "").replace(/"/g, '""')}"`,
        (f.montant?.toFixed(2) || "0.00").replace(".", ","),
        formatDateFR(f.date_frais) || "-",
      ];
    });

    csvContent += fraisRows.map((row: any[]) => row.join(";")).join("\n");

    const totalFrais = bilanContent.totalFrais || 0;
    csvContent += `\nTOTAL FRAIS;${totalFrais.toFixed(2).replace(".", ",")}\n`;
  }

  if (bilanContent.contractSummary) {
    const c = bilanContent.contractSummary;
    csvContent += "\n\nCONTRAT PRO\n";
    csvContent += "Champ;Valeur\n";
    csvContent += `Mode;${c.mode}\n`;
    csvContent += `Quota hebdo;${(c.quotaHours || 0).toFixed(2).replace(".", ",")} h\n`;
    csvContent += `Heures travaillees;${(c.workedHours || 0).toFixed(2).replace(".", ",")} h\n`;
    csvContent += `Heures payables;${(c.payableHours || 0).toFixed(2).replace(".", ",")} h\n`;
    csvContent += `Reserve periode;${(c.reserveHours || 0).toFixed(2).replace(".", ",")} h\n`;
    csvContent += `Depassement quota;${(c.quotaOverflowHours || 0).toFixed(2).replace(".", ",")} h\n`;
    csvContent += `Solde reserve;${(c.reserveBalanceHours || 0).toFixed(2).replace(".", ",")} h\n`;
  }

  if (Array.isArray(bilanContent.reserveMovements) && bilanContent.reserveMovements.length > 0) {
    csvContent += "\n\nMOUVEMENTS RESERVE\n";
    csvContent += "Date;Type;Source;Delta (h);Commentaire\n";
    bilanContent.reserveMovements.forEach((movement: any) => {
      csvContent += [
        formatDateFR(movement.date) || "",
        movement.type || "",
        movement.source || "",
        (Number(movement.deltaHours || 0)).toFixed(2).replace(".", ","),
        `"${String(movement.comment || "").replace(/"/g, '""')}"`,
      ].join(";") + "\n";
    });
  }

  // Créer et télécharger le fichier
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.setAttribute("href", url);

  const periodStr = (periodValue || "").replace(/-/g, "_");
  const typeStr = includeFrais ? "complet" : "missions";
  const dateStr = new Date().toISOString().slice(0, 10);

  link.setAttribute(
    "download",
    `Heures_Geo_${
      periodType || "export"
    }_${periodStr}_${typeStr}_${dateStr}.csv`
  );

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Libérer l'URL
  URL.revokeObjectURL(url);
};

// ========== EXPORT PDF (LEGACY) ==========
// Note: Utilisez exportPDF_Pro.ts pour l'export PDF
// Cette fonction est conservée pour compatibilité si nécessaire

/**
 * @deprecated Utilisez exportToPDFPro de exportPDF_Pro.ts à la place
 */
export const exportToPDF = (bilanContent: any, periodType: string): void => {
  console.warn("exportToPDF est déprécié. Utilisez exportToPDFPro à la place.");

  const jsPDFLib = (window as unknown as { jspdf?: { jsPDF: typeof import("jspdf").default } }).jspdf;
  if (!jsPDFLib) {
    throw new Error("PDF non prêt");
  }

  if (!bilanContent) {
    throw new Error("Contenu du bilan manquant");
  }

  const doc = new jsPDFLib.jsPDF();

  // En-tête
  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, 210, 40, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.text("HEURES DE GEO", 14, 22);
  doc.setFontSize(12);
  doc.text(
    `BILAN ${(periodType || "").toUpperCase()} : ${(
      bilanContent.titre || ""
    ).toUpperCase()}`,
    14,
    32
  );

  let y = 50;

  // Détail des missions (semaine uniquement)
  if (periodType === "semaine" && bilanContent.filteredData?.length > 0) {
    const colWidths = [30, 55, 25, 25, 25, 35];
    const tableWidth = colWidths.reduce((a: number, b: number) => a + b, 0);
    const startX = (210 - tableWidth) / 2;

    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(79, 70, 229);
    doc.text("DÉTAIL DES MISSIONS", startX, y);
    y += 10;

    doc.setDrawColor(79, 70, 229);
    doc.setLineWidth(0.5);
    doc.line(startX, y, startX + tableWidth, y);
    y += 6;

    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(100, 100, 100);
    let x = startX;
    ["DATE", "CLIENT", "DÉBUT", "PAUSE", "FIN", "MONTANT"].forEach(
      (header: string, i: number) => {
        doc.text(header, x + colWidths[i] / 2, y, { align: "center" });
        x += colWidths[i];
      }
    );
    y += 8;

    doc.setDrawColor(200, 200, 200);
    doc.line(startX, y - 2, startX + tableWidth, y - 2);
    y += 4;

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    bilanContent.filteredData.forEach((mission: any, index: number) => {
      if (!mission) return;

      if (y > 260) {
        doc.addPage();
        y = 20;
      }

      if (index % 2 === 0) {
        doc.setFillColor(245, 245, 255);
        doc.rect(startX, y - 2, tableWidth, 7, "F");
      }

      x = startX;
      doc.setTextColor(0, 0, 0);
      doc.text(formatDateFR(mission.date_iso) || "", x + colWidths[0] / 2, y, {
        align: "center",
      });
      x += colWidths[0];

      doc.text(
        (mission.client || "").substring(0, 20),
        x + colWidths[1] / 2,
        y,
        {
          align: "center",
        }
      );
      x += colWidths[1];

      doc.setTextColor(79, 70, 229);
      doc.setFont("helvetica", "bold");
      doc.text(mission.debut || "-", x + colWidths[2] / 2, y, {
        align: "center",
      });
      x += colWidths[2];

      doc.text(
        mission.pause > 0 ? `${mission.pause} min` : "-",
        x + colWidths[3] / 2,
        y,
        { align: "center" }
      );
      x += colWidths[3];

      doc.text(mission.fin || "-", x + colWidths[4] / 2, y, {
        align: "center",
      });
      x += colWidths[4];

      doc.setTextColor(34, 197, 94);
      doc.text(formatEuro(mission.montant || 0), x + colWidths[5] / 2, y, {
        align: "center",
      });

      y += 7;
    });

    y += 15;
  }

  // Frais divers
  if (periodType === "semaine" && bilanContent.fraisDivers?.length > 0) {
    const lineHeight = 7;
    const hauteurFrais = 15 + bilanContent.fraisDivers.length * lineHeight;
    if (y + hauteurFrais > 260) {
      doc.addPage();
      y = 20;
    }

    doc.setFillColor(254, 252, 232);
    doc.roundedRect(12, y, 186, hauteurFrais + 5, 3, 3, "F");
    doc.setDrawColor(245, 158, 11);
    doc.roundedRect(12, y, 186, hauteurFrais + 5, 3, 3, "S");

    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(245, 158, 11);
    doc.text("FRAIS DIVERS", 18, y + 8);

    doc.setFontSize(9);
    let fraisY = y + 16;
    bilanContent.fraisDivers.forEach((frais: any) => {
      if (!frais) return;
      doc.text(`• ${frais.description || ""}`, 20, fraisY);
      doc.setFont("helvetica", "bold");
      doc.text(`${formatEuro(frais.montant || 0)}`, 150, fraisY);
      fraisY += lineHeight;
    });
    y = fraisY + 10;
  }

  // Récapitulatif
  if (y > 220) {
    doc.addPage();
    y = 20;
  }

  const totalFrais = bilanContent.totalFrais || 0;
  const totalE = bilanContent.totalE || 0;
  const totalH = bilanContent.totalH || 0;
  const totalMissions = totalE - totalFrais;
  const hauteurCadre = 55;

  doc.setFillColor(240, 240, 240);
  doc.roundedRect(14, y + 2, 182, hauteurCadre, 3, 3, "F");
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(12, y, 186, hauteurCadre, 3, 3, "F");
  doc.setDrawColor(79, 70, 229);
  doc.roundedRect(12, y, 186, hauteurCadre, 3, 3, "S");

  doc.setFillColor(79, 70, 229);
  doc.roundedRect(12, y, 186, 15, 3, 3, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text("RÉCAPITULATIF", 18, y + 10);

  doc.setTextColor(60, 60, 60);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text("Total Heures:", 20, y + 24);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(79, 70, 229);
  doc.text(`${formatHeures(totalH)}`, 140, y + 24);

  doc.setTextColor(60, 60, 60);
  doc.text("Total Missions:", 20, y + 34);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(34, 197, 94);
  doc.text(`${formatEuro(totalMissions)}`, 140, y + 34);

  let ligne = y + 44;
  if (totalFrais > 0) {
    doc.setTextColor(60, 60, 60);
    doc.text("Total Frais:", 20, ligne);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(245, 158, 11);
    doc.text(`${formatEuro(totalFrais)}`, 140, ligne);
  }

  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text("GRAND TOTAL:", 20, ligne + 8);
  doc.setFontSize(12);
  doc.text(`${formatEuro(totalE)}`, 140, ligne + 8);

  y = ligne + 20;

  // Suivi des acomptes
  if (periodType === "semaine") {
    const hasAcomptes =
      (bilanContent.soldeAcomptesAvant || 0) > 0 ||
      (bilanContent.acomptesDansPeriode || 0) > 0 ||
      (bilanContent.totalAcomptes || 0) > 0 ||
      (bilanContent.soldeAcomptesApres || 0) > 0;

    if (hasAcomptes) {
      if (y > 240) {
        doc.addPage();
        y = 20;
      }

      const hauteurAcomptes = 55;
      doc.setFillColor(30, 41, 59);
      doc.roundedRect(12, y, 186, hauteurAcomptes, 3, 3, "F");
      doc.setDrawColor(99, 102, 241);
      doc.roundedRect(12, y, 186, hauteurAcomptes, 3, 3, "S");

      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(99, 102, 241);
      doc.text("SUIVI DES ACOMPTES", 18, y + 10);

      doc.setFontSize(9);
      doc.setTextColor(200, 200, 255);
      let ay = y + 22;

      doc.text(
        `Solde avant période : ${formatEuro(
          bilanContent.soldeAcomptesAvant || 0
        )}`,
        18,
        ay
      );
      ay += 6;
      doc.text(
        `Reçus cette période : +${formatEuro(
          bilanContent.acomptesDansPeriode || 0
        )}`,
        18,
        ay
      );
      ay += 6;
      doc.text(
        `Déduit cette période : -${formatEuro(
          bilanContent.totalAcomptes || 0
        )}`,
        18,
        ay
      );
      ay += 8;

      doc.setTextColor(34, 197, 94);
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.text(
        `Solde restant à reporter : ${formatEuro(
          bilanContent.soldeAcomptesApres || 0
        )}`,
        18,
        ay
      );
    }
  }

  const fileName = `GeoBilan_${(bilanContent.titre || "export").replace(
    /\s+/g,
    "_"
  )}_complet.pdf`;
  doc.save(fileName);
};
