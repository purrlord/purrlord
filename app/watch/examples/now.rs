//! Prints what a scan sees right now, before and after the cut to the seats there are.
//!
//!     cargo run -p purrlord-watch --example now

use purrlord_watch::{crowd, Watcher, MOST};

fn main() {
    let all = Watcher::new().everyone();
    let seated = crowd(all.cats.clone(), MOST);
    for cat in &all.cats {
        let seat = if seated.contains(cat) { "*" } else { " " };
        let small = if cat.child { "small" } else { "" };
        println!("{seat} {:<5} {:<7} {:>4}m  {small:<5} {:<30} {}", format!("{:?}", cat.state), cat.doing, cat.mins, cat.title, cat.detail);
    }
    println!("{} would get a cat, {} have a seat (*) | need your answer: {} | unopened reports too old for a cat: {}", all.cats.len(), seated.len(), all.asking, all.unread);
}
