//! Whether the app opens by itself when somebody logs in. It is off until it is turned on, in the settings or in the
//! introduction. The system has a list of what it opens then, and the app keeps nothing of its own about it: it can be
//! taken off that list without the app, so the list is asked every time. A Mac can take seconds to answer. So it is never
//! asked where a window or the cats would wait for it: what is `known` is shown at once, and put right when the answer is
//! there.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use system::{again, on, turn};

/// What the system said last, or what somebody has chosen since.
struct Known {
    on: bool,
    /// So many times the switch was used that the system has not been told of yet.
    untold: usize,
}

impl Known {
    /// Somebody used the switch. Returns what the system is to be told.
    fn used(&mut self) -> bool {
        self.untold += 1;
        self.on = !self.on;
        self.on
    }

    /// The system has answered. Returns whether that is news. While it has not been told of a use of the switch its answer is
    /// from before that, and the switch would jump back: whoever tells it asks again.
    fn heard(&mut self, on: bool) -> bool {
        let news = self.untold == 0 && self.on != on;
        self.on ^= news;
        news
    }
}

static KNOWN: Mutex<Known> = Mutex::new(Known { on: false, untold: 0 });
/// The system hears one thing at a time, or an old answer could come after a new one.
static TURN: Mutex<()> = Mutex::new(());

pub fn known() -> bool {
    KNOWN.lock().unwrap().on
}

/// Asks the system, however long that takes. Returns whether it is another way than was known.
pub fn asks() -> bool {
    let _turn = TURN.lock().unwrap();
    let is = on();
    KNOWN.lock().unwrap().heard(is)
}

/// The app has started. Returns the same.
pub fn starts() -> bool {
    {
        let _turn = TURN.lock().unwrap();
        again();
    }
    asks()
}

/// Somebody used the switch: it is taken to be so at once, and `then` hears whether the system thinks otherwise.
pub fn switch(then: impl FnOnce(bool) + Send + 'static) {
    let to = KNOWN.lock().unwrap().used();
    std::thread::spawn(move || {
        {
            let _turn = TURN.lock().unwrap();
            turn(to);
            KNOWN.lock().unwrap().untold -= 1;
        }
        then(asks());
    });
}

/// The app is about to end. The system may still have to be told what the switch was used for: that comes first, unless it
/// takes too long.
pub fn settles() {
    const MOST: Duration = Duration::from_secs(3);
    let asked = Instant::now();
    while KNOWN.lock().unwrap().untold > 0 && asked.elapsed() < MOST {
        std::thread::sleep(Duration::from_millis(20));
    }
}

/// The login items of a Mac, with the app itself as one of them. The Mac tells apps apart by the name in their signature.
/// `signingIdentity` in tauri.conf.json gives every build the same one. Without it a build has a name nobody else has, and
/// the one it took the place of would stay on the list.
#[cfg(target_os = "macos")]
mod system {
    use objc2::msg_send;
    use objc2::rc::{autoreleasepool, Retained};
    use objc2::runtime::{AnyClass, AnyObject, Bool};

    #[link(name = "ServiceManagement", kind = "framework")]
    unsafe extern "C" {}

    // What SMAppServiceStatus calls them.
    const ENABLED: isize = 1;
    const REQUIRES_APPROVAL: isize = 2;

    fn status(own: &AnyObject) -> isize {
        unsafe { msg_send![own, status] }
    }

    /// Does something with the login item that stands for the app.
    fn item<T: Default>(does: impl FnOnce(&AnyClass, &AnyObject) -> T) -> T {
        autoreleasepool(|_| {
            let Some(services) = AnyClass::get(c"SMAppService") else { return T::default() };
            let own: Option<Retained<AnyObject>> = unsafe { msg_send![services, mainAppService] };
            own.map(|own| does(services, &own)).unwrap_or_default()
        })
    }

    pub fn on() -> bool {
        item(|_, own| status(own) == ENABLED)
    }

    pub fn turn(on: bool) {
        // Why it did not work is not asked: whoever used the switch sees that it went back.
        let why = std::ptr::null_mut::<*mut AnyObject>();
        item(|services, own| unsafe {
            let _: Bool = if on { msg_send![own, registerAndReturnError: why] } else { msg_send![own, unregisterAndReturnError: why] };
            // It was forbidden in the System Settings, and only there it can be allowed again.
            if on && status(own) == REQUIRES_APPROVAL {
                let _: () = msg_send![services, openSystemSettingsLoginItems];
            }
        });
    }

    /// The app has started. If it is on the list, the list hears where the app is now: it may have been moved, or be a newer
    /// one in the place of another.
    pub fn again() {
        if on() {
            turn(true);
        }
    }
}

/// What Windows starts for whoever logs in: a list of names in the registry, each with a command.
#[cfg(windows)]
mod system {
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::null_mut;
    use windows_sys::core::{w, PCWSTR};
    use windows_sys::Win32::System::Registry::{RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_BINARY, RRF_RT_REG_SZ};

    const LIST: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    /// What was turned off in the settings of Windows or in its Task Manager stays on the list and is noted here. The first
    /// byte is odd then.
    const TURNED: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run");
    /// The uninstaller takes the one with the name of the app off the list.
    const OWN: Entry = Entry(w!("Purrlord"));

    struct Entry(PCWSTR);

    impl Entry {
        fn listed(&self) -> bool {
            unsafe { RegGetValueW(HKEY_CURRENT_USER, LIST, self.0, RRF_RT_REG_SZ, null_mut(), null_mut(), null_mut()) == 0 }
        }

        fn turned_off(&self) -> bool {
            let (mut said, mut long) = ([0u8; 64], 64);
            unsafe { RegGetValueW(HKEY_CURRENT_USER, TURNED, self.0, RRF_RT_REG_BINARY, null_mut(), said.as_mut_ptr().cast(), &mut long) == 0 && said[0] % 2 == 1 }
        }

        fn on(&self) -> bool {
            self.listed() && !self.turned_off()
        }

        /// Puts it on the list, with where the app is now.
        fn list(&self) {
            let Ok(app) = std::env::current_exe() else { return };
            let quote = u16::from(b'"');
            let command: Vec<u16> = std::iter::once(quote).chain(app.as_os_str().encode_wide()).chain([quote, 0]).collect();
            unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, LIST, self.0, REG_SZ, command.as_ptr().cast(), (command.len() * 2) as u32) };
        }

        fn turn(&self, on: bool) {
            unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, TURNED, self.0) };
            if on {
                self.list();
            } else {
                unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, LIST, self.0) };
            }
        }

        fn again(&self) {
            if self.listed() {
                self.list();
            }
        }
    }

    pub fn on() -> bool {
        OWN.on()
    }

    pub fn turn(on: bool) {
        OWN.turn(on);
    }

    /// The app has started. If it is on the list, the list hears where the app is now: it may have been moved. What was
    /// turned off stays off.
    pub fn again() {
        OWN.again();
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        /// The command on the list.
        fn command(entry: &Entry) -> Option<String> {
            let (mut said, mut long) = ([0u16; 1024], 2048);
            let found = unsafe { RegGetValueW(HKEY_CURRENT_USER, LIST, entry.0, RRF_RT_REG_SZ, null_mut(), said.as_mut_ptr().cast(), &mut long) } == 0;
            found.then(|| String::from_utf16_lossy(&said[..long as usize / 2 - 1]))
        }

        fn write(key: PCWSTR, entry: &Entry, kind: u32, bytes: &[u8]) {
            assert_eq!(unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, key, entry.0, kind, bytes.as_ptr().cast(), bytes.len() as u32) }, 0);
        }

        /// With a name of its own: whether the app itself is on the list is nobody's business here.
        #[test]
        fn windows_is_told_and_asked() {
            use windows_sys::Win32::System::Registry::REG_BINARY;
            let entry = Entry(w!("Purrlord test"));
            let here = format!("\"{}\"", std::env::current_exe().unwrap().display());
            entry.turn(false);
            entry.again();
            assert_eq!((entry.on(), command(&entry)), (false, None), "nobody turned it on");
            entry.turn(true);
            assert_eq!((entry.on(), command(&entry)), (true, Some(here.clone())));

            write(TURNED, &entry, REG_BINARY, &[3, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
            assert!(!entry.on(), "turned off in the Task Manager");
            let old: Vec<u8> = "\"C:\\old\\purrlord.exe\"\0".encode_utf16().flat_map(u16::to_le_bytes).collect();
            write(LIST, &entry, REG_SZ, &old);
            entry.again();
            assert_eq!((entry.on(), command(&entry)), (false, Some(here.clone())), "it was moved, and is still off");
            write(TURNED, &entry, REG_BINARY, &[2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
            assert!(entry.on(), "and on again there");
            write(TURNED, &entry, REG_BINARY, &[3, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
            entry.turn(true);
            assert!(entry.on(), "turned on here after it was turned off there");

            entry.turn(false);
            assert_eq!((entry.on(), entry.turned_off(), command(&entry)), (false, false, None), "nothing is left");
        }
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
mod system {
    pub fn on() -> bool {
        false
    }

    pub fn turn(_on: bool) {}

    pub fn again() {}
}

#[cfg(test)]
mod tests {
    use super::Known;

    #[test]
    fn an_answer_from_before_the_switch_was_used_does_not_turn_it_back() {
        let mut known = Known { on: false, untold: 0 };
        assert!(!known.heard(false));
        assert!(known.used(), "it is to be on");
        assert!(!known.heard(false) && known.on, "somebody asked before that");
        assert!(!known.used(), "and off again");
        known.untold -= 1; // the system was told of the first
        assert!(!known.heard(true) && !known.on);
        known.untold -= 1;
        assert!(!known.heard(false) && !known.on);
        assert!(known.heard(true) && known.on, "it was turned on in the settings of the system");
    }

    /// Only asked, not told: a test has no business among the login items. It is no app, so it is not there.
    #[cfg(target_os = "macos")]
    #[test]
    fn a_mac_can_be_asked() {
        assert!(!super::on());
        super::again();
        assert!(!super::on(), "starting it puts nothing there");
    }
}
