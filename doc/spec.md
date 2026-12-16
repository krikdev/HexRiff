# HexRiff 技术规格说明书（Agent / 工程视角）

本文档以工程实现与系统契约视角描述 **HexRiff** 的架构、模块职责、数据结构、核心算法与不可违背的行为不变量，便于任何开发者或 AI Agent 快速准确地理解与迭代代码。

---

## 1. 技术栈与运行形态

- **运行时**：纯前端单页应用（SPA）+ PWA，零后端 API、零数据库服务器。
- **框架与工具链**：
  - React `19` + TypeScript + Vite `8`
  - Tailwind CSS `v4`（`@tailwindcss/vite`，入口 `src/index.css` 使用 `@import "tailwindcss";`）
  - 图标库：`lucide-react` + 自定义品牌徽标 `BrandIcon`
  - PWA 插件：`vite-plugin-pwa`（Workbox `autoUpdate`，缓存应用外壳、图标与字体）
- **核心浏览器 API**：
  - File System Access API（`showDirectoryPicker`、`FileSystemDirectoryHandle`、`isSameEntry`、`resolve`）
  - `<input type="file" webkitdirectory multiple />` 降级目录选择
  - IndexedDB（本地持久化曲库索引、目录句柄映射与用户偏好）
  - HTML5 `<audio>` + `URL.createObjectURL` + Media Session API
  - Document Picture-in-Picture API / Canvas + `<video>` Picture-in-Picture API（可选跨应用悬浮歌词）

---

## 2. 目录结构与模块职责

```text
/
├── index.html                        # HTML 入口、PWA/iOS meta、favicon、字体加载
├── metadata.json                     # 平台元信息（name: "HexRiff"）
├── vite.config.ts                    # Vite + Tailwind v4 + VitePWA manifest 配置
├── public/
│   ├── icon.svg                      # HexRiff 矢量徽标（六边形 + < > + 闪电 Riff）
│   ├── hexriff-icon.png              # 256x256 应用内高清品牌图标
│   ├── favicon-32x32.png             # 32x32 浏览器标签图标
│   ├── apple-touch-icon.png          # 180x180 iOS 主屏幕不透明图标
│   ├── pwa-192x192.png               # 192x192 PWA any 图标
│   ├── pwa-512x512.png               # 512x512 PWA any 图标
│   └── pwa-maskable-512x512.png      # 512x512 PWA maskable 图标（含安全区留白）
├── src/
│   ├── main.tsx                      # React 挂载入口
│   ├── index.css                     # Tailwind v4 引入、字体变量、安全区与滚动条样式
│   ├── App.tsx                       # 主布局骨架：三栏拖拽、路由视图切换、隐藏 file input、Toast
│   ├── types/
│   │   └── music.ts                  # 全项目核心 TS 类型定义
│   ├── hooks/
│   │   ├── useMusicPlayer.ts         # 核心状态中枢（曲库、句柄、音频引擎、队列、歌单、同步、删除）
│   │   ├── useDesktopLyrics.ts       # 跨应用悬浮窗歌词（Document PiP -> Canvas Video PiP 降级）
│   │   └── usePWAInstall.ts          # PWA 安装提示与在线状态监测
│   ├── components/
│   │   ├── BrandIcon.tsx             # HexRiff 品牌图标组件（带内联 SVG 兜底）
│   │   ├── CoverArt.tsx              # 封面展示组件（无封面时显示工业六边形黑胶占位）
│   │   ├── FolderTreeNav.tsx         # 左侧目录树（支持多选勾选、二次确认删除目录）
│   │   ├── TrackListView.tsx         # 中间主视图（面包屑、子目录卡片、常驻复选框曲目表、批量条）
│   │   ├── ImportConfirmModal.tsx    # 导入目录树确认弹窗（三态勾选排除、重复目录告警与仅重连）
│   │   ├── PlayerBar.tsx             # 底部播放控制栏 + 桌面歌词/底栏词切换 + 移动端迷你条与全屏 Sheet
│   │   ├── BottomLyricMarquee.tsx    # 桌面端底栏词（rAF 60fps 句间等速左滑 + 当前句居中）
│   │   ├── FloatingLyricsOverlay.tsx # 无边框透明三行自下而上滚动歌词（支持 desktop / mobile 变体）
│   │   ├── LyricsPanel.tsx           # 完整垂直同步歌词面板（点击跳转、手动关联 .lrc）
│   │   ├── QueuePanel.tsx            # 播放队列面板（双击切歌、多选批量移除、清空队列）
│   │   ├── PlaylistModal.tsx         # 新建歌单 / 批量加入歌单弹窗
│   │   ├── SyncLibraryPanel.tsx      # 导入、重连授权、XML/JSON 导出导入、演示库、重置曲库面板
│   │   └── PWAInstallButton.tsx      # 安装按钮、iOS Safari 手动安装引导、离线提示条
│   └── utils/
│       ├── directoryScanner.ts       # 双引擎目录扫描、支持格式识别、树构建（含空目录保留）
│       ├── duplicateDetector.ts      # 四级路径与文件指纹去重引擎
│       ├── audioMetadata.ts          # 纯前端 ID3v2 / FLAC / M4A 标签、封面与内嵌歌词解析
│       ├── lrcParser.ts              # LRC 解析（UTF-8/GBK 自动解码、双语合并、二分查找）
│       ├── librarySerializer.ts      # XML / JSON 曲库序列化与向后兼容反序列化
│       ├── localStore.ts             # IndexedDB 封装（library / handles / prefs）
│       └── demoLibrary.ts            # 内置可播放 WAV 合成演示曲库与演示歌词
└── doc/                              # 产品需求、技术规格、工程规范与路线图文档
```

---

## 3. 核心数据模型与持久化契约

### 3.1 `LibraryIndex`（`src/types/music.ts`）

```ts
export interface LibraryIndex {
  schemaVersion: 1;
  appName: 'HexRiff' | 'HexRif' | 'Folio';
  rootName: string;
  importedAt: string;
  updatedAt: string;
  excludedPaths: string[];
  /** 显式保留的目录路径集合，确保删除曲目后空目录不会消失 */
  folderPaths?: string[];
  tracks: TrackMeta[];
  playlists: Playlist[];
}
```

- **路径主键契约**：
  - `TrackMeta.id` 与 `TrackMeta.relativePath` 均为规范化后的相对路径（顶级导入目录名作为第一段前缀，如 `Metal/Rammstein/Sonne.flac`）。
  - `Playlist.trackIds` 存储 `TrackMeta.id`，从而保证跨设备导入同一目录后歌单引用天然对齐。
- **运行时内存映射（不持久化到 XML/JSON）**：
  - `runtimeAudioRef`: `Map<relativePath, RuntimeAudioSource>`（精确路径映射）
  - `runtimeByFingerprintRef`: `Map<"${fileName.toLowerCase()}::${size}", RuntimeAudioSource>`（重连/重复路径回退映射）
  - `runtimeLyricRef`: `Map<lyricPath, File | FileSystemFileHandle>`
  - 封面与音频 `ObjectURL` 缓存在内存中，切歌或清空时调用 `URL.revokeObjectURL` 及时释放。

### 3.2 本地存储键（兼容性红线）

- **IndexedDB 数据库**：`folio_local_music_db`（`version: 1`）
  - `library` store -> key `'main'`：`LibraryIndex`
  - `handles` store -> key `'directoryHandlesMap'`：`Record<string, FileSystemDirectoryHandle>`（兼容读取旧 key `'rootDirectory'`）
  - `prefs` store -> key `'user'`：`UserPreferences`（`theme`、`playMode`、`volume`、`lastTrackId`）
- **localStorage 键**：
  - `folio_left_width`（左侧栏宽度，范围 `190..480`，默认 `264`）
  - `folio_right_width`（右侧栏宽度，范围 `240..580`，默认 `340`）
- **兼容性要求**：品牌虽已更名为 **HexRiff**，但不得擅自修改上述 IndexedDB 库名或 localStorage 键名，除非编写完整的数据迁移脚本，否则会导致老用户本地已导入的曲库与设置丢失。

### 3.3 XML / JSON 同步格式

- **导出格式**：
  - XML 根标签为 `<HexRiffLibrary ...>`，文件名为 `hexriff-library-YYYY-MM-DD.xml`。
  - JSON 字段 `appName: 'HexRiff'`，文件名为 `hexriff-library-YYYY-MM-DD.json`。
- **导入向后兼容**：
  - `parseLibraryXml` 必须同时接受 `<HexRiffLibrary>`、`<HexRifLibrary>`、`<FolioLibrary>` 三种根标签。
  - `parseLibraryContent` 支持自动识别 XML（以 `<` 开头）或 JSON。

---

## 4. 关键子系统算法与行为契约

### 4.1 双引擎目录接入与 iframe 容错

- `supportsDirectoryPicker()` 检测 `window.showDirectoryPicker` 是否存在且当前不在受限跨源 iframe 中。
- 即使检测到可用，调用 `showDirectoryPicker` 时若抛出 `SecurityError` 或 iframe 限制错误（非用户主动 `AbortError`），`useMusicPlayer.ts` 必须自动回退触发隐藏 `<input webkitdirectory />`，不得弹窗阻断或报错。
- 重连权限（`restoreSavedDirectoryAccess` / `relinkWithDirectoryPicker`）在按路径恢复句柄时，必须同时兼容**带顶级目录名前缀**与**不带前缀**的相对路径，并填充 `runtimeByFingerprintRef` 作为兜底，避免导入后出现「曲目未关联本地音频文件」。

### 4.2 路径级重复目录检测（`src/utils/duplicateDetector.ts`）

导入扫描完成后、`ImportConfirmModal` 打开前执行 `detectDirectoryDuplicates`，按优先级依次执行 4 层检测：

1. **OS 句柄级检测**（仅 File System Access API 可用时）：通过 `savedHandle.isSameEntry(newHandle)` 与双向 `resolve()` 精确识别同一目录、子目录、包含已有目录的父目录。
2. **路径 + 文件指纹结构检测**（全平台通用，包括 Safari / iPhone / iframe）：遍历曲库中所有顶级目录和子目录，匹配末尾目录名 + 相对子路径 + 文件大小/修改时间，识别 `same-root` 或 `existing-subfolder`。
3. **父目录包含检测**：检查新扫描目录内部是否完整包含曲库中某个已有顶级目录（`contains-existing`）。
4. **单文件指纹重叠检测**（`partial-files`）：使用 `fileName::size::lastModified` 与 `fileName::size` 检查散落重复文件。
5. **同名异径共存**：若新目录与已有顶级目录同名但内容/路径不同，自动生成不冲突的 `effectiveRootName`（如 `Rock (2)`），确保两者共存。

### 4.3 目录与曲目删除语义

- **删除曲目（`deleteTracksFromLibrary`）**：
  - 删除前先通过 `collectAllFolderPathsFromLibrary` 固化现有 `folderPaths`，因此即使某目录下所有歌曲被删光，该空目录仍会保留在目录树和视图中。
  - 同步清理被删曲目在所有歌单、播放队列及运行时 Map 中的引用；若正在播放被删曲目，优雅停止并切到下一首或置空。
- **删除目录（`deleteFolders`）**：
  - 按精确路径或前缀 `${folderPath}/` 级联删除匹配曲目、匹配 `folderPaths`、对应 `savedDirHandles`（若是顶级目录）以及歌单/队列引用。
  - 若当前视图位于被删目录或其子目录，自动回退导航至根目录 `path: ''`。

### 4.4 播放队列追加与交互语义

- **追加而非清空**：
  - `playContextTracks`（点击播放当前目录/歌单）：将目标曲目去重追加到现有 `queueTrackIds`（或定位至已有项），不清空原有队列。
  - `playSingleTrackAppend`（曲目列表双击单曲）：仅将当前点击的这一首歌追加到队列并立即播放。
  - `clearQueue`：仅由队列面板中的独立「清空」按钮触发。
- **队列面板交互**：
  - 单击行不切歌，**双击行**触发 `onSelectTrack` 切歌播放。
  - 行首直接渲染多选复选框，支持批量移除选中项。

### 4.5 三套同步歌词渲染引擎

1. **桌面底栏词（`BottomLyricMarquee.tsx`）**：
   - 将整首歌词渲染在单一水平轨道上（间距 `ITEM_GAP_PX = 40`），通过 `ResizeObserver` 缓存每句的 `left / right / center`。
   - 播放时通过 `requestAnimationFrame` 运行本地高精度时钟（与 `<audio>` `currentTime` 偏差超过 `140ms` 才重新锚定，消除 250ms `timeupdate` 抖动）。
   - 核心等速公式：对当前句 `i`，在时间区间 `[t_i, t_{i+1}]` 内将视口中心瞄准点从 `left[i] - gap/2` 线性插值到 `right[i] + gap/2`（恰好等于 `left[i+1] - gap/2`），从而保证：
     - 句间切换 100% 连续无突跳；
     - 在进度 `50%` 时当前加粗句精确位于视口正中央；
     - 移动速度严格与两句时间间隔成反比，长句慢移、快歌紧凑跟进。
2. **无边框透明三行滚动歌词（`FloatingLyricsOverlay.tsx`）**：
   - 统一复用于**桌面端底部停靠桌面歌词（`variant="desktop"`）**与**移动端全屏封面页歌词（`variant="mobile"`）**。
   - 提前领唱偏移 `LYRIC_LEAD_SECONDS = 0.35` 秒，使下一句在人声起唱瞬间恰到好处滑入中央加粗行。
   - 固定 3 行视口高度（桌面 `34×3=102px`、移动 `32×3=96px`），配合上下渐隐 `mask-image` 与 `translate3d` `380ms cubic-bezier(0.22, 1, 0.36, 1)` 实现柔和的自下而上滚动。
   - 在 `PlayerBar.tsx` 桌面端中，`showDesktopLyrics` 开启时自动隐藏 `BottomLyricMarquee`，两者互斥且均停靠在播放控制条上方文档流内，永不遮挡中间歌曲列表。
3. **跨应用悬浮窗歌词（`useDesktopLyrics.ts`）**：
   - 优先使用 Document Picture-in-Picture API 渲染无边框三行平滑滚动窗；不支持时自动降级为离屏 Canvas 30fps 绘制 + `<video>.requestPictureInPicture()`，实现切换其他应用到前台时仍可置顶看词。

---

## 5. 构建与质量验证命令

- 类型检查：`npm run lint`（执行 `tsc --noEmit`）
- 生产构建：`npm run build`（执行 `vite build` + PWA Service Worker 生成）
- 本地开发：`npm run dev`（默认端口 `3000`；若端口冲突可执行 `npx vite --port 5173`）
