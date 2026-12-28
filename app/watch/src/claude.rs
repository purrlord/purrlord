//! The sessions of Claude Code.
//!
//! Claude Code keeps one small file for every running session (`~/.claude/sessions/<pid>.json`, with a status of
//! busy, idle or waiting) and appends every message to a transcript
//! (`~/.claude/projects/<folder>/<session>.jsonl`). The Claude desktop app keeps one more file for every session it
//! runs, which says whether another session started this one and when you last opened it. A scan reads the small
//! files and the end of each transcript.
//!
//! An agent that a session sends off has a transcript of its own and a small file beside it, in the folder `subagents`
//! next to the transcript of the session. From 2.1.304 on that file says when the agent is done.

use crate::system::alive;
use crate::*;
use serde::Deserialize;
use serde_json::Value;
use std::cmp::Reverse;
use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::time::Duration;

/// Where Claude Code keeps its records.
pub fn folder() -> PathBuf {
    told("CLAUDE_CONFIG_DIR").unwrap_or_else(|| home().join(".claude"))
}

/// The first version of Claude Code that writes down when an agent is done. Before it nothing tells one that is done from
/// one that thinks for long.
const MARKS: [u32; 3] = [2, 1, 304];
/// So many agents of a session get a cat.
const AIDES: usize = 2;
/// And only those that have been at it for so many ms: most of the others would be gone before they sat down.
const LASTS: u64 = 20_000;

/// So much later than another copy a transcript was written to if it is the one that the session goes on in.
const LATER: Duration = Duration::from_secs(10);

/// What a tool call is on: the file, what the command is for, what is searched, what is asked.
fn about(tool: &str, input: &Value) -> String {
    let text = |key: &str| input[key].as_str().unwrap_or("");
    let file = |key: &str| text(key).rsplit(['/', '\\']).next().unwrap_or("");
    let found = match tool {
        "Edit" | "Write" | "MultiEdit" | "Read" => file("file_path"),
        "NotebookEdit" => file("notebook_path"),
        "Bash" if !text("description").is_empty() => text("description"),
        "Bash" => text("command"),
        "Grep" | "Glob" => text("pattern"),
        "WebSearch" => text("query"),
        "Agent" | "Task" => text("description"),
        "AskUserQuestion" => input["questions"][0]["question"].as_str().unwrap_or(""),
        _ => "",
    };
    clip(found, 40)
}

/// A line is read only when it has one of these in it.
const WORTH: [&str; 6] = ["\"tool_use\"", "\"tool_result\"", "\"call-started\"", "\"turnOrigin\"", "\"type\":\"assistant\"", "\"api_error\""];

/// Reads transcript lines (one JSON object a line): the tool call that is still open, who opened the last turn,
/// and how the last answer closes.
fn analyze(text: &str) -> Tail {
    follow(text, false)
}

/// The same, for a transcript of an agent (`aside`) or of a session, where the messages of agents are left out.
fn follow(text: &str, aside: bool) -> Tail {
    let mut open: Vec<(String, Call, &Value)> = Vec::new(); // call id, the call, and the message it is in
    let mut started = HashSet::new(); // ids of the calls Claude Code marked as started
    let mut said: Option<&str> = None; // the answer the turn closes with, so far
    let mut tail = Tail::default();
    let mut entries = Vec::new();
    for line in text.lines() {
        if WORTH.iter().any(|mark| line.contains(mark)) {
            entries.extend(serde_json::from_str::<Value>(line).ok());
        }
    }
    for entry in &entries {
        if !aside && entry["isSidechain"].as_bool() == Some(true) {
            continue; // a subagent's own messages
        }
        let kind = entry["type"].as_str().unwrap_or("");
        if kind == "call-started" {
            started.extend(entry["toolUseId"].as_str());
            continue;
        }
        if kind == "system" && entry["subtype"] == "api_error" {
            let next = entry["timestamp"].as_str().and_then(stamp).map(|at| at + entry["retryInMs"].as_f64().unwrap_or(0.0) as u64);
            tail.retry = next.and_then(|next| again(entry["retryAttempt"].as_u64(), next));
            continue;
        }
        if ["user", "assistant"].contains(&kind) {
            (tail.retry, tail.failed) = (None, None); // it went on after that
        }
        if entry["isApiErrorMessage"].as_bool() == Some(true) {
            tail.failed = Some(if entry["error"] == "rate_limit" { "limit" } else { "failed" });
            said = None;
            continue;
        }
        if let (true, Some(origin)) = (kind == "user", entry["turnOrigin"].as_str()) {
            tail.origin = Some(origin.to_string());
            tail.opened = entry["timestamp"].as_str().and_then(stamp);
            said = None;
        }
        let Some(parts) = entry["message"]["content"].as_array() else { continue };
        for part in parts {
            match (kind, part["type"].as_str()) {
                ("assistant", Some("tool_use")) => {
                    let tool = part["name"].as_str().unwrap_or("");
                    let at = entry["timestamp"].as_str().and_then(stamp);
                    let call = Call { tool: tool.to_string(), about: about(tool, &part["input"]), started: false, at };
                    tail.last = Some(call.clone());
                    open.push((part["id"].as_str().unwrap_or("").to_string(), call, &entry["message"]["id"]));
                    said = None; // it went on working after what it said
                }
                ("assistant", Some("text")) => said = part["text"].as_str().filter(|text| !text.trim().is_empty()).or(said),
                ("user", Some("tool_result")) => {
                    let id = part["tool_use_id"].as_str().unwrap_or("");
                    open.retain(|(call, ..)| call != id);
                }
                _ => {}
            }
        }
    }
    // Those of an earlier message were cut off with their turn.
    let same = |message: &Value| open.last().is_some_and(|(.., last)| *last == message);
    tail.asked = open.iter().find(|(id, _, message)| same(message) && !started.contains(id.as_str())).map(|(_, call, _)| call.clone());
    tail.pending = open.pop().map(|(id, call, _)| Call { started: started.contains(id.as_str()), ..call });
    tail.question = said.and_then(closing);
    tail
}

/// The message that opened a turn: who sent it and when.
fn opener(line: &str) -> Option<(String, Option<u64>)> {
    if !line.contains("\"turnOrigin\":\"") {
        return None;
    }
    let entry = serde_json::from_str::<Value>(line).ok()?;
    if entry["type"] != "user" || entry["isSidechain"].as_bool() == Some(true) {
        return None;
    }
    Some((entry["turnOrigin"].as_str()?.to_string(), entry["timestamp"].as_str().and_then(stamp)))
}

/// One session file.
#[derive(Clone, Debug)]
struct Entry {
    pid: u32,
    session: String,
    cwd: String,
    name: String,
    status: String,
    /// What Claude Code says the session is stopped on. Empty when it does not say.
    waiting_for: String,
    /// The desktop app's name for the session. Empty for a session in a terminal.
    host: String,
    updated: u64,
    born: u64,
    /// It writes down when an agent is done.
    marks: bool,
}

impl Entry {
    fn from(v: &Value) -> Option<Entry> {
        let ms = |key: &str| v[key].as_u64();
        Some(Entry {
            pid: u32::try_from(v["pid"].as_u64()?).ok()?,
            session: v["sessionId"].as_str()?.to_string(),
            cwd: v["cwd"].as_str().unwrap_or("").to_string(),
            name: v["name"].as_str().unwrap_or("").to_string(),
            status: v["status"].as_str().unwrap_or("idle").to_string(),
            waiting_for: v["waitingFor"].as_str().unwrap_or("").to_string(),
            host: v["hostSessionId"].as_str().unwrap_or("").to_string(),
            updated: ms("statusUpdatedAt").or(ms("updatedAt")).or(ms("startedAt"))?,
            born: ms("startedAt").unwrap_or(0),
            marks: v["version"].as_str().is_some_and(|version| version.split('.').map(|part| part.parse().unwrap_or(0)).ge(MARKS)),
        })
    }
}

/// An agent that a session sent off and that is not known to be done.
struct Agent {
    /// What its files are called, without what comes after the first dot.
    name: String,
    /// What it is to do, in a few words.
    title: String,
    /// When it began, in milliseconds since 1970, once its transcript says so.
    began: Option<u64>,
    said: Option<(u64, SystemTime)>, // the size and time of its small file when last read
    read: Option<(u64, SystemTime, Option<Tail>)>, // those of its transcript, and what its end says, if it was not interrupted there
}

impl Agent {
    /// Whether it may still be at work, or has to be looked at again. One that began before the session's process did ended
    /// with the one before that, and one that another agent sent off is that one's.
    fn goes_on(&mut self, folder: &Path, born: u64) -> bool {
        let path = folder.join(format!("{}.meta.json", self.name));
        let stamp = fs::metadata(&path).ok().map(|info| (info.len(), info.modified().unwrap_or(UNIX_EPOCH)));
        if stamp.is_some() && self.said != stamp {
            // One caught half-written is read again the next time.
            if let Some(meta) = fs::read(&path).ok().and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok()) {
                if meta["finished"] == true || meta["stoppedByUser"] == true || meta["parentAgentId"].is_string() {
                    return false;
                }
                (self.said, self.title) = (stamp, clip(meta["description"].as_str().unwrap_or(""), 30));
            }
        }
        if self.began.is_none() {
            let path = folder.join(format!("{}.jsonl", self.name));
            self.began = began(&path);
            if self.began.is_none() && fs::metadata(&path).is_ok_and(|info| info.len() >= PIECE) {
                return false; // it will not be found the next time either
            }
        }
        self.began.is_none_or(|began| began >= born)
    }

    /// What it does and on what, if it has been at it for long enough and has not gone quiet.
    fn works(&mut self, folder: &Path, now: u64) -> Option<(&'static str, String)> {
        self.began.filter(|began| now.saturating_sub(*began) >= LASTS)?;
        let path = folder.join(format!("{}.jsonl", self.name));
        let info = fs::metadata(&path).ok()?;
        let written = info.modified().unwrap_or(UNIX_EPOCH);
        if self.read.as_ref().is_none_or(|(size, time, _)| (*size, *time) != (info.len(), written)) {
            let text = read_tail(&path, TAIL)?;
            let cut = text.lines().last().is_some_and(|line| line.contains("\"[Request interrupted by user"));
            self.read = Some((info.len(), written, (!cut).then(|| follow(&text, true))));
        }
        let tail = self.read.as_ref()?.2.as_ref()?;
        let silent = SystemTime::now().duration_since(written).map(|d| d.as_secs() / 60).unwrap_or(0);
        if silent >= if tail.pending.is_some() { REST_MIN } else { STUCK_MIN } {
            return None;
        }
        let does = tail.pending.as_ref().map(|call| doing(&call.tool)).filter(|does| *does != "ask").unwrap_or("think"); // it has nobody to ask
        let (_, does) = cut_off(Some(tail), (State::Work, does), now);
        let about = tail.pending.as_ref().filter(|_| does != "retry").map(|call| call.about.clone());
        Some((does, about.unwrap_or_default()))
    }
}

/// When the first message of a transcript was written. It may be a long one, and a line without a time may be before it.
fn began(path: &Path) -> Option<u64> {
    let lines = BufReader::new(fs::File::open(path).ok()?.take(PIECE)).split(b'\n').map_while(Result::ok);
    lines.take(8).find_map(|line| stamp(String::from_utf8_lossy(&line).split_once("\"timestamp\":\"")?.1.get(..24)?))
}

/// The agents a session sent off.
#[derive(Default)]
struct Crew {
    listed: Option<SystemTime>, // when their folder had last changed as it was listed
    known: HashSet<String>,     // the ones that were in it
    open: Vec<Agent>,           // and of these the ones that may be at work
    seats: [Option<String>; AIDES], // which of them have a cat
}

/// What the desktop app's file says about a session.
#[derive(Clone, Default, PartialEq, Eq, Debug)]
struct Meta {
    /// Another session started it, and it has not been cut loose since.
    child: bool,
    /// The app's name for that session, for a child.
    parent: Option<String>,
    /// When you last opened it, in milliseconds since 1970.
    focused: Option<u64>,
    archived: bool,
}

/// The few fields that are read from that file. It is a few hundred kilobytes; the rest is skipped unparsed.
#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct MetaFile {
    spawned_from: Option<Value>,
    lineage_detached: Option<bool>,
    last_focused_at: Option<f64>,
    is_archived: Option<bool>,
}

/// Something a session left for you to read.
#[derive(Clone, Debug)]
struct Owed {
    /// When the turn ended, in milliseconds since 1970.
    at: u64,
    /// The question it closed with, if it did.
    question: Option<String>,
    /// See `Tail::failed`.
    failed: Option<&'static str>,
}

/// Looks at the sessions of Claude Code.
pub struct Claude {
    root: PathBuf,
    /// Where the files of the system are that the sessions run in, if that is a Linux inside this Windows.
    system: Option<PathBuf>,
    /// Says where the desktop app keeps its file for each session, in the order to look through. An update of the app
    /// may move them.
    desktop: Box<dyn Fn() -> Vec<PathBuf> + Send>,
    entries: HashMap<String, Entry>,           // session file name -> what it last said
    transcripts: HashMap<(String, String), Option<PathBuf>>, // session id and working folder -> its transcript, once looked for
    tails: HashMap<PathBuf, (u64, SystemTime, bool, Tail)>, // transcript -> its size and time when last read, and whether the opener was looked for
    hosts: HashMap<String, Option<PathBuf>>,   // the app's name for a session -> the app's file, once looked for
    metas: HashMap<PathBuf, (u64, SystemTime, Meta)>, // the app's file -> its size and time when last read
    owed: HashMap<String, Owed>,               // session id -> the last thing it left for you to read
    crews: HashMap<String, Crew>,              // session id -> the agents it sent off
    scans: u32,
}

impl Claude {
    /// Watches Claude Code's folder, `.claude` in the home folder, and the desktop app's. With `$CLAUDE_CONFIG_DIR`
    /// set, that folder is watched and nothing else.
    pub fn new() -> Claude {
        match told("CLAUDE_CONFIG_DIR") {
            Some(root) => Claude::at(root),
            None => Claude { desktop: Box::new(|| desktop(&home())), ..Claude::at(folder()) },
        }
    }

    /// Watches one folder. The desktop app's files are looked for in `claude-code-sessions` inside it.
    pub fn at(root: PathBuf) -> Claude {
        let inside = root.join("claude-code-sessions");
        Claude { root, system: None, desktop: Box::new(move || vec![inside.clone()]), entries: HashMap::new(), transcripts: HashMap::new(), tails: HashMap::new(), hosts: HashMap::new(), metas: HashMap::new(), owed: HashMap::new(), crews: HashMap::new(), scans: 0 }
    }

    /// Watches one folder of a Linux inside this Windows, whose files are at `system`. The desktop app runs outside.
    #[cfg(any(windows, test))]
    pub fn inside(root: PathBuf, system: &Path) -> Claude {
        Claude { system: Some(system.to_path_buf()), desktop: Box::new(|| desktop(&home())), ..Claude::at(root) }
    }

    /// The end of a session's transcript, and how many minutes ago it was last written. With `deep`, a turn whose
    /// first message is before the end that was read is followed back to it.
    fn tail(&mut self, entry: &Entry, deep: bool) -> (Option<Tail>, u64) {
        let root = &self.root;
        let found = self.transcripts.entry((entry.session.clone(), entry.cwd.clone())).or_insert_with(|| find_transcript(root, &entry.session, &entry.cwd));
        let Some(path) = found.clone() else { return (None, 0) };
        let Ok(meta) = fs::metadata(&path) else { return (None, 0) };
        let written = meta.modified().unwrap_or(UNIX_EPOCH);
        let silent = SystemTime::now().duration_since(written).map(|d| d.as_secs() / 60).unwrap_or(0);
        let same = self.tails.get(&path).filter(|(size, time, ..)| *size == meta.len() && *time == written);
        let (mut tail, mut dug) = match same {
            Some((_, _, dug, tail)) if *dug || !deep => return (Some(tail.clone()), silent),
            Some((_, _, dug, tail)) => (tail.clone(), *dug),
            None => (analyze(&read_tail(&path, TAIL).unwrap_or_default()), false),
        };
        if deep && tail.origin.is_none() {
            if let Some((origin, opened)) = look_back(&path, 0, opener) {
                (tail.origin, tail.opened) = (Some(origin), opened);
            }
            dug = true;
        }
        self.tails.insert(path, (meta.len(), written, dug || tail.origin.is_some(), tail.clone()));
        (Some(tail), silent)
    }

    /// The agents of a session that get a cat: the number each has, what it is to do, what it does just now and on what.
    /// One that has a cat keeps it until it is done, and then the one that has been at it for longest gets one.
    fn aides(&mut self, entry: &Entry, now: u64) -> Vec<(usize, String, &'static str, String)> {
        let found = self.transcripts.get(&(entry.session.clone(), entry.cwd.clone())).cloned().flatten();
        let Some(folder) = found.map(|path| path.with_extension("").join("subagents")) else { return Vec::new() };
        let Ok(changed) = fs::metadata(&folder).and_then(|info| info.modified()) else { return Vec::new() };
        let Crew { listed, known, open, seats } = self.crews.entry(entry.session.clone()).or_default();
        if *listed != Some(changed) {
            // Files that come in one moment leave the folder with one time, on Windows for some milliseconds. So one that changed just now is listed again.
            *listed = changed.elapsed().is_ok_and(|ago| ago.as_secs() >= 1).then_some(changed);
            for file in fs::read_dir(&folder).into_iter().flatten().flatten() {
                let file = file.file_name().to_string_lossy().into_owned();
                let Some(name) = file.strip_suffix(".meta.json").filter(|name| name.starts_with("agent-")) else { continue };
                if known.insert(name.to_string()) {
                    open.push(Agent { name: name.to_string(), title: String::new(), began: None, said: None, read: None });
                }
            }
        }
        let system = &self.system;
        open.retain_mut(|agent| wsl::going(system) || agent.goes_on(&folder, entry.born));
        let has = |seats: &[Option<String>; AIDES], name: &str| seats.iter().position(|seat| seat.as_deref() == Some(name));
        open.sort_by_key(|agent| (has(seats, &agent.name).is_none(), agent.began));
        let at_work: Vec<_> = open.iter_mut().take_while(|_| !wsl::going(system)).filter_map(|agent| agent.works(&folder, now).map(|(does, about)| (agent.name.clone(), agent.title.clone(), does, about))).take(AIDES).collect();
        if wsl::going(system) {
            return Vec::new(); // those that were not looked at keep their numbers
        }
        for seat in seats.iter_mut() {
            seat.take_if(|name| !at_work.iter().any(|(each, ..)| each == name));
        }
        for (name, ..) in &at_work {
            if has(seats, name).is_none() {
                *seats.iter_mut().find(|seat| seat.is_none()).unwrap() = Some(name.clone());
            }
        }
        at_work.into_iter().map(|(name, title, does, about)| (has(seats, &name).unwrap() + 1, title, does, about)).collect()
    }

    /// What the desktop app's file says about a session. `None` for a session the app does not run.
    fn meta(&mut self, entry: &Entry) -> Option<Meta> {
        let folders = &self.desktop;
        if entry.host.is_empty() || entry.host.contains(['/', '\\']) {
            return None;
        }
        let path = self.hosts.entry(entry.host.clone()).or_insert_with(|| folders().iter().find_map(|dir| find_meta(dir, &entry.host))).clone()?;
        let info = fs::metadata(&path).ok()?;
        let written = info.modified().unwrap_or(UNIX_EPOCH);
        let last = self.metas.get(&path).cloned();
        if let Some((size, time, meta)) = &last {
            if *size == info.len() && *time == written {
                return Some(meta.clone());
            }
        }
        // A file caught half-written keeps what it said last time.
        let Some(file) = fs::read(&path).ok().and_then(|bytes| serde_json::from_slice::<MetaFile>(&bytes).ok()) else { return last.map(|(.., meta)| meta) };
        let from = file.spawned_from.filter(|_| file.lineage_detached != Some(true));
        let meta = Meta {
            child: from.is_some(),
            parent: from.and_then(|from| Some(from["sessionId"].as_str()?.to_string())),
            focused: file.last_focused_at.map(|at| at as u64),
            archived: file.is_archived == Some(true),
        };
        self.metas.insert(path, (info.len(), written, meta.clone()));
        Some(meta)
    }
}

impl Source for Claude {
    fn look(&mut self, now: u64) -> Look {
        self.scans = self.scans.wrapping_add(1);
        if self.scans.is_multiple_of(RETRY) {
            self.transcripts.clear(); // one that moved to another folder goes on in another file
            self.hosts.retain(|_, found| found.is_some());
        }
        let mut live = Vec::new();
        let mut present = HashSet::new();
        let Ok(dir) = fs::read_dir(self.root.join("sessions")) else { return Look::default() };
        for file in dir.flatten() {
            let name = file.file_name().to_string_lossy().into_owned();
            if !name.ends_with(".json") {
                continue;
            }
            // A file caught half-written keeps what it said last time.
            let read = fs::read_to_string(file.path()).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok());
            let entry = match read.as_ref().and_then(Entry::from) {
                Some(entry) => {
                    self.entries.insert(name.clone(), entry.clone());
                    entry
                }
                None => match self.entries.get(&name) {
                    Some(entry) => entry.clone(),
                    None => continue,
                },
            };
            if self.system.as_ref().map_or_else(|| alive(entry.pid, entry.born), |system| wsl::alive(system, entry.pid)) {
                present.insert(name);
                live.push(entry);
            }
        }
        self.entries.retain(|name, _| present.contains(name));
        one_each(&mut live);

        let metas: Vec<Option<Meta>> = live.iter().map(|entry| self.meta(entry)).collect();
        // The session you opened last is the one on screen in the app.
        let on_screen = metas.iter().flatten().filter_map(|meta| meta.focused).max();
        let parents: HashMap<&str, &str> = live.iter().zip(&metas).filter_map(|(entry, meta)| Some((entry.host.as_str(), meta.as_ref()?.parent.as_deref()?))).collect();
        let mut cats = Vec::new();
        let mut unread = 0;
        for (entry, meta) in live.iter().zip(&metas) {
            if wsl::going(&self.system) {
                break;
            }
            let meta = meta.as_ref();
            if meta.is_some_and(|meta| meta.archived) {
                continue;
            }
            let child = meta.is_some_and(|meta| meta.child);
            let quiet = now.saturating_sub(entry.updated) / 60_000;
            let over = !matches!(entry.status.as_str(), "busy" | "waiting");
            if over && quiet >= UNREAD_MIN {
                continue;
            }
            let (tail, silent) = self.tail(entry, over);
            // What it is stopped on, or else what it does.
            let stopped = tail.as_ref().and_then(|t| t.asked.as_ref()).filter(|_| entry.status == "waiting");
            let pending = stopped.or(tail.as_ref().and_then(|t| t.pending.as_ref()));
            let (state, doing, detail, mins) = if over {
                let fresh = match tail.as_ref() {
                    Some(tail) => news(tail, child, entry.updated).then(|| Owed { at: entry.updated, question: tail.question.clone(), failed: tail.failed }),
                    None => (!child).then_some(Owed { at: entry.updated, question: None, failed: None }),
                };
                if let Some(fresh) = fresh {
                    self.owed.insert(entry.session.clone(), fresh);
                }
                // A turn that left nothing to read does not take away what the turn before it left.
                let owed = self.owed.get(&entry.session);
                let age = owed.map(|owed| now.saturating_sub(owed.at) / 60_000);
                let looked = match (owed, meta) {
                    (Some(owed), Some(meta)) if meta.focused.is_some_and(|at| at >= owed.at) => Looked::Yes,
                    (Some(_), Some(meta)) if meta.focused.is_none() || meta.focused != on_screen => Looked::No,
                    _ => Looked::Unknown,
                };
                if looked == Looked::No && age.is_some_and(|age| (UNSEEN_MIN..UNREAD_MIN).contains(&age)) {
                    unread += 1;
                }
                let question = owed.and_then(|owed| owed.question.clone());
                let Some((state, doing)) = idle(age, question.is_some(), looked, quiet) else { continue };
                let detail = if doing == "ask" { question.unwrap_or_default() } else { String::new() };
                let doing = owed.and_then(|owed| owed.failed).filter(|_| state == State::Wait).unwrap_or(doing);
                (state, doing, detail, if state == State::Wait { age.unwrap_or(quiet) } else { quiet })
            } else {
                let (state, doing) = cut_off(tail.as_ref(), busy(&entry.status, &entry.waiting_for, tail.as_ref(), silent), now);
                let called = pending.and_then(|call| call.at).map(|at| now.saturating_sub(at) / 60_000);
                let mins = match state {
                    State::Work => 0,
                    _ if entry.status == "waiting" => quiet,
                    _ => called.unwrap_or(silent),
                };
                (state, doing, pending.filter(|_| doing != "retry").map(|call| call.about.clone()).unwrap_or_default(), mins)
            };
            let folder = entry.cwd.rsplit(['/', '\\']).next().unwrap_or("");
            let id = format!("claude:{}", entry.session);
            let kin = if entry.host.is_empty() { id.clone() } else { eldest(&entry.host, &parents).to_string() };
            let host = if entry.host.is_empty() { format!("claude:{}", entry.cwd) } else { entry.host.clone() };
            // Those of a session that is a kitten itself have no room beside it.
            for (n, title, doing, detail) in if entry.marks && !child && !wsl::going(&self.system) { self.aides(entry, now) } else { Vec::new() } {
                cats.push(Cat { id: format!("{id}:{n}"), state: State::Work, doing, title, detail, mins: 0, born: entry.born, child: true, aide: true, kin: kin.clone(), pid: entry.pid, host: host.clone() });
            }
            cats.push(Cat {
                id,
                state,
                doing,
                title: clip(if entry.name.is_empty() { folder } else { &entry.name }, 30),
                detail,
                mins,
                born: entry.born,
                child,
                aide: false,
                kin,
                pid: entry.pid,
                host,
            });
        }
        // Nothing is kept of a session that ended.
        self.owed.retain(|session, _| live.iter().any(|entry| &entry.session == session));
        self.crews.retain(|session, _| live.iter().any(|entry| &entry.session == session));
        self.transcripts.retain(|(session, _), _| live.iter().any(|entry| &entry.session == session));
        self.tails.retain(|path, _| self.transcripts.values().flatten().any(|found| found == path));
        self.hosts.retain(|host, _| live.iter().any(|entry| &entry.host == host));
        self.metas.retain(|path, _| self.hosts.values().flatten().any(|found| found == path));
        Look { cats, unread }
    }
}

/// A session that is open in two terminals is one cat all the same. It does what is done in the one that waits for you, or
/// else in the one that works, or else in the one that was used last.
fn one_each(live: &mut Vec<Entry>) {
    let mut born: HashMap<String, u64> = HashMap::new();
    for entry in live.iter() {
        let first = born.entry(entry.session.clone()).or_insert(entry.born);
        *first = entry.born.min(*first);
    }
    let rank = |entry: &Entry| ["waiting", "busy"].iter().position(|status| entry.status == *status).unwrap_or(2);
    live.sort_by_key(|entry| (rank(entry), Reverse(entry.updated)));
    // It keeps its seat whichever of them that is.
    live.retain_mut(|entry| born.remove(&entry.session).inspect(|first| entry.born = *first).is_some());
}

/// The first of the sessions that led to this one: the one that started it, the one that started that, and so on for
/// as long as they are running.
fn eldest<'a>(host: &'a str, parents: &HashMap<&'a str, &'a str>) -> &'a str {
    let mut at = host;
    for _ in 0..parents.len() {
        match parents.get(at) {
            Some(up) => at = up,
            None => break,
        }
    }
    at
}

/// Claude Code names a project folder after the working folder, with every character that is not a letter or a
/// digit turned into a dash. A session that changed folders may have gone on in the file of another one, or have left a
/// copy behind: of two files, one that was written to a good while after the other is the one it goes on in.
fn find_transcript(root: &Path, session: &str, cwd: &str) -> Option<PathBuf> {
    if session.contains(['/', '\\']) {
        return None; // the name of a file, and never the way to one somewhere else
    }
    let projects = root.join("projects");
    let file = format!("{session}.jsonl");
    let folder: String = cwd.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect();
    let written = |path: &Path| fs::metadata(path).ok().filter(|info| info.is_file()).map(|info| info.modified().unwrap_or(UNIX_EPOCH));
    let guess = projects.join(folder).join(&file);
    let last = fs::read_dir(&projects).ok()?.flatten().map(|dir| dir.path().join(&file)).filter_map(|path| Some((written(&path)?, path))).max();
    match (written(&guess), last) {
        (Some(time), Some((later, path))) if later > time + LATER => Some(path),
        (Some(_), _) => Some(guess),
        (None, last) => last.map(|(_, path)| path),
    }
}

/// Where the desktop app keeps a file for each session it runs.
fn desktop(home: &Path) -> Vec<PathBuf> {
    if cfg!(windows) {
        let base = |variable: &str, usual: &str| told(variable).unwrap_or_else(|| home.join(usual));
        return desktop_on_windows(&base("LOCALAPPDATA", "AppData/Local"), &base("APPDATA", "AppData/Roaming"));
    }
    let base = if cfg!(target_os = "macos") { home.join("Library/Application Support") } else { told("XDG_CONFIG_HOME").unwrap_or_else(|| home.join(".config")) };
    vec![base.join("Claude/claude-code-sessions")]
}

/// The app that Windows installs as a package keeps them in `Claude-Data`, in a folder named after the package. Before
/// that they were in `Roaming`, or where Windows puts what a package writes there. The newest place comes first: an
/// older one may still have what was moved out of it.
fn desktop_on_windows(local: &Path, roaming: &Path) -> Vec<PathBuf> {
    let inside = |folder: PathBuf| fs::read_dir(folder).into_iter().flatten().flatten().filter(|entry| entry.file_name().to_string_lossy().to_ascii_lowercase().starts_with("claude_")).map(|entry| entry.path());
    let packages = inside(local.join("Packages")).map(|package| package.join("LocalCache").join("Roaming").join("Claude"));
    let all = inside(local.join("Claude-Data")).chain(packages).chain([roaming.join("Claude")]);
    all.map(|folder| folder.join("claude-code-sessions")).filter(|folder| folder.is_dir()).collect()
}

/// The app's file for a session is two folders down, named after the session.
fn find_meta(dir: &Path, host: &str) -> Option<PathBuf> {
    let file = format!("{host}.json");
    let inner = |outer: fs::DirEntry| fs::read_dir(outer.path()).into_iter().flatten().flatten();
    fs::read_dir(dir).ok()?.flatten().flat_map(inner).map(|folder| folder.path().join(&file)).find(|path| path.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::{iso, shown};

    fn call(id: &str, tool: &str) -> String {
        let input = r#"{"file_path":"/Users/me/proj/src/main.rs","command":"cargo test --all","description":"Run the tests","pattern":"TODO"}"#;
        format!(r#"{{"type":"assistant","message":{{"content":[{{"type":"text","text":"x"}},{{"type":"tool_use","id":"{id}","name":"{tool}","input":{input}}}]}}}}"#)
    }

    fn did(tool: &str, about: &str) -> Option<Call> {
        Some(Call { tool: tool.into(), about: about.into(), ..Call::default() })
    }

    fn answer(id: &str) -> String {
        format!(r#"{{"type":"user","message":{{"content":[{{"type":"tool_result","tool_use_id":"{id}","content":"ok"}}]}}}}"#)
    }

    /// A message that opens a turn.
    fn opens(origin: &str, at: &str) -> String {
        format!(r#"{{"type":"user","turnOrigin":"{origin}","timestamp":"{at}","message":{{"content":"go"}}}}"#)
    }

    /// Something the agent says.
    fn says(text: &str) -> String {
        format!(r#"{{"type":"assistant","message":{{"content":[{{"type":"text","text":{}}}]}}}}"#, serde_json::to_string(text).unwrap())
    }

    fn calls(text: &str) -> (Option<Call>, Option<Call>) {
        let tail = analyze(text);
        (tail.pending, tail.last)
    }

    #[test]
    fn an_answered_call_is_not_pending() {
        let text = [call("a", "Read"), answer("a"), call("b", "Edit"), answer("b")].join("\n");
        assert_eq!(calls(&text), (None, did("Edit", "main.rs")));
    }

    #[test]
    fn the_open_call_is_pending() {
        let text = [call("a", "Read"), answer("a"), call("b", "Bash")].join("\n");
        assert_eq!(calls(&text), (did("Bash", "Run the tests"), did("Bash", "Run the tests")));
    }

    #[test]
    fn broken_lines_subagents_and_plain_text_are_skipped() {
        let side = r#"{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"tool_use","id":"s","name":"Grep"}]}}"#;
        let talk = r#"{"type":"user","message":{"content":"the words tool_use and \"tool_result\" in a prompt"}}"#;
        let text = ["{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"tool_use\",\"id\":\"cut", side, talk, &call("a", "Write")].join("\n");
        assert_eq!(calls(&text), (did("Write", "main.rs"), did("Write", "main.rs")));
    }

    #[test]
    fn a_call_that_got_past_its_prompt_is_marked_as_started() {
        let mark = |id: &str| format!(r#"{{"type":"call-started","toolUseId":"{id}","name":"Bash"}}"#);
        let timed = r#"{"type":"assistant","timestamp":"2026-12-24T01:00:00.000Z","message":{"content":[{"type":"tool_use","id":"c","name":"Bash","input":{}}]}}"#;
        assert!(analyze(&[call("a", "Bash"), mark("a")].join("\n")).pending.unwrap().started);
        assert!(!analyze(&[call("a", "Bash"), mark("a"), answer("a"), call("b", "Bash")].join("\n")).pending.unwrap().started);
        assert_eq!(analyze(timed).pending.unwrap().at, Some(1798074000000));
    }

    #[test]
    fn who_opened_the_turn_and_how_it_closed() {
        let turn = [opens("scheduled", "2026-12-23T01:00:00.000Z"), says("끝."), opens("human", "2026-12-24T01:00:00.000Z"), says("먼저 볼게요. 괜찮을까요?"), call("a", "Read"), answer("a")];
        let closed = |last: &str| analyze(&[turn.join("\n"), says(last)].join("\n"));
        let tail = closed("고쳤습니다.\n\n**배포까지 할까요?**\n");
        assert_eq!((tail.origin.as_deref(), tail.opened), (Some("human"), Some(1798074000000)));
        assert_eq!(tail.question.as_deref(), Some("배포까지 할까요?"));
        assert_eq!(closed("Shall I go on with (b)?)").question.as_deref(), Some("Shall I go on with (b)?)"));
        // A statement is not a question, and neither is a question it asked before it went on working.
        assert_eq!(closed("고쳤습니다. 왜 그랬을까요? 캐시였습니다.").question, None);
        assert_eq!(analyze(&turn.join("\n")).question, None);
        // The end of a long turn does not reach back to the message that opened it.
        assert_eq!(analyze(&[call("a", "Read"), answer("a"), says("끝?")].join("\n")).origin, None);
    }

    #[test]
    fn a_call_says_what_it_is_on_in_a_few_words() {
        let on = |tool: &str, input: &str| about(tool, &serde_json::from_str(input).unwrap());
        assert_eq!(on("Edit", r#"{"file_path":"C:\\Users\\me\\app\\cats.js"}"#), "cats.js");
        assert_eq!(on("Bash", r#"{"command":"npm test"}"#), "npm test");
        assert_eq!(on("WebSearch", r#"{"query":"tauri transparent window"}"#), "tauri transparent window");
        assert_eq!(on("AskUserQuestion", r#"{"questions":[{"question":"Which one?"}]}"#), "Which one?");
        assert_eq!(on("mcp__something__else", r#"{"x":1}"#), "");
        assert_eq!(clip("  첫 줄은 남기고 아주 길면 자른다\n둘째 줄은 버린다", 8), "첫 줄은 남기고…");
        assert_eq!(clip("short", 8), "short");
    }

    #[test]
    fn the_app_on_windows_has_had_its_files_in_three_places() {
        let root = std::env::temp_dir().join(format!("purrlord-watch-places-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let (local, roaming) = (root.join("Local"), root.join("Roaming"));
        assert_eq!(desktop_on_windows(&local, &roaming), [PathBuf::new(); 0]);
        let places = [local.join("Claude-Data/claude_x1/claude-code-sessions"), local.join("Packages/Claude_x1/LocalCache/Roaming/Claude/claude-code-sessions"), roaming.join("Claude/claude-code-sessions")];
        for (at, place) in places.iter().enumerate().rev() {
            fs::create_dir_all(place.join("a/b")).unwrap();
            fs::create_dir_all(local.join("Packages/Another.App_x1/LocalCache/Roaming/Claude/claude-code-sessions")).unwrap();
            assert_eq!(desktop_on_windows(&local, &roaming), places[at..], "the newest first");
        }
        // A file that was left behind where the app was before is not the one that counts.
        for place in [&places[0], &places[2]] {
            fs::write(place.join("a/b/local_1.json"), "{}").unwrap();
        }
        assert_eq!(desktop_on_windows(&local, &roaming).iter().find_map(|dir| find_meta(dir, "local_1")), Some(places[0].join("a/b/local_1.json")));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_folder_on_windows_is_found_by_its_name() {
        let root = std::env::temp_dir().join(format!("purrlord-watch-drive-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        for (cwd, folder) in [(r"C:\Users\me\my.proj", "C--Users-me-my-proj"), (r"d:\work\고양이 집", "d--work------"), (r"\\server\share\x", "--server-share-x")] {
            // The others are there so that it is not found by looking everywhere.
            let [file, ..] = [folder, "!", "zz"].map(|folder| {
                let file = root.join("projects").join(folder).join("s.jsonl");
                fs::create_dir_all(file.parent().unwrap()).unwrap();
                fs::write(&file, "").unwrap();
                file
            });
            assert_eq!(find_transcript(&root, "s", cwd), Some(file.clone()), "{cwd}");
            fs::remove_file(&file).unwrap();
        }
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn the_eldest_is_found_however_long_the_line() {
        let parents = HashMap::from([("c", "b"), ("b", "a"), ("lost", "gone"), ("x", "y"), ("y", "x")]);
        assert_eq!(["a", "b", "c", "lost", ""].map(|host| eldest(host, &parents)), ["a", "a", "a", "gone", ""]);
        eldest("x", &parents); // nobody is their own ancestor, but it comes to an end
    }

    /// A folder laid out like Claude Code's and the desktop app's, with sessions of this very process.
    struct Folder {
        root: PathBuf,
        now: u64,
    }

    impl Folder {
        fn new(name: &str) -> Folder {
            let root = std::env::temp_dir().join(format!("purrlord-watch-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&root);
            fs::create_dir_all(root.join("sessions")).unwrap();
            fs::create_dir_all(root.join("projects/-tmp-my-proj")).unwrap();
            fs::create_dir_all(root.join("claude-code-sessions/a/b")).unwrap();
            Folder { root, now: now_ms() }
        }

        /// A session whose status changed `mins` ago. `more` is further fields of its file.
        fn session(&self, id: &str, status: &str, mins: u64, born: u64, more: &str) {
            let (pid, updated) = (std::process::id(), self.now - mins * 60_000);
            let text = format!(r#"{{"pid":{pid},"sessionId":"{id}","cwd":"/tmp/my.proj","status":"{status}","statusUpdatedAt":{updated},"startedAt":{}{more}}}"#, self.now + born);
            fs::write(self.root.join(format!("sessions/{id}.json")), text).unwrap();
        }

        /// The same, run by the desktop app, whose file holds `meta`.
        fn app_session(&self, id: &str, status: &str, mins: u64, born: u64, meta: &str) {
            self.session(id, status, mins, born, &format!(r#","hostSessionId":"local_{id}""#));
            let padding = "x".repeat(2000); // the real file is mostly other things
            fs::write(self.root.join(format!("claude-code-sessions/a/b/local_{id}.json")), format!(r#"{{"title":"{padding}","prs":[{{"a":[1,2]}}],{meta}}}"#)).unwrap();
        }

        fn transcript(&self, id: &str, lines: &[String]) {
            fs::write(self.root.join(format!("projects/-tmp-my-proj/{id}.jsonl")), lines.join("\n")).unwrap();
        }

        fn focused(&self, mins: u64) -> String {
            format!(r#""lastFocusedAt":{}"#, self.now - mins * 60_000)
        }
    }

    #[test]
    fn a_scan_reads_a_folder_like_claude_codes() {
        let folder = Folder::new("plain");
        folder.session("busy", "busy", 0, 1, "");
        folder.session("fresh", "idle", 1, 2, r#","name":"Tidy the README""#);
        folder.session("stale", "idle", 180, 3, "");
        folder.session("napping", "idle", 20, 4, "");
        folder.session("cron", "idle", 4, 5, "");
        folder.session("prompt", "waiting", 3, 6, r#","waitingFor":"permission prompt""#);
        fs::write(folder.root.join("sessions/dead.json"), format!(r#"{{"pid":{},"sessionId":"dead","cwd":"/tmp","status":"busy","statusUpdatedAt":{},"startedAt":7}}"#, 0x7fff_fff0u32, folder.now)).unwrap();
        fs::write(folder.root.join("sessions/half.json"), "{\"pid\":").unwrap();
        fs::write(folder.root.join("sessions/1.key"), "not a session").unwrap();
        folder.transcript("busy", &[call("a", "Read"), answer("a"), call("b", "Edit")]);
        folder.transcript("cron", &[opens("scheduled", "2026-12-24T01:00:00.000Z"), call("a", "Bash"), answer("a"), says("다 돌렸습니다.")]);
        folder.transcript("prompt", &[call("a", "Bash")]);

        let mut watcher = Watcher::at(folder.root.clone());
        let scan = watcher.scan();
        assert_eq!(
            shown(&scan),
            ["claude:busy Work code [my.proj] [main.rs] 0", "claude:fresh Wait report [Tidy the README] [] 1", "claude:napping Rest rest [my.proj] [] 20", "claude:cron Rest rest [my.proj] [] 4", "claude:prompt Wait permit [my.proj] [Run the tests] 3"]
        );
        assert_eq!((scan.asking, scan.unread), (1, 0));

        // The tool answers and the turn ends; the next scan sees both.
        folder.transcript("busy", &[call("a", "Read"), answer("a"), call("b", "Edit"), answer("b"), call("c", "Bash")]);
        let busy = &watcher.scan().cats[0];
        assert_eq!((busy.doing, busy.detail.as_str()), ("run", "Run the tests"));
        folder.transcript("busy", &[call("c", "Bash"), answer("c"), says("고쳤습니다. 배포할까요?")]);
        folder.session("busy", "idle", 0, 1, "");
        let done = &watcher.scan().cats[0];
        assert_eq!((done.state, done.doing, done.detail.as_str()), (State::Wait, "ask", "고쳤습니다. 배포할까요?"));
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn a_session_that_moved_goes_on_in_another_file() {
        let folder = Folder::new("moved");
        let file = |project: &str| folder.root.join(format!("projects/{project}/s.jsonl"));
        folder.session("s", "busy", 0, 1, "");
        folder.transcript("s", &[call("a", "Bash")]);
        fs::File::options().append(true).open(file("-tmp-my-proj")).unwrap().set_modified(SystemTime::now() - Duration::from_secs(1200)).unwrap();
        let mut watcher = Watcher::at(folder.root.clone());
        assert_eq!(shown(&watcher.scan()), ["claude:s Wait stuck [my.proj] [Run the tests] 20"]);
        // It is at work in a copy that Claude Code keeps for the folder it is in now.
        fs::create_dir_all(file("-tmp-other").parent().unwrap()).unwrap();
        fs::write(file("-tmp-other"), [call("a", "Bash"), answer("a"), call("b", "Edit")].join("\n")).unwrap();
        let after = (0..RETRY).map(|_| shown(&watcher.scan())).last().unwrap();
        assert_eq!(after, ["claude:s Work code [my.proj] [main.rs] 0"]);
        // If its own file says so, it is found there at once.
        fs::File::options().append(true).open(file("-tmp-other")).unwrap().set_modified(SystemTime::now() - Duration::from_secs(1200)).unwrap();
        fs::write(file("-tmp-my-proj"), [call("a", "Bash"), answer("a"), call("b", "Read")].join("\n")).unwrap();
        let entry = fs::read_to_string(folder.root.join("sessions/s.json")).unwrap().replace("/tmp/my.proj", "/tmp/else");
        fs::write(folder.root.join("sessions/s.json"), entry).unwrap();
        assert_eq!(shown(&watcher.scan()), ["claude:s Work read [else] [main.rs] 0"]);
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn a_session_in_two_terminals_is_one_cat() {
        let folder = Folder::new("twice");
        folder.session("other", "busy", 0, 2, "");
        for (status, mins, seen) in [("idle", 3, "Work think"), ("waiting", 3, "Wait ask")] {
            folder.session("s", status, mins, 3, "");
            fs::rename(folder.root.join("sessions/s.json"), folder.root.join("sessions/first.json")).unwrap();
            folder.session("s", "busy", 0, 1, "");
            let scan = Watcher::at(folder.root.clone()).scan();
            let cats: Vec<String> = shown(&scan).iter().map(|cat| cat.split(' ').take(3).collect::<Vec<_>>().join(" ")).collect();
            assert_eq!(cats, [format!("claude:s {seen}"), "claude:other Work think".to_string()], "and it has the seat of the one that was opened first");
        }
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn the_desktop_app_says_who_reports_to_whom_and_what_you_opened() {
        let folder = Folder::new("app");
        let human = |last: &str| vec![opens("human", "2026-12-24T01:00:00.000Z"), call("a", "Edit"), answer("a"), says(last)];
        // The session on screen in the app: you opened it last, before its turn ended.
        folder.app_session("on-screen", "idle", 2, 1, &folder.focused(3));
        folder.transcript("on-screen", &human("고쳤습니다."));
        // You were elsewhere when these two ended their turns.
        folder.app_session("unseen", "idle", 30, 2, &folder.focused(45));
        folder.transcript("unseen", &human("고쳤습니다."));
        folder.app_session("asks", "idle", 12, 3, &folder.focused(50));
        folder.transcript("asks", &human("둘 중 어느 쪽으로 할까요?"));
        // You opened this one after its turn ended.
        folder.app_session("read", "idle", 20, 4, &folder.focused(5));
        folder.transcript("read", &human("고쳤습니다."));
        // One that another session started: its turn was opened by that session, and that is who it reports to.
        folder.app_session("chip", "idle", 2, 5, r#""spawnedFrom":{"sessionId":"local_on-screen","title":"x"}"#);
        folder.transcript("chip", &[opens("peer", "2026-12-24T01:00:00.000Z"), call("a", "Edit"), answer("a"), says("끝났습니다.")]);
        // A chip that was cut loose from its parent reports to you.
        folder.app_session("loose", "idle", 2, 6, r#""spawnedFrom":{"sessionId":"local_gone"},"lineageDetached":true,"lastFocusedAt":null"#);
        folder.transcript("loose", &human("끝났습니다."));
        // A chip stopped on a permission prompt needs you all the same.
        folder.app_session("chip-prompt", "waiting", 1, 7, r#""spawnedFrom":{"sessionId":"local_on-screen"}"#);
        // Archived in the app, and a report from two hours ago that was never opened.
        folder.app_session("archived", "idle", 1, 8, r#""isArchived":true"#);
        folder.app_session("old", "idle", 120, 9, r#""isArchived":false"#);
        folder.transcript("old", &human("고쳤습니다."));

        let mut watcher = Watcher::at(folder.root.clone());
        let scan = watcher.scan();
        assert_eq!(
            shown(&scan),
            [
                "claude:on-screen Wait report [my.proj] [] 2",
                "claude:unseen Wait report [my.proj] [] 30",
                "claude:asks Wait ask [my.proj] [둘 중 어느 쪽으로 할까요?] 12",
                "claude:read Rest rest [my.proj] [] 20",
                "claude:loose Wait report [my.proj] [] 2",
                "claude:chip-prompt Wait ask [my.proj] [] 1 child",
            ],
            "the resting chip gave its seat up: there are six"
        );
        assert_eq!((scan.asking, scan.unread), (2, 1));
        // It is of one kin with the session that started it, and one that was cut loose is not.
        let kin = |scan: &Scan, id: &str| scan.cats.iter().find(|cat| cat.id == format!("claude:{id}")).unwrap().kin.clone();
        assert_eq!([kin(&scan, "on-screen"), kin(&scan, "chip-prompt"), kin(&scan, "loose")], ["local_on-screen", "local_on-screen", "local_loose"]);

        // You open the unseen one: its report is read.
        folder.app_session("unseen", "idle", 30, 2, &folder.focused(0));
        assert!(shown(&watcher.scan()).contains(&"claude:unseen Rest rest [my.proj] [] 30".to_string()));

        // An app notification makes "asks" run for a few seconds. That leaves nothing new, and its question stands.
        let mut lines = human("둘 중 어느 쪽으로 할까요?");
        lines.extend([opens("host_synthetic", &iso(folder.now - 6_000)), says("아직 기다리는 중입니다.")]);
        folder.transcript("asks", &lines);
        folder.app_session("asks", "idle", 0, 3, &folder.focused(50));
        let after = shown(&watcher.scan());
        assert!(after.contains(&"claude:asks Wait ask [my.proj] [둘 중 어느 쪽으로 할까요?] 12".to_string()), "{after:?}");

        // Had it worked for two minutes on what its chips found, that would be a new report.
        lines.extend([opens("host_synthetic", &iso(folder.now - 120_000)), says("칩 둘이 끝났습니다. 정리해 두었습니다.")]);
        folder.transcript("asks", &lines);
        let after = shown(&watcher.scan());
        assert!(after.contains(&"claude:asks Wait report [my.proj] [] 0".to_string()), "{after:?}");
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn a_long_turn_is_followed_back_to_the_message_that_opened_it() {
        let folder = Folder::new("long");
        let work: Vec<String> = (0..4000).flat_map(|i| [call(&format!("c{i}"), "Read"), answer(&format!("c{i}"))]).collect();
        let turn = |origin: &str| [vec![opens("human", "2026-12-23T01:00:00.000Z"), says("끝."), opens(origin, "2026-12-24T01:00:00.000Z")], work.clone(), vec![says("다 돌렸습니다.")]].concat();
        assert!(turn("scheduled").join("\n").len() as u64 > PIECE + TAIL, "the opener is more than one piece back");
        folder.session("nightly", "idle", 1, 1, "");
        folder.transcript("nightly", &turn("scheduled"));
        folder.session("mine", "idle", 1, 2, "");
        folder.transcript("mine", &turn("human"));
        let mut watcher = Watcher::at(folder.root.clone());
        assert_eq!(shown(&watcher.scan()), ["claude:nightly Rest rest [my.proj] [] 1", "claude:mine Wait report [my.proj] [] 1"]);
        assert_eq!(look_back(&folder.root.join("projects/-tmp-my-proj/nightly.jsonl"), 0, opener), Some(("scheduled".to_string(), Some(1798074000000))));
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn of_several_calls_the_first_that_did_not_start_is_the_one_it_asks_about() {
        let folder = Folder::new("several");
        let calls = |message: &str, named: &[(&str, &str)]| -> Vec<String> {
            let one = |(id, what): &(&str, &str)| format!(r#"{{"type":"assistant","message":{{"id":"{message}","content":[{{"type":"tool_use","id":"{id}","name":"Bash","input":{{"command":"x","description":"{what}"}}}}]}}}}"#);
            named.iter().map(one).collect()
        };
        let mark = |id: &str| format!(r#"{{"type":"call-started","toolUseId":"{id}","name":"Bash"}}"#);
        let shows = |lines: &[Vec<String>], status: &str| {
            folder.session("s", status, 0, 1, if status == "waiting" { r#","waitingFor":"permission prompt""# } else { "" });
            folder.transcript("s", &lines.concat());
            shown(&Watcher::at(folder.root.clone()).scan())
        };
        // One that was cut off in an earlier turn never got its answer.
        let old = calls("m1", &[("old", "Cut off")]);
        let three = calls("m2", &[("a", "Run the tests"), ("b", "Push the branch"), ("c", "Clean up")]);
        assert_eq!(shows(&[old.clone(), three.clone()], "waiting"), ["claude:s Wait permit [my.proj] [Run the tests] 0"]);
        assert_eq!(shows(&[old.clone(), three.clone(), vec![mark("a"), answer("a")]], "waiting"), ["claude:s Wait permit [my.proj] [Push the branch] 0"]);
        assert_eq!(shows(&[old.clone(), three.clone(), vec![mark("a")]], "waiting"), ["claude:s Wait permit [my.proj] [Push the branch] 0"], "the first is running");
        assert_eq!(shows(&[old, three], "busy"), ["claude:s Work run [my.proj] [Clean up] 0"]);
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn nothing_is_kept_of_sessions_that_ended() {
        let folder = Folder::new("ended");
        let mut claude = Claude::at(folder.root.clone());
        let kept = |claude: &Claude| [claude.entries.len(), claude.transcripts.len(), claude.tails.len(), claude.hosts.len(), claude.metas.len(), claude.owed.len(), claude.crews.len()];
        for day in 0..5 {
            let id = format!("day-{day}");
            folder.app_session(&id, "idle", 1, 1, &folder.focused(3));
            folder.transcript(&id, &[opens("human", "2026-12-24T01:00:00.000Z"), says("끝났습니다.")]);
            assert_eq!(claude.look(now_ms()).cats.len(), 1);
            // Its transcript and the app's file stay on the disk, and what it said of itself does if it crashed.
            let file = folder.root.join(format!("sessions/{id}.json"));
            if day % 2 == 0 {
                fs::remove_file(file).unwrap();
            } else {
                let mut left: Value = serde_json::from_str(&fs::read_to_string(&file).unwrap()).unwrap();
                left["pid"] = u32::MAX.into();
                fs::write(file, left.to_string()).unwrap();
            }
            assert!(claude.look(now_ms()).cats.is_empty());
        }
        for _ in 0..RETRY {
            claude.look(now_ms());
        }
        assert_eq!(kept(&claude), [0; 7]);
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn one_that_cannot_reach_its_model_says_so_and_one_that_waits_long_does_not() {
        let folder = Folder::new("retries");
        let now = now_ms();
        let error = |attempt: u64, ago: u64, wait: f64| format!(r#"{{"type":"system","subtype":"api_error","level":"error","timestamp":"{}","retryAttempt":{attempt},"maxRetries":10,"retryInMs":{wait}}}"#, iso(now - ago));
        let opened = opens("human", &iso(now - 90_000));
        let sent = r#"{"type":"api-request"}"#.to_string();
        let shows = |lines: &[String], status: &str| {
            folder.session("s", status, 0, 1, if status == "waiting" { r#","waitingFor":"permission prompt""# } else { "" });
            folder.transcript("s", &[std::slice::from_ref(&opened), lines].concat());
            shown(&Watcher::at(folder.root.clone()).scan())
        };
        let (thinks, retries) = (["claude:s Work think [my.proj] [] 0"], ["claude:s Work retry [my.proj] [] 0"]);
        assert_eq!(shows(&[error(1, 1_000, 512.3), error(2, 100, 60_000.0)], "busy"), thinks, "that happens, and is over in a moment");
        assert_eq!(shows(&[error(2, 21_000, 1_000.0), error(3, 20_000, 60_000.7)], "busy"), retries);
        assert_eq!(shows(&[error(9, 34_000, 32_000.0), sent.clone()], "busy"), retries, "it has only just tried again");
        assert_eq!(shows(&[error(9, 60_000, 32_000.0), sent], "busy"), thinks, "it was heard, and the answer takes long");
        assert_eq!(shows(&[error(9, 1_000, 32_000.0), says("다시 됩니다.")], "busy"), thinks);
        assert_eq!(shows(&[error(9, 1_000, 32_000.0), call("a", "Bash")], "busy"), ["claude:s Work run [my.proj] [Run the tests] 0"]);
        assert_eq!(shows(&[call("a", "Bash"), error(9, 1_000, 32_000.0)], "waiting"), ["claude:s Wait permit [my.proj] [Run the tests] 0"], "what waits for you goes first");
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn a_turn_that_an_error_ended_says_why() {
        let folder = Folder::new("failed");
        let now = now_ms();
        let error = |kind: &str| format!(r#"{{"type":"assistant","isApiErrorMessage":true,"error":"{kind}","message":{{"model":"<synthetic>","stop_reason":"stop_sequence","content":[{{"type":"text","text":"What now?"}}]}}}}"#);
        let shows = |origin: &str, lines: &[String]| {
            folder.session("s", "idle", 2, 1, "");
            folder.transcript("s", &[&[opens(origin, &iso(now - 125_000))], lines].concat());
            let scan = Watcher::at(folder.root.clone()).scan();
            (shown(&scan).concat(), scan.asking)
        };
        let is = |cat: &str, asking| (format!("claude:s {cat} [my.proj] [] 2"), asking);
        assert_eq!(shows("human", &[says("고칠까요?"), error("rate_limit")]), is("Wait limit", 0), "no answer helps that");
        assert_eq!(shows("human", &[says("고칠까요?"), error("server_error")]), is("Wait failed", 1));
        assert_eq!(shows("task_notification", &[error("rate_limit")]), is("Wait limit", 0), "however soon it ended");
        assert_eq!(shows("scheduled", &[error("rate_limit")]), is("Rest rest", 0));
        assert_eq!(shows("human", &[error("rate_limit"), opens("human", &iso(now - 122_000)), says("됐습니다.")]), is("Wait report", 0), "that was the turn before");
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[cfg(unix)] // elsewhere the time of a folder cannot be set like this
    #[test]
    fn an_agent_that_comes_in_the_same_moment_as_another_is_found() {
        let folder = Folder::new("twins");
        let at = folder.root.join("projects/-tmp-my-proj/s/subagents");
        fs::create_dir_all(&at).unwrap();
        folder.session("s", "busy", 0, 0, r#","version":"2.1.304""#);
        folder.transcript("s", &[opens("human", &iso(folder.now)), call("t", "Agent")]);
        let comes = |name: &str| {
            fs::write(at.join(format!("agent-{name}.jsonl")), format!(r#"{{"isSidechain":true,"type":"user","message":{{"content":"x"}},"timestamp":"{}"}}"#, iso(folder.now + 1000))).unwrap();
            fs::write(at.join(format!("agent-{name}.meta.json")), format!(r#"{{"agentType":"general-purpose","description":"Check {name}","toolUseId":"t"}}"#)).unwrap();
        };
        let mut claude = Claude::at(folder.root.clone());
        let mut looks = |secs: u64| claude.look(folder.now + secs * 1000).cats.iter().filter(|cat| cat.aide).count();

        comes("one");
        assert_eq!(looks(25), 1);
        let time = fs::metadata(&at).unwrap().modified().unwrap();
        comes("two");
        fs::File::open(&at).unwrap().set_modified(time).unwrap();
        assert_eq!(looks(27), 2, "the folder says that nothing has changed");
    }

    #[test]
    fn the_agents_of_a_session_are_beside_it_until_they_are_done() {
        let folder = Folder::new("aides");
        let born = folder.now; // it cannot be before this process was started
        let at = folder.root.join("projects/-tmp-my-proj/s/subagents");
        fs::create_dir_all(&at).unwrap();
        let session = |status: &str, version: &str| folder.session("s", status, 0, 0, &format!(r#","version":"{version}""#));
        let meta = |name: &str, more: &str| fs::write(at.join(format!("agent-{name}.meta.json")), format!(r#"{{"agentType":"general-purpose","description":"Check {name}","toolUseId":"t"{more}}}"#)).unwrap();
        let aside = |line: String| line.replacen('{', r#"{"isSidechain":true,"#, 1);
        let task = "x".repeat(20_000);
        let begins = |secs: u64| aside(format!(r#"{{"type":"user","message":{{"content":"{task}"}},"timestamp":"{}"}}"#, iso(born + secs * 1000)));
        let writes = |name: &str, secs: u64, lines: &[String]| {
            let path = at.join(format!("agent-{name}.jsonl"));
            fs::write(&path, [&[begins(secs)], lines].concat().join("\n")).unwrap();
            path
        };
        let mut claude = Claude::at(folder.root.clone());
        let mut looks = |secs: u64| {
            let Look { mut cats, .. } = claude.look(born + secs * 1000);
            assert!(cats.iter().all(|cat| (cat.pid, cat.host.as_str(), cat.kin.as_str()) == (std::process::id(), "claude:/tmp/my.proj", "claude:s")), "a click leads to the session, and they belong together");
            cats.sort_by(|a, b| a.id.cmp(&b.id));
            shown(&Scan { cats: cats.into_iter().filter(|cat| cat.aide).collect(), ..Scan::default() })
        };
        let none: [&str; 0] = [];

        session("busy", "2.1.304");
        folder.transcript("s", &[opens("human", &iso(born)), call("t", "Agent")]);
        meta("one", "");
        writes("one", 1, &[aside(call("a", "Edit"))]);
        assert_eq!(looks(15), none, "it may be over in a moment");
        assert_eq!(looks(25), ["claude:s:1 Work code [Check one] [main.rs] 0 child"]);
        session("busy", "2.1.299");
        assert_eq!(looks(25), none, "that one does not say when they are done");
        session("idle", "2.2.0");
        assert_eq!(looks(25).len(), 1, "it goes on while the session does nothing");

        // Not those that were interrupted, that another agent sent off, or that began before the session was opened again.
        meta("cut", "");
        writes("cut", 0, &[aside(call("a", "Bash")), aside(r#"{"type":"user","message":{"content":[{"type":"text","text":"[Request interrupted by user for tool use]"}]}}"#.into())]);
        meta("inner", r#","spawnDepth":2,"parentAgentId":"one""#);
        writes("inner", 0, &[]);
        meta("before", "");
        fs::write(at.join("agent-before.jsonl"), aside(format!(r#"{{"type":"user","timestamp":"{}","message":{{"content":"x"}}}}"#, iso(born - 5000)))).unwrap();
        fs::write(at.join("agent-half.meta.json"), "{\"descr").unwrap();
        assert_eq!(looks(40), ["claude:s:1 Work code [Check one] [main.rs] 0 child"]);

        // Its small file is out of reach for a moment.
        let (small, aside_) = (at.join("agent-one.meta.json"), at.join("away"));
        fs::rename(&small, &aside_).unwrap();
        assert_eq!(looks(42).len(), 1);
        fs::rename(&aside_, &small).unwrap();
        assert_eq!(looks(44).len(), 1);
        // It was told a great deal at once.
        meta("long", "");
        fs::write(at.join("agent-long.jsonl"), aside(format!(r#"{{"type":"user","message":{{"content":"{}"}},"timestamp":"{}"}}"#, "x".repeat(300_000), iso(born + 1000)))).unwrap();
        assert_eq!(looks(46).len(), 2);
        meta("long", r#","finished":true"#);
        assert_eq!(looks(48).len(), 1);

        meta("odd", "");
        fs::write(at.join("agent-odd.jsonl"), aside(format!(r#"{{"type":"user","message":{{"content":"{}"}},"timestamp":"{}"}}"#, "x".repeat(PIECE as usize), iso(born + 1000)))).unwrap();
        assert_eq!(looks(50).len(), 1, "that is not read again and again");

        // Two of them at most. Each keeps its cat until it is done, and then the eldest of the others gets that one.
        meta("two", "");
        writes("two", 3, &[]);
        meta("three", "");
        writes("three", 2, &[aside(call("a", "AskUserQuestion"))]);
        meta("four", "");
        writes("four", 4, &[aside(call("a", "Read"))]);
        let [one, three] = ["claude:s:1 Work code [Check one] [main.rs] 0 child", "claude:s:2 Work think [Check three] [] 0 child"];
        assert_eq!(looks(60), [one, three]);
        meta("one", r#","finished":true"#);
        assert_eq!(looks(62), ["claude:s:1 Work think [Check two] [] 0 child", three]);
        meta("three", r#","finished":true"#);
        assert_eq!(looks(64), ["claude:s:1 Work think [Check two] [] 0 child", "claude:s:2 Work read [Check four] [main.rs] 0 child"]);

        // One that went quiet is gone: sooner if it was not waiting for a tool.
        for (name, secs, lines) in [("two", 3, vec![]), ("four", 4, vec![aside(call("a", "Read"))])] {
            let path = writes(name, secs, &lines);
            fs::File::options().write(true).open(path).unwrap().set_modified(SystemTime::now() - Duration::from_secs(20 * 60)).unwrap();
        }
        assert_eq!(looks(66), ["claude:s:2 Work read [Check four] [main.rs] 0 child"]);
        fs::remove_file(folder.root.join("sessions/s.json")).unwrap();
        assert_eq!(looks(68), none);
        assert!(claude.crews.is_empty(), "nothing is kept of a session that ended");
        fs::remove_dir_all(&folder.root).unwrap();
    }

    #[test]
    fn a_session_that_another_one_started_has_no_kittens() {
        let folder = Folder::new("grandchildren");
        for (id, more) in [("a", ""), ("b", r#","spawnedFrom":{"sessionId":"local_a"}"#)] {
            folder.app_session(id, "busy", 0, 0, &format!("{}{more}", folder.focused(3)));
            folder.session(id, "busy", 0, 0, &format!(r#","hostSessionId":"local_{id}","version":"2.1.310""#));
            folder.transcript(id, &[opens("human", &iso(folder.now))]);
            let at = folder.root.join(format!("projects/-tmp-my-proj/{id}/subagents"));
            fs::create_dir_all(&at).unwrap();
            fs::write(at.join("agent-x.meta.json"), r#"{"description":"Check"}"#).unwrap();
            fs::write(at.join("agent-x.jsonl"), format!(r#"{{"isSidechain":true,"type":"user","timestamp":"{}","message":{{"content":"x"}}}}"#, iso(folder.now + 1000))).unwrap();
        }
        let cats = Claude::at(folder.root.clone()).look(folder.now + 60_000).cats;
        let mut ids: Vec<_> = cats.iter().map(|cat| (cat.id.as_str(), cat.kin.as_str())).collect();
        ids.sort();
        assert_eq!(ids, [("claude:a", "local_a"), ("claude:a:1", "local_a"), ("claude:b", "local_a")]);
        fs::remove_dir_all(&folder.root).unwrap();
    }
}
