//! The app's own windows: the settings, the help, and the introduction that opens by itself the first time. They have no
//! say of their own: a switch in them does what the menu item does, or would do, and they are told what is so whenever
//! that changes.

use crate::words::{self, Language, Tongue};
use crate::{login, news, profiles, screens, Shared};
use purrlord_watch::Tool;
use serde::Serialize;
use std::path::Path;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

/// The windows there are: what each is called, where its title is among the words, and how wide and tall it opens, with
/// the 32 points of its title bar. Its page is the file of the same name.
const WINDOWS: [(&str, &str, [f64; 2]); 4] = [("settings", "settings.title", [480.0, 1240.0]), (profiles::NAME, "profiles.title", [560.0, 752.0]), ("help", "help.title", [600.0, 712.0]), ("first", "name", [480.0, 652.0])];
/// What the windows may ask for, by the names of the menu items; the languages come on top, the keys that somebody
/// pressed, and the screens. Quitting is left to the menu.
const CHOICES: [&str; 44] = ["settings", "help", "first", profiles::NAME, "toggle", "tags-full", "tags-brief", "tags-mine", "tags-none", "motion", "wheel", "tower", "tower-new", "tower-old", "wheel-new", "wheel-ears", "wheel-rope", "wheel-old", "bowl", "basin", "seats", "spread-left", "spread-center", "spread-right", "spread-wide", "size-small", "size-medium", "size-large", "tool-claude", "tool-codex", "tool-opencode", "tool-gemini", "wsl", "house-none", "house-1", "house-2", "house-3", "login", "news", "newer", "keys-wait", "keys-back", "keys-off", "screen-main"];

/// What the wheel can look like, by the names the page has for that: `GUISES` in sight.js.
pub const RINGS: [&str; 4] = ["new", "ears", "rope", "old"];

/// How much the tags over the cats say. What each leaves of a tag is worked out by the page: `amount` in cats.js.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Tags {
    Full,
    #[default]
    Brief,
    Mine,
    None,
}

impl Tags {
    pub const ALL: [Tags; 4] = [Tags::Full, Tags::Brief, Tags::Mine, Tags::None];

    /// What the page and the file call it.
    pub fn name(self) -> &'static str {
        self.item().trim_start_matches("tags-")
    }

    /// The name of its menu item.
    pub fn item(self) -> &'static str {
        match self {
            Tags::Full => "tags-full",
            Tags::Brief => "tags-brief",
            Tags::Mine => "tags-mine",
            Tags::None => "tags-none",
        }
    }

    /// The one that a menu item of this name stands for.
    pub fn asked(item: &str) -> Option<Tags> {
        Tags::ALL.into_iter().find(|each| each.item() == item)
    }

    /// The one that was kept in this file, or the one that is there at first.
    pub fn kept(file: &Path) -> Tags {
        let said = std::fs::read_to_string(file).unwrap_or_default();
        Tags::ALL.into_iter().find(|each| each.name() == said.trim()).unwrap_or_default()
    }

    pub fn keep(self, file: &Path) {
        let _ = file.parent().map(std::fs::create_dir_all);
        let _ = std::fs::write(file, self.name());
    }
}

/// Where on the strip the cats have their seats. The page works out what that means: `planned` in cats.js.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Spread {
    Left,
    Center,
    #[default]
    Right,
    Wide,
}

impl Spread {
    pub const ALL: [Spread; 4] = [Spread::Left, Spread::Center, Spread::Right, Spread::Wide];

    /// What the page and the file call it.
    pub fn name(self) -> &'static str {
        self.item().trim_start_matches("spread-")
    }

    /// What the settings call it when they ask for it.
    pub fn item(self) -> &'static str {
        match self {
            Spread::Left => "spread-left",
            Spread::Center => "spread-center",
            Spread::Right => "spread-right",
            Spread::Wide => "spread-wide",
        }
    }

    /// The one that the settings mean by this name.
    pub fn asked(item: &str) -> Option<Spread> {
        Spread::ALL.into_iter().find(|each| each.item() == item)
    }

    /// The one that was kept in this file, or the one that is there at first.
    pub fn kept(file: &Path) -> Spread {
        let said = std::fs::read_to_string(file).unwrap_or_default();
        Spread::ALL.into_iter().find(|each| each.name() == said.trim()).unwrap_or_default()
    }

    pub fn keep(self, file: &Path) {
        let _ = file.parent().map(std::fs::create_dir_all);
        let _ = std::fs::write(file, self.name());
    }
}

/// How large the cats are, and everything else in the strip with them.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Size {
    Small,
    #[default]
    Medium,
    Large,
}

impl Size {
    pub const ALL: [Size; 3] = [Size::Small, Size::Medium, Size::Large];

    /// What the settings and the file call it.
    pub fn name(self) -> &'static str {
        self.item().trim_start_matches("size-")
    }

    /// What the settings call it when they ask for it.
    pub fn item(self) -> &'static str {
        match self {
            Size::Small => "size-small",
            Size::Medium => "size-medium",
            Size::Large => "size-large",
        }
    }

    /// How many times as large as it was drawn. In smaller ones the tags could not be read.
    pub fn zoom(self) -> f64 {
        match self {
            Size::Small => 0.8,
            Size::Medium => 1.0,
            Size::Large => 1.3,
        }
    }

    /// The one that the settings mean by this name.
    pub fn asked(item: &str) -> Option<Size> {
        Size::ALL.into_iter().find(|each| each.item() == item)
    }

    /// The one that was kept in this file, or the one that is there at first.
    pub fn kept(file: &Path) -> Size {
        let said = std::fs::read_to_string(file).unwrap_or_default();
        Size::ALL.into_iter().find(|each| each.name() == said.trim()).unwrap_or_default()
    }

    pub fn keep(self, file: &Path) {
        let _ = file.parent().map(std::fs::create_dir_all);
        let _ = std::fs::write(file, self.name());
    }
}

/// Which coding agents' sessions get cats, as far as that was ever chosen. The others have them when they have left
/// records on this machine, so that one you start to use later gets its cats by itself.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Tools([Option<bool>; 4]);

impl Tools {
    /// Which of `Tool::ALL` get cats now.
    pub fn on(self) -> [bool; 4] {
        std::array::from_fn(|i| self.0[i].unwrap_or_else(|| Tool::ALL[i].found()))
    }

    /// Gives one its cats, or takes them away.
    pub fn turn(&mut self, tool: Tool) {
        let now = self.on();
        for (i, each) in Tool::ALL.into_iter().enumerate() {
            if each == tool {
                self.0[i] = Some(!now[i]);
            }
        }
    }

    /// What the settings call it when they ask for it.
    pub fn item(tool: Tool) -> &'static str {
        match tool {
            Tool::Claude => "tool-claude",
            Tool::Codex => "tool-codex",
            Tool::OpenCode => "tool-opencode",
            Tool::Gemini => "tool-gemini",
        }
    }

    /// The one that the settings mean by this name.
    pub fn asked(item: &str) -> Option<Tool> {
        Tool::ALL.into_iter().find(|each| Tools::item(*each) == item)
    }

    /// What was kept in this file: a line like `codex off` for each one that was chosen.
    pub fn kept(file: &Path) -> Tools {
        let said = std::fs::read_to_string(file).unwrap_or_default();
        Tools(Tool::ALL.map(|tool| {
            said.lines().filter_map(|line| line.trim().split_once(' ')).filter(|(name, _)| *name == tool.name()).find_map(|(_, is)| match is.trim() {
                "on" => Some(true),
                "off" => Some(false),
                _ => None,
            })
        }))
    }

    pub fn keep(self, file: &Path) {
        let lines: String = Tool::ALL.iter().zip(self.0).filter_map(|(tool, is)| Some(format!("{} {}\n", tool.name(), if is? { "on" } else { "off" }))).collect();
        let _ = file.parent().map(std::fs::create_dir_all);
        let _ = std::fs::write(file, lines);
    }
}

/// What the menu does when an item is chosen, by the item's name.
pub struct Chosen(pub Box<dyn Fn(&AppHandle, &str) + Send + Sync>);

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Now {
    shown: bool,
    tags: &'static str,
    calm: bool,
    wheel: bool,
    tower: bool,
    bowl: bool,
    basin: bool,
    /// Which of `RINGS` the wheel looks like, or would.
    ring: &'static str,
    /// Which of the two towers it is, or would be: `new` or `old`.
    shape: &'static str,
    /// Where the cats have their seats.
    spread: &'static str,
    /// How large the cats are.
    size: &'static str,
    /// Which screen the cats are on, by what the system knows it by, or `main`, and which there are to choose from by that
    /// and by their names. `None` with only one. If the chosen one is away they are on the main one for now.
    screen: String,
    screens: Option<Vec<(String, String)>>,
    away: bool,
    /// How many cats live here while there is no session.
    house: &'static str,
    /// Which coding agents' sessions get cats.
    claude: bool,
    codex: bool,
    opencode: bool,
    gemini: bool,
    /// Which of them have left records on this computer.
    found: Vec<&'static str>,
    /// The sessions in WSL get cats too, and whether there is a WSL.
    wsl: bool,
    linux: bool,
    /// Which language was chosen, or `system`.
    language: &'static str,
    /// Every language there is, by its short name and by its own.
    languages: Vec<(&'static str, &'static str)>,
    version: &'static str,
    /// It opens by itself when somebody logs in, as the system says.
    login: bool,
    /// The keys that lead to who waits, as the system writes them, whether it waits for some to be pressed, and why those
    /// that were will not do.
    keys: Option<String>,
    listens: bool,
    refused: Option<&'static str>,
    /// GitHub is asked once a day whether there is a newer version, and this is the one there is.
    news: bool,
    newer: Option<String>,
}

fn now(shared: &Shared) -> Now {
    let [wheel, tower, bowl, basin] = shared.things();
    let [claude, codex, opencode, gemini] = shared.tools.lock().unwrap().on();
    let (keys, listens, refused) = {
        let shortcut = shared.keys.lock().unwrap();
        (shortcut.said(), shortcut.listens, shortcut.refused)
    };
    let wanted = shared.screen.lock().unwrap().clone();
    let (screens, away) = {
        let there = shared.screens.lock().unwrap();
        (screens::listed(&there, wanted.as_ref(), shared.language()), screens::away(&there, wanted.as_ref()))
    };
    Now {
        shown: !shared.hidden.load(Ordering::Relaxed),
        tags: shared.tags.lock().unwrap().name(),
        calm: shared.calmed.load(Ordering::Relaxed),
        wheel,
        tower,
        bowl,
        basin,
        ring: RINGS[shared.ring.load(Ordering::Relaxed)],
        shape: if shared.old_tower.load(Ordering::Relaxed) { "old" } else { "new" },
        spread: shared.spread.lock().unwrap().name(),
        size: shared.size.lock().unwrap().name(),
        screen: wanted.map(|wanted| wanted.id).unwrap_or("main".into()),
        screens: Some(screens).filter(|screens| !screens.is_empty()),
        away,
        house: shared.house.lock().unwrap().name(),
        claude,
        codex,
        opencode,
        gemini,
        found: Tool::ALL.into_iter().filter(|tool| tool.found()).map(Tool::name).collect(),
        wsl: shared.wsl.load(Ordering::Relaxed),
        #[cfg(windows)]
        linux: purrlord_watch::there(),
        #[cfg(not(windows))]
        linux: false,
        language: shared.tongue.lock().unwrap().name(),
        languages: words::all().collect(),
        version: env!("CARGO_PKG_VERSION"),
        login: login::on(),
        keys,
        listens,
        refused,
        news: shared.news.load(Ordering::Relaxed),
        newer: shared.newer.lock().unwrap().map(news::written),
    }
}

/// Tells the windows what is so now, those that are open.
pub fn tell(app: &AppHandle, shared: &Shared) {
    for (name, ..) in WINDOWS {
        if app.get_webview_window(name).is_some() {
            let _ = app.emit_to(name, "settings", now(shared));
        }
    }
}

/// Every page says everything in the language of now, and so do the titles.
pub fn speak(app: &AppHandle, language: &Language) {
    let _ = app.emit("words", language);
    for (name, title, _) in WINDOWS {
        if let Some(window) = app.get_webview_window(name) {
            let _ = window.set_title(language.say(title));
        }
    }
}

/// Opens one of the windows, or brings it to the front.
pub fn open(app: &AppHandle, name: &str) {
    let Some((name, title, [wide, tall])) = WINDOWS.into_iter().find(|each| each.0 == name) else { return };
    let app = app.clone();
    // Not from the menu's own turn: on Windows a window made there would wait for itself.
    std::thread::spawn(move || {
        let window = app.get_webview_window(name).map(Ok).unwrap_or_else(|| {
            let title = app.state::<Arc<Shared>>().language().say(title);
            let window = WebviewWindowBuilder::new(&app, name, WebviewUrl::App(format!("{name}.html").into())).title(title).inner_size(wide, tall).min_inner_size(440.0, 400.0).prevent_overflow().center().build()?;
            #[cfg(windows)]
            crate::win::heed(&window);
            // It waits for keys only while somebody is in it.
            let its = app.clone();
            window.on_window_event(move |event| {
                if matches!(event, WindowEvent::Focused(false) | WindowEvent::Destroyed) && its.state::<Arc<Shared>>().keys.lock().unwrap().listens {
                    (its.state::<Chosen>().0)(&its, "keys-back");
                }
            });
            Ok::<_, tauri::Error>(window)
        });
        if let Ok(window) = window {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    });
}

/// Whether the app has never run here before: nothing was ever kept. It says so once, and not at all where it cannot
/// write that down, because the introduction would come back every time then.
pub fn first_time(dir: &Path, kept: &[&str]) -> bool {
    const MET: &str = "met";
    !kept.iter().chain([&MET]).any(|name| dir.join(name).exists()) && std::fs::create_dir_all(dir).is_ok() && std::fs::write(dir.join(MET), "").is_ok()
}

/// A window has loaded and asks what is so.
#[tauri::command]
pub fn settings(shared: State<Arc<Shared>>) -> Now {
    now(&shared)
}

/// A window has loaded and asks for its words.
#[tauri::command]
pub fn words(shared: State<Arc<Shared>>) -> &'static Language {
    shared.language()
}

/// The introduction is over, or was skipped.
#[tauri::command]
pub fn shut(window: WebviewWindow) {
    let _ = window.close();
}

/// A switch or button of a window was used.
#[tauri::command]
pub fn choose(app: AppHandle, chosen: State<Chosen>, what: String) {
    if CHOICES.contains(&what.as_str()) || Tongue::asked(&what).is_some() || what.starts_with("keys-") || what.starts_with("screen-") {
        (chosen.0)(&app, &what);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::home::House;

    #[test]
    fn the_tags_say_the_same_after_a_restart() {
        let dir = std::env::temp_dir().join(format!("purrlord-tags-{}", std::process::id()));
        let file = dir.join("not/there/yet/tags");
        assert_eq!(Tags::kept(&file), Tags::Brief, "at first");
        for each in Tags::ALL {
            each.keep(&file);
            assert_eq!(Tags::kept(&file), each);
        }
        std::fs::write(&file, "none\n").unwrap();
        assert_eq!(Tags::kept(&file), Tags::None, "written by hand");
        std::fs::write(&file, "loud").unwrap();
        assert_eq!(Tags::kept(&file), Tags::Brief, "a word nobody knows");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn the_cats_sit_on_the_same_side_after_a_restart() {
        let dir = std::env::temp_dir().join(format!("purrlord-spread-{}", std::process::id()));
        let file = dir.join("not/there/yet/spread");
        assert_eq!(Spread::kept(&file), Spread::Right, "at first");
        for each in Spread::ALL {
            each.keep(&file);
            assert_eq!(Spread::kept(&file), each);
            assert!(CHOICES.contains(&each.item()));
            assert_eq!(Spread::asked(each.item()), Some(each));
        }
        std::fs::write(&file, "above").unwrap();
        assert_eq!(Spread::kept(&file), Spread::Right, "a word nobody knows");
        std::fs::remove_dir_all(dir).unwrap();
        assert_eq!(now(&Shared::default()).spread, "right", "what the window hears at first");
    }

    #[test]
    fn the_window_may_ask_for_any_number_of_house_cats() {
        assert!(House::ALL.into_iter().all(|each| CHOICES.contains(&each.item())));
        assert_eq!(now(&Shared::default()).house, "2", "what the window hears at first");
    }

    #[test]
    fn wsl_is_left_alone_before_that_is_turned_on() {
        assert!(!now(&Shared::default()).wsl);
    }

    #[test]
    fn nobody_is_asked_for_news_before_that_is_turned_on() {
        let shared = Shared::default();
        assert_eq!((now(&shared).news, now(&shared).newer), (false, None));
        *shared.newer.lock().unwrap() = Some([1, 2, 3]);
        assert_eq!(now(&shared).newer.as_deref(), Some("1.2.3"));
    }

    #[test]
    fn the_cats_are_on_the_main_screen_at_first() {
        let now = now(&Shared::default());
        assert_eq!((now.screen.as_str(), now.screens, now.away), ("main", None, false));
        let language = Tongue::default().speaks();
        assert!(["screen", "screen-main", "screen-away", "screen-nth"].iter().all(|word| !language.say(&format!("settings.{word}")).is_empty()));
    }

    #[test]
    fn no_keys_lead_anywhere_before_somebody_chose_some() {
        let now = now(&Shared::default());
        assert_eq!((now.keys, now.listens, now.refused), (None, false, None));
        let language = Tongue::default().speaks();
        for why in ["why", "hint", "few", "taken", "set", "press", "off"] {
            assert!(!language.say(&format!("settings.keys-{why}")).is_empty(), "{why}");
        }
    }

    #[test]
    fn the_same_agents_have_cats_after_a_restart() {
        let dir = std::env::temp_dir().join(format!("purrlord-tools-{}", std::process::id()));
        let file = dir.join("not/there/yet/tools");
        assert_eq!(Tools::kept(&file), Tools::default(), "nothing was chosen");
        assert_eq!(Tools::default().on(), Tool::ALL.map(Tool::found), "then it goes by who has left records");
        for (i, tool) in Tool::ALL.into_iter().enumerate() {
            let mut tools = Tools::default();
            tools.turn(tool);
            tools.keep(&file);
            assert_eq!(Tools::kept(&file), tools);
            assert_eq!(tools.on()[i], !tool.found());
            assert_eq!(tools.0.iter().flatten().count(), 1, "only what was chosen is kept");
            tools.turn(tool);
            assert_eq!(tools.on()[i], tool.found());
            assert!(CHOICES.contains(&Tools::item(tool)));
            assert_eq!(Tools::asked(Tools::item(tool)), Some(tool));
            assert_eq!(Tools::item(tool), format!("tool-{}", tool.name()));
        }
        std::fs::write(&file, "codex off\ncursor on\ngemini maybe\nopencode on").unwrap();
        assert_eq!(Tools::kept(&file), Tools([None, Some(false), Some(true), None]), "written by hand");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn the_window_may_ask_for_every_level_by_its_menu_item() {
        for each in Tags::ALL {
            assert!(CHOICES.contains(&each.item()));
            assert_eq!(Tags::asked(each.item()), Some(each));
            assert_eq!(each.item(), format!("tags-{}", each.name()));
        }
        assert_eq!(Tags::asked("tags"), None);
        assert_eq!(now(&Shared::default()).tags, "brief", "what the window hears at first");
    }

    #[test]
    fn the_cats_are_as_large_after_a_restart() {
        let dir = std::env::temp_dir().join(format!("purrlord-size-{}", std::process::id()));
        let file = dir.join("not/there/yet/size");
        assert_eq!(Size::kept(&file).zoom(), 1.0, "as they were drawn at first");
        for each in Size::ALL {
            each.keep(&file);
            assert_eq!(Size::kept(&file), each);
            assert_eq!(Size::asked(each.item()), Some(each));
            assert!(CHOICES.contains(&each.item()));
        }
        std::fs::write(&file, "huge").unwrap();
        assert_eq!(Size::kept(&file), Size::Medium);
        assert_eq!(now(&Shared::default()).size, "medium", "what the window hears at first");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn everything_there_is_to_choose_has_a_word() {
        let language = Tongue::default().speaks();
        for item in Tags::ALL.map(Tags::item) {
            assert!(!language.say(&format!("choices.{item}")).is_empty(), "{item}");
        }
        for (name, title, _) in WINDOWS {
            assert!(!language.say(title).is_empty(), "{name}");
            assert!(CHOICES.contains(&name));
        }
    }

    /// The pages ask by name, and a name that is not known here would do nothing and say nothing.
    #[test]
    fn what_the_pages_ask_for_is_there() {
        let quoted = |line: &str, key: &str| line.split_once(&format!("{key}=\"")).map(|(_, rest)| rest.split('"').next().unwrap().to_string());
        let mut asked = 0;
        for page in [include_str!("../../ui/settings.html"), include_str!("../../ui/help.html"), include_str!("../../ui/first.html")] {
            let mut one = String::new();
            for line in page.lines() {
                one = quoted(line, "data-one").unwrap_or(one);
                let picks = quoted(line, "data-pick");
                let values = (line.contains("<option") || line.contains("type=\"radio\"")).then(|| quoted(line, " value")).flatten().map(|value| format!("{one}-{value}"));
                for what in picks.into_iter().chain(values) {
                    assert!(CHOICES.contains(&what.as_str()) || Tongue::asked(&what).is_some(), "{what}");
                    asked += 1;
                }
            }
        }
        assert!(asked > 25, "{asked}");
    }

    #[test]
    fn the_windows_hear_which_languages_there_are() {
        let now = now(&Shared::default());
        assert_eq!(now.language, "system", "at first");
        assert!(now.languages.contains(&("ja", "日本語")) && now.languages.contains(&("ko", "한국어")));
    }

    #[test]
    fn the_introduction_opens_once_and_only_for_somebody_new() {
        let dir = std::env::temp_dir().join(format!("purrlord-first-{}", std::process::id()));
        let kept = ["motion", "tags"];
        assert!(first_time(&dir.join("new"), &kept));
        assert!(!first_time(&dir.join("new"), &kept), "not a second time");
        let known = dir.join("known");
        std::fs::create_dir_all(&known).unwrap();
        std::fs::write(known.join("tags"), "full").unwrap();
        assert!(!first_time(&known, &kept), "something was chosen once");
        assert!(!known.join("met").exists());
        std::fs::write(dir.join("file"), "").unwrap();
        assert!(!first_time(&dir.join("file"), &kept), "nothing can be written there");
        std::fs::remove_dir_all(dir).unwrap();
    }
}
