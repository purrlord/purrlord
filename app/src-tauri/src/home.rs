//! The house cats: the ones that live on the strip while there is no session to show. They have no session, so they
//! have nothing to say: they only ever rest, have no bubble, and are not counted anywhere. The page keeps what each of
//! them is like, by its id, as it does for the cat of a session, and home.js there says what they do all day.
//!
//! They leave as soon as a session has a cat. A resting session's cat has no bubble either, and with both on the strip
//! nobody could tell at a glance who is a session and who is not.

use purrlord_watch::{Cat, State};
use std::path::Path;
use std::time::{Duration, Instant};

/// What their ids begin with, as those of a session's cat begin with the name of its coding agent.
const HOUSE: &str = "house:";
/// So long after the last session's cat was there they come: it has walked out by then, and a session that is closed
/// and another one opened do not send them in and out again.
const AFTER: Duration = Duration::from_secs(20);

/// How many of them there are, as chosen in the settings.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum House {
    None,
    One,
    #[default]
    Two,
    Three,
}

impl House {
    pub const ALL: [House; 4] = [House::None, House::One, House::Two, House::Three];

    /// What the page and the file call it.
    pub fn name(self) -> &'static str {
        self.item().trim_start_matches("house-")
    }

    /// What the settings call it when they ask for it.
    pub fn item(self) -> &'static str {
        match self {
            House::None => "house-none",
            House::One => "house-1",
            House::Two => "house-2",
            House::Three => "house-3",
        }
    }

    /// The one that the settings mean by this name.
    pub fn asked(item: &str) -> Option<House> {
        House::ALL.into_iter().find(|each| each.item() == item)
    }

    /// The one that was kept in this file, or the one that is there at first.
    pub fn kept(file: &Path) -> House {
        let said = std::fs::read_to_string(file).unwrap_or_default();
        House::ALL.into_iter().find(|each| each.name() == said.trim()).unwrap_or_default()
    }

    pub fn keep(self, file: &Path) {
        let _ = file.parent().map(std::fs::create_dir_all);
        let _ = std::fs::write(file, self.name());
    }

    /// The cats, the same ones every time.
    fn cats(self) -> Vec<Cat> {
        (1..=self as u64)
            .map(|n| Cat { id: format!("{HOUSE}{n}"), state: State::Rest, doing: "rest", title: String::new(), detail: String::new(), mins: 0, born: n, child: false, aide: false, kin: String::new(), pid: 0, host: String::new() })
            .collect()
    }
}

/// Whether this is one of them, and not the cat of a session.
pub fn lives(id: &str) -> bool {
    id.starts_with(HOUSE)
}

/// Who is at home.
#[derive(Default)]
pub struct Home {
    /// When a session last had a cat, if one had since the app started.
    seen: Option<Instant>,
}

impl Home {
    /// The cats of the sessions, or if there are none those of the house.
    pub fn with(&mut self, sessions: Vec<Cat>, house: House, now: Instant) -> Vec<Cat> {
        if !sessions.is_empty() {
            self.seen = Some(now);
            return sessions;
        }
        if self.seen.is_some_and(|seen| now.saturating_duration_since(seen) < AFTER) { sessions } else { house.cats() }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use purrlord_watch::{asking, demo};

    #[test]
    fn as_many_live_here_after_a_restart() {
        let dir = std::env::temp_dir().join(format!("purrlord-house-{}", std::process::id()));
        let file = dir.join("not/there/yet/house");
        assert_eq!(House::kept(&file), House::Two, "at first");
        for (n, each) in House::ALL.into_iter().enumerate() {
            each.keep(&file);
            assert_eq!(House::kept(&file), each);
            assert_eq!(House::asked(each.item()), Some(each));
            assert_eq!(each.item(), format!("house-{}", each.name()));
            assert_eq!(each.cats().len(), n);
        }
        std::fs::write(&file, "12").unwrap();
        assert_eq!(House::kept(&file), House::Two, "more than there is room for");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn they_are_there_while_no_session_is() {
        let (mut home, start) = (Home::default(), Instant::now());
        let at = |secs| start + Duration::from_secs(secs);
        let ids = |cats: Vec<Cat>| cats.into_iter().map(|cat| cat.id).collect::<Vec<_>>();
        assert_eq!(ids(home.with(Vec::new(), House::Two, at(0))), ["house:1", "house:2"], "at once when the app starts");
        assert_eq!(ids(home.with(Vec::new(), House::Two, at(100_000))), ["house:1", "house:2"], "and for as long as nobody else comes");
        assert_eq!(ids(home.with(Vec::new(), House::Three, at(100_002))).len(), 3);
        assert!(home.with(Vec::new(), House::None, at(100_004)).is_empty());
        let sessions = demo(0);
        assert_eq!(home.with(sessions.clone(), House::Two, at(100_006)), sessions, "a session has the strip to itself");
        assert!(home.with(Vec::new(), House::Two, at(100_008)).is_empty(), "its cat is still on its way out");
        assert_eq!(home.with(sessions.clone(), House::Two, at(100_010)), sessions, "or another one has begun");
        assert!(home.with(Vec::new(), House::Two, at(100_029)).is_empty());
        assert_eq!(home.with(Vec::new(), House::Two, at(100_030)).len(), 2);
    }

    #[test]
    fn they_want_nothing() {
        let cats = House::Three.cats();
        assert!(cats.iter().all(|cat| lives(&cat.id) && cat.state == State::Rest && cat.mins == 0 && cat.pid == 0));
        assert_eq!(asking(&cats), 0, "the number in the menu bar is not about them");
        assert!(demo(0).iter().all(|cat| !lives(&cat.id)));
        assert_eq!(cats, House::Three.cats(), "nothing changes by itself, so the page is not woken for them");
    }
}
