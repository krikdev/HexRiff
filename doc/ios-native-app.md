# HexRiff iOS 原生 App 构建与使用指南（Tauri v2）

HexRiff 基于 **Tauri v2** 提供真正的 iOS 原生 App（支持 iPhone 与 iPad，最低兼容 **iOS 14.0**），与 macOS 桌面版和 Web / PWA 版共用同一套前端曲库与播放内核，并针对 iOS 深度适配了原生文件系统、后台锁屏播放、灵动岛 / 刘海安全区以及 Files App 共享目录。

---

## 一、iOS 原生版专属能力

- **真正免重复授权的本地目录曲库**：开启 `UIFileSharingEnabled` 与 `LSSupportsOpeningDocumentsInPlace` 后，iPhone **「文件」App → 我的 iPhone → HexRiff** 直接映射为 App 专属文档目录。只需将音乐文件夹拷贝或通过 Finder / AirDrop 放入该目录，HexRiff 原生 Rust 引擎即可递归扫描完整目录树与同名 `.lrc` 歌词，并通过 Tauri `asset://` 协议直接流式读取本地文件，**冷启动后无需重新选择目录授权即可直接播放**。
- **后台与锁屏持续播放**：自动配置 `UIBackgroundModes = ["audio"]` 与 Media Session 锁屏控制；在原声直出（`flat`）模式下默认关闭频谱采样，走 iOS 原生 AVFoundation 管线以获得最稳定的锁屏切歌、息屏续播与低功耗表现。
- **全面屏安全区与触控适配**：完整适配 iPhone 灵动岛、刘海、底部 Home Indicator 指示条及 iPad 横竖屏布局，禁止页面弹性橡皮筋误滚动，隐藏桌面专属悬浮词与 PWA 安装提示。
- **与 macOS 版零冲突、无缝互通**：所有桌面专属窗口 API 与权限均通过 Rust `#[cfg(desktop)]` 与独立能力文件隔离，不会影响 macOS `.app`/`.dmg` 或 Web/PWA；仍可直接使用 XML / JSON 曲库索引与 macOS HexRiff 双向同步歌单与歌词时间轴偏移。

---

## 二、编译前置环境（仅首次在 macOS 配置）

构建 iOS 原生 App 需要在 **macOS** 电脑上完成，请确认以下工具已就绪：

### 1. 安装完整版 Xcode（不仅仅是 Command Line Tools）

1. 从 Mac App Store 安装 **Xcode**，安装完成后至少打开一次并同意许可协议。
2. 在 Xcode → Settings → Components（或 Platforms）中下载对应版本的 **iOS Simulator Runtime**。
3. 将命令行工具指向完整版 Xcode：

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept
```

### 2. 安装 Rust 及 iOS 交叉编译目标

```bash
# 如尚未安装 Rust：
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"

# 添加 iOS 真机（arm64）与模拟器（Apple Silicon / Intel）编译目标
rustup target add aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios
```

### 3. 安装 Node 依赖

```bash
npm install
```

---

## 三、一键初始化 iOS 工程与注入权限

执行以下脚本，自动完成 `tauri ios init` 并向生成的 `Info.plist` 注入后台音频与「文件」App 共享权限（可安全重复执行）：

```bash
npm run ios:init   # 等效于 npm run tauri:ios:init
```

脚本会自动生成 `src-tauri/gen/apple/` Xcode 工程，并确保 `Info.plist` 包含：
- `UIBackgroundModes` → `audio`（后台/锁屏播放）
- `UIFileSharingEnabled` → `true`（在「文件」App 中显示 `我的 iPhone → HexRiff`）
- `LSSupportsOpeningDocumentsInPlace` → `true`
- `ITSAppUsesNonExemptEncryption` → `false`
- `CFBundleDisplayName` → `HexRiff`

---

## 四、运行调试与安装到 iPhone 真机

### 方式 A：在 iOS 模拟器运行（无需 Apple 开发者账号）

```bash
npm run ios:dev    # 等效于 npm run tauri:ios:dev
```

在终端列表中选择一个 iPhone / iPad 模拟器即可热重载运行调试。

### 方式 B：安装到个人 iPhone 真机调试

1. 用数据线将 iPhone 连接至 Mac，并在 iPhone 上开启「设置 → 隐私与安全性 → 开发者模式」。
2. 在 Xcode 中打开生成的工程配置签名团队（免费个人 Apple ID 即可签发 7 天个人调试版，付费 Apple Developer 账号可签发 1 年 / TestFlight）：

```bash
open src-tauri/gen/apple/*.xcodeproj
```

   在 Xcode 左侧点击工程根节点 → 选中 `HexRiff_iOS` Target → **Signing & Capabilities** → 勾选 **Automatically manage signing** → 选择你的 **Team**（如需避免 Bundle ID 冲突，可将 `io.hexriff.player` 改为你的唯一后缀）。

3. 也可以通过环境变量指定 Team ID 直接用命令行运行到真机：

```bash
export APPLE_DEVELOPMENT_TEAM="你的10位TeamID"
npm run tauri:ios:dev -- --open   # 或直接 npm run tauri:ios:dev 后选择真机
```

### 方式 C：构建 `.ipa` 安装包

```bash
# 构建供真机调试 / Ad-Hoc 安装的 .ipa
npm run ios:build -- --export-method debugging

# 或构建用于上传 TestFlight / App Store Connect 的包
npm run ios:build -- --export-method app-store-connect
```

产物位于 `src-tauri/gen/apple/build/arm64/` 目录。

---

## 五、在 iPhone 上导入本地音乐与同步歌单

1. **拷贝音乐到 HexRiff 专属目录**（三选一）：
   - **数据线 Finder 拷贝（大曲库推荐）**：iPhone 连接 Mac → 打开 Finder 选中 iPhone → 点击「文件」标签 → 展开 **HexRiff** → 直接把整个音乐文件夹拖入（完美保留多级子目录与 `.lrc` 文件）。
   - **iPhone 「文件」App**：打开系统「文件」App，将 iCloud Drive / 下载目录中的音乐文件夹移动或复制到 **「我的 iPhone → HexRiff」**。
   - **隔空投送（AirDrop）**：从 Mac 隔空投送压缩包或文件夹到 iPhone，存到「我的 iPhone → HexRiff」并解压。
2. **在 HexRiff 中一键扫描**：
   - 打开 HexRiff，点击「**扫描 HexRiff 曲库目录**」，即可按原生树状目录预览、勾选排除不需要的子目录并导入。
   - 后续新增曲目或补全 `.lrc` 歌词后，点击顶栏「**刷新目录**」即可增量同步。
3. **与 macOS 版同步歌单与歌词微调**：
   - 将 macOS HexRiff 导出的 `hexriff-library-*.xml`（或 `.json`）传到 iPhone，在 HexRiff「曲库索引与双端同步」中导入该索引，再点击「**扫描并关联 iOS 曲库目录**」，系统将按相对路径与文件指纹自动完成持久化绑定。

---

## 六、常见问题排查

- **端口占用排查**：Tauri 原生调试（macOS / iOS）已独立使用 `1420` 端口（不与 `3000` 端口冲突）。如 `1420` 端口被此前未退出的调试进程占用，可执行 `lsof -ti:1420 | xargs kill -9` 后重试。
- **提示 `No development team found`**：请按上方方式 B 在 Xcode 中为 `HexRiff_iOS` Target 选择你的 Apple Team，或设置环境变量 `APPLE_DEVELOPMENT_TEAM`。
- **提示 `xcode-select: error: tool 'xcodebuild' requires Xcode`**：说明当前指向的是 Command Line Tools 而非完整版 Xcode，请执行 `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`。
- **iPhone 上打不开未受信任开发者 App**：首次使用个人免费 Apple ID 安装后，前往 iPhone「设置 → 通用 → VPN 与设备管理」信任你的开发者证书即可启动。
- **息屏后音效与后台播放**：若仅开启普通播放（原声直出 `flat`）且未开启实时频谱，音频会直连 iOS 原生 AVFoundation 管线，后台切歌与省电表现最佳；如开启了自定义 EQ 均衡器，建议在系统切回前台时确认音频会话处于激活状态。
