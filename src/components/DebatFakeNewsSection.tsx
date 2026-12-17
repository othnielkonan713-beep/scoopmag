import { useState } from 'react';
import { CheckCircle2, Share2 } from 'lucide-react';
import { ChiffreDuJour, Debat, getWhatsAppShareUrl } from '../types';
import { BrandMedia } from './BrandVisual';
import { CommentsPanel } from './CommentsPanel';

interface DebatSectionProps {
  debat: Debat | null;
  chiffreDuJour: ChiffreDuJour | null;
  subscriberToken: string;
  onVoteSuccess: (updated: Partial<Debat>) => void;
}

export function DebatFakeNewsSection({
  debat,
  chiffreDuJour,
  subscriberToken,
  onVoteSuccess,
}: DebatSectionProps) {
  const [voting, setVoting] = useState(false);
  const [voteErr, setVoteErr] = useState('');

  const handleVote = async (choix: 'A' | 'B') => {
    if (!debat || debat.user_vote || voting) return;
    setVoteErr('');
    setVoting(true);
    try {
      const res = await fetch(`/api/debats/${debat.id}/vote`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(subscriberToken ? { 'X-Subscriber-Token': subscriberToken } : {}),
        },
        body: JSON.stringify({ choix }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVoteErr(data.error || 'Vote impossible.');
        return;
      }
      onVoteSuccess({
        votes_a: data.votes_a,
        votes_b: data.votes_b,
        total_votes: data.total_votes,
        user_vote: data.user_vote,
      });
  } catch {
  const newVotesA = (debat?.votes_a || 0) + (choix === 'A' ? 1 : 0);
  const newVotesB = (debat?.votes_b || 0) + (choix === 'B' ? 1 : 0);
  onVoteSuccess({ votes_a: newVotesA, votes_b: newVotesB, total_votes: newVotesA + newVotesB, user_vote: choix });
    } finally {
      setVoting(false);
    }
  };

  const totalVotes = debat?.total_votes || 0;
  const pctA = totalVotes > 0 ? Math.round(((debat?.votes_a || 0) / totalVotes) * 100) : 50;
  const pctB = totalVotes > 0 ? 100 - pctA : 50;
  const hasChiffrePhoto = Boolean(chiffreDuJour?.photo?.trim());

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Chiffre / Scoop du jour */}
        <div className="lg:col-span-5 rounded-2xl bg-[#141417] text-white p-6 sm:p-8 flex flex-col justify-between border border-white/10 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-widest text-[#FF5E00]">
              Chiffre du jour · Scoop du jour
            </span>
            {chiffreDuJour?.source && (
              <span className="text-xs text-neutral-400">{chiffreDuJour.source}</span>
            )}
          </div>

          {chiffreDuJour && (chiffreDuJour.valeur || chiffreDuJour.label) ? (
            <>
              <div className={`my-5 grid grid-cols-1 ${hasChiffrePhoto ? 'sm:grid-cols-12 gap-5 items-center' : ''}`}>
                <div className={hasChiffrePhoto ? 'sm:col-span-8' : ''}>
                  <p className="font-display text-3xl sm:text-4xl font-extrabold text-[#FF5E00] tabular-nums leading-tight">
                    {chiffreDuJour.valeur}
                  </p>
                  <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-white [text-wrap:balance]">
                    {chiffreDuJour.label}
                  </h3>
                  {chiffreDuJour.explication && (
                    <p className="mt-2.5 text-sm leading-relaxed text-neutral-300">{chiffreDuJour.explication}</p>
                  )}
                </div>
                {hasChiffrePhoto && (
                  <div className="sm:col-span-4">
                    <BrandMedia
                      src={chiffreDuJour.photo}
                      alt={chiffreDuJour.auteur || 'Chiffre du jour'}
                      category="Actualités"
                      aspectClass="aspect-[3/4] rounded-xl"
                    />
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs text-neutral-400">
                <span>{chiffreDuJour.auteur ? `Par ${chiffreDuJour.auteur}` : 'Sélection Scoop Mag'}</span>
                <a
                  href={getWhatsAppShareUrl(
                    `Scoop du jour : ${chiffreDuJour.valeur} — ${chiffreDuJour.label}`,
                    chiffreDuJour.explication
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold hover:text-emerald-300"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Partager sur WhatsApp
                </a>
              </div>
            </>
          ) : (
            <div className="my-6 space-y-2">
              <p className="font-display text-lg font-bold text-white">
                Aucun Chiffre ou Scoop du jour publié pour l’instant.
              </p>
              <p className="text-sm text-neutral-400">
                La rédaction publie ici chaque donnée marquante ou citation vérifiée depuis l’espace d’administration.
              </p>
            </div>
          )}
        </div>

        {/* Le Débat du jour */}
        <div id="debat" className="lg:col-span-7 rounded-2xl bg-white border border-neutral-200 p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#FF5E00]">Le Débat du jour</p>
              <h2 className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-[#0A0A0B] [text-wrap:balance]">
                {debat ? debat.question : 'Aucun débat publié aujourd’hui'}
              </h2>
            </div>
            {debat && (
              <span className="font-mono text-xs font-bold text-neutral-500 tabular-nums shrink-0">
                {debat.total_votes} vote{debat.total_votes > 1 ? 's' : ''}
              </span>
            )}
          </div>

          {debat ? (
            <>
              <div className="space-y-3">
                {[
                  { key: 'A' as const, label: debat.choix_a, pct: pctA },
                  { key: 'B' as const, label: debat.choix_b, pct: pctB },
                ].map((opt) => {
                  const hasVoted = Boolean(debat.user_vote);
                  const isMine = debat.user_vote === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={hasVoted || voting}
                      onClick={() => void handleVote(opt.key)}
                      className={`relative w-full text-left rounded-xl border p-4 transition-colors overflow-hidden ${
                        hasVoted
                          ? isMine
                            ? 'border-[#FF5E00] bg-orange-50/50'
                            : 'border-neutral-200 bg-neutral-50'
                          : 'border-neutral-300 bg-white hover:border-[#FF5E00] cursor-pointer'
                      }`}
                    >
                      {hasVoted && (
                        <div
                          className={`absolute inset-y-0 left-0 transition-transform duration-500 origin-left ${
                            isMine ? 'bg-[#FF5E00]/15' : 'bg-neutral-200/60'
                          }`}
                          style={{ width: `${opt.pct}%` }}
                        />
                      )}
                      <div className="relative z-10 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`inline-flex h-6 w-6 rounded-lg items-center justify-center text-xs font-mono font-bold ${
                              isMine ? 'bg-[#FF5E00] text-white' : 'bg-[#0A0A0B] text-white'
                            }`}
                          >
                            {opt.key}
                          </span>
                          <span className="text-sm font-bold text-[#0A0A0B]">{opt.label}</span>
                          {isMine && <CheckCircle2 className="w-4 h-4 text-[#FF5E00] shrink-0" />}
                        </div>
                        {hasVoted && (
                          <span className="font-mono text-sm font-extrabold text-[#0A0A0B] tabular-nums shrink-0">
                            {opt.pct}%
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {voteErr && <p className="text-xs font-medium text-red-600">{voteErr}</p>}

              <div className="pt-4 border-t border-neutral-200">
                <CommentsPanel
                  cibleType="debat"
                  cibleId={debat.id}
                  subscriberToken={subscriberToken}
                  disabled={!debat.user_vote}
                  requireVoteMessage="Votez ci-dessus (Choix A ou Choix B) pour débloquer l’espace commentaire du débat (280 caractères max)."
                />
              </div>
            </>
          ) : (
            <p className="text-sm text-neutral-600">
              Aucun débat actif n’est encore validé par la rédaction pour aujourd’hui.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
