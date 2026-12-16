import React, { useState } from 'react';
import { Send, X } from 'lucide-react';

interface SubmitModalProps {
  subscriberToken: string;
  onClose: () => void;
}

export function SubmitModal({ subscriberToken, onClose }: SubmitModalProps) {
  const [type, setType] = useState<'actualite' | 'evenement' | 'offre'>('actualite');
  const [titre, setTitre] = useState('');
  const [contenu, setContenu] = useState('');
  const [lienSource, setLienSource] = useState('');
  const [dateLimite, setDateLimite] = useState('');
  const [entreprise, setEntreprise] = useState('');
  const [lieu, setLieu] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch('/api/submissions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(subscriberToken ? { 'X-Subscriber-Token': subscriberToken } : {}),
        },
        body: JSON.stringify({
          type,
          titre,
          contenu,
          lien_source: lienSource,
          date_limite: dateLimite,
          entreprise,
          lieu,
          comment_postuler: contenu,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus({ ok: false, msg: data.error || 'Envoi impossible.' });
      } else {
        setStatus({ ok: true, msg: data.message });
        setTitre('');
        setContenu('');
        setLienSource('');
      }
    } catch {
      setStatus({ ok: false, msg: 'Erreur réseau.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/75 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white border border-zinc-200 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
          <h3 className="font-display text-lg font-extrabold text-zinc-950">
            Proposer un contenu à Scoop Mag
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center border border-zinc-200 text-zinc-700 hover:bg-zinc-950 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-zinc-800 mb-2">Type de publication</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'actualite', label: 'Actualité' },
                { id: 'evenement', label: 'Événement' },
                { id: 'offre', label: 'Offre emploi' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setType(opt.id as typeof type)}
                  className={`px-3 py-2 text-xs font-bold border transition-colors cursor-pointer ${
                    type === opt.id
                      ? 'border-orange-600 bg-orange-600 text-white'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-950'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-800 mb-1">
              {type === 'offre' ? 'Intitulé du poste *' : 'Titre *'}
            </label>
            <input
              type="text"
              required
              value={titre}
              onChange={(e) => setTitre(e.target.value)}
              placeholder="Titre clair et accrocheur"
              className="w-full border border-zinc-300 px-3 py-2 text-sm focus:border-orange-600 focus:outline-none"
            />
          </div>

          {type === 'offre' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">Entreprise</label>
                <input
                  type="text"
                  value={entreprise}
                  onChange={(e) => setEntreprise(e.target.value)}
                  className="w-full border border-zinc-300 px-3 py-2 text-sm focus:border-orange-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">Lieu</label>
                <input
                  type="text"
                  value={lieu}
                  onChange={(e) => setLieu(e.target.value)}
                  placeholder="Abidjan, Bouaké..."
                  className="w-full border border-zinc-300 px-3 py-2 text-sm focus:border-orange-600 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-zinc-800 mb-1">
              {type === 'offre' ? 'Comment postuler *' : 'Brève (2 à 3 phrases) *'}
            </label>
            <textarea
              rows={3}
              required
              value={contenu}
              onChange={(e) => setContenu(e.target.value)}
              className="w-full border border-zinc-300 px-3 py-2 text-sm focus:border-orange-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-800 mb-1">Lien source (URL)</label>
              <input
                type="url"
                value={lienSource}
                onChange={(e) => setLienSource(e.target.value)}
                placeholder="https://..."
                className="w-full border border-zinc-300 px-3 py-2 text-sm focus:border-orange-600 focus:outline-none"
              />
            </div>
            {(type === 'evenement' || type === 'offre') && (
              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">Date limite / Date</label>
                <input
                  type="date"
                  value={dateLimite}
                  onChange={(e) => setDateLimite(e.target.value)}
                  className="w-full border border-zinc-300 px-3 py-2 text-sm focus:border-orange-600 focus:outline-none"
                />
              </div>
            )}
          </div>

          {status && (
            <div
              className={`border px-3 py-2 text-xs font-medium ${
                status.ok
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-red-300 bg-red-50 text-red-700'
              }`}
            >
              {status.msg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 bg-orange-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-orange-700 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {loading ? 'Envoi en cours...' : 'Soumettre pour validation'}
          </button>
        </form>
      </div>
    </div>
  );
}
