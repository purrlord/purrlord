#!/usr/bin/env python3
"""How far over the ground the back of a lying cat was drawn, frame by frame: `lies` in moves.js and move.json.

  lies.py            measures every strip in which a cat lies on its back or its side, and writes it down
  lies.py --show     only says what it found

In such a picture a hind paw or the tail is often the lowest thing, and the back is ten points over it. The app lets
the picture down and brings the shade up to it by this much (show() in cats.js). Run it after new strips of these moves
have come in: a new strip has none until then. The films in HIGH are let down too: all of the cat is over the ground in
them, by what `low` says.
"""
import json
import pathlib
import re
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[1]
UI = ROOT / "app/ui/sprites"
ON_ITS_BACK = re.compile(r"^((tabby|calico|cheese|tuxedo)-(roll|tumble|daze|flop|rub)|\w+kit-roll)-flow")
HIGH = ["tuxedo-think-flow"]  # its tail hangs down in the first frames, which put the paws over the ground, and then it is drawn in
BROAD = 0.22  # of the width of the cat: a row filled in one piece for so long is its body, and one below that a paw or the tail
LEAST = 2  # points: less than this is left as it is
UPRIGHT = 1.6  # times as high as the lowest picture: it is still on its feet, and what is over the ground is its belly


def moves():
    text = (UI / "moves.js").read_text()
    at = text.index("window.MOVES = ") + 15
    found, end = json.JSONDecoder().raw_decode(text[at:])
    return text, at, end, found


def longest(row):
    best = n = 0
    for v in row:
        n = n + 1 if v else 0
        best = max(best, n)
    return best


def backs(job):
    name, m = job
    im = Image.open(UI / f"{name}.webp").convert("RGBA")
    cols, rows = m["cols"], -(-m["n"] // m["cols"])
    w, h = im.width // cols, im.height // rows
    solid = np.asarray(im)[..., 3] > 110
    high = []
    for f in range(m["n"]):
        cell = solid[f // cols * h : (f // cols + 1) * h, f % cols * w : (f % cols + 1) * w]
        across = np.where(cell.any(0))[0]
        y = np.where(cell.sum(1) > 3)[0][-1]
        while y > 0 and longest(cell[y]) < BROAD * (across[-1] - across[0] + 1):
            y -= 1
        up = m["tall"][f] > UPRIGHT * min(m["tall"])
        high.append(0 if up else max(0, (h - 1 - y) * m["h"] / h - 1))
    return name, gently(m, high)


def gently(m, high):
    """From one frame to the next it changes by a point at most, and is never more than it was drawn."""
    order = m["order"]
    pairs = list(zip(order, order[1:])) + ([(order[-1], order[0])] if m.get("loop") else [])
    for _ in high:
        for a, b in pairs + [(b, a) for a, b in pairs]:
            high[b] = min(high[b], high[a] + 1)
    return [round(v * 2) / 2 for v in high]


def main():
    text, at, end, found = moves()
    jobs = [(name, m) for name, m in found.items() if m.get("cols") and ON_ITS_BACK.search(name)]
    with ProcessPoolExecutor(3) as pool:
        for name, high in [*pool.map(backs, jobs), *((name, gently(found[name], found[name]["low"][:])) for name in HIGH)]:
            high = [int(v) if v == int(v) else v for v in high] if max(high) >= LEAST else None
            print(f"{name:26}", f"up to {max(high)} over the ground" if high else "on the ground")
            for info, file in ((found[name], None), (None, ROOT / f"art/staging/{name}/move.json")):
                if file and not file.exists():
                    continue
                info = info if file is None else json.loads(file.read_text())
                info.pop("lies", None)
                if high:
                    info["lies"] = high
                if file and "--show" not in sys.argv:
                    file.write_text(json.dumps(info, ensure_ascii=False) + "\n")
    if "--show" not in sys.argv:
        (UI / "moves.js").write_text(text[:at] + json.dumps(found, separators=(",", ":")) + text[at + end :])


if __name__ == "__main__":
    main()
