import React, {useRef, useState} from 'react';
import {
  Download,
  FolderSync,
  Upload,
  Trash2,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Smartphone,
  Laptop,
  RefreshCw,
} from 'lucide-react';
import {LibraryIndex} from '../types/music';
import {supportsDirectoryPicker} from '../utils/directoryScanner';
import {isTauriIOS} from '../utils/tauriBridge';
import {PWAInstallButton} from './PWAInstallButton';

interface SyncLibraryPanelProps {
  library: LibraryIndex | null;
  playableCount: number;
  hasSavedDirHandle: boolean;
  onExport: (format: 'xml' | 'json') => void;
  onImportIndexFile: (file: File) => void;
  onPickDirectory: () => void;
  onPickFolderInput: () => void;
  onPickFilesInput: () => void;
  onScanIosDocuments?: () => void;
  onRelinkIosDocuments?: () => void;
  onRelinkDirectory: () => void;
  onRelinkFilesInput: () => void;
  onRestoreHandle: () => void;
  onRefreshFolders: () => void;
  onLoadDemo: () => void;
  onResetLibrary: () => void;
}

export const SyncLibraryPanel: React.FC<SyncLibraryPanelProps> = ({
  library,
  playableCount,
  hasSavedDirHandle,
  onExport,
  onImportIndexFile,
  onPickDirectory,
  onPickFolderInput,
  onPickFilesInput,
  onScanIosDocuments,
  onRelinkIosDocuments,
  onRelinkDirectory,
  onRelinkFilesInput,
  onRestoreHandle,
  onRefreshFolders,
  onLoadDemo,
  onResetLibrary,
}) => {
  const indexInputRef = useRef<HTMLInputElement | null>(null);
  const [showExcluded, setShowExcluded] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const canUseFsApi = supportsDirectoryPicker();
  const isIosNative = isTauriIOS();

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-8">
      <input
        ref={indexInputRef}
        type="file"
        accept=".xml,.json,application/xml,text/xml,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImportIndexFile(file);
          e.target.value = '';
        }}
      />

      {/* Page heading */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/[0.08] dark:border-white/[0.08] pb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-[#111318] dark:text-white tracking-tight">
            曲库索引与双端同步
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            轻量级纯本地存储（IndexedDB + XML / JSON），不移动或复制音频文件，便于在 macOS 与 iPhone 之间手动同步。
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {/* Overview stats (unboxed hairline grid) */}
      {library && (
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-black/[0.08] dark:border-white/[0.08] pb-6">
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">当前根目录</p>
            <p className="mt-1 text-sm font-semibold text-[#111318] dark:text-white truncate">
              {library.rootName}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">已索引 / 可播放</p>
            <p className="mt-1 text-sm font-semibold font-mono-num text-[#111318] dark:text-white">
              {playableCount} / {library.tracks.length} 首
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">本地歌单</p>
            <p className="mt-1 text-sm font-semibold font-mono-num text-[#111318] dark:text-white">
              {library.playlists.length} 个
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">已排除路径</p>
            <p className="mt-1 text-sm font-semibold font-mono-num text-[#111318] dark:text-white">
              {library.excludedPaths.length} 项
            </p>
          </div>
        </section>
      )}

      {/* Local directory import / relink */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-[#111318] dark:text-white">
          1. 本地音频目录接入
        </h2>
        <div className="flex flex-wrap gap-2.5">
          {isIosNative && onScanIosDocuments ? (
            <button
              type="button"
              onClick={onScanIosDocuments}
              className="h-10 px-4 rounded-lg bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-sm font-medium inline-flex items-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              <span>扫描本机 HexRiff 音乐目录</span>
            </button>
          ) : canUseFsApi ? (
            <button
              type="button"
              onClick={onPickDirectory}
              className="h-10 px-4 rounded-lg bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-sm font-medium inline-flex items-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              <span>导入本地音乐目录</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onPickFolderInput}
              className="h-10 px-4 rounded-lg bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-sm font-medium inline-flex items-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              <span>选择音乐文件夹</span>
            </button>
          )}

          <button
            type="button"
            onClick={onPickFilesInput}
            className="h-10 px-4 rounded-lg border border-black/10 dark:border-white/10 text-sm font-medium text-[#111318] dark:text-neutral-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>{isIosNative ? '从「文件」临时选取音频 / LRC' : '从文件选取音频 / LRC（iPhone 推荐）'}</span>
          </button>

          {library && hasSavedDirHandle && (
            <>
              <button
                type="button"
                onClick={onRefreshFolders}
                className="h-10 px-4 rounded-lg border border-black/10 dark:border-white/10 text-sm font-medium text-[#111318] dark:text-neutral-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-4 h-4 text-[#D94A2B] dark:text-[#E85D3F]" />
                <span>增量刷新本地目录</span>
              </button>
              <button
                type="button"
                onClick={onRestoreHandle}
                className="h-10 px-4 rounded-lg border border-black/10 dark:border-white/10 text-sm font-medium text-[#111318] dark:text-neutral-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <FolderSync className="w-4 h-4" />
                <span>一键恢复目录授权</span>
              </button>
            </>
          )}

          {library && (
            <button
              type="button"
              onClick={
                isIosNative && onRelinkIosDocuments
                  ? onRelinkIosDocuments
                  : canUseFsApi
                  ? onRelinkDirectory
                  : onRelinkFilesInput
              }
              className="h-10 px-4 rounded-lg border border-black/10 dark:border-white/10 text-sm font-medium text-[#111318] dark:text-neutral-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <FolderSync className="w-4 h-4" />
              <span>
                {isIosNative
                  ? '重新关联本机 HexRiff 目录音频'
                  : '关联已同步的本地音频（保留现有歌单）'}
              </span>
            </button>
          )}
        </div>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
          {isIosNative
            ? 'iOS 原生提示：通过 iPhone「文件」App、隔空投送或访达，将音乐文件夹放入「我的 iPhone → HexRiff」目录，即可一次扫描、重启免授权并支持后台锁屏播放。'
            : '支持格式：MP3、FLAC、WAV、M4A、AAC、OGG、OPUS，并自动识别同目录同名 .lrc 同步歌词。'}
        </p>
      </section>

      {/* XML / JSON metadata export & import */}
      <section className="space-y-4 pt-2 border-t border-black/[0.08] dark:border-white/[0.08]">
        <h2 className="text-sm font-semibold text-[#111318] dark:text-white">
          2. 轻量索引文件导出与导入（XML / JSON）
        </h2>
        <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed">
          导出的单个索引文件仅记录目录结构、排除规则、相对路径元信息与全部歌单。将它保存在你的音频同步目录中，即可在 macOS 与 iPhone 之间完全同步曲库状态。
        </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={!library}
            onClick={() => onExport('xml')}
            className="h-10 px-4 rounded-lg border border-black/10 dark:border-white/10 text-sm font-medium text-[#111318] dark:text-neutral-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] disabled:opacity-40 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#D94A2B] dark:text-[#E85D3F]" />
            <span>导出 XML 索引</span>
          </button>

          <button
            type="button"
            disabled={!library}
            onClick={() => onExport('json')}
            className="h-10 px-4 rounded-lg border border-black/10 dark:border-white/10 text-sm font-medium text-[#111318] dark:text-neutral-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] disabled:opacity-40 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#D94A2B] dark:text-[#E85D3F]" />
            <span>导出 JSON 索引</span>
          </button>

          <button
            type="button"
            onClick={() => indexInputRef.current?.click()}
            className="h-10 px-4 rounded-lg border border-black/10 dark:border-white/10 text-sm font-medium text-[#111318] dark:text-neutral-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>导入 XML / JSON 索引</span>
          </button>
        </div>
      </section>

      {/* Cross-device sync workflow */}
      <section className="space-y-3 pt-2 border-t border-black/[0.08] dark:border-white/[0.08]">
        <h2 className="text-sm font-semibold text-[#111318] dark:text-white">
          3. macOS 与 iPhone 手动同步建议流程
        </h2>
        <div className="grid sm:grid-cols-2 gap-4 text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
          <div className="p-4 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#13151B] space-y-1.5">
            <div className="flex items-center gap-2 font-medium text-[#111318] dark:text-neutral-100">
              <Laptop className="w-4 h-4 text-[#D94A2B] dark:text-[#E85D3F]" />
              <span>macOS 桌面整理端</span>
            </div>
            <p>
              导入本地根目录并在目录树中排除杂项文件夹，创建好歌单后，点击「导出 XML / JSON 索引」，存入你的音乐同步目录。
            </p>
          </div>

          <div className="p-4 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#13151B] space-y-1.5">
            <div className="flex items-center gap-2 font-medium text-[#111318] dark:text-neutral-100">
              <Smartphone className="w-4 h-4 text-[#D94A2B] dark:text-[#E85D3F]" />
              <span>iPhone 移动聆听端</span>
            </div>
            <p>
              在 Safari 添加到主屏幕离线打开；先导入同步过来的 XML / JSON 索引还原目录和歌单，再点「关联已同步的本地音频」选取音频文件即可点亮播放。
            </p>
          </div>
        </div>
      </section>

      {/* Excluded paths inspection */}
      {library && library.excludedPaths.length > 0 && (
        <section className="pt-2 border-t border-black/[0.08] dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => setShowExcluded((v) => !v)}
            className="flex items-center gap-2 text-sm font-medium text-[#111318] dark:text-neutral-200 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] transition-colors"
          >
            {showExcluded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            <span>查看导入时已排除的路径 ({library.excludedPaths.length})</span>
          </button>
          {showExcluded && (
            <ul className="mt-3 max-h-48 overflow-y-auto rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.02] dark:bg-[#0B0C0F] divide-y divide-black/[0.05] dark:divide-white/[0.05] text-xs font-mono-num text-neutral-600 dark:text-neutral-400">
              {library.excludedPaths.map((p) => (
                <li key={p} className="px-3.5 py-2 truncate">
                  {p}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Demo & Reset */}
      <section className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-black/[0.08] dark:border-white/[0.08]">
        <button
          type="button"
          onClick={onLoadDemo}
          className="text-xs font-medium text-neutral-500 hover:text-[#111318] dark:hover:text-white underline underline-offset-4 transition-colors"
        >
          加载内置演示目录（测试目录排除与同步歌词）
        </button>

        {library &&
          (confirmReset ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-neutral-500">仅清除索引，不影响原音频：</span>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onResetLibrary();
                }}
                className="h-8 px-3 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
              >
                确认清空
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="h-8 px-3 rounded-lg border border-black/10 dark:border-white/10 text-xs text-neutral-600 dark:text-neutral-300"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-red-500 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>清空本地曲库索引</span>
            </button>
          ))}
      </section>
    </div>
  );
};
