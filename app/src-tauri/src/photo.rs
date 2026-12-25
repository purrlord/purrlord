//! Keeps the photos of the cats that the page makes: as files in a folder of their own among the user's pictures, and the
//! last one on the clipboard, to be pasted where it is wanted. They stay on this computer.
//!
//! The page draws a photo itself, see `app/ui/photo.js`. Nothing looks at the screen for it.

use std::fs::{self, OpenOptions};
use std::io::{Error, ErrorKind, Result, Write};
use std::path::Path;
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, WebviewWindow};

/// The folder they are in, and what their names begin with.
const OURS: &str = "Purrlord";
/// No photo is as large as this, in bytes. One with a full room on it has a little over one megabyte.
const MOST: usize = 16 << 20;

/// The page has made a photo, and here it is as a PNG, with the time it was taken: `2026-12-26 09.30.00`. Returns whether it
/// is on the clipboard too.
#[tauri::command(async)]
pub fn photo(app: AppHandle, window: WebviewWindow, request: Request<'_>) -> std::result::Result<bool, String> {
    let InvokeBody::Raw(photo) = request.body() else { return Err("no picture".into()) };
    let taken = request.headers().get("taken").and_then(|taken| taken.to_str().ok()).unwrap_or_default();
    let pictures = app.path().picture_dir().map_err(|error| error.to_string())?;
    keep(&pictures.join(OURS), taken, photo).map_err(|error| error.to_string())?;
    Ok(copy(&window, photo))
}

/// Writes it into the folder under the time it was taken. What is there already is never written over.
fn keep(dir: &Path, taken: &str, photo: &[u8]) -> Result<()> {
    let time = taken.len() == 19 && taken.chars().all(|each| each.is_ascii_digit() || " -.".contains(each));
    if !time || !photo.starts_with(b"\x89PNG\r\n\x1a\n") || photo.len() > MOST {
        return Err(Error::from(ErrorKind::InvalidData));
    }
    fs::create_dir_all(dir)?;
    for nth in 1..100 {
        let name = if nth == 1 { format!("{OURS} {taken}.png") } else { format!("{OURS} {taken} {nth}.png") };
        let file = dir.join(name);
        match OpenOptions::new().write(true).create_new(true).open(&file) {
            Ok(mut open) => return open.write_all(photo).inspect_err(|_| drop(fs::remove_file(&file))), // no half of one
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error),
        }
    }
    Err(Error::from(ErrorKind::AlreadyExists))
}

/// Puts it on the clipboard. Returns whether it is there.
#[cfg(target_os = "macos")]
fn copy(window: &WebviewWindow, photo: &[u8]) -> bool {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypePNG};
    use objc2_foundation::NSData;
    let (tell, told) = std::sync::mpsc::channel();
    let photo = photo.to_vec();
    let asked = window.run_on_main_thread(move || {
        let board = NSPasteboard::generalPasteboard();
        board.clearContents();
        let _ = tell.send(board.setData_forType(Some(&NSData::with_bytes(&photo)), unsafe { NSPasteboardTypePNG }));
    });
    asked.is_ok() && told.recv_timeout(std::time::Duration::from_secs(5)).unwrap_or(false)
}

#[cfg(windows)]
fn copy(window: &WebviewWindow, photo: &[u8]) -> bool {
    window.hwnd().is_ok_and(|strip| crate::win::copy(strip.0, photo))
}

#[cfg(not(any(target_os = "macos", windows)))]
fn copy(_window: &WebviewWindow, _photo: &[u8]) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    const TAKEN: &str = "2026-12-26 09.30.00";
    const PNG: &[u8] = b"\x89PNG\r\n\x1a\nand so on";

    #[test]
    fn photos_are_kept_side_by_side() {
        let dir = std::env::temp_dir().join(format!("purrlord-photos-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        keep(&dir, TAKEN, PNG).unwrap();
        keep(&dir, TAKEN, &[PNG, b", another"].concat()).unwrap();
        assert_eq!(fs::read(dir.join("Purrlord 2026-12-26 09.30.00.png")).unwrap(), PNG);
        assert!(fs::read(dir.join("Purrlord 2026-12-26 09.30.00 2.png")).unwrap().ends_with(b"another"));
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn nothing_else_is_kept() {
        let dir = std::env::temp_dir().join(format!("purrlord-no-photos-{}", std::process::id()));
        for taken in ["", "../../Library/a.png", "2026-12-26 09:30:00", "2026-12-26/09.30.00"] {
            assert!(keep(&dir, taken, PNG).is_err(), "{taken}");
        }
        assert!(keep(&dir, TAKEN, b"<html>").is_err());
        assert!(keep(&dir, TAKEN, &[PNG, &vec![0; MOST]].concat()).is_err());
        assert!(!dir.exists());
    }
}
