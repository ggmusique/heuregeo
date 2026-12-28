-- Marqueur visuel : heures supplementaires demandees par le client.
-- N'entre dans aucun calcul de duree, montant, bilan ou acompte.
alter table public.missions
  add column if not exists en_noir boolean not null default false;

comment on column public.missions.en_noir is
  'Marqueur visuel pour le patron : heures supplementaires demandees par le client. N affecte pas le compte d heures.';
