//! Brings the window a session runs in to the front: the session itself in the Claude desktop app, or the terminal
//! tab it was started in.
//!
//! A session of the desktop app has a link of its own, which the app opens. For one in a terminal, `ps` says which
//! terminal device it is on and which app it runs under. Terminal and iTerm say which of their tabs has that device,
//! and are asked to show it; macOS asks once whether Purrlord may talk to them. Any other terminal is brought to
//! the front as it is. Inside tmux, the pane is chosen first and then the terminal that tmux is shown in.
//!
//! The other coding agents do not write down which process a session runs in. For Codex it is the one that holds the
//! session's lock, and when that is the Codex app, the app is given the session's link. For OpenCode and Gemini CLI it
//! is the one that was started in the session's folder.

/// How it went, for the page and the log.
pub type Outcome = Result<&'static str, String>;

/// The link that opens a session in the Claude desktop app. `None` unless it is plainly the app's name for one.
fn link(host: &str) -> Option<String> {
    let plain = host.starts_with("local_") && host.len() < 80 && host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    plain.then(|| format!("claude://claude.ai/epitaxy/{host}"))
}

/// Shows the session with this process, which the desktop app calls `host` if it runs there. For a session of another
/// coding agent `host` is that agent's name and what finds the session: see `Cat::host`.
pub fn go(pid: u32, host: &str) -> Outcome {
    if let Some((agent @ ("codex" | "opencode" | "gemini"), at)) = host.split_once(':') {
        return other(agent, at, pid);
    }
    match link(host) {
        Some(link) => open(&link).map(|()| "app"),
        None if pid == 0 => Err("no process".into()),
        None => terminal(pid),
    }
}

#[cfg(target_os = "macos")]
fn open(link: &str) -> Result<(), String> {
    run("/usr/bin/open", &["-b", "com.anthropic.claudefordesktop", link]).map(drop)
}

#[cfg(windows)]
fn open(link: &str) -> Result<(), String> {
    run("rundll32", &["url.dll,FileProtocolHandler", link]).map(drop)
}

#[cfg(not(any(target_os = "macos", windows)))]
fn open(link: &str) -> Result<(), String> {
    run("xdg-open", &[link]).map(drop)
}

/// Runs a program to its end and gives what it printed.
fn run(program: &str, args: &[&str]) -> Result<String, String> {
    let mut command = std::process::Command::new(program);
    if !program.ends_with("open") {
        // An app that the Finder started has no language set, and then `ps` and `lsof` print every letter of a folder
        // that is not ASCII as a code. What `open` starts would inherit it, so that is left alone.
        command.env("LC_ALL", "en_US.UTF-8");
    }
    let done = command.args(args).output().map_err(|error| format!("{program}: {error}"))?;
    if done.status.success() {
        Ok(String::from_utf8_lossy(&done.stdout).trim().to_string())
    } else {
        Err(format!("{program}: {}", String::from_utf8_lossy(&done.stderr).trim()))
    }
}

#[cfg(not(target_os = "macos"))]
fn terminal(_pid: u32) -> Outcome {
    Err("only sessions of the desktop app can be opened here so far".into())
}

#[cfg(target_os = "macos")]
fn terminal(pid: u32) -> Outcome {
    let mut found = trace(&run("/bin/ps", &["-axo", "pid=,ppid=,tty=,comm="])?, pid);
    if found.tmux {
        let client = pane(found.tty.as_deref().ok_or("no terminal device")?)?;
        found = trace(&run("/bin/ps", &["-axo", "pid=,ppid=,tty=,comm="])?, client);
    }
    let app = found.app.ok_or("no app that it runs under")?;
    let shown = match (&*app, found.tty.as_deref()) {
        (path, Some(tty)) if path.ends_with("/Terminal.app") => tab(TERMINAL, tty),
        (path, Some(tty)) if path.ends_with("/iTerm.app") => tab(ITERM, tty),
        _ => Err("this terminal does not say which tab is which".into()),
    };
    match shown {
        Ok(()) => Ok("tab"),
        // Not found, not allowed, or a terminal that cannot be asked: its window at least.
        Err(why) => run("/usr/bin/open", &["-a", &app]).map(|_| "window").map_err(|error| format!("{why}; {error}")),
    }
}

#[cfg(not(target_os = "macos"))]
fn other(_agent: &str, _at: &str, _pid: u32) -> Outcome {
    Err("only sessions of the Claude desktop app can be opened here so far".into())
}

/// Shows a session of another coding agent: for Codex `at` is the session's lock, for the others its folder.
#[cfg(target_os = "macos")]
fn other(agent: &str, at: &str, pid: u32) -> Outcome {
    let pid = if agent == "codex" {
        let holders = run("/usr/sbin/lsof", &["-t", at])?;
        // This app may be asking about the lock at the same moment.
        holders.lines().filter_map(|line| line.trim().parse().ok()).find(|pid| *pid != std::process::id()).ok_or("nobody has that session open")?
    } else {
        let started = clients(&run("/bin/ps", &["-axo", "pid=,tty=,args="])?, agent);
        let list = started.iter().map(u32::to_string).collect::<Vec<_>>().join(",");
        let folders = if started.is_empty() { String::new() } else { run("/usr/sbin/lsof", &["-a", "-d", "cwd", "-p", &list, "-Fpn"]).unwrap_or_default() };
        let folder = std::fs::canonicalize(at).unwrap_or_else(|_| at.into());
        inside(&folders, &folder.to_string_lossy()).or(if started.len() == 1 { Some(started[0]) } else { None }).unwrap_or(pid)
    };
    if pid == 0 {
        return Err("no process".into());
    }
    let ps = run("/bin/ps", &["-axo", "pid=,ppid=,tty=,comm="])?;
    let app = trace(&ps, pid).app.or_else(|| itself(&ps, pid));
    match (app, thread(at)) {
        // The app was called Codex before it became a part of ChatGPT.
        (Some(app), Some(link)) if agent == "codex" && ["/ChatGPT.app", "/Codex.app"].iter().any(|end| app.ends_with(end)) => run("/usr/bin/open", &["-a", &app, &link]).map(|_| "app"),
        (Some(app), _) => terminal(pid).or_else(|_| run("/usr/bin/open", &["-a", &app]).map(|_| "window")),
        (None, _) => terminal(pid),
    }
}

/// The link that opens a session in the Codex app, by the session's lock. `None` unless that is plainly named after one.
#[cfg(any(target_os = "macos", test))]
fn thread(lock: &str) -> Option<String> {
    let id = lock.rsplit('/').next()?.strip_suffix(".lock")?;
    (id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')).then(|| format!("codex://threads/{id}"))
}

/// The processes that are this program and have a terminal, in what `ps` printed with their arguments. A program that
/// is a script is the first argument of what runs it.
#[cfg(any(target_os = "macos", test))]
fn clients(ps: &str, program: &str) -> Vec<u32> {
    ps.lines()
        .filter_map(|line| {
            let mut words = line.split_whitespace();
            let (pid, tty) = (words.next()?.parse().ok()?, words.next()?);
            let is = |word: &str| word.rsplit('/').next().unwrap_or(word).trim_start_matches('.').trim_end_matches(".js") == program;
            let first = words.next()?;
            let runs = is(first) || ["node", "bun"].contains(&first.rsplit('/').next()?) && words.find(|word| !word.starts_with('-')).is_some_and(is);
            (runs && tty.starts_with("ttys")).then_some(pid)
        })
        .collect()
}

/// The process that was started in this folder, in what `lsof` printed: `p` and its number, then `n` and its folder.
#[cfg(any(target_os = "macos", test))]
fn inside(lsof: &str, folder: &str) -> Option<u32> {
    let mut pid = None;
    for line in lsof.lines() {
        if let Some(number) = line.strip_prefix('p') {
            pid = number.parse().ok();
        } else if line.strip_prefix('n') == Some(folder) {
            return pid;
        }
    }
    None
}

/// The app that a process itself is, for one that runs under no other.
#[cfg(any(target_os = "macos", test))]
fn itself(ps: &str, pid: u32) -> Option<String> {
    let line = ps.lines().find(|line| line.split_whitespace().next() == Some(&pid.to_string()))?;
    let comm = &line[line.find(" /")? + 1..];
    comm.find(".app/Contents/").map(|end| comm[..end + 4].to_string())
}

/// What a session in a terminal runs in.
#[cfg(any(target_os = "macos", test))]
#[derive(Debug, Default, PartialEq, Eq)]
struct Found {
    /// The terminal device, such as `ttys003`.
    tty: Option<String>,
    /// The folder of the app it runs under, such as `/Applications/iTerm.app`.
    app: Option<String>,
    /// It runs inside tmux, whose server runs under no app.
    tmux: bool,
}

/// Goes from a process up through the ones that started it, in what `ps` printed.
#[cfg(any(target_os = "macos", test))]
fn trace(ps: &str, pid: u32) -> Found {
    let table: std::collections::HashMap<u32, (u32, &str, &str)> = ps
        .lines()
        .filter_map(|line| {
            let (pid, rest) = line.trim_start().split_once(char::is_whitespace)?;
            let (parent, rest) = rest.trim_start().split_once(char::is_whitespace)?;
            let (tty, comm) = rest.trim_start().split_once(char::is_whitespace)?;
            Some((pid.parse().ok()?, (parent.parse().ok()?, tty, comm.trim())))
        })
        .collect();
    let mut found = Found::default();
    let mut at = pid;
    for _ in 0..32 {
        let Some(&(parent, tty, comm)) = table.get(&at) else { break };
        if found.tty.is_none() && tty.strip_prefix("ttys").is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())) {
            found.tty = Some(tty.to_string());
        }
        let name = comm.rsplit('/').next().unwrap_or(comm);
        if name == "tmux" || name.starts_with("tmux:") {
            found.tmux = true;
            break;
        }
        if name.starts_with("iTermServer") {
            found.app = Some("/Applications/iTerm.app".into()); // it keeps iTerm's shells alive and lies outside the app
            break;
        }
        // Claude Code is itself an app inside a folder of its own; the terminal is the outermost one.
        if at != pid {
            if let Some(end) = comm.find(".app/Contents/") {
                found.app = Some(comm[..end + 4].to_string());
            }
        }
        if parent <= 1 {
            break;
        }
        at = parent;
    }
    found
}

/// Makes the tmux pane on this terminal device the current one, and gives the process that shows its session.
#[cfg(target_os = "macos")]
fn pane(tty: &str) -> Result<u32, String> {
    let tmux = ["/opt/homebrew/bin/tmux", "/usr/local/bin/tmux", "/opt/local/bin/tmux", "/usr/bin/tmux"].into_iter().find(|path| std::path::Path::new(path).exists()).ok_or("tmux not found")?;
    let panes = run(tmux, &["list-panes", "-a", "-F", "#{pane_tty} #{pane_id} #{window_id} #{session_id}"])?;
    let device = format!("/dev/{tty}");
    let mut at = panes.lines().map(|line| line.split(' ')).find(|line| line.clone().next() == Some(&device)).ok_or("no such pane")?.skip(1);
    let (pane, window, session) = (at.next().unwrap_or(""), at.next().unwrap_or(""), at.next().unwrap_or(""));
    run(tmux, &["select-window", "-t", window])?;
    run(tmux, &["select-pane", "-t", pane])?;
    run(tmux, &["list-clients", "-t", session, "-F", "#{client_pid}"])?.lines().next().and_then(|pid| pid.parse().ok()).ok_or_else(|| "nothing shows that tmux session".to_string())
}

#[cfg(target_os = "macos")]
const TERMINAL: &str = r#"on run argv
  tell application id "com.apple.Terminal"
    repeat with w in windows
      try
        repeat with t in tabs of w
          if tty of t is (item 1 of argv) then
            set selected of t to true
            set miniaturized of w to false
            set index of w to 1
            activate
            return "found"
          end if
        end repeat
      end try
    end repeat
  end tell
  return "none"
end run"#;

#[cfg(target_os = "macos")]
const ITERM: &str = r#"on run argv
  tell application id "com.googlecode.iterm2"
    repeat with w in windows
      repeat with t in tabs of w
        repeat with s in sessions of t
          if tty of s is (item 1 of argv) then
            select w
            tell t to select
            tell s to select
            activate
            return "found"
          end if
        end repeat
      end repeat
    end repeat
  end tell
  return "none"
end run"#;

#[cfg(target_os = "macos")]
fn tab(script: &str, tty: &str) -> Result<(), String> {
    match run("/usr/bin/osascript", &["-e", script, &format!("/dev/{tty}")])?.as_str() {
        "found" => Ok(()),
        _ => Err("no such tab".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PS: &str = "    1     0 ??       /sbin/launchd
  400     1 ??       /System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal
  410   400 ttys003  login
  411   410 ttys003  -zsh
  412   411 ttys003  claude
  500     1 ??       /Users/me/Library/Application Support/iTerm2/iTermServer-3.6.2
  510   500 ttys004  /usr/bin/login
  511   510 ttys004  -zsh
  512   511 ttys004  /Users/me/.local/share/claude/claude.app/Contents/MacOS/claude
  600     1 ??       tmux
  611   600 ttys009  -zsh
  612   611 ttys009  claude
  700     1 ??       /Applications/Cursor.app/Contents/MacOS/Cursor
  701   700 ??       /Applications/Cursor.app/Contents/Frameworks/Cursor Helper.app/Contents/MacOS/Cursor Helper
  711   701 ttys012  /bin/zsh
  712   711 ttys012  claude
";

    #[test]
    fn a_session_in_a_terminal_is_traced_to_its_tab() {
        let found = |tty: &str, app: Option<&str>, tmux| Found { tty: Some(tty.into()), app: app.map(Into::into), tmux };
        assert_eq!(trace(PS, 412), found("ttys003", Some("/System/Applications/Utilities/Terminal.app"), false));
        assert_eq!(trace(PS, 512), found("ttys004", Some("/Applications/iTerm.app"), false));
        assert_eq!(trace(PS, 612), found("ttys009", None, true));
        assert_eq!(trace(PS, 712), found("ttys012", Some("/Applications/Cursor.app"), false));
        assert_eq!(trace(PS, 99), Found::default());
    }

    /// By hand, with a real process: PURRLORD_GO=<pid> cargo test -p purrlord -- --ignored --nocapture
    #[test]
    #[ignore]
    fn a_real_one() {
        let pid = std::env::var("PURRLORD_GO").unwrap().parse().unwrap();
        println!("{:?}", go(pid, ""));
    }

    #[test]
    fn a_session_of_another_agent_is_traced_to_its_process() {
        let ps = "  412 ttys003  claude
  900 ttys005  opencode
  901 ??       /Users/me/.opencode/bin/opencode serve
  902 ttys006  /opt/homebrew/lib/node_modules/opencode-ai/bin/.opencode --continue
  903 ttys007  node --no-warnings=DEP0040 /opt/homebrew/bin/gemini
  904 ttys008  vim opencode
  905 ttys008  node server.js gemini
";
        assert_eq!(clients(ps, "opencode"), [900, 902]);
        assert_eq!(clients(ps, "gemini"), [903]);
        let folders = "p900\nfcwd\nn/Users/me/one\np902\nfcwd\nn/Users/me/one two\n";
        assert_eq!(inside(folders, "/Users/me/one two"), Some(902));
        assert_eq!(inside(folders, "/Users/me"), None);
        let ps = format!("{PS}  800     1 ??       /Applications/Open Code.app/Contents/MacOS/Open Code\n");
        assert_eq!(itself(&ps, 800).as_deref(), Some("/Applications/Open Code.app"));
        assert_eq!(itself(&ps, 412), None);
    }

    #[test]
    fn only_the_apps_own_names_become_links() {
        assert_eq!(thread("/Users/me/.codex/thread-writer-locks/019b1f2a-0000-7000-8000-00000000000a.lock").as_deref(), Some("codex://threads/019b1f2a-0000-7000-8000-00000000000a"));
        for odd in ["", ".lock", "/a/019b1f2a.lock", "/a/019b1f2a-0000-7000-8000-0000000000?a.lock", "/Users/me/project"] {
            assert_eq!(thread(odd), None, "{odd}");
        }
        assert_eq!(link("local_1f-2a").as_deref(), Some("claude://claude.ai/epitaxy/local_1f-2a"));
        for odd in ["", "cloud_1", "local_a/../b", "local_a?x=1", "local_a b"] {
            assert_eq!(link(odd), None, "{odd}");
        }
    }
}
