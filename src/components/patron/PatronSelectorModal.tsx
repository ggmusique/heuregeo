// src/components/patron/PatronSelectorModal.tsx
// Sélecteur d'ouvrier quand le patron a plusieurs accès actifs.

import React from "react";
import type { PatronAccessProfile } from "../../types/profile";

interface OwnerInfo {
  profileId: string;    // PatronAccessProfile.id
  ownerName: string;    // nom de l'ouvrier (dénormalisé lors du chargement)
  patronNom: string;    // nom de l'entrée patrons chez cet ouvrier
}

interface PatronSelectorModalProps {
  owners: OwnerInfo[];
  onSelect: (profileId: string) => void;
}

export function PatronSelectorModal({ owners, onSelect }: PatronSelectorModalProps) {
  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-[var(--color-bg)]/70 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[var(--color-surface)] rounded-2xl border border-[var(--color-border)] p-6 shadow-modal animate-in slide-in-from-bottom-4 duration-300">
        {/* En-tête */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-[var(--color-accent-violet)]/20 border border-[var(--color-accent-violet)]/30 flex items-center justify-center mx-auto mb-3">
            <span className="text-xl">👥</span>
          </div>
          <h2 className="text-lg font-black tracking-tight text-[var(--color-text)]">
            Choisir un ouvrier
          </h2>
          <p className="text-[var(--color-text-muted)] text-xs mt-1">
            Vous avez accès à plusieurs ouvriers
          </p>
        </div>

        {/* Liste */}
        <div className="space-y-2">
          {owners.map((owner) => (
            <button
              key={owner.profileId}
              onClick={() => onSelect(owner.profileId)}
              className="w-full text-left px-4 py-3.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-offset)] hover:bg-[var(--color-surface-hover)] hover:border-[var(--color-accent-violet)]/50 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[var(--color-surface-offset)] border border-[var(--color-border)] flex items-center justify-center flex-shrink-0">
                  <span className="text-base">👔</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-sm text-[var(--color-text)] truncate group-hover:text-[var(--color-accent-violet)] transition-colors">
                    {owner.ownerName}
                  </p>
                  {owner.patronNom && (
                    <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5 truncate">
                      En tant que : {owner.patronNom}
                    </p>
                  )}
                </div>
                <svg
                  className="w-4 h-4 text-[var(--color-text-faint)] group-hover:text-[var(--color-accent-violet)] transition-colors flex-shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Hook utilitaire : charger les infos de l'ouvrier ────────────────────────
// Utilisé dans PatronView pour enrichir les PatronAccessProfile avec les noms.

import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../services/supabase";
import { resolveOwnerNameFromInvitation, resolvePatronNameFromInvitation } from "../../lib/patronInvitationNames";

export interface EnrichedAccess {
  profileId: string;
  ownerUserId: string;   // = owner_id (même que profiles.id de l'ouvrier)
  patronId: string;      // patrons.id
  ownerName: string;
  patronNom: string;
  access_agenda: boolean;
  access_dashboard: boolean;
}

export function useEnrichedPatronAccesses(): {
  accesses: EnrichedAccess[];
  loading: boolean;
  refresh: () => void;
} {
  const [accesses, setAccesses] = useState<EnrichedAccess[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        // Source de vérité pour les accès multi-ouvriers : patron_invitations
        // (profiles ne peut stocker qu'une paire owner_id/patron_id à la fois)
        const { data: invitations, error: invErr } = await supabase
          .from("patron_invitations")
          .select("id, owner_id, patron_id, access_agenda, access_dashboard, target_name, inviter_name, initiated_by")
          .eq("patron_user_id", user.id)
          .eq("status", "accepted")
          .eq("method", "in_app");

        if (invErr || !invitations?.length) return;

        const enriched: EnrichedAccess[] = [];

        for (const inv of invitations) {
          // Nom de l'ouvrier : lire le champ dénormalisé correct selon qui a initié.
          // - initiated_by='patron' → l'ouvrier est la cible → target_name = nom ouvrier
          // - initiated_by='owner'  → l'ouvrier est l'initiateur → inviter_name = nom ouvrier
          // On ne peut pas requêter profiles directement (RLS bloque la lecture inter-user).
          const ownerName = resolveOwnerNameFromInvitation(inv);
          const patronNom = resolvePatronNameFromInvitation(inv);

          enriched.push({
            profileId: inv.id,            // ID de l'invitation = identifiant unique d'accès
            ownerUserId: inv.owner_id as string,
            patronId: inv.patron_id as string,
            ownerName,
            patronNom,
            access_agenda: (inv.access_agenda as boolean) ?? false,
            access_dashboard: (inv.access_dashboard as boolean) ?? false,
          });
        }

        if (alive) setAccesses(enriched);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [tick]);

  return { accesses, loading, refresh };
}
