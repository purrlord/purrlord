//! What the system is asked about processes and the locks they hold.

use std::path::Path;

/// Whether the process that a session began in is still running. `born` is when that was, in ms since 1970. A session file
/// can outlive a session that crashed, and by then its number may belong to something else: to a process of somebody else,
/// or to one that was started after the session was.
#[cfg(unix)]
pub fn alive(pid: u32, born: u64) -> bool {
    const SLACK: u64 = 10_000; // ms: the clock may have been set meanwhile
    // Signal 0 checks that the process exists and sends nothing. What it is not permitted for is no session of this user.
    let Ok(number) = libc::pid_t::try_from(pid) else { return false };
    unsafe { libc::kill(number, 0) == 0 && began(number).is_none_or(|at| at <= born + SLACK) }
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
pub fn alive(pid: u32, _born: u64) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, STILL_ACTIVE};
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return false;
        }
        let mut code = 0u32;
        let running = GetExitCodeProcess(process, &mut code) != 0 && code == STILL_ACTIVE as u32;
        CloseHandle(process);
        running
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

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
pub fn held(_path: &Path) -> Option<bool> {
    None
}

/// The process that has an SQLite database open, by the lock each holds on the file beside it whose name ends in
/// `-shm`. With several of them it is one of them.
#[cfg(unix)]
pub fn opener(shm: &Path) -> Option<u32> {
    const OPEN: i64 = 128; // the byte SQLite calls the dead man's switch
    asked(shm, OPEN, 1)?.and_then(|pid| u32::try_from(pid).ok())
}

#[cfg(not(unix))]
pub fn opener(_shm: &Path) -> Option<u32> {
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

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn a_number_that_went_to_another_process_is_not_the_session() {
        let me = std::process::id();
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as u64;
        assert!(alive(me, now), "this one is running, and began before now");
        assert!(!alive(me, now - 86_400_000), "a session of yesterday did not begin in it");
        assert!(!alive(1, now), "launchd is somebody else's");
        assert!(!alive(0x7fff_fff0, now), "there is no such process");
    }
}
