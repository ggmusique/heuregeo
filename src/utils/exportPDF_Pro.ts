import jsPDF from "jspdf";
import "jspdf-autotable";
import { formatEuro as formatEuroUi, formatHeures as formatHeuresUi, formatDateFR } from "./formatters";
import { summarizeEnNoir } from "../lib/enNoir";
import { buildPdfFilename } from "./pdfFilename";
import { parseWeekValue } from "../lib/weekPeriod";

/** jsPDF Helvetica cannot draw the French narrow no-break space (U+202F). */
const pdfSafe = (value: string): string => value.replace(/[\u202f\u00a0\u2009]/g, " ");
const formatEuro = (num: number): string => pdfSafe(formatEuroUi(num));
const formatHeures = (num: number): string => pdfSafe(formatHeuresUi(num));

/**
 * PALETTE CLASSIQUE PRO — Blanc / Bleu Marine
 */
const COLORS = {
  navy:          [15,  40,  80],   // bleu marine foncé
  navyMid:       [26,  58, 110],   // bleu marine moyen
  navyLight:     [44,  82, 148],   // bleu marine clair
  gold:          [180, 145,  60],  // or discret
  white:         [255, 255, 255],
  offWhite:      [248, 249, 252],
  light:         [235, 240, 250],  // bleu très clair (zèbre)
  border:        [210, 220, 235],
  textPrimary:   [20,  30,  50],
  textSecondary: [90, 110, 140],
  success:       [22, 120,  70],
  danger:        [180,  40,  40],
  warning:       [160, 110,  20],
};

/**
 * Génère le numéro de document unique
 */
const generateDocRef = (periodType: string, periodValue: string): string => {
  let year = new Date().getFullYear();
  let periodStr = "PER";
  if (periodType === "semaine") {
    const parsed = parseWeekValue(periodValue);
    if (parsed) {
      year = parsed.year;
      periodStr = `S${String(parsed.week).padStart(2, "0")}`;
    }
  } else if (periodType === "mois") {
    const m = String(periodValue).match(/-(\d{2})$/);
    if (m) periodStr = `M${m[1]}`;
  } else if (periodType === "annee") {
    periodStr = `A${periodValue}`;
  }
  const suffix = Math.floor(100 + Math.random() * 900);
  return `GEO-${year}-${periodStr}-${suffix}`;
};

// ─────────────────────────────────────────────
// EN-TÊTE
// ─────────────────────────────────────────────
const drawHeader = (doc: any, bilanContent: any, periodType: string, periodValue: string): number => {
  try {
    const pageW = 210;

    // Bande navy principale
    doc.setFillColor(...COLORS.navy);
    doc.rect(0, 0, pageW, 44, "F");

    // Bande or fine en bas du header
    doc.setFillColor(...COLORS.gold);
    doc.rect(0, 44, pageW, 1.5, "F");

    // Titre
    doc.setTextColor(...COLORS.white);
    doc.setFontSize(18);
    doc.setFont(undefined, "bold");
    doc.text("HEURES DE GEO", 15, 22);

    // Sous-titre
    doc.setFontSize(9);
    doc.setFont(undefined, "normal");
    doc.setTextColor(180, 200, 230);
    doc.text("Rapport d'activité professionnel", 15, 30);

    // Bloc référence (droite)
    const docRef = generateDocRef(periodType, periodValue);
    const periodText = `${periodType.toUpperCase()} — ${bilanContent.titre || ""}`;
    const dateGen = new Date().toLocaleDateString("fr-FR", {
      day: "2-digit", month: "long", year: "numeric",
    });

    doc.setFillColor(...COLORS.navyMid);
    doc.roundedRect(128, 7, 72, 32, 3, 3, "F");
    doc.setDrawColor(...COLORS.gold);
    doc.setLineWidth(0.8);
    doc.roundedRect(128, 7, 72, 32, 3, 3, "S");

    doc.setTextColor(...COLORS.gold);
    doc.setFontSize(7);
    doc.setFont(undefined, "bold");
    doc.text("RÉFÉRENCE", 164, 14, { align: "center" });

    doc.setTextColor(...COLORS.white);
    doc.setFontSize(8);
    doc.setFont(undefined, "bold");
    doc.text(docRef, 164, 21, { align: "center" });

    doc.setFontSize(7.5);
    doc.setFont(undefined, "normal");
    doc.setTextColor(180, 200, 230);
    doc.text(periodText, 164, 28, { align: "center" });

    doc.setFontSize(7);
    doc.setTextColor(...COLORS.textSecondary);
    doc.setTextColor(150, 175, 210);
    doc.text(`Généré le ${dateGen}`, 164, 35, { align: "center" });

    return 52;
  } catch (e) {
    console.error("Erreur drawHeader:", e);
    return 52;
  }
};

// ─────────────────────────────────────────────
// PROFIL UTILISATEUR
// ─────────────────────────────────────────────
const drawProfileSection = (doc: any, profile: any, startY: number): number => {
  if (!profile) return startY;
  try {
    const lines: string[] = [];
    const fullName = [profile.prenom, profile.nom].filter(Boolean).join(" ");
    if (fullName) lines.push(fullName);
    if (profile.adresse) lines.push(profile.adresse);
    const cityLine = [profile.code_postal, profile.ville].filter(Boolean).join(" ");
    if (cityLine) lines.push(cityLine);
    if (profile.telephone) lines.push(profile.telephone);
    if (!lines.length) return startY;

    let y = startY;

    // Fond léger
    doc.setFillColor(...COLORS.offWhite);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.4);
    doc.roundedRect(12, y, 110, lines.length * 5 + 6, 2, 2, "FD");

    doc.setFontSize(7);
    doc.setFont(undefined, "bold");
    doc.setTextColor(...COLORS.navyLight);
    doc.text("PRESTATAIRE", 16, y + 5);

    doc.setFont(undefined, "normal");
    doc.setTextColor(...COLORS.textPrimary);
    lines.forEach((line, i) => {
      doc.text(line, 16, y + 10 + i * 5);
    });

    return y + lines.length * 5 + 12;
  } catch (e) {
    console.error("Erreur drawProfileSection:", e);
    return startY;
  }
};

// ─────────────────────────────────────────────
// CARTES KPI
// ─────────────────────────────────────────────
const drawMetrics = (doc: any, bilanContent: any, periodType: string, startY: number): number => {
  try {
    const getFittedFontSize = (text: string, maxWidth: number, initialSize: number, minSize: number = 7): number => {
      let size = initialSize;
      doc.setFontSize(size);
      while (size > minSize && doc.getTextWidth(text) > maxWidth) {
        size -= 0.5;
        doc.setFontSize(size);
      }
      return size;
    };

    const netValue = bilanContent.resteAPercevoir !== undefined
      ? bilanContent.resteAPercevoir
      : bilanContent.totalE || 0;

    let metrics: Array<{ label: string; value: string; accent: number[] }> = [
      { label: "Total Heures",   value: formatHeures(bilanContent.totalH || 0),   accent: COLORS.navyLight },
      { label: "CA Missions",    value: formatEuro(bilanContent.totalE || 0),      accent: COLORS.success   },
    ];

    if (periodType === "semaine" && (bilanContent.totalFrais || 0) > 0) {
      metrics.push({ label: "Frais Divers", value: formatEuro(bilanContent.totalFrais || 0), accent: COLORS.warning });
    }
    if (periodType === "semaine" && (bilanContent.fraisKilometriques?.totalAmount || 0) > 0) {
      metrics.push({ label: "Frais Km", value: formatEuro(bilanContent.fraisKilometriques.totalAmount), accent: COLORS.navyLight });
    }
    if (periodType === "semaine" && (bilanContent.impayePrecedent || 0) > 0) {
      metrics.push({ label: "Impayé reporté", value: `+${formatEuro(bilanContent.impayePrecedent)}`, accent: COLORS.warning });
    }
    if (periodType === "semaine" && (bilanContent.totalAcomptes || 0) > 0) {
      const dateStr = (bilanContent.allocAcompteDates || []).length > 0
        ? `du ${bilanContent.allocAcompteDates.map((d: string) => formatDateFR(d)).join(", ")}`
        : "déduits";
      metrics.push({ label: `Acomptes ${dateStr}`, value: `-${formatEuro(bilanContent.totalAcomptes || 0)}`, accent: COLORS.danger });
    }
    if (periodType === "semaine") {
      metrics.push({ label: "Reste à Percevoir", value: formatEuro(netValue), accent: netValue > 0 ? COLORS.navy : COLORS.success });
    } else {
      metrics.push({ label: "CA Brut Total", value: formatEuro(bilanContent.totalE || 0), accent: COLORS.navyLight });
    }

    const n = metrics.length;
    const gap = 4;
    const cardW = Math.floor((190 - (n - 1) * gap) / n);
    const cardH = 20;
    const cardHBig = 26; // ← hauteur agrandie pour Reste à Percevoir
    let x = 10;
    const y = startY;

    metrics.forEach((m) => {
      const cx = x + cardW / 2;
      const isRAP = m.label === "Reste à Percevoir";
      const thisCardH = isRAP ? cardHBig : cardH;

      // Ombre simulée
      doc.setFillColor(200, 210, 225);
      doc.roundedRect(x + 1, y + 1, cardW, thisCardH, 3, 3, "F");

      // Fond blanc
      doc.setFillColor(...COLORS.white);
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.4);
      doc.roundedRect(x, y, cardW, thisCardH, 3, 3, "FD");

      // Barre colorée en haut
      doc.setFillColor(...m.accent);
      doc.roundedRect(x, y, cardW, 3, 3, 3, "F");
      doc.rect(x, y + 1.5, cardW, 1.5, "F");

      // Label
      doc.setFontSize(6);
      doc.setFont(undefined, "normal");
      doc.setTextColor(...COLORS.textSecondary);
      const labelLines = doc.splitTextToSize(m.label, cardW - 4);
      labelLines.forEach((line: string, i: number) => {
        doc.text(line, cx, y + 9 + i * 3.5, { align: "center" });
      });

      // Valeur (avec réduction auto si le montant dépasse la largeur de carte)
      const baseValueSize = isRAP ? 18 : 9.5;
      const valueMaxWidth = cardW - 6;
      const fittedValueSize = getFittedFontSize(m.value, valueMaxWidth, baseValueSize, isRAP ? 10 : 7);
      doc.setFontSize(fittedValueSize);
      doc.setFont(undefined, "bold");
      doc.setTextColor(...m.accent);
      doc.text(m.value, cx, y + (isRAP ? 20 : 18), { align: "center" });
      x += cardW + gap;
    });

    // On retourne la hauteur max (cardHBig si RAP présent)
    const maxH = metrics.some(m => m.label === "Reste à Percevoir") ? cardHBig : cardH;
    return y + maxH + 5;
  } catch (e) {
    console.error("Erreur drawMetrics:", e);
    return startY + 32;
  }
};

// ─────────────────────────────────────────────
// HELPER : dessine un header de tableau
// ─────────────────────────────────────────────
const drawTableHeader = (doc: any, startX: number, y: number, headers: string[], colWidths: number[], bgColor: number[]): number => {
  const tableWidth = colWidths.reduce((a, b) => a + b, 0);
  doc.setFillColor(...bgColor);
  doc.roundedRect(startX, y, tableWidth, 8, 2, 2, "F");
  doc.setTextColor(...COLORS.white);
  doc.setFontSize(7.5);
  doc.setFont(undefined, "bold");
  let cx = startX;
  headers.forEach((h, i) => {
    doc.text(h, cx + colWidths[i] / 2, y + 5.5, { align: "center" });
    cx += colWidths[i];
  });
  return y + 10;
};

// ─────────────────────────────────────────────
// TABLEAU MISSIONS (SEMAINE)
// ─────────────────────────────────────────────
const drawMissionsTable = (doc: any, bilanContent: any, startY: number, labels: Record<string, string> = {}): number => {
  if (!bilanContent.filteredData?.length) return startY;
  try {
    let y = startY;

    const Lmissions = labels.missions || "missions";
    const Lclient   = labels.client   || "Client";
    const Llieu     = labels.lieu     || "Lieu";

    // Titre section
    doc.setFontSize(11);
    doc.setFont(undefined, "bold");
    doc.setTextColor(...COLORS.navy);
    doc.text("Détail des " + Lmissions.toLowerCase(), 15, y);
    doc.setDrawColor(...COLORS.gold);
    doc.setLineWidth(0.8);
    doc.line(15, y + 2, 75, y + 2);
    y += 5;

    const headers   = ["Date", Lclient, Llieu, "Horaires", "Pause", "Durée", "Montant"];
    const colWidths = [20, 38, 40, 26, 14, 20, 27];
    const startX    = 15;
    const tableW    = colWidths.reduce((a, b) => a + b, 0);

    y = drawTableHeader(doc, startX, y, headers, colWidths, COLORS.navy);

    bilanContent.filteredData.forEach((m: any, idx: number) => {
      const flagged = Boolean(m.en_noir);
      const noirNote = flagged ? String(m.en_noir_note || "").trim() : "";
      const rowH = flagged ? 10.5 : 6.5;
      if (y + rowH > 280) { doc.addPage(); y = 20; }

      if (idx % 2 === 0) {
        doc.setFillColor(...COLORS.light);
        doc.rect(startX, y - 1, tableW, rowH, "F");
      }

      let cx = startX;
      doc.setFontSize(7);

      // Date
      doc.setTextColor(...COLORS.textSecondary);
      doc.setFont(undefined, "normal");
      doc.text(formatDateFR(m.date_iso) || "", cx + colWidths[0] / 2, y + 3.5, { align: "center" });
      cx += colWidths[0];

      // Client
      doc.setTextColor(...COLORS.textPrimary);
      doc.setFont(undefined, "bold");
      doc.text((m.client || "").substring(0, 20), cx + 2, y + 3.5);
      if (flagged) {
        doc.setFont(undefined, "normal");
        doc.setFontSize(6);
        doc.setTextColor(...COLORS.textSecondary);
        const marker = noirNote ? `Supplément client · ${noirNote}` : "Supplément client";
        doc.text(marker.substring(0, 78), startX + colWidths[0] + 2, y + 7.6);
      }
      cx += colWidths[1];

      // Lieu
      doc.setFont(undefined, "normal");
      doc.setTextColor(...COLORS.textSecondary);
      doc.setFontSize(6.5);
      const lieux = bilanContent.lieux || [];
      const lieuObj = lieux.find((l: any) => l.id === m.lieu_id)
        || (m.lieu ? lieux.find((l: any) => l.nom?.toLowerCase().trim() === m.lieu?.toLowerCase().trim()) : null);
      const typeLabel = lieuObj?.type && lieuObj.type !== 'client'
        ? ` (${lieuObj.type.toUpperCase()})`
        : '';
      const lieuName = m.lieu || lieuObj?.nom || '-';
      const lieuDisplay = `${lieuName.substring(0, 22)}${typeLabel}`;
      doc.text(lieuDisplay, cx + 2, y + 3.5);
      cx += colWidths[2];

      // Horaires
      doc.setFontSize(7);
      doc.setTextColor(...COLORS.navyLight);
      doc.setFont(undefined, "bold");
      doc.text(`${m.debut || ""} - ${m.fin || ""}`, cx + colWidths[3] / 2, y + 3.5, { align: "center" });
      cx += colWidths[3];

      // Pause
      doc.setFont(undefined, "normal");
      doc.setTextColor(...COLORS.textSecondary);
      doc.text(m.pause > 0 ? `${m.pause}m` : "-", cx + colWidths[4] / 2, y + 3.5, { align: "center" });
      cx += colWidths[4];

      // Durée
      doc.setTextColor(...COLORS.textPrimary);
      doc.text(formatHeures(m.duree || 0), cx + colWidths[5] / 2, y + 3.5, { align: "center" });
      cx += colWidths[5];

      // Montant
      doc.setFont(undefined, "bold");
      doc.setTextColor(...COLORS.success);
      doc.text(formatEuro(m.montant || 0), cx + colWidths[6] / 2, y + 3.5, { align: "center" });

      y += rowH;
    });

    y += 2;

    // Ligne séparatrice
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.4);
    doc.line(startX, y, startX + tableW, y);
    y += 3;

    // Total missions
    const totH = bilanContent.filteredData.reduce((s: number, m: any) => s + (m.duree || 0), 0);
    const totE = bilanContent.filteredData.reduce((s: number, m: any) => s + (m.montant || 0), 0);

    doc.setFillColor(...COLORS.navyLight);
    doc.roundedRect(startX, y, tableW, 7, 2, 2, "F");
    doc.setFont(undefined, "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.white);
    doc.text("TOTAL " + Lmissions.toUpperCase(), startX + 5, y + 4.5);
    doc.text(formatHeures(totH), startX + tableW - 52, y + 4.5, { align: "center" });
    doc.text(formatEuro(totE),   startX + tableW - 13, y + 4.5, { align: "center" });

    const noirSummary = summarizeEnNoir(bilanContent.filteredData);
    if (noirSummary.count > 0) {
      y += 10;
      doc.setFont(undefined, "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...COLORS.textSecondary);
      doc.text(
        `Dont ${formatHeures(noirSummary.hours)} supplément client (${noirSummary.count}) — inclus dans le total`,
        startX,
        y + 4,
      );
      return y + 12;
    }

    return y + 14;
  } catch (e) {
    console.error("Erreur drawMissionsTable:", e);
    return startY;
  }
};

// ─────────────────────────────────────────────
// TABLEAU FRAIS
// ─────────────────────────────────────────────
const drawFraisTable = (doc: any, bilanContent: any, startY: number): number => {
  if (!bilanContent.fraisDivers?.length) return startY;
  try {
    let y = startY;
    if (y > 230) { doc.addPage(); y = 20; }

    doc.setFontSize(11);
    doc.setFont(undefined, "bold");
    doc.setTextColor(...COLORS.navy);
    doc.text("Frais divers", 15, y);
    doc.setDrawColor(...COLORS.gold);
    doc.setLineWidth(0.8);
    doc.line(15, y + 2, 55, y + 2);
    y += 5;

    const headers   = ["Description", "Date", "Montant"];
    const colWidths = [103, 40, 42];
    const startX    = 15;
    const tableW    = colWidths.reduce((a, b) => a + b, 0);

    y = drawTableHeader(doc, startX, y, headers, colWidths, COLORS.navyMid);

    bilanContent.fraisDivers.forEach((f: any, idx: number) => {
      if (y > 275) { doc.addPage(); y = 20; }
      if (idx % 2 === 0) {
        doc.setFillColor(...COLORS.light);
        doc.rect(startX, y - 1, tableW, 6.5, "F");
      }
      let cx = startX;
      doc.setFontSize(7);

      doc.setTextColor(...COLORS.textPrimary);
      doc.setFont(undefined, "normal");
      doc.text((f.description || "").substring(0, 48), cx + 2, y + 3.5);
      cx += colWidths[0];

      doc.setTextColor(...COLORS.textSecondary);
      doc.text(formatDateFR(f.date_frais) || "-", cx + colWidths[1] / 2, y + 3.5, { align: "center" });
      cx += colWidths[1];

      doc.setFont(undefined, "bold");
      doc.setTextColor(...COLORS.warning);
      doc.text(formatEuro(f.montant || 0), cx + colWidths[2] / 2, y + 3.5, { align: "center" });

      y += 6.5;
    });

    y += 2;
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.4);
    doc.line(startX, y, startX + tableW, y);
    y += 3;

    doc.setFillColor(...COLORS.navyMid);
    doc.roundedRect(startX, y, tableW, 7, 2, 2, "F");
    doc.setFont(undefined, "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.white);
    doc.text("TOTAL FRAIS", startX + 5, y + 4.5);
    doc.text(formatEuro(bilanContent.totalFrais || 0), startX + tableW - 5, y + 4.5, { align: "right" });

    return y + 14;
  } catch (e) {
    console.error("Erreur drawFraisTable:", e);
    return startY;
  }
};

// ─────────────────────────────────────────────
// FRAIS KILOMÉTRIQUES
// ─────────────────────────────────────────────
const drawKmFeesTable = (doc: any, bilanContent: any, startY: number, labels: Record<string, string> = {}): number => {
  const km = bilanContent.fraisKilometriques;
  if (!km?.totalAmount || km.totalAmount <= 0) return startY;
  const validItems = (km.items || []).filter((i: any) => i.amount !== null && i.amount > 0);
  if (!validItems.length) return startY;
  try {
    let y = startY;
    if (y > 230) { doc.addPage(); y = 20; }

    doc.setFontSize(11);
    doc.setFont(undefined, "bold");
    doc.setTextColor(...COLORS.navy);
    doc.text("Frais kilométriques", 15, y);
    doc.setDrawColor(...COLORS.gold);
    doc.setLineWidth(0.8);
    doc.line(15, y + 2, 75, y + 2);
    y += 5;

    const headers = ["Date", (labels.lieu || "Lieu") + " / " + (labels.client || "Client"), "Km (AR)", "Montant"];
    const colWidths = [30, 85, 30, 40];
    const startX = 15;
    const tableW = colWidths.reduce((a, b) => a + b, 0);

    y = drawTableHeader(doc, startX, y, headers, colWidths, COLORS.navyMid);

    validItems.forEach((item: any, idx: number) => {
      if (y > 275) { doc.addPage(); y = 20; }
      if (idx % 2 === 0) {
        doc.setFillColor(...COLORS.light);
        doc.rect(startX, y - 1, tableW, 6.5, "F");
      }
      let cx = startX;
      doc.setFontSize(7);

      doc.setTextColor(...COLORS.textSecondary);
      doc.setFont(undefined, "normal");
      doc.text(formatDateFR(item.date) || "-", cx + 2, y + 3.5);
      cx += colWidths[0];

      doc.setTextColor(...COLORS.textPrimary);
      doc.text((item.labelLieuOuClient || "").substring(0, 40), cx + 2, y + 3.5);
      cx += colWidths[1];

      doc.setTextColor(...COLORS.navyLight);
      doc.text(`${Math.round(item.kmTotal || 0)} km`, cx + colWidths[2] / 2, y + 3.5, { align: "center" });
      cx += colWidths[2];

      doc.setFont(undefined, "bold");
      doc.setTextColor(...COLORS.success);
      doc.text(formatEuro(item.amount || 0), cx + colWidths[3] / 2, y + 3.5, { align: "center" });

      y += 6.5;
    });

    y += 2;
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.4);
    doc.line(startX, y, startX + tableW, y);
    y += 3;

    doc.setFillColor(...COLORS.navyMid);
    doc.roundedRect(startX, y, tableW, 7, 2, 2, "F");
    doc.setFont(undefined, "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.white);
    doc.text("TOTAL FRAIS KM", startX + 5, y + 4.5);
    doc.text(`${Math.round(km.totalKm || 0)} km`, startX + tableW - 55, y + 4.5, { align: "center" });
    doc.text(formatEuro(km.totalAmount || 0), startX + tableW - 5, y + 4.5, { align: "right" });

    return y + 14;
  } catch (e) {
    console.error("Erreur drawKmFeesTable:", e);
    return startY;
  }
};

// ─────────────────────────────────────────────
// SECTION ACOMPTES
// ─────────────────────────────────────────────
const drawAcomptesSection = (doc: any, bilanContent: any, startY: number): number => {
  const hasAcomptes =
    (bilanContent.soldeAcomptesAvant  || 0) > 0 ||
    (bilanContent.acomptesDansPeriode || 0) > 0 ||
    (bilanContent.soldeAcomptesApres  || 0) > 0;
  if (!hasAcomptes) return startY;

  try {
    let y = startY;
    if (y > 240) { doc.addPage(); y = 20; }

    doc.setFontSize(11);
    doc.setFont(undefined, "bold");
    doc.setTextColor(...COLORS.navy);
    doc.text("Suivi des acomptes", 15, y);
    doc.setDrawColor(...COLORS.gold);
    doc.setLineWidth(0.8);
    doc.line(15, y + 2, 72, y + 2);
    y += 5;

    const boxW = 185;
    const boxX = 12;

    doc.setFillColor(...COLORS.offWhite);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.5);
    doc.roundedRect(boxX, y, boxW, 38, 3, 3, "FD");

    // Barre navy gauche
    doc.setFillColor(...COLORS.navy);
    doc.roundedRect(boxX, y, 3, 38, 2, 2, "F");

    y += 7;
    const rows = [
      { label: "Solde avant période",          value: formatEuro(bilanContent.soldeAcomptesAvant  || 0), color: COLORS.textSecondary },
      { label: "Acomptes reçus cette période",  value: `+${formatEuro(bilanContent.acomptesDansPeriode || 0)}`, color: COLORS.success },
      { label: "Consommé cette période",        value: `-${formatEuro(bilanContent.totalAcomptes   || 0)}`, color: COLORS.danger   },
    ];

    doc.setFontSize(8);
    rows.forEach((r) => {
      doc.setFont(undefined, "normal");
      doc.setTextColor(...COLORS.textSecondary);
      doc.text(r.label, boxX + 8, y);
      doc.setFont(undefined, "bold");
      doc.setTextColor(...r.color);
      doc.text(r.value, boxX + boxW - 5, y, { align: "right" });
      y += 7;
    });

    // Ligne séparatrice
    doc.setDrawColor(...COLORS.border);
    doc.line(boxX + 8, y, boxX + boxW - 8, y);
    y += 5;

    // Solde à reporter en grand
    doc.setFillColor(...COLORS.navy);
    doc.roundedRect(boxX + 3, y - 3, boxW - 6, 9, 2, 2, "F");
    doc.setFont(undefined, "bold");
    doc.setFontSize(9);
    doc.setTextColor(...COLORS.white);
    doc.text("SOLDE À REPORTER", boxX + 8, y + 3);
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.gold);
    doc.text(formatEuro(bilanContent.soldeAcomptesApres || 0), boxX + boxW - 5, y + 3, { align: "right" });

    return y + 14;
  } catch (e) {
    console.error("Erreur drawAcomptesSection:", e);
    return startY;
  }
};

const drawContractSection = (doc: any, bilanContent: any, startY: number): number => {
  const summary = bilanContent?.contractSummary;
  if (!summary || summary.mode !== "pro") return startY;

  try {
    let y = startY;
    if (y > 250) {
      doc.addPage();
      y = 20;
    }

    doc.setFontSize(11);
    doc.setFont(undefined, "bold");
    doc.setTextColor(...COLORS.navy);
    doc.text("Contrat Pro", 15, y);
    doc.setDrawColor(...COLORS.gold);
    doc.line(15, y + 2, 55, y + 2);
    y += 8;

    const externalHours = Number(summary.contractualExternalHours ?? Math.min(Number(summary.workedHours || 0), Number(summary.quotaHours || 0)));
    const surplusHours = Number(summary.surplusHours ?? summary.quotaOverflowHours ?? 0);
    const surplusRule = String(summary.surplusRule || "payable");
    const surplusGross = Number(summary.surplusGrossAmount || 0);
    const acompteApplied = Number(summary.acompteAppliedAmount || 0);
    const fraisRemboursables = Number(summary.fraisRemboursablesAmount || 0);
    const fraisDeductibles = Number(summary.fraisDeductiblesAmount || 0);
    const totalApp = Number(summary.appTotalAmount || Math.max(0, surplusGross - acompteApplied + fraisRemboursables - fraisDeductibles));

    const lines = [
      ["Type de contrat", String(summary.contractType || "other").toUpperCase()],
      ["Heures / semaine", formatHeures(summary.quotaHours || 0)],
      ["Heures contractuelles", `${formatHeures(externalHours)} (${summary.externalPaymentLabel || "payé par source externe"})`],
      ["Heures supplémentaires", formatHeures(surplusHours)],
      ["Règle surplus", surplusRule],
      ["Surplus payable", formatHeures(summary.payableHours || 0)],
      ["Surplus banque", formatHeures(summary.reserveHours || 0)],
      ["Montant surplus", formatEuro(surplusGross)],
      ["Acomptes (surplus)", `-${formatEuro(acompteApplied)}`],
      ["Frais remboursables", `+${formatEuro(fraisRemboursables)}`],
      ["Frais déductibles", `-${formatEuro(fraisDeductibles)}`],
      ["Total app", formatEuro(totalApp)],
      ["Solde réserve", formatHeures(summary.reserveBalanceHours || 0)],
    ];

    lines.forEach(([label, value], idx) => {
      doc.setFillColor(...(idx % 2 === 0 ? COLORS.light : COLORS.offWhite));
      doc.rect(15, y - 4, 180, 7, "F");
      doc.setTextColor(...COLORS.textPrimary);
      doc.setFont(undefined, "bold");
      doc.setFontSize(8);
      doc.text(label, 18, y);
      doc.setFont(undefined, "normal");
      doc.text(value, 190, y, { align: "right" });
      y += 7;
    });

    const movements = Array.isArray(bilanContent?.reserveMovements)
      ? bilanContent.reserveMovements.slice(0, 5)
      : [];

    if (movements.length > 0) {
      y += 3;
      doc.setFont(undefined, "bold");
      doc.setFontSize(9);
      doc.setTextColor(...COLORS.navyMid);
      doc.text("Derniers mouvements réserve", 15, y);
      y += 6;

      movements.forEach((movement: any, idx: number) => {
        if (y > 270) {
          doc.addPage();
          y = 20;
        }
        doc.setFillColor(...(idx % 2 === 0 ? COLORS.offWhite : COLORS.white));
        doc.rect(15, y - 4, 180, 7, "F");
        doc.setTextColor(...COLORS.textSecondary);
        doc.setFont(undefined, "normal");
        doc.setFontSize(7.5);
        doc.text(formatDateFR(movement.date || "") || "-", 18, y);
        doc.text(String(movement.type || ""), 52, y);
        const delta = Number(movement.deltaHours || 0);
        doc.setTextColor(...(delta >= 0 ? COLORS.success : COLORS.warning));
        doc.text(`${delta >= 0 ? "+" : ""}${formatHeures(delta)}`, 142, y, { align: "right" });
        doc.setTextColor(...COLORS.textSecondary);
        doc.text(String(movement.source || ""), 188, y, { align: "right" });
        y += 7;
      });
    }

    return y + 4;
  } catch (e) {
    console.error("Erreur drawContractSection:", e);
    return startY;
  }
};

// ─────────────────────────────────────────────
// RÉSUMÉ PAR SEMAINE (BILAN MOIS)
// ─────────────────────────────────────────────
const drawWeeklySummary = (doc: any, bilanContent: any, startY: number): number => {
  if (!bilanContent.groupedData?.length) return startY;
  try {
    let y = startY;
    doc.setFontSize(11);
    doc.setFont(undefined, "bold");
    doc.setTextColor(...COLORS.navy);
    doc.text("Résumé par semaine", 15, y);
    doc.setDrawColor(...COLORS.gold);
    doc.setLineWidth(0.8);
    doc.line(15, y + 2, 72, y + 2);
    y += 8;

    const headers   = ["Semaine", "Heures", "Montant"];
    const colWidths = [120, 35, 30];
    const startX    = 15;
    const tableW    = colWidths.reduce((a, b) => a + b, 0);

    y = drawTableHeader(doc, startX, y, headers, colWidths, COLORS.navy);

    bilanContent.groupedData.forEach((g: any, idx: number) => {
      if (y > 268) { doc.addPage(); y = 20; }
      if (idx % 2 === 0) {
        doc.setFillColor(...COLORS.light);
        doc.rect(startX, y - 1, tableW, 7.5, "F");
      }
      let cx = startX;
      doc.setFontSize(8);

      doc.setTextColor(...COLORS.textPrimary);
      doc.setFont(undefined, "bold");
      doc.text(g.label || "", cx + 5, y + 4);
      cx += colWidths[0];

      doc.setFont(undefined, "normal");
      doc.setTextColor(...COLORS.navyLight);
      doc.text(formatHeures(g.h || 0), cx + colWidths[1] / 2, y + 4, { align: "center" });
      cx += colWidths[1];

      doc.setFont(undefined, "bold");
      doc.setTextColor(...COLORS.success);
      doc.text(formatEuro(g.e || 0), cx + colWidths[2] / 2, y + 4, { align: "center" });

      y += 7.5;
    });

    y += 4;
    doc.setFillColor(...COLORS.navy);
    doc.roundedRect(startX, y, tableW, 8, 2, 2, "F");
    doc.setFont(undefined, "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.white);
    doc.text("TOTAL", startX + 5, y + 5.5);
    doc.text(formatHeures(bilanContent.totalH || 0), startX + colWidths[0] + colWidths[1] / 2, y + 5.5, { align: "center" });
    doc.setTextColor(...COLORS.gold);
    doc.text(formatEuro(bilanContent.totalE || 0), startX + colWidths[0] + colWidths[1] + colWidths[2] / 2, y + 5.5, { align: "center" });

    return y + 16;
  } catch (e) {
    console.error("Erreur drawWeeklySummary:", e);
    return startY;
  }
};

// ─────────────────────────────────────────────
// RÉSUMÉ PAR MOIS (BILAN ANNÉE)
// ─────────────────────────────────────────────
const drawMonthlySummary = (doc: any, bilanContent: any, startY: number): number => {
  if (!bilanContent.groupedData?.length) return startY;
  try {
    let y = startY;
    doc.setFontSize(11);
    doc.setFont(undefined, "bold");
    doc.setTextColor(...COLORS.navy);
    doc.text("Résumé par mois", 15, y);
    doc.setDrawColor(...COLORS.gold);
    doc.setLineWidth(0.8);
    doc.line(15, y + 2, 65, y + 2);
    y += 8;

    const headers   = ["Mois", "Heures", "Montant"];
    const colWidths = [120, 35, 30];
    const startX    = 15;
    const tableW    = colWidths.reduce((a, b) => a + b, 0);

    y = drawTableHeader(doc, startX, y, headers, colWidths, COLORS.navyMid);

    bilanContent.groupedData.forEach((g: any, idx: number) => {
      if (y > 268) { doc.addPage(); y = 20; }
      if (idx % 2 === 0) {
        doc.setFillColor(...COLORS.light);
        doc.rect(startX, y - 1, tableW, 7.5, "F");
      }
      let cx = startX;
      doc.setFontSize(8);

      doc.setTextColor(...COLORS.textPrimary);
      doc.setFont(undefined, "bold");
      doc.text(g.label || "", cx + 5, y + 4);
      cx += colWidths[0];

      doc.setFont(undefined, "normal");
      doc.setTextColor(...COLORS.navyLight);
      doc.text(formatHeures(g.h || 0), cx + colWidths[1] / 2, y + 4, { align: "center" });
      cx += colWidths[1];

      doc.setFont(undefined, "bold");
      doc.setTextColor(...COLORS.success);
      doc.text(formatEuro(g.e || 0), cx + colWidths[2] / 2, y + 4, { align: "center" });

      y += 7.5;
    });

    y += 4;
    doc.setFillColor(...COLORS.navy);
    doc.roundedRect(startX, y, tableW, 8, 2, 2, "F");
    doc.setFont(undefined, "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.white);
    doc.text("TOTAL ANNUEL", startX + 5, y + 5.5);
    doc.text(formatHeures(bilanContent.totalH || 0), startX + colWidths[0] + colWidths[1] / 2, y + 5.5, { align: "center" });
    doc.setTextColor(...COLORS.gold);
    doc.text(formatEuro(bilanContent.totalE || 0), startX + colWidths[0] + colWidths[1] + colWidths[2] / 2, y + 5.5, { align: "center" });

    return y + 16;
  } catch (e) {
    console.error("Erreur drawMonthlySummary:", e);
    return startY;
  }
};

// ─────────────────────────────────────────────
// TAMPON PAYÉ
// Se positionne automatiquement dans la zone vide
// de la dernière page, se dimensionne seul, rouge.
// ─────────────────────────────────────────────
const drawPayeStamp = (doc: any, lastY: number = 150): void => {
  try {
    const pageCount = doc.internal.getNumberOfPages();
    doc.setPage(pageCount);

    const pageW   = 210;
    const footerY = 287; // le pied de page commence ici
    const freeH   = footerY - lastY - 8; // espace libre sous le contenu

    // — Placement : dans la zone libre (dernière page) ou nouvelle page —
    let stampCX: number, stampCY: number;
    let effectiveFreeH: number;

    if (freeH >= 30) {
      // Assez de place : tiers droit de la zone libre
      stampCX = 15 + (pageW - 30) * 0.62;
      stampCY = lastY + freeH / 2 + 4;
      effectiveFreeH = freeH;
    } else {
      // Pas assez de place → nouvelle page centrée
      doc.addPage();
      stampCX = pageW / 2;
      stampCY = (footerY - 40) / 2 + 20;
      effectiveFreeH = footerY - 40;
    }

    // — Auto-dimensionnement —
    const stampH       = Math.min(45, Math.max(24, effectiveFreeH * 0.65));
    const stampW       = Math.min(135, Math.max(80, stampH * 3.2));
    const mainFontSize = Math.round(stampH * 0.58);
    const hw = stampW / 2;
    const hh = stampH / 2;

    // — Rotation 15° (effet tampon physique) —
    const ANGLE_DEG = 15;
    const rad = (ANGLE_DEG * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    // Rotation CCW dans le repère écran (y vers le bas)
    const rot = (dx: number, dy: number): [number, number] => [
      stampCX + dx * cos - dy * sin,
      stampCY + dx * sin + dy * cos,
    ];

    // — Couleur rouge —
    const red: [number, number, number] = [185, 15, 15];
    doc.setDrawColor(...red);

    // Bordure extérieure (4 segments rotatés)
    doc.setLineWidth(2.5);
    const [TLx, TLy] = rot(-hw,  -hh);
    const [TRx, TRy] = rot(+hw,  -hh);
    const [BRx, BRy] = rot(+hw,  +hh);
    const [BLx, BLy] = rot(-hw,  +hh);
    doc.line(TLx, TLy, TRx, TRy);
    doc.line(TRx, TRy, BRx, BRy);
    doc.line(BRx, BRy, BLx, BLy);
    doc.line(BLx, BLy, TLx, TLy);

    // Bordure intérieure (inset 2.5 mm)
    const ins = 2.5;
    const [TL2x, TL2y] = rot(-hw + ins, -hh + ins);
    const [TR2x, TR2y] = rot(+hw - ins, -hh + ins);
    const [BR2x, BR2y] = rot(+hw - ins, +hh - ins);
    const [BL2x, BL2y] = rot(-hw + ins, +hh - ins);
    doc.setLineWidth(0.8);
    doc.line(TL2x, TL2y, TR2x, TR2y);
    doc.line(TR2x, TR2y, BR2x, BR2y);
    doc.line(BR2x, BR2y, BL2x, BL2y);
    doc.line(BL2x, BL2y, TL2x, TL2y);

    // Texte « PAYÉ » rotaté
    doc.setTextColor(...red);
    doc.setFontSize(mainFontSize);
    doc.setFont(undefined, "bold");
    doc.text("PAYÉ", stampCX, stampCY + mainFontSize * 0.12, {
      align: "center",
      angle: ANGLE_DEG,
    });

    // Date sous le texte principal (dans le repère du tampon)
    const [dateScrX, dateScrY] = rot(0, hh - 5);
    doc.setFontSize(7);
    doc.setFont(undefined, "italic");
    const dateStr = new Date().toLocaleDateString("fr-FR", {
      day: "numeric", month: "long", year: "numeric",
    });
    doc.text(`Réglé le ${dateStr}`, dateScrX, dateScrY, {
      align: "center",
      angle: ANGLE_DEG,
    });
  } catch (e) {
    console.error("Erreur drawPayeStamp:", e);
  }
};

// ─────────────────────────────────────────────
// PIED DE PAGE
// ─────────────────────────────────────────────
const drawFooter = (doc: any): void => {
  try {
    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);

      // Bande navy
      doc.setFillColor(...COLORS.navy);
      doc.rect(0, 287, 210, 10, "F");

      // Bande or fine
      doc.setFillColor(...COLORS.gold);
      doc.rect(0, 287, 210, 0.8, "F");

      doc.setFontSize(7.5);
      doc.setFont(undefined, "normal");
      doc.setTextColor(180, 200, 230);
      doc.text("Heures de Geo — Rapport d'activité professionnel", 15, 293);
      doc.setTextColor(...COLORS.gold);
      doc.text(`Page ${i} / ${pageCount}`, 195, 293, { align: "right" });
    }
  } catch (e) {
    console.error("Erreur drawFooter:", e);
  }
};

// ─────────────────────────────────────────────
// EXPORT PRINCIPAL
// ─────────────────────────────────────────────
export const exportToPDFPro = (
  bilanContent: any,
  periodType: string,
  estPaye: boolean = false,
  periodValue: string = "",
  profile: any = null,
  labels: Record<string, string> = {}
): void => {
  if (!bilanContent) {
    console.error("❌ exportToPDFPro: bilanContent est requis");
    alert("Erreur : Aucune donnée à exporter");
    return;
  }

  try {
    const doc = new jsPDF();

    let y = drawHeader(doc, bilanContent, periodType, periodValue);
    y = drawProfileSection(doc, profile, y);
    y = drawMetrics(doc, bilanContent, periodType, y);

    if (periodType === "semaine") {
      y = drawMissionsTable(doc, bilanContent, y, labels);
      y = drawFraisTable(doc, bilanContent, y);
      y = drawKmFeesTable(doc, bilanContent, y, labels);
      y = drawAcomptesSection(doc, bilanContent, y);
    } else if (periodType === "mois") {
      y = drawWeeklySummary(doc, bilanContent, y);
    } else if (periodType === "annee") {
      y = drawMonthlySummary(doc, bilanContent, y);
    }

    y = drawContractSection(doc, bilanContent, y);

    if (estPaye) drawPayeStamp(doc, y);
    drawFooter(doc);

    const fileName = buildPdfFilename(
      profile?.prenom,
      profile?.nom,
      periodType,
      periodValue,
    );
    doc.save(fileName);
  } catch (error) {
    console.error("❌ Erreur PDF:", error);
    alert("Erreur lors de la génération du PDF. Consultez la console.");
  }
};

interface PdfBuildParams {
  bilanContent: any;
  periodType: string;
  estPaye?: boolean;
  periodValue?: string;
  profile?: any;
  labels?: Record<string, string>;
  password?: string;
}

const getPdfFileName = (
  profile: any,
  periodType: string,
  periodValue: string,
): string => buildPdfFilename(profile?.prenom, profile?.nom, periodType, periodValue);

const createPdfDoc = ({
  bilanContent,
  periodType,
  estPaye = false,
  periodValue = "",
  profile = null,
  labels = {},
  password,
}: PdfBuildParams): jsPDF => {
  const doc = password
    ? new jsPDF({
        encryption: {
          userPassword: password,
          ownerPassword: `${password}_owner`,
          userPermissions: ["print", "copy"],
        },
      })
    : new jsPDF();

  let y = drawHeader(doc, bilanContent, periodType, periodValue);
  y = drawProfileSection(doc, profile, y);
  y = drawMetrics(doc, bilanContent, periodType, y);

  if (periodType === "semaine") {
    y = drawMissionsTable(doc, bilanContent, y, labels);
    y = drawFraisTable(doc, bilanContent, y);
    y = drawKmFeesTable(doc, bilanContent, y, labels);
    y = drawAcomptesSection(doc, bilanContent, y);
  } else if (periodType === "mois") {
    y = drawWeeklySummary(doc, bilanContent, y);
  } else if (periodType === "annee") {
    y = drawMonthlySummary(doc, bilanContent, y);
  }

  y = drawContractSection(doc, bilanContent, y);

  if (estPaye) drawPayeStamp(doc, y);
  drawFooter(doc);
  return doc;
};

export const generatePDFProArrayBuffer = ({
  bilanContent,
  periodType,
  estPaye = false,
  periodValue = "",
  profile = null,
  labels = {},
  password,
}: PdfBuildParams): Uint8Array => {
  if (!bilanContent) {
    throw new Error("Aucune donnée à exporter.");
  }

  const doc = createPdfDoc({
    bilanContent,
    periodType,
    estPaye,
    periodValue,
    profile,
    labels,
    password,
  });

  return new Uint8Array(doc.output("arraybuffer"));
};

export const downloadPDFPro = ({
  bilanContent,
  periodType,
  estPaye = false,
  periodValue = "",
  profile = null,
  labels = {},
}: Omit<PdfBuildParams, "password">): void => {
  const doc = createPdfDoc({
    bilanContent,
    periodType,
    estPaye,
    periodValue,
    profile,
    labels,
  });
  doc.save(getPdfFileName(profile, periodType, periodValue));
};
