//! Whether there is a newer version. Nobody is asked before that is turned on, in the settings or in the introduction.
//! From then on GitHub is asked when the app starts and once a day which release is the newest one, and all that goes out
//! is the address below: nothing about the sessions, the cats or this computer. The system's own `curl` asks, so the app
//! has no code of its own that talks to a network. Nothing is downloaded: the menu and the settings say that there is a
//! newer version, and what they open is the page it is on.

use crate::{settings, tray, Shared};
use std::process::{Command, Stdio};
use std::sync::atomic::Ordering;
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::Arc;
use std::time::{Duration, SystemTime};
use tauri::AppHandle;

/// Leads to the newest release. Where it leads says which one that is.
const NEWEST: &str = "https://github.com/purrlord/purrlord/releases/latest";
const RELEASE: &str = "https://github.com/purrlord/purrlord/releases/tag/";
const DAY: Duration = Duration::from_secs(24 * 60 * 60);
/// How soon it is asked again when there was no answer, and how often it is looked whether a day has gone by: a computer
/// that sleeps does not count the hours.
const HOUR: Duration = Duration::from_secs(60 * 60);

pub type Version = [u32; 3];

/// `v1.0.2` or `1.0.2`. Anything else is no version of this app.
fn version(name: &str) -> Option<Version> {
    let mut parts = name.strip_prefix('v').unwrap_or(name).split('.').map(|part| part.bytes().all(|b| b.is_ascii_digit()).then(|| part.parse().ok()).flatten());
    let found = [parts.next()??, parts.next()??, parts.next()??];
    parts.next().is_none().then_some(found)
}

/// How it is written where somebody reads it.
pub fn written([large, middle, small]: Version) -> String {
    format!("{large}.{middle}.{small}")
}

/// The release that this answer leads to.
fn leads(answer: &str) -> Option<Version> {
    let (_, place) = answer.lines().filter_map(|line| line.split_once(':')).find(|(name, _)| name.trim().eq_ignore_ascii_case("location"))?;
    version(place.trim().strip_prefix(RELEASE)?)
}

/// Only what is newer than this one is worth a word.
fn newer(found: Version) -> Option<Version> {
    version(env!("CARGO_PKG_VERSION")).filter(|own| found > *own).map(|_| found)
}

/// Asks GitHub. `--disable` comes first: what is in somebody's `.curlrc` is not meant for this.
fn ask() -> Option<Version> {
    #[cfg(windows)]
    let mut curl = Command::new(std::path::Path::new(&std::env::var_os("SystemRoot")?).join(r"System32\curl.exe"));
    #[cfg(not(windows))]
    let mut curl = Command::new("/usr/bin/curl");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        curl.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let told = curl.args(["--disable", "--silent", "--head", "--proto", "=https", "--max-time", "20", "--user-agent", "Purrlord", NEWEST]).stdin(Stdio::null()).stderr(Stdio::null()).output().ok()?;
    leads(&String::from_utf8_lossy(&told.stdout))
}

/// Opens the page of the newest release in the browser.
pub fn open() {
    std::thread::spawn(|| {
        #[cfg(windows)]
        let _ = crate::go::browse(NEWEST);
        #[cfg(target_os = "macos")]
        let _ = Command::new("/usr/bin/open").arg(NEWEST).status();
        #[cfg(not(any(target_os = "macos", windows)))]
        let _ = Command::new("xdg-open").arg(NEWEST).status();
    });
}

/// Asks for as long as the app runs, whenever that is turned on. `woken` hears that it was, just now.
pub fn watch(app: AppHandle, shared: Arc<Shared>, woken: Receiver<()>) {
    let mut asked: Option<SystemTime> = None;
    loop {
        let wanted = shared.news.load(Ordering::Relaxed);
        if !wanted {
            asked = None;
        } else if asked.is_none_or(|at| at.elapsed().map_or(true, |since| since >= DAY)) {
            if let Some(found) = ask() {
                asked = Some(SystemTime::now());
                // It may have been turned off in the meantime.
                if shared.news.load(Ordering::Relaxed) {
                    *shared.newer.lock().unwrap() = newer(found);
                    tray::follow(&app, &shared);
                    tray::sign(&app, &shared);
                    settings::tell(&app, &shared);
                }
            }
        }
        let heard = if wanted { woken.recv_timeout(HOUR) } else { woken.recv().map_err(|_| RecvTimeoutError::Disconnected) };
        if heard == Err(RecvTimeoutError::Disconnected) {
            return;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_is_three_numbers() {
        assert_eq!((version("v1.0.2"), version("10.20.30")), (Some([1, 0, 2]), Some([10, 20, 30])));
        for other in ["", "v", "v1", "1.0", "1.0.2.3", "1.0.2-beta", "1.0.+2", "1..2", "vv1.0.2", "1.0.99999999999", "v1.0.2/../../evil"] {
            assert_eq!(version(other), None, "{other}");
        }
        assert_eq!(written([1, 0, 2]), "1.0.2");
        assert!(version(env!("CARGO_PKG_VERSION")).is_some(), "this one has such a name too");
    }

    #[test]
    fn the_answer_says_which_release_is_the_newest() {
        let answer = |place: &str| format!("HTTP/2 302 \r\nserver: github.com\r\nlocation: {place}\r\ncontent-length: 0\r\n\r\n");
        assert_eq!(leads(&answer("https://github.com/purrlord/purrlord/releases/tag/v1.0.2")), Some([1, 0, 2]));
        assert_eq!(leads(&answer("https://github.com/purrlord/purrlord/releases/tag/v1.0.2").replace("location", "Location")), Some([1, 0, 2]));
        for other in ["https://github.com/purrlord/purrlord/releases", "https://example.com/purrlord/purrlord/releases/tag/v9.9.9", "https://github.com/login"] {
            assert_eq!(leads(&answer(other)), None, "{other}");
        }
        assert_eq!((leads(""), leads("HTTP/2 404 \r\n\r\n")), (None, None), "no answer, or no release");
    }

    #[test]
    fn only_a_newer_one_is_told() {
        let own @ [large, middle, small] = version(env!("CARGO_PKG_VERSION")).unwrap();
        assert_eq!(newer(own), None, "the one that runs");
        assert_eq!(newer([0, 99, 99]), None, "an older one");
        for found in [[large, middle, small + 1], [large, middle + 1, 0], [large + 1, 0, 0]] {
            assert_eq!(newer(found), Some(found));
        }
        assert!([1, 0, 10] > [1, 0, 9] && [1, 10, 0] > [1, 9, 9], "as numbers, not as letters");
    }
}
