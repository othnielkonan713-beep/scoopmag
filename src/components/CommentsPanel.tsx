import React, { useCallback, useEffect, useState } from 'react';
import { Flag, MessageSquare, Send } from 'lucide-react';
import { Commentaire, formatRelativeDate } from '../types';

interface CommentsPanelProps {
  cibleType: 'article' | 'offre' | 'debat' | 'story';
  cibleId: number;
  subscriberToken: string;
  requireVoteMessage?: string;
  disabled?: boolean;
  compact?: boolean;
  darkSurface?: boolean;
}

const REACTION_EMOJIS: Array<{ emoji: '🔥' | '👏' | '😂' | '😡'; key: keyof Commentaire }> = [
  { emoji: '🔥', key: 'count_fire' },
  { emoji: '👏', key: 'count_clap' },
  { emoji: '😂', key: 'count_laugh' },
  { emoji: '😡', key: 'count_angry' },
];

export function CommentsPanel({
  cibleType,
  cibleId,
  subscriberToken,
  requireVoteMessage,
  disabled = false,
  compact = false,
  darkSurface = false,
}: CommentsPanelProps) {
  const [comments, setComments] = useState<Commentaire[]>([]);
  const [loading, setLoading] = useState(true);
  const [contenu, setContenu] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const authHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      ...(subscriberToken ? { 'X-Subscriber-Token': subscriberToken } : {}),
    }),
    [subscriberToken]
  );

  const loadComments = useCallback(async () => {
    if (!cibleId) return;
    try {
      const res = await fetch(`/api/comments?cible_type=${cibleType}&cible_id=${cibleId}`, {
        headers: subscriberToken ? { 'X-Subscriber-Token': subscriberToken } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setComments(data.comments || []);
      }
    } finally {
      setLoading(false);
    }
  }, [cibleType, cibleId, subscriberToken]);

  useEffect(() => {
    setLoading(true);
    void loadComments();
  }, [loadComments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!contenu.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/comments', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ cible_type: cibleType, cible_id: cibleId, contenu }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Impossible d’envoyer votre avis.' });
        return;
      }
      setContenu('');
      setFeedback({ type: 'ok', text: data.message });
    } catch {
      setFeedback({ type: 'err', text: 'Erreur réseau lors de l’envoi.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReaction = async (commentaireId: number, emoji: '🔥' | '👏' | '😂' | '😡') => {
    await fetch('/api/reactions', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ commentaire_id: commentaireId, emoji }),
    });
    await loadComments();
  };

  const handleReport = async (commentaireId: number) => {
    const res = await fetch('/api/signalements', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ commentaire_id: commentaireId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: 'err', text: data.error || 'Signalement impossible.' });
      return;
    }
    setFeedback({ type: 'ok', text: data.message });
    await loadComments();
  };

  const surfaceText = darkSurface ? 'text-white' : 'text-zinc-950';
  const mutedText = darkSurface ? 'text-zinc-300' : 'text-zinc-600';
  const cardBorder = darkSurface ? 'border-zinc-700 bg-zinc-900' : 'border-zinc-200 bg-zinc-50';

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <div className="flex items-center justify-between">
        <h4 className={`inline-flex items-center gap-2 text-sm font-bold ${surfaceText}`}>
          <MessageSquare className="w-4 h-4 text-orange-500" />
          Avis de la communauté
          <span className={`font-mono text-xs font-medium tabular-nums ${mutedText}`}>({comments.length})</span>
        </h4>
      </div>

      {disabled && requireVoteMessage ? (
        <p className={`text-xs ${mutedText} border border-dashed border-zinc-300 px-3 py-2.5`}>
          {requireVoteMessage}
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              maxLength={280}
              value={contenu}
              onChange={(e) => setContenu(e.target.value)}
              placeholder="Donnez votre avis (280 car. max, sans numéro de téléphone)..."
              className={`flex-1 border px-3 py-2 text-sm focus:border-orange-500 focus:outline-none ${
                darkSurface
                  ? 'border-zinc-700 bg-zinc-900 text-white placeholder:text-zinc-400'
                  : 'border-zinc-300 bg-white text-zinc-950 placeholder:text-zinc-400'
              }`}
            />
            <button
              type="submit"
              disabled={submitting || !contenu.trim()}
              className="inline-flex items-center justify-center gap-1.5 bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Envoi...' : 'Publier'}
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-zinc-500">
            <span>Affiché sous votre prénom + initiale après validation admin.</span>
            <span className="font-mono tabular-nums">{contenu.length}/280</span>
          </div>
        </form>
      )}

      {feedback && (
        <div
          className={`px-3 py-2 text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-red-300 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <p className={`text-xs ${mutedText}`}>Chargement des avis...</p>
      ) : comments.length === 0 ? (
        <p className={`text-xs ${mutedText}`}>Aucun avis publié pour l’instant. Soyez le premier à réagir !</p>
      ) : (
        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
          {comments.map((c) => (
            <div key={c.id} className={`border p-3 ${cardBorder}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className={`font-bold ${surfaceText}`}>{c.auteur_affiche}</span>
                  <span aria-hidden="true" className={mutedText}>
                    ·
                  </span>
                  <span className={mutedText}>{formatRelativeDate(c.created_at)}</span>
                </div>
                <button
                  type="button"
                  disabled={c.user_reported}
                  onClick={() => void handleReport(c.id)}
                  title="Signaler ce commentaire"
                  className={`inline-flex items-center gap-1 text-[11px] transition-colors cursor-pointer ${
                    c.user_reported
                      ? 'text-zinc-400 cursor-default'
                      : 'text-zinc-500 hover:text-red-600'
                  }`}
                >
                  <Flag className="w-3 h-3" />
                  {c.user_reported ? 'Signalé' : 'Signaler'}
                </button>
              </div>
              <p className={`mt-1.5 text-sm leading-relaxed ${darkSurface ? 'text-zinc-100' : 'text-zinc-800'}`}>
                {c.contenu}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {REACTION_EMOJIS.map(({ emoji, key }) => {
                  const count = Number(c[key] || 0);
                  const active = c.user_reaction === emoji;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => void handleReaction(c.id, emoji)}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-xs border transition-colors cursor-pointer ${
                        active
                          ? 'border-orange-500 bg-orange-50 text-orange-700 font-bold'
                          : darkSurface
                          ? 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:border-zinc-500'
                          : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                      }`}
                    >
                      <span>{emoji}</span>
                      <span className="font-mono tabular-nums text-[11px]">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
