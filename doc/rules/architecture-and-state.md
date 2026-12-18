# 架构与状态管理规范（Architecture & State Rules）

本文档定义开发 **HexRiff** 时必须遵守的架构边界、数据完整性与向后兼容规则。

---

## 1. 纯前端与非破坏性原则

1. **禁止引入后端依赖**：本项目定位为纯本地隐私优先的 Web / PWA 播放器，不得将用户的本地音频文件、目录结构或播放记录上传至任何远程服务端。
2. **绝不修改本地磁盘文件**：所有导入、排除、删除目录、删除曲目操作均只作用于应用内索引（`LibraryIndex`），绝不通过 File System Access API 申请 `readwrite` 权限或删除/修改用户磁盘文件。
3. **禁止拷贝音频本体进存储**：不得将音频二进制数据写入 IndexedDB 或 `localStorage`（仅在内存中保留 `File` / `FileSystemFileHandle` 引用，惰性创建并及时释放 `ObjectURL`）。

---

## 2. 数据向后兼容性红线

1. **保留现有持久化 Key**：
   - IndexedDB 数据库名 `folio_local_music_db`、`library/main`、`handles/directoryHandlesMap`、`prefs/user` 以及 `localStorage` 的 `folio_left_width` / `folio_right_width` 必须保持不变；如未来确需迁移，必须编写无损自动迁移逻辑并保留旧 key 回退读取。
2. **兼容历史索引导入**：
   - 导出统一使用 `<HexRiffLibrary>`（XML）与 `appName: 'HexRiff'`（JSON）。
   - 导入解析必须持续兼容 `<HexRiffLibrary>`、`<HexRifLibrary>`、`<FolioLibrary>` 以及历史版本 JSON，不得破坏老备份文件。
3. **稳定曲目主键**：
   - `TrackMeta.id` 必须基于规范化相对路径生成，以保证歌单引用在跨设备（macOS <-> iPhone）导入同一目录后自动匹配。

---

## 3. 目录、曲目与句柄生命周期规则

1. **多目录导入必须追加合并**：
   - 再次导入目录时，必须合并进现有 `LibraryIndex`，禁止清空已导入目录、歌单或播放队列，禁止中断正在播放的音频。
2. **路径级去重优先于名称判断**：
   - 重复目录检测必须基于真实路径、OS 句柄或相对子路径+文件指纹（`duplicateDetector.ts`），不能仅凭文件夹名判定重复；同名不同路径的目录必须自动重命名共存。
3. **删除曲目不得隐式删除目录**：
   - 删除单曲或批量曲目时，必须先把现有目录路径固化进 `LibraryIndex.folderPaths`，确保目录在曲目清空后仍可见；只有显式执行 `deleteFolders` 才移除目录节点及其子孙节点。
4. **双引擎文件访问与回退**：
   - 调用 `showDirectoryPicker` 时必须包裹异常处理：若处于受限 iframe 或无权限环境（非用户主动取消 `AbortError`），必须自动回退触发 `<input webkitdirectory />`。
   - 匹配音频句柄时，支持带顶层目录前缀和去前缀的相对路径。`${fileName.toLowerCase()}::${size}` 指纹只提供候选，重连时需要在已确认的目录范围内消除歧义，避免把同名、同大小的音频绑到另一目录的曲目。
5. **防内存泄漏（ObjectURL 回收）**：
   - 切歌、重置曲库或组件卸载时，必须调用 `URL.revokeObjectURL()` 释放不再使用的音频 Blob URL；封面 URL 缓存应在曲库重置时统一 revoke。

---

## 4. 状态模块演进规范

- 任何对 `useMusicPlayer.ts` 的大幅新增功能，优先将纯计算逻辑抽离为 `src/utils/` 下的纯函数（易于单测和复用），避免将解析、去重、序列化、树变换耦合进 React Hook。
- 新增用户偏好设置应统一归口到 `localStore.ts` 的 `UserPreferences` 或明确命名的 `localStorage` 键，并做好隐私模式下 `try/catch` 容错。
