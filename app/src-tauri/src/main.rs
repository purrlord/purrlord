//! Purrlord: your coding-agent sessions as cats on a strip at the bottom of the screen.
//!
//! This side owns the window and the watching. The window is one transparent strip along the bottom of the main
//! screen; it stays above other windows and clicks go through it, except on a cat, which you can pick up and put
//! down somewhere else, or ask with the right button to be petted or played with. A thread looks at the sessions
//! every two seconds and tells the page only when something changed, so a quiet machine costs a few small file
//! reads.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod go;
mod home;
mod keys;
mod login;
mod mend;
mod news;
mod photo;
mod profiles;
mod screens;
mod settings;
mod tray;
mod waits;
#[cfg(windows)]
mod win;
mod words;

use home::{Home, House};
use keys::Shortcut;
use purrlord_watch::{asking, crowd, demo, Cat, Scan, Tool, Watcher, MOST};
use screens::{Screen, Wanted};
use serde::Serialize;
use settings::{Size, Spread, Tags, Tools};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use waits::Waits;
#[cfg(windows)]
use win::front;
use words::{Language, Tongue};

/// How tall the strip is, in screen points: a cat hanging from the hand at its full length, with room over it to
/// be lifted, shaken and thrown up.
const STRIP: f64 = 480.0;
/// What its window is called.
const STRIP_NAME: &str = "strip";
/// How often the sessions are looked at.
const EVERY: Duration = Duration::from_secs(2);
/// How often the pointer is looked at: while a toy hangs from it or a menu is up, which go with the hand; while it is on a
/// cat or has one in hand; while it is over the strip, however high, or a hand that comes down to a cat and presses at once
/// would press on what is under it; and otherwise.
const POINTER: [Duration; 4] = [Duration::from_millis(16), Duration::from_millis(40), Duration::from_millis(80), Duration::from_millis(250)];
/// A cat on the ground, its tag and all, is no taller than this, in screen points. Over that the strip is only
/// room for a cat in the hand or in the air, and the pointer is not followed there unless it holds one or dangles
/// a toy: most of the time it is somewhere over the lower part of the screen, and the page would be woken for
/// nothing.
const REACH: f64 = 200.0;
/// A cat that has been carried this long was dropped without the page hearing of it, where nobody can say whether the
/// button is still down.
const CARRY_MOST: Duration = Duration::from_secs(60);
/// And where it can be asked, when the button has been up for this long.
const LET_GO: Duration = Duration::from_secs(1);
/// How often the page is told that the pointer is still where it was: with somebody in hand, a toy out or a menu up, and else
/// while it is on a cat.
const AGAIN: [Duration; 2] = [Duration::from_millis(40), Duration::from_millis(120)];
/// How often it is noted again who is in front, while the pointer stays on a cat.
const IN_FRONT: Duration = Duration::from_millis(500);

#[derive(Default)]
struct Shared {
    cats: Mutex<Vec<Cat>>,
    /// Who waits, also without a cat.
    waits: Mutex<Waits>,
    /// The user chose "hide" in the menu.
    hidden: AtomicBool,
    /// Which language everything is said in, kept between runs like the choices below.
    tongue: Mutex<Tongue>,
    /// How much the tags say, as chosen in the menu and kept between runs.
    tags: Mutex<Tags>,
    /// Where the cats have their seats, kept between runs in the same way.
    spread: Mutex<Spread>,
    /// How large they are, kept between runs in the same way.
    size: Mutex<Size>,
    /// The screen that was chosen for the cats, kept between runs in the same way. None: the main one.
    screen: Mutex<Option<Wanted>>,
    /// The screens there are, from the left to the right.
    screens: Mutex<Vec<Screen>>,
    /// Which coding agents' sessions get cats, kept between runs in the same way.
    tools: Mutex<Tools>,
    /// The keys that lead to who has waited longest, kept between runs in the same way. None at first.
    keys: Mutex<Shortcut>,
    /// The sessions in WSL get cats too, kept between runs in the same way. Off at first.
    wsl: AtomicBool,
    /// How many cats live here while there is no session, kept between runs in the same way.
    house: Mutex<House>,
    /// The cats that live here, as the strip said last. The page keeps them between runs.
    profiles: profiles::Profiles,
    /// GitHub is asked once a day whether there is a newer version, kept between runs in the same way. Off at first.
    news: AtomicBool,
    /// The newer version there is.
    newer: Mutex<Option<news::Version>>,
    /// The strip is on screen.
    up: AtomicBool,
    /// Its page died and is not back yet: there is nothing to show.
    fallen: AtomicBool,
    /// How often that happened, to it and to the other windows.
    falls: mend::Falls,
    /// A film or a game fills the screen, and the strip makes room for it.
    #[cfg(windows)]
    full: AtomicBool,
    /// The pointer is on a cat: the strip takes clicks instead of letting them through.
    held: AtomicBool,
    /// The page has just loaded and does not know yet where the pointer is.
    fresh: AtomicBool,
    /// A cat is being carried.
    carrying: AtomicBool,
    /// Until when a cat is in the air. The pointer may catch it, so it is followed all over the strip, as often as in a game.
    air: Mutex<Option<Instant>>,
    /// A cat is being played with or its menu is up: that goes with the pointer, and the page hears where it is all over
    /// the strip.
    playing: AtomicBool,
    /// Where the strip is: its left, top, width and height, and how many of those units make a point of the page.
    laid: Mutex<Option<[f64; 5]>>,
    /// What the menu was last set to for movement, kept between runs: `true` for less of it. Not set: the page
    /// goes by what the system asks of every app.
    calm: Mutex<Option<bool>>,
    /// Whether the cats hold still right now, as the page last said. It has yet to say so when the app has just begun.
    calmed: Mutex<Option<bool>>,
    /// The computer runs on its battery: the page shows half as many frames a second.
    lean: AtomicBool,
    /// How many sessions cannot go on until they are answered.
    asking: AtomicUsize,
    /// How many reports nobody has opened.
    unread: AtomicUsize,
    /// Which furniture is up, in the order of `tray::THINGS`. The page keeps that between runs.
    standing: [AtomicBool; tray::THINGS.len()],
    /// Which of `settings::RINGS` the wheel looks like. The page keeps that between runs.
    ring: AtomicUsize,
    /// The first tower was chosen in the settings, not the big one. The page keeps that between runs.
    old_tower: AtomicBool,
    /// How high the furniture that is up reaches with a cat on it, in screen points: the pointer is followed there too.
    reach: AtomicU32,
}

impl Shared {
    /// The words everything is said in now.
    fn language(&self) -> &'static Language {
        self.tongue.lock().unwrap().speaks()
    }

    /// Which furniture is up, in the order of `tray::THINGS`.
    fn things(&self) -> [bool; tray::THINGS.len()] {
        std::array::from_fn(|i| self.standing[i].load(Ordering::Relaxed))
    }

    /// Whether the cats hold still right now, if the page has said so already.
    fn calm(&self) -> Option<bool> {
        *self.calmed.lock().unwrap()
    }

    /// Whether the strip is out of sight even while there are cats: it was hidden in the menu, or makes room for a film.
    fn away(&self) -> bool {
        #[cfg(windows)]
        if self.full.load(Ordering::Relaxed) {
            return true;
        }
        self.hidden.load(Ordering::Relaxed)
    }
}

/// A spot on the strip, in points from its top left corner.
#[derive(Serialize, Clone, Copy, PartialEq, Eq)]
struct Spot {
    x: i32,
    y: i32,
}

#[derive(Serialize)]
struct Hello {
    /// Whether the page should report what it draws (PURRLORD_LOG is set).
    log: bool,
    /// What the menu was last set to for movement, if it ever was.
    calm: Option<bool>,
    /// Whether the computer runs on its battery.
    lean: bool,
    /// How much the tags say.
    tags: &'static str,
    /// Where the seats are.
    spread: &'static str,
    /// Whether the photos it makes can be kept. In the browser there is nobody to do that.
    photo: bool,
    /// Whether there is a window that shows who lives here. In the browser and in the introduction there is none.
    profiles: bool,
    /// Whether the menus lead to the settings. In the browser and in the introduction there are none.
    settings: bool,
    /// Whether the strip stays out of sight until the page hears otherwise.
    away: bool,
    /// The words for all it says, and which language that is.
    #[serde(flatten)]
    language: &'static Language,
}

#[tauri::command]
fn hello(window: WebviewWindow, shared: State<Arc<Shared>>) -> Hello {
    // A page that has just loaded has no toy out and nobody in hand.
    shared.playing.store(false, Ordering::Relaxed);
    shared.carrying.store(false, Ordering::Relaxed);
    hold(&window, &shared, false);
    let _ = window.set_zoom(shared.size.lock().unwrap().zoom()); // a page that was loaded again may have lost it
    let away = shared.away();
    if shared.fallen.swap(false, Ordering::Relaxed) {
        show(&window, &shared, !away && !shared.cats.lock().unwrap().is_empty()); // it died, and is back
    }
    Hello {
        log: logging(),
        calm: *shared.calm.lock().unwrap(),
        lean: shared.lean.load(Ordering::Relaxed),
        tags: shared.tags.lock().unwrap().name(),
        spread: shared.spread.lock().unwrap().name(),
        photo: true,
        profiles: true,
        settings: true,
        away,
        language: shared.language(),
    }
}

/// The page says whether its cats hold still: the menu's choice, or else what the system asks for.
#[tauri::command]
fn moving(app: AppHandle, shared: State<Arc<Shared>>, calm: bool) {
    *shared.calmed.lock().unwrap() = Some(calm);
    tray::follow(&app, &shared);
    settings::tell(&app, &shared);
}

/// The page says which furniture is up and how high it reaches. It keeps that between runs itself; this side only
/// ticks the menu items and follows the pointer as high as that.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // they come by name
fn things(app: AppHandle, shared: State<Arc<Shared>>, wheel: bool, tower: bool, bowl: bool, basin: bool, ring: String, old: bool, reach: f64) {
    shared.ring.store(settings::RINGS.iter().position(|each| *each == ring).unwrap_or_default(), Ordering::Relaxed);
    shared.old_tower.store(old, Ordering::Relaxed);
    shared.reach.store(reach.clamp(0.0, STRIP) as u32, Ordering::Relaxed);
    for (standing, up) in shared.standing.iter().zip([wheel, tower, bowl, basin]) {
        standing.store(up, Ordering::Relaxed);
    }
    tray::follow(&app, &shared);
    settings::tell(&app, &shared);
}

/// The cats right now, for a page that has just loaded. From here on it hears where the pointer is.
#[tauri::command]
fn cats(shared: State<Arc<Shared>>) -> Vec<Cat> {
    shared.fresh.store(true, Ordering::Relaxed);
    shared.cats.lock().unwrap().clone()
}

/// The page says the last cat has left (off), or that it has cats to show (on). A session may have begun since it said so.
#[tauri::command]
fn curtain(window: WebviewWindow, shared: State<Arc<Shared>>, on: bool) {
    let on = on || !shared.cats.lock().unwrap().is_empty();
    show(&window, &shared, on && !shared.hidden.load(Ordering::Relaxed));
}

/// The page says the pointer is on a cat (on) or has left it (off), and whether the cat is being carried.
#[tauri::command]
fn grab(window: WebviewWindow, shared: State<Arc<Shared>>, on: bool, carrying: bool) {
    let put_down = shared.carrying.swap(carrying, Ordering::Relaxed) && !carrying;
    if put_down && on && shared.held.load(Ordering::Relaxed) {
        keyboard(window.app_handle(), Keyboard::GiveBack); // now, not when the pointer leaves the cat
    }
    hold(&window, &shared, on);
}

/// The page says that a cat was thrown and is in the air for so long.
#[tauri::command]
fn air(shared: State<Arc<Shared>>, ms: u64) {
    *shared.air.lock().unwrap() = Some(Instant::now() + Duration::from_millis(ms.min(5_000)));
}

/// The page says a cat's menu was put away: the click that asked for it is done with. The keyboard goes back now,
/// as it does when a cat is put down, and not only when the pointer leaves the cat.
#[tauri::command]
fn back(window: WebviewWindow, shared: State<Arc<Shared>>) {
    if shared.held.load(Ordering::Relaxed) {
        keyboard(window.app_handle(), Keyboard::GiveBack);
    }
}

/// The page says a toy was hung out for a cat to go after or a menu came up (on), or that it was put away (off). While it is
/// out the page takes clicks wherever on the strip the pointer is, as it says with `grab`, and lets them through when the
/// pointer leaves the strip.
#[tauri::command]
fn toy(shared: State<Arc<Shared>>, on: bool) {
    shared.playing.store(on, Ordering::Relaxed);
}

/// The page says a cat was clicked: the window its session runs in comes to the front. Returns nothing then, and else
/// the word for what the cat says: that the window was not found, or that the session runs without one.
#[tauri::command]
async fn go(app: AppHandle, shared: State<'_, Arc<Shared>>, id: String) -> Result<&'static str, ()> {
    Ok(visit(app, shared.inner().clone(), &id).await)
}

/// Does that for a cat that was clicked, and for a session that was chosen in the menu, which may have no cat. Who was in
/// front before the click no longer matters then, so the keyboard is not given back to them; whoever is in front a
/// moment later is noted instead, for as long as the pointer stays on the cat. If there is no window to be found they
/// get the keyboard back.
async fn visit(app: AppHandle, shared: Arc<Shared>, id: &str) -> &'static str {
    let at = |cat: &Cat| (cat.pid, cat.host.clone(), waits::whose(cat).to_string());
    let seated = shared.cats.lock().unwrap().iter().find(|cat| cat.id == id && !home::lives(id)).map(at);
    let found = seated.or_else(|| shared.waits.lock().unwrap().find(id).map(at));
    let Some((pid, host, whose)) = found else {
        keyboard(&app, Keyboard::GiveBack);
        return "lost";
    };
    shared.waits.lock().unwrap().asks(&whose);
    keyboard(&app, Keyboard::SetAside);
    let done = tauri::async_runtime::spawn_blocking(move || go::go(pid, &host)).await.unwrap_or_else(|error| Err(error.to_string()));
    if logging() {
        println!("{{\"go\":{done:?}}}");
    }
    if done.is_err() {
        keyboard(&app, Keyboard::TakeBack);
    }
    let word = match done {
        Ok(_) => "",
        Err(why) if go::unseen(&why) => "bare",
        Err(_) => "lost",
    };
    shared.waits.lock().unwrap().asked(&whose, word);
    tray::lead(&app);
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(800));
        if shared.held.load(Ordering::Relaxed) {
            keyboard(&app, Keyboard::Note);
        }
    });
    word
}

/// The same for one that was chosen in the menu, or that the keys lead to. If its window does not come, its cat says so
/// as if it had been clicked, and so does its line in the menu, as it may have no cat.
fn send(app: &AppHandle, shared: &Arc<Shared>, id: String) {
    let (app, shared) = (app.clone(), shared.clone());
    tauri::async_runtime::spawn(async move {
        let word = visit(app.clone(), shared, &id).await;
        if !word.is_empty() {
            let _ = app.emit("sorry", (id, word));
        }
    });
}

#[tauri::command]
fn note(text: String) {
    if logging() {
        println!("{text}");
    }
}

fn logging() -> bool {
    std::env::var_os("PURRLORD_LOG").is_some()
}

/// Shows or hides the strip, and tells the page so that it stops its timers while hidden.
fn show(window: &WebviewWindow, shared: &Shared, on: bool) {
    #[cfg(windows)]
    let on = on && !shared.full.load(Ordering::Relaxed);
    let on = on && !shared.fallen.load(Ordering::Relaxed);
    shared.up.store(on, Ordering::Relaxed);
    if window.is_visible().unwrap_or(false) != on {
        #[cfg(windows)]
        if on {
            win::appear(window);
        }
        let _ = if on { window.show() } else { window.hide() };
        #[cfg(windows)]
        win::rest(window, !on);
        tray::poses(window.app_handle(), on);
        let _ = window.emit("curtain", on);
    }
}

/// Makes the strip take clicks (on) or let them through to whatever is under it (off).
fn hold(window: &WebviewWindow, shared: &Shared, on: bool) {
    if shared.held.swap(on, Ordering::Relaxed) != on {
        let _ = window.set_ignore_cursor_events(!on);
        keyboard(window.app_handle(), if on { Keyboard::Note } else { Keyboard::Leave });
    }
}

/// A click on the strip makes this app the active one, and the app the user was typing in stops hearing the
/// keyboard. So that app is noted before any click can land, and it is put back in front when a cat is put down.
#[derive(Clone, Copy, Debug)]
enum Keyboard {
    /// The pointer came to a cat: note who is in front.
    Note,
    /// A cat was put down, or its menu was put away: put that app back in front.
    GiveBack,
    /// The pointer left: the same, and forget who it was.
    Leave,
    /// The pointer is still on a cat: somebody else may have come to the front meanwhile.
    Again,
    /// Another window was asked for: whoever it was is not wanted now.
    SetAside,
    /// There was none: they are, after all.
    TakeBack,
}

fn keyboard(app: &AppHandle, turn: Keyboard) {
    let asked = app.run_on_main_thread(move || {
        let done = match turn {
            Keyboard::Note => front::remember(),
            Keyboard::GiveBack => front::give_back(),
            Keyboard::Leave => front::give_back() | front::forget(),
            Keyboard::Again => front::again(),
            Keyboard::SetAside => front::set_aside(),
            Keyboard::TakeBack => front::take_back(),
        };
        if logging() && !matches!(turn, Keyboard::Again) {
            println!("{{\"keyboard\":\"{turn:?}\",\"done\":{done}}}");
        }
    });
    if let (Err(error), true) = (asked, logging()) {
        println!("{{\"keyboard\":\"{turn:?}\",\"error\":\"{error}\"}}");
    }
}

/// Which app the user was in before touching a cat.
#[cfg(target_os = "macos")]
mod front {
    use objc2::rc::Retained;
    use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication, NSWorkspace};
    use std::cell::RefCell;

    thread_local! {
        /// Asked and answered on the main thread only.
        static BEFORE: RefCell<Option<Retained<NSRunningApplication>>> = const { RefCell::new(None) };
        static ASIDE: RefCell<Option<Retained<NSRunningApplication>>> = const { RefCell::new(None) };
    }

    /// The app in front, unless it is this one.
    fn other() -> Option<Retained<NSRunningApplication>> {
        let me = NSRunningApplication::currentApplication();
        NSWorkspace::sharedWorkspace().frontmostApplication().filter(|app| **app != *me)
    }

    /// Notes the app in front, unless it is this one. Returns whether there was one.
    pub fn remember() -> bool {
        let front = other();
        let found = front.is_some();
        BEFORE.with(|before| *before.borrow_mut() = front);
        found
    }

    /// The same, but while this one is in front it stays the one it was.
    pub fn again() -> bool {
        other().is_some_and(|front| BEFORE.with(|before| before.borrow_mut().replace(front)).is_some())
    }

    pub fn set_aside() -> bool {
        let before = BEFORE.with(|before| before.borrow_mut().take());
        let found = before.is_some();
        ASIDE.with(|aside| *aside.borrow_mut() = before);
        found
    }

    /// Puts the app that was set aside in front again, if this one is there now.
    pub fn take_back() -> bool {
        ASIDE.with(|aside| aside.borrow_mut().take()).is_some_and(|app| {
            BEFORE.with(|before| *before.borrow_mut() = Some(app));
            give_back()
        })
    }

    /// Puts the noted app back in front if this app took its place. Returns whether it did.
    pub fn give_back() -> bool {
        BEFORE.with(|before| match before.borrow().as_ref() {
            Some(app) if NSRunningApplication::currentApplication().isActive() => app.activateWithOptions(NSApplicationActivationOptions::empty()),
            _ => false,
        })
    }

    pub fn forget() -> bool {
        BEFORE.with(|before| before.borrow_mut().take().is_some())
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
mod front {
    pub fn remember() -> bool {
        false
    }

    pub fn again() -> bool {
        false
    }

    pub fn set_aside() -> bool {
        false
    }

    pub fn take_back() -> bool {
        false
    }

    pub fn give_back() -> bool {
        false
    }

    pub fn forget() -> bool {
        false
    }
}

/// Whether the computer runs on its battery. PURRLORD_BATTERY says it does, to see what the cats do then.
fn unplugged() -> bool {
    #[cfg(target_os = "macos")]
    {
        #[link(name = "IOKit", kind = "framework")]
        unsafe extern "C" {
            /// Seconds, or -1 while that is being worked out, or -2 when it is plugged in.
            safe fn IOPSGetTimeRemainingEstimate() -> f64;
        }
        if IOPSGetTimeRemainingEstimate() != -2.0 {
            return true;
        }
    }
    #[cfg(windows)]
    if win::unplugged() {
        return true;
    }
    std::env::var_os("PURRLORD_BATTERY").is_some()
}

/// Lays the strip along the bottom of the screen the cats are on, above the Dock or taskbar. It is done on the main
/// thread, where one is done before the next begins: somebody may choose another screen just when this comes round.
fn place(window: &WebviewWindow, shared: &Arc<Shared>) {
    let (strip, shared) = (window.clone(), shared.clone());
    let _ = window.run_on_main_thread(move || {
        let screens = screens::all(&strip);
        if screens.is_empty() {
            return; // they are all off, and where it was is as good as anywhere
        }
        lay(&strip, &shared, &screens);
        let before = std::mem::replace(&mut *shared.screens.lock().unwrap(), screens.clone());
        if before != screens {
            settings::tell(strip.app_handle(), &shared); // one was plugged in or out
        }
    });
}

fn lay(window: &WebviewWindow, shared: &Shared, screens: &[Screen]) {
    let wanted = shared.screen.lock().unwrap().clone();
    let Some(screen) = screens::pick(screens, wanted.as_ref()) else { return };
    let scale = screen.scale;
    // The page is shown this much larger, and the strip grows with it: to the page it is as tall as ever.
    let zoom = shared.size.lock().unwrap().zoom();
    let last = *shared.laid.lock().unwrap();
    let laid = if cfg!(target_os = "macos") {
        // In points. A size in pixels is read by the scale of the screen the window stands on at that moment, and a
        // new window stands on the screen that has the keyboard: started while a screen of another scale had it,
        // the strip came out twice as wide and twice as tall as the main screen, and every cat sat off it.
        let laid @ [left, top, wide, tall, _] = screen.strip(STRIP, zoom, 0.0);
        let own = window.scale_factor().unwrap_or(scale);
        let near = |is: f64, wanted: f64| (is / own - wanted).abs() < 1.0;
        let as_laid = window.outer_size().is_ok_and(|size| near(size.width as f64, wide) && near(size.height as f64, tall))
            && window.outer_position().is_ok_and(|at| near(at.x as f64, left) && near(at.y as f64, top));
        if last != Some(laid) || !as_laid {
            let _ = window.set_size(LogicalSize::new(wide, tall));
            let _ = window.set_position(LogicalPosition::new(left, top));
        }
        laid
    } else {
        #[cfg(windows)]
        let (scale, lift) = (win::scale(window, scale), win::lift(screen.middle()));
        #[cfg(not(windows))]
        let lift = 0.0;
        let laid @ [left, top, wide, tall, _] = screen.strip(STRIP, scale * zoom, lift);
        let (at, size) = (PhysicalPosition::new(left as i32, top as i32), PhysicalSize::new(wide as u32, tall as u32));
        let as_laid = window.outer_size().is_ok_and(|is| is == size) && window.outer_position().is_ok_and(|is| is == at);
        if last != Some(laid) || !as_laid {
            // Windows makes a window larger or smaller when it comes to a screen of another scale: it goes there first.
            let _ = window.set_position(at);
            let _ = window.set_size(size);
            let _ = window.set_position(at);
        }
        laid
    };
    if last.is_none_or(|last| last[4] != laid[4]) {
        let _ = window.set_zoom(zoom);
    }
    *shared.laid.lock().unwrap() = Some(laid);
}

/// Where the pointer is on the screens, in the units the strip was laid in. On a Mac that is points from the top
/// left of the main screen, asked of the system itself: the window's own answer comes in pixels of whichever
/// screen has the keyboard, which is the wrong scale whenever the screens differ.
#[cfg(target_os = "macos")]
fn cursor(_window: &WebviewWindow) -> Option<(f64, f64)> {
    use std::ffi::c_void;
    #[repr(C)]
    struct Point {
        x: f64,
        y: f64,
    }
    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGEventCreate(source: *const c_void) -> *const c_void;
        fn CGEventGetLocation(event: *const c_void) -> Point;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFRelease(object: *const c_void);
    }
    // An event made from nothing carries where the pointer is now. It needs no permission.
    unsafe {
        let event = CGEventCreate(std::ptr::null());
        if event.is_null() {
            return None;
        }
        let at = CGEventGetLocation(event);
        CFRelease(event);
        Some((at.x, at.y))
    }
}

#[cfg(windows)]
fn cursor(_window: &WebviewWindow) -> Option<(f64, f64)> {
    win::cursor()
}

#[cfg(not(any(target_os = "macos", windows)))]
fn cursor(window: &WebviewWindow) -> Option<(f64, f64)> {
    let at = window.cursor_position().ok()?;
    Some((at.x, at.y))
}

/// Whether the mouse button is down. `None` where that is not asked: on Windows a finger on the screen is no button.
fn button() -> Option<bool> {
    #[cfg(target_os = "macos")]
    {
        #[link(name = "CoreGraphics", kind = "framework")]
        unsafe extern "C" {
            /// Of this session (0) the left button (0).
            safe fn CGEventSourceButtonState(state: i32, button: u32) -> bool;
        }
        Some(CGEventSourceButtonState(0, 0))
    }
    #[cfg(not(target_os = "macos"))]
    None
}

/// Where the pointer is on the strip. `None` when it is somewhere else.
fn pointer(window: &WebviewWindow, shared: &Shared) -> Option<Spot> {
    let [left, top, wide, tall, scale] = (*shared.laid.lock().unwrap())?;
    let at = cursor(window)?;
    let (x, y) = (at.0 - left, at.1 - top);
    (x >= 0.0 && y >= 0.0 && x < wide && y < tall).then(|| Spot { x: (x / scale).round() as i32, y: (y / scale).round() as i32 })
}

/// Watches the pointer while the strip is up and tells the page where on the strip it is. The page knows where
/// its cats are and answers with `grab` when the pointer reaches one or leaves it.
fn follow(app: AppHandle, shared: Arc<Shared>) {
    // PURRLORD_POINT=x,y stands the pointer at one spot on the strip, to try picking a cat up without a hand.
    let fixed = std::env::var("PURRLORD_POINT").ok().and_then(|at| {
        let (x, y) = at.split_once(',')?;
        Some(Spot { x: x.trim().parse().ok()?, y: y.trim().parse().ok()? })
    });
    thread::spawn(move || {
        let mut told: Option<Spot> = None;
        let mut carried: Option<Instant> = None;
        let mut noted = Instant::now();
        let mut said = Instant::now(); // when the page last heard
        loop {
            let Some(window) = app.get_webview_window(STRIP_NAME) else {
                thread::sleep(POINTER[3]); // it is being made anew, see `mend`
                continue;
            };
            let held = shared.held.load(Ordering::Relaxed);
            let carrying = shared.carrying.load(Ordering::Relaxed);
            let playing = shared.playing.load(Ordering::Relaxed);
            let flies = shared.air.lock().unwrap().is_some_and(|until| Instant::now() < until);
            let over = if shared.up.load(Ordering::Relaxed) { fixed.or_else(|| pointer(&window, &shared)) } else { None };
            let at = over.filter(|spot| held || playing || flies || f64::from(spot.y) >= STRIP - REACH.max(f64::from(shared.reach.load(Ordering::Relaxed))));
            // Since when it is carried, or since the button came up.
            let down = if fixed.is_some() { None } else { button() };
            carried = if carrying && down != Some(true) { carried.or_else(|| Some(Instant::now())) } else { None };
            // The page was never heard from again: let clicks through anyway. If it still thinks that it has somebody in hand,
            // it is told: or it would never let go.
            let most = if down.is_some() { LET_GO } else { CARRY_MOST };
            let lost = held && if carrying { carried.is_some_and(|since| since.elapsed() > most) } else { at.is_none() && told.is_none() };
            if lost {
                if shared.carrying.swap(false, Ordering::Relaxed) {
                    let _ = window.emit("lost", ());
                }
                hold(&window, &shared, false);
            }
            if held && !carrying && noted.elapsed() > IN_FRONT {
                noted = Instant::now();
                keyboard(&app, Keyboard::Again);
            }
            // While the pointer holds still on a cat the page hears that again and again: the cat may walk out from under it. A
            // page that has just loaded has missed what was said before.
            let fresh = shared.fresh.swap(false, Ordering::Relaxed);
            let again = held && at.is_some() && said.elapsed() >= AGAIN[usize::from(!carrying && !playing)];
            if at != told || fresh || again || lost {
                let _ = window.emit("point", if lost { None } else { at });
                told = at;
                said = Instant::now();
            }
            thread::sleep(POINTER[if playing || flies { 0 } else if held { 1 } else if over.is_some() { 2 } else { 3 }]);
        }
    });
}

/// WebKit holds on to pictures the page has let go of for up to a minute, tens of megabytes of them, in case they are
/// shown again. The page itself decides which it holds, so WebKit is told to keep as little as it can. There is no
/// public call for this: where it is not found everything goes on as before, with more memory.
#[cfg(target_os = "macos")]
fn thrift(window: &WebviewWindow) {
    use objc2::{msg_send, runtime::AnyObject};
    use std::ffi::{c_char, c_void};
    const DEFAULT: *mut c_void = -2isize as *mut c_void; // RTLD_DEFAULT: look in everything that is loaded
    const VIEWER: u32 = 0; // kWKCacheModelDocumentViewer, the smallest there is
    unsafe extern "C" {
        fn dlsym(handle: *mut c_void, name: *const c_char) -> *mut c_void;
    }
    let _ = window.with_webview(|view| unsafe {
        let found = dlsym(DEFAULT, c"WKContextSetCacheModel".as_ptr());
        if found.is_null() {
            return;
        }
        let set: unsafe extern "C" fn(*mut AnyObject, u32) = std::mem::transmute(found);
        let config: *mut AnyObject = msg_send![view.inner() as *mut AnyObject, configuration];
        let pool: *mut AnyObject = msg_send![config, processPool];
        if !pool.is_null() {
            set(pool, VIEWER);
        }
    });
}

#[cfg(not(target_os = "macos"))]
fn thrift(_window: &WebviewWindow) {}

/// Hiding this app, as Command and H do in its settings, hides its other windows only: the cats stay. The menu has an item
/// for hiding them.
#[cfg(target_os = "macos")]
fn stays(window: &WebviewWindow) {
    use objc2::{msg_send, runtime::AnyObject};
    let _ = window.with_webview(|view| unsafe {
        let strip = view.ns_window() as *mut AnyObject;
        if !strip.is_null() {
            let _: () = msg_send![strip, setCanHide: false];
        }
    });
}

#[cfg(not(target_os = "macos"))]
fn stays(_window: &WebviewWindow) {}

/// The strip, still out of sight, and clicks go through it.
fn strip(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let window = WebviewWindowBuilder::new(app, STRIP_NAME, WebviewUrl::App("index.html".into()))
        .title("Purrlord")
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .focusable(false)
        .accept_first_mouse(true)
        .visible(false)
        .build()?;
    thrift(&window);
    #[cfg(windows)]
    {
        let at = window.hwnd()?.0 as isize;
        window.run_on_main_thread(move || win::settle(at as _))?; // nobody else may change how a window of that thread works
        win::heed(&window);
    }
    window.set_ignore_cursor_events(true)?;
    stays(&window);
    Ok(window)
}

/// Watches whether something fills the screen the cats are on, and takes the strip away while it does. On a Mac that has a
/// space of its own.
#[cfg(windows)]
fn make_room(app: AppHandle, shared: Arc<Shared>) {
    thread::spawn(move || {
        let mut screen = win::Full::new();
        loop {
            thread::sleep(Duration::from_secs(1));
            let Some([left, top, wide, tall, _]) = *shared.laid.lock().unwrap() else { continue };
            let full = screen.look([left + wide / 2.0, top + tall / 2.0]);
            if shared.full.swap(full, Ordering::Relaxed) != full {
                let on = !shared.hidden.load(Ordering::Relaxed) && !shared.cats.lock().unwrap().is_empty();
                if let Some(window) = app.get_webview_window(STRIP_NAME) {
                    show(&window, &shared, on);
                }
            }
        }
    });
}

fn main() {
    // A Mac brings the app that runs to the front by itself. Here the second one would put its cats over the first.
    #[cfg(windows)]
    let Some(bell) = win::alone() else { return };
    let shared = Arc::new(Shared::default());
    let builder = tauri::Builder::default();
    // Starting up must not take the keyboard away from whatever the user is typing in.
    #[cfg(target_os = "macos")]
    let builder = builder.activate_ignoring_other_apps(false).on_web_content_process_terminate(|page| mend::fell(page.app_handle(), page.label(), false));
    builder
        .manage(shared.clone())
        .invoke_handler(tauri::generate_handler![hello, moving, cats, curtain, grab, air, back, toy, things, go, note, photo::photo, profiles::family, profiles::household, profiles::amend, profiles::profile, settings::settings, settings::words, settings::choose, settings::ready, settings::shut])
        .setup(move |app| {
            // No Dock icon and no menu of its own: it lives in the menu bar.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            // What is kept between runs, each in a file of its own: "calm" or "lively", how much the tags say, where the
            // seats are, how large they are, which coding agents were turned on or off, the language, how many house cats there are, "on" or
            // "off" for news of a newer version and for the sessions in WSL, the keys that lead to who waits, and which screen
            // the cats are on.
            const KEPT: [&str; 11] = ["motion", "tags", "spread", "size", "tools", "language", "house", "news", "wsl", "keys", "screen"];
            let dir = app.path().app_config_dir().ok();
            let [kept, kept_tags, kept_spread, kept_size, kept_tools, kept_tongue, kept_house, kept_news, kept_wsl, kept_keys, kept_screen] = KEPT.map(|name| dir.as_ref().map(|dir| dir.join(name)));
            *shared.calm.lock().unwrap() = kept.as_ref().and_then(|file| std::fs::read_to_string(file).ok()).and_then(|said| match said.trim() {
                "calm" => Some(true),
                "lively" => Some(false),
                _ => None,
            });
            *shared.tags.lock().unwrap() = kept_tags.as_deref().map(Tags::kept).unwrap_or_default();
            *shared.spread.lock().unwrap() = kept_spread.as_deref().map(Spread::kept).unwrap_or_default();
            *shared.size.lock().unwrap() = kept_size.as_deref().map(Size::kept).unwrap_or_default();
            *shared.screen.lock().unwrap() = kept_screen.as_deref().and_then(Wanted::kept);
            *shared.tools.lock().unwrap() = kept_tools.as_deref().map(Tools::kept).unwrap_or_default();
            *shared.tongue.lock().unwrap() = kept_tongue.as_deref().map(Tongue::kept).unwrap_or_default();
            *shared.house.lock().unwrap() = kept_house.as_deref().map(House::kept).unwrap_or_default();
            for (choice, file) in [(&shared.news, &kept_news), (&shared.wsl, &kept_wsl)] {
                choice.store(file.as_ref().and_then(|file| std::fs::read_to_string(file).ok()).is_some_and(|said| said.trim() == "on"), Ordering::Relaxed);
            }
            let (wakes, woken) = mpsc::channel();

            // Before the page: it says at once how much its cats move and which furniture is up.
            app.manage(tray::Items::new(app.handle())?);

            let window = strip(app.handle())?;
            shared.lean.store(unplugged(), Ordering::Relaxed);
            place(&window, &shared);
            follow(app.handle().clone(), shared.clone());
            #[cfg(windows)]
            make_room(app.handle().clone(), shared.clone());

            let state = shared.clone();
            // What each item does. The windows have the same choices, and more, and ask for them by such names too.
            let chosen = move |app: &AppHandle, item: &str| {
                match item {
                    "toggle" => {
                        let hide = !state.hidden.load(Ordering::Relaxed);
                        state.hidden.store(hide, Ordering::Relaxed);
                        if let Some(strip) = app.get_webview_window(STRIP_NAME) {
                            show(&strip, &state, !hide && !state.cats.lock().unwrap().is_empty());
                        }
                    }
                    "tags-full" | "tags-brief" | "tags-mine" | "tags-none" => {
                        let Some(now) = Tags::asked(item) else { return };
                        *state.tags.lock().unwrap() = now;
                        if let Some(file) = &kept_tags {
                            now.keep(file);
                        }
                        let _ = app.emit("tags", now.name());
                    }
                    "motion" => {
                        let calm = !state.calm().unwrap_or(false);
                        *state.calmed.lock().unwrap() = Some(calm);
                        *state.calm.lock().unwrap() = Some(calm);
                        if let Some(file) = &kept {
                            let _ = file.parent().map(std::fs::create_dir_all);
                            let _ = std::fs::write(file, if calm { "calm" } else { "lively" });
                        }
                        let _ = app.emit("calm", calm);
                    }
                    // Also when it is the one they have: then all go back to their seats there.
                    "spread-left" | "spread-center" | "spread-right" | "spread-wide" => {
                        let Some(now) = Spread::asked(item) else { return };
                        *state.spread.lock().unwrap() = now;
                        if let Some(file) = &kept_spread {
                            now.keep(file);
                        }
                        let _ = app.emit("spread", now.name());
                    }
                    // The window grows with them, and `lay` tells the page.
                    "size-small" | "size-medium" | "size-large" => {
                        let Some(now) = Size::asked(item) else { return };
                        *state.size.lock().unwrap() = now;
                        if let Some(file) = &kept_size {
                            now.keep(file);
                        }
                        if let Some(strip) = app.get_webview_window(STRIP_NAME) {
                            place(&strip, &state);
                        }
                    }
                    // The cats of one that was turned off leave when the sessions are looked at next.
                    "tool-claude" | "tool-codex" | "tool-opencode" | "tool-gemini" => {
                        let Some(tool) = Tools::asked(item) else { return };
                        let now = {
                            let mut tools = state.tools.lock().unwrap();
                            tools.turn(tool);
                            *tools
                        };
                        if let Some(file) = &kept_tools {
                            now.keep(file);
                        }
                    }
                    // They come or leave when the sessions are looked at next.
                    "house-none" | "house-1" | "house-2" | "house-3" => {
                        let Some(now) = House::asked(item) else { return };
                        *state.house.lock().unwrap() = now;
                        if let Some(file) = &kept_house {
                            now.keep(file);
                        }
                    }
                    "news" => {
                        let on = !state.news.load(Ordering::Relaxed);
                        state.news.store(on, Ordering::Relaxed);
                        if let Some(file) = &kept_news {
                            let _ = file.parent().map(std::fs::create_dir_all);
                            let _ = std::fs::write(file, if on { "on" } else { "off" });
                        }
                        if on {
                            let _ = wakes.send(());
                        } else {
                            *state.newer.lock().unwrap() = None;
                            tray::sign(app, &state);
                        }
                    }
                    "wsl" => {
                        let on = !state.wsl.load(Ordering::Relaxed);
                        state.wsl.store(on, Ordering::Relaxed);
                        if let Some(file) = &kept_wsl {
                            let _ = file.parent().map(std::fs::create_dir_all);
                            let _ = std::fs::write(file, if on { "on" } else { "off" });
                        }
                    }
                    "newer" => news::open(),
                    _ if item.starts_with("screen-") => {
                        let id = item.trim_start_matches("screen-");
                        let now = state.screen.lock().unwrap().clone();
                        let next = Wanted::asked(id, &state.screens.lock().unwrap(), now.as_ref(), state.language());
                        if next.is_none() && id != "main" {
                            return; // it was unplugged a moment ago
                        }
                        if let Some(file) = &kept_screen {
                            match &next {
                                Some(next) => next.keep(file),
                                None => drop(std::fs::remove_file(file)),
                            }
                        }
                        *state.screen.lock().unwrap() = next;
                        if let Some(strip) = app.get_webview_window(STRIP_NAME) {
                            place(&strip, &state);
                        }
                    }
                    // Pressed, from wherever: see `keys`.
                    "next" => {
                        let next = state.waits.lock().unwrap().next();
                        return next.into_iter().for_each(|id| send(app, &state, id));
                    }
                    _ if item.starts_with("keys-") => state.keys.lock().unwrap().choose(app, item),
                    // Whether it worked is for the system to say: `now` in settings.rs asks it.
                    "login" => {
                        let (app, state) = (app.clone(), state.clone());
                        login::switch(move |other| {
                            if other {
                                settings::tell(&app, &state);
                            }
                        });
                    }
                    // The page makes it and hands it over, see `photo`.
                    "photo" => {
                        let _ = app.emit("photo", ());
                    }
                    "seats" => {
                        let _ = app.emit("seats", ());
                    }
                    // The page puts it up or takes it away, and says what is up then.
                    kind @ ("wheel" | "tower" | "bowl" | "basin" | "tower-up" | "tower-new" | "tower-old" | "wheel-up" | "wheel-new" | "wheel-ears" | "wheel-rope" | "wheel-old") => {
                        let _ = app.emit("thing", kind);
                    }
                    "settings" | "help" | "first" | profiles::NAME => settings::open(app, item),
                    "quit" => app.exit(0),
                    _ if item.starts_with(tray::GO) => return send(app, &state, item[tray::GO.len()..].to_string()),
                    _ => {
                        let Some(now) = Tongue::asked(item) else { return };
                        *state.tongue.lock().unwrap() = now;
                        if let Some(file) = &kept_tongue {
                            now.keep(file);
                        }
                        settings::speak(app, now.speaks());
                    }
                }
                tray::follow(app, &state);
                settings::tell(app, &state);
            };
            app.manage(settings::Chosen(Box::new(chosen)));
            shared.keys.lock().unwrap().start(app.handle(), kept_keys);
            tray::follow(app.handle(), &shared);
            // The menu bar takes the cat's outline and colours it itself; for the taskbar `win` does that.
            #[cfg(target_os = "macos")]
            let tray = TrayIconBuilder::with_id("purrlord").icon_templated(tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?);
            #[cfg(windows)]
            let tray = TrayIconBuilder::with_id("purrlord").icon(win::cat());
            #[cfg(not(any(target_os = "macos", windows)))]
            let tray = TrayIconBuilder::with_id("purrlord").icon(tauri::image::Image::from_bytes(include_bytes!("../icons/32x32.png"))?);
            tray.tooltip("Purrlord")
                .menu(&app.state::<tray::Items>().menu)
                .on_menu_event(|app, event| (app.state::<settings::Chosen>().0)(app, event.id.as_ref()))
                .build(app)?;
            // Whoever starts it once more is looking for it: the cat in the taskbar may be out of sight.
            #[cfg(windows)]
            {
                let app = app.handle().clone();
                thread::spawn(move || {
                    while bell.rings() {
                        settings::open(&app, "settings");
                    }
                });
            }

            // PURRLORD_DEMO shows four made-up sessions going through every state instead of the real ones.
            let pretend = std::env::var_os("PURRLORD_DEMO").is_some();
            if !pretend && dir.is_some_and(|dir| settings::first_time(&dir, &KEPT)) {
                settings::open(app.handle(), "first");
            }
            if !pretend {
                let (app, state) = (app.handle().clone(), shared.clone());
                thread::spawn({
                    let (app, state) = (app.clone(), state.clone());
                    move || login::starts().then(|| settings::tell(&app, &state))
                });
                thread::spawn(move || news::watch(app, state, woken));
            }
            let state = shared.clone();
            let handle = app.handle().clone();
            thread::spawn(move || {
                let mut watcher = Watcher::new();
                let mut home = Home::default();
                let started = Instant::now();
                let mut last: Option<Scan> = None;
                let mut watched = [true; 4];
                #[cfg(windows)]
                let mut sign = win::Sign::new();
                for round in 0u64.. {
                    // Chosen in the settings, or a coding agent has just left its first records.
                    let on = state.tools.lock().unwrap().on();
                    if on != watched {
                        watched = on;
                        for (tool, on) in Tool::ALL.into_iter().zip(on) {
                            watcher.watch(tool, on);
                        }
                        settings::tell(&handle, &state);
                    }
                    #[cfg(windows)]
                    watcher.inside(state.wsl.load(Ordering::Relaxed));
                    let all = if pretend {
                        let cats = demo(started.elapsed().as_secs());
                        Scan { asking: asking(&cats), cats, unread: 0 }
                    } else {
                        watcher.everyone()
                    };
                    let mut led = state.waits.lock().unwrap().follow(&all.cats);
                    let cats = crowd(all.cats, MOST);
                    let cats = if pretend { cats } else { home.with(cats, *state.house.lock().unwrap(), Instant::now()) };
                    let now = Scan { cats, ..all };
                    if last.as_ref() != Some(&now) {
                        if last.as_ref().map(|last| &last.cats) != Some(&now.cats) {
                            *state.cats.lock().unwrap() = now.cats.clone();
                            if let (false, Some(window)) = (now.cats.is_empty(), handle.get_webview_window(STRIP_NAME)) {
                                show(&window, &state, !state.hidden.load(Ordering::Relaxed));
                            }
                            let _ = handle.emit("cats", &now.cats);
                        }
                        // Next to the menu bar icon: how many sessions cannot go on until you answer. Sessions
                        // that have no seat count too. A report does not; those are in the menu.
                        state.asking.store(now.asking, Ordering::Relaxed);
                        tray::sign(&handle, &state);
                        led |= state.unread.swap(now.unread, Ordering::Relaxed) != now.unread;
                        last = Some(now);
                    }
                    if led {
                        tray::lead(&handle);
                    } else {
                        tray::again(&handle);
                    }
                    #[cfg(windows)]
                    if let (Some(tray), Some(last)) = (handle.tray_by_id("purrlord"), &last) {
                        sign.say(&tray, last.asking);
                    }
                    if round % 5 == 4 {
                        if let Some(window) = handle.get_webview_window(STRIP_NAME) {
                            place(&window, &state); // a screen was plugged in or the Dock moved
                        }
                        let lean = unplugged();
                        if state.lean.swap(lean, Ordering::Relaxed) != lean {
                            let _ = handle.emit("lean", lean);
                        }
                    }
                    thread::sleep(if pretend { Duration::from_millis(500) } else { EVERY });
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Purrlord could not start")
        .run(|_app, _event| {
            if let tauri::RunEvent::Exit = _event {
                login::settles();
            }
            // It was opened again while it runs. Whoever does that cannot find it, or its icon has no room in the menu bar.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                settings::open(_app, "settings");
            }
            // The strip goes and comes back when WebView2 has died. Without any window the app would end.
            #[cfg(windows)]
            if let tauri::RunEvent::ExitRequested { code: None, api, .. } = _event {
                if _app.state::<Arc<Shared>>().fallen.load(Ordering::Relaxed) {
                    api.prevent_exit();
                }
            }
        });
}
