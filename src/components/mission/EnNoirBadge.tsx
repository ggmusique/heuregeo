import React from "react";

interface EnNoirBadgeProps {
  note?: string | null;
}

export function EnNoirBadge({ note }: EnNoirBadgeProps) {
  const trimmedNote = note?.trim();

  return (
    <div className="min-w-0">
      <span className="inline-flex items-center rounded-full border border-[var(--color-border-primary)] bg-[var(--color-primary)]/15 px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-[var(--color-primary)]">
        Heures supplément client
      </span>
      {trimmedNote ? (
        <p className="mt-1 text-[10px] font-semibold leading-snug text-[var(--color-text-muted)]">
          {trimmedNote}
        </p>
      ) : null}
    </div>
  );
}
