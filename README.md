# Purrlord

My landlord said no cats. My computer didn't.

English | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

Purrlord shows your coding-agent sessions as cats at the bottom of the screen. When a cat's speech bubble turns yellow, that session is waiting for you. It runs on macOS, and there is an early version for Windows 11. [How to install it](#install) is further down.

![Four cats and a kitten at work, one of them with a yellow speech bubble](docs/demo.gif)

It knows Claude Code, Codex, OpenCode and Gemini CLI. While no session is running, or if you use none of them, two house cats live there. You can [play with the cats in your browser](https://purrlord.github.io/purrlord/) before you install anything.

## What you see

Each session has a cat, and the colour of the bubble over its head says how things stand.

- Yellow is your turn. A session that cannot go on without you shows its question or the command it wants to run; one that has left a report shows its name and can wait. If an error or a used-up limit stopped it, the bubble says so.
- Dark is a session at work, by its name.
- A resting cat has no bubble. After a quiet hour it leaves.

Point at a cat to read all of its bubble: "Coding · cats.js", "Running · the tests", "Reported · 3m ago". How much is there without pointing is up to you, from everything to nothing.

Click a cat and its session comes to the front, whichever of the four tools it belongs to. In the desktop apps of Claude and Codex that is the session itself, in Terminal and iTerm its tab, in tmux its pane, and in any other terminal the window. The number beside the cat in the menu bar counts the sessions that cannot go on until you answer. Click it for the list, the one that has waited longest first, and pick one to go there. A shortcut does it from any app, once you have chosen the keys for it in the settings. A session has a grown cat or a kitten. A kitten close beside another cat stands for a session that the other one started (only the Claude desktop app writes that down) or an agent that a Claude Code session sent off to help. At most six sessions have a cat at once, and those that need your answer get their seats first.

Clicks go to the app behind, except on a cat, its bubble, a toy or the furniture. Drag the furniture aside, or turn off a piece in the menu. While the wand, the laser or the spray is out, the whole strip takes clicks.

## What cats do all day

They type at a small desk, carry papers in, stamp them, explain a plan at the board, and think with a paw at the chin when they are stuck. Once the work is done they shut the laptop and stretch. While a command runs, somebody runs in the cat wheel. When they rest they loaf, wash, dream, climb the cat tree and now and then pour themselves into the fishbowl.

Kittens are kittens. They yawn until they sit down, nod off sitting up and tip over, and climb into a box to doze there. Catnip makes them sneeze, and water sends them hopping back with every hair on end.

Leave a question unanswered for five minutes and the cat has a mug beside it. It gives the mug a shove every minute, looking at you, and after ten minutes the mug goes over the edge. A kitten does the same and gets a fright when it falls.

You can pick a cat up by the scruff, swing it and let go. With the right button you pet it, take out a feather wand, a laser, a ball, a water spray or catnip, or change who sits there: a tabby, a calico, a ginger, a tuxedo, or a black, gray or white one, grown up or a kitten. Every cat has a personality too: aloof, clingy, curious, cheeky, lazy or tidy. It shows in how the cat plays and rests, so an aloof one turns its back when you stop petting it and a cheeky one hops sideways with its back arched, but never in how it works or waits for you, and the same menu changes it. Your cats stay with you: when a session is over its cat goes home and takes on another one later. In the settings, under Cats, you give them names, change them, take one in or find one a new home. If all that is too much, "Reduce motion" keeps every cat in its seat. If they are too big or too small, the settings change the size of the cats and their furniture together.

"Take a photo", in that menu and in the one under the cat in the menu bar, makes a picture of your cats to show around. The app draws it itself instead of capturing the screen, so only the cats and their furniture are on it: no speech bubbles, no session names, no other windows. It is saved in the folder `Purrlord` in your Pictures folder and is on the clipboard, ready to paste.

When there is no session the house cats come out, two of them unless you choose one, three or none in the settings. They wander between the floor, the tree, the wheel and the fishbowl, have no speech bubbles and count for nothing in the menu bar, and a click pets them. They leave when a session starts and are back a little after the last one has gone, with the same coat, age and seat.

## What each tool lets it know

Purrlord reads the records these tools keep on your disk anyway, so it can only tell what they write down.

| | Working, asking, done | Waiting for a permission | Whether you have read the report |
|---|---|---|---|
| Claude Code | at once | at once | in the Claude desktop app |
| Codex | at once | after 15 to 35 seconds | not recorded |
| OpenCode | at once | not recorded | from about version 2.3 |
| Gemini CLI | at once | not recorded | not recorded |

Where a permission prompt is not recorded, a call that has had no answer for ten minutes turns the bubble yellow with "Check for a prompt". Where nothing says whether you read a report, the cat stops waiting after ten minutes.

Claude Code is what the app has been used with. Codex 0.180 was checked on a Mac with real sessions in a terminal: working, asking, waiting for a permission, done, stopped and closed. Turns inside the Codex app and in its editor extension were not. OpenCode and Gemini CLI were written from their public source and from old records, and tested with made-up ones, so a wrong state there is likely and [worth a report](https://github.com/purrlord/purrlord/issues/new?template=wrong-state.yml). Codex sessions show up from the versions of August 2026 on. Cursor is missing because its records have no times and no end of a turn. None of these formats is documented, so an update of a tool can break what the app knows about it until somebody mends it here.

Tools that keep their records elsewhere because of `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME` or `XDG_DATA_HOME` are found if the app has that variable too. What a shell sets does not reach an app that the Finder starts; `launchctl setenv CODEX_HOME /where/it/is` does, until the next restart of the Mac.

## Install

Purrlord runs on macOS 13 and later and has been used on macOS 26 with Apple silicon only. On a Mac, download the zip for your Mac from the [Releases page](https://github.com/purrlord/purrlord/releases): `apple-silicon` for one with an M chip, `intel` for an older one. Unpack it and drag the app into Applications. It is not signed with an Apple developer certificate, so macOS stops it the first time. Open it once, then go to System Settings, Privacy & Security, and choose Open Anyway.

On Windows 11, download `windows-setup.exe` from the same page and run it. It is not signed either, so Windows may stop it with a blue window; More info and Run anyway let it through. The cat is at the right end of the taskbar, at first perhaps behind the `^`.

Or let your coding agent do it. Paste this into Claude Code, Codex or whichever you use:

```text
Read https://raw.githubusercontent.com/purrlord/purrlord/main/AGENTS.md and install Purrlord on this computer.
```

The first time, a short introduction asks which tools to watch and lets you try a cat. On a Mac there is no Dock icon; settings and help are under the cat in the menu bar, and the gear in every right-click menu opens the settings too. To have the cats there whenever you log in, turn on "Open at login" in the introduction or in the settings; it is off at first. To be rid of the app, turn that off again, quit it from its menu and put it into the bin; its own settings are in the folder `io.github.purrlord.purrlord` in each of `~/Library/Application Support`, `~/Library/WebKit` and `~/Library/Caches`. On Windows, remove it under Installed apps; that folder is in `%APPDATA%` and `%LOCALAPPDATA%`. The photos you took stay in your Pictures folder.

To build it you need [Rust](https://rustup.rs) 1.92 or later, Node.js 20 or later, [pnpm](https://pnpm.io) 10 or later and Apple's command line tools (`xcode-select --install`). The clone is about 75 MB, most of it pictures.

```bash
git clone --depth 1 https://github.com/purrlord/purrlord.git
cd purrlord/app
pnpm install
pnpm tauri build
open "target/release/bundle/macos/Purrlord.app"
```

To see cats at work without any session, quit the app and start it as a demo with four made-up ones:

```bash
PURRLORD_DEMO=1 "target/release/bundle/macos/Purrlord.app/Contents/MacOS/purrlord"
```

## Privacy

Nothing about your sessions leaves your computer. The app has no network code of its own, its page is not allowed to load anything from outside, and there is no telemetry. `cargo tree | grep -E "reqwest|hyper"` in `app` finds nothing.

One thing does ask the internet, and it is off until you turn it on: news of new versions. With it on, the app has your system's `curl` ask GitHub which release is the newest, when it starts and once a day. GitHub sees your IP address and that Purrlord is asking. The app downloads nothing by itself; it only shows that there is a newer version and opens its page when you click.

On Windows the installer fetches Microsoft's WebView2 if it is missing, which Windows 11 brings along. The app installs no hooks and changes no settings of your tools.

Every two seconds it looks at these records and only reads them:

- Claude Code: `~/.claude/sessions`, the end of the running transcripts in `~/.claude/projects`, and the Claude desktop app's list of sessions in `~/Library/Application Support/Claude/claude-code-sessions`, or in `%LOCALAPPDATA%\Claude-Data` on Windows
- Codex: `~/.codex/sessions`, `~/.codex/session_index.jsonl` and the locks in `~/.codex/thread-writer-locks`
- OpenCode: its database in `~/.local/share/opencode`, while OpenCode is running
- Gemini CLI: `~/.gemini/tmp`

What it writes stays in its own settings: your choices, who your cats are (name, coat, personality, how fond of you, since when), where they sit, and the ids of the last 300 sessions, so that each keeps its cat. "Open at login" adds the app to the login items of your Mac, or to the programs that Windows starts, and turning it off takes it out again. It keeps no titles and nothing of what was said. Only the photos you take go elsewhere, into the folder `Purrlord` in your Pictures folder and onto the clipboard. When you click a cat on a Mac it asks `ps`, `lsof` and, inside tmux, `tmux` where the session runs, and macOS asks you once whether it may bring a tab of Terminal or iTerm to the front.

## What it costs

With six cats, the wheel and the tree on screen, the app and its web view together took about 5 % of one core and 214 to 222 MB of memory, measured on an Apple silicon Mac in December 2026. Behind a full-screen app it stops and takes next to nothing. On battery the cats move at half the frames. The app is about 75 MB, nearly all of it pictures.

## Not there yet

- Linux.
- Windows is new. The app has been installed on Windows 11 and tried out on the screen, and nobody has used it for a day yet. Sessions inside WSL get cats only for Claude Code and Codex, and only once you turn that on in the settings. That was tried with made-up records only. A click brings the right tab of Windows Terminal to the front only if no other tab has the same title.
- What a click does has been used with the Claude desktop app, and tried on a Mac with Codex: in its desktop app, in windows of Terminal and in tmux. With OpenCode it was tried in a window of Terminal. For Gemini CLI and for iTerm it is covered by tests on made-up process lists only. A session that runs without a window, as in a tmux that no terminal shows, says so. On Windows a click may find no window for Codex in a terminal, because Codex can keep such sessions in a server in the background. If its desktop app is open, the session opens there.
- The cats are on one screen at a time: the main one, or another that you choose in the settings.

## Taking part

The app speaks the language of your system if that is English, Japanese, Korean or Simplified Chinese, and the settings offer all four. Another language is one file of words, and another coat is a set of pictures; [CONTRIBUTING.md](CONTRIBUTING.md) says how both are done. How the app reads sessions and moves cats is written down in Korean in [docs/how-it-works.ko.md](docs/how-it-works.ko.md).

## Licence

The code is under the [MIT licence](LICENSE). The pictures are under [CC BY 4.0](LICENSE-art). They were made with AI: the stills and the frames of most movements with Gemini and ChatGPT, and some movements from short clips by Gemini's video generation. They were then cut, corrected and put together by hand and by script. The page to try the cats on uses the font SUITE, which is under the [SIL Open Font License](site/fonts/OFL.txt).

Purrlord is not connected with Anthropic, OpenAI, Google or the makers of OpenCode. Their names are used to say which tools it works with.
