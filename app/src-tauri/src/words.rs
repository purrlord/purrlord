//! What the app says, in every language it speaks: the menu bar's menu, the windows, the tags over the cats and the names of
//! what their menus offer. Nothing that is read on the screen is written anywhere but in `app/ui/words`,
//! except what macOS says when it asks whether the app may use Terminal: that is in `Info.plist`, in English.
//!
//! To add a language:
//! 1. Copy `app/ui/words/en.json` to a file named after yours, by the short name the system has for it (`fr.json`,
//!    `pt.json`), and translate what is on the right.
//! 2. Add a line for it to `LANGUAGES`.
//!
//! What has to be said in other words on Windows is there twice, the second time under a name that ends in `-windows`.
//!
//! That is all: it is in the settings and in the introduction then, and whoever has the system in it gets it at once.
//! The tests fail when a word is missing or left over.

use serde::Serialize;
use serde_json::Value;
use std::path::Path;
use std::sync::LazyLock;

const LANGUAGES: [(&str, &str); 4] = [
    ("ko", include_str!("../../ui/words/ko.json")),
    ("en", include_str!("../../ui/words/en.json")),
    ("ja", include_str!("../../ui/words/ja.json")),
    ("zh-Hans", include_str!("../../ui/words/zh-Hans.json")),
];
/// What it speaks when the system has none of them.
const OTHERWISE: &str = "en";
/// Not a language: whichever the system has.
pub const SYSTEM: &str = "system";

/// One language: what the system calls it, and all of its words by where they are used.
#[derive(Serialize, Debug)]
pub struct Language {
    pub lang: &'static str,
    pub words: Value,
}

static ALL: LazyLock<Vec<Language>> = LazyLock::new(|| {
    let read = |words| fit(serde_json::from_str(words).expect("the words of a language are JSON"), cfg!(windows));
    LANGUAGES.iter().map(|(lang, words)| Language { lang, words: read(words) }).collect()
});

/// The words for this system: on Windows `number-windows` is what `number` says, and elsewhere it is not there.
fn fit(words: Value, windows: bool) -> Value {
    let Value::Object(mut all) = words else { return words };
    for name in all.keys().filter_map(|name| name.strip_suffix("-windows")).map(String::from).collect::<Vec<_>>() {
        if let (Some(theirs), true) = (all.remove(&format!("{name}-windows")), windows) {
            all.insert(name, theirs);
        }
    }
    Value::Object(all.into_iter().map(|(name, words)| (name, fit(words, windows))).collect())
}

impl Language {
    /// The word at a place like `tray.quit`.
    pub fn say(&self, at: &str) -> &str {
        at.split('.').try_fold(&self.words, |words, key| words.get(key)).and_then(Value::as_str).unwrap_or_default()
    }

    /// The same, with a number in it.
    pub fn count(&self, at: &str, n: impl std::fmt::Display) -> String {
        self.say(at).replace("{n}", &n.to_string())
    }
}

/// Every language there is, by its short name and by its own.
pub fn all() -> impl Iterator<Item = (&'static str, &'static str)> {
    ALL.iter().map(|each| (each.lang, each.say("language")))
}

/// Which language was chosen, or none: then it is the system's.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Tongue(Option<&'static str>);

impl Tongue {
    /// What the windows and the file call it.
    pub fn name(self) -> &'static str {
        self.0.unwrap_or(SYSTEM)
    }

    /// The words to use.
    pub fn speaks(self) -> &'static Language {
        static HEARD: LazyLock<&str> = LazyLock::new(|| fitting(&preferred()));
        let lang = self.0.unwrap_or(*HEARD);
        ALL.iter().find(|each| each.lang == lang).unwrap_or(&ALL[0])
    }

    /// The one of this name, or none that is known.
    fn named(name: &str) -> Option<Tongue> {
        if name == SYSTEM {
            return Some(Tongue(None));
        }
        LANGUAGES.iter().find(|(lang, _)| *lang == name).map(|(lang, _)| Tongue(Some(lang)))
    }

    /// The one that a choice of this name stands for: `language-ja`.
    pub fn asked(item: &str) -> Option<Tongue> {
        Tongue::named(item.strip_prefix("language-")?)
    }

    /// The one that was kept in this file, or the system's.
    pub fn kept(file: &Path) -> Tongue {
        Tongue::named(std::fs::read_to_string(file).unwrap_or_default().trim()).unwrap_or_default()
    }

    pub fn keep(self, file: &Path) {
        let _ = file.parent().map(std::fs::create_dir_all);
        let _ = std::fs::write(file, self.name());
    }
}

/// The first of these that it speaks. They are as the system writes them: `ko-KR`, `zh-Hans-CN`, `ja_JP.UTF-8`.
fn fitting(preferred: &[String]) -> &'static str {
    let ours = |theirs: &str| {
        let theirs = theirs.split('.').next().unwrap_or("").replace('_', "-");
        // Chinese is written in two ways, and where only the place is said, that says which.
        let theirs = match theirs.split_once('-') {
            _ if theirs == "zh" => "zh-Hans".into(),
            Some(("zh", place)) if !place.starts_with("Han") => format!("zh-{}", if ["TW", "HK", "MO"].contains(&place) { "Hant" } else { "Hans" }),
            _ => theirs,
        };
        LANGUAGES.iter().map(|(lang, _)| *lang).find(|lang| theirs.strip_prefix(lang).is_some_and(|rest| rest.is_empty() || rest.starts_with('-')))
    };
    preferred.iter().find_map(|theirs| ours(theirs)).unwrap_or(OTHERWISE)
}

/// The languages whoever uses this computer reads, the one they like best first.
#[cfg(target_os = "macos")]
fn preferred() -> Vec<String> {
    objc2_foundation::NSLocale::preferredLanguages().iter().map(|each| each.to_string()).collect()
}

/// The languages Windows itself is shown in. How dates and numbers are written is chosen apart from that.
#[cfg(windows)]
fn preferred() -> Vec<String> {
    use windows_sys::Win32::Globalization::{GetUserPreferredUILanguages, MUI_LANGUAGE_NAME};
    let (mut many, mut long) = (0, 0);
    unsafe { GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut many, std::ptr::null_mut(), &mut long) };
    let mut names = vec![0u16; long as usize];
    let known = unsafe { GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut many, names.as_mut_ptr(), &mut long) } != 0;
    names.split(|unit| *unit == 0).filter(|name| known && !name.is_empty()).map(String::from_utf16_lossy).collect()
}

#[cfg(not(any(target_os = "macos", windows)))]
fn preferred() -> Vec<String> {
    ["LANGUAGE", "LC_ALL", "LC_MESSAGES", "LANG"].iter().filter_map(|name| std::env::var(name).ok()).flat_map(|said| said.split(':').map(String::from).collect::<Vec<_>>()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Every place a word is at, and what is there.
    fn places(words: &Value, at: &str) -> Vec<(String, String)> {
        match words {
            Value::Object(all) => all.iter().flat_map(|(key, value)| places(value, &if at.is_empty() { key.clone() } else { format!("{at}.{key}") })).collect(),
            other => vec![(at.to_string(), other.as_str().unwrap_or_else(|| panic!("{at} is no text")).to_string())],
        }
    }

    #[test]
    fn every_language_has_the_same_words() {
        let all: Vec<(&str, Vec<(String, String)>)> = ALL.iter().map(|each| (each.lang, places(&each.words, ""))).collect();
        let keys = |of: &[(String, String)]| of.iter().map(|(at, _)| at.clone()).collect::<std::collections::BTreeSet<_>>();
        for (lang, words) in &all {
            for (other, theirs) in &all {
                let missing: Vec<_> = keys(theirs).difference(&keys(words)).cloned().collect();
                assert!(missing.is_empty(), "{lang}.json lacks what {other}.json has: {missing:?}");
            }
            for ((at, said), (_, first)) in words.iter().zip(&all[0].1) {
                assert!(!said.trim().is_empty(), "{lang}: {at} says nothing");
                assert_eq!(said.matches("{n}").count(), first.matches("{n}").count(), "{lang}: the number in {at}");
            }
        }
        let files = std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../ui/words")).unwrap().count();
        assert_eq!(files, LANGUAGES.len(), "every file in app/ui/words has its line in LANGUAGES");
    }

    #[test]
    fn windows_has_words_of_its_own() {
        let words = serde_json::json!({ "name": "Purrlord", "help": { "number": "in the menu bar", "number-windows": "in the taskbar", "rest": "It rests" } });
        assert_eq!(fit(words.clone(), true), serde_json::json!({ "name": "Purrlord", "help": { "number": "in the taskbar", "rest": "It rests" } }));
        assert_eq!(fit(words, false), serde_json::json!({ "name": "Purrlord", "help": { "number": "in the menu bar", "rest": "It rests" } }));
    }

    #[test]
    fn what_is_asked_for_is_there() {
        let source = [include_str!("main.rs"), include_str!("settings.rs"), include_str!("tray.rs")].concat();
        let asked: Vec<&str> = ["say(\"", "count(\""].iter().flat_map(|call| source.split(call).skip(1)).filter_map(|rest| rest.split('"').next()).collect();
        assert!(asked.contains(&"tray.quit") && asked.contains(&"tray.unread") && asked.contains(&"tray.newer"), "{asked:?}");
        for at in asked {
            assert!(!ALL[0].say(at).is_empty(), "nothing is written for {at}");
        }
        assert_eq!(ALL[0].say("tray.nothing"), "");
        assert_eq!(ALL[1].count("tray.unread", 3), "Reports unread for over an hour: 3");
    }

    #[test]
    fn it_speaks_as_the_system_does() {
        let of = |list: &[&str]| fitting(&list.iter().map(|each| each.to_string()).collect::<Vec<_>>());
        for (theirs, ours) in [("ko-KR", "ko"), ("ko", "ko"), ("en-GB", "en"), ("ja-JP", "ja"), ("ja_JP.UTF-8", "ja"), ("zh-Hans-CN", "zh-Hans"), ("zh-CN", "zh-Hans"), ("zh_SG", "zh-Hans"), ("zh", "zh-Hans")] {
            assert_eq!(of(&[theirs]), ours, "{theirs}");
        }
        for other in ["fr-FR", "de", "zh-Hant-TW", "zh-TW", "zh-HK", "kok-IN", "C", ""] {
            assert_eq!(of(&[other]), "en", "{other}");
        }
        assert_eq!(of(&["fr-FR", "ja-JP", "en-US"]), "ja", "the first it knows of those that are read here");
        assert_eq!(of(&[]), "en");
        assert!(LANGUAGES.iter().any(|(lang, _)| *lang == Tongue::default().speaks().lang));
    }

    #[test]
    #[cfg(any(target_os = "macos", windows))]
    fn the_system_says_which_languages_are_read_here() {
        let names = preferred();
        assert!(!names.is_empty() && names.iter().all(|name| name.split('-').next().is_some_and(|lang| (2..=3).contains(&lang.len()) && lang.bytes().all(|b| b.is_ascii_lowercase()))), "{names:?}");
    }

    #[test]
    fn it_speaks_the_same_after_a_restart() {
        let dir = std::env::temp_dir().join(format!("purrlord-language-{}", std::process::id()));
        let file = dir.join("not/there/yet/language");
        assert_eq!(Tongue::kept(&file), Tongue::default(), "at first");
        for (lang, _) in LANGUAGES {
            let each = Tongue::asked(&format!("language-{lang}")).unwrap();
            assert_eq!((each.name(), each.speaks().lang), (lang, lang));
            each.keep(&file);
            assert_eq!(Tongue::kept(&file), each);
        }
        Tongue::asked("language-system").unwrap().keep(&file);
        assert_eq!(Tongue::kept(&file), Tongue(None), "back to the system's");
        std::fs::write(&file, "ja\n").unwrap();
        assert_eq!(Tongue::kept(&file).name(), "ja", "written by hand");
        std::fs::write(&file, "tlh").unwrap();
        assert_eq!(Tongue::kept(&file), Tongue(None), "one it does not speak");
        std::fs::remove_dir_all(dir).unwrap();
        assert_eq!((Tongue::asked("language-tlh"), Tongue::asked("tags-full"), Tongue::asked("ko")), (None, None, None));
    }
}
