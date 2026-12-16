<p align="center">
  <img src="public/hexriff-icon.png" alt="HexRiff Logo" width="112" height="112" />
</p>

<h1 align="center">HexRiff</h1>

<p align="center">
  面向 macOS 与 iPhone 的本地目录结构音乐播放器（Web / PWA）<br/>
  <strong>文件归文件，索引归索引 · 原生目录树 · 无损播放 · 同步歌词 · 跨端轻量索引同步</strong>
</p>

---

## 核心特性

- **原汁原味的目录结构**：直接扫描并保留本地文件夹树状层级，导入前可通过三态目录树精准排除不需要的子目录或单曲，不移动、不复制原始音频文件。
- **多目录追加与路径级去重**：支持多次追加导入不同目录且不打断当前播放；内置四级路径与文件指纹去重引擎，准确区分同一目录、已导入子目录、父目录包含与同名异径目录。
- **高效率播放队列与批量管理**：
  - 曲目行首默认常驻复选框，随时批量加入歌单、追加队列或移除；删除单曲自动保留空目录。
  - 双击单曲仅追加该首并播放，播放目录默认追加不清空原有队列，队列内双击切歌防误触且支持批量移除与独立清空。
- **多形态同步歌词**：
  - 自动匹配同目录同名 `.lrc`（支持 UTF-8 / GBK 自动识别与双语同时间戳）及音频内嵌歌词，支持手动关联 `.lrc` 与点击歌词跳转。
  - **底栏词**：按相邻两句真实时间间隔匀速从右向左平滑滑动，当前演唱句加粗居中。
  - **桌面歌词 & 移动端封面歌词**：无边框透明背景三行自下而上平滑滚动，提前 `0.35s` 领唱，桌面端开启时自动与底栏词互斥且不遮挡曲目列表；桌面端另支持可选跨应用画中画置顶歌词。
- **三栏可调桌面工作台 & 双端离线 PWA**：
  - PC 端左/中/右三栏支持左右拖动自由调整宽度（双击恢复默认并自动持久化），内置深浅双主题与系统媒体键联动（Media Session）。
  - 支持将完整目录结构、排除项与歌单导出为轻量 XML / JSON 文件，在 macOS 与 iPhone 之间轻松同步；支持 PWA 安装到主屏幕离线运行。

---

## 技术栈

- **前端框架**：React 19 + TypeScript + Vite 8
- **样式方案**：Tailwind CSS v4
- **离线与安装**：`vite-plugin-pwa` (Workbox)
- **本地接入与解析**：File System Access API / `webkitdirectory`、IndexedDB、纯前端 ID3v2 / FLAC / M4A 标签与 LRC 解析器

---

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 本地开发

```bash
npm run dev
```

默认监听 `http://localhost:3000`。如果你本机 `3000` 端口已被其他服务（如本地 GitLab）占用，可指定其他端口启动：

```bash
npx vite --port 5173
```

### 3. 类型检查与生产构建

```bash
npm run lint   # TypeScript 静态类型检查
npm run build  # 生产构建并生成 PWA 资源
npm run preview
```

---

## macOS ↔ iPhone 双端同步推荐流程

1. 将本地音乐目录通过 iCloud Drive、Syncthing、局域网或数据线同步到 macOS 与 iPhone。
2. 在 macOS 端导入目录、配置排除项并整理好歌单后，前往「**曲库索引与双端同步**」导出 `hexriff-library-YYYY-MM-DD.xml`（或 `.json`）放入同一同步目录。
3. 在 iPhone Safari 打开 HexRiff（建议点击「分享 -> 添加到主屏幕」安装为 PWA），导入该索引文件，再点击「关联本地音频」选择已同步的音乐目录，系统将按相对路径自动完成绑定即可播放。

---

## 项目文档

- [用户需求文档（PRD）](doc/requirements.md)
- [技术规格说明书（Spec）](doc/spec.md)
- [工程规范与交互红线](doc/rules/)
  - [架构与状态管理规范](doc/rules/architecture-and-state.md)
  - [UI 设计与交互契约规范](doc/rules/ui-and-interaction.md)
  - [编码规范与开发工作流](doc/rules/coding-and-workflow.md)
- [AI Agent 通用开发指南](AGENTS.md)
- [版本变更日志](CHANGELOG.md)
- [遗留任务、优化路线与风险](doc/todo.md)
