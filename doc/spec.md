# HexRiff 技术规格说明书（Agent / 工程视角）

本文档描述 HexRiff 的运行形态、模块职责、数据结构与行为契约。

---

## 1. 技术栈与运行形态

- **运行时**：Web/PWA 和 Tauri v2 macOS、iOS App 共用 Vite 前端，均无后端 API。Web/PWA 使用浏览器文件接口，iOS App 可通过原生桥接扫描文档目录。
- **框架与工具链**：
  - React `19` + TypeScript + Vite `8`
  - Tailwind CSS `v4`（`@tailwindcss/vite`，入口 `src/index.css` 使用 `@import "tailwindcss";`）
  - 虚拟滚动：`@tanstack/react-virtual`（覆盖 `TrackListView` 与 `QueuePanel`）
  - 图标库：`lucide-react` + 自定义品牌徽标 `BrandIcon`
  - PWA 插件：`vite-plugin-pwa`（Workbox `autoUpdate`，精简预缓存壳文件 + 图片 `CacheFirst` 运行时缓存）
- **核心浏览器 / 原生 API**：
  - File System Access API（`showDirectoryPicker`、`FileSystemDirectoryHandle`、`isSameEntry`、`resolve`）+ `<input type="file" webkitdirectory multiple />` 无缝降级
  - IndexedDB（曲库索引、目录句柄映射、用户偏好与断点位置）
  - HTML5 `<audio>` + Web Audio API（6 段 `BiquadFilterNode` + 立体声 `ConvolverNode` + `DynamicsCompressorNode` + `AnalyserNode`）+ Media Session API
  - Document PiP / Canvas Video PiP（Web 跨应用置顶歌词）、Tauri v2 `WebviewWindowBuilder` 透明穿透窗（macOS 原生桌面歌词）
  - iOS 文档目录扫描（`scan_ios_documents_library`）、本地歌词读取（`read_local_lyric_bytes`）和 `asset://` 音频地址（`src/utils/tauriBridge.ts`）

---

## 2. 目录结构与模块职责

```text
/
├── index.html                        # HTML 入口、PWA/iOS meta、favicon、字体加载
├── metadata.json                     # 平台元信息（name: "HexRiff"）
├── vite.config.ts                    # Vite + Tailwind v4 + 轻量 VitePWA + closeBundle 清理
├── public/                           # 品牌图标与演示封面（已压缩；排除 aistudio 聊天截图）
├── src/
│   ├── main.tsx                      # React 挂载入口
│   ├── index.css                     # Tailwind v4 引入、字体变量、安全区与滚动条样式
│   ├── App.tsx                       # 主布局骨架：三栏拖拽、全局快捷键、全局搜索、Tauri 独立歌词路由分发
│   ├── types/
│   │   └── music.ts                  # 全项目核心 TS 类型（TrackMeta、CustomEqSettings、SleepTimerMode 等）
│   ├── hooks/
│   │   ├── useMusicPlayer.ts         # 核心状态中枢（曲库、句柄、增量刷新、音频与 EQ 引擎、队列、歌单、同步、定时）
│   │   ├── useDesktopLyrics.ts       # Web 跨应用悬浮窗歌词（Document PiP -> Canvas Video PiP 降级）
│   │   └── usePWAInstall.ts          # PWA 安装提示与在线状态监测
│   ├── components/
│   │   ├── BrandIcon.tsx             # HexRiff 品牌图标组件（带内联 SVG 兜底）
│   │   ├── ColorThemePicker.tsx      # 主题色选择器
│   │   ├── CoverArt.tsx              # 封面展示组件（无封面时显示工业六边形黑胶占位）
│   │   ├── PlaylistCover.tsx         # 歌单 2×2 四宫格拼接封面组件
│   │   ├── AudioSpectrum.tsx         # 基于 AnalyserNode 的极简炽橙色实时频谱 Canvas（bar / sheet 变体）
│   │   ├── SoundEffectSelector.tsx   # 10 种音效预设 + 自定义 6 段 EQ / 混响滑块双标签面板
│   │   ├── SleepTimerControl.tsx     # 睡眠定时选择器（桌面气泡 + 移动端底部抽屉）
│   │   ├── GlobalSearchModal.tsx     # Cmd/Ctrl + K 跨目录全局曲库搜索弹窗
│   │   ├── FolderTreeNav.tsx         # 左侧目录树（支持多选勾选、批量入队/出队/删除）
│   │   ├── TrackListView.tsx         # 中间主视图（虚拟滚动曲目表、多维排序、子目录列表/封面墙切换、常驻复选框）
│   │   ├── ImportConfirmModal.tsx    # 导入目录树确认弹窗（三态勾选排除、重复目录告警与仅重连）
│   │   ├── PlayerBar.tsx             # 底部播放栏、频谱、音效、定时、歌词切换 + 移动端全屏封面氛围光 Sheet
│   │   ├── BottomLyricMarquee.tsx    # 桌面端底栏词（rAF 60fps 句间等速左滑 + 偏移与双语支持）
│   │   ├── FloatingLyricsOverlay.tsx # 无边框透明三行自下而上滚动歌词（desktop / mobile 变体）
│   │   ├── LyricsPanel.tsx           # 完整垂直同步歌词面板（点击跳转、手动关联 .lrc、±0.2s 偏移、双语开关、氛围光）
│   │   ├── QueuePanel.tsx            # 虚拟滚动播放队列面板（拖拽调序、自适应位数序号、双击切歌、多选删除）
│   │   ├── PlaylistModal.tsx         # 新建歌单 / 批量加入歌单弹窗
│   │   ├── SyncLibraryPanel.tsx      # 导入、增量刷新、重连授权、XML/JSON 导出导入、演示库、重置曲库
│   │   ├── TauriDesktopLyricsView.tsx# macOS Tauri 原生纯透明无边框桌面歌词窗口（#/desktop-lyrics）
│   │   └── PWAInstallButton.tsx      # 安装按钮、iOS Safari 手动安装引导、离线提示条
│   └── utils/
│       ├── directoryScanner.ts       # 双引擎目录扫描、支持格式识别、树构建（含空目录保留）
│       ├── duplicateDetector.ts      # 四级路径与文件指纹去重引擎
│       ├── audioEffects.ts           # Web Audio 6 段 EQ + 立体声混响 + 压缩器 + AnalyserNode 引擎
│       ├── audioMetadata.ts          # 纯前端 ID3v2 / FLAC / M4A 标签、封面与内嵌歌词解析
│       ├── coverColor.ts             # 离屏 16×16 Canvas 封面主色调提取与缓存（环境微光）
│       ├── colorThemes.ts            # 主题色选项、DOM 属性与本地偏好
│       ├── lrcParser.ts              # LRC 解析（UTF-8/GBK 自动解码、双语合并、二分查找）
│       ├── librarySerializer.ts      # XML / JSON 曲库序列化（含 <FolderPaths> 与 lyricOffset）与旧版兼容
│       ├── localStore.ts             # IndexedDB 封装（library / handles / prefs）
│       ├── tauriBridge.ts            # 零开销 Tauri v2 invoke 桥与跨窗口歌词状态同步
│       └── demoLibrary.ts            # 内置可播放 WAV 合成演示曲库与演示歌词（适配 BASE_URL）
├── src-tauri/                        # macOS 与 iOS Tauri v2 工程
│   ├── Cargo.toml                    # Rust 依赖（tauri v2 macos-private-api、walkdir、serde）
│   ├── build.rs                      # Tauri build 脚本
│   ├── tauri.conf.json               # 应用窗口配置、Bundle 与 macOSPrivateApi 开启
│   ├── capabilities/                # 通用权限与桌面专属窗口权限
│   └── src/
│       ├── main.rs                   # 可执行入口
│       └── lib.rs                    # 原生桌面歌词、文件扫描与歌词读取
├── scripts/ios-setup.mjs             # iOS 工程生成与配置
└── doc/                              # 产品需求、技术规格、平台构建指南与工程规范
```

---

## 3. 核心数据模型与持久化契约

### 3.1 `LibraryIndex` 与 `TrackMeta`（`src/types/music.ts`）

- `LibraryIndex` 包含 `folderPaths?: string[]`（显式空目录保留集合）、`excludedPaths: string[]`、`tracks: TrackMeta[]`、`playlists: Playlist[]`。
- `TrackMeta` 新增可选字段 `lyricOffsetSec?: number`（单曲级歌词时间轴偏移秒数），同步保存至 IndexedDB、JSON 与 XML（`<Track lyricOffset="...">`）。
- **路径主键契约**：`TrackMeta.id` 与 `TrackMeta.relativePath` 均为规范化相对路径，以曲库中的根目录键为第一段（同名异径的根会分配不同的键）。`runtimeAudioRef` 保存按路径绑定的运行时音源，`runtimeByFingerprintRef` 提供指纹匹配候选。重连约束见 [架构与状态管理规范](rules/architecture-and-state.md#3-目录曲目与句柄生命周期规则)。

### 3.2 本地存储键（兼容性红线）

- **IndexedDB 数据库**：`folio_local_music_db`（`version: 1`）
  - `library` store -> `'main'`：`LibraryIndex`
  - `handles` store -> `'directoryHandlesMap'`：`Record<string, FileSystemDirectoryHandle>`（兼容读取旧 `'rootDirectory'`，重置曲库时必须同步清理）
  - `prefs` store -> `'user'`：`UserPreferences`（`theme`、`playMode`、`volume`、`soundEffect`、`customEq`、`showSpectrum`、`showBilingualLyrics`、`lastTrackId`、`lastTrackPosition`）
- **localStorage 键**：
  - `folio_left_width`（`190..480`，默认 `264`）
  - `folio_right_width`（`240..580`，默认 `340`）
  - `hexriff_subfolder_view`（`'list' | 'grid'`）
  - `hexriff_color_theme`（主题色 ID，与深浅模式相互独立）
  - `hexriff_native_lyrics_state`（Tauri 主窗与独立桌面歌词窗跨窗口实时同步）
- **兼容性红线**：严禁在无自动迁移逻辑的情况下修改 `folio_local_music_db` 或 `folio_left_width`/`folio_right_width` 键名。

### 3.3 XML / JSON 同步格式

- **导出**：XML 根标签为 `<HexRiffLibrary ...>`，包含 `<ExcludedPaths>`、`<FolderPaths>`、`<Tracks>`（含 `lyricOffset`）与 `<Playlists>`；文件名 `hexriff-library-YYYY-MM-DD.xml` / `.json`。
- **导入向后兼容**：`parseLibraryXml` 同时接受 `<HexRiffLibrary>`、`<HexRifLibrary>`、`<FolioLibrary>` 三种根标签，缺失 `<FolderPaths>` 时自动按曲目路径回推目录集合。

---

## 4. 关键子系统与行为契约

### 4.1 虚拟滚动与自适应序号宽度

- `TrackListView.tsx` 使用 `@tanstack/react-virtual`（配合 `ResizeObserver` 动态测量子目录区域高度作为 `scrollMargin`），保证子目录区与虚拟曲目行完美衔接。
- `QueuePanel.tsx` 使用 `@tanstack/react-virtual` 并支持 HTML5 原生拖拽重排（`onReorderQueue`）。
- 两个列表的序号列均使用 `font-mono-num tabular-nums whitespace-nowrap` + `minWidth: ${Math.max(2, String(totalCount).length)}ch` 右对齐排版，确保 4 位、5 位及以上序号永不与歌名重叠。

### 4.2 Web Audio 音效与实时频谱管道（`src/utils/audioEffects.ts`）

- 信号链：`MediaElementAudioSourceNode` → 6 段串联 `BiquadFilterNode`（`60Hz / 230Hz / 910Hz / 3.6kHz / 10kHz / 16kHz`）→ 干/湿并行（干声 `GainNode` + 合成立体声脉冲响应 `ConvolverNode` 湿声 `GainNode`）→ `DynamicsCompressorNode`（防削波限幅）→ `AnalyserNode`（`fftSize = 128`，驱动 `AudioSpectrum.tsx` 60fps 绘制）→ `AudioContext.destination`。
- 支持 10 种内置预设 + `'custom'` 自定义模式，实时调节无爆音。

### 4.3 PWA 预缓存瘦身策略（`vite.config.ts`）

- `workbox.globPatterns` 仅预缓存应用外壳（`js/css/html/svg/woff2`）及轻量图标（`favicon-32x32.png`、`apple-touch-icon.png`、`pwa-192x192.png`、`hexriff-icon.png`），`includeManifestIcons: false` 避免将 512px 大图塞入安装期预缓存。
- 其余图片与演示封面采用 `runtimeCaching`（`CacheFirst`）按需缓存；`closeBundle` 钩子自动清理 `dist/assets/aistudio`，避免聊天临时截图进入构建产物。

### 4.4 Tauri v2 原生桌面歌词与零开销降级

- 网页/PWA 运行时 `isTauriRuntime()` 为 `false`，所有 Tauri 调用安全空操作，不增加任何前端包体积。
- 在 macOS Tauri 客户端运行时，`PlayerBar` 点击「跨应用置顶歌词窗」触发 `invoke('toggle_desktop_lyrics')`，由 Rust 打开 `index.html#/desktop-lyrics` 透明无边框置顶窗；主窗通过 `publishDesktopLyricsState` 写入状态，歌词窗通过 `storage` 事件与本地 `requestAnimationFrame` 实现平滑三行同步滚动，悬停支持 `set_lyrics_click_through` 鼠标穿透锁定。

---

## 5. 构建、校验与打包命令

- **安装依赖**：`npm install`
- **本地开发（Web/PWA）**：`npm run dev`（默认端口 `3100`）
- **类型检查**：`npm run lint`（`tsc --noEmit`）
- **生产构建（Web/PWA）**：`npm run build`（产物位于 `dist/`）
- **构建预览和部署（Web/PWA）**：Test 使用 `npm run web:test`（`3101`），UAT 使用 `npm run web:uat`（`3102`），Prod 在自有服务器使用 `3103`。详见 [环境与数据](rules/environment-and-release.md#1-环境与数据)。
- **原生端**：开发端口为 `1420`。环境、调试和打包命令见 [macOS 指南](macos-desktop-app.md)和 [iOS 指南](ios-native-app.md)。
