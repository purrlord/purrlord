//! The sessions of OpenCode.
//!
//! OpenCode keeps its sessions in an SQLite database (`~/.local/share/opencode/opencode.db`). Every program that has it
//! open holds a lock beside it, so while there is none OpenCode is not running and nothing is read. Otherwise the
//! database is asked again only when it or the file with its latest changes was written.
//!
//! From 2.3 on, the database says when a session was last at work, when that ended and when you last saw it. Before
//! that, how far a session is follows from its last message: an answer that ended with anything but a call for a tool
//! ends the turn. That OpenCode waits for a permission is in neither: such a call looks like one that takes long, and
//! shows as stuck once it has taken ten minutes. A question it asks is seen at once.

use crate::session::{file, foremost, Session, Turn};
use crate::sqlite::{Database, Row};
use crate::system::opener;
use crate::*;
use serde_json::Value;
use std::collections::HashMap;

/// What a call says that you refused. The turn ends with that, though its last answer called for a tool.
const REFUSED: [&str; 2] = ["The user rejected permission to use this specific tool call.", "The user dismissed this question"];
/// The sessions of this many of the newest messages are looked at, in a database that does not say which are recent.
const NEWEST: u32 = 400;

/// Where OpenCode keeps its records.
pub fn folder() -> PathBuf {
    told("XDG_DATA_HOME").unwrap_or_else(|| home().join(".local/share")).join("opencode")
}

/// The databases in that folder: `opencode.db`, and `opencode-<name>.db` for a version that is not the released one.
pub fn databases(folder: &Path) -> Vec<PathBuf> {
    let is = |path: &PathBuf| path.file_name().and_then(|name| name.to_str()).is_some_and(|name| name.starts_with("opencode") && name.ends_with(".db"));
    let mut found: Vec<PathBuf> = fs::read_dir(folder).into_iter().flatten().flatten().map(|entry| entry.path()).filter(is).collect();
    found.sort();
    found
}

/// The file beside a database whose name ends in this.
fn beside(database: &Path, end: &str) -> PathBuf {
    let mut name = database.as_os_str().to_owned();
    name.push(end);
    name.into()
}

/// The size of a file and when it was last written.
type Stamp = Option<(u64, SystemTime)>;

fn stamp_of(path: &Path) -> Stamp {
    let info = fs::metadata(path).ok()?;
    Some((info.len(), info.modified().unwrap_or(UNIX_EPOCH)))
}

/// Looks at the sessions of OpenCode.
pub struct OpenCode {
    folder: PathBuf,
    read: HashMap<PathBuf, ([Stamp; 2], Vec<Session>)>, // database -> what it and its latest changes were like when last read
    openers: HashMap<PathBuf, u32>, // database -> the process that had it open the last time
}

impl OpenCode {
    pub fn at(folder: PathBuf) -> OpenCode {
        OpenCode { folder, read: HashMap::new(), openers: HashMap::new() }
    }
}

impl Source for OpenCode {
    fn look(&mut self, now: u64) -> Look {
        let mut look = Look::default();
        let databases = if sqlite::HERE { databases(&self.folder) } else { Vec::new() };
        self.read.retain(|path, _| databases.contains(path));
        for path in databases {
            let last = self.openers.remove(&path);
            let Some(pid) = opener(&beside(&path, "-shm"), last) else {
                self.read.remove(&path);
                continue;
            };
            self.openers.insert(path.clone(), pid);
            let stamps = [stamp_of(&path), stamp_of(&beside(&path, "-wal"))];
            if self.read.get(&path).is_none_or(|(last, _)| *last != stamps) {
                // One that cannot be read just now keeps what it said last time.
                if let Some(sessions) = Database::open(&path).and_then(|database| sessions(&database, now)) {
                    self.read.insert(path.clone(), (stamps, sessions));
                }
            }
            for session in self.read.get(&path).into_iter().flat_map(|(_, sessions)| sessions) {
                Session { pid, ..session.clone() }.enter(now, &mut look);
            }
        }
        look
    }
}

/// The sessions of the last day.
fn sessions(database: &Database, now: u64) -> Option<Vec<Session>> {
    let tables = database.rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('session_v2', 'message')", &[])?;
    let has = |name: &str| tables.iter().any(|row| row[0].as_deref() == Some(name));
    if has("session_v2") {
        marked(database, now)
    } else if has("message") {
        unmarked(database)
    } else {
        Some(Vec::new())
    }
}

fn text(row: &Row, at: usize) -> String {
    row[at].clone().unwrap_or_default()
}

fn number(row: &Row, at: usize) -> Option<u64> {
    row[at].as_deref()?.parse().ok()
}

fn value(row: &Row, at: usize) -> Value {
    row[at].as_deref().and_then(|text| serde_json::from_str(text).ok()).unwrap_or_default()
}

/// A session, before it is known how far it is.
fn begin(row: &Row) -> Session {
    let cwd = text(row, 1);
    // The name it has until there is a better one.
    let name = Some(text(row, 2)).filter(|name| !name.starts_with("New session - ")).unwrap_or_default();
    let host = format!("opencode:{cwd}");
    Session { tool: Tool::OpenCode, id: text(row, 0), name, cwd, born: number(row, 3).unwrap_or(0), turn: Turn::Open, tail: Tail::default(), written: 0, sure: true, looked: Looked::Unknown, pid: 0, host }
}

/// The sessions of a database that says when each was at work.
fn marked(database: &Database, now: u64) -> Option<Vec<Session>> {
    let since = now.saturating_sub(2 * UNREAD_MIN * 60_000).to_string();
    let rows = database.rows("SELECT id, directory, title, time_created, time_busy, time_idle, time_viewed, idle_outcome FROM session_v2 WHERE parent_id IS NULL AND time_updated > ? AND time_archived IS NULL AND time_busy IS NOT NULL", &[&since])?;
    let mut sessions = Vec::new();
    for row in &rows {
        let mut session = begin(row);
        let (busy, idle) = (number(row, 4).unwrap_or(0), number(row, 5));
        session.turn = match idle.filter(|idle| *idle >= busy) {
            Some(at) => Turn::Over { at, left: row[7].as_deref() != Some("interrupted") },
            None => Turn::Open,
        };
        // Not every program that shows sessions says when you saw one.
        session.looked = match (number(row, 6), idle) {
            (Some(viewed), Some(idle)) if viewed >= idle => Looked::Yes,
            (Some(_), Some(_)) => Looked::No,
            _ => Looked::Unknown,
        };
        session.written = busy;
        if let Some(last) = database.rows("SELECT id, data, time_updated FROM session_message WHERE session_id = ? AND type = 'assistant' ORDER BY seq DESC LIMIT 1", &[&session.id])?.first() {
            let mut parts = Vec::new();
            for part in database.rows("SELECT data, time_updated FROM session_part WHERE session_id = ? AND message_id = ? ORDER BY ordinal", &[&session.id, &text(last, 0)]).unwrap_or_default() {
                parts.push(value(&part, 0));
                session.written = session.written.max(number(&part, 1).unwrap_or(0));
            }
            // Before 2.3 or so they were kept in the message itself.
            let message = value(last, 1);
            parts.extend(message["content"].as_array().cloned().unwrap_or_default());
            session.written = session.written.max(number(last, 2).unwrap_or(0));
            session.tail = tail(&parts, session.turn == Turn::Open);
            session.tail.retry = again(message["retry"]["attempt"].as_u64(), message["retry"]["at"].as_u64().unwrap_or(0));
            session.tail.failed = failed(&message["error"]);
        }
        // An error in the last answer is only what ended the turn if the turn failed.
        session.tail.failed = (row[7].as_deref() == Some("failed")).then(|| session.tail.failed.unwrap_or("failed"));
        sessions.push(session);
    }
    Some(sessions)
}

/// The sessions of a database that does not say so.
fn unmarked(database: &Database) -> Option<Vec<Session>> {
    let mut sessions = Vec::new();
    for recent in &database.rows(&format!("SELECT DISTINCT session_id FROM (SELECT session_id FROM message ORDER BY rowid DESC LIMIT {NEWEST})"), &[])? {
        let rows = database.rows("SELECT id, directory, title, time_created FROM session WHERE id = ? AND parent_id IS NULL AND time_archived IS NULL", &[&text(recent, 0)])?;
        let Some(row) = rows.first() else { continue };
        let mut session = begin(row);
        let last = database.rows("SELECT id, data, time_updated FROM message WHERE session_id = ? ORDER BY rowid DESC LIMIT 1", &[&session.id])?;
        let Some(last) = last.first() else { continue };
        let message = value(last, 1);
        let mut parts = Vec::new();
        session.written = number(last, 2).unwrap_or(0);
        for part in database.rows("SELECT data, time_updated FROM part WHERE message_id = ? ORDER BY rowid", &[&text(last, 0)])? {
            parts.push(value(&part, 0));
            session.written = session.written.max(number(&part, 1).unwrap_or(0));
        }
        session.turn = turn(&message, &parts, session.written);
        if message["role"] == "assistant" {
            session.tail = tail(&parts, session.turn == Turn::Open);
            session.tail.failed = failed(&message["error"]);
        }
        session.sure = false; // a turn that was cut off is not marked as such
        sessions.push(session);
    }
    Some(sessions)
}

/// How far a session is, by its last message.
fn turn(message: &Value, parts: &[Value], written: u64) -> Turn {
    if message["role"] != "assistant" {
        return Turn::Open; // you asked for something, and the answer has not begun
    }
    let ended = message["time"]["completed"].as_u64();
    if !message["error"].is_null() {
        return Turn::Over { at: ended.unwrap_or(written), left: message["error"]["name"] != "MessageAbortedError" };
    }
    let Some(at) = ended else { return Turn::Open };
    let refused = parts.iter().any(|part| part["state"]["error"].as_str().is_some_and(|error| REFUSED.iter().any(|said| error.trim_start_matches("Error: ") == *said)));
    match message["finish"].as_str() {
        Some("tool-calls" | "unknown") if refused => Turn::Over { at, left: false },
        Some("tool-calls" | "unknown") => Turn::Open,
        _ => Turn::Over { at, left: true },
    }
}

/// What an error is that ended a turn. Since 2.0 it has a type, such as provider.quota or provider.free-limit, and before
/// that a name, and the number the server answered with.
fn failed(error: &Value) -> Option<&'static str> {
    let kind = error["type"].as_str().unwrap_or("");
    let used_up = kind == "provider.quota" || (kind.starts_with("provider.") && kind.ends_with("-limit")) || error["data"]["statusCode"] == 429;
    (!error.is_null()).then_some(if used_up { "limit" } else { "failed" })
}

/// What the parts of the last answer say: the call that has not come back while the turn is `open`, and how the answer
/// closes.
fn tail(parts: &[Value], open: bool) -> Tail {
    let calls = |part: &&Value| part["type"] == "tool";
    let waits = |part: &&Value| matches!(part["state"]["status"].as_str(), Some("pending" | "streaming" | "running"));
    let said = parts.iter().rev().take_while(|part| !calls(part)).find_map(|part| (part["type"] == "text").then(|| part["text"].as_str()).flatten().filter(|text| !text.trim().is_empty()));
    Tail {
        pending: if open { foremost(parts.iter().filter(calls).filter(waits).map(call).collect()) } else { None },
        last: parts.iter().rfind(calls).map(call),
        question: said.and_then(closing),
        ..Tail::default()
    }
}

/// What a call of OpenCode's is, by the name Claude Code has for such a tool, and what it is on.
fn call(part: &Value) -> Call {
    let (state, time) = (&part["state"], &part["time"]);
    let input = &state["input"];
    let text = |keys: &[&str]| keys.iter().find_map(|key| input[*key].as_str().filter(|text| !text.is_empty())).unwrap_or("");
    let path = || file(text(&["filePath", "path"]));
    let name = part["tool"].as_str().or(part["name"].as_str()).unwrap_or("");
    let (tool, about) = match name {
        "bash" | "shell" | "execute" => ("Bash", clip(text(&["description", "command"]), 40)),
        "edit" | "write" | "multiedit" | "patch" | "apply_patch" => ("Edit", path()),
        "read" => ("Read", path()),
        "grep" | "glob" | "codesearch" => ("Grep", clip(text(&["pattern", "query"]), 40)),
        "ls" | "list" | "lsp" => ("Grep", String::new()),
        "webfetch" => ("WebFetch", String::new()),
        "websearch" => ("WebSearch", clip(text(&["query"]), 40)),
        "task" | "subagent" => ("Agent", clip(text(&["description"]), 40)),
        "todowrite" | "todoread" | "todo" => ("update_plan", String::new()),
        "skill" => ("Skill", String::new()),
        "question" => ("AskUserQuestion", clip(input["questions"][0]["question"].as_str().unwrap_or(""), 40)),
        "plan_exit" => ("ExitPlanMode", String::new()),
        other => (other, String::new()),
    };
    let at = state["time"]["start"].as_u64().or(time["ran"].as_u64()).or(time["created"].as_u64());
    Call { tool: tool.to_string(), about, started: false, at }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn tool(name: &str, status: &str, input: Value) -> Value {
        json!({"type": "tool", "tool": name, "callID": "c", "state": {"status": status, "input": input, "time": {"start": 5}}})
    }

    #[test]
    fn the_last_message_says_how_far_it_is() {
        let answer = |more: Value| {
            let mut message = json!({"role": "assistant", "time": {"created": 1}});
            message.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
            message
        };
        let after = |message: Value, parts: &[Value]| turn(&message, parts, 7);
        assert_eq!(after(json!({"role": "user"}), &[]), Turn::Open);
        assert_eq!(after(answer(json!({})), &[]), Turn::Open);
        assert_eq!(after(answer(json!({"finish": "stop", "time": {"completed": 9}})), &[]), Turn::Over { at: 9, left: true });
        assert_eq!(after(answer(json!({"finish": "tool-calls", "time": {"completed": 9}})), &[tool("bash", "completed", json!({}))]), Turn::Open, "the next step is about to begin");
        // You stopped it, or refused what it asked for; or it failed.
        assert_eq!(after(answer(json!({"error": {"name": "MessageAbortedError"}, "time": {"completed": 9}})), &[]), Turn::Over { at: 9, left: false });
        assert_eq!(after(answer(json!({"error": {"name": "APIError"}})), &[]), Turn::Over { at: 7, left: true });
        for said in REFUSED {
            let part = json!({"type": "tool", "tool": "bash", "state": {"status": "error", "error": format!("Error: {said}")}});
            assert_eq!(after(answer(json!({"finish": "tool-calls", "time": {"completed": 9}})), &[part]), Turn::Over { at: 9, left: false });
        }
        let failed = json!({"type": "tool", "tool": "bash", "state": {"status": "error", "error": "Error: no such file"}});
        assert_eq!(after(answer(json!({"finish": "tool-calls", "time": {"completed": 9}})), &[failed]), Turn::Open);
    }

    #[test]
    fn an_error_is_a_used_up_limit_or_something_else() {
        assert_eq!(failed(&Value::Null), None);
        for used_up in [json!({"type": "provider.quota"}), json!({"type": "provider.rate-limit"}), json!({"name": "APIError", "data": {"statusCode": 429}})] {
            assert_eq!(failed(&used_up), Some("limit"));
        }
        for other in [json!({"type": "output-limit"}), json!({"type": "provider.transport"}), json!({"name": "APIError", "data": {"statusCode": 503}}), json!({"name": "UnknownError"})] {
            assert_eq!(failed(&other), Some("failed"));
        }
    }

    #[test]
    fn calls_have_the_names_claude_code_has_for_them() {
        let on = |name: &str, input: Value| {
            let call = call(&tool(name, "running", input));
            (doing(&call.tool), call.about)
        };
        let is = |doing: &'static str, about: &str| (doing, about.to_string());
        assert_eq!(on("bash", json!({"command": "npm test", "description": "Run the tests"})), is("run", "Run the tests"));
        assert_eq!(on("shell", json!({"command": "npm test"})), is("run", "npm test"));
        assert_eq!(on("edit", json!({"filePath": "/a/cats.js"})), is("code", "cats.js"));
        assert_eq!(on("write", json!({"path": "src/cats.js"})), is("code", "cats.js"));
        assert_eq!(on("read", json!({"filePath": "/a/cats.js"})), is("read", "cats.js"));
        assert_eq!(on("grep", json!({"pattern": "TODO"})), is("read", "TODO"));
        assert_eq!(on("task", json!({"description": "check the edges"})), is("talk", "check the edges"));
        assert_eq!(on("todowrite", json!({})), is("plan", ""));
        assert_eq!(on("question", json!({"questions": [{"question": "어느 쪽으로 할까요?"}]})), is("ask", "어느 쪽으로 할까요?"));
        assert_eq!(on("plan_exit", json!({})), is("ask", ""));
        let later = call(&json!({"type": "tool", "id": "c", "name": "shell", "state": {"status": "running", "input": {}}, "time": {"created": 1, "ran": 2}}));
        assert_eq!((later.tool.as_str(), later.at), ("Bash", Some(2)));
    }

    #[test]
    fn how_an_answer_closes() {
        let said = |text: &str| json!({"type": "text", "text": text});
        let done = tool("bash", "completed", json!({}));
        assert_eq!(tail(&[said("볼까요?"), done.clone(), said("고쳤습니다. 올릴까요?")], false).question.as_deref(), Some("고쳤습니다. 올릴까요?"));
        assert_eq!(tail(&[said("볼까요?"), done], false).question, None, "it went on working after that");
        assert_eq!(tail(&[tool("bash", "running", json!({}))], false).pending, None, "cut off with the turn");
    }

    /// A folder with a database that another program has open, as OpenCode would.
    #[cfg(any(target_os = "macos", windows))]
    mod open {
        use super::*;
        use crate::tests::shown;
        use std::io::{BufRead, BufReader, Write};
        use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};

        struct Program {
            root: PathBuf,
            process: Child,
            to: Option<ChildStdin>,
            from: BufReader<ChildStdout>,
        }

        impl Program {
            fn new(name: &str) -> Program {
                let root = std::env::temp_dir().join(format!("purrlord-opencode {name}-{}", std::process::id()));
                let _ = fs::remove_dir_all(&root);
                fs::create_dir_all(&root).unwrap();
                let database = root.join("opencode.db");
                #[cfg(target_os = "macos")]
                let mut command = Command::new("/usr/bin/sqlite3");
                #[cfg(target_os = "macos")]
                command.arg(database);
                #[cfg(windows)] // which has no such program, so this one stands in for it
                let mut command = Command::new(std::env::current_exe().unwrap());
                #[cfg(windows)]
                command.args(["opencode::tests::open::stands_in_for_sqlite3", "--exact", "--ignored", "--nocapture"]).env("PURRLORD_DATABASE", database);
                let mut process = command.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
                let (to, from) = (process.stdin.take(), BufReader::new(process.stdout.take().unwrap()));
                let mut program = Program { root, process, to, from };
                program.does("PRAGMA journal_mode = WAL;");
                program
            }

            /// Runs a statement and waits until it is done.
            fn does(&mut self, statement: &str) {
                writeln!(self.to.as_mut().unwrap(), "{statement}\n.print done").unwrap();
                let mut line = String::new();
                while line.trim() != "done" {
                    line.clear();
                    assert!(self.from.read_line(&mut line).unwrap() > 0, "sqlite3 stopped at: {statement}");
                }
            }

            fn quits(&mut self) {
                drop(self.to.take());
                self.process.wait().unwrap();
            }

            fn watcher(&self) -> Watcher {
                Watcher { sources: vec![(Tool::OpenCode, Box::new(OpenCode::at(self.root.clone())))], off: HashSet::new() }
            }
        }

        /// The part of the file the programs share that says how far the latest changes go.
        fn beginning(shm: &Path) -> Vec<u8> {
            let mut bytes = vec![0; 96];
            std::io::Read::read_exact(&mut fs::File::open(shm).unwrap(), &mut bytes).unwrap();
            bytes
        }

        impl Drop for Program {
            fn drop(&mut self) {
                let _ = self.process.kill();
                let _ = self.process.wait();
                let _ = fs::remove_dir_all(&self.root);
            }
        }

        /// Not a test: another process that has a database open, and runs the statements it is sent.
        #[cfg(windows)]
        #[test]
        #[ignore]
        fn stands_in_for_sqlite3() {
            let Some(path) = std::env::var_os("PURRLORD_DATABASE") else { return };
            let database = Database::make(Path::new(&path)).unwrap();
            println!();
            for line in std::io::stdin().lines().map(Result::unwrap) {
                match line.strip_prefix(".print ") {
                    Some(word) => println!("{word}"),
                    // It takes the first statement of several.
                    None => line.split_inclusive(';').for_each(|statement| assert!(database.rows(statement, &[]).is_some(), "{statement}")),
                }
            }
        }

        fn quoted(value: Value) -> String {
            format!("'{}'", value.to_string().replace('\'', "''"))
        }

        #[test]
        fn the_first_kind_of_database() {
            let mut program = Program::new("first");
            program.does("CREATE TABLE session (id text PRIMARY KEY, parent_id text, directory text NOT NULL, title text NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL, time_archived integer);");
            program.does("CREATE TABLE message (id text PRIMARY KEY, session_id text NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL); CREATE INDEX message_session_idx ON message (session_id);");
            program.does("CREATE TABLE part (id text PRIMARY KEY, message_id text NOT NULL, session_id text NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL); CREATE INDEX part_message_idx ON part (message_id);");
            let now = now_ms();
            let mut n = 0;
            let mut message = |program: &mut Program, session: &str, mins: u64, data: Value, parts: &[Value]| {
                n += 1;
                let at = now - mins * 60_000;
                program.does(&format!("INSERT INTO message VALUES ('m{n}', '{session}', {at}, {at}, {});", quoted(data)));
                for (i, part) in parts.iter().enumerate() {
                    program.does(&format!("INSERT INTO part VALUES ('p{n}-{i}', 'm{n}', '{session}', {at}, {at}, {});", quoted(part.clone())));
                }
            };
            for (born, (id, parent, title, archived)) in [("works", "NULL", "New session - 2026-12-25T01:00:00.000Z", "NULL"), ("reports", "NULL", "Tidy the README", "NULL"), ("helps", "'works'", "x", "NULL"), ("archived", "NULL", "x", "5"), ("asks", "NULL", "x", "NULL"), ("old", "NULL", "x", "NULL"), ("empty", "NULL", "x", "NULL")].into_iter().enumerate() {
                program.does(&format!("INSERT INTO session VALUES ('{id}', {parent}, '/tmp/my.proj', '{title}', {born}, 1, {archived});"));
            }
            let user = json!({"role": "user", "time": {"created": 1}});
            let ended = |mins: u64| json!({"role": "assistant", "finish": "stop", "time": {"created": 1, "completed": now - mins * 60_000}});
            let runs = json!({"role": "assistant", "time": {"created": 1}});
            for id in ["helps", "archived", "works"] {
                message(&mut program, id, 1, user.clone(), &[]);
                message(&mut program, id, 1, runs.clone(), &[tool("bash", "running", json!({"command": "cargo test"}))]);
            }
            message(&mut program, "reports", 3, ended(3), &[json!({"type": "text", "text": "it's done"}), json!({"type": "step-finish"})]);
            message(&mut program, "asks", 2, runs, &[tool("question", "running", json!({"questions": [{"question": "어느 쪽으로 할까요?"}]}))]);
            message(&mut program, "old", 200, ended(200), &[]);

            // Windows lets nobody read the end of the last one, where the locks are.
            let files = || ["opencode.db", "opencode.db-wal", "opencode.db-shm"].map(|name| if cfg!(windows) && name.ends_with("shm") { beginning(&program.root.join(name)) } else { fs::read(program.root.join(name)).unwrap() });
            let before = files();
            let mut watcher = program.watcher();
            let scan = watcher.scan();
            assert_eq!(shown(&scan), ["opencode:works Work run [my.proj] [cargo test] 0", "opencode:reports Wait report [Tidy the README] [] 3", "opencode:asks Wait ask [x] [어느 쪽으로 할까요?] 2"].map(|cat| cat.replace("어느 쪽으로 할까요?] 2", &format!("어느 쪽으로 할까요?] {}", (now - 5) / 60_000))));
            assert_eq!((scan.cats[0].pid, scan.cats[0].host.as_str()), (program.process.id(), "opencode:/tmp/my.proj"));
            assert!(before == files(), "reading changes nothing, not even in the file the programs share");

            // It goes on writing while it is watched, and the next scan sees that.
            message(&mut program, "works", 0, ended(0), &[json!({"type": "text", "text": "다 됐습니다. 올릴까요?"})]);
            let done = &watcher.scan().cats[0];
            assert_eq!((done.state, done.doing, done.detail.as_str()), (State::Wait, "ask", "다 됐습니다. 올릴까요?"));

            // OpenCode is closed: its cats go.
            program.quits();
            assert_eq!(watcher.scan(), Scan::default());
        }

        #[test]
        fn the_second_kind_of_database() {
            let mut program = Program::new("second");
            program.does("CREATE TABLE message (id text PRIMARY KEY, session_id text);"); // it is still there
            program.does("CREATE TABLE session_v2 (id text PRIMARY KEY, parent_id text, directory text NOT NULL, title text, time_created integer NOT NULL, time_updated integer NOT NULL, time_busy integer, time_idle integer, time_viewed integer, idle_outcome text, time_archived integer);");
            program.does("CREATE TABLE session_message (id text PRIMARY KEY, session_id text NOT NULL, type text NOT NULL, seq integer NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL);");
            program.does("CREATE TABLE session_part (message_id text NOT NULL, session_id text NOT NULL, ordinal integer NOT NULL, type text NOT NULL, call_id text, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL, PRIMARY KEY (message_id, ordinal));");
            let now = now_ms();
            let ago = |mins: u64| (now - mins * 60_000).to_string();
            let none = || "NULL".to_string();
            let mut born = 0;
            let mut session = |program: &mut Program, id: &str, parent: &str, [busy, idle, viewed]: [String; 3], outcome: &str| {
                born += 1;
                program.does(&format!("INSERT INTO session_v2 VALUES ('{id}', {parent}, '/tmp/my.proj', NULL, {born}, {now}, {busy}, {idle}, {viewed}, {outcome}, NULL);"));
            };
            session(&mut program, "works", "NULL", [ago(20), ago(30), none()], "'succeeded'");
            session(&mut program, "unseen", "NULL", [ago(50), ago(40), ago(45)], "'succeeded'");
            session(&mut program, "seen", "NULL", [ago(50), ago(40), ago(40)], "'succeeded'");
            session(&mut program, "terminal", "NULL", [ago(50), ago(5), none()], "'failed'");
            session(&mut program, "stopped", "NULL", [ago(50), ago(5), none()], "'interrupted'");
            session(&mut program, "helps", "'works'", [ago(5), none(), none()], "NULL");
            session(&mut program, "untouched", "NULL", [none(), none(), none()], "NULL");
            session(&mut program, "forgotten", "NULL", [ago(200), ago(100), ago(150)], "'succeeded'");
            session(&mut program, "offline", "NULL", [ago(1), none(), none()], "NULL");
            session(&mut program, "used-up", "NULL", [ago(50), ago(5), none()], "'failed'");
            for (id, more) in [("offline", json!({"content": [], "retry": {"attempt": 4, "at": now + 60_000, "error": {"type": "provider.transport", "message": "x"}}})), ("used-up", json!({"content": [], "error": {"type": "provider.free-limit", "message": "x"}}))] {
                program.does(&format!("INSERT INTO session_message VALUES ('of {id}', '{id}', 'assistant', 1, 1, 1, {});", quoted(more)));
            }
            let part = json!({"type": "tool", "id": "c", "name": "shell", "state": {"status": "running", "input": {"command": "make"}}, "time": {"created": now - 60_000}});
            program.does(&format!("INSERT INTO session_message VALUES ('m1', 'works', 'user', 1, 1, 1, '{{}}'), ('m2', 'works', 'assistant', 2, 1, {}, {});", ago(1), quoted(json!({"content": []}))));
            program.does(&format!("INSERT INTO session_part VALUES ('m2', 'works', 0, 'tool', 'c', 1, {}, {});", ago(1), quoted(part)));
            let inline = json!({"content": [{"type": "text", "text": "둘 다 됩니다. 어느 쪽이 좋을까요?"}]});
            program.does(&format!("INSERT INTO session_message VALUES ('m3', 'unseen', 'assistant', 1, 1, 1, {});", quoted(inline)));

            let scan = program.watcher().everyone();
            assert_eq!(
                shown(&scan),
                [
                    "opencode:works Work run [my.proj] [make] 0",
                    "opencode:unseen Wait ask [my.proj] [둘 다 됩니다. 어느 쪽이 좋을까요?] 40",
                    "opencode:seen Rest rest [my.proj] [] 40",
                    "opencode:terminal Wait failed [my.proj] [] 5",
                    "opencode:stopped Rest rest [my.proj] [] 5",
                    "opencode:offline Work retry [my.proj] [] 0",
                    "opencode:used-up Wait limit [my.proj] [] 5",
                ]
            );
            assert_eq!((scan.asking, scan.unread), (2, 1));
        }

        #[test]
        fn a_database_that_is_not_known_gives_nothing() {
            let mut program = Program::new("odd");
            program.does("CREATE TABLE session_v2 (id text PRIMARY KEY);");
            assert_eq!(program.watcher().scan(), Scan::default());
        }
    }
}
