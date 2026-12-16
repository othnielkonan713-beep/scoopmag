import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Briefcase,
  Check,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Flame,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { Article, ChiffreDuJour, OffreEmploi } from '../types';
import { ScoopLogoBadge } from './ScoopLogo';

interface AdminPageProps {
  onExitAdmin: () => void;
}

interface AdminOverview {
  articles: Article[];
  offres: OffreEmploi[];
  debats: Array<{
    id: number;
    question: string;
    choix_a: string;
    choix_b: string;
    statut: string;
    is_auto: number;
    date_jour: string;
    votes_a: number;
    votes_b: number;
  }>;
  commentaires: Array<{
    id: number;
    cible_type: string;
    cible_id: number;
    auteur_affiche: string;
    contenu: string;
    statut: string;
    signalements_count: number;
    created_at: string;
  }>;
  inscrits: Array<{
    id: number;
    nom: string;
    prenom: string;
    email: string;
    whatsapp: string;
    date_inscription: string;
  }>;
  sources: Array<{
    id: number;
    nom: string;
    url: string;
    categorie_defaut: string;
    actif: number;
    last_fetch: string;
  }>;
  bannedWords: Array<{ id: number; mot: string }>;
  logs: Array<{
    id: number;
    type: string;
    status: string;
    items_added: number;
    message: string;
    created_at: string;
  }>;
  settings: {
    auto_publish_enabled: boolean;
    chiffre_du_jour: ChiffreDuJour;
    last_daily_run_abidjan: string;
  };
}

export function AdminPage({ onExitAdmin }: AdminPageProps) {
  const [authMode, setAuthMode] = useState<'loading' | 'needs_setup' | 'env' | 'claimed'>('loading');
  const [adminToken, setAdminToken] = useState<string>('');
  const [adminUser, setAdminUser] = useState<string>('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<'articles' | 'offres' | 'debats' | 'inscrits' | 'automation' | 'autonomie'>('articles');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [runningAuto, setRunningAuto] = useState(false);
  const [filterStatut, setFilterStatut] = useState<'tous' | 'en_attente' | 'publie' | 'masque'>('tous');

  // New Article Form
  const [newArt, setNewArt] = useState({
    titre: '',
    breve: '',
    categorie: 'Actualités',
    photo: '',
    video_url: '',
    date_limite: '',
    lien_source: '',
    nom_source: 'Scoop Mag',
    is_urgent: false,
    is_featured: false,
  });
  const [uploadingImg, setUploadingImg] = useState(false);

  // New Job Offer Form
  const [newOffre, setNewOffre] = useState({
    poste: '',
    entreprise: '',
    lieu: 'Abidjan',
    date_limite: '',
    comment_postuler: '',
    lien_source: '',
    nom_source: 'Agence Emploi Jeunes',
    is_urgent: false,
  });

  // New Debate & Chiffre du jour
  const [newDebat, setNewDebat] = useState({ question: '', choix_a: '', choix_b: '' });
  const [chiffreEdit, setChiffreEdit] = useState<ChiffreDuJour>({
    valeur: '',
    label: '',
    explication: '',
    source: '',
    auteur: '',
    photo: '',
  });
  const [newBannedWord, setNewBannedWord] = useState('');
  const [newSource, setNewSource] = useState({ nom: '', url: '', categorie_defaut: 'Actualités' });

  const loadStatus = useCallback(async () => {
    const res = await fetch('/api/admin/status');
    const data = await res.json();
    setAuthMode(data.mode);
  }, []);

  const loadOverview = useCallback(async (token: string) => {
    const res = await fetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      setAdminToken('');
      return;
    }
    const data = (await res.json()) as AdminOverview;
    setOverview(data);
    if (data.settings?.chiffre_du_jour) {
      setChiffreEdit(data.settings.chiffre_du_jour);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const endpoint = authMode === 'needs_setup' ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Connexion refusée.');
        return;
      }
      setAdminToken(data.token);
      setAdminUser(data.username);
      setPassword('');
      await loadOverview(data.token);
    } catch {
      setAuthError('Erreur de connexion au serveur.');
    } finally {
      setAuthLoading(false);
    }
  };

  const adminFetch = async (url: string, options: RequestInit = {}) => {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        ...(options.headers || {}),
      },
    });
    return res;
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: fd,
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setNewArt((prev) => ({ ...prev, photo: data.url }));
        setStatusMsg('Photo téléversée avec succès.');
      } else {
        setStatusMsg(data.error || 'Erreur upload.');
      }
    } finally {
      setUploadingImg(false);
    }
  };

  const handleCreateArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/articles', {
      method: 'POST',
      body: JSON.stringify({ ...newArt, statut: 'publie' }),
    });
    if (res.ok) {
      setStatusMsg('Publication ajoutée et mise en ligne.');
      setNewArt({
        titre: '',
        breve: '',
        categorie: 'Actualités',
        photo: '',
        video_url: '',
        date_limite: '',
        lien_source: '',
        nom_source: 'Scoop Mag',
        is_urgent: false,
        is_featured: false,
      });
      await loadOverview(adminToken);
    }
  };

  const handleCreateOffre = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/offres', {
      method: 'POST',
      body: JSON.stringify({ ...newOffre, statut: 'publie' }),
    });
    if (res.ok) {
      setStatusMsg('Offre d’emploi publiée.');
      setNewOffre({
        poste: '',
        entreprise: '',
        lieu: 'Abidjan',
        date_limite: '',
        comment_postuler: '',
        lien_source: '',
        nom_source: 'Agence Emploi Jeunes',
        is_urgent: false,
      });
      await loadOverview(adminToken);
    }
  };

  const handleExportExcel = async () => {
    const res = await fetch('/api/admin/export-inscrits', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inscrits-scoop-mag.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBackup = async () => {
    const res = await fetch('/api/admin/backup', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scoop-mag-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await adminFetch('/api/admin/restore', {
      method: 'POST',
      body: text,
    });
    const data = await res.json();
    setStatusMsg(data.message || data.error);
    await loadOverview(adminToken);
  };

  if (!adminToken) {
    return (
      <div className="min-h-screen bg-[#0A0A0B] text-white flex flex-col">
        <header className="px-5 h-14 border-b border-white/10 flex items-center justify-between max-w-5xl w-full mx-auto">
          <ScoopLogoBadge size="sm" />
          <button
            type="button"
            onClick={onExitAdmin}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Retour au site
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#141417] border border-white/10 rounded-2xl p-6 sm:p-8 shadow-2xl">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FF5E00] mb-2">
              <Lock className="w-3.5 h-3.5" />
              {authMode === 'needs_setup' ? 'Configuration initiale sécurisée' : 'Espace réservé'}
            </div>

            <h1 className="font-display text-2xl font-extrabold text-white">
              {authMode === 'needs_setup' ? 'Créer votre accès administrateur' : 'Connexion Administrateur'}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
              {authMode === 'needs_setup'
                ? 'Définissez votre identifiant et mot de passe unique pour verrouiller l’espace /admin.'
                : 'Entrez vos identifiants pour gérer Scoop Mag, valider les actualités et exporter vos inscrits.'}
            </p>

            <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">Identifiant</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ex: othniel"
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#FF5E00] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">Mot de passe</label>
                <input
                  type="password"
                  required
                  minLength={authMode === 'needs_setup' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authMode === 'needs_setup' ? 'Minimum 8 caractères' : '••••••••'}
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#FF5E00] focus:outline-none"
                />
              </div>

              {authError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300 font-medium">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading || authMode === 'loading'}
                className="w-full rounded-xl bg-[#FF5E00] px-4 py-3 text-sm font-bold text-white hover:bg-[#e05200] transition-colors cursor-pointer"
              >
                {authLoading
                  ? 'Vérification...'
                  : authMode === 'needs_setup'
                  ? 'Verrouiller et accéder'
                  : 'Se connecter'}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  const pendingCount =
    (overview?.articles.filter((a) => a.statut === 'en_attente').length || 0) +
    (overview?.offres.filter((o) => o.statut === 'en_attente').length || 0) +
    (overview?.debats.filter((d) => d.statut === 'en_attente').length || 0) +
    (overview?.commentaires.filter((c) => c.statut === 'en_attente' || c.statut === 'masque_signalement').length || 0);

  const filteredArticles = (overview?.articles || []).filter(
    (a) => filterStatut === 'tous' || a.statut === filterStatut
  );

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#0A0A0B]">
      <header className="bg-[#0A0A0B] text-white border-b border-white/10 px-4 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onExitAdmin}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Voir le site
          </button>
          <ScoopLogoBadge size="sm" />
          <span className="font-display text-sm font-bold text-neutral-300">Studio Admin</span>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <span className="text-zinc-400">Connecté : {adminUser}</span>
          <button
            type="button"
            onClick={() => {
              setAdminToken('');
              setOverview(null);
            }}
            className="inline-flex items-center gap-1.5 border border-zinc-700 px-3 py-1.5 font-semibold hover:bg-zinc-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Déconnexion
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* KPI Bar */}
        {overview && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-zinc-200 p-4">
              <p className="text-xs font-semibold text-zinc-500">En attente de validation</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-orange-600 tabular-nums">{pendingCount}</p>
            </div>
            <div className="bg-white border border-zinc-200 p-4">
              <p className="text-xs font-semibold text-zinc-500">Articles Jeunesse</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-zinc-950 tabular-nums">
                {overview.articles.length}
              </p>
            </div>
            <div className="bg-white border border-zinc-200 p-4">
              <p className="text-xs font-semibold text-zinc-500">Offres d’emploi</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-zinc-950 tabular-nums">
                {overview.offres.length}
              </p>
            </div>
            <div className="bg-white border border-zinc-200 p-4">
              <p className="text-xs font-semibold text-zinc-500">Inscrits WhatsApp/Mail</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-emerald-700 tabular-nums">
                {overview.inscrits.length}
              </p>
            </div>
          </div>
        )}

        {statusMsg && (
          <div className="bg-emerald-50 border border-emerald-300 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-center justify-between">
            <span>{statusMsg}</span>
            <button type="button" onClick={() => setStatusMsg('')} className="underline cursor-pointer">
              Fermer
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3">
          {[
            { id: 'articles', label: 'Articles Jeunesse' },
            { id: 'offres', label: 'Offres d’emploi' },
            { id: 'debats', label: 'Débats, Chiffre & Commentaires' },
            { id: 'inscrits', label: 'Inscrits & Excel' },
            { id: 'automation', label: 'Veille Minute & Sources' },
            { id: 'autonomie', label: 'Sauvegarde & Autonomie' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-zinc-950 text-white'
                  : 'bg-white border border-zinc-200 text-zinc-700 hover:border-zinc-950'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: ARTICLES */}
        {tab === 'articles' && overview && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleCreateArticle} className="lg:col-span-4 bg-white border border-zinc-200 p-5 space-y-3">
              <h2 className="font-display text-lg font-extrabold flex items-center gap-2">
                <Plus className="w-4 h-4 text-orange-600" />
                Ajouter à la main
              </h2>
              <input
                type="text"
                required
                placeholder="Titre de l'actualité *"
                value={newArt.titre}
                onChange={(e) => setNewArt({ ...newArt, titre: e.target.value })}
                className="w-full border border-zinc-300 px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                required
                placeholder="Brève (2-3 phrases) *"
                value={newArt.breve}
                onChange={(e) => setNewArt({ ...newArt, breve: e.target.value })}
                className="w-full border border-zinc-300 px-3 py-2 text-sm"
              />
              <select
                value={newArt.categorie}
                onChange={(e) =>
                  setNewArt({
                    ...newArt,
                    categorie: e.target.value,
                  })
                }
                className="w-full border border-zinc-300 px-3 py-2 text-sm bg-white"
              >
                <option value="Actualités">Actualités</option>
                <option value="Recrutements">Recrutements</option>
                <option value="Bourses et formations">Bourses et formations</option>
                <option value="Événements">Événements</option>
                <option value="Culture et sport">Culture et sport</option>
                <option value="Vie associative">Vie associative</option>
              </select>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-zinc-700">Photo (URL ou téléversement)</label>
                <input
                  type="text"
                  placeholder="https://... ou /uploads/..."
                  value={newArt.photo}
                  onChange={(e) => setNewArt({ ...newArt, photo: e.target.value })}
                  className="w-full border border-zinc-300 px-3 py-2 text-xs"
                />
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 cursor-pointer hover:underline">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingImg ? 'Envoi...' : 'Importer une photo depuis mon appareil'}
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                </label>
              </div>

              <input
                type="url"
                placeholder="Lien vidéo YouTube / TikTok / Facebook (optionnel)"
                value={newArt.video_url}
                onChange={(e) => setNewArt({ ...newArt, video_url: e.target.value })}
                className="w-full border border-zinc-300 px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Nom source (ex: AIP)"
                  value={newArt.nom_source}
                  onChange={(e) => setNewArt({ ...newArt, nom_source: e.target.value })}
                  className="w-full border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  type="date"
                  value={newArt.date_limite}
                  onChange={(e) => setNewArt({ ...newArt, date_limite: e.target.value })}
                  className="w-full border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <input
                type="url"
                placeholder="Lien source d’origine (https://...)"
                value={newArt.lien_source}
                onChange={(e) => setNewArt({ ...newArt, lien_source: e.target.value })}
                className="w-full border border-zinc-300 px-3 py-2 text-xs"
              />

              <div className="flex items-center gap-4 text-xs font-semibold">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newArt.is_urgent}
                    onChange={(e) => setNewArt({ ...newArt, is_urgent: e.target.checked })}
                    className="accent-orange-600"
                  />
                  Étiquette « Urgent »
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newArt.is_featured}
                    onChange={(e) => setNewArt({ ...newArt, is_featured: e.target.checked })}
                    className="accent-orange-600"
                  />
                  À la une
                </label>
              </div>

              <button
                type="submit"
                className="w-full bg-orange-600 py-2.5 text-sm font-bold text-white hover:bg-orange-700 cursor-pointer"
              >
                Publier maintenant
              </button>
            </form>

            <div className="lg:col-span-8 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {(['tous', 'en_attente', 'publie', 'masque'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setFilterStatut(s)}
                    className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                      filterStatut === s ? 'bg-orange-600 text-white border-orange-600' : 'bg-white border-zinc-200'
                    }`}
                  >
                    {s === 'tous'
                      ? 'Tout voir'
                      : s === 'en_attente'
                      ? 'En attente'
                      : s === 'publie'
                      ? 'Publiés'
                      : 'Masqués'}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {filteredArticles.map((art) => (
                  <div key={art.id} className="bg-white border border-zinc-200 p-4 flex flex-col sm:flex-row justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-orange-600">{art.categorie}</span>
                        <span>·</span>
                        <span className="text-zinc-500">{art.nom_source}</span>
                        <span>·</span>
                        <span
                          className={`font-bold ${
                            art.statut === 'publie'
                              ? 'text-emerald-700'
                              : art.statut === 'en_attente'
                              ? 'text-amber-600'
                              : 'text-zinc-500'
                          }`}
                        >
                          {art.statut}
                        </span>
                      </div>
                      <h3 className="font-display font-bold text-base text-zinc-950">{art.titre}</h3>
                      <p className="text-xs text-zinc-600 line-clamp-2">{art.breve}</p>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0">
                      {art.statut !== 'publie' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await adminFetch(`/api/admin/articles/${art.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ statut: 'publie' }),
                            });
                            await loadOverview(adminToken);
                          }}
                          title="Valider et publier"
                          className="p-2 bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await adminFetch(`/api/admin/articles/${art.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ is_urgent: !art.is_urgent }),
                          });
                          await loadOverview(adminToken);
                        }}
                        title="Basculer Urgent"
                        className={`p-2 border cursor-pointer ${
                          art.is_urgent ? 'bg-orange-600 text-white border-orange-600' : 'border-zinc-200 text-zinc-600'
                        }`}
                      >
                        <Flame className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminFetch(`/api/admin/articles/${art.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ statut: art.statut === 'masque' ? 'publie' : 'masque' }),
                          });
                          await loadOverview(adminToken);
                        }}
                        title={art.statut === 'masque' ? 'Réafficher' : 'Masquer'}
                        className="p-2 border border-zinc-200 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                      >
                        {art.statut === 'masque' ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminFetch(`/api/admin/articles/${art.id}`, { method: 'DELETE' });
                          await loadOverview(adminToken);
                        }}
                        title="Supprimer"
                        className="p-2 border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: OFFRES D'EMPLOI */}
        {tab === 'offres' && overview && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleCreateOffre} className="lg:col-span-4 bg-white border border-zinc-200 p-5 space-y-3">
              <h2 className="font-display text-lg font-extrabold flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-emerald-600" />
                Nouvelle offre d’emploi
              </h2>
              <input
                type="text"
                required
                placeholder="Intitulé du poste *"
                value={newOffre.poste}
                onChange={(e) => setNewOffre({ ...newOffre, poste: e.target.value })}
                className="w-full border border-zinc-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Entreprise / Organisme *"
                value={newOffre.entreprise}
                onChange={(e) => setNewOffre({ ...newOffre, entreprise: e.target.value })}
                className="w-full border border-zinc-300 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Lieu"
                  value={newOffre.lieu}
                  onChange={(e) => setNewOffre({ ...newOffre, lieu: e.target.value })}
                  className="w-full border border-zinc-300 px-3 py-2 text-sm"
                />
                <input
                  type="date"
                  value={newOffre.date_limite}
                  onChange={(e) => setNewOffre({ ...newOffre, date_limite: e.target.value })}
                  className="w-full border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <textarea
                rows={3}
                required
                placeholder="Comment postuler *"
                value={newOffre.comment_postuler}
                onChange={(e) => setNewOffre({ ...newOffre, comment_postuler: e.target.value })}
                className="w-full border border-zinc-300 px-3 py-2 text-sm"
              />
              <input
                type="url"
                placeholder="Lien vers l’offre d’origine"
                value={newOffre.lien_source}
                onChange={(e) => setNewOffre({ ...newOffre, lien_source: e.target.value })}
                className="w-full border border-zinc-300 px-3 py-2 text-xs"
              />
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={newOffre.is_urgent}
                  onChange={(e) => setNewOffre({ ...newOffre, is_urgent: e.target.checked })}
                  className="accent-orange-600"
                />
                Marquer « Urgent »
              </label>
              <button
                type="submit"
                className="w-full bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Publier l’offre
              </button>
            </form>

            <div className="lg:col-span-8 space-y-3">
              {overview.offres.map((o) => (
                <div key={o.id} className="bg-white border border-zinc-200 p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-zinc-500 flex items-center gap-2">
                      <span className="font-bold text-zinc-950">{o.entreprise}</span>
                      <span>·</span>
                      <span>{o.lieu}</span>
                      <span>·</span>
                      <span className={o.statut === 'publie' ? 'text-emerald-700 font-bold' : 'text-amber-600 font-bold'}>
                        {o.statut}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-base">{o.poste}</h3>
                    <p className="text-xs text-zinc-600 mt-1">Date limite : {o.date_limite || 'Non précisée'}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {o.statut !== 'publie' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await adminFetch(`/api/admin/offres/${o.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ statut: 'publie' }),
                          });
                          await loadOverview(adminToken);
                        }}
                        className="p-2 bg-emerald-600 text-white cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await adminFetch(`/api/admin/offres/${o.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ statut: o.statut === 'masque' ? 'publie' : 'masque' }),
                        });
                        await loadOverview(adminToken);
                      }}
                      className="p-2 border border-zinc-200 cursor-pointer"
                    >
                      {o.statut === 'masque' ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminFetch(`/api/admin/offres/${o.id}`, { method: 'DELETE' });
                        await loadOverview(adminToken);
                      }}
                      className="p-2 border border-red-200 text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: DEBATS, CHIFFRE DU JOUR & COMMENTAIRES */}
        {tab === 'debats' && overview && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Chiffre du jour */}
              <div className="bg-white border border-zinc-200 p-5 space-y-3">
                <h2 className="font-display text-lg font-extrabold">Modifier le « Chiffre / Scoop du jour »</h2>
                <input
                  type="text"
                  placeholder="Grand chiffre ou citation"
                  value={chiffreEdit.valeur}
                  onChange={(e) => setChiffreEdit({ ...chiffreEdit, valeur: e.target.value })}
                  className="w-full border border-zinc-300 px-3 py-2 text-sm font-bold"
                />
                <input
                  type="text"
                  placeholder="Titre / Contexte"
                  value={chiffreEdit.label}
                  onChange={(e) => setChiffreEdit({ ...chiffreEdit, label: e.target.value })}
                  className="w-full border border-zinc-300 px-3 py-2 text-sm"
                />
                <textarea
                  rows={2}
                  placeholder="Explication sérieuse mais avec une touche d’humour"
                  value={chiffreEdit.explication}
                  onChange={(e) => setChiffreEdit({ ...chiffreEdit, explication: e.target.value })}
                  className="w-full border border-zinc-300 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Source"
                    value={chiffreEdit.source}
                    onChange={(e) => setChiffreEdit({ ...chiffreEdit, source: e.target.value })}
                    className="w-full border border-zinc-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Auteur / Personnalité"
                    value={chiffreEdit.auteur || ''}
                    onChange={(e) => setChiffreEdit({ ...chiffreEdit, auteur: e.target.value })}
                    className="w-full border border-zinc-300 px-3 py-2 text-xs"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Photo optionnelle (URL https://... ou /uploads/...)"
                  value={chiffreEdit.photo || ''}
                  onChange={(e) => setChiffreEdit({ ...chiffreEdit, photo: e.target.value })}
                  className="w-full border border-zinc-300 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await adminFetch('/api/admin/settings', {
                      method: 'PUT',
                      body: JSON.stringify({ chiffre_du_jour: chiffreEdit }),
                    });
                    setStatusMsg('Chiffre du jour mis à jour !');
                    await loadOverview(adminToken);
                  }}
                  className="bg-zinc-950 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
                >
                  Enregistrer le Scoop du jour
                </button>
              </div>

              {/* Créer / Générer un Débat */}
              <div className="bg-white border border-zinc-200 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-extrabold">Le Débat du jour</h2>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await adminFetch('/api/admin/debats/generate', { method: 'POST' });
                      if (res.ok) {
                        setStatusMsg('Proposition de débat générée (en attente de votre validation ci-dessous).');
                        await loadOverview(adminToken);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 border border-orange-600 px-3 py-1.5 text-xs font-bold text-orange-600 hover:bg-orange-50 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Proposer via IA
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Question du débat"
                  value={newDebat.question}
                  onChange={(e) => setNewDebat({ ...newDebat, question: e.target.value })}
                  className="w-full border border-zinc-300 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Choix A"
                    value={newDebat.choix_a}
                    onChange={(e) => setNewDebat({ ...newDebat, choix_a: e.target.value })}
                    className="w-full border border-zinc-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Choix B"
                    value={newDebat.choix_b}
                    onChange={(e) => setNewDebat({ ...newDebat, choix_b: e.target.value })}
                    className="w-full border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await adminFetch('/api/admin/debats', {
                      method: 'POST',
                      body: JSON.stringify({ ...newDebat, statut: 'publie' }),
                    });
                    if (res.ok) {
                      setNewDebat({ question: '', choix_a: '', choix_b: '' });
                      setStatusMsg('Nouveau débat publié à la une !');
                      await loadOverview(adminToken);
                    }
                  }}
                  className="bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 cursor-pointer"
                >
                  Publier ce débat maintenant
                </button>

                <div className="pt-3 border-t border-zinc-200 space-y-2 max-h-48 overflow-y-auto">
                  {overview.debats.map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2 text-xs border border-zinc-200 p-2.5">
                      <div>
                        <span className="font-bold">{d.question}</span>
                        <span className="ml-2 text-zinc-500">({d.statut})</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {d.statut !== 'publie' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminFetch(`/api/admin/debats/${d.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ statut: 'publie' }),
                              });
                              await loadOverview(adminToken);
                            }}
                            className="bg-emerald-600 px-2 py-1 text-white font-bold cursor-pointer"
                          >
                            Valider
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await adminFetch(`/api/admin/debats/${d.id}`, { method: 'DELETE' });
                            await loadOverview(adminToken);
                          }}
                          className="text-red-600 p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Modération commentaires + Mots interdits */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 bg-white border border-zinc-200 p-5 space-y-3">
                <h2 className="font-display text-lg font-extrabold flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-orange-600" />
                  Modération des commentaires ({overview.commentaires.length})
                </h2>
                <div className="space-y-2.5 max-h-96 overflow-y-auto">
                  {overview.commentaires.map((c) => (
                    <div key={c.id} className="border border-zinc-200 p-3 flex items-start justify-between gap-3">
                      <div className="space-y-1 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-zinc-950">{c.auteur_affiche}</span>
                          <span className="text-zinc-500">({c.cible_type})</span>
                          <span
                            className={`font-bold ${
                              c.statut === 'publie'
                                ? 'text-emerald-700'
                                : c.statut === 'masque_signalement'
                                ? 'text-red-600'
                                : 'text-amber-600'
                            }`}
                          >
                            {c.statut} · {c.signalements_count} signalement(s)
                          </span>
                        </div>
                        <p className="text-sm text-zinc-800">{c.contenu}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {c.statut !== 'publie' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminFetch(`/api/admin/commentaires/${c.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ statut: 'publie' }),
                              });
                              await loadOverview(adminToken);
                            }}
                            className="bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                          >
                            Valider
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await adminFetch(`/api/admin/commentaires/${c.id}`, { method: 'DELETE' });
                            await loadOverview(adminToken);
                          }}
                          className="border border-red-200 p-1.5 text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-4 bg-white border border-zinc-200 p-5 space-y-3">
                <h2 className="font-display text-lg font-extrabold">Mots interdits (Filtre auto)</h2>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Ajouter un mot..."
                    value={newBannedWord}
                    onChange={(e) => setNewBannedWord(e.target.value)}
                    className="flex-1 border border-zinc-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newBannedWord.trim()) return;
                      await adminFetch('/api/admin/banned-words', {
                        method: 'POST',
                        body: JSON.stringify({ mot: newBannedWord }),
                      });
                      setNewBannedWord('');
                      await loadOverview(adminToken);
                    }}
                    className="bg-zinc-950 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    Ajouter
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-60 overflow-y-auto pt-2">
                  {overview.bannedWords.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={async () => {
                        await adminFetch(`/api/admin/banned-words/${w.id}`, { method: 'DELETE' });
                        await loadOverview(adminToken);
                      }}
                      className="inline-flex items-center gap-1 border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs hover:border-red-500 hover:text-red-600 cursor-pointer"
                    >
                      {w.mot} ×
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: INSCRITS & EXCEL */}
        {tab === 'inscrits' && overview && (
          <div className="bg-white border border-zinc-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-extrabold">Liste des inscrits ({overview.inscrits.length})</h2>
                <p className="text-xs text-zinc-500">
                  Contacts enregistrés avec consentement e-mail & WhatsApp.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-2 bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Exporter en fichier Excel (.xlsx)
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500 uppercase">
                    <th className="py-2.5 px-3">Nom</th>
                    <th className="py-2.5 px-3">Prénom</th>
                    <th className="py-2.5 px-3">E-mail</th>
                    <th className="py-2.5 px-3">WhatsApp</th>
                    <th className="py-2.5 px-3">Inscription</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {overview.inscrits.map((ins) => (
                    <tr key={ins.id} className="hover:bg-zinc-50">
                      <td className="py-2.5 px-3 font-semibold">{ins.nom}</td>
                      <td className="py-2.5 px-3">{ins.prenom}</td>
                      <td className="py-2.5 px-3 font-mono">{ins.email}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{ins.whatsapp}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-zinc-500">
                        {new Date(ins.date_inscription).toLocaleDateString('fr-FR')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: AUTOMATISATION 7H ABIDJAN & SOURCES */}
        {tab === 'automation' && overview && (
          <div className="space-y-6">
            <div className="bg-white border border-zinc-200 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-lg font-extrabold flex items-center gap-2">
                  <Bot className="w-5 h-5 text-orange-600" />
                  Collecte continue chaque minute (24/7) + Bilan 07h00 (Heure d’Abidjan)
                </h2>
                <p className="text-xs text-zinc-600">
                  Dernière exécution enregistrée :{' '}
                  <strong className="font-mono">{overview.settings.last_daily_run_abidjan || 'En attente'}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 border border-zinc-200 px-3 py-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overview.settings.auto_publish_enabled}
                    onChange={async (e) => {
                      await adminFetch('/api/admin/settings', {
                        method: 'PUT',
                        body: JSON.stringify({ auto_publish_enabled: e.target.checked }),
                      });
                      await loadOverview(adminToken);
                    }}
                    className="accent-orange-600"
                  />
                  Publication directe sans validation manuelle
                </label>

                <button
                  type="button"
                  disabled={runningAuto}
                  onClick={async () => {
                    setRunningAuto(true);
                    try {
                      const res = await adminFetch('/api/admin/run-automation', { method: 'POST' });
                      const data = await res.json();
                      setStatusMsg(data.message);
                      await loadOverview(adminToken);
                    } finally {
                      setRunningAuto(false);
                    }
                  }}
                  className="inline-flex items-center gap-2 bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${runningAuto ? 'animate-spin' : ''}`} />
                  {runningAuto ? 'Collecte en cours...' : 'Lancer la veille maintenant'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-zinc-200 p-5 space-y-4">
                <h3 className="font-display font-bold text-base">Sources RSS & Médias Ivoiriens surveillés</h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    placeholder="Nom (ex: Ministère Jeunesse)"
                    value={newSource.nom}
                    onChange={(e) => setNewSource({ ...newSource, nom: e.target.value })}
                    className="border border-zinc-300 px-3 py-1.5 text-xs flex-1"
                  />
                  <input
                    type="url"
                    placeholder="URL RSS / page"
                    value={newSource.url}
                    onChange={(e) => setNewSource({ ...newSource, url: e.target.value })}
                    className="border border-zinc-300 px-3 py-1.5 text-xs flex-1"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await adminFetch('/api/admin/sources', {
                        method: 'POST',
                        body: JSON.stringify(newSource),
                      });
                      setNewSource({ nom: '', url: '', categorie_defaut: 'Actualités' });
                      await loadOverview(adminToken);
                    }}
                    className="bg-zinc-950 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    Ajouter
                  </button>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {overview.sources.map((s) => (
                    <div key={s.id} className="border border-zinc-200 p-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="truncate">
                        <p className="font-bold text-zinc-950">{s.nom}</p>
                        <p className="text-zinc-500 truncate">{s.url}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="checkbox"
                          checked={Boolean(s.actif)}
                          onChange={async (e) => {
                            await adminFetch(`/api/admin/sources/${s.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ actif: e.target.checked }),
                            });
                            await loadOverview(adminToken);
                          }}
                          className="accent-emerald-600 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await adminFetch(`/api/admin/sources/${s.id}`, { method: 'DELETE' });
                            await loadOverview(adminToken);
                          }}
                          className="text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-zinc-200 p-5 space-y-3">
                <h3 className="font-display font-bold text-base">Journal des collectes automatiques</h3>
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {overview.logs.map((l) => (
                    <div key={l.id} className="border border-zinc-200 p-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between font-mono text-[11px] text-zinc-500">
                        <span>{l.type}</span>
                        <span>{new Date(l.created_at).toLocaleString('fr-FR')}</span>
                      </div>
                      <p className="text-zinc-800 font-medium">{l.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: SAUVEGARDE & AUTONOMIE */}
        {tab === 'autonomie' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-zinc-200 p-6 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
                <Database className="w-4 h-4" />
                Sécurité & Sauvegarde de la Base de Données
              </div>
              <h2 className="font-display text-xl font-extrabold">Exporter ou restaurer toute la base</h2>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Téléchargez une archive JSON complète (articles, offres, inscrits, débats, commentaires, sources RSS) pour la déposer sur votre Google Drive personnel ou votre ordinateur, et restaurez-la en un clic à tout moment.
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-2 bg-zinc-950 px-4 py-2.5 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Télécharger la sauvegarde complète (.json)
                </button>

                <label className="inline-flex items-center gap-2 border border-zinc-300 bg-zinc-50 px-4 py-2.5 text-xs font-bold text-zinc-900 hover:border-zinc-950 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Restaurer une sauvegarde (.json)
                  <input type="file" accept="application/json,.json" onChange={handleRestoreBackup} className="hidden" />
                </label>
              </div>
            </div>

            <div className="bg-zinc-950 text-white p-6 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-orange-400">
                <ShieldCheck className="w-4 h-4" />
                Autonomie du site & Guide de reprise
              </div>
              <h2 className="font-display text-xl font-extrabold">Votre site fonctionne de manière autonome 24h/24</h2>
              <ul className="space-y-2.5 text-xs leading-relaxed text-zinc-300">
                <li>
                  <strong className="text-white">1. Base de données autonome :</strong> Toutes vos tables (articles, offres, inscrits, débats, commentaires, réactions, votes, signalements) sont stockées localement dans{' '}
                  <code className="text-orange-300">data/scoopmag.db</code>.
                </li>
                <li>
                  <strong className="text-white">2. Tâche automatique 7h Abidjan :</strong> Le planificateur serveur s’exécute chaque jour à 07h00 (Africa/Abidjan) et effectue une veille toutes les 6 heures via vos flux RSS et la recherche vérifiée.
                </li>
                <li>
                  <strong className="text-white">3. Retrouver et améliorer ce projet :</strong> Conservez l’adresse de votre projet AI Studio et utilisez l’export JSON ci-contre + l’export Excel des inscrits pour garder une copie permanente de toutes vos données.
                </li>
                <li>
                  <strong className="text-white">4. Sécurité Admin :</strong> Vous pouvez aussi fixer <code className="text-orange-300">ADMIN_USERNAME</code> et <code className="text-orange-300">ADMIN_PASSWORD</code> dans <em>Settings &gt; Secrets</em> pour verrouiller définitivement vos identifiants.
                </li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
