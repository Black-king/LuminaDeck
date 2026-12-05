import type { GalleryItem, GalleryManifest } from '../types/gallery';

export interface ServerDrawResponse {
  deckName: string;
  subtitle: string;
  batchSize: number;
  totalCount: number;
  cycleCompleted: boolean;
  items: GalleryItem[];
}

export interface HumanSessionStatus {
  gateEnabled: boolean;
  authenticated: boolean;
  siteKey: string;
  isTestMode: boolean;
  ttlHours: number;
  expiresAt: number | null;
}

export class HumanVerificationRequiredError extends Error {
  constructor() {
    super('请先完成人机验证后再访问画廊');
    this.name = 'HumanVerificationRequiredError';
  }
}

export async function fetchHumanSession(
  signal?: AbortSignal
): Promise<HumanSessionStatus> {
  const response = await fetch('/api/auth/session', {
    method: 'GET',
    credentials: 'same-origin',
    signal,
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`无法检查会话状态（HTTP ${response.status}）`);
  }

  return (await response.json()) as HumanSessionStatus;
}

export async function verifyTurnstileToken(token: string): Promise<{
  authenticated: boolean;
  expiresAt?: number;
}> {
  const response = await fetch('/api/auth/verify', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ token }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    authenticated?: boolean;
    expiresAt?: number;
    error?: string;
  };

  if (!response.ok || !data.authenticated) {
    throw new Error(data.error || `验证失败（HTTP ${response.status}）`);
  }

  return {
    authenticated: true,
    expiresAt: data.expiresAt,
  };
}

/**
 * Request a fresh random subset from Vercel Serverless API (`/api/draw`).
 * Protected by the signed HttpOnly cookie session when Turnstile gate is active.
 */
export async function drawGalleryBatchFromServer(options: {
  seenIds?: string[];
  currentBatchIds?: string[];
  count?: number;
  signal?: AbortSignal;
}): Promise<ServerDrawResponse> {
  const response = await fetch('/api/draw', {
    method: 'POST',
    credentials: 'same-origin',
    signal: options.signal,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      seenIds: options.seenIds ?? [],
      currentBatchIds: options.currentBatchIds ?? [],
      count: options.count,
    }),
  });

  if (response.status === 401) {
    throw new HumanVerificationRequiredError();
  }

  if (!response.ok) {
    throw new Error(`无法从服务端抽取图库（HTTP ${response.status}）`);
  }

  return (await response.json()) as ServerDrawResponse;
}

/**
 * Local development helper ONLY (`import.meta.env.DEV`):
 * Loads `server/images.json` into Lumina Studio so you can edit your local manifest visually.
 */
export async function loadDevStudioManifest(): Promise<GalleryManifest | null> {
  if (!import.meta.env.DEV) return null;
  try {
    const resp = await fetch('/api/dev-manifest', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    return (await resp.json()) as GalleryManifest;
  } catch {
    return null;
  }
}
