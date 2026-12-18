# AGENTS.md — HexRiff 开发指南

HexRiff 是面向 macOS 和 iPhone 的本地目录音乐播放器。React、TypeScript、Vite、Tailwind CSS v4 前端由 Web/PWA、macOS Tauri 和 iOS Tauri 共用。应用无后端、账号或文件上传功能。原始音频和歌词留在用户目录，应用持久化轻量索引和偏好。界面使用简体中文，品牌拼写为 **HexRiff**。

## 启动与校验

在仓库根目录操作。使用 Node.js 22 和 npm。首次安装或依赖变更时执行 `npm install`。本地运行无需配置 Gemini API Key 或 `APP_URL`。

| 目的 | 命令 |
| --- | --- |
| Web/PWA Dev，默认端口 `3100` | `npm run web:dev` 或 `npm run dev` |
| Web/PWA Test，默认端口 `3101` | 构建后运行 `npm run web:test` |
| Web/PWA UAT，默认端口 `3102` | 构建后运行 `npm run web:uat`（同 `npm run web:preview`、`npm run preview`） |
| TypeScript 类型检查 | `npm run lint`（`tsc --noEmit`） |
| Web/PWA 生产构建 | `npm run build`，产物在 `dist/` |
| macOS Tauri，调试端口 `1420` | `npm run mac:dev`。前置环境见 [macOS 构建指南](doc/macos-desktop-app.md) |
| iOS Tauri，调试端口 `1420` | 首次执行 `npm run ios:init`，随后 `npm run ios:dev`。前置环境见 [iOS 构建指南](doc/ios-native-app.md) |

## 按任务查找入口

修改前先读对应规范和实际入口。常规编码、改动规模和验证要求见 [编码规范与开发工作流](doc/rules/coding-and-workflow.md)。

| 改动范围 | 从这里开始 | 对应文档 |
| --- | --- | --- |
| 目录导入、刷新、去重、重连、删除 | `src/App.tsx` → `src/hooks/useMusicPlayer.ts` → `src/utils/` 下的 `directoryScanner.ts`、`duplicateDetector.ts` | [架构与状态规范](doc/rules/architecture-and-state.md) |
| 曲库、备份、持久化 | `src/components/SyncLibraryPanel.tsx`、`src/types/music.ts`、`src/utils/` 下的 `localStore.ts`、`librarySerializer.ts` | [持久化与备份契约](doc/spec.md#3-核心数据模型与持久化契约) |
| 曲目、歌单、播放队列 | `src/components/` 下的 `TrackListView.tsx`、`PlaylistModal.tsx`、`QueuePanel.tsx` → `src/hooks/useMusicPlayer.ts` | [UI 与交互规范](doc/rules/ui-and-interaction.md) |
| 歌词、布局、主题 | `src/components/` 下的 `PlayerBar.tsx`、`BottomLyricMarquee.tsx`、`FloatingLyricsOverlay.tsx`，以及 `src/App.tsx`、`src/index.css`、`src/utils/colorThemes.ts` | [UI 与交互规范](doc/rules/ui-and-interaction.md) |
| Web/PWA 安装与部署 | `src/main.tsx`、`vite.config.ts` | [技术规格](doc/spec.md)、[自有服务器部署](README.md#1-web--pwa-静态部署) |
| 原生文件访问、原生歌词窗、打包 | `src/utils/tauriBridge.ts`、`src-tauri/src/lib.rs`、`src-tauri/tauri.conf.json`、`scripts/ios-setup.mjs` | [macOS 构建指南](doc/macos-desktop-app.md)、[iOS 构建指南](doc/ios-native-app.md) |

[需求文档](doc/requirements.md)描述预期产品行为，[技术规格](doc/spec.md)描述实现与数据契约，[待办](doc/todo.md)记录未完成事项，[变更日志](CHANGELOG.md)记录发布历史。若文档与实现不一致，先确认是行为回归还是说明过时，保留已确定的产品红线。

## 必须保留的行为

1. **非破坏性**。导入、排除和删除只改变应用内索引，不改动原始音频、歌词或目录，不把音频内容写入持久化存储。
2. **目录追加与去重**。导入新目录保留已有曲库、歌单和队列，且不中断当前播放。按真实路径、目录句柄或相对子路径与文件指纹判断重复，覆盖根目录和嵌套子目录。同名异径可共存。
3. **删除曲目保留空目录**。`deleteTracksFromLibrary` 保留 `LibraryIndex.folderPaths`。只有显式删除目录（`deleteFolders`）才移除目录节点，并提供二次确认。
4. **从曲库或歌单播放时追加**。双击曲目只追加并播放该曲（`playSingleTrackAppend`）。播放目录或歌单追加对应曲目（`playContextTracks`），保留既有队列。通过「清空队列」单独清空，重置曲库也会重置队列。
5. **列表与队列交互**。曲目行常驻复选框。队列双击切歌、单击不切歌，并支持多选移除。
6. **底栏词**。用 `requestAnimationFrame` 按相邻句实际时间间隔匀速左滑。活跃句加粗，在滚动中点居中，句间距约 `40px`。
7. **三行歌词**。`FloatingLyricsOverlay` 保持背景透明且没有边框或额外播放、关闭按钮。使用 `LYRIC_LEAD_SECONDS = 0.35`，居中行加粗并平滑上滑。桌面内嵌歌词与底栏词互斥，停靠在播放栏上方且不遮挡列表。移动端全屏封面复用同一组件的 `variant="mobile"`。
8. **桌面三栏布局**。`lg` 及以上保留拖拽调宽、双击复位和 `localStorage` 持久化。
9. **历史数据兼容**。未经无损迁移不得改动现有 IndexedDB 库名、存储键或栏宽键。XML 必须继续读入 `<HexRiffLibrary>`、`<HexRifLibrary>` 和 `<FolioLibrary>`。
10. **浏览器降级与资源回收**。`showDirectoryPicker` 不可用或因 iframe 权限抛出 `SecurityError` 时回退到 `webkitdirectory`，主动取消时停止本次操作。使用应用内交互代替 `window.alert()`、`window.confirm()` 和 `window.open()`。切歌和重置时释放不再使用的音频 `ObjectURL`。

## 交付约定

- 局部修复和小优化按任务目标、受影响范围和验收条件直接迭代。涉及曲库、兼容性或多端行为时，先列出要保留的契约和验证场景。需要长期维护的新契约可以用 Spec Kit 组织规格，项目规范继续维护在现有文档中。
- 先检查工作区改动，保留用户已有文件。优先修改直接相关的代码，解析、去重、序列化等纯逻辑放在 `src/utils/`。
- 代码改动完成后运行 `npm run lint`、`npm run build`，按 [回归场景](doc/rules/coding-and-workflow.md#5-按改动选回归场景)验证受影响行为，并在交付时说明结果和实际覆盖的平台。
- Web/PWA 由维护者通过独立脚本发布到自有服务器，Prod 默认服务端口为 `3103`。推送或合并代码不触发生产部署。选择候选、验收和登记发布结果见 [环境、版本与发布管理](doc/rules/environment-and-release.md)。
- 用户可见行为、数据契约或待办状态有变化时，按 [文档维护约定](doc/rules/coding-and-workflow.md#4-文档维护约定)同步。
