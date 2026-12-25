# Purrlord, for coding agents

Purrlord is a Mac app that shows every coding-agent session as a cat at the bottom of the screen. If somebody asked you to install it, follow the next section to its end. If you are here to change the code, go to "Changing the code".

## Installing it

The app reads the session records that Claude Code, Codex, OpenCode and Gemini CLI keep on the disk anyway. It needs no hook, no key and no change to the settings of those tools, so do not add any.

1. Check the Mac. `sw_vers -productVersion` has to say 13 or later. There is no version for Windows or Linux yet; say so and stop there.

2. Look for `/Applications/Purrlord.app`. If it is there, ask whether to replace it. If yes, have the person quit it from the cat in the menu bar, then move the old app to the Trash.

3. Download the latest release for this kind of Mac, check it and put it in place:

   ```bash
   kind=$([ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] && echo apple-silicon || echo intel)
   cd "$(mktemp -d)"
   curl -fsSL https://api.github.com/repos/purrlord/purrlord/releases/latest -o release.json
   grep -oE "https://[^\"]*(-$kind\.zip|/SHA256SUMS)" release.json | xargs -n 1 curl -fsSLO
   shasum -a 256 --ignore-missing -c SHA256SUMS
   ditto -x -k Purrlord-*.zip .
   mv "Purrlord.app" /Applications/
   ```

   Go on only if `shasum` said `OK`. If there is no release to download, build the app as described below.

4. Start it with `open "/Applications/Purrlord.app"`. `pgrep -x purrlord` prints a number when it runs.

5. If macOS refuses to open it, that is because the app is not signed with an Apple developer certificate. The person can allow it in System Settings, Privacy & Security, with Open Anyway. Leave that decision to them: do not turn Gatekeeper off and do not remove the quarantine mark yourself.

6. Tell the person what to expect. A short introduction opens and asks which tools to watch. Each session of the last hour gets a cat, up to six; while there is none, two house cats live there. A yellow bubble means the session waits for an answer, a click on the cat brings that session to the front, and a right-click opens petting and toys. There is no Dock icon; settings, help and quitting are under the cat in the menu bar.

If a tool keeps its records elsewhere because of `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME` or `XDG_DATA_HOME`, the app needs that variable too. An app started from the Finder does not see what a shell sets; `launchctl setenv NAME value` reaches it until the next restart of the Mac.

## Building it

This takes Rust 1.92 or later, Node.js 20 or later, pnpm 10 or later and Apple's command line tools. Ask before you install any of them.

```bash
git clone https://github.com/purrlord/purrlord.git
cd purrlord/app
pnpm install
pnpm tauri build
```

The app is then at `target/release/bundle/macos/Purrlord.app`. Move it to `/Applications` and go on with step 4 above.

## Removing it

Have the person quit it from the cat in the menu bar. Then move these to the Trash: `/Applications/Purrlord.app` and the folder `io.github.purrlord.purrlord` in each of `~/Library/Application Support`, `~/Library/WebKit` and `~/Library/Caches`. Nothing else was written.

## Changing the code

[CONTRIBUTING.md](CONTRIBUTING.md) says how to run the app from its source and how to add a language, a move or a coat. `app/watch` finds the sessions and decides what each is doing. `app/src-tauri` has the windows, the menu bar and what a click does. `app/ui` is the page with the cats, in plain JavaScript without a bundler.

Run the tests that belong to what you changed:

```bash
node app/ui/test.mjs             # the strip with the cats, about half a minute
node app/ui/pages.test.mjs       # settings, help and introduction
python3 tools/seeds.py 7 23 42   # after any change to movement: the same with other dice
cd app && cargo test             # the scanner and the app
```

Some things here are easy to get wrong:

- The scripts in `app/ui` share one global scope, and a second function of the same name silently replaces the first. Search all of them before you name something.
- Every word a person reads is in `app/ui/words`, in four languages. A test fails if one of them lacks a word.
- `app/ui/sprites/moves.js` and the strips beside it are written by `tools/app_sprites.py`. Do not edit them by hand.
- The Rust code is not formatted with `rustfmt`. Leave the lines alone that you do not change.
- The app has no code that uses the network, and it stays that way.
- Session records hold private conversations. Never copy them into a test, a log, an issue or a commit; make up the ids and names.
