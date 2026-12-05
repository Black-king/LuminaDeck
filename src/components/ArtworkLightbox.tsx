import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Heart,
  RotateCcw,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import type { GalleryItem } from '../types/gallery';
import { resolveAmbientPalette } from '../utils/deckEngine';

interface ArtworkLightboxProps {
  items: GalleryItem[];
  currentIndex: number | null;
  isFavorite: (id: string) => boolean;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
  onToggleFavorite: (item: GalleryItem) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const DEFAULT_ZOOM_IN = 2.2;

export function ArtworkLightbox({
  items,
  currentIndex,
  isFavorite,
  onClose,
  onNavigate,
  onToggleFavorite,
}: ArtworkLightboxProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [copied, setCopied] = useState(false);

  const frameRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragOriginRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
    moved: boolean;
  } | null>(null);

  const isOpen = currentIndex !== null && items[currentIndex] !== undefined;
  const item = isOpen ? items[currentIndex] : null;
  const isZoomed = zoom > 1.01;

  const clampPan = useCallback((nextX: number, nextY: number, scale: number) => {
    if (scale <= 1.01) return { x: 0, y: 0 };
    const frame = frameRef.current;
    const img = imgRef.current;
    if (!frame || !img) {
      const fallbackLimit = 360 * (scale - 1);
      return {
        x: Math.max(-fallbackLimit, Math.min(fallbackLimit, nextX)),
        y: Math.max(-fallbackLimit, Math.min(fallbackLimit, nextY)),
      };
    }

    const frameRect = frame.getBoundingClientRect();
    const baseW = img.offsetWidth || frameRect.width;
    const baseH = img.offsetHeight || frameRect.height;

    const scaledW = baseW * scale;
    const scaledH = baseH * scale;

    const maxPanX = Math.max(0, (scaledW - frameRect.width) / 2 + 48);
    const maxPanY = Math.max(0, (scaledH - frameRect.height) / 2 + 48);

    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, nextX)),
      y: Math.max(-maxPanY, Math.min(maxPanY, nextY)),
    };
  }, []);

  const applyZoom = useCallback(
    (nextScaleRaw: number) => {
      const nextScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(nextScaleRaw.toFixed(2))));
      setZoom(nextScale);
      setPan((prev) => clampPan(prev.x, prev.y, nextScale));
    },
    [clampPan]
  );

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsPanning(false);
    dragOriginRef.current = null;
  }, []);

  useEffect(() => {
    resetView();
    setCopied(false);
  }, [currentIndex, resetView]);

  useEffect(() => {
    if (!isOpen || currentIndex === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        e.preventDefault();
        onNavigate((currentIndex + 1) % items.length);
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        e.preventDefault();
        onNavigate((currentIndex - 1 + items.length) % items.length);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        applyZoom(zoom + 0.45);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        applyZoom(zoom - 0.45);
      } else if (e.key === '0') {
        e.preventDefault();
        resetView();
      } else if ((e.key === 'f' || e.key === 'F') && item) {
        e.preventDefault();
        onToggleFavorite(item);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    applyZoom,
    currentIndex,
    isOpen,
    item,
    items.length,
    onClose,
    onNavigate,
    onToggleFavorite,
    resetView,
    zoom,
  ]);

  const handleWheelZoom = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const step = e.deltaY < 0 ? 0.32 : -0.32;
      applyZoom(zoom + step);
    },
    [applyZoom, zoom]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      if (!isZoomed) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsPanning(true);
      dragOriginRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originPanX: pan.x,
        originPanY: pan.y,
        moved: false,
      };
    },
    [isZoomed, pan.x, pan.y]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const origin = dragOriginRef.current;
      if (!origin || origin.pointerId !== e.pointerId) return;
      const dx = e.clientX - origin.startX;
      const dy = e.clientY - origin.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        origin.moved = true;
      }
      setPan(clampPan(origin.originPanX + dx, origin.originPanY + dy, zoom));
    },
    [clampPan, zoom]
  );

  const handlePointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragOriginRef.current = null;
    setIsPanning(false);
  }, []);

  const handleFrameDoubleClick = useCallback(() => {
    if (isZoomed) {
      resetView();
    } else {
      applyZoom(DEFAULT_ZOOM_IN);
    }
  }, [applyZoom, isZoomed, resetView]);

  const handleFrameClick = useCallback(() => {
    // Only single-click zoom in when at 1x; when zoomed, dragging pans cleanly without accidental reset
    if (!isZoomed) {
      applyZoom(DEFAULT_ZOOM_IN);
    }
  }, [applyZoom, isZoomed]);

  const handleCopyPrompt = async () => {
    if (!item?.prompt) return;
    try {
      await navigator.clipboard.writeText(item.prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const [accentPrimary, accentSecondary] = resolveAmbientPalette(item);
  const fav = item ? isFavorite(item.id) : false;

  return (
    <AnimatePresence>
      {isOpen && item && currentIndex !== null && (
        <motion.div
          className="lightbox-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={`全屏预览：${item.title}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24 }}
          onClick={onClose}
          style={{
            background: `radial-gradient(circle at 38% 50%, ${accentPrimary}26 0%, rgba(6, 7, 12, 0.94) 68%)`,
          }}
        >
          {/* Close button */}
          <button
            type="button"
            className="lightbox-close-btn"
            onClick={onClose}
            aria-label="关闭全屏预览 (Esc)"
          >
            <X size={20} />
          </button>

          {/* Main container */}
          <motion.div
            className="lightbox-shell"
            initial={{ scale: 0.94, y: 18, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.96, y: 12, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Visual canvas with multi-level zoom + grab-hand panning */}
            <div className="lightbox-media-pane" onWheel={handleWheelZoom}>
              {items.length > 1 && (
                <button
                  type="button"
                  className="lightbox-nav-btn lightbox-nav-prev"
                  onClick={() => onNavigate((currentIndex - 1 + items.length) % items.length)}
                  aria-label="上一张作品"
                >
                  <ChevronLeft size={22} />
                </button>
              )}

              <div
                ref={frameRef}
                className={`lightbox-image-frame ${
                  isZoomed ? (isPanning ? 'is-panning' : 'is-zoomed') : ''
                }`}
                onClick={handleFrameClick}
                onDoubleClick={handleFrameDoubleClick}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={handlePointerEnd}
                title={
                  isZoomed
                    ? '按住拖拽上下左右平移 · 滚轮缩放 · 双击还原'
                    : '点击或滚轮放大欣赏细节'
                }
              >
                <img
                  ref={imgRef}
                  key={item.id}
                  src={item.url}
                  alt={item.title}
                  className={`lightbox-image ${isPanning ? 'is-panning' : ''}`}
                  style={{
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  }}
                  draggable={false}
                />
              </div>

              {items.length > 1 && (
                <button
                  type="button"
                  className="lightbox-nav-btn lightbox-nav-next"
                  onClick={() => onNavigate((currentIndex + 1) % items.length)}
                  aria-label="下一张作品"
                >
                  <ChevronRight size={22} />
                </button>
              )}

              {/* Zoom control bar */}
              <div
                className="lightbox-zoom-bar"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="lightbox-zoom-step-btn"
                  onClick={() => applyZoom(zoom - 0.5)}
                  disabled={zoom <= MIN_ZOOM}
                  aria-label="缩小 (-)"
                  title="缩小 (-)"
                >
                  <ZoomOut size={15} />
                </button>

                <span className="lightbox-zoom-readout">
                  {Math.round(zoom * 100)}%
                </span>

                <button
                  type="button"
                  className="lightbox-zoom-step-btn"
                  onClick={() => applyZoom(zoom + 0.5)}
                  disabled={zoom >= MAX_ZOOM}
                  aria-label="放大 (+)"
                  title="放大 (+)"
                >
                  <ZoomIn size={15} />
                </button>

                {isZoomed ? (
                  <button
                    type="button"
                    className="lightbox-zoom-reset-btn"
                    onClick={resetView}
                    title="还原尺寸 (0 / 双击)"
                  >
                    <RotateCcw size={13} />
                    <span>还原</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="lightbox-zoom-reset-btn"
                    onClick={() => applyZoom(DEFAULT_ZOOM_IN)}
                  >
                    <span>放大细节</span>
                  </button>
                )}
              </div>
            </div>

            {/* Artwork info & AI prompt panel */}
            <aside className="lightbox-info-pane">
              <div className="lightbox-info-top">
                <div className="lightbox-badges">
                  {item.category && <Badge label={item.category} variant="purple" />}
                  {item.model && <Badge label={item.model} variant="cyan" />}
                </div>

                <h2 className="lightbox-title">{item.title}</h2>
                {item.subtitle && <p className="lightbox-subtitle">{item.subtitle}</p>}

                <div className="lightbox-meta-row">
                  <span>
                    第 {currentIndex + 1} / {items.length} 张
                  </span>
                  {item.createdAt && <span>创作于 {item.createdAt}</span>}
                </div>

                {/* Color swatch preview */}
                <div className="lightbox-palette">
                  <span className="lightbox-section-label">氛围主色</span>
                  <div className="lightbox-swatches">
                    <span
                      className="swatch-dot"
                      style={{ backgroundColor: accentPrimary }}
                      title={accentPrimary}
                    />
                    <span
                      className="swatch-dot"
                      style={{ backgroundColor: accentSecondary }}
                      title={accentSecondary}
                    />
                  </div>
                </div>

                {/* Optional AI Prompt block */}
                {item.prompt && (
                  <div className="lightbox-prompt-box">
                    <div className="lightbox-prompt-header">
                      <span className="lightbox-section-label">
                        <Sparkles size={13} />
                        Prompt 提示词
                      </span>
                      <button
                        type="button"
                        className="prompt-copy-btn"
                        onClick={handleCopyPrompt}
                      >
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copied ? '已复制' : '复制'}</span>
                      </button>
                    </div>
                    <p className="lightbox-prompt-text">{item.prompt}</p>
                  </div>
                )}
              </div>

              <div className="lightbox-info-actions">
                <button
                  type="button"
                  className={`lightbox-primary-btn ${fav ? 'is-favorited' : ''}`}
                  onClick={() => onToggleFavorite(item)}
                >
                  <Heart size={16} fill={fav ? 'currentColor' : 'none'} />
                  <span>{fav ? '已收藏到卡册' : '收藏此作品'}</span>
                </button>

                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="lightbox-secondary-btn"
                >
                  <ExternalLink size={16} />
                  <span>新窗口打开原图</span>
                </a>
              </div>
            </aside>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
