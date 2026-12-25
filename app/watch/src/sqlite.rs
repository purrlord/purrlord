//! Reads an SQLite database that another program has open, with the SQLite that is part of macOS or of Windows, so that
//! the app does not grow by one of its own.
//!
//! It is opened for reading only, and neither the database nor the files beside it are written, not even the one the
//! programs that have it open share (`readonly_shm`). A reader keeps nobody from writing. Elsewhere there is no SQLite
//! to count on, and nothing is read.

use std::path::Path;

/// Whether databases can be read here.
pub const HERE: bool = cfg!(any(target_os = "macos", windows));

/// A row, with every value as text and `None` for one that is not set.
pub type Row = Vec<Option<String>>;

#[cfg(not(any(target_os = "macos", windows)))]
pub struct Database;

#[cfg(not(any(target_os = "macos", windows)))]
impl Database {
    pub fn open(_path: &Path) -> Option<Database> {
        None
    }

    pub fn rows(&self, _query: &str, _values: &[&str]) -> Option<Vec<Row>> {
        None
    }
}

#[cfg(any(target_os = "macos", windows))]
pub use here::Database;

#[cfg(any(target_os = "macos", windows))]
mod here {
    use super::{Path, Row};
    use std::ffi::{c_char, c_int, c_void, CString};
    use std::ptr::{null, null_mut};

    const OK: c_int = 0;
    const ROW: c_int = 100;
    const DONE: c_int = 101;
    const READONLY: c_int = 0x1;
    const URI: c_int = 0x40;
    const COPY: isize = -1; // SQLITE_TRANSIENT: the text is copied before the call returns

    // Windows 10 and later have it as a file of their own. On a 32-bit one it is not called the way C is.
    #[cfg_attr(target_os = "macos", link(name = "sqlite3"))]
    #[cfg_attr(windows, link(name = "winsqlite3", kind = "raw-dylib"))]
    unsafe extern "system" {
        fn sqlite3_open_v2(name: *const c_char, database: *mut *mut c_void, flags: c_int, system: *const c_char) -> c_int;
        fn sqlite3_close(database: *mut c_void) -> c_int;
        fn sqlite3_prepare_v2(database: *mut c_void, query: *const c_char, len: c_int, statement: *mut *mut c_void, rest: *mut *const c_char) -> c_int;
        fn sqlite3_bind_text(statement: *mut c_void, at: c_int, text: *const c_char, len: c_int, free: isize) -> c_int;
        fn sqlite3_step(statement: *mut c_void) -> c_int;
        fn sqlite3_column_count(statement: *mut c_void) -> c_int;
        fn sqlite3_column_text(statement: *mut c_void, at: c_int) -> *const u8;
        fn sqlite3_column_bytes(statement: *mut c_void, at: c_int) -> c_int;
        fn sqlite3_finalize(statement: *mut c_void) -> c_int;
    }

    pub struct Database(*mut c_void);

    impl Database {
        pub fn open(path: &Path) -> Option<Database> {
            Database::new(&format!("{}?mode=ro&readonly_shm=1", address(path)?), READONLY)
        }

        /// One to write to, which is made when there is none.
        #[cfg(all(test, windows))]
        pub fn make(path: &Path) -> Option<Database> {
            const WRITE_OR_CREATE: c_int = 0x2 | 0x4;
            Database::new(&address(path)?, WRITE_OR_CREATE)
        }

        fn new(name: &str, flags: c_int) -> Option<Database> {
            let name = CString::new(name).ok()?;
            let mut database = null_mut();
            let done = unsafe { sqlite3_open_v2(name.as_ptr(), &mut database, flags | URI, null()) };
            let database = Database(database); // it is to be closed even when it did not open
            (done == OK).then_some(database)
        }

        /// What a query gives, with `values` in the places of its question marks. `None` when it cannot be asked: there
        /// is no such table or column, or the database is taken just now.
        pub fn rows(&self, query: &str, values: &[&str]) -> Option<Vec<Row>> {
            let query = CString::new(query).ok()?;
            let mut rows = Vec::new();
            unsafe {
                let mut statement = null_mut();
                if sqlite3_prepare_v2(self.0, query.as_ptr(), -1, &mut statement, null_mut()) != OK {
                    return None;
                }
                for (at, value) in values.iter().enumerate() {
                    sqlite3_bind_text(statement, at as c_int + 1, value.as_ptr().cast(), value.len() as c_int, COPY);
                }
                let mut step = sqlite3_step(statement);
                while step == ROW {
                    rows.push((0..sqlite3_column_count(statement)).map(|at| text(statement, at)).collect());
                    step = sqlite3_step(statement);
                }
                sqlite3_finalize(statement);
                (step == DONE).then_some(rows)
            }
        }
    }

    /// A path the way SQLite reads one that has more to say after it. `None` for a name that is no text.
    fn address(path: &Path) -> Option<String> {
        #[cfg(unix)]
        let bytes = std::os::unix::ffi::OsStrExt::as_bytes(path.as_os_str());
        #[cfg(windows)]
        let bytes = path.to_str()?.replace('\\', "/").into_bytes();
        let plain = |byte: &u8| byte.is_ascii_alphanumeric() || b"/._-".contains(byte);
        let name: String = bytes.iter().map(|byte| if plain(byte) { (*byte as char).to_string() } else { format!("%{byte:02X}") }).collect();
        // Two slashes and then a path that begins with one, also when that is `C:/`.
        Some(format!("file://{}{name}", if name.starts_with('/') { "" } else { "/" }))
    }

    unsafe fn text(statement: *mut c_void, at: c_int) -> Option<String> {
        let start = sqlite3_column_text(statement, at);
        if start.is_null() {
            return None;
        }
        let bytes = std::slice::from_raw_parts(start, sqlite3_column_bytes(statement, at) as usize);
        Some(String::from_utf8_lossy(bytes).into_owned())
    }

    impl Drop for Database {
        fn drop(&mut self) {
            unsafe { sqlite3_close(self.0) };
        }
    }
}
