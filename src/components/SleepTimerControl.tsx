import React, {useEffect, useRef, useState} from 'react';
import {Check, MoonStar, X} from 'lucide-react';
import {SleepTimerMode} from '../types/music';

interface SleepTimerControlProps {
  mode: SleepTimerMode;
  remainingSec: number | null;
  onSelectMode: (mode: SleepTimerMode) => void;
  variant?: 'desktop' | 'mobile';
}

const OPTIONS: Array<{mode: SleepTimerMode; label: string; hint: string}> = [
  {mode: 'off', label: '关闭定时', hint: '持续播放不自动暂停'},
  {mode: 'end-of-track', label: '播完当前曲', hint: '当前歌曲结束后自动暂停'},
  {mode: '15', label: '15 分钟后', hint: '适合短暂小憩'},
  {mode: '30', label: '30 分钟后', hint: '睡前轻松听歌'},
  {mode: '45', label: '45 分钟后', hint: '完整一张专辑时长'},
  {mode: '60', label: '60 分钟后', hint: '深度助眠聆听'},
];

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const SleepTimerControl: React.FC<SleepTimerControlProps> = ({
  mode,
  remainingSec,
  onSelectMode,
  variant = 'desktop',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isActive = mode !== 'off';

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeText =
    mode === 'end-of-track'
      ? '本曲后'
      : remainingSec !== null
      ? formatCountdown(remainingSec)
      : '定时';

  if (variant === 'mobile') {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="睡眠定时"
          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            isActive
              ? 'bg-[#D94A2B]/12 dark:bg-[#E85D3F]/18 text-[#D94A2B] dark:text-[#E85D3F]'
              : 'bg-black/[0.04] dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300'
          }`}
        >
          <MoonStar className="w-3.5 h-3.5" />
          <span className="font-mono-num">{isActive ? activeText : '定时'}</span>
        </button>

        {open && (
          <div
            className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full max-w-lg rounded-t-2xl bg-white dark:bg-[#141720] border-t border-black/10 dark:border-white/10 p-4 pb-[calc(20px+env(safe-area-inset-bottom,0px))] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                <div>
                  <h3 className="text-sm font-semibold text-[#111318] dark:text-white">睡眠定时</h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {isActive
                      ? mode === 'end-of-track'
                        ? '将在当前曲目播放完毕后暂停'
                        : `剩余 ${remainingSec !== null ? formatCountdown(remainingSec) : ''} 后自动暂停`
                      : '到点后自动暂停播放'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="关闭睡眠定时"
                  className="w-10 h-10 -mr-1.5 flex items-center justify-center rounded-lg text-neutral-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {OPTIONS.map((opt) => {
                  const selected = mode === opt.mode;
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => {
                        onSelectMode(opt.mode);
                        setOpen(false);
                      }}
                      className={`text-left p-3 rounded-xl border transition-colors min-h-[58px] ${
                        selected
                          ? 'border-[#D94A2B] dark:border-[#E85D3F] bg-[#D94A2B]/8 dark:bg-[#E85D3F]/14'
                          : 'border-black/[0.08] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-sm font-semibold ${
                            selected
                              ? 'text-[#D94A2B] dark:text-[#E85D3F]'
                              : 'text-[#111318] dark:text-white'
                          }`}
                        >
                          {opt.label}
                        </span>
                        {selected && (
                          <Check className="w-4 h-4 text-[#D94A2B] dark:text-[#E85D3F] shrink-0" />
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                        {opt.hint}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={isActive ? `睡眠定时：${activeText}` : '睡眠定时暂停'}
        aria-label="睡眠定时"
        className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap ${
          isActive || open
            ? 'bg-[#D94A2B]/12 dark:bg-[#E85D3F]/18 text-[#D94A2B] dark:text-[#E85D3F]'
            : 'text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
        }`}
      >
        <MoonStar className="w-3.5 h-3.5" />
        {isActive && <span className="font-mono-num">{activeText}</span>}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="睡眠定时设置"
          className="absolute bottom-[calc(100%+12px)] right-0 z-50 w-56 rounded-xl bg-white dark:bg-[#141720] border border-black/10 dark:border-white/12 shadow-2xl p-2 space-y-1"
        >
          <div className="px-2.5 py-1.5 text-xs font-semibold text-[#111318] dark:text-white border-b border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between">
            <span>睡眠定时</span>
            {isActive && remainingSec !== null && (
              <span className="font-mono-num text-[11px] text-[#D94A2B] dark:text-[#E85D3F]">
                {formatCountdown(remainingSec)}
              </span>
            )}
          </div>
          {OPTIONS.map((opt) => {
            const selected = mode === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                onClick={() => {
                  onSelectMode(opt.mode);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  selected
                    ? 'bg-[#D94A2B]/10 dark:bg-[#E85D3F]/16 text-[#D94A2B] dark:text-[#E85D3F] font-medium'
                    : 'text-neutral-700 dark:text-neutral-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                <span>{opt.label}</span>
                {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
