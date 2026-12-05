import { Expand, Heart, Trash2, X } from 'lucide-react';
import { Drawer } from '@astryxdesign/core/Drawer';
import { Button } from '@astryxdesign/core/Button';
import { Badge } from '@astryxdesign/core/Badge';
import type { GalleryItem } from '../types/gallery';

interface FavoritesDrawerProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  favorites: GalleryItem[];
  onOpenItem: (index: number) => void;
  onRemoveFavorite: (id: string) => void;
  onClearAll: () => void;
}

export function FavoritesDrawer({
  isOpen,
  onOpenChange,
  favorites,
  onOpenItem,
  onRemoveFavorite,
  onClearAll,
}: FavoritesDrawerProps) {
  return (
    <Drawer
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      label="我的收藏卡册"
      side="end"
      width={440}
      padding={5}
    >
      <div className="favorites-drawer-content">
        <div className="favorites-drawer-header">
          <div className="favorites-drawer-title-group">
            <h2 className="favorites-drawer-title">我的收藏</h2>
            <Badge label={`${favorites.length} 张`} variant="pink" />
          </div>
          <div className="favorites-drawer-actions">
            {favorites.length > 0 && (
              <Button
                label="清空"
                variant="ghost"
                size="sm"
                onClick={onClearAll}
              />
            )}
            <button
              type="button"
              className="shortcuts-close"
              onClick={() => onOpenChange(false)}
              aria-label="关闭收藏抽屉"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <p className="favorites-drawer-hint">
          收藏自动保存在本地浏览器，随机换批时可随时回看或全屏放大欣赏。
        </p>

        {favorites.length === 0 ? (
          <div className="favorites-empty">
            <div className="favorites-empty-icon">
              <Heart size={28} />
            </div>
            <p className="favorites-empty-title">还没有收藏任何灵感作品</p>
            <p className="favorites-empty-desc">
              在主舞台<strong>双击图片</strong>、点击爱心图标或按下键盘 <kbd>F</kbd> 即可收入卡册。
            </p>
          </div>
        ) : (
          <div className="favorites-grid">
            {favorites.map((item, idx) => (
              <div key={item.id} className="favorite-tile">
                <button
                  type="button"
                  className="favorite-tile-trigger"
                  onClick={() => onOpenItem(idx)}
                  aria-label={`全屏查看 ${item.title}`}
                >
                  <img
                    src={item.thumbnailUrl || item.url}
                    alt={item.title}
                    loading="lazy"
                    className="favorite-tile-img"
                  />
                  <div className="favorite-tile-overlay">
                    <Expand size={15} />
                  </div>
                </button>

                <div className="favorite-tile-meta">
                  <div className="favorite-tile-text">
                    <span className="favorite-tile-name">{item.title}</span>
                    {item.category && (
                      <span className="favorite-tile-cat">{item.category}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="favorite-remove-btn"
                    onClick={() => onRemoveFavorite(item.id)}
                    aria-label={`取消收藏 ${item.title}`}
                    title="移出收藏"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Drawer>
  );
}
