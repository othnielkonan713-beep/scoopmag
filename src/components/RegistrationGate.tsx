import React, { useState } from 'react';
import { ArrowRight, Check, Lock } from 'lucide-react';
import { Subscriber } from '../types';
import { ScoopLogoBadge } from './ScoopLogo';

interface RegistrationGateProps {
  onSuccess: (sub: Subscriber, token: string) => void;
  onGoAdmin: () => void;
}

export function RegistrationGate({ onSuccess, onGoAdmin }: RegistrationGateProps) {
  const [mode, setMode] = useState<'register' | 'reconnect'>('register');
  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [consentement, setConsentement] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'register' ? '/api/register' : '/api/login-subscriber';
      const body = mode === 'register' ? { nom, prenom, email, whatsapp, consentement } : { email };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Une erreur est survenue.');
        return;
      }
      onSuccess(data.subscriber, data.token);
  } catch {
  const localSubscriber = { nom, prenom, email, whatsapp, consentement, createdAt: new Date().toISOString() };
  localStorage.setItem('scoopmag_subscriber', JSON.stringify(localSubscriber));
  onSuccess(localSubscriber as any, 'local-token');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-white flex flex-col">
      <header className="px-5 py-3 flex items-center justify-between border-b border-white/10">
        <ScoopLogoBadge size="md" />
        <button
          type="button"
          onClick={onGoAdmin}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-400 hover:text-white transition-colors min-h-[44px] px-2 cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5" />
          Espace Admin
        </button>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-2 items-stretch max-w-6xl w-full mx-auto">
        <div className="relative min-h-[260px] lg:min-h-full overflow-hidden bg-[#141417]">
          <img
            src="/assets/jeunesse_workshop_indaba.jpg"
            alt="Jeunes actifs, entrepreneurs et créatifs en Côte d’Ivoire"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0B] via-[#0A0A0B]/60 to-black/25" />
          <div className="absolute inset-x-0 bottom-0 p-6 sm:p-10 space-y-4">
            <p className="text-xs font-bold uppercase tracking-widest text-[#FF5E00]">
              Côte d’Ivoire · Jeunesse
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold leading-tight text-white [text-wrap:balance]">
              Toute l’actu chaude, les vrais jobs et les bourses avant tout le monde.
            </h1>
            <p className="text-sm leading-relaxed text-neutral-300">
              Stories par thématique, offres vérifiées avec compte à rebours, bourses, formations et débats du jour.
            </p>

            <div className="pt-4 border-t border-white/15 space-y-2.5 text-sm text-neutral-200">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#FF5E00] text-white">
                  <Check className="w-3.5 h-3.5" />
                </span>
                <span>Briefs clairs chaque matin dès 7h00 (heure d’Abidjan)</span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-white">
                  <Check className="w-3.5 h-3.5" />
                </span>
                <span>Alertes recrutements, bourses et formations par WhatsApp</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center p-6 sm:p-10 bg-[#0A0A0B]">
          <div className="w-full max-w-md bg-[#141417] border border-white/10 rounded-2xl p-6 sm:p-8 shadow-2xl">
            <div className="flex items-center gap-5 border-b border-white/10 pb-3.5 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`text-sm font-semibold pb-1.5 transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'text-[#FF5E00] border-b-2 border-[#FF5E00]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Nouvelle inscription
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('reconnect');
                  setError('');
                }}
                className={`text-sm font-semibold pb-1.5 transition-colors cursor-pointer ${
                  mode === 'reconnect'
                    ? 'text-[#FF5E00] border-b-2 border-[#FF5E00]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Déjà inscrit(e) ?
              </button>
            </div>

            <h2 className="font-display text-xl font-bold text-white">
              {mode === 'register' ? 'Rejoignez la communauté Scoop Mag' : 'Accès rapide membre'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-neutral-400">
              {mode === 'register'
                ? 'Complétez ces informations une seule fois pour accéder au fil complet.'
                : 'Saisissez votre adresse e-mail d’inscription pour retrouver votre session.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="reg-nom" className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      Nom *
                    </label>
                    <input
                      id="reg-nom"
                      type="text"
                      required
                      value={nom}
                      onChange={(e) => setNom(e.target.value)}
                      placeholder="Ex: Kouadio"
                      className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#FF5E00] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-prenom" className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      Prénom *
                    </label>
                    <input
                      id="reg-prenom"
                      type="text"
                      required
                      value={prenom}
                      onChange={(e) => setPrenom(e.target.value)}
                      placeholder="Ex: Amani"
                      className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#FF5E00] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="reg-email" className="block text-xs font-semibold text-neutral-300 mb-1.5">
                  Adresse e-mail *
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vous@exemple.ci"
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#FF5E00] focus:outline-none"
                />
              </div>

              {mode === 'register' && (
                <>
                  <div>
                    <label htmlFor="reg-whatsapp" className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      Numéro WhatsApp *
                    </label>
                    <input
                      id="reg-whatsapp"
                      type="tel"
                      required
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      placeholder="+225 07 00 00 00 00"
                      className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#FF5E00] focus:outline-none"
                    />
                  </div>

                  <label className="flex items-start gap-3 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={consentement}
                      onChange={(e) => setConsentement(e.target.checked)}
                      className="mt-1 h-4 w-4 accent-[#FF5E00] cursor-pointer shrink-0"
                    />
                    <span className="text-xs leading-relaxed text-neutral-300">
                      J’accepte que Scoop Mag me contacte par e-mail et WhatsApp pour les informations importantes.
                    </span>
                  </label>
                </>
              )}

              {error && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl inline-flex items-center justify-center gap-2 bg-[#FF5E00] px-5 py-3 text-sm font-bold text-white hover:bg-[#e05200] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {loading
                  ? 'Validation en cours...'
                  : mode === 'register'
                  ? 'Accéder à Scoop Mag'
                  : 'Retrouver mon accès'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </main>

      <footer className="border-t border-white/10 bg-[#0A0A0B] px-6 py-4 text-center text-xs text-neutral-500">
        Scoop Mag Côte d’Ivoire · Vos coordonnées restent strictement confidentielles.
      </footer>
    </div>
  );
}
