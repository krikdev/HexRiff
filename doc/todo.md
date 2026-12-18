# HexRiff 遗留任务、优化路线与风险清单

本文档记录当前版本（`v1.2.0`）中尚未完成的工程债、已完成的功能里程碑，以及基于 Web / PWA 架构必须正视的平台限制与风险。

---

## 1. 已知代码债与待修细节（P0 / 建议优先处理）

- [x] **补全重置曲库时的句柄清理**：已于 `v0.9.0` 在 `clearSavedLibrary()` 中同步清理 `directoryHandlesMap`。
- [x] **XML 导出持久化 `folderPaths`**：已于 `v1.0.0` 在 `src/utils/librarySerializer.ts` 补全 `<FolderPaths>` 与 `lyricOffset` 的完整读写。
- [x] **清理 `package.json` 模板残留**：已于 `v0.8.2` 更新 `name` 为 `"hexriff"` 并移除未使用的模板依赖（含冲突的 `esbuild@^0.25.0`）。
- [x] **补齐自动化单元测试**：已引入 Vitest（`npm test`）并在 CI 接入类型检查与单测门禁，覆盖 `lrcParser.ts`、`duplicateDetector.ts`、`librarySerializer.ts`、`directoryScanner.ts` 与 `audioMetadata.ts`。
- [x] **P0 可靠性与严格模式加固**：已开启 `tsconfig.json` `strict: true` / `noUnusedLocals`；修复 `loadAndPlayTrack` 与 `enrichTracksInBackground` 并发竞态；移出 `setLibrary` updater 内的持久化副作用；新增封面 LRU 上限（240 条）、XML 非法控制字符过滤、JSON 导入字段清洗与顶层 `ErrorBoundary`。
- [x] **拆分过大的核心 Hook（`src/hooks/useMusicPlayer.ts`）与高频渲染隔离（P1）**：已拆分为 `useLibraryImport`、`usePlaybackQueue`、`useLyricsEngine`、`usePlaylistActions`、`useToast`、`usePlaybackTime` 与 `src/utils/libraryHelpers.ts`，并将 4Hz `currentTime` 更新隔离到 `useSyncExternalStore` 外部时钟存储；同步完成 IndexedDB 单例连接复用、WAV/MP4 边界解析修复、频谱 `ResizeObserver`/`MutationObserver` 缓存、三栏拖拽去抖及 Tauri 桌面歌词时钟轻量通道拆分。
- [x] **按需代码拆分、组件解耦与单测扩容（P2）**：已完成弹窗/同步页/桌面歌词路由/移动端全屏播放页（`MobileNowPlayingSheet`）懒加载与 Vite vendor 分包；抽离 `trackFilterSort.ts` 纯函数；完善 `AudioEffectsEngine.dispose()` 节点释放、`coverColor.ts` 真 LRU + 超时回收与 `localStore.ts` `Number.isFinite` 校验；新增 `npm run check` 脚本并扩充至 10 套单元测试。

---

## 2. 产品体验增强路线（P1 / P2）

### 播放与听感体验
- [x] **桌面端全局快捷键**：已于 `v1.0.0` 实现空格播放/暂停、`←/→` ±5 秒、`Cmd/Ctrl + ←/→` 上下曲、`↑/↓` 调音量、`M` 静音、`Cmd/Ctrl + K` 全局搜索（自动忽略输入框聚焦态）。
- [x] **歌词时间轴偏移微调（Offset）**：已于 `v1.0.0` 实现单曲级 `±0.2s` 偏移调节与重置并持久化至索引。
- [x] **播放队列拖拽排序**：已于 `v1.0.0` 实现队列拖拽重排与「下一首播放（Play Next）」快捷插队。
- [x] **Web Audio 均衡器与音效预设**：已于 `v0.9.0` 实现 10 种实时预设，并于 `v1.0.0` 升级支持自定义 6 段 EQ 滑块与混响调节。
- [x] **双语歌词在底栏词与桌面歌词中的可选展示**：已于 `v1.0.0` 新增双语译文开关，同步作用于全屏歌词、底栏词与桌面歌词。

### 曲库与大数据量性能
- [x] **超大曲库虚拟滚动（Virtualization）**：已于 `v1.0.0` 引入 `@tanstack/react-virtual` 覆盖 `TrackListView` 与 `QueuePanel`。
- [x] **全局跨目录搜索**：已于 `v1.0.0` 实现 `Cmd/Ctrl + K` 全局秒搜弹窗（支持目录与曲目直达）。
- [x] **增量目录刷新**：已于 `v1.0.0` 实现一键增量刷新已挂载目录，自动识别新增音频与新 `.lrc`。

### 原生端能力与个性化主题演进
- [x] **Tauri v2 轻封装（macOS 原生版脚手架）**：已于 `v1.0.0` 建立 `src-tauri/` 工程与原生透明无边框鼠标穿透桌面歌词窗（`#/desktop-lyrics`），在 macOS 执行 `npm run mac:build` 即可打包 `.dmg`。
- [x] **Tauri v2 iOS 原生 App 支持**：已于 `v1.1.0` 补全 iOS 文档目录直连扫描、后台播放配置自动化脚本（`npm run ios:init`）与独立 `1420` 调试端口。
- [x] **全界面多风格主题色系统**：已于 `v1.2.0` 上线 6 大风格共 19 套主题色，支持深浅双模式及全界面面板/频谱/桌面歌词协同换肤。

---

## 3. 已知平台限制与架构风险

| 风险 / 限制项 | 影响范围 | 现状说明与应对建议 |
| :--- | :--- | :--- |
| **浏览器跨应用透明无框歌词受限** | macOS / Windows 桌面浏览器 | 浏览器安全策略不允许普通网页脱离窗口渲染系统级透明穿透悬浮窗。当前页内「桌面歌词」为纯透明无框，跨应用置顶依赖 Document PiP / Video PiP（受限于浏览器自带最小窗框）；如需完全原生透明桌面歌词，需走 Tauri/Electron 封装。 |
| **iOS Safari 无法持久化目录句柄** | iPhone Safari / iOS PWA | iOS Safari 尚未支持 `FileSystemDirectoryHandle` 持久化授权；刷新或系统回收后台页面后，已保存的曲库索引与歌单仍在，但需再次点击「关联本地音频」重新挂载文件句柄。 |
| **浏览器刷新后需单次恢复授权** | macOS Chrome / Edge / Arc | 出于浏览器安全沙箱机制，重启浏览器后持久化的 `FileSystemDirectoryHandle` 默认回到 `prompt` 态，需要用户点击一次「恢复目录授权」才能激活读取。 |
| **音频解码格式依赖系统原生支持** | Safari / Firefox / Chrome | HTML5 `<audio>` 解码能力由浏览器决定：MP3、WAV、M4A/AAC、标准 FLAC 在 macOS/iOS 均表现良好，但极少数高位深/非标准封装的 ALAC、OGG/OPUS 或损坏头部文件可能在 Safari 无法解码。 |
| **IndexedDB 与本地数据迁移风险** | 全平台老用户 | 当前 IndexedDB 库名沿用 `folio_local_music_db`、栏宽沿用 `folio_left_width`/`folio_right_width`。未来若重命名存储键，务必先执行自动迁移并保留回退读取，严禁直接更改键名导致用户曲库清空。 |
| **内存中的封面与音频 URL 管理** | 大体积无损 FLAC 曲库（尤其 iPhone） | 连续扫描上千首带高分辨率内嵌封面的 FLAC 时，后台标签解析可能瞬时占用较高内存。建议后续增加封面缩略图压缩或 LRU 缓存上限，防止 iOS WebKit 触发内存重启。 |
