//! Reads an SQLite database that another program has open, with the SQLite that is part of macOS, so that the app
//! does not grow by one of its own.
//!
//! It is opened for reading only, and neither the database nor the files beside it are written, not even the one the
//! programs that have it open share (`readonly_shm`). A reader keeps nobody from writing. Elsewhere there is no SQLite
//! to count on, and nothing is read.

use std::path::Path;

/// Whether databases can be read here.
pub const HERE: bool = cfg!(target_os = "macos");

/// A row, with every value as text and `None` for one that is not set.
pub type Row = Vec<Option<String>>;

#[cfg(not(target_os = "macos"))]
pub struct Database;

#[cfg(not(target_os = "macos"))]
impl Database {
    pub fn open(_path: &Path) -> Option<Database> {
        None
    }

    pub fn rows(&self, _query: &str, _values: &[&str]) -> Option<Vec<Row>> {
        None
    }
}

#[cfg(target_os = "macos")]
pub use here::Database;

#[cfg(target_os = "macos")]
mod here {
    use super::{Path, Row};
    use std::ffi::{c_char, c_int, c_void, CString};
    use std::os::unix::ffi::OsStrExt;
    use std::ptr::{null, null_mut};

    const OK: c_int = 0;
    const ROW: c_int = 100;
    const DONE: c_int = 101;
    const READONLY: c_int = 0x1;
    const URI: c_int = 0x40;
    const COPY: isize = -1; // SQLITE_TRANSIENT: the text is copied before the call returns

    #[link(name = "sqlite3")]
    unsafe extern "C" {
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
            let plain = |byte: &u8| byte.is_ascii_alphanumeric() || b"/._-".contains(byte);
            let name: String = path.as_os_str().as_bytes().iter().map(|byte| if plain(byte) { (*byte as char).to_string() } else { format!("%{byte:02X}") }).collect();
            let name = CString::new(format!("file:{name}?mode=ro&readonly_shm=1")).ok()?;
            let mut database = null_mut();
            let done = unsafe { sqlite3_open_v2(name.as_ptr(), &mut database, READONLY | URI, null()) };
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
