//! What draws a page is a process of the system's own, WebKit's on a Mac and WebView2's on Windows, and it can die while
//! the app goes on: when memory runs out, when a driver is replaced, or when somebody ends it. The strip would be left
//! empty then, or as a grey sheet over the lower part of the screen. So it is taken away and its page is loaded again,
//! and it comes back with the first word from that page. A page that dies again and again is given more and more time.

use crate::{hold, place, show, strip, Shared, STRIP_NAME};
use std::collections::HashMap;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

/// How long a page is left alone after it died, by how often it did so lately. Never less than a moment: when all of
/// WebView2 dies it says so more than once.
const WAITS: [Duration; 4] = [Duration::from_secs(1), Duration::from_secs(5), Duration::from_secs(60), Duration::from_secs(600)];
/// What is longer ago than this no longer counts. Several of the longest wait fit into it, or it would not last.
const LATELY: Duration = Duration::from_secs(3600);
/// A window that was closed is gone after a moment. It is not waited for longer than this.
const CLOSES: Duration = Duration::from_secs(5);

/// What happened to the page of one window.
#[derive(Default)]
struct Page {
    /// When it died lately.
    died: Vec<Instant>,
    /// It will be mended in a moment.
    waits: bool,
    /// The window is of no more use either.
    whole: bool,
}

/// What happened to the pages, by the names of their windows.
#[derive(Default)]
pub struct Falls(Mutex<HashMap<String, Page>>);

impl Falls {
    /// Notes that a page died. Returns how long to wait before it is mended, or nothing if that is about to happen.
    fn note(&self, name: &str, whole: bool, now: Instant) -> Option<Duration> {
        let mut pages = self.0.lock().unwrap();
        let page = pages.entry(name.to_string()).or_default();
        page.whole |= whole;
        if std::mem::replace(&mut page.waits, true) {
            return None;
        }
        page.died.retain(|at| now.saturating_duration_since(*at) < LATELY);
        page.died.push(now);
        Some(WAITS[page.died.len().min(WAITS.len()) - 1])
    }

    /// It is mended now. Returns whether that takes a new window.
    fn turn(&self, name: &str) -> bool {
        let mut pages = self.0.lock().unwrap();
        let page = pages.entry(name.to_string()).or_default();
        page.waits = false;
        std::mem::take(&mut page.whole)
    }
}

/// The page in the window of this name died. `whole` says that the window cannot show another one.
pub fn fell(app: &AppHandle, name: &str, whole: bool) {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    if name == STRIP_NAME {
        shared.fallen.store(true, Ordering::Relaxed);
    }
    let Some(wait) = shared.falls.note(name, whole, Instant::now()) else { return };
    if crate::logging() {
        println!("{{\"fell\":\"{name}\",\"whole\":{whole},\"wait\":{}}}", wait.as_secs());
    }
    let (app, name) = (app.clone(), name.to_string());
    // Not in the middle of what the system is just telling.
    thread::spawn(move || {
        if let (true, Some(window)) = (name == STRIP_NAME, app.get_webview_window(&name)) {
            shared.playing.store(false, Ordering::Relaxed);
            shared.carrying.store(false, Ordering::Relaxed);
            hold(&window, &shared, false); // nobody is there to say that the pointer left the cat
            show(&window, &shared, false);
        }
        thread::sleep(wait);
        // First of all, or the next time it dies would be taken for this one.
        let whole = shared.falls.turn(&name);
        // There may be no window: somebody closed it, or the last try to make one failed.
        let window = app.get_webview_window(&name);
        if let (false, Some(window)) = (whole, &window) {
            let _ = window.reload();
            return;
        }
        if let Some(window) = window {
            let _ = window.destroy();
        }
        if name != STRIP_NAME {
            return; // it is opened again from the menu
        }
        let since = Instant::now();
        while app.get_webview_window(&name).is_some() && since.elapsed() < CLOSES {
            thread::sleep(Duration::from_millis(20));
        }
        match strip(&app) {
            Ok(window) => {
                place(&window, &shared, None);
            }
            Err(_) => fell(&app, &name, true),
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_that_keeps_dying_is_given_time() {
        let (falls, start) = (Falls::default(), Instant::now());
        let mut now = start;
        let mut dies = |after: u64| {
            now += Duration::from_secs(after);
            let wait = falls.note("strip", false, now).unwrap();
            now += wait;
            assert!(!falls.turn("strip"));
            wait.as_secs()
        };
        assert_eq!([dies(0), dies(0), dies(0)], [1, 5, 60], "it dies as soon as it is there");
        let times = (0..200).map(|_| dies(0)).collect::<Vec<_>>();
        assert!(times.iter().all(|wait| *wait == 600), "and goes on like that all day");
        assert_eq!(dies(2400), 5, "it held for a while");
        assert_eq!(dies(3600), 1, "and then for longer");
    }

    #[test]
    fn what_is_said_twice_happened_once() {
        let (falls, now) = (Falls::default(), Instant::now());
        assert_eq!(falls.note("strip", false, now), Some(WAITS[0]));
        assert_eq!(falls.note("strip", true, now), None, "it is about to be mended");
        assert_eq!(falls.note("settings", false, now), Some(WAITS[0]), "another window has nothing to do with it");
        assert!(falls.turn("strip"), "the window went as well");
        assert!(!falls.turn("settings"));
        assert_eq!(falls.note("strip", false, now), Some(WAITS[1]));
        assert!(!falls.turn("strip"), "this time only the page did");
    }
}
