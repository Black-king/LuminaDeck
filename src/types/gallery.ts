export interface GalleryItem {
  id: string;
  title: string;
  subtitle?: string;
  url: string;
  thumbnailUrl?: string;
  /** Primary hex color for ambient glow background (optional, auto-fallback if omitted) */
  accentColor?: string;
  /** Secondary hex color for layered ambient aurora (optional) */
  secondaryColor?: string;
  category?: string;
  /** Optional AI generation metadata — displayed cleanly inside fullscreen Lightbox */
  model?: string;
  prompt?: string;
  aspectRatio?: string;
  createdAt?: string;
}

export interface GalleryManifest {
  deckName?: string;
  subtitle?: string;
  batchSize?: number;
  items: GalleryItem[];
}

export interface DrawBatchResult {
  batch: GalleryItem[];
  nextSeenIds: string[];
  cycleCompleted: boolean;
}
