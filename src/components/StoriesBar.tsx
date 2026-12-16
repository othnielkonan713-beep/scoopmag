import { Article } from '../types';
import { resolveImageSrc } from './BrandVisual';

export const STORY_CATEGORIES = [
  { name: 'Actualités', ring: 'from-orange-500 to-amber-500', short: 'Actus' },
  { name: 'Recrutements', ring: 'from-emerald-500 to-teal-500', short: 'Emplois' },
  { name: 'Bourses et formations', ring: 'from-orange-600 to-red-500', short: 'Bourses' },
  { name: 'Événements', ring: 'from-zinc-900 to-orange-500', short: 'Événements' },
  { name: 'Culture et sport', ring: 'from-emerald-600 to-lime-500', short: 'Culture' },
  { name: 'Vie associative', ring: 'from-orange-500 to-emerald-500', short: 'Asso' },
];

interface StoriesBarProps {
  articles: Article[];
  hasJobs: boolean;
  onSelectCategory: (category: string) => void;
}

export function StoriesBar({ articles, hasJobs, onSelectCategory }: StoriesBarProps) {
  return (
    <section aria-label="Stories par catégorie" className="border-b border-neutral-200 bg-white py-4">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-500">
            Stories du jour · Par thématique
          </h2>
          <span className="text-xs text-neutral-500 hidden sm:inline">Touchez un cercle pour ouvrir en plein écran</span>
        </div>

        <div className="flex items-start gap-4 sm:gap-6 overflow-x-auto no-scrollbar pb-1">
          {STORY_CATEGORIES.map((cat) => {
            const catArticles = articles.filter((a) => a.categorie === cat.name);
            const cover = resolveImageSrc(catArticles.find((a) => a.photo)?.photo);
            const count = cat.name === 'Recrutements' ? (hasJobs ? Math.max(catArticles.length, 1) : catArticles.length) : catArticles.length;

            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => onSelectCategory(cat.name)}
                className="group flex flex-col items-center gap-1.5 shrink-0 cursor-pointer focus-visible:outline-none"
              >
                <div className={`p-[3px] rounded-full bg-gradient-to-tr ${cat.ring} transition-transform duration-200 group-hover:scale-105`}>
                  <div className="h-16 w-16 sm:h-[72px] sm:w-[72px] rounded-full border-2 border-white overflow-hidden bg-[#0A0A0B] flex items-center justify-center relative">
                    {cover ? (
                      <img
                        src={cover}
                        alt={cat.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="font-display text-sm font-extrabold text-white tracking-tight">
                        {cat.short.slice(0, 3).toUpperCase()}
                      </span>
                    )}
                    {count > 0 && (
                      <span className="absolute bottom-0.5 right-0.5 h-4 min-w-4 px-1 rounded-full bg-[#FF5E00] text-[10px] font-mono font-bold text-white flex items-center justify-center border border-white tabular-nums">
                        {count}
                      </span>
                    )}
                  </div>
                </div>
                <span className="text-xs font-semibold text-neutral-800 whitespace-nowrap max-w-[84px] truncate group-hover:text-[#FF5E00] transition-colors">
                  {cat.short}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
