'use strict';
/* Furniture for the cats: a running wheel, a climbing tower and two bowls of glass. They are up from the start; the menu
   bar's menu takes them away and puts them up again, and what was taken away stays away.

   A cat that is let go over a piece, or near it, gets the free place nearest to where it was let go. On the tower it
   stays, whatever its session does, until it is taken off again; in the wheel it runs for a while.

   By themselves they go up too. A cat whose turn it is to be answered goes to the top, where it is seen, and one that
   lies or works up there makes room for it. One that rests gets the highest place that is left. If there are places
   to spare, one that works sitting goes up with its work for some minutes and then does what needs the ground. A cat
   whose session runs a command runs in the wheel, one cat at a time, and goes on for a little while after the
   command is done: many are over in a moment.

   Into the bowl a cat pours itself, one at a time, and then fills it. One that rests does it now and then, stays for
   some minutes and pours itself out again. One that was put there by hand stays like one on the tower, and one that is
   to be answered meanwhile stays as well: its tag is over it as ever. The kittens have a small bowl beside that one.
   They climb over its rim and go in headlong. It is a piece of its own: until it was put up or away itself it is there
   when the big one is, and until it was dragged itself it stands by that one.

   Where the furniture stands goes by where the cats have their seats: beside them, in the middle on either side of them,
   and all over the screen as they are. When another place is chosen for the cats it slides along to its own there.
   A piece can also be dragged along the ground, and stays there, also when the app is started again, until another
   place is chosen; whoever sits where it is put moves aside. Clicks go through everywhere but on what is drawn of it. With less movement nobody
   runs in the wheel and a cat is on the tower without having jumped.

   The places of the tower are of four kinds. On a board (`flat`) and in a round cushion (`round`) a cat sits or lies;
   in the hammock and in the house it only lies, whatever its session does. What of the tower is in front of a cat that
   lies in something is drawn once more with that cat, so one that jumps or walks past is in front of it all.

   This is read after sight.js and before cats.js, and only uses what is in there once the page is up. */

const KINDS = ['wheel', 'tower', 'bowl', 'basin']; // the bowls last: they go where the others leave room. The basin is the bowl of the kittens
const looks = (kind) => (GUISES[kind] || []).filter((each) => PROPS[titled(DRAWN[kind], each)]);
const look = (kind) => {
  const chosen = kind === 'tower' && put.tower?.old ? 'old' : put[kind]?.look;
  return looks(kind).includes(chosen) ? chosen : 'new';
};
const SINK = 4; // a paw is this far into a cushion, and behind the rim of the wheel
const PANTS = 10000; // ms a cat goes on in the wheel after its session's last command was done
const LEAPS = 1900; // points a second a second: how hard a cat that jumps up or down is pulled
const CLEARS = 24; // it comes this much higher than where it lands
const CROUCH = 0.2; // s it takes to push off
const LANDS = 0.24; // s from its paws touching until it goes on
const RISE = [150, 240]; // a rise of more than the first is taken in two if there is a free place between; one of more than the second always is
const TURN = 9; // degrees with every frame of the drawn gallop; the bands of the ring are 72 apart, and by much more than a third of that it would seem to turn the other way
const RUNUP = 88; // it jumps at a place from this far beside it
const SNAP = 40; // a cat let go this near what is drawn of a piece, itself or the pointer, gets a place on it
const STIR = 8; // a pointer that has moved less than this with a cat has not carried it anywhere
const WHIRL = 30000; // ms a cat that was put into the wheel by hand runs in it
const BERTH = 84; // nobody sits nearer to the edge of a piece than this
const ABREAST = 250; // nor than this to the tower's, where there is room: the tags of the cats on it are beside it
const HEADS = 10; // a cat that sits has this much air over its head
const SEATED = new Set(['tabby-knead', 'calico-file', 'cheese-type', 'tuxedo-watch', 'tuxedo-watch-2']); // the work that is done sitting or lying, and so on the tower too
const DESK = new Set(['tabby']); // this one has a desk to work at, and goes up with its work only when it is put there
const TAGS = 240; // from the tower to the bowl, where there is room: a tag beside the tower is as wide as that
const ALLEY = 320; // from the wheel to the tower at first, if the screen is wide enough: there is room for both bowls between them
const BEHIND = 22; // in the house a cat lies this much further back than its middle, so that its face is in the door
const CHIN = 22; // the middle of a head is this far under the top of a cat
const CORNER = 12; // the point of a tag is no nearer to a corner of it than this
const SPELL = { up: [240, 480], down: [120, 300] }; // s: how long one that works stays up there, and how long on the ground before it goes up again
/* Of the two bowls, that of the cats and the small one of the kittens. `off`: the middle of the bowl is this far right of
   the middle of the pictures that have it in them. `foot`: one sits this far left of the middle of the bowl before it
   pours itself in, and after it came out, and takes up `half` as much again. `plop`: one that is let go over the bowl goes
   on from this frame: all in but its hind paws. `brim`: and is shown falling until its paws are this high. */
const GLASS = { bowl: { off: 38, foot: 96, half: 42, plop: 13, brim: 40 }, basin: { off: 23.7, foot: 53, half: 24, plop: 44, brim: 26 } };
const glassOf = (coat) => things.get(young(coat) ? 'basin' : 'bowl');
const SOAK = [180, 420]; // s one stays in it that went by itself
const DRY = [600, 1500]; // and how long it does not go again
const TEMPTED = 0.3; // how likely one that rests goes in when it has lain for a while and nobody is in it
const SETTLED = 60000; // ms: one that has not been up this long yet does not leave for the wheel

const things = new Map(); // kind -> the piece that is up: { kind, el, x, w, h, places, ... }
let hauled = null; // the piece that is being dragged: { thing, by }
let vacant = false; // a place has come free, or could be got to now: cats without one are to look again
let lit = null; // the place a cat in hand would get if it were let go now, and what is drawn there
const glow = document.createElement('div');
glow.className = 'glow';

/* What is up and where, kept between runs: kind -> { up, at }, `at` in points from the right edge. */
const put = (() => {
  try {
    return JSON.parse(localStorage.getItem('things')) || {};
  } catch {
    return {};
  }
})();
function keepThings() {
  try {
    localStorage.setItem('things', JSON.stringify(put));
  } catch {
    // they last until the app closes
  }
}

/* Where a piece stands: where it was dragged to, or else where the cats leave room for it. With their seats at the right
   it is left of the last one, the tower on the far side of the wheel; on a screen too narrow for that the tower is at the
   left edge and the wheel beside it. With them at the left all that is the other way round. In the middle the cats have
   the tower on their left and the wheel on their right, and where they are all over the screen the furniture is as well.
   A bowl goes where there is room for it, and where there is none, beyond them all. */
function stands(thing) {
  const { at } = put[thing.kind] || {};
  if (at != null) return inside(thing, width() - at);
  if (!thing.glass) return inside(thing, Math.round(pitches()[thing.kind]));
  const [solid, left] = [[...things.values()].filter(({ glass }) => !glass), flank === 'left'];
  if (!solid.length) return nooks(thing) ?? inside(thing, width() / 2);
  return nooks(thing) ?? inside(thing, left ? Math.min(...solid.map(({ x, w }) => x - w / 2)) - 12 - thing.w / 2 : Math.max(...solid.map(({ x, w }) => x + w / 2)) + 12 + thing.foot + thing.half);
}

/* The middles of the tower and the wheel, by where the seats are. */
function pitches() {
  const [{ w: tower, perches }, { w: ring }] = [PROPS[titled('prop-tower', look('tower'))], PROPS['prop-wheel-ring']];
  if (flank === 'wide') return { tower: width() * 0.2, wheel: width() * 0.8 };
  const long = (SEATS - 1) * GAP;
  if (flank === 'center') return { tower: (width() - long - tower) / 2 - ABREAST, wheel: (width() + long + ring) / 2 + BERTH + 24 };
  const wheel = width() - FIRST - long - 260;
  const apart = (tower + ring) / 2 + clamp(width() - FIRST - (SEATS - 1) * 150 - tower - ring - 100, 12, ALLEY);
  const left = Math.max(wheel - apart, tower / 2 + 4, NEAR + tower / 2 - Math.min(...perches.map(([x]) => x)));
  const found = { tower: left, wheel: Math.max(wheel, left + apart) };
  return flank === 'left' ? { tower: width() - found.tower, wheel: width() - found.wheel } : found;
}

/* Whether a bowl would stand clear of the other pieces at x, and with it a cat that sits before it (`foot`). The basin
   goes by where the bowl is, and not the other way round. */
const clearOf = (thing, x, foot) => [...things.values()].every((each) => each === thing || each.kind === 'basin'
  || x - (foot ? thing.foot + thing.half : thing.w / 2) >= each.x + each.w / 2 || x + thing.w / 2 <= each.x - (each.glass ? each.foot + each.half : each.w / 2));

/* Where the basin may stand by the bowl: left of whoever sits before that, or close to it on the other side. */
function beside() {
  const [{ x, w }, { bowl, basin }] = [things.get('bowl'), GLASS];
  const small = PROPS['prop-bowl-small'].w;
  return [x - bowl.foot - bowl.half - 8 - small / 2, x + w / 2 + 8 + basin.foot + basin.half].map(Math.round);
}

/* A place for a bowl: on the far side of the tower from the cats, beyond the tags there, or else close to the wheel, or on
   the other side of what stands there. For the basin it is by the bowl, if that is up. */
function nooks(thing) {
  if (thing.kind === 'basin' && things.has('bowl')) return beside().find((x) => x === inside(thing, x) && clearOf(thing, x, true)) ?? null;
  const [wheel, tower] = [things.get('wheel'), things.get('tower')];
  const left = (each, by) => (each ? [each.x - (each.w + thing.w) / 2 - by] : []);
  const right = (each, by) => (each ? [each.x + each.w / 2 + Math.max(thing.w / 2 + by, thing.foot + thing.half)] : []); // whoever is about to go in sits left of it
  const alone = (x) => (wheel || tower ? [] : [x]);
  const edge = width() - FIRST - (SEATS - 1) * GAP - 260;
  const spots = {
    right: () => [...left(tower, TAGS), ...left(wheel, 8), ...left(tower, 40), ...alone(edge)],
    left: () => [...right(tower, TAGS), ...right(wheel, 8), ...right(tower, 40), ...alone(width() - edge)],
    center: () => [...right(wheel, 8), ...left(tower, TAGS), ...left(tower, 40), ...left(wheel, 8), ...right(tower, 40), ...alone(width() - edge)],
    wide: () => [width() / 2, ...left(wheel, 8), ...right(tower, 40)],
  }[flank]();
  return spots.map(Math.round).find((x) => x === inside(thing, x) && clearOf(thing, x, true)) ?? null;
}

/* Pieces that were put up where they would stand in each other: the wheel goes to the nearer side of the tower where
   there is room, and the bowl to where it stands at first. What was dragged there on purpose stays until the next time. */
function untangle() {
  unhook();
  const bowl = things.get('bowl');
  if (bowl && !clearOf(bowl, bowl.x)) {
    const { at } = put.bowl;
    delete put.bowl.at;
    shiftThing(bowl, stands(bowl));
    if (at != null) put.bowl.at = at;
  }
  follows();
}

/* The basin: until it was asked for or put away itself it is up while the bowl is, if there is room for another one by
   that. It stands by the bowl until it is dragged somewhere else. */
function follows() {
  const [bowl, basin] = ['bowl', 'basin'].map((kind) => things.get(kind));
  const { up, at, asked } = put.basin || {};
  const roomy = () => at != null || asked || put.bowl.asked || put.bowl.at != null || nooks(basin || { kind: 'basin', ...MAKES.basin() }) != null;
  if (!PROPS['prop-bowl-small'] || up === false || !(asked || bowl) || !roomy()) {
    if (!basin) return;
    clear('basin');
    if (up !== false) delete put.basin.up;
    return;
  }
  if (!basin) raise('basin');
  const small = things.get('basin');
  const x = stands(small);
  shiftThing(small, clearOf(small, x) ? x : nooks(small) ?? x);
}

function unhook() { // the two big ones
  const [wheel, tower] = [things.get('wheel'), things.get('tower')];
  if (!wheel || !tower) return;
  const by = (wheel.w + tower.w) / 2;
  if (Math.abs(wheel.x - tower.x) >= by) return;
  const free = [-1, 1].map((side) => tower.x + side * (by + 12)).filter((x) => x === inside(wheel, x));
  if (free.length) shiftThing(wheel, free.reduce((a, b) => (Math.abs(b - wheel.x) < Math.abs(a - wheel.x) ? b : a)));
}

/* It stays on the screen, and so do the cats on it. */
function inside(thing, x) {
  const [least, most] = [-1, 1].map((side) => Math.max(thing.w / 2 + 4, ...thing.places.map(({ dx }) => NEAR + side * dx), thing.glass && side < 0 ? NEAR + thing.foot : 0));
  return clamp(x, least, Math.max(least, width() - most));
}

/* The picture at this address, as soon as it can be had. What shows it by its style asks for it once and hears nothing when that
   was in vain: in the demo the line may be gone for a moment, and a piece without its picture would be missing until the page is
   loaded again. So it is asked for here as well, which is one and the same request. If it does not come, or nobody answers, it is
   asked for again, less and less often, as the films are: see misses() in cats.js. That is under another address each time, as the
   browser stays with what has become of the last one, and once for all who want it. `found` is given the picture, and how often it
   was asked for before. */
const SILENT = 60; // times as long as after a refusal, until it is asked for again without any answer: on a slow line it may just take its time, and a second one would only make that longer
const sought = new Map(); // address -> what to do with the picture, of all who wait for it
function seeks(at, found) {
  if (sought.has(at)) return void sought.get(at).push(found);
  const waiting = [found];
  sought.set(at, waiting);
  let [times, next, here] = [0, 0, false];
  const again = (ms) => {
    clearTimeout(next);
    if (!here) next = setTimeout(asks, ms);
  };
  function asks() {
    const [img, nth] = [new Image(), times++];
    img.onload = () => {
      if (here) return; // the one that was asked for after it was faster
      here = true;
      again();
      sought.delete(at);
      for (const each of waiting) each(img, nth);
    };
    img.onerror = () => {
      say({ pictures: [[at, 'missing']] });
      again(patience(nth));
    };
    again(SILENT * patience(nth));
    if (nth) img.fetchPriority = 'high'; // WebKit keeps back what is not in the page itself while two pictures of the page have no answer
    img.src = nth ? `${at}?${nth}` : at;
  }
  asks();
}

/* Puts the picture at this address on an element. */
function wears(el, at) {
  el.style.backgroundImage = `url(${at})`;
  seeks(at, ({ src }, nth) => {
    if (nth) el.style.backgroundImage = `url(${src})`;
  });
}

function part(name, left, bottom) {
  const el = document.createElement('div');
  el.className = 'part';
  Object.assign(el.style, { width: `${PROPS[name].w}px`, height: `${PROPS[name].h}px`, left: `${left}px`, bottom: `${bottom}px` });
  wears(el, `sprites/${name}.webp`);
  return el;
}

/* Which points of a picture are drawn, read from the picture itself. Where that cannot be read, all of them are. */
function outline(name) {
  const { w, h } = PROPS[name];
  const drawn = { w, h, has: () => true };
  seeks(`sprites/${name}.webp`, (img) => img.decode().then(() => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [w, h];
    const g = canvas.getContext('2d');
    g.drawImage(img, 0, 0, w, h);
    const { data } = g.getImageData(0, 0, w, h);
    drawn.has = (x, y) => data[(Math.floor(y) * w + Math.floor(x)) * 4 + 3] > 40;
  }).catch(() => say({ outline: name, read: false })));
  return drawn;
}

/* The pieces: what each is made of, how big it is, and where on it a cat can be. A place is so far right of the
   middle and so high; `w` is how wide it is. `parts` are for finding out what the pointer is on. */
const MAKES = {
  tower() {
    const drawn = titled('prop-tower', look('tower'));
    const { w, h, perches, hang } = PROPS[drawn];
    const [front, bob] = [PROPS['prop-tower-front'], hang && PROPS['prop-tower-pom']];
    const pom = bob && part('prop-tower-pom', hang[0] - w / 2 - bob.hub[0], hang[1] - bob.hub[1]);
    if (pom) pom.style.transformOrigin = `${bob.hub[0]}px ${bob.h - bob.hub[1]}px`;
    return {
      w, h, pom, dangles: pom && { x: hang[0] - w / 2, up: hang[1] - bob.h * 0.7 },
      els: [part(drawn, -w / 2, 0), ...(pom ? [pom] : [])],
      parts: [{ left: -w / 2, bottom: 0, drawn: outline(drawn) }],
      places: perches.map(([x, up, wide, sort = 'flat']) => {
        const [mid, house] = [x - w / 2, sort === 'house'];
        const half = wide * (house ? 1.07 : 0.7);
        return {
          mid, dx: house ? mid - BEHIND : mid, up: Math.round(up) - SINK, w: wide, wall: house ? half : wide / 2, sort, lies: house || sort === 'hammock',
          front: front && front.w === w && sort !== 'flat' ? { left: mid - half, bottom: up - 24, w: 2 * half, h: house ? 110 : 52 } : null,
        };
      }).sort((a, b) => a.up - b.up),
    };
  },
  wheel() {
    const [rim, foot, deep] = ['ring', 'stand', 'floor'].map((name) => titled(`prop-wheel-${name}`, look('wheel')));
    const [ring, stand] = [PROPS[rim], PROPS[foot]];
    const under = stand.hub[1] - ring.hub[1]; // from the ground to the lowest point of the ring
    const round = part(rim, -ring.hub[0], under);
    round.className = 'part ring';
    const floor = PROPS[deep] && part(deep, -ring.hub[0], under); // the inside of the drum, behind the cat
    if (floor) floor.className = 'part ring';
    return {
      w: ring.w, h: under + ring.h, ring: round, floor, inner: ring.hub[1] - ring.run,
      els: [round, part(foot, -stand.hub[0], 0)],
      parts: [{ left: -ring.hub[0], bottom: under, drawn: outline(rim) }, { left: -stand.hub[0], bottom: 0, drawn: outline(foot) }],
      places: [{ dx: 0, mid: 0, up: Math.round(under + ring.run) - SINK, w: ring.w - 2 * ring.run }],
    };
  },
  bowl: () => blown('bowl'),
  basin: () => blown('basin'),
};

function blown(kind) {
  const { w, h } = PROPS[DRAWN[kind]];
  const has = (x, y) => Math.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2)) <= 1; // one sees through it, and it is taken hold of all the same
  return { w, h, glass: true, ...GLASS[kind], els: [part(DRAWN[kind], -w / 2, 0), ...stuck(kind)], parts: [{ left: -w / 2, bottom: 0, drawn: { w, h, has } }], places: [{ dx: 0, mid: 0, up: 0, brim: GLASS[kind].brim, w }] };
}

/* The tag that hangs from the rim of a bowl, a small one from the small one. While a cat is in there the bowl is in the
   picture of the cat, and the tag is put on that. */
function stuck(kind) {
  const label = PROPS['prop-bowl-label'];
  if (!label) return [];
  const [whole, own] = [PROPS['prop-bowl'], PROPS[DRAWN[kind]]];
  const size = kind === 'basin' ? 0.75 : 1;
  const el = part('prop-bowl-label', (label.dx * own.w) / whole.w - (label.w * size) / 2, ((label.up + label.h) * own.h) / whole.h - label.h * size);
  if (size < 1) Object.assign(el.style, { width: `${label.w * size}px`, height: `${label.h * size}px` });
  return [el];
}

function labels(cat, on) {
  if (on === Boolean(cat.sticker)) return;
  cat.sticker?.remove();
  [cat.sticker] = on ? stuck(young(cat.coat) ? 'basin' : 'bowl') : [];
  if (cat.sticker) cat.body.append(cat.sticker, cat.tag); // the tag is in front of it
}

/* What of the tower is in front of a cat that lies in or on this place of it, drawn with the cat; or nothing. */
function tuck(cat, place) {
  if (cat.veil) cat.veil.remove();
  cat.veil = null;
  cat.el.classList.toggle('onto', Boolean(place && !place.thing.ring));
  if (!place) return;
  const { thing } = place;
  cat.el.style.setProperty('--floor', thing.places.indexOf(place)); // the lower ones are in front, as their tags may be on the floor above
  if (!place.front) return;
  const { left, bottom, w, h } = place.front;
  const veil = (cat.veil = document.createElement('div'));
  veil.className = 'veil';
  Object.assign(veil.style, {
    left: `${left - place.dx}px`, bottom: `${bottom - place.up}px`, width: `${w}px`, height: `${h}px`,
    backgroundSize: `${thing.w}px ${thing.h}px`, backgroundPosition: `${-(left + thing.w / 2)}px ${-(thing.h - bottom - h)}px`,
  });
  wears(veil, 'sprites/prop-tower-front.webp');
  cat.body.append(veil);
  cat.body.append(cat.tag); // in front of it
}

/* The pompom under the top of the tower swings for a moment, away from what touched it, and is still again: a cat has
   jumped, or come past it, or given it a pat. */
function jog(thing, side = 1, far = 1) {
  const now = performance.now();
  if (!thing || !thing.pom || calm || now < thing.swings) return;
  thing.swings = now + 900;
  const swing = Array.from({ length: 13 }, (_, i) => ({ transform: `rotate(${(-side * far * 24 * Math.sin((i * Math.PI) / 2) * Math.exp(-i / 4)).toFixed(1)}deg)`, easing: i % 2 ? 'ease-in' : 'ease-out' }));
  swing[12].transform = 'rotate(0deg)';
  thing.pom.animate(swing, { duration: 3600 });
}

/* Something is at x, so high over the ground, on its way to that side: past the pompom, perhaps. */
function brush(x, up, side) {
  const thing = things.get('tower');
  if (thing && thing.dangles && Math.abs(x - thing.x - thing.dangles.x) < 56 && Math.abs(up - thing.dangles.up) < 70) jog(thing, side, 0.7);
}

/* Puts a piece up, or takes it away. */
function raise(kind) {
  if (things.has(kind) || !PROPS[DRAWN[kind]]) return;
  const made = MAKES[kind]();
  const el = document.createElement('div');
  el.className = `thing ${kind}`;
  el.append(...made.els);
  const thing = { kind, el, x: 0, ...made };
  if (thing.floor) {
    thing.back = document.createElement('div');
    thing.back.className = 'thing back';
    thing.back.append(thing.floor);
    stage.append(thing.back);
  }
  for (const place of thing.places) Object.assign(place, { thing, cat: null });
  put[kind] = { ...put[kind], up: true };
  things.set(kind, thing);
  shiftThing(thing, stands(thing));
  stage.append(el);
  vacant = true;
}

function clear(kind) {
  const thing = things.get(kind);
  if (!thing) return;
  if (hauled && hauled.thing === thing) {
    hauled = null;
    stage.classList.remove('hauls');
  }
  if (lit && lit.thing === thing) light(null);
  put[kind] = { ...put[kind], up: false };
  const at = thing.clawed && clawing();
  things.delete(kind);
  thing.el.remove();
  thing.back?.remove();
  for (const cat of cats.values()) {
    if (lingers(cat, thing)) again(cat, performance.now());
    if (thing.ring) cat.whirls = 0;
    if (thing.glass) cat.soaks = 0;
    if (cat.perched?.thing === thing) cat.perched = null;
    if (!thing.ring && (!cat.on || cat.on.thing === thing)) tuck(cat, null);
  }
  for (const { cat } of thing.places) {
    if (!cat) continue;
    vacate(cat);
    if (cat.busy) { // petted up there, it goes on with that on the ground: until it is done it would hang in the air
      cat.level();
      cat.put(cat.x);
    }
    again(cat, performance.now()); // it comes down to the ground first
  }
  if (at && !thing.places.some(({ cat }) => cat === at)) again(at, performance.now());
}

/* Another look was chosen for the tower or the wheel. If one is up, the other takes its place: the cats on it come down
   and go up again, and one that was put there by hand gets the place in the new one that is about as high. */
function refit(kind, to) {
  const was = things.get(kind);
  if (to === look(kind)) return tell();
  const sat = was ? [...cats.values()].filter((cat) => cat.perched?.thing === was).map((cat) => [cat, cat.perched.up]) : [];
  const spun = was?.ring ? [...cats.values()].map((cat) => [cat, cat.whirls]) : [];
  if (was) clear(kind);
  put[kind] = { ...put[kind], ...(kind === 'tower' ? { old: to === 'old' } : { look: to }) };
  if (was) {
    raise(kind);
    for (const [cat, whirls] of spun) cat.whirls = whirls; // put into it by hand, it goes on in the other one
    const { places } = things.get(kind);
    for (const [cat, up] of sat) {
      const free = places.filter((place) => lets(place, cat) && !sat.some(([each]) => each.perched === place));
      if (free.length) cat.perched = free.reduce((a, b) => (Math.abs(b.up - up) < Math.abs(a.up - up) ? b : a));
    }
    for (const cat of cats.values()) if (cat.arc) cat.late = true; // those that jump down look for a place when they have landed
    untangle();
    yields(performance.now());
    poke();
    point(last);
  }
  keepThings();
  tell();
}

/* The menu bar's menu or the settings were used, or the page has just come up: `kind` changes, or what was never taken away is put up.
   A bowl that is put up now has a cat in it soon.
   The other side is told what is up, for the ticks in the menu, and how high over the ground the pointer is to be
   followed. */
function furnish(kind) {
  const [, piece, shape] = /^(wheel|tower)-(\w+)$/.exec(kind || '') || [];
  if (shape === 'up') { // a look was chosen for it in the settings: it is there then, however often that is asked
    if (things.has(piece)) return tell();
    kind = piece;
  } else if (shape) return refit(piece, shape);
  if (kind === 'bowl') put.basin = { ...put.basin, up: things.has('basin'), asked: true }; // from now on that one goes by itself
  if (kind) {
    (things.has(kind) ? clear : raise)(kind);
    put[kind].asked = true;
  } else {
    for (const each of ['wheel', 'tower']) if (put[each]?.up !== false) raise(each);
    offers();
  }
  untangle();
  if (GLASS[kind]) invites(things.get(kind), performance.now());
  keepThings();
  yields(performance.now());
  tell();
  poke();
  point(last);
}

/* The bowl is up without having been asked for, but only where there is room for it. */
function offers() {
  const { up, at, asked } = put.bowl || {};
  if (!PROPS['prop-bowl'] || up === false) return;
  if (asked || at != null || nooks(things.get('bowl') || { kind: 'bowl', ...MAKES.bowl() }) != null) return raise('bowl');
  clear('bowl');
  delete put.bowl;
}

/* The menu of a piece, for the right button on it: what it can look like, each a small picture of itself, and putting it
   away. */
const SIGHT = [104, 92]; // points, the room for a picture
function showcase({ kind }, el) {
  const all = looks(kind).length > 1 ? looks(kind) : [];
  el.classList.add('looks');
  return [all, opens ? ['away', 'settings'] : ['away']].filter((group) => group.length).flatMap((group) => {
    const box = document.createElement('div');
    box.className = 'group';
    box.role = 'group';
    el.append(box);
    return group.map((each) => {
      const made = each === 'away' || each === 'settings' ? choice(each, WORDS[each], null, icon()) : choice('look', WORDS[`${kind}-${each}`], each === look(kind), sight(kind, each, SIGHT));
      box.append(made);
      return { kind: each, el: made };
    });
  });
}

function alter(thing, to) {
  if (things.get(thing.kind) !== thing) return; // it has been taken away meanwhile
  if (to === 'away') furnish(thing.kind);
  else refit(thing.kind, to);
}

/* The cat nearest to a bowl that rests and may go where it likes has a look at it at once; at the basin it is a kitten. */
function invites(bowl, now) {
  const far = (cat) => Math.abs(cat.x - bowl.x);
  const near = bowl && [...cats.values()].filter((cat) => cat.state === 'rest' && !cat.perched && !cat.ashore && !cat.busy && !cat.sport && !cat.held && !cat.hung && !cat.arc && pours(cat.coat) && glassOf(cat.coat) === bowl).sort((a, b) => far(a) - far(b))[0];
  if (!near || calm) return;
  near.soaks = now + rand(...SOAK) * 1000;
  again(near, now);
}

function tell() {
  const reach = Math.max(0, ...[...things.values()].map((thing) => thing.h + 100)); // a cat on top of it, and its tag
  invoke('things', { ...Object.fromEntries(KINDS.map((kind) => [kind, things.has(kind)])), ring: look('wheel'), old: look('tower') === 'old', reach });
  say({ things: [...things.values()].map(({ kind, x }) => [kind, Math.round(x)]) });
}

/* Whether a cat is up on this piece without a place on it: it was called away to play or to the catnip, and is still there. */
const lingers = (cat, thing) => Boolean(cat.up && !cat.on && cat.stood?.thing === thing && !cat.arc && !cat.sport && !cat.held && !cat.hung);

/* Moves a piece and the cats that are on it. */
function shiftThing(thing, x) {
  const at = thing.clawed && clawing();
  if (at && x !== thing.x) { // what it scratches is pulled away from under its paws
    thing.clawed = null;
    again(at, performance.now());
  }
  const by = x - thing.x;
  thing.x = x;
  for (const cat of cats.values()) if (by && lingers(cat, thing)) cat.put((cat.x += by)); // at play up there it has no place, and goes with it all the same
  thing.el.style.transform = `translate3d(${Math.round(x)}px,0,0)`;
  if (thing.back) thing.back.style.transform = thing.el.style.transform;
  for (const place of thing.places) {
    const { cat } = place;
    if (!cat || cat.on !== place || cat.arc) continue;
    cat.put((cat.x = x + place.dx));
    crowded = true;
  }
  if (mugs.size) minds(performance.now());
}

/* The piece whose drawn part a point of the strip is on. */
function thingAt(x, y) {
  let found = null;
  for (const thing of things.values()) {
    const [dx, up] = [x - thing.x, over(y)];
    if (thing.parts.some(({ left, bottom, drawn }) => dx >= left && dx < left + drawn.w && up >= bottom && up < bottom + drawn.h && drawn.has(dx - left, drawn.h - 1 - (up - bottom)))) found = thing;
  }
  return found;
}

/* A piece is dragged along the ground. */
function haulThing(x) {
  const { thing, by } = hauled;
  shiftThing(thing, inside(thing, x + by));
  const basin = thing.kind === 'bowl' && put.basin?.at == null && things.get('basin');
  if (basin) shiftThing(basin, stands(basin)); // it comes along
}

function setDown() {
  const { thing } = hauled;
  hauled = null;
  put[thing.kind].at = Math.round(width() - thing.x);
  keepThings();
  yields(performance.now());
  say({ thing: thing.kind, put: Math.round(thing.x) });
}

/* The spans of the ground that furniture takes up, from the right, each [from, to]: nobody sits there. `wide` counts in
   the room for the tags beside the tower. */
function taken(wide) {
  const list = [];
  for (const { x, w, ring, glass, foot } of [...things.values()].sort((a, b) => b.x + b.w / 2 - a.x - a.w / 2)) {
    const by = w / 2 + (wide && !ring && !glass ? ABREAST : BERTH);
    const [from, to] = [x - (glass ? foot + 60 : by), x + by]; // before the bowl there is to be room for the one that goes in
    const before = list.at(-1);
    if (before && to >= before[0]) [before[0], before[1]] = [Math.min(before[0], from), Math.max(before[1], to)];
    else list.push([from, to]);
  }
  return list;
}
const blocks = (list, x) => list.some(([from, to]) => x > from && x < to);

/* The nearest spot to this one that is not in front of furniture. */
function aside(x) {
  const list = taken();
  if (!blocks(list, x)) return x;
  const free = list.flat().filter((each) => each === within(each));
  return free.length ? free.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a)) : x;
}

/* Furniture was put up, or put down somewhere: whoever has its seat there gets another one, put there by hand or not. */
function yields(now) {
  fit();
  const list = taken();
  for (const cat of cats.values()) {
    if (cat.state === 'gone' || cat.home == null || !blocks(list, cat.home)) continue;
    cat.byHand = false;
    seats.delete(cat.slot);
    seat(cat);
    seats.add(cat.slot);
    if (!cat.place) again(cat, now);
  }
}

/* The screen changed size, or everything goes back to where it was at first. */
function replaceThings(first) {
  if (first) for (const kind of KINDS) if (put[kind]) delete put[kind].at;
  if (first) keepThings();
  const had = [...things.keys()].join();
  const stood = new Map([...things.values()].map((thing) => [thing, thing.x]));
  const back = (thing) => thing && shiftThing(thing, stands(thing));
  for (const kind of ['wheel', 'tower']) back(things.get(kind));
  unhook();
  offers();
  back(things.get('bowl'));
  untangle();
  if (first) for (const [thing, x] of stood) if (things.get(thing.kind) === thing) comesAlong(thing, thing.x - x);
  if (had !== [...things.keys()].join()) tell();
}

/* A piece is seen on its way to where it is already, with the cats on it. */
const ALONG = 700; // ms
function comesAlong(thing, by) {
  if (!by || calm || paused) return;
  const along = [...cats.values()].filter((cat) => cat.on?.thing === thing && !cat.arc);
  for (const el of [thing.el, thing.back, ...along.map((cat) => cat.el)]) {
    const to = el?.style.transform;
    if (to) el.animate([{ transform: `translate3d(${-by}px,0,0) ${to}` }, { transform: to }], { duration: ALONG, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
  }
}

/* A cat needs its run and its jump for all this. A kitten goes up only when it is put there. */
const legs = (coat) => !young(coat) && Boolean(MOVES[`${coat}-chase`] && MOVES[`${coat}-leap`]?.phases);

/* The picture of a coat's jump: the film of it, or as it was drawn. */
function springs(coat) {
  const film = take(`${coat}-leap`);
  return film && MOVES[film].phases ? film : `${coat}-leap`;
}
const hop = (cat, arc) => ({ arc, leap: springs(cat.coat) });

/* The way up to a place on the tower, in as few jumps as can be: where the rise is a lot for one, over the highest
   free place it can get to, and where it is too much, over one that is taken as well, past whoever lies there. */
function ways(place, from = 0) {
  const way = [];
  let up = from;
  while (place.up - up > RISE[0]) {
    const near = place.thing.places.filter((each) => !each.lies && each.up > up && each.up < place.up && each.up - up <= RISE[0]);
    const next = near.filter((each) => !each.cat).at(-1) || (place.up - up > RISE[1] ? near.at(-1) : null);
    if (!next) break;
    way.push(next);
    up = next.up;
  }
  return [...way, place];
}

/* Whether a cat may go to a place by itself: nobody is there, and it is not the one a cat in hand was taken from, which
   may be put back. */
const empty = (place) => !place.cat && carried?.grasp?.left !== place;

/* The free place of these pieces that is nearest to a cat of this coat whose paws are so high over the ground at x. */
function nearest(pieces, x, paws, coat) {
  const far = (place) => Math.hypot(place.thing.x + place.dx - x, (place.brim ?? place.up) - paws);
  const free = pieces.filter(({ ring, glass, kind }) => (!ring || !calm) && (!glass || (pours(coat) && kind === glassOf(coat)?.kind))).flatMap((thing) => thing.places.filter((place) => !place.cat));
  return free.length ? free.reduce((a, b) => (far(b) < far(a) ? b : a)) : null;
}

/* The place a cat in hand gets if it is let go now: of the pieces that it or the pointer is over or near, the nearest
   one that is free. A cat that was taken from a place and not carried anywhere gets that one back. */
function aim(cat) {
  const g = cat.grasp;
  if (g.stir < STIR) return g.left && !g.left.cat && things.get(g.left.thing.kind) === g.left.thing ? g.left : null;
  const { h: tall } = MOVES[`${cat.coat}-hang`];
  const [x, paws] = cat.hung ? [cat.hung.tx - cat.hung.neck[0], cat.hung.th - tall] : [cat.x, g.rise()];
  if (Math.abs(x - (cat.brushed ?? x)) > 3) brush(x, paws + tall / 2, Math.sign(x - cat.brushed)); // carried past the pompom
  cat.brushed = x;
  const by = ({ x: middle, w, h, glass }, at, half, low, high) => (Math.abs(at - middle) <= w / 2 + SNAP + half && low <= h + SNAP && high >= -SNAP) || (glass && Math.abs(at - middle) <= w / 2 && low > h); // into the bowl it falls from any height
  const place = nearest([...things.values()].filter((thing) => by(thing, g.px, 0, g.up, g.up) || by(thing, x, 30, paws, paws + tall)), x, paws, cat.coat);
  if (place?.thing.glass) warm(MOVES[TAKES[`${cat.coat}-pour`][0]].then || TAKES[`${cat.coat}-pour`][0]); // it is in there the moment it is let go
  return place;
}

/* Lights the place up that a cat in hand would get, faintly, or none. It is drawn into the picture of the piece. */
function light(place) {
  if (place === lit) return;
  lit = place;
  glow.remove();
  if (!place) return;
  const { ring, glass, h } = place.thing;
  const wide = Math.round(place.w + (ring ? 0 : glass ? 60 : 24));
  Object.assign(glow.style, { width: `${wide}px`, left: `${Math.round(place.mid - wide / 2)}px`, bottom: `${glass ? Math.round(h / 2) - 32 : place.up - 20}px` });
  if (ring || glass) place.thing.el.prepend(glow); // behind the ring, in the layer of the stand, and behind the glass
  else place.thing.el.append(glow);
}

/* A cat was put on a piece by hand. */
function settles(cat, place, now) {
  [cat.perched, cat.whirls, cat.soaks] = place.thing.ring ? [null, now + WHIRL, 0] : [place, 0, 0];
  [cat.ashore, cat.whim] = [false, null];
}

/* Which kind of furniture a cat is to be on now. None for one that was put on the ground by hand: it stays there until
   its session does something else. */
function calls(cat, now) {
  if (!cat.state || cat.state === 'gone' || bored(cat, now)) return null;
  const bowl = glassOf(cat.coat);
  const free = bowl && (cat.place === bowl.places[0] || empty(bowl.places[0]));
  if (cat.perched && (!cat.perched.thing.glass || free)) return cat.perched.thing.kind;
  const wheel = things.get('wheel');
  const turns = !calm && wheel && (cat.place === wheel.places[0] || empty(wheel.places[0])); // it is there, and nobody else is in it
  if (now < cat.whirls && turns) return 'wheel';
  if (cat.ashore) return null;
  if (housed(cat)) return cat.whim?.kind === 'bowl' ? free && bowl.kind : things.has(cat.whim?.kind) ? cat.whim.kind : null;
  if (cat.state !== 'work') return free && now < cat.soaks && (cat.state === 'rest' || cat.place === bowl.places[0]) ? bowl.kind : 'tower';
  if (turns && (cat.doing === 'run' || now - cat.ran < PANTS)) return 'wheel';
  return cat.lofty && !DESK.has(cat.coat) ? 'tower' : null;
}

const RANKS = ['work', 'rest', 'wait'];

/* Who goes before whom on the tower. Nobody moves for less, and nobody who was put there by hand moves at all. */
const rank = (cat) => (cat.perched || cat.busy || cat.held || cat.hung ? 3 : RANKS.indexOf(cat.told));

/* Whether a cat goes to a place by itself as far as the place is concerned: only one that rests lies in the hammock and
   in the house. */
const lets = (place, cat) => cat.state === 'rest' || !place.lies;

/* How much room there is over a place up to the next one above it. */
function headroom(place) {
  const over = place.thing.places.filter((each) => each.up > place.up && Math.abs(each.dx - place.dx) < (each.w + place.w) / 2 - 24);
  return Math.min(Infinity, ...over.map((each) => each.up)) - place.up;
}
const tallest = (moves) => Math.max(...moves.flatMap((move) => [finest(move), ...(TAKES[move] || [])]).filter((name) => MOVES[name]).flatMap((name) => MOVES[name].tall));
const OVERLAP = 30; // points: so much wider than its place up there a picture may be
const aloft = (place, move) => !place.lies && !place.thing.glass && !place.thing.ring && MOVES[TAKES[move][0]].w <= place.w + OVERLAP && headroom(place) >= tallest([move]) + HEADS; // there is room for that up there
const seated = (coat) => WORKS[coat].filter(([move]) => SEATED.has(move));

/* The place on the tower that a cat is to have by itself: the one it was put on, or else, if it waits for you, the
   highest that it can sit on and nobody has who waits too; if it rests, the highest that is free, or one of somebody
   who works, and if it lives here, any that is free; and if it works, the lowest that is free and high enough for how it sits. */
function suits(cat, { places }) {
  if (cat.perched && places.includes(cat.perched) && (!cat.perched.cat || cat.perched.cat === cat || rank(cat.perched.cat) < 3)) return cat.perched;
  const mine = rank(cat);
  const up = places.filter((each) => lets(each, cat));
  const down = [...up].reverse();
  const free = (each) => empty(each) || each.cat === cat;
  if (cat.state === 'wait') return down.find((each) => free(each) || (each.cat && rank(each.cat) < mine));
  if (cat.place) return cat.place;
  if (housed(cat)) return any(down.filter(free));
  if (cat.state === 'rest') return down.find(free) || down.find((each) => each.cat && rank(each.cat) < mine);
  const tall = tallest(seated(cat.coat).map(([move]) => move)) + HEADS;
  return up.find((each) => free(each) && headroom(each) >= tall) || up.find(free);
}

/* Gives a cat a place of this kind, or a better one than it has. Whoever has it already and is to make room for it
   looks for another. */
function claim(cat, kind) {
  const thing = things.get(kind);
  if (!thing || (!legs(cat.coat) && !thing.glass && !cat.perched && !cat.whirls)) return null;
  const place = kind === 'tower' ? suits(cat, thing) : thing.places.find((each) => empty(each) || each.cat === cat);
  if (!place) return null;
  if (cat.place === place) return place;
  const { cat: other } = place;
  if (cat.place) vacate(cat);
  if (other) vacate(other);
  place.cat = cat;
  cat.place = place;
  cat.until = performance.now() + rand(...SPELL.up) * 1000;
  if (other) again(other, performance.now());
  return place;
}

/* Its session goes to work: it does that up on the tower for now, unless somebody who rests or waits has no place. */
function begins(cat, now) {
  cat.lofty = ![...cats.values()].some((each) => each !== cat && !each.place && each.state !== 'work' && legs(each.coat) && calls(each, now) === 'tower');
  cat.until = now + rand(...SPELL[cat.lofty ? 'up' : 'down']) * 1000;
}

/* Whether one that works on the ground is to go up with its work now: it has been down for long enough, and there is a
   place to spare. With less movement it stays where it is, up there or down here. */
function due(cat) {
  const now = performance.now();
  const tower = things.get('tower');
  if (calm || !tower || cat.ashore || DESK.has(cat.coat) || !legs(cat.coat) || (!cat.lofty && now < cat.until) || !tower.places.some((each) => lets(each, cat) && empty(each))) return false;
  return (cat.lofty = true);
}

/* At work up there, until it has been up for long enough. One that was put there stays. */
function* toils(cat) {
  const ways = seated(cat.coat);
  while (cat.perched || calm || performance.now() < cat.until) yield* works(cat, ways);
  [cat.lofty, cat.until] = [false, performance.now() + rand(...SPELL.down) * 1000];
}

/* A cat gives its place up. It is still where it is, and has to come down. */
function vacate(cat) {
  const { place } = cat;
  if (!place) return;
  cat.slide?.cancel();
  if (place.thing.glass) {
    if (cat.on === place) cat.up = place.thing.h; // called away from in there it comes out over the rim
    cat.pours = false;
    place.thing.el.classList.remove('full');
  }
  place.cat = cat.place = cat.on = null;
  cat.stood = place;
  vacant = true;
}

/* The wheel turns under a cat that runs, so many degrees with every frame of the cat: to the right clockwise. */
function roll(thing, by) {
  thing.turned = ((thing.turned || 0) + by) % 360;
  thing.ring.style.transform = `rotate(${thing.turned}deg)`;
  if (thing.floor) thing.floor.style.transform = thing.ring.style.transform;
}

/* A run along the ground, one frame for each frame of a film: a canter that was filmed, or the drawn gallop if that
   cannot be shown now or the way is long. */
function dash(cat, to) {
  if (young(cat.coat)) return stroll(`${cat.coat}-walk`, to);
  const c = Math.abs(to - cat.x) < FARTHER && canter(cat.coat);
  if (c) return { ...c, to, speed: (c.by / REEL) * 1000 };
  return { ...sprint(cat.coat), to };
}

/* To the ground, on the side its seat is on. */
const ground = (cat) => hop(cat, { x: within(cat.x + (Math.sign(cat.home - cat.x) || 1) * (cat.up > 90 ? 104 : 150)), up: 0 });

/* Up to a place, from beside the first one on the way, or from another place of the same piece. */
function* climb(cat, place) {
  if (cat.on === place) return;
  const { thing } = place;
  if (cat.up && cat.stood?.thing !== thing) yield ground(cat);
  const way = ways(place, cat.up);
  const from = () => within(thing.x + way[0].dx + (cat.x < thing.x + way[0].dx ? -1 : 1) * (thing.ring ? 150 : RUNUP));
  const slow = !thing.ring && (cat.comes || cat.state === 'rest');
  if (!cat.up) for (let to = from(); Math.abs(cat.x - to) > 12; to = from()) { // it may be dragged off meanwhile
    if (slow) yield* goes(cat, to);
    else yield dash(cat, to);
  }
  cat.comes = false;
  for (const each of way) yield hop(cat, { place: each });
}

/* Claws. Now and then a cat that rests sharpens them on the rope of a post of the tower: when it has slept, or before it
   goes up. It sits down on the floor beside the post, gets up on its hind legs, puts its paws up as far as they go and
   leans into it, draws them down the rope in turn, stops with both of them on it and its eyes shut, goes at it again,
   and sits down. In the film the paw on the far side goes behind the post, so it stands exactly as far from the rope as
   the film says. How long it takes over each of these is its nature: see natures.js.

   A kitten can hardly reach. It gets a claw stuck, dangles from it, slides down and lands on its bottom, and sits there
   wondering: all of that is one film, which begins where it is up in the one of the toy (UPRIGHT). */
const ITCH = 0.4; // how often it does when it could
const BLUNT = [300, 900]; // s until its claws are blunt again
const TREK = 35; // s: a kitten does not walk there for longer than this
const UPRIGHT = 3; // the frame of a kitten's bat film in which it is up on its hind legs
const KNEELS = 100; // what of the tower is lower than this is behind a cat that scratches

/* Where on the ground a cat stands for that, and which way it looks there: { x, side }. Nowhere if this tower has no
   such post, if there is no film of it, or if something is in the way: other furniture, somebody who lies right behind it
   or one who sits on the ground there. A tower may have more than one, and it takes the first that is free. By the edge
   of the screen it may stand nearer to that than cats do elsewhere, if there is room for as much of a tag as it has. */
function scratchAt(cat) {
  const tower = things.get('tower');
  const { post: ropes } = (tower && PROPS[titled('prop-tower', look('tower'))]) || {};
  const film = ropes && take(`${cat.coat}-scratch`);
  if (!film || !MOVES[film].post || !take(`${cat.coat}-bat`)) return null;
  const room = Math.max(MOVES[film].w, cat.form === 'none' ? 0 : size(cat, usual(cat))[0]) / 2 + 4;
  const others = [...cats.values()].filter((each) => each !== cat && each.state !== 'gone');
  for (const [rope, , , side = 1] of ropes) {
    const x = tower.x - tower.w / 2 + rope - side * MOVES[film].post;
    if (x < room || x > width() - room) continue;
    if ([...things.values()].some((each) => each !== tower && Math.abs(each.x - x) <= each.w / 2 + 50)) continue;
    if (tower.places.some((place) => place.cat && place.cat !== cat && place.up < KNEELS && Math.abs(tower.x + place.mid - x) < place.w / 2 + 40)) continue;
    if (others.some((each) => each.home != null && !each.place && Math.abs(each.home - x) < CLOSE)) continue;
    return { x, side };
  }
  return null;
}

/* The cat that is at it, or on its way there: one at a time. It is not any more once it does something else. */
function clawing() {
  const { cat, script } = things.get('tower')?.clawed || {};
  return cat && cat.script === script && cat.state !== 'gone' && !cat.held && !cat.hung ? cat : null;
}

function itches(cat) {
  if (calm || cat.state !== 'rest' || cat.perched || cat.ashore || cat.comes || performance.now() < cat.keen || clawing()) return false;
  const there = scratchAt(cat);
  if (!there || (young(cat.coat) && Math.abs(there.x - cat.x) / toddle(cat.coat).speed > TREK)) return false; // too far for such short legs
  if (cat.on && [...cats.values()].some((each) => each !== cat && each.place && (!each.on || each.arc || each.queued?.arc))) return false; // another one is down, or jumps
  return Math.random() < ITCH * taste(cat, 'scratch');
}

function* sharpens(cat, tower, film, bat, set) {
  const { phases: { reach, hold, scratch, rest, lower }, enter, leave, gets } = MOVES[film];
  const { leans, bouts, calm: stops, quick = 1 } = NATURES[cat.nature].claws;
  const back = (frames) => [...frames].reverse();
  const stay = (frame, secs) => Array(Math.round((secs * 1000) / REEL)).fill(frame);
  const rises = Array.from({ length: gets[1] - gets[0] + 1 }, (_, i) => gets[0] + i); // of the other film: from up on its haunches to sitting
  yield poised(bat, rises.at(-1), rand(0.5, 1), set);
  yield shots(bat, back(rises), set);
  yield shots(film, [...reach, ...stay(reach.at(-1), leans), ...hold], set);
  let next = scratch.indexOf(enter);
  for (const [i, rounds] of bouts.entries()) {
    const n = scratch.length;
    const strokes = rounds * n + ((scratch.indexOf(leave) - next + n) % n) + 1;
    yield shots(film, Array.from({ length: strokes }, (_, k) => scratch[(next + k) % n]), { ...set, per: REEL / quick, starts: () => jog(tower, set.flip ? -1 : 1, 0.3) });
    next = (scratch.indexOf(leave) + 1) % n;
    const last = i === bouts.length - 1;
    yield shots(film, [...rest, ...stay(rest.at(-1), last ? 1.2 : stops), ...back(rest)], set);
  }
  yield shots(film, lower, set);
  yield shots(bat, rises, set);
  yield poised(bat, rises.at(-1), rand(1.5, 3), set);
}

function* dangles(cat, tower, film, bat, set) {
  const { order, stay, phases } = MOVES[film];
  const rises = MOVES[bat].order;
  yield poised(bat, rises[0], rand(0.5, 1), set);
  yield shots(bat, rises.slice(0, rises.indexOf(UPRIGHT) + 1), set);
  const slips = order.indexOf(phases.stuck[0]);
  yield shots(film, order.slice(0, slips), { ...set, starts: () => jog(tower, set.flip ? -1 : 1, 0.15) });
  yield shots(film, order.slice(slips), { ...set, starts: () => jog(tower, set.flip ? -1 : 1, 0.3) }); // all its weight is on one claw
  yield poised(film, stay, rand(2, 4), set);
}

function* scratches(cat) {
  const tower = things.get('tower');
  const [film, bat] = [take(`${cat.coat}-scratch`), take(`${cat.coat}-bat`)];
  const { x: at, side } = scratchAt(cat);
  tower.clawed = { cat, script: cat.script };
  cat.keen = performance.now() + rand(...BLUNT) * 1000;
  const along = [bat, film];
  const far = cat.up > 90 ? 104 : 150;
  if (cat.up) yield { ...hop(cat, { x: within(clamp(at, cat.x - far, cat.x + far)), up: 0 }), along };
  for (const step of goes(cat, at)) yield { ...step, along };
  const set = { flip: side < 0, along };
  yield* (young(cat.coat) ? dangles : sharpens)(cat, tower, film, bat, set);
  tower.clawed = null;
  if (!cat.place) vacant = true; // a place may have come free meanwhile
}

/* In the wheel, for as long as commands run. */
function* spins(cat, place) {
  yield* climb(cat, place);
  const { thing } = place;
  const films = paces(cat.coat);
  if (films) yield* laps(cat, thing, films);
  else { // one that has not been filmed at every pace runs at one
    const { move, seq } = sprint(cat.coat);
    const drawn = { move, seq, per: REEL, ms: 2 * seq.length * REEL, loop: true, layer: true, turn: TURN };
    const { flip } = cat;
    while (calls(cat, performance.now()) === 'wheel') {
      const c = canter(cat.coat);
      yield { ...(c ? { ...rolls(c.move), turn: degrees(c.by, thing) } : drawn), flip, tall: Math.round(thing.h) - cat.up };
    }
  }
  vacate(cat);
  yield ground(cat);
}

/* So far round the wheel goes when a paw on it goes back this many points. */
const degrees = (by, thing) => ((by / thing.inner) * 180) / Math.PI;

const STANDS = { tabby: 4, calico: 3, cheese: 1, tuxedo: 14 }; // in this frame of its walk it has the most paws on the ground
/* Where the walk and the canter look alike, by their legs. [frame of the walk, of the canter] */
const STARTS = {
  'tabby-trot-flow': [[1, 32], [6, 11], [11, 31], [20, 9], [25, 31]], 'tabby-trot-flow-2': [[0, 18], [6, 18], [11, 39], [21, 16], [26, 39]],
  'calico-trot-flow': [[4, 32], [9, 12], [14, 21], [19, 11], [26, 39]], 'calico-trot-flow-2': [[4, 23], [10, 13], [15, 14], [20, 5], [26, 11]],
  'cheese-trot-flow': [[3, 31], [9, 32], [14, 9], [22, 31], [29, 9]], 'cheese-trot-flow-2': [[3, 30], [9, 13], [14, 14], [21, 30], [29, 31]],
  'tuxedo-trot-flow': [[7, 13], [12, 38], [17, 10], [24, 31], [29, 19]], 'tuxedo-trot-flow-2': [[3, 6], [8, 28], [14, 27], [19, 28], [31, 38]],
};
const PAUSE = [4, 8]; // s it stands there then
const ROCKS = 7; // degrees: so far the wheel swings on when the cat in it stops

/* The films of its walk, its canter and, if there is one and room for it, its gallop: how many frames each has, and how
   many points a paw that is down goes back in one. Null if it cannot walk and canter. */
function paces(coat) {
  const [walk, trot] = [take(`${coat}-walk`), take(`${coat}-trot`)];
  if (calm || !STANDS[coat] || !walk || !STARTS[trot]) return null;
  const film = (move, by) => ({ move, by, n: MOVES[move].n });
  const wild = `${coat}-chase-flow`;
  const dash = MOVES[wild]?.phases && TREADS[wild] && (seen.has(wild) || fits(wild)) ? film(wild, TREADS[wild]) : null;
  return { walk: film(walk, MOVES[walk].by), trot: film(trot, MOVES[trot].by || PACED[trot]), dash };
}

const JOGS = { walk: [4, 8], trot: [6, 12], dash: [3, 6], wild: 0.5, halts: 0.35 }; // while its session runs something they are all alike in there

/* One round after another: it walks, canters, now and then runs flat out, canters again, walks, and stops for a while
   or does not. The wheel goes on by as much as a paw that is down goes back, frame by frame, so nothing slides at any
   speed: to be faster is to have more frames go by in a beat. From one film it goes over into the next in a frame in
   which its legs are alike, at about the speed it has. */
function* laps(cat, thing, { walk, trot, dash }) {
  const ways = cat.state === 'rest' ? NATURES[cat.nature].wheel : JOGS;
  const set = { per: REEL, flip: cat.flip, tall: Math.round(thing.h) - cat.up, along: [walk, trot, dash].filter(Boolean).map(({ move }) => move) };
  const stand = STANDS[cat.coat];
  let [film, at, v] = [walk, stand + 0.5, 0]; // which one, how far into it, and points a beat
  const stays = () => calls(cat, performance.now()) === 'wheel';
  const go = (count, to = v) => { // so many beats, and to another speed meanwhile
    const from = v;
    const seq = Array.from({ length: count }, (_, i) => {
      v = from + ((to - from) * (i + 1)) / count;
      at = (at + v / film.by) % film.n;
      return Math.floor(at);
    });
    return { move: film.move, seq, turn: degrees(film.by, thing), laps: film.n, ...set };
  };
  const to = (frame) => (frame + 0.5 - at + 2 * film.n) % film.n; // so many frames it is until this one
  function* keeps(times, secs) { // at so many frames a beat for so long
    v = times * film.by;
    at = Math.floor(at) + 0.5;
    for (let left = Math.round((secs * 1000) / REEL); left > 0 && stays(); left -= 48) yield go(Math.min(48, left));
  }
  function* turns(next, pairs, times) { // over into the next film, which then goes by at no less, or no more, than this
    const [here, there] = pairs.reduce((a, b) => (to(b[0]) < to(a[0]) ? b : a));
    const beats = Math.round((to(here) * film.by) / v);
    if (beats) yield go(beats);
    [film, at] = [next, there + 0.5];
    v = Math.min(Math.max(v, times[0] * next.by), times[1] * next.by);
  }
  const back = (pairs) => pairs.map(([a, b]) => [b, a]);

  yield { ...poised(walk.move, stand, 0.3), ...set };
  for (let first = true; stays(); first = false) {
    v ||= 0.4 * walk.by;
    yield go(14, walk.by);
    yield* keeps(1, rand(...ways.walk) * (first ? 0.4 : 1));
    if (!stays()) return;
    yield go(16, 2.2 * walk.by);
    yield* turns(trot, STARTS[trot.move], [0.5, 1]);
    yield go(22, trot.by);
    yield* keeps(1, rand(...ways.trot));
    if (dash && stays() && Math.random() < ways.wild) {
      yield go(12, Math.max(trot.by, 1.2 * dash.by));
      yield* turns(dash, JOINTS[trot.move], [1, 1.5]);
      yield go(34, 2 * dash.by);
      yield* keeps(2, rand(...ways.dash));
      yield go(32, Math.min(1.2 * dash.by, trot.by * 1.2));
      yield* turns(trot, back(JOINTS[trot.move]), [0.8, 1.2]);
      yield go(6, trot.by);
      yield* keeps(1, rand(1.5, 4));
    }
    if (!stays()) return;
    yield go(22, 0.5 * trot.by);
    yield* turns(walk, back(STARTS[trot.move]), [1, 2.2]);
    yield go(12, walk.by);
    if (stays() && Math.random() < ways.halts) {
      yield* keeps(1, rand(1, 2.5));
      const left = to(stand);
      const slows = left < 10 ? left + walk.n : left;
      if (slows > 11) yield go(Math.round(slows - 10));
      const last = to(stand); // some ten frames, slower and slower
      const beats = Math.round(last / 0.675);
      yield go(beats, 0.35 * walk.by);
      [at, v] = [stand + 0.5, 0];
      yield { ...poised(walk.move, stand, rand(...PAUSE)), ...set, starts: () => sways(cat, thing) };
    }
  }
}

/* The cat has stopped and the wheel not quite: they swing to and fro, the cat on its paws in it, until that is over. */
function sways(cat, thing) {
  const swing = [0, ...Array.from({ length: 7 }, (_, i) => (cat.flip ? -1 : 1) * ROCKS * (-0.62) ** i), 0];
  const hub = thing.inner + SINK; // over its paws
  const round = (by) => `rotate(${(thing.turned || 0) + by}deg)`;
  const all = [[thing.ring, round], ...(thing.floor ? [[thing.floor, round]] : []), [cat.grip, (by) => `translateY(${-hub}px) rotate(${by}deg) translateY(${hub}px)`]]
    .map(([el, turned]) => el.animate(swing.map((by, i) => ({ transform: turned(by), easing: i ? 'ease-in-out' : 'ease-out' })), { duration: 3800 }));
  cat.slide = { cancel: () => all.forEach((each) => each.cancel()) };
}

/* Whether there are pictures of a coat in the bowl, and whether one of a cat is of that kind: the bowl is in them, and is
   not drawn by itself meanwhile. */
const pours = (coat) => ['pour', 'bowl'].every((way) => TAKES[`${coat}-${way}`]) && (young(coat) || legs(coat));
const glazed = (move) => /-(pour|bowl)-flow/.test(move);
/* A coat whose way in was not drawn for a bowl of this size jumps in, and is in there with a plop. A kitten climbs over
   the rim and goes in headlong, all in one film. */
const slips = (coat) => Boolean(MOVES[TAKES[`${coat}-pour`][0]].fits) || young(coat);

/* Its picture has come and it is at the bowl. From here on it stands where the bowl does, and is drawn beside it for as
   long as it is: its tag goes over from the one to the other in so many ms. */
function sinks(cat, place, ms) {
  [cat.x, cat.up, cat.on, cat.since] = [place.thing.x, 0, place, performance.now()];
  cat.put(cat.x);
  tuck(cat, place);
  if (ms) slides(cat, -place.thing.foot, 0, ms);
}
function slides(cat, from, to, ms) {
  cat.slide = cat.tag.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: ms, easing: 'ease-in-out' });
}

/* It walks up to the bowl, pours itself in and is in there for as long as it is to be. What its session does may change
   while it pours: it turns to that when it is in. One that was let go over the bowl is in there with a plop. */
function* soaks(cat, place) {
  const { thing } = place;
  const [pour, bowl] = ['pour', 'bowl'].map((way) => TAKES[`${cat.coat}-${way}`][0]);
  const end = MOVES[pour].then; // that of a kitten is one film
  const set = { off: -thing.off, flip: false };
  const plops = () => {
    const { seq, ...film } = reel(end || pour);
    return { ...film, seq: seq.slice(seq.indexOf(thing.plop)), ...set, ahead: bowl, along: [bowl], starts: () => sinks(cat, place) };
  };
  if (cat.on !== place) {
    if (cat.up) yield ground(cat);
    const whole = slips(cat.coat);
    if (!calm) warm(whole ? pour : end);
    const slow = cat.comes || cat.state === 'rest' || young(cat.coat);
    for (let to = within(thing.x - thing.foot); Math.abs(cat.x - to) > 3; to = within(thing.x - thing.foot)) { // it may be dragged off meanwhile
      for (const step of slow ? goes(cat, to) : [dash(cat, to)]) yield { ...step, along: [whole ? pour : end] };
    }
    cat.comes = false;
    if (!calm && !whole) {
      yield { ...hop(cat, { x: thing.x, up: thing.brim, dives: true }), along: [end, bowl] };
      if (cat.place !== place) return; // it was taken from there meanwhile
      cat.pours = true;
      yield plops();
    } else if (!calm) {
      const { seq, ...film } = reel(pour);
      const list = cat.flip || !end ? seq : seq.slice(seq.indexOf(4)); // one that comes from the right turns round and sits; from the left it is there on its legs
      cat.pours = true;
      yield { ...film, seq: list, ...set, ahead: end || bowl, along: [end || bowl], starts: () => sinks(cat, place, list.length * REEL) };
      if (end) yield { ...reel(end), ...set, ahead: bowl, along: [bowl] };
    }
  } else if (!calm && !glazed(cat.move)) {
    cat.pours = true;
    yield plops();
  }
  cat.pours = false;
  while (calls(cat, performance.now()) === thing.kind) {
    const { seq, ...film } = reel(bowl);
    yield { ...film, ...set, ...(calm ? { seq: [0], ms: 30000 } : { seq, loop: true, ms: seq.length * REEL }), starts: () => cat.on === place || sinks(cat, place) };
  }
}

/* And out again, the same way back, a little faster: each picture once, however long it was up on the way in. Until it is
   out nobody else goes in. */
function* wells(cat) {
  const { on } = cat;
  const { off, foot, plop } = on.thing;
  const [pour] = TAKES[`${cat.coat}-pour`];
  const { then: end } = MOVES[pour];
  [cat.soaks, cat.dry] = [0, performance.now() + rand(...DRY) * 1000];
  if (!calm) {
    cat.pours = true;
    const back = (film, more) => {
      const { seq, ...set } = reel(film);
      return { ...set, seq: [...new Set(seq)].reverse(), off: -off, flip: false, ...more };
    };
    if (!slips(cat.coat)) {
      const { seq, ...film } = back(end);
      yield { ...film, seq: seq.slice(0, seq.indexOf(plop) + 1), along: [springs(cat.coat)] };
      const x = within(on.thing.x - foot);
      vacate(cat); // that leaves it on the rim
      tuck(cat, null);
      return yield hop(cat, { x, up: 0 });
    }
    if (end) yield back(end, { ahead: pour, along: [pour] });
    const out = back(pour);
    const { sit = [], dry = [] } = MOVES[pour].phases; // a kitten came up to the bowl and sat down first: out of it, it sits, and turns its head
    out.seq = [...out.seq.filter((frame) => !sit.includes(frame)), ...dry];
    yield { ...out, starts: () => slides(cat, 0, -foot, out.seq.length * REEL) };
  }
  const { seq: [sits], ...wash } = young(cat.coat) ? reel(TAKES[`${cat.coat}-blank`][0]) : cycle(`${cat.coat}-groom`);
  yield {
    ...wash, seq: [sits], ms: calm ? 100 : rand(0.4, 0.9) * 1000, flip: false,
    starts: () => {
      cat.on = null;
      vacate(cat);
      cat.level();
      cat.put((cat.x = within(on.thing.x - foot)));
    },
  };
}

/* Petted in there it shuts its eyes and flicks its tail. */
function purrs(cat) {
  const [bowl] = TAKES[`${cat.coat}-bowl`];
  const { breathe, flick, blink } = MOVES[bowl].phases;
  const shut = [blink[0], ...Array(20).fill(blink[1]), blink[0], ...Array(4).fill(breathe[0])];
  const { seq, ...film } = reel(bowl);
  const round = [...shut, ...shut, ...flick.flatMap((frame) => Array(16 / flick.length).fill(frame)), ...shut];
  return { ...film, seq: round, loop: true, ms: 2 * round.length * film.per, off: -cat.on.thing.off, flip: false };
}

/* Whether one that rests goes into the bowl now: nobody is in there or has it for its own, and it was not in there lately. */
function tempted(cat) {
  const now = performance.now();
  if (housed(cat)) return !calm && bored(cat, now);
  const bowl = glassOf(cat.coat);
  if (!bowl || calm || cat.state !== 'rest' || cat.perched || cat.ashore || now < cat.dry || !pours(cat.coat)) return false;
  if (!empty(bowl.places[0]) || [...cats.values()].some((each) => each.perched === bowl.places[0]) || Math.random() > TEMPTED * taste(cat, 'bowl')) return false;
  cat.soaks = now + rand(...SOAK) * 1000;
  return true;
}

/* What a cat does, wherever it is when it is told to, for as long as its session does the same. */
function* does(cat) {
  cat.el.classList.remove('playing'); // it may have been called away on the way back from a game
  while (cat.state !== 'gone') {
    let idle = true;
    for (const step of spell(cat)) {
      idle = false;
      yield step;
    }
    if (idle && cat.state !== 'gone') yield { ...acts(cat.coat, 'look'), loop: true, ms: 500 }; // it could not make up its mind, and is not to think about it for ever
  }
  if (cat.on?.thing.glass) yield* wells(cat);
  vacate(cat);
  if (cat.up && !calm) yield ground(cat);
  yield* leave(cat);
}

/* On the furniture if there is a place for it, and else at its seat, as if there were none: until it is to change from
   the one to the other. */
function* spell(cat) {
  if (housed(cat)) muses(cat, performance.now());
  if (cat.on?.thing.glass && calls(cat, performance.now()) !== cat.on.thing.kind) yield* wells(cat);
  if (cat.state === 'gone') return; // while it poured itself out
  yield* stows(cat);
  const kind = calls(cat, performance.now());
  if (cat.place && cat.place.thing.kind !== kind) vacate(cat);
  const place = kind && claim(cat, kind);
  if (place && kind === 'tower') {
    if (!cat.up && itches(cat)) yield* scratches(cat);
    yield* climb(cat, place);
    if (place.lies) return yield* rests(cat); // whatever its session does: its tag says that
    return yield* cat.state === 'work' ? toils(cat) : cat.state === 'rest' ? rests(cat) : SCRIPTS[cat.coat].wait(cat);
  }
  if (place) return yield* place.thing.glass ? soaks(cat, place) : spins(cat, place);
  if (cat.up) yield ground(cat);
  const sits = !ROAMS.has(cat.coat);
  while ((sits || cat.comes) && cat.x !== cat.home) { // its seat may be moved meanwhile
    if (cat.comes || cat.state === 'rest' || Math.abs(cat.x - cat.home) <= 3) yield* goes(cat, cat.home);
    else yield dash(cat, cat.home); // it is waited for
  }
  const came = cat.comes;
  cat.comes = false;
  if (sits) cat.flip = false; // the ones that sit at something sit the way it was drawn
  if (came) yield* flaunts(cat, 'comes');
  yield* SCRIPTS[cat.coat][cat.state](cat);
}

/* It drops what it is at and starts over with what its session does. */
function again(cat, now) {
  if (cat.held || cat.hung || cat.busy || cat.sport || cat.pours) return; // it does when it is done with that
  if (cat.arc) return void (cat.late = true); // when it has landed
  cat.x = cat.where(now);
  cat.put(cat.x);
  cat.step = null;
  cat.script = does(cat);
  cat.next(now);
}

/* Cats without a place look whether there is one for them now, in the order of who goes before whom, and then those
   first whose kin is on it already. One that works on the tower leaves it for the wheel if nobody else wants that. With
   less movement one that works on the ground stays there. */
function heed(now) {
  vacant = false;
  const along = (cat) => kin(cat).filter((each) => each.place && each.place.thing.kind === calls(cat, now)).length;
  for (const cat of [...cats.values()].sort((a, b) => Boolean(a.place) - Boolean(b.place) || rank(b) - rank(a) || along(b) - along(a))) {
    const kind = calls(cat, now);
    if (!kind || cat.held || cat.hung || cat.busy || cat.sport || cat.arc || cat === clawing()) continue;
    if (calm && cat.state === 'work' && !cat.place) continue;
    if (cat.place && (kind !== 'wheel' || cat.place.thing.ring || now - cat.since < SETTLED)) continue;
    const thing = things.get(kind);
    if (thing && legs(cat.coat) && thing.places.some((each) => lets(each, cat) && empty(each))) again(cat, now);
  }
}

/* A jump from where a cat is to a place, or to a spot on the ground. It gathers itself, flies the way a thrown thing
   does, and lands, unless it dives into something: in the frames that were drawn for a jump, each put so that its middle
   is where the cat's is. */
function bound(cat, now, { place, x, up, dives, clears = CLEARS }, move) {
  const leap = MOVES[move];
  const [to, high] = place ? [place.thing.x + place.dx, place.up] : [x, up];
  if (calm || !leap || !leap.phases) return arrive(cat, now, place, to, high);
  const { mid, phases: { spring, land } } = leap;
  const face = Math.sign(to - cat.x) || (cat.flip ? -1 : 1);
  cat.flip = face < 0;
  const x0 = cat.x + (mid[spring.at(-1)][0] - mid[spring[0]][0]) * face;
  const x1 = to - (mid[land.at(-1)][0] - mid[land[0]][0]) * face;
  const [h0, h1] = [cat.up + mid[spring.at(-1)][1], high + mid[land[0]][1]];
  const top = Math.max(h0, h1) + clears;
  const rise = Math.sqrt((2 * (top - h0)) / LEAPS);
  cat.arc = { t0: now, lands: dives ? 0 : LANDS, from: cat.x, place, to, high, face, move, leap, x0, x1, h0, h1, top, rise, long: rise + Math.sqrt((2 * (top - h1)) / LEAPS) };
  cat.dur = (CROUCH + cat.arc.long + cat.arc.lands) * 1000;
  cat.wake = now + cat.dur + 1000; // by then it is there, whether or not it was drawn
  [cat.berth, cat.lifted] = [null, null];
  cat.lean();
  if (cat.up) jog((cat.on || cat.stood)?.thing, -face, 0.6); // it pushes off from it
  cat.el.classList.add('leaping');
  if (place && place.thing.ring) cat.el.classList.add('inside'); // it goes in behind the ring
  glide(cat, now);
  fly();
}

/* Draws a cat that jumps. False when it has landed. */
function glide(cat, now) {
  const a = cat.arc;
  const { move, leap: { mid, phases } } = a;
  const t = (now - a.t0) / 1000;
  const of = (list, u) => list[clamp(Math.floor(u * list.length), 0, list.length - 1)];
  const { grip, shade } = cat;
  const stand = (list, u, x, up) => { // on its paws: they stay where they are while its middle moves
    const frame = of(list, u);
    [cat.x, cat.up] = [x, up];
    cat.show(move, frame);
    cat.put(cat.x);
    cat.lift(a.leap.tall[frame]);
    grip.style.transform = `translateX(${(-mid[list[0]][0] * a.face).toFixed(1)}px)`;
    shade.style.opacity = '';
  };
  if (t < CROUCH) stand(phases.spring, t / CROUCH, a.from, cat.up);
  else if (t < CROUCH + a.long) {
    if (cat.el.classList.contains('onto')) tuck(cat, null);
    const u = t - CROUCH;
    const speed = (a.rise - u) / (u < a.rise ? a.rise : a.long - a.rise); // 1 as it leaves, 0 at the top, -1 as it lands
    const frame = Math.abs(speed) < 0.3 ? of(phases.top, (0.3 - speed) / 0.6) : speed > 0 ? of(phases.rise, (1 - speed) / 0.7) : of(phases.fall, (-speed - 0.3) / 0.7);
    const high = a.top - (LEAPS * (u - a.rise) ** 2) / 2;
    [cat.x, cat.up] = [a.x0 + ((a.x1 - a.x0) * u) / a.long, 0];
    cat.show(move, frame);
    cat.put(cat.x);
    cat.lift(Math.round(high - mid[frame][1] + a.leap.tall[frame]));
    brush(cat.x, high, a.face);
    grip.style.transform = `translate(${(-mid[frame][0] * a.face).toFixed(1)}px,${(mid[frame][1] - high).toFixed(1)}px)`;
    shade.style.opacity = '0';
  } else if (t < CROUCH + a.long + a.lands) stand(phases.land, (t - CROUCH - a.long) / a.lands, a.x1, a.high);
  else {
    const { place, to, high } = a;
    arrive(cat, now, place, to, high);
    return false;
  }
  cat.pic.classList.toggle('flip', cat.flip);
  return true;
}

/* It is where it jumped to, and goes on with the next thing, or with something else if that was asked for meanwhile. */
function arrive(cat, now, place, x, up) {
  const { grip, shade } = cat;
  cat.arc = cat.step = null;
  grip.style.transform = shade.style.opacity = '';
  const there = place && cat.place && things.get(place.thing.kind) === place.thing;
  [cat.x, cat.up, cat.on] = [there ? place.thing.x + place.dx : x, up, cat.place === place && there ? place : null];
  if (place && !cat.on && things.get(place.thing.kind) === place.thing) cat.stood = place; // called away in the air: it is on it all the same, until it comes down
  cat.put(cat.x);
  const ring = cat.on && place.thing.ring;
  cat.el.classList.toggle('inside', Boolean(ring));
  cat.el.classList.remove('leaping');
  cat.berth = null;
  cat.lean();
  tuck(cat, cat.on);
  if (cat.on) {
    cat.since = now;
    if (place.sort === 'house') cat.flip = false; // its face is in the door that way
    if (!ring) jog(place.thing, cat.flip ? -1 : 1);
  }
  cat.lifted = null;
  if (cat.late) {
    cat.late = false;
    if (!cat.busy) cat.script = does(cat); // else when it is done with that
  }
  cat.next(now);
  if (cat.lifted == null && cat.move) cat.lift(MOVES[cat.move].tall[cat.frame]); // it goes out of sight as it stands. One that has just come may have no picture yet
}

/* Something else is asked of one that jumps: it is where it was going at once, also where that takes one jump after the
   other. Else it would be off again by then, and do the next one in the coat it had. */
function alights(cat, now) {
  for (let i = 0; cat.arc && i < 9; i++) arrive(cat, now, cat.arc.place, cat.arc.to, cat.arc.high);
}

/* First each tag is cut down to what is to be there of it, see amount(). A cat that has none now takes no room, and one
   that has only a name takes as much as that. A tag covers no other tag and no other cat. On the furniture there are
   several places for one, see `spots`; if none of them is free the tag is cut down to its first line, but never the
   yellow one, and the whole of it is there again while the pointer is on that cat. On the ground a tag that would cover
   something goes up until it does not, first those that wait for you. Cats that are on their way somewhere, in hand or
   at play are left out. */
function spread() {
  crowded = false;
  const now = performance.now();
  for (const cat of cats.values()) cat.trim(now);
  if (level === 'none') return;
  const settled = [...cats.values()].filter((cat) => cat.state && cat.state !== 'gone' && cat.lifted != null && !cat.held && !cat.hung && !cat.sport && !cat.arc && !(cat.step && cat.step.to != null));
  const first = (cat) => (footing(cat)?.thing.ring || (young(cat.coat) && !footing(cat)) ? 0 : cat.tagged === 'wait' ? 1 : footing(cat) ? 2 : 3); // the tag of a kitten is low, and those of the grown ones beside it go over it
  const bodies = new Map(settled.map((cat) => [cat, trunk(cat)]));
  for (const mug of mugs.values()) if (mug.falls == null) bodies.set(mug, bulk(mug));
  const walls = []; // a wheel with a cat in it, or one on its way there or just out: the tags on the tower beside it reach that far
  for (const thing of things.values()) {
    const runner = thing.ring && (thing.places[0].cat || [...cats.values()].find((cat) => !cat.place && cat.stood?.thing === thing && (cat.up || cat.arc)));
    if (runner) walls.push({ runner, left: thing.x - thing.w / 2 + 10, right: thing.x + thing.w / 2 - 10, low: 0, high: thing.h - 10 });
  }
  const laid = [];
  settled.sort((a, b) => first(a) - first(b) || a.up - b.up || a.slot - b.slot);
  for (const cat of settled.filter(({ form }) => form !== 'none')) {
    const place = footing(cat);
    if (place) moor(cat, bodies, laid, now, walls);
    else rise(cat, [...settled.filter((each) => each !== cat).map((each) => [bodies.get(each), 0]), ...laid.map((each) => [each.footprint(), 6])]);
    laid.push(cat);
  }
  // Those without one are given a spot too, where all of it would be: there it comes up when the pointer is on the cat.
  for (const cat of settled.filter(({ form }) => form === 'none')) {
    if (footing(cat)) moor(cat, bodies, laid, now, walls);
    else cat.hoist(0);
  }
}

/* The place on the furniture a cat is at, also while it leaves it. */
const footing = (cat) => cat.on || (cat.up ? cat.stood : null);

/* What a cat covers of the strip. */
function trunk(cat) {
  const { w, tall } = MOVES[cat.move];
  const half = Math.min(60, w * 0.42);
  return { left: cat.x - half, right: cat.x + half, low: cat.up + (cat.up && 4), high: cat.up + (cat.on && cat.on.thing.ring ? Math.max(...tall) : cat.lifted) };
}

/* Puts a tag over its cat, and higher until it is clear of all of these, each by so much. */
function rise(cat, list) {
  const box = cat.footprint();
  const low = box.low - cat.above;
  const tall = box.high - box.low;
  let up = 0;
  for (let moved = true; moved; ) {
    moved = false;
    for (const [other, by] of list) {
      if (box.left < other.right + by && box.right > other.left - by && low + up < other.high + by && low + tall + up > other.low - by) {
        up = other.high + by - low;
        moved = true;
      }
    }
  }
  cat.hoist(low + tall + up > window.innerHeight - GROUND ? 0 : up); // or there is no room for it up there
}

/* Where the tag of a cat on the furniture can go, the places that say best whose it is first: beside it, on the side its
   place sticks out to; over it; beside it on the inner side; and on the other side of the whole tower. Beside a cat the
   point of the tag is as high as its head, or in a throng by its ears or its chest. Over it the point is over the middle
   of the cat: the tag itself may be a little off that. In the wheel there is only over it, or well over it. If all that is taken the tag goes under it, if it
   is high enough up for that. */
function spots(cat, [w, h]) {
  const { thing, mid, dx, wall, sort } = footing(cat);
  const head = Math.max(cat.lifted - CHIN, CORNER + 2);
  const out = mid < 0 ? -1 : 1;
  const beside = (side, clear, ways = [[0, 0], [1, 0], [-1, 0]]) => ways.map(([by, off]) => {
    const low = Math.max(2, Math.round(head + off - h / 2 + by * (h / 2 - CORNER)));
    const left = side < 0 ? cat.x - clear - w : cat.x + clear;
    return { side, clear, low, tail: clamp(head + off - low, CORNER, h - CORNER), box: { left, right: left + w, low: cat.up + low, high: cat.up + low + h } };
  });
  const overhead = (by, more = 0) => {
    const most = w / 2 - CORNER;
    const left = clamp(cat.x - w / 2 + by * most, 4, Math.max(4, width() - w - 4));
    const shift = Math.round(clamp(left + w / 2 - cat.x, -most, most));
    const low = cat.lifted + (sort === 'house' ? 5 : OVER) + more; // there is little room over the door
    return { side: 0, shift, low, tail: w / 2 - shift, box: { left: cat.x + shift - w / 2, right: cat.x + shift + w / 2, low: cat.up + low, high: cat.up + low + h } };
  };
  const over = [0, out, -out].map((by) => overhead(by));
  if (thing.ring || thing.glass) return [...over, ...(thing.glass ? [1, -1].flatMap((side) => beside(side, Math.round(thing.w / 2) + OVER)) : []), ...[0, out, -out].map((by) => overhead(by, 30))];
  const nigh = Math.round(wall + out * (mid - dx)) + OVER;
  const far = Math.round(thing.w / 2 + out * dx) + OVER;
  const throng = [[1, 12], [-1, -24]];
  const { shift, tail } = overhead(0);
  const below = { side: 0, under: true, shift, tail, low: 1 - h, box: { left: cat.x + shift - w / 2, right: cat.x + shift + w / 2, low: cat.up + 1 - h, high: cat.up + 1 } }; // with its point up
  return [...beside(out, nigh), ...over, ...beside(-out, Math.round(trunk(cat).right - cat.x) + OVER), ...beside(-out, far), ...beside(out, nigh, throng), ...beside(-out, far, throng), below];
}

/* The same, and how much each would cover of the other cats and of these tags. */
function weighed(cat, size, bodies, tags, walls = []) {
  const over = (a, b, by) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left) + by) * Math.max(0, Math.min(a.high, b.high) - Math.max(a.low, b.low) + by);
  return spots(cat, size).map((spot, i) => {
    const { box } = spot;
    let cost = box.left < 4 || box.right > width() - 4 || box.low < 0 || box.high > window.innerHeight - GROUND ? Infinity : 0;
    for (const [each, body] of bodies) if (each !== cat) cost += 40 * over(box, body, 0); // rather a tag than a cat
    for (const tag of tags) cost += over(box, tag, 5);
    const bare = !cost;
    for (const wall of walls) if (wall.runner !== cat) cost += over(box, wall, 0) / 100; // and rather the wheel than either
    return { ...spot, i, cost, bare };
  });
}

const cheapest = (list) => list.reduce((a, b) => (b.cost < a.cost ? b : a));
const usual = (cat) => (cat.form === 'none' ? 'whole' : cat.form); // how much of its tag is to have a spot
const slims = (cat, any) => ['whole', 'small'].includes(cat.form) && (any || cat.tagged !== 'wait'); // it can be cut down to its first line

/* Finds the tag of a cat on the tower its spot. It stays where it is for a while if a better one comes free, and as long
   as the pointer is on the cat. */
function moor(cat, bodies, laid, now, walls) {
  const free = (list) => list.find(({ cost }) => !cost);
  const tags = laid.map((each) => each.footprint());
  const was = cat.berth;
  const large = weighed(cat, size(cat, usual(cat)), bodies, tags, walls);
  let pick = free(large);
  if (cat.peeks && was) pick = large[was.i];
  else if (near === cat && was && (was.terse || was.open)) pick = { ...(large[was.i].cost < Infinity ? large[was.i] : cheapest(large)), open: true }; // where it was cut down, or it would go from under the pointer
  else if (was && !was.terse && pick && !large[was.i].cost && now - was.since < 5000) pick = large[was.i];
  if (cat.form !== 'none') pick ||= budge(cat, bodies, laid, now, walls);
  if (!pick) {
    const brief = slims(cat, true) ? weighed(cat, size(cat, 'terse'), bodies, tags, walls).map((spot) => ({ ...spot, terse: true })) : [];
    const mine = slims(cat) ? brief : [];
    pick = (was && was.terse && mine[was.i] && !mine[was.i].cost && mine[was.i]) || free(mine) || (cat.form !== 'none' && budge(cat, bodies, laid, now, walls, 'others'));
    const least = cheapest(mine.length ? mine : large);
    const wheels = walls.filter(({ runner }) => runner !== cat);
    if (!pick && cat.form !== 'none' && (tags.some((tag) => covers(least.box, tag) > (wheels.length ? 0 : 0.2)) || wheels.some((wheel) => covers(least.box, wheel) > 0.2))) {
      pick = free(brief) || budge(cat, bodies, laid, now, walls, 'any');
      // There is no room but before the wheel: one line, over as little of it as can be, and still over no tag and no cat.
      if (!pick && wheels.length) pick = [brief, large].filter((list) => list.length).map(cheapest).find(({ bare }) => bare) || budge(cat, bodies, laid, now, walls, 'last');
    }
    pick ||= least;
  }
  berth(cat, cat.peeks ? unfold(cat, pick, bodies, tags, walls) : pick, now);
}

/* All of a tag, while the pointer is on its cat: at the spot where the rest of the time there is less of it, if it is on
   the screen there. It may cover others, as it is in front of them. In the wheel it is not, and goes where it is clear. */
function unfold(cat, { i, box }, bodies, tags, walls) {
  const whole = weighed(cat, size(cat, 'whole'), bodies, tags, walls);
  const fits = (n) => n != null && whole[n].cost < Infinity;
  const at = [cat.berth?.at, i].find(fits) ?? cheapest(whole).i;
  const clear = cat.berth?.at == null && footing(cat).thing.ring && whole[at].cost ? cheapest(whole).i : at;
  return { ...whole[clear], i, at: clear, open: true, rest: box };
}

/* How much of the smaller of two boxes is behind the other, or in front of it. */
function covers(a, b) {
  const over = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.high, b.high) - Math.max(a.low, b.low));
  return over / Math.min((a.right - a.left) * (a.high - a.low), (b.right - b.left) * (b.high - b.low));
}

/* There is room for a tag if one that is there already goes somewhere else, or if one of the two, or both, are cut down.
   One that waits for you is cut down only where it would cover much of another, or another of it, whatever else is
   done, and of one that has only a name nothing can go. `cut`: nothing, 'others' than the yellow ones, 'any', or 'last',
   which goes before the wheel too. */
function budge(cat, bodies, laid, now, walls, cut) {
  const others = new Map(laid.map((mate) => [mate, laid.filter((each) => each !== mate).map((each) => each.footprint())]));
  const [any, last] = [cut === 'any' || cut === 'last', cut === 'last'];
  const room = (each, terse, mate) => {
    const list = weighed(each, size(each, terse ? 'terse' : usual(each)), bodies, others.get(mate), walls);
    return last ? list.filter(({ bare }) => bare).sort((a, b) => a.cost - b.cost) : list.filter(({ cost }) => !cost); // before the wheel if need be
  };
  for (const [less, brief] of last ? [[true, true], [true, false], [false, true]] : cut ? [[true, false], [false, true], [true, true]] : [[false, false]]) {
    if (brief && !slims(cat, any)) continue;
    for (const mate of laid) {
      if (!mate.berth || mate === near || (less ? !slims(mate, any) : mate.berth.terse && !cut)) continue;
      const mine = room(cat, brief, mate);
      if (!mine.length) continue;
      for (const other of room(mate, less, mate)) {
        const pick = mine.find(({ box: a }) => a.left >= other.box.right + 5 || a.right <= other.box.left - 5 || a.low >= other.box.high + 5 || a.high <= other.box.low - 5);
        if (!pick) continue;
        berth(mate, { ...other, ...(less && { terse: true }) }, now);
        return { ...pick, ...(brief && { terse: true }) };
      }
    }
  }
}

function berth(cat, pick, now) {
  cat.berth = { ...pick, since: cat.berth && cat.berth.i === pick.i ? cat.berth.since : now };
  cat.lean();
  cat.pin();
}

/* How big the tag of a cat is when so much of it is there, see crop(). Measured when it says something else. */
function size(cat, how) {
  const { tag } = cat;
  const key = [cat.sorry ? cat.sorrow : cat.said, cat.who.textContent, gap()].join('\n');
  if (!cat.sized || cat.sized.key !== key) cat.sized = { key };
  if (!cat.sized[how]) {
    cat.crop(how);
    cat.sized[how] = [tag.offsetWidth, tag.offsetHeight];
    cat.lean();
  }
  return cat.sized[how];
}
