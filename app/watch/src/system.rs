//! What the system is asked about processes and the locks they hold.

use std::path::Path;

/// How much later than its session a process may seem to have been started, in ms: the clock may have been set meanwhile.
const SLACK: u64 = 10_000;

/// Whether the process that a session began in is still running. `born` is when that was, in ms since 1970. A session file
/// can outlive a session that crashed, and by then its number may belong to something else: to a process of somebody else,
/// or to one that was started after the session was.
#[cfg(unix)]
pub fn alive(pid: u32, born: u64) -> bool {
    // Signal 0 checks that the process exists and sends nothing. What it is not permitted for is no session of this user.
    let Ok(number) = libc::pid_t::try_from(pid) else { return false };
    unsafe { libc::kill(number, 0) == 0 && began(number).is_none_or(|at| at <= born.saturating_add(SLACK)) }
}

/// When a process was started, in ms since 1970. `None` where the system is not asked, or does not say.
#[cfg(target_os = "macos")]
fn began(pid: libc::pid_t) -> Option<u64> {
    let mut info: libc::proc_bsdinfo = unsafe { std::mem::zeroed() };
    let size = std::mem::size_of_val(&info) as libc::c_int;
    let got = unsafe { libc::proc_pidinfo(pid, libc::PROC_PIDTBSDINFO, 0, (&raw mut info).cast(), size) };
    (got == size).then(|| info.pbi_start_tvsec * 1000 + info.pbi_start_tvusec / 1000)
}

#[cfg(all(unix, not(target_os = "macos")))]
fn began(_pid: libc::pid_t) -> Option<u64> {
    None
}

#[cfg(windows)]
pub fn alive(pid: u32, born: u64) -> bool {
    began(pid).is_some_and(|at| at <= born.saturating_add(SLACK))
}

/// When a process was started, in ms since 1970. `None` when it has ended or belongs to somebody else.
#[cfg(windows)]
pub fn began(pid: u32) -> Option<u64> {
    use windows_sys::Win32::Foundation::{CloseHandle, FILETIME, STILL_ACTIVE};
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    const TO_1970: u64 = 11_644_473_600_000; // ms from 1601, where Windows counts from
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let mut code = 0;
        let [mut start, mut end, mut kernel, mut user]: [FILETIME; 4] = std::mem::zeroed();
        // A process that has ended can still be asked for as long as somebody holds on to it.
        let running = GetExitCodeProcess(process, &mut code) != 0 && code == STILL_ACTIVE as u32;
        let told = GetProcessTimes(process, &mut start, &mut end, &mut kernel, &mut user) != 0;
        CloseHandle(process);
        let ticks = (start.dwHighDateTime as u64) << 32 | start.dwLowDateTime as u64;
        (running && told).then(|| (ticks / 10_000).saturating_sub(TO_1970))
    }
}

/// Whether a process holds the lock that Rust's `File::lock` and `flock` put on a whole file. Asking takes no lock, not
/// even for a moment: its owner could find it taken just then. `None` where the system does not say.
#[cfg(target_os = "macos")]
pub fn held(path: &Path) -> Option<bool> {
    Some(asked(path, 0, 0)?.is_some())
}

#[cfg(target_os = "linux")]
pub fn held(path: &Path) -> Option<bool> {
    use std::os::unix::fs::MetadataExt;
    // A line is like "1: FLOCK  ADVISORY  WRITE 1234 08:01:5678 0 EOF", with the file's number after the last colon.
    let file = format!(":{}", std::fs::metadata(path).ok()?.ino());
    let locks = std::fs::read_to_string("/proc/locks").ok()?;
    Some(locks.lines().any(|line| line.contains(" FLOCK ") && line.split_whitespace().any(|word| word.ends_with(&file))))
}

/// Windows turns away whoever reads a byte that is locked like this, even one behind the end of the file.
#[cfg(windows)]
pub fn held(path: &Path) -> Option<bool> {
    use std::io::Read;
    use windows_sys::Win32::Foundation::ERROR_LOCK_VIOLATION;
    match std::fs::File::open(path).ok()?.read(&mut [0]) {
        Ok(_) => Some(false),
        Err(error) if error.raw_os_error() == Some(ERROR_LOCK_VIOLATION as i32) => Some(true),
        Err(_) => None,
    }
}

#[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
pub fn held(_path: &Path) -> Option<bool> {
    None
}

/// The process that has an SQLite database open, by the lock each holds on the file beside it whose name ends in
/// `-shm`. With several of them it is one of them. `last` is what this said the time before.
#[cfg(unix)]
pub fn opener(shm: &Path, _last: Option<u32>) -> Option<u32> {
    const OPEN: i64 = 128; // the byte SQLite calls the dead man's switch
    asked(shm, OPEN, 1)?.and_then(|pid| u32::try_from(pid).ok())
}

/// Windows does not say whose a lock is. That somebody has the file open is quickly asked, and who that is takes a
/// twentieth of a second, so that is asked only when the last one has ended. 0 when Windows does not say who.
#[cfg(windows)]
pub fn opener(shm: &Path, last: Option<u32>) -> Option<u32> {
    if !taken(shm) {
        return None;
    }
    let known = last.filter(|pid| *pid == 0 || began(*pid).is_some());
    known.or_else(|| Some(openers(shm).into_iter().find(|pid| began(*pid).is_some()).unwrap_or(0)))
}

/// Whether a program has a file open that it lets nobody delete, as SQLite does with its own. The file is opened as if
/// to be deleted, which Windows refuses then, and is not deleted.
#[cfg(windows)]
fn taken(path: &Path) -> bool {
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Foundation::ERROR_SHARING_VIOLATION;
    use windows_sys::Win32::Storage::FileSystem::DELETE;
    let asked = std::fs::OpenOptions::new().access_mode(DELETE).open(path);
    asked.is_err_and(|error| error.raw_os_error() == Some(ERROR_SHARING_VIOLATION as i32))
}

/// The processes that have a file open, other than this one. Of a folder, these are the ones that were started in it:
/// each keeps the folder it is in open. It takes Windows about 50 ms to say so.
#[cfg(windows)]
pub fn openers(path: &Path) -> Vec<u32> {
    use std::os::windows::{fs::OpenOptionsExt, io::AsRawHandle};
    use windows_sys::Wdk::Storage::FileSystem::{FileProcessIdsUsingFileInformation, NtQueryInformationFile};
    use windows_sys::Win32::Foundation::STATUS_INFO_LENGTH_MISMATCH;
    use windows_sys::Win32::Storage::FileSystem::{FILE_FLAG_BACKUP_SEMANTICS, FILE_READ_ATTRIBUTES};
    // This much may always be asked, however the others have it open. The flag is what a folder needs.
    let Ok(file) = std::fs::OpenOptions::new().access_mode(FILE_READ_ATTRIBUTES).custom_flags(FILE_FLAG_BACKUP_SEMANTICS).open(path) else { return Vec::new() };
    // How many there are, and then their numbers, each as wide as an address.
    let mut list = vec![0usize; 64];
    while list.len() < 100_000 {
        let size = std::mem::size_of_val(&list[..]) as u32;
        let status = unsafe { NtQueryInformationFile(file.as_raw_handle(), &mut std::mem::zeroed(), list.as_mut_ptr().cast(), size, FileProcessIdsUsingFileInformation) };
        if status >= 0 {
            let count = list[0] as u32 as usize; // only the first half of an address is the count
            return list[1..].iter().take(count).map(|pid| *pid as u32).filter(|pid| *pid != std::process::id()).collect();
        }
        if status != STATUS_INFO_LENGTH_MISMATCH {
            break;
        }
        list.resize(list.len() * 4, 0);
    }
    Vec::new()
}

#[cfg(not(any(unix, windows)))]
pub fn opener(_shm: &Path, _last: Option<u32>) -> Option<u32> {
    None
}

/// Asks who would be in the way of a lock on `len` bytes from `start`, or on the whole file for 0. The outer `None`
/// means that could not be asked, the inner one that nobody is. A lock of the kind that belongs to no process in
/// particular has the number -1.
#[cfg(unix)]
fn asked(path: &Path, start: i64, len: i64) -> Option<Option<i32>> {
    use std::os::fd::AsRawFd;
    let file = std::fs::File::open(path).ok()?;
    let mut lock: libc::flock = unsafe { std::mem::zeroed() };
    lock.l_type = libc::F_WRLCK as _;
    lock.l_whence = libc::SEEK_SET as _;
    (lock.l_start, lock.l_len) = (start as _, len as _);
    if unsafe { libc::fcntl(file.as_raw_fd(), libc::F_GETLK, &mut lock) } != 0 {
        return None;
    }
    Some((lock.l_type != libc::F_UNLCK as libc::c_short).then_some(lock.l_pid))
}

#[cfg(all(test, any(target_os = "macos", windows)))]
mod tests {
    use super::*;

    #[test]
    fn a_number_that_went_to_another_process_is_not_the_session() {
        let me = std::process::id();
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as u64;
        assert!(alive(me, now), "this one is running, and began before now");
        assert!(!alive(me, now - 86_400_000), "a session of yesterday did not begin in it");
        #[cfg(unix)] // an administrator on Windows may ask about everybody's
        assert!(!alive(1, now), "launchd is somebody else's");
        assert!(!alive(0x7fff_fff0, now), "there is no such process");
    }

    #[test]
    fn a_lock_is_seen_and_not_taken() {
        let path = std::env::temp_dir().join(format!("purrlord-held-{}.lock", std::process::id()));
        let file = std::fs::File::create(&path).unwrap();
        assert_eq!(held(&path), Some(false));
        file.try_lock().unwrap();
        assert_eq!(held(&path), Some(true));
        file.unlock().unwrap();
        assert_eq!(held(&path), Some(false));
        file.try_lock().expect("asking left no lock behind");
        std::fs::remove_file(&path).unwrap();
        assert_eq!(held(&path), None);
    }

    #[cfg(windows)]
    #[test]
    fn a_folder_says_who_was_started_in_it() {
        use std::process::{Command, Stdio};
        let folder = std::env::temp_dir().join(format!("purrlord openers {}", std::process::id()));
        std::fs::create_dir_all(folder.join("inner")).unwrap();
        let wait = |at: &Path| Command::new("cmd").args(["/d", "/c", "echo here& set /p x="]).current_dir(at).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        let mut children = [wait(&folder), wait(&folder.join("inner"))];
        for child in &mut children {
            std::io::Read::read_exact(child.stdout.as_mut().unwrap(), &mut [0; 4]).unwrap(); // it is there by now
        }
        let file = folder.join("file");
        std::fs::write(&file, "x").unwrap();
        let mine = std::fs::File::open(&file).unwrap();
        assert_eq!(openers(&folder), [children[0].id()]);
        assert_eq!(openers(&folder.join("INNER")), [children[1].id()], "as it is written, or in other letters");
        assert_eq!(openers(&file), [0u32; 0], "this process does not count");
        assert!(openers(&folder.join("nowhere")).is_empty());
        drop(mine);
        for mut child in children {
            drop(child.stdin.take());
            child.wait().unwrap();
        }
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
