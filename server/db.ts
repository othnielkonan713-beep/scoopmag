import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'scoopmag.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      titre TEXT NOT NULL,
      breve TEXT NOT NULL,
      photo TEXT DEFAULT '',
      video_url TEXT DEFAULT '',
      categorie TEXT NOT NULL,
      date_pub TEXT NOT NULL,
      date_limite TEXT DEFAULT '',
      lien_source TEXT NOT NULL,
      nom_source TEXT NOT NULL,
      statut TEXT NOT NULL DEFAULT 'en_attente',
      is_urgent INTEGER NOT NULL DEFAULT 0,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_fake_news INTEGER NOT NULL DEFAULT 0,
      fake_news_verdict TEXT DEFAULT '',
      fake_news_source_officielle TEXT DEFAULT '',
      likes_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS offres_emploi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      poste TEXT NOT NULL,
      entreprise TEXT NOT NULL,
      lieu TEXT NOT NULL,
      date_limite TEXT DEFAULT '',
      comment_postuler TEXT NOT NULL,
      lien_source TEXT NOT NULL,
      nom_source TEXT NOT NULL DEFAULT 'Agence Emploi Jeunes',
      photo TEXT DEFAULT '',
      statut TEXT NOT NULL DEFAULT 'en_attente',
      is_urgent INTEGER NOT NULL DEFAULT 0,
      likes_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inscrits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nom TEXT NOT NULL,
      prenom TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      whatsapp TEXT NOT NULL,
      consentement INTEGER NOT NULL DEFAULT 1,
      date_inscription TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS debats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question TEXT NOT NULL,
      choix_a TEXT NOT NULL,
      choix_b TEXT NOT NULL,
      statut TEXT NOT NULL DEFAULT 'en_attente',
      is_auto INTEGER NOT NULL DEFAULT 0,
      date_jour TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      debat_id INTEGER NOT NULL,
      inscrit_id INTEGER NOT NULL,
      choix TEXT NOT NULL CHECK(choix IN ('A', 'B')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(debat_id, inscrit_id),
      FOREIGN KEY(debat_id) REFERENCES debats(id) ON DELETE CASCADE,
      FOREIGN KEY(inscrit_id) REFERENCES inscrits(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS commentaires (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cible_type TEXT NOT NULL CHECK(cible_type IN ('article', 'offre', 'debat', 'story')),
      cible_id INTEGER NOT NULL,
      inscrit_id INTEGER NOT NULL,
      auteur_affiche TEXT NOT NULL,
      contenu TEXT NOT NULL,
      statut TEXT NOT NULL DEFAULT 'en_attente',
      signalements_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(inscrit_id) REFERENCES inscrits(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      commentaire_id INTEGER NOT NULL,
      inscrit_id INTEGER NOT NULL,
      emoji TEXT NOT NULL CHECK(emoji IN ('🔥', '👏', '😂', '😡')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(commentaire_id, inscrit_id),
      FOREIGN KEY(commentaire_id) REFERENCES commentaires(id) ON DELETE CASCADE,
      FOREIGN KEY(inscrit_id) REFERENCES inscrits(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS article_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cible_type TEXT NOT NULL CHECK(cible_type IN ('article', 'offre')),
      cible_id INTEGER NOT NULL,
      inscrit_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(cible_type, cible_id, inscrit_id),
      FOREIGN KEY(inscrit_id) REFERENCES inscrits(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS signalements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      commentaire_id INTEGER NOT NULL,
      inscrit_id INTEGER NOT NULL,
      raison TEXT DEFAULT 'Contenu inapproprié',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(commentaire_id, inscrit_id),
      FOREIGN KEY(commentaire_id) REFERENCES commentaires(id) ON DELETE CASCADE,
      FOREIGN KEY(inscrit_id) REFERENCES inscrits(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sources_rss (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nom TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      categorie_defaut TEXT NOT NULL DEFAULT 'Actualités',
      actif INTEGER NOT NULL DEFAULT 1,
      last_fetch TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS banned_words (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mot TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS automation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      items_added INTEGER NOT NULL DEFAULT 0,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  purgeLegacyFakeSeedData();
  seedConfigurationOnly();
}

function purgeLegacyFakeSeedData() {
  // Remove any previously seeded fake articles, Fake News branch items, fake jobs, fake subscriber, and rejected photo
  db.prepare(
    `DELETE FROM articles
     WHERE is_fake_news = 1
        OR categorie IN ('Fake News', 'Chroniques')
        OR video_url LIKE '%dQw4w9WgXcQ%'
        OR photo LIKE '%849427776_122111713563493063%'
        OR titre LIKE '%Raffinerie de San Pedro%'
        OR titre LIKE '%bornes frontalières%'
        OR titre LIKE '%Affaires maritimes%'
        OR titre LIKE '%cocotier bientôt associé%'
        OR titre LIKE '%Théodoros II%'
        OR titre LIKE '%Coupures de courant%'
        OR titre LIKE '%Sextorsion%'
        OR titre LIKE '%réduit ses livraisons%'
        OR titre LIKE '%inégalités ont baissé%'
        OR titre LIKE '%Brihi célèbre%'
        OR titre LIKE '%prévenir les%'
        OR titre LIKE '%SIPHEC 2027%'
        OR titre LIKE '%Monnaie ECO%'
        OR titre IN (
          'Bourses d’excellence et mobilité internationale : les dossiers ouverts aux étudiants ivoiriens',
          'Campus numérique et entrepreneuriat : Abidjan lance une nouvelle vague d’incubation gratuite',
          'Concours d’entrée et formations certifiantes en cybersécurité pour les 18-30 ans',
          'Festival des Arts Urbains & Tech Jeunesse au Palais de la Culture de Treichville',
          'Championnat universitaire de football et e-sport : les inscriptions des équipes ouvertes',
          'Opération « Campus Vert » : 2 000 jeunes volontaires mobilisés pour le reboisement urbain',
          'Chronique · Le syndrome du « J’ai déposé 100 CV mais rien » : ce qui bloque vraiment',
          'INTOX : Faux lien WhatsApp promettant « 50 000 FCFA de prime jeunesse » contre vos infos Mobile Money',
          'FAUX RECRUTEMENT : Les fausses offres payantes se faisant passer pour la Fonction Publique'
        )`
  ).run();

  db.prepare(
    `DELETE FROM offres_emploi
     WHERE entreprise IN ('Pôle Innovation Abidjan', 'Studio Lagune Media', 'ONG Actions Jeunes CI')`
  ).run();

  db.prepare(
    `DELETE FROM debats
     WHERE question = 'Faut-il privilégier l’entrepreneuriat dès la sortie de l’université ou commencer par un premier emploi salarié en Côte d’Ivoire ?'`
  ).run();

  db.prepare("DELETE FROM inscrits WHERE email = 'amani.kouadio@exemple.ci'").run();

  const chiffreRaw = getSetting('chiffre_du_jour', '');
  if (
    chiffreRaw.includes('Yann Koné') ||
    chiffreRaw.includes('849427776_122111713563493063') ||
    chiffreRaw.includes('42 500') ||
    chiffreRaw.includes('Jeunes accompagnés')
  ) {
    db.prepare("DELETE FROM settings WHERE key = 'chiffre_du_jour'").run();
  }

  // Replace dead/404 RSS feed URLs with verified working Ivorian RSS feeds
  const deadUrls = [
    'https://news.abidjan.net/rss/actualites.xml',
    'https://www.koaci.com/rss/koaci.xml',
    'https://www.linfodrome.com/feed',
    'https://www.fratmat.info/rss',
    'https://www.gouv.ci/rss.php',
    'https://www.educarriere.ci/rss',
    'https://www.agenceemploijeunes.ci/site/actualites',
  ];
  const delStmt = db.prepare('DELETE FROM sources_rss WHERE url = ?');
  for (const url of deadUrls) {
    delStmt.run(url);
  }
}

export function getSetting(key: string, defaultValue = ''): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : defaultValue;
}

export function setSetting(key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value
  );
}

function seedConfigurationOnly() {
  if (!getSetting('auto_publish_enabled')) {
    setSetting('auto_publish_enabled', 'false');
  }

  // Default moderation banned words (configuration only — zero fake content)
  const wordCount = (db.prepare('SELECT COUNT(*) as c FROM banned_words').get() as { c: number }).c;
  if (wordCount === 0) {
    const defaultBanned = [
      'idiot',
      'imbecile',
      'connard',
      'salope',
      'batard',
      'merde',
      'putain',
      'encule',
      'menace',
      'tuer',
      'frapper',
      'arnaque',
      'whatsapp moi',
      'appelle moi',
    ];
    const insertWord = db.prepare('INSERT OR IGNORE INTO banned_words (mot) VALUES (?)');
    for (const mot of defaultBanned) {
      insertWord.run(mot);
    }
  }

  // Verified live Ivorian RSS feeds (all tested HTTP 200 valid XML)
  const workingSources = [
    { nom: 'AIP (Agence Ivoirienne de Presse)', url: 'https://www.aip.ci/feed/', categorie_defaut: 'Actualités' },
    { nom: 'Yeclo', url: 'https://www.yeclo.com/feed/', categorie_defaut: 'Culture et sport' },
    { nom: 'Ivoirematin', url: 'https://www.ivoirematin.com/feed/', categorie_defaut: 'Actualités' },
    { nom: 'Le Point Sur', url: 'https://www.lepointsur.com/feed/', categorie_defaut: 'Actualités' },
    { nom: 'Connection Ivoirienne', url: 'https://www.connectionivoirienne.net/feed/', categorie_defaut: 'Actualités' },
  ];
  const insertSource = db.prepare(
    'INSERT OR IGNORE INTO sources_rss (nom, url, categorie_defaut, actif) VALUES (?, ?, ?, 1)'
  );
  for (const s of workingSources) {
    insertSource.run(s.nom, s.url, s.categorie_defaut);
  }

  // Official Côte d'Ivoire government youth statistics (PJGOUV / Bilan officiel Gouvernement CI)
  const existingChiffre = getSetting('chiffre_du_jour', '');
  if (!existingChiffre) {
    setSetting(
      'chiffre_du_jour',
      JSON.stringify({
        valeur: '3 578 262',
        label: 'Jeunes impactés par le Programme Jeunesse du Gouvernement (PJGOUV)',
        explication:
          'Bilan officiel du Gouvernement ivoirien (Phase 1, 2023-2025) : 3 578 262 jeunes accompagnés pour 962,16 milliards FCFA investis et 261 structures de formation réhabilitées. La phase 2026-2030 vise 5 266 421 jeunes et fixe la prime mensuelle de stage de qualification (PNSAR) à 75 000 FCFA.',
        source: 'Gouvernement CI · bilan.gouv.ci / agenceemploijeunes.ci',
        auteur: 'Données officielles Jeunesse CI',
        photo: '',
      })
    );
  }

  // Ensure an active youth Debate of the Day is always available
  const activeDebatCount = (
    db.prepare("SELECT COUNT(*) as c FROM debats WHERE statut = 'publie'").get() as { c: number }
  ).c;
  if (activeDebatCount === 0) {
    const todayAbidjan = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Abidjan' });
    db.prepare(
      'INSERT INTO debats (question, choix_a, choix_b, statut, is_auto, date_jour) VALUES (?, ?, ?, ?, 1, ?)'
    ).run(
      'Insertion des jeunes en Côte d’Ivoire : vaut-il mieux commencer par un stage rémunéré (PNSAR / entreprise) ou entreprendre directement dès la fin des études ?',
      'Commencer par un stage ou premier emploi pour gagner en expérience',
      'Lancer son propre projet dès la sortie grâce aux dispositifs d’appui',
      'publie',
      todayAbidjan
    );
  }
}
