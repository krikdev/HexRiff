import React from 'react';
import {AlertTriangle, RotateCcw} from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level runtime error boundary to prevent white-screen crashes on malformed index data or unexpected UI faults.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {hasError: false};
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return {hasError: true};
  }

  private handleResetView = () => {
    this.setState({hasError: false});
  };

  private handleReload = () => {
    window.location.reload();
  };

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="h-dvh w-screen flex items-center justify-center bg-canvas text-[#111318] dark:text-[#F3F4F6] px-6">
        <div className="w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-surface p-6 text-center shadow-xl">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-[#111318] dark:text-white">
            界面遇到了意外异常
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            你的本地音频文件与已保存的媒体库索引均未受到影响。可尝试恢复界面或重新加载应用。
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={this.handleResetView}
              className="h-10 px-4 rounded-lg border border-black/12 dark:border-white/12 text-sm font-medium text-[#111318] dark:text-neutral-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
            >
              尝试恢复界面
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="h-10 px-4 rounded-lg bg-accent text-white text-sm font-medium inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
            >
              <RotateCcw className="h-4 w-4" />
              <span>重新加载</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
