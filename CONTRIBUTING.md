# Contributing to Purrlord

This is for anyone who wants to run the app from its source, report a cat that tells the wrong story, or add a language, a move or a coat. Issues and pull requests are welcome in English and in Korean. For anything larger than a fix, open an issue first so that nobody draws a cat twice.

The most useful thing right now is a report from somebody who runs Codex, OpenCode or Gemini CLI every day. There is a [form for wrong states](https://github.com/purrlord/purrlord/issues/new?template=wrong-state.yml). Never attach the records of a session, since they contain your conversations.

## Running it

You need macOS or Windows 11, Rust 1.92 or later, Node.js 20 or later and pnpm 10, and on Windows the Visual Studio Build Tools with C++.

```bash
cd app
pnpm install
pnpm tauri dev                                          # run it from the source
pnpm tauri build                                        # target/release/bundle/macos/Purrlord.app
cargo run -p purrlord-watch --example now             # what the scan makes of your sessions, as text
cargo run --release -p purrlord-watch --example cost  # how long a scan takes
```

An app you build has the path of your home folder in it, and so your user name. That does not matter while it stays with you. Build one that you hand to somebody else like this:

```bash
RUSTFLAGS="--remap-path-prefix=$HOME=~" pnpm tauri build
```

Some variables change what a started app does. `PURRLORD_DEMO=1` shows four made-up sessions that go through every state, `PURRLORD_BATTERY=1` behaves as on battery, and `PURRLORD_LOG=1` prints what the page does. On Windows, `PURRLORD_WSL=/tmp/try` takes that folder for the home folder in WSL, to try it with made-up sessions.

## Testing

```bash
node app/ui/test.mjs                # the strip: movement, bubbles, toys, furniture (about five minutes)
node app/ui/pages.test.mjs          # the windows: settings, your cats, help, introduction
python3 tools/seeds.py 7 23 42      # the same with other dice, on a copy
cd app && cargo test                # the scanner and the app
```

The page test loads the real scripts into a made-up browser and turns the clock itself, so it needs no window and no packages. Cats choose at random. A change to movement should pass with several seeds. Tests of the scanner write made-up records into a temporary folder; when you add one, invent the ids and names in it.

## Style

The code explains itself in whole sentences: a comment says why something is so, and in what unit a number is. Names are short, ordinary words. There is no framework and no bundler in `app/ui`, and a new dependency needs a good reason, because the app sits in memory all day.

JavaScript has two spaces, single quotes and semicolons. Rust and Python have four spaces. The Rust code is not formatted with `rustfmt`, so please turn off formatting on save and leave lines alone that you do not change. Anything the page does over and over costs battery: a cat that sits still has no timer, and the test prints how many fire in a second.

## Adding a language

1. Copy `app/ui/words/en.json` to a file named after your language, by the short name macOS has for it (`fr.json`, `pt.json`).
2. Translate what is on the right. `{n}` is a number. Bubbles are narrow, so keep the words under `strip` short.
3. Add a line for the file to `LANGUAGES` in `app/src-tauri/src/words.rs`.
4. Run `cargo test` in `app`. It says which words are missing or left over.

## Adding a move

A move is one picture strip, `app/ui/sprites/<coat>-<move>.webp`, and its line in `moves.js`. Both are written by `tools/app_sprites.py`, which needs Python 3.9 with Pillow and numpy.

1. Put the frames into `art/staging/<coat>-<move>-flow/` as `00.png`, `01.png` and so on. They are transparent, all on one size of canvas, 24 to the second, and drawn at two and a half pixels to the screen point. That folder is not in the repository.
2. Write a `move.json` beside them. The docstring of the tool explains every field; a film that goes round needs little more than this:

   ```json
   {"n": 48, "size": 1.0, "align": "ground", "per": 0.041667, "loop": true, "order": [0, 1, 2], "holds": [1, 1, 1]}
   ```

   `order` and `holds` have an entry for each frame of one round, so 48 of them here.
3. Run `python3 tools/app_sprites.py --only <coat>-<move>-flow`. It cuts that strip and touches nothing else.
4. Run `python3 tools/smooth.py <coat>-<move>-flow` and look at the frames it calls the worst. If the cat lies on its back or side, run `python3 tools/lies.py` too.
5. Name the move where it is to be used: `WORKS`, `WAITS` or `RESTS` in `cats.js`.
6. The cat in front in the window with your cats is larger than on the strip and has films with more pixels, in `app/ui/large`. If the strip is one of those that `SHOWS` in `stage.js` names, run `python3 tools/large.py <coat>-<move>-flow` too, now and whenever you cut the strip again.

The strips add up to almost 80 MB already. A strip of a film weighs about 240 KB, 500 KB is a lot, and it must not take more than 8 MB once it is read; the tool prints both.

Say in the pull request how the pictures were made. They have to be yours to give away under [CC BY 4.0](LICENSE-art). Cats look and move like real cats: no eyebrows, no human faces, no sweat drops.

## Adding a coat

The least work is a coat that the app dyes itself. Black, gray and white have no pictures: `dye.js` makes them from the tuxedo's when they are wanted. Such a coat takes everything from the cat it is dyed from and needs only this:

- `DYES` in `dye.js`: the cat it is dyed from, and what colour each shade of its fur gets, and `KITS` where that is to be different for the kitten
- `KINDRED` in `natures.js`: the nature that suits it best
- `cats.css` and `menu-dyed.webp`: its face in the menu, which `tools/menu_kits.py` dyes too
- `COATS` in `tools/stills.py`, which cuts out the cats that hold still in the windows, and the coats in `profiles.js`
- `app/ui/words`: its name in every language

So far only the tuxedo can be dyed. For another cat `tools/keeps.py` first has to write down where its eyes are and what is not its fur, into `app/ui/keeps`.

A coat with pictures of its own has the strips `<coat>-*` and, for the kitten, `<coat>kit-*`. These places know the coats by name, and each needs a line for the new one.

- `cats.js`: `FACES`, `ARM`, `TREADS`, `SHUT`, `WORKS`, `WAITS`, `RESTS`, `SCRIPTS`, `UNTIL`, `PACED`, `JOINTS`, `AT_WORK` and `AT_REST`
- `things.js`: `SEATED`, `STANDS` and `STARTS`
- `kits.js`, `nip.js` and `natures.js`: `LITTER`, `DRIFTS` and `KINDRED`
- `cats.css` and `menu.webp`: the face in the menu, `.as-<coat> .icon`
- `COATS` in `tools/stills.py` and the coats in `profiles.js`: the cats in the windows
- `app/ui/words`: its name in every language
- `tools/fur.py` and `tools/lies.py`: the colour of its fur, and its name in the pattern of moves on the back
- `app/ui/large`: what it does in front in the window with your cats, which `python3 tools/large.py <coat> <coat>kit` cuts from the frames of its strips

`node app/ui/test.mjs` finds most of what was forgotten, because it lets every coat do everything. Ask in an issue before you start; a coat with its kitten is about ninety strips.

## Pull requests

One change to a pull request, with a picture or a short recording when something looks different. The checks run on GitHub once a maintainer lets them. By sending a change you agree that code goes in under the [MIT licence](LICENSE) and pictures under [CC BY 4.0](LICENSE-art). Everybody here keeps to the [code of conduct](CODE_OF_CONDUCT.md).
