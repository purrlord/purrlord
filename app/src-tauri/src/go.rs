//! Brings the window a session runs in to the front: the session itself in the Claude desktop app, or the terminal
//! tab it was started in.
//!
//! A session of the desktop app has a link of its own, which the app opens. For one in a terminal, `ps` says which
//! terminal device it is on and which app it runs under. Terminal and iTerm say which of their tabs has that device,
//! and are asked to show it; macOS asks once whether Purrlord may talk to them. Any other terminal is brought to
//! the front as it is. Inside tmux, the pane is chosen first and then the terminal that tmux is shown in.
//!
//! The other coding agents do not write down which process a session runs in. For Codex it is the one that holds the
//! session's lock, and when that is the Codex app, the app is given the session's link. The terminals of Codex may share
//! one server in the background, which then holds the locks of all their sessions and has no window. For such a session,
//! and for OpenCode and Gemini CLI, it is the one that was started in the session's folder. One that was started in another
//! folder shows another session and is left alone, and of several in the same folder nobody knows which it is: then only
//! what they all run in comes to the front.
//!
//! Windows has no terminal devices. There the console a session is in says which window shows it and what its tab is
//! called; a session that is in no such window, as in an editor, has the window of the nearest program above it that
//! has one. A session in WSL is in a system of its own, whose processes Windows does not know. It is looked for in the
//! windows of the programs that led there. Windows lets a program put a window in front only right after it was clicked
//! itself, and otherwise makes the window's button in the taskbar blink.

/// How it went, for the page and the log.
pub type Outcome = Result<&'static str, String>;

/// What a click says of a session that runs where nothing can be shown: behind no terminal, or in a tmux that no terminal
/// has open.
const UNSEEN: &str = "it has no window";

/// Whether it went wrong because there is no window at all, and not because one was not found.
pub fn unseen(why: &str) -> bool {
    why.starts_with(UNSEEN)
}

/// The link that opens a session in the Claude desktop app. `None` unless it is plainly the app's name for one.
fn link(host: &str) -> Option<String> {
    let plain = host.starts_with("local_") && host.len() < 80 && host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    plain.then(|| format!("claude://claude.ai/epitaxy/{host}"))
}

/// Shows the session with this process, which the desktop app calls `host` if it runs there. For a session of another
/// coding agent `host` is that agent's name and what finds the session: see `Cat::host`.
pub fn go(pid: u32, host: &str) -> Outcome {
    #[cfg(windows)]
    if let Some(at) = host.strip_prefix("wsl:") {
        let (session, folder) = place(at);
        let (system, title) = session.split_once(' ').unwrap_or((session, ""));
        return linux(system, title, folder);
    }
    if let Some((agent @ ("codex" | "opencode" | "gemini"), at)) = host.split_once(':') {
        let (at, folder) = place(at);
        let shown = other(agent, at, folder, pid);
        // Codex can run where there is no window, as behind the server its terminals share. Its desktop app shows such a
        // session too.
        #[cfg(any(target_os = "macos", windows))]
        if agent == "codex" && shown.is_err() {
            if let Some(link) = thread(at) {
                return shown.or_else(|why| desktop(&link).map_err(|error| format!("{why}; {error}")));
            }
        }
        return shown;
    }
    match link(host) {
        Some(link) => app(&link, pid),
        None if pid == 0 => Err("no process".into()),
        None => terminal(pid, host.strip_prefix("claude:").unwrap_or("")),
    }
}

/// What finds a session of another coding agent, and its folder. For Codex these are the session's lock and, on a line
/// of its own, the folder; for the others the folder is what finds it.
fn place(at: &str) -> (&str, &str) {
    at.split_once('\n').unwrap_or((at, at))
}

/// Gives the link of a session to the app that runs it.
#[cfg(not(windows))]
fn app(link: &str, _pid: u32) -> Outcome {
    open(link).map(|()| "app")
}

/// The app takes a moment over the link, and does not come to the front by itself every time, so its window is asked
/// for as well.
#[cfg(windows)]
fn app(link: &str, pid: u32) -> Outcome {
    let opened = here::open(link);
    let shown = terminal(pid, "");
    match opened {
        Ok(()) => Ok("app"),
        Err(why) => shown.map_err(|error| format!("{why}; {error}")),
    }
}

/// Opens a page in the browser.
#[cfg(windows)]
pub fn browse(link: &str) -> Result<(), String> {
    here::open(link)
}

#[cfg(target_os = "macos")]
fn open(link: &str) -> Result<(), String> {
    run("/usr/bin/open", &["-b", "com.anthropic.claudefordesktop", link]).map(drop)
}

#[cfg(not(any(target_os = "macos", windows)))]
fn open(link: &str) -> Result<(), String> {
    run("xdg-open", &[link]).map(drop)
}

/// Runs a program to its end and gives what it printed.
#[cfg(not(windows))]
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

#[cfg(not(any(target_os = "macos", windows)))]
fn terminal(_pid: u32, _folder: &str) -> Outcome {
    Err("only sessions of the desktop app can be opened here so far".into())
}

/// Shows the window that a process is in, and its tab where the window says which one that is. Of an editor with
/// several windows it is the one that has `folder` open.
#[cfg(windows)]
fn terminal(pid: u32, folder: &str) -> Outcome {
    let (window, title) = here::find(pid, folder)?;
    here::raise(window)?;
    Ok(if title.is_some_and(|title| here::tab(window, &title)) { "tab" } else { "window" })
}

/// Shows the window of a session in this system of WSL.
#[cfg(windows)]
fn linux(system: &str, title: &str, folder: &str) -> Outcome {
    let mut found = Vec::new();
    for pid in here::doors(system) {
        found.extend(here::find(pid, folder).ok().filter(|at| !found.contains(at)));
    }
    let windows: Vec<_> = found.iter().map(|(window, title)| (*window as usize, title.as_deref())).collect();
    let (window, tab) = &found[only(&windows, title).ok_or("no window that is surely the one")?];
    here::raise(*window)?;
    Ok(if tab.as_ref().is_some_and(|tab| here::tab(*window, tab)) { "tab" } else { "window" })
}

/// Which of the windows that lead to its system a session is in, each with the title that its console has: the one with the title
/// of the session, or else the only one there is.
#[cfg(any(windows, test))]
fn only(windows: &[(usize, Option<&str>)], title: &str) -> Option<usize> {
    let short = title.trim_end_matches('…'); // a long one was cut off
    // A console may have a sign and a space in front. What a session is called has none: a "#" there belongs to its name.
    let bare = |console: &str| console.trim().split_once(char::is_whitespace).filter(|(sign, _)| !sign.contains(char::is_alphanumeric)).map_or(String::new(), |(_, rest)| rest.trim_start().to_string());
    let is = |name: &str| name == title.trim() || short != title && name.starts_with(short);
    let named = |console: &str| title.contains(char::is_alphanumeric) && (is(console.trim()) || is(&bare(console)));
    let found: Vec<usize> = (0..windows.len()).filter(|at| windows[*at].1.is_some_and(named)).collect();
    match found[..] {
        [one] => Some(one),
        [] if windows.len() == 1 => Some(0),
        _ => None,
    }
}

#[cfg(target_os = "macos")]
fn terminal(pid: u32, _folder: &str) -> Outcome {
    let mut found = trace(&run("/bin/ps", &["-axo", "pid=,ppid=,tty=,comm="])?, pid);
    if found == Found::default() {
        return Err(format!("{UNSEEN}: it runs in no terminal"));
    }
    if let Some(server) = found.tmux {
        let client = pane(server, found.tty.as_deref().ok_or("no terminal device")?)?;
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

#[cfg(not(any(target_os = "macos", windows)))]
fn other(_agent: &str, _at: &str, _folder: &str, _pid: u32) -> Outcome {
    Err("only sessions of the Claude desktop app can be opened here so far".into())
}

/// Shows a session of another coding agent: see `place`.
#[cfg(windows)]
fn other(agent: &str, at: &str, folder: &str, pid: u32) -> Outcome {
    let with = purrlord_watch::openers(at.as_ref());
    if agent == "codex" {
        let pid = *with.first().ok_or("nobody has that session open")?;
        return match thread(at) {
            Some(link) if in_app(pid) => app(&link, pid),
            _ => terminal(pid, folder),
        };
    }
    // Nobody was started in a folder that is gone. A desktop app shows sessions of any folder; it is in no console.
    let told = std::path::Path::new(at).is_absolute();
    let is = |its: &[(u32, u32)]| if last(its).any(|pid| with.contains(&pid)) { Some(true) } else { (told && here::consoled(its[0].0)).then_some(false) };
    let clients = here::clients(agent);
    let seen = |pids: Vec<u32>| pids.into_iter().filter_map(|pid| here::find(pid, at).ok()).collect::<Vec<_>>();
    // One may be a server, which has no window.
    let mut places = seen(fits(&clients.iter().map(|its| (its[0].0, is(its))).collect::<Vec<_>>()));
    if places.is_empty() {
        places = seen(spare(&clients, pid).into_iter().collect());
    }
    let window = common(places.iter().map(|(window, _)| *window)).ok_or(if places.is_empty() { NOT_SHOWN } else { SEVERAL })?;
    here::raise(window)?;
    // Two of them are in two tabs, and the title of one may be on the other by now.
    let title = places[0].1.as_deref().filter(|_| places.len() == 1);
    Ok(if title.is_some_and(|title| here::tab(window, title)) { "tab" } else { "window" })
}

/// Why nothing is shown when there would only be a guess.
#[cfg(any(target_os = "macos", windows, test))]
const NOT_SHOWN: &str = "no terminal shows that session";
#[cfg(any(target_os = "macos", windows, test))]
const SEVERAL: &str = "several terminals may show that session";

/// Which processes of a coding agent may show a session. Each comes with whether it was started in the session's folder,
/// if that is known. One that was started elsewhere shows something else, and one of which nobody knows is taken for it
/// if it is the only one.
#[cfg(any(target_os = "macos", windows, test))]
fn fits(started: &[(u32, Option<bool>)]) -> Vec<u32> {
    let those = |inside: Option<bool>| started.iter().filter(|(_, is)| *is == inside).map(|(pid, _)| *pid).collect::<Vec<_>>();
    let inside = those(Some(true));
    if inside.is_empty() { Some(those(None)).filter(|unknown| unknown.len() == 1).unwrap_or_default() } else { inside }
}

/// The processes that belong together, each with its parent, without those that only started another one of them. Gemini
/// CLI starts itself once more, and only the second goes to the folder of a new worktree.
#[cfg(any(target_os = "macos", windows, test))]
fn last(its: &[(u32, u32)]) -> impl Iterator<Item = u32> + '_ {
    its.iter().map(|(pid, _)| *pid).filter(|pid| !its.iter().any(|(_, parent)| parent == pid))
}

/// The process that has the session's records open, if that is not one of those: a desktop app may go by another name.
#[cfg(any(target_os = "macos", windows, test))]
fn spare(clients: &[Vec<(u32, u32)>], pid: u32) -> Option<u32> {
    (pid != 0 && !clients.iter().flatten().any(|(one, _)| *one == pid)).then_some(pid)
}

/// The window or the app that all of them are in, if it is the same one.
#[cfg(any(target_os = "macos", windows, test))]
fn common<W: PartialEq>(mut places: impl Iterator<Item = W>) -> Option<W> {
    let first = places.next()?;
    places.all(|other| other == first).then_some(first)
}

/// The processes in a terminal that may show a session of this coding agent: see `fits`. `pid` is one that has the
/// session's records open, or 0. For Codex, one of which the folder is not known may well show another session, and there
/// is its app to turn to.
#[cfg(target_os = "macos")]
fn client(agent: &str, folder: &str, pid: u32) -> Result<Vec<u32>, String> {
    let clients = clients(&run("/bin/ps", &["-axo", "pid=,ppid=,tty=,args="])?, agent);
    if clients.is_empty() && agent == "codex" {
        return Err(format!("{UNSEEN}: no terminal runs Codex"));
    }
    let list = clients.iter().flatten().map(|(pid, _)| pid.to_string()).collect::<Vec<_>>().join(",");
    let folders = if clients.is_empty() { String::new() } else { run("/usr/sbin/lsof", &["-a", "-d", "cwd", "-p", &list, "-Fpn"]).unwrap_or_default() };
    let real = std::fs::canonicalize(folder).unwrap_or_else(|_| folder.into());
    let started: Vec<(u32, Option<bool>)> = clients.iter().map(|its| (its[0].0, last(its).map(|pid| inside(&folders, pid, &real.to_string_lossy())).max().flatten())).collect();
    let mut may = fits(&started);
    if agent == "codex" {
        may.retain(|pid| started.contains(&(*pid, Some(true))));
    } else if may.is_empty() {
        may.extend(spare(&clients, pid));
    }
    Ok(may)
}

/// Shows a session of another coding agent: see `place`.
#[cfg(target_os = "macos")]
fn other(agent: &str, at: &str, folder: &str, pid: u32) -> Outcome {
    let processes = || run("/bin/ps", &["-axo", "pid=,ppid=,tty=,comm="]);
    let mut ps = String::new();
    let may = if agent == "codex" {
        let holders = run("/usr/sbin/lsof", &["-t", at])?;
        // This app may be asking about the lock at the same moment.
        let holder = holders.lines().filter_map(|line| line.trim().parse().ok()).find(|pid| *pid != std::process::id()).ok_or("nobody has that session open")?;
        ps = processes()?;
        if shared(&ps, holder) { client(agent, folder, 0)? } else { vec![holder] }
    } else {
        client(agent, folder, pid)?
    };
    if ps.is_empty() {
        ps = processes()?;
    }
    let pid = match may[..] {
        [] => return Err(NOT_SHOWN.into()),
        [pid] => pid,
        _ => {
            // Not the first of them: their app as it is, if it is the same one.
            let app = common(may.iter().map(|pid| trace(&ps, *pid).app)).flatten().ok_or(SEVERAL)?;
            return run("/usr/bin/open", &["-a", &app]).map(|_| "window");
        }
    };
    let app = trace(&ps, pid).app.or_else(|| itself(&ps, pid));
    match (app, thread(at)) {
        // The app was called Codex before it became a part of ChatGPT.
        (Some(app), Some(link)) if agent == "codex" && ["/ChatGPT.app", "/Codex.app"].iter().any(|end| app.ends_with(end)) => run("/usr/bin/open", &["-a", &app, &link]).map(|_| "app"),
        (Some(app), _) => terminal(pid, at).or_else(|_| run("/usr/bin/open", &["-a", &app]).map(|_| "window")),
        (None, _) => terminal(pid, at),
    }
}

/// Whether a process runs in the desktop app of Codex. That was called Codex before it became a part of ChatGPT; the
/// terminal program is codex.exe.
#[cfg(windows)]
fn in_app(pid: u32) -> bool {
    here::above(pid).iter().any(|(_, name)| ["ChatGPT.exe", "Codex.exe"].contains(&name.as_str()))
}

/// Gives the link of a session to the desktop app of Codex, if that is open.
#[cfg(windows)]
fn desktop(link: &str) -> Outcome {
    let inside = here::clients("codex").into_iter().flatten().map(|(pid, _)| pid).find(|pid| in_app(*pid)).ok_or("the Codex app is not open")?;
    app(link, inside)
}

#[cfg(target_os = "macos")]
fn desktop(link: &str) -> Outcome {
    let ps = run("/bin/ps", &["-axo", "comm="])?;
    run("/usr/bin/open", &["-a", codex(&ps).ok_or("the Codex app is not open")?, link]).map(|_| "app")
}

/// The desktop app of Codex among the programs that run. It is known by the `codex` inside it: an older ChatGPT has none
/// and takes no such links.
#[cfg(any(target_os = "macos", test))]
fn codex(ps: &str) -> Option<&str> {
    let inside = ps.lines().map(str::trim).filter(|comm| comm.ends_with("/codex"));
    inside.filter_map(|comm| comm.find(".app/Contents/").map(|end| &comm[..end + 4])).find(|app| ["/ChatGPT.app", "/Codex.app"].iter().any(|end| app.ends_with(end)))
}

/// The link that opens a session in the Codex app, by the session's lock. `None` unless that is plainly named after one.
#[cfg(any(target_os = "macos", windows, test))]
fn thread(lock: &str) -> Option<String> {
    let id = lock.rsplit(['/', '\\']).next()?.strip_suffix(".lock")?;
    (id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')).then(|| format!("codex://threads/{id}"))
}

/// The processes that are this program and have a terminal, each with its parent, in what `ps` printed with their
/// arguments. A program that is a script is the first argument of what runs it. OpenCode calls its program
/// `opencode.exe` on a Mac too. Those on one terminal device come together.
#[cfg(any(target_os = "macos", test))]
fn clients(ps: &str, program: &str) -> Vec<Vec<(u32, u32)>> {
    let mut devices: std::collections::BTreeMap<&str, Vec<(u32, u32)>> = Default::default();
    let its = ps
        .lines()
        .filter_map(|line| {
            let mut words = line.split_whitespace();
            let (pid, parent, tty) = (words.next()?.parse().ok()?, words.next()?.parse().ok()?, words.next()?);
            let is = |word: &str| word.rsplit('/').next().unwrap_or(word).trim_start_matches('.').trim_end_matches(".js").trim_end_matches(".exe") == program;
            let first = words.next()?;
            let runs = is(first) || ["node", "bun"].contains(&first.rsplit('/').next()?) && words.find(|word| !word.starts_with('-')).is_some_and(is);
            (runs && tty.starts_with("ttys")).then_some((tty, (pid, parent)))
        });
    its.for_each(|(tty, its)| devices.entry(tty).or_default().push(its));
    devices.into_values().collect()
}

/// Whether a process was started in this folder, in what `lsof` printed: `p` and its number, then `n` and its folder.
/// `None` if that does not say, or if the folder is not one: Gemini CLI may have written down only what it calls a project.
#[cfg(any(target_os = "macos", test))]
fn inside(lsof: &str, pid: u32, folder: &str) -> Option<bool> {
    let mut lines = lsof.lines().skip_while(|line| line.strip_prefix('p') != Some(&pid.to_string())).skip(1).take_while(|line| !line.starts_with('p'));
    let its = lines.find_map(|line| line.strip_prefix('n')).filter(|its| its.starts_with('/'))?;
    folder.starts_with('/').then_some(its == folder)
}

/// Whether a process is the server that the terminals of Codex share: it runs in none of them and under no app. It may
/// come in a folder that looks like an app and has no window.
#[cfg(any(target_os = "macos", test))]
fn shared(ps: &str, pid: u32) -> bool {
    trace(ps, pid) == Found::default() && itself(ps, pid).is_none_or(|app| app.ends_with("/CodexCLI.app"))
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
    /// The server of tmux, for one that runs inside that. It runs under no app.
    tmux: Option<u32>,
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
        // What shows a session of tmux in a terminal is called tmux as well, and runs under the terminal like any program.
        if at != pid && (name == "tmux" || name.starts_with("tmux:")) {
            found.tmux = Some(at);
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

/// The socket a server of tmux listens on, in what `lsof` printed: `n` and its path.
#[cfg(any(target_os = "macos", test))]
fn socket(lsof: &str) -> Option<&str> {
    lsof.lines().filter_map(|line| line.strip_prefix('n')).find(|path| path.starts_with('/'))
}

/// Makes the tmux pane on this terminal device the current one, and gives the process that shows its session. There can
/// be several servers of tmux, each with a socket of its own (`tmux -L`, `tmux -S`).
#[cfg(target_os = "macos")]
fn pane(server: u32, tty: &str) -> Result<u32, String> {
    let tmux = ["/opt/homebrew/bin/tmux", "/usr/local/bin/tmux", "/opt/local/bin/tmux", "/usr/bin/tmux"].into_iter().find(|path| std::path::Path::new(path).exists()).ok_or("tmux not found")?;
    let open = run("/usr/sbin/lsof", &["-a", "-U", "-p", &server.to_string(), "-Fn"])?;
    let at = socket(&open).ok_or("tmux has no socket")?;
    let run = |args: &[&str]| run(tmux, &[&["-S", at][..], args].concat());
    let panes = run(&["list-panes", "-a", "-F", "#{pane_tty} #{pane_id} #{window_id} #{session_id}"])?;
    let device = format!("/dev/{tty}");
    let mut at = panes.lines().map(|line| line.split(' ')).find(|line| line.clone().next() == Some(&device)).ok_or("no such pane")?.skip(1);
    let (pane, window, session) = (at.next().unwrap_or(""), at.next().unwrap_or(""), at.next().unwrap_or(""));
    run(&["select-window", "-t", window])?;
    run(&["select-pane", "-t", pane])?;
    run(&["list-clients", "-t", session, "-F", "#{client_pid}"])?.lines().next().and_then(|pid| pid.parse().ok()).ok_or_else(|| format!("{UNSEEN}: no terminal has that tmux session open"))
}

/// A tab whose shell has ended may still be there. It keeps the name of its device, and a new tab may have the same one.
#[cfg(target_os = "macos")]
const TERMINAL: &str = r#"on run argv
  tell application id "com.apple.Terminal"
    repeat with w in windows
      try
        repeat with t in tabs of w
          if tty of t is (item 1 of argv) and (count of (processes of t as list)) > 0 then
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

/// A process and the ones above it, the nearest first, each with the name of its program. `all` has the parent and the
/// name of every process, and `began` says when one was started. Windows does not tell when a parent has ended, and its
/// number may be another's by now: one that was started after its child is not the parent.
#[cfg(any(windows, test))]
fn line(all: &std::collections::HashMap<u32, (u32, String)>, began: impl Fn(u32) -> Option<u64>, pid: u32) -> Vec<(u32, String)> {
    let mut line = Vec::new();
    let (mut at, mut born) = (pid, u64::MAX);
    while let (Some((parent, name)), Some(start)) = (all.get(&at), began(at)) {
        if start > born || line.len() == 32 {
            break;
        }
        line.push((at, name.clone()));
        (at, born) = (*parent, start);
    }
    line
}

/// Which of an editor's windows has a folder open, by their titles, such as "main.rs - project - Visual Studio Code".
/// The session may be further down in what the window has open. The one in front when none of them says so.
#[cfg(any(windows, test))]
fn pick(titles: &[&str], folder: &str) -> usize {
    let has = |title: &str, name: &str| {
        let title = [" – ", " — "].iter().fold(title.to_lowercase(), |title, dash| title.replace(dash, " - "));
        let found = title.split(" - ").any(|part| part.trim().strip_prefix(name).is_some_and(|rest| rest.is_empty() || rest.starts_with(" (") || rest.starts_with(" [")));
        found
    };
    let folder = folder.to_lowercase();
    folder.rsplit(['/', '\\']).filter(|name| !name.is_empty()).find_map(|name| titles.iter().position(|title| has(title, name))).unwrap_or(0)
}

/// Which of a window's tabs has this title. A tool puts a sign and a space in front of its own, which changes while it
/// works, so that is left out; what a title itself begins with, as in "#deploy", is not. Of several that are the same but
/// for the sign it is the one that has the same sign too, where the dots of one that turns are all one sign. `None` if
/// there is not exactly one.
#[cfg(any(windows, test))]
fn which(tabs: &[String], title: &str) -> Option<usize> {
    let parts = |title: &str| {
        let title = title.trim();
        let (sign, rest) = title.split_once(char::is_whitespace).filter(|(sign, _)| !sign.contains(char::is_alphanumeric)).unwrap_or(("", title));
        let turns = |c: char| ('\u{2800}'..='\u{28ff}').contains(&c);
        (if sign.contains(turns) { "\u{2800}".to_string() } else { sign.to_string() }, rest.trim_start().to_string())
    };
    let (sign, name) = parts(title);
    if !name.contains(char::is_alphanumeric) {
        return None;
    }
    let alike: Vec<(usize, String)> = tabs.iter().enumerate().map(|(at, tab)| (at, parts(tab))).filter(|(_, (_, other))| *other == name).map(|(at, (sign, _))| (at, sign)).collect();
    let mut same = alike.iter().filter(|(_, other)| alike.len() == 1 || *other == sign);
    same.next().filter(|_| same.next().is_none()).map(|(at, _)| *at)
}

/// Whether a command line on Windows is one of this program. A program that is a script is the first argument of what
/// runs it.
#[cfg(any(windows, test))]
fn runs(command: &str, program: &str) -> bool {
    let command = command.to_lowercase();
    let mut quoted = false;
    let mut words = command.split(|c: char| {
        quoted ^= c == '"';
        c.is_whitespace() && !quoted
    });
    let parts = |word: &str| word.trim_matches('"').split(['/', '\\']).map(str::to_string).collect::<Vec<_>>();
    let name = |word: &str| parts(word).pop().map(|name| [".exe", ".cmd", ".js"].iter().fold(name, |name, end| name.trim_end_matches(end).to_string())).unwrap_or_default();
    // The script may have any name in the package it is in.
    let is = |word: &str| name(word) == program || parts(word).contains(&if program == "gemini" { "gemini-cli" } else { "opencode-ai" }.to_string());
    let mut words = words.by_ref().filter(|word| !word.is_empty());
    let Some(first) = words.next() else { return false };
    is(first) || ["node", "bun"].contains(&name(first).as_str()) && words.find(|word| !word.starts_with('-')).is_some_and(is)
}

/// What Windows is asked and told about windows, consoles and processes.
#[cfg(windows)]
mod here {
    use super::{line, pick, runs, which};
    use purrlord_watch::{began, command, processes};
    use std::collections::HashMap;
    use std::mem::{size_of, zeroed};
    use std::ptr::{null, null_mut};
    use std::sync::Mutex;
    use std::time::Duration;
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::{HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::*;

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain([0]).collect()
    }

    fn read(text: &[u16]) -> String {
        String::from_utf16_lossy(text.split(|unit| *unit == 0).next().unwrap_or(text))
    }

    /// A window somebody can see, or could if it were not minimized or on another desktop.
    struct Window {
        handle: HWND,
        pid: u32,
        title: String,
    }

    /// The windows of all programs, from the one in front to the one at the back.
    fn windows() -> Vec<Window> {
        unsafe extern "system" fn each(handle: HWND, list: LPARAM) -> BOOL {
            // What belongs to another window, or has no button in the taskbar, is not what a session is in.
            if IsWindowVisible(handle) != 0 && GetWindow(handle, GW_OWNER).is_null() && GetWindowLongPtrW(handle, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW == 0 {
                // All of it, however long: an editor may be told to put the path of a file before the folder.
                let mut title = vec![0; GetWindowTextLengthW(handle) as usize + 1];
                if GetWindowTextW(handle, title.as_mut_ptr(), title.len() as i32) > 0 {
                    let mut pid = 0;
                    GetWindowThreadProcessId(handle, &mut pid);
                    (*(list as *mut Vec<Window>)).push(Window { handle, pid, title: read(&title) });
                }
            }
            1
        }
        let mut list = Vec::new();
        unsafe { EnumWindows(Some(each), &raw mut list as LPARAM) };
        list
    }

    /// A process and the ones above it.
    pub fn above(pid: u32) -> Vec<(u32, String)> {
        line(&processes(), began, pid)
    }

    /// The processes that are this coding agent, each with its parent. Those that run under one of them come after it.
    pub fn clients(program: &str) -> Vec<Vec<(u32, u32)>> {
        let all = processes();
        let is = |(pid, (_, name)): (&u32, &(u32, String))| {
            let name = name.to_lowercase();
            name == format!("{program}.exe") || ["node.exe", "bun.exe"].contains(&name.as_str()) && command(*pid).is_some_and(|command| runs(&command, program))
        };
        let found: Vec<u32> = all.iter().filter(|entry| is(*entry)).map(|(pid, _)| *pid).collect();
        let mut tops: HashMap<u32, Vec<(u32, u32)>> = HashMap::new();
        for pid in &found {
            let above = line(&all, began, *pid).into_iter().map(|(above, _)| above);
            tops.entry(above.filter(|above| found.contains(above)).last().unwrap_or(*pid)).or_default().push((*pid, all[pid].0));
        }
        tops.iter_mut().for_each(|(top, its)| its.sort_by_key(|(pid, _)| pid != top));
        tops.into_values().collect()
    }

    /// The processes that lead into this system of WSL: each has started a `wslhost.exe` with the system's number.
    pub fn doors(system: &str) -> Vec<u32> {
        let all = processes().into_iter().filter(|(_, (_, name))| name.eq_ignore_ascii_case("wslhost.exe"));
        all.filter(|(pid, _)| command(*pid).is_some_and(|line| line.to_ascii_lowercase().contains(system))).map(|(_, (parent, _))| parent).collect()
    }

    /// The window that shows the console of a process, and the title of that console. Windows Terminal makes its window
    /// the owner of the one that a console has in any case, and which nobody sees.
    fn console(pid: u32) -> Option<(HWND, String)> {
        use windows_sys::Win32::Foundation::{GetLastError, ERROR_ACCESS_DENIED};
        use windows_sys::Win32::System::Console::*;
        static ONE: Mutex<()> = Mutex::new(()); // a program is in one console at most
        let _one = ONE.lock().unwrap_or_else(|broken| broken.into_inner());
        const STREAMS: [STD_HANDLE; 3] = [STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE];
        unsafe {
            let streams = STREAMS.map(|stream| GetStdHandle(stream));
            // While this app is in that console, Ctrl+C there is meant for it too.
            SetConsoleCtrlHandler(None, 1);
            let mut joined = AttachConsole(pid) != 0;
            // Started from a terminal itself, it is in that one's console, and goes back there.
            let left = !joined && GetLastError() == ERROR_ACCESS_DENIED && FreeConsole() != 0;
            if left {
                joined = AttachConsole(pid) != 0;
            }
            let found = joined.then(|| {
                let mut title = [0; 1024];
                GetConsoleTitleW(title.as_mut_ptr(), title.len() as u32);
                (GetAncestor(GetConsoleWindow(), GA_ROOTOWNER), read(&title))
            });
            if joined {
                FreeConsole();
            }
            if left {
                AttachConsole(ATTACH_PARENT_PROCESS);
            }
            SetConsoleCtrlHandler(None, 0);
            for (stream, handle) in STREAMS.into_iter().zip(streams) {
                SetStdHandle(stream, handle);
            }
            found
        }
    }

    /// Whether a process runs in a console, seen or not.
    pub fn consoled(pid: u32) -> bool {
        console(pid).is_some()
    }

    /// The window a process is in, and the title of its console if that is what led there.
    pub fn find(pid: u32, folder: &str) -> Result<(HWND, Option<String>), String> {
        let windows = windows();
        if let Some((window, title)) = console(pid) {
            if windows.iter().any(|seen| seen.handle == window) {
                return Ok((window, Some(title)));
            }
        }
        // What was started from the desktop, the taskbar or a folder runs under the Explorer, and not in its windows.
        for (pid, _) in above(pid).into_iter().take_while(|(_, name)| !name.eq_ignore_ascii_case("explorer.exe")) {
            let own: Vec<&Window> = windows.iter().filter(|window| window.pid == pid).collect();
            if !own.is_empty() {
                let titles: Vec<&str> = own.iter().map(|window| window.title.as_str()).collect();
                return Ok((own[pick(&titles, folder)].handle, None));
            }
        }
        Err("no window that it runs in".into())
    }

    /// What a window that was found is, without its title.
    #[cfg(test)]
    pub fn describe(pid: u32, folder: &str) -> String {
        match find(pid, folder) {
            Ok((window, title)) => {
                let mut kind = [0; 256];
                unsafe { GetClassNameW(window, kind.as_mut_ptr(), kind.len() as i32) };
                format!("window {}, by its {}{}", read(&kind), if title.is_some() { "console" } else { "program" }, if unsafe { IsIconic(window) } != 0 { ", minimized" } else { "" })
            }
            Err(why) => why,
        }
    }

    /// Puts a window in front of the others, from the taskbar and from another desktop too.
    pub fn raise(window: HWND) -> Result<(), String> {
        unsafe {
            if IsIconic(window) != 0 {
                ShowWindowAsync(window, SW_RESTORE); // its program does this when it gets to it
            }
            SetForegroundWindow(GetLastActivePopup(window));
            for _ in 0..20 {
                if IsIconic(window) == 0 && GetAncestor(GetForegroundWindow(), GA_ROOTOWNER) == window {
                    return Ok(());
                }
                std::thread::sleep(Duration::from_millis(25));
            }
        }
        Err("Windows did not let that window come to the front".into())
    }

    /// Goes to the tab with this title: see `which`. Returns whether there is exactly one.
    pub fn tab(window: HWND, title: &str) -> bool {
        use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
        use windows::Win32::UI::Accessibility::*;
        let choose = || unsafe {
            let screen: IUIAutomation = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)?;
            let tabs = screen.CreatePropertyCondition(UIA_ControlTypePropertyId, &UIA_TabItemControlTypeId.0.into())?;
            let tabs = screen.ElementFromHandle(windows::Win32::Foundation::HWND(window))?.FindAll(TreeScope_Descendants, &tabs)?;
            let mut names = Vec::new();
            for at in 0..tabs.Length()? {
                names.push(tabs.GetElement(at)?.CurrentName()?.to_string());
            }
            let found = which(&names, title);
            if let Some(at) = found {
                tabs.GetElement(at as i32)?.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId)?.Select()?;
            }
            windows::core::Result::Ok(found.is_some())
        };
        with_com(|| choose().unwrap_or(false))
    }

    /// Opens a link with the program that is there for such links.
    pub fn open(link: &str) -> Result<(), String> {
        use windows_sys::Win32::System::Registry::{RegCloseKey, RegOpenKeyExW, HKEY_CLASSES_ROOT, KEY_READ};
        use windows_sys::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW};
        let scheme = link.split(':').next().unwrap_or("");
        unsafe {
            // Without one, Windows would ask the person to look for a program in its shop.
            let mut key = null_mut();
            if RegOpenKeyExW(HKEY_CLASSES_ROOT, wide(scheme).as_ptr(), 0, KEY_READ, &mut key) != 0 {
                return Err(format!("no program for {scheme} links"));
            }
            RegCloseKey(key);
            let file = wide(link);
            let mut how = SHELLEXECUTEINFOW { cbSize: size_of::<SHELLEXECUTEINFOW>() as u32, fMask: SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC, lpFile: file.as_ptr(), lpVerb: null(), nShow: SW_SHOWNORMAL, ..zeroed() };
            with_com(|| if ShellExecuteExW(&mut how) != 0 { Ok(()) } else { Err(format!("{scheme} link: {}", std::io::Error::last_os_error())) })
        }
    }

    /// Both of the above need COM to have been set up on the thread they run on.
    fn with_com<T>(work: impl FnOnce() -> T) -> T {
        use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE};
        let set = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) }.is_ok();
        let done = work();
        if set {
            unsafe { CoUninitialize() };
        }
        done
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
  620   411 ttys003  tmux
  700     1 ??       /Applications/Cursor.app/Contents/MacOS/Cursor
  701   700 ??       /Applications/Cursor.app/Contents/Frameworks/Cursor Helper.app/Contents/MacOS/Cursor Helper
  711   701 ttys012  /bin/zsh
  712   711 ttys012  claude
";

    #[test]
    fn the_desktop_app_of_codex_is_known_by_what_runs_in_it() {
        let app = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex";
        assert_eq!(codex(&format!("/sbin/launchd\n/Applications/ChatGPT.app/Contents/MacOS/ChatGPT\n{app}\ncodex\n")), Some("/Applications/ChatGPT.app"));
        assert_eq!(codex("/Users/me/Applications/Codex.app/Contents/Resources/codex"), Some("/Users/me/Applications/Codex.app"));
        for none in ["/Applications/ChatGPT.app/Contents/MacOS/ChatGPT", "codex", "/opt/homebrew/bin/codex", "/Users/me/.vscode/extensions/openai.chatgpt/bin/codex", "/Applications/Other.app/Contents/Resources/codex"] {
            assert_eq!(codex(none), None, "{none}");
        }
    }

    #[test]
    fn a_session_in_a_terminal_is_traced_to_its_tab() {
        let found = |tty: &str, app: Option<&str>, tmux| Found { tty: Some(tty.into()), app: app.map(Into::into), tmux };
        assert_eq!(trace(PS, 412), found("ttys003", Some("/System/Applications/Utilities/Terminal.app"), None));
        assert_eq!(trace(PS, 512), found("ttys004", Some("/Applications/iTerm.app"), None));
        assert_eq!(trace(PS, 612), found("ttys009", None, Some(600)));
        assert_eq!(trace(PS, 620), found("ttys003", Some("/System/Applications/Utilities/Terminal.app"), None), "it shows what is in tmux");
        assert_eq!(trace(PS, 712), found("ttys012", Some("/Applications/Cursor.app"), None));
        assert_eq!(trace(PS, 99), Found::default());
    }

    /// By hand, with a real process: PURRLORD_GO=<pid> cargo test -p purrlord -- --ignored --nocapture
    #[test]
    #[ignore]
    fn a_real_one() {
        let pid = std::env::var("PURRLORD_GO").unwrap().parse().unwrap();
        println!("{:?}", go(pid, &std::env::var("PURRLORD_HOST").unwrap_or_default()));
    }

    #[test]
    fn a_session_of_another_agent_is_traced_to_its_process() {
        let ps = "  412   411 ttys003  claude
  900   411 ttys005  opencode
  901     1 ??       /Users/me/.opencode/bin/opencode serve
  902   411 ttys006  /opt/homebrew/lib/node_modules/opencode-ai/bin/.opencode --continue
  903   411 ttys007  node --no-warnings=DEP0040 /opt/homebrew/bin/gemini
  904   411 ttys008  vim opencode
  905   411 ttys008  node server.js gemini
  906   411 ttys009  /Users/me/Library/pnpm/global/5/node_modules/opencode-ai/bin/opencode.exe
";
        assert_eq!(clients(ps, "opencode"), [[(900, 411)], [(902, 411)], [(906, 411)]]);
        assert_eq!(clients(ps, "gemini"), [[(903, 411)]]);
        let folders = "p900\nfcwd\nn/Users/me/one\np902\nfcwd\nn/Users/me/one two\n";
        assert_eq!([900, 902, 903].map(|pid| inside(folders, pid, "/Users/me/one two")), [Some(false), Some(true), None]);
        assert_eq!([900, 902, 903].map(|pid| inside(folders, pid, "one-two")), [None; 3], "that is the name of a project, and no folder");
        let ps = format!("{PS}  800     1 ??       /Applications/Open Code.app/Contents/MacOS/Open Code\n");
        assert_eq!(itself(&ps, 800).as_deref(), Some("/Applications/Open Code.app"));
        assert_eq!(itself(&ps, 412), None);
    }

    #[test]
    fn a_server_of_tmux_is_asked_by_its_own_socket() {
        assert_eq!(socket("p600\nf3\nn->0x1f2a\nf6\nn/private/tmp/tmux-501/work\nf8\nn/private/tmp/tmux-501/work\n"), Some("/private/tmp/tmux-501/work"));
        assert_eq!(socket("p600\nf3\nn->0x1f2a\n"), None);
    }

    #[test]
    fn no_window_is_told_from_one_that_was_not_found() {
        assert!(unseen(&format!("{UNSEEN}: it runs in no terminal; the Codex app is not open")));
        assert!(!unseen("no such tab") && !unseen("no terminal shows that session"));
    }

    #[test]
    fn a_server_that_terminals_share_is_not_where_a_session_is_shown() {
        let ps = format!(
            "{PS}  810     1 ??       codex
  811     1 ??       /Users/me/.codex/packages/CodexCLI.app/Contents/MacOS/codex
  820   411 ttys003  codex
  830     1 ??       /Applications/ChatGPT.app/Contents/MacOS/ChatGPT
  831   830 ??       /Applications/ChatGPT.app/Contents/Resources/CodexCLI.app/Contents/MacOS/codex
  840     1 ??       /Applications/Open Code.app/Contents/MacOS/Open Code
"
        );
        assert_eq!([810, 811, 820, 612, 831, 840].map(|pid| shared(&ps, pid)), [true, true, false, false, false, false]);
        assert_eq!(clients("  810     1 ??       codex app-server --listen unix://\n  820   411 ttys003  codex resume\n", "codex"), [[(820, 411)]]);
        assert_eq!(place("/a/x.lock\n/Users/me/one two"), ("/a/x.lock", "/Users/me/one two"));
        assert_eq!(place("/Users/me/one"), ("/Users/me/one", "/Users/me/one"));
    }

    #[test]
    fn a_process_on_windows_has_those_above_it_until_a_number_was_given_away() {
        let all: std::collections::HashMap<u32, (u32, String)> = [(10, 4, "explorer.exe"), (20, 10, "Code.exe"), (21, 20, "Code.exe"), (30, 21, "powershell.exe"), (31, 30, "claude.exe"), (40, 99, "claude.exe"), (99, 10, "notepad.exe"), (50, 50, "odd.exe")]
            .into_iter()
            .map(|(pid, parent, name)| (pid, (parent, name.to_string())))
            .collect();
        let began = |pid: u32| Some(if pid == 99 { 1_000 } else { pid as u64 });
        let names = |pid| line(&all, began, pid).into_iter().map(|(pid, _)| pid).collect::<Vec<_>>();
        assert_eq!(names(31), [31, 30, 21, 20, 10]);
        assert_eq!(names(40), [40], "its parent has ended, and Notepad was given the number later");
        assert_eq!(names(50).len(), 32, "it comes to an end");
        assert_eq!(names(7), [0u32; 0]);
        assert_eq!(line(&all, |pid| (pid != 20).then_some(1), 31).len(), 3, "one that belongs to somebody else ends it");
    }

    #[test]
    fn a_program_that_was_started_in_another_folder_shows_another_session() {
        assert_eq!(fits(&[(1, Some(false)), (2, Some(true))]), [2]);
        assert_eq!(fits(&[(1, Some(false))]), [0u32; 0], "though it is the only one");
        assert_eq!(fits(&[(1, None)]), [1], "nobody knows where it was started");
        assert_eq!(fits(&[(1, Some(false)), (2, None)]), [2]);
        assert_eq!(fits(&[(1, None), (2, None)]), [0u32; 0]);
        assert_eq!(fits(&[(1, Some(true)), (2, None), (3, Some(true))]), [1, 3]);
        // The process that has the database of OpenCode open may be any of them, or one that they started.
        let one = [vec![(1, 9), (2, 1)]];
        assert_eq!([spare(&one, 1), spare(&one, 2), spare(&one, 3), spare(&[], 0)], [None, None, Some(3), None]);
    }

    #[test]
    fn a_program_that_starts_itself_once_more_is_where_the_second_one_is() {
        let ps = "  903   411 ttys007  node /opt/homebrew/bin/gemini
  904   903 ttys007  /opt/homebrew/bin/node --max-old-space-size=8192 /opt/homebrew/bin/gemini
  905   412 ttys008  node /opt/homebrew/bin/gemini
  906   413 ttys008  node /opt/homebrew/bin/gemini -p hello
";
        let clients = clients(ps, "gemini");
        assert_eq!(clients, [[(903, 411), (904, 903)], [(905, 412), (906, 413)]]);
        assert_eq!(clients.iter().map(|its| last(its).collect::<Vec<_>>()).collect::<Vec<_>>(), [vec![904], vec![905, 906]], "what a shell started in between is another one");
    }

    #[test]
    fn of_several_in_one_folder_none_is_chosen() {
        assert_eq!(common(["Terminal", "Terminal"].iter()), Some(&"Terminal"), "what they are both in");
        assert_eq!(common(["Terminal", "iTerm"].iter()), None);
        assert_eq!(common([0u32; 0].iter()), None);
    }

    #[test]
    fn an_editor_with_several_windows_is_asked_by_folder() {
        let titles = ["README.md - other - Visual Studio Code", "\u{25cf} main.rs - My Project - Visual Studio Code", "site (Workspace) - Cursor", "house \u{2013} Main.java", "project - Visual Studio Code"];
        assert_eq!(pick(&titles, r"C:\work\my project"), 1);
        assert_eq!(pick(&titles, r"C:\work\My Project\app\src"), 1, "further down in it");
        assert_eq!(pick(&titles, r"C:\work\site\"), 2);
        assert_eq!(pick(&titles, "/work/house"), 3);
        assert_eq!(pick(&titles, r"C:\work\project"), 4, "a name that is a part of another");
        assert_eq!([pick(&titles, r"C:\work\elsewhere"), pick(&titles, ""), pick(&[], "x")], [0; 3]);
    }

    #[test]
    fn a_session_in_wsl_is_in_the_window_with_its_title() {
        let windows = [(1, Some("me@pc: ~")), (1, Some("✳ fix the login bug")), (2, None)];
        assert_eq!(only(&windows, "fix the login bug"), Some(1));
        assert_eq!(only(&windows, "fix the lo…"), Some(1), "the cat has room for the beginning only");
        assert_eq!(only(&windows, "fix the lo"), None, "that is another title");
        assert_eq!(only(&windows, "release notes"), None, "it may be any of them");
        assert_eq!(only(&windows[..1], "release notes"), Some(0), "there is only this one");
        assert_eq!(only(&[windows[1], windows[1]], "fix the login bug"), None, "two of the same name");
        assert_eq!(only(&[], "fix the login bug"), None);
        let alike = [(1, Some("✳ # deploy")), (1, Some("✳ deploy"))];
        assert_eq!([only(&alike, "# deploy"), only(&alike, "deploy")], [Some(0), Some(1)], "the sign belongs to the name of the first");
    }

    #[test]
    fn a_tab_is_known_by_its_title_while_the_sign_in_it_turns() {
        let found = |tabs: &[&str], title: &str| which(&tabs.iter().map(|tab| tab.to_string()).collect::<Vec<_>>(), title);
        assert_eq!(found(&["PowerShell", "\u{2802} Tidy the README"], "\u{2733} Tidy the README"), Some(1));
        assert_eq!(found(&["\u{2733} 고양이 집"], "고양이 집 "), Some(0));
        assert_eq!(found(&["\u{270b}  Action Required (house)"], "\u{25c7}  Ready (house)"), None);
        assert_eq!(found(&["\u{2733} Tidy up"], "\u{2733} Tidy"), None);
        assert_eq!([found(&["\u{2802}"], "\u{2733}"), found(&[""], ""), found(&[], "x")], [None; 3]);
        // A sign that belongs to the title.
        assert_eq!(found(&["#deploy", "\u{ff20}deploy"], "\u{ff20}deploy"), Some(1));
        assert_eq!(found(&["\u{2802} #deploy", "\u{2802} @deploy"], "\u{2810} @deploy"), Some(1));
        assert_eq!(found(&["#deploy"], "@deploy"), None);
        assert_eq!(found(&["# deploy", "@ deploy"], "@ deploy"), Some(1));
        // Two sessions of the same name: one works and one does not, or nobody can tell them apart.
        assert_eq!(found(&["\u{2733} Tidy", "\u{2810} Tidy"], "\u{2802} Tidy"), Some(1));
        assert_eq!(found(&["\u{2802} Tidy", "\u{2810} Tidy"], "\u{2802} Tidy"), None, "both turn, so the same dots now say nothing");
        assert_eq!(found(&["Tidy", "Tidy"], "Tidy"), None);
    }

    #[test]
    fn a_command_line_on_windows_says_which_agent_it_is() {
        let gemini = [r#""C:\Program Files\nodejs\node.exe"  --no-warnings=DEP0040 "C:\Users\a b\AppData\Roaming\npm\node_modules\@google\gemini-cli\dist\index.js" --resume"#, r"node C:\tools\gemini.js", r"C:\tools\Gemini.exe"];
        assert!(gemini.iter().all(|line| runs(line, "gemini") && !runs(line, "opencode")));
        assert!(runs(r#""node"   "C:\npm\node_modules\opencode-ai\bin\opencode""#, "opencode"));
        for other in ["", "node", r"node C:\work\server.js gemini", r"notepad C:\gemini-cli\notes.txt", r"node --watch C:\work\gemini\server.js", r#""C:\gemini\node.exe" build.js"#] {
            assert!(!runs(other, "gemini"), "{other}");
        }
    }

    /// Windows and programs that are really there, for a moment. Where no window can be seen, as over ssh, there is
    /// nothing to try this with.
    #[cfg(windows)]
    mod real {
        use super::super::here;
        use std::ptr::{null, null_mut};
        use std::sync::mpsc;
        use std::time::{Duration, Instant};
        use windows_sys::Win32::Foundation::{HWND, LPARAM, WPARAM};
        use windows_sys::Win32::UI::WindowsAndMessaging::*;

        fn wide(text: &str) -> Vec<u16> {
            text.encode_utf16().chain([0]).collect()
        }

        /// A window of this process, and another one inside it if it is told of which kind.
        struct Shown {
            window: HWND,
            inside: HWND,
            thread: Option<std::thread::JoinHandle<()>>,
        }

        impl Shown {
            fn new(title: &str, kind: Option<&'static str>) -> Shown {
                let (title, (tell, told)) = (wide(title), mpsc::channel());
                let thread = std::thread::spawn(move || unsafe {
                    let window = CreateWindowExW(0, wide("#32770").as_ptr(), title.as_ptr(), WS_OVERLAPPEDWINDOW | WS_VISIBLE, 40, 40, 480, 160, null_mut(), null_mut(), null_mut(), null());
                    let inside = kind.map_or(null_mut(), |kind| CreateWindowExW(0, wide(kind).as_ptr(), null(), WS_CHILD | WS_VISIBLE, 0, 0, 460, 60, window, null_mut(), null_mut(), null()));
                    tell.send((window as usize, inside as usize)).unwrap();
                    let mut message = std::mem::zeroed();
                    while IsWindow(window) != 0 && GetMessageW(&mut message, null_mut(), 0, 0) > 0 {
                        if message.message == WM_APP {
                            DestroyWindow(window);
                        }
                        DispatchMessageW(&message);
                    }
                });
                let (window, inside) = told.recv().unwrap();
                assert_ne!(window, 0);
                Shown { window: window as HWND, inside: inside as HWND, thread: Some(thread) }
            }
        }

        impl Drop for Shown {
            fn drop(&mut self) {
                unsafe { PostMessageW(self.window, WM_APP, 0, 0) };
                let _ = self.thread.take().unwrap().join();
            }
        }

        fn no_screen() -> bool {
            let none = unsafe { IsWindowVisible(Shown::new("is there a screen", None).window) } == 0;
            if none {
                println!("not tried: no window can be seen here");
            }
            none
        }

        /// A program that waits until it is dropped.
        struct Waits(std::process::Child);

        impl Waits {
            fn new(how: u32) -> Waits {
                use std::os::windows::process::CommandExt;
                let mut command = std::process::Command::new("cmd");
                Waits(command.args(["/d", "/c", "title purrlord waits& set /p x="]).stdin(std::process::Stdio::piped()).creation_flags(how).spawn().unwrap())
            }
        }

        impl Drop for Waits {
            fn drop(&mut self) {
                drop(self.0.stdin.take());
                let _ = self.0.wait();
            }
        }

        const CREATE_NEW_CONSOLE: u32 = 0x10;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        #[test]
        fn a_program_in_an_editor_is_traced_to_the_window_with_its_folder() {
            if no_screen() {
                return;
            }
            let [one, two] = ["a.rs - one - Editor", "b.rs - two - Editor"].map(|title| Shown::new(title, None));
            let program = Waits::new(CREATE_NO_WINDOW);
            let found = |folder: &str| here::find(program.0.id(), folder).unwrap();
            assert_eq!(found(r"C:\work\one"), (one.window, None));
            assert_eq!(found(r"C:\work\two\src"), (two.window, None));
            // Folders far behind in the title. The one in front is what it comes to when no title has the folder.
            let far = "deep/".repeat(200);
            let [three, four] = ["three", "four"].map(|name| Shown::new(&format!("{far}a.rs - {name} - Editor"), None));
            assert_eq!([found(r"C:\work\three"), found(r"C:\work\four")], [(three.window, None), (four.window, None)]);
            assert_eq!(here::above(program.0.id())[1].0, std::process::id());
        }

        #[test]
        fn a_program_in_a_console_is_traced_to_the_window_that_shows_it() {
            if no_screen() {
                return;
            }
            let program = Waits::new(CREATE_NEW_CONSOLE);
            let until = Instant::now() + Duration::from_secs(10);
            loop {
                // It takes a moment to open, longer in Windows Terminal.
                match here::find(program.0.id(), "") {
                    Ok((window, Some(title))) if title.contains("purrlord waits") => break assert!(unsafe { IsWindowVisible(window) } != 0),
                    last => assert!(Instant::now() < until, "{last:?}"),
                }
                std::thread::sleep(Duration::from_millis(50));
            }
        }

        /// Two terminals with a program that goes by the name of a coding agent, in folders of their own.
        #[test]
        fn a_terminal_of_another_folder_is_left_alone() {
            use std::os::windows::process::CommandExt;
            if no_screen() {
                return;
            }
            let root = std::env::temp_dir().join(format!("purrlord folders {}", std::process::id()));
            let [one, two, three] = ["one", "two", "three"].map(|name| root.join(name));
            for folder in [&one, &two, &three] {
                std::fs::create_dir_all(folder).unwrap();
            }
            std::fs::copy(std::env::var_os("ComSpec").unwrap(), root.join("gemini.exe")).unwrap();
            // This one starts itself once more, in the third folder.
            std::fs::write(root.join("again.cmd"), "@start \"\" /b /wait /d \"%~dp0three\" \"%~dp0gemini.exe\" /d /c \"title purrlord agent& set /p x=\"").unwrap();
            let waits = "title purrlord agent& set /p x=";
            let start = |folder: &std::path::Path, what: &str| {
                let mut command = std::process::Command::new(root.join("gemini.exe"));
                let program = Waits(command.args(["/d", "/c", what]).current_dir(folder).stdin(std::process::Stdio::piped()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).creation_flags(CREATE_NEW_CONSOLE).spawn().unwrap());
                let until = Instant::now() + Duration::from_secs(10);
                while !here::find(program.0.id(), "").is_ok_and(|(_, title)| title.is_some_and(|title| title.contains("purrlord"))) { // its own title, or the path that a new window has for one
                    assert!(Instant::now() < until);
                    std::thread::sleep(Duration::from_millis(50));
                }
                program
            };
            let holds = |folder: &std::path::Path, pid: u32| {
                let folder = folder.to_str().unwrap();
                super::super::other("gemini", folder, folder, pid)
            };
            let show = |folder: &std::path::Path| holds(folder, 0);
            let (none, several) = (Err(super::super::NOT_SHOWN.to_string()), Err(super::super::SEVERAL.to_string()));
            let first = start(&one, waits);
            assert_eq!([show(&two), show(&root.join("gone"))], [none.clone(), none.clone()]);
            assert_ne!(show(&one), none);
            let more = [start(&two, waits), start(&two, waits)];
            assert_eq!(show(&three), none);
            let both = show(&two);
            println!("two in one folder: {both:?}");
            let [a, b] = [&more[0], &more[1]].map(|program| here::find(program.0.id(), "").unwrap().0);
            if a == b {
                assert!(both != Ok("tab") && both != several, "Windows Terminal has them in one window");
            } else {
                assert_eq!(both, several);
            }
            drop((first, more));
            let again = start(&one, "..\\again.cmd");
            let until = Instant::now() + Duration::from_secs(10);
            while show(&three) == none && Instant::now() < until {
                std::thread::sleep(Duration::from_millis(50)); // the second one takes a moment to start
            }
            assert_ne!(show(&three), none);
            assert_eq!(show(&one), none, "that is only where it was started first");
            let second = here::clients("gemini").into_iter().flatten().find(|(_, parent)| *parent == again.0.id()).unwrap().0;
            assert_eq!(holds(&two, second), none, "it has the records open, and shows another folder all the same");
            drop(again);
            std::fs::remove_dir_all(&root).unwrap();
        }

        #[test]
        fn a_minimized_window_is_put_back() {
            if no_screen() {
                return;
            }
            let shown = Shown::new("small", None);
            unsafe { ShowWindow(shown.window, SW_MINIMIZE) };
            assert_ne!(unsafe { IsIconic(shown.window) }, 0);
            // Whether it may come to the front is for Windows to say, and what is said of that is true.
            let raised = here::raise(shown.window);
            assert_eq!(unsafe { IsIconic(shown.window) }, 0);
            assert_eq!(raised.is_ok(), unsafe { GetForegroundWindow() } == shown.window, "{raised:?}");
        }

        #[test]
        fn a_tab_is_chosen_by_its_title() {
            if no_screen() {
                return;
            }
            use windows_sys::Win32::UI::Controls::{TCIF_TEXT, TCITEMW, TCM_GETCURSEL, TCM_INSERTITEMW};
            let shown = Shown::new("tabs", Some("SysTabControl32"));
            for (at, title) in ["\u{2733} first", "twin", "\u{2802} Tidy the README", "twin", "#deploy", "\u{ff20}deploy"].iter().enumerate() {
                let mut title = wide(title);
                let tab = TCITEMW { mask: TCIF_TEXT, pszText: title.as_mut_ptr(), ..unsafe { std::mem::zeroed() } };
                assert_eq!(unsafe { SendMessageW(shown.inside, TCM_INSERTITEMW, at as WPARAM, &raw const tab as LPARAM) }, at as isize);
            }
            let chosen = || unsafe { SendMessageW(shown.inside, TCM_GETCURSEL, 0, 0) };
            assert_eq!(chosen(), 0);
            assert!(here::tab(shown.window, "\u{2733} Tidy the README"));
            assert_eq!(chosen(), 2);
            assert!(!here::tab(shown.window, "twin"), "nobody knows which of the two");
            assert!(!here::tab(shown.window, "gone"));
            assert_eq!(chosen(), 2);
            assert!(here::tab(shown.window, "\u{ff20}deploy"));
            assert_eq!(chosen(), 5);
        }

        #[test]
        fn a_link_that_no_program_is_there_for_is_not_opened() {
            assert_eq!(here::open("purrlord-nobody://x"), Err("no program for purrlord-nobody links".to_string()));
        }
    }

    /// By hand, on Windows: where a click on each cat would lead right now. Nothing comes to the front.
    /// cargo test -p purrlord -- --ignored --nocapture where_a_click_would_lead
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn where_a_click_would_lead() {
        println!();
        for cat in purrlord_watch::Watcher::new().everyone().cats {
            let agent = cat.id.split(':').next().unwrap_or("").to_string();
            let (at, _) = place(cat.host.split_once(':').unwrap_or_default().1);
            let pid = if agent == "codex" { purrlord_watch::openers(at.as_ref()).first().copied().unwrap_or(0) } else { cat.pid };
            let programs = here::above(pid).into_iter().map(|(_, name)| name).collect::<Vec<_>>().join(" < ");
            println!("{agent}: {} | {programs} | {}", if link(&cat.host).or(thread(at)).is_some() { "has a link of its own" } else { "no link" }, here::describe(pid, at));
        }
    }

    #[test]
    fn only_the_apps_own_names_become_links() {
        for lock in ["/Users/me/.codex/thread-writer-locks/019b1f2a-0000-7000-8000-00000000000a.lock", r"C:\Users\me\.codex\thread-writer-locks\019b1f2a-0000-7000-8000-00000000000a.lock"] {
            assert_eq!(thread(lock).as_deref(), Some("codex://threads/019b1f2a-0000-7000-8000-00000000000a"));
        }
        for odd in ["", ".lock", "/a/019b1f2a.lock", "/a/019b1f2a-0000-7000-8000-0000000000?a.lock", "/Users/me/project"] {
            assert_eq!(thread(odd), None, "{odd}");
        }
        assert_eq!(link("local_1f-2a").as_deref(), Some("claude://claude.ai/epitaxy/local_1f-2a"));
        for odd in ["", "cloud_1", "local_a/../b", "local_a?x=1", "local_a b"] {
            assert_eq!(link(odd), None, "{odd}");
        }
    }
}
