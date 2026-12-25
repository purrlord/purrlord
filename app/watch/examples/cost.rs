//! How long a scan takes for each coding agent: the first, one with nothing new, and the longest of thirty. Says
//! nothing of what the sessions are called or are on.
//!
//!     cargo run --release -p purrlord-watch --example cost

use purrlord_watch::{Tool, Watcher};
use std::time::Instant;

fn main() {
    for tool in Tool::ALL {
        let mut watcher = Watcher::new();
        Tool::ALL.into_iter().for_each(|each| watcher.watch(each, each == tool));
        let mut spent = Vec::new();
        let mut cats = 0;
        for _ in 0..30 {
            let began = Instant::now();
            cats = watcher.everyone().cats.len();
            spent.push(began.elapsed().as_secs_f64() * 1000.0);
        }
        let first = spent[0];
        let longest = spent[1..].iter().copied().fold(0.0, f64::max);
        spent.sort_by(f64::total_cmp);
        println!("{:<12} {:<9} {cats:>2} cats | first {first:>7.2} ms | usual {:>6.3} ms | longest after {longest:>6.2} ms", tool.said(), if tool.found() { "found" } else { "not found" }, spent[15]);
    }
}
