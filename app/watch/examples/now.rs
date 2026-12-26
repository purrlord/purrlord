//! Prints what a scan sees right now, before and after the cut to the seats there are. A report of a wrong state is to
//! have this in it, so it says nothing of what the sessions are called, what they ask and what they run.
//!
//!     cargo run -q -p purrlord-watch --example now
//!     cargo run -q -p purrlord-watch --example now -- --names    # with all of that too, for your own eyes

use purrlord_watch::{crowd, State, Tool, Watcher, MOST};
use std::time::{SystemTime, UNIX_EPOCH};

fn main() {
    let names = match std::env::args().nth(1).as_deref() {
        None => false,
        Some("--names") => true,
        Some(_) => {
            eprintln!("The only option is --names. It adds the names of the sessions, what they ask and what they run.");
            std::process::exit(2);
        }
    };
    let found: Vec<&str> = Tool::ALL.into_iter().filter(|tool| tool.found()).map(Tool::said).collect();
    println!("purrlord-watch {} on {} {} | records of: {}", env!("CARGO_PKG_VERSION"), std::env::consts::OS, std::env::consts::ARCH, if found.is_empty() { "nothing".into() } else { found.join(", ") });
    let all = Watcher::new().everyone();
    let seated = crowd(all.cats.clone(), MOST);
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64);
    for (n, cat) in all.cats.iter().enumerate() {
        let seat = if seated.contains(cat) { "*" } else { " " };
        let tool = Tool::ALL.into_iter().find(|tool| cat.id.split(':').next() == Some(tool.name())).map_or("?", Tool::said);
        let small = if cat.child { "small" } else { "" };
        let age = if cat.born == 0 { "?".into() } else { (now.saturating_sub(cat.born) / 60_000).to_string() };
        let since = if cat.state == State::Work { String::new() } else { format!("for {}m", cat.mins) };
        let line = format!("{:>2} {seat} {tool:<11} {:<4} {:<6} {since:<8} began {age:>5}m ago  {small:<5}", n + 1, format!("{:?}", cat.state), cat.doing);
        if names {
            println!("{line} {:<30} {}", cat.title, cat.detail);
        } else {
            println!("{}", line.trim_end());
        }
    }
    println!("{} would get a cat, {} have a seat (*) | need your answer: {} | unopened reports too old for a cat: {}", all.cats.len(), seated.len(), all.asking, all.unread);
}
