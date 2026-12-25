//! The sessions of Gemini CLI.
//!
//! Gemini CLI appends every message of a session to a file
//! (`~/.gemini/tmp/<project>/chats/session-<time>-<id>.jsonl`), and one that changed once more at the end. An answer
//! that calls for no tool ends the turn. The calls are written before they run, so one that has not come back can be
//! seen, and a question it asks is such a call.
//!
//! Nothing says whether Gemini CLI still runs or waits for a permission. A turn that is silent for ten minutes with no
//! call open is taken for one that was cut off, and a call open for as long shows as stuck.

use crate::session::{file, foremost, written, Session, Turn};
use crate::*;
use serde_json::Value;
use std::collections::HashMap;
use std::io::{BufRead, BufReader};

/// The first line of a session's file is read up to this length.
const FIRST: u64 = 64 * 1024;

/// Where Gemini CLI keeps its records.
pub fn folder() -> PathBuf {
    told("GEMINI_CLI_HOME").unwrap_or_else(home).join(".gemini")
}

/// No more than this of the end of a file is read.
const LONGEST: u64 = 16 * 1024 * 1024;

/// One session's file, as it was when last read.
struct Record {
    size: u64,
    time: SystemTime,
    /// What its first line says: the session and when it started.
    first: Option<(String, u64)>,
    turn: Option<Turn>,
    tail: Tail,
}

/// Looks at the sessions of Gemini CLI.
pub struct Gemini {
    root: PathBuf,
    folders: HashMap<PathBuf, SystemTime>, // a project's folder of sessions -> when one was last added
    records: HashMap<PathBuf, Record>,
    /// The files written in the last hour, and the folder of the project each belongs to.
    recent: HashMap<PathBuf, String>,
    looks: u32,
}

impl Gemini {
    pub fn at(root: PathBuf) -> Gemini {
        Gemini { root, folders: HashMap::new(), records: HashMap::new(), recent: HashMap::new(), looks: 0 }
    }

    /// Finds the sessions that are new. One that is gone on with after a long time is found a little later.
    fn find(&mut self, now: u64) {
        if self.looks.is_multiple_of(RETRY) {
            self.folders.clear();
        }
        self.looks = self.looks.wrapping_add(1);
        for project in fs::read_dir(self.root.join("tmp")).into_iter().flatten().flatten() {
            let chats = project.path().join("chats");
            let Ok(time) = fs::metadata(&chats).and_then(|info| info.modified()) else { continue };
            if self.folders.insert(chats.clone(), time) == Some(time) {
                continue;
            }
            let cwd = fs::read_to_string(project.path().join(".project_root")).map(|text| text.trim().to_string()).ok().filter(|text| !text.is_empty());
            let cwd = cwd.map(spelled).unwrap_or_else(|| project.file_name().to_string_lossy().into_owned());
            for chat in fs::read_dir(&chats).into_iter().flatten().flatten() {
                let name = chat.file_name();
                let is = name.to_str().is_some_and(|name| name.starts_with("session-") && name.ends_with(".jsonl"));
                // Not what the folder says of it: on Windows that is behind while the file is open.
                if is && fs::metadata(chat.path()).is_ok_and(|info| now.saturating_sub(written(&info)) < REST_MIN * 60_000) {
                    self.recent.insert(chat.path(), cwd.clone());
                }
            }
        }
    }

    /// Reads the end of a session's file again if it has changed.
    fn read(&mut self, path: &Path, info: &fs::Metadata) -> Option<&Record> {
        let time = info.modified().unwrap_or(UNIX_EPOCH);
        let last = self.records.get(path);
        if last.is_none_or(|last| last.size != info.len() || last.time != time) {
            let first = last.and_then(|last| last.first.clone()).or_else(|| first(path));
            let mut reach = TAIL;
            let (mut turn, mut tail) = analyze(&read_tail(path, reach)?);
            // The last message may be longer than that by itself: it has what its tools answered in it.
            while turn.is_none() && reach < info.len().min(LONGEST) {
                reach *= 4;
                (turn, tail) = analyze(&read_tail(path, reach)?);
            }
            self.records.insert(path.to_path_buf(), Record { size: info.len(), time, first, turn, tail });
        }
        self.records.get(path)
    }
}

impl Source for Gemini {
    fn look(&mut self, now: u64) -> Look {
        let mut look = Look::default();
        self.find(now);
        for (path, cwd) in self.recent.clone() {
            let info = fs::metadata(&path).ok().filter(|info| now.saturating_sub(written(info)) < REST_MIN * 60_000);
            let Some(info) = info else {
                self.recent.remove(&path);
                self.records.remove(&path);
                continue;
            };
            let Some(Record { first: Some((id, born)), turn: Some(turn), tail, .. }) = self.read(&path, &info) else { continue };
            let host = format!("gemini:{cwd}");
            Session { tool: Tool::Gemini, id: id.clone(), name: String::new(), cwd, born: *born, turn: *turn, tail: tail.clone(), written: written(&info), sure: false, looked: Looked::Unknown, pid: 0, host }.enter(now, &mut look);
        }
        look
    }
}

/// The folder as it is spelled on the disk. Gemini CLI writes it down in small letters on Windows.
fn spelled(folder: String) -> String {
    if !cfg!(windows) {
        return folder;
    }
    let real = fs::canonicalize(&folder).ok().and_then(|path| Some(path.to_str()?.strip_prefix(r"\\?\")?.to_string()));
    real.filter(|real| real.to_lowercase() == folder.to_lowercase()).unwrap_or(folder)
}

fn first(path: &Path) -> Option<(String, u64)> {
    let mut line = String::new();
    BufReader::new(fs::File::open(path).ok()?.take(FIRST)).read_line(&mut line).ok()?;
    let first = serde_json::from_str::<Value>(&line).ok()?;
    Some((first["sessionId"].as_str()?.to_string(), first["startTime"].as_str().and_then(stamp).unwrap_or(0)))
}

/// Reads the lines of a session's file: how far the session is, and what it is on.
fn analyze(text: &str) -> (Option<Turn>, Tail) {
    let mut seen: HashSet<String> = HashSet::new();
    let mut last: Option<Value> = None;
    for line in text.lines().filter(|line| line.contains("\"type\":") || line.contains("\"$rewindTo\"")) {
        let Ok(entry) = serde_json::from_str::<Value>(line) else { continue };
        if entry["$rewindTo"].is_string() {
            last = None; // you took the session back to an earlier message
            continue;
        }
        let Some(id) = entry["id"].as_str().filter(|_| matches!(entry["type"].as_str(), Some("user" | "gemini" | "error"))) else { continue };
        // A message that changed is written once more. An earlier one does not become the last by that.
        if seen.insert(id.to_string()) || last.as_ref().is_some_and(|last| last["id"] == id) {
            last = Some(entry);
        }
    }
    let Some(last) = last else { return (None, Tail::default()) };
    let at = last["timestamp"].as_str().and_then(stamp);
    let calls = last["toolCalls"].as_array().filter(|calls| !calls.is_empty());
    let is = |call: &Value, states: &[&str]| call["status"].as_str().is_some_and(|status| states.contains(&status));
    match (last["type"].as_str(), calls) {
        (Some("user"), _) => (Some(Turn::Open), Tail::default()),
        (Some("gemini"), Some(calls)) if calls.iter().all(|call| is(call, &["cancelled"])) => (Some(Turn::Over { at: at.unwrap_or(0), left: false }), Tail::default()),
        (Some("gemini"), Some(calls)) => {
            let open = calls.iter().filter(|call| !is(call, &["success", "error", "cancelled"])).map(call).collect();
            (Some(Turn::Open), Tail { pending: foremost(open), last: calls.last().map(call), ..Tail::default() })
        }
        _ => {
            let content = &last["content"];
            let said = content.as_str().map(str::to_string).unwrap_or_else(|| content.as_array().into_iter().flatten().filter_map(|part| part["text"].as_str()).collect());
            (Some(Turn::Over { at: at.unwrap_or(0), left: true }), Tail { question: closing(&said), ..Tail::default() })
        }
    }
}

/// What a call of Gemini CLI's is, by the name Claude Code has for such a tool, and what it is on.
fn call(call: &Value) -> Call {
    let input = &call["args"];
    let text = |keys: &[&str]| keys.iter().find_map(|key| input[*key].as_str().filter(|text| !text.is_empty())).unwrap_or("");
    let (tool, about) = match call["name"].as_str().unwrap_or("") {
        "run_shell_command" => ("Bash", clip(text(&["description", "command"]), 40)),
        "write_file" | "replace" => ("Edit", file(text(&["file_path"]))),
        "read_file" => ("Read", file(text(&["file_path"]))),
        "glob" | "grep_search" => ("Grep", clip(text(&["pattern"]), 40)),
        "read_many_files" | "list_directory" | "get_internal_docs" => ("Grep", String::new()),
        "google_web_search" => ("WebSearch", clip(text(&["query"]), 40)),
        "web_fetch" => ("WebFetch", String::new()),
        "write_todos" | "enter_plan_mode" => ("update_plan", String::new()),
        "activate_skill" => ("Skill", String::new()),
        "invoke_agent" => ("Agent", String::new()),
        "ask_user" => ("AskUserQuestion", clip(input["questions"][0]["question"].as_str().unwrap_or(""), 40)),
        "exit_plan_mode" => ("ExitPlanMode", String::new()),
        other => (other, String::new()),
    };
    Call { tool: tool.to_string(), about, started: false, at: call["timestamp"].as_str().and_then(stamp) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::{iso, shown};
    use serde_json::json;

    fn message(id: &str, at: u64, kind: &str, text: &str) -> Value {
        json!({"id": id, "timestamp": iso(at), "type": kind, "content": text})
    }

    fn with(mut message: Value, calls: Value) -> Value {
        message["toolCalls"] = calls;
        message
    }

    fn read(lines: &[Value]) -> (Option<Turn>, Tail) {
        analyze(&lines.iter().map(Value::to_string).collect::<Vec<_>>().join("\n"))
    }

    #[test]
    fn an_answer_without_calls_ends_the_turn() {
        let runs = |status: &str| json!([{"id": "c", "name": "run_shell_command", "args": {"command": "npm test"}, "status": status, "timestamp": iso(2_500)}]);
        let asked = message("1", 1_000, "user", "go");
        assert_eq!(read(&[json!({"sessionId": "s", "kind": "main"})]).0, None);
        assert_eq!(read(std::slice::from_ref(&asked)).0, Some(Turn::Open));
        let begun = with(message("2", 2_000, "gemini", "돌려 볼까요?"), runs("scheduled"));
        let (turn, tail) = read(&[asked.clone(), message("2", 2_000, "gemini", "돌려 볼까요?"), begun.clone()]);
        assert_eq!((turn, tail.pending), (Some(Turn::Open), Some(Call { tool: "Bash".into(), about: "npm test".into(), started: false, at: Some(2_500) })));
        let ran = with(message("2", 2_000, "gemini", ""), runs("success"));
        assert_eq!(read(&[asked.clone(), begun.clone(), ran.clone()]), (Some(Turn::Open), Tail { last: Some(Call { tool: "Bash".into(), about: "npm test".into(), started: false, at: Some(2_500) }), ..Tail::default() }));
        let (turn, tail) = read(&[asked.clone(), begun.clone(), ran.clone(), message("3", 3_000, "user", ""), message("4", 4_000, "gemini", "다 됐습니다. 올릴까요?"), json!({"$set": {"lastUpdated": iso(4_000)}})]);
        assert_eq!((turn, tail.question.as_deref()), (Some(Turn::Over { at: 4_000, left: true }), Some("다 됐습니다. 올릴까요?")));
        // An earlier message that is written once more is not the last.
        assert_eq!(read(&[asked.clone(), begun.clone(), message("4", 4_000, "gemini", "끝."), ran]).0, Some(Turn::Over { at: 4_000, left: true }));
        // You said no, or went back.
        assert_eq!(read(&[asked.clone(), begun, with(message("2", 2_000, "gemini", ""), runs("cancelled"))]).0, Some(Turn::Over { at: 2_000, left: false }));
        assert_eq!(read(&[asked, json!({"$rewindTo": "1"})]).0, None);
    }

    #[test]
    fn a_folder_has_the_letters_it_has_on_the_disk() {
        let root = std::env::temp_dir().join(format!("purrlord-Spelled-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let real = fs::canonicalize(&root).unwrap().to_str().unwrap().trim_start_matches(r"\\?\").to_string();
        assert_eq!(spelled(real.clone()), real);
        #[cfg(windows)]
        assert_eq!(spelled(real.to_lowercase()), real);
        fs::remove_dir_all(&root).unwrap();
        assert_eq!(spelled("gone/for good".into()), "gone/for good");
    }

    #[test]
    fn a_scan_reads_a_folder_like_gemini_clis() {
        let root = std::env::temp_dir().join(format!("purrlord-gemini-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let chats = root.join("tmp/my-proj/chats");
        fs::create_dir_all(chats.join("parent")).unwrap();
        fs::write(root.join("tmp/my-proj/.project_root"), "/tmp/my.proj").unwrap();
        let now = now_ms();
        let chat = |file: &str, id: &str, born: u64, lines: &[Value]| {
            let first = json!({"sessionId": id, "projectHash": "x", "startTime": iso(born), "kind": "main"});
            fs::write(chats.join(file), [&[first], lines].concat().iter().map(Value::to_string).collect::<Vec<_>>().join("\n")).unwrap();
        };
        let asks = json!([{"id": "c", "name": "ask_user", "args": {"questions": [{"question": "어느 쪽으로 할까요?"}]}, "status": "scheduled", "timestamp": iso(now - 120_000)}]);
        chat("session-2026-12-25T10-00-a.jsonl", "a", 1_000, &[message("1", now, "user", "go")]);
        chat("session-2026-12-25T10-00-b.jsonl", "b", 2_000, &[message("1", now, "user", "go"), with(message("2", now, "gemini", ""), asks)]);
        chat("parent/c.jsonl", "c", 3_000, &[message("1", now, "user", "go")]);
        let mut watcher = Watcher { sources: vec![(Tool::Gemini, Box::new(Gemini::at(root.clone())))], off: HashSet::new() };
        assert_eq!(shown(&watcher.scan()), ["gemini:a Work think [my.proj] [] 0", "gemini:b Wait ask [my.proj] [어느 쪽으로 할까요?] 2"]);
        chat("session-2026-12-25T10-00-a.jsonl", "a", 1_000, &[message("1", now, "user", "go"), message("2", now, "gemini", "끝났습니다.")]);
        assert_eq!(shown(&watcher.scan())[0], "gemini:a Wait report [my.proj] [] 0");
        // What a tool answered is in the message that asked for it, however long that is.
        let read = json!([{"id": "c", "name": "read_file", "args": {"file_path": "/tmp/my.proj/a.rs"}, "status": "success", "timestamp": iso(now), "result": "x".repeat(5 * TAIL as usize)}]);
        chat("session-2026-12-25T10-00-a.jsonl", "a", 1_000, &[message("1", now, "user", "go"), with(message("2", now, "gemini", ""), read)]);
        assert_eq!(shown(&watcher.scan())[0], "gemini:a Work think [my.proj] [] 0");
        fs::remove_dir_all(&root).unwrap();
    }
}
