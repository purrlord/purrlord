//! The sessions of Codex, from its terminal program, its app and its editor extension alike.
//!
//! Codex appends everything that happens in a session to a file of its own
//! (`~/.codex/sessions/<year>/<month>/<day>/rollout-<time>-<session>.jsonl`), with a line where a turn begins and one
//! where it ends. Whoever has a session open holds a lock on `~/.codex/thread-writer-locks/<session>.lock` for as long
//! as that lasts, so only sessions with such a lock are looked at: Codex being open is not enough, and neither is a
//! session that was closed. The lock is asked about and never taken, or Codex would find its own session in use.
//!
//! That Codex waits for a permission is not in the file: such a call looks like one that takes long. But Codex lets no
//! command keep it waiting. One that is not done after ten seconds, or thirty at the most, is answered for all the same
//! and goes on in the background, and that time stands still while you are asked. So a call that has had no answer for
//! longer than that waits for you. Other calls may take as long as they like, and show as stuck after ten minutes. A
//! question it asks is a call like any other, so that is seen at once.
//!
//! Of several calls that are made at once, each is answered only when those before it have been.

use crate::session::{file, foremost, written, Session, Turn, PERMIT};
use crate::system::held;
use crate::*;
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashMap;
use std::io::{BufRead, BufReader};

/// A command that is not done is answered for after this long, in ms, unless the call names a time of its own.
const YIELD: u64 = 10_000;
/// And after this long at the latest, as is a line of JavaScript that calls several tools.
const LONGEST: u64 = 30_000;
/// How much later than that an answer may be written down.
const SLACK: u64 = 5_000;

/// The first line of a session's file is read up to this length. It has the whole of Codex's instructions in it.
const FIRST: u64 = 4 * 1024 * 1024;

/// Where Codex keeps its records.
pub fn folder() -> PathBuf {
    told("CODEX_HOME").unwrap_or_else(|| home().join(".codex"))
}

/// What the first line of a session's file says. It never changes.
#[derive(Clone, Default, PartialEq, Eq, Debug)]
struct Meta {
    cwd: String,
    born: u64,
    /// Another session or Codex itself started it to help with something, and answers for it.
    helper: bool,
    /// A feature of Codex opened it, such as a schedule, and not you.
    alone: bool,
}

#[derive(Deserialize)]
struct FirstLine {
    payload: FirstPayload,
}

/// The few fields that are read from that line. The rest is skipped unparsed.
#[derive(Deserialize, Default)]
#[serde(default)]
struct FirstPayload {
    cwd: String,
    timestamp: String,
    source: Value,
    thread_source: Option<String>,
}

impl Meta {
    fn read(path: &Path) -> Option<Meta> {
        let mut line = String::new();
        BufReader::new(fs::File::open(path).ok()?.take(FIRST)).read_line(&mut line).ok()?;
        let first = serde_json::from_str::<FirstLine>(&line).ok()?.payload;
        let from = first.thread_source.as_deref().unwrap_or("user");
        Some(Meta {
            cwd: first.cwd,
            born: stamp(&first.timestamp).unwrap_or(0),
            helper: first.source.is_object() && first.source.get("custom").is_none() || matches!(from, "subagent" | "guardian_review" | "memory_consolidation"),
            alone: from != "user",
        })
    }
}

/// What is written down where a turn begins, and holds for all of it.
#[derive(Clone, Default, PartialEq, Eq, Debug)]
struct Start {
    /// Who asked for it, by the names `Tail` has for that, and when.
    by: Option<(&'static str, Option<u64>)>,
    asks: Option<Asks>,
}

/// Who is asked for a permission.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Asks {
    You,
    /// A reviewer that Codex starts for it.
    Another,
    /// It does without, so a call that takes long just takes long.
    Nobody,
}

/// Who asked for a turn. `alone` says that the session was not opened by you.
fn whose(trigger: Option<&str>, alone: bool) -> &'static str {
    if alone || trigger.is_some_and(|by| by.starts_with("automation")) { "scheduled" } else { "human" }
}

impl Start {
    /// What one line says of it, if it does.
    fn of(entry: &Value, alone: bool) -> Start {
        let payload = &entry["payload"];
        match (entry["type"].as_str().unwrap_or(""), payload["type"].as_str().unwrap_or("")) {
            ("turn_context", _) if payload["approval_policy"] == "never" => Start { asks: Some(Asks::Nobody), by: None },
            ("turn_context", _) => Start { asks: Some(if payload["approvals_reviewer"].as_str().is_none_or(|by| by == "user") { Asks::You } else { Asks::Another }), by: None },
            ("event_msg", "task_started" | "turn_started") => Start { by: Some((whose(payload["turn_attribution"]["turn_trigger"].as_str(), alone), entry["timestamp"].as_str().and_then(stamp))), asks: None },
            _ => Start::default(),
        }
    }

    /// The same with what an earlier line said of the rest.
    fn or(self, earlier: Start) -> Start {
        Start { by: self.by.or(earlier.by), asks: self.asks.or(earlier.asks) }
    }

    /// Adds what a line before those that are known says, until there is nothing left to know.
    fn learn(&mut self, line: &str, alone: bool) -> Option<()> {
        if ["\"task_started\"", "\"turn_started\"", "\"turn_context\""].iter().any(|mark| line.contains(mark)) {
            if let Ok(entry) = serde_json::from_str::<Value>(line) {
                *self = std::mem::take(self).or(Start::of(&entry, alone));
            }
        }
        (self.by.is_some() && self.asks.is_some()).then_some(())
    }
}

/// One session's file, as it was when last read.
struct Record {
    size: u64,
    time: SystemTime,
    meta: Option<Meta>,
    /// How the last turn began.
    start: Start,
    turn: Option<Turn>,
    tail: Tail,
}

/// Looks at the sessions of Codex.
pub struct Codex {
    root: PathBuf,
    /// Where the files of the system are that the sessions run in, if that is a Linux inside this Windows.
    system: Option<PathBuf>,
    files: HashMap<String, Option<PathBuf>>, // session id -> its file, once looked for
    records: HashMap<PathBuf, Record>,
    names: HashMap<String, String>, // session id -> its name
    named: Option<(u64, SystemTime)>, // the file with the names: its size and time when last read
    looks: u32,
}

impl Codex {
    pub fn at(root: PathBuf) -> Codex {
        Codex { root, system: None, files: HashMap::new(), records: HashMap::new(), names: HashMap::new(), named: None, looks: 0 }
    }

    /// Watches one folder of a Linux inside this Windows, whose files are at `system`.
    #[cfg(any(windows, test))]
    pub fn inside(root: PathBuf, system: &Path) -> Codex {
        Codex { system: Some(system.to_path_buf()), ..Codex::at(root) }
    }

    /// Finds the files of the sessions that have none yet. A session gets its file with the first thing you ask of it,
    /// so one that had none a moment ago is looked for again, but only where new files go: in the last two days.
    fn find(&mut self, sessions: &[String]) {
        let lost: HashSet<&String> = sessions.iter().filter(|id| !self.files.get(*id).is_some_and(Option::is_some)).collect();
        if lost.is_empty() {
            return;
        }
        let mut found: HashMap<String, (SystemTime, PathBuf)> = HashMap::new();
        let inside = |folder: PathBuf| (!wsl::going(&self.system)).then(|| fs::read_dir(folder).ok()).flatten().into_iter().flatten().flatten().map(|entry| entry.path());
        let mut days: Vec<PathBuf> = inside(self.root.join("sessions")).flat_map(inside).flat_map(inside).collect();
        if lost.iter().all(|id| self.files.contains_key(*id)) {
            days.sort();
            days.drain(..days.len().saturating_sub(2));
        }
        for path in days.into_iter().flat_map(inside) {
            let Some(id) = path.file_name().and_then(|name| name.to_str()).and_then(owner).filter(|id| lost.contains(id)) else { continue };
            // A session that was taken back to an earlier point goes on in another file.
            let Ok(time) = fs::metadata(&path).and_then(|meta| meta.modified()) else { continue };
            if found.get(&id).is_none_or(|(last, _)| *last < time) {
                found.insert(id, (time, path));
            }
        }
        for id in lost {
            self.files.insert(id.clone(), found.remove(id).map(|(_, path)| path));
        }
    }

    /// Reads the end of a session's file again if it has changed.
    fn read(&mut self, path: &Path) -> Option<(&Record, u64)> {
        let info = fs::metadata(path).ok()?;
        let time = info.modified().unwrap_or(UNIX_EPOCH);
        let last = self.records.get(path);
        if last.is_none_or(|last| last.size != info.len() || last.time != time) {
            let meta = last.and_then(|last| last.meta.clone()).or_else(|| Meta::read(path));
            let alone = meta.as_ref().is_some_and(|meta| meta.alone);
            let mut far = TAIL;
            let mut text = read_tail(path, far)?;
            // One answer may be longer than that. What was called with it, and may still wait, is before it.
            while far < info.len() && far < u64::from(FAR) * PIECE && !text.lines().any(|line| WORTH.iter().any(|mark| *mark != ANSWER && line.contains(mark))) {
                if wsl::going(&self.system) {
                    return None;
                }
                far *= 4;
                text = read_tail(path, far)?;
            }
            // A long turn began before what is read now: that was read before, or is somewhere in between.
            let (floor, known) = last.filter(|last| last.size <= info.len()).map(|last| (last.size, last.start.clone())).unwrap_or_default();
            if wsl::going(&self.system) {
                return None;
            }
            let mut start = Start::default();
            let mut learn = |line: &str| start.learn(line, alone);
            if text.lines().rev().find_map(&mut learn).is_none() && floor + far <= info.len() {
                look_back(path, floor, learn);
            }
            let start = start.or(known);
            let (turn, tail) = analyze(&text, info.len() <= far, alone, &start);
            self.records.insert(path.to_path_buf(), Record { size: info.len(), time, meta, start, turn, tail });
        }
        self.records.get(path).map(|record| (record, written(&info)))
    }

    /// Reads the names of the sessions again if there are new ones. The last one written for a session counts.
    fn name(&mut self) {
        let path = self.root.join("session_index.jsonl");
        let Ok(info) = fs::metadata(&path) else { return };
        let now = (info.len(), info.modified().unwrap_or(UNIX_EPOCH));
        if self.named == Some(now) {
            return;
        }
        let lines = read_tail(&path, TAIL).unwrap_or_default();
        self.names = lines.lines().filter_map(|line| serde_json::from_str::<Value>(line).ok()).filter_map(|entry| Some((entry["id"].as_str()?.to_string(), entry["thread_name"].as_str()?.to_string()))).collect();
        self.named = Some(now);
    }
}

impl Source for Codex {
    fn look(&mut self, now: u64) -> Look {
        self.looks = self.looks.wrapping_add(1);
        if self.looks.is_multiple_of(RETRY) {
            self.files.clear();
        }
        let mut look = Look::default();
        let Ok(locks) = fs::read_dir(self.root.join("thread-writer-locks")) else { return look };
        let locked = self.system.as_deref().map(wsl::locked);
        let mut open = Vec::new();
        for lock in locks.flatten() {
            let name = lock.file_name();
            let Some(id) = name.to_str().and_then(|name| name.strip_suffix(".lock")).filter(|id| !id.starts_with('.')) else { continue };
            match locked.as_ref().map_or_else(|| held(&lock.path()), |locked| wsl::held(&lock.path(), locked.as_ref())) {
                Some(false) => {} // left behind by a Codex that crashed
                known => open.push((id.to_string(), lock.path(), known.is_some())),
            }
        }
        if open.is_empty() {
            return look;
        }
        self.find(&open.iter().map(|(id, ..)| id.clone()).collect::<Vec<_>>());
        self.name();
        for (id, lock, sure) in open {
            if wsl::going(&self.system) {
                break;
            }
            let Some(path) = self.files.get(&id).cloned().flatten() else { continue };
            let name = self.names.get(&id).cloned().unwrap_or_default();
            let Some((Record { meta: Some(meta), turn: Some(turn), tail, .. }, written)) = self.read(&path) else { continue };
            if meta.helper {
                continue;
            }
            let (cwd, born, host) = (meta.cwd.clone(), meta.born, format!("codex:{}\n{}", lock.display(), meta.cwd));
            Session { tool: Tool::Codex, id, name, cwd, born, turn: *turn, tail: tail.clone(), written, sure, looked: Looked::Unknown, pid: 0, host }.enter(now, &mut look);
        }
        let files = &self.files;
        self.records.retain(|path, _| files.values().flatten().any(|file| file == path));
        look
    }
}

/// The session a file belongs to, by the file's name: `rollout-<time>-<session>.jsonl`, or
/// `rollout-<time>-<session>_<another id>.jsonl` once it was taken back to an earlier point.
fn owner(name: &str) -> Option<String> {
    let ids = name.strip_prefix("rollout-")?.strip_suffix(".jsonl")?.get(20..)?;
    Some(ids.split('_').next().unwrap_or(ids).to_string())
}

/// What the line with an answer to a call has in it.
const ANSWER: &str = "_call_output\"";

/// A line is read only when it has one of these in it.
const WORTH: [&str; 8] = ["\"task_started\"", "\"turn_started\"", "\"task_complete\"", "\"turn_complete\"", "\"turn_aborted\"", "\"turn_context\"", "_call\"", ANSWER];

/// Reads the lines of a session's file: how far the session is, and what it is on. `whole` says that they are all
/// there are: when none of them begins a turn, there has not been one. Otherwise the turn began before them and goes on,
/// for its end would be among them. `alone` says that the session was not opened by you, and `start` how that turn began.
fn analyze(text: &str, whole: bool, alone: bool, start: &Start) -> (Option<Turn>, Tail) {
    let mut open: Vec<(String, Call, Option<u64>)> = Vec::new(); // each with how long it takes at the most
    let mut turn = (!whole).then_some(Turn::Open);
    let mut answered = 0; // when the last answer was written down
    let mut asks = start.asks.unwrap_or(Asks::You);
    let (origin, opened) = start.by.unwrap_or((whose(None, alone), None));
    let mut tail = Tail { origin: Some(origin.to_string()), opened, ..Tail::default() };
    for line in text.lines().filter(|line| WORTH.iter().any(|mark| line.contains(mark))) {
        let Ok(entry) = serde_json::from_str::<Value>(line) else { continue };
        let at = entry["timestamp"].as_str().and_then(stamp);
        let payload = &entry["payload"];
        match (entry["type"].as_str().unwrap_or(""), payload["type"].as_str().unwrap_or("")) {
            ("turn_context", _) => asks = Start::of(&entry, alone).asks.unwrap_or(asks),
            ("event_msg", "task_started" | "turn_started") => {
                turn = Some(Turn::Open);
                open.clear();
                tail.origin = Start::of(&entry, alone).by.map(|(origin, _)| origin.to_string());
                (tail.opened, tail.question, tail.failed) = (at, None, None);
            }
            ("event_msg", "task_complete" | "turn_complete") => {
                open.clear();
                let said = payload["last_agent_message"].as_str().filter(|text| !text.trim().is_empty());
                tail.question = said.and_then(closing);
                let ended = at.unwrap_or(0);
                // One that failed is worth knowing of, and one that said nothing left nothing.
                tail.failed = failed(&payload["error"]);
                let left = (said.is_some() || tail.failed.is_some()) && news(&tail, false, ended);
                turn = Some(Turn::Over { at: ended, left });
            }
            ("event_msg", "turn_aborted") => {
                open.clear();
                tail.question = None;
                // You stopped it, unless what it may use was used up.
                let spent = payload["reason"] == "budget_limited";
                tail.failed = spent.then_some("limit");
                turn = Some(Turn::Over { at: at.unwrap_or(0), left: spent });
            }
            ("response_item", "function_call" | "custom_tool_call" | "local_shell_call") => {
                let call = Call { at, ..call(payload) };
                tail.last = Some(call.clone());
                open.push((payload["call_id"].as_str().unwrap_or("").to_string(), call, within(payload)));
            }
            ("response_item", kind) if kind.ends_with("_call_output") => {
                let id = payload["call_id"].as_str().unwrap_or("");
                open.retain(|(call, ..)| call != id);
                answered = at.unwrap_or(answered);
            }
            _ => {}
        }
    }
    let question = |call: &Call| call.tool == PERMIT || doing(&call.tool) == "ask";
    // Only the first can be late: those after it may have to wait for it. Its own time may have begun with the answer
    // before it.
    let due = open.first().and_then(|(_, call, most)| Some(call.at?.max(answered) + (*most)? + SLACK));
    tail.asked = open.first().map(|(_, call, _)| call.clone());
    tail.pending = foremost(open.into_iter().map(|(_, call, _)| call).collect()).map(|call| Call { started: asks == Asks::Nobody && !question(&call), ..call });
    tail.due = due.filter(|_| asks == Asks::You && !tail.pending.as_ref().is_some_and(question));
    (turn, tail)
}

/// What ended a turn, by the error that came with its end: a word, or one with more about it.
fn failed(error: &Value) -> Option<&'static str> {
    let info = &error["codex_error_info"];
    let kind = info.as_str().or_else(|| info.as_object()?.keys().next().map(String::as_str)).unwrap_or("");
    (!error.is_null()).then_some(if kind.ends_with("_limit_exceeded") || kind == "session_budget_exceeded" { "limit" } else { "failed" })
}

/// The line of JavaScript a call is, for one that is. The newer models call most tools like that, by a tool named
/// `exec` that runs `const r = await tools.exec_command({cmd:"ls"}); text(r.output)`.
fn script(payload: &Value) -> Option<&str> {
    payload["input"].as_str().filter(|_| payload["name"] == "exec")
}

/// The tools that a line of JavaScript calls by their names, in their order.
fn tools(code: &str) -> Vec<&str> {
    let part = |c: char| c.is_ascii_alphanumeric() || c == '_';
    let after = code.match_indices("tools.").filter(|(at, _)| !code[..*at].ends_with(part)).map(|(at, mark)| &code[at + mark.len()..]);
    after.filter_map(|rest| rest.split_once('(').map(|(name, _)| name)).filter(|name| !name.is_empty() && name.chars().all(part)).collect()
}

/// What a line of JavaScript gives a tool under this name: the first text or number that is written out there.
fn given(code: &str, key: &str) -> Option<String> {
    code.match_indices(key).filter(|(at, _)| !code[..*at].ends_with(|c: char| c.is_ascii_alphanumeric() || "_.$".contains(c))).find_map(|(at, _)| {
        let value = code[at + key.len()..].trim_start_matches(['"', '\'']).trim_start().strip_prefix(':')?.trim_start();
        let quote = value.chars().next()?;
        if !"\"'`".contains(quote) {
            let number: String = value.chars().take_while(char::is_ascii_digit).collect();
            return Some(number).filter(|number| !number.is_empty());
        }
        let (mut text, mut rest) = (String::new(), value[1..].chars());
        loop {
            match rest.next()? {
                end if end == quote => return Some(text),
                '\\' => text.push(match rest.next()? { 'n' => '\n', 't' => '\t', plain => plain }),
                plain => text.push(plain),
            }
        }
    })
}

/// How long a call takes to answer at the most, in ms, when nobody is asked about it. `None` for one that may take as
/// long as it likes.
fn within(payload: &Value) -> Option<u64> {
    let name = payload["name"].as_str().unwrap_or("");
    let waits = |time: Option<u64>| Some(time.unwrap_or(YIELD).clamp(YIELD, LONGEST));
    let Some(code) = script(payload) else {
        let input = payload["arguments"].as_str().and_then(|text| serde_json::from_str::<Value>(text).ok()).unwrap_or_default();
        return match name {
            "exec_command" => waits(input["yield_time_ms"].as_u64()),
            "apply_patch" => Some(YIELD),
            _ => None,
        };
    };
    match tools(code)[..] {
        _ if code.trim_start().starts_with("// @exec:") => None, // it may name a time of its own there
        ["exec_command"] if code.contains("require_escalated") => waits(given(code, "yield_time_ms").and_then(|time| time.parse().ok())),
        ["apply_patch"] => Some(YIELD),
        _ => Some(LONGEST),
    }
}

/// What a call of Codex's is, by the name Claude Code has for such a tool, and what it is on.
fn call(payload: &Value) -> Call {
    if let Some(code) = script(payload) {
        // The tool that asks a question may have been looked up in the same line, and is then not called by its name.
        // Looking it up asks nothing yet.
        if let Some(question) = given(code, "question").filter(|_| code.contains("request_user_input")) {
            return named("request_user_input", "", |_| question.clone());
        }
        let called = tools(code);
        let first = called.iter().find(|name| name.ends_with(PERMIT)).or(called.first()).copied().unwrap_or("exec");
        // A tool that is not a server's own may have the name of its group in front.
        let (group, name) = first.rsplit_once("__").filter(|_| !first.starts_with("mcp__")).unwrap_or(("", first));
        let group = if group.is_empty() { String::new() } else { format!("{group}__") };
        return named(name, &group, |key| if key == "input" { code.replace("\\n", "\n") } else { given(code, key).unwrap_or_default() });
    }
    let input = payload["arguments"].as_str().and_then(|text| serde_json::from_str::<Value>(text).ok()).unwrap_or_default();
    // A command is a line, or a list of words whose last is the line.
    let line = |value: &Value| value.as_str().or_else(|| value.as_array()?.last()?.as_str()).unwrap_or("").to_string();
    if payload["type"] == "local_shell_call" {
        return named("shell", "", |_| line(&payload["action"]["command"]));
    }
    // A tool of a server has the server's name beside its own.
    named(payload["name"].as_str().unwrap_or(""), payload["namespace"].as_str().unwrap_or(""), |key| match key {
        "question" => line(&input["questions"][0]["question"]),
        "input" => line(if payload["input"].is_string() { &payload["input"] } else { &input["input"] }),
        _ => line(&input[key]),
    })
}

/// The same for a tool by its name. `group` is what belongs in front of a name that is not known here, and `text` gives
/// what the call says under a key.
fn named(name: &str, group: &str, text: impl Fn(&str) -> String) -> Call {
    let runs = |line: String| if line.trim_start().starts_with("apply_patch") { ("Edit", patched(&line)) } else { ("Bash", clip(&line, 40)) };
    let (tool, about) = match name {
        "exec_command" => runs(text("cmd")),
        "shell" | "shell_command" => runs(text("command")),
        "write_stdin" | "exec" | "wait" => ("Bash", String::new()),
        "apply_patch" => ("Edit", patched(&text("input"))),
        "view_image" => ("Read", file(&text("path"))),
        "update_plan" => ("update_plan", String::new()),
        "request_user_input" => ("AskUserQuestion", clip(&text("question"), 40)),
        "request_permissions" => (PERMIT, clip(&text("reason"), 40)),
        "spawn_agent" | "send_input" | "send_message" | "followup_task" | "resume_agent" | "wait_agent" | "close_agent" => ("Agent", clip(&text("task_name").replace('_', " "), 40)),
        other => return Call { tool: format!("{group}{other}"), ..Call::default() },
    };
    Call { tool: tool.to_string(), about, ..Call::default() }
}

/// The first file that a patch changes.
fn patched(patch: &str) -> String {
    let marks = ["*** Update File: ", "*** Add File: ", "*** Delete File: "];
    patch.lines().find_map(|line| marks.iter().find_map(|mark| line.trim().strip_prefix(mark))).map(file).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::{iso, shown};
    use serde_json::json;

    fn line(at: u64, kind: &str, payload: Value) -> String {
        json!({"timestamp": iso(at), "ordinal": 1, "type": kind, "payload": payload}).to_string()
    }

    fn began(at: u64) -> String {
        line(at, "event_msg", json!({"type": "task_started", "turn_id": "t", "model_context_window": 1}))
    }

    fn ended(at: u64, said: &str) -> String {
        line(at, "event_msg", json!({"type": "task_complete", "turn_id": "t", "last_agent_message": said}))
    }

    fn calls(at: u64, id: &str, name: &str, input: Value) -> String {
        line(at, "response_item", json!({"type": "function_call", "name": name, "arguments": input.to_string(), "call_id": id}))
    }

    fn answers(at: u64, id: &str) -> String {
        line(at, "response_item", json!({"type": "function_call_output", "call_id": id, "output": "ok"}))
    }

    fn read(lines: &[String]) -> (Option<Turn>, Tail) {
        analyze(&lines.join("\n"), true, false, &Start::default())
    }

    #[test]
    fn a_turn_begins_and_ends() {
        assert_eq!(read(&[line(0, "session_meta", json!({}))]).0, None, "nothing was asked of it yet");
        assert_eq!(read(&[began(1_000)]).0, Some(Turn::Open));
        let (turn, tail) = read(&[began(1_000), calls(2_000, "a", "exec_command", json!({"cmd": "ls"})), answers(3_000, "a"), ended(4_000, "고쳤습니다.\n\n올릴까요?")]);
        assert_eq!((turn, tail.pending, tail.question.as_deref()), (Some(Turn::Over { at: 4_000, left: true }), None, Some("올릴까요?")));
        // The next one is asked for, and the question is answered with it.
        let (turn, tail) = read(&[ended(4_000, "올릴까요?"), began(5_000)]);
        assert_eq!((turn, tail.question), (Some(Turn::Open), None));
    }

    #[test]
    fn a_turn_that_left_nothing_to_read() {
        let stopped = |reason: &str| read(&[began(1_000), calls(2_000, "a", "exec_command", json!({"cmd": "ls"})), line(3_000, "event_msg", json!({"type": "turn_aborted", "turn_id": "t", "reason": reason}))]);
        assert_eq!(stopped("interrupted").0, Some(Turn::Over { at: 3_000, left: false }));
        assert_eq!(stopped("interrupted").1.pending, None);
        let spent = stopped("budget_limited");
        assert_eq!((spent.0, spent.1.failed), (Some(Turn::Over { at: 3_000, left: true }), Some("limit")));
        let over = |payload: Value| read(&[began(1_000), line(3_000, "event_msg", payload)]).0;
        assert_eq!(over(json!({"type": "task_complete", "last_agent_message": null})), Some(Turn::Over { at: 3_000, left: false }));
        assert_eq!(over(json!({"type": "task_complete", "last_agent_message": null, "error": {"message": "x"}})), Some(Turn::Over { at: 3_000, left: true }));
        // Nobody asked for it: a schedule did.
        let beat = line(1_000, "event_msg", json!({"type": "task_started", "turn_attribution": {"turn_trigger": "automation_heartbeat_scheduled"}}));
        assert_eq!(read(&[beat, ended(900_000, "다 봤습니다.")]).0, Some(Turn::Over { at: 900_000, left: false }));
        assert_eq!(analyze(&[began(1_000), ended(900_000, "다 봤습니다.")].join("\n"), true, true, &Start::default()).0, Some(Turn::Over { at: 900_000, left: false }));
    }

    #[test]
    fn the_beginning_of_a_long_turn_is_out_of_reach() {
        let lines = [answers(1_000, "gone"), calls(2_000, "b", "exec_command", json!({"cmd": "cargo test"}))].join("\n");
        let (turn, tail) = analyze(&lines, false, false, &Start::default());
        assert_eq!((turn, tail.pending.unwrap().about), (Some(Turn::Open), "cargo test".to_string()));
    }

    #[test]
    fn calls_have_the_names_claude_code_has_for_them() {
        let on = |name: &str, input: Value| {
            let call = call(&json!({"type": "function_call", "name": name, "arguments": input.to_string()}));
            (doing(&call.tool), call.about)
        };
        let is = |doing: &'static str, about: &str| (doing, about.to_string());
        assert_eq!(on("exec_command", json!({"cmd": "cargo test --all\nls"})), is("run", "cargo test --all"));
        assert_eq!(on("shell", json!({"command": ["bash", "-lc", "npm test"]})), is("run", "npm test"));
        assert_eq!(on("exec_command", json!({"cmd": "apply_patch <<'E'\n*** Begin Patch\n*** Update File: src/a.rs\n"})), is("code", "a.rs"));
        assert_eq!(on("update_plan", json!({"plan": []})), is("plan", ""));
        assert_eq!(on("view_image", json!({"path": "/tmp/shot.png"})), is("read", "shot.png"));
        assert_eq!(on("request_user_input", json!({"questions": [{"question": "어느 쪽으로 할까요?"}]})), is("ask", "어느 쪽으로 할까요?"));
        assert_eq!(on("spawn_agent", json!({"task_name": "check_edges"})), is("talk", "check edges"));
        assert_eq!(on("wait_agent", json!({})), is("talk", ""));
        let patch = call(&json!({"type": "custom_tool_call", "name": "apply_patch", "input": "*** Begin Patch\n*** Add File: docs/new.md\n+x"}));
        assert_eq!((patch.tool.as_str(), patch.about.as_str()), ("Edit", "new.md"));
        let shell = call(&json!({"type": "local_shell_call", "action": {"type": "exec", "command": ["bash", "-lc", "make"]}}));
        assert_eq!((shell.tool.as_str(), shell.about.as_str()), ("Bash", "make"));
        let served = call(&json!({"type": "function_call", "name": "navigate", "namespace": "mcp__chrome__", "arguments": "{}"}));
        assert_eq!(doing(&served.tool), "browse");
    }

    /// The way the newer models call most tools: with a line of JavaScript.
    fn runs(at: u64, id: &str, code: &str) -> String {
        line(at, "response_item", json!({"type": "custom_tool_call", "status": "completed", "call_id": id, "name": "exec", "input": code}))
    }

    #[test]
    fn a_line_of_javascript_is_the_tool_it_calls() {
        let on = |code: &str| {
            let call = call(&json!({"type": "custom_tool_call", "name": "exec", "input": code}));
            (doing(&call.tool), call.about)
        };
        let is = |doing: &'static str, about: &str| (doing, about.to_string());
        assert_eq!(on(r#"const r = await tools.exec_command({cmd:"cargo test --all",yield_time_ms:30000}); text(r.output)"#), is("run", "cargo test --all"));
        assert_eq!(on(r#"const r = await tools.exec_command({"cmd": 'echo "it\'s"', workdir: "/tmp"});"#), is("run", r#"echo "it's""#));
        assert_eq!(on(r#"const r = await tools.apply_patch("*** Begin Patch\n*** Add File: src/hello.txt\n+hi\n*** End Patch"); text(r);"#), is("code", "hello.txt"));
        assert_eq!(on("await tools.apply_patch(`*** Begin Patch\n*** Update File: a.rs\n@@\n-x\n+y\n*** End Patch`)"), is("code", "a.rs"));
        assert_eq!(on(r#"const r = await tools.view_image({path:"/tmp/shot.png"}); image(r)"#), is("read", "shot.png"));
        assert_eq!(on(r#"await tools.collaboration__spawn_agent({task_name:"check_edges"})"#), is("talk", "check edges"));
        assert_eq!(on("text(await tools.mcp__chrome__navigate({url: u}))"), is("browse", ""));
        assert_eq!(on("text(Object.keys(mytools.list))"), is("run", ""), "it calls no tool");
        // The question's tool is called by its name, or by what it was found under.
        let ask = r#"({questions:[{header:"Color",id:"color",question:"Red or \"blue\"?",options:[]}]})"#;
        assert_eq!(on(&format!("const r = await tools.request_user_input{ask};")), is("ask", r#"Red or "blue"?"#));
        assert_eq!(on(&format!("const t = ALL_TOOLS.find(x => /message_user__request_user_input/.test(x.name)); const r = await tools[t.name]{ask};")), is("ask", r#"Red or "blue"?"#));
        assert_eq!(on("text(ALL_TOOLS.filter(x => /request_user_input/.test(x.name)))"), is("run", ""), "it is only looked for");
    }

    #[test]
    fn a_call_that_should_have_answered_waits_for_a_permission() {
        let policy = |to: &str, by: &str| line(1_500, "turn_context", json!({"approval_policy": to, "approvals_reviewer": by}));
        let due = |policy: String, call: String| read(&[began(1_000), policy, call]).1.due;
        let you = || policy("on-request", "user");
        let outside = r#"await tools.exec_command({cmd:"touch a",sandbox_permissions:"require_escalated",justification:"May I?"})"#;
        assert_eq!(due(you(), runs(2_000, "a", outside)), Some(17_000));
        assert_eq!(due(you(), runs(2_000, "a", &outside.replace("cmd:", "yield_time_ms: 20000, cmd:"))), Some(27_000));
        assert_eq!(due(you(), runs(2_000, "a", r#"await tools.apply_patch("*** Begin Patch\n*** Add File: a\n*** End Patch")"#)), Some(17_000));
        assert_eq!(due(you(), runs(2_000, "a", r#"for (const f of all) await tools.exec_command({cmd:f})"#)), Some(37_000), "several take longer");
        assert_eq!(due(you(), runs(2_000, "a", "// @exec: {\"yield_time_ms\": 120000}\nawait tools.mcp__a__b({})")), None);
        assert_eq!(due(you(), calls(2_000, "a", "exec_command", json!({"cmd": "make", "yield_time_ms": 90_000}))), Some(37_000));
        assert_eq!(due(you(), calls(2_000, "a", "wait", json!({"cell_id": "1"}))), None);
        assert_eq!(due(you(), runs(2_000, "a", r#"await tools.request_user_input({questions:[{question:"?"}]})"#)), None, "that is a question");
        // Nobody is asked, or not you.
        assert_eq!(due(policy("never", "user"), runs(2_000, "a", outside)), None);
        assert_eq!(due(policy("on-request", "auto_review"), runs(2_000, "a", outside)), None);
        // It answered.
        assert_eq!(read(&[began(1_000), you(), runs(2_000, "a", outside), line(3_000, "response_item", json!({"type": "custom_tool_call_output", "call_id": "a", "output": []}))]).1.due, None);
    }

    #[test]
    fn a_session_that_never_asks_is_not_stuck() {
        let policy = |to: &str| line(1_500, "turn_context", json!({"approval_policy": to}));
        let pending = |to: &str, name: &str| read(&[began(1_000), policy(to), calls(2_000, "a", name, json!({"cmd": "make"}))]).1.pending.unwrap();
        assert!(pending("never", "exec_command").started);
        assert!(!pending("on-request", "exec_command").started);
        assert!(!pending("never", "request_user_input").started, "a question waits for you all the same");
    }

    #[test]
    fn a_file_says_whose_it_is() {
        let id = "019b1f2a-0000-7000-8000-00000000000a";
        assert_eq!(owner(&format!("rollout-2026-01-02T03-04-05-{id}.jsonl")).as_deref(), Some(id));
        assert_eq!(owner(&format!("rollout-2026-01-02T03-04-05-{id}_019b1f2a-0000-7000-8000-00000000000b.jsonl")).as_deref(), Some(id));
        assert_eq!(owner(&format!("rollout-2026-01-02T03-04-05-{id}.jsonl.zst")), None, "packed away");
        assert_eq!(owner("notes.jsonl"), None);
    }

    /// A folder laid out like Codex's.
    struct Folder {
        root: PathBuf,
        now: u64,
        locks: Vec<fs::File>,
    }

    impl Folder {
        fn new(name: &str) -> Folder {
            let root = std::env::temp_dir().join(format!("purrlord-codex-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&root);
            fs::create_dir_all(root.join("sessions/2026/12/24")).unwrap();
            fs::create_dir_all(root.join("sessions/2026/12/25")).unwrap();
            fs::create_dir_all(root.join("thread-writer-locks")).unwrap();
            fs::write(root.join("thread-writer-locks/.coordination.lock"), "").unwrap();
            Folder { root, now: now_ms(), locks: Vec::new() }
        }

        /// A session's file. `more` is further fields of its first line.
        fn session(&self, day: &str, id: &str, born: u64, more: Value, lines: &[String]) -> PathBuf {
            let mut first = json!({"id": id, "cwd": "/tmp/my.proj", "timestamp": iso(born), "source": "cli", "base_instructions": {"text": "x".repeat(20_000)}});
            first.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
            let path = self.root.join(format!("sessions/2026/12/{day}/rollout-2026-12-{day}T10-00-00-{id}.jsonl"));
            fs::write(&path, [&[line(born, "session_meta", first)], lines].concat().join("\n")).unwrap();
            path
        }

        fn lock(&mut self, id: &str, hold: bool) {
            let file = fs::File::create(self.root.join(format!("thread-writer-locks/{id}.lock"))).unwrap();
            if hold {
                file.try_lock().unwrap();
                self.locks.push(file);
            }
        }

        fn watcher(&self) -> Watcher {
            Watcher::one(Tool::Codex, Codex::at(self.root.clone()))
        }
    }

    /// What `held` cannot tell on this system counts as held.
    #[test]
    fn only_sessions_that_are_open_get_cats() {
        let mut folder = Folder::new("open");
        let now = folder.now;
        let work = [began(now - 60_000), calls(now - 5_000, "a", "exec_command", json!({"cmd": "cargo test"}))];
        folder.session("25", "works", 1, json!({}), &work);
        folder.session("25", "closed", 2, json!({}), &work);
        folder.session("25", "crashed", 3, json!({}), &work);
        // Begun yesterday and gone on with today, in yesterday's file.
        folder.session("24", "reports", 4, json!({"source": "vscode", "thread_source": "user"}), &[began(now - 300_000), ended(now - 120_000, "고쳤습니다.")]);
        folder.session("25", "helps", 5, json!({"source": {"subagent": {"thread_spawn": {"depth": 1}}}}), &work);
        folder.session("25", "old", 6, json!({}), &[began(now - 9_000_000), ended(now - 7_200_000, "고쳤습니다.")]);
        folder.session("25", "fresh", 7, json!({}), &[]);
        fs::write(folder.root.join("session_index.jsonl"), [("reports", "Old name"), ("other", "x"), ("reports", "Tidy the README")].map(|(id, name)| json!({"id": id, "thread_name": name, "updated_at": ""}).to_string()).join("\n")).unwrap();
        for id in ["works", "reports", "helps", "old", "fresh", "nowhere"] {
            folder.lock(id, true);
        }
        folder.lock("crashed", false);
        let mut watcher = folder.watcher();
        let mut seen = shown(&watcher.scan());
        if held(&folder.root.join("thread-writer-locks/crashed.lock")).is_none() {
            seen.retain(|cat| !cat.starts_with("codex:crashed"));
        }
        assert_eq!(seen, ["codex:works Work run [my.proj] [cargo test] 0", "codex:reports Wait report [Tidy the README] [] 2"]);

        // The command answers and the turn ends with a question; the next scan sees both.
        folder.session("25", "works", 1, json!({}), &[&work[..], &[answers(now, "a"), ended(now, "다 됐습니다. 올릴까요?")]].concat());
        let done = &watcher.scan().cats[0];
        assert_eq!((done.id.as_str(), done.state, done.doing, done.detail.as_str()), ("codex:works", State::Wait, "ask", "다 됐습니다. 올릴까요?"));
        assert_eq!(done.host, format!("codex:{}\n/tmp/my.proj", folder.root.join("thread-writer-locks").join("works.lock").display()));

        // Its first question gives a session its file, and the cat is there with the next look.
        folder.session("25", "nowhere", 8, json!({}), &work);
        assert!(shown(&watcher.scan()).iter().any(|cat| cat.starts_with("codex:nowhere Work")));

        // Turned off, it is not looked at.
        watcher.watch(Tool::Codex, false);
        assert_eq!(watcher.scan(), Scan::default());
        watcher.watch(Tool::Codex, true);
        assert!(!watcher.scan().cats.is_empty());
        fs::remove_dir_all(&folder.root).unwrap();
    }

    /// A session that began `ago` ms ago and may ask you, with calls that were made at once a second later.
    fn asked(folder: &Folder, ago: u64, more: &[String]) -> Vec<String> {
        let at = folder.now - ago;
        let policy = line(at, "turn_context", json!({"approval_policy": "on-request", "approvals_reviewer": "user"}));
        folder.session("25", "s", 1, json!({}), &[&[began(at), policy], more].concat());
        shown(&folder.watcher().scan())
    }

    /// Codex writes the answers down in the order of the calls, so one that is done may have to wait for the one before.
    #[test]
    fn of_several_calls_the_first_is_the_one_that_waits_for_you() {
        let mut folder = Folder::new("several");
        folder.lock("s", true);
        let at = folder.now - 17_000;
        let quick = |id: &str| calls(at, id, "exec_command", json!({"cmd": "cargo publish"}));
        let slow = |id: &str| calls(at, id, "exec_command", json!({"cmd": "cargo test", "yield_time_ms": 30_000}));
        assert_eq!(asked(&folder, 18_000, &[quick("a"), slow("b")]), ["codex:s Wait permit [my.proj] [cargo publish] 0"]);
        assert_eq!(asked(&folder, 18_000, &[slow("a"), quick("b")]), ["codex:s Work run [my.proj] [cargo publish] 0"], "the first may take that long");
        assert_eq!(asked(&folder, 18_000, &[calls(at, "a", "wait_agent", json!({})), quick("b")]), ["codex:s Work run [my.proj] [cargo publish] 0"], "and this one as long as it likes");
        // The second had its turn only once you had said yes to the first.
        assert_eq!(asked(&folder, 18_000, &[quick("a"), quick("b"), answers(folder.now - 1_000, "a")]), ["codex:s Work run [my.proj] [cargo publish] 0"]);
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn a_long_answer_does_not_hide_what_waits_behind_it() {
        let mut folder = Folder::new("picture");
        folder.lock("s", true);
        let at = folder.now - 17_000;
        let picture = |bytes: usize| line(at + 500, "response_item", json!({"type": "function_call_output", "call_id": "a", "output": "x".repeat(bytes)}));
        let both = [calls(at, "a", "view_image", json!({"path": "a.png"})), calls(at, "b", "exec_command", json!({"cmd": "cargo publish"}))];
        for bytes in [TAIL as usize - 200, TAIL as usize + 1, 3 * PIECE as usize] {
            assert_eq!(asked(&folder, 18_000, &[&both[..], &[picture(bytes)]].concat()), ["codex:s Wait permit [my.proj] [cargo publish] 0"], "{bytes}");
        }
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn a_turn_that_an_error_ended_says_why() {
        let mut folder = Folder::new("failed");
        folder.lock("s", true);
        let shows = |trigger: Value, error: Value| {
            let now = folder.now;
            let begins = line(now - 200_000, "event_msg", json!({"type": "task_started", "turn_attribution": {"turn_trigger": trigger}}));
            let ends = line(now - 120_000, "event_msg", json!({"type": "task_complete", "turn_id": "t", "last_agent_message": null, "error": error}));
            folder.session("25", "s", 1, json!({}), &[begins, ends]);
            shown(&folder.watcher().scan()).concat()
        };
        let error = |info: Value| json!({"message": "x", "codex_error_info": info});
        assert_eq!(shows(Value::Null, error(json!("usage_limit_exceeded"))), "codex:s Wait limit [my.proj] [] 2");
        assert_eq!(shows(Value::Null, error(json!({"response_too_many_failed_attempts": {"http_status_code": 503}}))), "codex:s Wait failed [my.proj] [] 2");
        assert_eq!(shows(Value::Null, error(Value::Null)), "codex:s Wait failed [my.proj] [] 2");
        assert_eq!(shows(Value::Null, error(json!("session_budget_exceeded"))), "codex:s Wait limit [my.proj] [] 2");
        assert_eq!(shows(Value::Null, Value::Null), "codex:s Rest rest [my.proj] [] 2", "it said nothing");
        assert_eq!(shows(json!("automation_heartbeat_scheduled"), error(json!("usage_limit_exceeded"))), "codex:s Rest rest [my.proj] [] 2");
        fs::remove_dir_all(&folder.root).unwrap();
    }

    /// Enough commands and their answers that nothing before them is in the end that is read.
    fn much(at: u64) -> Vec<String> {
        let work: Vec<String> = (0..2_000).flat_map(|n| [calls(at, &format!("c{n}"), "exec_command", json!({"cmd": "cargo test --all"})), answers(at, &format!("c{n}"))]).collect();
        assert!(work.join("\n").len() as u64 > TAIL);
        work
    }

    #[test]
    fn a_long_turn_is_followed_back_to_its_beginning() {
        let mut folder = Folder::new("long");
        for id in ["nightly", "mine", "reviewed"] {
            folder.lock(id, true);
        }
        let now = folder.now;
        let beat = line(now - 400_000, "event_msg", json!({"type": "task_started", "turn_attribution": {"turn_trigger": "automation_heartbeat_scheduled"}}));
        let done = ended(now - 60_000, "다 봤습니다. 고칠까요?");
        let first = [began(now - 900_000), ended(now - 800_000, "끝.")];
        folder.session("25", "nightly", 1, json!({}), &[&first[..], std::slice::from_ref(&beat), &much(now - 300_000), std::slice::from_ref(&done)].concat());
        folder.session("25", "mine", 2, json!({}), &[&[beat.clone(), ended(now - 390_000, "끝."), began(now - 380_000)], &much(now - 300_000)[..], std::slice::from_ref(&done)].concat());
        // Another agent is asked for its permissions, and takes its time.
        let policy = line(now - 400_000, "turn_context", json!({"approval_policy": "on-request", "approvals_reviewer": "auto_review"}));
        let waits = calls(now - 50_000, "z", "exec_command", json!({"cmd": "cargo publish"}));
        folder.session("25", "reviewed", 3, json!({}), &[&[began(now - 400_000), policy], &much(now - 300_000)[..], &[waits]].concat());
        let seen = ["codex:nightly Rest rest [my.proj] [] 1", "codex:mine Wait ask [my.proj] [다 봤습니다. 고칠까요?] 1", "codex:reviewed Work run [my.proj] [cargo publish] 0"];
        let mut watcher = folder.watcher();
        assert_eq!(shown(&watcher.scan()), seen);

        // It is the same for one that was watched from its beginning, and for one that wrote all that between two looks.
        folder.session("25", "nightly", 1, json!({}), &[&first[..], std::slice::from_ref(&beat)].concat());
        assert_eq!(shown(&watcher.scan())[0], "codex:nightly Work think [my.proj] [] 0");
        let path = folder.root.join("sessions/2026/12/25/rollout-2026-12-25T10-00-00-nightly.jsonl");
        let write = |lines: &[String]| std::io::Write::write_all(&mut fs::File::options().append(true).open(&path).unwrap(), format!("{}\n", lines.join("\n")).as_bytes()).unwrap();
        write(&[String::new()]);
        for part in much(now - 300_000).chunks(1_000) {
            write(part);
            assert_eq!(shown(&watcher.scan())[0], "codex:nightly Work think [my.proj] [] 0");
        }
        write(std::slice::from_ref(&done));
        assert_eq!(shown(&watcher.scan())[0], seen[0]);
        write(&[&[began(now - 50_000)], &much(now - 40_000)[..], std::slice::from_ref(&done)].concat());
        assert_eq!(shown(&watcher.scan())[0], "codex:nightly Wait ask [my.proj] [다 봤습니다. 고칠까요?] 1", "this one was yours");

        // As much as is read, to the byte: the line it begins with is taken for the end of one before.
        write(std::slice::from_ref(&beat));
        assert_eq!(shown(&watcher.scan())[0], "codex:nightly Work think [my.proj] [] 0");
        let mut lines = [&[began(now - 30_000)], &much(now - 20_000)[..200], std::slice::from_ref(&done)].concat();
        let short = TAIL as usize - 1 - lines.join("\n").len();
        lines.insert(1, line(now, "response_item", json!({"type": "message", "text": ""})));
        let more = short - 1 - lines[1].len();
        lines[1] = lines[1].replace(r#""text":"""#, &format!(r#""text":"{}""#, "x".repeat(more)));
        let before = fs::metadata(&path).unwrap().len();
        write(&lines);
        assert_eq!(fs::metadata(&path).unwrap().len() - before, TAIL);
        assert_eq!(shown(&watcher.scan())[0], "codex:nightly Wait ask [my.proj] [다 봤습니다. 고칠까요?] 1");
        fs::remove_dir_all(&folder.root).unwrap();
    }
}
