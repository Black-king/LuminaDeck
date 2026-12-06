import { AnimatePresence, motion } from 'framer-motion';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsPopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: ['Space', 'R'], desc: '随机抽取全新一批卡片' },
  { keys: ['←', '→'], desc: '在当前卡组中切换上/下一张' },
  { keys: ['滚轮 / 拖拽'], desc: '左右甩卡或上下滚轮翻阅' },
  { keys: ['F'], desc: '收藏 / 取消收藏当前作品' },
  { keys: ['Enter', '双击图片'], desc: '放大查看全屏沉浸灯箱与 Prompt' },
  { keys: ['Esc'], desc: '关闭灯箱或收藏抽屉' },
];

export function ShortcutsPopover({ isOpen, onClose }: ShortcutsPopoverProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="shortcuts-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="shortcuts-card"
            role="dialog"
            aria-modal="true"
            aria-label="交互与快捷键指南"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shortcuts-header">
              <div className="shortcuts-title-wrap">
                <Keyboard size={18} />
                <h3>交互与快捷键</h3>
              </div>
              <button
                type="button"
                className="shortcuts-close"
                onClick={onClose}
                aria-label="关闭"
              >
                <X size={16} />
              </button>
            </div>

            <div className="shortcuts-list">
              {SHORTCUTS.map((row) => (
                <div key={row.desc} className="shortcut-row">
                  <span className="shortcut-desc">{row.desc}</span>
                  <div className="shortcut-keys">
                    {row.keys.map((k) => (
                      <kbd key={k} className="shortcut-kbd">
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
