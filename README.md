<p align="center">
  <img src="public/hexriff-icon.png" alt="HexRiff Logo" width="112" height="112" />
</p>

<h1 align="center">HexRiff</h1>

<p align="center">
  面向 macOS 与 iPhone 的本地目录结构音乐播放器（Web / PWA / macOS & iOS Tauri 原生版）<br/>
  <strong>文件归文件，索引归索引 · 原生目录树 · 无损播放 · 专业音效与同步歌词 · 万首曲库流畅检索</strong>
</p>

---

## 核心特性（v1.2.0）

- **原汁原味的目录结构与增量刷新**：
  - 直接扫描并保留本地文件夹树状层级，导入前可通过三态目录树精准排除不需要的子目录或单曲，不移动、不复制原始音频文件。
  - 支持多目录追加导入与四级路径/指纹去重，以及一键**增量刷新本地目录**（自动发现新增音频与补全的 `.lrc` 歌词）。
  - 支持子目录在**紧凑列表 / 专辑封面墙网格**间自由切换，曲目支持按默认顺序、歌名、歌手、格式、体积、时长升降序排列。
- **万首曲库流畅性能与全局秒搜**：
  - 曲目列表与播放队列全面采用虚拟滚动（`@tanstack/react-virtual`），上万首曲目与超大队列丝滑滚动不卡顿，序号列宽随位数自适应对齐。
  - 按 `⌘K` / `Ctrl+K` 随时唤出**全局曲库搜索**，跨目录秒搜歌名、歌手、专辑与目录路径，一键立即播放、下一首插队、入队或定位目录。
- **高效率播放队列、歌单管理与贴心定时体验**：
  - 曲目单行操作统一为「播放 / 下首 / 入队 / 入单 / 删除」，批量多选支持「下首 / 入队 / 入单 / 删除」；删除单曲自动保留空目录。
  - 加入歌单弹窗带实时勾选/半选状态，一目了然分辨歌曲归属并一键增删；播放队列支持「**下一首播放（插队）**」、**拖拽调整顺序**、双击切歌防误触、单曲/批量入单、批量移出与独立清空。
  - 内置**断点续播**（自动记住上次曲目与播放秒数）与**睡眠定时**（播完当前曲 / 15 / 30 / 45 / 60 分钟自动暂停）。
- **实时音效引擎与音频频谱**：
  - 基于 Web Audio API 构建 6 段均衡器 + 立体声卷积空间混响 + 防削波压缩器 + `AnalyserNode` 实时频谱分析。
  - 内置 **10 种实时音效预设**（原声直出、重金属、工业金属、流行音乐、古典音乐、音乐会现场、混响空间、超重低音、人声清透、电子舞曲），并支持切换至**自定义 6 段 EQ 滑块（60Hz–16kHz）与空间混响干湿比**自由调音。
  - 播放器内置可开关的极简**实时音频频谱律动**（自动跟随当前主题色）。
- **全界面 19 套多风格主题色与沉浸歌词氛围**：
  - 内置 **6 大风格共 19 套主题色**（经典炽橙 / 性感系 / 可爱系 / 清新系 / 金属系 / 工业系），支持深浅双模式与全界面侧边栏、画布、播放栏、卡片及弹窗协同换肤。
  - 自动匹配同目录同名 `.lrc`（UTF-8 / GBK 自动解码、双语同时间戳）及音频内嵌歌词，支持单曲级**歌词时间轴偏移微调（`±0.2s` / 重置，随索引持久化）**与**双语译文显示开关**。
  - **底栏词**：按相邻两句真实时间间隔匀速从右向左平滑滑动，当前演唱句加粗居中。
  - **桌面歌词 & 移动端封面歌词**：无边框透明三行自下而上平滑滚动（提前 `0.35s` 领唱），深色模式下自动提取专辑封面主色调呈现柔和环境微光，歌单自动生成 **4 宫格拼接封面**。
- **Web / PWA、macOS 桌面与 iOS 原生三端一体**：
  - 浏览器/PWA 端支持三栏自由拖拽调宽、XML / JSON 双格式跨端索引同步、轻量离线预缓存。
  - 内置 **Tauri v2 macOS 原生桌面工程**（`src-tauri/`），可一键打包为 `.app` / `.dmg`，解锁真正的系统级**纯透明无边框、鼠标穿透、跨应用置顶桌面歌词**。
  - 内置 **Tauri v2 iOS 原生 App 支持**（iOS 14+，iPhone / iPad），直连「文件」App `我的 iPhone → HexRiff` 共享目录实现**免重复授权持久曲库**、后台与锁屏持续播放及灵动岛安全区适配。

---

## 桌面端全局快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Space` | 播放 / 暂停 |
| `←` / `→` | 快退 / 快进 5 秒 |
| `⌘/Ctrl + ←` / `→` | 上一曲 / 下一曲 |
| `↑` / `↓` | 增大 / 减小音量 |
| `M` | 静音 / 取消静音 |
| `⌘/Ctrl + K` | 打开 / 关闭全局曲库搜索 |

> 在输入框聚焦时自动禁用单键播放快捷键，避免干扰打字。

---

## 技术栈

- **前端框架**：React 19 + TypeScript + Vite 8 + Tailwind CSS v4
- **虚拟滚动与图标**：`@tanstack/react-virtual` + `lucide-react`
- **音频引擎**：HTML5 `<audio>` + Web Audio API（6 段 `BiquadFilterNode` + 立体声 `ConvolverNode` + `DynamicsCompressorNode` + `AnalyserNode`）+ Media Session API
- **离线与跨端**：`vite-plugin-pwa` (Workbox)、File System Access API / `webkitdirectory`、IndexedDB、纯前端 ID3v2 / FLAC / M4A 标签与 LRC 解析器
- **原生端（macOS & iOS）**：Tauri v2（Rust + macOS 透明无边框置顶窗 + iOS 文档目录扫描与 `asset://` 原生流式播放）

---

## 三端构建与部署命令总览

拉取代码或升级依赖后，请先执行一次 `npm install`（通用命令：`npm run lint` 类型检查、`npm run clean` 清理 `dist/`）：

| 端类型 | 调试端口 | 初始化 | 本地调试 | 生产构建 / 打包 | 产物与部署方式 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Web / PWA** | `3000` | — | `npm run web:dev`<br/>*(同 `npm run dev`)* | `npm run web:build`<br/>*(同 `npm run build`)* | 产物在 `dist/`，本地预览 `npm run web:preview`，推送即可静态托管 |
| **macOS App** | `1420` | — | `npm run mac:dev`<br/>*(同 `tauri:dev`)* | `npm run mac:build`<br/>*(同 `tauri:build`)* | 产物在 `src-tauri/target/release/bundle/`（`.app` / `.dmg`） |
| **iOS App** | `1420` | `npm run ios:init`<br/>*(同 `tauri:ios:init`)* | `npm run ios:dev`<br/>*(同 `tauri:ios:dev`)* | `npm run ios:build`<br/>*(同 `tauri:ios:build`)* | 产物在 `src-tauri/gen/apple/build/arm64/`（`.ipa`），支持真机调试 / TestFlight |

> 说明：Web 端开发默认使用 `3000` 端口（冲突可运行 `npx vite --port 5173`）；macOS 与 iOS 原生调试已统一隔离至 `1420` 端口（HMR `1421`），不会与本机 `3000` 端口服务冲突。原有 `dev` / `build` / `preview` / `tauri:*` 命令均保留兼容。

---

### 1. Web / PWA 静态部署

HexRiff 为纯静态前端应用，无需后端服务器，执行 `npm run web:build` 后产物位于 `dist/`：

| 平台 | 构建命令 | 输出目录 | 说明 |
| :--- | :--- | :--- | :--- |
| **GitHub Pages** | `npm run build` | `dist` | 仓库内置 `.github/workflows/deploy.yml`，推送 `main` 分支自动构建发布（自动适配 `/HexRiff/` 子路径）。 |
| **腾讯云 EdgeOne Pages** | `npm run build`（或 `bun run build`） | `dist` | 框架预设选 `Vite`，根目录 `./`，安装命令 `npm install`，无需配置环境变量。 |
| **Cloudflare Pages / Vercel / Netlify** | `npm run build` | `dist` | 根目录 `./`，输出目录 `dist`，开箱即用。 |

---

### 2. macOS 原生桌面版（`.app` / `.dmg`）

仅首次需安装前置工具：

```bash
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
```

调试与打包：

```bash
npm run mac:dev    # 热重载启动 macOS 原生窗口（监听 1420 端口）
npm run mac:build  # 编译生成 .app 与 .dmg 安装包
```

安装包位于 `src-tauri/target/release/bundle/dmg/`，直接拖入「应用程序」使用。详细说明见 [macOS 原生桌面版构建指南](doc/macos-desktop-app.md)。

---

### 3. iOS 原生 App（iPhone / iPad `.ipa`）

仅首次需在 macOS 上安装完整版 **Xcode**（App Store）及 Rust iOS 目标：

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
rustup target add aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios
```

初始化、调试与打包：

```bash
npm run ios:init   # 生成 Xcode 工程并自动注入后台播放与「文件」App 共享权限
npm run ios:dev    # 在 iOS 模拟器或真机上热重载调试（监听 1420 端口）
npm run ios:build -- --export-method debugging          # 打包真机调试 / Ad-Hoc .ipa
npm run ios:build -- --export-method app-store-connect  # 打包上传 TestFlight / App Store
```

安装到 iPhone 后，通过 Finder 或系统「文件」App 将音乐文件夹放入 **「我的 iPhone → HexRiff」** 即可一键扫描离线播放。详细说明见 [iOS 原生 App 构建与使用指南](doc/ios-native-app.md)。

---

## macOS ↔ iPhone 双端同步推荐流程

1. 将本地音乐目录通过 iCloud Drive、Syncthing、局域网或数据线同步到 macOS 与 iPhone。
2. 在 macOS 端导入目录、配置排除项、整理歌单与歌词时间偏移后，前往「**曲库索引与双端同步**」导出 `hexriff-library-YYYY-MM-DD.xml`（或 `.json`）放入同一同步目录。
3. 在 iPhone 端（推荐使用 **iOS 原生 App**，将音乐放入「文件 App → 我的 iPhone → HexRiff」；或通过 Safari 添加为 PWA），导入该索引文件后点击「扫描并关联 iOS 曲库目录 / 关联本地音频」，系统将按相对路径与文件指纹自动完成绑定即可播放。

---

## 项目文档

- [用户需求文档（PRD）](doc/requirements.md)
- [技术规格说明书（Spec）](doc/spec.md)
- [macOS 原生桌面版（Tauri v2）构建指南](doc/macos-desktop-app.md)
- [iOS 原生 App（Tauri v2）构建与使用指南](doc/ios-native-app.md)
- [工程规范与交互红线](doc/rules/)
  - [架构与状态管理规范](doc/rules/architecture-and-state.md)
  - [UI 设计与交互契约规范](doc/rules/ui-and-interaction.md)
  - [编码规范与开发工作流](doc/rules/coding-and-workflow.md)
- [AI Agent 通用开发指南](AGENTS.md)
- [版本变更日志](CHANGELOG.md)
- [遗留任务、优化路线与风险](doc/todo.md)
