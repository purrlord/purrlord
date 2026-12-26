//! The sessions that run in WSL, a Linux inside Windows. The computer may have several of these systems.
//!
//! Windows shows the files of such a system under `\\wsl.localhost\<name>`, so its records are read like all others. But
//! two things must not happen, for a system that runs takes a gigabyte of memory or two:
//!
//! - WSL turns a system off soon after nobody uses it any more, and one that is looked at is used. So it is looked at
//!   only while somebody else is there: for every terminal and every editor in a system, WSL runs a `wslhost.exe` with
//!   the number of that system in its command line. There is none in a system that may not start programs of Windows,
//!   so the sessions in there get no cats. Nor do those of another user than the one a new terminal belongs to.
//! - Windows starts a system that is off for whoever looks there, and also one that is turned off right then. That is
//!   done by a `wsl.exe`, and it can be seen for 50 ms and more before the files are gone. So it is looked for again and
//!   again while the files are read, which takes next to nothing. That leaves one that goes off by itself, as after
//!   `poweroff`, and a file that takes longer than those 50 ms. When that falls together, the system starts once more
//!   and is off again soon after. That is rare, but nobody should have to find out why, so all of this is off until
//!   somebody turns it on.
//!
//! A file from there takes milliseconds to read, and may take for ever when the system hangs. The thread is one of its
//! own also for that, and the cats of the other sessions do not wait for it.

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

/// Whether nothing more may be read, because the files are in a system that is about to go. To be asked again before each
/// thing that takes longer than a few ms.
pub fn going(system: &Option<PathBuf>) -> bool {
    system.is_some() && ending()
}

/// Whether this process in the system with these files is still a Claude Code. When a process was started is not
/// asked: the clock in there stands still while the computer sleeps.
pub fn alive(root: &Path, pid: u32) -> bool {
    !ending() && fs::read(root.join("proc").join(pid.to_string()).join("cmdline")).is_ok_and(|line| claude(&String::from_utf8_lossy(&line)))
}

/// Whether a process with these arguments is a Claude Code, and not just an editor with a file of its: after a restart
/// of the system the same numbers are given out again.
fn claude(line: &str) -> bool {
    let mut args = line.split('\0');
    let (program, first) = (args.next().unwrap_or_default(), args.next().unwrap_or_default());
    let name = |path: &str| path.rsplit('/').next().unwrap_or_default().to_string();
    name(program).starts_with("claude") || program.contains("/claude/versions/") || ["node", "bun"].contains(&name(program).as_str()) && (name(first) == "claude" || first.contains("/claude-code/"))
}

/// The files that somebody has locked with `flock`, by their numbers. `None` when the system does not say.
pub fn locked(root: &Path) -> Option<HashSet<u64>> {
    fs::read_to_string(root.join("proc").join("locks")).ok().map(|text| numbers(&text))
}

/// A line is like "1: FLOCK  ADVISORY  WRITE 1234 08:01:5678 0 EOF", with the file's number after the last colon.
fn numbers(locks: &str) -> HashSet<u64> {
    locks.lines().filter(|line| line.contains(" FLOCK ")).filter_map(|line| line.split_whitespace().rev().nth(2)?.rsplit(':').next()?.parse().ok()).collect()
}

/// Whether this file is one of them. When the system is about to go, none is.
pub fn held(path: &Path, locked: Option<&HashSet<u64>>) -> Option<bool> {
    if ending() {
        return Some(false);
    }
    Some(locked?.contains(&number(path)?))
}

/// The number a file has in its own system.
#[cfg(windows)]
fn number(path: &Path) -> Option<u64> {
    use std::os::windows::{fs::OpenOptionsExt, io::AsRawHandle};
    use windows_sys::Win32::Storage::FileSystem::{GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_READ_ATTRIBUTES};
    let file = fs::OpenOptions::new().access_mode(FILE_READ_ATTRIBUTES).open(path).ok()?;
    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    (unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } != 0).then_some((info.nFileIndexHigh as u64) << 32 | info.nFileIndexLow as u64)
}

#[cfg(unix)]
fn number(path: &Path) -> Option<u64> {
    fs::metadata(path).ok().map(|info| std::os::unix::fs::MetadataExt::ino(&info))
}

/// The home folder of the user whom a new terminal belongs to, as `/etc/passwd` has it. That is the one of this number,
/// unless `/etc/wsl.conf` names another.
#[cfg(any(windows, test))]
fn home<'a>(passwd: &'a str, conf: &str, user: u32) -> Option<&'a str> {
    let mut part = "";
    let mut named = None;
    for line in conf.lines().map(str::trim) {
        if line.starts_with('[') {
            part = line;
        } else if let ("[user]", Some(("default", name))) = (part, line.split_once('=').map(|(key, name)| (key.trim(), name))) {
            named = Some(name.trim().trim_matches('"'));
        }
    }
    let lines: Vec<Vec<&str>> = passwd.lines().map(|line| line.split(':').collect()).filter(|line: &Vec<_>| line.len() > 5).collect();
    let line = lines.iter().find(|line| Some(line[0]) == named).or_else(|| lines.iter().find(|line| line[2].parse() == Ok(user)))?;
    Some(line[5]).filter(|home| home.starts_with('/'))
}

/// Whether a command line is one that turns a system off.
#[cfg(any(windows, test))]
fn ends(line: &str) -> bool {
    let line = line.trim_start().to_ascii_lowercase();
    let Some((program, rest)) = line.strip_prefix('"').map_or_else(|| line.split_once(' '), |line| line.split_once('"')) else { return false };
    let program = program.rsplit(['\\', '/']).next().unwrap_or(program);
    let first = rest.split_whitespace().next().unwrap_or_default();
    match program.trim_end_matches(".exe") {
        "wsl" => ["-t", "--terminate", "--shutdown", "--unregister", "--export", "--manage", "--set-version", "--update", "--uninstall"].contains(&first),
        "wslconfig" => ["/t", "/terminate", "/u", "/unregister"].contains(&first),
        _ => false,
    }
}

/// Makes a cat of a session in there one that a click can do something with. Its process has a number that belongs to
/// another one out here. What is left is the number of the system, the title that its terminal may have, and its folder.
/// An agent is in the terminal of the session that sent it off, and that has the title of the session.
#[cfg(any(windows, test))]
fn outside(cats: &mut [crate::Cat], system: &str) {
    let titles: Vec<String> = cats.iter().map(|cat| cats.iter().find(|of| cat.aide && !of.aide && cat.id.rsplit_once(':').is_some_and(|(id, _)| id == of.id)).unwrap_or(cat).title.clone()).collect();
    for (cat, title) in cats.iter_mut().zip(titles) {
        cat.pid = 0;
        if !cat.host.starts_with("local_") {
            let folder = cat.host.split_once('\n').or(cat.host.split_once(':')).map_or("", |(_, folder)| folder);
            cat.host = format!("wsl:{system} {title}\n{folder}");
        }
    }
}

#[cfg(windows)]
use here::ending;
#[cfg(windows)]
pub use here::{found, there, Linux};
#[cfg(not(windows))]
fn ending() -> bool {
    false
}

#[cfg(windows)]
mod here {
    use super::{ends, home, outside};
    use crate::system::{command, processes, text, Process};
    use crate::{claude, codex, told, Look, Source, Tool, RETRY};
    use std::cell::RefCell;
    use std::collections::HashSet;
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::ptr::{null, null_mut};
    use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
    use std::sync::{Arc, Mutex, Weak};
    use std::thread::JoinHandle;
    use std::time::{Duration, Instant};
    use windows_sys::core::w;
    use windows_sys::Win32::System::ProcessStatus::K32EnumProcesses;

    /// The agents whose sessions are looked for, each with the folder in the home folder that its records are in, what is
    /// there once it has left some, and the variable that names another folder. With that set, only that one is watched.
    const AGENTS: [(Tool, &str, &str, &str); 2] = [(Tool::Claude, ".claude", "projects", "CLAUDE_CONFIG_DIR"), (Tool::Codex, ".codex", "sessions", "CODEX_HOME")];
    /// How long nothing happens between two looks.
    const PAUSE: Duration = Duration::from_secs(2);
    /// After so many looks it is asked again which of the systems are used.
    const ASK: u32 = 5;
    /// How long after the last `wsl.exe` that turned a system off nothing is read: what tells that a system is used ends a
    /// moment later.
    const SHUT: Duration = Duration::from_secs(2);
    /// What was seen this long ago is no longer so: the thread hangs.
    const STALE: Duration = Duration::from_secs(30);

    /// Which of `AGENTS` have left records in a system that was used since this app began, one bit for each.
    static FOUND: AtomicU8 = AtomicU8::new(0);
    /// Nobody wants to know any more: this was turned off.
    static OFF: AtomicBool = AtomicBool::new(false);

    /// Whether this computer has such a system at all.
    pub fn there() -> bool {
        !installed().is_empty()
    }

    /// Whether this one has left records in there.
    pub fn found(tool: Tool) -> bool {
        AGENTS.iter().position(|agent| agent.0 == tool).is_some_and(|nth| FOUND.load(Ordering::Relaxed) & 1 << nth != 0)
    }

    /// What both sides know: which agents are not looked at, and what the last look saw and when that was.
    #[derive(Default)]
    struct Seen {
        off: Mutex<HashSet<Tool>>,
        last: Mutex<Option<(Instant, Look)>>,
    }

    /// Looks at the sessions in all systems of this computer. Where there is no such system, this is all that happens:
    /// Windows is asked twice a minute whether there is one now.
    #[derive(Default)]
    pub struct Linux {
        seen: Arc<Seen>,
        /// There is never a second one. The first may hang in a file, also long after nobody wants to know any more.
        thread: Option<JoinHandle<()>>,
        looks: u32,
    }

    impl Linux {
        /// Whether somebody wants to know.
        pub fn want(&mut self, on: bool) {
            if OFF.swap(!on, Ordering::Relaxed) == on {
                self.looks = 0;
                *self.seen.last.lock().unwrap() = None;
            }
        }

        /// What the last look saw. `off` are the agents that nobody wants to see.
        pub fn look(&mut self, off: &HashSet<Tool>) -> Look {
            if OFF.load(Ordering::Relaxed) {
                return Look::default();
            }
            if self.thread.as_ref().is_none_or(JoinHandle::is_finished) && self.looks.is_multiple_of(RETRY) && there() {
                let seen = Arc::downgrade(&self.seen);
                self.thread = std::thread::Builder::new().name("wsl".into()).spawn(move || watch(seen)).ok();
            }
            self.looks = self.looks.wrapping_add(1);
            self.seen.off.lock().unwrap().clone_from(off);
            self.seen.last.lock().unwrap().as_ref().filter(|(at, _)| at.elapsed() < STALE).map(|(_, look)| look.clone()).unwrap_or_default()
        }
    }

    /// Who is there, and who turns a system off.
    #[derive(Default)]
    struct Eye {
        known: HashSet<u32>,
        enders: Vec<Process>,
        /// Until when nothing is read.
        shut: Option<Instant>,
        /// Those who use the system that is looked at right now.
        users: Vec<(u32, Process)>,
    }

    thread_local! {
        static EYE: RefCell<Eye> = RefCell::default();
    }

    /// Whether somebody turns a system off right now, or has just done so. Then none is looked at. Nor is one that nobody
    /// uses any more: it may have gone while a file of it, or of another one, took its time.
    pub fn ending() -> bool {
        if OFF.load(Ordering::Relaxed) || EYE.with_borrow(|eye| !eye.users.is_empty() && !eye.users.iter().any(|(_, user)| user.runs())) {
            return true;
        }
        let mut all = [0u32; 8192];
        let mut size = 0;
        if unsafe { K32EnumProcesses(all.as_mut_ptr(), size_of_val(&all) as u32, &mut size) } == 0 {
            return true;
        }
        let all: HashSet<u32> = all[..size as usize / 4].iter().copied().collect();
        EYE.with_borrow_mut(|eye| {
            eye.known.retain(|pid| all.contains(pid));
            for pid in all {
                // One that does not say is asked again: it may be about to begin.
                let Some(line) = Some(pid).filter(|pid| !eye.known.contains(pid)).and_then(command) else { continue };
                eye.known.insert(pid);
                if ends(&line) {
                    eye.enders.extend(Process::hold(pid));
                    eye.shut = Some(Instant::now() + SHUT);
                }
            }
            eye.enders.retain(Process::runs);
            if !eye.enders.is_empty() {
                eye.shut = Some(Instant::now() + SHUT);
            }
            eye.shut.is_some_and(|until| Instant::now() < until)
        })
    }

    /// Goes on looking until nobody wants to know.
    fn watch(seen: Weak<Seen>) {
        let mut systems: Vec<System> = Vec::new();
        for round in 0u32.. {
            let Some(seen) = seen.upgrade().filter(|_| !OFF.load(Ordering::Relaxed)) else { return };
            if round.is_multiple_of(RETRY) {
                let now = installed();
                systems.retain(|system| now.iter().any(|(number, name, user)| (number, name, user) == (&system.number, &system.name, &system.user)));
                for (number, name, user) in now {
                    if !systems.iter().any(|system| system.number == number) {
                        systems.push(System { number, name, user, hosts: Vec::new(), sources: Vec::new(), rounds: 0 });
                    }
                }
            }
            systems.iter_mut().for_each(System::count);
            if round.is_multiple_of(ASK) && !systems.is_empty() {
                meet(&mut systems);
            }
            let off = seen.off.lock().unwrap().clone();
            let mut look = Look::default();
            for system in systems.iter_mut().filter(|system| !system.hosts.is_empty()) {
                let swap = |system: &mut System| EYE.with_borrow_mut(|eye| std::mem::swap(&mut eye.users, &mut system.hosts));
                swap(system);
                system.look(&off, &mut look);
                swap(system);
            }
            // What was seen while one went off may be half of it. The next look knows better.
            if systems.is_empty() || !ending() {
                *seen.last.lock().unwrap() = Some((Instant::now(), look));
            }
            drop(seen);
            std::thread::sleep(PAUSE);
        }
    }

    /// One of the systems.
    struct System {
        /// What WSL calls it, in braces and small letters.
        number: String,
        name: String,
        /// The number of the user whom a terminal in there belongs to.
        user: u32,
        /// The processes that are there while somebody uses it.
        hosts: Vec<(u32, Process)>,
        sources: Vec<(Tool, Box<dyn Source>)>,
        /// How often it was looked at since it runs.
        rounds: u32,
    }

    impl System {
        /// Counts who is still there.
        fn count(&mut self) {
            self.hosts.retain(|(_, host)| host.runs());
            if self.hosts.is_empty() {
                self.sources.clear();
                self.rounds = 0;
            }
        }

        fn look(&mut self, off: &HashSet<Tool>, look: &mut Look) {
            if ending() {
                return;
            }
            if self.rounds.is_multiple_of(RETRY) && self.sources.len() < AGENTS.len() {
                self.open();
            }
            self.rounds = self.rounds.wrapping_add(1);
            for at in 0..self.sources.len() {
                if off.contains(&self.sources[at].0) {
                    continue;
                }
                if ending() {
                    return;
                }
                let mut seen = self.sources[at].1.look(crate::now_ms());
                outside(&mut seen.cats, &self.number);
                look.cats.append(&mut seen.cats);
                look.unread += seen.unread;
            }
        }

        /// Finds the records in there, those that are not known yet.
        fn open(&mut self) {
            let root = PathBuf::from(format!(r"\\wsl.localhost\{}", self.name));
            // PURRLORD_WSL names another home folder in there, to try this with sessions that are made up.
            let folder = std::env::var("PURRLORD_WSL").ok().or_else(|| {
                let conf = fs::read_to_string(root.join(r"etc\wsl.conf")).unwrap_or_default();
                home(&fs::read_to_string(root.join(r"etc\passwd")).ok()?, &conf, self.user).map(str::to_string)
            });
            let Some(folder) = folder.map(|folder| root.join(folder.trim_start_matches('/').replace('/', r"\"))) else { return };
            for (nth, (tool, records, sign, variable)) in AGENTS.into_iter().enumerate() {
                let records = folder.join(records);
                if self.sources.iter().any(|(known, _)| *known == tool) || told(variable).is_some() || !records.join(sign).is_dir() {
                    continue;
                }
                FOUND.fetch_or(1 << nth, Ordering::Relaxed);
                self.sources.push((tool, source(tool, records, &root)));
            }
        }
    }

    fn source(tool: Tool, records: PathBuf, root: &Path) -> Box<dyn Source> {
        match tool {
            Tool::Claude => Box::new(claude::Claude::inside(records, root)),
            _ => Box::new(codex::Codex::inside(records, root)),
        }
    }

    /// Finds the processes that say which systems are used.
    fn meet(systems: &mut [System]) {
        for (pid, _) in processes().into_iter().filter(|(_, (_, name))| name.eq_ignore_ascii_case("wslhost.exe")) {
            if systems.iter().any(|system| system.hosts.iter().any(|(known, _)| *known == pid)) {
                continue;
            }
            // Held on to first: what is asked then is asked of this one, whoever gets its number later.
            let Some(host) = Process::hold(pid) else { continue };
            let Some(line) = command(pid).map(|line| line.to_ascii_lowercase()).filter(|_| host.runs()) else { continue };
            if let Some(system) = systems.iter_mut().find(|system| line.contains(&system.number)) {
                system.hosts.push((pid, host));
            }
        }
    }

    /// The systems there are, running or not: the number of each, its name and its user. WSL keeps a list of them for
    /// everybody who uses the computer.
    fn installed() -> Vec<(String, String, u32)> {
        use windows_sys::Win32::System::Registry::{RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY_CURRENT_USER, KEY_READ, RRF_RT_REG_DWORD, RRF_RT_REG_SZ};
        let mut all = Vec::new();
        unsafe {
            let mut list = null_mut();
            if RegOpenKeyExW(HKEY_CURRENT_USER, w!(r"Software\Microsoft\Windows\CurrentVersion\Lxss"), 0, KEY_READ, &mut list) != 0 {
                return all;
            }
            for nth in 0.. {
                let (mut number, mut long) = ([0u16; 64], 64);
                if RegEnumKeyExW(list, nth, number.as_mut_ptr(), &mut long, null(), null_mut(), null_mut(), null_mut()) != 0 {
                    break;
                }
                let (mut name, mut size) = ([0u16; 256], 512);
                let (mut user, mut four) = (0u32, 4);
                let named = RegGetValueW(list, number.as_ptr(), w!("DistributionName"), RRF_RT_REG_SZ, null_mut(), name.as_mut_ptr().cast(), &mut size) == 0;
                RegGetValueW(list, number.as_ptr(), w!("DefaultUid"), RRF_RT_REG_DWORD, null_mut(), (&raw mut user).cast(), &mut four);
                if named {
                    all.push((text(&number).to_ascii_lowercase(), text(&name), user));
                }
            }
            RegCloseKey(list);
        }
        all
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{claude::Claude, codex::Codex, now_ms, Look, Source, State};
    use serde_json::json;

    #[test]
    fn a_system_says_where_its_user_lives() {
        let passwd = "root:x:0:0:root:/root:/bin/bash\nbroken\nme:x:1000:1000:Me,,,:/home/me:/bin/zsh\nsvc:x:1001:1001::nowhere:/bin/sh\n";
        assert_eq!([0, 1000, 1001, 7].map(|user| home(passwd, "", user)), [Some("/root"), Some("/home/me"), None, None]);
        assert_eq!(home(passwd, "[boot]\nsystemd=true\n\n[user]\n default = me \n", 0), Some("/home/me"), "WSL goes by the name first");
        assert_eq!(home(passwd, "[network]\ndefault=me\n#[user]\n", 0), Some("/root"), "that is about something else");
        assert_eq!(home(passwd, "[user]\ndefault=gone\n", 1000), Some("/home/me"), "nobody has that name");
    }

    #[test]
    fn the_locks_of_a_system_are_known_by_the_numbers_of_their_files() {
        let locks = "1: POSIX  ADVISORY  WRITE 105 00:3f:197 0 EOF\n2: FLOCK  ADVISORY  WRITE 519 00:48:37 0 EOF\n2: -> FLOCK  ADVISORY  WRITE 520 08:20:44865 0 EOF\nnonsense FLOCK \n";
        assert_eq!(numbers(locks), HashSet::from([37, 44865]));
        assert_eq!(held(Path::new("/nowhere"), Some(&HashSet::new())), None);
        assert_eq!(held(&std::env::temp_dir().join("x"), None), None);
    }

    #[test]
    fn only_a_claude_code_is_one() {
        for line in ["claude\0", "/home/me/.local/bin/claude\0--resume\0", "/home/me/.local/share/claude/versions/2.1.0\0", "node\0/usr/bin/claude\0", "/usr/bin/node\0/usr/lib/node_modules/@anthropic-ai/claude-code/cli.js\0"] {
            assert!(claude(line), "{line}");
        }
        for line in ["", "-bash\0", "vim\0/home/me/.claude/settings.json\0", "node\0/home/me/.claude/plugins/server.js\0", "/usr/lib/systemd/systemd-logind\0"] {
            assert!(!claude(line), "{line}");
        }
    }

    #[test]
    fn who_turns_a_system_off_is_known_by_the_command_line() {
        for line in ["wsl --shutdown", r#""C:\Windows\system32\wsl.exe" --terminate Ubuntu"#, "wsl.exe  -t Ubuntu", r"C:\Windows\System32\wslconfig.exe /t Ubuntu", "wslconfig /u Ubuntu", "WSL.EXE --Update"] {
            assert!(ends(line), "{line}");
        }
        for line in ["", "wsl", "wsl.exe -d Ubuntu", "wsl.exe -u root", "wsl.exe --user me", r#""C:\Program Files\WSL\wsl.exe" -d Ubuntu --exec tmux attach -t one"#, "wslhost.exe --distro-id {1}", "shutdown /s /t 0", "wsl.exe ~"] {
            assert!(!ends(line), "{line}");
        }
    }

    #[test]
    fn a_click_does_not_look_for_a_process_of_another_system() {
        let cat = |host: &str| {
            let mut cat = crate::demo(0).remove(0);
            (cat.pid, cat.host) = (519, host.into());
            outside(std::slice::from_mut(&mut cat), "{1}");
            assert_eq!(cat.pid, 0);
            cat.host
        };
        assert_eq!(cat("claude:/home/me/proj"), "wsl:{1} fix the login bug\n/home/me/proj");
        assert_eq!(cat("codex:\\\\wsl.localhost\\Ubuntu\\home\\me\\.codex\\thread-writer-locks\\1.lock\n/home/me/proj"), "wsl:{1} fix the login bug\n/home/me/proj");
        assert_eq!(cat("local_1"), "local_1", "the desktop app knows it");
        // The agent comes first, as `Claude::look` gives them.
        let session = crate::Cat { host: "claude:/home/me/proj".into(), ..crate::demo(0).remove(0) };
        let mut both = [crate::Cat { id: format!("{}:1", session.id), title: "look for the tests".into(), aide: true, ..session.clone() }, session];
        outside(&mut both, "{1}");
        assert_eq!(both.map(|cat| cat.host), ["wsl:{1} fix the login bug\n/home/me/proj"; 2], "the terminal has the title of the session, not that of its agent");
    }

    /// A folder that looks like a system from outside, with a Claude Code as process 7 and a file that is locked.
    #[test]
    fn the_sessions_in_a_system_have_cats() {
        let root = std::env::temp_dir().join(format!("purrlord-wsl-{}", std::process::id()));
        let at = |path: &str, text: String| {
            let file = root.join(path);
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(&file, text).unwrap();
            file
        };
        let now = now_ms();
        let session = |pid: u32, id: &str| at(&format!("home/me/.claude/sessions/{pid}.json"), json!({"pid": pid, "sessionId": id, "cwd": "/home/me/proj", "name": id, "status": "busy", "startedAt": now, "statusUpdatedAt": now}).to_string());
        session(7, "one");
        session(8, "two");
        session(9, "three");
        at("proc/7/cmdline", "node\0/usr/bin/claude\0".into());
        at("proc/8/cmdline", "/usr/lib/systemd/systemd-logind\0".into());
        let mut claude = Claude::inside(root.join("home/me/.claude"), &root);
        let shown = |look: Look| look.cats.into_iter().map(|cat| (cat.id, cat.state)).collect::<Vec<_>>();
        assert_eq!(shown(claude.look(now)), [("claude:one".to_string(), State::Work)], "the second number went to somebody else, and the third is gone");

        let line = |kind: &str, payload: serde_json::Value| json!({"timestamp": crate::tests::iso(now), "type": kind, "payload": payload}).to_string() + "\n";
        for id in ["a", "b"] {
            at(&format!("home/me/.codex/thread-writer-locks/{id}.lock"), String::new());
            at(&format!("home/me/.codex/sessions/2026/12/26/rollout-2026-12-26T00-00-00-{id}.jsonl"), line("session_meta", json!({"cwd": "/home/me/proj", "timestamp": crate::tests::iso(now)})) + &line("event_msg", json!({"type": "task_started"})));
        }
        let file = number(&root.join("home/me/.codex/thread-writer-locks/a.lock")).unwrap();
        at("proc/locks", format!("1: FLOCK  ADVISORY  WRITE 519 08:20:{file} 0 EOF\n"));
        let mut codex = Codex::inside(root.join("home/me/.codex"), &root);
        assert_eq!(shown(codex.look(now)), [("codex:a".to_string(), State::Work)], "nobody holds the lock of the other one");
        fs::remove_dir_all(root).unwrap();
    }
}
