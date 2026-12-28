#!/usr/bin/env python3
"""Runs app/ui/test.mjs with several seeds, on a copy, so that nobody's changes get in the way meanwhile.

    python3 tools/seeds.py [checkout] [seed ...]

However many people do this at a time, no more than SLOTS tests run on this computer. Whoever puts a build together
sets FIRST=1 and does not wait: two more run for that.
"""
import fcntl, os, pathlib, re, shutil, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor

SLOTS = 4
FIRST = [100, 101] if os.environ.get('FIRST') else None
args = sys.argv[1:]
root = pathlib.Path(args.pop(0) if args and not args[0].isdigit() else pathlib.Path(__file__).parent.parent).resolve()
seeds = [int(a) for a in args] or [7, 11, 12, 13, 14, 15, 17, 18]
ui = root / 'app/ui'
top = pathlib.Path(tempfile.mkdtemp(prefix='cat-seeds-'))
work = top / 'app/ui'
work.mkdir(parents=True)
(top / 'site').symlink_to(root / 'site') # the test looks at the demo's style sheet too
for f in ui.iterdir():
    if f.is_file():
        shutil.copy2(f, work / f.name)
for folder in ('sprites', 'large', 'keeps', 'stills', 'words'):
    (work / folder).symlink_to(ui / folder)
text = (work / 'test.mjs').read_text()
assert text.count('let seed = 7;') == 1


def slot():
    while True:
        for i in FIRST or range(SLOTS):
            f = open(f'/tmp/purrlord-test-{i}.lock', 'w')
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                return f
            except BlockingIOError:
                f.close()
        time.sleep(0.3)


def run(seed):
    name = f't{seed}.mjs'
    (work / name).write_text(text.replace('let seed = 7;', f'let seed = {seed};'))
    lock = slot()
    began = time.time()
    try:
        p = subprocess.run(['nice', 'node', name], cwd=work, capture_output=True, text=True)
    finally:
        lock.close()
    why = re.search(r'\w*Error[^\n]*', p.stderr)
    line = re.search(rf'{name}:(\d+)', p.stderr)
    print(f'seed {seed}: ' + (f'ok, {time.time() - began:.0f} s' if p.returncode == 0 else f'FAILED at line {line and line[1]}: {(why[0] if why else p.stderr[-300:])[:260]}'), flush=True)
    return p.returncode == 0


with ThreadPoolExecutor(SLOTS) as pool:
    good = list(pool.map(run, seeds))
shutil.rmtree(top)
print(f'{sum(good)} of {len(good)} ok')
sys.exit(not all(good))
