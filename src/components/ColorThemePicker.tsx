import React, {useEffect, useRef, useState} from 'react';
import {Check, Moon, Palette, Sun} from 'lucide-react';
import {
  COLOR_THEME_GROUPS,
  COLOR_THEMES,
  ColorThemeId,
  getColorThemeOption,
} from '../utils/colorThemes';

interface ColorThemePickerProps {
  colorTheme: ColorThemeId;
  onChangeColorTheme: (id: ColorThemeId) => void;
  mode: 'dark' | 'light';
  onChangeMode: (mode: 'dark' | 'light') => void;
  align?: 'left' | 'right';
  compact?: boolean;
}

export const ColorThemePicker: React.FC<ColorThemePickerProps> = ({
  colorTheme,
  onChangeColorTheme,
  mode,
  onChangeMode,
  align = 'right',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeOption = getColorThemeOption(colorTheme);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`切换颜色主题（当前：${activeOption.name}）`}
        aria-expanded={open}
        title={`颜色主题：${activeOption.name}`}
        className={`relative flex items-center justify-center rounded-lg text-neutral-500 dark:text-neutral-300 hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors ${
          compact ? 'min-w-[40px] min-h-[40px]' : 'w-8 h-8'
        } ${open ? 'bg-black/[0.06] dark:bg-white/[0.08] text-accent' : ''}`}
      >
        <Palette className="w-4 h-4" />
        <span
          aria-hidden="true"
          className="absolute bottom-1.5 right-1.5 w-2 h-2 rounded-full bg-accent ring-2 ring-chrome"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="颜色主题设置"
          className={`absolute top-full mt-2 z-50 w-72 rounded-xl bg-surface border border-black/10 dark:border-white/12 shadow-2xl overflow-hidden flex flex-col ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.06] shrink-0">
            <span className="text-xs font-semibold text-[#111318] dark:text-white">
              颜色主题 ({COLOR_THEMES.length})
            </span>
            <span className="text-[11px] font-medium text-accent">{activeOption.name}</span>
          </div>

          <div className="max-h-[58vh] overflow-y-auto p-3 space-y-3">
            {COLOR_THEME_GROUPS.map((group) => {
              const items = COLOR_THEMES.filter((t) => t.group === group.id);
              return (
                <div key={group.id} className="space-y-1.5">
                  <p className="px-0.5 text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                    {group.label}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {items.map((item) => {
                      const isActive = item.id === colorTheme;
                      const dotColor = mode === 'dark' ? item.darkAccent : item.lightAccent;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onChangeColorTheme(item.id)}
                          className={`h-8 px-2.5 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-colors ${
                            isActive
                              ? 'border-accent bg-accent/10 dark:bg-accent/15 text-[#111318] dark:text-white font-medium'
                              : 'border-black/[0.07] dark:border-white/[0.07] text-neutral-700 dark:text-neutral-300 hover:bg-black/[0.035] dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className="w-3 h-3 rounded-full shrink-0 shadow-xs ring-1 ring-black/10 dark:ring-white/15"
                              style={{backgroundColor: dotColor}}
                            />
                            <span className="text-xs truncate">{item.name}</span>
                          </span>
                          {isActive && <Check className="w-3 h-3 text-accent shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dark / Light appearance quick toggle */}
          <div className="p-2.5 border-t border-black/[0.07] dark:border-white/[0.07] shrink-0">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]">
              <button
                type="button"
                onClick={() => onChangeMode('dark')}
                className={`h-7 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                  mode === 'dark'
                    ? 'bg-white/90 dark:bg-white/[0.12] text-[#111318] dark:text-white shadow-xs'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>深色</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('light')}
                className={`h-7 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                  mode === 'light'
                    ? 'bg-white/90 dark:bg-white/[0.12] text-[#111318] dark:text-white shadow-xs'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>浅色</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
