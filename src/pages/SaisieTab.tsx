import React from "react";
import { MissionForm } from "../components/mission/MissionForm";

interface Props {
  // État
  editingMissionId?: string | null;
  editingMissionData?: any;
  selectedClientId?: string | null;
  selectedLieuId?: string | null;
  selectedPatronId?: string | null;
  loading?: boolean;
  isIOS?: boolean;
  // Données
  lieux?: any[];
  patrons?: any[];
  clients?: any[];
  missions?: any[];
  // Handlers
  onMissionSubmit?: (data: any) => void;
  onMissionCancel?: () => void;
  onCopyLast?: () => void;
  onLieuChange?: (id: string | null) => void;
  onPatronChange?: (id: string | null) => void;
  onClientChange?: (id: string | null) => void;
  onShowPatronModal?: () => void;
  onShowLieuModal?: () => void;
  onShowClientModal?: () => void;
  onShowFraisModal?: () => void;
  onShowAcompteModal?: () => void;
  onShowImportModal?: () => void;
  showMissionRateEditor?: boolean;
}

/**
 * ✅ SaisieTab
 * Onglet pour saisir les missions et ajouter frais/acomptes
 */
export const SaisieTab = ({
  // État
  editingMissionId,
  editingMissionData,
  selectedClientId,
  selectedLieuId,
  selectedPatronId,
  loading,
  isIOS,

  // Données
  lieux,
  patrons,
  clients,
  missions,

  // Handlers
  onMissionSubmit,
  onMissionCancel,
  onCopyLast,
  onLieuChange,
  onPatronChange,
  onClientChange,
  onShowPatronModal,
  onShowLieuModal,
  onShowClientModal,
  onShowFraisModal,
  onShowAcompteModal,
  onShowImportModal,
  showMissionRateEditor = true,
}: Props) => {
  return (
    <div className="animate-in fade-in duration-500 mx-auto w-full max-w-5xl">
      <MissionForm
        editMode={!!editingMissionId}
        initialData={editingMissionData}
        lieux={lieux}
        selectedLieuId={selectedLieuId}
        onLieuChange={onLieuChange}
        onAddNewLieu={() => onShowLieuModal?.()}
        onSubmit={onMissionSubmit}
        onCancel={onMissionCancel}
        onCopyLast={onCopyLast}
        isIOS={isIOS}
        loading={loading}
        patrons={patrons}
        missions={missions}
        selectedPatronId={selectedPatronId}
        onPatronChange={onPatronChange}
        onAddNewPatron={() => onShowPatronModal?.()}
        clients={clients}
        selectedClientId={selectedClientId}
        onClientChange={onClientChange}
        onAddNewClient={() => onShowClientModal?.()}
        showRateEditorControl={showMissionRateEditor}
      />

      {/* Boutons rapides */}
      <div className="grid grid-cols-3 gap-2 mt-6">
        <button
          onClick={() => onShowFraisModal?.()}
          className="py-4 rounded-[25px] text-[11px] font-black uppercase border border-[var(--color-accent-amber)]/30 bg-[var(--color-accent-amber)]/15 text-[var(--color-accent-amber)] hover:bg-[var(--color-accent-amber)]/25 transition-colors"
        >
          + Frais divers
        </button>
        <button
          onClick={() => onShowAcompteModal?.()}
          className="py-4 rounded-[25px] text-[11px] font-black uppercase border border-[var(--color-accent-cyan)]/30 bg-[var(--color-accent-cyan)]/15 text-[var(--color-accent-cyan)] hover:bg-[var(--color-accent-cyan)]/25 transition-colors"
        >
          + Acompte
        </button>
        {onShowImportModal ? (
          <button
            onClick={onShowImportModal}
            className="py-4 rounded-[25px] text-[11px] font-black uppercase border border-[var(--color-accent-violet)]/30 bg-[var(--color-accent-violet)]/15 text-[var(--color-accent-violet)] hover:bg-[var(--color-accent-violet)]/25 transition-colors"
          >
            📥 Importer
          </button>
        ) : <span />}
      </div>
    </div>
  );
};