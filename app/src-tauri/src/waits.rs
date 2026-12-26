//! Who waits for you: every session that does, also those that have no seat on the strip. The menu under the cat in the
//! menu bar begins with them.

use crate::settings::Tags;
use crate::words::Language;
use purrlord_watch::{Cat, State, Tool};
use std::cmp::Reverse;
use std::collections::HashSet;

/// The sessions that wait, in the order in which they are to be seen to: first those that cannot go on until they are
/// answered, then the reports and the used-up limits, and of each the one that has waited longest.
#[derive(Default)]
pub struct Waits {
    line: Vec<Cat>,
    /// Those that no longer wait, but still have a line in the menu: it is not written anew while it is open.
    past: Vec<Cat>,
    /// The one whose window was asked for last and did not come, and the word for why.
    lost: Option<(String, &'static str)>,
    /// Those whose windows were asked for since they began to wait.
    shown: HashSet<String>,
}

impl Waits {
    /// Takes over what the last look at the sessions found. Returns whether anything is different.
    pub fn follow(&mut self, all: &[Cat]) -> bool {
        let mut line: Vec<Cat> = all.iter().filter(|cat| cat.state == State::Wait).cloned().collect();
        // It is known to the minute only. Of two that have waited for as many, the one that was ahead stays ahead, or they
        // would change places every time one of them has its minute full before the other.
        let before = |cat: &Cat| self.line.iter().position(|each| each.id == cat.id).unwrap_or(usize::MAX);
        line.sort_by_key(|cat| (["report", "limit"].contains(&cat.doing), Reverse(cat.mins), before(cat), cat.born));
        self.lost.take_if(|(id, _)| !line.iter().any(|cat| cat.id == *id));
        // Somebody was there, and it waits again.
        let same = |id: &String| self.find(id).zip(line.iter().find(|cat| cat.id == *id)).is_some_and(|(was, is)| was.doing == is.doing && was.detail == is.detail && was.mins <= is.mins);
        let shown = self.shown.iter().filter(|id| same(id)).cloned().collect();
        self.shown = shown;
        let changed = self.line != line;
        let before = std::mem::replace(&mut self.line, line);
        self.past.extend(before.into_iter().filter(|cat| !self.line.iter().any(|each| each.id == cat.id)));
        changed
    }

    /// The one of this id, if it waits, or if the menu still says so.
    pub fn find(&self, id: &str) -> Option<&Cat> {
        self.line.iter().chain(self.past.iter().rev()).find(|cat| cat.id == id)
    }

    /// The window of this one is asked for now.
    pub fn asks(&mut self, id: &str) {
        self.shown.insert(id.to_string());
    }

    /// It was asked for, and that may have taken a while. `word` says why it did not come, or nothing if it did.
    pub fn asked(&mut self, id: &str, word: &'static str) {
        self.lost = (!word.is_empty()).then(|| (id.to_string(), word));
    }

    /// Where the keys lead: to the first whose window was not asked for yet, so that pressing them again goes on to the one
    /// after it, also when nobody has answered the one before. Once all have been shown it begins with the first again.
    pub fn next(&mut self) -> Option<String> {
        if self.line.iter().all(|cat| self.shown.contains(&cat.id)) {
            self.shown.clear();
        }
        let id = self.line.iter().find(|cat| !self.shown.contains(&cat.id))?.id.clone();
        self.shown.insert(id.clone());
        Some(id)
    }

    /// What the menu is to say of them now: the id of each, and its name, what it waits for and since when. Whoever hides the
    /// speech bubbles does not want the names of their sessions on the screen, and may be showing it to others: the menu
    /// then has the names of the coding agents in their place. With any other choice the strip shows the names of those
    /// that wait anyway.
    pub fn said(&mut self, words: &Language, tags: Tags) -> Vec<(String, String)> {
        self.past.clear();
        self.line
            .iter()
            .map(|cat| {
                let agent = Tool::ALL.into_iter().find(|tool| cat.id.split(':').next() == Some(tool.name())).map_or("Purrlord", Tool::said);
                let name = if tags == Tags::None || cat.title.is_empty() { agent } else { &cat.title };
                let word = |key: &str| words.say(&format!("strip.{key}"));
                let what = match &self.lost {
                    Some((id, why)) if *id == cat.id => word(why).to_string(),
                    _ if cat.mins == 0 => format!("{} · {}", word(cat.doing), word("now")),
                    _ => format!("{} · {}", word(cat.doing), words.count(if cat.doing == "report" { "strip.ago" } else { "strip.since" }, cat.mins)),
                };
                (cat.id.clone(), format!("{name} · {what}"))
            })
            .collect()
    }
}

/// The session that a cat stands for: its own, or for an agent the one that sent it off, as that has the window.
pub fn whose(cat: &Cat) -> &str {
    cat.id.rsplit_once(':').filter(|_| cat.aide).map_or(&cat.id, |(of, _)| of)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::words::Tongue;

    fn cat(id: &str, doing: &'static str, mins: u64, born: u64) -> Cat {
        let state = if ["ask", "permit", "stuck", "report", "failed", "limit"].contains(&doing) { State::Wait } else { State::Work };
        Cat { id: id.into(), state, doing, title: format!("name of {id}"), detail: "secret".into(), mins, born, child: false, aide: false, kin: String::new(), pid: 0, host: String::new() }
    }

    fn ids(waits: &Waits) -> Vec<&str> {
        waits.line.iter().map(|cat| cat.id.as_str()).collect()
    }

    #[test]
    fn the_one_that_has_waited_longest_is_first() {
        let mut waits = Waits::default();
        let all = [cat("report", "report", 50, 1), cat("new", "ask", 0, 2), cat("works", "code", 0, 3), cat("old", "permit", 9, 4), cat("stuck", "stuck", 12, 5), cat("late", "report", 3, 6)];
        assert!(waits.follow(&all));
        assert_eq!(ids(&waits), ["stuck", "old", "new", "report", "late"], "a report comes after all that cannot go on");
        assert!(!waits.follow(&all), "nothing is different");
        assert!(waits.find("new").is_some() && waits.find("works").is_none());
        assert!(waits.follow(&[]) && ids(&waits).is_empty());
        waits.follow(&[cat("limit", "limit", 40, 1), cat("report", "report", 50, 2), cat("failed", "failed", 2, 3)]);
        assert_eq!(ids(&waits), ["failed", "report", "limit"], "no answer helps a limit that is used up");
    }

    #[test]
    fn nobody_is_overtaken_within_a_minute() {
        let mut waits = Waits::default();
        let both = |a, b| [cat("b", "ask", b, 1), cat("a", "ask", a, 2)];
        waits.follow(&both(1, 0));
        for (a, b) in [(1, 1), (2, 1), (2, 2), (3, 2)] {
            waits.follow(&both(a, b));
            assert_eq!(ids(&waits), ["a", "b"], "{a} and {b} minutes");
        }
    }

    #[test]
    fn the_keys_go_from_one_to_the_next() {
        let mut waits = Waits::default();
        assert_eq!(waits.next(), None, "nobody waits");
        let at = |mins| [cat("a", "ask", mins + 5, 1), cat("b", "ask", mins, 2), cat("c", "report", 30, 3)];
        waits.follow(&at(1));
        let goes = |waits: &mut Waits| waits.next().unwrap();
        assert_eq!([goes(&mut waits), goes(&mut waits), goes(&mut waits), goes(&mut waits)], ["a", "b", "c", "a"], "and round again");
        waits.follow(&at(2));
        assert_eq!(goes(&mut waits), "b", "time goes by and nothing else");
        waits.follow(&[cat("a", "ask", 0, 1), cat("c", "report", 31, 3)]);
        assert_eq!(goes(&mut waits), "a", "it was answered and asks again");
        waits.follow(&[cat("a", "ask", 0, 1), cat("c", "report", 31, 3), cat("d", "ask", 0, 4)]);
        waits.asks("d");
        assert_eq!(goes(&mut waits), "c", "somebody clicked the cat of the other one");
    }

    #[test]
    fn a_click_on_an_agent_shows_its_session() {
        let mut waits = Waits::default();
        waits.follow(&[cat("claude:a", "ask", 2, 1), cat("claude:b", "ask", 1, 2)]);
        waits.asks(whose(&Cat { aide: true, ..cat("claude:a:1", "code", 0, 1) }));
        assert_eq!(waits.next().unwrap(), "claude:b", "the window of the first one was there");
        assert_eq!(whose(&cat("claude:b", "ask", 1, 2)), "claude:b");
    }

    #[test]
    fn a_window_that_comes_late_is_not_shown_twice() {
        let mut waits = Waits::default();
        waits.follow(&[cat("a", "ask", 2, 1), cat("b", "ask", 1, 2)]);
        assert_eq!([waits.next().unwrap(), waits.next().unwrap(), waits.next().unwrap()], ["a", "b", "a"]);
        waits.asked("b", ""); // the second time they were pressed it took a while to find that window
        assert_eq!(waits.next().unwrap(), "b", "it is its turn now");
    }

    #[test]
    fn another_question_is_not_the_one_that_was_seen() {
        let mut waits = Waits::default();
        let asks = |detail: &str| [Cat { detail: detail.into(), ..cat("a", "permit", 0, 1) }, cat("b", "report", 5, 2)];
        waits.follow(&asks("one command"));
        assert_eq!(waits.next().unwrap(), "a");
        waits.follow(&asks("another command"));
        assert_eq!(waits.next().unwrap(), "a", "it was answered between two looks, and asks again");
        waits.follow(&asks("another command"));
        assert_eq!(waits.next().unwrap(), "b");
    }

    #[test]
    fn what_the_open_menu_says_can_still_be_chosen() {
        let mut waits = Waits::default();
        let words = Tongue::default().speaks();
        waits.follow(&[cat("a", "report", 9, 1)]);
        assert_eq!(waits.said(words, Tags::Full).len(), 1);
        waits.follow(&[]);
        waits.follow(&[cat("b", "ask", 0, 2)]);
        assert!(waits.find("a").is_some(), "the menu was open all the while and has its line yet");
        assert_eq!(waits.said(words, Tags::Full).len(), 1);
        assert!(waits.find("a").is_none(), "now it has not");
    }

    #[test]
    fn many_wait_and_each_is_there() {
        let mut waits = Waits::default();
        let all: Vec<Cat> = (0..20).map(|n| cat(&format!("claude:{n}"), "ask", n, n)).collect();
        waits.follow(&all);
        assert!(all.len() > purrlord_watch::MOST);
        assert_eq!(waits.said(Tongue::default().speaks(), Tags::Brief).len(), all.len(), "also those that have no seat");
    }

    #[test]
    fn a_line_has_the_name_and_what_it_waits_for() {
        let words = Tongue::asked("language-en").unwrap().speaks();
        let mut waits = Waits::default();
        waits.follow(&[cat("claude:1", "ask", 12, 1), cat("codex:2", "permit", 0, 2), cat("gemini:3", "report", 3, 3)]);
        let said = |waits: &mut Waits, tags| waits.said(words, tags).into_iter().map(|(_, text)| text).collect::<Vec<_>>();
        for tags in [Tags::Full, Tags::Brief, Tags::Mine] {
            assert_eq!(said(&mut waits, tags), ["name of claude:1 · Needs your reply · 12m", "name of codex:2 · Needs approval · just now", "name of gemini:3 · Reported · 3m ago"]);
        }
        assert_eq!(said(&mut waits, Tags::None), ["Claude Code · Needs your reply · 12m", "Codex · Needs approval · just now", "Gemini CLI · Reported · 3m ago"], "no names while the bubbles are hidden");
        waits.asked("codex:2", "lost");
        assert_eq!(said(&mut waits, Tags::Brief)[1], "name of codex:2 · No window found");
        waits.asked("claude:1", "");
        assert_eq!(said(&mut waits, Tags::Brief)[1], "name of codex:2 · Needs approval · just now", "another one was opened since");
        waits.asked("codex:2", "bare");
        waits.follow(&[cat("codex:2", "code", 0, 2)]);
        waits.follow(&[cat("codex:2", "ask", 0, 2)]);
        assert_eq!(said(&mut waits, Tags::Brief), ["name of codex:2 · Needs your reply · just now"], "it has gone on since");
        assert!(!said(&mut waits, Tags::Full)[0].contains("secret"), "what is asked is on its tag only");
    }
}
