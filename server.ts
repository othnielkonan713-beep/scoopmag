import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import * as XLSX from 'xlsx';
import { generateDebateProposal, runAutomationCycle, startScheduler, syncDirectRssArticles } from './server/automation.ts';
import { db, getSetting, initDatabase, setSetting, UPLOADS_DIR } from './server/db.ts';
import {
  checkCommentModeration,
  extractSafeMediaUrl,
  formatDisplayAuthor,
  getOfficialVideoEmbed,
  hashPassword,
  sanitizePublicHttpUrl,
  signToken,
  verifyPassword,
  verifyToken,
} from './server/security.ts';

initDatabase();
startScheduler();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

app.get('/api/image-proxy', async (req: Request, res: Response) => {
  const rawUrl = String(req.query.url || '');
  const safeUrl = sanitizePublicHttpUrl(rawUrl);
  if (!safeUrl) {
    res.status(400).send('Invalid URL');
    return;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const parsedOrigin = new URL(safeUrl).origin;
    const upstream = await fetch(safeUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36',
        Referer: parsedOrigin + '/',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    });
    clearTimeout(timer);

    // Verify redirected destination is still safe public HTTP(S)
    if (!sanitizePublicHttpUrl(upstream.url)) {
      res.status(403).send('Blocked redirect');
      return;
    }

    const contentType = upstream.headers.get('content-type') || '';
    if (!upstream.ok || !contentType.toLowerCase().startsWith('image/')) {
      res.status(404).send('Image unavailable');
      return;
    }

    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength > 5 * 1024 * 1024) {
      res.status(413).send('Image too large');
      return;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(Buffer.from(arrayBuffer));
  } catch {
    res.status(502).send('Failed to fetch image');
  }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

interface AuthedRequest extends Request {
  subscriber?: {
    id: number;
    nom: string;
    prenom: string;
    displayName: string;
  };
  adminUser?: string;
}

function getSubscriberFromReq(req: Request): AuthedRequest['subscriber'] | undefined {
  const headerToken = req.header('X-Subscriber-Token');
  const cookieToken = req.cookies?.scoop_sub as string | undefined;
  const payload = verifyToken(headerToken || cookieToken, 'subscriber');
  if (!payload) return undefined;
  const subId = Number(payload.sub);
  if (!Number.isInteger(subId) || subId <= 0) return undefined;
  const row = db
    .prepare('SELECT id, nom, prenom FROM inscrits WHERE id = ?')
    .get(subId) as { id: number; nom: string; prenom: string } | undefined;
  if (!row) return undefined;
  return {
    id: row.id,
    nom: row.nom,
    prenom: row.prenom,
    displayName: formatDisplayAuthor(row.prenom, row.nom),
  };
}

function requireSubscriber(req: AuthedRequest, res: Response, next: NextFunction) {
  const sub = getSubscriberFromReq(req);
  if (!sub) {
    res.status(401).json({ error: 'Inscription requise pour accéder à cette action.' });
    return;
  }
  req.subscriber = sub;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.header('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const payload = verifyToken(token, 'admin');
  if (!payload) {
    res.status(401).json({ error: 'Accès administrateur non autorisé.' });
    return;
  }
  req.adminUser = payload.sub;
  next();
}

function getAdminAuthMode(): 'env' | 'claimed' | 'needs_setup' {
  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0) {
    return 'env';
  }
  const savedHash = getSetting('admin_password_hash');
  return savedHash ? 'claimed' : 'needs_setup';
}

// ==========================================
// SUBSCRIBER AUTH & REGISTRATION
// ==========================================

app.get('/api/me', (req: AuthedRequest, res: Response) => {
  const sub = getSubscriberFromReq(req);
  if (!sub) {
    res.json({ registered: false, subscriber: null });
    return;
  }
  res.json({
    registered: true,
    subscriber: {
      id: sub.id,
      displayName: sub.displayName,
      prenom: sub.prenom,
    },
  });
});

app.post('/api/register', (req: Request, res: Response) => {
  const { nom, prenom, email, whatsapp, consentement } = req.body || {};

  const cleanNom = typeof nom === 'string' ? nom.trim() : '';
  const cleanPrenom = typeof prenom === 'string' ? prenom.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanWhatsapp = typeof whatsapp === 'string' ? whatsapp.trim() : '';

  if (!cleanNom || !cleanPrenom || !cleanEmail || !cleanWhatsapp) {
    res.status(400).json({ error: 'Veuillez remplir tous les champs (nom, prénom, e-mail et WhatsApp).' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Adresse e-mail invalide.' });
    return;
  }
  if (cleanWhatsapp.replace(/\D/g, '').length < 8) {
    res.status(400).json({ error: 'Numéro WhatsApp invalide.' });
    return;
  }
  if (consentement !== true) {
    res.status(400).json({
      error: 'Vous devez accepter que Scoop Mag vous contacte par e-mail et WhatsApp pour accéder au site.',
    });
    return;
  }

  let subRow = db.prepare('SELECT id, nom, prenom FROM inscrits WHERE email = ?').get(cleanEmail) as
    | { id: number; nom: string; prenom: string }
    | undefined;

  if (subRow) {
    db.prepare('UPDATE inscrits SET nom = ?, prenom = ?, whatsapp = ?, consentement = 1 WHERE id = ?').run(
      cleanNom,
      cleanPrenom,
      cleanWhatsapp,
      subRow.id
    );
    subRow = { id: subRow.id, nom: cleanNom, prenom: cleanPrenom };
  } else {
    const result = db
      .prepare('INSERT INTO inscrits (nom, prenom, email, whatsapp, consentement) VALUES (?, ?, ?, ?, 1)')
      .run(cleanNom, cleanPrenom, cleanEmail, cleanWhatsapp);
    subRow = { id: Number(result.lastInsertRowid), nom: cleanNom, prenom: cleanPrenom };
  }

  const token = signToken('subscriber', String(subRow.id), 60 * 60 * 24 * 30);
  res.cookie('scoop_sub', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });

  res.json({
    ok: true,
    token,
    subscriber: {
      id: subRow.id,
      prenom: subRow.prenom,
      displayName: formatDisplayAuthor(subRow.prenom, subRow.nom),
    },
  });
});

app.post('/api/login-subscriber', (req: Request, res: Response) => {
  const cleanEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!cleanEmail) {
    res.status(400).json({ error: 'Entrez votre adresse e-mail.' });
    return;
  }
  const subRow = db.prepare('SELECT id, nom, prenom FROM inscrits WHERE email = ?').get(cleanEmail) as
    | { id: number; nom: string; prenom: string }
    | undefined;

  if (!subRow) {
    res.status(404).json({ error: 'Aucun compte trouvé avec cet e-mail. Inscrivez-vous ci-dessus.' });
    return;
  }

  const token = signToken('subscriber', String(subRow.id), 60 * 60 * 24 * 30);
  res.cookie('scoop_sub', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });

  res.json({
    ok: true,
    token,
    subscriber: {
      id: subRow.id,
      prenom: subRow.prenom,
      displayName: formatDisplayAuthor(subRow.prenom, subRow.nom),
    },
  });
});

// ==========================================
// PUBLIC / SUBSCRIBER FEED & INTERACTIONS
// ==========================================

app.get('/api/feed', requireSubscriber, (req: AuthedRequest, res: Response) => {
  const subId = req.subscriber!.id;

  const articles = db
    .prepare(
      `SELECT a.*,
        (SELECT COUNT(*) FROM commentaires c WHERE c.cible_type = 'article' AND c.cible_id = a.id AND c.statut = 'publie') AS comments_count,
        EXISTS(SELECT 1 FROM article_likes l WHERE l.cible_type = 'article' AND l.cible_id = a.id AND l.inscrit_id = ?) AS user_liked
       FROM articles a
       WHERE a.statut = 'publie' AND a.is_fake_news = 0 AND a.categorie != 'Fake News'
       ORDER BY a.is_featured DESC, a.is_urgent DESC, datetime(a.date_pub) DESC`
    )
    .all(subId) as Array<Record<string, unknown>>;

  const enrichedArticles = articles.map((a) => ({
    ...a,
    video_embed: getOfficialVideoEmbed(String(a.video_url || '')),
    user_liked: Boolean(a.user_liked),
  }));

  const offres = db
    .prepare(
      `SELECT o.*,
        (SELECT COUNT(*) FROM commentaires c WHERE c.cible_type = 'offre' AND c.cible_id = o.id AND c.statut = 'publie') AS comments_count,
        EXISTS(SELECT 1 FROM article_likes l WHERE l.cible_type = 'offre' AND l.cible_id = o.id AND l.inscrit_id = ?) AS user_liked
       FROM offres_emploi o
       WHERE o.statut = 'publie'
       ORDER BY o.is_urgent DESC, datetime(o.created_at) DESC`
    )
    .all(subId) as Array<Record<string, unknown>>;

  const enrichedOffres = offres.map((o) => ({
    ...o,
    user_liked: Boolean(o.user_liked),
  }));

  // Active Debate
  const activeDebat = db
    .prepare("SELECT * FROM debats WHERE statut = 'publie' ORDER BY date_jour DESC, id DESC LIMIT 1")
    .get() as
    | {
        id: number;
        question: string;
        choix_a: string;
        choix_b: string;
        date_jour: string;
      }
    | undefined;

  let debatPayload = null;
  if (activeDebat) {
    const votesA = (
      db.prepare("SELECT COUNT(*) as c FROM votes WHERE debat_id = ? AND choix = 'A'").get(activeDebat.id) as {
        c: number;
      }
    ).c;
    const votesB = (
      db.prepare("SELECT COUNT(*) as c FROM votes WHERE debat_id = ? AND choix = 'B'").get(activeDebat.id) as {
        c: number;
      }
    ).c;
    const userVote = db
      .prepare('SELECT choix FROM votes WHERE debat_id = ? AND inscrit_id = ?')
      .get(activeDebat.id, subId) as { choix: 'A' | 'B' } | undefined;

    debatPayload = {
      ...activeDebat,
      votes_a: votesA,
      votes_b: votesB,
      total_votes: votesA + votesB,
      user_vote: userVote ? userVote.choix : null,
    };
  }

  let chiffreDuJour: Record<string, unknown> | null = null;
  try {
    const raw = getSetting('chiffre_du_jour', '');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.valeur || parsed.label)) {
        chiffreDuJour = parsed;
      }
    }
  } catch {
    chiffreDuJour = null;
  }

  res.json({
    articles: enrichedArticles,
    offres: enrichedOffres,
    debat: debatPayload,
    chiffre_du_jour: chiffreDuJour,
  });
});

app.get('/api/comments', requireSubscriber, (req: AuthedRequest, res: Response) => {
  const cibleType = String(req.query.cible_type || '');
  const cibleId = Number(req.query.cible_id || 0);
  const subId = req.subscriber!.id;

  if (!['article', 'offre', 'debat', 'story'].includes(cibleType) || !Number.isInteger(cibleId) || cibleId <= 0) {
    res.status(400).json({ error: 'Paramètres de commentaires invalides.' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT c.id, c.cible_type, c.cible_id, c.auteur_affiche, c.contenu, c.created_at, c.signalements_count,
        (SELECT COUNT(*) FROM reactions r WHERE r.commentaire_id = c.id AND r.emoji = '🔥') AS count_fire,
        (SELECT COUNT(*) FROM reactions r WHERE r.commentaire_id = c.id AND r.emoji = '👏') AS count_clap,
        (SELECT COUNT(*) FROM reactions r WHERE r.commentaire_id = c.id AND r.emoji = '😂') AS count_laugh,
        (SELECT COUNT(*) FROM reactions r WHERE r.commentaire_id = c.id AND r.emoji = '😡') AS count_angry,
        (SELECT COUNT(*) FROM reactions r WHERE r.commentaire_id = c.id) AS total_reactions,
        (SELECT r.emoji FROM reactions r WHERE r.commentaire_id = c.id AND r.inscrit_id = ?) AS user_reaction,
        EXISTS(SELECT 1 FROM signalements s WHERE s.commentaire_id = c.id AND s.inscrit_id = ?) AS user_reported
       FROM commentaires c
       WHERE c.cible_type = ? AND c.cible_id = ? AND c.statut = 'publie'
       ORDER BY total_reactions DESC, datetime(c.created_at) DESC`
    )
    .all(subId, subId, cibleType, cibleId);

  res.json({ comments: rows });
});

app.post('/api/comments', requireSubscriber, (req: AuthedRequest, res: Response) => {
  const sub = req.subscriber!;
  const { cible_type, cible_id, contenu } = req.body || {};
  const cibleId = Number(cible_id);

  if (!['article', 'offre', 'debat', 'story'].includes(cible_type) || !Number.isInteger(cibleId) || cibleId <= 0) {
    res.status(400).json({ error: 'Cible de commentaire invalide.' });
    return;
  }

  if (cible_type === 'debat') {
    const voted = db
      .prepare('SELECT id FROM votes WHERE debat_id = ? AND inscrit_id = ?')
      .get(cibleId, sub.id);
    if (!voted) {
      res.status(403).json({ error: 'Vous devez d’abord voter au débat du jour avant de commenter.' });
      return;
    }
  }

  const bannedRows = db.prepare('SELECT mot FROM banned_words').all() as Array<{ mot: string }>;
  const modResult = checkCommentModeration(
    String(contenu || ''),
    bannedRows.map((b) => b.mot)
  );
  if (!modResult.ok) {
    res.status(400).json({ error: modResult.reason });
    return;
  }

  db.prepare(
    `INSERT INTO commentaires (cible_type, cible_id, inscrit_id, auteur_affiche, contenu, statut)
     VALUES (?, ?, ?, ?, ?, 'en_attente')`
  ).run(cible_type, cibleId, sub.id, sub.displayName, String(contenu).trim());

  res.json({
    ok: true,
    message: 'Merci ! Votre avis est en attente de validation par la rédaction Scoop Mag.',
  });
});

app.post('/api/reactions', requireSubscriber, (req: AuthedRequest, res: Response) => {
  const sub = req.subscriber!;
  const commentaireId = Number(req.body?.commentaire_id);
  const emoji = String(req.body?.emoji || '');

  if (!Number.isInteger(commentaireId) || !['🔥', '👏', '😂', '😡'].includes(emoji)) {
    res.status(400).json({ error: 'Réaction invalide.' });
    return;
  }

  const existing = db
    .prepare('SELECT id, emoji FROM reactions WHERE commentaire_id = ? AND inscrit_id = ?')
    .get(commentaireId, sub.id) as { id: number; emoji: string } | undefined;

  if (existing) {
    if (existing.emoji === emoji) {
      db.prepare('DELETE FROM reactions WHERE id = ?').run(existing.id);
    } else {
      db.prepare('UPDATE reactions SET emoji = ? WHERE id = ?').run(emoji, existing.id);
    }
  } else {
    db.prepare('INSERT INTO reactions (commentaire_id, inscrit_id, emoji) VALUES (?, ?, ?)').run(
      commentaireId,
      sub.id,
      emoji
    );
  }

  res.json({ ok: true });
});

app.post('/api/signalements', requireSubscriber, (req: AuthedRequest, res: Response) => {
  const sub = req.subscriber!;
  const commentaireId = Number(req.body?.commentaire_id);
  if (!Number.isInteger(commentaireId)) {
    res.status(400).json({ error: 'Identifiant invalide.' });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM signalements WHERE commentaire_id = ? AND inscrit_id = ?')
    .get(commentaireId, sub.id);
  if (existing) {
    res.status(400).json({ error: 'Vous avez déjà signalé ce commentaire.' });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare('INSERT INTO signalements (commentaire_id, inscrit_id) VALUES (?, ?)').run(commentaireId, sub.id);
    db.prepare('UPDATE commentaires SET signalements_count = signalements_count + 1 WHERE id = ?').run(commentaireId);
    const updated = db.prepare('SELECT signalements_count FROM commentaires WHERE id = ?').get(commentaireId) as
      | { signalements_count: number }
      | undefined;
    if (updated && updated.signalements_count >= 3) {
      db.prepare("UPDATE commentaires SET statut = 'masque_signalement' WHERE id = ?").run(commentaireId);
    }
    return updated?.signalements_count ?? 0;
  });

  const count = tx();
  res.json({
    ok: true,
    signalements_count: count,
    hidden: count >= 3,
    message:
      count >= 3
        ? 'Ce commentaire a atteint 3 signalements et a été masqué en attendant la vérification admin.'
        : 'Signalement enregistré.',
  });
});

app.post('/api/likes', requireSubscriber, (req: AuthedRequest, res: Response) => {
  const sub = req.subscriber!;
  const cibleType = String(req.body?.cible_type || '');
  const cibleId = Number(req.body?.cible_id);

  if (!['article', 'offre'].includes(cibleType) || !Number.isInteger(cibleId) || cibleId <= 0) {
    res.status(400).json({ error: 'Élément invalide.' });
    return;
  }

  const table = cibleType === 'article' ? 'articles' : 'offres_emploi';
  const existing = db
    .prepare('SELECT id FROM article_likes WHERE cible_type = ? AND cible_id = ? AND inscrit_id = ?')
    .get(cibleType, cibleId, sub.id) as { id: number } | undefined;

  let liked = false;
  db.transaction(() => {
    if (existing) {
      db.prepare('DELETE FROM article_likes WHERE id = ?').run(existing.id);
      db.prepare(`UPDATE ${table} SET likes_count = MAX(0, likes_count - 1) WHERE id = ?`).run(cibleId);
      liked = false;
    } else {
      db.prepare('INSERT INTO article_likes (cible_type, cible_id, inscrit_id) VALUES (?, ?, ?)').run(
        cibleType,
        cibleId,
        sub.id
      );
      db.prepare(`UPDATE ${table} SET likes_count = likes_count + 1 WHERE id = ?`).run(cibleId);
      liked = true;
    }
  })();

  const updated = db.prepare(`SELECT likes_count FROM ${table} WHERE id = ?`).get(cibleId) as { likes_count: number };
  res.json({ ok: true, liked, likes_count: updated?.likes_count ?? 0 });
});

app.post('/api/debats/:id/vote', requireSubscriber, (req: AuthedRequest, res: Response) => {
  const sub = req.subscriber!;
  const debatId = Number(req.params.id);
  const choix = String(req.body?.choix || '');

  if (!Number.isInteger(debatId) || !['A', 'B'].includes(choix)) {
    res.status(400).json({ error: 'Choix de vote invalide.' });
    return;
  }

  const debat = db.prepare("SELECT id FROM debats WHERE id = ? AND statut = 'publie'").get(debatId);
  if (!debat) {
    res.status(404).json({ error: 'Débat introuvable.' });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM votes WHERE debat_id = ? AND inscrit_id = ?')
    .get(debatId, sub.id);
  if (existing) {
    res.status(400).json({ error: 'Vous avez déjà voté pour ce débat.' });
    return;
  }

  db.prepare('INSERT INTO votes (debat_id, inscrit_id, choix) VALUES (?, ?, ?)').run(debatId, sub.id, choix);

  const votesA = (db.prepare("SELECT COUNT(*) as c FROM votes WHERE debat_id = ? AND choix = 'A'").get(debatId) as { c: number }).c;
  const votesB = (db.prepare("SELECT COUNT(*) as c FROM votes WHERE debat_id = ? AND choix = 'B'").get(debatId) as { c: number }).c;

  res.json({
    ok: true,
    votes_a: votesA,
    votes_b: votesB,
    total_votes: votesA + votesB,
    user_vote: choix,
  });
});

app.post('/api/submissions', requireSubscriber, (req: AuthedRequest, res: Response) => {
  const sub = req.subscriber!;
  const { type, titre, contenu, lien_source, date_limite, entreprise, lieu, comment_postuler } = req.body || {};

  const cleanTitre = String(titre || '').trim();
  const cleanContenu = String(contenu || '').trim();
  const cleanLien = sanitizePublicHttpUrl(lien_source) || 'https://scoopmag.ci';

  if (!cleanTitre || !cleanContenu) {
    res.status(400).json({ error: 'Le titre et le résumé sont obligatoires.' });
    return;
  }

  if (type === 'offre') {
    db.prepare(
      `INSERT INTO offres_emploi (poste, entreprise, lieu, date_limite, comment_postuler, lien_source, nom_source, statut)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'en_attente')`
    ).run(
      cleanTitre,
      String(entreprise || 'Entreprise partenaire').trim(),
      String(lieu || 'Abidjan, Côte d’Ivoire').trim(),
      String(date_limite || '').trim(),
      String(comment_postuler || cleanContenu).trim(),
      cleanLien,
      `Proposé par ${sub.displayName}`
    );
  } else {
    const categorie = type === 'evenement' ? 'Événements' : 'Actualités';
    db.prepare(
      `INSERT INTO articles (titre, breve, categorie, date_pub, date_limite, lien_source, nom_source, statut)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'en_attente')`
    ).run(
      cleanTitre,
      cleanContenu.slice(0, 500),
      categorie,
      new Date().toISOString(),
      String(date_limite || '').trim(),
      cleanLien,
      `Contribution · ${sub.displayName}`
    );
  }

  res.json({
    ok: true,
    message: 'Proposition envoyée ! Elle sera publiée après validation de l’administrateur.',
  });
});

// ==========================================
// ADMIN AUTH & DASHBOARD API
// ==========================================

app.get('/api/admin/status', (req: Request, res: Response) => {
  const mode = getAdminAuthMode();
  const authHeader = req.header('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const payload = verifyToken(token, 'admin');
  res.json({
    mode,
    authenticated: Boolean(payload),
    username: payload?.sub || null,
  });
});

app.post('/api/admin/bootstrap', (req: Request, res: Response) => {
  if (getAdminAuthMode() !== 'needs_setup') {
    res.status(403).json({ error: 'L’accès administrateur est déjà configuré.' });
    return;
  }
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (username.length < 3 || password.length < 8) {
    res.status(400).json({ error: 'Identifiant (3+ car.) et mot de passe (8+ car.) requis.' });
    return;
  }

  setSetting('admin_username', username);
  setSetting('admin_password_hash', hashPassword(password));
  const token = signToken('admin', username);
  res.json({ ok: true, token, username });
});

app.post('/api/admin/login', (req: Request, res: Response) => {
  const mode = getAdminAuthMode();
  if (mode === 'needs_setup') {
    res.status(400).json({ error: 'Veuillez d’abord définir votre identifiant et mot de passe admin.' });
    return;
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  let valid = false;
  if (mode === 'env') {
    const expectedUser = process.env.ADMIN_USERNAME?.trim() || 'admin';
    const expectedPass = process.env.ADMIN_PASSWORD || '';
    const userMatch =
      username.length === expectedUser.length &&
      crypto.timingSafeEqual(Buffer.from(username), Buffer.from(expectedUser));
    const passMatch =
      password.length === expectedPass.length &&
      crypto.timingSafeEqual(Buffer.from(password), Buffer.from(expectedPass));
    valid = userMatch && passMatch;
  } else {
    const savedUser = getSetting('admin_username');
    const savedHash = getSetting('admin_password_hash');
    valid = username === savedUser && verifyPassword(password, savedHash);
  }

  if (!valid) {
    res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' });
    return;
  }

  const token = signToken('admin', username);
  res.json({ ok: true, token, username });
});

app.get('/api/admin/overview', requireAdmin, (_req: Request, res: Response) => {
  const articles = db
    .prepare("SELECT * FROM articles WHERE is_fake_news = 0 AND categorie != 'Fake News' ORDER BY datetime(created_at) DESC")
    .all();
  const offres = db.prepare('SELECT * FROM offres_emploi ORDER BY datetime(created_at) DESC').all();
  const debats = db
    .prepare(
      `SELECT d.*,
        (SELECT COUNT(*) FROM votes v WHERE v.debat_id = d.id AND v.choix = 'A') AS votes_a,
        (SELECT COUNT(*) FROM votes v WHERE v.debat_id = d.id AND v.choix = 'B') AS votes_b
       FROM debats d ORDER BY datetime(d.created_at) DESC`
    )
    .all();
  const commentaires = db.prepare('SELECT * FROM commentaires ORDER BY datetime(created_at) DESC').all();
  const inscrits = db.prepare('SELECT * FROM inscrits ORDER BY datetime(date_inscription) DESC').all();
  const sources = db.prepare('SELECT * FROM sources_rss ORDER BY id ASC').all();
  const bannedWords = db.prepare('SELECT * FROM banned_words ORDER BY mot ASC').all();
  const logs = db.prepare('SELECT * FROM automation_logs ORDER BY datetime(created_at) DESC LIMIT 25').all();

  let chiffreDuJour = {};
  try {
    chiffreDuJour = JSON.parse(getSetting('chiffre_du_jour', '{}'));
  } catch {
    chiffreDuJour = {};
  }

  res.json({
    articles,
    offres,
    debats,
    commentaires,
    inscrits,
    sources,
    bannedWords,
    logs,
    settings: {
      auto_publish_enabled: getSetting('auto_publish_enabled', 'false') === 'true',
      chiffre_du_jour: chiffreDuJour,
      last_daily_run_abidjan: getSetting('last_daily_run_abidjan', ''),
    },
  });
});

app.post('/api/admin/upload', requireAdmin, upload.single('photo'), (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'Aucun fichier image reçu.' });
    return;
  }
  const allowedMimes: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };
  const ext = allowedMimes[req.file.mimetype];
  if (!ext) {
    res.status(400).json({ error: 'Format d’image non supporté (JPG, PNG, WEBP, GIF uniquement).' });
    return;
  }
  const filename = `scoop_${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Chemin de fichier invalide.' });
    return;
  }
  fs.writeFileSync(targetPath, req.file.buffer);
  res.json({ ok: true, url: `/uploads/${filename}` });
});

app.post('/api/admin/articles', requireAdmin, (req: Request, res: Response) => {
  const b = req.body || {};
  const titre = String(b.titre || '').trim();
  const breve = String(b.breve || '').trim();
  const categorie = String(b.categorie || 'Actualités').trim();
  const lienSource = sanitizePublicHttpUrl(b.lien_source) || 'https://scoopmag.ci';
  const nomSource = String(b.nom_source || 'Scoop Mag').trim();

  if (!titre || !breve) {
    res.status(400).json({ error: 'Titre et brève obligatoires.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO articles (
        titre, breve, photo, video_url, categorie, date_pub, date_limite,
        lien_source, nom_source, statut, is_urgent, is_featured,
        is_fake_news, fake_news_verdict, fake_news_source_officielle
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      titre,
      breve,
      extractSafeMediaUrl(b.photo),
      sanitizePublicHttpUrl(b.video_url),
      categorie,
      b.date_pub || new Date().toISOString(),
      String(b.date_limite || '').trim(),
      lienSource,
      nomSource,
      b.statut || 'publie',
      b.is_urgent ? 1 : 0,
      b.is_featured ? 1 : 0,
      categorie === 'Fake News' || b.is_fake_news ? 1 : 0,
      String(b.fake_news_verdict || '').trim(),
      String(b.fake_news_source_officielle || '').trim()
    );

  res.json({ ok: true, id: Number(info.lastInsertRowid) });
});

app.patch('/api/admin/articles/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM articles WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Article introuvable.' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE articles SET
      titre = ?, breve = ?, photo = ?, video_url = ?, categorie = ?,
      date_limite = ?, lien_source = ?, nom_source = ?, statut = ?,
      is_urgent = ?, is_featured = ?, is_fake_news = ?,
      fake_news_verdict = ?, fake_news_source_officielle = ?
     WHERE id = ?`
  ).run(
    b.titre !== undefined ? String(b.titre).trim() : existing.titre,
    b.breve !== undefined ? String(b.breve).trim() : existing.breve,
    b.photo !== undefined ? extractSafeMediaUrl(b.photo) : existing.photo,
    b.video_url !== undefined ? sanitizePublicHttpUrl(b.video_url) : existing.video_url,
    b.categorie !== undefined ? String(b.categorie).trim() : existing.categorie,
    b.date_limite !== undefined ? String(b.date_limite).trim() : existing.date_limite,
    b.lien_source !== undefined ? sanitizePublicHttpUrl(b.lien_source) || existing.lien_source : existing.lien_source,
    b.nom_source !== undefined ? String(b.nom_source).trim() : existing.nom_source,
    b.statut !== undefined ? String(b.statut) : existing.statut,
    b.is_urgent !== undefined ? (b.is_urgent ? 1 : 0) : existing.is_urgent,
    b.is_featured !== undefined ? (b.is_featured ? 1 : 0) : existing.is_featured,
    b.is_fake_news !== undefined ? (b.is_fake_news ? 1 : 0) : existing.is_fake_news,
    b.fake_news_verdict !== undefined ? String(b.fake_news_verdict).trim() : existing.fake_news_verdict,
    b.fake_news_source_officielle !== undefined
      ? String(b.fake_news_source_officielle).trim()
      : existing.fake_news_source_officielle,
    id
  );
  res.json({ ok: true });
});

app.delete('/api/admin/articles/:id', requireAdmin, (req: Request, res: Response) => {
  db.prepare('DELETE FROM articles WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/admin/offres', requireAdmin, (req: Request, res: Response) => {
  const b = req.body || {};
  if (!b.poste || !b.entreprise) {
    res.status(400).json({ error: 'Poste et entreprise obligatoires.' });
    return;
  }
  const info = db
    .prepare(
      `INSERT INTO offres_emploi (poste, entreprise, lieu, date_limite, comment_postuler, lien_source, nom_source, photo, statut, is_urgent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.poste).trim(),
      String(b.entreprise).trim(),
      String(b.lieu || 'Abidjan').trim(),
      String(b.date_limite || '').trim(),
      String(b.comment_postuler || '').trim(),
      sanitizePublicHttpUrl(b.lien_source) || 'https://www.agenceemploijeunes.ci/',
      String(b.nom_source || 'Scoop Mag Emploi').trim(),
      extractSafeMediaUrl(b.photo),
      b.statut || 'publie',
      b.is_urgent ? 1 : 0
    );
  res.json({ ok: true, id: Number(info.lastInsertRowid) });
});

app.patch('/api/admin/offres/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM offres_emploi WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Offre introuvable.' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE offres_emploi SET
      poste = ?, entreprise = ?, lieu = ?, date_limite = ?, comment_postuler = ?,
      lien_source = ?, nom_source = ?, photo = ?, statut = ?, is_urgent = ?
     WHERE id = ?`
  ).run(
    b.poste !== undefined ? String(b.poste).trim() : existing.poste,
    b.entreprise !== undefined ? String(b.entreprise).trim() : existing.entreprise,
    b.lieu !== undefined ? String(b.lieu).trim() : existing.lieu,
    b.date_limite !== undefined ? String(b.date_limite).trim() : existing.date_limite,
    b.comment_postuler !== undefined ? String(b.comment_postuler).trim() : existing.comment_postuler,
    b.lien_source !== undefined ? sanitizePublicHttpUrl(b.lien_source) || existing.lien_source : existing.lien_source,
    b.nom_source !== undefined ? String(b.nom_source).trim() : existing.nom_source,
    b.photo !== undefined ? extractSafeMediaUrl(b.photo) : existing.photo,
    b.statut !== undefined ? String(b.statut) : existing.statut,
    b.is_urgent !== undefined ? (b.is_urgent ? 1 : 0) : existing.is_urgent,
    id
  );
  res.json({ ok: true });
});

app.delete('/api/admin/offres/:id', requireAdmin, (req: Request, res: Response) => {
  db.prepare('DELETE FROM offres_emploi WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/admin/debats', requireAdmin, (req: Request, res: Response) => {
  const { question, choix_a, choix_b, statut } = req.body || {};
  if (!question || !choix_a || !choix_b) {
    res.status(400).json({ error: 'Question et deux choix requis.' });
    return;
  }
  const todayAbidjan = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Abidjan' });
  if (statut === 'publie') {
    db.prepare("UPDATE debats SET statut = 'archive' WHERE statut = 'publie'").run();
  }
  const info = db
    .prepare('INSERT INTO debats (question, choix_a, choix_b, statut, is_auto, date_jour) VALUES (?, ?, ?, ?, 0, ?)')
    .run(String(question).trim(), String(choix_a).trim(), String(choix_b).trim(), statut || 'publie', todayAbidjan);
  res.json({ ok: true, id: Number(info.lastInsertRowid) });
});

app.post('/api/admin/debats/generate', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const proposal = await generateDebateProposal();
    const todayAbidjan = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Abidjan' });
    const info = db
      .prepare('INSERT INTO debats (question, choix_a, choix_b, statut, is_auto, date_jour) VALUES (?, ?, ?, ?, 1, ?)')
      .run(proposal.question, proposal.choix_a, proposal.choix_b, 'en_attente', todayAbidjan);
    res.json({ ok: true, id: Number(info.lastInsertRowid), proposal });
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur génération IA.' });
  }
});

app.patch('/api/admin/debats/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const { statut, question, choix_a, choix_b } = req.body || {};
  if (statut === 'publie') {
    db.prepare("UPDATE debats SET statut = 'archive' WHERE statut = 'publie' AND id != ?").run(id);
  }
  const existing = db.prepare('SELECT * FROM debats WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Débat introuvable.' });
    return;
  }
  db.prepare('UPDATE debats SET statut = ?, question = ?, choix_a = ?, choix_b = ? WHERE id = ?').run(
    statut !== undefined ? String(statut) : existing.statut,
    question !== undefined ? String(question).trim() : existing.question,
    choix_a !== undefined ? String(choix_a).trim() : existing.choix_a,
    choix_b !== undefined ? String(choix_b).trim() : existing.choix_b,
    id
  );
  res.json({ ok: true });
});

app.delete('/api/admin/debats/:id', requireAdmin, (req: Request, res: Response) => {
  db.prepare('DELETE FROM debats WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.patch('/api/admin/commentaires/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const statut = String(req.body?.statut || 'publie');
  db.prepare('UPDATE commentaires SET statut = ? WHERE id = ?').run(statut, id);
  res.json({ ok: true });
});

app.delete('/api/admin/commentaires/:id', requireAdmin, (req: Request, res: Response) => {
  db.prepare('DELETE FROM commentaires WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireAdmin, (req: Request, res: Response) => {
  const b = req.body || {};
  if (typeof b.auto_publish_enabled === 'boolean') {
    setSetting('auto_publish_enabled', b.auto_publish_enabled ? 'true' : 'false');
  }
  if (b.chiffre_du_jour && typeof b.chiffre_du_jour === 'object') {
    const cleanedChiffre = {
      valeur: String(b.chiffre_du_jour.valeur || '').trim(),
      label: String(b.chiffre_du_jour.label || '').trim(),
      explication: String(b.chiffre_du_jour.explication || '').trim(),
      source: String(b.chiffre_du_jour.source || '').trim(),
      auteur: String(b.chiffre_du_jour.auteur || '').trim(),
      photo: extractSafeMediaUrl(b.chiffre_du_jour.photo),
    };
    setSetting('chiffre_du_jour', JSON.stringify(cleanedChiffre));
  }
  res.json({ ok: true });
});

app.post('/api/admin/banned-words', requireAdmin, (req: Request, res: Response) => {
  const mot = String(req.body?.mot || '').trim().toLowerCase();
  if (!mot) {
    res.status(400).json({ error: 'Mot requis.' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO banned_words (mot) VALUES (?)').run(mot);
  res.json({ ok: true });
});

app.delete('/api/admin/banned-words/:id', requireAdmin, (req: Request, res: Response) => {
  db.prepare('DELETE FROM banned_words WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/admin/sources', requireAdmin, (req: Request, res: Response) => {
  const nom = String(req.body?.nom || '').trim();
  const url = sanitizePublicHttpUrl(req.body?.url);
  const categorieDefaut = String(req.body?.categorie_defaut || 'Actualités').trim();
  if (!nom || !url) {
    res.status(400).json({ error: 'Nom et URL HTTP/HTTPS valide requis.' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO sources_rss (nom, url, categorie_defaut, actif) VALUES (?, ?, ?, 1)').run(
    nom,
    url,
    categorieDefaut
  );
  res.json({ ok: true });
});

app.patch('/api/admin/sources/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const actif = req.body?.actif ? 1 : 0;
  db.prepare('UPDATE sources_rss SET actif = ? WHERE id = ?').run(actif, id);
  res.json({ ok: true });
});

app.delete('/api/admin/sources/:id', requireAdmin, (req: Request, res: Response) => {
  db.prepare('DELETE FROM sources_rss WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/admin/run-automation', requireAdmin, async (_req: Request, res: Response) => {
  const result = await runAutomationCycle('manuel_admin');
  res.json(result);
});

app.get('/api/admin/export-inscrits', requireAdmin, (_req: Request, res: Response) => {
  const inscrits = db
    .prepare('SELECT id, nom, prenom, email, whatsapp, date_inscription FROM inscrits ORDER BY id DESC')
    .all() as Array<Record<string, unknown>>;

  const rows = inscrits.map((i) => ({
    ID: i.id,
    Nom: i.nom,
    Prénom: i.prenom,
    Email: i.email,
    WhatsApp: i.whatsapp,
    'Date inscription': i.date_inscription,
  }));

  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Inscrits Scoop Mag');
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  res.setHeader('Content-Disposition', 'attachment; filename="inscrits-scoop-mag.xlsx"');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buffer);
});

app.get('/api/admin/backup', requireAdmin, (_req: Request, res: Response) => {
  const snapshot = {
    exported_at: new Date().toISOString(),
    app: 'Scoop Mag',
    tables: {
      articles: db.prepare('SELECT * FROM articles').all(),
      offres_emploi: db.prepare('SELECT * FROM offres_emploi').all(),
      inscrits: db.prepare('SELECT * FROM inscrits').all(),
      debats: db.prepare('SELECT * FROM debats').all(),
      votes: db.prepare('SELECT * FROM votes').all(),
      commentaires: db.prepare('SELECT * FROM commentaires').all(),
      reactions: db.prepare('SELECT * FROM reactions').all(),
      signalements: db.prepare('SELECT * FROM signalements').all(),
      sources_rss: db.prepare('SELECT * FROM sources_rss').all(),
      banned_words: db.prepare('SELECT * FROM banned_words').all(),
      settings: db.prepare("SELECT key, value FROM settings WHERE key != 'admin_password_hash'").all(),
    },
  };
  res.setHeader('Content-Disposition', 'attachment; filename="scoop-mag-database-backup.json"');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.send(JSON.stringify(snapshot, null, 2));
});

app.post('/api/admin/restore', requireAdmin, (req: Request, res: Response) => {
  const tables = req.body?.tables;
  if (!tables || typeof tables !== 'object') {
    res.status(400).json({ error: 'Fichier de sauvegarde invalide.' });
    return;
  }

  let restoredItems = 0;
  db.transaction(() => {
    if (Array.isArray(tables.articles)) {
      const stmt = db.prepare(`
        INSERT OR IGNORE INTO articles (
          titre, breve, photo, video_url, categorie, date_pub, date_limite,
          lien_source, nom_source, statut, is_urgent, is_featured,
          is_fake_news, fake_news_verdict, fake_news_source_officielle, likes_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const a of tables.articles) {
        if (!a?.titre || !a?.breve) continue;
        stmt.run(
          a.titre,
          a.breve,
          extractSafeMediaUrl(a.photo),
          sanitizePublicHttpUrl(a.video_url),
          a.categorie || 'Actualités',
          a.date_pub || new Date().toISOString(),
          a.date_limite || '',
          sanitizePublicHttpUrl(a.lien_source) || 'https://scoopmag.ci',
          a.nom_source || 'Scoop Mag',
          a.statut || 'en_attente',
          a.is_urgent ? 1 : 0,
          a.is_featured ? 1 : 0,
          a.is_fake_news ? 1 : 0,
          a.fake_news_verdict || '',
          a.fake_news_source_officielle || '',
          Number(a.likes_count) || 0
        );
        restoredItems++;
      }
    }
    if (Array.isArray(tables.inscrits)) {
      const stmt = db.prepare(
        'INSERT OR IGNORE INTO inscrits (nom, prenom, email, whatsapp, consentement, date_inscription) VALUES (?, ?, ?, ?, 1, ?)'
      );
      for (const i of tables.inscrits) {
        if (!i?.email) continue;
        stmt.run(i.nom || '', i.prenom || '', i.email, i.whatsapp || '', i.date_inscription || new Date().toISOString());
        restoredItems++;
      }
    }
  })();

  res.json({ ok: true, message: `Sauvegarde restaurée (${restoredItems} enregistrements traités).` });
});

// ==========================================
// VITE MIDDLEWARE (DEV) OR STATIC DIST (PROD)
// ==========================================

async function bootstrap() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Scoop Mag server listening on http://0.0.0.0:${PORT}`);
    // Proactive startup search: always collect live youth news, jobs, scholarships & trainings
    setTimeout(() => {
      void syncDirectRssArticles();
    }, 800);

    const todayAbidjan = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Abidjan' });
    if (getSetting('last_daily_run_abidjan') !== todayAbidjan && process.env.GEMINI_API_KEY) {
      setTimeout(() => {
        void runAutomationCycle('demarrage_rattrapage');
      }, 5000);
    }
  });
}

void bootstrap();
