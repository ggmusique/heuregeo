-- Note facultative pour expliquer les heures supplement client.
-- Purement informative : aucun effet sur duree, montant ou bilans.
alter table public.missions
  add column if not exists en_noir_note text;

comment on column public.missions.en_noir_note is
  'Note facultative des heures supplement client. Visible pour le patron, sans effet sur le compte d heures.';
