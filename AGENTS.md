# Purrlord, for coding agents

Purrlord is an app for macOS and Windows that shows every coding-agent session as a cat at the bottom of the screen. If somebody asked you to install it, follow the next section to its end. If you are here to change the code, go to "Changing the code".

## Installing it on a Mac

The app reads the session records that Claude Code, Codex, OpenCode and Gemini CLI keep on the disk anyway. It needs no hook, no key and no change to the settings of those tools, so do not add any.

1. Check the Mac. `sw_vers -productVersion` has to say 13 or later. On Windows go to the next section. There is no version for Linux; say so and stop there.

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

6. Tell the person what to expect. A short introduction opens and asks which tools to watch and whether to open the app at login; leave both to them. Each session of the last hour gets a cat, up to six; while there is none, two house cats live there. A yellow bubble means the session waits for an answer, a click on the cat brings that session to the front, and a right-click opens petting, toys and a photo of the cats. There is no Dock icon; settings, help and quitting are under the cat in the menu bar.

If a tool keeps its records elsewhere because of `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME` or `XDG_DATA_HOME`, the app needs that variable too. An app started from the Finder does not see what a shell sets; `launchctl setenv NAME value` reaches it until the next restart of the Mac.

## Installing it on Windows

The version for Windows is an early one, for Windows 11 on a 64-bit Intel or AMD processor. Tell the person so before you start. If Purrlord is there already, have them quit it from the cat at the right end of the taskbar.

1. Download the installer in PowerShell and check it:

   ```powershell
   $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
   $to = New-Item -ItemType Directory (Join-Path $env:TEMP ([guid]::NewGuid()))
   $files = (Invoke-RestMethod https://api.github.com/repos/purrlord/purrlord/releases/latest).assets
   foreach ($file in $files | Where-Object name -Match 'windows-setup\.exe$|^SHA256SUMS$') { Invoke-WebRequest -UseBasicParsing $file.browser_download_url -OutFile (Join-Path $to $file.name) }
   $setup = Get-Item (Join-Path $to '*-windows-setup.exe')
   $line = Select-String -Path (Join-Path $to 'SHA256SUMS') -SimpleMatch $setup.Name
   if ($line.Line.Split(' ')[0] -ne (Get-FileHash $setup -Algorithm SHA256).Hash) { throw 'The checksum does not match.' }
   ```

2. Run it with `Start-Process -Wait $setup /S`. In a new PowerShell `$setup` is gone; give the full path of the installer from step 1 there. It installs for this user only, needs no administrator and goes to `%LOCALAPPDATA%\Purrlord`. If Windows stops it because it is not signed, leave the decision to the person and do not turn any protection off.

3. Start it with `Start-Process "$env:LOCALAPPDATA\Purrlord\purrlord.exe"`. `Get-Process purrlord` finds it when it runs.

4. Tell the person what step 6 above says, with one difference: the cat with settings, help and quitting is at the right end of the taskbar, at first perhaps behind the `^`. Sessions inside WSL get cats only for Claude Code and Codex, and only once the person turns that on in the settings.

## Building it

This takes Rust 1.92 or later, Node.js 20 or later, pnpm 10 or later and Apple's command line tools, or on Windows the Visual Studio Build Tools with C++. Ask before you install any of them.

```bash
git clone --depth 1 https://github.com/purrlord/purrlord.git
cd purrlord/app
pnpm install
pnpm tauri build
```

The app is then at `target/release/bundle/macos/Purrlord.app`. Move it to `/Applications` and go on with step 4 above. On Windows, `target/release/bundle/nsis` has the installer.

## Removing it

Have the person turn off "Open at login" in its settings, which takes it out of the login items of the Mac, and quit it from the cat in the menu bar. If the app is gone already, they can take it out in System Settings, General, Login Items. Then move these to the Trash: `/Applications/Purrlord.app` and the folder `io.github.purrlord.purrlord` in each of `~/Library/Application Support`, `~/Library/WebKit` and `~/Library/Caches`. On Windows, uninstall it under Installed apps, which also takes it out of the programs that start at login; the folder of that name is in `%APPDATA%` and `%LOCALAPPDATA%`. Nothing else was written, except the photos of the cats the person took: they are in the folder `Purrlord` in the Pictures folder. Those are theirs; leave them there unless they say otherwise.

## Changing the code

[CONTRIBUTING.md](CONTRIBUTING.md) says how to run the app from its source and how to add a language, a move or a coat. `app/watch` finds the sessions and decides what each is doing. `app/src-tauri` has the windows, the menu bar and what a click does. `app/ui` is the page with the cats, in plain JavaScript without a bundler.

Run the tests that belong to what you changed:

```bash
node app/ui/test.mjs             # the strip with the cats, about five minutes
node app/ui/pages.test.mjs       # settings, your cats, help and introduction
python3 tools/seeds.py 7 11 42   # after any change to movement: the same with other dice
cd app && cargo test             # the scanner and the app
```

Some things here are easy to get wrong:

- The scripts in `app/ui` share one global scope, and a second function of the same name silently replaces the first. Search all of them before you name something.
- Every word a person reads is in `app/ui/words`, in four languages. A test fails if one of them lacks a word.
- `app/ui/sprites/moves.js` and the strips beside it are written by `tools/app_sprites.py`, `app/ui/large` by `tools/large.py`, and `app/ui/stills` by `tools/stills.py`. Do not edit them by hand.
- The Rust code is not formatted with `rustfmt`. Leave the lines alone that you do not change.
- The app has no network code of its own, and it stays that way. The one thing that asks the internet is `news.rs`: the system's `curl` asks GitHub which release is the newest, and only after the person turned that on. Do not turn it on for them.
- Whether the app opens at login is kept by the system alone. Its answer takes a tenth of a second, so `login.rs` asks beside the main thread, when the app starts and when a window with that switch comes up, and goes by the last answer in between. Do not keep it in a file, and do not turn it on for them.
- Session records hold private conversations. Never copy them into a test, a log, an issue or a commit; make up the ids and names.
