//! The menu under the cat in the menu bar. It has what is wanted now and then; everything else is in the settings.

use crate::settings::Tags;
use crate::{news, words, Shared};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, MenuItemKind, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Manager, Wry};

/// What the name of a line begins with that brings a session to the front. The id of its cat comes after it.
pub const GO: &str = "go-";

/// One of the lines that come and go at the top of the menu: its name and what it says.
type Line = (String, String);

pub struct Items {
    pub menu: Menu<Wry>,
    /// The lines that are at the top now. Asked and changed on the main thread only.
    top: Mutex<Vec<(Line, MenuItemKind<Wry>)>>,
    /// They are to be others, but the menu was open.
    late: AtomicBool,
    toggle: MenuItem<Wry>,
    /// A photo of the cats. It can be asked for while they are on the screen.
    photo: MenuItem<Wry>,
    amounts: Submenu<Wry>,
    tags: Vec<CheckMenuItem<Wry>>,
    motion: CheckMenuItem<Wry>,
    furniture: Submenu<Wry>,
    /// One for each of `THINGS`.
    things: Vec<CheckMenuItem<Wry>>,
    languages: Submenu<Wry>,
    /// The system's, and then every language there is.
    tongues: Vec<CheckMenuItem<Wry>>,
    settings: MenuItem<Wry>,
    help: MenuItem<Wry>,
    quit: MenuItem<Wry>,
}

/// The names of the furniture, in the order it is everywhere.
pub const THINGS: [&str; 4] = ["wheel", "tower", "bowl", "basin"];

/// The languages by their short names and their own, after the system's, whose name is said in the language of now.
fn tongues() -> impl Iterator<Item = (&'static str, Option<&'static str>)> {
    std::iter::once((words::SYSTEM, None)).chain(words::all().map(|(lang, name)| (lang, Some(name))))
}

impl Items {
    /// The menu, without a word in it yet.
    pub fn new(app: &AppHandle) -> tauri::Result<Items> {
        let item = |id| MenuItem::with_id(app, id, "", id != "photo", None::<&str>);
        let ticked = |id: &str| CheckMenuItem::with_id(app, id, "", true, false, None::<&str>);
        let under = |items: &[CheckMenuItem<Wry>]| Submenu::with_items(app, "", true, &items.iter().map(|each| each as &dyn IsMenuItem<Wry>).collect::<Vec<_>>());
        let tags = Tags::ALL.into_iter().map(|each| ticked(each.item())).collect::<tauri::Result<Vec<_>>>()?;
        let things = THINGS.into_iter().map(ticked).collect::<tauri::Result<Vec<_>>>()?;
        let tongues = tongues().map(|(lang, _)| ticked(&format!("language-{lang}"))).collect::<tauri::Result<Vec<_>>>()?;
        let languages = under(&tongues)?;
        let (toggle, amounts, motion, furniture) = (item("toggle")?, under(&tags)?, ticked("motion")?, under(&things)?);
        let photo = item("photo")?;
        let (settings, help, quit) = (item("settings")?, item("help")?, item("quit")?);
        let menu = Menu::with_items(app, &[&toggle, &photo, &amounts, &motion, &furniture, &languages, &PredefinedMenuItem::separator(app)?, &settings, &help, &quit])?;
        Ok(Items { menu, top: Mutex::default(), late: AtomicBool::new(false), toggle, photo, amounts, tags, motion, furniture, things, languages, tongues, settings, help, quit })
    }

    /// Makes the rest of the menu say what is so, in the language of now. A click has already turned the tick of what it was on, so
    /// all of them are set every time.
    pub fn follow(&self, shared: &Shared) -> tauri::Result<()> {
        // Everything is read first: the menu is changed on the main thread, and that may be waiting for one of these.
        let words = shared.language();
        let (tags, things) = (*shared.tags.lock().unwrap(), shared.things());
        let tongue = shared.tongue.lock().unwrap().name();
        let calm = shared.calm().unwrap_or(false);
        self.toggle.set_text(words.say(if shared.hidden.load(Ordering::Relaxed) { "choices.show" } else { "choices.hide" }))?;
        self.photo.set_text(words.say("menu.photo"))?;
        self.amounts.set_text(words.say("choices.tags"))?;
        for (item, each) in self.tags.iter().zip(Tags::ALL) {
            item.set_text(words.say(&format!("choices.{}", each.item())))?;
            item.set_checked(each == tags)?;
        }
        self.motion.set_text(words.say("choices.calm"))?;
        self.motion.set_checked(calm)?;
        self.furniture.set_text(words.say("choices.things"))?;
        for ((item, name), up) in self.things.iter().zip(THINGS).zip(things) {
            item.set_text(words.say(&format!("choices.{name}")))?;
            item.set_checked(up)?;
        }
        self.languages.set_text(words.say("settings.language"))?;
        for (item, (lang, name)) in self.tongues.iter().zip(tongues()) {
            item.set_text(name.unwrap_or(words.say("settings.system")))?;
            item.set_checked(lang == tongue)?;
        }
        self.settings.set_text(words.say("tray.settings"))?;
        self.help.set_text(words.say("tray.help"))?;
        self.quit.set_text(words.say("tray.quit"))?;
        Ok(())
    }

    /// Puts the lines at the top that belong there now. While the menu is open nothing is changed: another session would
    /// come under the pointer just as it is clicked. `again` does it when the menu has been closed.
    fn lead(&self, app: &AppHandle, shared: &Shared) -> tauri::Result<()> {
        if open() {
            self.late.store(true, Ordering::Relaxed);
            return Ok(());
        }
        let words = shared.language();
        let tags = *shared.tags.lock().unwrap();
        let waiting = shared.waits.lock().unwrap().said(words, tags);
        let unread = shared.unread.load(Ordering::Relaxed);
        let newer = shared.newer.lock().unwrap().map(news::written);
        let lines = top(waiting, (unread > 0).then(|| words.count("tray.unread", unread)), newer.map(|newer| words.count("tray.newer", newer)));
        let mut is = self.top.lock().unwrap();
        let same = is.iter().map(|((name, _), _)| name).eq(lines.iter().map(|(name, _)| name));
        if same {
            for ((said, item), line) in is.iter_mut().zip(lines).filter(|((said, _), line)| said != line) {
                item.as_menuitem().map_or(Ok(()), |item| item.set_text(&line.1))?;
                *said = line;
            }
            return Ok(());
        }
        let mut before = std::mem::take(&mut *is);
        for _ in &before {
            self.menu.remove_at(0)?;
        }
        for line in lines {
            // A line that was there already keeps its item.
            let item = match (before.iter().position(|((name, _), _)| *name == line.0), line.0.as_str()) {
                (Some(at), _) => before.swap_remove(at).1,
                (None, BAR) => MenuItemKind::Predefined(PredefinedMenuItem::separator(app)?),
                (None, name) => MenuItemKind::MenuItem(MenuItem::with_id(app, name, "", name != UNREAD, None::<&str>)?),
            };
            item.as_menuitem().map_or(Ok(()), |item| item.set_text(&line.1))?;
            self.menu.insert(&item, is.len())?;
            is.push((line, item));
        }
        Ok(())
    }
}

/// The names of the lines that are no session: how many reports are too old for a cat, and what is drawn under them all.
const UNREAD: &str = "unread";
const BAR: &str = "bar";

/// The lines at the top, in their order: who waits, how many more reports nobody has opened, and under a bar that there is
/// a newer version.
fn top(waiting: Vec<Line>, unread: Option<String>, newer: Option<String>) -> Vec<Line> {
    let mut lines: Vec<Line> = waiting.into_iter().map(|(id, text)| (format!("{GO}{id}"), plain(&text))).collect();
    lines.extend(unread.map(|text| (UNREAD.into(), text)));
    if !lines.is_empty() {
        lines.push((BAR.into(), String::new()));
    }
    lines.extend(newer.map(|text| ("newer".into(), text)));
    lines
}

/// The name of a session as a menu shows it. There an & stands before the letter that chooses the item on the keyboard,
/// unless it is doubled, and on Windows a tab before the keys that do.
fn plain(text: &str) -> String {
    text.replace(char::is_control, " ").replace('&', "&&")
}

/// A menu is open. This is asked on the main thread, which goes round in another way until it is closed.
#[cfg(target_os = "macos")]
fn open() -> bool {
    let mode = objc2_foundation::NSRunLoop::currentRunLoop().currentMode();
    mode.is_some_and(|mode| *mode == *unsafe { objc2_app_kit::NSEventTrackingRunLoopMode })
}

#[cfg(windows)]
fn open() -> bool {
    crate::win::choosing()
}

#[cfg(not(any(target_os = "macos", windows)))]
fn open() -> bool {
    false
}

/// Who waits has changed, or what else is at the top of the menu.
pub fn lead(app: &AppHandle) {
    let its = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(items) = its.try_state::<Items>() {
            let _ = items.lead(&its, &its.state::<Arc<Shared>>());
        }
    });
}

/// The same, if that could not be shown because the menu was open.
pub fn again(app: &AppHandle) {
    if app.try_state::<Items>().is_some_and(|items| items.late.swap(false, Ordering::Relaxed)) {
        lead(app);
    }
}

/// Something changed that the menu shows.
pub fn follow(app: &AppHandle, shared: &Shared) {
    if let Some(items) = app.try_state::<Items>() {
        let _ = items.follow(shared);
        lead(app);
    }
}

/// The cats came on the screen or left it. Nobody waits here until the menu shows that: whoever asks may hold what the main
/// thread is waiting for.
pub fn poses(app: &AppHandle, on: bool) {
    let items = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(items) = items.try_state::<Items>() {
            let _ = items.photo.set_enabled(on);
        }
    });
}

/// What stands beside the cat in the menu bar.
fn beside(asking: usize, newer: bool) -> Option<String> {
    match asking {
        0 => newer.then(|| "•".to_string()),
        n => Some(n.to_string()),
    }
}

/// Puts there how many sessions wait for an answer. While none does, a dot says that there is something new in the menu:
/// a newer version. The words that come up over the cat say which.
pub fn sign(app: &AppHandle, shared: &Shared) {
    let Some(tray) = app.tray_by_id("purrlord") else { return };
    let newer = shared.newer.lock().unwrap().map(news::written);
    let _ = tray.set_title(beside(shared.asking.load(Ordering::Relaxed), newer.is_some()));
    // The words over the one in the taskbar are up to `win`.
    #[cfg(not(windows))]
    let _ = tray.set_tooltip(Some(newer.map_or_else(|| "Purrlord".to_string(), |newer| shared.language().count("tray.newer", newer))));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_answer_comes_before_a_newer_version() {
        assert_eq!((beside(0, false), beside(0, true)), (None, Some("•".into())));
        assert_eq!((beside(2, false), beside(2, true)), (Some("2".into()), Some("2".into())));
    }

    #[test]
    fn who_waits_is_at_the_top_and_a_bar_under_them() {
        let line = |name: &str, text: &str| (name.to_string(), text.to_string());
        let waiting = vec![line("claude:1", "R&D\tplan · Needs your reply · 2m"), line("codex:2", "Tests · Reported · just now")];
        let both = top(waiting.clone(), Some("older: 3".into()), Some("Get version 9.9.9…".into()));
        assert_eq!(both, [line("go-claude:1", "R&&D plan · Needs your reply · 2m"), line("go-codex:2", "Tests · Reported · just now"), line("unread", "older: 3"), line("bar", ""), line("newer", "Get version 9.9.9…")]);
        assert_eq!(both[0].0.strip_prefix(GO), Some("claude:1"), "a click finds the session by it");
        assert_eq!(top(waiting, None, None).last(), Some(&line("bar", "")));
        assert_eq!(top(Vec::new(), None, Some("new".into())), [line("newer", "new")], "nobody waits, and there is nothing to draw a bar under");
        assert!(top(Vec::new(), None, None).is_empty());
    }

    /// Whoever changes the menu from another thread waits for the main one, and that may be waiting for the same lock: then all
    /// of the app would stand still for good.
    #[test]
    fn nothing_is_locked_while_the_menu_is_changed() {
        let own = include_str!("tray.rs").split("#[cfg(test)]").next().unwrap();
        let both = |line: &&str| line.contains(".lock()") && ["set_text(", "set_checked(", "set_enabled(", "insert(", "remove_at("].iter().any(|change| line.contains(change));
        assert_eq!(own.lines().filter(both).collect::<Vec<_>>(), [""; 0]);
    }
}
