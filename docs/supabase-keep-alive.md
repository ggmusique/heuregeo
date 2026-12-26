# Status
✅ Active

# Keep-alive Supabase

Sur le plan Free, Supabase peut mettre un projet en pause après environ 7 jours avec trop peu d'activité base de données. C'est le cas typique pendant un congé, quand l'application n'est plus utilisée.

## Ce qui est en place

1. Table `public.keep_alive` : une seule ligne, sans donnée métier.
2. RLS activé : lecture autorisée, aucune écriture client.
3. Script `scripts/supabase-keep-alive.mjs` : lit cette ligne via l'API REST.
4. Workflow GitHub Actions `.github/workflows/supabase-keep-alive.yml` : lance le script toutes les 6 heures, et à la demande.

Le ping utilise la clé anon déjà présente dans les secrets GitHub `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`. La clé service role n'est pas utilisée.

## Activation

Le workflow planifié ne tourne que s'il est présent sur la branche `main`. Après publication :

1. Vérifier que les secrets GitHub `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` existent.
2. Ouvrir Actions → **Supabase keep-alive** → **Run workflow**.
3. Contrôler que le job affiche `Keep-alive OK`.

Ping manuel local :

```bash
node scripts/supabase-keep-alive.mjs
```

## Limites

- Supabase indique qu'un peu d'activité quotidienne suffit en général, sans garantie absolue.
- GitHub peut désactiver les workflows planifiés après 60 jours sans activité sur le dépôt.
- Un projet Free en pause se restaure depuis le dashboard Supabase, bouton **Resume project**.
- Le plan Pro n'est pas soumis à cette pause automatique.
