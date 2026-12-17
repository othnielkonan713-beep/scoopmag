import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Clock,
  ExternalLink,
  Heart,
  Lock,
  MapPin,
  MessageSquare,
  Play,
  Plus,
  Share2,
} from 'lucide-react';
import { AdminPage } from './components/AdminPage';
import { ArticleModal } from './components/ArticleModal';
import { BrandMedia } from './components/BrandVisual';
import { DebatFakeNewsSection } from './components/DebatFakeNewsSection';
import { RegistrationGate } from './components/RegistrationGate';
import { ScoopLogoBadge } from './components/ScoopLogo';
import { StoriesBar } from './components/StoriesBar';
import { buildStorySlides, StoryViewer } from './components/StoryViewer';
import { SubmitModal } from './components/SubmitModal';
import {
  Article,
  Category,
  ChiffreDuJour,
  Debat,
  formatRelativeDate,
  getCountdownInfo,
  getWhatsAppShareUrl,
  isNew24h,
  OffreEmploi,
  SortMode,
  Subscriber,
  TimeFilter,
} from './types';

const MENU_CATEGORIES: Category[] = [
  'Toutes',
  'Actualités',
  'Recrutements',
  'Bourses et formations',
  'Événements',
  'Culture et sport',
  'Vie associative',
];

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(
    () => typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')
  );

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [subscriber, setSubscriber] = useState<Subscriber | null>(null);
  const [subscriberToken, setSubscriberToken] = useState<string>('');

  const [articles, setArticles] = useState<Article[]>([]);
  const [offres, setOffres] = useState<OffreEmploi[]>([]);
  const [debat, setDebat] = useState<Debat | null>(null);
  const [chiffreDuJour, setChiffreDuJour] = useState<ChiffreDuJour | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<Category>('Toutes');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('tout');
  const [sortMode, setSortMode] = useState<SortMode>('chaud');

  const [activeStoryCategory, setActiveStoryCategory] = useState<string | null>(null);
  const [openModalItem, setOpenModalItem] = useState<
    { type: 'article'; data: Article } | { type: 'offre'; data: OffreEmploi } | null
  >(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);

  const navigateAdmin = useCallback((toAdmin: boolean) => {
    setIsAdminRoute(toAdmin);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', toAdmin ? '/admin' : '/');
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      setIsAdminRoute(window.location.pathname.startsWith('/admin'));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const handledDeepLinkRef = useRef(false);

  const fetchFeed = useCallback(async (tokenOverride?: string) => {
    const token = tokenOverride ?? subscriberToken;
    const res = await fetch('/api/feed', {
      headers: token ? { 'X-Subscriber-Token': token } : {},
    });
    if (res.ok) {
      const data = await res.json();
      const fetchedArticles: Article[] = data.articles || [];
      const fetchedOffres: OffreEmploi[] = data.offres || [];
      setArticles(fetchedArticles);
      setOffres(fetchedOffres);
      setDebat(data.debat || null);
     const chiffresSecours = [
  { valeur: "70%", titre: "des jeunes s'informent sur les réseaux", description: "Les réseaux sociaux sont devenus la première source d'info des 18-25 ans.", source: "SCOOP" },
  { valeur: "1 sur 3", titre: "des infos partagées sont fausses ou trompeuses", description: "Vérifie toujours avant de partager, surtout sur WhatsApp.", source: "SCOOP" },
  { valeur: "85%", titre: "des Ivoiriens utilisent WhatsApp chaque jour", description: "C'est aussi là que circulent le plus de fausses infos.", source: "SCOOP" },
  { valeur: "2 min", titre: "suffisent pour vérifier une info", description: "Cherche le titre sur Google avant de croire une capture d'écran.", source: "SCOOP" },
  { valeur: "60%", titre: "des rumeurs naissent d'une capture tronquée", description: "Une image coupée peut complètement changer le sens d'une phrase.", source: "SCOOP" },
  { valeur: "9 sur 10", titre: "des fausses infos jouent sur l'émotion", description: "Si ça te choque ou te fait peur, méfie-toi, c'est souvent voulu.", source: "SCOOP" },
  { valeur: "100%", titre: "vérifiable avant de partager", description: "Si tu n'es pas sûr, ne partage pas. Tu protèges tes proches.", source: "SCOOP" },
];
const chiffreSecoursDuJour = chiffresSecours[new Date().getDay() % chiffresSecours.length];
setChiffreDuJour(data.chiffre_du_jour || chiffreSecoursDuJour);

      if (!handledDeepLinkRef.current && typeof window !== 'undefined') {
        handledDeepLinkRef.current = true;
        const params = new URLSearchParams(window.location.search);
        const artParam = Number(params.get('article'));
        const offreParam = Number(params.get('offre'));
        if (artParam) {
          const found = fetchedArticles.find((a) => a.id === artParam);
          if (found) setOpenModalItem({ type: 'article', data: found });
        } else if (offreParam) {
          const found = fetchedOffres.find((o) => o.id === offreParam);
          if (found) setOpenModalItem({ type: 'offre', data: found });
        }
      }
    }
  }, [subscriberToken]);

  useEffect(() => {
    const initSession = async () => {
      try {
        const res = await fetch('/api/me');
        const data = await res.json();
        if (data.registered && data.subscriber) {
          setSubscriber(data.subscriber);
          await fetchFeed('');
        }
      } finally {
        setCheckingAuth(false);
      }
    };
    void initSession();
  }, [fetchFeed]);

  // Continuous live refresh every 60 seconds so new scraped news/opportunities appear automatically
  useEffect(() => {
    if (!subscriber) return;
    const timer = setInterval(() => {
      void fetchFeed();
    }, 60000);
    return () => clearInterval(timer);
  }, [subscriber, fetchFeed]);

  const handleRegistrationSuccess = async (sub: Subscriber, token: string) => {
    setSubscriber(sub);
    setSubscriberToken(token);
    await fetchFeed(token);
  };

  const handleToggleLike = async (cibleType: 'article' | 'offre', cibleId: number) => {
    const res = await fetch('/api/likes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(subscriberToken ? { 'X-Subscriber-Token': subscriberToken } : {}),
      },
      body: JSON.stringify({ cible_type: cibleType, cible_id: cibleId }),
    });
    if (!res.ok) return;
    const data = await res.json();

    if (cibleType === 'article') {
      setArticles((prev) =>
        prev.map((a) => (a.id === cibleId ? { ...a, likes_count: data.likes_count, user_liked: data.liked } : a))
      );
      if (openModalItem?.type === 'article' && openModalItem.data.id === cibleId) {
        setOpenModalItem({
          type: 'article',
          data: { ...openModalItem.data, likes_count: data.likes_count, user_liked: data.liked },
        });
      }
    } else {
      setOffres((prev) =>
        prev.map((o) => (o.id === cibleId ? { ...o, likes_count: data.likes_count, user_liked: data.liked } : o))
      );
      if (openModalItem?.type === 'offre' && openModalItem.data.id === cibleId) {
        setOpenModalItem({
          type: 'offre',
          data: { ...openModalItem.data, likes_count: data.likes_count, user_liked: data.liked },
        });
      }
    }
  };

  const regularArticles = articles;
  const featuredArticle = useMemo(() => {
    return regularArticles.find((a) => Boolean(a.is_featured)) || regularArticles[0] || null;
  }, [regularArticles]);

  const filteredArticles = useMemo(() => {
    const now = Date.now();
    const list = regularArticles.filter((a) => {
      if (featuredArticle && selectedCategory === 'Toutes' && timeFilter === 'tout' && sortMode === 'chaud' && a.id === featuredArticle.id) {
        return false;
      }
      if (selectedCategory !== 'Toutes' && a.categorie !== selectedCategory) {
        return false;
      }
      const pubTime = new Date(a.date_pub).getTime();
      if (timeFilter === 'aujourdhui') {
        return now - pubTime <= 24 * 3600 * 1000;
      }
      if (timeFilter === '7jours') {
        return now - pubTime <= 7 * 86400 * 1000;
      }
      if (timeFilter === 'mois') {
        return now - pubTime <= 30 * 86400 * 1000;
      }
      if (timeFilter === 'avenir') {
        if (!a.date_limite) return false;
        return new Date(`${a.date_limite}T23:59:59`).getTime() >= now;
      }
      return true;
    });

    const scored = [...list];
    if (sortMode === 'recent') {
      scored.sort((a, b) => new Date(b.date_pub).getTime() - new Date(a.date_pub).getTime());
    } else if (sortMode === 'populaire') {
      scored.sort(
        (a, b) =>
          b.likes_count + (b.comments_count || 0) * 2 - (a.likes_count + (a.comments_count || 0) * 2)
      );
    } else {
      const hotScore = (art: Article) => {
        const ageHours = Math.max(1, (now - new Date(art.date_pub).getTime()) / 3600000);
        const social = art.likes_count * 1.5 + (art.comments_count || 0) * 3;
        const urgentBonus = art.is_urgent ? 40 : 0;
        const freshBonus = ageHours <= 24 ? 35 : 0;
        return urgentBonus + freshBonus + social / Math.pow(ageHours / 12 + 1, 0.45);
      };
      scored.sort((a, b) => hotScore(b) - hotScore(a));
    }
    return scored;
  }, [regularArticles, featuredArticle, selectedCategory, timeFilter, sortMode]);

  const filteredOffres = useMemo(() => {
    const now = Date.now();
    return offres.filter((o) => {
      if (timeFilter === 'avenir' && o.date_limite) {
        return new Date(`${o.date_limite}T23:59:59`).getTime() >= now;
      }
      return true;
    });
  }, [offres, timeFilter]);

  if (isAdminRoute) {
    return <AdminPage onExitAdmin={() => navigateAdmin(false)} />;
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#0A0A0B] flex items-center justify-center">
        <div className="text-center space-y-3">
          <ScoopLogoBadge size="lg" />
          <p className="text-xs text-neutral-400">Chargement de l’édition du jour...</p>
        </div>
      </div>
    );
  }

  if (!subscriber) {
    return <RegistrationGate onSuccess={handleRegistrationSuccess} onGoAdmin={() => navigateAdmin(true)} />;
  }

  const storySlides = activeStoryCategory ? buildStorySlides(activeStoryCategory, regularArticles, offres) : [];

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#0A0A0B] flex flex-col">
      {/* Header matching scoop-mag.ai.studio */}
      <header className="sticky top-0 z-40 bg-[#0A0A0B] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setSelectedCategory('Toutes');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center whitespace-nowrap shrink-0"
          >
            <ScoopLogoBadge size="md" />
          </a>

          <nav aria-label="Navigation principale" className="hidden lg:flex items-center gap-6 text-sm font-semibold text-neutral-300">
            {(
              [
                { label: 'Actualités', cat: 'Actualités' as Category },
                { label: 'Recrutements', cat: 'Recrutements' as Category },
                { label: 'Bourses', cat: 'Bourses et formations' as Category },
                { label: 'Événements', cat: 'Événements' as Category },
                { label: 'Culture & sport', cat: 'Culture et sport' as Category },
                { label: 'Vie associative', cat: 'Vie associative' as Category },
              ] as const
            ).map((item) => (
              <button
                key={item.cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(item.cat);
                  document.getElementById('fil-actualites')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#FF5E00] cursor-pointer ${
                  selectedCategory === item.cat ? 'text-[#FF5E00] underline underline-offset-4' : ''
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF5E00] px-4 py-2 text-xs font-bold text-white hover:bg-[#e05200] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Proposer
            </button>
          </div>
        </div>
      </header>

      {/* Stories Bar */}
      <StoriesBar
        articles={regularArticles}
        hasJobs={offres.length > 0}
        onSelectCategory={(cat) => setActiveStoryCategory(cat)}
      />

      <main className="flex-1">
        {/* Chiffre du jour officiel & Débat du jour en tête */}
        <DebatFakeNewsSection
          debat={debat}
          chiffreDuJour={chiffreDuJour}
          subscriberToken={subscriberToken}
          onVoteSuccess={(updated) => setDebat((prev) => (prev ? { ...prev, ...updated } : prev))}
        />

        {/* Grande actualité à la une */}
        {featuredArticle && selectedCategory === 'Toutes' && timeFilter === 'tout' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-6">
            <div className="rounded-2xl bg-white border border-neutral-200 shadow-sm grid grid-cols-1 lg:grid-cols-12 items-stretch overflow-hidden">
              <div
                onClick={() => setOpenModalItem({ type: 'article', data: featuredArticle })}
                className="lg:col-span-7 group cursor-pointer"
              >
                <BrandMedia
                  src={featuredArticle.photo}
                  alt={featuredArticle.titre}
                  category={featuredArticle.categorie}
                  source={featuredArticle.nom_source}
                  aspectClass="aspect-[16/10] lg:h-full lg:aspect-auto"
                />
              </div>

              <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                    <span className="font-bold text-[#FF5E00]">{featuredArticle.categorie}</span>
                    <span aria-hidden="true">·</span>
                    <span>{featuredArticle.nom_source}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeDate(featuredArticle.date_pub)}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#0A0A0B] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                      À la une
                    </span>
                    {isNew24h(featuredArticle.date_pub) && (
                      <span className="rounded-md bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                        Nouveau
                      </span>
                    )}
                    {Boolean(featuredArticle.is_urgent) && (
                      <span className="rounded-md bg-[#FF5E00] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                        Urgent
                      </span>
                    )}
                  </div>

                  <h1
                    onClick={() => setOpenModalItem({ type: 'article', data: featuredArticle })}
                    className="font-display text-2xl sm:text-3xl font-extrabold text-[#0A0A0B] leading-tight [text-wrap:balance] hover:text-[#FF5E00] transition-colors cursor-pointer"
                  >
                    {featuredArticle.titre}
                  </h1>

                  <p className="text-sm sm:text-base leading-relaxed text-neutral-700">{featuredArticle.breve}</p>
                </div>

                <div className="pt-4 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setOpenModalItem({ type: 'article', data: featuredArticle })}
                      className="rounded-xl bg-[#0A0A0B] px-4 py-2 text-xs font-bold text-white hover:bg-[#FF5E00] transition-colors cursor-pointer"
                    >
                      Lire & commenter
                    </button>
                    <a
                      href={featuredArticle.lien_source}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-neutral-300 px-3 py-2 text-xs font-bold text-neutral-900 hover:border-[#0A0A0B]"
                    >
                      Lire la source
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleLike('article', featuredArticle.id)}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-bold cursor-pointer ${
                        featuredArticle.user_liked
                          ? 'border-[#FF5E00] bg-orange-50 text-[#FF5E00]'
                          : 'border-neutral-200 text-neutral-700'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${featuredArticle.user_liked ? 'fill-[#FF5E00]' : ''}`} />
                      <span className="font-mono tabular-nums">{featuredArticle.likes_count}</span>
                    </button>

                    <a
                      href={getWhatsAppShareUrl(featuredArticle.titre, featuredArticle.breve, 'article', featuredArticle.id, featuredArticle.lien_source)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Partager sur WhatsApp"
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Fil Social d'Actualités avec Filtres & Tri */}
        <section id="fil-actualites" className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
          <div className="rounded-2xl bg-white border border-neutral-200 p-4 space-y-4 shadow-sm">
            {/* Menu Catégories */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {MENU_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-[#0A0A0B] text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Filtres temporels + Tri social */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-neutral-100">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'tout', label: 'Tout' },
                  { id: 'aujourdhui', label: 'Aujourd’hui' },
                  { id: '7jours', label: '7 derniers jours' },
                  { id: 'mois', label: 'Ce mois' },
                  { id: 'avenir', label: 'À venir' },
                ].map((tf) => (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => setTimeFilter(tf.id as TimeFilter)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                      timeFilter === tf.id
                        ? 'border-[#FF5E00] bg-orange-50 text-[#FF5E00] font-bold'
                        : 'border-neutral-200 text-neutral-600 hover:border-neutral-400'
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-neutral-500">Trier par :</span>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-bold text-[#0A0A0B] focus:border-[#FF5E00] focus:outline-none cursor-pointer"
                >
                  <option value="chaud">Infos chaudes & populaires</option>
                  <option value="recent">Plus récentes</option>
                  <option value="populaire">Plus likées & commentées</option>
                </select>
              </div>
            </div>
          </div>

          {/* Cartes d'actualités */}
          {filteredArticles.length === 0 ? (
            <div className="rounded-2xl bg-white border border-neutral-200 p-10 text-center text-sm text-neutral-600">
              Aucune publication réelle ne correspond à ces filtres pour le moment.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredArticles.map((art) => {
                const countdown = getCountdownInfo(art.date_limite);
                return (
                  <article
                    key={art.id}
                    className="group rounded-2xl overflow-hidden bg-white border border-neutral-200 flex flex-col justify-between hover:border-[#0A0A0B] transition-colors shadow-sm"
                  >
                    <div>
                      <div
                        onClick={() => setOpenModalItem({ type: 'article', data: art })}
                        className="relative cursor-pointer"
                      >
                        <BrandMedia
                          src={art.photo}
                          alt={art.titre}
                          category={art.categorie}
                          source={art.nom_source}
                        />
                        {art.video_embed && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                            <span className="h-12 w-12 rounded-full bg-[#FF5E00] text-white flex items-center justify-center shadow-lg">
                              <Play className="w-5 h-5 fill-white ml-0.5" />
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="p-5 space-y-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                          <span className="font-bold text-[#0A0A0B]">{art.categorie}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeDate(art.date_pub)}</span>
                        </div>

                        {(isNew24h(art.date_pub) || Boolean(art.is_urgent) || countdown.status !== 'none') && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isNew24h(art.date_pub) && (
                              <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                                Nouveau
                              </span>
                            )}
                            {Boolean(art.is_urgent) && (
                              <span className="rounded-md bg-[#FF5E00] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                                Urgent
                              </span>
                            )}
                            {countdown.status !== 'none' && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-md font-mono font-bold tabular-nums px-2 py-0.5 text-[10px] ${
                                  countdown.status === 'expired'
                                    ? 'bg-neutral-200 text-neutral-600'
                                    : countdown.status === 'last_stretch'
                                    ? 'bg-red-600 text-white'
                                    : 'bg-[#0A0A0B] text-white'
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                {countdown.label}
                                {countdown.status === 'last_stretch' ? ' · Dernière ligne droite' : ''}
                              </span>
                            )}
                          </div>
                        )}

                        <h3
                          onClick={() => setOpenModalItem({ type: 'article', data: art })}
                          className="font-display text-lg font-extrabold text-[#0A0A0B] leading-snug group-hover:text-[#FF5E00] transition-colors cursor-pointer"
                        >
                          {art.titre}
                        </h3>

                        <p className="text-sm leading-relaxed text-neutral-600 line-clamp-3">{art.breve}</p>
                        <p className="text-xs font-medium text-neutral-500">Source : {art.nom_source}</p>
                      </div>
                    </div>

                    <div className="px-5 py-3.5 border-t border-neutral-100 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleLike('article', art.id)}
                          className={`inline-flex items-center gap-1 rounded-lg text-xs font-bold px-2 py-1 border cursor-pointer ${
                            art.user_liked
                              ? 'border-[#FF5E00] bg-orange-50 text-[#FF5E00]'
                              : 'border-neutral-200 text-neutral-600 hover:border-[#0A0A0B]'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${art.user_liked ? 'fill-[#FF5E00]' : ''}`} />
                          <span className="font-mono tabular-nums">{art.likes_count}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setOpenModalItem({ type: 'article', data: art })}
                          className="inline-flex items-center gap-1 rounded-lg text-xs font-bold px-2 py-1 border border-neutral-200 text-neutral-600 hover:border-[#0A0A0B] cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span className="font-mono tabular-nums">{art.comments_count || 0}</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <a
                          href={art.lien_source}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-bold text-[#0A0A0B] hover:text-[#FF5E00] inline-flex items-center gap-1"
                        >
                          Lire la source
                          <ExternalLink className="w-3 h-3" />
                        </a>

                        <a
                          href={getWhatsAppShareUrl(art.titre, art.breve, 'article', art.id, art.lien_source)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Partager sur WhatsApp"
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <Share2 className="w-3 h-3" />
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Offres d'emploi & Stages avec Compte à rebours */}
        {(selectedCategory === 'Toutes' || selectedCategory === 'Recrutements') && filteredOffres.length > 0 && (
          <section id="recrutements" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 border-t border-neutral-200">
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
                  Opportunités vérifiées
                </p>
                <h2 className="font-display text-2xl font-extrabold text-[#0A0A0B] flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-emerald-600" />
                  Recrutements, Stages & Premiers Emplois
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredOffres.map((offre) => {
                const countdown = getCountdownInfo(offre.date_limite);
                return (
                  <div
                    key={offre.id}
                    className="rounded-2xl bg-white border border-neutral-200 p-5 flex flex-col justify-between gap-4 hover:border-emerald-600 transition-colors shadow-sm"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-emerald-700">{offre.entreprise}</span>
                        {countdown.status !== 'none' && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-md font-mono font-bold tabular-nums px-2 py-0.5 text-[10px] ${
                              countdown.status === 'expired'
                                ? 'bg-neutral-200 text-neutral-600'
                                : countdown.status === 'last_stretch'
                                ? 'bg-red-600 text-white'
                                : 'bg-[#0A0A0B] text-white'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            {countdown.label}
                            {countdown.status === 'last_stretch' ? ' · Dernière ligne droite' : ''}
                          </span>
                        )}
                      </div>

                      <h3
                        onClick={() => setOpenModalItem({ type: 'offre', data: offre })}
                        className="font-display text-lg font-extrabold text-[#0A0A0B] leading-snug hover:text-[#FF5E00] cursor-pointer"
                      >
                        {offre.poste}
                      </h3>

                      <p className="text-xs font-semibold text-neutral-600 inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#FF5E00]" />
                        {offre.lieu}
                      </p>

                      <p className="text-xs leading-relaxed text-neutral-700 line-clamp-2">{offre.comment_postuler}</p>
                    </div>

                    <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleLike('offre', offre.id)}
                          className={`inline-flex items-center gap-1 rounded-lg text-xs font-bold px-2 py-1 border cursor-pointer ${
                            offre.user_liked
                              ? 'border-[#FF5E00] bg-orange-50 text-[#FF5E00]'
                              : 'border-neutral-200 text-neutral-600'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${offre.user_liked ? 'fill-[#FF5E00]' : ''}`} />
                          <span className="font-mono tabular-nums">{offre.likes_count}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setOpenModalItem({ type: 'offre', data: offre })}
                          className="text-xs font-bold text-[#0A0A0B] hover:text-[#FF5E00] cursor-pointer"
                        >
                          Postuler & avis ({offre.comments_count || 0})
                        </button>
                      </div>

                      <a
                        href={getWhatsAppShareUrl(`Offre : ${offre.poste} chez ${offre.entreprise}`, offre.comment_postuler, 'offre', offre.id, offre.lien_source)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                      >
                        <Share2 className="w-3 h-3" />
                        WhatsApp
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

      </main>

      <footer className="bg-[#0A0A0B] text-neutral-400 border-t border-white/10 px-4 sm:px-6 py-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <ScoopLogoBadge size="sm" />
            <span>·</span>
            <span>Édition jeunesse Côte d’Ivoire · Actualisation continue 24/7</span>
          </div>

          <div className="flex items-center gap-5">
            <span>Connecté : {subscriber.displayName}</span>
            <button
              type="button"
              onClick={() => navigateAdmin(true)}
              className="inline-flex items-center gap-1.5 text-neutral-300 hover:text-[#FF5E00] font-semibold cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Espace Admin
            </button>
          </div>
        </div>
      </footer>

      {/* Modals & Full-Screen Story Viewer */}
      {activeStoryCategory && (
        <StoryViewer
          category={activeStoryCategory}
          slides={storySlides}
          subscriberToken={subscriberToken}
          onClose={() => setActiveStoryCategory(null)}
        />
      )}

      {openModalItem && (
        <ArticleModal
          item={openModalItem}
          subscriberToken={subscriberToken}
          onClose={() => setOpenModalItem(null)}
          onToggleLike={(t, id) => void handleToggleLike(t, id)}
        />
      )}

      {showSubmitModal && (
        <SubmitModal subscriberToken={subscriberToken} onClose={() => setShowSubmitModal(false)} />
      )}
    </div>
  );
}
