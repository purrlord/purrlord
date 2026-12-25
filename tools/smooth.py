"""How evenly the frames of each strip follow one another.

    python3 tools/smooth.py [name…]      needs Pillow and numpy

A frame that lies halfway between its neighbours is part of a movement; one that does not is a twitch.  For every
strip this prints the share of the change from frame to frame that is twitching (0.5 to 0.7 is a smooth film, 0.8 and
more are frames drawn one by one) and the worst places, as frames of the strip.  Look at those before a strip goes in.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

UI = Path(__file__).resolve().parent.parent / 'app' / 'ui' / 'sprites'
text = (UI / 'moves.js').read_text(encoding='utf-8')
MOVES = json.JSONDecoder().raw_decode(text[text.index('window.MOVES = ') + 15:])[0]


def measure(name):
    move = MOVES[name]
    sheet = np.asarray(Image.open(UI / f'{name}.webp').convert('RGBA')).astype(np.float32)
    cols, rows = move['cols'], -(-move['n'] // move['cols'])
    h, w = sheet.shape[0] // rows, sheet.shape[1] // cols
    cells = []
    for f in range(move['n']):
        a = sheet[f // cols * h:(f // cols + 1) * h, f % cols * w:(f % cols + 1) * w]
        cells.append(np.dstack([a[..., :3].mean(-1) * a[..., 3] / 255, a[..., 3]]))
    held = move.get('holds') or [1] * len(move['order'])
    run = [f for i, f in enumerate(move['order']) if not i or f != move['order'][i - 1]]
    if len(run) < 5:
        return name, 0, 0, []
    twitch, change = [], []
    for a, b, c in zip(run, run[1:], run[2:]):
        twitch.append(np.abs(cells[b] - (cells[a] + cells[c]) / 2).mean())
        change.append((np.abs(cells[b] - cells[a]).mean() + np.abs(cells[c] - cells[b]).mean()) / 2)
    usual = np.median(twitch) + 0.3
    worst = sorted(((round(float(t / usual), 1), run[i + 1]) for i, t in enumerate(twitch) if t > 2.5 * usual), reverse=True)
    return name, round(float(np.sum(twitch) / max(1e-6, np.sum(change))), 2), round(float(np.mean(twitch)), 1), worst


if __name__ == '__main__':
    names = sys.argv[1:] or [n for n, m in MOVES.items() if m.get('cols')]
    with ProcessPoolExecutor(4) as pool:
        found = sorted(pool.map(measure, names, chunksize=4), key=lambda r: -r[1] * r[2] ** 0.5)
    for name, share, size, worst in found:
        print(f'{name:32} {share:.2f}  {size:5.1f}  {worst[:4]}')
