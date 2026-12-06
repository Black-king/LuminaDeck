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
  onOpenLightbox: (item: GalleryItem) => void;
  flingXDir: -1 | 1;
}

/**
 * Pure GPU transform+opacity directional 3D arc launch & fling.
 * Each card owns its own fixed width/height centered on the stage, so switching
 * between 9:16, 16:9, and 21:9 causes ZERO stretching, ZERO layout reflow, and ZERO flicker.
 */
const activeCardVariants = {
  initial: (vec: CardLaunchVector) => ({
    x: vec.fromX,
    y: vec.fromY,
    scale: vec.fromScale,
    rotateZ: vec.flingXDir < 0 ? -15 : 15,
    rotateY: vec.flingXDir < 0 ? 28 : -28,
    opacity: 0.45,
  }),
  enter: (vec: CardLaunchVector) => {
    const curveSide = vec.flingXDir < 0 ? -1 : 1;
    const arcPush = curveSide * Math.max(66, Math.abs(vec.fromX) * 0.44);
    const midX = vec.fromX * 0.42 + arcPush;
    const midY = vec.fromY * 0.34 - 16;

    return {
      x: [vec.fromX, midX, 0],
      y: [vec.fromY, midY, 0],
      scale: [vec.fromScale, 0.8, 1],
      rotateZ: [curveSide * 15, curveSide * 5, 0],
      rotateY: [-curveSide * 28, -curveSide * 8, 0],
      opacity: [0.58, 1, 1],
      transition: {
        duration: 0.46,
        times: [0, 0.44, 1],
        ease: [0.18, 1, 0.32, 1] as [number, number, number, number],
      },
    };
  },
  settled: {
    x: 0,
    y: 0,
    scale: 1,
    rotateZ: 0,
    rotateY: 0,
    opacity: 1,
    transition: {
      duration: 0.16,
      ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
    },
  },
  exit: (vec: CardLaunchVector) => ({
    x: vec.flingXDir * 560,
    y: -32,
    rotateZ: vec.flingXDir * 18,
    rotateY: vec.flingXDir * 28,
    scale: 0.84,
    opacity: 0,
    transition: {
      duration: 0.3,
      ease: [0.36, 0, 0.66, 0] as [number, number, number, number],
    },
  }),
};

interface ActiveCardProps {
  item: GalleryItem;
  dealVersion: number;
  cardWidth: number;
  cardHeight: number;
  launchVector: CardLaunchVector;
  skipEnterOnMount: boolean;
  isFav: boolean;
  aspectLabel: string;
  isWide: boolean;
  cardNumber: number;
  totalInBatch: number;
  onImageMeasured: (id: string, ratio: number) => void;
  onNext: (flingXDir?: -1 | 1) => void;
  onPrev: (flingXDir?: -1 | 1) => void;
  onToggleFavorite: (item: GalleryItem) => void;
  onOpenLightbox: (item: GalleryItem) => void;
}

function ActiveDeckCard({
  item,
  dealVersion,
  cardWidth,
  cardHeight,
  launchVector,
  skipEnterOnMount,
  isFav,
  aspectLabel,
  isWide,
  cardNumber,
  totalInBatch,
  onImageMeasured,
  onNext,
  onPrev,
  onToggleFavorite,
  onOpenLightbox,
}: ActiveCardProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const src = item.thumbnailUrl || item.url;

  const [loaded, setLoaded] = useState(() => isImageLoaded(src));
  const [isDragging, setIsDragging] = useState(false);
  const [mountLaunchVector] = useState<CardLaunchVector>(() => launchVector);
  const [hasEntered, setHasEntered] = useState<boolean>(() => skipEnterOnMount);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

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

  // Horizontal drag physics isolated on middle drag layer (never touches outer Y arc animation)
  const dragX = useMotionValue(0);
  const dragRotate = useTransform(dragX, [-280, 0, 280], [-14, 0, 14]);
  const nextCueOpacity = useTransform(dragX, [-130, -35, 0], [1, 0.45, 0]);
  const prevCueOpacity = useTransform(dragX, [0, 35, 130], [0, 0.45, 1]);

  // Isolated 3D pointer tilt on INNER card surface (never fights outer variants or shrinks hit-box)
  const rawTiltX = useMotionValue(0);
  const rawTiltY = useMotionValue(0);
  const tiltX = useSpring(rawTiltX, { stiffness: 220, damping: 26, mass: 0.65 });
  const tiltY = useSpring(rawTiltY, { stiffness: 220, damping: 26, mass: 0.65 });

  const glareX = useSpring(50, { stiffness: 200, damping: 28 });
  const glareY = useSpring(35, { stiffness: 200, damping: 28 });
  const holoAngle = useSpring(115, { stiffness: 170, damping: 28 });
  const glareOpacity = useSpring(0, { stiffness: 220, damping: 30 });
  const holoOpacity = useSpring(0, { stiffness: 220, damping: 30 });

  const glareBackground = useMotionTemplate`radial-gradient(circle 340px at ${glareX}% ${glareY}%, rgba(255,255,255,0.2), rgba(255,255,255,0.04) 44%, transparent 72%)`;
  const holoBackground = useMotionTemplate`linear-gradient(${holoAngle}deg, transparent 22%, rgba(244, 114, 182, 0.14) 40%, rgba(56, 189, 248, 0.16) 52%, rgba(167, 243, 208, 0.12) 64%, transparent 80%)`;

  const [accentPrimary, accentSecondary] = resolveAmbientPalette(item);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isDragging || e.pointerType === 'touch') return;
      const el = outerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = Math.max(-0.5, Math.min(0.5, (e.clientX - rect.left) / rect.width - 0.5));
      const py = Math.max(-0.5, Math.min(0.5, (e.clientY - rect.top) / rect.height - 0.5));
      const maxYaw = isWide ? 5.5 : 10.5;
      const maxPitch = isWide ? 4.5 : 8.5;
      rawTiltY.set(px * maxYaw);
      rawTiltX.set(-py * maxPitch);
      glareX.set((px + 0.5) * 100);
      glareY.set((py + 0.5) * 100);
      holoAngle.set(115 + px * 75 + py * 35);
      glareOpacity.set(1);
      holoOpacity.set(0.75);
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

  const resetInteractiveState = useCallback(() => {
    rawTiltX.set(0);
    rawTiltY.set(0);
    glareOpacity.set(0);
    holoOpacity.set(0);
    dragX.set(0);
  }, [dragX, glareOpacity, holoOpacity, rawTiltX, rawTiltY]);

  const handleCardImageDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button')) return;
      e.stopPropagation();
      resetInteractiveState();
      onOpenLightbox(item);
    },
    [item, onOpenLightbox, resetInteractiveState]
  );

  const handleTouchTap = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== 'touch') return;
      if ((e.target as HTMLElement).closest('button')) return;
      const now = Date.now();
      const prevTap = lastTapRef.current;
      if (
        prevTap &&
        now - prevTap.time < 280 &&
        Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 32
      ) {
        lastTapRef.current = null;
        e.preventDefault();
        e.stopPropagation();
        resetInteractiveState();
        onOpenLightbox(item);
        return;
      }
      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
    },
    [item, onOpenLightbox, resetInteractiveState]
  );

  return (
    <motion.div
      ref={outerRef}
      key={`active-${dealVersion}-${item.id}`}
      className="deck-card-shell-outer"
      custom={mountLaunchVector}
      style={{
        width: cardWidth,
        height: cardHeight,
        left: '50%',
        top: '50%',
        marginLeft: -cardWidth / 2,
        marginTop: -cardHeight / 2,
        zIndex: 35,
      }}
      variants={activeCardVariants}
      initial={skipEnterOnMount ? false : 'initial'}
      animate={hasEntered ? 'settled' : 'enter'}
      exit="exit"
      onAnimationComplete={(definition) => {
        if (definition === 'enter') {
          setHasEntered(true);
        }
      }}
    >
      {/* Middle horizontal drag & tap layer isolated from outer arc launch/exit Y motion */}
      <motion.div
        className="deck-card-drag-layer"
        style={{
          width: '100%',
          height: '100%',
          x: dragX,
          rotateZ: dragRotate,
        }}
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.8}
        dragSnapToOrigin
        whileTap={{ cursor: 'grabbing', scale: 0.992 }}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handleTouchTap}
        onDoubleClick={handleCardImageDoubleClick}
      >
        {/* Inner 3D tilt surface isolated from outer entrance/drag motion */}
        <motion.div
        className="deck-card deck-card-active"
        style={{
          width: '100%',
          height: '100%',
          rotateX: tiltX,
          rotateY: tiltY,
          transformPerspective: 1400,
          boxShadow: `0 32px 84px -22px rgba(0, 0, 0, 0.84), 0 0 0 1px rgba(255, 255, 255, 0.18), 0 0 46px -18px ${accentPrimary}88`,
        }}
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

        {/* Lightweight GPU prism bevel border */}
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

        {/* Pointer-reactive holographic foil (safe alpha overlay, zero color-dodge flicker) */}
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

        {/* SSR Landing Diagonal Light Blade Sweep */}
        <motion.div
          key={`sweep-${dealVersion}-${item.id}`}
          className="deck-ssr-sweep"
          initial={{ x: '-140%', opacity: 0 }}
          animate={{ x: '175%', opacity: [0, 0.82, 0.82, 0] }}
          transition={{
            duration: 0.68,
            delay: 0.24,
            ease: [0.22, 1, 0.36, 1],
          }}
          style={{
            background: `linear-gradient(108deg, transparent 22%, ${accentPrimary}38 40%, rgba(255,255,255,0.48) 50%, ${accentSecondary}38 60%, transparent 78%)`,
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

        {/* Bottom glass caption overlay */}
        <div className="deck-card-footer">
          <div className="deck-card-meta">
            <h2 className="deck-card-title">{item.title}</h2>
            {item.subtitle && <p className="deck-card-subtitle">{item.subtitle}</p>}
          </div>

          <div
            className="deck-card-actions"
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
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
      </motion.div>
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
  onOpenLightbox,
  flingXDir,
}: CardDeckProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const didInitialMountRef = useRef(false);
  const [viewport, setViewport] = useState(() => {
    if (typeof window === 'undefined') return { w: 1440, h: 900 };
    const vv = window.visualViewport;
    return {
      w: Math.round(vv?.width ?? window.innerWidth),
      h: Math.round(vv?.height ?? window.innerHeight),
    };
  });

  useEffect(() => {
    didInitialMountRef.current = true;
  }, []);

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

  // Constant stage height derived purely from viewport so switching 9:16 <-> 16:9 <-> 21:9
  // NEVER shifts the page layout or bottom dock vertically!
  const stableStageHeight = useMemo(() => {
    const isCompact = viewport.w < 768;
    const verticalReserve = isCompact ? 242 : 254;
    return Math.max(
      290,
      Math.min(viewport.h - verticalReserve, Math.round(viewport.h * 0.76))
    );
  }, [viewport.h, viewport.w]);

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

  // Exact bottom-thumbnail launch vector relative to the FIXED center of the stage
  const launchVector = useMemo<CardLaunchVector>(() => {
    const stageEl = stageRef.current;
    const stageRect = stageEl?.getBoundingClientRect();
    const stageCx = stageRect ? stageRect.left + stageRect.width / 2 : viewport.w / 2;
    const stageCy = stageRect ? stageRect.top + stageRect.height / 2 : viewport.h * 0.44;

    const targetThumb = getThumbRect(activeIndex);
    const fallbackY = Math.round(stableStageHeight * 0.56 + 68);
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
  }, [
    activeIndex,
    batch.length,
    cardSize.height,
    flingXDir,
    getThumbRect,
    stableStageHeight,
    viewport.h,
    viewport.w,
  ]);

  // Stabilized stereoscopic 3D wings (sized from stableStageHeight so they don't jump vertically)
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

      const heightFactor = absSlot === 1 ? 0.72 : 0.56;
      const maxWingW =
        absSlot === 1
          ? Math.min(viewport.w * 0.22, 340)
          : Math.min(viewport.w * 0.16, 235);

      let wingH = Math.round(stableStageHeight * heightFactor);
      let wingW = Math.round(wingH * wingRatio);
      if (wingW > maxWingW) {
        wingW = Math.round(maxWingW);
        wingH = Math.round(wingW / wingRatio);
      }

      const side = slot < 0 ? -1 : 1;
      const baseGap = isWideFrame ? 24 : 36;
      const innerOffset = Math.min(
        viewport.w * 0.36,
        cardSize.width * 0.5 + wingW * 0.44 + baseGap
      );
      const outerOffset = Math.min(
        viewport.w * 0.45,
        innerOffset + wingW * 0.68 + 24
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
  }, [
    activeIndex,
    batch,
    cardSize.width,
    isWideFrame,
    resolveItemRatio,
    stableStageHeight,
    viewport.w,
  ]);

  if (batch.length === 0 || !activeItem) {
    return null;
  }

  return (
    <div
      ref={stageRef}
      className="deck-stage"
      style={{ height: stableStageHeight }}
      aria-label="3D 景深环幕自适应画廊舞台"
    >
      <button
        type="button"
        className="stage-side-nav stage-side-prev"
        onClick={() => onPrev(-1)}
        aria-label="上一张作品（向左甩出）"
        title="上一张 (←)"
      >
        <ChevronLeft size={24} />
      </button>

      {/* 3D Curved Gallery Flanking Wings */}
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
                    x: wing.offsetX * 1.16,
                    y: 12,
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

      {/* Zero-reflow Center Stage Layer (each card owns its exact width/height) */}
      <div className="deck-hero-layer">
        {/* Expanding SSR Landing Shockwave Halo Ring */}
        {!isShuffling && (
          <motion.div
            key={`shockwave-${dealVersion}-${activeItem.id}`}
            className="deck-shockwave-ring"
            initial={{ scale: 0.96, opacity: 0.65 }}
            animate={{ scale: 1.1, opacity: 0 }}
            transition={{ duration: 0.6, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
            style={{
              width: cardSize.width + 8,
              height: cardSize.height + 8,
              left: '50%',
              top: '50%',
              marginLeft: -(cardSize.width + 8) / 2,
              marginTop: -(cardSize.height + 8) / 2,
              borderColor: `${activePrimary}cc`,
            }}
            aria-hidden="true"
          />
        )}

        {/* Active Hero Card — exiting card keeps its own 9:16/16:9/21:9 size untouched! */}
        <AnimatePresence initial={false} custom={launchVector}>
          {!isShuffling && (
            <ActiveDeckCard
              key={`active-wrap-${dealVersion}-${activeItem.id}`}
              item={activeItem}
              dealVersion={dealVersion}
              cardWidth={cardSize.width}
              cardHeight={cardSize.height}
              launchVector={launchVector}
              skipEnterOnMount={!didInitialMountRef.current}
              isFav={isFavorite(activeItem.id)}
              aspectLabel={aspectLabel}
              isWide={isWideFrame}
              cardNumber={activeIndex + 1}
              totalInBatch={batch.length}
              onImageMeasured={handleImageMeasured}
              onNext={onNext}
              onPrev={onPrev}
              onToggleFavorite={onToggleFavorite}
              onOpenLightbox={onOpenLightbox}
            />
          )}
        </AnimatePresence>
      </div>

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
