# AGENTS.md — HexRiff AI Coding Agent Guide

> This file provides universal instructions for **any AI coding agent** (Claude Code, OpenAI Codex, Cursor, Windsurf, GitHub Copilot, Gemini / AI Studio, etc.) working on the **HexRiff** repository.

---

## 1. Project Overview

**HexRiff** is a local, directory-structured music player built as a pure client-side **React + TypeScript + Vite + Tailwind CSS v4 + PWA** web application targeting **macOS** and **iPhone**.

- **Core philosophy**: Non-destructive local music playback — *files stay in the user's folders; only lightweight relative-path indexes, exclusion rules, and playlists are stored*.
- **Zero backend**: No remote API, no cloud auth, no file upload. Everything runs locally in the browser (IndexedDB + File System Access API / `webkitdirectory` + HTML5 Audio + client-side ID3/FLAC/M4A/LRC parsing).
- **UI language**: Simplified Chinese (`zh-CN`). Brand name is strictly **`HexRiff`** (two `f`s).

---

## 2. Essential Commands

```bash
npm install                  # Install dependencies
npm run dev                  # Start dev server (default port 3000; use `npx vite --port 5173` if port 3000 is busy)
npm run lint                 # TypeScript type-check (`tsc --noEmit`) — MUST pass with 0 errors
npm run build                # Production Vite + PWA build — MUST pass with 0 errors
```

---

## 3. Documentation Map (Read Before Making Non-Trivial Changes)

Before editing code, read the relevant specification and rule files:

1. `doc/requirements.md` — User-facing product requirements and UX expectations.
2. `doc/spec.md` — Architecture, module responsibilities, data models, algorithms, and persistence contracts.
3. `doc/rules/architecture-and-state.md` — Non-destructive file handling, storage compatibility, and memory rules.
4. `doc/rules/ui-and-interaction.md` — Visual design tokens and locked-in UX interaction contracts.
5. `doc/rules/coding-and-workflow.md` — TypeScript/Tailwind/PWA standards and verification gates.
6. `doc/todo.md` — Open tasks, tech debt, and known browser/platform constraints.
7. `CHANGELOG.md` — Chronological history of features and regression fixes.

---

## 4. Non-Negotiable Invariants (Do Not Regress!)

These behaviors were explicitly refined through user testing and **must never be broken**:

1. **Additive multi-directory import**: Importing another folder appends/merges into the existing library; it must NEVER clear previously imported folders, playlists, playback queue, or interrupt current playback.
2. **Path-level duplicate detection**: Duplicate checks (`src/utils/duplicateDetector.ts`) compare real directory path/handles and file fingerprints across both top-level and nested subfolders — never judge duplicates by folder name alone. Same-name folders at different paths must coexist cleanly.
3. **Preserve folders when deleting tracks**: Deleting individual or selected tracks (`deleteTracksFromLibrary`) must preserve `LibraryIndex.folderPaths` so empty folders remain visible. Only explicit `deleteFolders` removes directories (with 2-step confirmation).
4. **Queue append semantics**:
   - Double-clicking a track in a folder/playlist appends **only that single track** to the queue and plays it (`playSingleTrackAppend`).
   - Playing a folder/playlist appends its tracks to the queue (`playContextTracks`) without clearing existing items.
   - Clearing the queue happens ONLY via the explicit Clear button.
5. **Always-visible track checkboxes & Queue double-click**:
   - Track rows always show checkboxes directly (never hide them behind a "Manage / Batch mode" toggle button).
   - Queue items switch playback on **double-click**, not single-click, and support multi-select batch removal.
6. **Bottom bar lyrics (`BottomLyricMarquee.tsx`)**:
   - Must glide smoothly from right to left at **uniform velocity calculated from the real time interval between consecutive lines** using `requestAnimationFrame` (no discrete sudden jumps).
   - The active bold line must be centered in the viewport with tight spacing (`40px`).
7. **Desktop & mobile 3-line lyrics (`FloatingLyricsOverlay.tsx`)**:
   - Completely transparent background, zero borders, zero extra playback/close buttons.
   - Smooth bottom-to-top 3-line glide with `+0.35s` lead time (`LYRIC_LEAD_SECONDS = 0.35`) and bold active center line.
   - On desktop, enabling Desktop Lyrics **automatically hides** Bottom Bar Lyrics (mutually exclusive) and docks above the player bar without overlapping the track list.
   - Mobile full-screen Cover page reuses the exact same 3-line upward-scrolling lyrics (`variant="mobile"`).
8. **Resizable 3-column desktop layout**: Left sidebar, center list, and right lyrics/queue panel must remain drag-resizable on desktop (`>= lg`) with double-click reset and `localStorage` persistence.
9. **Backward compatibility of local storage & backups**:
   - Do NOT rename the IndexedDB database (`folio_local_music_db`) or existing `localStorage` width keys without an automatic data migration.
   - XML import (`parseLibraryXml`) must keep accepting `<HexRiffLibrary>`, `<HexRifLibrary>`, and `<FolioLibrary>`.
10. **Iframe & Safari safety**:
    - Never crash when `showDirectoryPicker` is unavailable or throws `SecurityError` inside iframes — always fall back smoothly to `<input webkitdirectory />`.
    - Never use `window.alert()`, `window.confirm()`, or `window.open()`.
    - Always revoke audio `ObjectURL`s when switching tracks or resetting the library.

---

## 5. Standard Agent Workflow

1. **Understand before editing**: Inspect the target files and check `doc/spec.md` & `doc/rules/` for invariants touching your change.
2. **Keep changes surgical**: Prefer localized updates over broad refactors unless explicitly requested. Keep pure logic (parsing, detection, serialization) in `src/utils/`.
3. **Verify before finishing**:
   - Run `npm run lint` (`tsc --noEmit`) and confirm 0 errors.
   - Run `npm run build` and confirm clean production + PWA bundle output.
4. **Keep docs current**: When changing user-visible behavior, schemas, or resolving backlog items, update `CHANGELOG.md` and `doc/todo.md` (and `doc/requirements.md` / `doc/spec.md` when applicable).
