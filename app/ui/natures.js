/* What a cat is like. Each has one of six natures, whatever its coat and its age, and keeps it (family.js). Its nature says how it plays, what it makes of catnip and water, what it likes to do when it rests, and
   which small things of its own it does now and then. It says nothing about work: a cat at work, one that calls you and one
   that shoves a mug do so alike, or nobody could tell what a session is doing.

   `plays`: how it goes after a toy. `looks`: how long it looks before it comes. `keen`: how often it takes a chance to
   jump, and `dares`: how often it tries at a toy that is out of reach. `crouch`: how long it is set to jump from where it
   stands. `rests`: how long after a jump before the next. `most`: how high its middle comes. `fleet`: its share of
   the top speed. `sets`: it never jumps out of a run, only when it has stopped and crouched. `ground`: a toy on the
   ground is what it is after. `aloof`: it looks away until it comes. `glee`: how it bounces after a toy as a kitten, where
   that is not as GLEE says. Every one of them does bounce.

   `highs`: its way with catnip. `waits`: how long it looks before it runs, s. `aloof`: it then turns its back to it for so
   long, as if it did not care. `sniffs` and `rubs`: for how long, s. `spins`: how often it goes right over before it stays
   on its back for a round. `dazed`: s.

   `claws`: how it sharpens them. `leans` is how long it stays stretched, `bouts` the rounds of strokes at a time, `calm` the
   pause after each of them, both in seconds; `quick` how much faster than filmed it strokes.

   `wheel`: how it is in there: s at a walk, at a canter and flat out, how often it runs flat out at all, and how often it
   stops for a while after a round.

   `wet`: how many of its kind are fond of water. `shy`: how many ms later than usual the first heart comes when it is petted.
   `likes` and `minds`: what it does more and less often than others, by the name of the picture, the piece of furniture
   or the prank. `airs`: what only it does, see AIRS, and `kit` what it does instead as a kitten. */
const NATURES = {
  tease: { // does not let on that it likes you, and looks whether you are looking
    plays: { looks: [0.7, 1.1], keen: 0.85, dares: 0.6, crouch: [0.3, 0.5], rests: [0.9, 1.8], most: 300, fleet: 0.95, aloof: true,
      glee: { reach: 650, pause: [0.8, 1.6], trips: 0.2, bored: 0.25 } }, // looks away, comes last, and jumps the highest
    highs: { waits: [0.2, 0.3], aloof: 2, sniffs: [0.2, 0.4], spins: 2, dazed: [6, 9] }, // and then it is the wildest of them
    claws: { leans: 0.8, bouts: [3, 3], calm: 2.4 }, // takes its time, and looks whether you see it
    wheel: { walk: [10, 20], trot: [4, 8], dash: [2, 3.5], wild: 0.15, halts: 0.5 },
    wet: 0.1, shy: 2600,
    likes: ['groom', 'tower', 'scratch', 'blank'], minds: ['wheel', 'flop', 'topple'],
    airs: ['rump', 'huff'], kit: ['rump'],
  },
  lovebug: { // is there before you have called
    plays: { looks: [0.1, 0.2], keen: 0.65, dares: 0.2, crouch: [0.35, 0.5], rests: [0.6, 1.3], most: 250, fleet: 1,
      glee: { trips: 0.45 } }, // comes at once, but not for the toy
    highs: { waits: [0.06, 0.14], sniffs: [0.3, 0.6], spins: 1, rubs: [0.6, 1], dazed: [4, 7] },
    claws: { leans: 0.5, bouts: [3, 3], calm: 1.2 },
    wheel: { walk: [6, 12], trot: [5, 10], dash: [2, 4], wild: 0.3, halts: 0.45 },
    wet: 0.5, shy: -400,
    likes: ['flop', 'loaf', 'floor', 'topple', 'blink', 'tilt', 'teddy', 'belly'], minds: ['tower', 'wheel', 'walk', 'poke'],
    airs: ['greet', 'beg'], kit: ['snug'],
  },
  lookout: { // has to see what that is, from here
    plays: { looks: [0.25, 0.45], keen: 0.8, dares: 0.3, crouch: [0.55, 0.8], rests: [0.8, 1.6], most: 295, fleet: 0.95, sets: true,
      glee: { reach: 950, burst: [0.8, 1.6], pause: [0.8, 1.4], trips: 0.15, turns: 0.2, bored: 0.05 } }, // stalks it for long, and jumps once and well
    highs: { waits: [0.14, 0.28], sniffs: [0.5, 0.9], spins: 0, rubs: [0.5, 0.9], dazed: [3, 5] },
    claws: { leans: 0.6, bouts: [4, 4, 4], calm: 0.8 }, // like clockwork
    wheel: { walk: [4, 8], trot: [7, 14], dash: [3, 6], wild: 0.5, halts: 0.35 },
    wet: 0.3, shy: 0,
    likes: ['walk', 'tower', 'bowl', 'peek', 'poke', 'tilt', 'box'], minds: ['sleep', 'wheel', 'flub'],
    airs: ['meer', 'hide'], kit: ['meer'],
  },
  rascal: { // anything that moves is a game, and so is what does not
    plays: { looks: [0.15, 0.25], keen: 0.95, dares: 0.5, crouch: [0.3, 0.4], rests: [0.1, 0.4], most: 270, fleet: 1,
      glee: { fleet: 0.48, reach: 1000, burst: [2, 3.6], pause: [0.3, 0.7], bursts: [3, 6], tired: [1.5, 3], trips: 0.45, turns: 0.5, bored: 0.04 } }, // first there, and jumps the most
    highs: { waits: [0.06, 0.14], sniffs: [0.3, 0.5], spins: 1, rubs: [0.4, 0.7], dazed: [4, 7] },
    claws: { leans: 0.2, bouts: [2, 2, 3], calm: 0.3, quick: 1.3 }, // can't get enough of it
    wheel: { walk: [2, 4], trot: [4, 8], dash: [6, 12], wild: 0.85, halts: 0.25 },
    wet: 1, shy: 0,
    likes: ['walk', 'wheel', 'scratch', 'pompom', 'flub', 'tail', 'poke', 'phone', 'teddy', 'box'], minds: ['sleep', 'loaf', 'groom', 'tower', 'blank'],
    airs: ['crab'], kit: ['crab'],
  },
  lounger: { // it is too far from here
    plays: { looks: [0.4, 0.7], keen: 0.4, dares: 0.1, crouch: [0.3, 0.45], rests: [0.8, 1.6], most: 230, fleet: 0.9, ground: true,
      glee: { fleet: 0.34, reach: 500, burst: [0.7, 1.4], pause: [1, 2], bursts: [1, 2], tired: [5, 8], trips: 0.3, turns: 0.3, bored: 0.4 } }, // takes what falls to the ground
    highs: { waits: [0.1, 0.22], sniffs: [0.4, 0.8], spins: 0, rubs: [0.5, 0.9], dazed: [5, 9] },
    claws: { leans: 2.2, bouts: [3, 4], calm: 1 }, // is there for the stretch
    wheel: { walk: [5, 10], trot: [6, 12], dash: [3, 5], wild: 0.4, halts: 0.4 },
    wet: 0.1, shy: 0,
    likes: ['sleep', 'loaf', 'tower', 'bowl', 'blank', 'blink', 'teddy', 'belly', 'box'], minds: ['walk', 'wheel', 'pompom', 'groom', 'flub', 'tail'],
    airs: ['splat'], kit: ['nod'],
  },
  neatnik: { // has just washed
    plays: { looks: [0.35, 0.6], keen: 0.65, dares: 0.15, crouch: [0.45, 0.65], rests: [0.9, 1.7], most: 260, fleet: 0.95, sets: true,
      glee: { fleet: 0.4, trips: 0.1, turns: 0.15, bored: 0.15 } }, // only jumps when it is sure
    highs: { waits: [0.2, 0.35], sniffs: [0.7, 0.95], spins: 0, rubs: [0.4, 0.7], dazed: [2, 3.5] },
    claws: { leans: 0.6, bouts: [3, 3, 3], calm: 1.4 },
    wheel: { walk: [6, 12], trot: [6, 11], dash: [2, 4], wild: 0.25, halts: 0.4 },
    wet: 0, shy: 0,
    likes: ['groom', 'peek', 'phone'], minds: ['flop', 'bowl', 'topple', 'poke'],
    airs: ['leg', 'sock'], kit: ['wash'],
  },
};
/* Before there were natures each coat had some of this. A cat from then begins with the nature that is most like it. */
const KINDRED = { tabby: 'lookout', calico: 'lounger', cheese: 'rascal', tuxedo: 'tease', black: 'lovebug', gray: 'lookout', white: 'neatnik' };

/* The nature of a cat that moves in, or of a guest: one there is least of on the strip, and then in the house. */
function natured() {
  const kinds = Object.keys(NATURES);
  const fewest = (list, count) => list.filter((kind) => count(kind) === Math.min(...list.map(count)));
  const out = (kind) => [...cats.values()].filter((each) => each.nature === kind && each.state !== 'gone').length;
  return any(fewest(fewest(kinds, out), (kind) => family.cats.filter((each) => each.nature === kind).length));
}

/* How it goes after a toy. A kitten does it as a kitten can: it is slow to jump, comes neither high nor far, and has not
   learned to look away. */
function playful(cat) {
  const { plays } = NATURES[cat.nature];
  return young(cat.coat) ? { ...plays, crouch: [0.4, 0.8], rests: [0.8, 2], most: 112, fleet: toddle(cat.coat).speed / FLEET, sets: true, aloof: false } : plays;
}
const heady = (cat) => (young(cat.coat) ? GIDDY : NATURES[cat.nature].highs);

/* What it is like has changed, and it is after a toy. */
function replays(cat) {
  if (!cat.sport) return;
  cat.sport.ways = playful(cat);
  if (young(cat.coat)) Object.assign(cat.sport, fresh(gleeful(cat)));
}

/* How much more often than another cat it does this: it still does everything now and then. */
const LIKED = 1.5;
const MINDED = 0.5;
const taste = (cat, what) => (NATURES[cat.nature].likes.includes(what) ? LIKED : NATURES[cat.nature].minds.includes(what) ? MINDED : 1);

/* One of these by chance, those it likes more often. `what`: the name each goes by. */
function inclined(cat, list, what = (each) => each) {
  let at = Math.random() * list.reduce((sum, each) => sum + taste(cat, what(each)), 0);
  return list.find((each) => (at -= taste(cat, what(each))) < 0) ?? list.at(-1);
}

/* What only cats of one nature do: a film <coat>-<air>-flow, played once, now and then while its session rests. `after`: it
   may be what comes of something else too, and how likely that is: of being petted (pet), of a game (play), of catnip (nip)
   and of water (water), before a nap (bed) and after one (nap), or when it has just come (comes). `only` then, and never out of the blue. `stays`: so many s in
   the frame in which it can be left, where the film has one. A cat of which there is no such film does without. */
const ODDS = 1 / 3;
const AIRS = {
  rump: { after: { pet: 0.75 }, stays: [2, 4] }, // turns its back on you when you stop, and looks round for you
  huff: { after: { play: ODDS }, stays: [1, 2] }, // is not looking. It has one eye on you
  greet: { after: { comes: 0.75, nap: ODDS, play: ODDS } }, // tail up like a question mark, two steps nearer
  beg: { after: { pet: ODDS }, only: true }, // taps for more
  meer: { after: { play: ODDS }, stays: [1, 2.5] }, // stands up to see farther
  hide: { after: { water: ODDS, nap: ODDS }, stays: [2, 5] }, // paws before its face, and peeps
  crab: { after: { play: ODDS } }, // sideways, with its back up
  splat: { after: { bed: ODDS, pet: ODDS, play: ODDS }, stays: [15, 40] }, // flat on the ground, its hind legs out behind it
  leg: { after: { pet: ODDS, play: ODDS, nap: ODDS }, stays: [1.5, 3] }, // one leg up, and looks at you with its tongue out
  sock: { after: { water: 0.75, nip: ODDS }, only: true }, // shakes a wet paw
  snug: { after: { pet: ODDS } },
  nod: {},
  wash: { after: { pet: ODDS, play: ODDS } },
  blink: { after: { pet: ODDS } }, // looks at you and slowly shuts its eyes
  phone: { stays: [4, 11] }, // a telephone comes up, and it listens for a while
};
const ALIKE = ['blink', 'phone']; // every grown cat does these, some more often, and rather one of its own if there is one for that moment
const SELDOM = [90, 180]; // s from one to the next: it does the next when it is done with what it is at, which makes it two to four minutes
const STALE = 90000; // ms: and the same one never sooner than this, whoever it is that does it
const aired = {}; // which -> when it was last done
const WIDE = 170; // points: a picture that is wider than this wants room on both sides
let airer = null; // the cat that is at it, one at a time, and the script it does it in

/* It is at it still, and was not called away. */
function airing() {
  const { cat, script } = airer || {};
  return cat && cat.script === script && cats.get(cat.id) === cat && !(cat.held || cat.hung || cat.busy || cat.sport || cat.arc) ? cat : null;
}

/* How far a film takes it, in points to the side it faces. */
function goesBy(film) {
  const { order, phases = {}, paces = {}, marks, then } = MOVES[film];
  if (marks) return marks.at(-1) + (then ? goesBy(then) : 0);
  return order.reduce((sum, frame) => sum + ((paces[Object.keys(phases).find((each) => phases[each].includes(frame))] || 0) * REEL) / 1000, 0);
}

/* So far it can go on that side, and no farther than it wants: up to the next one, and not beyond the edge of the screen. */
const space = (cat, side, by) => clamp(Math.min(leeway(cat, side) - CLOSE, side < 0 ? cat.x - NEAR : width() - NEAR - cat.x), 0, by);

/* Whether it could do that where it is. Up on the tower that takes a board that is wide enough, room over its head, and
   something it does on the spot. On the ground nobody is to be in the way. Where it hops along it does so on the spot if
   there is no room, see `enacts`. */
function airs(cat, move) {
  const name = `${cat.coat}-${move}`;
  if (!TAKES[name] || (tight() && !here(name))) return false;
  const [film] = TAKES[name];
  const by = Math.abs(goesBy(film));
  if (cat.on) return !by && aloft(cat.on, name);
  const [left, right] = [leeway(cat, -1), leeway(cat, 1)];
  const { w, marks } = MOVES[film];
  return !cat.up && (w <= WIDE || Math.min(left, right) >= (w + BODY) / 2) && (!by || marks || Math.max(space(cat, -1, by), space(cat, 1, by)) >= by);
}

/* One of the things only it does, if this is the time for that: `after` something, or by itself. What a kitten does by
   itself is in a file of its own, romps.js, which also says how. `mine`: only what its nature has. Says whether it did. */
function* flaunts(cat, after, mine = false) {
  const now = performance.now();
  cat.airy ??= now + rand(0, SELDOM[1]) * 1000; // not all of them at the same time
  const kit = young(cat.coat);
  if (kit && !after && !mine) return false;
  if ([...cats.values()].some(romping)) return false; // one at a time, whoever it is
  if (calm || paused || cat.state !== 'rest' || (!after && now < cat.airy) || airing() || menu?.cat === cat) return false;
  const { airs: own, kit: small } = NATURES[cat.nature];
  const fit = (list) => list.filter((move) => (after ? Math.random() < (AIRS[move].after?.[after] || 0) * taste(cat, move) : !AIRS[move].only) && now - (aired[move] ?? -Infinity) >= STALE && airs(cat, move) && (!kit || inclination(cat, move) > 0));
  let could = fit(kit ? small : own);
  if (!mine && !kit && (!could.length || (!after && Math.random() < ODDS))) could = [fit(ALIKE), could].find((list) => list.length) || [];
  if (!could.length) return false;
  yield* enacts(cat, inclined(cat, could.length > 1 ? could.filter((move) => move !== cat.air) : could));
  return true;
}
function* enacts(cat, move) {
  const now = performance.now();
  airer = { cat, script: cat.script };
  cat.air = move;
  aired[move] = now;
  say({ cat: cat.id, nature: cat.nature, air: move });
  const name = `${cat.coat}-${move}`;
  const [film] = TAKES[name];
  const how = young(cat.coat) ? ROMPS[move] : null;
  if (how) yield* how.does(cat);
  else if (goesBy(film)) {
    const by = goesBy(film);
    const [left, right] = [-1, 1].map((side) => space(cat, side, Math.abs(by)));
    const lefts = left === right ? Math.random() < 0.5 : left > right;
    yield* acting(cat, name, lefts !== by < 0, false, Math.max(left, right) / Math.abs(by));
    yield* goes(cat, cat.home);
    cat.flip = false;
  } else yield* through(name, rand(...(AIRS[move].stays || [0.3, 0.6])), [], { flip: cat.flip });
  airer = null;
  cat.airy = performance.now() + rand(...SELDOM) * 1000;
}

/* It leaves off in the middle: somebody clicked it or asked for its menu, or nobody sees it any more. */
function sobered(cat, now) {
  if (cat && airing() === cat) again(cat, now);
}

/* Another nature, chosen in its menu. Everything else about it stays as it is. If it has nothing to do it shows what it is
   like now. */
function tempers(cat, kind, now) {
  if (cat.nature === kind) return;
  cat.self.nature = kind;
  saves();
  replays(cat);
  cat.airy = 0;
  say({ cat: cat.id, nature: kind });
  const free = cat.state === 'rest' && !(cat.held || cat.hung || cat.busy || cat.sport || cat.arc || cat.pours || cat.comes) && cat.step?.to == null && !cat.move.includes('-sleep');
  if (!free || !NATURES[kind][young(cat.coat) ? 'kit' : 'airs'].some((move) => !AIRS[move].only && airs(cat, move))) return;
  cat.step = null;
  cat.script = (function* () {
    yield* flaunts(cat, undefined, true);
    yield* does(cat);
  })();
  cat.next(now);
}

/* What a kitten does by itself is much the same for all of them, only that each has its own thing, which the others do now
   and then or, where it is not for them, not at all. */
const OWN = 3;
const OTHERS = 0.4;
const HIS = ['meer', 'rump'];
ROMPING.taste = (cat, romp) => {
  if (NATURES[cat.nature].kit.includes(romp)) return OWN;
  if (HIS.includes(romp)) return 0;
  return Object.values(NATURES).some(({ kit }) => kit.includes(romp)) ? OTHERS : taste(cat, romp);
};
