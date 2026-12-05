import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GalleryItem } from '../types/gallery';

const STORAGE_KEY = 'lumina-deck:favorites:v2';

function readStoredFavorites(): GalleryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is GalleryItem =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.url === 'string')
    );
  } catch {
    return [];
  }
}

/**
 * Persist favorited artwork snapshots directly in localStorage so Favorites work
 * seamlessly even when the server hides the full gallery manifest.
 */
export function useFavorites() {
  const [favoriteItems, setFavoriteItems] = useState<GalleryItem[]>(() => readStoredFavorites());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(favoriteItems));
    } catch {
      // Ignore storage quota errors in private browsing
    }
  }, [favoriteItems]);

  const favoriteSet = useMemo(
    () => new Set(favoriteItems.map((item) => item.id)),
    [favoriteItems]
  );

  const isFavorite = useCallback((id: string) => favoriteSet.has(id), [favoriteSet]);

  const toggleFavorite = useCallback((item: GalleryItem): boolean => {
    let added = false;
    setFavoriteItems((prev) => {
      if (prev.some((existing) => existing.id === item.id)) {
        added = false;
        return prev.filter((existing) => existing.id !== item.id);
      }
      added = true;
      return [item, ...prev];
    });
    return added;
  }, []);

  const removeFavorite = useCallback((id: string) => {
    setFavoriteItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearFavorites = useCallback(() => {
    setFavoriteItems([]);
  }, []);

  return {
    favoriteItems,
    favoriteCount: favoriteItems.length,
    isFavorite,
    toggleFavorite,
    removeFavorite,
    clearFavorites,
  };
}
