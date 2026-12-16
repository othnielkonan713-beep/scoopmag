import { Clock, ExternalLink, Heart, MapPin, Share2, X } from 'lucide-react';
import {
  Article,
  formatRelativeDate,
  getCountdownInfo,
  getWhatsAppShareUrl,
  isNew24h,
  OffreEmploi,
} from '../types';
import { BrandMedia } from './BrandVisual';
import { CommentsPanel } from './CommentsPanel';

interface ArticleModalProps {
  item: { type: 'article'; data: Article } | { type: 'offre'; data: OffreEmploi };
  subscriberToken: string;
  onClose: () => void;
  onToggleLike: (type: 'article' | 'offre', id: number) => void;
}

export function ArticleModal({ item, subscriberToken, onClose, onToggleLike }: ArticleModalProps) {
  const isArticle = item.type === 'article';
  const art = isArticle ? item.data : null;
  const offre = !isArticle ? item.data : null;

  const title = art ? art.titre : offre!.poste;
  const sourceName = art ? art.nom_source : offre!.nom_source;
  const sourceUrl = art ? art.lien_source : offre!.lien_source;
  const dateLimite = art ? art.date_limite : offre!.date_limite;
  const countdown = getCountdownInfo(dateLimite);
  const likesCount = art ? art.likes_count : offre!.likes_count;
  const userLiked = art ? art.user_liked : offre!.user_liked;
  const id = art ? art.id : offre!.id;

  return (
    <div className="fixed inset-0 z-50 bg-[#0A0A0B]/80 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="relative w-full max-w-3xl rounded-2xl bg-white border border-neutral-200 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 z-20 flex items-center justify-between gap-4 bg-white border-b border-neutral-200 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs text-neutral-600 truncate">
            <span className="font-bold text-[#0A0A0B]">{art ? art.categorie : 'Recrutement'}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{sourceName}</span>
            {art && isNew24h(art.date_pub) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-[#FF5E00]">Nouveau</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="h-9 w-9 rounded-xl flex items-center justify-center border border-neutral-200 text-neutral-700 hover:bg-[#0A0A0B] hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-8 space-y-6">
          {/* Video Embed or Real Photo */}
          {art?.video_embed ? (
            <div className="space-y-2">
              <div className="aspect-video w-full bg-zinc-950 border border-zinc-200 overflow-hidden">
                <iframe
                  src={art.video_embed.embedUrl}
                  title={title}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
              <p className="text-xs text-zinc-500">
                Lecteur officiel intégré ({art.video_embed.provider}) · Source : {sourceName}
              </p>
            </div>
          ) : (
            <BrandMedia
              src={art ? art.photo : offre!.photo}
              alt={title}
              category={art ? art.categorie : 'Recrutements'}
              source={sourceName}
              aspectClass="aspect-[16/9]"
            />
          )}

          {/* Header & Countdown */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
              <span>{art ? formatRelativeDate(art.date_pub) : formatRelativeDate(offre!.created_at)}</span>
              {Boolean(art?.is_urgent || offre?.is_urgent) && (
                <span className="bg-orange-600 px-2 py-0.5 font-bold text-white uppercase tracking-wider text-[11px]">
                  Urgent
                </span>
              )}
              {countdown.status !== 'none' && (
                <span
                  className={`inline-flex items-center gap-1 font-mono font-bold tabular-nums px-2 py-0.5 text-[11px] ${
                    countdown.status === 'expired'
                      ? 'bg-zinc-200 text-zinc-600'
                      : countdown.status === 'last_stretch'
                      ? 'bg-red-600 text-white'
                      : 'bg-zinc-950 text-white'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  {countdown.label}
                  {countdown.status === 'last_stretch' ? ' · Dernière ligne droite' : ''}
                </span>
              )}
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950 leading-tight [text-wrap:balance]">
              {title}
            </h2>
          </div>

          {/* Body Brief or Job Details */}
          {art ? (
            <div className="space-y-4">
              <p className="text-base leading-relaxed text-zinc-800">{art.breve}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border border-zinc-200 bg-zinc-50 p-4 text-sm">
              <div>
                <span className="text-xs font-semibold text-zinc-500 uppercase">Entreprise / Structure</span>
                <p className="mt-0.5 font-bold text-zinc-950">{offre!.entreprise}</p>
              </div>
              <div>
                <span className="text-xs font-semibold text-zinc-500 uppercase">Lieu</span>
                <p className="mt-0.5 font-semibold text-zinc-900 inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-orange-600" />
                  {offre!.lieu}
                </p>
              </div>
              <div className="sm:col-span-2">
                <span className="text-xs font-semibold text-zinc-500 uppercase">Comment postuler</span>
                <p className="mt-1 text-zinc-800 leading-relaxed">{offre!.comment_postuler}</p>
              </div>
            </div>
          )}

          {/* Action Bar: Lire la source + WhatsApp + Like */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-zinc-200">
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-zinc-950 px-5 py-2.5 text-sm font-bold text-white hover:bg-orange-600 transition-colors"
            >
              Lire la source ({sourceName})
              <ExternalLink className="w-4 h-4" />
            </a>

            <a
              href={getWhatsAppShareUrl(title, art ? art.breve : offre!.comment_postuler, item.type, id, sourceUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 transition-colors"
            >
              <Share2 className="w-4 h-4" />
              Partager sur WhatsApp
            </a>

            <button
              type="button"
              onClick={() => onToggleLike(item.type, id)}
              className={`inline-flex items-center gap-1.5 border px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                userLiked
                  ? 'border-orange-600 bg-orange-50 text-orange-700'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-950'
              }`}
            >
              <Heart className={`w-4 h-4 ${userLiked ? 'fill-orange-600 text-orange-600' : ''}`} />
              <span className="font-mono tabular-nums">{likesCount}</span>
            </button>
          </div>

          {/* Bottom Comments Section */}
          <div className="pt-4 border-t border-zinc-200">
            <CommentsPanel cibleType={item.type} cibleId={id} subscriberToken={subscriberToken} />
          </div>
        </div>
      </div>
    </div>
  );
}
