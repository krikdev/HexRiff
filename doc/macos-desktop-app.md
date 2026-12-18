# HexRiff macOS 原生桌面版（Tauri v2）构建指南

HexRiff 已内置完整的 **Tauri v2** 原生桌面端工程（`src-tauri/`），在不改动任何网页/PWA 部署流程的前提下，可以直接在 macOS 上编译出约 10–15 MB 的原生 `.app` 与 `.dmg` 安装包。

## 原生版新增能力

1. **真正系统级透明、无边框、跨应用置顶桌面歌词**：
   - 点击播放器右下角的「跨应用置顶歌词窗」图标时，自动检测到 Tauri 环境，拉起原生独立透明窗口（`#/desktop-lyrics`）。
   - 支持拖拽任意位置，鼠标悬停可切换「鼠标穿透锁定」，切到 Xcode、浏览器或文档写作时歌词依然清晰悬浮在桌面上方。
2. **原生 Rust 目录遍历通道**：
   - `src-tauri/src/lib.rs` 已提供 `scan_local_directory` 原生命令，并开启 `macOSPrivateApi` 与无边框透明窗权限。
3. **100% 复用同一套前端代码与本地数据**：
   - 与浏览器 PWA 版共享全部功能（万首虚拟滚动、全局搜索 `⌘K`、6 段自定义 EQ、实时频谱、XML/JSON 同步等）。

---

## 本地构建前置条件（仅需一次）

在你的 Mac 终端中确认已安装：

1. **Xcode Command Line Tools**：
   ```bash
   xcode-select --install
   ```
2. **Rust 工具链**：
   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   ```
3. **Node.js 20+** 与项目依赖：
   ```bash
   npm install
   ```

---

## 开发调试与打包 `.dmg`

### 1. 启动原生桌面开发模式（热重载，使用独立 `1420` 端口）
```bash
npm run mac:dev      # 等效于 npm run tauri:dev
```

### 2. 编译 macOS 原生 `.app` 与 `.dmg` 安装包
```bash
npm run mac:build    # 等效于 npm run tauri:build
```

编译完成后，安装包位于：
- `src-tauri/target/release/bundle/macos/HexRiff.app`
- `src-tauri/target/release/bundle/dmg/HexRiff_1.0.0_aarch64.dmg`（或 `x64.dmg`）

直接拖入「应用程序」文件夹即可使用。
