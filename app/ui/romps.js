/* What only kittens do, by themselves, and no grown cat: things that take a while and go nowhere, one kitten at a time and
   only every few minutes. The pranks in kits.js are shorter and come more often. Each is a film of its own,
   <coat>kit-<romp>-flow, that begins and ends in the way a kitten lies when it has nothing to do, so that it goes over into
   that without a jump. A kitten of which there are no such pictures does without. */

/* When each may come: while its session rests, waits for you or works. One that waits for you is to be seen waiting, and
   one that works is not to be kept from it, so for those there are only short ones. */
const ROMPS = {
  nod: { in: ['rest'], lies: true, *does(cat) { // it sits up, nods off, tips over and sleeps on where it fell
    yield* through(`${cat.coat}-nod`, rand(...NAPS), [], { flip: cat.flip });
  } },
};
const NAPS = [20, 50]; // s that it sleeps on its side
const WHILES = [120, 300]; // s from one romp to the next, whoever it is
const SOONEST = 45; // s: the first comes no earlier than this after the first kitten
let romped = 0; // when the next one is due
let lull = true; // there was no kitten, or less movement
let romper = null; // who was the last

/* Whether it is at one, or about to be: the pictures may still have to be read. */
const romping = (cat) => Object.keys(ROMPS).some((romp) => [cat.move, cat.queued?.move].includes(`${cat.coat}-${romp}-flow`));
const pranking = (cat) => cat === rogue && cat.move.includes(`-${cat.antic}`); // those of kits.js
/* What this one has pictures of for the state it is in. */
const known = (cat) => Object.keys(ROMPS).filter((romp) => TAKES[`${cat.coat}-${romp}`] && ROMPS[romp].in.includes(cat.state));

/* What this one could do where it is now: nothing while it is in hand, at a toy, on the furniture, on its way or asleep. */
function rompable(cat) {
  if (!young(cat.coat) || cat.held || cat.hung || cat.busy || cat.arc || cat.sport || cat.up || cat.place || cat.queued || cat.comes || cat.body.classList.contains('out')) return [];
  if (!cat.step?.seq || cat.step.to != null || Math.abs(cat.x - cat.home) > 3 || cat.move.includes('-sleep') || romping(cat)) return [];
  return known(cat).filter((romp) => !ROMPS[romp].lies || cat.move.includes('-loaf'));
}

function* romps(cat, romp) {
  yield* ROMPS[romp].does(cat);
  cat.flip = false;
  yield* does(cat);
}

/* One of them does one of these, if it is time. Returns when to look again. */
function gambol(now) {
  const kits = [...cats.values()].filter((cat) => young(cat.coat));
  if (calm) for (const cat of kits) if (romping(cat)) again(cat, now); // less movement was asked for meanwhile
  if (!kits.length || calm) return (lull = true) && Infinity;
  if (lull) [lull, romped] = [false, Math.max(romped, now + rand(SOONEST, WHILES[1]) * 1000)]; // what was still to come is kept to
  if (!kits.some((cat) => known(cat).length)) return Infinity; // a cat that gets into another state comes by here
  if (now < romped) return romped;
  if (kits.some((cat) => romping(cat) || pranking(cat))) return (romped = now + 5000); // one at a time
  const able = kits.filter((cat) => rompable(cat).length);
  const cat = any(able.length > 1 ? able.filter((each) => each !== romper) : able);
  if (!cat) return (romped = now + 5000);
  const ways = rompable(cat);
  const way = ways.length > 1 ? other(ways, cat.romp) : ways[0];
  romped = now + rand(...WHILES) * 1000;
  [romper, cat.romp] = [cat, way];
  cat.step = null;
  cat.script = romps(cat, way);
  cat.next(now);
  say({ cat: cat.id, romp: way });
  return romped;
}
