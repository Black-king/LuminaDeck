import { motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  Heart,
  Shuffle,
} from 'lucide-react';
import type { GalleryItem } from '../types/gallery';
import { markImageLoaded, parseAspectRatio, resolveAmbientPalette } from '../utils/deckEngine';

interface DeckControlsProps {
  batch: GalleryItem[];
  activeIndex: number;
  isShuffling: boolean;
  isCurrentFavorited: boolean;
  isFavorite: (id: string) => boolean;
  onPrev: () => void;
  onNext: () => void;
  onShuffle: () => void;
  onSelectIndex: (index: number) => void;
  onToggleCurrentFavorite: () => void;
  onOpenCurrentLightbox: () => void;
  onRegisterThumb?: (index: number, el: HTMLButtonElement | null) => void;
}

/** Match each thumbnail's visual silhouette to its real orientation (9:16 / 16:9 / 21:9) */
function getThumbDimensions(item: GalleryItem, isActive: boolean): { width: number; height: number } {
  const ratio = parseAspectRatio(item.aspectRatio) ?? 1.4;
  const baseHeight = isActive ? 46 : 40;
  if (ratio < 0.8) {
    // 9:16 portrait silhouette
    return { width: isActive ? 32 : 28, height: baseHeight };
  }
  if (ratio > 2.0) {
    // 21:9 ultrawide cinema silhouette
    return { width: isActive ? 82 : 66, height: baseHeight };
  }
  // 16:9 / standard landscape silhouette
  return { width: isActive ? 68 : 54, height: baseHeight };
}

export function DeckControls({
  batch,
  activeIndex,
  isShuffling,
  isCurrentFavorited,
  isFavorite,
  onPrev,
  onNext,
  onShuffle,
  onSelectIndex,
  onToggleCurrentFavorite,
  onOpenCurrentLightbox,
  onRegisterThumb,
}: DeckControlsProps) {
  const activeItem = batch[activeIndex];
  const [accentPrimary, accentSecondary] = resolveAmbientPalette(activeItem);

  return (
    <div className="deck-dock">
      {/* Orientation-aware mini thumbnail filmstrip */}
      <div className="deck-strip" role="tablist" aria-label="当前卡组缩略图">
        {batch.map((item, idx) => {
          const isActive = idx === activeIndex;
          const fav = isFavorite(item.id);
          const dims = getThumbDimensions(item, isActive);

          return (
            <button
              key={item.id}
              ref={(el) => onRegisterThumb?.(idx, el)}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={`查看第 ${idx + 1} 张：${item.title}${item.aspectRatio ? ` (${item.aspectRatio})` : ''}`}
              className={`deck-thumb ${isActive ? 'is-active' : ''}`}
              onClick={() => onSelectIndex(idx)}
              style={{
                width: `${dims.width}px`,
                height: `${dims.height}px`,
                ...(isActive
                  ? {
                      borderColor: `${accentPrimary}dd`,
                      boxShadow: `0 0 20px ${accentPrimary}77`,
                    }
                  : {}),
              }}
            >
              <img
                src={item.thumbnailUrl || item.url}
                alt=""
                draggable={false}
                onLoad={() => markImageLoaded(item.thumbnailUrl || item.url)}
                className="deck-thumb-img"
              />
              {fav && <span className="deck-thumb-fav-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      {/* Primary tactile control bar */}
      <div className="deck-action-bar">
        <button
          type="button"
          className="dock-circle-btn"
          onClick={onPrev}
          aria-label="上一张 (←)"
          title="上一张 (← / 滚轮向上)"
        >
          <ChevronLeft size={20} />
        </button>

        <button
          type="button"
          className={`dock-circle-btn ${isCurrentFavorited ? 'is-favorited' : ''}`}
          onClick={onToggleCurrentFavorite}
          aria-label={isCurrentFavorited ? '取消收藏 (F)' : '收藏当前作品 (F)'}
          title={isCurrentFavorited ? '已收藏 (F)' : '收藏当前作品 (F)'}
        >
          <Heart size={18} fill={isCurrentFavorited ? 'currentColor' : 'none'} />
        </button>

        {/* Centerpiece Shuffle Button */}
        <motion.button
          type="button"
          className="shuffle-cta-btn"
          onClick={onShuffle}
          whileHover={{ scale: 1.035 }}
          whileTap={{ scale: 0.95 }}
          disabled={isShuffling}
          aria-label="随机换一批图片 (Space / R)"
          title="随机抽取全新一组作品 (Space / R)"
          style={{
            background: `linear-gradient(135deg, ${accentPrimary}eb 0%, ${accentSecondary}eb 100%)`,
            boxShadow: `0 12px 34px -8px ${accentPrimary}94, inset 0 1px 0 rgba(255,255,255,0.36)`,
          }}
        >
          <motion.span
            className="shuffle-cta-icon"
            animate={isShuffling ? { rotate: 360 } : { rotate: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >
            <Shuffle size={17} />
          </motion.span>
          <span className="shuffle-cta-label">随机换一批</span>
          <kbd className="shuffle-cta-kbd">Space</kbd>
        </motion.button>

        <button
          type="button"
          className="dock-circle-btn"
          onClick={onOpenCurrentLightbox}
          aria-label="全屏查看 (Enter)"
          title="全屏沉浸灯箱 (Enter)"
        >
          <Expand size={18} />
        </button>

        <button
          type="button"
          className="dock-circle-btn"
          onClick={onNext}
          aria-label="下一张 (→)"
          title="下一张 (→ / 滚轮向下)"
        >
          <ChevronRight size={20} />
        </button>
      </div>
    </div>
  );
}
