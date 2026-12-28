import React, { useState, useEffect } from 'react'
import { supabase } from '../services/supabase'
import { EU_TVA_RATES } from '../utils/tvaRates'
import {
  formatProfileAddress,
  isProfileAddressComplete,
  syncKmDomicileFromProfile,
  validateProfileAddress,
} from '../lib/profileAddress'

/* ── Section repliable réutilisable ─────────────────────────── */

interface SectionProps {
  title: string;
  titleColor?: string;
  badge?: string;
  open: boolean;
  onToggle: () => void;
  children?: React.ReactNode;
}

const Section = ({ title, titleColor = "text-[var(--color-text-muted)]", badge, open, onToggle, children }: SectionProps) => (
  <div className="bg-[var(--color-surface)] border-2 border-[var(--color-border)] rounded-[32px] overflow-hidden">
    <button
      onClick={onToggle}
      className="w-full flex items-center justify-between px-6 py-4 text-left"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className={`text-[11px] font-black uppercase tracking-[0.25em] opacity-80 ${titleColor}`}>
          {title}
        </span>
        {badge && (
          <span className="text-[9px] font-bold text-[var(--color-text-dim)] bg-[var(--color-surface-offset)] px-2 py-0.5 rounded-full truncate max-w-[140px]">
            {badge}
          </span>
        )}
      </div>
      <span
        className="text-[var(--color-text-dim)] text-lg shrink-0 ml-2"
        style={{ display: 'inline-block', transition: 'transform .2s', transform: open ? 'rotate(90deg)' : 'rotate(0deg)' }}
      >
        ›
      </span>
    </button>
    {open && (
      <div className="px-6 pb-6 space-y-4 border-t border-[var(--color-divider)] pt-4">
        {children}
      </div>
    )}
  </div>
)

/* ── Composant principal ─────────────────────────────────────── */

interface CompteTabProps {
  profile: any;
  saving?: boolean;
  onSave: (data: any) => Promise<any>;
  userEmail?: string;
}

export const CompteTab = ({ profile, saving, onSave, userEmail }: CompteTabProps) => {
  const [form, setForm] = useState({
    prenom: '', nom: '', adresse: '', code_postal: '', ville: '', telephone: '',
    numero_tva: '', pays_tva: 'FR',
  })
  const [saved,      setSaved]      = useState(false)
  const [saveError,  setSaveError]  = useState<string | null>(null)
  const [showIdent,  setShowIdent]  = useState(true)
  const [showCoords, setShowCoords] = useState(false)
  const [showTva,    setShowTva]    = useState(false)
  const addressComplete = isProfileAddressComplete(form)
  const canSave = Boolean(form.prenom.trim() && form.nom.trim() && addressComplete)

  useEffect(() => {
    if (profile) {
      const prenom      = profile.prenom      || ''
      const nom         = profile.nom         || ''
      const adresse     = profile.adresse     || ''
      const code_postal = profile.code_postal || ''
      const ville       = profile.ville       || ''
      const telephone   = profile.telephone   || ''
      const numero_tva  = profile.features?.numero_tva || ''
      const pays_tva    = profile.features?.pays_tva   || 'FR'

      setForm({ prenom, nom, adresse, code_postal, ville, telephone, numero_tva, pays_tva })

      // Identité : fermée si déjà remplie, ouverte si manquante
      setShowIdent(!prenom || !nom)
      // Coordonnées : ouvertes si l'adresse km est incomplete ou déjà renseignée
      setShowCoords(!adresse || !code_postal || !ville || !!(telephone))
      // TVA : ouverte si numéro sauvegardé
      setShowTva(!!numero_tva)
    }
  }, [profile])

  const handleSave = async () => {
    setSaveError(null)
    if (!form.prenom.trim() || !form.nom.trim()) {
      setSaveError("Le prénom et le nom sont obligatoires.")
      return
    }
    const addressError = validateProfileAddress(form)
    if (addressError) {
      setSaveError(addressError)
      setShowCoords(true)
      return
    }

    const previousAddress = formatProfileAddress(profile || {})
    const nextAddress = formatProfileAddress(form)
    const { numero_tva, pays_tva, ...profileFields } = form
    const result = await onSave({
      ...profileFields,
      prenom: form.prenom.trim(),
      nom: form.nom.trim(),
      adresse: form.adresse.trim(),
      code_postal: form.code_postal.trim(),
      ville: form.ville.trim(),
      telephone: form.telephone.trim() || null,
      features: { ...(profile?.features || {}), numero_tva, pays_tva },
    })
    if (result?.error) {
      setSaveError(result.error)
      return
    }

    const syncResult = await syncKmDomicileFromProfile({
      features: result?.data?.features || { ...(profile?.features || {}), numero_tva, pays_tva },
      previousAddress,
      nextAddress,
      saveFeatures: (features) => onSave({ features }),
    })
    if (syncResult === "not_found") {
      setSaveError("Profil enregistré, mais l'adresse n'a pas pu être localisée pour les frais km. Vérifiez rue, code postal et ville.")
    }

    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const tauxSelectionne = EU_TVA_RATES.find(c => c.code === form.pays_tva)?.rate ?? ''

  const inputCls = (border = 'border-[var(--color-border)]') =>
    `w-full p-4 rounded-2xl bg-[var(--color-field)] border-2 ${border} text-[var(--color-text)] placeholder-[var(--color-text-dim)] font-black text-base focus:outline-none focus:border-[var(--color-accent-violet)] transition-[border-color] duration-150`

  return (
    <div className="flex flex-col min-h-screen bg-[var(--color-bg)] text-[var(--color-text)] pb-[calc(9rem+env(safe-area-inset-bottom,0px))]">
      <div className="p-6 space-y-4 max-w-lg md:max-w-xl mx-auto w-full">

        {/* Header */}
        <div className="text-center pt-4 pb-2">
          <div className="text-4xl mb-2">👤</div>
          <h2 className="text-xl font-black uppercase tracking-tighter italic text-[var(--color-text)]">
            Mon Compte
          </h2>
        </div>

        {/* ── Identité ── */}
        <Section
          title="Identité"
          badge={form.prenom || form.nom ? `${form.prenom} ${form.nom}`.trim() : undefined}
          open={showIdent}
          onToggle={() => setShowIdent(v => !v)}
        >
          <input
            type="text"
            placeholder="Prénom *"
            value={form.prenom}
            onChange={e => setForm(f => ({ ...f, prenom: e.target.value }))}
            className={inputCls()}
          />
          <input
            type="text"
            placeholder="Nom *"
            value={form.nom}
            onChange={e => setForm(f => ({ ...f, nom: e.target.value }))}
            className={inputCls()}
          />
        </Section>

        {/* ── Coordonnées ── */}
        <Section
          title="Coordonnées *"
          badge={form.ville || form.adresse || undefined}
          open={showCoords}
          onToggle={() => setShowCoords(v => !v)}
        >
          <p className="text-[10px] text-[var(--color-text-dim)]">
            Domicile utilisé pour les frais kilométriques
          </p>
          <input
            type="text"
            placeholder="Adresse *"
            value={form.adresse}
            onChange={e => setForm(f => ({ ...f, adresse: e.target.value }))}
            className={inputCls()}
          />
          <div className="flex gap-3">
            <input
              type="text"
              placeholder="Code postal *"
              value={form.code_postal}
              onChange={e => setForm(f => ({ ...f, code_postal: e.target.value }))}
              className={`w-1/3 p-4 rounded-2xl bg-[var(--color-field)] border-2 border-[var(--color-border)] text-[var(--color-text)] placeholder-[var(--color-text-dim)] font-black text-base focus:outline-none focus:border-[var(--color-accent-violet)] transition-[border-color] duration-150`}
            />
            <input
              type="text"
              placeholder="Ville *"
              value={form.ville}
              onChange={e => setForm(f => ({ ...f, ville: e.target.value }))}
              className={`w-2/3 p-4 rounded-2xl bg-[var(--color-field)] border-2 border-[var(--color-border)] text-[var(--color-text)] placeholder-[var(--color-text-dim)] font-black text-base focus:outline-none focus:border-[var(--color-accent-violet)] transition-[border-color] duration-150`}
            />
          </div>
          <input
            type="tel"
            placeholder="Téléphone"
            value={form.telephone}
            onChange={e => setForm(f => ({ ...f, telephone: e.target.value }))}
            className={inputCls()}
          />
        </Section>

        {/* ── Facturation / TVA ── */}
        <Section
          title="Facturation / TVA"
          titleColor="text-[var(--color-accent-amber)]"
          badge={form.numero_tva || undefined}
          open={showTva}
          onToggle={() => setShowTva(v => !v)}
        >
          <p className="text-[10px] text-[var(--color-text-dim)] italic">📄 À remplir pour vos factures</p>

          <div>
            <p className="text-[10px] text-[var(--color-text-muted)] font-bold uppercase tracking-wider mb-1">
              N° TVA intracommunautaire
            </p>
            <input
              type="text"
              placeholder="ex : FR12345678901"
              value={form.numero_tva}
              onChange={e => setForm(f => ({ ...f, numero_tva: e.target.value.toUpperCase() }))}
              className="w-full p-4 rounded-2xl bg-[var(--color-field)] border-2 border-[var(--color-accent-amber)]/30 text-[var(--color-text)] placeholder-[var(--color-text-dim)] font-black text-base uppercase focus:outline-none focus:border-[var(--color-accent-amber)] transition-[border-color] duration-150 tracking-widest"
            />
          </div>

          <div>
            <p className="text-[10px] text-[var(--color-text-muted)] font-bold uppercase tracking-wider mb-1">
              Taux de TVA applicable
            </p>
            <div className="flex gap-3 items-center">
              <select
                value={form.pays_tva}
                onChange={e => setForm(f => ({ ...f, pays_tva: e.target.value }))}
                className="flex-1 p-4 rounded-2xl bg-[var(--color-field)] border-2 border-[var(--color-accent-amber)]/30 text-[var(--color-text)] font-black text-base focus:outline-none focus:border-[var(--color-accent-amber)] transition-[border-color] duration-150 appearance-none"
              >
                {EU_TVA_RATES.map(c => (
                  <option key={c.code} value={c.code}>{c.label} — {c.rate} %</option>
                ))}
              </select>
              {tauxSelectionne && (
                <div className="px-4 py-3 rounded-2xl bg-[var(--color-accent-amber)]/10 border-2 border-[var(--color-accent-amber)]/30 text-[var(--color-accent-amber)] font-black text-[18px] min-w-[64px] text-center">
                  {tauxSelectionne}%
                </div>
              )}
            </div>
          </div>
        </Section>

        {/* ── Compte ── */}
        <div className="bg-[var(--color-surface)] border-2 border-[var(--color-border)] rounded-[32px] p-5 space-y-2">
          <p className="text-[11px] font-black uppercase tracking-[0.25em] text-[var(--color-text-muted)] opacity-80">Compte</p>
          <p className="text-[var(--color-text-muted)] text-[13px] font-black">📧 {userEmail}</p>
          <p className="text-[9px] text-[var(--color-text-faint)]">Email non modifiable</p>
        </div>

        {saveError && (
          <p className="text-sm text-[var(--color-error)] bg-[var(--color-error)]/10 rounded-xl px-4 py-2">
            {saveError}
          </p>
        )}

        {/* Enregistrer */}
        <button
          onClick={handleSave}
          disabled={saving || !canSave}
          className={`w-full py-4 rounded-2xl font-black uppercase text-[12px] tracking-wider transition-colors ${
            !saving && canSave
              ? saved
                ? 'bg-[var(--color-accent-green)] text-[var(--color-bg)]'
                : 'bg-[var(--color-accent-violet)] text-[var(--color-bg)] active:scale-95'
              : 'bg-[var(--color-surface-offset)] text-[var(--color-text-dim)] cursor-not-allowed'
          }`}
        >
          {saving ? '⏳ Enregistrement...' : saved ? '✅ Enregistré !' : '💾 Enregistrer'}
        </button>

        {/* Déconnexion */}
        <button
          onClick={() => supabase.auth.signOut()}
          className="w-full py-4 rounded-2xl font-black uppercase text-[12px] tracking-wider border-2 border-[var(--color-accent-red)]/30 text-[var(--color-accent-red)] hover:bg-[var(--color-accent-red)]/10 transition-colors"
        >
          🚪 Déconnexion
        </button>

      </div>
    </div>
  )
}
