use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use walkdir::WalkDir;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeAudioEntry {
    pub relative_path: String,
    pub absolute_path: String,
    pub file_name: String,
    pub size: u64,
    pub is_lyric: bool,
}

const AUDIO_EXTS: &[&str] = &["mp3", "flac", "wav", "m4a", "aac", "ogg", "opus", "webm"];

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

/// Opens or closes the native transparent, frameless, always-on-top macOS desktop lyrics window.
/// Places it horizontally centered just above the macOS Dock at the bottom of the active display.
/// Returns `true` if the window is now open, `false` if it was closed.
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

/// Explicitly closes the native desktop lyrics window if it is currently open.
#[tauri::command]
fn close_desktop_lyrics(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("desktop-lyrics") {
        win.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Enables or disables mouse click-through on the native desktop lyrics overlay.
#[tauri::command]
fn set_lyrics_click_through(app: AppHandle, enabled: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("desktop-lyrics") {
        win.set_ignore_cursor_events(enabled)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Recursively scans a local directory without browser sandbox prompts (for macOS native mode).
#[tauri::command]
fn scan_local_directory(root_path: String) -> Result<Vec<NativeAudioEntry>, String> {
    let root = Path::new(&root_path);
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
        if let Some(is_lyric) = is_supported_file(path) {
            let rel = path
                .strip_prefix(root)
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            let file_name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            entries.push(NativeAudioEntry {
                relative_path: rel,
                absolute_path: path.to_string_lossy().to_string(),
                file_name,
                size,
                is_lyric,
            });
        }
    }

    Ok(entries)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            toggle_desktop_lyrics,
            close_desktop_lyrics,
            set_lyrics_click_through,
            scan_local_directory
        ])
        .run(tauri::generate_context!())
        .expect("error while running HexRiff Tauri application");
}
