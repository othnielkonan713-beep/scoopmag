import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, MessageSquare, Share2, X } from 'lucide-react';
import { Article, formatRelativeDate, getWhatsAppShareUrl, OffreEmploi } from '../types';
import { BrandMedia } from './BrandVisual';
import { CommentsPanel } from './CommentsPanel';

export interface StorySlide {
  id: number;
  cibleType: 'article' | 'offre';
  titre: string;
  breve: string;
  photo: string;
  categorie: string;
  source: string;
  date: string;
  lien_source: string;
}

interface StoryViewerProps {
  category: string;
  slides: StorySlide[];
  subscriberToken: string;
  onClose: () => void;
}

export function buildStorySlides(category: string, articles: Article[], offres: OffreEmploi[]): StorySlide[] {
  const artSlides: StorySlide[] = articles
    .filter((a) => a.categorie === category)
    .map((a) => ({
      id: a.id,
      cibleType: 'article',
      titre: a.titre,
      breve: a.breve,
      photo: a.photo,
      categorie: a.categorie,
      source: a.nom_source,
      date: a.date_pub,
      lien_source: a.lien_source,
    }));

  if (category === 'Recrutements') {
    const jobSlides: StorySlide[] = offres.map((o) => ({
      id: o.id,
      cibleType: 'offre',
      titre: `${o.poste} · ${o.entreprise}`,
      breve: `${o.lieu}. ${o.comment_postuler}`,
      photo: o.photo,
      categorie: 'Recrutements',
      source: o.nom_source,
      date: o.created_at,
      lien_source: o.lien_source,
    }));
    return [...artSlides, ...jobSlides];
  }

  return artSlides;
}

export function StoryViewer({ category, slides, subscriberToken, onClose }: StoryViewerProps) {
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [showComments, setShowComments] = useState(false);

  const current = slides[index];

  useEffect(() => {
    setIndex(0);
    setProgress(0);
    setShowComments(false);
  }, [category]);

  useEffect(() => {
    if (!current || showComments) return;
    setProgress(0);
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          if (index < slides.length - 1) {
            setIndex((i) => i + 1);
          } else {
            onClose();
          }
          return 0;
        }
        return prev + 2;
      });
    }, 120);
    return () => clearInterval(interval);
  }, [index, slides.length, current, showComments, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(slides.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slides.length, onClose]);

  if (!current) {
    return (
      <div className="fixed inset-0 z-50 bg-zinc-950/95 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 p-6 text-center text-white">
          <p className="font-display text-lg font-bold">Aucune story disponible pour « {category} »</p>
          <p className="mt-2 text-sm text-zinc-400">Revenez demain à 7h00 après la collecte automatique !</p>
          <button
            type="button"
            onClick={onClose}
            className="mt-5 bg-orange-600 px-5 py-2.5 text-sm font-bold text-white cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    );
  }

  const handleTouchTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    if (clickX < rect.width * 0.35) {
      setIndex((i) => Math.max(0, i - 1));
    } else {
      if (index < slides.length - 1) {
        setIndex((i) => i + 1);
      } else {
        onClose();
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/95 flex items-center justify-center p-0 sm:p-4">
      <div className="relative w-full h-full sm:h-[88vh] sm:max-w-[440px] bg-zinc-950 sm:border sm:border-zinc-800 flex flex-col overflow-hidden">
        {/* Progress Bars */}
        <div className="absolute top-0 left-0 right-0 z-30 p-3 space-y-2.5 bg-gradient-to-b from-black/80 via-black/40 to-transparent">
          <div className="flex items-center gap-1">
            {slides.map((s, idx) => (
              <div key={`${s.cibleType}-${s.id}`} className="h-1 flex-1 bg-white/25 overflow-hidden">
                <div
                  className="h-full bg-orange-500 origin-left transition-transform duration-100"
                  style={{
                    transform: `scaleX(${
                      idx < index ? 1 : idx === index ? progress / 100 : 0
                    })`,
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-white">
            <div className="text-xs">
              <span className="font-bold text-orange-400">{category}</span>
              <span className="mx-1.5 text-zinc-400">·</span>
              <span className="text-zinc-300">{formatRelativeDate(current.date)}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la story"
              className="h-9 w-9 flex items-center justify-center bg-black/50 text-white hover:bg-orange-600 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Visual Area (tap left/right to navigate) */}
        <div onClick={handleTouchTap} className="relative flex-1 cursor-pointer select-none overflow-hidden">
          <BrandMedia
            src={current.photo}
            alt={current.titre}
            category={current.categorie}
            source={current.source}
            aspectClass="h-full w-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent" />

          {/* Desktop prev/next arrows */}
          {index > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIndex((i) => i - 1);
              }}
              aria-label="Story précédente"
              className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 h-9 w-9 items-center justify-center bg-black/50 text-white hover:bg-orange-600 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          {index < slides.length - 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIndex((i) => i + 1);
              }}
              aria-label="Story suivante"
              className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 items-center justify-center bg-black/50 text-white hover:bg-orange-600 cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}

          {/* Bottom Caption & Actions */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-0 left-0 right-0 z-20 p-5 text-white space-y-3"
          >
            <p className="text-xs font-semibold text-orange-400">{current.source}</p>
            <h3 className="font-display text-xl font-extrabold leading-snug">{current.titre}</h3>
            <p className="text-sm leading-relaxed text-zinc-200 line-clamp-3">{current.breve}</p>

            <div className="pt-2 flex flex-wrap items-center gap-2">
              <a
                href={current.lien_source}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 bg-orange-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-700 transition-colors whitespace-nowrap"
              >
                Lire la source
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <a
                href={getWhatsAppShareUrl(current.titre, current.breve, current.cibleType, current.id, current.lien_source)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" />
                Partager sur WhatsApp
              </a>

              <button
                type="button"
                onClick={() => setShowComments((v) => !v)}
                className="inline-flex items-center gap-1.5 bg-white/15 border border-white/25 px-3 py-2 text-xs font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Commenter
              </button>
            </div>
          </div>
        </div>

        {/* Bottom expandable Comments Drawer inside Story */}
        {showComments && (
          <div className="bg-zinc-950 border-t border-zinc-800 p-4 max-h-[52vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-orange-400 uppercase tracking-wider">
                Commentaires de la story
              </span>
              <button
                type="button"
                onClick={() => setShowComments(false)}
                className="text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
              >
                Fermer
              </button>
            </div>
            <CommentsPanel
              cibleType={current.cibleType}
              cibleId={current.id}
              subscriberToken={subscriberToken}
              compact
              darkSurface
            />
          </div>
        )}
      </div>
    </div>
  );
}
