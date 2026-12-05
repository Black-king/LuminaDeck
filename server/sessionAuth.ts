import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const SESSION_COOKIE_NAME = 'lumina_human_session';

// Cloudflare official documentation test keys (used ONLY in local non-Vercel development when env vars are unset)
const CF_TEST_SITE_KEY = '1x00000000000000000000AA';
const CF_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA';

export interface TurnstileConfig {
  gateEnabled: boolean;
  siteKey: string;
  secretKey: string;
  isTestMode: boolean;
  ttlHours: number;
}

export interface SessionVerificationResult {
  valid: boolean;
  expiresAt?: number;
}

function isProductionRuntime(): boolean {
  return process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
}

export function getTurnstileConfig(): TurnstileConfig {
  const explicitDisable =
    process.env.TURNSTILE_ENABLED?.toLowerCase() === 'false' ||
    process.env.TURNSTILE_ENABLED === '0';

  const ttlRaw = Number(process.env.SESSION_TTL_HOURS ?? 12);
  const ttlHours = Number.isFinite(ttlRaw) && ttlRaw >= 1 && ttlRaw <= 168 ? ttlRaw : 12;

  if (explicitDisable) {
    return {
      gateEnabled: false,
      siteKey: '',
      secretKey: '',
      isTestMode: false,
      ttlHours,
    };
  }

  const envSiteKey = process.env.TURNSTILE_SITE_KEY?.trim() || '';
  const envSecretKey = process.env.TURNSTILE_SECRET_KEY?.trim() || '';

  if (envSiteKey && envSecretKey) {
    return {
      gateEnabled: true,
      siteKey: envSiteKey,
      secretKey: envSecretKey,
      isTestMode: envSiteKey === CF_TEST_SITE_KEY,
      ttlHours,
    };
  }

  // Local development convenience: use Cloudflare's official always-pass test keys
  // so the gate & HttpOnly cookie session can be previewed immediately before setting real keys.
  if (!isProductionRuntime()) {
    return {
      gateEnabled: true,
      siteKey: CF_TEST_SITE_KEY,
      secretKey: CF_TEST_SECRET_KEY,
      isTestMode: true,
      ttlHours,
    };
  }

  // In production without keys configured, gate stays disabled until keys are added in Vercel Env Vars
  return {
    gateEnabled: false,
    siteKey: '',
    secretKey: '',
    isTestMode: false,
    ttlHours,
  };
}

function getSigningSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (turnstileSecret) {
    return createHash('sha256')
      .update(`lumina-deck-session:${turnstileSecret}`)
      .digest('hex');
  }
  return 'lumina-deck-local-dev-ephemeral-signing-key-change-in-prod';
}

function signPayload(payloadB64: string): string {
  return createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) map[key] = decodeURIComponent(val);
  }
  return map;
}

export function createSignedSessionToken(ttlHours: number): {
  token: string;
  expiresAt: number;
  maxAgeSeconds: number;
} {
  const iat = Math.floor(Date.now() / 1000);
  const maxAgeSeconds = Math.round(ttlHours * 3600);
  const exp = iat + maxAgeSeconds;

  const payload = JSON.stringify({ v: 1, iat, exp });
  const payloadB64 = Buffer.from(payload, 'utf8').toString('base64url');
  const signature = signPayload(payloadB64);

  return {
    token: `${payloadB64}.${signature}`,
    expiresAt: exp * 1000,
    maxAgeSeconds,
  };
}

export function verifySessionRequest(req: IncomingMessage): SessionVerificationResult {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return { valid: false };

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx === token.length - 1) return { valid: false };

  const payloadB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  const expectedSig = signPayload(payloadB64);

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
    return { valid: false };
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { exp?: unknown };
    if (typeof decoded.exp !== 'number') return { valid: false };
    const expiresAt = decoded.exp * 1000;
    if (Date.now() >= expiresAt) return { valid: false };
    return { valid: true, expiresAt };
  } catch {
    return { valid: false };
  }
}

export function setSessionCookie(
  req: IncomingMessage,
  res: ServerResponse,
  ttlHours: number
): { expiresAt: number } {
  const { token, expiresAt, maxAgeSeconds } = createSignedSessionToken(ttlHours);
  const forwardedProto = String(req.headers['x-forwarded-proto'] ?? '');
  const isSecure = forwardedProto === 'https' || process.env.VERCEL === '1';

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) {
    parts.push('Secure');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
  return { expiresAt };
}

export function isRequestAuthorized(req: IncomingMessage): boolean {
  const cfg = getTurnstileConfig();
  if (!cfg.gateEnabled) return true;
  return verifySessionRequest(req).valid;
}

export function getClientIp(req: IncomingMessage): string | undefined {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress;
}
