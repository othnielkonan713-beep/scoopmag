import { GoogleGenAI } from '@google/genai';
import cron from 'node-cron';
import Parser from 'rss-parser';
import { db, getSetting, setSetting } from './db.ts';
import { isSpecificArticleUrl, sanitizePublicHttpUrl } from './security.ts';

type CustomRssItem = {
  title?: string;
  link?: string;
  contentSnippet?: string;
  content?: string;
  isoDate?: string;
  pubDate?: string;
  enclosure?: { url?: string };
  mediaContent?: { $?: { url?: string } } | Array<{ $?: { url?: string } }>;
  mediaThumbnail?: { $?: { url?: string } } | Array<{ $?: { url?: string } }>;
  contentEncoded?: string;
};

const rssParser = new Parser<Record<string, unknown>, CustomRssItem>({
  timeout: 8000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; ScoopMagBot/1.0)',
    Accept: 'application/rss+xml, application/xml, text/xml, */*',
  },
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['content:encoded', 'contentEncoded'],
    ],
  },
});

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&rsquo;|&apos;|&#039;|&#39;/g, '’')
    .replace(/&lsquo;/g, '‘')
    .replace(/&ldquo;|&laquo;/g, '«')
    .replace(/&rdquo;|&raquo;/g, '»')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&eacute;/g, 'é')
    .replace(/&egrave;/g, 'è')
    .replace(/&ecirc;/g, 'ê')
    .replace(/&agrave;/g, 'à')
    .replace(/&acirc;/g, 'â')
    .replace(/&ccedil;/g, 'ç')
    .replace(/&ocirc;/g, 'ô')
    .replace(/&ucirc;/g, 'û')
    .replace(/&ugrave;/g, 'ù')
    .replace(/&iuml;/g, 'ï')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/tag-[^\s"'>]+["']?\s*>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function resolveMaybeRelativeUrl(candidate: string | undefined, baseUrl: string): string {
  if (!candidate) return '';
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  try {
    const absolute = new URL(trimmed, baseUrl).toString();
    return sanitizePublicHttpUrl(absolute);
  } catch {
    return '';
  }
}

function extractImageFromRssItem(item: CustomRssItem, baseUrl: string): string {
  if (item.enclosure?.url) {
    const u = resolveMaybeRelativeUrl(item.enclosure.url, baseUrl);
    if (u) return u;
  }
  const mc = Array.isArray(item.mediaContent) ? item.mediaContent[0] : item.mediaContent;
  if (mc?.$?.url) {
    const u = resolveMaybeRelativeUrl(mc.$.url, baseUrl);
    if (u) return u;
  }
  const mt = Array.isArray(item.mediaThumbnail) ? item.mediaThumbnail[0] : item.mediaThumbnail;
  if (mt?.$?.url) {
    const u = resolveMaybeRelativeUrl(mt.$.url, baseUrl);
    if (u) return u;
  }
  const htmlChunk = item.contentEncoded || item.content || '';
  const imgMatch = htmlChunk.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch && imgMatch[1]) {
    const u = resolveMaybeRelativeUrl(imgMatch[1], baseUrl);
    if (u) return u;
  }
  return '';
}

async function fetchHtmlFast(url: string, timeoutMs = 4500): Promise<string> {
  const safeUrl = sanitizePublicHttpUrl(url);
  if (!safeUrl) return '';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(safeUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  }
}

export function extractOgImageFromHtml(html: string, baseUrl: string): string {
  const head = html.slice(0, 120000);
  const patterns = [
    /<meta[^>]+property=["']og:image:secure_url["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
  ];
  for (const rx of patterns) {
    const m = head.match(rx);
    if (m?.[1]) {
      const resolved = resolveMaybeRelativeUrl(m[1], baseUrl);
      if (resolved && !/logo|favicon|icon|avatar|icone_fcbk/i.test(resolved)) {
        return resolved;
      }
    }
  }
  const imgMatches = head.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi);
  for (const m of imgMatches) {
    const src = m[1];
    if (!src || /logo|favicon|icon|avatar|pixel|spinner|ads|pub|banner/i.test(src)) continue;
    const resolved = resolveMaybeRelativeUrl(src, baseUrl);
    if (resolved) return resolved;
  }
  return '';
}

export async function fetchRealOgImage(articleUrl: string): Promise<string> {
  const html = await fetchHtmlFast(articleUrl, 3500);
  if (!html) return '';
  return extractOgImageFromHtml(html, articleUrl);
}

interface RawFeedCandidate {
  title: string;
  link: string;
  sourceName: string;
  defaultCategory: string;
  snippet: string;
  pubDate: string;
  imageUrl: string;
  dateLimite?: string;
}

interface RawJobCandidate {
  poste: string;
  entreprise: string;
  lieu: string;
  dateLimite: string;
  commentPostuler: string;
  lienSource: string;
  nomSource: string;
  photo: string;
}

// Strict Youth-Only Côte d'Ivoire relevance filter
export function isStrictYouthArticle(title: string, snippet: string, link: string): boolean {
  const titleLower = title.toLowerCase();
  const fullText = `${title} ${snippet}`.toLowerCase();

  // Exclude foreign / non-youth politics, commodities, crime, infrastructure
  if (
    (/aip\/inter/i.test(title) || /\/international\/|\/afrique\//i.test(link)) &&
    !/côte d’ivoire|cote d'ivoire|abidjan|ivoirien|jeune|bourse|étudiant/i.test(titleLower)
  ) {
    return false;
  }
  if (
    /\b(sextorsion|bornes frontalières|raffinerie|affaires maritimes|coupures de courant|criminalité financière|cocotier|cacao|théodoros|corée du nord|carburant frelaté|procès)\b/i.test(
      fullText
    )
  ) {
    return false;
  }

  const hasIvoryCoast =
    /\b(côte d[’']ivoire|cote d[’']ivoire|abidjan|ivoirien(?:ne|s)?|bouaké|bouake|yamoussoukro|korhogo|san[- ]pedro|daloa|gagnoa|yopougon|cocody|treichville|abobo|bondoukou|boundiali|ferkessédougou|odienné|odienne|gouv\.ci|educarriere|agence emploi jeunes|pejedec|menaet|mesrs)\b/i.test(
      fullText
    ) || link.includes('educarriere.ci');

  const hasYouthTopic =
    /\b(jeunes?|jeunesse|étudiant(?:e|s)?|élève(?:s)?|scolaire|école|ecole|lycée|lycee|collège|college|université|universite|campus|bourse(?:s)?|formation(?:s)?|emploi(?:s)?|stage(?:s)?|recrutement(?:s)?|concours|examen(?:s)?|bac|bepc|bts|diplôme|diplome|entrepreneuriat|entrepreneur(?:s|e)?|startup(?:s)?|insertion professionnelle|carrière(?:s)?|carriere(?:s)?|volontariat|bénévolat|hackathon|festival|fashion|numérique|digitale?|multimédia|excellence|méritants|apprenants|emploi des jeunes|métier(?:s)?|sport universitaire|éléphants|elephants)\b/i.test(
      fullText
    );

  return hasIvoryCoast && hasYouthTopic;
}

function classifyYouthCategory(title: string, snippet: string, fallback: string): string {
  const text = `${title} ${snippet}`.toLowerCase();
  if (/\b(offre d'emploi|offres d'emploi|recrutement|recrute|avis de recrutement|candidature|embauche|fonction publique|emploi des jeunes|insertion professionnelle)\b/i.test(text)) {
    return 'Recrutements';
  }
  if (/\b(bourse|formation|concours|examen|étudiant|etudiant|université|universite|bts|bac|bepc|école|ecole|lycée|campus|enseignement|apprenant|scolaire)\b/i.test(text)) {
    return 'Bourses et formations';
  }
  if (/\b(festival|salon|concert|forum|conférence|conference|événement|evenement|hackathon|sommet|journée|yopee|fashion)\b/i.test(text)) {
    return 'Événements';
  }
  if (/\b(football|éléphants|elephants|sport|can|musique|culture|cinéma|cinema|artiste|rap|zouglou|arts)\b/i.test(text)) {
    return 'Culture et sport';
  }
  if (/\b(association|bénévol|benevol|volontariat|ong|jeunesse|citoyen|multimédia|inclusion)\b/i.test(text)) {
    return 'Vie associative';
  }
  return fallback || 'Actualités';
}

function parseFrenchSlashDateToIso(str: string): string {
  const m = str.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

async function scrapeEducarriereSection(
  sectionUrl: string,
  linkRegex: RegExp,
  defaultCategory: string,
  sourceLabel: string,
  limit = 5,
  knownUrls: Set<string> = new Set()
): Promise<RawFeedCandidate[]> {
  const html = await fetchHtmlFast(sectionUrl, 5000);
  if (!html) return [];

  const seen = new Set<string>();
  const links: Array<{ url: string; title: string }> = [];
  const anchorRx = /<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]{5,200}?)<\/a>/gi;

  for (const m of html.matchAll(anchorRx)) {
    const href = sanitizePublicHttpUrl(m[1]);
    if (!href || !linkRegex.test(href) || seen.has(href) || knownUrls.has(href)) continue;
    const rawText = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ' '));
    if (rawText.length < 18 || /^voir les d[eé]tails$/i.test(rawText)) continue;
    seen.add(href);
    links.push({ url: href, title: rawText });
    if (links.length >= limit * 2) break;
  }

  const results = await Promise.all(
    links.slice(0, limit).map(async (item): Promise<RawFeedCandidate | null> => {
      const pageHtml = await fetchHtmlFast(item.url, 4000);
      if (!pageHtml) return null;

      const titleTag = pageHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
      const cleanTitle = decodeHtmlEntities((titleTag || item.title).replace(/<[^>]+>/g, ' ')).slice(0, 180);

      const paras = [...pageHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
        .map((p) => decodeHtmlEntities(p[1].replace(/<[^>]+>/g, ' ')))
        .filter(
          (t) =>
            t.length > 55 &&
            !/vous allez être déconnecté|educarriere\.ci|plainte@|publicit|copyright|tous droits|adsbygoogle/i.test(t)
        );

      const rawSnippet = paras.slice(0, 2).join(' ').slice(0, 360);
      const snippet = decodeHtmlEntities(rawSnippet) || cleanTitle;
      const imageUrl = extractOgImageFromHtml(pageHtml, item.url);
      if (!imageUrl) return null;

      if (!isStrictYouthArticle(cleanTitle, snippet, item.url)) return null;

      return {
        title: cleanTitle,
        link: item.url,
        sourceName: sourceLabel,
        defaultCategory,
        snippet,
        pubDate: new Date().toISOString(),
        imageUrl,
        dateLimite: '',
      };
    })
  );

  return results.filter((r): r is RawFeedCandidate => r !== null);
}

async function scrapeEducarriereTrainingsAndExams(knownUrls: Set<string> = new Set()): Promise<RawFeedCandidate[]> {
  const candidates: RawFeedCandidate[] = [];

  // Formations certifiantes & professionnelles
  const formHtml = await fetchHtmlFast('https://formation.educarriere.ci/', 5000);
  if (formHtml) {
    const seen = new Set<string>();
    const formUrls: string[] = [];
    for (const m of formHtml.matchAll(/href=["'](https:\/\/formation\.educarriere\.ci\/formation-\d+[^"']+\.html)["']/gi)) {
      const u = sanitizePublicHttpUrl(m[1]);
      if (u && !seen.has(u) && !knownUrls.has(u)) {
        seen.add(u);
        formUrls.push(u);
        if (formUrls.length >= 4) break;
      }
    }
    const fetched = await Promise.all(
      formUrls.map(async (url): Promise<RawFeedCandidate | null> => {
        const html = await fetchHtmlFast(url, 4000);
        if (!html) return null;
        const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || html.match(/<title>([^<]+)<\/title>/i)?.[1] || '';
        const title = decodeHtmlEntities(h1.replace(/<[^>]+>/g, ' ').split(' - ')[0]);
        if (!title || title.length < 10) return null;
        const text = decodeHtmlEntities(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi, ' '));
        const descMatch = text.match(/(?:Objectifs|Présentation|Description)\s*[:\-]?\s*([^]{60,260})/i);
        const snippet = descMatch ? descMatch[1].trim() : `Formation disponible en Côte d’Ivoire : ${title}. Consultez les conditions d’inscription et le programme complet.`;
        const deadlineMatch = text.match(/Date limite[^0-9]*(\d{2}\/\d{2}\/\d{4})/i);
        const imageUrl = extractOgImageFromHtml(html, url);
        return {
          title: `Formation · ${title}`,
          link: url,
          sourceName: 'Educarriere Formation',
          defaultCategory: 'Bourses et formations',
          snippet,
          pubDate: new Date().toISOString(),
          imageUrl,
          dateLimite: deadlineMatch ? parseFrenchSlashDateToIso(deadlineMatch[1]) : '',
        };
      })
    );
    for (const c of fetched) if (c) candidates.push(c);
  }

  // Concours ouverts
  const excoHtml = await fetchHtmlFast('https://exco.educarriere.ci/concours-ouverts', 5000);
  if (excoHtml) {
    const seen = new Set<string>();
    const excoUrls: Array<{ url: string; title: string }> = [];
    for (const m of excoHtml.matchAll(/<a[^>]+href=["'](https?:\/\/exco\.educarriere\.ci\/[^"']+)["'][^>]*>([\s\S]{10,160}?)<\/a>/gi)) {
      const u = sanitizePublicHttpUrl(m[1]);
      if (!u || seen.has(u) || knownUrls.has(u) || !/\d+/.test(u) || /\/concours-ouverts\/?$/i.test(u)) continue;
      const t = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ' '));
      if (t.length < 15) continue;
      seen.add(u);
      excoUrls.push({ url: u, title: t });
      if (excoUrls.length >= 4) break;
    }
    const fetched = await Promise.all(
      excoUrls.map(async (item): Promise<RawFeedCandidate | null> => {
        const html = await fetchHtmlFast(item.url, 4000);
        if (!html) return null;
        const text = decodeHtmlEntities(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi, ' '));
        const deadlineMatch = text.match(/Date limite[^0-9]*(\d{2}\/\d{2}\/\d{4})/i);
        const imageUrl = extractOgImageFromHtml(html, item.url);
        return {
          title: item.title,
          link: item.url,
          sourceName: 'Educarriere Examens & Concours',
          defaultCategory: 'Bourses et formations',
          snippet: `Concours et examen officiel ouvert en Côte d’Ivoire : ${item.title}. Vérifiez les pièces à fournir et la date limite de dépôt.`,
          pubDate: new Date().toISOString(),
          imageUrl,
          dateLimite: deadlineMatch ? parseFrenchSlashDateToIso(deadlineMatch[1]) : '',
        };
      })
    );
    for (const c of fetched) if (c) candidates.push(c);
  }

  return candidates;
}

async function scrapeEducarriereJobOffers(limit = 8, knownJobUrls: Set<string> = new Set()): Promise<RawJobCandidate[]> {
  const html = await fetchHtmlFast('https://emploi.educarriere.ci/', 5000);
  if (!html) return [];

  const seen = new Set<string>();
  const jobUrls: Array<{ url: string; title: string }> = [];
  for (const m of html.matchAll(/<a[^>]+href=["'](https:\/\/emploi\.educarriere\.ci\/offre-\d+[^"']+\.html)["'][^>]*>([\s\S]{3,140}?)<\/a>/gi)) {
    const u = sanitizePublicHttpUrl(m[1]);
    if (!u || seen.has(u) || knownJobUrls.has(u)) continue;
    const t = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ' '));
    if (!t || t.length < 5 || /^voir\+/i.test(t) || /-->$/.test(t)) continue;
    seen.add(u);
    jobUrls.push({ url: u, title: t });
    if (jobUrls.length >= limit) break;
  }

  const offers = await Promise.all(
    jobUrls.map(async (item): Promise<RawJobCandidate | null> => {
      const pageHtml = await fetchHtmlFast(item.url, 4000);
      if (!pageHtml) return null;

      const h1Raw = pageHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '';
      const ogTitleRaw =
        pageHtml.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        pageHtml.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1] ||
        '';
      const ogDescRaw =
        pageHtml.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        pageHtml.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i)?.[1] ||
        '';

      const ogTitle = decodeHtmlEntities(ogTitleRaw);
      const ogParts = ogTitle.split(' - ').map((s) => s.trim()).filter(Boolean);

      const poste = decodeHtmlEntities(h1Raw) || ogParts[0] || item.title;
      const entreprise =
        ogParts.length > 1
          ? ogParts.slice(1).join(' - ')
          : 'Entreprise en Côte d’Ivoire';

      const lines = pageHtml
        .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi, '\n')
        .split('\n')
        .map((l) => decodeHtmlEntities(l))
        .filter(Boolean);

      const getMetaAfter = (label: RegExp): string => {
        const idx = lines.findIndex((l) => label.test(l));
        return idx >= 0 && idx + 1 < lines.length ? lines[idx + 1] : '';
      };

      const lieuRaw = getMetaAfter(/^Lieu$/i);
      const lieu = lieuRaw && lieuRaw.length < 60 ? lieuRaw : 'Côte d’Ivoire';

      const deadlineRaw = getMetaAfter(/^Date limite$/i);
      const dateLimite = parseFrenchSlashDateToIso(deadlineRaw);

      const niveauRaw = getMetaAfter(/^Niveau$/i);
      const niveauInfo = niveauRaw && niveauRaw.length < 40 ? `Niveau requis : ${niveauRaw}. ` : '';

      const fullText = lines.join(' ');
      const postulerMatch = fullText.match(/(?:Dossiers? de candidature|Comment postuler|Pour postuler)\s*[:\-]?\s*([^]{30,220})/i);
      const ogDesc = decodeHtmlEntities(ogDescRaw);
      const commentPostuler = postulerMatch
        ? postulerMatch[1].trim()
        : `${niveauInfo}${ogDesc ? `${ogDesc.slice(0, 170)} ` : ''}Postulez directement via la fiche officielle Educarriere.`;

      const photo = extractOgImageFromHtml(pageHtml, item.url);

      return {
        poste,
        entreprise,
        lieu,
        dateLimite,
        commentPostuler,
        lienSource: item.url,
        nomSource: 'Educarriere Emploi',
        photo,
      };
    })
  );

  return offers.filter((o): o is RawJobCandidate => o !== null);
}

async function collectRssCandidates(knownUrls: Set<string> = new Set()): Promise<RawFeedCandidate[]> {
  const sources = db
    .prepare('SELECT id, nom, url, categorie_defaut FROM sources_rss WHERE actif = 1')
    .all() as Array<{ id: number; nom: string; url: string; categorie_defaut: string }>;

  const candidates: RawFeedCandidate[] = [];

  await Promise.all(
    sources.map(async (source) => {
      const safeUrl = sanitizePublicHttpUrl(source.url);
      if (!safeUrl) return;
      try {
        const xml = await fetchHtmlFast(safeUrl, 5000);
        if (!xml) return;
        const feed = await rssParser.parseString(xml);
        db.prepare("UPDATE sources_rss SET last_fetch = datetime('now') WHERE id = ?").run(source.id);
        const items = (feed.items || []).slice(0, 12);

        let ogScrapes = 0;
        const resolved = await Promise.all(
          items.map(async (item): Promise<RawFeedCandidate | null> => {
            const link = sanitizePublicHttpUrl(item.link || '');
            if (!item.title || !link || knownUrls.has(link) || !isSpecificArticleUrl(link)) return null;

            const cleanTitle = decodeHtmlEntities(item.title);
            const cleanSnippet = decodeHtmlEntities(
              (item.contentSnippet || item.content || '').replace(/<[^>]+>/g, ' ')
            ).slice(0, 420);

            if (!isStrictYouthArticle(cleanTitle, cleanSnippet, link)) return null;

            let imageUrl = extractImageFromRssItem(item, link);
            if (!imageUrl && ogScrapes < 4) {
              ogScrapes++;
              imageUrl = await fetchRealOgImage(link);
            }

            return {
              title: cleanTitle,
              link,
              sourceName: source.nom,
              defaultCategory: source.categorie_defaut,
              snippet: cleanSnippet,
              pubDate: item.isoDate || item.pubDate || new Date().toISOString(),
              imageUrl,
            };
          })
        );

        for (const c of resolved) {
          if (c) candidates.push(c);
        }
      } catch {
        // Individual source failures never stop other RSS sources
      }
    })
  );

  return candidates;
}

let isDirectSyncing = false;

// Fast direct youth news, scholarships, trainings & jobs sync (runs every minute + startup + 7h Abidjan)
export async function syncDirectRssArticles(logIfAdded = false): Promise<number> {
  if (isDirectSyncing) return 0;
  isDirectSyncing = true;
  try {
    const existingArticles = db.prepare('SELECT titre, lien_source FROM articles').all() as Array<{
      titre: string;
      lien_source: string;
    }>;
    const existingUrls = new Set(existingArticles.map((a) => a.lien_source.trim()));
    const existingTitles = new Set(existingArticles.map((a) => normalizeTitle(a.titre)));

    const existingOffres = db.prepare('SELECT poste, lien_source FROM offres_emploi').all() as Array<{
      poste: string;
      lien_source: string;
    }>;
    const existingJobUrls = new Set(existingOffres.map((o) => o.lien_source.trim()));
    const existingOffreKeys = new Set(existingOffres.map((o) => `${normalizeTitle(o.poste)}|${o.lien_source.trim()}`));

    const [
      rssItems,
      eduHomeItems,
      eduEmpItems,
      eduEduItems,
      eduCultureItems,
      eduSportItems,
      trainingExamItems,
      jobOffers,
    ] = await Promise.all([
      collectRssCandidates(existingUrls),
      scrapeEducarriereSection(
        'https://news.educarriere.ci/',
        /^https:\/\/news\.educarriere\.ci\/news-\d+/,
        'Actualités',
        'Educarriere · À la une',
        6,
        existingUrls
      ),
      scrapeEducarriereSection(
        'https://news.educarriere.ci/rubrique/emploi-entrepreneuriat',
        /^https:\/\/news\.educarriere\.ci\/news-\d+/,
        'Recrutements',
        'Educarriere · Emploi & Entrepreneuriat',
        5,
        existingUrls
      ),
      scrapeEducarriereSection(
        'https://news.educarriere.ci/rubrique/education-formation',
        /^https:\/\/news\.educarriere\.ci\/news-\d+/,
        'Bourses et formations',
        'Educarriere · Éducation & Formation',
        5,
        existingUrls
      ),
      scrapeEducarriereSection(
        'https://news.educarriere.ci/rubrique/arts-culture',
        /^https:\/\/news\.educarriere\.ci\/news-\d+/,
        'Culture et sport',
        'Educarriere · Arts & Culture',
        3,
        existingUrls
      ),
      scrapeEducarriereSection(
        'https://news.educarriere.ci/rubrique/sports',
        /^https:\/\/news\.educarriere\.ci\/news-\d+/,
        'Culture et sport',
        'Educarriere · Sports',
        3,
        existingUrls
      ),
      scrapeEducarriereTrainingsAndExams(existingUrls),
      scrapeEducarriereJobOffers(8, existingJobUrls),
    ]);

    const allCandidates = [
      ...eduHomeItems,
      ...eduEmpItems,
      ...eduEduItems,
      ...trainingExamItems,
      ...eduCultureItems,
      ...eduSportItems,
      ...rssItems,
    ];

    const publishedArtCount = (
      db.prepare("SELECT COUNT(*) as c FROM articles WHERE statut = 'publie' AND is_fake_news = 0").get() as { c: number }
    ).c;
    const publishedJobCount = (
      db.prepare("SELECT COUNT(*) as c FROM offres_emploi WHERE statut = 'publie'").get() as { c: number }
    ).c;
    const autoPublish = getSetting('auto_publish_enabled', 'false') === 'true';

    const insertArticle = db.prepare(`
      INSERT INTO articles (
        titre, breve, photo, video_url, categorie, date_pub, date_limite,
        lien_source, nom_source, statut, is_urgent, is_featured,
        is_fake_news, fake_news_verdict, fake_news_source_officielle
      ) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, 0, ?, 0, '', '')
    `);

    let added = 0;
    for (const c of allCandidates) {
      if (existingUrls.has(c.link) || existingTitles.has(normalizeTitle(c.title))) continue;

      const cat = classifyYouthCategory(c.title, c.snippet, c.defaultCategory);
      const sentences = c.snippet
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 15);
      const breve =
        sentences.length > 0
          ? sentences.slice(0, 2).join(' ').slice(0, 320)
          : `Information jeunesse publiée par ${c.sourceName} : ${c.title}.`;

      const statut = publishedArtCount + added < 18 || autoPublish ? 'publie' : 'en_attente';
      const isFeatured = publishedArtCount === 0 && added === 0 ? 1 : 0;

      insertArticle.run(
        c.title,
        breve,
        c.imageUrl || '',
        cat,
        c.pubDate,
        c.dateLimite || '',
        c.link,
        c.sourceName,
        statut,
        isFeatured
      );
      existingUrls.add(c.link);
      existingTitles.add(normalizeTitle(c.title));
      added++;
    }

    const insertOffre = db.prepare(`
      INSERT INTO offres_emploi (
        poste, entreprise, lieu, date_limite, comment_postuler, lien_source, nom_source, photo, statut
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let jobsAdded = 0;
    for (const off of jobOffers) {
      const key = `${normalizeTitle(off.poste)}|${off.lienSource.trim()}`;
      if (existingOffreKeys.has(key)) continue;

      const statut = publishedJobCount + jobsAdded < 8 || autoPublish ? 'publie' : 'en_attente';
      insertOffre.run(
        off.poste,
        off.entreprise,
        off.lieu,
        off.dateLimite,
        off.commentPostuler,
        off.lienSource,
        off.nomSource,
        off.photo || '',
        statut
      );
      existingOffreKeys.add(key);
      jobsAdded++;
    }

    const totalAdded = added + jobsAdded;
    if (logIfAdded && totalAdded > 0) {
      db.prepare('INSERT INTO automation_logs (type, status, items_added, message) VALUES (?, ?, ?, ?)').run(
        'veille_minute',
        'succes',
        totalAdded,
        `Actualisation en direct : ${totalAdded} nouvelle(s) information(s) jeunesse / opportunité(s) collectée(s).`
      );
    }
    return totalAdded;
  } finally {
    isDirectSyncing = false;
  }
}

let isRunning = false;

export async function runAutomationCycle(triggerType = 'planifie_7h_abidjan'): Promise<{
  ok: boolean;
  added: number;
  message: string;
}> {
  if (isRunning) {
    return { ok: false, added: 0, message: 'Une collecte est déjà en cours.' };
  }
  isRunning = true;

  try {
    // Always run direct youth news, scholarships, trainings & job scrapers first!
    const directAdded = await syncDirectRssArticles();

    const ai = getGeminiClient();
    const todayAbidjan = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Abidjan' });

    if (!ai) {
      setSetting('last_daily_run_abidjan', todayAbidjan);
      const msg = `Veille jeunesse directe terminée : ${directAdded} nouveaux contenus (actualités jeunes, offres d’emploi, formations, concours) ajoutés.`;
      db.prepare('INSERT INTO automation_logs (type, status, items_added, message) VALUES (?, ?, ?, ?)').run(
        triggerType,
        'succes',
        directAdded,
        msg
      );
      return { ok: true, added: directAdded, message: msg };
    }

    const autoPublish = getSetting('auto_publish_enabled', 'false') === 'true';
    const targetStatut = autoPublish ? 'publie' : 'en_attente';

    const prompt = `Tu es le rédacteur en chef automatisé de "Scoop Mag", le média 100% dédié aux jeunes en Côte d'Ivoire (18-30 ans, étudiants, lycéens, jeunes diplômés, entrepreneurs).
Date du jour à Abidjan : ${todayAbidjan}.

Ta mission :
1) Utilise google_search pour rechercher TOUTES les informations récentes et opportunités concernant exclusivement les JEUNES en Côte d'Ivoire sur : gouv.ci, agenceemploijeunes.ci, enseignement.gouv.ci, jeunesse.gouv.ci, educarriere.ci, aip.ci, news.abidjan.net, fratmat.info, koaci.com, linfodrome.com, yeclo.com.
2) Ne rate AUCUNE opportunité : recrutements, offres de stages, bourses d'études, formations certifiantes gratuites, concours administratifs, hackathons, événements culturels et sportifs jeunesse.
3) INTERDICTION D'AJOUTER des informations générales qui ne concernent pas les jeunes (politique politicienne, matières premières, faits divers non liés aux jeunes).
4) INTERDICTION ABSOLUE d'inventer des articles, offres, citations ou liens. Chaque "lien_source" DOIT être l'URL exacte de la page d'information trouvée.
5) Chaque "breve" fait 2 à 3 phrases maximum dans tes propres mots (ton sérieux sur les faits avec une touche d'humour accrocheuse).
6) Catégories exactes autorisées : "Actualités", "Recrutements", "Bourses et formations", "Événements", "Culture et sport", "Vie associative".
7) Propose 1 "debat_du_jour" en lien avec la jeunesse ivoirienne.

Réponds uniquement en JSON valide :
{
  "articles": [
    {
      "titre": "...",
      "breve": "...",
      "categorie": "Bourses et formations",
      "date_pub": "YYYY-MM-DDTHH:mm:ssZ",
      "date_limite": "YYYY-MM-DD ou vide",
      "lien_source": "https://.../article-precis",
      "nom_source": "...",
      "photo": "",
      "video_url": ""
    }
  ],
  "offres_emploi": [
    {
      "poste": "...",
      "entreprise": "...",
      "lieu": "...",
      "date_limite": "YYYY-MM-DD",
      "comment_postuler": "...",
      "lien_source": "https://.../offre-precise",
      "nom_source": "..."
    }
  ],
  "debat_du_jour": {
    "question": "...",
    "choix_a": "...",
    "choix_b": "..."
  }
}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      tools: [{ type: 'google_search' }],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
      },
      store: false,
    });

    const groundedCitations: Array<{ url: string; title: string }> = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && isSpecificArticleUrl(ann.url)) {
                groundedCitations.push({ url: ann.url, title: ann.title || '' });
              }
            }
          }
        }
      }
    }

    const rawText = (interaction.output_text || '{}').trim();
    const cleanedJson = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleanedJson) as {
      articles?: Array<Record<string, string>>;
      offres_emploi?: Array<Record<string, string>>;
      debat_du_jour?: { question?: string; choix_a?: string; choix_b?: string };
    };

    const existingArticles = db.prepare('SELECT titre, lien_source FROM articles').all() as Array<{
      titre: string;
      lien_source: string;
    }>;
    const existingArticleUrls = new Set(existingArticles.map((a) => a.lien_source.trim()));
    const existingArticleTitles = new Set(existingArticles.map((a) => normalizeTitle(a.titre)));

    const existingOffres = db.prepare('SELECT poste, lien_source FROM offres_emploi').all() as Array<{
      poste: string;
      lien_source: string;
    }>;
    const existingOffreKeys = new Set(existingOffres.map((o) => `${normalizeTitle(o.poste)}|${o.lien_source.trim()}`));

    let aiAdded = 0;

    const insertArticle = db.prepare(`
      INSERT INTO articles (
        titre, breve, photo, video_url, categorie, date_pub, date_limite,
        lien_source, nom_source, statut, is_urgent, is_featured,
        is_fake_news, fake_news_verdict, fake_news_source_officielle
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, '', '')
    `);

    const allowedCategories = new Set([
      'Actualités',
      'Recrutements',
      'Bourses et formations',
      'Événements',
      'Culture et sport',
      'Vie associative',
    ]);

    const resolveSpecificLink = (candidateUrl: string | undefined, title: string): string => {
      if (candidateUrl && isSpecificArticleUrl(candidateUrl)) {
        return sanitizePublicHttpUrl(candidateUrl);
      }
      const norm = normalizeTitle(title).slice(0, 18);
      const citeMatch = groundedCitations.find((g) => normalizeTitle(g.title).includes(norm));
      if (citeMatch) return citeMatch.url;
      return '';
    };

    for (const art of parsed.articles || []) {
      const titre = (art.titre || '').trim();
      const breve = (art.breve || '').trim();
      const lien = resolveSpecificLink(art.lien_source, titre);
      if (!titre || !breve || !lien) continue;
      if (!isStrictYouthArticle(titre, breve, lien)) continue;
      if (existingArticleUrls.has(lien) || existingArticleTitles.has(normalizeTitle(titre))) continue;

      const categorie = allowedCategories.has(art.categorie) ? art.categorie : 'Actualités';
      const photo = sanitizePublicHttpUrl(art.photo) || (await fetchRealOgImage(lien));
      const videoUrl = sanitizePublicHttpUrl(art.video_url);

      insertArticle.run(
        titre,
        breve,
        photo,
        videoUrl,
        categorie,
        art.date_pub || new Date().toISOString(),
        art.date_limite || '',
        lien,
        (art.nom_source || 'Média Jeunesse CI').trim(),
        targetStatut
      );
      existingArticleUrls.add(lien);
      existingArticleTitles.add(normalizeTitle(titre));
      aiAdded++;
    }

    const insertOffre = db.prepare(`
      INSERT INTO offres_emploi (
        poste, entreprise, lieu, date_limite, comment_postuler, lien_source, nom_source, photo, statut
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const off of parsed.offres_emploi || []) {
      const poste = (off.poste || '').trim();
      const entreprise = (off.entreprise || '').trim();
      const lien = resolveSpecificLink(off.lien_source, poste);
      if (!poste || !entreprise || !lien) continue;
      const key = `${normalizeTitle(poste)}|${lien}`;
      if (existingOffreKeys.has(key)) continue;

      const photo = await fetchRealOgImage(lien);
      insertOffre.run(
        poste,
        entreprise,
        (off.lieu || 'Côte d’Ivoire').trim(),
        off.date_limite || '',
        (off.comment_postuler || 'Consulter l’annonce officielle.').trim(),
        lien,
        (off.nom_source || 'Portail Emploi CI').trim(),
        photo,
        targetStatut
      );
      existingOffreKeys.add(key);
      aiAdded++;
    }

    if (parsed.debat_du_jour?.question && parsed.debat_du_jour.choix_a && parsed.debat_du_jour.choix_b) {
      const existingDebat = db
        .prepare('SELECT id FROM debats WHERE date_jour = ? AND is_auto = 1')
        .get(todayAbidjan);
      if (!existingDebat) {
        db.prepare(
          'INSERT INTO debats (question, choix_a, choix_b, statut, is_auto, date_jour) VALUES (?, ?, ?, ?, 1, ?)'
        ).run(
          parsed.debat_du_jour.question.trim(),
          parsed.debat_du_jour.choix_a.trim(),
          parsed.debat_du_jour.choix_b.trim(),
          'en_attente',
          todayAbidjan
        );
        aiAdded++;
      }
    }

    setSetting('last_daily_run_abidjan', todayAbidjan);
    const total = directAdded + aiAdded;
    const msg = `Veille jeunesse 24/7 terminée : ${total} nouveaux contenus et opportunités ajoutés.`;
    db.prepare('INSERT INTO automation_logs (type, status, items_added, message) VALUES (?, ?, ?, ?)').run(
      triggerType,
      'succes',
      total,
      msg
    );
    return { ok: true, added: total, message: msg };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Erreur inconnue';
    const isQuota = errMsg.includes('429') || errMsg.toLowerCase().includes('quota');
    if (isQuota) {
      const todayAbidjan = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Abidjan' });
      setSetting('last_daily_run_abidjan', todayAbidjan);
    }
    db.prepare('INSERT INTO automation_logs (type, status, items_added, message) VALUES (?, ?, ?, ?)').run(
      triggerType,
      isQuota ? 'avertissement' : 'erreur',
      0,
      isQuota
        ? 'Quota recherche IA temporairement atteint — les flux directs jeunesse, offres, bourses et formations continuent de collecter 24/7.'
        : `Erreur automatisation : ${errMsg}`
    );
    return { ok: false, added: 0, message: errMsg };
  } finally {
    isRunning = false;
  }
}

export async function generateDebateProposal(): Promise<{ question: string; choix_a: string; choix_b: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Clé GEMINI_API_KEY manquante sur le serveur.');
  }
  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input:
      'Propose 1 question de débat d’actualité engageante pour les jeunes en Côte d’Ivoire (études, emploi, numérique, société, culture) avec exactement 2 choix clairs et courts. Réponds en JSON : {"question":"...","choix_a":"...","choix_b":"..."}',
    tools: [{ type: 'google_search' }],
    response_format: { type: 'text', mime_type: 'application/json' },
    store: false,
  });
  const cleaned = (interaction.output_text || '{}').replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned);
}

export function startScheduler() {
  // Daily 07:00 Abidjan full youth news + opportunities collection + debate proposal
  cron.schedule(
    '0 7 * * *',
    () => {
      void runAutomationCycle('planifie_7h_abidjan');
    },
    { timezone: 'Africa/Abidjan' }
  );

  // Continuous live collection every minute (24/7) so new youth opportunities and news appear immediately
  cron.schedule(
    '* * * * *',
    () => {
      void syncDirectRssArticles(true);
    },
    { timezone: 'Africa/Abidjan' }
  );
}
