//! A session of a coding agent that keeps no word on its status, as Claude Code does, but a record that says when a
//! turn began and ended. Codex, OpenCode and Gemini CLI are like that: each reads its own record into this, and what
//! the session shows follows from it by the same rules.

use crate::*;

/// The name a call has here when it asks you for a permission. No tool of Claude Code's is like it: there the status
/// says so.
pub const PERMIT: &str = "request_permissions";

/// How far a session is.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Turn {
    /// In the middle of a turn.
    Open,
    /// The turn ended at this time, in milliseconds since 1970, and `left` something for you to read or did not.
    Over { at: u64, left: bool },
}

/// What a record says about a session.
#[derive(Clone, Debug)]
pub struct Session {
    pub tool: Tool,
    /// What the coding agent calls it.
    pub id: String,
    /// Its name. The name of its folder is shown when it has none.
    pub name: String,
    pub cwd: String,
    /// When it started, in milliseconds since 1970.
    pub born: u64,
    pub turn: Turn,
    pub tail: Tail,
    /// When the record was last written, in milliseconds since 1970.
    pub written: u64,
    /// A process has the session open, so a turn that has not ended is going on however long the record is silent.
    /// Otherwise it may have been cut off without a word of that in the record.
    pub sure: bool,
    pub looked: Looked,
    pub pid: u32,
    /// See `Cat::host`.
    pub host: String,
}

impl Session {
    /// Adds the cat this session gets, if it gets one, or counts its report if that is too old.
    pub fn enter(self, now: u64, look: &mut Look) {
        let ago = |at: u64| now.saturating_sub(at) / 60_000;
        let silent = ago(self.written);
        // One that would have answered by now waits for you, whatever was called after it.
        let late = self.tail.asked.as_ref().filter(|_| self.tail.due.is_some_and(|due| now >= due));
        let pending = late.or(self.tail.pending.as_ref());
        let (state, doing, detail, mins) = match self.turn {
            Turn::Open => {
                if !self.sure && silent >= if pending.is_some() { REST_MIN } else { STUCK_MIN } {
                    return;
                }
                let (state, doing) = match pending {
                    Some(call) if call.tool == PERMIT || late.is_some() => busy("waiting", "permission", Some(&self.tail), silent),
                    _ => cut_off(Some(&self.tail), busy("busy", "", Some(&self.tail), silent), now),
                };
                let mins = if state == State::Work { 0 } else { pending.and_then(|call| call.at).map_or(silent, ago) };
                (state, doing, pending.filter(|_| doing != "retry").map(|call| call.about.clone()).unwrap_or_default(), mins)
            }
            Turn::Over { at, left } => {
                let quiet = ago(at);
                if left && self.looked == Looked::No && (UNSEEN_MIN..UNREAD_MIN).contains(&quiet) {
                    look.unread += 1;
                }
                let failed = self.tail.failed.filter(|_| left);
                let question = self.tail.question.filter(|_| left && failed.is_none());
                let Some((state, doing)) = idle(left.then_some(quiet), question.is_some(), self.looked, quiet) else { return };
                let doing = failed.filter(|_| state == State::Wait).unwrap_or(doing);
                (state, doing, if doing == "ask" { question.unwrap_or_default() } else { String::new() }, quiet)
            }
        };
        let folder = self.cwd.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or("");
        look.cats.push(Cat {
            id: format!("{}:{}", self.tool.name(), self.id),
            state,
            doing,
            title: clip(if self.name.trim().is_empty() { folder } else { &self.name }, 30),
            detail,
            mins,
            born: self.born,
            child: false,
            aide: false,
            kin: String::new(),
            pid: self.pid,
            host: self.host,
        });
    }
}

/// Of the calls that have not answered, the one to show: one that waits for you, or else the last.
pub fn foremost(open: Vec<Call>) -> Option<Call> {
    let asks = |call: &Call| call.tool == PERMIT || doing(&call.tool) == "ask";
    let at = open.iter().position(asks).or(open.len().checked_sub(1))?;
    open.into_iter().nth(at)
}

/// The name of the file at the end of a path.
pub fn file(path: &str) -> String {
    clip(path.rsplit(['/', '\\']).next().unwrap_or(""), 40)
}

/// When a file was last written, in milliseconds since 1970.
pub fn written(meta: &fs::Metadata) -> u64 {
    meta.modified().ok().and_then(|time| time.duration_since(UNIX_EPOCH).ok()).map_or(0, |since| since.as_millis() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn session(turn: Turn, tool: &str, silent: u64, sure: bool) -> Session {
        let now = 1_000_000_000;
        let pending = (!tool.is_empty()).then(|| Call { tool: tool.into(), about: "it".into(), ..Call::default() });
        let tail = Tail { pending, question: Some("이대로 할까요?".into()), ..Tail::default() };
        Session { tool: Tool::Codex, id: "1".into(), name: String::new(), cwd: "/a/proj/".into(), born: 1, turn, tail, written: now - silent * 60_000, sure, looked: Looked::Unknown, pid: 0, host: String::new() }
    }

    fn shows(session: Session) -> Option<(State, &'static str, String, u64)> {
        let mut look = Look::default();
        session.enter(1_000_000_000, &mut look);
        look.cats.pop().map(|cat| (cat.state, cat.doing, cat.detail, cat.mins))
    }

    #[test]
    fn a_turn_that_goes_on() {
        let shown = |state, doing, detail: &str, mins| Some((state, doing, detail.to_string(), mins));
        assert_eq!(shows(session(Turn::Open, "Bash", 0, true)), shown(State::Work, "run", "it", 0));
        assert_eq!(shows(session(Turn::Open, "Bash", STUCK_MIN, true)), shown(State::Wait, "stuck", "it", STUCK_MIN));
        assert_eq!(shows(session(Turn::Open, "AskUserQuestion", 3, true)), shown(State::Wait, "ask", "it", 3));
        assert_eq!(shows(session(Turn::Open, PERMIT, 3, true)), shown(State::Wait, "permit", "it", 3));
        assert_eq!(shows(session(Turn::Open, "", 90, true)), shown(State::Work, "think", "", 0));
        // One that would have answered by now has stopped to ask.
        let first = Call { tool: "Bash".into(), about: "the first".into(), ..Call::default() };
        let due = |at: u64| { let one = session(Turn::Open, "Bash", 1, true); Session { tail: Tail { asked: Some(first.clone()), due: Some(at), ..one.tail.clone() }, ..one } };
        assert_eq!(shows(due(1_000_000_000)), shown(State::Wait, "permit", "the first", 1));
        assert_eq!(shows(due(1_000_000_001)), shown(State::Work, "run", "it", 0));
        // Nobody knows whether it still runs: it is not kept at work for ever.
        assert_eq!(shows(session(Turn::Open, "", STUCK_MIN - 1, false)), shown(State::Work, "think", "", 0));
        assert_eq!(shows(session(Turn::Open, "", STUCK_MIN, false)), None);
        assert_eq!(shows(session(Turn::Open, "Bash", REST_MIN - 1, false)), shown(State::Wait, "stuck", "it", REST_MIN - 1));
        assert_eq!(shows(session(Turn::Open, "Bash", REST_MIN, false)), None);
    }

    #[test]
    fn a_turn_that_is_over() {
        let ended = |mins: u64, left| Turn::Over { at: 1_000_000_000 - mins * 60_000, left };
        let shown = |state, doing, detail: &str, mins| Some((state, doing, detail.to_string(), mins));
        assert_eq!(shows(session(ended(2, true), "", 0, true)), shown(State::Wait, "ask", "이대로 할까요?", 2));
        assert_eq!(shows(session(ended(2, false), "", 0, true)), shown(State::Rest, "rest", "", 2), "you stopped it yourself");
        assert_eq!(shows(session(ended(REPORT_MIN, true), "", 0, true)), shown(State::Rest, "rest", "", REPORT_MIN));
        assert_eq!(shows(session(ended(REST_MIN, true), "", 0, true)), None);
        let mut look = Look::default();
        Session { looked: Looked::No, ..session(ended(UNSEEN_MIN, true), "", 0, true) }.enter(1_000_000_000, &mut look);
        assert_eq!((look.cats.len(), look.unread), (0, 1), "too old for a cat, and never opened");
    }

    #[test]
    fn what_waits_for_you_comes_before_what_runs() {
        let call = |tool: &str| Call { tool: tool.into(), ..Call::default() };
        assert_eq!(foremost(vec![call("Bash"), call("AskUserQuestion"), call("Read")]).unwrap().tool, "AskUserQuestion");
        assert_eq!(foremost(vec![call("Bash"), call("Read")]).unwrap().tool, "Read");
        assert_eq!(foremost(Vec::new()), None);
        assert_eq!([file("/a/b.rs"), file("C:\\a\\b.rs"), file("b.rs")], ["b.rs"; 3]);
    }
}
