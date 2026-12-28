# Status
✅ Active

---

# heuregeo — Audit d’amélioration multi-appareils

> **Date de l’audit :** 28 décembre 2026
> **Version du projet :** 1.0.236
> **Périmètre :** PC, iPhone, Android, tablette

---

## 1. Vue d’ensemble

**Heures de Geo ("Tracko")** est une PWA React / Vite / TypeScript / Supabase, compatible téléphone, tablette et PC, avec 4 thèmes (`neon`, `oled`, `emerald`, `arctic`).

Cet audit remplace le document du 22 juin 2026 (v1.0.223). Il porte sur l’usage réel, pas seulement le design system.

## 2. Lots traités le 28 décembre 2026

### Lot 1 — usage quotidien
- Champs de formulaire à 16px minimum, y compris tablette et paysage
- Barre du bas avec `safe-area-inset-bottom` et marge de contenu
- Cibles tactiles 44px (ajout Patron/Client/Lieu, agenda, +/- horaires)
- Header sans chevauchement titre / boutons
- Paysage : header compact, contenu encore utilisable

### Lot 2 — tablette et PC
- Saisie en 2 colonnes dès `md`
- KPI dashboard en 2×2 sous 961px, 4 colonnes ensuite
- Grille dashboard en 2 colonnes sur tablette
- Navigation centrée sur grand écran
- PWA autorisée en paysage (`orientation: any`)

### Lot 3 — finition
- Bandeau de mise à jour aligné sur les tokens
- Projet Playwright `tablet-ipad`
- Documentation d’audit mise à jour

## 3. Reliquats connus, hors urgence UX

- Protection des mots de passe fuités : plan Supabase free
- `style-src 'unsafe-inline'` encore requis par les styles runtime
- Flags d’export patron et codes d’invitation 8 caractères : inchangés volontairement

## 4. QA

Avant livraison importante :

```bash
npm run build
npm test
node scripts/audit-theme.mjs
```
