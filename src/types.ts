export type Category =
  | 'Toutes'
  | 'Actualités'
  | 'Recrutements'
  | 'Bourses et formations'
  | 'Événements'
  | 'Culture et sport'
  | 'Vie associative';

export type TimeFilter = 'tout' | 'aujourdhui' | '7jours' | 'mois' | 'avenir';
export type SortMode = 'chaud' | 'recent' | 'populaire';

export interface VideoEmbed {
  provider: string;
  embedUrl: string;
}

export interface Article {
  id: number;
  titre: string;
  breve: string;
  photo: string;
  video_url: string;
  video_embed?: VideoEmbed | null;
  categorie: string;
  date_pub: string;
  date_limite: string;
  lien_source: string;
  nom_source: string;
  statut: string;
  is_urgent: number;
  is_featured: number;
  likes_count: number;
  comments_count?: number;
  user_liked?: boolean;
  created_at: string;
}

export interface OffreEmploi {
  id: number;
  poste: string;
  entreprise: string;
  lieu: string;
  date_limite: string;
  comment_postuler: string;
  lien_source: string;
  nom_source: string;
  photo: string;
  statut: string;
  is_urgent: number;
  likes_count: number;
  comments_count?: number;
  user_liked?: boolean;
  created_at: string;
}

export interface Debat {
  id: number;
  question: string;
  choix_a: string;
  choix_b: string;
  statut?: string;
  date_jour: string;
  votes_a: number;
  votes_b: number;
  total_votes: number;
  user_vote: 'A' | 'B' | null;
}

export interface Commentaire {
  id: number;
  cible_type: 'article' | 'offre' | 'debat' | 'story';
  cible_id: number;
  auteur_affiche: string;
  contenu: string;
  created_at: string;
  signalements_count: number;
  count_fire: number;
  count_clap: number;
  count_laugh: number;
  count_angry: number;
  total_reactions: number;
  user_reaction: '🔥' | '👏' | '😂' | '😡' | null;
  user_reported: boolean;
}

export interface ChiffreDuJour {
  valeur: string;
  label: string;
  explication: string;
  source: string;
  auteur?: string;
  photo?: string;
}

export interface Subscriber {
  id: number;
  prenom: string;
  displayName: string;
}

export function isNew24h(dateStr: string): boolean {
  const t = new Date(dateStr).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t <= 24 * 3600 * 1000 && Date.now() - t >= -3600 * 1000;
}

export function formatRelativeDate(dateStr: string): string {
  const t = new Date(dateStr).getTime();
  if (Number.isNaN(t)) return dateStr;
  const diffMin = Math.floor((Date.now() - t) / 60000);
  if (diffMin < 1) return 'À l’instant';
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Il y a ${diffH} h`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 7) return `Il y a ${diffD} j`;
  return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function getCountdownInfo(dateLimite: string): {
  label: string;
  status: 'none' | 'normal' | 'last_stretch' | 'expired';
} {
  if (!dateLimite) return { label: '', status: 'none' };
  const target = new Date(`${dateLimite}T23:59:59`);
  if (Number.isNaN(target.getTime())) return { label: '', status: 'none' };
  const now = new Date();
  const diffDays = Math.ceil((target.getTime() - now.getTime()) / 86400000);
  if (diffDays < 0) {
    return { label: 'Terminé', status: 'expired' };
  }
  if (diffDays <= 3) {
    return {
      label: diffDays === 0 ? 'Dernier jour' : `Plus que ${diffDays} jour${diffDays > 1 ? 's' : ''}`,
      status: 'last_stretch',
    };
  }
  return {
    label: `Plus que ${diffDays} jours`,
    status: 'normal',
  };
}

export function getWhatsAppShareUrl(
  title: string,
  extraText?: string,
  itemType?: 'article' | 'offre',
  itemId?: number,
  sourceUrl?: string
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const directLink =
    itemType && itemId ? `${origin}/?${itemType}=${itemId}` : sourceUrl || origin;
  const text = extraText
    ? `${title} — ${extraText}\nLire l’info sur Scoop Mag : ${directLink}`
    : `${title}\nLire l’info sur Scoop Mag : ${directLink}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
