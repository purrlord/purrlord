/* Catnip. A handful of dry leaf is strewn where the pointer is and falls to the ground. The cats near it prick up
   their ears and come running, sniff at it, and throw themselves down in it: each rolls over, squirms on its back, goes
   over to the other side and rubs its face, again and again until the powder is gone. Where one comes down the leaves
   hop up. Then one of them races along the strip and back, and the others lie dazed for a while, and every cat goes
   back to its seat and does what its session is doing by then. Their tags stay, and change at once. A press on the
   powder or on one of these cats ends it. The rest of the strip lets clicks through all the while. */

const NIP = 20; // s: the powder lies there for this long
const TODDLES = 22; // s: a kitten that would walk for longer than this only looks there
const ITS_GO = 9; // s: and for a kitten that comes late it lies there until it has had this much of it; the grown ones have had enough by then
const SMELLS = 1100; // points: a cat this near to it, sideways, comes
const CROWD = 3; // and so many come from wherever they are: on a wide screen all of them may be far off
const NOSE = 80; // the first cat to each side sits this far from the middle of it, or further if it is wide
const SPACED = 150; // and the next one at least so much further, or as much as the two of them take up
const HEADY = 6; // no more cats than this
/* Every coat has its own way with it. `waits`: how long it looks before it runs, s. `aloof`: the tuxedo then turns its
   back to it for so long, as if it did not care, and after that is the wildest of them. `sniffs` and `rubs`: for how
   long, s. `spins`: how often it goes right over before it stays on its back for a round. `drift`: so far to each side
   of its place that takes it, points. `dazed`: s. */
const HIGHS = {
  tabby: { waits: [0.14, 0.28], sniffs: [0.5, 0.9], spins: 0, drift: 18, rubs: [0.5, 0.9], dazed: [3, 5] },
  calico: { waits: [0.1, 0.22], sniffs: [0.4, 0.8], spins: 0, drift: 18, rubs: [0.5, 0.9], dazed: [3, 6] },
  cheese: { waits: [0.06, 0.14], sniffs: [0.3, 0.5], spins: 1, drift: 20, rubs: [0.4, 0.7], dazed: [4, 7] },
  tuxedo: { waits: [0.2, 0.3], aloof: 2, sniffs: [0.2, 0.4], spins: 2, drift: 26, dazed: [6, 9] },
};
/* A kitten is slower to notice, takes longer over the smell, and then goes for its own tail in between. */
const GIDDY = { waits: [0.3, 0.8], sniffs: [0.8, 1.5], spins: 0, drift: 8, rubs: [0.8, 1.4], dazed: [3, 6], tail: 0.4 };
const SQUIRM = 2.8; // s: a round on its back lasts no longer than this
const RACE = [500, 900]; // points: so far off the one runs that cannot lie still afterwards
/* What was drawn before there were pictures for this: a coat that has none for a part is shown in the first of these it has. */
const SOBER = { sniff: ['groom'], rub: ['pet'], roll: ['flop', 'pet'], daze: ['loaf'] };

let nip = null; // the powder: where it lies, its elements, and until when

/* One part, gone round whole times for about so long, or cut short if it is longer than that. */
const partly = (coat, part) => [part, ...SOBER[part]].map((each) => `${coat}-${each}`).find((name) => drawn(name) || TAKES[name]);
function bout(coat, part, secs, more) {
  const move = partly(coat, part);
  const r = reel(take(move) || finest(move));
  const round = r.seq.length * r.per;
  return { ...r, ms: Math.round((secs * 1000) / round) * round || secs * 1000, loop: true, ...more };
}

/* The film of a cat that throws itself down and rolls right over, <coat>-tumble. It begins and ends crouched, as the
   sniffing does. `phases`: down on to its back, the one frame there in which the rolling begins too, and up again on
   the other side. */
const tumbles = (coat) => (TAKES[`${coat}-tumble`] || []).find((name) => MOVES[name].phases?.up);

/* All it is shown in as long as the powder lies there: they are held, or they would be read again every other second. */
const highs = (coat) => [...['sniff', 'roll', 'rub'].map((part) => partly(coat, part)).map((move) => TAKES[move]?.[0] || finest(move)), tumbles(coat)].filter(Boolean);

/* How far a cat reaches to either side of where it sits, at its widest: its tail lies out behind it when it rolls. */
function breadth(coat) {
  const moves = Object.keys(SOBER).map((part) => partly(coat, part));
  return Math.max(...[...moves.flatMap((move) => TAKES[move] || [finest(move)]), ...highs(coat)].map((name) => MOVES[name].w / 2)) + HIGHS[coat].drift;
}

function strew(cat, now) {
  if (nip) sweep('again');
  const [px, ph] = last ? [last.x, over(last.y)] : [cat.x, 160];
  const up = calm ? cat.up : 0; // with less movement nobody goes anywhere: it is put down before the one that was asked
  const x = calm ? cat.where(now) + (cat.flip ? -1 : 1) * NOSE : within(px);
  const mine = (nip = { x, up, since: now, lasts: NIP, els: [] });
  const mates = new Set(kin(cat));
  const back = (each) => each.busy === 'home' && !each.sport?.air; // on the way back from a game: it turns round
  const free = (each) => each.state && each.state !== 'gone' && !each.held && !each.hung && !each.arc && (!each.busy || back(each)) && !each.body.classList.contains('out');
  const off = (each) => Math.abs((each.sport ? each.sport.x : each.where(now)) - x);
  const others = [...cats.values()].filter((each) => each !== cat && free(each));
  others.sort((a, b) => mates.has(b) - mates.has(a) || off(a) - off(b)); // its kin first, and then the nearest
  const sides = [-1, 1].map((side) => ({ side, many: 0, far: 0, wide: 0 })); // how many sit there, how far off the last of them, and how wide that is
  const come = calm ? [cat] : [cat, ...others.filter((each, i) => i < CROWD || off(each) <= SMELLS)].slice(0, HEADY);
  const heaps = [[0, 1]]; // where powder lies, and how much
  come.forEach((each, i) => {
    const walks = !calm && young(each.coat) ? off(each) / toddle(each.coat).speed : 0; // s
    if (walks > TODDLES) return void gazes(each, mine, now);
    if (walks) mine.lasts = Math.max(mine.lasts, walks + ITS_GO);
    const wide = breadth(each.coat);
    const { drift } = HIGHS[each.coat];
    const lane = (to) => (calm ? to : clamp(to, within(0) + drift, within(Infinity) - drift)); // where it can go over to both sides
    const open = sides.map((one) => ({ one, off: one.side * (one.many ? one.far + Math.max(SPACED, 0.9 * (one.wide + wide)) : Math.max(NOSE, wide - 10)) })) // tails may touch
      .filter(({ off }) => lane(x + off) === x + off);
    if (!open.length && i) return; // there is no room for it
    const way = ({ off }) => Math.abs(x + off - each.x);
    const { one, off: to } = open.sort((a, b) => (Math.abs(a.one.many - b.one.many) > 1 ? a.one.many - b.one.many : way(a) - way(b)))[0] || { off: lane(x) - x }; // on its own side, unless two more sit there
    if (one) Object.assign(one, { many: one.many + 1, far: Math.abs(to), wide });
    if (Math.abs(to) > NOSE + 20 && !calm) heaps.push([to - Math.sign(to) * NOSE, 0.7]);
    if (each.sport) retire(each, now);
    each.rouse(now, 'nip');
    each.script = calm ? tipsy(each, mine) : high(each, mine, x + to);
    each.next(now);
  });
  strews(mine, px, ph, heaps);
  mine.timer = setTimeout(() => sweep('over'), mine.lasts * 1000);
  say({ cat: cat.id, coat: cat.coat, treat: 'nip', cats: come.length });
}

/* The leaves fall from the hand and lie down in heaps. */
function strews(mine, px, ph, heaps) {
  const { w, h } = PROPS['prop-catnip'];
  const floor = window.innerHeight - GROUND - mine.up;
  const add = (className, style) => {
    const el = document.createElement('div');
    el.className = className;
    Object.assign(el.style, style);
    mine.els.push(el);
    stage.append(el);
    return el;
  };
  const bag = add('pouch fresh', { left: `${mine.x - w * 0.36 - 46}px`, top: `${floor - 44}px` }); // tipped over beside it, behind the cats
  void bag.offsetWidth;
  bag.classList.remove('fresh');
  for (const [off, size] of heaps) {
    const el = add('nip fresh', { width: `${w}px`, height: `${h}px`, left: `${mine.x + off - w / 2}px`, top: `${floor - h + 3}px`, scale: String(size) });
    void el.offsetWidth; // so that it fades in from clear
    el.classList.remove('fresh');
    if (calm) continue;
    for (let i = 0; i < 9; i++) {
      const leaf = add('leaf', { left: `${px}px`, top: `${floor - ph}px`, backgroundPosition: `${-rand(30, w - 40).toFixed(0)}px -3px`, animationDelay: `${rand(0, 380).toFixed(0)}ms` });
      leaf.style.setProperty('--dx', `${(mine.x + off - px + rand(-0.45, 0.45) * w * size).toFixed(0)}px`);
      leaf.style.setProperty('--dy', `${Math.max(0, ph - mine.up - 4).toFixed(0)}px`);
      leaf.style.setProperty('--mid', rand(0.05, 0.55).toFixed(2)); // how far down it is halfway: they do not come down in a row
    }
  }
  setTimeout(() => {
    for (const el of mine.els) if (el.className === 'leaf') el.remove();
  }, 1200);
}

const faces = (cat, x) => x < cat.x; // which way it is turned to look there

/* As fast as it can, however short the way is. */
const rush = (cat, to) => ({ ...sprint(cat.coat), to });

/* A cat and the powder. `mine` is that powder: another is not the same. */
function* high(cat, mine, to) {
  const way = HIGHS[cat.coat];
  const along = highs(cat.coat);
  const there = () => nip === mine && cat.state !== 'gone' && (young(cat.coat) || performance.now() - mine.since < NIP * 1000);
  const look = (secs, away) => ({ ...acts(cat.coat, 'look'), loop: true, ms: secs * 1000, flip: faces(cat, mine.x) !== Boolean(away), ahead: along[0], along });
  yield look(rand(...way.waits));
  if (way.aloof) {
    yield look(way.aloof * 0.55, true);
    yield look(way.aloof * 0.2); // once it glances round
    yield look(way.aloof * 0.25, true);
  }
  if (cat.up) yield { ...hop(cat, { x: within(cat.x + (Math.sign(to - cat.x) || 1) * (cat.up > 90 ? 104 : 150)), up: 0 }), along };
  if (Math.abs(cat.x - to) > 3) yield { ...rush(cat, to), ahead: along[0], along };
  const nosy = young(cat.coat) && sniffs(cat);
  if (nosy) yield* nosy('all', faces(cat, mine.x), there);
  else if (there()) yield bout(cat.coat, 'sniff', rand(...way.sniffs), { flip: faces(cat, mine.x), ahead: along.at(-1), along });
  if (young(cat.coat) && there()) yield* tricks(cat, 'topple', faces(cat, mine.x)); // over it goes
  yield* rolling(cat, mine, there, along);
  if (young(cat.coat) && cat.state !== 'gone') yield* tricks(cat, 'blank', faces(cat, mine.x));
  if (cat.state !== 'gone' && !mine.racer && legs(cat.coat)) {
    mine.racer = cat; // the first that is done with it
    yield* races(cat);
  } else if (cat.state !== 'gone') yield bout(cat.coat, 'daze', rand(...way.dazed), { flip: faces(cat, mine.x) });
  yield* rested(cat);
}

/* A kitten and the powder, <kitten>-sniff: it sniffs until it has to sneeze, which gives it a turn, and then pats at the
   powder. `all` is the film from its beginning, `pat` only that. Its leaves fly when it sneezes and when it pats. */
function sniffs(cat) {
  const film = take(`${cat.coat}-sniff`);
  const { phases } = MOVES[film] || {};
  if (!phases?.pat) return null;
  return function* (part, flip, there) {
    const { seq } = reel(film);
    const from = part === 'pat' ? seq.indexOf(phases.pat[0]) : 0;
    const [sneeze, pat] = [seq.lastIndexOf(phases.sneeze.at(-1)) + 1, seq.indexOf(phases.pat[0])];
    const flies = [Math.round(sneeze * 0.85), Math.round(pat + (seq.length - pat) * 0.3)];
    const cuts = [0, flies[0], sneeze, pat, flies[1], seq.length];
    for (const [i, a] of cuts.slice(0, -1).entries()) {
      if (a < from || !there()) continue;
      if (flies.includes(a)) kick(nip, cat.x + (flip ? -36 : 36), 0, 4); // not before it comes to that: it may be called away
      yield shots(film, seq.slice(a, cuts[i + 1]), { flip });
    }
  };
}

/* Down on its back, a round of squirming twice as fast as it was filmed, over to the other side, and its face in it for a
   moment. Every time it goes over it gets to the other side of its place. Until there is a film of a coat going over
   it squirms on this side and then on that. */
function* rolling(cat, mine, there, along) {
  const way = HIGHS[cat.coat];
  const at = cat.x;
  const film = tumbles(cat.coat);
  const move = partly(cat.coat, 'roll');
  const r = reel(take(move) || finest(move));
  const round = (r.per === REEL ? r.seq.filter((_, i) => i % 2 === 0) : r.seq).slice(0, (SQUIRM * 1000) / r.per);
  const flip = faces(cat, mine.x);
  let side = flip ? -1 : 1; // first towards the powder
  const over = (seq, set) => {
    const to = within(at + side * way.drift);
    side = -side;
    return { per: REEL, ease: 'ease-in-out', flip, ...set, seq, to, ms: seq.length * (set.per || REEL), along };
  };
  while (there()) {
    if (film) {
      const { down, back, up } = MOVES[film].phases;
      for (let n = way.spins; n > 0 && there(); n--) {
        kick(mine, cat.x + side * way.drift, down.length * REEL);
        yield over([...down, ...back, ...up], { move: film });
      }
      kick(mine, cat.x + side * way.drift, down.length * REEL * 0.7);
      yield over(down, { move: film, ease: 'ease-out', ahead: r.move });
      yield { ...r, seq: round, flip, along };
      kick(mine, cat.x + side * way.drift, up.length * REEL * 0.35);
      yield over(up, { move: film });
    } else {
      const half = Math.ceil(round.length / 2);
      for (const each of [flip, !flip]) {
        kick(mine, cat.x + side * way.drift, 120);
        yield over(round.slice(0, half), { ...r, ease: 'ease-out', flip: each });
        if (there()) yield { ...r, seq: round.slice(half), flip: each, along };
        if (!there()) break;
      }
    }
    const nosy = young(cat.coat) && sniffs(cat);
    if (nosy) yield* nosy('pat', flip, there);
    else if (way.rubs && there()) yield bout(cat.coat, 'rub', rand(...way.rubs), { flip, along });
    if (way.tail && there() && Math.random() < way.tail) yield* tricks(cat, 'tail', flip);
  }
}

/* The leaves where a cat comes down hop up and lie down again, `wait` ms from now. */
function kick(mine, x, wait, many = 8) {
  if (nip !== mine || calm) return;
  const floor = window.innerHeight - GROUND - mine.up;
  const up = [];
  for (let i = 0; i < many; i++) {
    const el = document.createElement('div');
    el.className = 'leaf hops';
    Object.assign(el.style, { left: `${(x + rand(-64, 64)).toFixed(0)}px`, top: `${floor - 2}px`, backgroundPosition: `${-rand(30, 72).toFixed(0)}px -3px`, animationDelay: `${(wait + rand(0, 90)).toFixed(0)}ms` });
    el.style.setProperty('--dx', `${rand(-26, 26).toFixed(0)}px`);
    el.style.setProperty('--dy', `${-rand(20, 60).toFixed(0)}px`);
    stage.append(el);
    up.push(el);
  }
  mine.els.push(...up);
  setTimeout(() => {
    mine.els = mine.els.filter((el) => !up.includes(el));
    for (const el of up) el.remove();
  }, wait + 800);
}

/* Off along the strip to where there is more room, round, and back to where it was. */
function* races(cat) {
  const from = cat.x;
  const side = from < width() / 2 ? 1 : -1;
  const to = within(from + side * rand(...RACE));
  yield rush(cat, to);
  const film = best(`${cat.coat}-skid`);
  const { brake, slide, turn, off } = MOVES[film]?.phases || {};
  if (off) { // it slides on, turns, and pushes off the other way: by then it is drawn the other way round
    const flip = side < 0;
    const part = (seq, by, ease) => ({ move: film, seq, per: REEL, ms: seq.length * REEL, to: within(cat.x + side * by), ease, flip });
    yield part([...brake, ...slide], 70, 'ease-out');
    yield part(turn, 0);
    yield part(off.slice(0, 5), -50, 'ease-in');
  }
  yield rush(cat, from);
}

/* With less movement there is only the one that was asked, and it stays where it is. */
function* tipsy(cat, mine) {
  const flip = faces(cat, mine.x);
  for (let i = 0; nip === mine && cat.state !== 'gone'; i++) yield bout(cat.coat, i % 2 ? 'rub' : 'sniff', 5, { flip });
  yield bout(cat.coat, 'daze', 3, { flip });
  yield* rested(cat);
}

/* The powder goes. If somebody ended it, the cats leave off at once and go back, not all in the same moment. */
function sweep(why, now = performance.now()) {
  const mine = nip;
  nip = null;
  if (mine) {
    clearTimeout(mine.timer);
    for (const el of mine.els) el.classList.add('gone');
    setTimeout(() => mine.els.forEach((el) => el.remove()), 900);
    say({ nip: why, ms: Math.round(now - mine.since) });
  }
  if (why === 'over') return;
  const gone = [...cats.values()].filter((cat) => cat.busy === 'nip');
  if (!mine && !gone.length) return;
  for (const cat of gone) {
    cat.script = sobers(cat, why === 'hidden' || calm ? 0 : rand(0.05, 0.6));
    if (cat.arc) continue; // when it has landed
    cat.x = cat.where(now);
    cat.put(cat.x);
    cat.step = null;
    cat.next(now);
  }
  near = undefined;
  point(last);
  poke();
}

function* sobers(cat, wait) {
  if (wait) yield { ...acts(cat.coat, 'look'), loop: true, ms: wait * 1000 };
  yield* rested(cat);
}

/* Whether a point of the strip is on the powder. */
function atNip(x, y) {
  if (!nip) return false;
  const { w, h } = PROPS['prop-catnip'];
  return Math.abs(x - nip.x) <= w / 2 && Math.abs(over(y) - nip.up - h / 2) <= h / 2 + 5;
}
