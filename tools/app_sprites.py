"""Picture strips for the app: frames in art/  ->  app/ui/sprites/<move>.webp and moves.js. Needs Pillow and numpy.

  app_sprites.py --only MOVE [MOVE ...]   the moves of that name in art/staging, and nothing else is touched
  app_sprites.py --props                  the furniture and the water in art/staging/prop-*
  app_sprites.py [--strips]               everything again, for whoever has the frames of every move

The frames are not in the repository: they are hundreds of megabytes, and what the app shows is cut from them. So a move
that is added goes in with --only. Without it moves.js is written anew, and that is refused while it knows moves
whose frames are not here (--drop writes it all the same, without them).

A move becomes one strip of its frames side by side, already at the size the app shows it
(twice that in pixels, for sharp screens), so the app never scales a picture. A strip holds eight frames unless
moves.js says another number (`n`). Strips are WebP at quality 86,
those taken from a film at 78, and the haze round the cat is taken off first: clean(). moves.js tells the app how big a frame is, how high the cat reaches in it,
and which frame is up at each tick. Without --strips the menu bar icon and the app icon are drawn from frames too.

A move is handed over as a folder, art/staging/<move>/: its frames 00.png, 01.png ... in the order they are played, all
on one size of canvas at the scale of the move it names in `like` (one of drawn.py; or `size`, where 1 is two and a half
frame pixels to the screen point), and a move.json that is written last. Such a folder becomes a strip the same way, shrunk as its `like` move is, and its `order`, `holds`
(beats each place in the order stays up), `per` (seconds in a beat) and `loop` go into moves.js as they are. A
staged move takes the place of a move of drawn.py with the same name, but never of one of the KEPT moves, which the
app already plays. A move.json may also name parts of the move in `phases` (part -> the numbers of its frames): a leap
does, because the app picks its frames by how high the cat is and not by the clock. They go into moves.js as they
are, with where each frame starts, weighs and ends (`low`, `mid`, `peak`), as for the frames a cat is dropped in.
Staged frames are never moved on their canvas. A move taken from a film, <move>-flow or <move>-flow-2, has forty to
sixty frames, twenty-four a second. Where that is too heavy for one strip it comes in two, <move>-flow and
<move>-flow-end (pairs()): the second has to go on from the first. Its strip has rows of twelve, filled from the top left, and moves.js says `cols`.
It has one and a half pixels to the point (or what its move.json says in `px`) and should weigh no more than 8 MB once the app has read it. One that is
played once and not round and round may say in `stay` at which of its frames the cat can be left for a while.
A walk says in `pace` how many points a second the ground goes by under its paws; moves.js has it as `by`, for a frame.
`paces` says it for each of the `phases` and goes in as it is, and so does `marks`: how far it has gone by the end of each frame.
The fur of a coat has one colour in all its moves: fur.py.
"""
import json
import math
import pathlib
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import fur  # noqa: E402
from drawn import DRAWN  # noqa: E402

ART = ROOT / "art/gemini/real"  # the frames of the moves in drawn.py: <move>_0.png, <move>_1.png ...
SHOWN = 0.40  # frame pixels to screen points for a move of size 1.0
SHARP = 2  # picture pixels for a screen point
SOFT = 1.5  # the same in a film: six cats play one at a time each, and they have to fit in memory
HEAVY = 8  # MB: what a film may weigh once it is read, four bytes a pixel
OUT = ROOT / "app/ui/sprites"
ICONS = ROOT / "app/src-tauri/icons"
STAGING = ROOT / "art/staging"
KEPT = set("tabby-code tabby-knead tuxedo-watch calico-fetch cheese-zoom cheese-pounce calico-flop tabby-stretch".split()) | {f"{c}-{k}" for c in ("tabby", "calico", "cheese", "tuxedo") for k in ("hang", "fall", "pet", "play")}
# Drawings the app has no use for any more, not even with less movement: they were filmed or drawn again. Their lines of
# moves.js are in app/ui/test.drawn.json for the tests.
SPENT = set("""
tabby-code tabby-knead tuxedo-watch calico-fetch cheese-zoom cheese-pounce calico-flop calico-flop-fine
tabby-stretch tabby-pet tabby-play tabby-sleep tabby-groom tabby-call tabby-bell calico-pet calico-play
calico-sleep calico-groom calico-call calico-bell cheese-pet cheese-play cheese-sleep cheese-groom cheese-call
cheese-bell tuxedo-pet tuxedo-play tuxedo-sleep tuxedo-groom tuxedo-call tuxedo-bell tabby-play-fine
tabby-code-2 tabby-code-3 tuxedo-watch-2 tuxedo-plan calico-report cheese-carry
""".split())
WALL = 34  # pixels of a handed over frame: a longer straight edge at the side is where something was cut off
GOES_ON = 1.5  # a move in two strips: the step from the one to the other is at most so many times the largest of the four before and the four after it
HANDED = set("name n like size align order holds per loop tips phases keys grow stay pace paces marks px straight note fits sinks lies post enter leave gets".split())  # what is known of a move.json
FILM = 12  # frames in a row of a move taken from a film (<move>-flow, <move>-flow-2)
WIDEST = 16384  # a strip wider than this many pixels may not be drawn by the web view


def even(n):
    return n + n % 2


def clean(strip):
    """Without the haze round the cat that was left when it was cut out: too thin to be seen, but its colours weigh a
    tenth of the strip. What is all but solid is made solid."""
    alpha = strip.getchannel("A").point(lambda a: 0 if a <= 10 else 255 if a >= 244 else a)
    strip = strip.copy()
    strip.putalpha(alpha)
    return strip


def band(name, frames, order, aloft=False, soft=SOFT, gauge=None):
    """One strip of frames that are already at picture size, and what moves.js says of it. `aloft`: the app moves the
    cat about in the air in these frames, so it has to know where in each the cat is."""
    fw, fh = frames[0].size
    film = "-flow" in name
    sharp = soft if film else SHARP
    w, h = even(fw), even(fh)  # whole points on a screen with one pixel a point
    if film:  # an even number of points makes a whole number of these pixels
        w, h = (next(p for p in range(math.ceil(v / soft), 9999) if p % 2 == 0 and p * soft % 1 == 0) for v in (fw, fh))
        w, h = int(w * soft), int(h * soft)
    n = 8 if len(frames) == 4 else len(frames)  # a move of four frames fills a strip of eight twice
    cols = FILM if film else n  # a move taken from a film is too long for one row
    strip = Image.new("RGBA", (w * cols, h * -(-n // cols)), (0, 0, 0, 0))
    tall = []  # how high the drawing reaches in each frame, so a tag can sit just above the cat
    low, mid, peak = [], [], []  # how far over the bottom edge it starts; where its weight is: right of the middle, up; where its top is: right of the middle
    for i in range(n):
        frame = frames[i % len(frames)]
        strip.paste(frame, (i % cols * w + (w - fw) // 2, i // cols * h + h - fh))  # feet stay on the bottom edge
        ink = frame.getchannel("A").point(lambda a: 255 if a > 40 else 0)
        box = ink.getbbox()
        tall.append(round((fh - box[1]) / sharp))
        low.append(round((fh - box[3]) / sharp))
        across, down = ink.resize((fw, 1), Image.BOX).tobytes(), ink.resize((1, fh), Image.BOX).tobytes()
        mid.append([round((sum(x * v for x, v in enumerate(across)) / sum(across) - fw / 2) / sharp), round((fh - sum(y * v for y, v in enumerate(down)) / sum(down)) / sharp)])
        top = ink.crop((0, box[1], fw, box[1] + max(4, (box[3] - box[1]) // 16))).resize((fw, 1), Image.BOX).tobytes()
        peak.append(round((sum(x * v for x, v in enumerate(top)) / sum(top) - fw / 2) / sharp))
    strip, moved = fur.even(strip, name, w, h, cols, gauge)
    # nobody sees the difference in a frame that is up for a twenty-fourth of a second
    clean(strip).save(OUT / f"{name}.webp", quality=78 if film else 86, alpha_quality=70 if film else 80, method=6)
    pw, ph = round(w / sharp), round(h / sharp)
    move = {"w": pw, "h": ph} | ({} if n == 8 else {"n": n}) | ({"cols": cols, "px": soft} if film else {}) | {"tall": tall, "order": order}
    if aloft or name.endswith(("-hang", "-fall")):
        move |= {"low": low, "mid": mid, "peak": peak}
    wide = f", {w * cols} pixels wide: wider than {WIDEST}" if w * cols > WIDEST else ""
    mb = w * h * n * 4 / 1e6
    print(f"{name}: {pw}x{ph} points, {n} frames, {(OUT / f'{name}.webp').stat().st_size // 1024} KB" + (f", {mb:.1f} MB read" + (": TOO HEAVY" if mb > HEAVY else "") if film else "") + wide + (f", fur moved {moved}" if moved else ""))
    return move


def wall(im):
    """The longest straight upright edge, in pixels, at the far left or right of what is drawn. A cat is round there
    (31 at most in all there is); one that was cut off is not."""
    alpha, best = np.asarray(im.getchannel("A")), 0
    across = np.nonzero((alpha > 128).any(0))[0]
    for x in across[[0, -1]] if len(across) else ():
        turns = np.flatnonzero(np.diff(np.concatenate([[0], (alpha[:, x] > 200).astype(int), [0]])))
        best = max([best, *(turns[1::2] - turns[::2])])
    return int(best)


def down(im, by):
    moved = Image.new("RGBA", im.size)
    moved.paste(im.crop((0, 0, im.width, im.height - by)), (0, by))
    return moved


def staged(only=()):
    """The moves handed over in art/staging, or those of them that are named: name -> (frames at picture size, what
    move.json says). A folder that is not whole, or that does not fit what its move.json says, is left out and named."""
    found = {}
    for file in sorted(STAGING.glob("*/move.json")):
        name = file.parent.name
        if name.startswith("prop-") or (only and name not in only):
            continue  # a thing is not a move: props()
        try:
            info = json.loads(file.read_text())
            pics = sorted((p for p in file.parent.glob("*.png") if p.stem.isdigit()), key=lambda p: int(p.stem))
            n, order, holds = info["n"], info["order"], info.get("holds")
            assert info.get("name", name) == name, f"move.json names {info.get('name')}"
            assert name not in KEPT, "the app already plays a move of this name"
            assert [p.stem for p in pics] == [f"{i:02d}" for i in range(n)], f"{len(pics)} frames for n = {n}"
            assert order and all(isinstance(f, int) for f in order), "order is not a list of frame numbers"
            phases = info.get("phases")
            if 0 not in order and max(order) == n:  # counted from 1, as the scripts of the app do
                order = [f - 1 for f in order]
                phases = phases and {part: [f - 1 for f in at] for part, at in phases.items()}
            assert 0 <= min(order) and max(order) < n, f"order goes from {min(order)} to {max(order)} with {n} frames"
            assert holds is None or (len(holds) == len(order) and all(isinstance(v, int) and v > 0 for v in holds)), "holds does not match order"
            assert info.get("stay") is None or 0 <= info["stay"] < n, "stay names a frame there is none of"
            assert not phases or all(at and all(isinstance(f, int) and 0 <= f < n for f in at) for at in phases.values()), "phases names a frame there is none of"
            like = info.get("like")
            size = DRAWN[like][0] if like in DRAWN else info.get("size")
            assert size, f"neither a known move to be like ({like}) nor a size"
            k = SHOWN * (info.get("px", SOFT) if "-flow" in name else SHARP) / size
            frames = []
            for p in pics:
                im = Image.open(p).convert("RGBA")
                assert info.get("straight") or wall(im) <= WALL, f"frame {p.stem} looks cut off at the side: {wall(im)} pixels as straight as a wall (\"straight\": true in move.json if it is drawn so)"
                frames.append(im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS))
            if info.get("sinks"):  # drawn over the ground it lies or slides on: so many points further down, frame by frame
                assert len(info["sinks"]) == n, "sinks does not match the frames"
                frames = [down(im, round(by * k * size / SHOWN)) for im, by in zip(frames, info["sinks"])]
            assert len({f.size for f in frames}) == 1, "the frames are not all one size"
            assert all(f.getchannel("A").getbbox() for f in frames), "a frame is empty"
        except (AssertionError, KeyError, ValueError, OSError) as why:
            print(f"LEFT OUT {name}: {why}")
            continue
        found[name] = frames, info | {"order": order} | ({"phases": phases} if phases else {})
        if more := set(info) - HANDED:
            print(f"{name}: move.json also says {', '.join(sorted(more))}, which goes nowhere")
    return found


def step(a, b):
    """How much changes from one frame to the next, where there is anything drawn."""
    a, b = (np.asarray(im.resize((max(1, im.width // 2), max(1, im.height // 2)), Image.BOX)).astype(np.float32) for im in (a, b))
    a, b = (np.dstack([v[..., :3] * v[..., 3:] / 255, v[..., 3]]) for v in (a, b))
    on = (a[..., 3] > 40) | (b[..., 3] > 40)
    return float(np.abs(a - b)[on].mean()) if on.any() else 0


def moved(a, b):
    """What stood still at the end of the one and stands still at the start of the other (the bowl, a paw on the ground):
    how much of it is not the same in both, from 0 to 1, or None where there is next to nothing that stands still."""
    a, b = (np.stack([np.asarray(im).astype(np.int16) for im in part]) for part in (a, b))
    still = (np.ptp(a, axis=0).max(-1) < 6) & (np.ptp(b, axis=0).max(-1) < 6)
    still &= (a[-1, ..., 3] > 60) | (b[0, ..., 3] > 60)  # glass is thin
    if still.sum() < 1000:
        return None
    return float((np.abs(a[-1] - b[0]).max(-1)[still] > 24).mean())


def pairs(handed):
    """A move too heavy for one strip comes in two: <move>-flow and <move>-flow-end. Gives {the first: the second}.
    Both are taken out of `handed` where the second does not go on from the first."""
    found = {}
    for end in [name for name in handed if name.endswith("-end")]:
        first = end[:-4]
        try:
            assert first in handed, f"there is no {first} before it"
            (a, about), (b, more) = handed[first], handed[end]
            assert a[0].size == b[0].size, f"{first} has frames of {a[0].size}, this one of {b[0].size}"
            assert about.get("loop") is False and more.get("loop") is False, "one of the two goes round: both need \"loop\": false"
            a, b = ([frames[f] for f in info["order"]] for frames, info in (handed[first], handed[end]))
            near = [step(x, y) for part in (a[-5:], b[:5]) for x, y in zip(part, part[1:])]
            over = step(a[-1], b[0])
            print(f"{end}: goes on from {first} with a step of {over:.1f}, the steps beside it are up to {max(near):.1f}")
            assert over <= GOES_ON * max(*near, 1.5), f"it does not go on from {first}: a step of {over:.1f} between the two, beside it at most {max(near):.1f}"
            off = moved(a[-3:], b[:3])
            assert off is None or off < .2, f"what stands still is not where it was in {first}: {off:.0%} of it has changed"
            found[first] = end
        except AssertionError as why:
            print(f"LEFT OUT {end}" + (f" and {first}" if first in handed else "") + f": {why}")
            handed.pop(end), handed.pop(first, None)
    return found


def props():
    """The furniture and the water handed over in art/staging/prop-*: drawn w by h points, one picture each or a strip of n."""
    found = {}
    for file in sorted(STAGING.glob("prop-*/move.json")):
        name = file.parent.name
        info = json.loads(file.read_text(encoding="utf-8"))
        size, n = (info["w"] * SHARP, info["h"] * SHARP), info.get("n", 1)
        im = Image.new("RGBA", (size[0] * n, size[1]))
        for i in range(n):
            im.paste(Image.open(file.parent / f"{i:02d}.png").convert("RGBA").resize(size, Image.LANCZOS), (i * size[0], 0))
        im.save(OUT / f"{name}.webp", quality=90, alpha_quality=100, method=5)
        found[name] = {k: v for k, v in info.items() if k not in ("name", "note") and (k, v) != ("n", 1)}
        print(f"{name}: {info['w']}x{info['h']} points, {(OUT / f'{name}.webp').stat().st_size // 1024} KB")
    return found


def own(name):
    """The strip of a move of drawn.py."""
    size, order = DRAWN[name]
    k = SHOWN * SHARP / size
    frames = []
    while (file := ART / f"{name}_{len(frames)}.png").exists():
        im = Image.open(file).convert("RGBA")
        frames.append(im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS))
    return band(name, frames, [f - 1 for f, ticks in order for _ in range(ticks)])


def dry(name, handed):
    """What to measure the fur in where moves go over into each other: all have to be put right by the same. For those with
    the fish bowl it is the cat as it still sits beside it (behind the glass its fur has another colour), for a move in
    two strips the frames of the first."""
    coat, move = (name.split("-") + [""])[:2]
    first = name[:-4] if name.endswith("-end") else name
    if move in ("cup", "peer"):  # the one goes over into the other in the frame that both begin with
        return handed[name][0][0]
    if move not in ("pour", "bowl") and f"{first}-end" in handed:
        frames = handed[first][0]
        row = Image.new("RGBA", (frames[0].width * len(frames), frames[0].height))
        for i, im in enumerate(frames):
            row.paste(im, (i * im.width, 0))
        return row
    if move not in ("pour", "bowl") or f"{coat}-pour-flow" not in handed:
        return None
    first = handed[f"{coat}-pour-flow"][0][0]
    return first.crop((0, 0, first.width * 2 // 5, first.height))


def known():
    """What moves.js says now: all of its text, where the moves begin and end in it, and the moves."""
    text = (OUT / "moves.js").read_text(encoding="utf-8")
    at = text.index("window.MOVES = ") + len("window.MOVES = ")
    moves, end = json.JSONDecoder().raw_decode(text[at:])
    return text, at, at + end, moves


def said(info):
    """What of a move.json goes into moves.js as it is."""
    return {k: info[k] for k in ("holds", "per", "loop", "phases", "stay", "paces", "marks", "lies", "post", "enter", "leave", "gets", "tips") if info.get(k) is not None} | ({"by": round(info["pace"] / 24, 2)} if info.get("pace") else {})


def some(names):
    """The strips of the staged moves of these names, and their lines of moves.js. The rest of it stays as it is."""
    handed = staged(names)
    then = pairs(handed)
    if missing := [name for name in names if name not in handed]:
        sys.exit(f"nothing was written: no whole art/staging/{missing[0]}/")
    text, at, end, moves = known()
    for name, (frames, info) in handed.items():
        moves[name] = band(name, frames, info["order"], bool(info.get("phases")), info.get("px", SOFT), dry(name, handed)) | said(info)
    for first, second in then.items():
        moves[first]["then"], moves[second]["after"] = second, first
    (OUT / "moves.js").write_text(text[:at] + json.dumps(moves, separators=(",", ":")) + text[end:], encoding="utf-8")


def strips():
    OUT.mkdir(parents=True, exist_ok=True)
    moves, handed = {}, staged()
    then = pairs(handed)
    names = [name for name in DRAWN if name not in handed and name not in SPENT and (ART / f"{name}_0.png").exists()]
    lost = sorted(set(known()[-1]) - set(names) - set(handed)) if (OUT / "moves.js").exists() else []
    if lost and "--drop" not in sys.argv:
        sys.exit(f"nothing was written: moves.js has {len(lost)} moves whose frames are not here ({', '.join(lost[:3])} ...). Name the new ones with --only, or say --drop.")
    with ProcessPoolExecutor(4) as pool:  # packing the pictures tightly is what takes the time
        moves = dict(zip(names, pool.map(own, names)))
        bands = {name: pool.submit(band, name, frames, info["order"], bool(info.get("phases")), info.get("px", SOFT), dry(name, handed)) for name, (frames, info) in handed.items()}
        for name, (_, info) in handed.items():
            moves[name] = bands[name].result() | said(info)
    for first, end in then.items():
        moves[first]["then"], moves[end]["after"] = end, first
    text = "// Written by tools/app_sprites.py. Sizes are screen points; tall is how high each frame's drawing reaches;\n// order is the frame for each tick of a loop. The frames a cat is carried and dropped in also say how far over\n// the bottom edge the drawing starts (low), where its weight is (mid: right of the middle, up) and where its top\n// is (peak: right of the middle). A strip holds eight frames, or n of them where n is given. A move that has\n// holds stays on each place of its order for that many beats, of per seconds each where per is given. phases\n// names the frames of each part of a move, for one that is played by where the cat is and not by the clock.\n// Where cols is given the frames stand in rows of that many, filled from the top left, with px pixels\n// to the point (two where that is not said). stay is a frame at which the cat can be left for as long as one likes.\n// by is how many points the ground goes by under the paws of a walking cat in a twenty-fourth of a second,\n// paces the same by the parts named in phases, but for a second. then names the strip that a move goes on in, and\n// after the one it goes on from: the two are one move, and the second is never played by itself.\n// post is how far right of the middle the post begins that the cat scratches; enter and leave are the frames of its\n// stroke that the stretch before it and the rest after it go over into, and gets the frames of the bat film between which it\n// gets up on its haunches, backwards.\n"
    about = "// Furniture: one picture each, w by h points. hub is what it turns round (right of the left edge, up from the bottom\n// edge), run is how high the track inside the wheel is, perches are [middle, height, width, kind] of the places to lie on,\n// door is the hole of the house [middle, height, half its width, half its height], hang where the pompom hangs from,\n// post the ropes to scratch, the best first: the edge a cat stands at, the lower and the upper end, and -1 for a right edge.\n"
    (OUT / "moves.js").write_text(text + "window.MOVES = " + json.dumps(moves, separators=(",", ":")) + ";\n" + about + "window.PROPS = " + json.dumps(props(), separators=(",", ":")) + ";\n", encoding="utf-8")


def icons():
    """The menu bar icon is the outline of the sitting tabby; the app icon is the tabby at its desk."""
    ICONS.mkdir(parents=True, exist_ok=True)
    sit = Image.open(ART / "tabby-stretch_7.png").convert("RGBA")
    sit = sit.crop(sit.getbbox())
    k = 40 / sit.height
    small = sit.resize((round(sit.width * k), 40), Image.LANCZOS)
    tray = Image.new("RGBA", (44, 44), (0, 0, 0, 0))
    ink = Image.new("RGBA", small.size, (0, 0, 0, 255))
    ink.putalpha(small.getchannel("A"))
    tray.alpha_composite(ink, ((44 - small.width) // 2, 2))
    tray.save(ICONS / "tray.png")

    desk = Image.open(ART / "tabby-code_0.png").convert("RGBA")
    desk = desk.crop(desk.getbbox())
    k = 700 / max(desk.size)
    desk = desk.resize((round(desk.width * k), round(desk.height * k)), Image.LANCZOS)
    big = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    ImageDraw.Draw(big).rounded_rectangle((100, 100, 924, 924), radius=185, fill="#2b3245")
    big.alpha_composite(desk, ((1024 - desk.width) // 2, (1024 - desk.height) // 2 + 20))
    big.save(ICONS / "source.png")
    print(f"icons: {ICONS / 'tray.png'}, {ICONS / 'source.png'}")


def only_props():
    """The furniture and the water that are in art/staging. The line of moves.js about the cats stays as it is, and so
    does what it says of things that are not there."""
    file = OUT / "moves.js"
    head, old = file.read_text(encoding="utf-8").split("window.PROPS = ")
    file.write_text(head + "window.PROPS = " + json.dumps(json.loads(old.strip().rstrip(";")) | props(), separators=(",", ":")) + ";\n", encoding="utf-8")


if __name__ == "__main__":
    if "--props" in sys.argv:
        only_props()
    elif "--only" in sys.argv:
        some([name for name in sys.argv[sys.argv.index("--only") + 1:] if not name.startswith("--")] or sys.exit("--only which?"))
    else:
        strips()
        if "--strips" not in sys.argv:
            icons()
