//! The screens there are, and which of them the cats are on: the main one, unless another was chosen in the settings. If
//! that one is unplugged they go to the main one, and they are back on it once it is there again.

use crate::words::Language;
use std::path::Path;
use tauri::WebviewWindow;

/// One screen. Lengths are in points from the top left of the main screen on a Mac, and in pixels elsewhere: to the left
/// of the main screen and above it they are below zero.
#[derive(Clone, Debug, PartialEq)]
pub struct Screen {
    /// What the system knows it by, the same after it was unplugged or the computer was started anew.
    id: String,
    /// What it is called. Empty if it has no name.
    name: String,
    main: bool,
    /// Its left, top, width and height, without the Dock, the taskbar and the menu bar.
    area: [f64; 4],
    /// How many of its pixels make a point.
    pub scale: f64,
}

impl Screen {
    /// A spot on it.
    #[cfg(windows)]
    pub fn middle(&self) -> [f64; 2] {
        let [left, top, wide, high] = self.area;
        [left + wide / 2.0, top + high / 2.0]
    }

    /// Where the strip is on it, along its lower edge: its left, top, width and height, and how many of those units make a
    /// point of the page. `tall` is how many points it is tall, and `lift` how far it stays over the edge.
    pub fn strip(&self, tall: f64, scale: f64, lift: f64) -> [f64; 5] {
        let [left, top, wide, high] = self.area;
        let tall = (tall * scale).round();
        [left, top + high - tall - lift, wide, tall, scale]
    }
}

/// The screen that was chosen: what the system knows it by, and what it was called then, to speak of it while it is not
/// there.
#[derive(Clone, Debug, PartialEq)]
pub struct Wanted {
    pub id: String,
    name: String,
}

impl Wanted {
    /// The one that the settings mean by this name, among those there are and the one that is chosen now.
    pub fn asked(id: &str, screens: &[Screen], now: Option<&Wanted>, language: &Language) -> Option<Wanted> {
        listed(screens, now, language).into_iter().find(|(each, _)| each == id).map(|(id, _)| Wanted { name: called(&id, screens, now, language), id })
    }

    /// The one that was kept in this file: a line for each of the two.
    pub fn kept(file: &Path) -> Option<Wanted> {
        let said = std::fs::read_to_string(file).ok()?;
        let (id, name) = said.split_once('\n').unwrap_or((&said, ""));
        Some(Wanted { id: id.trim().into(), name: name.trim().into() }).filter(|wanted| !wanted.id.is_empty())
    }

    pub fn keep(&self, file: &Path) {
        let _ = file.parent().map(std::fs::create_dir_all);
        let _ = std::fs::write(file, format!("{}\n{}\n", self.id, self.name));
    }
}

/// The one the cats are on.
pub fn pick<'a>(screens: &'a [Screen], wanted: Option<&Wanted>) -> Option<&'a Screen> {
    let chosen = wanted.and_then(|wanted| screens.iter().find(|screen| screen.id == wanted.id));
    chosen.or_else(|| screens.iter().find(|screen| screen.main)).or(screens.first())
}

/// From the left to the right, as they stand on the desk. Two of a kind may come under one name, and some systems do not
/// tell them apart at all: then the second one is `… 2`.
fn sorted(mut screens: Vec<Screen>) -> Vec<Screen> {
    screens.sort_by(|a, b| a.area[0].total_cmp(&b.area[0]).then(a.area[1].total_cmp(&b.area[1])));
    let all = screens.clone();
    for (i, screen) in screens.iter_mut().enumerate() {
        let before = all[..i].iter().filter(|other| other.id == screen.id).count();
        if before > 0 {
            screen.id = format!("{} {}", screen.id, before + 1);
        }
        if !screen.name.is_empty() && all.iter().filter(|other| other.name == screen.name).count() > 1 {
            let nth = all[..=i].iter().filter(|other| other.name == screen.name).count();
            screen.name = format!("{} {nth}", screen.name);
        }
    }
    screens
}

/// What one of them is called, also the chosen one while it is not there. Without a name it is the first, the second…
fn called(id: &str, screens: &[Screen], wanted: Option<&Wanted>, language: &Language) -> String {
    match screens.iter().position(|screen| screen.id == id) {
        Some(i) if screens[i].name.is_empty() => language.count("settings.screen-nth", i + 1),
        Some(i) => screens[i].name.clone(),
        None => wanted.filter(|wanted| wanted.id == id).map(|wanted| wanted.name.clone()).unwrap_or_default(),
    }
}

/// Whether another one was chosen that is not there now.
pub fn away(screens: &[Screen], wanted: Option<&Wanted>) -> bool {
    wanted.is_some_and(|wanted| screens.iter().all(|screen| screen.id != wanted.id))
}

/// What there is to choose from beside the main one, by what the system knows it by and what the settings call it: the
/// screens there are, and the chosen one also while it is away. Nothing while there is only the one.
pub fn listed(screens: &[Screen], wanted: Option<&Wanted>, language: &Language) -> Vec<(String, String)> {
    if screens.len() < 2 && wanted.is_none() {
        return Vec::new();
    }
    let gone = wanted.filter(|_| away(screens, wanted)).map(|wanted| &wanted.id);
    screens.iter().map(|screen| &screen.id).chain(gone).map(|id| (id.clone(), called(id, screens, wanted, language))).collect()
}

/// Those there are now. Asked on the main thread.
pub fn all(window: &WebviewWindow) -> Vec<Screen> {
    sorted(system::all(window))
}

#[cfg(target_os = "macos")]
mod system {
    use super::Screen;
    use objc2::MainThreadMarker;
    use objc2_app_kit::NSScreen;
    use objc2_foundation::{ns_string, NSNumber};
    use std::ffi::c_void;
    use tauri::WebviewWindow;

    /// The system's own list has names, and Tauri's has only the number of the model. The first is the main one, and on a
    /// Mac heights are counted from its lower edge up.
    pub fn all(_window: &WebviewWindow) -> Vec<Screen> {
        let Some(here) = MainThreadMarker::new() else { return Vec::new() };
        let screens = NSScreen::screens(here).to_vec();
        let Some(high) = screens.first().map(|main| main.frame().size.height) else { return Vec::new() };
        let read = |(i, screen): (usize, &objc2::rc::Retained<NSScreen>)| {
            let (free, name) = (screen.visibleFrame(), screen.localizedName().to_string());
            let number = screen.deviceDescription().objectForKey(ns_string!("NSScreenNumber")).and_then(|number| number.downcast::<NSNumber>().ok());
            Screen {
                id: number.and_then(|number| lasting(number.unsignedIntValue())).unwrap_or_else(|| name.clone()),
                name,
                main: i == 0,
                area: [free.origin.x, high - free.origin.y - free.size.height, free.size.width, free.size.height],
                scale: screen.backingScaleFactor(),
            }
        };
        screens.iter().enumerate().map(read).collect()
    }

    /// The number of a screen is another one each time it is plugged in. This one it keeps.
    fn lasting(number: u32) -> Option<String> {
        #[repr(C)]
        struct Bytes([u8; 16]);
        #[link(name = "ColorSync", kind = "framework")]
        unsafe extern "C" {
            safe fn CGDisplayCreateUUIDFromDisplayID(number: u32) -> *const c_void;
        }
        #[link(name = "CoreFoundation", kind = "framework")]
        unsafe extern "C" {
            fn CFUUIDGetUUIDBytes(id: *const c_void) -> Bytes;
            fn CFRelease(object: *const c_void);
        }
        let id = CGDisplayCreateUUIDFromDisplayID(number);
        if id.is_null() {
            return None;
        }
        let Bytes(bytes) = unsafe { CFUUIDGetUUIDBytes(id) };
        unsafe { CFRelease(id) };
        Some(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
    }
}

#[cfg(not(target_os = "macos"))]
mod system {
    use super::Screen;
    use tauri::WebviewWindow;

    pub fn all(window: &WebviewWindow) -> Vec<Screen> {
        let main = window.primary_monitor().ok().flatten().map(|main| *main.position());
        #[cfg(windows)]
        let known = crate::win::screens();
        let read = |monitor: tauri::Monitor| {
            let (free, name) = (monitor.work_area(), monitor.name().cloned().unwrap_or_default());
            // Windows calls it `\\.\DISPLAY1`, and that may be another one tomorrow.
            #[cfg(windows)]
            let (id, name) = known.iter().find(|(at, ..)| *at == name).map(|(_, id, name)| (id.clone(), name.clone())).unwrap_or((name, String::new()));
            #[cfg(not(windows))]
            let id = name.clone();
            Screen {
                id,
                name,
                main: main == Some(*monitor.position()),
                area: [free.position.x.into(), free.position.y.into(), free.size.width.into(), free.size.height.into()],
                scale: monitor.scale_factor(),
            }
        };
        window.available_monitors().unwrap_or_default().into_iter().map(read).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::words::Tongue;

    fn screen(id: &str, name: &str, area: [f64; 4], scale: f64) -> Screen {
        Screen { id: id.into(), name: name.into(), main: false, area, scale }
    }

    /// The main one in the middle, one of twice its scale to the left of it and higher up, and one that stands on end.
    fn desk() -> Vec<Screen> {
        let main = Screen { main: true, ..screen("main", "Wide", [0.0, 25.0, 3008.0, 1600.0], 1.0) };
        sorted(vec![main, screen("tall", "Tall", [3008.0, -300.0, 1080.0, 1920.0], 1.0), screen("left", "Built in", [-1512.0, -957.0, 1512.0, 900.0], 2.0)])
    }

    fn wanted(id: &str) -> Option<Wanted> {
        Some(Wanted { id: id.into(), name: "Once".into() })
    }

    #[test]
    fn the_cats_are_on_the_main_screen_or_on_the_one_that_was_chosen() {
        let desk = desk();
        let on = |desk: &[Screen], id: Option<Wanted>| pick(desk, id.as_ref()).map(|screen| screen.id.clone()).unwrap_or_default();
        assert_eq!(on(&desk, None), "main");
        assert_eq!(on(&desk, wanted("tall")), "tall");
        let without: Vec<Screen> = desk.iter().filter(|screen| screen.id != "tall").cloned().collect();
        assert_eq!(on(&without, wanted("tall")), "main", "it was unplugged");
        assert_eq!(on(&desk, wanted("tall")), "tall", "and is there again");
        let mut other = desk.clone();
        other.iter_mut().for_each(|screen| screen.main = screen.id == "left");
        assert_eq!((on(&other, None), on(&other, wanted("main"))), ("left".into(), "main".into()), "another one is the main one now");
        other.iter_mut().for_each(|screen| screen.main = false);
        assert_eq!(on(&other, None), "left", "the system names none");
        assert_eq!(on(&[], wanted("tall")), "", "all are off");
    }

    #[test]
    fn the_strip_is_along_the_lower_edge_of_any_screen() {
        let desk = desk();
        let at = |id: &str| desk.iter().find(|screen| screen.id == id).unwrap();
        assert_eq!(at("main").strip(480.0, 1.0, 0.0), [0.0, 1145.0, 3008.0, 480.0, 1.0]);
        assert_eq!(at("tall").strip(480.0, 1.0, 0.0), [3008.0, 1140.0, 1080.0, 480.0, 1.0], "it is as wide as that one");
        assert_eq!(at("left").strip(480.0, 1.0, 0.0), [-1512.0, -537.0, 1512.0, 480.0, 1.0], "a Mac counts in points everywhere");
        // Windows counts in pixels, and a taskbar that hides itself needs a little room.
        let pixels = screen("left", "", [-2560.0, -400.0, 2560.0, 1392.0], 1.25);
        assert_eq!(pixels.strip(480.0, pixels.scale, 2.0), [-2560.0, 390.0, 2560.0, 600.0, 1.25]);
        assert_eq!(pixels.strip(480.0, 1.75 * 1.1, 0.0)[3], 924.0, "whole pixels");
    }

    #[test]
    fn two_of_a_kind_have_names_of_their_own() {
        let language = Tongue::default().speaks();
        let of = |id: &str, name: &str, left: f64, top: f64| screen(id, name, [left, top, 1920.0, 1080.0], 1.0);
        let desk = sorted(vec![of("b", "Same", 1920.0, 0.0), of("c", "Other", 0.0, 1080.0), of("a", "Same", 0.0, 0.0)]);
        let names: Vec<_> = listed(&desk, None, language);
        assert_eq!(names, [("a", "Same 1"), ("c", "Other"), ("b", "Same 2")].map(|(id, name)| (id.to_string(), name.to_string())), "from the left to the right");
        let same = sorted(vec![of("x", "Same", 1920.0, 0.0), of("x", "Same", 0.0, 0.0)]);
        assert_eq!([&same[0].id, &same[1].id], ["x", "x 2"], "the system does not tell them apart");
        assert_eq!(pick(&same, wanted("x 2").as_ref()).unwrap().area[0], 1920.0);
        let nameless = sorted(vec![of("b", "", 1920.0, 0.0), of("a", "", 0.0, 0.0)]);
        let nth = |n: usize| language.count("settings.screen-nth", n);
        assert_eq!(listed(&nameless, None, language), [("a".to_string(), nth(1)), ("b".to_string(), nth(2))]);
        assert!(nth(2).contains('2'));
    }

    #[test]
    fn there_is_nothing_to_choose_with_one_screen() {
        let language = Tongue::default().speaks();
        let desk = desk();
        let one: Vec<Screen> = desk.iter().filter(|screen| screen.main).cloned().collect();
        assert!(listed(&one, None, language).is_empty());
        assert_eq!(listed(&desk, None, language).len(), 3);
        assert_eq!(listed(&desk, wanted("tall").as_ref(), language).len(), 3, "it is there");
        let gone = wanted("tall");
        assert_eq!(listed(&one, gone.as_ref(), language)[1], ("tall".into(), "Once".into()), "the one that was unplugged can still be seen, and given up");
        assert_eq!([away(&one, gone.as_ref()), away(&desk, gone.as_ref()), away(&one, None)], [true, false, false]);
    }

    #[test]
    fn the_same_screen_after_a_restart() {
        let language = Tongue::default().speaks();
        let dir = std::env::temp_dir().join(format!("purrlord-screen-{}", std::process::id()));
        let file = dir.join("not/there/yet/screen");
        assert_eq!(Wanted::kept(&file), None, "the main one at first");
        let tall = Wanted::asked("tall", &desk(), None, language).unwrap();
        assert_eq!(tall, Wanted { id: "tall".into(), name: "Tall".into() });
        tall.keep(&file);
        assert_eq!(Wanted::kept(&file), Some(tall));
        assert_eq!(Wanted::asked("nobody", &desk(), None, language), None);
        assert_eq!(Wanted::asked("gone", &desk(), wanted("gone").as_ref(), language), wanted("gone"), "chosen again while it is away, it keeps its name");
        std::fs::write(&file, "\n").unwrap();
        assert_eq!(Wanted::kept(&file), None);
        std::fs::write(&file, "tall").unwrap();
        assert_eq!(Wanted::kept(&file).unwrap().id, "tall", "written by hand");
        std::fs::remove_dir_all(dir).unwrap();
    }
}
