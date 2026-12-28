import React, { useMemo, useCallback } from "react";
import { getDateParts } from "../../utils/dateUtils";
import { formatEuro, formatHeures } from "../../utils/formatters";
import { tokens, mergeStyles } from "../../utils/designTokens";
import { Card } from "../common/Card";
import { EnNoirBadge } from "./EnNoirBadge";

const cardStyle = {
  position: "relative" as const,
  display: "flex",
  alignItems: "center",
  gap: tokens.spacing.lg,
  marginBottom: tokens.spacing.md,
  overflow: "hidden",
  fontFamily: tokens.font.base,
};

const dateBadgeStyle = {
  display: "flex",
  flexDirection: "column" as const,
  alignItems: "center",
  justifyContent: "center",
  minWidth: "60px",
  height: "60px",
  background: "var(--color-surface-2)",
  border: `1px solid ${tokens.colors.border.accent}`,
  borderRadius: "14px",
  backdropFilter: tokens.effects.blur,
  flexShrink: 0,
};

const dateMonthStyle = { ...tokens.text.badge, color: tokens.colors.gold.primary, lineHeight: 1, marginBottom: "4px" };
const dateDayStyle = { fontSize: "22px", fontWeight: 700, color: "var(--color-text)", fontFamily: tokens.font.mono, lineHeight: 1 };
const infoContainerStyle = { flex: 1, overflow: "hidden" };
const clientLabelStyle = { fontWeight: 700, textTransform: "uppercase" as const, fontSize: "14px", color: "var(--color-text)", margin: "0 0 4px", whiteSpace: "normal" as const, overflow: "hidden", textOverflow: "ellipsis", fontFamily: tokens.font.base, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" as const };
const hoursRowStyle = { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" as const };
const hoursTextStyle = { ...tokens.text.caption, textTransform: "uppercase" as const, fontWeight: 600, letterSpacing: "0.05em", margin: 0, fontFamily: tokens.font.mono };
const pauseBadgeStyle = { ...tokens.text.badge, padding: "3px 8px", borderRadius: "20px", background: tokens.colors.amber.glow, border: `1px solid ${tokens.colors.amber.primary}4D`, color: tokens.colors.amber.primary };
const patronRowStyle = { display: "flex", alignItems: "center", gap: "6px", marginTop: tokens.spacing.sm };
const patronNameStyle = { ...tokens.text.badge, color: "var(--color-text-muted)" };
const actionsContainerStyle = { display: "flex", alignItems: "center", gap: tokens.spacing.lg };
const amountStyle = { fontSize: "16px", fontWeight: 700, color: "var(--color-success)", fontFamily: tokens.font.mono, whiteSpace: "nowrap" as const };
const buttonGroupStyle = { display: "flex", flexDirection: "column" as const, gap: "10px" };
const btnBase = mergeStyles(tokens.button.base, { width: "44px", height: "44px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "18px", padding: 0, outline: "none", transition: tokens.transitions.default });
const btnEditStyle = mergeStyles(btnBase, { background: "var(--color-surface-offset)", border: `1px solid var(--color-border)` });
const btnDeleteStyle = mergeStyles(btnBase, { background: tokens.colors.rose.glow, border: `1px solid ${tokens.colors.rose.primary}4D` });

interface Props {
  mission: any;
  onEdit?: (mission: any) => void;
  onDelete?: (id: any) => void;
  patronNom?: string | null;
  patronColor?: string | null;
}

export const MissionCard = React.memo(function MissionCard({ mission, onEdit, onDelete, patronNom = null, patronColor = null }: Props) {
  if (!mission) return null;

  const dateIso = mission?.date_iso || "";
  const { day, month } = useMemo(() => getDateParts(dateIso), [dateIso]);
  const clientLabel = (mission?.client || "Client").toString();
  const debut = mission?.debut || "--:--";
  const fin = mission?.fin || "--:--";
  const duree = Number(mission?.duree) || 0;
  const montant = Number(mission?.montant) || 0;
  const pauseMin = Number(mission?.pause) || 0;
  const hasPause = pauseMin > 0;

  const handleEdit = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onEdit?.(mission);
  }, [onEdit, mission]);

  const handleDelete = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onDelete?.(mission?.id);
  }, [onDelete, mission]);

  const monthShort = (month || "JAN").substring(0, 3);
  const safePatronColor = patronColor || tokens.colors.gold.primary;

  const patronDotStyle = useMemo(() => ({
    width: "10px", height: "10px", borderRadius: "50%", backgroundColor: safePatronColor, flexShrink: 0,
  }), [safePatronColor]);

  return (
    <Card
      style={{
        ...cardStyle,
        ...(mission?.en_noir
          ? {
              border: "1px solid var(--color-border-primary)",
              boxShadow: "inset 3px 0 0 var(--color-primary)",
            }
          : {}),
      }}
    >
      <div style={dateBadgeStyle}>
        <span style={dateMonthStyle}>{monthShort}</span>
        <span style={dateDayStyle}>{day}</span>
      </div>

      <div style={infoContainerStyle}>
        <p style={clientLabelStyle}>{clientLabel}</p>
        {mission?.en_noir ? (
          <div style={{ marginBottom: "6px" }}>
            <EnNoirBadge note={mission?.en_noir_note} />
          </div>
        ) : null}
        <div style={hoursRowStyle}>
          <p style={hoursTextStyle}>{formatHeures(duree)}{hasPause ? ` (pause ${pauseMin} min)` : ""} • {debut}-{fin}</p>
          {hasPause && <span style={pauseBadgeStyle}>⏱ pause</span>}
        </div>
        {patronNom && (
          <div style={patronRowStyle} title={`Patron: ${patronNom}`}>
            <div style={patronDotStyle} />
            <span style={patronNameStyle}>{patronNom}</span>
          </div>
        )}
      </div>

      <div style={actionsContainerStyle}>
        <span style={amountStyle}>{formatEuro(montant)}</span>
        {(onEdit || onDelete) && (
          <div style={buttonGroupStyle}>
            <button type="button" onPointerDown={handleEdit} onClick={handleEdit} style={btnEditStyle} aria-label="Modifier mission" title="Modifier">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
            </button>
            <button type="button" onPointerDown={handleDelete} onClick={handleDelete} style={btnDeleteStyle} aria-label="Supprimer mission" title="Supprimer">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                <line x1="10" y1="11" x2="10" y2="17"/>
                <line x1="14" y1="11" x2="14" y2="17"/>
              </svg>
            </button>
          </div>
        )}
      </div>
    </Card>
  );
});

MissionCard.displayName = "MissionCard";
