'use strict';
/* Water. The pointer is the nozzle of a spray bottle: for as long as the button is held its trigger is pulled again and
   again, and every time a puff comes out of it, and a few drops that fly on in an arc and fall. All of it is drawn: a strip
   for the bottle, one for the puff, one with a picture for every kind of drop, and one for each thing water does where it
   lands. A strip is shown one picture at a time, 24 a second.
   One cat in three is fond of water: that is its nature, whatever its coat. Those come running when they see the bottle,
   jump at the jet, narrow their eyes when they are wet, and splash about where the ground is. The others flatten
   their ears and back away. One that is hit jumps, tears off, up the tower if there is room, shakes itself, glares
   back and licks itself dry; it does not mind the bottle any more unless somebody comes after it and sprays it again.

   The bottle is put away by choosing it once more, by the right button beside the cats, by Escape, by the pointer
   leaving the strip for a while, or when nobody has sprayed for some time. Then every cat goes back to what its session
   does by then.

   It is a toy like the one on the string and kept in the same `rod`: those that are fond of it are after it the way
   they are after a feather (see act() in cats.js), only that what they go for is the jet, or a puddle. The others take
   one step after another, as they do for the powder. This is read before cats.js and only uses what is in there once
   the page is up. */

const JET = 600; // points a second: as fast as the water leaves the bottle
const TIPPED = [0.1, 0.15]; // rad: so far up it goes, and so much to either side of that. A cat that lies flat is to be hit too
const PULLS = 0.46; // s from one pull of the trigger to the next
const SENDS = 7; // drops that fly on out of one puff
const SPURT = 0.14; // s: they come out of it within so long
const TRIGGER = [0, 1, 2, 3, 3, 3, 4, 4, 5, 5, 0]; // the pictures of the bottle for one pull, 24 a second
const PULLED = 1150; // points a second a second: how hard they fall
const MOST = 28; // there are no more drops than this at a time
const PLAYS = { 'prop-water-puff': 2, 'prop-water-burst': 3, 'prop-water-crown': 2 }; // and no more of each of these
const IDLES = 25000; // ms after somebody last sprayed until the bottle is gone
const TURNS = [30, 140]; // points: moved back this far the bottle turns round, and this far while it sprays
const LURED = 900; // points: one that is fond of water comes from no further off than this
const SPOOKS = 300; // and one that is not minds the bottle when it is this near, sideways
const ALOOF = [380, 440]; // it backs away until it is so far off
const BOLTS = [440, 680]; // and hit it runs so far
const PANIC = 90; // points: so high it jumps then
const CORNERED = 60; // the bottle nearer than this, it does not back away but runs
const POOLS = 7; // no more puddles than this
const RINGS = 1000; // ms: so long the rings run over a puddle
const PAWMARKS = 6; // prints one wet cat leaves on its way back,
const PAWGAP = 34; // points apart
const PAWSTAY = 2300; // ms: so long one is there before it dries, which takes a second
const PAWDAMP = 20000; // ms after it was hit a cat's paws are dry
const DRIES = 9000; // ms after the last drop fell into it a puddle is dry
const BEGS = [1.2, 2.6]; // s: while nothing comes out of it they jump at the bottle now and then
const WETS = [1.2, 2.4]; // s: so long one splashes about
const BASKS = [0.8, 1.5]; // s: and so long it enjoys it when it is hit

/* Whether a cat is fond of water: by its nature, and where not all of those are alike by who it is, or a guest by its session,
   so that it is the same tomorrow. */
function likesWater(cat) {
  let h = 2166136261;
  for (const letter of `water ${cat.self?.id ?? cat.id}`) h = Math.imul(h ^ letter.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32 < NATURES[cat.nature].wet;
}

/* The picture of something only water makes a cat do, if it has been drawn for this coat. */
function wetly(coat, part) {
  const move = `${coat}-${part}`;
  return take(move) || (drawn(move) ? finest(move) : null);
}
/* Low on the ground with its ears back: as far as they go in the film of the short loaf. */
function flattened(cat, secs, more) {
  const film = take(`${cat.coat}-bread`);
  const flick = film && MOVES[film].phases?.flick;
  return { ...(flick ? poised(film, flick[flick.length >> 1], secs) : still(`${cat.coat}-loaf`, 11, secs)), ...more };
}
const licks = (cat, secs, more) => {
  const wash = cycle(`${cat.coat}-groom`);
  const once = wash.seq.length * wash.per;
  return { ...wash, loop: true, ms: Math.max(1, Math.round((secs * 1000) / once)) * once, ...more };
};
const bolts = (cat, to) => ({ ...sprint(cat.coat), to }); // as fast as it can, however short the way
const spraying = () => Boolean(rod) && rod.kind === 'spray';

/* The bottle is out: what it has beside what every toy has. `on`: the button is held. `way`: the side it points to, and
   `mark` how far it has gone that way. `met`: what the cats that do not like it have been through. */
function fill(r, now) {
  const { cat } = r;
  Object.assign(r, {
    on: false, way: cat.x < r.px ? -1 : 1, mark: r.px, owed: 0, spurt: 0, drops: [], spare: [], pools: [], shakes: [], met: new Map(), struck: new Set(), bodies: [],
    begs: rand(...BEGS), low: false, eyes: 0, timer: 0,
  });
  Object.assign(r.did, { drops: 0, pulls: 0, hit: 0, bask: 0, splash: 0, shy: 0, flee: 0 });
  const { w, h, nozzle } = PROPS['prop-spray'];
  sheet(r.toy, 'prop-spray');
  wears(r.toy, 'sprites/prop-spray.webp'); // it stays in hand: of the drops and the puddles there are always new ones, and those ask anew
  Object.assign(r.toy.style, { margin: `${-nozzle[1]}px 0 0 ${-nozzle[0]}px`, transformOrigin: `${nozzle[0]}px ${nozzle[1]}px` }); // the pointer is where the water comes out
  Object.assign(r, { plays: [], idle_: new Map(), pull: PULLS, pulled: null, reach: [w, h] });
  stage.classList.add('sprays');
  for (const name of Object.keys(PROPS)) if (/^prop-(water|pool)/.test(name)) readies(name);
  for (const each of cats.values()) {
    if (likesWater(each) || each === cat || Math.abs(each.where(now) - r.px) < SPOOKS) douses(each); // the others when they come to it
    if (each.sport && !likesWater(each)) retire(each, now); // still on its way back from the last game
  }
  waits(r);
}

/* Has the pictures read that a cat is shown in when there is water about. */
function douses(cat) {
  for (const part of likesWater(cat) ? ['splash'] : ['shake', 'spook']) for (const name of [finest(`${cat.coat}-${part}`), ...(TAKES[`${cat.coat}-${part}`] || [])]) warm(name);
}

/* The strips are read when the bottle is taken out, so that the first puff is not late. */
const read_ = new Map();
function readies(name) {
  if (read_.has(name)) return;
  const img = new Image();
  img.src = `sprites/${name}.webp`;
  read_.set(name, img);
}

/* An element that shows the pictures of a strip one at a time. */
function sheet(el, name) {
  const { w, h, n = 1 } = PROPS[name];
  Object.assign(el.style, { width: `${w}px`, height: `${h}px`, backgroundImage: `url(sprites/${name}.webp)`, backgroundSize: `${w * n}px ${h}px`, backgroundPositionX: '0px' });
  return el;
}
const leafs = (el, name, i) => {
  const at = `${-i * PROPS[name].w}px`;
  if (el.style.backgroundPositionX !== at) el.style.backgroundPositionX = at;
};

/* A strip is shown once, from its first picture to its last: at x, h over the ground, to the side it goes. `size`: how large. */
function plays(r, name, x, h, way, now, size = 1) {
  if (!PROPS[name] || calm) return null;
  if (r.plays.filter((each) => each.name === name).length >= PLAYS[name]) return null;
  const old = r.idle_.get(name)?.pop();
  const el = old || sheet(document.createElement('div'), name);
  el.className = 'wet';
  if (!old) stage.append(el);
  const play = { el, name, x, h, way, size, t: now };
  r.plays.push(play);
  return play;
}

/* Nobody sprays: after a while the bottle is gone. */
function waits(r) {
  clearTimeout(r.timer);
  r.timer = setTimeout(() => rod === r && quit('done', performance.now()), IDLES);
}

function stirs(now) {
  if (!flying) going.t = now; // nothing was worked out while everything was still
  if (rod) rod.still = false;
  fly();
}

/* The pointer moves, and the bottle with it. It points the way it was last moved. Off the strip there is none. */
function wield(at, now) {
  const r = rod;
  const off = !at || paused;
  if (off !== (r.gone != null)) {
    r.gone = off ? now : null;
    if (off) eases(r);
    invoke('grab', { on: !off, carrying: false });
  } else if (off) return;
  stage.classList.toggle('sprays', !off);
  if (!off) {
    const [px, ph] = [at.x, Math.max(16, over(at.y))];
    if (px === r.px && ph === r.ph && r.nx === px) return; // it is where it was
    const went = (px - r.mark) * r.way;
    if (went > 0) r.mark = px;
    else if (went < -TURNS[r.on ? 1 : 0]) [r.way, r.mark] = [-r.way, px];
    [r.px, r.ph, r.moved] = [px, ph, now];
    if (calm) [r.nx, r.nh] = [px, ph];
  }
  stirs(now);
}

function squeeze(event, now) {
  const r = rod;
  stage.setPointerCapture?.(event.pointerId);
  wield({ x: event.clientX, y: event.clientY }, now);
  [r.on, r.moved] = [true, now];
  clearTimeout(r.timer);
  say({ spray: [Math.round(r.px), Math.round(r.ph)] });
  stirs(now);
}

/* The button is up, or the bottle is gone. */
function eases(r) {
  if (!r.on) return;
  r.on = false;
  waits(r);
}

/* A drop: of the jet, or one that a cat has shaken off or splashed up, which is smaller and wets nobody. */
function spit(r, x, h, vx, vh, jet) {
  if (r.drops.length >= MOST) return;
  let el = r.spare.pop();
  if (!el) {
    el = sheet(document.createElement('div'), 'prop-water-drops');
    const { w, h: tall } = PROPS['prop-water-drops'];
    el.style.margin = `${-tall / 2}px 0 0 ${-w / 2}px`;
    stage.append(el);
  }
  el.className = 'wet drop';
  leafs(el, 'prop-water-drops', Math.floor(Math.random() * PROPS['prop-water-drops'].n));
  r.drops.push({ el, x, h, vx, vh, jet, size: jet ? rand(0.8, 1.15) : rand(0.6, 0.85) });
  if (jet) r.did.drops++;
}

/* A drop has fallen to the ground: there is a puddle, or the one that is there gets bigger, and rings run over it. There
   are three sizes of it, and within each it grows a little. */
function puddle(r, x, now) {
  let pool = r.pools.find((each) => Math.abs(each.x - x) < 92); // they do not lie on each other
  if (!pool) {
    if (r.pools.length >= POOLS || x < 24 || x > width() - 24) return;
    const el = document.createElement('div');
    el.className = 'pool';
    el.style.left = `${x.toFixed(0)}px`;
    stage.append(el);
    r.pools.push((pool = { x, el, full: 0, fed: now, rings: now }));
  }
  pool.fed = now;
  if (now - pool.rings >= RINGS) pool.rings = now; // the rings before have run out
  pool.full = Math.min(1, pool.full + 0.2);
  const size = pool.full < 0.35 ? 's' : pool.full < 0.75 ? 'm' : 'l';
  if (size !== pool.size) {
    pool.size = size;
    sheet(pool.el, `prop-pool-${size}`);
  }
  pool.el.style.transform = `translateX(-50%) scale(${(0.86 + 0.2 * pool.full).toFixed(2)})`;
}

/* The rings on the puddles that a drop has just fallen into. */
function ripples(r, now) {
  for (const { el, size, rings } of r.pools) leafs(el, `prop-pool-${size}`, now - rings < RINGS ? Math.floor(((now - rings) * 24) / 1000) : 0);
}

/* A puddle draws in from its edges, falls into pieces and is gone. It does so by itself: the bottle may be put away by then. */
function shrinks({ el, size }) {
  const { n } = PROPS['prop-pool-dry'];
  const small = PROPS[`prop-pool-${size}`].w / PROPS['prop-pool-dry'].w;
  sheet(el, 'prop-pool-dry');
  el.style.transform = `translateX(-50%) scale(${(size === 'm' ? -small : small).toFixed(2)},${small.toFixed(2)})`;
  el.classList.add('gone');
  const next = (i) => {
    if (i >= n) return el.remove();
    leafs(el, 'prop-pool-dry', i);
    setTimeout(() => next(i + 1), 1000 / 24);
  };
  next(0);
}

/* A cat that is still wet leaves a few prints of its paws when it goes back to its seat, the left and the right by turns. */
function treads(cat) {
  const wet = cat.soaked && performance.now() - cat.soaked < PAWDAMP;
  cat.soaked = 0;
  if (!wet || calm) return;
  const where = () => (cat.sport ? cat.sport.x : cat.where(performance.now())); // from a game it goes back as it played
  let [left, at] = [PAWMARKS, where()];
  const next = () => {
    if (!left || calm || cat.busy !== 'home' || cat.held || cat.hung) return;
    const x = where();
    if (cat.sport && cat.sport.air) at = x; // over somebody else
    else if (Math.abs(x - at) >= PAWGAP) {
      const way = Math.sign(x - at);
      tread(x - way * 24, way * (young(cat.coat) ? 0.7 : 1), left-- % 2);
      at = x;
    }
    setTimeout(next, 40);
  };
  setTimeout(next, 40);
}

function tread(x, way, far) {
  const el = sheet(document.createElement('div'), 'prop-water-paw');
  el.className = 'pool tread';
  el.style.left = `${x.toFixed(0)}px`;
  el.style.transform = `translate(-50%,${far ? -4 : 0}px) scale(${way},${Math.abs(way)})`;
  stage.append(el);
  const { n } = PROPS['prop-water-paw'];
  const next = (i) => {
    if (i >= n) return el.remove();
    leafs(el, 'prop-water-paw', i);
    setTimeout(() => next(i + 1), 1000 / 24);
  };
  setTimeout(() => next(1), PAWSTAY);
}

const soggy = (r, x, far = 60) => r.pools.find((each) => each.full > 0.25 && Math.abs(each.x - x) < far);

/* One step of the bottle, of the drops, and of what the cats after it are after. */
function squirt(r) {
  const now = going.t;
  const near = 1 - Math.exp(-STEP * 45);
  r.nx += (r.px - r.nx) * near;
  r.nh += (r.ph - r.nh) * near;
  if (Math.hypot(r.px - r.nx, r.ph - r.nh) < 0.05) [r.nx, r.nh] = [r.px, r.ph];
  r.pull += STEP;
  if (r.on && r.pull >= PULLS) { // the trigger is pulled again
    [r.pull, r.spurt, r.pulled] = [0, SPURT, now];
    r.puff = plays(r, 'prop-water-puff', r.nx, r.nh, r.way, now);
    r.did.pulls++;
  }
  if (r.spurt > 0) {
    r.spurt -= STEP;
    for (r.owed += (SENDS / SPURT) * STEP; r.owed >= 1; r.owed--) {
      const [up, fast] = [TIPPED[0] + rand(-TIPPED[1], TIPPED[1]), JET * rand(0.88, 1.08)];
      spit(r, r.nx, r.nh, r.way * Math.cos(up) * fast, Math.sin(up) * fast, true);
    }
  }
  for (const each of r.shakes) { // off a wet coat, to all sides
    const { x, up, coat, move, frame, flip } = each.cat;
    if (now > each.until || (each.film && !(move === each.film && each.during.includes(frame))) || Math.random() > each.many * STEP) continue;
    const side = Math.random() < 0.5 ? -1 : 1;
    const size = young(coat) ? 0.65 : 1;
    if (each.low) { // from under its paws, which are on the ground before it
      spit(r, x + (flip ? -1 : 1) * rand(20, 40), up + rand(2, 8), side * rand(30, 170), rand(120, 330));
      continue;
    }
    spit(r, x + side * size * rand(8, 30), up + size * rand(24, 60), side * size * rand(90, 320), size * rand(60, 300));
  }
  r.shakes = r.shakes.filter((each) => now <= each.until);
  let kept_ = 0;
  for (const d of r.drops) {
    d.vh -= PULLED * STEP;
    d.x += d.vx * STEP;
    d.h += d.vh * STEP;
    const hit = d.jet && r.bodies.find(({ x, half, low, high }) => Math.abs(d.x - x) <= half && d.h >= low && d.h <= high);
    if (hit) r.struck.add(hit.cat);
    if (hit || d.h <= 0 || d.x < 0 || d.x > width()) {
      if (hit) plays(r, 'prop-water-burst', d.x, d.h, Math.sign(d.vx) || 1, now, d.size);
      else if (d.jet && d.h <= 0) plays(r, 'prop-water-crown', d.x, 0, 1, now, d.size);
      if (d.jet && !hit) puddle(r, d.x, now);
      d.el.className = 'wet drop spent';
      r.spare.push(d.el);
    } else r.drops[kept_++] = d;
  }
  r.drops.length = kept_;
  lures(r);
}

/* What those that are fond of it go for: a place in the jet that they can reach, now and then the spot where it comes
   down; when it is off, the nearest puddle; and when there is none, the bottle itself, but only now and then. */
function lures(r) {
  let [x, h] = [r.nx, Math.min(r.nh, 230)];
  const pool = r.on ? null : r.pools.filter((each) => each.full > 0.25 && Math.abs(each.x - r.nx) < 560).sort((a, b) => Math.abs(a.x - r.nx) - Math.abs(b.x - r.nx))[0];
  if (r.on) {
    if ((r.eyes -= STEP) <= 0) [r.low, r.eyes] = [Math.random() < 0.35, rand(1.4, 3)];
    const [vx, vh, from] = [Math.cos(TIPPED[0]) * JET, Math.sin(TIPPED[0]) * JET, r.nh];
    const falls = (to) => (vh + Math.sqrt(Math.max(0, vh * vh + 2 * PULLED * (from - to)))) / PULLED; // s until it has come down so far
    const low = r.low || from < ALOFT;
    const t = low ? falls(0) : from > 180 ? falls(170) : 0.2;
    x = within(r.nx + r.way * vx * t);
    h = low ? LIES : from + vh * t - (PULLED * t * t) / 2;
  } else if (pool) [x, h] = [within(pool.x), LIES];
  else if (r.free < 0.1) { // nothing to be had: they wait, and then somebody tries
    if ((r.begs -= STEP) <= -0.4) r.begs = rand(...BEGS);
    if (r.begs > 0) r.free = 0.1;
  }
  const near = 1 - Math.exp(-STEP * 14);
  [r.obx, r.obh] = [r.bx, r.bh];
  r.bx = Math.abs(x - r.bx) < 0.05 ? x : r.bx + (x - r.bx) * near;
  r.bh = Math.abs(h - r.bh) < 0.05 ? h : r.bh + (h - r.bh) * near;
  [r.ux, r.uh] = [(r.bx - r.obx) / STEP, (r.bh - r.obh) / STEP];
  r.sx += (r.ux - r.sx) * 0.1;
  r.speed += (Math.hypot(r.ux, r.uh) - r.speed) * 0.1;
}

/* Once for every frame that is drawn: who is where, who was hit, who comes, and who backs away. */
function beckon(r, now) {
  if (r.on) r.moved = now;
  r.pools = r.pools.filter((pool) => {
    if (now - pool.fed < DRIES) return true;
    shrinks(pool);
    return false;
  });
  const { struck } = r;
  r.struck = new Set();
  r.bodies = [];
  for (const cat of [...cats.values()]) {
    if (!cat.move || !cat.state || cat.state === 'gone' || cat.held || cat.hung || cat.comes || cat.body.classList.contains('out')) continue;
    const fond = likesWater(cat);
    if (struck.has(cat)) {
      cat.soaked = now;
      r.did.hit++;
      if (young(cat.coat)) !cat.busy && !cat.arc && !calm && drips(cat, r, now);
      else if (calm) cat === r.cat && (r.met.get(cat) || {}).wet === false && (r.met.get(cat).wet = true);
      else if (!fond) flinch(cat, r, now);
      else if (cat.sport) basks(cat, r, now);
    }
    const b = cat.sport;
    const x = b ? (b.air ? b.air.cx : b.x) : cat.where(now);
    if (!cat.arc) {
      const m = MOVES[cat.move];
      const flies = b && b.air && b.air.down == null;
      r.bodies.push({ cat, x, half: m.w * GRIP, low: flies ? b.air.ch - 40 : cat.up, high: flies ? b.air.ch + 40 : cat.up + m.tall[cat.frame] });
    }
    if (calm || r.gone != null || young(cat.coat)) continue;
    if (b && fond) wallows(cat, r, now);
    if (b || cat.busy || cat.arc) continue;
    const off = Math.abs(x - r.nx);
    if (fond && off < LURED && x === within(x) && pack.size < PACK) {
      if (!limber(cat)) continue;
      r.did.join++;
      cat.join(now, rand(...playful(cat).looks) * 0.6);
    } else if (!fond && off < SPOOKS && !cat.up && !cat.on?.thing.glass && !r.met.get(cat)?.fled) shies(cat, r, now);
  }
}

/* One that is fond of it was hit: it stops, and enjoys it. */
function basks(cat, r, now) {
  const b = cat.sport;
  if (b.home || b.air || b.mode === 'grab' || b.mode === 'skid' || now < (b.basks || 0)) return;
  turn(b, 'grab', rand(...BASKS));
  const pet = cycle(`${cat.coat}-pet`);
  [b.grab, b.wallows, b.basks] = [pet, true, now + rand(2500, 5000)];
  r.did.bask++;
}

/* It has come down on what it was after, which is only water: it splashes about in it. */
function wallows(cat, r, now) {
  const b = cat.sport;
  if (b.mode !== 'grab') return void (b.wallows = false);
  if (b.wallows) return;
  const splash = wetly(cat.coat, 'splash');
  b.wallows = true;
  b.grab = splash ? reel(splash) : acts(cat.coat, 'grab');
  b.wait = splash ? ((Math.random() < 0.4 ? 2 : 1) * b.grab.seq.length * b.grab.per) / 1000 : rand(...WETS); // the film ends the way it begins
  r.did.splash++;
  if (soggy(r, b.x)) r.shakes.push({ cat, until: now + b.wait * 1000, many: 26 });
}

/* A kitten does not run, and plays with nothing on its own. When it is hit it stays near where it is: one that is fond of
   water pats at it, another shakes itself and licks itself dry. The first time that one gets such a fright that it hops back,
   every hair on end; after that it knows. */
function drips(cat, r, now) {
  cat.rouse(now, 'water');
  cat.script = dabbed(cat, r);
  cat.next(now);
  poke(); // the timer may sleep longer than this takes
}

function* dabbed(cat, r) {
  const film = (part, secs) => ({ ...reel(take(`${cat.coat}-${part}`) || best(`${cat.coat}-${part}`)), ms: secs * 1000, loop: true }); // of a kitten there are only films
  const splash = likesWater(cat) && wetly(cat.coat, 'splash');
  if (splash) { // it sits where it is and pats at the puddle until that is in its face
    const shows = reel(splash);
    const ms = (r.on || Math.random() < 0.5 ? 2 : 1) * shows.seq.length * shows.per;
    const flip = r.nx < cat.x;
    if (rod === r) {
      const now = performance.now();
      if (!cat.up) for (let i = 0; i < 3; i++) puddle(r, cat.x + (flip ? -30 : 30), now);
      r.shakes.push({ cat, until: now + ms, many: 90, film: splash, during: MOVES[splash].phases.slap, low: true });
      stirs(now);
    }
    yield { ...shows, ms, loop: true, flip };
  } else if (likesWater(cat)) yield film('pet', rand(...BASKS));
  else {
    if (!r.met.has(cat)) {
      r.met.set(cat, { fled: false, runs: false, wet: false });
      const flip = r.nx < cat.x;
      if (!cat.up) yield* acting(cat, `${cat.coat}-spook`, flip, leeway(cat, flip ? 1 : -1) < 90); // not on top of the next one
    }
    if (calm || cat.state === 'gone') return yield* rested(cat);
    yield* shaken(cat, r, () => ({ flip: r.nx < cat.x }));
    yield film('groom', rand(2.5, 4));
  }
  yield* rested(cat);
}

/* One that does not like water sees the bottle, or has been hit. */
function shies(cat, r, now, hit) {
  if (!r.met.has(cat)) r.met.set(cat, { fled: false, runs: false, wet: false });
  if (!calm) douses(cat);
  if (cat.sport) retire(cat, now, true);
  cat.rouse(now, 'water');
  cat.script = calm ? endures(cat, r) : hit ? flees(cat, r) : wary(cat, r);
  cat.next(now);
  poke(); // the timer may sleep longer than this takes
  r.did[hit ? 'flee' : 'shy']++;
}

function flinch(cat, r, now) {
  if (cat.arc || r.met.get(cat)?.runs) return; // it is running already
  shies(cat, r, now, true);
}

/* It lies low with its ears back, and creeps backwards when the bottle comes near, its eyes on it. It goes back to what
   it did when the bottle is well away from its seat. */
function* wary(cat, r) {
  const here = () => rod === r && cat.state !== 'gone';
  const eyes = () => ({ flip: r.nx < cat.x });
  if (cat.up) yield ground(cat); // it was asked up on the tower or in the bowl
  yield flattened(cat, rand(0.25, 0.6), eyes());
  for (let away = 0; here() && away < 4; ) {
    const off = cat.x - r.nx;
    const far = Math.abs(off);
    const to = within(r.nx + (Math.sign(off) || -r.way) * rand(...ALOOF));
    if (r.gone == null && far < ALOOF[0] && Math.abs(to - r.nx) > far + 16) {
      if (far < CORNERED) yield bolts(cat, to);
      else yield { ...acts(cat.coat, 'stalk'), to: cat.x + clamp(to - cat.x, -70, 70), speed: 85, loop: true, backs: true };
      away = 0;
      continue;
    }
    away = Math.abs(cat.home - r.nx) > SPOOKS + 100 && far > SPOOKS + 100 ? away + 1 : 0;
    yield flattened(cat, 0.6, eyes());
  }
  yield* rested(cat);
}

/* The highest place on the tower that is free, if there is one to sit on. */
function refuge(cat) {
  const tower = things.get('tower');
  return (tower && legs(cat.coat) && tower.places.filter((place) => !place.lies && empty(place)).at(-1)) || null;
}

/* A spot on the ground well away from the bottle and from everybody else. At the edge of the screen it is on the other
   side of the bottle: it runs past below it. */
function haven(cat, r) {
  const side = Math.sign(cat.x - r.nx) || -r.way;
  const others = [...cats.values()].filter((each) => each !== cat && each.state !== 'gone');
  const spots = [];
  for (const way of [side, -side]) {
    for (let i = 0; i < 8; i++) {
      const x = aside(within(r.nx + way * rand(...BOLTS)));
      if (Math.abs(x - r.nx) < BOLTS[0] - 60) continue;
      const room_ = Math.min(BODY, ...others.map((each) => Math.min(Math.abs((each.step?.to ?? each.x) - x), Math.abs(each.home - x) + 40)));
      spots.push([room_, x]);
    }
    if (spots.length) break;
  }
  return spots.length ? spots.reduce((a, b) => (b[0] > a[0] ? b : a))[1] : within(cat.x + side * BOLTS[0]);
}

/* It was hit: up in the air, off as fast as it can, and when it is far enough away it shakes itself, looks back at who
   did that, and licks itself dry. Up on the tower it was hit too: down from it and off. */
function* flees(cat, r) {
  const here = () => rod === r && cat.state !== 'gone';
  const eyes = () => ({ flip: r.nx < cat.x });
  const mine = r.met.get(cat);
  const side = Math.sign(cat.x - r.nx) || -r.way;
  const spook = take(`${cat.coat}-spook`); // like any other jump, but with its back arched and every hair on end
  mine.runs = mine.fled = true;
  const was = cat.up;
  if (was) yield hop(cat, { x: within(cat.x + side * (cat.up > 90 ? 104 : 150)), up: 0 });
  else yield { ...hop(cat, { x: within(cat.x + side * 64), up: 0, clears: PANIC }), ...(spook && { leap: spook }) };
  const place = was ? null : refuge(cat); // only now: somebody else may have gone up meanwhile
  if (place) {
    [place.cat, cat.place] = [cat, place];
    const at = place.thing.x + ways(place)[0].dx;
    const foot = within(at + (cat.x < at ? -1 : 1) * RUNUP);
    if (Math.abs(foot - cat.x) > 12) yield bolts(cat, foot);
    yield* climb(cat, place);
  } else yield bolts(cat, haven(cat, r));
  yield* shaken(cat, r, eyes);
  mine.runs = false;
  for (let i = 0; here(); i++) {
    if (cat.up && !cat.place) yield ground(cat); // the tower was taken away
    if (i > 1 && !cat.place && Math.abs(cat.home - r.nx) > SPOOKS + 100) break; // it goes about its business again
    const sits = !cat.on || headroom(cat.on) >= tallest([`${cat.coat}-groom`]) + HEADS;
    yield flattened(cat, rand(1.2, 2.4), eyes());
    if (!here()) break;
    yield sits ? licks(cat, rand(2.5, 5) * taste(cat, 'groom'), { flip: Math.random() < 0.5 }) : flattened(cat, 2, eyes());
  }
  yield* rested(cat);
}

/* It shakes the water out of its coat. A kitten ducks before that and is thrown on its bottom by it: water only flies off it
   in the frames named `shake` in the phases of its film. */
function* shaken(cat, r, eyes) {
  const now = performance.now();
  const film = wetly(cat.coat, 'shake');
  const shows = film ? reel(film) : null;
  const long_ = shows ? shows.seq.length * shows.per : 700;
  const during = film && MOVES[film].phases?.shake;
  if (rod === r) {
    r.shakes.push({ cat, until: now + long_, many: 60, ...(during && { film, during }) });
    stirs(now);
  }
  if (shows) return void (yield { ...shows, ...eyes() });
  for (let i = 0; i < 12; i++) yield { ...acts(cat.coat, 'look'), ms: 60, loop: true, off: i % 2 ? 2.5 : -2.5, ...eyes() }; // until that is drawn it trembles
}

/* With less movement there is only the one that was asked, and it stays where it is. */
function* endures(cat, r) {
  const fond = likesWater(cat);
  const mine = r.met.get(cat);
  while (rod === r && cat.state !== 'gone') {
    const eyes = { flip: r.nx < cat.x };
    const { wet } = mine;
    mine.wet = false;
    if (fond) yield wet ? { ...cycle(`${cat.coat}-pet`), ms: 1600, loop: true, ...eyes } : { ...acts(cat.coat, r.on && Math.abs(r.bx - cat.x) < 90 ? 'bat' : 'look'), ms: 700, loop: true, ...eyes };
    else yield wet ? licks(cat, 2.5, eyes) : flattened(cat, 0.7, eyes);
  }
  yield* rested(cat);
}

/* The bottle is put away. Those that kept away from it look a moment longer, each its own while, and go back.
   A kitten that shakes itself first gets up again. */
function dries(why, now) {
  pack.forEach(treads);
  for (const cat of [...cats.values()]) {
    if (cat.busy !== 'water') continue;
    if (why !== 'hidden' && !calm && cat.state !== 'gone' && young(cat.coat) && [wetly(cat.coat, 'spook'), wetly(cat.coat, 'shake')].includes(cat.move)) continue; // it has had its fright and is on its way to its bottom: that is seen to its end
    cat.script = dried(cat, why === 'hidden' || calm ? 0 : rand(0.1, 0.9));
    if (cat.arc) continue; // when it has landed
    cat.x = cat.where(now);
    cat.put(cat.x);
    cat.step = null;
    cat.next(now);
  }
}

function* dried(cat, wait) {
  if (wait && !young(cat.coat)) yield flattened(cat, wait);
  yield* rested(cat);
}

/* What was drawn for it goes: the drops at once, the puddles as they dry. */
function drain(r) {
  clearTimeout(r.timer);
  stage.classList.remove('sprays');
  for (const el of [...r.drops, ...r.plays].map((each) => each.el).concat(r.spare, ...r.idle_.values())) el.remove();
  r.pools.forEach(shrinks);
  for (const img of read_.values()) img.src = ''; // or the web view would keep them; a puddle that still dries has its own
  read_.clear();
}

/* Whether there is still water in the air, or somebody shakes some off. */
const splashing = (r) => r.on || r.drops.length + r.shakes.length + r.plays.length > 0 || r.pull < PULLS || r.pools.some(({ rings }) => going.t - rings < RINGS);

/* Draws the bottle, the drops, each turned the way it flies, and the next picture of every strip that is being shown. A puff
   stays at the nozzle for as long as it comes out of it, and then where it is in the air. */
function mist(r) {
  const floor = window.innerHeight - GROUND;
  const now = going.t;
  const beat = (t) => Math.floor(((now - t) * 24) / 1000 + 0.01);
  r.toy.style.opacity = r.gone == null ? '' : '0';
  leafs(r.toy, 'prop-spray', r.pulled == null ? 0 : TRIGGER[beat(r.pulled)] || 0);
  r.toy.style.transform = `translate(${r.nx.toFixed(1)}px,${(floor - r.nh).toFixed(1)}px) scaleX(${r.way})`;
  for (const { el, x, h, vx, vh, size } of r.drops) {
    el.style.transform = `translate(${x.toFixed(1)}px,${(floor - h).toFixed(1)}px) rotate(${Math.atan2(-vh, vx).toFixed(2)}rad) scale(${size.toFixed(2)})`;
  }
  ripples(r, now);
  r.plays = r.plays.filter((play) => {
    const { el, name } = play;
    const { w, h, n, holds = 0, foot } = PROPS[name];
    const i = beat(play.t);
    if (i >= n) {
      el.className = 'wet spent';
      if (!r.idle_.has(name)) r.idle_.set(name, []);
      r.idle_.get(name).push(el);
      return false;
    }
    if (i < holds && play === r.puff) [play.x, play.h, play.way] = [r.nx, r.nh, r.way];
    leafs(el, name, i);
    const [left, up] = foot || [0, h / 2]; // which spot of the picture is at x, h
    el.style.transformOrigin = `${left}px ${up}px`;
    el.style.transform = `translate(${(play.x - left).toFixed(1)}px,${(floor - play.h - up).toFixed(1)}px) scale(${(play.way * play.size).toFixed(2)},${play.size.toFixed(2)})`;
    return true;
  });
}

/* Escape puts the menu away, or else the bottle. A press on the strip gives it the keyboard, which goes back to whoever
   had it when the bottle is gone. */
function escapes(event) {
  if (event.key !== 'Escape' || !(menu || spraying())) return;
  if (menu) shut('escape');
  else quit('escape', performance.now());
}
window.addEventListener('keydown', escapes);
