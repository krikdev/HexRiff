import React, {useState} from 'react';
import {Download, Share, PlusSquare, X, WifiOff} from 'lucide-react';
import {useOnlineStatus, usePWAInstall} from '../hooks/usePWAInstall';
import {isTauriRuntime} from '../utils/tauriBridge';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({compact = false}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || isTauriRuntime()) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center justify-center gap-2 rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.06] px-3 py-2 text-xs font-medium text-[#111318] dark:text-[#F3F4F6] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
        title="安装为桌面或主屏幕应用"
      >
        <Download className="w-3.5 h-3.5 text-[#D94A2B] dark:text-[#E85D3F]" />
        {!compact && <span>安装到设备</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.06] px-3 py-2 text-xs font-medium text-[#111318] dark:text-[#F3F4F6] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Download className="w-3.5 h-3.5 text-[#D94A2B] dark:text-[#E85D3F]" />
          <span>安装到 iPhone</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161922] border border-black/10 dark:border-white/10 p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#111318] dark:text-white">
                  添加到 iPhone 主屏幕
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="关闭"
                  className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                将 HexRiff 安装到主屏幕后，可像原生 App 一样全屏运行并支持离线启动：
              </p>
              <ol className="mt-4 space-y-3 text-sm text-[#111318] dark:text-neutral-200">
                <li className="flex items-center gap-3">
                  <Share className="w-4 h-4 shrink-0 text-[#D94A2B] dark:text-[#E85D3F]" />
                  <span>1. 点击 Safari 底部工具栏的「分享」按钮</span>
                </li>
                <li className="flex items-center gap-3">
                  <PlusSquare className="w-4 h-4 shrink-0 text-[#D94A2B] dark:text-[#E85D3F]" />
                  <span>2. 向下滑动并轻点「添加到主屏幕」</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full h-11 rounded-xl bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-sm font-medium hover:opacity-90 transition-opacity"
              >
                我知道了
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-lg bg-[#191C24] border border-white/10 px-3.5 py-2 text-xs font-medium text-amber-300 shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>离线模式 · 本地音频与索引正常可用</span>
    </div>
  );
};
