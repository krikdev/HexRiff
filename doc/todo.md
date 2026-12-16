# HexRiff 遗留任务、优化路线与风险清单

本文档记录当前版本（`v0.8.1`）中尚未完成的工程债、后续值得加强的产品体验，以及基于 Web / PWA 架构必须正视的平台限制与风险。

---

## 1. 已知代码债与待修细节（P0 / 建议优先处理）

- [ ] **补全重置曲库时的句柄清理**：`src/utils/localStore.ts` 中 `clearSavedLibrary()` 目前仅删除了旧键 `rootDirectory`，未同步删除新键 `directoryHandlesMap`。重置曲库后重新刷新页面可能会读取到残留的旧目录句柄映射。
- [ ] **XML 导出持久化 `folderPaths`**：目前 JSON 序列化已包含 `folderPaths`（用于保留删除曲目后的空目录），但 `src/utils/librarySerializer.ts` 的 `serializeLibraryToXml` / `parseLibraryXml` 尚未读写 `<FolderPaths>` 节点，跨端使用 XML 同步时纯空目录无法还原。
- [ ] **清理 `package.json` 模板残留**：
  - `name` 仍为 `"react-example"`，`version` 为 `"0.0.0"`，建议更新为 `"hexriff"` 与真实版本号。
  - 移除前端未使用的模板依赖（如 `@google/genai`、`express`、`dotenv`、`@types/express`、`tsx`），减小依赖体积与安全审计面。
- [ ] **拆分过大的核心 Hook（`src/hooks/useMusicPlayer.ts`）**：当前单文件超过 1700 行，耦合了音频播放引擎、队列洗牌、多目录扫描/重连、歌单管理、XML/JSON 同步与 Toast 通知。建议拆分为 `useAudioEngine`、`useLibraryStore`、`usePlaybackQueue`、`useLibrarySync` 等独立子 Hook 以提升可维护性。
- [ ] **补齐自动化单元测试**：引入 Vitest，为纯逻辑核心模块（`lrcParser.ts`、`duplicateDetector.ts`、`librarySerializer.ts`、`directoryScanner.ts` 树构建与空目录保留、`audioMetadata.ts` 二进制解析）补充回归测试，防止后续迭代破坏路径去重与旧版索引兼容。

---

## 2. 产品体验增强路线（P1 / P2）

### 播放与听感体验
- [ ] **桌面端全局快捷键**：支持空格播放/暂停、`←/→` 快退/快进、`Cmd/Ctrl + ←/→` 上下曲、`↑/↓` 调音量、`M` 静音（需自动忽略输入框聚焦态）。
- [ ] **歌词时间轴偏移微调（Offset）**：为存在轻微音画不同步的 `.lrc` 文件提供单曲级 `±0.5s` / `±0.2s` 偏移调节并随索引保存。
- [ ] **播放队列拖拽排序**：支持在桌面/移动端队列面板中拖拽调整待播顺序与「下一首播放（Play Next）」快捷插队。
- [ ] **Web Audio 均衡器（EQ）**：基于 `AudioContext` + `BiquadFilterNode` 提供多段均衡器与预设（含针对 Heavy Metal / Industrial Metal 优化的吉他中高频与低频下潜预设）。
- [ ] **双语歌词在底栏词与桌面歌词中的可选展示**：目前 `BottomLyricMarquee` 与 `FloatingLyricsOverlay` 展示主行 `line.texts[0]`，后续可增加开关决定是否附带翻译副行 `line.texts[1]`。

### 曲库与大数据量性能
- [ ] **超大曲库虚拟滚动（Virtualization）**：当单目录或总曲库达到 3,000–10,000+ 首时，为 `TrackListView` 和 `QueuePanel` 引入虚拟列表（如 `@tanstack/react-virtual`），避免 DOM 节点过多引起卡顿。
- [ ] **全局跨目录搜索**：当前筛选仅限当前打开的目录/歌单内；可增加跨全曲库的快速检索（`Cmd/Ctrl + K`）按歌名、歌手、专辑、目录路径直达。
- [ ] **增量目录刷新**：当用户在磁盘上往已导入目录新增或删改音频文件时，支持一键「重新扫描并差异更新」而不必手动重新导入。

### 原生桌面能力演进（可选长期方向）
- [ ] **Tauri / Electron 轻封装（macOS 原生版）**：若希望突破浏览器安全沙箱限制——实现**开机/刷新免重新点击授权**以及**真正的系统级无边框透明、鼠标穿透、跨应用置顶桌面歌词**——可基于现有 Vite 前端零改造套壳 Tauri（Rust 轻量封装）。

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
