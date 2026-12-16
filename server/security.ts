import crypto from 'crypto';
import net from 'net';

// In-memory fallback secret for HMAC session signing (never hardcoded or written to .env.example)
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export interface TokenPayload {
  role: 'admin' | 'subscriber';
  sub: string;
  exp: number;
}

export function signToken(role: 'admin' | 'subscriber', sub: string, ttlSeconds = 60 * 60 * 12): string {
  const payload: TokenPayload = {
    role,
    sub,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string | undefined | null, expectedRole?: 'admin' | 'subscriber'): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    if (expectedRole && payload.role !== expectedRole) return null;
    return payload;
  } catch {
    return null;
  }
}

export function isPrivateOrLoopbackIp(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIPv4(lower)) {
    const octets = lower.split('.').map(Number);
    if (octets[0] === 10) return true;
    if (octets[0] === 127) return true;
    if (octets[0] === 169 && octets[1] === 254) return true;
    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
    if (octets[0] === 192 && octets[1] === 168) return true;
  }
  if (net.isIPv6(lower)) {
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || lower === '::1') {
      return true;
    }
  }
  return false;
}

export function sanitizePublicHttpUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (isPrivateOrLoopbackIp(parsed.hostname)) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function extractSafeMediaUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/assets/')) {
    return /^\/(uploads|assets)\/[a-zA-Z0-9._/-]+$/.test(trimmed) ? trimmed : '';
  }
  return sanitizePublicHttpUrl(trimmed);
}

export function isSpecificArticleUrl(rawUrl: string | null | undefined): boolean {
  const safe = sanitizePublicHttpUrl(rawUrl);
  if (!safe) return false;
  try {
    const parsed = new URL(safe);
    const hasPath = parsed.pathname.replace(/\/+$/, '').length > 1;
    const hasQuery = parsed.search.length > 2;
    return hasPath || hasQuery;
  } catch {
    return false;
  }
}

export function getOfficialVideoEmbed(rawUrl: string | null | undefined): { provider: string; embedUrl: string } | null {
  const safe = sanitizePublicHttpUrl(rawUrl);
  if (!safe) return null;
  try {
    const url = new URL(safe);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (url.pathname.startsWith('/embed/')) {
        const id = url.pathname.split('/embed/')[1]?.split('/')[0];
        if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
          return { provider: 'YouTube', embedUrl: `https://www.youtube.com/embed/${id}` };
        }
      }
      if (url.pathname.startsWith('/shorts/')) {
        const id = url.pathname.split('/shorts/')[1]?.split('/')[0];
        if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
          return { provider: 'YouTube', embedUrl: `https://www.youtube.com/embed/${id}` };
        }
      }
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return { provider: 'YouTube', embedUrl: `https://www.youtube.com/embed/${v}` };
      }
    }
    if (host === 'youtu.be') {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return { provider: 'YouTube', embedUrl: `https://www.youtube.com/embed/${id}` };
      }
    }
    if (host === 'tiktok.com' || host === 'vm.tiktok.com') {
      const match = url.pathname.match(/\/video\/(\d+)/);
      if (match && match[1]) {
        return { provider: 'TikTok', embedUrl: `https://www.tiktok.com/embed/v2/${match[1]}` };
      }
    }
    if (host === 'facebook.com' || host === 'fb.watch') {
      return {
        provider: 'Facebook',
        embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(safe)}&show_text=false`,
      };
    }
    if (host === 'vimeo.com') {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      if (id && /^\d+$/.test(id)) {
        return { provider: 'Vimeo', embedUrl: `https://player.vimeo.com/video/${id}` };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function formatDisplayAuthor(prenom: string, nom: string): string {
  const cleanPrenom = (prenom || 'Lecteur').trim();
  const cleanNom = (nom || '').trim();
  const initial = cleanNom ? ` ${cleanNom.charAt(0).toUpperCase()}.` : '';
  return `${cleanPrenom}${initial}`;
}

export function checkCommentModeration(
  content: string,
  bannedWords: string[]
): { ok: boolean; reason?: string } {
  const text = content.trim();
  if (!text) {
    return { ok: false, reason: 'Le commentaire ne peut pas être vide.' };
  }
  if (text.length > 280) {
    return { ok: false, reason: 'Le commentaire ne doit pas dépasser 280 caractères.' };
  }

  // Block phone numbers (Ivorian 10-digit formats 01/05/07, +225, or general 8+ digit sequences)
  const normalizedDigits = text.replace(/[\s.\-()]/g, '');
  if (/(\+?225\d{8,10}|\b0[157]\d{8}\b|\d{8,14})/.test(normalizedDigits)) {
    return {
      ok: false,
      reason: 'Pour votre sécurité, les numéros de téléphone sont interdits dans les commentaires.',
    };
  }

  const lower = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  for (const word of bannedWords) {
    const cleanWord = word
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!cleanWord) continue;
    const escaped = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(lower)) {
      return {
        ok: false,
        reason: 'Votre commentaire contient des propos ou mots interdits par la charte Scoop Mag.',
      };
    }
  }

  return { ok: true };
}
