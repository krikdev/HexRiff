# 编码规范与开发工作流（Coding & Workflow Rules）

本文档定义 **HexRiff** 的代码风格、PWA 资源规范、质量校验门禁与文档维护约定。

---

## 1. TypeScript 与 React 编码规范

1. **严格类型安全**：
   - 全项目使用 TypeScript，严禁引入隐式 `any` 或无理由的 `@ts-ignore`。
   - 所有公共数据结构定义集中在 `src/types/music.ts`，跨模块共享接口不得重复声明。
2. **组件与 Hook 规范**：
   - 仅使用函数式组件与 React Hooks，import 语句统一置于文件顶部。
   - 副作用（`requestAnimationFrame`、`ResizeObserver`、全局 `mousemove`/`mouseup` 监听、音频事件监听、PiP 窗口）必须在 `useEffect` cleanup 中彻底解绑与销毁。
3. **样式规范**：
   - 统一使用 Tailwind CSS v4 实用类，通过 `src/index.css` 的 `@import "tailwindcss";` 引入。
   - 除动态计算值（如拖拽栏宽 `width`、歌词实时 `translate3d`、`mask-image`）外，禁止编写内联 `style` 或新建零散独立 `.css` 文件。
4. **中文文案一致性**：
   - 应用内所有面向用户的 UI 文本、提示、Toast 与错误信息均使用自然简洁的**简体中文**，技术术语（如 `MP3`、`FLAC`、`XML`、`JSON`、`LRC`、`HexRiff`）保留标准英文拼写。

---

## 2. PWA 与图标资产规范

1. **图标完整性**：
   - `public/icon.svg`、`public/favicon-32x32.png`、`public/hexriff-icon.png`、`public/apple-touch-icon.png`（180×180 不透明）、`public/pwa-192x192.png`、`public/pwa-512x512.png` 与 `public/pwa-maskable-512x512.png` 必须保持视觉一致。
   - `pwa-maskable-512x512.png` 必须保留充足安全区留白（主体位于中心 70%–80% 内）并平铺实色背景 `#0B0C0F`，避免被圆角/圆形系统图标裁切。
2. **Manifest 与 HTML 同步**：
   - 修改应用名称、描述、主题色或图标文件时，必须同步更新 `index.html`、`vite.config.ts`（`VitePWA.manifest` 与 `includeAssets`）以及 `metadata.json`。

---

## 3. 提交前质量门禁（Mandatory Checks）

每次完成功能开发或缺陷修复后，必须依次通过以下校验：

```bash
# 1. TypeScript 静态类型检查（零报错）
npm run lint

# 2. Vite 生产构建与 PWA Service Worker 打包（零报错）
npm run build
```

若修改涉及核心交互（目录导入、去重、删除、队列、底栏词/桌面歌词/移动端歌词、三栏拖拽），还需在浏览器中实测深浅双主题及桌面（≥1280px）与移动（~390px）视口表现。

---

## 4. 文档同步约定

- **需求变更**：同步更新 `doc/requirements.md`。
- **数据结构、算法或模块变动**：同步更新 `doc/spec.md`。
- **新发现的交互红线或防回归约定**：追加到 `doc/rules/` 对应文档与根目录 `AGENTS.md`。
- **每个可交付版本**：在 `CHANGELOG.md` 顶部补充版本变更摘要，并及时划掉或新增 `doc/todo.md` 中的任务项。
