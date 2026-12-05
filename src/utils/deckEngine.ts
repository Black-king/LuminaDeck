import type { DrawBatchResult, GalleryItem } from '../types/gallery';

const FALLBACK_PALETTES: Array<[string, string]> = [
  ['#6366f1', '#ec4899'],
  ['#0ea5e9', '#8b5cf6'],
  ['#f59e0b', '#ef4444'],
  ['#10b981', '#06b6d4'],
  ['#a855f7', '#3b82f6'],
  ['#f43f5e', '#fb923c'],
];

/** Fisher-Yates unbiased shuffle */
export function shuffleArray<T>(source: readonly T[]): T[] {
  const arr = [...source];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Draw a fresh batch of images without repeating previously seen ones
 * until the full gallery has been explored.
 */
export function drawNextBatch(
  allItems: readonly GalleryItem[],
  seenIds: readonly string[],
  batchSize: number,
  currentBatchIds: readonly string[] = []
): DrawBatchResult {
  if (allItems.length === 0) {
    return { batch: [], nextSeenIds: [], cycleCompleted: false };
  }

  const effectiveSize = Math.min(batchSize, allItems.length);
  const seenSet = new Set(seenIds);
  const currentSet = new Set(currentBatchIds);

  const unseen = shuffleArray(allItems.filter((item) => !seenSet.has(item.id)));

  if (unseen.length >= effectiveSize) {
    const batch = unseen.slice(0, effectiveSize);
    const nextSeenIds = [...seenSet, ...batch.map((item) => item.id)];
    const cycleCompleted = nextSeenIds.length >= allItems.length;
    return { batch, nextSeenIds, cycleCompleted };
  }

  const pickedIds = new Set(unseen.map((item) => item.id));
  const refillPool = shuffleArray(
    allItems.filter((item) => !pickedIds.has(item.id) && !currentSet.has(item.id))
  );
  const backupPool = shuffleArray(
    allItems.filter((item) => !pickedIds.has(item.id) && currentSet.has(item.id))
  );

  const needed = effectiveSize - unseen.length;
  const refill = [...refillPool, ...backupPool].slice(0, needed);
  const batch = [...unseen, ...refill];

  return {
    batch,
    nextSeenIds: batch.map((item) => item.id),
    cycleCompleted: true,
  };
}

/** Resolve deterministic ambient colors if an external image item does not specify them */
export function resolveAmbientPalette(item?: GalleryItem | null): [string, string] {
  if (!item) {
    return ['#6366f1', '#ec4899'];
  }
  if (item.accentColor && item.secondaryColor) {
    return [item.accentColor, item.secondaryColor];
  }
  let hash = 0;
  for (let i = 0; i < item.id.length; i += 1) {
    hash = (hash * 31 + item.id.charCodeAt(i)) >>> 0;
  }
  const [fallbackA, fallbackB] = FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
  return [item.accentColor ?? fallbackA, item.secondaryColor ?? fallbackB];
}

/** Parse declared ratio string like "9:16", "16:9", "21:9", "4:5" into numeric width/height */
export function parseAspectRatio(ratioStr?: string): number | null {
  if (!ratioStr) return null;
  const cleaned = ratioStr.trim().replace(/\s+/g, '');
  const parts = cleaned.split(/[:/xX]/);
  if (parts.length === 2) {
    const w = Number(parts[0]);
    const h = Number(parts[1]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return w / h;
    }
  }
  const numeric = Number(cleaned);
  if (Number.isFinite(numeric) && numeric > 0.2 && numeric < 5) {
    return numeric;
  }
  return null;
}

/** Format a numeric ratio cleanly into a friendly standard label (9:16, 16:9, 21:9, etc.) */
export function formatAspectLabel(ratio: number, declared?: string): string {
  if (declared && /^\d+\s*:\s*\d+$/.test(declared.trim())) {
    return declared.trim().replace(/\s+/g, '');
  }
  const presets: Array<{ label: string; value: number }> = [
    { label: '9:16', value: 9 / 16 },
    { label: '2:3', value: 2 / 3 },
    { label: '3:4', value: 3 / 4 },
    { label: '4:5', value: 4 / 5 },
    { label: '1:1', value: 1 },
    { label: '4:3', value: 4 / 3 },
    { label: '3:2', value: 3 / 2 },
    { label: '16:9', value: 16 / 9 },
    { label: '21:9', value: 21 / 9 },
  ];

  let closest = presets[0];
  let bestDiff = Math.abs(ratio - closest.value);
  for (const preset of presets) {
    const diff = Math.abs(ratio - preset.value);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = preset;
    }
  }

  if (bestDiff <= 0.14) {
    return closest.label;
  }
  return ratio >= 1 ? `${ratio.toFixed(1)}:1` : `1:${(1 / ratio).toFixed(1)}`;
}

/**
 * Compute optimal stage card width & height for any aspect ratio (9:16, 16:9, 21:9, etc.)
 * so every image fills the stage generously without cropping or overflowing the viewport.
 */
export function computeAdaptiveCardSize(
  aspectRatio: number,
  viewportWidth: number,
  viewportHeight: number
): { width: number; height: number } {
  const safeRatio = Math.max(0.45, Math.min(aspectRatio || 16 / 9, 2.75));
  const isCompact = viewportWidth < 768;

  // Pure viewport-driven sizing: adapts automatically to any monitor (laptop, 1080p, 2K, 4K, ultrawide)
  const horizontalReserve = isCompact ? 32 : Math.round(Math.max(140, viewportWidth * 0.1));
  const verticalReserve = isCompact ? 242 : 254;

  const maxW = Math.max(280, viewportWidth - horizontalReserve);
  const maxH = Math.max(
    280,
    Math.min(viewportHeight - verticalReserve, Math.round(viewportHeight * 0.76))
  );

  // Start from full available height, clamp to maxW
  let height = maxH;
  let width = height * safeRatio;

  if (width > maxW) {
    width = maxW;
    height = width / safeRatio;
  }

  // Ensure ultra-wide 21:9 cards remain comfortably tall on smaller screens
  const minHeight = isCompact ? 190 : 300;
  if (height < minHeight) {
    height = Math.min(minHeight, maxH);
    width = Math.min(height * safeRatio, maxW);
  }

  return {
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** Warm browser image cache, track loaded state synchronously, and record natural aspect ratios */
const preloadedUrls = new Set<string>();
const loadedImageUrls = new Set<string>();
const naturalRatioCache = new Map<string, number>();

export function markImageLoaded(url?: string): void {
  if (url) loadedImageUrls.add(url);
}

export function isImageLoaded(url?: string): boolean {
  return Boolean(url && loadedImageUrls.has(url));
}

export function getCachedNaturalRatio(url?: string): number | null {
  if (!url) return null;
  return naturalRatioCache.get(url) ?? null;
}

export function cacheNaturalRatio(url: string, width: number, height: number): number | null {
  if (!url || width <= 0 || height <= 0) return null;
  const ratio = width / height;
  naturalRatioCache.set(url, ratio);
  loadedImageUrls.add(url);
  return ratio;
}

export function preloadImages(items: readonly GalleryItem[]): void {
  if (typeof window === 'undefined') return;
  for (const item of items) {
    const target = item.thumbnailUrl || item.url;
    if (!target || preloadedUrls.has(target)) continue;
    preloadedUrls.add(target);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      loadedImageUrls.add(target);
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        naturalRatioCache.set(target, img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = target;
  }
}

export interface ProbedImageInfo {
  aspectRatio: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Extract accurate dominant ambient primary & secondary hex colors from an image
 * using quantized canvas pixel clustering. Handles both vivid artworks and
 * monochrome/silver/charcoal illustrations faithfully.
 */
function extractPaletteFromImage(img: HTMLImageElement): [string, string] | null {
  try {
    const sampleSize = 48;
    const canvas = document.createElement('canvas');
    canvas.width = sampleSize;
    canvas.height = sampleSize;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
    const { data } = ctx.getImageData(0, 0, sampleSize, sampleSize);

    interface Bucket {
      rSum: number;
      gSum: number;
      bSum: number;
      count: number;
    }

    const buckets = new Map<string, Bucket>();
    let totalValid = 0;
    let colorfulPixels = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const [, s, l] = rgbToHsl(r, g, b);

      // Skip extreme pure black/white glare unless needed
      if (l < 0.05 || l > 0.96) continue;
      totalValid += 1;
      if (s > 0.16) colorfulPixels += 1;

      const qr = Math.floor(r / 20);
      const qg = Math.floor(g / 20);
      const qb = Math.floor(b / 20);
      const key = `${qr},${qg},${qb}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.rSum += r;
        existing.gSum += g;
        existing.bSum += b;
        existing.count += 1;
      } else {
        buckets.set(key, { rSum: r, gSum: g, bSum: b, count: 1 });
      }
    }

    if (buckets.size === 0 || totalValid === 0) return null;

    const isMonochrome = colorfulPixels / totalValid < 0.12;

    const candidates = Array.from(buckets.values()).map((bucket) => {
      const r = bucket.rSum / bucket.count;
      const g = bucket.gSum / bucket.count;
      const b = bucket.bSum / bucket.count;
      const [h, s, l] = rgbToHsl(r, g, b);
      // Prefer luminous midtones that actually glow nicely on a dark obsidian backdrop
      const lightnessWeight = 1 - Math.abs(l - 0.52) * 1.15;
      const score = isMonochrome
        ? Math.pow(bucket.count, 0.72) * Math.max(0.2, lightnessWeight)
        : Math.pow(bucket.count, 0.62) * (0.28 + s * 2.1) * Math.max(0.25, lightnessWeight);
      return { r, g, b, h, s, l, count: bucket.count, score };
    });

    candidates.sort((a, b) => b.score - a.score);
    const top = candidates[0];

    // Pick a distinct secondary color (sufficient RGB or luminance separation)
    let second = candidates[1] ?? top;
    for (let i = 1; i < candidates.length; i += 1) {
      const cand = candidates[i];
      const dist = Math.hypot(cand.r - top.r, cand.g - top.g, cand.b - top.b);
      if (dist >= (isMonochrome ? 36 : 70)) {
        second = cand;
        break;
      }
    }

    if (isMonochrome) {
      // Keep faithful monochrome/slate tone, nudged gently so ambient glow stays visible on dark UI
      const primaryL = Math.max(0.42, Math.min(0.72, top.l));
      const secondaryL =
        Math.abs(second.l - top.l) > 0.12
          ? Math.max(0.26, Math.min(0.58, second.l))
          : Math.max(0.24, primaryL - 0.2);
      return [
        hslToHex(top.h, Math.min(top.s, 0.14), primaryL),
        hslToHex(second.h, Math.min(second.s, 0.12), secondaryL),
      ];
    }

    const primaryHex = hslToHex(
      top.h,
      Math.max(0.22, Math.min(0.88, top.s)),
      Math.max(0.38, Math.min(0.68, top.l))
    );
    const secondaryHex = hslToHex(
      second.h,
      Math.max(0.2, Math.min(0.86, second.s)),
      Math.max(0.32, Math.min(0.66, second.l))
    );
    return [primaryHex, secondaryHex];
  } catch {
    // Canvas tainted by CORS on hosts without Access-Control-Allow-Origin
    return null;
  }
}

/**
 * Probe an external image URL to detect BOTH its standard aspect ratio (9:16 / 16:9 / 21:9)
 * AND its real dominant ambient colors via Canvas pixel sampling.
 */
export function probeImageMetadata(url: string): Promise<ProbedImageInfo> {
  return new Promise((resolve) => {
    const trimmed = url.trim();
    if (typeof window === 'undefined' || !trimmed) {
      resolve({ aspectRatio: null, primaryColor: null, secondaryColor: null });
      return;
    }

    const tryLoad = (useCors: boolean) => {
      const img = new Image();
      if (useCors) {
        img.crossOrigin = 'anonymous';
      }
      const timer = window.setTimeout(() => {
        resolve({ aspectRatio: null, primaryColor: null, secondaryColor: null });
      }, 8000);

      img.onload = () => {
        window.clearTimeout(timer);
        let aspectRatio: string | null = null;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          const ratio = img.naturalWidth / img.naturalHeight;
          naturalRatioCache.set(trimmed, ratio);
          aspectRatio = formatAspectLabel(ratio);
        }
        const palette = useCors ? extractPaletteFromImage(img) : null;
        resolve({
          aspectRatio,
          primaryColor: palette?.[0] ?? null,
          secondaryColor: palette?.[1] ?? null,
        });
      };

      img.onerror = () => {
        window.clearTimeout(timer);
        if (useCors) {
          // Retry without CORS so at least aspect ratio can still be measured
          tryLoad(false);
        } else {
          resolve({ aspectRatio: null, primaryColor: null, secondaryColor: null });
        }
      };

      img.src = trimmed;
    };

    tryLoad(true);
  });
}

/** Backward-compatible helper returning only the probed aspect ratio label */
export async function probeImageAspectRatio(url: string): Promise<string | null> {
  const info = await probeImageMetadata(url);
  return info.aspectRatio;
}
