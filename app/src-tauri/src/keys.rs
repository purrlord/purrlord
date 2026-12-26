//! The keys that lead to whoever has waited longest, from whatever app is in front. They are off until somebody presses
//! some of their own choice in the settings.
//!
//! The system is asked for these keys and tells the app when they are pressed. No other key is ever heard of, so a Mac
//! wants no permission for it, as it would for an app that listens to the whole keyboard. It is one call on each system,
//! and a crate for it would bring everything it needs for media keys and other systems along.

use crate::settings::Chosen;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

/// The keys that are held down with another, by the names the settings have for them.
const HELD: [&str; 4] = ["ctrl", "alt", "shift", "meta"];

/// Some of `HELD`, and a letter, a digit or one of F1 to F12.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Keys {
    held: [bool; 4],
    /// Which key it is, by the number Windows has for what an American keyboard has there. A Mac goes by the place.
    place: u8,
    /// And what this keyboard has there, by the same numbers. Windows goes by that, and people do.
    sign: u8,
}

/// The places that have a letter on some keyboards and none on an American one, and their numbers.
const BESIDE: [(&str, u8); 7] = [("Semicolon", 186), ("Comma", 188), ("Period", 190), ("Slash", 191), ("BracketLeft", 219), ("BracketRight", 221), ("Quote", 222)];

/// The number of a key, by the name the page has for its place: `KeyJ`, `Digit1`, `F5`.
fn numbered(code: &str) -> Option<u8> {
    let one = |rest: &str, fits: fn(&u8) -> bool| Some(rest.as_bytes()).filter(|rest| rest.len() == 1).map(|rest| rest[0]).filter(fits);
    if let Some(letter) = code.strip_prefix("Key") {
        one(letter, u8::is_ascii_uppercase)
    } else if let Some(digit) = code.strip_prefix("Digit") {
        one(digit, u8::is_ascii_digit)
    } else {
        let beside = BESIDE.into_iter().find(|(name, _)| *name == code).map(|(_, number)| number);
        beside.or_else(|| (1..=12).find(|n| code == format!("F{n}")).map(|n| b'o' + n)) // F1 is 112
    }
}

/// What is written on the key of this number.
fn written(number: u8) -> String {
    if number > b'Z' { format!("F{}", number - b'o') } else { char::from(number).to_string() }
}

impl Keys {
    /// Reads what the settings heard, or what was kept: `ctrl+alt+KeyJ+74`. The number is that of the sign on the key.
    /// `None` when there is a key among them that will not do.
    fn read(said: &str) -> Option<Keys> {
        let mut parts: Vec<&str> = said.trim().split('+').collect();
        let sign = parts.pop()?.parse().ok()?;
        let place = numbered(parts.pop()?)?;
        let held = HELD.map(|name| parts.contains(&name));
        let sign = match (place, sign) {
            (b'0'..=b'9' | b'p'..=b'{', _) => place, // where digits come with Shift, the number is that of the other sign
            (_, b'A'..=b'Z') => sign,
            (b'A'..=b'Z', 0 | 229) => place, // a language is on that does not write in these letters
            _ => return None,
        };
        (held.iter().filter(|is| **is).count() == parts.len()).then_some(Keys { held, place, sign })
    }

    fn kept(self) -> String {
        let code = match (self.place, BESIDE.into_iter().find(|(_, number)| *number == self.place)) {
            (_, Some((name, _))) => name.to_string(),
            (b'A'..=b'Z', _) => format!("Key{}", written(self.place)),
            (b'0'..=b'9', _) => format!("Digit{}", written(self.place)),
            _ => written(self.place),
        };
        let held = HELD.iter().zip(self.held).filter(|(_, is)| *is).map(|(name, _)| format!("{name}+"));
        held.collect::<String>() + &format!("{code}+{}", self.sign)
    }

    /// Two are held at least, and one of them is Control or Command. With fewer the keys are taken from every app that has
    /// them, as Command and C are, or they write a letter.
    fn enough(self) -> bool {
        let [ctrl, _, _, meta] = self.held;
        (ctrl || meta) && self.held.iter().filter(|is| **is).count() > 1
    }

    /// As the system writes them.
    pub fn said(self) -> String {
        let (names, between) = if cfg!(target_os = "macos") { (["⌃", "⌥", "⇧", "⌘"], "") } else { (["Ctrl", "Alt", "Shift", "Win"], "+") };
        let held = names.into_iter().zip(self.held).filter(|(_, is)| *is).map(|(name, _)| name.to_string());
        held.chain([written(self.sign)]).collect::<Vec<_>>().join(between)
    }
}

/// The keys as they are chosen, and what the settings show of that.
#[derive(Default)]
pub struct Shortcut {
    keys: Option<Keys>,
    /// While this is there they work.
    held: Option<system::Held>,
    /// The settings wait for somebody to press some. The ones there were do not work meanwhile, or pressing them again
    /// would lead away from the settings.
    pub listens: bool,
    /// Why the ones that were pressed will not do, `few` or `taken`. Those that were kept may be taken as well: another
    /// app was there first this time.
    pub refused: Option<&'static str>,
    file: Option<PathBuf>,
}

impl Shortcut {
    /// Takes up the ones that were kept in this file.
    pub fn start(&mut self, app: &AppHandle, file: Option<PathBuf>) {
        self.keys = file.as_deref().and_then(kept);
        self.file = file;
        self.work(app);
    }

    /// Does what the settings ask for, by the name they have for it: to wait for keys, to leave it as it was, to have none,
    /// or to take these.
    pub fn choose(&mut self, app: &AppHandle, what: &str) {
        match what {
            "keys-wait" => {
                (self.held, self.listens, self.refused) = (None, true, None);
            }
            "keys-back" if self.listens => {
                (self.listens, self.refused) = (false, None);
                self.work(app);
            }
            "keys-off" => {
                (self.keys, self.held, self.listens, self.refused) = (None, None, false, None);
                self.file.as_deref().map(std::fs::remove_file);
            }
            _ if self.listens => {
                let Some(keys) = what.strip_prefix("keys-").and_then(Keys::read).filter(|keys| keys.enough()) else {
                    self.refused = Some("few");
                    return;
                };
                let before = self.keys.replace(keys);
                self.work(app);
                if self.held.is_none() {
                    self.keys = before; // and it goes on waiting for others
                    return;
                }
                self.listens = false;
                if let Some(file) = &self.file {
                    let _ = file.parent().map(std::fs::create_dir_all);
                    let _ = std::fs::write(file, keys.kept());
                }
            }
            _ => {}
        }
    }

    /// Asks the system for them.
    fn work(&mut self, app: &AppHandle) {
        self.held = None; // the ones before go first: they may be the same
        let Some(keys) = self.keys else { return };
        let app = app.clone();
        self.held = system::hold(keys, move || (app.state::<Chosen>().0)(&app, "next"));
        self.refused = self.held.is_none().then_some("taken");
    }

    pub fn said(&self) -> Option<String> {
        self.keys.map(Keys::said)
    }
}

/// The ones in this file.
fn kept(file: &Path) -> Option<Keys> {
    Keys::read(&std::fs::read_to_string(file).ok()?).filter(|keys| keys.enough())
}

/// Carbon is old, but this part of it is not deprecated, and there is nothing newer that does without a permission.
#[cfg(target_os = "macos")]
mod system {
    use super::Keys;
    use std::ffi::c_void;
    use std::ptr::{null, null_mut};
    use std::sync::{Mutex, Once};

    #[repr(C)]
    struct Kind {
        class: u32,
        kind: u32,
    }

    #[repr(C)]
    struct Id {
        app: u32,
        id: u32,
    }

    type Handler = extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> i32;

    #[link(name = "Carbon", kind = "framework")]
    unsafe extern "C" {
        safe fn GetApplicationEventTarget() -> *mut c_void;
        fn InstallEventHandler(target: *mut c_void, handler: Handler, many: usize, kinds: *const Kind, data: *const c_void, installed: *mut *mut c_void) -> i32;
        fn RegisterEventHotKey(place: u32, held: u32, id: Id, target: *mut c_void, options: u32, key: *mut *mut c_void) -> i32;
        fn UnregisterEventHotKey(key: *mut c_void) -> i32;
    }

    /// The class 'keyb', and in it the one that such keys were pressed.
    const PRESSED: Kind = Kind { class: 0x6b65_7962, kind: 5 };
    /// Nobody else hears of them then, and it fails if somebody else has them in this way.
    const EXCLUSIVE: u32 = 1;
    /// What Control, Option, Shift and Command are here.
    const HELD: [u32; 4] = [1 << 12, 1 << 11, 1 << 9, 1 << 8];
    /// The places of A to Z, 0 to 9 and F1 to F12.
    const LETTERS: [u8; 26] = [0x00, 0x0b, 0x08, 0x02, 0x0e, 0x03, 0x05, 0x04, 0x22, 0x26, 0x28, 0x25, 0x2e, 0x2d, 0x1f, 0x23, 0x0c, 0x0f, 0x01, 0x11, 0x20, 0x09, 0x0d, 0x07, 0x10, 0x06];
    const DIGITS: [u8; 10] = [0x1d, 0x12, 0x13, 0x14, 0x15, 0x17, 0x16, 0x1a, 0x1c, 0x19];
    const LARGE: [u8; 12] = [0x7a, 0x78, 0x63, 0x76, 0x60, 0x61, 0x62, 0x64, 0x65, 0x6d, 0x67, 0x6f];

    static DOES: Mutex<Option<Box<dyn Fn() + Send>>> = Mutex::new(None);

    extern "C" fn pressed(_call: *mut c_void, _event: *mut c_void, _data: *mut c_void) -> i32 {
        if let Some(does) = &*DOES.lock().unwrap() {
            does();
        }
        0
    }

    pub struct Held(*mut c_void);

    // It is made and let go of on the main thread.
    unsafe impl Send for Held {}

    /// Has `does` done whenever they are pressed, for as long as what comes back is there. `None` if somebody has them.
    pub fn hold(keys: Keys, does: impl Fn() + Send + 'static) -> Option<Held> {
        static ONCE: Once = Once::new();
        ONCE.call_once(|| unsafe {
            InstallEventHandler(GetApplicationEventTarget(), pressed, 1, &PRESSED, null(), null_mut());
        });
        *DOES.lock().unwrap() = Some(Box::new(does));
        let held = HELD.into_iter().zip(keys.held).filter(|(_, is)| *is).map(|(bit, _)| bit).sum();
        let mut key = null_mut();
        let done = unsafe { RegisterEventHotKey(place(keys.place), held, Id { app: 0x7075_7272, id: 1 }, GetApplicationEventTarget(), EXCLUSIVE, &mut key) };
        (done == 0 && !key.is_null()).then_some(Held(key))
    }

    /// The number a Mac has for the place of a key.
    pub fn place(number: u8) -> u32 {
        u32::from(match number {
            b'A'..=b'Z' => LETTERS[usize::from(number - b'A')],
            b'0'..=b'9' => DIGITS[usize::from(number - b'0')],
            b'p'..=b'{' => LARGE[usize::from(number - b'p')],
            186 => 0x29,
            188 => 0x2b,
            190 => 0x2f,
            191 => 0x2c,
            219 => 0x21,
            221 => 0x1e,
            _ => 0x27,
        })
    }

    impl Drop for Held {
        fn drop(&mut self) {
            unsafe { UnregisterEventHotKey(self.0) };
        }
    }
}

/// Windows tells the thread that asked, so there is one that does nothing else.
#[cfg(windows)]
mod system {
    use super::Keys;
    use std::ptr::null_mut;
    use std::sync::mpsc;
    use std::thread::{self, JoinHandle};
    use windows_sys::Win32::System::Threading::GetCurrentThreadId;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN};
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetMessageW, PostThreadMessageW, WM_HOTKEY, WM_QUIT};

    const HELD: [u32; 4] = [MOD_CONTROL, MOD_ALT, MOD_SHIFT, MOD_WIN];

    pub struct Held {
        thread: u32,
        ends: Option<JoinHandle<()>>,
    }

    /// Has `does` done whenever they are pressed, for as long as what comes back is there. `None` if somebody has them.
    pub fn hold(keys: Keys, does: impl Fn() + Send + 'static) -> Option<Held> {
        let held = HELD.into_iter().zip(keys.held).filter(|(_, is)| *is).fold(MOD_NOREPEAT, |all, (bit, _)| all | bit);
        let (tell, told) = mpsc::channel();
        let ends = thread::spawn(move || unsafe {
            let done = RegisterHotKey(null_mut(), 1, held, keys.sign.into()) != 0;
            let _ = tell.send(done.then(|| GetCurrentThreadId()));
            if !done {
                return;
            }
            let mut message = std::mem::zeroed();
            while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {
                if message.message == WM_HOTKEY {
                    does();
                }
            }
            UnregisterHotKey(null_mut(), 1);
        });
        let thread = told.recv().ok().flatten()?;
        Some(Held { thread, ends: Some(ends) })
    }

    impl Drop for Held {
        fn drop(&mut self) {
            unsafe { PostThreadMessageW(self.thread, WM_QUIT, 0, 0) };
            let _ = self.ends.take().map(JoinHandle::join); // they are free after that
        }
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
mod system {
    pub struct Held;

    pub fn hold(_keys: super::Keys, _does: impl Fn() + Send + 'static) -> Option<Held> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(said: &str) -> Keys {
        Keys::read(said).unwrap_or_else(|| panic!("{said}"))
    }

    #[test]
    fn keys_are_the_same_after_a_restart() {
        for said in ["ctrl+alt+KeyJ+74", "ctrl+alt+shift+meta+Digit0+48", "shift+meta+F12+123", "ctrl+shift+F1+112"] {
            assert_eq!(read(said).kept(), said);
            assert!(read(said).enough());
        }
        let file = std::env::temp_dir().join(format!("purrlord-keys-{}", std::process::id()));
        assert_eq!(kept(&file), None, "none at first");
        std::fs::write(&file, "ctrl+alt+KeyJ+74\n").unwrap();
        assert_eq!(kept(&file), Some(read("ctrl+alt+KeyJ+74")));
        std::fs::write(&file, "meta+KeyC+67").unwrap();
        assert_eq!(kept(&file), None, "nobody can copy any more with these");
        std::fs::remove_file(file).unwrap();
    }

    #[test]
    fn some_keys_will_not_do() {
        for said in ["", "+", "KeyJ", "74", "ctrl+alt+Keyj+74", "ctrl+alt+Key+74", "ctrl+alt+KeyJJ+74", "ctrl+alt+KeyÄ+74", "ctrl+alt+Digit10+49", "ctrl+alt+F13+124", "ctrl+alt+F0+111", "ctrl+alt+Comma+188", "ctrl+fn+KeyJ+74", "ctrl+ctrl+KeyJ+74"] {
            assert_eq!(Keys::read(said), None, "{said}");
        }
        for said in ["KeyJ+74", "ctrl+KeyC+67", "meta+KeyC+67", "shift+KeyJ+74", "alt+shift+KeyJ+74", "F5+116"] {
            assert!(!read(said).enough(), "{said}");
        }
    }

    #[test]
    fn a_key_has_a_place_and_a_sign() {
        let french = read("ctrl+alt+KeyQ+65");
        assert_eq!((french.place, french.sign), (b'Q', b'A'), "a French keyboard has an A there");
        assert_eq!(read(&french.kept()), french);
        let other = read("ctrl+shift+Semicolon+77");
        assert_eq!((other.place, other.sign), (186, b'M'), "and its M is where an American one has none");
        assert_eq!(read(&other.kept()), other);
        assert_eq!(Keys::read("ctrl+shift+KeyM+188"), None, "it has a comma where the M is");
        assert_eq!(read("ctrl+alt+Digit1+55").sign, b'1', "a digit stands with another sign there, and is still the digit");
        for unknown in ["229", "0"] {
            assert_eq!(read(&format!("ctrl+alt+KeyJ+{unknown}")).sign, b'J', "a language is on that does not write in letters");
        }
        for wrong in ["999", "x", "", "49"] {
            assert_eq!(Keys::read(&format!("ctrl+alt+KeyJ+{wrong}")), None, "{wrong}");
        }
        let said = [french.said(), read("ctrl+alt+shift+meta+F12+123").said(), read("shift+meta+Digit7+55").said()];
        assert_eq!(said, if cfg!(target_os = "macos") { ["⌃⌥A", "⌃⌥⇧⌘F12", "⇧⌘7"] } else { ["Ctrl+Alt+A", "Ctrl+Alt+Shift+Win+F12", "Shift+Win+7"] });
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_mac_has_numbers_of_its_own() {
        let all: Vec<u8> = (b'A'..=b'Z').chain(b'0'..=b'9').chain(112..=123).chain(BESIDE.map(|(_, number)| number)).collect();
        let places: std::collections::HashSet<u32> = all.iter().map(|number| system::place(*number)).collect();
        assert_eq!(places.len(), all.len(), "no two are in one place");
        assert_eq!([b'A', b'J', b'Z', b'0', b'5', b'6', 112, 123].map(system::place), [0x00, 0x26, 0x06, 0x1d, 0x17, 0x16, 0x7a, 0x6f]);
    }

    #[cfg(windows)]
    #[test]
    fn nobody_gets_keys_that_somebody_has() {
        use windows_sys::Win32::Foundation::{GetLastError, ERROR_REQUIRES_INTERACTIVE_WINDOWSTATION};
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey};
        // Where nobody sits at a screen, as over ssh, Windows gives no keys to anybody.
        unsafe {
            if RegisterHotKey(std::ptr::null_mut(), 9, 7, 121) == 0 && GetLastError() == ERROR_REQUIRES_INTERACTIVE_WINDOWSTATION {
                return println!("not tried: there is no desktop here");
            }
            UnregisterHotKey(std::ptr::null_mut(), 9);
        }
        let keys = read("ctrl+alt+shift+F11+122");
        let first = system::hold(keys, || {});
        assert!(first.is_some());
        assert!(system::hold(keys, || {}).is_none(), "they are taken");
        drop(first);
        assert!(system::hold(keys, || {}).is_some(), "and free again");
    }
}
