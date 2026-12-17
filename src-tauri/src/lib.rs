use serde::Serialize;
use std::path::Path;
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager};
#[cfg(desktop)]
use tauri::{WebviewUrl, WebviewWindowBuilder};
use walkdir::WalkDir;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeAudioEntry {
    pub relative_path: String,
    pub absolute_path: String,
    pub file_name: String,
    pub size: u64,
    pub last_modified: u64,
    pub is_lyric: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeFolderScanResult {
    pub root_name: String,
    pub root_path: String,
    pub entries: Vec<NativeAudioEntry>,
}

const AUDIO_EXTS: &[&str] = &[
    "mp3", "flac", "wav", "m4a", "aac", "ogg", "opus", "webm", "alac", "caf",
];

fn is_supported_file(path: &Path) -> Option<bool> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if ext == "lrc" {
        return Some(true);
    }
    if AUDIO_EXTS.contains(&ext.as_str()) {
        return Some(false);
    }
    None
}

fn scan_directory_entries(root: &Path) -> Result<Vec<NativeAudioEntry>, String> {
    if !root.exists() || !root.is_dir() {
        return Err("指定的本地目录不存在或无法访问".to_string());
    }

    let mut entries = Vec::new();
    for entry in WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_map(Result::ok)
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let file_name = match path.file_name().and_then(|n| n.to_str()) {
            Some(name) if !name.starts_with('.') => name.to_string(),
            _ => continue,
        };

        if let Some(is_lyric) = is_supported_file(path) {
            let rel = path
                .strip_prefix(root)
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            if rel.split('/').any(|seg| seg.starts_with('.')) {
                continue;
            }
            let meta = entry.metadata().ok();
            let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let last_modified = meta
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            entries.push(NativeAudioEntry {
                relative_path: rel,
                absolute_path: path.to_string_lossy().to_string(),
                file_name,
                size,
                last_modified,
                is_lyric,
            });
        }
    }

    Ok(entries)
}

/// Returns the current native OS identifier ("macos", "ios", "windows", "linux", "android").
#[tauri::command]
fn get_runtime_platform() -> String {
    std::env::consts::OS.to_string()
}

/// Opens or closes the native transparent, frameless, always-on-top macOS desktop lyrics window.
/// Places it horizontally centered just above the macOS Dock at the bottom of the active display.
/// Returns `true` if the window is now open, `false` if it was closed.
#[cfg(desktop)]
#[tauri::command]
fn toggle_desktop_lyrics(app: AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window("desktop-lyrics") {
        win.close().map_err(|e| e.to_string())?;
        return Ok(false);
    }

    let win_w = 780.0_f64;
    let win_h = 124.0_f64;

    // Position horizontally centered right above the macOS Dock
    let monitor = app
        .get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());

    let url = WebviewUrl::App("index.html#/desktop-lyrics".into());
    let mut builder = WebviewWindowBuilder::new(&app, "desktop-lyrics", url)
        .title("HexRiff 桌面歌词")
        .inner_size(win_w, win_h)
        .min_inner_size(360.0, 92.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .shadow(false)
        .skip_taskbar(true)
        .resizable(true);

    if let Some(mon) = monitor {
        let scale = mon.scale_factor();
        let mon_x = mon.position().x as f64 / scale;
        let mon_y = mon.position().y as f64 / scale;
        let mon_w = mon.size().width as f64 / scale;
        let mon_h = mon.size().height as f64 / scale;
        let x = mon_x + ((mon_w - win_w) / 2.0).max(16.0);
        let y = mon_y + (mon_h - win_h - 92.0).max(40.0);
        builder = builder.position(x, y);
    }

    builder.build().map_err(|e| e.to_string())?;

    Ok(true)
}

#[cfg(not(desktop))]
#[tauri::command]
fn toggle_desktop_lyrics() -> Result<bool, String> {
    Ok(false)
}

/// Explicitly closes the native desktop lyrics window if it is currently open.
#[cfg(desktop)]
#[tauri::command]
fn close_desktop_lyrics(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("desktop-lyrics") {
        win.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
fn close_desktop_lyrics() -> Result<(), String> {
    Ok(())
}

/// Enables or disables mouse click-through on the native desktop lyrics overlay.
#[cfg(desktop)]
#[tauri::command]
fn set_lyrics_click_through(app: AppHandle, enabled: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("desktop-lyrics") {
        win.set_ignore_cursor_events(enabled)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
fn set_lyrics_click_through(_enabled: bool) -> Result<(), String> {
    Ok(())
}

/// Recursively scans a local directory without browser sandbox prompts.
#[tauri::command]
fn scan_local_directory(root_path: String) -> Result<Vec<NativeAudioEntry>, String> {
    scan_directory_entries(Path::new(&root_path))
}

/// Scans the iOS App's public Documents directory (visible in iPhone Files App -> On My iPhone -> HexRiff).
/// Automatically creates the folder if missing so it appears in the iOS Files app right away.
#[tauri::command]
fn scan_ios_documents_library(app: AppHandle) -> Result<NativeFolderScanResult, String> {
    let doc_dir = app
        .path()
        .document_dir()
        .map_err(|e| format!("无法获取本机音乐文档目录: {e}"))?;
    if !doc_dir.exists() {
        std::fs::create_dir_all(&doc_dir)
            .map_err(|e| format!("无法初始化本机音乐文档目录: {e}"))?;
    }
    let entries = scan_directory_entries(&doc_dir)?;
    Ok(NativeFolderScanResult {
        root_name: "本机 HexRiff 目录".to_string(),
        root_path: doc_dir.to_string_lossy().to_string(),
        entries,
    })
}

/// Reads raw bytes of a local .lrc lyric file so the frontend can auto-decode UTF-8 / GB18030.
#[tauri::command]
fn read_local_lyric_bytes(absolute_path: String) -> Result<Vec<u8>, String> {
    let path = Path::new(&absolute_path);
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if ext != "lrc" && ext != "txt" {
        return Err("仅支持读取 .lrc 或 .txt 歌词文件".to_string());
    }
    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > 4 * 1024 * 1024 {
        return Err("歌词文件体积超出限制".to_string());
    }
    std::fs::read(path).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_runtime_platform,
            toggle_desktop_lyrics,
            close_desktop_lyrics,
            set_lyrics_click_through,
            scan_local_directory,
            scan_ios_documents_library,
            read_local_lyric_bytes
        ])
        .run(tauri::generate_context!())
        .expect("error while running HexRiff Tauri application");
}
