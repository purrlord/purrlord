/* What kittens do by themselves: things that take a while and go nowhere, one kitten at a time and
   only every few minutes. The pranks in kits.js are shorter and come more often. Each is a film of its own,
   <coat>kit-<romp>-flow, that begins and ends in the way a kitten lies when it has nothing to do, so that it goes over into
   that without a jump. A kitten of which there are no such pictures does without.

   A new one needs its pictures and a line in this table, and nothing else.
   `in`: the states of its session in which it may come. One that waits for you is to be seen waiting and one that works is
   not to be kept from it, so for those only short ones will do. `from`: the picture it goes on from, loaf if nothing is
   said, and null for any. `stays`: for how many seconds it is left in the frame that the film has for that (stay).
   `often`: how much more often than another it comes, a number or by what is going on around the kitten; at 0 it does not.
   `faces`: whether it is to be seen the other way round, to the left. `brings`: what brings it on before its time. */
const ROMPS = {
  nod: { in: ['rest'], stays: [20, 50] }, // sits up, nods off, tips over and sleeps on where it fell
  crab: { in: ['rest'] }, // a few stiff steps with its back up in a hump
  yawn: { in: ['rest'] }, // so wide that it sits down on its behind
  wash: { in: ['rest'], often: (cat) => (groomed(cat) ? 6 : 1), brings: (cat) => groomed(cat) }, // as its parent does it, a little later and not as well
  snug: { in: ['rest'], stays: [12, 30], often: (cat) => (nestled(cat) ? 1 : 0), faces: (cat) => parent(cat)?.home < cat.home }, // kneads towards its parent until it falls asleep
  tilt: { in: ['rest'] }, // looks at you, its head on one side and then on the other
  teddy: { in: ['rest'], stays: [1.5, 4] }, // falls on its bottom, sits there like a teddy bear and has a look at its toes
  box: { in: ['rest'], stays: [12, 35], often: (cat) => (boxed(cat, 1) || boxed(cat, -1) ? 1 : 0), faces: (cat) => !boxed(cat, 1) }, // a box comes up out of the ground: it climbs in head first and dozes with its chin on the edge
  meer: { in: ['rest'], stays: [1, 2.5] }, // stands up to see farther
  rump: { in: ['rest'], stays: [2, 4] }, // turns its back on you, and looks round for you
};

/* For whoever wants a say in it: a cat's nature has one, see natures.js. `taste(cat, romp)`: how much more often this one does that than
   another, 1 being as often and 0 never. `whiles`: s from one to the next, whoever it is. A romp by itself, now, is
   ROMPS[romp].does(cat), a script like any other. */
const ROMPING = { taste: () => 1, whiles: [120, 300] };
const SOONEST = 45; // s: the first comes no earlier than this after the first kitten
const SOON = [1.5, 4]; // s: and so long after what brings it on
const NESTLED = 130; // points: no farther from its parent
const STRIDES = 40; // points: farther than any of them gets
let romped = 0; // when the next one is due
let began = -Infinity; // when the last one began
let lull = true; // there was no kitten, or less movement
let romper = null; // who was the last

function nestled(cat) {
  const by = cat.child && parent(cat);
  return Boolean(by) && by.state !== 'gone' && !by.up && Math.abs(by.where(performance.now()) - cat.home) <= NESTLED;
}
/* How far it can go to one side: at the edge of the screen it would walk on the spot. */
const headway = (cat, side) => (Math.abs(within(cat.x + side * STRIDES) - cat.x) < STRIDES ? 0 : leeway(cat, side));
/* Whether there is room on that side for the box, which stands before it: up to the next one, and to the edge of the screen. */
function boxed(cat, side) {
  const { w } = MOVES[TAKES[`${cat.coat}-box`][0]];
  const edge = side > 0 ? width() - cat.x : cat.x;
  return Math.min(edge, leeway(cat, side) - BODY / 2) >= w / 2;
}
const groomed = (cat) => nestled(cat) && parent(cat).move?.includes('-groom');

for (const [romp, how] of Object.entries(ROMPS)) {
  how.does ??= function* (cat) {
    const name = `${cat.coat}-${romp}`;
    const film = take(name);
    if (!film) return;
    const { paces, stay, then } = MOVES[film];
    if (paces) { // it gets a little way
      yield* acting(cat, name, how.faces ? how.faces(cat) : headway(cat, -1) === headway(cat, 1) ? Math.random() < 0.5 : headway(cat, -1) > headway(cat, 1));
      yield* goes(cat, cat.home);
    } else if (stay != null || then) yield* through(name, rand(...(how.stays || [0.3, 0.6])), [], { flip: how.faces ? how.faces(cat) : cat.flip });
    else yield* acting(cat, name, how.faces ? how.faces(cat) : cat.flip);
    cat.flip = false;
  };
}

/* Whether it is at one, or about to be: the pictures may still have to be read. */
const romping = (cat) => Object.keys(ROMPS).some((romp) => [cat.move, cat.queued?.move].some((move) => move?.startsWith(`${cat.coat}-${romp}-flow`)));
const pranking = (cat) => cat === rogue && [cat.move, cat.queued?.move].some((move) => move?.includes(`-${cat.antic}`)); // those of kits.js
/* What this one has pictures of for the state it is in, and how much it is inclined to that just now. */
const known = (cat) => Object.keys(ROMPS).filter((romp) => TAKES[`${cat.coat}-${romp}`] && ROMPS[romp].in.includes(cat.state));
function inclination(cat, romp) {
  const { often = 1 } = ROMPS[romp];
  return Math.max(0, (typeof often === 'function' ? often(cat) : often) * ROMPING.taste(cat, romp));
}

/* What this one could do where it is now: nothing while it is in hand or asked what to do, at a toy, on the furniture, on its way or asleep. */
function rompable(cat) {
  if (!young(cat.coat) || cat.held || cat.hung || cat.busy || cat.arc || cat.sport || cat.up || cat.place || cat.queued || cat.comes || cat.body.classList.contains('out') || menu?.cat === cat) return [];
  if (!cat.step?.seq || cat.step.to != null || Math.abs(cat.x - cat.home) > 3 || cat.move.includes('-sleep') || romping(cat)) return [];
  return known(cat).filter((romp) => {
    const { from = 'loaf' } = ROMPS[romp];
    if (from && !cat.move.startsWith(`${cat.coat}-${from}`)) return false;
    if (MOVES[TAKES[`${cat.coat}-${romp}`][0]].paces && Math.max(headway(cat, -1), headway(cat, 1)) < CLOSE + HOPPED) return false; // no room to get anywhere
    return inclination(cat, romp) > 0;
  });
}

/* One of these by chance, those it is inclined to more often, and not the same twice in a row if there is another. */
function whim(cat) {
  const all = rompable(cat);
  const ways = all.length > 1 ? all.filter((romp) => romp !== cat.romp) : all;
  let at = Math.random() * ways.reduce((sum, romp) => sum + inclination(cat, romp), 0);
  return ways.find((romp) => (at -= inclination(cat, romp)) < 0) ?? ways.at(-1);
}

/* One of them does one of these, if it is time. Returns when to look again. */
function gambol(now) {
  const kits = [...cats.values()].filter((cat) => young(cat.coat));
  if (calm) for (const cat of kits) if (cat.romps && cat.script === cat.romps && cat.state !== 'gone') again(cat, now); // less movement was asked for meanwhile
  if (!kits.length || calm) return (lull = true) && Infinity;
  const { whiles } = ROMPING;
  if (lull) { // what was still to come is kept to, and nothing brings one on any sooner
    [lull, romped] = [false, Math.max(romped, now + rand(SOONEST, whiles[1]) * 1000)];
    began = Math.max(began, now + (SOONEST - whiles[0]) * 1000);
  }
  if (!kits.some((cat) => known(cat).length)) return Infinity; // a cat that gets into another state comes by here
  if (now < romped) { // something brings one on before its time, but never sooner after the last
    const brought = now - began >= whiles[0] * 1000 && romped - now > SOON[1] * 1000 && kits.find((cat) => rompable(cat).some((romp) => ROMPS[romp].brings?.(cat)));
    return brought ? (romped = now + rand(...SOON) * 1000) : romped;
  }
  if (airing() || kits.some((cat) => romping(cat) || pranking(cat))) return (romped = now + 5000); // one at a time
  const able = kits.filter((cat) => rompable(cat).length);
  const cat = any(able.length > 1 ? able.filter((each) => each !== romper) : able);
  if (!cat) return (romped = now + 5000);
  const way = whim(cat);
  [romped, began, romper, cat.romp] = [now + rand(...whiles) * 1000, now, cat, way];
  cat.step = null;
  cat.script = cat.romps = (function* () {
    yield* ROMPS[way].does(cat);
    yield* does(cat);
  })();
  cat.next(now);
  say({ cat: cat.id, romp: way });
  return romped;
}
