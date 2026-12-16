import React, {useEffect, useRef, useState} from 'react';
import {Check, RotateCcw, SlidersHorizontal, X} from 'lucide-react';
import {CustomEqSettings, SoundEffectId} from '../types/music';
import {
  DEFAULT_CUSTOM_EQ,
  EQ_BAND_LABELS,
  getSoundEffectPreset,
  SOUND_EFFECT_PRESETS,
} from '../utils/audioEffects';

interface SoundEffectSelectorProps {
  value: SoundEffectId;
  customEq: CustomEqSettings;
  onChange: (id: SoundEffectId) => void;
  onChangeCustomEq: (next: CustomEqSettings) => void;
  variant?: 'desktop' | 'mobile';
}

export const SoundEffectSelector: React.FC<SoundEffectSelectorProps> = ({
  value,
  customEq,
  onChange,
  onChangeCustomEq,
  variant = 'desktop',
}) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'presets' | 'custom'>(() =>
    value === 'custom' ? 'custom' : 'presets'
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activePreset = getSoundEffectPreset(value, customEq);
  const isActive = value !== 'flat';

  useEffect(() => {
    if (value === 'custom') setTab('custom');
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleBandChange = (bandIndex: number, dbValue: number) => {
    const nextGains = [...customEq.gains] as [number, number, number, number, number, number];
    nextGains[bandIndex] = dbValue;
    onChangeCustomEq({...customEq, gains: nextGains});
    if (value !== 'custom') {
      onChange('custom');
    }
  };

  const handleReverbChange = (wet: number) => {
    onChangeCustomEq({...customEq, reverbWet: wet});
    if (value !== 'custom') {
      onChange('custom');
    }
  };

  const handleCopyCurrentToCustom = () => {
    const current = getSoundEffectPreset(value, customEq);
    onChangeCustomEq({
      gains: [...current.gains] as [number, number, number, number, number, number],
      reverbWet: current.reverbWet,
    });
    onChange('custom');
    setTab('custom');
  };

  const renderCustomSliders = () => (
    <div className="mt-3 space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-neutral-500 dark:text-neutral-400">
          拖动滑块实时生效（-12dB ~ +12dB）
        </span>
        <div className="flex items-center gap-2">
          {value !== 'custom' && value !== 'flat' && (
            <button
              type="button"
              onClick={handleCopyCurrentToCustom}
              className="text-[11px] font-medium text-[#D94A2B] dark:text-[#E85D3F] hover:underline whitespace-nowrap"
            >
              基于当前预设微调
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onChangeCustomEq({
                gains: [...DEFAULT_CUSTOM_EQ.gains],
                reverbWet: 0,
              });
              onChange('custom');
            }}
            className="inline-flex items-center gap-1 text-[11px] text-neutral-500 hover:text-[#111318] dark:hover:text-white whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>归零</span>
          </button>
        </div>
      </div>

      {/* 6-Band Interactive Sliders */}
      <div className="space-y-2 rounded-xl bg-black/[0.025] dark:bg-[#0B0C0F] border border-black/[0.06] dark:border-white/[0.06] p-3">
        {EQ_BAND_LABELS.map((label, idx) => {
          const val = customEq.gains[idx];
          return (
            <div key={label} className="flex items-center gap-3">
              <span className="w-11 text-[11px] font-mono-num text-neutral-500 dark:text-neutral-400 shrink-0">
                {label}
              </span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={val}
                onChange={(e) => handleBandChange(idx, parseFloat(e.target.value))}
                aria-label={`${label} 频段增益`}
                className="flex-1 accent-[#D94A2B] dark:accent-[#E85D3F] h-1.5 cursor-pointer"
              />
              <span
                className={`w-12 text-right text-[11px] font-mono-num shrink-0 ${
                  val > 0
                    ? 'text-[#D94A2B] dark:text-[#E85D3F]'
                    : val < 0
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)} dB
              </span>
            </div>
          );
        })}

        {/* Spatial Reverb Mix */}
        <div className="pt-2 mt-2 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center gap-3">
          <span className="w-11 text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0">
            混响
          </span>
          <input
            type="range"
            min={0}
            max={0.55}
            step={0.02}
            value={customEq.reverbWet}
            onChange={(e) => handleReverbChange(parseFloat(e.target.value))}
            aria-label="空间混响比例"
            className="flex-1 accent-[#D94A2B] dark:accent-[#E85D3F] h-1.5 cursor-pointer"
          />
          <span className="w-12 text-right text-[11px] font-mono-num text-neutral-600 dark:text-neutral-300 shrink-0">
            {Math.round(customEq.reverbWet * 100)}%
          </span>
        </div>
      </div>
    </div>
  );

  const presetItems = SOUND_EFFECT_PRESETS.filter((p) => p.id !== 'custom');

  if (variant === 'mobile') {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`音效设置：${activePreset.name}`}
          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            isActive
              ? 'bg-[#D94A2B]/12 dark:bg-[#E85D3F]/18 text-[#D94A2B] dark:text-[#E85D3F]'
              : 'bg-black/[0.04] dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{isActive ? activePreset.shortName : '音效'}</span>
        </button>

        {open && (
          <div
            className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full max-w-lg rounded-t-2xl bg-white dark:bg-[#141720] border-t border-black/10 dark:border-white/10 p-4 pb-[calc(20px+env(safe-area-inset-bottom,0px))] shadow-2xl max-h-[84vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                <div>
                  <h3 className="text-sm font-semibold text-[#111318] dark:text-white">
                    音效与均衡器
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    当前：{activePreset.name}
                    {activePreset.reverbWet > 0 && (
                      <span className="font-mono-num">
                        {' '}
                        · 混响 {Math.round(activePreset.reverbWet * 100)}%
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="关闭音效选择"
                  className="w-10 h-10 -mr-1.5 flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Tabs: 10 Presets / Custom 6-Band EQ */}
              <div className="mt-3 flex items-center gap-1 p-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setTab('presets')}
                  className={`flex-1 h-8 rounded-md text-xs font-medium transition-colors ${
                    tab === 'presets'
                      ? 'bg-white dark:bg-[#1E222E] text-[#111318] dark:text-white shadow-sm'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  10 种音效预设
                </button>
                <button
                  type="button"
                  onClick={() => setTab('custom')}
                  className={`flex-1 h-8 rounded-md text-xs font-medium transition-colors ${
                    tab === 'custom'
                      ? 'bg-white dark:bg-[#1E222E] text-[#111318] dark:text-white shadow-sm'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  自定义 6 段 EQ
                </button>
              </div>

              <div className="flex-1 overflow-y-auto">
                {tab === 'presets' ? (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {presetItems.map((preset) => {
                      const selected = preset.id === value;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onChange(preset.id)}
                          className={`text-left p-3 rounded-xl border transition-colors min-h-[68px] ${
                            selected
                              ? 'border-[#D94A2B] dark:border-[#E85D3F] bg-[#D94A2B]/8 dark:bg-[#E85D3F]/14'
                              : 'border-black/[0.08] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] hover:border-black/20 dark:hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span
                              className={`text-sm font-semibold ${
                                selected
                                  ? 'text-[#D94A2B] dark:text-[#E85D3F]'
                                  : 'text-[#111318] dark:text-white'
                              }`}
                            >
                              {preset.name}
                            </span>
                            {selected && (
                              <Check className="w-4 h-4 text-[#D94A2B] dark:text-[#E85D3F] shrink-0" />
                            )}
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-neutral-500 dark:text-neutral-400 line-clamp-2">
                            {preset.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  renderCustomSliders()
                )}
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
        title={`当前音效：${activePreset.name}（点击切换 10 种预设或自定义 6 段 EQ）`}
        aria-label={`音效设置：${activePreset.name}`}
        aria-expanded={open}
        className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap ${
          isActive || open
            ? 'bg-[#D94A2B]/12 dark:bg-[#E85D3F]/18 text-[#D94A2B] dark:text-[#E85D3F]'
            : 'text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
        }`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span>{isActive ? activePreset.shortName : '音效'}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="音效与均衡器"
          className="absolute bottom-[calc(100%+12px)] right-0 z-50 w-[408px] rounded-2xl bg-white dark:bg-[#141720] border border-black/10 dark:border-white/12 shadow-2xl p-4"
        >
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
            <div>
              <h3 className="text-sm font-semibold text-[#111318] dark:text-white">
                音效与 6 段均衡引擎
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {activePreset.name}
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{activePreset.description}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="关闭音效选择"
              className="w-7 h-7 -mr-1 -mt-0.5 flex items-center justify-center rounded-lg text-neutral-400 hover:text-[#111318] dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 6-band frequency curve bars */}
          <div className="mt-3 px-2.5 py-2.5 rounded-xl bg-black/[0.03] dark:bg-[#0B0C0F] border border-black/[0.05] dark:border-white/[0.06]">
            <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 mb-2 font-mono-num">
              <span>6 段均衡响应</span>
              <span>
                {activePreset.reverbWet > 0
                  ? `空间混响 ${Math.round(activePreset.reverbWet * 100)}%`
                  : '纯净直通声场'}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-2 items-end h-11">
              {activePreset.gains.map((db, idx) => {
                const pct = Math.max(12, Math.min(100, ((db + 12) / 24) * 100));
                const positive = db > 0;
                return (
                  <div
                    key={EQ_BAND_LABELS[idx]}
                    className="flex flex-col items-center gap-1 h-full justify-end"
                  >
                    <div className="w-full flex-1 flex items-end justify-center">
                      <div
                        className={`w-2.5 rounded-sm transition-all duration-200 ${
                          db === 0
                            ? 'bg-neutral-400/45 dark:bg-neutral-600'
                            : positive
                            ? 'bg-[#D94A2B] dark:bg-[#E85D3F]'
                            : 'bg-sky-500/75 dark:bg-sky-400/75'
                        }`}
                        style={{height: `${pct}%`}}
                        title={`${EQ_BAND_LABELS[idx]}: ${db > 0 ? `+${db}` : db} dB`}
                      />
                    </div>
                    <span className="text-[10px] font-mono-num text-neutral-500 dark:text-neutral-400 leading-none">
                      {EQ_BAND_LABELS[idx]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tabs */}
          <div className="mt-3 flex items-center gap-1 p-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setTab('presets')}
              className={`flex-1 h-7 rounded-md text-xs font-medium transition-colors ${
                tab === 'presets'
                  ? 'bg-white dark:bg-[#1E222E] text-[#111318] dark:text-white shadow-sm'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              10 种预设
            </button>
            <button
              type="button"
              onClick={() => setTab('custom')}
              className={`flex-1 h-7 rounded-md text-xs font-medium transition-colors ${
                tab === 'custom'
                  ? 'bg-white dark:bg-[#1E222E] text-[#111318] dark:text-white shadow-sm'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              自定义 6 段滑块
            </button>
          </div>

          {tab === 'presets' ? (
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 max-h-[260px] overflow-y-auto pr-0.5">
              {presetItems.map((preset) => {
                const selected = preset.id === value;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChange(preset.id)}
                    className={`text-left px-2.5 py-2 rounded-xl border transition-colors ${
                      selected
                        ? 'border-[#D94A2B] dark:border-[#E85D3F] bg-[#D94A2B]/8 dark:bg-[#E85D3F]/14'
                        : 'border-black/[0.07] dark:border-white/[0.07] bg-black/[0.015] dark:bg-white/[0.025] hover:border-black/20 dark:hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-xs font-semibold truncate ${
                          selected
                            ? 'text-[#D94A2B] dark:text-[#E85D3F]'
                            : 'text-[#111318] dark:text-neutral-100'
                        }`}
                      >
                        {preset.name}
                      </span>
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-[#D94A2B] dark:text-[#E85D3F] shrink-0" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          ) : (
            renderCustomSliders()
          )}
        </div>
      )}
    </div>
  );
};
