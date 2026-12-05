import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GalleryItem, GalleryManifest } from '../src/types/gallery.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CACHE_TTL_MS = 60_000;

let cachedManifest: GalleryManifest | null = null;
let cachedAt = 0;

function shuffleArray<T>(source: readonly T[]): T[] {
  const arr = [...source];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeManifest(raw: GalleryManifest | GalleryItem[]): GalleryManifest {
  const rawItems = Array.isArray(raw) ? raw : raw.items ?? [];
  const items: GalleryItem[] = rawItems
    .filter((item) => Boolean(item && item.url))
    .map((item, idx) => ({
      ...item,
      id: item.id || `lumina-${idx + 1}`,
      title: item.title || `未命名作品 #${idx + 1}`,
    }));

  if (Array.isArray(raw)) {
    return {
      deckName: 'Lumina Deck',
      subtitle: '光棱卡册 · AI 视觉灵感随机画廊',
      batchSize: 6,
      items,
    };
  }

  return {
    deckName: raw.deckName ?? 'Lumina Deck',
    subtitle: raw.subtitle ?? '光棱卡册 · AI 视觉灵感随机画廊',
    batchSize: Math.max(3, Math.min(raw.batchSize ?? 6, 10)),
    items,
  };
}

/**
 * Load the private full gallery manifest on the server only.
 * Priority:
 * 1. Server-only env `GALLERY_MANIFEST_URL` (never exposed to browser JS)
 * 2. Local private `server/images.json` bundled with Vercel Functions
 */
export async function loadPrivateManifest(forceRefresh = false): Promise<GalleryManifest> {
  const now = Date.now();
  if (!forceRefresh && cachedManifest && now - cachedAt < CACHE_TTL_MS) {
    return cachedManifest;
  }

  const remoteUrl = process.env.GALLERY_MANIFEST_URL?.trim();
  if (remoteUrl) {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const authHeader = process.env.GALLERY_MANIFEST_AUTH_HEADER?.trim();
    if (authHeader) {
      headers.Authorization = authHeader;
    }
    const resp = await fetch(remoteUrl, { headers });
    if (!resp.ok) {
      throw new Error(`Remote manifest fetch failed (HTTP ${resp.status})`);
    }
    const raw = (await resp.json()) as GalleryManifest | GalleryItem[];
    cachedManifest = normalizeManifest(raw);
    cachedAt = now;
    return cachedManifest;
  }

  const candidatePaths = [
    path.join(__dirname, 'images.json'),
    path.join(process.cwd(), 'server', 'images.json'),
  ];

  let content: string | null = null;
  let lastError: unknown = null;
  for (const manifestPath of candidatePaths) {
    try {
      content = await readFile(manifestPath, 'utf8');
      break;
    } catch (err) {
      lastError = err;
    }
  }

  if (content === null) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Unable to locate server/images.json');
  }

  const raw = JSON.parse(content) as GalleryManifest | GalleryItem[];
  cachedManifest = normalizeManifest(raw);
  cachedAt = now;
  return cachedManifest;
}

export interface ServerDrawPayload {
  deckName: string;
  subtitle: string;
  batchSize: number;
  totalCount: number;
  cycleCompleted: boolean;
  items: GalleryItem[];
}

/**
 * Mask origin image URLs behind `/api/image?id=...` by default so even F12 DevTools
 * cannot inspect your raw R2 / Cloudinary / storage origin URLs.
 * Set `MASK_IMAGE_URLS=false` in Vercel env if you prefer direct CDN URLs.
 */
function shouldMaskImageUrls(): boolean {
  const flag = process.env.MASK_IMAGE_URLS;
  if (flag === undefined) return true;
  return flag.toLowerCase() !== 'false' && flag !== '0';
}

function sanitizeClientItem(item: GalleryItem): GalleryItem {
  if (!shouldMaskImageUrls()) {
    return item;
  }
  const encodedId = encodeURIComponent(item.id);
  return {
    ...item,
    url: `/api/image?id=${encodedId}&variant=full`,
    thumbnailUrl: `/api/image?id=${encodedId}&variant=thumb`,
  };
}

/** Draw a non-repeating random batch server-side; never exposes the full manifest. */
export async function drawServerBatch(options: {
  seenIds?: string[];
  currentBatchIds?: string[];
  requestedSize?: number;
}): Promise<ServerDrawPayload> {
  const manifest = await loadPrivateManifest();
  const allItems = manifest.items;
  const batchSize = Math.max(
    1,
    Math.min(options.requestedSize ?? manifest.batchSize ?? 6, allItems.length || 1, 10)
  );

  if (allItems.length === 0) {
    return {
      deckName: manifest.deckName ?? 'Lumina Deck',
      subtitle: manifest.subtitle ?? '光棱卡册',
      batchSize,
      totalCount: 0,
      cycleCompleted: false,
      items: [],
    };
  }

  const seenSet = new Set(options.seenIds ?? []);
  const currentSet = new Set(options.currentBatchIds ?? []);

  const unseen = shuffleArray(allItems.filter((item) => !seenSet.has(item.id)));

  let selected: GalleryItem[];
  let cycleCompleted = false;

  if (unseen.length >= batchSize) {
    selected = unseen.slice(0, batchSize);
    cycleCompleted = seenSet.size + selected.length >= allItems.length;
  } else {
    const pickedIds = new Set(unseen.map((item) => item.id));
    const refillPool = shuffleArray(
      allItems.filter((item) => !pickedIds.has(item.id) && !currentSet.has(item.id))
    );
    const backupPool = shuffleArray(
      allItems.filter((item) => !pickedIds.has(item.id) && currentSet.has(item.id))
    );
    const needed = batchSize - unseen.length;
    selected = [...unseen, ...[...refillPool, ...backupPool].slice(0, needed)];
    cycleCompleted = true;
  }

  return {
    deckName: manifest.deckName ?? 'Lumina Deck',
    subtitle: manifest.subtitle ?? '光棱卡册',
    batchSize,
    totalCount: allItems.length,
    cycleCompleted,
    items: selected.map(sanitizeClientItem),
  };
}

function optimizeCloudinaryOrigin(rawUrl: string, variant: 'full' | 'thumb'): string {
  if (!rawUrl.includes('res.cloudinary.com/') || !rawUrl.includes('/image/upload/')) {
    return rawUrl;
  }
  const afterUpload = rawUrl.split('/image/upload/')[1] ?? '';
  // Skip if user already specified explicit Cloudinary transforms
  if (!/^v\d+\//.test(afterUpload)) {
    return rawUrl;
  }
  const transform = variant === 'thumb' ? 'f_auto,q_auto,c_limit,w_1400' : 'f_auto,q_auto';
  return rawUrl.replace('/image/upload/', `/image/upload/${transform}/`);
}

/** Look up a single trusted image origin URL by manifest ID (SSRF-safe allowlist). */
export async function resolveTrustedImageUrl(
  id: string,
  variant: 'full' | 'thumb'
): Promise<string | null> {
  const manifest = await loadPrivateManifest();
  const item = manifest.items.find((entry) => entry.id === id);
  if (!item) return null;
  const chosen = variant === 'thumb' ? item.thumbnailUrl || item.url : item.url;
  return optimizeCloudinaryOrigin(chosen, variant);
}
