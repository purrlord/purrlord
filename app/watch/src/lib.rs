//! Which coding-agent sessions are running on this machine, and what each one is doing.
//!
//! Every coding agent keeps records of its own on this machine, and each has a file here that reads them: `claude.rs`,
//! `codex.rs`, `opencode.rs` and `gemini.rs`. What a session shows is decided here, the same way for all of them, and
//! they share the seats. Nothing is written and nothing leaves the machine.

mod claude;
mod codex;
mod gemini;
mod opencode;
mod session;
mod sqlite;
mod system;
mod wsl;

#[cfg(windows)]
pub use system::{began, command, openers, processes};
#[cfg(windows)]
pub use wsl::there;

use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// After a turn ends, the cat waits on you for this many minutes when nothing says whether you saw the report.
pub const REPORT_MIN: u64 = 10;
/// A report you have not opened keeps its cat for this many minutes.
pub const UNSEEN_MIN: u64 = 60;
/// After that it is only counted, for a day.
pub const UNREAD_MIN: u64 = 24 * 60;
/// A session that has been quiet for this many minutes has no cat.
pub const REST_MIN: u64 = 60;
/// A busy session whose tool has not answered for this many minutes is probably showing a permission prompt.
pub const STUCK_MIN: u64 = 10;
/// A turn that nobody typed and that ran shorter than this many seconds is not a report.
pub const BRIEF_SECS: u64 = 30;
/// The most cats on screen at once.
pub const MOST: usize = 6;
/// How much of the end of a transcript is read.
const TAIL: u64 = 256 * 1024;

/// Looking for the beginning of a long turn goes back at most this many pieces of this size.
const FAR: u32 = 32;
const PIECE: u64 = 1024 * 1024;

/// A transcript that was not found is looked for again after this many scans.
const RETRY: u32 = 15;
/// A session that cannot reach its model says so from this try on. The first ones follow within a second or two.
const TRIES: u64 = 3;
/// And for so many ms after the next try began. Then it was heard, and an answer may take as long as it likes.
const HEARD: u64 = 5_000;

#[derive(Serialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// The agent is working.
    Work,
    /// It is your turn: the agent reported, asked, or is stuck on a prompt.
    Wait,
    /// Nothing has happened for a while.
    Rest,
}

/// One session, as the screen needs it.
#[derive(Serialize, Clone, PartialEq, Eq, Debug)]
pub struct Cat {
    /// The coding agent's name, a colon, and what that calls the session.
    pub id: String,
    pub state: State,
    /// What kind of work: code, run, read, talk, plan, browse, think, or retry while the model cannot be reached; or ask,
    /// permit, stuck, report, failed and limit for a turn that an error or a used-up limit ended, rest.
    pub doing: &'static str,
    /// The session's name, or the name of its folder.
    pub title: String,
    /// What the work is on, in a few words: a file name, what a command is for, the question asked.
    pub detail: String,
    /// How many minutes it has been waiting or resting.
    pub mins: u64,
    /// When the session started, in milliseconds since 1970. Cats keep this order.
    pub born: u64,
    /// Another session started this one and reads its reports.
    pub child: bool,
    /// This is no session but an agent that one has sent off. Its id is that of the session's cat, a colon and a number,
    /// and it is a `child` of it. It takes no seat from a session.
    pub aide: bool,
    /// What a session and the ones it started have in common, and the agents it sent off: the desktop app's name for the
    /// first of them, or in a terminal the id of its cat. Empty where nothing says that a session starts others.
    pub kin: String,
    /// Its process, by which the terminal it runs in is found. 0 for a made-up one. The page does not need it.
    #[serde(skip)]
    pub pid: u32,
    /// How its window is found without a process: what the desktop app calls it, by which the app opens it, or the
    /// coding agent's name, a colon, and what `go.rs` in the app reads there. For a session of Claude Code in a
    /// terminal that is its folder, and for one of Codex its lock and, on a line of its own, its folder.
    #[serde(skip)]
    pub host: String,
}

/// What one scan found.
#[derive(Clone, PartialEq, Eq, Debug, Default)]
pub struct Scan {
    /// The sessions that get a cat, at most `MOST`, in the order they started.
    pub cats: Vec<Cat>,
    /// How many sessions cannot go on until you answer, counted before the cut to `MOST`.
    pub asking: usize,
    /// How many reports you have not opened are too old for a cat.
    pub unread: usize,
}

/// How many of these sessions cannot go on until you answer. A report is not one of them, nor is one whose limit is used
/// up: an answer does not help that.
pub fn asking(cats: &[Cat]) -> usize {
    cats.iter().filter(|cat| cat.state == State::Wait && !["report", "limit"].contains(&cat.doing)).count()
}

/// One tool call, by the name Claude Code has for such a tool: the others' names are turned into those.
#[derive(Clone, Default, PartialEq, Eq, Debug)]
pub struct Call {
    pub tool: String,
    /// What it is on, in a few words. Empty when the tool does not say.
    pub about: String,
    /// Claude Code marked the call as started: it got past any permission prompt and is running.
    pub started: bool,
    /// When it was called, in milliseconds since 1970.
    pub at: Option<u64>,
}

/// What the end of a transcript says.
#[derive(Clone, Default, PartialEq, Eq, Debug)]
pub struct Tail {
    /// A tool that was called and has not answered yet.
    pub pending: Option<Call>,
    /// Of several such calls, the one that a permission would be asked for. They get their turns in their order, and
    /// `pending` is the last of them.
    pub asked: Option<Call>,
    /// The last tool that was called.
    pub last: Option<Call>,
    /// Who opened the last turn: human, scheduled, peer, host_synthetic or task_notification.
    pub origin: Option<String>,
    /// When that turn was opened, in milliseconds since 1970.
    pub opened: Option<u64>,
    /// The closing line of the last answer, when it is a question.
    pub question: Option<String>,
    /// When `asked` would have answered at the latest, in milliseconds since 1970, had it not stopped to ask you for a
    /// permission. `None` when nothing says how long it may take.
    pub due: Option<u64>,
    /// The model could not be reached several times: until when that is said, in milliseconds since 1970.
    pub retry: Option<u64>,
    /// An error ended the turn: "limit" if something was used up, or else "failed".
    pub failed: Option<&'static str>,
}

/// Until when a session says that it tries again, by how often it did and when it does the next time.
fn again(attempt: Option<u64>, next: u64) -> Option<u64> {
    attempt.filter(|attempt| *attempt >= TRIES).map(|_| next + HEARD)
}

/// What a session in the middle of a turn does instead, if it cannot reach its model just now.
fn cut_off(tail: Option<&Tail>, (state, doing): (State, &'static str), now: u64) -> (State, &'static str) {
    let retries = state == State::Work && tail.and_then(|tail| tail.retry).is_some_and(|until| now < until);
    (state, if retries { "retry" } else { doing })
}

/// The first line of a text, cut to `most` characters.
pub fn clip(text: &str, most: usize) -> String {
    let line = text.trim().lines().next().unwrap_or("").trim();
    match line.char_indices().nth(most) {
        Some((cut, _)) => format!("{}…", line[..cut].trim_end()),
        None => line.to_string(),
    }
}

/// The closing line of an answer, when it is a question.
fn closing(text: &str) -> Option<String> {
    let line = text.lines().rev().map(str::trim).find(|line| !line.is_empty())?;
    let line = line.trim_matches(|c: char| "*_`>#- ".contains(c));
    let bare = line.trim_end_matches(|c: char| ")]\"'”’".contains(c));
    (bare.ends_with('?') || bare.ends_with('？')).then(|| clip(&line.replace("**", ""), 40))
}

/// Milliseconds since 1970 for a time written like 2026-01-02T03:04:05.678Z.
fn stamp(text: &str) -> Option<u64> {
    let part = |from: usize, to: usize| text.get(from..to)?.parse::<u64>().ok();
    let (year, month, day) = (part(0, 4)?, part(5, 7)?, part(8, 10)?);
    let (hour, min, sec) = (part(11, 13)?, part(14, 16)?, part(17, 19)?);
    if year < 1970 || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let ms = text.get(19..).and_then(|rest| rest.strip_prefix('.')).and_then(|rest| rest.get(..3)).and_then(|ms| ms.parse::<u64>().ok()).unwrap_or(0);
    // Days since 1970, counting years from March so that the leap day comes last.
    let year = if month <= 2 { year - 1 } else { year };
    let in_year = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
    let in_era = (year % 400) * 365 + (year % 400) / 4 - (year % 400) / 100 + in_year;
    let days = (year / 400) * 146_097 + in_era - 719_468;
    Some((((days * 24 + hour) * 60 + min) * 60 + sec) * 1000 + ms)
}

/// The kind of work a tool stands for.
pub fn doing(tool: &str) -> &'static str {
    let has = |words: &[&str]| words.iter().any(|w| tool.contains(w));
    match tool {
        "Edit" | "Write" | "MultiEdit" | "NotebookEdit" => "code",
        "Read" | "Grep" | "Glob" | "LS" => "read",
        "Bash" => "run",
        "Agent" | "Task" | "Workflow" => "talk",
        _ if has(&["AskUserQuestion", "ExitPlanMode"]) => "ask",
        _ if has(&["WebSearch", "WebFetch", "search", "fetch", "get_page", "read_page"]) => "read",
        _ if has(&["start_session", "SendMessage"]) => "talk",
        _ if has(&["Plan", "update_plan", "Skill"]) => "plan",
        _ if has(&["Browser", "chrome", "computer"]) => "browse",
        _ if has(&["terminal"]) => "run",
        _ => "run",
    }
}

/// Whether you have opened a session since its report.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Looked {
    Yes,
    No,
    /// Nothing says: the session runs in a terminal, or it is the one open in the app, which you may be reading.
    Unknown,
}

/// What a session shows in the middle of a turn. `waiting_for` is what Claude Code says it is stopped on, when it
/// says. `silent_min` is how long ago its transcript was last written.
pub fn busy(status: &str, waiting_for: &str, tail: Option<&Tail>, silent_min: u64) -> (State, &'static str) {
    if status == "waiting" {
        let permission = ["permission", "sandbox"].iter().any(|word| waiting_for.contains(word));
        return (State::Wait, if permission { "permit" } else { "ask" });
    }
    match tail.and_then(|t| t.pending.as_ref()) {
        Some(call) if doing(&call.tool) == "ask" => (State::Wait, "ask"),
        // A started call is running however long it takes, and so is one handed to another agent.
        Some(call) if call.started || doing(&call.tool) == "talk" => (State::Work, doing(&call.tool)),
        Some(_) if silent_min >= STUCK_MIN => (State::Wait, "stuck"),
        Some(call) => (State::Work, doing(&call.tool)),
        None => (State::Work, "think"),
    }
}

/// Whether the turn that just ended left something for you to read. A turn you typed did. A scheduled run did not,
/// nor did a few seconds' reaction to a notification, unless an error cut it off. What a session started by another
/// session says goes to that session, unless you spoke to it yourself.
pub fn news(tail: &Tail, child: bool, ended: u64) -> bool {
    match tail.origin.as_deref() {
        Some("human") => true,
        Some("scheduled") => false,
        Some(_) => !child && (tail.failed.is_some() || tail.opened.is_none_or(|opened| ended.saturating_sub(opened) >= BRIEF_SECS * 1000)),
        None => !child,
    }
}

/// What a session shows once its turn is over. `news_min` is how long ago it last left something for you to read,
/// `asked` whether that closed with a question, and `quiet_min` how long ago its status last changed. `None`
/// means the session gets no cat.
pub fn idle(news_min: Option<u64>, asked: bool, looked: Looked, quiet_min: u64) -> Option<(State, &'static str)> {
    let calls_for = match (looked, asked) {
        (Looked::Yes, false) => 0, // you have read the report
        (Looked::Yes, true) | (Looked::Unknown, _) => REPORT_MIN,
        (Looked::No, _) => UNSEEN_MIN,
    };
    match news_min {
        Some(age) if age < calls_for => Some((State::Wait, if asked { "ask" } else { "report" })),
        _ if quiet_min < REST_MIN => Some((State::Rest, "rest")),
        _ => None,
    }
}

/// Who keeps a seat when there are too few: those who need an answer, then reports and used-up limits, then the working,
/// then the resting. A session started by another session gives way to one you started.
fn rank(cat: &Cat) -> u8 {
    match (cat.state, cat.doing) {
        (State::Wait, "report" | "limit") => 1,
        (State::Wait, _) => 0,
        (State::Work, _) => 2 + cat.child as u8,
        (State::Rest, _) => 4 + cat.child as u8,
    }
}

/// Keeps the cats of at most `most` sessions, the newer of two that rank the same, and of their agents. Order by birth.
pub fn crowd(cats: Vec<Cat>, most: usize) -> Vec<Cat> {
    let (mut aides, mut cats): (Vec<Cat>, Vec<Cat>) = cats.into_iter().partition(|cat| cat.aide);
    if cats.len() > most {
        cats.sort_by_key(|cat| (rank(cat), std::cmp::Reverse(cat.born)));
        cats.truncate(most);
    }
    aides.retain(|aide| cats.iter().any(|cat| aide.id.rsplit_once(':').is_some_and(|(of, _)| of == cat.id)));
    cats.extend(aides);
    cats.sort_by(|a, b| (a.born, &a.id).cmp(&(b.born, &b.id)));
    cats
}

/// A coding agent whose sessions can have cats.
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Tool {
    Claude,
    Codex,
    OpenCode,
    Gemini,
}

impl Tool {
    pub const ALL: [Tool; 4] = [Tool::Claude, Tool::Codex, Tool::OpenCode, Tool::Gemini];

    /// What the ids of its cats begin with, before a colon.
    pub fn name(self) -> &'static str {
        match self {
            Tool::Claude => "claude",
            Tool::Codex => "codex",
            Tool::OpenCode => "opencode",
            Tool::Gemini => "gemini",
        }
    }

    /// What it calls itself.
    pub fn said(self) -> &'static str {
        match self {
            Tool::Claude => "Claude Code",
            Tool::Codex => "Codex",
            Tool::OpenCode => "OpenCode",
            Tool::Gemini => "Gemini CLI",
        }
    }

    /// Whether it has left records on this machine.
    pub fn found(self) -> bool {
        #[cfg(windows)]
        if wsl::found(self) {
            return true;
        }
        match self {
            Tool::Claude => claude::folder().join("projects").is_dir(),
            Tool::Codex => codex::folder().join("sessions").is_dir(),
            Tool::OpenCode => sqlite::HERE && !opencode::databases(&opencode::folder()).is_empty(),
            Tool::Gemini => gemini::folder().join("tmp").is_dir(),
        }
    }
}

/// What reads the records of one coding agent. It remembers what it read, so that a look at records with nothing new
/// in them reads almost nothing.
trait Source: Send {
    fn look(&mut self, now: u64) -> Look;
}

/// What one look at the records of a coding agent found.
#[derive(Clone, Default)]
struct Look {
    /// Every session that would get a cat if there were room.
    cats: Vec<Cat>,
    /// How many reports you have not opened are too old for a cat.
    unread: usize,
}

/// Scans for sessions of every coding agent it knows.
pub struct Watcher {
    sources: Vec<(Tool, Box<dyn Source>)>,
    /// The ones that are not looked at.
    off: HashSet<Tool>,
    /// The sessions that run in a Linux on this computer, once somebody wanted to see them.
    #[cfg(windows)]
    linux: Option<wsl::Linux>,
}

impl Watcher {
    /// Watches the folders the coding agents keep their records in. Each has a variable of its own for another place:
    /// `$CLAUDE_CONFIG_DIR`, `$CODEX_HOME`, `$XDG_DATA_HOME` for OpenCode and `$GEMINI_CLI_HOME`.
    pub fn new() -> Watcher {
        let sources: Vec<(Tool, Box<dyn Source>)> = vec![
            (Tool::Claude, Box::new(claude::Claude::new())),
            (Tool::Codex, Box::new(codex::Codex::at(codex::folder()))),
            (Tool::OpenCode, Box::new(opencode::OpenCode::at(opencode::folder()))),
            (Tool::Gemini, Box::new(gemini::Gemini::at(gemini::folder()))),
        ];
        Watcher {
            sources,
            off: HashSet::new(),
            #[cfg(windows)]
            linux: None,
        }
    }

    /// Watches one folder laid out like Claude Code's and nothing else. The desktop app's files are looked for in
    /// `claude-code-sessions` inside it.
    pub fn at(root: PathBuf) -> Watcher {
        Watcher::one(Tool::Claude, claude::Claude::at(root))
    }

    /// Watches nothing but this.
    fn one(tool: Tool, source: impl Source + 'static) -> Watcher {
        Watcher {
            sources: vec![(tool, Box::new(source))],
            off: HashSet::new(),
            #[cfg(windows)]
            linux: None,
        }
    }

    /// Whether the sessions that run in WSL get cats too. They do not until told so.
    #[cfg(windows)]
    pub fn inside(&mut self, on: bool) {
        if on || self.linux.is_some() {
            self.linux.get_or_insert_default().want(on);
        }
    }

    /// Whether the sessions of this one get cats. They do until told otherwise.
    pub fn watch(&mut self, tool: Tool, on: bool) {
        if on {
            self.off.remove(&tool);
        } else {
            self.off.insert(tool);
        }
    }

    /// The sessions that get a cat right now, and how many are waiting for you.
    pub fn scan(&mut self) -> Scan {
        let all = self.everyone();
        Scan { cats: crowd(all.cats, MOST), ..all }
    }

    /// The same before the cut to `MOST`: every session that would get a cat if there were room.
    pub fn everyone(&mut self) -> Scan {
        let now = now_ms();
        let mut cats = Vec::new();
        let mut unread = 0;
        for (_, source) in self.sources.iter_mut().filter(|(tool, _)| !self.off.contains(tool)) {
            let found = source.look(now);
            cats.extend(found.cats);
            unread += found.unread;
        }
        #[cfg(windows)]
        if let Some(linux) = &mut self.linux {
            let found = linux.look(&self.off);
            cats.extend(found.cats);
            unread += found.unread;
        }
        cats.sort_by(|a, b| (a.born, &a.id).cmp(&(b.born, &b.id)));
        Scan { asking: asking(&cats), cats, unread }
    }
}

impl Default for Watcher {
    fn default() -> Self {
        Watcher::new()
    }
}

/// The last `max` bytes of a file, from the first whole line.
fn read_tail(path: &Path, max: u64) -> Option<String> {
    let mut file = fs::File::open(path).ok()?;
    let from = file.metadata().ok()?.len().saturating_sub(max);
    file.seek(SeekFrom::Start(from)).ok()?;
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes).ok()?;
    let text = String::from_utf8_lossy(&bytes);
    Some(match from {
        0 => text.into_owned(),
        _ => text.split_once('\n').map(|(_, rest)| rest.to_string()).unwrap_or_default(),
    })
}

/// Goes back through the lines of a file, the last one first, until `find` has what it looks for: a long turn begins
/// far before the part that is normally read. It goes back no further than to `floor`, where an earlier look ended.
fn look_back<T>(path: &Path, floor: u64, mut find: impl FnMut(&str) -> Option<T>) -> Option<T> {
    let mut file = fs::File::open(path).ok()?;
    let mut end = file.metadata().ok()?.len();
    let floor = floor.saturating_sub(1); // the end of the line before it, so that the next one is whole
    let mut rest: Vec<u8> = Vec::new(); // the end of a line whose start is in the piece before
    for _ in 0..FAR {
        if end <= floor {
            break;
        }
        let from = end.saturating_sub(PIECE).max(floor);
        file.seek(SeekFrom::Start(from)).ok()?;
        let mut bytes = vec![0; (end - from) as usize];
        file.read_exact(&mut bytes).ok()?;
        bytes.extend_from_slice(&rest);
        let whole = match from {
            0 => 0,
            _ => bytes.iter().position(|byte| *byte == b'\n').map_or(bytes.len(), |at| at + 1),
        };
        if let Some(found) = String::from_utf8_lossy(&bytes[whole..]).lines().rev().find_map(&mut find) {
            return Some(found);
        }
        bytes.truncate(whole);
        rest = bytes;
        end = from;
    }
    None
}

/// The home folder. On Windows some programs set `HOME` for themselves, and none of the coding agents asks for it there.
fn home() -> PathBuf {
    told(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap_or_default()
}

/// The folder this variable names, if it is set to one.
fn told(variable: &str) -> Option<PathBuf> {
    std::env::var_os(variable).filter(|folder| !folder.is_empty()).map(PathBuf::from)
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Four made-up sessions that go through every state in a minute, to see the cats without any session running.
pub fn demo(secs: u64) -> Vec<Cat> {
    use State::*;
    let t = secs % 64;
    // For each cat: its name, then (from this second, state, kind of work, what on); the last one started holds.
    type Step = (u64, Option<(State, &'static str, &'static str)>);
    let plan: [(&str, &str, &[Step]); 4] = [
        ("demo:a", "fix the login bug", &[(0, Some((Work, "read", "auth.ts"))), (8, Some((Work, "code", "auth.ts"))), (20, Some((Work, "run", "run the tests"))), (30, Some((Wait, "report", ""))), (42, Some((Rest, "rest", ""))), (52, Some((Work, "code", "session.ts")))]),
        ("demo:b", "release notes", &[(3, Some((Work, "read", "CHANGELOG.md"))), (12, Some((Work, "code", "notes.md"))), (22, Some((Wait, "ask", "Ship 2.0 today or wait?"))), (34, Some((Work, "code", "notes.md"))), (46, Some((Rest, "rest", ""))), (58, None)]),
        ("demo:c", "flaky test hunt", &[(6, Some((Work, "run", "run the suite 20 times"))), (16, Some((Work, "think", ""))), (26, Some((Wait, "report", ""))), (38, Some((Rest, "rest", ""))), (56, None)]),
        ("demo:d", "review PR 482", &[(9, Some((Work, "read", "parser.rs"))), (20, Some((Work, "talk", "check the edge cases"))), (34, Some((Wait, "permit", "cargo publish"))), (44, Some((Work, "code", "parser.rs"))), (60, None)]),
    ];
    let mut cats = Vec::new();
    for (born, (id, title, steps)) in plan.iter().enumerate() {
        let Some((from, Some((state, doing, detail)))) = steps.iter().rfind(|(from, _)| *from <= t) else { continue };
        let mins = if *state == Work { 0 } else { (t - from) / 4 }; // a demo minute is four seconds
        cats.push(Cat { id: id.to_string(), state: *state, doing, title: title.to_string(), detail: detail.to_string(), mins, born: born as u64, child: false, aide: false, kin: String::new(), pid: 0, host: String::new() });
    }
    cats
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A time as Claude Code writes it.
    pub fn iso(ms: u64) -> String {
        let (days, rest) = (ms / 86_400_000 + 719_468, ms % 86_400_000);
        let (era, in_era) = (days / 146_097, days % 146_097);
        let year_of_era = (in_era - in_era / 1460 + in_era / 36_524 - in_era / 146_096) / 365;
        let in_year = in_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
        let from_march = (5 * in_year + 2) / 153;
        let day = in_year - (153 * from_march + 2) / 5 + 1;
        let month = if from_march < 10 { from_march + 3 } else { from_march - 9 };
        let year = year_of_era + era * 400 + u64::from(month <= 2);
        format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z", rest / 3_600_000, rest / 60_000 % 60, rest / 1000 % 60, rest % 1000)
    }

    pub fn shown(scan: &Scan) -> Vec<String> {
        scan.cats.iter().map(|c| format!("{} {:?} {} [{}] [{}] {}{}", c.id, c.state, c.doing, c.title, c.detail, c.mins, if c.child { " child" } else { "" })).collect()
    }

    #[test]
    fn times_are_read_as_milliseconds() {
        assert_eq!(stamp("1970-01-01T00:00:00.000Z"), Some(0));
        assert_eq!(stamp("2024-02-29T12:34:56.789Z"), Some(1709210096789));
        assert_eq!(stamp("2025-03-01T00:00:00Z"), Some(1740787200000));
        assert_eq!(stamp("2026-12-24T01:00:00.000Z"), Some(1798074000000));
        assert_eq!(iso(1709210096789), "2024-02-29T12:34:56.789Z");
        for ms in [0, 951_782_400_000, 1_735_689_599_999, now_ms()] {
            assert_eq!(stamp(&iso(ms)), Some(ms), "{}", iso(ms));
        }
        assert_eq!(stamp("yesterday"), None);
        assert_eq!(stamp("2026-13-01T00:00:00Z"), None);
    }

    #[test]
    fn tools_map_to_kinds_of_work() {
        let pairs = [("Edit", "code"), ("Bash", "run"), ("Grep", "read"), ("WebSearch", "read"), ("Agent", "talk"), ("AskUserQuestion", "ask"), ("mcp__ccd_turn__update_plan", "plan"), ("mcp__Claude_Browser__navigate", "browse"), ("SomethingNew", "run")];
        for (tool, kind) in pairs {
            assert_eq!(doing(tool), kind, "{tool}");
        }
    }

    #[test]
    fn in_the_middle_of_a_turn() {
        let tail = |tool: &str, started: bool| Tail { pending: Some(Call { tool: tool.into(), started, ..Call::default() }), ..Tail::default() };
        assert_eq!(busy("busy", "", Some(&tail("Edit", false)), 0), (State::Work, "code"));
        assert_eq!(busy("busy", "", Some(&Tail::default()), 0), (State::Work, "think"));
        assert_eq!(busy("busy", "", None, 0), (State::Work, "think"));
        assert_eq!(busy("busy", "", Some(&tail("AskUserQuestion", false)), 0), (State::Wait, "ask"));
        assert_eq!(busy("busy", "", Some(&tail("Bash", false)), STUCK_MIN), (State::Wait, "stuck"));
        assert_eq!(busy("busy", "", Some(&tail("Bash", false)), STUCK_MIN - 1), (State::Work, "run"));
        // A long build that was marked as started is running, and so is an agent that was handed the work.
        assert_eq!(busy("busy", "", Some(&tail("Bash", true)), 90), (State::Work, "run"));
        assert_eq!(busy("busy", "", Some(&tail("Agent", false)), 90), (State::Work, "talk"));
        // Claude Code says it is stopped, and sometimes on what.
        assert_eq!(busy("waiting", "", None, 0), (State::Wait, "ask"));
        assert_eq!(busy("waiting", "permission prompt", Some(&tail("Bash", false)), 0), (State::Wait, "permit"));
        assert_eq!(busy("waiting", "sandbox request", None, 0), (State::Wait, "permit"));
        assert_eq!(busy("waiting", "input needed", None, 0), (State::Wait, "ask"));
    }

    #[test]
    fn once_the_turn_is_over() {
        use Looked::*;
        // Nothing says whether you saw the report: ten minutes of waiting, then rest, then no cat.
        assert_eq!(idle(Some(REPORT_MIN - 1), false, Unknown, REPORT_MIN - 1), Some((State::Wait, "report")));
        assert_eq!(idle(Some(REPORT_MIN), false, Unknown, REPORT_MIN), Some((State::Rest, "rest")));
        assert_eq!(idle(Some(REST_MIN), false, Unknown, REST_MIN), None);
        // You have not opened it: it waits for an hour.
        assert_eq!(idle(Some(UNSEEN_MIN - 1), false, No, UNSEEN_MIN - 1), Some((State::Wait, "report")));
        assert_eq!(idle(Some(UNSEEN_MIN), false, No, UNSEEN_MIN), None);
        // You opened it: a report is read, and a question waits a while longer for its answer.
        assert_eq!(idle(Some(0), false, Yes, 0), Some((State::Rest, "rest")));
        assert_eq!(idle(Some(0), true, Yes, 0), Some((State::Wait, "ask")));
        assert_eq!(idle(Some(REPORT_MIN), true, Yes, REPORT_MIN), Some((State::Rest, "rest")));
        assert_eq!(idle(Some(30), true, No, 30), Some((State::Wait, "ask")));
        // It left nothing to read: it rests.
        assert_eq!(idle(None, false, Unknown, 0), Some((State::Rest, "rest")));
        assert_eq!(idle(None, false, No, REST_MIN), None);
        // A report you have not opened outlives a later turn that left nothing.
        assert_eq!(idle(Some(40), false, No, 1), Some((State::Wait, "report")));
    }

    #[test]
    fn what_a_turn_leaves_for_you_to_read() {
        let left = |origin: Option<&str>, secs: u64, child: bool| {
            let tail = Tail { origin: origin.map(String::from), opened: Some(1_000_000), ..Tail::default() };
            news(&tail, child, 1_000_000 + secs * 1000)
        };
        assert!(left(Some("human"), 2, false));
        assert!(left(Some("human"), 2, true), "you spoke to the chip yourself");
        assert!(!left(Some("scheduled"), 900, false));
        assert!(left(Some("host_synthetic"), 120, false), "it wrote up what its chips found");
        assert!(!left(Some("host_synthetic"), 5, false), "it only noted that a chip is still running");
        assert!(left(Some("task_notification"), BRIEF_SECS, false));
        assert!(!left(Some("task_notification"), BRIEF_SECS - 1, false));
        assert!(!left(Some("peer"), 600, true), "a chip reports to the session that started it");
        assert!(left(None, 600, false), "an older Claude Code does not say who opened the turn");
        assert!(!left(None, 600, true));
    }

    #[test]
    fn seats_go_first_to_those_who_wait_for_you() {
        let cat = |id: &str, state, doing, born, child| Cat { id: id.into(), state, doing, title: String::new(), detail: String::new(), mins: 0, born, child, aide: false, kin: String::new(), pid: 0, host: String::new() };
        let all = vec![
            cat("rest", State::Rest, "rest", 1, false),
            cat("report", State::Wait, "report", 2, false),
            cat("chip-work", State::Work, "code", 3, true),
            cat("work", State::Work, "code", 4, false),
            cat("ask", State::Wait, "ask", 5, false),
            cat("chip-permit", State::Wait, "permit", 6, true),
            cat("work-2", State::Work, "run", 7, false),
        ];
        let kept = |most| crowd(all.clone(), most).into_iter().map(|c| c.id).collect::<Vec<_>>();
        assert_eq!(kept(2), ["ask", "chip-permit"]);
        assert_eq!(kept(4), ["report", "ask", "chip-permit", "work-2"]);
        assert_eq!(kept(5), ["report", "work", "ask", "chip-permit", "work-2"]);
        assert_eq!(kept(6), ["report", "chip-work", "work", "ask", "chip-permit", "work-2"]);
        assert_eq!(kept(9).len(), 7);
        assert_eq!(asking(&all), 2, "a report does not need an answer");
        // An agent takes nobody's seat, and goes with its session.
        let aide = |id: &str, born| Cat { aide: true, ..cat(id, State::Work, "code", born, true) };
        let more = [all, vec![aide("rest:1", 1), aide("ask:1", 5), aide("ask:2", 5)]].concat();
        assert_eq!(crowd(more, 4).into_iter().map(|c| c.id).collect::<Vec<_>>(), ["report", "ask", "ask:1", "ask:2", "chip-permit", "work-2"]);
    }

    #[test]
    fn the_demo_shows_every_state_and_empties() {
        let seen: HashSet<String> = (0..64).flat_map(demo).map(|c| format!("{:?}", c.state)).collect();
        assert_eq!(seen.len(), 3);
        assert!(demo(63).iter().all(|c| c.id == "demo:a"));
        assert_eq!(serde_json::to_string(&demo(0)).unwrap(), r#"[{"id":"demo:a","state":"work","doing":"read","title":"fix the login bug","detail":"auth.ts","mins":0,"born":0,"child":false,"aide":false,"kin":""}]"#);
        let kinds: HashSet<&str> = (0..64).flat_map(demo).map(|c| c.doing).collect();
        assert!(["read", "code", "run", "think", "talk", "ask", "permit", "report", "rest"].iter().all(|k| kinds.contains(k)), "{kinds:?}");
    }
}
