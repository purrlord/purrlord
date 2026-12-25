//! The menu under the cat in the menu bar. It has what is wanted now and then; everything else is in the settings.

use crate::settings::Tags;
use crate::{news, words, Shared};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Manager, Wry};

pub struct Items {
    pub menu: Menu<Wry>,
    /// That there is a newer version, on top while there is one.
    newer: MenuItem<Wry>,
    offered: AtomicBool,
    /// How many reports nobody has opened. It is there while there are some.
    unread: MenuItem<Wry>,
    counted: AtomicBool,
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
        let item = |id| MenuItem::with_id(app, id, "", !["unread", "photo"].contains(&id), None::<&str>);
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
        Ok(Items { menu, newer: item("newer")?, offered: AtomicBool::new(false), unread: item("unread")?, counted: AtomicBool::new(false), toggle, photo, amounts, tags, motion, furniture, things, languages, tongues, settings, help, quit })
    }

    /// Makes the menu say what is so, in the language of now. A click has already turned the tick of what it was on, so
    /// all of them are set every time.
    pub fn follow(&self, shared: &Shared) -> tauri::Result<()> {
        // Everything is read first: the menu is changed on the main thread, and that may be waiting for one of these.
        let words = shared.language();
        let (tags, things) = (*shared.tags.lock().unwrap(), shared.things());
        let tongue = shared.tongue.lock().unwrap().name();
        let unread = shared.unread.load(Ordering::Relaxed);
        let newer = shared.newer.lock().unwrap().map(news::written);
        self.toggle.set_text(words.say(if shared.hidden.load(Ordering::Relaxed) { "choices.show" } else { "choices.hide" }))?;
        self.photo.set_text(words.say("menu.photo"))?;
        self.amounts.set_text(words.say("choices.tags"))?;
        for (item, each) in self.tags.iter().zip(Tags::ALL) {
            item.set_text(words.say(&format!("choices.{}", each.item())))?;
            item.set_checked(each == tags)?;
        }
        self.motion.set_text(words.say("choices.calm"))?;
        self.motion.set_checked(shared.calmed.load(Ordering::Relaxed))?;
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
        if let Some(newer) = &newer {
            self.newer.set_text(words.count("tray.newer", newer))?;
        }
        if self.offered.swap(newer.is_some(), Ordering::Relaxed) != newer.is_some() {
            if newer.is_some() {
                self.menu.insert(&self.newer, 0)?;
            } else {
                self.menu.remove(&self.newer)?;
            }
        }
        self.unread.set_text(words.count("tray.unread", unread))?;
        if self.counted.swap(unread > 0, Ordering::Relaxed) != (unread > 0) {
            if unread > 0 {
                self.menu.insert(&self.unread, usize::from(newer.is_some()))?;
            } else {
                self.menu.remove(&self.unread)?;
            }
        }
        Ok(())
    }
}

/// Something changed that the menu shows.
pub fn follow(app: &AppHandle, shared: &Shared) {
    if let Some(items) = app.try_state::<Items>() {
        let _ = items.follow(shared);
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
}
