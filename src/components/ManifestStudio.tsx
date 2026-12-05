import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Download,
  Eye,
  FileJson,
  ImagePlus,
  ListPlus,
  Pipette,
  Plus,
  RotateCcw,
  Scan,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import type { GalleryItem, GalleryManifest } from '../types/gallery';
import { probeImageMetadata, resolveAmbientPalette } from '../utils/deckEngine';

interface ManifestStudioProps {
  initialManifest: GalleryManifest;
  hasCustomDraft: boolean;
  onApplyToGallery: (manifest: GalleryManifest) => void;
  onResetToRemote: () => void;
  onBackToGallery: () => void;
}

const ASPECT_PRESETS = ['9:16', '16:9', '21:9', '4:5', '1:1', '3:2'] as const;

const MODEL_PRESETS = [
  'GPT Image 2.6',
  'Midjourney v6.1',
  'Flux.1 Pro',
  'Nano Banana Pro',
] as const;

const CATEGORY_PRESETS = [
  '电影宽幅',
  '赛博霓虹',
  '超现实风景',
  '抽象光影',
  '3D 流体',
  '光影建筑',
  '角色插画',
] as const;

const CUSTOM_CATEGORIES_STORAGE_KEY = 'lumina-deck:custom-categories:v1';

function readCustomCategories(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_CATEGORIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

const AMBIENT_PRESETS: Array<{ name: string; primary: string; secondary: string }> = [
  { name: '光棱靛紫', primary: '#5B6EF5', secondary: '#E879F9' },
  { name: '赛博绯青', primary: '#F43F5E', secondary: '#0EA5E9' },
  { name: '极光碧蓝', primary: '#34D399', secondary: '#6366F1' },
  { name: '落日熔金', primary: '#F97316', secondary: '#EC4899' },
  { name: '冰川星穹', primary: '#60A5FA', secondary: '#818CF8' },
  { name: '深空玫瑰', primary: '#E11D48', secondary: '#4F46E5' },
  { name: '琉璃碧海', primary: '#06B6D4', secondary: '#2563EB' },
  { name: '鎏金暗夜', primary: '#EAB308', secondary: '#7C3AED' },
];

/**
 * Derive ultra-lightweight preview URLs for Studio sidebar (48x48) and preview pane
 * without modifying the user's saved original URL. Drops 4MB raw PNGs to ~3KB WebP!
 */
function toStudioThumbUrl(rawUrl: string, size: 'tiny' | 'preview'): string {
  const url = rawUrl.trim();
  if (!url) return '';

  // Cloudinary: inject lightweight on-the-fly transform if none present
  if (url.includes('res.cloudinary.com/') && url.includes('/image/upload/')) {
    const afterUpload = url.split('/image/upload/')[1] ?? '';
    const hasTransform = !/^v\d+\//.test(afterUpload);
    if (!hasTransform) {
      const transform =
        size === 'tiny'
          ? 'c_fill,w_128,h_128,f_auto,q_auto'
          : 'c_limit,w_960,f_auto,q_auto';
      return url.replace('/image/upload/', `/image/upload/${transform}/`);
    }
  }

  // Unsplash: downsize width parameter
  if (url.includes('images.unsplash.com/')) {
    const targetW = size === 'tiny' ? 140 : 960;
    if (/[?&]w=\d+/.test(url)) {
      return url.replace(/([?&])w=\d+/g, `$1w=${targetW}`);
    }
  }

  return url;
}

interface StudioListRowProps {
  id: string;
  title: string;
  thumbSrc: string;
  aspectRatio?: string;
  model?: string;
  hasPrompt: boolean;
  isSelected: boolean;
  onSelect: (id: string) => void;
}

const StudioListRow = memo(function StudioListRow({
  id,
  title,
  thumbSrc,
  aspectRatio,
  model,
  hasPrompt,
  isSelected,
  onSelect,
}: StudioListRowProps) {
  return (
    <button
      type="button"
      className={`studio-list-row ${isSelected ? 'is-selected' : ''}`}
      onClick={() => onSelect(id)}
    >
      <div className="studio-row-thumb">
        {thumbSrc ? (
          <img
            src={thumbSrc}
            alt={title}
            loading="lazy"
            decoding="async"
            width={48}
            height={48}
          />
        ) : (
          <ImagePlus size={16} />
        )}
      </div>

      <div className="studio-row-info">
        <div className="studio-row-title">{title || '未命名作品'}</div>
        <div className="studio-row-meta">
          <span>{aspectRatio || '自动比例'}</span>
          {model && <span>{model}</span>}
          {hasPrompt && <span className="studio-row-prompt-dot">含 Prompt</span>}
        </div>
      </div>
    </button>
  );
});

function createEmptyItem(existingCount: number): GalleryItem {
  const palette = AMBIENT_PRESETS[existingCount % AMBIENT_PRESETS.length];
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: `lumina-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    title: `新作品 #${existingCount + 1}`,
    subtitle: '',
    url: '',
    thumbnailUrl: '',
    aspectRatio: '16:9',
    accentColor: palette.primary,
    secondaryColor: palette.secondary,
    category: 'AI 灵感',
    model: 'GPT Image 2.6',
    prompt: '',
    createdAt: today,
  };
}

function buildCleanManifest(
  deckName: string,
  subtitle: string,
  batchSize: number,
  items: GalleryItem[]
): GalleryManifest {
  const cleanItems: GalleryItem[] = items
    .filter((it) => it.url.trim().length > 0)
    .map((it, idx) => {
      const cleaned: GalleryItem = {
        id: it.id.trim() || `lumina-${idx + 1}`,
        title: it.title.trim() || `未命名作品 #${idx + 1}`,
        url: it.url.trim(),
      };
      if (it.subtitle?.trim()) cleaned.subtitle = it.subtitle.trim();
      if (it.thumbnailUrl?.trim()) cleaned.thumbnailUrl = it.thumbnailUrl.trim();
      if (it.aspectRatio?.trim()) cleaned.aspectRatio = it.aspectRatio.trim();
      if (it.accentColor?.trim()) cleaned.accentColor = it.accentColor.trim();
      if (it.secondaryColor?.trim()) cleaned.secondaryColor = it.secondaryColor.trim();
      if (it.category?.trim()) cleaned.category = it.category.trim();
      if (it.model?.trim()) cleaned.model = it.model.trim();
      if (it.prompt?.trim()) cleaned.prompt = it.prompt.trim();
      if (it.createdAt?.trim()) cleaned.createdAt = it.createdAt.trim();
      return cleaned;
    });

  return {
    deckName: deckName.trim() || 'Lumina Deck',
    subtitle: subtitle.trim() || '光棱卡册 · AI 视觉灵感随机画廊',
    batchSize: Math.max(3, Math.min(10, Math.round(batchSize) || 6)),
    items: cleanItems,
  };
}

export function ManifestStudio({
  initialManifest,
  hasCustomDraft,
  onApplyToGallery,
  onResetToRemote,
  onBackToGallery,
}: ManifestStudioProps) {
  const [deckName, setDeckName] = useState(initialManifest.deckName || 'Lumina Deck');
  const [subtitle, setSubtitle] = useState(
    initialManifest.subtitle || '光棱卡册 · AI 视觉灵感随机画廊'
  );
  const [batchSize, setBatchSize] = useState(initialManifest.batchSize || 6);
  const [items, setItems] = useState<GalleryItem[]>(() =>
    initialManifest.items.length > 0 ? [...initialManifest.items] : [createEmptyItem(0)]
  );
  const [selectedId, setSelectedId] = useState<string>(
    () => initialManifest.items[0]?.id ?? ''
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Batch URL import modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchInput, setBatchInput] = useState('');
  const [batchDefaultModel, setBatchDefaultModel] = useState('GPT Image 2.6');
  const [batchDefaultCategory, setBatchDefaultCategory] = useState('AI 灵感');
  const [batchImporting, setBatchImporting] = useState(false);

  // Custom style categories (persisted in localStorage)
  const [customCategories, setCustomCategories] = useState<string[]>(() =>
    readCustomCategories()
  );
  const [addingCustomCat, setAddingCustomCat] = useState(false);
  const [customCatDraft, setCustomCatDraft] = useState('');

  // Feedback states
  const [probingRatio, setProbingRatio] = useState(false);
  const [probingColor, setProbingColor] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [studioNotice, setStudioNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoProbeTimerRef = useRef<number | null>(null);

  const flashNotice = (msg: string) => {
    setStudioNotice(msg);
    window.setTimeout(() => {
      setStudioNotice((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.title.toLowerCase().includes(q) ||
        (it.subtitle ?? '').toLowerCase().includes(q) ||
        (it.category ?? '').toLowerCase().includes(q) ||
        (it.prompt ?? '').toLowerCase().includes(q) ||
        (it.model ?? '').toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedId) ?? items[0] ?? null,
    [items, selectedId]
  );

  const selectedIndex = useMemo(
    () => (selectedItem ? items.findIndex((it) => it.id === selectedItem.id) : -1),
    [items, selectedItem]
  );

  const validCount = useMemo(
    () => items.filter((it) => it.url.trim().length > 0).length,
    [items]
  );

  const handleSelectRow = useCallback((id: string) => {
    setSelectedId(id);
  }, []);

  const updateSelected = (patch: Partial<GalleryItem>) => {
    if (!selectedItem) return;
    setItems((prev) =>
      prev.map((it) => (it.id === selectedItem.id ? { ...it, ...patch } : it))
    );
  };

  const persistCustomCategories = (next: string[]) => {
    setCustomCategories(next);
    try {
      window.localStorage.setItem(CUSTOM_CATEGORIES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleSaveCustomCategory = (rawName: string) => {
    const name = rawName.trim();
    if (!name) return;
    const isPreset = (CATEGORY_PRESETS as readonly string[]).includes(name);
    if (!isPreset && !customCategories.includes(name)) {
      persistCustomCategories([...customCategories, name]);
    }
    updateSelected({ category: name });
    setCustomCatDraft('');
    setAddingCustomCat(false);
    flashNotice(`已添加并应用自定义风格「${name}」`);
  };

  const handleRemoveCustomCategory = (name: string) => {
    persistCustomCategories(customCategories.filter((c) => c !== name));
  };

  const handleAddSingle = () => {
    const fresh = createEmptyItem(items.length);
    setItems((prev) => [fresh, ...prev]);
    setSelectedId(fresh.id);
    flashNotice('已新建空白作品卡片，填入图床链接即可预览');
  };

  const handleDeleteItem = (id: string) => {
    setItems((prev) => {
      const next = prev.filter((it) => it.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id ?? '');
      }
      return next;
    });
  };

  const handleDuplicateItem = (item: GalleryItem) => {
    const copy: GalleryItem = {
      ...item,
      id: `lumina-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      title: `${item.title} (副本)`,
    };
    setItems((prev) => {
      const idx = prev.findIndex((x) => x.id === item.id);
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    setSelectedId(copy.id);
  };

  const handleMoveItem = (id: string, delta: -1 | 1) => {
    setItems((prev) => {
      const idx = prev.findIndex((x) => x.id === id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  // Auto-detect real aspect ratio & dominant ambient colors from image pixels
  const handleDetectRatioAndColor = async (targetUrl?: string, silent = false) => {
    const urlToProbe = (targetUrl ?? selectedItem?.url ?? '').trim();
    if (!urlToProbe || !selectedItem) return;
    const itemId = selectedItem.id;

    setProbingRatio(true);
    const info = await probeImageMetadata(urlToProbe);
    setProbingRatio(false);

    const patch: Partial<GalleryItem> = {};
    if (info.aspectRatio) patch.aspectRatio = info.aspectRatio;
    if (info.primaryColor) patch.accentColor = info.primaryColor;
    if (info.secondaryColor) patch.secondaryColor = info.secondaryColor;

    if (Object.keys(patch).length > 0) {
      setItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
      );
      if (!silent) {
        if (info.aspectRatio && info.primaryColor) {
          flashNotice(
            `已自动识别画幅 ${info.aspectRatio} 并提取主色 ${info.primaryColor}`
          );
        } else if (info.aspectRatio) {
          flashNotice(
            `已识别画幅 ${info.aspectRatio}（该图床未开放 CORS，请手动点选下方氛围色）`
          );
        }
      }
    } else if (!silent) {
      flashNotice('未能读取该链接的像素信息，请检查链接是否可公网访问');
    }
  };

  // Dedicated one-click extract dominant colors from current image
  const handleExtractColorsOnly = async () => {
    if (!selectedItem?.url.trim()) return;
    const itemId = selectedItem.id;
    setProbingColor(true);
    const info = await probeImageMetadata(selectedItem.url.trim());
    setProbingColor(false);

    if (info.primaryColor && info.secondaryColor) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? {
                ...it,
                accentColor: info.primaryColor!,
                secondaryColor: info.secondaryColor!,
              }
            : it
        )
      );
      flashNotice(`已从图片自动提取氛围色：${info.primaryColor} / ${info.secondaryColor}`);
    } else {
      flashNotice('该图床暂未开启 CORS 跨域读取，可使用右侧色板手动微调');
    }
  };

  const handleUrlChange = (nextUrl: string) => {
    updateSelected({ url: nextUrl });
    if (autoProbeTimerRef.current) {
      window.clearTimeout(autoProbeTimerRef.current);
    }
    const trimmed = nextUrl.trim();
    if (/^https?:\/\/.+\..+/i.test(trimmed)) {
      autoProbeTimerRef.current = window.setTimeout(() => {
        void handleDetectRatioAndColor(trimmed, true);
      }, 650);
    }
  };

  // One-click import local images.json file
  const handleImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as GalleryManifest | GalleryItem[];
      const importedItems = Array.isArray(parsed) ? parsed : parsed.items;
      if (!Array.isArray(importedItems)) {
        throw new Error('JSON 中缺少 items 数组');
      }
      const normalized = importedItems
        .filter((it) => Boolean(it && it.url))
        .map((it, idx) => ({
          ...it,
          id: it.id || `imported-${Date.now()}-${idx + 1}`,
          title: it.title || `导入作品 #${idx + 1}`,
        }));

      if (!Array.isArray(parsed)) {
        if (parsed.deckName) setDeckName(parsed.deckName);
        if (parsed.subtitle) setSubtitle(parsed.subtitle);
        if (parsed.batchSize) setBatchSize(parsed.batchSize);
      }

      setItems(normalized.length > 0 ? normalized : [createEmptyItem(0)]);
      setSelectedId(normalized[0]?.id ?? '');
      flashNotice(`已成功导入 ${normalized.length} 张作品清单`);
    } catch (err) {
      flashNotice(`导入失败：${(err as Error).message || '请确认是合法的 images.json'}`);
    }
  };

  // Batch paste URLs (supports `URL` or `URL | 标题 | 提示词` per line) + auto aspect detection
  const handleBatchImportUrls = async () => {
    const lines = batchInput
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && /^https?:\/\//i.test(line));

    if (lines.length === 0) {
      flashNotice('请粘贴至少一条以 http:// 或 https:// 开头的图片外链');
      return;
    }

    setBatchImporting(true);
    const today = new Date().toISOString().slice(0, 10);

    const parsedDrafts = lines.map((line, i) => {
      const [rawUrl, rawTitle, rawPrompt] = line.split('|').map((s) => s.trim());
      const palette = AMBIENT_PRESETS[(items.length + i) % AMBIENT_PRESETS.length];
      let fallbackTitle = `AI 作品 #${items.length + i + 1}`;
      try {
        const pathname = new URL(rawUrl).pathname;
        const filename = pathname.split('/').pop()?.replace(/\.[^.]+$/, '');
        if (filename && filename.length >= 2 && filename.length <= 36) {
          fallbackTitle = decodeURIComponent(filename).replace(/[-_]+/g, ' ');
        }
      } catch {
        // Use numbered fallback
      }

      return {
        id: `lumina-${Date.now().toString(36)}-${i + 1}`,
        title: rawTitle || fallbackTitle,
        subtitle: '',
        url: rawUrl,
        aspectRatio: '16:9',
        accentColor: palette.primary,
        secondaryColor: palette.secondary,
        category: batchDefaultCategory.trim() || 'AI 灵感',
        model: batchDefaultModel.trim() || 'GPT Image 2.6',
        prompt: rawPrompt || '',
        createdAt: today,
      } satisfies GalleryItem;
    });

    // Probe real natural aspect ratios AND real dominant colors in parallel
    const probed = await Promise.all(
      parsedDrafts.map(async (draft) => {
        const info = await probeImageMetadata(draft.url);
        return {
          ...draft,
          aspectRatio: info.aspectRatio ?? draft.aspectRatio,
          accentColor: info.primaryColor ?? draft.accentColor,
          secondaryColor: info.secondaryColor ?? draft.secondaryColor,
        };
      })
    );

    setItems((prev) => [...probed, ...prev]);
    setSelectedId(probed[0].id);
    setBatchImporting(false);
    setBatchInput('');
    setBatchModalOpen(false);
    flashNotice(`已批量导入 ${probed.length} 张外链图片，并自动识别了画幅与氛围主色`);
  };

  // Export as formatted images.json file download
  const handleDownloadJson = () => {
    const manifest = buildCleanManifest(deckName, subtitle, batchSize, items);
    if (manifest.items.length === 0) {
      flashNotice('至少需要 1 张包含有效图片外链的作品才能导出');
      return;
    }
    const json = `${JSON.stringify(manifest, null, 2)}\n`;
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = 'images.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(downloadUrl);
    flashNotice(`已导出 images.json（共 ${manifest.items.length} 张），替换 server/images.json 即可生效`);
  };

  // Copy JSON to clipboard (convenient for pasting straight into GitHub or R2)
  const handleCopyJson = async () => {
    const manifest = buildCleanManifest(deckName, subtitle, batchSize, items);
    const json = `${JSON.stringify(manifest, null, 2)}\n`;
    try {
      await navigator.clipboard.writeText(json);
      setCopiedJson(true);
      flashNotice('已复制完整 JSON，可直接粘贴替换项目中的 server/images.json');
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      flashNotice('浏览器未授予剪贴板权限，请使用「导出 images.json」下载');
    }
  };

  // Apply live draft directly to the 3D card stack gallery
  const handleApplyAndPreview = () => {
    const manifest = buildCleanManifest(deckName, subtitle, batchSize, items);
    if (manifest.items.length === 0) {
      flashNotice('请先添加至少 1 张包含有效图片链接的作品');
      return;
    }
    onApplyToGallery(manifest);
  };

  const [previewPrimary, previewSecondary] = resolveAmbientPalette(selectedItem);

  return (
    <div className="studio-page">
      {/* Hidden local JSON file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleImportJsonFile(file);
            e.target.value = '';
          }
        }}
      />

      {/* Studio Top Bar */}
      <header className="studio-topbar">
        <div className="studio-topbar-left">
          <button
            type="button"
            className="studio-back-btn"
            onClick={onBackToGallery}
          >
            <ArrowLeft size={16} />
            <span>返回画廊</span>
          </button>

          <div className="studio-heading-group">
            <h1 className="studio-title">Lumina Studio</h1>
            <span className="studio-subtitle">images.json 可视化图库工作台</span>
            <Badge label={`${validCount} 张有效作品`} variant="purple" />
          </div>
        </div>

        <div className="studio-topbar-actions">
          <button
            type="button"
            className="studio-btn studio-btn-ghost"
            onClick={() => fileInputRef.current?.click()}
            title="从本地选择已有的 images.json 导入编辑"
          >
            <Upload size={15} />
            <span>导入 JSON</span>
          </button>

          <button
            type="button"
            className="studio-btn studio-btn-ghost"
            onClick={() => setBatchModalOpen(true)}
            title="批量粘贴 Cloudflare R2 / Cloudinary 图床链接，自动识别画幅"
          >
            <ListPlus size={15} />
            <span>批量粘外链</span>
          </button>

          <button
            type="button"
            className="studio-btn studio-btn-ghost"
            onClick={handleCopyJson}
          >
            {copiedJson ? <Check size={15} /> : <Copy size={15} />}
            <span>{copiedJson ? '已复制' : '复制 JSON'}</span>
          </button>

          <button
            type="button"
            className="studio-btn studio-btn-secondary"
            onClick={handleDownloadJson}
          >
            <Download size={15} />
            <span>导出 images.json</span>
          </button>

          <button
            type="button"
            className="studio-btn studio-btn-primary"
            onClick={handleApplyAndPreview}
          >
            <Eye size={15} />
            <span>应用到画廊预览</span>
          </button>
        </div>
      </header>

      {/* Optional notification banner */}
      <AnimatePresence>
        {studioNotice && (
          <motion.div
            className="studio-notice"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
          >
            <Sparkles size={14} />
            <span>{studioNotice}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Deck Settings Strip */}
      <section className="studio-global-bar" aria-label="画廊全局参数">
        <label className="studio-inline-field">
          <span>画廊名称</span>
          <input
            type="text"
            value={deckName}
            onChange={(e) => setDeckName(e.target.value)}
            placeholder="Lumina Deck"
          />
        </label>

        <label className="studio-inline-field studio-inline-field-wide">
          <span>副标题</span>
          <input
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="光棱卡册 · AI 视觉灵感随机画廊"
          />
        </label>

        <label className="studio-inline-field studio-inline-field-narrow">
          <span>每次随机张数</span>
          <input
            type="number"
            min={3}
            max={10}
            value={batchSize}
            onChange={(e) => setBatchSize(Number(e.target.value) || 6)}
          />
        </label>

        {hasCustomDraft && (
          <button
            type="button"
            className="studio-reset-btn"
            onClick={() => {
              onResetToRemote();
              flashNotice('已恢复为默认线上 images.json');
            }}
            title="清除本地预览草稿，重新拉取线上默认清单"
          >
            <RotateCcw size={14} />
            <span>恢复线上默认</span>
          </button>
        )}
      </section>

      {/* Main Split Workspace */}
      <div className="studio-workspace">
        {/* Left List Column */}
        <aside className="studio-sidebar">
          <div className="studio-sidebar-top">
            <div className="studio-search-box">
              <Search size={15} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索标题、提示词或分类..."
              />
            </div>
            <button
              type="button"
              className="studio-add-btn"
              onClick={handleAddSingle}
              title="新建一张作品"
            >
              <Plus size={16} />
              <span>新增</span>
            </button>
          </div>

          <div className="studio-item-list">
            {filteredItems.map((item) => (
              <StudioListRow
                key={item.id}
                id={item.id}
                title={item.title}
                thumbSrc={toStudioThumbUrl(item.thumbnailUrl || item.url, 'tiny')}
                aspectRatio={item.aspectRatio}
                model={item.model}
                hasPrompt={Boolean(item.prompt)}
                isSelected={selectedItem?.id === item.id}
                onSelect={handleSelectRow}
              />
            ))}

            {filteredItems.length === 0 && (
              <div className="studio-list-empty">没有匹配的作品，试试清空搜索或点击上方「新增」。</div>
            )}
          </div>
        </aside>

        {/* Right Visual Editor Column */}
        <section className="studio-editor">
          {selectedItem ? (
            <div className="studio-editor-inner">
              {/* Visual Preview Banner */}
              <div
                className="studio-preview-stage"
                style={{
                  background: `radial-gradient(circle at 25% 35%, ${previewPrimary}36 0%, ${previewSecondary}22 50%, rgba(8, 10, 18, 0.92) 100%)`,
                }}
              >
                <div className="studio-preview-media">
                  {selectedItem.url ? (
                    <img
                      src={toStudioThumbUrl(
                        selectedItem.thumbnailUrl || selectedItem.url,
                        'preview'
                      )}
                      alt={selectedItem.title}
                      decoding="async"
                      className="studio-preview-img"
                    />
                  ) : (
                    <div className="studio-preview-empty">
                      <ImagePlus size={30} />
                      <span>在下方填入图床图片 URL 即可实时预览</span>
                    </div>
                  )}
                </div>

                <div className="studio-preview-toolbar">
                  <span className="studio-preview-index">
                    当前编辑：第 {selectedIndex + 1} / {items.length} 张
                  </span>
                  <div className="studio-preview-ops">
                    <button
                      type="button"
                      className="studio-mini-btn"
                      onClick={() => handleMoveItem(selectedItem.id, -1)}
                      disabled={selectedIndex <= 0}
                      title="上移"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="studio-mini-btn"
                      onClick={() => handleMoveItem(selectedItem.id, 1)}
                      disabled={selectedIndex >= items.length - 1}
                      title="下移"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="studio-mini-btn"
                      onClick={() => handleDuplicateItem(selectedItem)}
                      title="复制此项"
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      className="studio-mini-btn studio-mini-danger"
                      onClick={() => handleDeleteItem(selectedItem.id)}
                      title="删除此项"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Structured Form Grid */}
              <div className="studio-form-grid">
                <label className="studio-field studio-field-span2">
                  <span className="studio-label">
                    高清原图外链 URL <em>*必填</em>
                  </span>
                  <div className="studio-input-with-btn">
                    <input
                      type="url"
                      value={selectedItem.url}
                      onChange={(e) => handleUrlChange(e.target.value)}
                      placeholder="https://你的R2或Cloudinary域名/artwork.webp"
                    />
                    <button
                      type="button"
                      className="studio-detect-btn"
                      onClick={() => void handleDetectRatioAndColor()}
                      disabled={!selectedItem.url.trim() || probingRatio}
                    >
                      <Scan size={14} />
                      <span>{probingRatio ? '识别中...' : '识画幅 & 取色'}</span>
                    </button>
                  </div>
                </label>

                <label className="studio-field studio-field-span2">
                  <span className="studio-label">缩略图外链 URL（可选，留空自动复用原图）</span>
                  <input
                    type="url"
                    value={selectedItem.thumbnailUrl ?? ''}
                    onChange={(e) => updateSelected({ thumbnailUrl: e.target.value })}
                    placeholder="可选：填入压缩尺寸外链让卡片翻页更快"
                  />
                </label>

                <label className="studio-field">
                  <span className="studio-label">
                    作品标题 <em>*必填</em>
                  </span>
                  <input
                    type="text"
                    value={selectedItem.title}
                    onChange={(e) => updateSelected({ title: e.target.value })}
                    placeholder="例如：霓虹雨夜圣殿"
                  />
                </label>

                <label className="studio-field">
                  <span className="studio-label">英文副标题（可选）</span>
                  <input
                    type="text"
                    value={selectedItem.subtitle ?? ''}
                    onChange={(e) => updateSelected({ subtitle: e.target.value })}
                    placeholder="例如：Neon Rain Sanctum"
                  />
                </label>

                {/* Aspect Ratio Preset Selector */}
                <div className="studio-field">
                  <span className="studio-label">画幅比例（自适应舞台尺寸）</span>
                  <div className="studio-chip-row">
                    {ASPECT_PRESETS.map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        className={`studio-chip ${
                          selectedItem.aspectRatio === ratio ? 'is-active' : ''
                        }`}
                        onClick={() => updateSelected({ aspectRatio: ratio })}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Model Selector */}
                <label className="studio-field">
                  <span className="studio-label">生成模型标签（可选）</span>
                  <input
                    type="text"
                    value={selectedItem.model ?? ''}
                    onChange={(e) => updateSelected({ model: e.target.value })}
                    placeholder="GPT Image 2.6"
                  />
                  <div className="studio-chip-row studio-chip-row-compact">
                    {MODEL_PRESETS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`studio-chip ${selectedItem.model === m ? 'is-active' : ''}`}
                        onClick={() => updateSelected({ model: m })}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </label>

                {/* Category & Date */}
                <div className="studio-field">
                  <label className="studio-label" htmlFor="studio-category-input">
                    风格分类
                  </label>
                  <input
                    id="studio-category-input"
                    type="text"
                    value={selectedItem.category ?? ''}
                    onChange={(e) => updateSelected({ category: e.target.value })}
                    placeholder="可直接输入任意自定义风格，或点击下方标签"
                  />
                  <div className="studio-chip-row studio-chip-row-compact">
                    {CATEGORY_PRESETS.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`studio-chip ${selectedItem.category === cat ? 'is-active' : ''}`}
                        onClick={() => updateSelected({ category: cat })}
                      >
                        {cat}
                      </button>
                    ))}

                    {customCategories.map((cat) => (
                      <span
                        key={cat}
                        className={`studio-chip studio-chip-custom ${
                          selectedItem.category === cat ? 'is-active' : ''
                        }`}
                      >
                        <button
                          type="button"
                          className="studio-chip-select"
                          onClick={() => updateSelected({ category: cat })}
                        >
                          {cat}
                        </button>
                        <button
                          type="button"
                          className="studio-chip-remove"
                          onClick={() => handleRemoveCustomCategory(cat)}
                          aria-label={`移除自定义风格 ${cat}`}
                          title="移除该自定义标签"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}

                    {addingCustomCat ? (
                      <span className="studio-custom-cat-inline">
                        <input
                          type="text"
                          autoFocus
                          value={customCatDraft}
                          onChange={(e) => setCustomCatDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveCustomCategory(customCatDraft);
                            } else if (e.key === 'Escape') {
                              setAddingCustomCat(false);
                              setCustomCatDraft('');
                            }
                          }}
                          placeholder="输入风格名..."
                          maxLength={18}
                        />
                        <button
                          type="button"
                          className="studio-custom-cat-ok"
                          onClick={() => handleSaveCustomCategory(customCatDraft)}
                          title="确认添加"
                        >
                          <Check size={12} />
                        </button>
                        <button
                          type="button"
                          className="studio-custom-cat-cancel"
                          onClick={() => {
                            setAddingCustomCat(false);
                            setCustomCatDraft('');
                          }}
                          title="取消"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="studio-chip studio-chip-add"
                        onClick={() => setAddingCustomCat(true)}
                      >
                        <Plus size={12} />
                        <span>自定义</span>
                      </button>
                    )}
                  </div>
                </div>

                <label className="studio-field">
                  <span className="studio-label">创作日期（可选）</span>
                  <input
                    type="date"
                    value={selectedItem.createdAt ?? ''}
                    onChange={(e) => updateSelected({ createdAt: e.target.value })}
                  />
                </label>

                {/* Prompt Editor */}
                <label className="studio-field studio-field-span2">
                  <span className="studio-label">
                    Prompt 提示词（在全屏灯箱中展示并支持一键复制，留空则自动隐藏）
                  </span>
                  <textarea
                    rows={4}
                    value={selectedItem.prompt ?? ''}
                    onChange={(e) => updateSelected({ prompt: e.target.value })}
                    placeholder="粘贴你生成这张 AI 图片时的中/英文 Prompt 提示词..."
                  />
                </label>

                {/* Ambient Palette Picker */}
                <div className="studio-field studio-field-span2">
                  <div className="studio-label-row">
                    <span className="studio-label">
                      氛围光主色 / 辅色（支持从图片自动取色、一键预设或自定义微调）
                    </span>
                    <button
                      type="button"
                      className="studio-chip studio-chip-extract"
                      onClick={() => void handleExtractColorsOnly()}
                      disabled={!selectedItem.url.trim() || probingColor}
                    >
                      <Pipette size={12} />
                      <span>{probingColor ? '取色中...' : '从图片自动取色'}</span>
                    </button>
                  </div>
                  <div className="studio-palette-bar">
                    <div className="studio-color-pickers">
                      <label className="studio-color-input">
                        <input
                          type="color"
                          value={selectedItem.accentColor || previewPrimary}
                          onChange={(e) => updateSelected({ accentColor: e.target.value })}
                        />
                        <span>主色 {selectedItem.accentColor || previewPrimary}</span>
                      </label>
                      <label className="studio-color-input">
                        <input
                          type="color"
                          value={selectedItem.secondaryColor || previewSecondary}
                          onChange={(e) => updateSelected({ secondaryColor: e.target.value })}
                        />
                        <span>辅色 {selectedItem.secondaryColor || previewSecondary}</span>
                      </label>
                    </div>

                    <div className="studio-preset-dots">
                      {AMBIENT_PRESETS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          className="studio-preset-dot"
                          title={`套用「${preset.name}」氛围配色`}
                          style={{
                            background: `linear-gradient(135deg, ${preset.primary}, ${preset.secondary})`,
                          }}
                          onClick={() =>
                            updateSelected({
                              accentColor: preset.primary,
                              secondaryColor: preset.secondary,
                            })
                          }
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="studio-editor-empty">
              <FileJson size={34} />
              <p>左侧列表为空，点击「新增」或「批量粘外链」开始添加你的 AI 作品吧。</p>
            </div>
          )}
        </section>
      </div>

      {/* Batch URL Import Modal */}
      <AnimatePresence>
        {batchModalOpen && (
          <motion.div
            className="shortcuts-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !batchImporting && setBatchModalOpen(false)}
          >
            <motion.div
              className="batch-modal-card"
              role="dialog"
              aria-modal="true"
              aria-label="批量粘贴图床外链导入"
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="shortcuts-header">
                <div className="shortcuts-title-wrap">
                  <ListPlus size={18} />
                  <h3>批量粘贴图床外链导入</h3>
                </div>
                <button
                  type="button"
                  className="shortcuts-close"
                  onClick={() => !batchImporting && setBatchModalOpen(false)}
                  aria-label="关闭"
                >
                  <X size={16} />
                </button>
              </div>

              <p className="batch-modal-desc">
                每行一条图片外链（来自 Cloudflare R2 / Cloudinary / OSS 等），导入时会自动探测每张图的真实比例（9:16、16:9、21:9）。也支持用竖线附带标题和提示词：<code>图片URL | 作品标题 | Prompt提示词</code>
              </p>

              <div className="batch-defaults-row">
                <label className="studio-field">
                  <span className="studio-label">默认模型标签</span>
                  <input
                    type="text"
                    value={batchDefaultModel}
                    onChange={(e) => setBatchDefaultModel(e.target.value)}
                  />
                </label>
                <label className="studio-field">
                  <span className="studio-label">默认分类</span>
                  <input
                    type="text"
                    value={batchDefaultCategory}
                    onChange={(e) => setBatchDefaultCategory(e.target.value)}
                  />
                </label>
              </div>

              <textarea
                className="batch-textarea"
                rows={7}
                value={batchInput}
                onChange={(e) => setBatchInput(e.target.value)}
                placeholder={
                  'https://img.yourdomain.com/art-01.webp\nhttps://img.yourdomain.com/art-02.webp | 赛博雨夜 | neon cyberpunk rain city, cinematic 21:9'
                }
              />

              <div className="batch-modal-footer">
                <button
                  type="button"
                  className="studio-btn studio-btn-ghost"
                  onClick={() => setBatchModalOpen(false)}
                  disabled={batchImporting}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="studio-btn studio-btn-primary"
                  onClick={() => void handleBatchImportUrls()}
                  disabled={batchImporting}
                >
                  <Sparkles size={15} />
                  <span>{batchImporting ? '正在识别图片画幅...' : '批量导入并识别画幅'}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
