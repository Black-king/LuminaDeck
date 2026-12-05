import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
  type PanInfo,
} from 'framer-motion';
import { ChevronLeft, ChevronRight, Heart, Sparkles } from 'lucide-react';
import type { GalleryItem } from '../types/gallery';
import {
  cacheNaturalRatio,
  computeAdaptiveCardSize,
  formatAspectLabel,
  getCachedNaturalRatio,
  isImageLoaded,
  markImageLoaded,
  parseAspectRatio,
  resolveAmbientPalette,
} from '../utils/deckEngine';

export interface CardLaunchVector {
  fromX: number;
  fromY: number;
  fromScale: number;
  /** -1 = fling LEFT (切左边卡片往左甩), +1 = fling RIGHT (切右边卡片往右甩) */
  flingXDir: -1 | 1;
}

export interface CardDeckProps {
  batch: GalleryItem[];
  activeIndex: number;
  dealVersion: number;
  isShuffling: boolean;
  isFavorite: (id: string) => boolean;
  getThumbRect: (index: number) => DOMRect | null;
  onNext: (flingXDir?: -1 | 1) => void;
  onPrev: (flingXDir?: -1 | 1) => void;
  onSelectIndex: (index: number) => void;
  onToggleFavorite: (item: GalleryItem) => void;
  flingXDir: -1 | 1;
}

interface HeartBurst {
  id: number;
  x: number;
  y: number;
}

/**
 * Directional 3D curved launch from the exact bottom thumbnail slot into center stage,
 * and bold directional 3D fling on exit (切左往左甩 / 切右往右甩).
 */
const activeCardVariants = {
  initial: (vec: CardLaunchVector) => ({
    x: vec.fromX,
    y: vec.fromY,
    scale: vec.fromScale,
    rotateZ: vec.flingXDir < 0 ? -16 : 16,
    rotateY: vec.flingXDir < 0 ? 32 : -32,
    opacity: 0.48,
  }),
  animate: (vec: CardLaunchVector) => {
    const curveSide = vec.flingXDir < 0 ? -1 : 1;
    const arcPush = curveSide * Math.max(70, Math.abs(vec.fromX) * 0.48);
    const midX = vec.fromX * 0.42 + arcPush;
    const midY = vec.fromY * 0.34 - 18;

    return {
      x: [vec.fromX, midX, 0],
      y: [vec.fromY, midY, 0],
      scale: [vec.fromScale, 0.78, 1],
      rotateZ: [curveSide * 16, curveSide * 6, 0],
      rotateY: [-curveSide * 32, -curveSide * 10, 0],
      opacity: [0.58, 1, 1],
      transition: {
        duration: 0.5,
        times: [0, 0.44, 1],
        ease: [0.18, 1, 0.32, 1] as [number, number, number, number],
      },
    };
  },
  exit: (vec: CardLaunchVector) => ({
    x: vec.flingXDir * 560,
    y: -36,
    rotateZ: vec.flingXDir * 20,
    rotateY: vec.flingXDir * 30,
    scale: 0.84,
    opacity: 0,
    transition: {
      duration: 0.32,
      ease: [0.36, 0, 0.66, 0] as [number, number, number, number],
    },
  }),
};

interface ActiveCardProps {
  item: GalleryItem;
  dealVersion: number;
  launchVector: CardLaunchVector;
  isFav: boolean;
  aspectLabel: string;
  isWide: boolean;
  cardNumber: number;
  totalInBatch: number;
  onImageMeasured: (id: string, ratio: number) => void;
  onNext: (flingXDir?: -1 | 1) => void;
  onPrev: (flingXDir?: -1 | 1) => void;
  onToggleFavorite: (item: GalleryItem) => void;
}

function ActiveDeckCard({
  item,
  dealVersion,
  launchVector,
  isFav,
  aspectLabel,
  isWide,
  cardNumber,
  totalInBatch,
  onImageMeasured,
  onNext,
  onPrev,
  onToggleFavorite,
}: ActiveCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const src = item.thumbnailUrl || item.url;

  const [loaded, setLoaded] = useState(() => isImageLoaded(src));
  const [isDragging, setIsDragging] = useState(false);
  const [bursts, setBursts] = useState<HeartBurst[]>([]);
  const lastTapRef = useRef<number>(0);

  useLayoutEffect(() => {
    const el = imgRef.current;
    if (isImageLoaded(src) || (el && el.complete && el.naturalWidth > 0)) {
      markImageLoaded(src);
      setLoaded(true);
      if (el && el.naturalWidth > 0) {
        const ratio = cacheNaturalRatio(src, el.naturalWidth, el.naturalHeight);
        if (ratio) onImageMeasured(item.id, ratio);
      }
    } else {
      setLoaded(false);
    }
  }, [item.id, onImageMeasured, src]);

  // Drag physics
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const dragRotate = useTransform(dragX, [-280, 0, 280], [-14, 0, 14]);
  const nextCueOpacity = useTransform(dragX, [-130, -35, 0], [1, 0.45, 0]);
  const prevCueOpacity = useTransform(dragX, [0, 35, 130], [0, 0.45, 1]);

  // 3D pointer tilt + holographic foil angle
  const rawTiltX = useMotionValue(0);
  const rawTiltY = useMotionValue(0);
  const tiltX = useSpring(rawTiltX, { stiffness: 260, damping: 24, mass: 0.6 });
  const tiltY = useSpring(rawTiltY, { stiffness: 260, damping: 24, mass: 0.6 });

  const glareX = useSpring(50, { stiffness: 220, damping: 28 });
  const glareY = useSpring(35, { stiffness: 220, damping: 28 });
  const holoAngle = useSpring(115, { stiffness: 180, damping: 26 });
  const glareOpacity = useSpring(0, { stiffness: 240, damping: 30 });
  const holoOpacity = useSpring(0, { stiffness: 240, damping: 30 });

  const glareBackground = useMotionTemplate`radial-gradient(circle 360px at ${glareX}% ${glareY}%, rgba(255,255,255,0.24), rgba(255,255,255,0.06) 44%, transparent 72%)`;
  const holoBackground = useMotionTemplate`linear-gradient(${holoAngle}deg, transparent 18%, rgba(255, 107, 237, 0.24) 36%, rgba(86, 204, 242, 0.28) 50%, rgba(167, 243, 208, 0.22) 64%, transparent 82%)`;

  const [accentPrimary, accentSecondary] = resolveAmbientPalette(item);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isDragging || e.pointerType === 'touch') return;
      const el = cardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      const maxYaw = isWide ? 9 : 14;
      const maxPitch = isWide ? 7 : 11;
      rawTiltY.set(px * maxYaw);
      rawTiltX.set(-py * maxPitch);
      glareX.set((px + 0.5) * 100);
      glareY.set((py + 0.5) * 100);
      holoAngle.set(115 + px * 90 + py * 45);
      glareOpacity.set(1);
      holoOpacity.set(0.85);
    },
    [glareOpacity, glareX, glareY, holoAngle, holoOpacity, isDragging, isWide, rawTiltX, rawTiltY]
  );

  const handlePointerLeave = useCallback(() => {
    rawTiltX.set(0);
    rawTiltY.set(0);
    glareOpacity.set(0);
    holoOpacity.set(0);
  }, [glareOpacity, holoOpacity, rawTiltX, rawTiltY]);

  const handleDragStart = useCallback(() => {
    setIsDragging(true);
    rawTiltX.set(0);
    rawTiltY.set(0);
    glareOpacity.set(0);
    holoOpacity.set(0);
  }, [glareOpacity, holoOpacity, rawTiltX, rawTiltY]);

  const handleDragEnd = useCallback(
    (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      setIsDragging(false);
      const swipePower = Math.abs(info.offset.x) + Math.abs(info.velocity.x) * 0.18;
      if (swipePower > 125) {
        if (info.offset.x < 0) {
          onNext(-1);
        } else {
          onPrev(1);
        }
      }
    },
    [onNext, onPrev]
  );

  const spawnHeartBurst = useCallback((clientX: number, clientY: number) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const burst: HeartBurst = {
      id: Date.now() + Math.random(),
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
    setBursts((prev) => [...prev, burst]);
    window.setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== burst.id));
    }, 850);
  }, []);

  const handleCardImageDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.stopPropagation();
      spawnHeartBurst(e.clientX, e.clientY);
      if (!isFav) {
        onToggleFavorite(item);
      }
    },
    [isFav, item, onToggleFavorite, spawnHeartBurst]
  );

  const handleTouchTap = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== 'touch') return;
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        spawnHeartBurst(e.clientX, e.clientY);
        if (!isFav) {
          onToggleFavorite(item);
        }
      }
      lastTapRef.current = now;
    },
    [isFav, item, onToggleFavorite, spawnHeartBurst]
  );

  return (
    <motion.div
      ref={cardRef}
      key={`active-${dealVersion}-${item.id}`}
      className="deck-card deck-card-active"
      custom={launchVector}
      style={{
        x: dragX,
        y: dragY,
        rotateZ: dragRotate,
        rotateX: tiltX,
        rotateY: tiltY,
        zIndex: 35,
        transformPerspective: 1500,
        boxShadow: `0 36px 96px -22px rgba(0, 0, 0, 0.86), 0 0 0 1px rgba(255, 255, 255, 0.2), 0 0 54px -18px ${accentPrimary}95, 0 24px 68px -28px ${accentSecondary}75`,
      }}
      variants={activeCardVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.8}
      whileTap={{ cursor: 'grabbing', scale: 0.992 }}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handleTouchTap}
      onDoubleClick={handleCardImageDoubleClick}
    >
      {/* Animated shimmer placeholder only while decoding */}
      <div
        className={`deck-card-placeholder ${loaded ? 'is-hidden' : ''}`}
        style={{
          background: `linear-gradient(135deg, ${accentPrimary}35 0%, ${accentSecondary}25 100%)`,
        }}
      />

      {/* Full uncropped artwork matching exact natural aspect ratio */}
      <img
        ref={imgRef}
        src={src}
        alt={item.title}
        draggable={false}
        onLoad={(e) => {
          const img = e.currentTarget;
          setLoaded(true);
          const ratio = cacheNaturalRatio(src, img.naturalWidth, img.naturalHeight);
          if (ratio) onImageMeasured(item.id, ratio);
        }}
        onError={() => setLoaded(true)}
        className={`deck-card-image ${loaded ? 'is-loaded' : ''}`}
      />

      {/* Living breathing prism bevel border */}
      <div
        className="deck-card-prism-border"
        style={
          {
            '--card-accent': accentPrimary,
            '--card-secondary': accentSecondary,
          } as React.CSSProperties
        }
        aria-hidden="true"
      />
      <div className="deck-card-rim" aria-hidden="true" />

      {/* Pointer-reactive SSR holographic collector foil */}
      <motion.div
        className="deck-card-holo-foil"
        style={{
          background: holoBackground,
          opacity: holoOpacity,
        }}
      />

      {/* Specular spotlight glare overlay */}
      <motion.div
        className="deck-card-glare"
        style={{
          background: glareBackground,
          opacity: glareOpacity,
        }}
      />

      {/* SSR Landing Diagonal Light Blade Sweep (fires cleanly right as card settles) */}
      <motion.div
        key={`sweep-${dealVersion}-${item.id}`}
        className="deck-ssr-sweep"
        initial={{ x: '-140%', opacity: 0 }}
        animate={{ x: '175%', opacity: [0, 0.85, 0.85, 0] }}
        transition={{
          duration: 0.68,
          delay: 0.24,
          ease: [0.22, 1, 0.36, 1],
        }}
        style={{
          background: `linear-gradient(108deg, transparent 22%, ${accentPrimary}38 40%, rgba(255,255,255,0.52) 50%, ${accentSecondary}38 60%, transparent 78%)`,
        }}
        aria-hidden="true"
      />

      {/* Top card metadata pill bar */}
      <div className="deck-card-top-bar">
        <span className="deck-pill-badge">
          <Sparkles size={12} />
          <span>{item.category || 'AI 灵感'}</span>
        </span>
        <div className="deck-top-right-pills">
          <span className="deck-ratio-pill" title="自适应画幅比例">
            {aspectLabel}
          </span>
          <span className="deck-index-pill">
            {String(cardNumber).padStart(2, '0')} / {String(totalInBatch).padStart(2, '0')}
          </span>
        </div>
      </div>

      {/* Directional drag fling cues */}
      <motion.div className="drag-cue drag-cue-next" style={{ opacity: nextCueOpacity }}>
        下一张 →
      </motion.div>
      <motion.div className="drag-cue drag-cue-prev" style={{ opacity: prevCueOpacity }}>
        ← 上一张
      </motion.div>

      {/* Double-click floating heart bursts */}
      <AnimatePresence>
        {bursts.map((burst) => (
          <motion.div
            key={burst.id}
            className="heart-burst"
            style={{ left: burst.x, top: burst.y }}
            initial={{ scale: 0.2, opacity: 0.95, y: 0 }}
            animate={{ scale: 1.7, opacity: 0, y: -56 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.78, ease: [0.16, 1, 0.3, 1] }}
          >
            <Heart size={54} fill="#fb7185" color="#fb7185" />
          </motion.div>
        ))}
      </AnimatePresence>

      {/* Bottom glass caption overlay */}
      <div className="deck-card-footer">
        <div className="deck-card-meta">
          <h2 className="deck-card-title">{item.title}</h2>
          {item.subtitle && <p className="deck-card-subtitle">{item.subtitle}</p>}
        </div>

        <div className="deck-card-actions" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`card-icon-btn ${isFav ? 'is-favorited' : ''}`}
            aria-label={isFav ? '取消收藏' : '收藏此作品'}
            title={isFav ? '已收藏 (F)' : '收藏作品 (F)'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(item);
            }}
          >
            <Heart size={18} fill={isFav ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>
    </motion.div>
  );
}

interface WingDescriptor {
  item: GalleryItem;
  batchIdx: number;
  slot: -2 | -1 | 1 | 2;
  width: number;
  height: number;
  offsetX: number;
  rotateY: number;
  scale: number;
  opacity: number;
  zIndex: number;
}

export function CardDeck({
  batch,
  activeIndex,
  dealVersion,
  isShuffling,
  isFavorite,
  getThumbRect,
  onNext,
  onPrev,
  onSelectIndex,
  onToggleFavorite,
  flingXDir,
}: CardDeckProps) {
  const stageShellRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  const [measuredRatios, setMeasuredRatios] = useState<Record<string, number>>({});

  useEffect(() => {
    const onResize = () => {
      const vv = window.visualViewport;
      setViewport({
        w: Math.round(vv?.width ?? window.innerWidth),
        h: Math.round(vv?.height ?? window.innerHeight),
      });
    };
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  const handleImageMeasured = useCallback((id: string, ratio: number) => {
    setMeasuredRatios((prev) => {
      const existing = prev[id];
      if (existing && Math.abs(existing - ratio) < 0.01) return prev;
      return { ...prev, [id]: ratio };
    });
  }, []);

  const resolveItemRatio = useCallback(
    (item?: GalleryItem | null): number => {
      if (!item) return 16 / 9;
      const measured = measuredRatios[item.id];
      if (measured) return measured;
      const declared = parseAspectRatio(item.aspectRatio);
      if (declared) return declared;
      const cached = getCachedNaturalRatio(item.thumbnailUrl || item.url);
      if (cached) return cached;
      return 16 / 9;
    },
    [measuredRatios]
  );

  const activeItem = batch[activeIndex];
  const activeRatio = useMemo(
    () => resolveItemRatio(activeItem),
    [activeItem, resolveItemRatio]
  );

  const cardSize = useMemo(
    () => computeAdaptiveCardSize(activeRatio, viewport.w, viewport.h),
    [activeRatio, viewport.h, viewport.w]
  );

  const aspectLabel = useMemo(
    () => formatAspectLabel(activeRatio, activeItem?.aspectRatio),
    [activeItem?.aspectRatio, activeRatio]
  );

  const isWideFrame = activeRatio > 1.25;
  const [activePrimary] = resolveAmbientPalette(activeItem);

  // Exact bottom-thumbnail launch vector
  const launchVector = useMemo<CardLaunchVector>(() => {
    const stageEl = stageShellRef.current;
    const stageRect = stageEl?.getBoundingClientRect();
    const stageCx = stageRect ? stageRect.left + stageRect.width / 2 : viewport.w / 2;
    const stageCy = stageRect ? stageRect.top + stageRect.height / 2 : viewport.h * 0.44;

    const targetThumb = getThumbRect(activeIndex);
    const fallbackY = Math.round(cardSize.height * 0.56 + 68);
    const fallbackSpread = (activeIndex - (batch.length - 1) / 2) * 58;

    const fromX = targetThumb
      ? Math.round(targetThumb.left + targetThumb.width / 2 - stageCx)
      : Math.round(fallbackSpread);
    const fromY = targetThumb
      ? Math.round(targetThumb.top + targetThumb.height / 2 - stageCy)
      : fallbackY;

    const fromScale = targetThumb
      ? Math.max(0.11, Math.min(0.24, targetThumb.height / Math.max(cardSize.height, 260)))
      : 0.16;

    return {
      fromX,
      fromY,
      fromScale,
      flingXDir,
    };
  }, [activeIndex, batch.length, cardSize.height, flingXDir, getThumbRect, viewport.h, viewport.w]);

  // Compute stereoscopic 3D curved gallery wings flanking left & right of the hero card
  const wings = useMemo<WingDescriptor[]>(() => {
    const n = batch.length;
    if (n < 2 || viewport.w < 860) return [];

    const slots: Array<-2 | -1 | 1 | 2> = [];
    if (n >= 5 && viewport.w >= 1360) {
      slots.push(-2, 2);
    }
    slots.push(-1);
    if (n >= 3) {
      slots.push(1);
    }

    const usedIdx = new Set<number>([activeIndex]);
    const list: WingDescriptor[] = [];

    for (const slot of slots) {
      const batchIdx = (activeIndex + slot + n) % n;
      if (usedIdx.has(batchIdx)) continue;
      usedIdx.add(batchIdx);

      const item = batch[batchIdx];
      const absSlot = Math.abs(slot);
      const wingRatio = Math.max(0.54, Math.min(resolveItemRatio(item), 2.15));

      const heightFactor = absSlot === 1 ? 0.78 : 0.6;
      const maxWingW =
        absSlot === 1
          ? Math.min(viewport.w * 0.24, 380)
          : Math.min(viewport.w * 0.17, 260);

      let wingH = Math.round(cardSize.height * heightFactor);
      let wingW = Math.round(wingH * wingRatio);
      if (wingW > maxWingW) {
        wingW = Math.round(maxWingW);
        wingH = Math.round(wingW / wingRatio);
      }

      const side = slot < 0 ? -1 : 1;
      const baseGap = isWideFrame ? 26 : 38;
      const innerOffset = Math.min(
        viewport.w * 0.36,
        cardSize.width * 0.5 + wingW * 0.44 + baseGap
      );
      const outerOffset = Math.min(
        viewport.w * 0.45,
        innerOffset + wingW * 0.68 + 26
      );

      list.push({
        item,
        batchIdx,
        slot,
        width: wingW,
        height: wingH,
        offsetX: Math.round(side * (absSlot === 1 ? innerOffset : outerOffset)),
        rotateY: side * (absSlot === 1 ? -26 : -38),
        scale: absSlot === 1 ? 0.94 : 0.84,
        opacity: absSlot === 1 ? 0.68 : 0.36,
        zIndex: absSlot === 1 ? 18 : 10,
      });
    }

    return list;
  }, [activeIndex, batch, cardSize.height, cardSize.width, isWideFrame, resolveItemRatio, viewport.w]);

  if (batch.length === 0 || !activeItem) {
    return null;
  }

  return (
    <div className="deck-stage" aria-label="3D 景深环幕自适应画廊舞台">
      <button
        type="button"
        className="stage-side-nav stage-side-prev"
        onClick={() => onPrev(-1)}
        aria-label="上一张作品（向左甩出）"
        title="上一张 (←)"
      >
        <ChevronLeft size={24} />
      </button>

      {/* 3D Curved Gallery Flanking Wings (no popLayout thrashing) */}
      <div className="deck-wings-layer" aria-hidden={wings.length === 0}>
        <AnimatePresence initial={false}>
          {!isShuffling &&
            wings.map((wing) => {
              const [wingAccent] = resolveAmbientPalette(wing.item);
              const isInner = Math.abs(wing.slot) === 1;
              return (
                <motion.button
                  key={`wing-${dealVersion}-${wing.item.id}`}
                  type="button"
                  className={`deck-wing-card ${isInner ? 'is-inner' : 'is-outer'}`}
                  aria-label={`切换到 ${wing.item.title}`}
                  onClick={() => onSelectIndex(wing.batchIdx)}
                  style={{
                    width: wing.width,
                    height: wing.height,
                    zIndex: wing.zIndex,
                    boxShadow: `0 22px 50px -18px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255, 255, 255, 0.14), 0 10px 28px -16px ${wingAccent}48`,
                  }}
                  initial={{
                    x: wing.offsetX * 1.18,
                    y: 16,
                    rotateY: wing.rotateY,
                    scale: wing.scale * 0.9,
                    opacity: 0,
                  }}
                  animate={{
                    x: wing.offsetX,
                    y: 0,
                    rotateY: wing.rotateY,
                    scale: wing.scale,
                    opacity: wing.opacity,
                    transition: {
                      type: 'spring',
                      stiffness: 260,
                      damping: 28,
                    },
                  }}
                  exit={{
                    scale: wing.scale * 0.9,
                    opacity: 0,
                    transition: { duration: 0.16, ease: 'easeOut' },
                  }}
                  whileHover={{
                    scale: wing.scale + 0.05,
                    opacity: Math.min(1, wing.opacity + 0.25),
                    y: -6,
                    transition: { duration: 0.2 },
                  }}
                >
                  <img
                    src={wing.item.thumbnailUrl || wing.item.url}
                    alt={wing.item.title}
                    draggable={false}
                    onLoad={() => markImageLoaded(wing.item.thumbnailUrl || wing.item.url)}
                    className="deck-wing-img"
                  />
                  {isInner && (
                    <div className="deck-wing-caption">
                      <span>{wing.item.title}</span>
                    </div>
                  )}
                </motion.button>
              );
            })}
        </AnimatePresence>
      </div>

      {/* Center Hero Card Stage */}
      <motion.div
        ref={stageShellRef}
        className="deck-stack-shell"
        animate={{
          width: cardSize.width,
          height: cardSize.height,
        }}
        transition={{
          type: 'spring',
          stiffness: 260,
          damping: 30,
          mass: 0.8,
        }}
      >
        {/* Expanding SSR Landing Shockwave Halo Ring */}
        {!isShuffling && (
          <motion.div
            key={`shockwave-${dealVersion}-${activeItem.id}`}
            className="deck-shockwave-ring"
            initial={{ scale: 0.96, opacity: 0.65 }}
            animate={{ scale: 1.11, opacity: 0 }}
            transition={{ duration: 0.62, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
            style={{
              borderColor: `${activePrimary}cc`,
            }}
            aria-hidden="true"
          />
        )}

        {/* Active Hero Card (sync AnimatePresence, zero popLayout reflow) */}
        <AnimatePresence initial={false} custom={launchVector}>
          {!isShuffling && (
            <ActiveDeckCard
              key={`active-wrap-${dealVersion}-${activeItem.id}`}
              item={activeItem}
              dealVersion={dealVersion}
              launchVector={launchVector}
              isFav={isFavorite(activeItem.id)}
              aspectLabel={aspectLabel}
              isWide={isWideFrame}
              cardNumber={activeIndex + 1}
              totalInBatch={batch.length}
              onImageMeasured={handleImageMeasured}
              onNext={onNext}
              onPrev={onPrev}
              onToggleFavorite={onToggleFavorite}
            />
          )}
        </AnimatePresence>
      </motion.div>

      <button
        type="button"
        className="stage-side-nav stage-side-next"
        onClick={() => onNext(1)}
        aria-label="下一张作品（向右甩出）"
        title="下一张 (→)"
      >
        <ChevronRight size={24} />
      </button>
    </div>
  );
}
