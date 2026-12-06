import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Heart,
  HelpCircle,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { ParticleField } from './components/ParticleField';
import { CardDeck } from './components/CardDeck';
import { DeckControls } from './components/DeckControls';
import { ArtworkLightbox } from './components/ArtworkLightbox';
import { FavoritesDrawer } from './components/FavoritesDrawer';
import { ShortcutsPopover } from './components/ShortcutsPopover';
import { ManifestStudio } from './components/ManifestStudio';
import { TurnstileGate } from './components/TurnstileGate';
import { useFavorites } from './hooks/useFavorites';
import {
  drawGalleryBatchFromServer,
  fetchHumanSession,
  HumanVerificationRequiredError,
  loadDevStudioManifest,
  type HumanSessionStatus,
} from './services/gallerySource';
import type { GalleryItem, GalleryManifest } from './types/gallery';
import {
  drawNextBatch,
  preloadImages,
  resolveAmbientPalette,
} from './utils/deckEngine';
import { soundEngine } from './utils/soundEngine';

const DEFAULT_BATCH_SIZE = 6;
const WHEEL_COOLDOWN_MS = 380;
const CUSTOM_DRAFT_STORAGE_KEY = 'lumina-deck:custom-manifest:v1';

interface ToastMessage {
  id: number;
  text: string;
}

function isStudioRoute(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false;
  return (
    window.location.hash === '#studio' ||
    window.location.pathname.replace(/\/+$/, '') === '/studio'
  );
}

function readCustomDraft(): GalleryManifest | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CUSTOM_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GalleryManifest;
    if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const [viewMode, setViewMode] = useState<'gallery' | 'studio'>(() =>
    isStudioRoute() ? 'studio' : 'gallery'
  );
  const [customDraft, setCustomDraft] = useState<GalleryManifest | null>(() =>
    readCustomDraft()
  );
  const [devStudioManifest, setDevStudioManifest] = useState<GalleryManifest | null>(null);

  const [deckName, setDeckName] = useState('Lumina Deck');
  const [deckSubtitle, setDeckSubtitle] = useState('光棱卡册 · AI 视觉灵感随机画廊');
  const [totalCount, setTotalCount] = useState(0);
  const [batchSize, setBatchSize] = useState(DEFAULT_BATCH_SIZE);
  const [batch, setBatch] = useState<GalleryItem[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dealVersion, setDealVersion] = useState(1);
  const [flingXDir, setFlingXDir] = useState<-1 | 1>(1);
  const [isShuffling, setIsShuffling] = useState(false);
  const [pulseKey, setPulseKey] = useState(1);
  const [landKey, setLandKey] = useState(1);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    soundEngine.isEnabled()
  );

  const [sessionState, setSessionState] = useState<'checking' | 'locked' | 'authorized'>(
    'checking'
  );
  const [sessionInfo, setSessionInfo] = useState<HumanSessionStatus | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [lightboxState, setLightboxState] = useState<{
    source: 'deck' | 'favorites';
    index: number;
  } | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const wheelLockRef = useRef<number>(0);
  const wheelSoundHintShownRef = useRef<boolean>(false);
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleRegisterThumb = useCallback((index: number, el: HTMLButtonElement | null) => {
    thumbRefs.current[index] = el;
  }, []);

  const getThumbRect = useCallback((index: number): DOMRect | null => {
    const el = thumbRefs.current[index];
    return el ? el.getBoundingClientRect() : null;
  }, []);

  const {
    favoriteItems,
    favoriteCount,
    isFavorite,
    toggleFavorite,
    removeFavorite,
    clearFavorites,
  } = useFavorites();

  const hasCustomDraft = Boolean(customDraft);

  const showToast = useCallback((text: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2400);
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEngine.setEnabled(next);
      showToast(next ? '已开启纸牌立体音效' : '已静音');
      return next;
    });
  }, [showToast]);

  const applyDraftState = useCallback((manifest: GalleryManifest) => {
    const size = Math.max(3, Math.min(manifest.batchSize ?? DEFAULT_BATCH_SIZE, 10));
    setDeckName(manifest.deckName ?? 'Lumina Deck');
    setDeckSubtitle(manifest.subtitle ?? '光棱卡册 · AI 视觉灵感随机画廊');
    setBatchSize(size);
    setTotalCount(manifest.items.length);

    const initialDraw = drawNextBatch(manifest.items, [], size);
    setBatch(initialDraw.batch);
    setSeenIds(initialDraw.nextSeenIds);
    setActiveIndex(0);
    setDealVersion((v) => v + 1);
    preloadImages(initialDraw.batch);
  }, []);

  const fetchInitialGallery = useCallback(
    async (signal?: AbortSignal, ignoreDraft = false) => {
      setLoading(true);
      setError(null);
      try {
        if (!ignoreDraft) {
          const draft = readCustomDraft();
          if (draft) {
            setCustomDraft(draft);
            applyDraftState(draft);
            setLoading(false);
            return;
          }
        }

        const payload = await drawGalleryBatchFromServer({
          seenIds: [],
          currentBatchIds: [],
          signal,
        });
        setCustomDraft(null);
        setDeckName(payload.deckName);
        setDeckSubtitle(payload.subtitle);
        setBatchSize(payload.batchSize);
        setTotalCount(payload.totalCount);
        setBatch(payload.items);
        setSeenIds(payload.items.map((item) => item.id));
        setActiveIndex(0);
        setDealVersion((v) => v + 1);
        preloadImages(payload.items);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        if (err instanceof HumanVerificationRequiredError) {
          setSessionState('locked');
          return;
        }
        setError((err as Error).message || '加载图库失败，请检查网络连接或后端接口状态');
      } finally {
        setLoading(false);
      }
    },
    [applyDraftState]
  );

  // Step 1: Check HttpOnly signed cookie session BEFORE showing gallery or requesting artworks
  useEffect(() => {
    const controller = new AbortController();
    void fetchHumanSession(controller.signal)
      .then((info) => {
        setSessionInfo(info);
        if (!info.gateEnabled || info.authenticated) {
          setSessionState('authorized');
        } else {
          setSessionState('locked');
          setLoading(false);
        }
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setSessionState('authorized');
      });
    return () => controller.abort();
  }, []);

  // Step 2: Only fetch gallery once human cookie session is verified
  useEffect(() => {
    if (sessionState !== 'authorized') return;
    const controller = new AbortController();
    void fetchInitialGallery(controller.signal);
    return () => controller.abort();
  }, [fetchInitialGallery, sessionState]);

  useEffect(() => {
    if (viewMode === 'studio' && import.meta.env.DEV && !customDraft) {
      void loadDevStudioManifest().then((manifest) => {
        if (manifest) setDevStudioManifest(manifest);
      });
    }
  }, [customDraft, viewMode]);

  useEffect(() => {
    const syncRoute = () => {
      setViewMode(isStudioRoute() ? 'studio' : 'gallery');
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  const openStudio = useCallback(() => {
    setFavoritesOpen(false);
    setShortcutsOpen(false);
    setLightboxState(null);
    setViewMode('studio');
    if (window.location.hash !== '#studio') {
      window.history.pushState(null, '', '#studio');
    }
  }, []);

  const closeStudio = useCallback(() => {
    setViewMode('gallery');
    if (window.location.hash === '#studio' || window.location.pathname === '/studio') {
      window.history.pushState(null, '', '/');
    }
  }, []);

  const handleApplyStudioManifest = useCallback(
    (manifest: GalleryManifest) => {
      try {
        window.localStorage.setItem(CUSTOM_DRAFT_STORAGE_KEY, JSON.stringify(manifest));
      } catch {
        // Ignore storage quota errors
      }
      setCustomDraft(manifest);
      applyDraftState(manifest);
      closeStudio();
      showToast(`已应用自定义图库（共 ${manifest.items.length} 张作品）`);
    },
    [applyDraftState, closeStudio, showToast]
  );

  const handleResetToRemoteManifest = useCallback(() => {
    try {
      window.localStorage.removeItem(CUSTOM_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setCustomDraft(null);
    void fetchInitialGallery(undefined, true);
  }, [fetchInitialGallery]);

  const activeItem = batch[activeIndex] ?? null;
  const [primaryColor, secondaryColor] = useMemo(
    () => resolveAmbientPalette(activeItem),
    [activeItem]
  );

  // Switch RIGHT -> fling RIGHT (+1); drag override passes its own throw direction
  const handleNext = useCallback(
    (explicitDir: -1 | 1 = 1) => {
      if (batch.length <= 1 || isShuffling) return;
      setFlingXDir(explicitDir);
      setActiveIndex((prev) => (prev + 1) % batch.length);
      setLandKey((k) => k + 1);
      soundEngine.playCardFling(explicitDir);
    },
    [batch.length, isShuffling]
  );

  // Switch LEFT -> fling LEFT (-1); drag override passes its own throw direction
  const handlePrev = useCallback(
    (explicitDir: -1 | 1 = -1) => {
      if (batch.length <= 1 || isShuffling) return;
      setFlingXDir(explicitDir);
      setActiveIndex((prev) => (prev - 1 + batch.length) % batch.length);
      setLandKey((k) => k + 1);
      soundEngine.playCardFling(explicitDir);
    },
    [batch.length, isShuffling]
  );

  // Clicking a left thumbnail/wing flings LEFT (-1); clicking a right thumbnail/wing flings RIGHT (+1)
  const handleSelectIndex = useCallback(
    (index: number) => {
      if (index === activeIndex || isShuffling) return;
      const n = batch.length;
      const forwardSteps = (index - activeIndex + n) % n;
      const backwardSteps = (activeIndex - index + n) % n;
      const dir: -1 | 1 = forwardSteps <= backwardSteps ? 1 : -1;
      setFlingXDir(dir);
      setActiveIndex(index);
      setLandKey((k) => k + 1);
      soundEngine.playCardFling(dir);
    },
    [activeIndex, batch.length, isShuffling]
  );

  const handleShuffleBatch = useCallback(async () => {
    if (totalCount === 0 || isShuffling) return;

    setIsShuffling(true);
    setPulseKey((k) => k + 1);
    soundEngine.playShuffleBurst();

    const currentIds = batch.map((it) => it.id);

    if (customDraft) {
      const nextDraw = drawNextBatch(customDraft.items, seenIds, batchSize, currentIds);
      preloadImages(nextDraw.batch);
      window.setTimeout(() => {
        setBatch(nextDraw.batch);
        setSeenIds(nextDraw.nextSeenIds);
        setActiveIndex(0);
        setFlingXDir(1);
        setDealVersion((v) => v + 1);
        setLandKey((k) => k + 1);
        setIsShuffling(false);

        if (nextDraw.cycleCompleted && seenIds.length >= customDraft.items.length - batchSize) {
          showToast(`已探索完全部 ${customDraft.items.length} 张作品，为你开启新一轮洗牌`);
        } else {
          showToast(`已抽取全新 ${nextDraw.batch.length} 张灵感卡片`);
        }
      }, 320);
      return;
    }

    const startedAt = Date.now();
    try {
      const payload = await drawGalleryBatchFromServer({
        seenIds,
        currentBatchIds: currentIds,
        count: batchSize,
      });

      preloadImages(payload.items);

      const elapsed = Date.now() - startedAt;
      const waitMs = Math.max(0, 320 - elapsed);

      window.setTimeout(() => {
        setBatch(payload.items);
        setTotalCount(payload.totalCount);
        setSeenIds((prev) => {
          if (payload.cycleCompleted && prev.length >= payload.totalCount - payload.batchSize) {
            return payload.items.map((item) => item.id);
          }
          return Array.from(new Set([...prev, ...payload.items.map((item) => item.id)]));
        });
        setActiveIndex(0);
        setFlingXDir(1);
        setDealVersion((v) => v + 1);
        setLandKey((k) => k + 1);
        setIsShuffling(false);

        if (payload.cycleCompleted && seenIds.length >= payload.totalCount - payload.batchSize) {
          showToast(`已探索完全部 ${payload.totalCount} 张作品，为你开启新一轮洗牌`);
        } else {
          showToast(`已抽取全新 ${payload.items.length} 张灵感卡片`);
        }
      }, waitMs);
    } catch (err) {
      setIsShuffling(false);
      if (err instanceof HumanVerificationRequiredError) {
        setSessionState('locked');
        return;
      }
      showToast((err as Error).message || '换一批失败，请稍后重试');
    }
  }, [batch, batchSize, customDraft, isShuffling, seenIds, showToast, totalCount]);

  const handleToggleFavoriteItem = useCallback(
    (item: GalleryItem) => {
      const added = toggleFavorite(item);
      soundEngine.playFavorite(added);
      showToast(added ? `已收藏「${item.title}」` : `已取消收藏「${item.title}」`);
    },
    [showToast, toggleFavorite]
  );

  const handleOpenDeckLightbox = useCallback(
    (item: GalleryItem) => {
      soundEngine.playLightboxOpen();
      const idx = batch.findIndex((x) => x.id === item.id);
      setLightboxState({ source: 'deck', index: idx >= 0 ? idx : activeIndex });
    },
    [activeIndex, batch]
  );

  const handleOpenFavoritesLightbox = useCallback((index: number) => {
    soundEngine.playLightboxOpen();
    setFavoritesOpen(false);
    setLightboxState({ source: 'favorites', index });
  }, []);

  const modalActive =
    sessionState !== 'authorized' ||
    viewMode === 'studio' ||
    Boolean(lightboxState) ||
    favoritesOpen ||
    shortcutsOpen;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (viewMode === 'studio') return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape' && shortcutsOpen) {
        e.preventDefault();
        setShortcutsOpen(false);
        return;
      }

      if (modalActive) return;

      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        handleNext(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        handlePrev(-1);
      } else if (e.key === ' ' || e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        void handleShuffleBatch();
      } else if ((e.key === 'f' || e.key === 'F') && activeItem) {
        e.preventDefault();
        handleToggleFavoriteItem(activeItem);
      } else if (e.key === 'Enter' && activeItem) {
        e.preventDefault();
        handleOpenDeckLightbox(activeItem);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (modalActive) return;
      const dominantDelta =
        Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(dominantDelta) < 24) return;

      const now = Date.now();
      if (now - wheelLockRef.current < WHEEL_COOLDOWN_MS) return;
      wheelLockRef.current = now;

      if (!wheelSoundHintShownRef.current && soundEngine.needsGestureUnlock()) {
        wheelSoundHintShownRef.current = true;
        showToast('点击页面任意处或按键盘即可激活滚轮音效');
      }

      if (dominantDelta > 0) {
        handleNext(1);
      } else {
        handlePrev(-1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('wheel', handleWheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('wheel', handleWheel);
    };
  }, [
    activeItem,
    handleNext,
    handleOpenDeckLightbox,
    handlePrev,
    handleShuffleBatch,
    handleToggleFavoriteItem,
    modalActive,
    shortcutsOpen,
    viewMode,
  ]);

  const studioInitialManifest: GalleryManifest = useMemo(() => {
    if (customDraft) return customDraft;
    if (devStudioManifest) return devStudioManifest;
    return {
      deckName,
      subtitle: deckSubtitle,
      batchSize,
      items: [],
    };
  }, [batchSize, customDraft, deckName, deckSubtitle, devStudioManifest]);

  // Pre-entry Turnstile verification gate (rendered before any gallery or Studio UI)
  if (sessionState === 'checking') {
    return (
      <div className="lumina-app">
        <AmbientBackdrop primaryColor="#6366f1" secondaryColor="#ec4899" pulseKey={1} />
        <div className="turnstile-gate-screen">
          <div className="stage-state">
            <div className="stage-loader-ring" />
            <p className="stage-state-text">正在校验访问会话...</p>
          </div>
        </div>
      </div>
    );
  }

  if (sessionState === 'locked' && sessionInfo?.gateEnabled) {
    return (
      <div className="lumina-app">
        <AmbientBackdrop primaryColor="#6366f1" secondaryColor="#a855f7" pulseKey={1} />
        <ParticleField
          primaryColor="#6366f1"
          secondaryColor="#a855f7"
          burstKey={1}
          landKey={1}
        />
        <TurnstileGate
          siteKey={sessionInfo.siteKey}
          isTestMode={sessionInfo.isTestMode}
          ttlHours={sessionInfo.ttlHours}
          onVerified={() => setSessionState('authorized')}
        />
      </div>
    );
  }

  if (import.meta.env.DEV && viewMode === 'studio') {
    return (
      <div className="lumina-app lumina-app-studio">
        <AmbientBackdrop
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          pulseKey={pulseKey}
        />
        <ManifestStudio
          key={
            customDraft
              ? `draft-${customDraft.items.length}`
              : devStudioManifest
                ? `dev-${devStudioManifest.items.length}`
                : 'empty-studio'
          }
          initialManifest={studioInitialManifest}
          hasCustomDraft={hasCustomDraft}
          onApplyToGallery={handleApplyStudioManifest}
          onResetToRemote={handleResetToRemoteManifest}
          onBackToGallery={closeStudio}
        />
      </div>
    );
  }

  const discoveryCount = Math.min(seenIds.length, totalCount);
  const discoveryRatio = totalCount > 0 ? (discoveryCount / totalCount) * 100 : 0;

  const lightboxItems =
    lightboxState?.source === 'favorites' ? favoriteItems : batch;

  const showStudioHeaderButton = import.meta.env.DEV;

  return (
    <div className="lumina-app">
      <AmbientBackdrop
        primaryColor={primaryColor}
        secondaryColor={secondaryColor}
        activeImageUrl={activeItem?.thumbnailUrl || activeItem?.url}
        pulseKey={pulseKey}
      />

      {/* Living Stardust / Ember Particle Canvas synced to artwork colors & shuffle warp */}
      <ParticleField
        primaryColor={primaryColor}
        secondaryColor={secondaryColor}
        burstKey={pulseKey}
        landKey={landKey}
      />

      {/* Floating minimalist glass top bar */}
      <header className="lumina-header">
        <div className="brand-lockup">
          <span
            className="brand-prism-orb"
            style={{
              background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})`,
              boxShadow: `0 0 22px ${primaryColor}88`,
            }}
            aria-hidden="true"
          >
            <Sparkles size={14} />
          </span>
          <div className="brand-text">
            <h1 className="brand-title">{deckName}</h1>
            <span className="brand-cn">光棱卡册</span>
          </div>
        </div>

        {/* Discovery progress capsule */}
        {totalCount > 0 && (
          <div
            className="discovery-pill"
            title={`总计 ${totalCount} 张图库，每次随机展示 ${batchSize} 张`}
          >
            <span className="discovery-label">
              已探索 <strong>{discoveryCount}</strong> / {totalCount}
            </span>
            <span className="discovery-track" aria-hidden="true">
              <motion.span
                className="discovery-fill"
                animate={{ width: `${discoveryRatio}%` }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  background: `linear-gradient(90deg, ${primaryColor}, ${secondaryColor})`,
                }}
              />
            </span>
          </div>
        )}

        {/* Right utility actions */}
        <div className="header-actions">
          {showStudioHeaderButton && (
            <button
              type="button"
              className={`header-pill-btn ${hasCustomDraft ? 'has-draft' : ''}`}
              onClick={openStudio}
              aria-label="打开图库可视化管理工作台"
              title="一键导入 / 可视化编辑并导出 server/images.json"
            >
              <SlidersHorizontal size={15} />
              <span className="header-pill-label">管理图库</span>
              {hasCustomDraft && <span className="header-draft-dot" title="正在预览本地草稿" />}
            </button>
          )}

          <button
            type="button"
            className={`header-pill-btn ${favoriteCount > 0 ? 'has-favorites' : ''}`}
            onClick={() => setFavoritesOpen(true)}
            aria-label={`打开我的收藏，共 ${favoriteCount} 张`}
          >
            <Heart
              size={16}
              fill={favoriteCount > 0 ? '#fb7185' : 'none'}
              color={favoriteCount > 0 ? '#fb7185' : 'currentColor'}
            />
            <span className="header-pill-label">收藏</span>
            {favoriteCount > 0 && (
              <span className="header-count-badge">{favoriteCount}</span>
            )}
          </button>

          <button
            type="button"
            className={`header-icon-btn ${soundEnabled ? 'is-sound-on' : ''}`}
            onClick={handleToggleSound}
            aria-label={soundEnabled ? '关闭交互音效' : '开启交互音效'}
            title={soundEnabled ? '音效已开启（点击静音）' : '音效已关闭（点击开启）'}
          >
            {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>

          <button
            type="button"
            className="header-icon-btn"
            onClick={() => setShortcutsOpen(true)}
            aria-label="查看快捷键与交互说明"
            title="快捷键与手势指南 (?)"
          >
            <HelpCircle size={18} />
          </button>

          <a
            href="https://github.com/Black-king/LuminaDeck"
            target="_blank"
            rel="noopener noreferrer"
            className="header-icon-btn"
            aria-label="访问 GitHub 开源仓库 Black-king/LuminaDeck"
            title="GitHub 开源仓库 (Black-king/LuminaDeck)"
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
            </svg>
          </a>
        </div>
      </header>

      {/* Main interactive stage */}
      <main className="lumina-main">
        {loading ? (
          <div className="stage-state">
            <div className="stage-loader-ring" />
            <p className="stage-state-text">正在从潜空间唤醒光棱卡组...</p>
          </div>
        ) : error ? (
          <div className="stage-state">
            <p className="stage-state-title">图库加载遇到一点小问题</p>
            <p className="stage-state-text">{error}</p>
            <button
              type="button"
              className="retry-btn"
              onClick={() => void fetchInitialGallery()}
            >
              <RefreshCw size={15} />
              <span>重新加载</span>
            </button>
          </div>
        ) : (
          <>
            <CardDeck
              batch={batch}
              activeIndex={activeIndex}
              dealVersion={dealVersion}
              isShuffling={isShuffling}
              isFavorite={isFavorite}
              getThumbRect={getThumbRect}
              flingXDir={flingXDir}
              onNext={handleNext}
              onPrev={handlePrev}
              onSelectIndex={handleSelectIndex}
              onToggleFavorite={handleToggleFavoriteItem}
              onOpenLightbox={handleOpenDeckLightbox}
            />

            <DeckControls
              batch={batch}
              activeIndex={activeIndex}
              isShuffling={isShuffling}
              isCurrentFavorited={activeItem ? isFavorite(activeItem.id) : false}
              isFavorite={isFavorite}
              onPrev={() => handlePrev(-1)}
              onNext={() => handleNext(1)}
              onShuffle={() => void handleShuffleBatch()}
              onSelectIndex={handleSelectIndex}
              onRegisterThumb={handleRegisterThumb}
              onToggleCurrentFavorite={() => {
                if (activeItem) handleToggleFavoriteItem(activeItem);
              }}
              onOpenCurrentLightbox={() => {
                if (activeItem) handleOpenDeckLightbox(activeItem);
              }}
            />

            <p className="stage-hint">
              点击左右立体侧翼或拖拽甩卡 · 滚轮翻阅 · 双击放大看图 · 按 <kbd>Space</kbd> 星爆洗牌
            </p>
          </>
        )}
      </main>

      {/* Subtle floating feedback toast */}
      <div className="lumina-toast-wrap" aria-live="polite">
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              className="lumina-toast"
              role="status"
              initial={{ opacity: 0, y: -16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            >
              <Sparkles size={14} />
              <span>{toast.text}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Fullscreen immersive Lightbox */}
      <ArtworkLightbox
        items={lightboxItems}
        currentIndex={lightboxState ? lightboxState.index : null}
        isFavorite={isFavorite}
        onClose={() => setLightboxState(null)}
        onNavigate={(nextIndex) =>
          setLightboxState((prev) => (prev ? { ...prev, index: nextIndex } : null))
        }
        onToggleFavorite={handleToggleFavoriteItem}
      />

      {/* Astryx Drawer for saved Favorites */}
      <FavoritesDrawer
        isOpen={favoritesOpen}
        onOpenChange={setFavoritesOpen}
        favorites={favoriteItems}
        onOpenItem={handleOpenFavoritesLightbox}
        onRemoveFavorite={removeFavorite}
        onClearAll={clearFavorites}
      />

      {/* Shortcuts & gesture cheat sheet */}
      <ShortcutsPopover
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
