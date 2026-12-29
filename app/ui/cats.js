'use strict';
/* Cats on the strip at the bottom of the screen: one cat for a session, doing what the session is doing.

   Over each cat a small tag says which session it is and what it is doing, and turns yellow when it is your turn.
   That is the point of the thing: one look at the strip tells you who is working and who is waiting for you.

   A cat can be picked up with the pointer and put down somewhere else; the seat stays where it was put. In hand
   it hangs long and limp by its scruff, springs and swings when it is shaken, and can be thrown; let go, it turns
   in the air and lands on its feet. Let go over the furniture it sits down there.

   The right button on a cat brings up a small menu: pet it, or play with it. Petted, the cat takes that once where
   it is. Played with, it has a toy on a string dangled before it from the pointer and goes after that: it runs,
   slides when the toy turns back, jumps at it, and catches it for a moment. The cats the toy comes near join in,
   whatever they were doing. The next press puts the toy away, and they all go back to what their sessions do.

   Nothing here runs every frame, but for a cat in hand or falling and for a game with the toy. A cat that holds
   still costs nothing until its next move is due. A cat that moves wakes the page when its next frame is due, and
   all cats change frames on the same beat, so that the page is drawn once for all of them. (Measured with six cats:
   stepping the pictures by CSS animations costs more than this, because then every step is a frame of its own.)
   Moves taken from a film have twenty-four frames a second. Their strip is a layer that is moved behind a window
   the size of the cat, so that no frame is drawn again; that costs memory, so a picture is read when a cat is about
   to be shown in it, and let go of when the room is needed.
   Walking and running are CSS transitions on transform, so the compositor moves the cat and no script runs in
   between. */

// The other side is the app, or, in the introduction, the page around this one: see try.js.
const { core: { invoke }, event: { listen } } = window.PURRLORD || window.__TAURI__;
const MOVES = window.MOVES; // sprites/moves.js: name -> { w, h, tall, order, n }, in screen points and frames per tick, with n frames in its strip (eight where that is not said); where it says so each entry of order stays up for its own number of beats (holds) of so many seconds (per); and for hanging and falling { low, mid, peak }; a strip with cols has its frames in rows of so many

const TICK = 125; // ms a drawn frame stays up
const BEAT = TICK / 2; // ms: frames change on multiples of this, the same ones for every cat
const REEL = 1000 / 24; // ms: the frames of a film change on multiples of this
/* MB: the pictures that are held at a time weigh no more than this, once read, unless more than that is shown; shown,
   each weighs as much again. With 40 all of it together weighs 13 MB more and now and then over 250, for 2% less work. */
const CAP = 32;
const LOOSE = 60; // and so many while a ball is out
const PATIENT = 4000; // ms a cat waits for the picture of what it does next
const FIRST = 120; // from the right edge to the first seat
const GAP = 232; // between seats: a tag is at most 216 wide
const SEATS = 6; // the most sessions the other side sends
const NESTLE = 176; // between the seats of cats whose sessions belong together: as wide as a cat with what it works at
const ELBOW = 200; // and from those to anybody else, at least
const BODY = 120; // a seat that was moved by hand is not taken if somebody sits this near to it: a cat is about so wide
const TIGHT = 92; // where furniture leaves less than this between the seats, they are where they would be without it
const OVER = 10; // between the top of a cat and its tag
const EDGE = 112; // this far outside the strip a cat is out of sight, and its tag as well
const FILE = 100; // points from one to the next when several come in at once
const TROT = 136; // points a second, for the calico
const RUN = 418; // and for the orange one
const TOTE = 74; // the calico on her back paws with a pile of papers
const HAUL = 360; // and the orange one with a box
const LEAP = 150; // how far a pounce carries
const NUDGE = 12000; // ms between the hops of a tag that is waiting for you
const READ = 6000; // ms: when it has just become your turn, all of the tag is there for this long
const SLACK = 6; // points: and it stays while the pointer is no further than this beside the cat
const CLIMBED = 23; // the first frame of the film with the box in which the kitten has no paw on the ground
const GROUND = 8; // from the bottom of the strip up to the paws, as in cats.css
const GRIP = 0.3; // this much of a picture's width, either side of its middle, is cat
const NEAR = 116; // nobody goes nearer to an edge of the screen than this: half the widest tag, and a little
const STEP = 1 / 120; // s: a swing is worked out in steps this long
const PULL = 2600; // points a second a second: how hard a cat in hand hangs down
const DRAG = 2.2; // a swing loses this much of its speed a second
const FOLLOW = 22; // how fast the scruff comes to the hand: the gap closes by this much of itself a second
const GIVE = 0.4; // this much of the hand's jerk reaches the cat's weight: a pointer is quicker than a hand
const SOFT = 0.9; // rad: this far from straight down a swing starts to be cushioned
const CUSHION = 0.82; // and keeps this much, each step, of what it has gone past that
const SWING = 1.25; // rad: a cat in hand swings no further than this
const UP = 14; // a cat that hangs still in the hand has its paws at least this far off the ground
const HOIST = 150; // and can be raised this much further: over that the strip is left free for a cat that is thrown up
// A cat is soft. Below the head the body gets longer and shorter like a spring, and its lower end comes after
// the rest and springs back. The picture is cut across the body into bands, and each band is moved by itself.
const BAND = 10; // how tall a band is
const HEAD = [30, 40]; // from the scruff down this much is head and stays as drawn; over this much more the stretch sets in
const LONG = 0.05; // hanging still, the body is this much longer than it was drawn
const SHORT = -0.3; // just taken up it is still gathered: this much shorter. That is as short as it gets
const SPRING = [460, 7]; // the stretch: how hard it comes back, and how fast it dies down
const TUG = 0.5; // how much of a jerk of the hand, up or down, goes into the stretch
const WHIP = [400, 8.5]; // the lower body coming after: the same two
const LAG = 0.35; // how much of a change in the swing goes into that
const TRAIL = [0.3, 0.12]; // rad: swung out further than the first, its legs trail; back within the second, they hang
const TUCK = 1.4; // s: hanging still this long, it draws its back legs up
// Let go, a cat keeps the speed of the hand. From low down it is upright all the way. Let go high up it comes down in
// one of four ways, hardly ever in the same one twice running: as from low down (plain); tipping over, on its back,
// and turning round, which is a film, <coat>-flip (flip); rolled up, head over heels, once or a few times (spins); or it
// hangs in the air a moment, finds nothing under it, and whirls about its own length like a drill (whirl). The last
// two are made of frames of that film.
const FALL = 1500; // points a second a second
const AIR = 0.5; // a cat in the air loses this much of its speed a second
const FLING = 1500; // points a second: no cat leaves the hand faster
const HIGH = 0.42; // s in the air: longer than this it falls on its back first
const HURLED = [650, 0.34]; // thrown sideways faster than this, points a second, so long is enough
const TIPS = [0.09, 1.2]; // so soon, s, and so far, rad, it has tipped over: from there on the film has it
const DOWNS = ['plain', 'flip', 'spins', 'spins', 'whirl']; // each as often as it is in here
const SNATCH = 75; // points: a pointer this near the middle of a cat in the air catches it
const NEARLY = [0.08, 0.04, 0.2]; // s: it may be where the cat was so long ago, or will be so soon; and so long before the strip takes clicks there
const LEAPT = 260; // points a second: it springs from the hand this fast to go head over heels
const OVERS = [0.17, 4, 0.3]; // s: head over heels once takes no less than this, or it only flickers; it goes over no more often than so many times; and for so much of the time, the last of it, it slows down
const HOVER = 0.18; // s: it hangs in the air before it whirls
const DRILL = [0.075, 0.3, 1.1]; // half a turn about its length takes so long, s; its nose is so far down in it, rad; it is so much longer
const BRISK = [0.7, 1 / 45]; // so much of the time that is left it takes to turn round, but no frame of that is shorter than this, s
const ROUND = 70; // from the middle of a cat to the top of the strip there is at least this much
const THUD = [900, 26]; // landing: how hard the squash comes back, and how fast it dies down
const SIT = 0.3; // s: how long a cat that has landed takes to gather itself
const DOWNY = [0.12, 0.26]; // s: and how long one takes from the hand to a place on the furniture
const SYSTEM = matchMedia('(prefers-reduced-motion: reduce)'); // what the system asks of every app
const TOYS = ['rod', 'laser', 'ball', 'spray'];
const FACES = ['tabby', 'calico', 'cheese', 'tuxedo', ...DYED]; // the cats there are, as they stand in a cat's menu: it may be another one
// What a cat's menu offers, in the groups it is laid out in. To be petted, in a move drawn for every coat (<coat>-pet). To
// be played with: a feather on a string, the dot of a laser, a ball of wool, a bottle that sprays water, or catnip. Its
// session's window, and a photo of them all. And who it is: one of the coats, a kitten or a grown one,
// and what it is like, in words: a nature is hard to draw as small as that.
const GROUPS = { pets: ['pet'], games: [...TOYS, 'nip'], opens: ['go', 'photo'], being: [...FACES, 'age'], natures: Object.keys(NATURES), names: ['profile', 'settings'] };
const CLICK = [180, 4]; // ms, points: a press that is over sooner and has moved less is a click, and nobody is picked up
const SORRY = 2600; // ms: how long a tag says that its session's window was not found
const LINGER = 1000; // ms: the pointer off the menu and off its cat this long puts the menu away
const ROOM = 12; // this near the menu the pointer still counts as on it
// Played with, a cat has a toy dangled before it: a feather on a string that hangs from the pointer. It swings and
// drags after the pointer, and cats go after it until the next press. Points, seconds, points a second.
const LINE = 84; // how long the string is
const WAND = 58; // so far the stick it hangs from reaches to the left of the pointer: at the edge of the screen it is turned round
const LIES = 5; // a toy on the ground is this far over it
const SWAY = 16; // how fast the top of the string comes to the pointer, as FOLLOW for a cat in hand
const DROOP = 1800; // how hard the toy hangs down
const LIGHT = 1.6; // in the air a toy loses this much of its speed a second
const SCUFF = 7; // and this much dragged along the ground
const ALOFT = 56; // a toy this high over the ground is in the air: it is jumped at, and under that pounced on
const BEYOND = 240; // with less movement, one this high is out of reach
const PAW = 52; // and one further off than this
const DULL = 10000; // ms: when the pointer has not moved for this long the toy is only watched, and nothing is worked out until it moves
const LOST = 4000; // ms: the pointer off the strip for this long, the cats give the toy up
// A cat after the toy has a speed, and gains and loses it.
const DASH = 3200; // how fast it gains speed
const FLEET = 950; // the fastest it runs
const BRAKE = 4200; // how fast it loses speed when it means to stop
const SLIDE = 3600; // and when the toy goes back the way it came, and it slides on, and only then turns
const AMBLE = 420; // on the way back to its seat
const AHEAD = 0.2; // it runs to where the toy will be this much later
const GALLOP = 300; // one round of a drawn run takes it this far
const TREAD = 15; // of that, while a paw is on the ground: a paw that is down moves back this much from one frame to the next, and the cat goes on by as much, so it does not slide
const TREADS = { 'tabby-chase-flow': 8.7, 'calico-chase-flow': 8.7, 'cheese-chase-flow': 9.6, 'tuxedo-chase-flow': 11 }; // as measured in the films
const HURRY = [300, 400]; // points a second: slower than this a gallop turns into a canter, and faster than this a canter into a gallop
const SOARS = [5, 6, 7, 13]; // the frames of a drawn run with no paw on the ground: the rest of the way is theirs
const HOP = 2200; // how hard a jump is pulled down again
const LEAST = 90; // and takes its middle at least this much up
const FORE = [46, 26]; // its paws, stretched out in a jump: this far from its middle, and this much over it
const REACH = [40, 48]; // the same in the jump that was drawn: its paws are up over its head
const HUGS = [20, 36]; // and with the toy in them they are at its face
const LEANS = 0.45; // rad: in that jump it leans the way it goes by this much at its fastest
const DOWN = 0.26; // s: coming down takes this long as it was drawn, from the paws touching until it goes on
const ABOUT = [0.09, 0.16]; // s: having slid to a stop it takes this long to turn round, and this long to push off
const GRASP = 44; // and on the ground: this far before its middle
const DIVE = 0.6; // rad: the frame a jump is shown in until one is drawn points down by this much
const CATCH = 38; // a paw this near the toy has it
const KEPT = [0.5, 1.2]; // for this long
const TAUT = 4.8; // the string gives, up to so many times its length: then the toy comes free
const YANK = 750; // and so it does when its top is pulled away faster than this
const SPRUNG = 0.25; // nobody catches it again for this long
const FOOLED = [0.5, 0.9]; // s: it takes a cat this long to find that it has not got the dot of the laser
const NOTICE = 420; // a cat this near the toy, sideways, joins in
const WHIZ = [900, 600]; // and when the toy goes by faster than the first, one as near as the second
const BORED = [700, 3]; // a toy further off than the first for longer than the second: a cat that had joined in goes back
const PACK = 6; // no more cats than this are after it at once
const LANES = [0, -72, 72, -138, 138, -200]; // each has its own place beside the toy while it waits for its chance
const APART = 74; // on the ground, two cats nearer to each other than this are moved apart
let calm = SYSTEM.matches; // less movement: nobody runs, and a cat in hand is lifted but does not swing
let chosen = null; // what the menu was set to for it, if it ever was: that goes before the system

const stage = document.getElementById('stage');
const cats = new Map(); // session id -> Cat
const seats = new Set(); // seat numbers in use; seat 0 is the one nearest the right edge
let logging = false;
let paused = false;
let onstage = true; // the strip is on the screen
let covered = false; // it is, but nothing of it can be seen: another app fills the screen
let frugal = false; // the computer runs on its battery: half as many frames a second
let timer = 0;
let near = null; // the cat the pointer is on, or the piece of furniture
let level = 'brief'; // how much the tags say, as chosen in the menu: 'full', 'brief', 'mine' or 'none', see amount()
let carried = null; // the cat in hand
let pressed = null; // the press on a cat that may yet turn out to be a click: { cat, x, y, pointer, timer }
let last = null; // where the other side last said the pointer is
let menu = null; // the menu that is up: its cat, its rows, where it is and what the pointer is doing about it
let rod = null; // the toy that is out: the cat it is for, where the pointer, the top of the string and the toy are, and what draws them
const pack = new Set(); // the cats that are after it, or on their way back from it
const going = { t: 0, owed: 0 }; // up to when the game has been worked out, and what is left over of a step
let crowded = false; // a tag has moved or changed since they were last kept apart
let flying = 0; // the frame that is asked for, while a cat swings or falls, or there is a game

const rand = (a, b) => a + Math.random() * (b - a);

/* What a tag says, and the names of what the menus offer. The other side has the words, in the language that was chosen
   or the system's: see ui/words. {n} is the number of minutes. */
const WORDS = {};
function speaks({ lang, words }) {
  document.documentElement.lang = lang;
  Object.assign(WORDS, words.strip, words.menu);
  christens();
  if (menu) shut('language');
  for (const cat of cats.values()) if (cat.session) cat.label(cat.session);
  poke();
}

/* The first line of a tag: what the session is doing and on what, or how long it has waited for you. */
function saying(s) {
  const mins = (form) => (s.mins ? form.replace('{n}', s.mins) : WORDS.now);
  const asks = (s.doing === 'ask' || s.doing === 'permit') && s.detail; // the question, or what it wants to run
  const more = s.doing === 'report' ? mins(WORDS.ago) : s.state === 'work' || asks ? s.detail : mins(WORDS.since);
  return more ? `${WORDS[s.doing]} · ${more}` : WORDS[s.doing];
}

/* The second line: the session, after the coding agent it runs in, which the first part of its id says. A session of
   Claude Code goes without that. */
const AGENTS = { codex: 'Codex', opencode: 'OpenCode', gemini: 'Gemini' };
function named(s) {
  const agent = AGENTS[s.id.split(':')[0]];
  return agent ? `${agent} · ${s.title}` : s.title;
}

/* How much of a cat's tag is there while the pointer is somewhere else: the `whole` of it, only the `name` of its
   session, or `none`. The more a session needs you, the more is left: one that cannot go on without you says all of it, a
   report can wait and is yellow with its name, one that works has its name, and one that rests has nothing. A kitten
   has no room for that: all of it is a `small` one, which says what it does and not on what, and while it works it has
   none, as its parent is right there. What has just become your turn, or could not find its window, is all there for a
   moment. While the pointer is on a cat its tag is not cut down: it would go from under it. */
function amount(cat, now) {
  if (housed(cat)) return 'none';
  const [kitten, all] = little(cat) ? [true, 'small'] : [false, 'whole'];
  if (level === 'none') return 'none';
  if (cat.sorry || now < cat.news || (cat.form === 'whole' && looked(cat))) return 'whole';
  if (level === 'full') return all;
  if (cat.tagged === 'wait') return cat.doing === 'report' ? 'name' : all;
  return cat.tagged === 'work' && level === 'brief' && !kitten ? 'name' : 'none';
}
const looked = (cat) => cat === near && !(rod && rod.kind !== 'ball'); // with a toy on the pointer that is all over the strip
const width = () => window.innerWidth;
const within = (x) => Math.min(Math.max(x, NEAR), Math.max(NEAR, width() - NEAR));

/* Seats that were moved by hand, of the cats that are here: seat number -> points from the right edge. */
const moved = {};
/* And where the cat of each session was put, which outlives the app: session -> [points from the right edge, when that
   cat was last here]. A session that has not been here for a week is forgotten, but not a cat of the house. */
const FORGOTTEN = 7 * 24 * 60 * 60 * 1000;
const lairs = (() => {
  try {
    const all = Object.entries(JSON.parse(localStorage.getItem('seats')) || {});
    return Object.fromEntries(all.filter(([id, lair]) => Array.isArray(lair) && Number.isFinite(lair[0]) && (housed({ id }) || Date.now() - lair[1] < FORGOTTEN)));
  } catch {
    return {};
  }
})();
function keep() {
  const today = Date.now();
  for (const [id, lair] of Object.entries(lairs)) {
    if (cats.has(id) || housed({ id })) lair[1] = today;
    else if (today - lair[1] >= FORGOTTEN) delete lairs[id];
  }
  try {
    localStorage.setItem('seats', JSON.stringify(lairs));
  } catch {
    // nowhere to keep them: they last until the app closes
  }
}
/* Where the seats are, as chosen in the settings, and which of them are taken first: number 0 is always the one farthest
   to the right. In the middle they are taken from the middle outwards, and all over the screen from its ends. */
const SPREADS = { left: [5, 4, 3, 2, 1, 0], center: [2, 3, 1, 4, 0, 5], right: [0, 1, 2, 3, 4, 5], wide: [0, 5, 2, 3, 1, 4] };
let flank = 'right';
/* Seats leave out where furniture stands. On a screen too narrow for all of them they are closer together. */
let plan = {}; // how they are now: how far apart, where each is, and the spans that are left out
function planned() {
  const key = [flank, width(), ...[...things.values()].map(({ kind, x }) => `${kind}${Math.round(x)}`)].join(' ');
  if (plan.key === key) return plan;
  const [high, room] = [width() - FIRST, (width() - FIRST - NEAR) / (SEATS - 1)];
  const far = flank === 'wide' ? Math.max(room, 0) : Math.min(GAP, room);
  const long = far * (SEATS - 1);
  const from = flank === 'left' ? NEAR + long : flank === 'center' ? Math.min(high, (width() + long) / 2) : high;
  plan = { key, gap: Math.min(GAP, far), out: [], at: Array.from({ length: SEATS }, (_, n) => from - n * far) };
  for (const wide of things.size ? [true, false] : []) {
    const out = taken(wide);
    for (let each = far; each >= (wide ? NESTLE : TIGHT); each -= 2) {
      let best = null;
      for (let start = high; start >= NEAR; start -= 4) {
        const at = [];
        for (let x = start; x >= NEAR && at.length < SEATS; x -= each) {
          const before = out.find(([from, to]) => x > from && x < to);
          if (before) [x] = before;
          if (x >= NEAR) at.push(x);
        }
        if (at.length < SEATS) break; // farther to the left there is less room still
        const off = flank === 'left' ? at.at(-1) : flank === 'center' ? Math.abs(at[0] + at.at(-1) - width()) : 0;
        if (!best || off < best.off) best = { off, at };
        if (flank === 'right' || flank === 'wide') break;
      }
      if (best) return (plan = { key, gap: Math.min(GAP, each), out, at: best.at });
    }
  }
  return plan;
}
const gap = () => planned().gap;
const placedAt = (by) => aside(within(width() - by)); // where on this screen a spot is that was so far from the right edge
const asPlaced = (by) => Math.abs(placedAt(by) - (width() - by)) <= 1; // there as ever, and not beyond the edge or behind furniture
const seatX = (n) => (moved[n] == null ? seatX.first(n) : placedAt(moved[n]));
seatX.first = (n) => within(planned().at[n] ?? planned().at.at(-1) - (n - SEATS + 1) * gap()); // before it was moved
/* Whether it is on its way out, and its seat is free. One that is called back has a seat again before it is told what to do. */
const leaves = (cat) => cat.state === 'gone' && !returning.has(cat);
const returning = new Set();
/* Cats are kin when one session started the others, or the same one started them all. */
const kin = (cat) => (cat.kin ? [...cats.values()].filter((each) => each !== cat && each.kin === cat.kin && !leaves(each)) : []);

/* Gives a cat that comes a seat: the first free one, or, if there is kin of it, one close beside them, as near as can
   be to the cat of the session that started them. Nobody who sits already moves for it. A seat that was moved by hand
   is where it was put, unless somebody sits there: only a cat that was put down so near to another by hand stays, see
   lodged(). Where there is no such place, it is the nearest to its kin, or else wherever there is most room. */
function seat(cat) {
  if (little(cat)) return nestles(cat);
  const there = [...cats.values(), ...coming.filter(({ id }) => id !== cat.id && !cats.has(id))].filter((each) => each !== cat && each.home != null && !leaves(each) && !each.aide);
  const mates = kin(cat).filter((each) => each.home != null && !each.aide);
  const others = there.filter((each) => !mates.includes(each));
  if (cat.byHand && moved[cat.slot] != null) return void (cat.home = lodged(cat, there));
  const clear = (x, list) => clearance(cat, x, list);
  const free = [];
  for (let n = 0; free.length < SEATS; n++) if (!seats.has(n)) free.push(n);
  const turn = (n) => (n < SEATS ? SPREADS[flank].indexOf(n) : n);
  free.sort((a, b) => turn(a) - turn(b));
  if (cat.slot != null) free.sort((a, b) => (b === cat.slot) - (a === cat.slot)); // everybody is seated anew: it keeps its own if it can
  const sits = (n, x) => ([cat.slot, cat.home] = [n, x]);
  const close = Math.min(NESTLE, 0.8 * gap());
  const apart = Math.min(ELBOW, 0.9 * gap());
  const apt = (n) => clear(seatX(n), there) >= (moved[n] == null ? gap() - 1 : BODY);
  const plain = free.find((n) => moved[n] == null) ?? free[0];
  const own = free[0] === cat.slot && moved[cat.slot] != null && apt(cat.slot);
  if (!mates.length || own || moved[plain] != null) {
    const n = free.find(apt);
    if (n != null && n < SEATS) return sits(n, seatX(n));
  }
  const [low, high] = [seatX.first(SEATS - 1), seatX.first(0)];
  const { out } = planned();
  const spots = [];
  for (let x = high; x >= low; x -= 4) if (!blocks(out, x)) spots.push(x);
  if (mates.length) {
    const head = mates.find((each) => !each.child) || mates[0];
    const best = [...mates.flatMap((each) => [each.home - close / small(cat, each), each.home + close / small(cat, each)]).filter((x) => x === within(x) && !blocks(out, x)), ...spots]
      .filter((x) => clear(x, mates) >= close - 1 && clear(x, others) >= apart)
      .sort((a, b) => Math.abs(a - head.home) - Math.abs(b - head.home))[0];
    if (best != null) return sits(plain, best);
  }
  sits(plain, spots.reduce((a, b) => (clear(b, there) > clear(a, there) ? b : a)));
}

/* How far off the nearest of these has its seat from there. One that takes up less room counts as farther off. */
const clearance = (cat, x, list) => Math.min(Infinity, ...list.map((each) => Math.abs(each.home - x) * small(cat, each)));

/* The seat of a cat that was put down by hand: where it was put, however near to somebody that is. On a narrower screen
   that spot may be beyond the edge, or behind furniture that had to move, and so may be those of others: then it sits as
   near to it as it can and clear of `there`, and in front of furniture only if there is no room beside it. Where it was
   put is not forgotten, and on the wider screen it is there again. The kitten of an agent makes room for a session, but not
   where it was put by hand itself. */
function lodged(cat, there) {
  const x = placedAt(moved[cat.slot]);
  there = [...there, ...[...cats.values()].filter((each) => each !== cat && each.aide && each.byHand && each.home != null && !leaves(each) && !there.includes(each))];
  if (asPlaced(moved[cat.slot]) || clearance(cat, x, there) >= BODY) return x;
  const [out, spots] = [taken(), []];
  for (let each = NEAR; each <= width() - NEAR; each += 4) spots.push(each);
  spots.sort((a, b) => Math.abs(a - x) - Math.abs(b - x));
  const beside = spots.filter((each) => !blocks(out, each));
  for (const [list, least] of [[beside, Math.max(gap() - 1, BODY)], [beside, BODY], [spots, BODY]]) {
    const found = list.find((each) => clearance(cat, each, there) >= least);
    if (found != null) return found;
  }
  return spots.reduce((a, b) => (clearance(cat, b, there) > clearance(cat, a, there) ? b : a), x);
}

let coming = []; // the seats of those that come in the same moment: nobody else is to sit down there first
/* A cat that was put somewhere the last time it was here goes there again, unless somebody sits there now. */
function recalls(cat) {
  const lair = lairs[cat.id];
  if (!lair) return;
  lair[1] = Date.now();
  keep();
  const there = [...cats.values()].filter((each) => each !== cat && each.home != null && !leaves(each) && !each.aide);
  if (asPlaced(lair[0]) && clearance(cat, placedAt(lair[0]), there) < BODY) return;
  [moved[cat.slot], cat.byHand, cat.ashore] = [lair[0], true, true];
  cat.home = lodged(cat, [...there, ...coming.filter(({ id }) => id !== cat.id && !cats.has(id))]);
}
/* All of them are at their first seats again, and nothing is known of where they were put. */
function forgets() {
  for (const n of Object.keys(moved)) delete moved[n];
  for (const id of Object.keys(lairs)) delete lairs[id];
  for (const cat of cats.values()) [cat.ashore, cat.byHand] = [false, false];
  keep();
}

/* Everybody is seated anew, kin beside kin: the screen changed size, or the seats were put back. First come those that
   were put somewhere by hand and can sit there, then those that no longer can, from the left, and then all the others. */
function seatAll() {
  const list = together([...cats.values()].filter((cat) => cat.state !== 'gone'));
  for (const cat of list) cat.home = null;
  const by = (cat) => moved[cat.slot];
  const turn = (cat) => (by(cat) == null ? (cat.aide ? 3 : 2) : asPlaced(by(cat)) ? 0 : 1);
  for (const cat of list.sort((a, b) => turn(a) - turn(b) || (turn(a) === 1 && by(b) - by(a)))) {
    seats.delete(cat.slot);
    seat(cat);
    seats.add(cat.slot);
  }
  huddles(list);
  let off = false;
  for (const cat of list) {
    if (!cat.aide || lodges(cat)) continue;
    cat.set('gone');
    off = true;
  }
  if (off) shares(); // the window hears of it now: while the strip is hidden nobody looks again
}

/* The same list with kin next to each other, the one that started them first. */
function together(list) {
  const at = (one) => list.findIndex((each) => each === one || (each.kin && each.kin === one.kin));
  return [...list].sort((a, b) => at(a) - at(b) || Boolean(a.child) - Boolean(b.child));
}
/* A tag is no wider than the way to the next seat, so that neighbours' tags are cut short instead of overlapping. */
const fit = () => stage.style.setProperty('--tag-most', `${Math.floor(gap() - 16)}px`);
const expand = (frames) => frames.flatMap(([frame, ticks]) => Array(ticks).fill(frame - 1));

/* Some moves have been drawn again with a frame in between every two: <move>-fine. The scripts below count the
   frames of the first drawing, from 1, and are shown in the fine one where there is one. `KEYS`: where in it the
   eight are, when that is not every other frame. `VIA`: the frame between two that are not neighbours. */
const finest = (move) => (MOVES[`${move}-fine`] ? `${move}-fine` : move);
const EVEN = [0, 2, 4, 6, 8, 10, 12, 14];
const HALTS = [0, 2, 4, 6, 9, 11, 13, 15]; // in these 7 leads from the fourth back to the first, and 8 from the fourth on to the fifth
const KEYS = { 'tabby-code': HALTS, 'calico-fetch': HALTS };
const VIA = { 'tabby-stretch': { '4-7': 15 }, 'calico-flop': { '8-5': 15 }, 'cheese-pounce': { '8-1': 15 } };
const LEFT = new Set(['tabby-stretch', 'tabby-stretch-fine', 'tabby-stretch-flow', 'tabby-stretch-flow-end']); // drawn facing left; everything else faces right

// The steps a script is made of. Frames are written [frame counted from 1, ticks].
function play(move, frames, more) {
  const fine = finest(move);
  if (fine === move) return { move, seq: expand(frames), ...more };
  const keys = KEYS[move] || EVEN;
  const seq = frames.flatMap(([frame, ticks], i) => {
    const up = Array(ticks * 2).fill(keys[frame - 1]);
    const to = frames[i + 1] && frames[i + 1][0];
    const via = Math.abs(to - frame) === 1 ? keys[Math.max(frame, to) - 1] - 1 : VIA[move]?.[`${frame}-${to}`];
    if (via != null) up[up.length - 1] = via; // the last half tick is on the way to the next
    return up;
  });
  return { move: fine, seq, per: TICK / 2, ...more };
}

/* A move as it was drawn: its frames in the order they are shown, each for as many beats as it was given, how long
   a beat is, and which frame is the flattest. One that has no beats written is a frame a tick. */
function reel(name) {
  const m = MOVES[name];
  const flat = m.tall.indexOf(Math.min(...m.tall));
  if (m.cols) return { move: name, seq: m.holds ? m.order.flatMap((frame, i) => Array(m.holds[i]).fill(frame)) : m.order, per: REEL, flat };
  if (!m.holds) return { move: name, seq: m.order, per: TICK, flat };
  return { move: name, seq: m.order.flatMap((frame, i) => Array(m.holds[i]).fill(frame)), per: (m.per || 0.0625) * 1000, flat };
}

/* Some moves were taken from a film: <move>-flow, and -flow-2 and so on where there is more than one take of it.
   Each ends where it begins and is gone round for a while. One that is too long for a strip comes in two: `then` in the
   first names the second, <move>-flow-end, which is no take of its own and has the first in `after`. */
const TAKES = {}; // move -> the names of its films
for (const name of Object.keys(MOVES)) if (MOVES[name].cols && !MOVES[name].after) (TAKES[name.split('-flow')[0]] ||= []).push(name);
const SPAN = [40, 80]; // s
function rolls(film, more, secs = rand(...SPAN)) {
  const r = reel(film);
  const round = r.seq.length * r.per;
  return { ...r, ms: Math.max(1, Math.round((secs * 1000) / round)) * round, loop: true, ...more };
}

/* These frames of a film once through, and one of them held: the cat keeps still in that, and breathes. */
const shots = (film, seq, more) => ({ move: film, seq, per: REEL, ...more });
const poised = (film, frame, secs, more) => shots(film, Array(Math.max(1, Math.round((secs * 1000) / REEL))).fill(frame), { breathes: true, ...more });

/* A film of a move, if there is one: one of its takes by chance, or where there is no room for that, one that is here
   already. What was filmed is never shown as it was drawn before, room or not, but for with less movement. */
function take(move) {
  const all = TAKES[move];
  if (!all || (calm && drawn(move))) return null;
  const want = handy(all, (name) => name);
  return seen.has(want) || fits(want) ? want : all.find((name) => seen.has(name)) || want;
}

const drawn = (move) => Boolean(MOVES[finest(move)]);

function cycle(move, more) {
  const film = take(move);
  return film ? rolls(film, more) : { ...reel(finest(move)), ...more };
}
/* Something that is done while it goes somewhere: in the film of it, as fast as its paws go there, or as it was drawn.
   In a film it goes on by a frame's worth with each frame, `treads`: a paw that is down stays exactly where it is, and
   the strip is drawn no more often than for one that sits. */
function stroll(move, to, steps) {
  const film = take(move);
  return film ? { ...reel(film), to, speed: ((MOVES[film].by || 6) / REEL) * 1000, loop: true, treads: true } : { ...steps, to, loop: true };
}

/* A film once through, a step for each of its strips, or backwards from the end of the last. The strip that comes next
   is read while the one before it is shown. Where a move goes back the way it came, the second strip ends in the frame
   it began with, and the first is shown once more, backwards. */
function halves(film, back) {
  const names = [film, MOVES[film].then].filter((name) => MOVES[name]);
  if (back) names.reverse();
  const returns = names[1] && MOVES[MOVES[film].then].order.at(-1) === MOVES[MOVES[film].then].order[0];
  const ways = returns ? [[film], [MOVES[film].then, back], [film, true]] : names.map((name) => [name, back]);
  return ways.map(([name, turned], i) => {
    const { seq, per } = reel(name);
    return { move: name, seq: turned ? [...seq].reverse() : seq, per, ...(ways[i + 1] && { ahead: ways[i + 1][0] }) };
  });
}

/* The part of a film that ends as it begins, and so can be gone round for as long as one likes: where it is in the film,
   and what comes before it and after it. */
const LASTING = ['loop', 'muse', 'listen'];
function lasts(name, seq) {
  const { phases = {} } = MOVES[name];
  const round = phases[LASTING.find((each) => phases[each])];
  if (!round) return null;
  const at = seq.indexOf(round[0]);
  return { into: seq.slice(0, at), round, out: seq.slice(at + round.length) };
}

/* Something that was filmed once through: up to the frame in which it can be left, so many seconds in that, and on to
   the end. Where a part of it goes round it goes round for so long instead. Until there is a film of it, what was drawn. */
function* through(move, secs, steps, more) {
  const film = take(move);
  if (!film) return yield* steps;
  const parts = halves(film);
  const left = parts.find(({ move: name }) => MOVES[name].stay != null) || parts.at(-1);
  for (const part of parts) {
    const { seq } = part;
    const turns = part === left && lasts(part.move, seq);
    if (turns) {
      const { into, round, out } = turns;
      if (into.length) yield { ...part, seq: into, ...more };
      const once = round.length * part.per;
      yield { ...part, seq: round, ms: Math.max(1, Math.round((secs * 1000) / once)) * once, loop: true, ...more };
      if (out.length) yield { ...part, seq: out, ...more };
      continue;
    }
    const { stay } = MOVES[part.move]; // a frame, not a place in the order
    const at = part !== left || stay == null ? seq.length - 1 : seq.lastIndexOf(stay);
    yield { ...part, seq: seq.slice(0, at + 1), ...more };
    if (part === left) yield poised(part.move, seq[at], secs, { ...(part.ahead && { ahead: part.ahead }), ...more });
    if (at < seq.length - 1) yield { ...part, seq: seq.slice(at + 1), ...more };
  }
}
const still = (move, frame, secs) => ({ ...play(move, [[frame, 1]]), ms: secs * 1000 });

/* It sits there: in the frame of its film in which it does, the first if there is nothing about that, or in this one
   of the drawing. */
function sits(move, frame, secs) {
  const film = take(move);
  return film ? poised(film, MOVES[film].phases?.sit?.[0] ?? 0, secs) : still(move, frame, secs);
}

const PACE = [[1, 1], [2, 1], [3, 1], [4, 1]];
const STRIDE = [...PACE, [5, 1], [6, 1], [7, 1], [8, 1]];
const ROUND8 = [0, 1, 2, 3, 4, 5, 6, 7];
const WIGGLE = [[1, 3], [2, 2], [3, 2], [2, 2], [3, 2], [2, 1], [3, 1], [4, 3]];
const run = (to) => (take('cheese-chase') ? { ...sprint('cheese'), to } : { ...(MOVES['cheese-zoom-fine'] ? reel('cheese-zoom-fine') : play('cheese-zoom', STRIDE, { per: TICK / 2 })), to, speed: RUN, loop: true });
const trot = (to) => stroll('calico-fetch', to, { ...(MOVES['calico-fetch-fine'] ? { move: 'calico-fetch-fine', seq: ROUND8, per: TICK / 2 } : play('calico-fetch', PACE)), speed: TROT });
const tote = (to) => stroll('calico-report', to, { move: 'calico-report', seq: ROUND8, speed: TOTE });
const haul = (to) => stroll('cheese-carry', to, { move: 'cheese-carry', seq: ROUND8, per: TICK / 2, speed: HAUL });

/* What a step shows, one entry for as long as a frame stays: [frame, ms from the start until it goes, how full of air]. */
function beats({ seq, per = TICK, breathes }) {
  const list = [];
  const breath = breathes ? seq.length / Math.max(1, Math.round((seq.length * per) / 3400)) : 0; // frames
  seq.forEach((frame, i) => {
    const puff = breath ? PUFFS[Math.floor(((i % breath) / breath) * PUFFS.length)] : 0;
    const last = list.at(-1);
    if (last && last[0] === frame && last[2] === puff) last[1] = (i + 1) * per;
    else list.push([frame, (i + 1) * per, puff]);
  });
  return list;
}
const PUFFS = [0, 0.35, 0.75, 1, 1, 0.75, 0.35, 0]; // of a breath: how much taller a cat is that lies still in its film
const PUFF = 0.018; // of its height
const DOWN_BY = 7; // points a picture is let down at most: the ground is 8 over the edge of the screen

/* The beat a step's frames are put up on: the common one, half of it for a move drawn that fast, that of the films
   for a film and for everybody while one is shown, so that the strip is drawn no more often for them, and none, each
   frame just when it is due, for one that does not fit. On the battery it is twice as long: every other frame is left
   out. */
const beat = ({ per = TICK }) => (frugal ? 2 * (filming || per === REEL ? REEL : BEAT) : per === REEL || (filming && per % (BEAT / 2) === 0) ? REEL : per % BEAT === 0 ? BEAT : per % (BEAT / 2) === 0 ? BEAT / 2 : 0);

/* The pictures that have been read. A cat is not shown in one that has not: it would be blank for a moment. Asking
   for one has it read. */
let filming = false; // a film is shown to somebody
const seen = new Set();
function ready(move) {
  if (MOVES[move] && !seen.has(move)) {
    warm(move);
    hurries(move);
  }
  return seen.has(move);
}

const any = (list) => list[Math.floor(Math.random() * list.length)];
const other = (list, last) => any(list.filter((one) => one !== last));

/* To read a film is as much work as to show it for four seconds. So more often than not a cat does something of which
   the picture is here already. The rest has its turn by and by. */
const HANDY = 0.6;
const SPARE = 8; // MB: with less room than this left it is always so
const tight = () => total([...kept()].filter((name) => MOVES[name])) > CAP - SPARE;
const here = (move) => [finest(move), ...(TAKES[move] || [])].some((name) => seen.has(name));
function handy(list, move, pick = any) {
  const held = Math.random() < HANDY || tight() ? list.filter((each) => here(move(each))) : [];
  return pick(held.length ? held : list);
}

/* One of several ways to do a thing: by chance, never the same twice in a row. The first is the only one with less
   movement, but a cat that goes about at its work then does what it does sitting: it would be here and there at once.
   A way is written [the move it is shown in, the steps it takes]; it is told whether it was the last one too. One that rests does
   what it likes more often. */
function* one(cat, ways) {
  const last = ways.length > 1 ? ways.find(([move]) => move === cat.did) : null;
  const rest = ways.filter((each) => each !== last);
  const liked = (list) => inclined(cat, list, ([move]) => move.slice(cat.coat.length + 1));
  const still = calm && cat.state === 'work' && ROAMS.has(cat.coat) && ways.find(([move]) => SEATED.has(move));
  const way = calm ? still || ways[0] : cat.state === 'rest' ? (tight() ? handy(rest, ([move]) => move, liked) : liked(rest)) : cat.state === 'work' || tight() ? handy(rest, ([move]) => move) : any(rest); // one that rests seldom goes on to something else
  const again = cat.did === way[0];
  cat.did = way[0];
  yield* way[1](cat, again);
}

/* The orange one runs to a spot, wiggles, and pounces on whatever is there. */
function* hunt(cat, to) {
  const side = Math.sign(to - cat.x) || 1;
  const brake = to - side * LEAP;
  if ((brake - cat.x) * side > 40) yield run(brake);
  const film = take('cheese-pounce');
  if (film && MOVES[film].phases) { // it wiggles, gathers itself, and is off: how high is in the film, how far is not
    const { crouch, wiggle, gather, jump, land, sit } = MOVES[film].phases;
    yield shots(film, [...crouch, ...wiggle, ...wiggle, ...gather, ...Array(4).fill(gather.at(-1))], { flip: side < 0 });
    yield shots(film, jump, { to, ms: jump.length * REEL, ease: 'linear' });
    return yield shots(film, [...land, ...sit]);
  }
  if (!calm && take('cheese-stalk') && legs('cheese')) { // it stalks, up to where it is at its flattest, and jumps
    const { seq, flat, ...set } = acts('cheese', 'stalk');
    const last = seq.lastIndexOf(flat) + 1;
    yield { ...set, seq: seq.slice(Math.max(0, last - 40), last), flip: side < 0 };
    return yield hop(cat, { x: to, up: 0 });
  }
  yield play('cheese-pounce', WIGGLE, { flip: side < 0 });
  yield play('cheese-pounce', [[5, 1], [6, 2], [7, 1]], { to, ms: 4 * TICK, ease: 'ease-out' });
}

/* Where a walker goes while it works: far along the strip from a seat nobody moved; a little way, on the side
   with room, from a seat that was put somewhere by hand, because it was put there to be out of the way, and from one
   among its kin. */
function away(cat, least, most) {
  if (kin(cat).some(little)) return astride(cat);
  const far = moved[cat.slot] == null && !kin(cat).length ? rand(least, most) : rand(60, 140);
  const room = cat.home - far >= NEAR || cat.home + far > width() - NEAR;
  return room ? Math.max(NEAR, cat.home - far) : cat.home + far;
}

function* home(cat, by) {
  if (cat.on || cat.x === cat.home) return; // on the tower it is where it is to be
  if (Math.abs(cat.x - cat.home) > 3) yield by(cat.home);
  else cat.put((cat.x = cat.home));
}

/* A resting cat is a loaf: it lies there and now and then does one small thing, each written as the frames of
   <coat>-loaf it takes. After a while it nods off, and asleep it breathes, twitches, sighs and turns over. */
const MOODS = [
  [[2, 1]], [[2, 1], [1, 2], [2, 1]], // blinks, once and twice
  [[3, 2]], [[4, 12]], [[8, 3], [1, 1], [8, 4]], // an ear; its ears go round; it sniffs
  [[9, 16]], [[10, 12]], [[11, 8]], [[13, 12], [2, 1]], // looks behind it; tilts its head; flat ears; looks up
  [[12, 2], [1, 1], [12, 2]], [[14, 24]], [[15, 12]], // licks its nose; chin down; half asleep
  [[5, 8], [6, 12], [5, 3]], [[5, 3], [7, 8], [15, 4]], [[16, 5], [4, 8]], // nods; yawns; starts at something
];
const NODS = [[15, 6], [5, 10], [6, 14], [5, 3], [15, 4], [5, 12], [6, 32]];
const BREATH = [[1, 4], [2, 3], [3, 4], [4, 3]]; // frames of <coat>-sleep: one breath
const DREAMS = [
  [[5, 3], [1, 2], [6, 3]], [[5, 2], [6, 2], [5, 2]], // an ear, whiskers
  [[7, 2], [8, 2], [7, 2], [8, 3], [7, 1]], [[8, 1], [7, 1], [8, 1], [7, 1], [1, 6], [8, 1], [7, 2]], // it runs in its dream
  [[9, 9], [10, 10]], [[14, 12], [15, 72], [16, 8]], [[11, 14], [16, 6]], // a sigh; another way to lie, for a while; head up and down again
];
const WAKES = [[11, 10], [12, 9], [13, 10], [11, 6]];
const long = (frames) => (frames.reduce((sum, [, ticks]) => sum + ticks, 0) * TICK) / 1000; // s
const calmly = (move) => ({ tall: MOVES[move].h }); // the tag stays where it is while the head goes up and down

/* It lies down in one of two ways, where both were made: long, or short and high, which goes into a narrow place. Which
   it is is chosen as it lies down, the one it lay in last less often, and stays the same until it gets up. */
const NARROW = 100;
function curls(cat) {
  const [loaf, bread] = ['loaf', 'bread'].map((way) => `${cat.coat}-${way}`);
  if (calm || !TAKES[bread]) return loaf;
  if (cat.on && cat.on.w < NARROW) return bread;
  if (!cat.curl) return any([loaf, bread]);
  if (Math.random() < 0.3) return cat.curl;
  return cat.curl === loaf ? bread : loaf;
}

/* Where in the films of a loaf its eyes are shut: there it falls asleep, and wakes up. */
const SHUT = { 'tabby-loaf-flow': 62, 'tabby-loaf-flow-2': 46, 'calico-loaf-flow': 70, 'cheese-loaf-flow': 37, 'tuxedo-loaf-flow': 16 };
const shuts = (film) => (film && reel(film).seq.includes(SHUT[film]) ? SHUT[film] : null);

function* loafs(move, secs, wakes) {
  const film = wakes && take(move);
  if (shuts(film) != null) { // its eyes are still shut, and open slowly
    const { seq } = reel(film);
    yield poised(film, SHUT[film], rand(1, 2.5), calmly(film));
    yield shots(film, seq.slice(seq.indexOf(SHUT[film])), calmly(film));
  }
  for (let left = secs, mood = null; left > 0 && !calm; ) {
    const film = take(move);
    if (film) {
      const s = rolls(film, { ...calmly(film), breathes: !drawn(move) }, Math.min(rand(...SPAN), Math.max(left, 6))); // in some it hardly moves
      yield s;
      left -= s.ms / 1000;
      continue;
    }
    const hold = rand(2, 6);
    yield { ...still(move, 1, hold), ...calmly(move) };
    mood = other(MOODS, mood);
    yield play(move, mood, calmly(move));
    left -= hold + long(mood);
  }
}

function* sleeps(cat) {
  yield* flaunts(cat, 'bed');
  const move = `${cat.coat}-sleep`;
  const lying = cat.curl && take(cat.curl);
  if (lying && MOVES[lying].phases?.nod) yield { ...reel(lying), seq: MOVES[lying].phases.nod, ...calmly(lying) };
  else if (shuts(lying) != null) { // its eyes close, and stay so
    const { seq } = reel(lying);
    yield shots(lying, seq.slice(0, seq.indexOf(SHUT[lying]) + 1), calmly(lying));
    yield poised(lying, SHUT[lying], rand(3, 6), calmly(lying));
  } else if (!TAKES[move] || calm) yield play(`${cat.coat}-loaf`, NODS, calmly(`${cat.coat}-loaf`));
  for (let left = spends(cat, 'sleep', 180, 420), dream = null; left > 0 && !calm; ) {
    const film = take(move);
    if (film) {
      const s = rolls(film, calmly(film));
      yield s;
      left -= s.ms / 1000;
      continue;
    }
    const breaths = play(move, BREATH, { ms: Math.round(rand(3, 8)) * long(BREATH) * 1000, loop: true, ...calmly(move) });
    yield breaths;
    dream = other(DREAMS, dream);
    yield play(move, dream, calmly(move));
    left -= breaths.ms / 1000 + long(dream);
  }
  if (calm) return;
  if (TAKES[move]) yield* loafs((cat.curl = `${cat.coat}-loaf`), 0, true);
  else yield play(move, WAKES, calmly(move));
}

/* It rolls over out of its loaf and sleeps on its back with all fours in the air, a hind paw twitching, and becomes a loaf
   again. The part of the film in which it sleeps begins and ends in the same frame. */
function* bellies(cat) {
  const film = take(`${cat.coat}-belly`);
  if (!film) return;
  const { seq, per } = reel(film);
  const { stay } = MOVES[film];
  const [from, to] = [seq.indexOf(stay), seq.lastIndexOf(stay) + 1];
  const set = calmly(film);
  if (from) yield shots(film, seq.slice(0, from), set);
  for (let left = rand(15, 45); left > 0 && !calm; ) {
    const quiet = rand(3, 9);
    yield poised(film, stay, quiet, set);
    yield shots(film, seq.slice(from, to), set);
    left -= quiet + ((to - from) * per) / 1000;
  }
  yield shots(film, seq.slice(to), set);
}

function* rests(cat) {
  const loaf = `${cat.coat}-loaf`;
  const nap = RESTS[cat.coat].find(([move]) => move.endsWith('-sleep'));
  cat.curl = curls(cat);
  for (;;) {
    while (calm) yield still(drawn(loaf) ? loaf : TAKES[loaf][0], 1, 30);
    const doze = () => cat.did !== nap[0] && kin(cat).some((each) => each.move && each.move.includes('-sleep'));
    yield* loafs(cat.curl, doze() ? rand(6, 15) : spends(cat, 'loaf', 25, 70));
    if (!calm && doze()) { // one of its kin sleeps: so does it
      cat.did = nap[0];
      yield* nap[1](cat);
      if (itches(cat)) yield* limbers(cat);
      continue;
    }
    if (tempted(cat)) return; // into the bowl, or wherever a cat of the house feels like going
    if (yield* flaunts(cat)) {
      cat.curl = curls(cat);
      continue;
    }
    const { on } = cat;
    if (!calm && on && ARM[cat.coat] && dangling(on) && Math.random() < 0.6 * taste(cat, 'pompom')) {
      yield* pats(cat);
      cat.curl = curls(cat);
      continue;
    }
    const lying = ([move]) => /-(loaf|sleep)$/.test(move);
    const roomy = (way) => !on || lying(way) || (!on.lies && way[0].endsWith('-groom') && headroom(on) >= tallest([way[0]]) + HEADS); // on the tower nobody rolls about, and it takes room to sit up
    const strolls = walks(cat.coat) && !(on && (cat.perched || Math.random() < 0.6)) && nook(cat) != null;
    const ways = RESTS[cat.coat].filter((way) => (way[1] === ambles ? strolls : way[1] === bellies ? !on && TAKES[way[0]] : roomy(way)));
    if (!calm) yield* one(cat, ways);
    if (cat.did?.endsWith('-sleep') && itches(cat)) yield* limbers(cat);
    else if (!lying([cat.did]) || (cat.did.endsWith('-sleep') && (yield* flaunts(cat, 'nap')))) cat.curl = curls(cat); // it had got up
  }
}

/* It has slept, and goes to sharpen its claws before it lies down again where it was. */
function* limbers(cat) {
  const { on } = cat;
  yield* scratches(cat);
  if (on) yield* climb(cat, on);
  else yield* goes(cat, cat.home);
  cat.flip = false;
  cat.curl = curls(cat);
}

/* The pompom hangs within reach of who lies here. It sits up, gives it a pat or two and watches it swing. */
const dangling = ({ thing, mid, up, w }) => Boolean(thing.dangles) && Math.abs(thing.dangles.x - mid) < w / 2 + 30 && thing.dangles.up > up && thing.dangles.up < up + 90;
const ARM = { tabby: 39, calico: 37, cheese: 45, tuxedo: 45 }; // so far from its middle a paw gets
const PATS = 8; // frames, until its paw is there
function* pats(cat) {
  const { thing, dx } = cat.on;
  const side = Math.sign(thing.dangles.x - dx);
  const off = side * clamp(Math.abs(thing.dangles.x - dx) - 12 - ARM[cat.coat], 0, 20); // it sits up as near as it has to
  const film = take(`${cat.coat}-bat`);
  if (film) { // up on its haunches with a paw out in front: that is how the film begins
    const up = reel(film).seq.slice(0, PATS);
    const set = { flip: side < 0, off, tall: Math.max(...up.map((frame) => MOVES[film].tall[frame])) };
    yield poised(film, up[0], 0.6, set);
    for (let more = Math.random() < 0.5 ? 2 : 1; more; more--) {
      yield shots(film, up, set);
      jog(thing, side);
      yield shots(film, [...up].reverse().flatMap((frame, i) => (i < 2 ? [frame, frame, frame] : [frame])), set);
      yield poised(film, up[0], rand(0.9, 1.5), set);
    }
    return yield poised(film, up[0], 1, set);
  }
  const paws = (...frames) => ({ move: `${cat.coat}-bat`, seq: frames.flatMap(([frame, beats]) => Array(beats).fill(frame)), per: BEAT, flip: side < 0, off, tall: Math.max(...[0, 12, 14].map((frame) => MOVES[`${cat.coat}-bat`].tall[frame])) });
  yield paws([0, 10]);
  for (let more = Math.random() < 0.5 ? 2 : 1; more; more--) {
    yield paws([15, 1], [14, 3], [13, 1]);
    jog(thing, side);
    yield paws([12, 3], [13, 2], [14, 2], [0, Math.round(rand(14, 24))]);
  }
  yield paws([0, 16]);
}

/* It gets up and walks to somewhere beside its seat, sits there and looks about, washes itself if it feels like it, and
   walks back. From the tower it jumps down for that, and its place is kept for it. The pictures it goes there in are
   held until it is back (`along`): to read them again is more work than all the rest of it. */
function* ambles(cat) {
  const along = [];
  for (const step of outing(cat)) {
    const name = needs(step);
    if (name && !along.includes(name)) along.push(name);
    yield { ...step, along };
  }
}
function* outing(cat) {
  const { on } = cat;
  const to = nook(cat);
  if (on) yield ground(cat);
  const gait = saunters(cat.coat);
  yield* goes(cat, to, false, gait);
  const { seq, ...wash } = cycle(`${cat.coat}-groom`);
  yield { ...wash, seq: [seq[0]], ms: rand(2.5, 6) * 1000 };
  if (Math.random() < 0.4) yield { ...wash, seq, ms: seq.length * wash.per };
  if (on) return yield* climb(cat, on);
  yield* goes(cat, cat.home, false, gait);
  cat.flip = false;
}

/* What it goes for a little way in, with time on its hands: a kitten mostly waddles, which is slower than its walk. */
const WADDLES = 0.7; // how often
const saunters = (coat) => `${coat}-${TAKES[`${coat}-waddle`] && Math.random() < WADDLES ? 'waddle' : 'walk'}`;

/* Such a place: not in front of furniture, not so near to anybody's seat that they would touch, and not past either.
   For one on the tower it is the nearest floor that is free on either side, and there is none while another is down or
   if somebody runs in the wheel on the way. */
function nook(cat) {
  const others = [...cats.values()].filter((each) => each !== cat && each.home != null && each.state !== 'gone');
  if (cat.on && others.some((each) => each.place && (!each.on || each.arc || each.queued?.arc))) return null; // or jumps, or is about to
  const seated = others.filter((each) => !each.place);
  const runs = [...things.values()].filter((thing) => thing.ring && thing.places[0].cat);
  const out = taken();
  const mid = cat.on ? cat.on.thing.x : cat.home;
  const found = [];
  for (const side of [-1, 1]) {
    let free = 0; // points of floor
    for (let far = 10; free < STROLL - 10; far += 10) {
      const x = mid + side * far;
      if (x !== within(x) || seated.some((each) => Math.abs(each.home - x) < (small(cat, each) > 1 ? CLOSE : BODY)) || runs.some((thing) => Math.abs(thing.x - x) < thing.w / 2)) break;
      if (!blocks(out, x)) free += 10;
      else if (!cat.on) break;
      if (free >= (cat.on ? 10 : 60)) found.push(x);
    }
  }
  return found.length ? any(found) : null;
}

/* What it does at its work: one of these, and while its session thinks it often sits before its screen and thinks too, whatever it
   is like. Up on the tower only where there is room for that. */
const PONDERS = 0.6;
function* works(cat, ways) {
  const move = `${cat.coat}-think`;
  const could = !calm && cat.doing === 'think' && cat.did !== move && TAKES[move] && (here(move) || !tight()) && (!cat.on || (!DESK.has(cat.coat) && aloft(cat.on, move)));
  if (!could || Math.random() >= PONDERS) return yield* one(cat, ways);
  if (cat.coat === 'cheese') yield* home(cat, run);
  else if (!cat.on) yield* goes(cat, cat.home);
  cat.did = move;
  yield* through(move, rand(5, 14), [], { flip: false });
}

/* Its work is over and it says so: it shuts its laptop, stretches and yawns, and sits before it for a moment, once. Not
   up on the tower where there is no room for that, and not in a ring or a bowl. */
function* stows(cat) {
  const move = `${cat.coat}-done`;
  const over = cat.ended && cat.state === 'wait' && cat.doing === 'report';
  cat.ended = false;
  if (!over || calm || !TAKES[move] || (tight() && !here(move)) || (cat.on && (DESK.has(cat.coat) || !aloft(cat.on, move)))) return;
  if (cat.coat === 'cheese') yield* home(cat, run);
  else if (!cat.on) yield* goes(cat, cat.home);
  cat.did = move;
  yield* through(move, rand(1.5, 3), [], { flip: false });
}

// The things there are to do, for `one` to choose from.
const once = (move) => [move, () => {
  const film = take(move);
  if (!film) return [cycle(move, { flip: false })];
  if (!MOVES[film].then) return [rolls(film, { flip: false })];
  const round = halves(film).map((step) => ({ ahead: film, ...step, flip: false })); // too long for one strip: round after round of the two
  const long = round.reduce((sum, { seq, per }) => sum + seq.length * per, 0);
  return Array(Math.max(1, Math.round((rand(...SPAN) * 1000) / long))).fill(round).flat();
}];
const thrice = (move) => [move, () => {
  const first = cycle(move);
  return first.loop ? [first] : [first, first, first]; // drawn, these are short; a film goes round for a while by itself
}];
const pause = (secs) => through('calico-drop', secs, [play('calico-fetch', [[4, 1], [5, Math.round((secs * 1000) / TICK)]])]); // out of a trot

/* The tuxedo works at a laptop, and so does every coat that is dyed from its pictures. */
const alike = (does) => Object.fromEntries(['tuxedo', ...DYED].map((coat) => [coat, does(coat)]));

const WORKS = {
  tabby: [thrice('tabby-code'), once('tabby-code-2'), once('tabby-code-3'), once('tabby-knead')], // at its desk: types, is stuck and gets it, checks it against the page; or treads a keyboard on the ground
  ...alike((coat) => [thrice(`${coat}-watch`), once(`${coat}-watch-2`), once(`${coat}-plan`)]), // watches the screen, types, explains the plan on a board
  calico: [
    ['calico-fetch', function* (cat) { // carries her toy mouse up and down
      yield trot(away(cat, 260, 520));
      yield* pause(rand(0.6, 1.4));
      yield trot(cat.home);
      yield* pause(rand(0.6, 1.4));
    }],
    ['calico-report', function* (cat) { // comes with a pile of papers and holds one up
      yield tote(away(cat, 140, 300));
      yield* through('calico-show', rand(2, 4), [play('calico-report', [[9, 3], [10, 4], [11, 3], [12, 10], [13, 5], [14, 6], [15, 12], [16, 14], [10, 3], [9, 2]])]);
      yield tote(cat.home);
      if (!TAKES['calico-show']) yield play('calico-report', [[9, 3], [10, 6]]);
    }],
    ['calico-file', function* (cat) { // reads papers one by one and puts her paw print on them
      if (!cat.on) yield* goes(cat, cat.home); // on the tower she is where she is to be
      yield cycle('calico-file', { flip: false });
    }],
  ],
  cheese: [
    ['cheese-pounce', function* (cat) { // tears off, pounces, and tears back
      yield* hunt(cat, away(cat, 420, 900));
      yield sits('cheese-pounce', 8, rand(1.5, 3.5));
      yield* hunt(cat, cat.home);
      yield sits('cheese-pounce', 8, rand(2, 5));
    }],
    ['cheese-carry', function* (cat) { // delivers a box and gets into it
      yield haul(away(cat, 360, 760));
      yield* through('cheese-box', rand(5, 9), [play('cheese-carry', [[9, 3], [10, 5], [11, 9], [12, 4], [13, 4], [14, 10], [15, 10], [14, 6], [15, 3], [16, Math.round(rand(24, 56))]]), play('cheese-carry', [[14, 6], [10, 4], [9, 2]])]);
      yield haul(cat.home);
      yield* through('cheese-box', rand(3, 5), [play('cheese-carry', [[9, 3], [10, 5], [11, 7], [12, 4], [14, 9], [16, Math.round(rand(16, 32))]])]);
    }],
    ['cheese-type', function* (cat) { // types lying down, until something on the screen moves
      yield* home(cat, run);
      yield cycle('cheese-type', { flip: false });
    }],
  ],
};

const MEWS = 31; // frames, the last ones of that film: the mouse lies there and she sits, and meows

// Waiting for you, every coat has its own small way, calls up to you, and rings a bell.
const WAITS = {
  tabby: [['tabby-stretch', (cat) => { // does it all over again, where there is room
    const film = take('tabby-stretch');
    return film ? [cat.on ? poised(film, 0, rand(2, 4)) : cycle('tabby-stretch', { flip: false, loop: false, ms: undefined })] : [play('tabby-stretch', [[8, 1], [7, 6], [8, 1]])];
  }], once('tabby-call'), once('tabby-bell')],
  calico: [
    ['calico-fetch', function* (cat, again) { // the mouse lies at your feet and she meows
      const film = take('calico-drop');
      if (film) { // and she looks from one eye to the other
        const parts = halves(film);
        const { move, seq } = parts.at(-1);
        const mews = seq.slice(-MEWS);
        if (!again && !cat.on) for (const part of parts) yield { ...part, flip: false };
        for (let i = 0; i < 3; i++) {
          yield poised(move, seq.at(-1), rand(1.5, 3), { flip: false });
          yield shots(move, [...mews].reverse().concat(mews));
        }
        return;
      }
      if (!again) yield play('calico-fetch', [[5, 2], [6, 3], [7, 3]], { flip: false });
      for (let i = 0; i < 3; i++) {
        yield still('calico-fetch', 8, rand(1.5, 3));
        yield still('calico-fetch', 7, rand(1, 2.5));
      }
    }],
    once('calico-call'),
    once('calico-bell'),
    ['calico-report', () => through('calico-show', rand(4, 8), [play('calico-report', [[10, 4], [11, 3], [12, 32], [13, 5], [12, 20], [14, 8], [16, 32], [10, 3]], { flip: false })], { flip: false })], // holds a page up for you to look at
  ],
  cheese: [['cheese-pounce', () => { // gets down, wiggles, and thinks better of it
    const film = take('cheese-pounce');
    if (!film || !MOVES[film].phases) return [play('cheese-pounce', [[8, 1], ...WIGGLE, [8, 1]], { flip: false })];
    const { crouch, wiggle, down } = MOVES[film].phases;
    const into = [...down, ...crouch];
    return [shots(film, [...into, ...wiggle, ...wiggle, wiggle[0], ...[...into].reverse()], { flip: false })];
  }], once('cheese-call'), once('cheese-bell')],
  ...alike((coat) => [[`${coat}-watch`, () => [take(`${coat}-watch`) ? cycle(`${coat}-watch`, { ms: undefined, loop: false }) : still(`${coat}-watch`, 1, rand(2, 4))]], // back to the screen, and up at you again
    once(`${coat}-call`), once(`${coat}-bell`)]),
};

const RESTS = Object.fromEntries(FACES.map((coat) => [coat, [
  [`${coat}-loaf`, (cat) => loafs(cat.curl || `${coat}-loaf`, 12)],
  [`${coat}-sleep`, sleeps],
  once(`${coat}-groom`),
  [`${coat}-walk`, ambles],
  [`${coat}-belly`, bellies],
]]));
RESTS.calico.push(['calico-flop', function* () { // she throws herself down and rolls
  const film = take('calico-flop');
  if (film && MOVES[film].phases) {
    const { down, over, wriggle, rest } = MOVES[film].phases;
    const rolling = [...wriggle, ...[...wriggle].reverse(), ...wriggle, ...rest];
    yield shots(film, reel(film).seq, { flip: false });
    yield poised(film, rest.at(-1), rand(10, 25));
    yield shots(film, [...[...rest].reverse(), ...rolling].flatMap((frame) => [frame, frame]));
    return yield poised(film, rest.at(-1), rand(10, 25));
  }
  yield play('calico-flop', [[1, 4], [2, 2], [3, 2], [4, 4], [5, 3], [6, 5], [7, 4], [6, 3], [7, 3], [8, 1]], { flip: false });
  yield still('calico-flop', 8, rand(10, 25));
  yield play('calico-flop', [[8, 1], [5, 3], [6, 4], [7, 4], [6, 3], [7, 2], [8, 1]]);
  yield still('calico-flop', 8, rand(10, 25));
}]);

/* What each cat does in each state. A script is an endless list of steps; when the state changes, the script is
   dropped where it is and the new one starts. Each coat only has the moves that were drawn for it. */
const SCRIPTS = {
  // When the tabby's turn is over it stretches, yawns and sits by you.
  tabby: {
    *work(cat) {
      const film = cat.was === 'rest' && take('tabby-stretch');
      if (film && !cat.on) yield shots(film, reel(film).seq.filter((_, i) => i % 2 === 0), { flip: false }); // it is in a hurry
      else if (!film && cat.was === 'rest') yield play('tabby-stretch', [[1, 2], [2, 3], [3, 3], [4, 5], [7, 2]], { flip: false });
      for (;;) yield* works(cat, WORKS.tabby);
    },
    *wait(cat) {
      if (cat.was && !cat.on && cat.did !== 'tabby-done') yield* through('tabby-stretch', rand(1, 3), [play('tabby-stretch', [[2, 3], [3, 3], [4, 6], [7, 4], [8, 1]], { flip: false })], { flip: false });
      for (;;) {
        yield* sulks(cat);
        yield sits('tabby-stretch', 8, rand(6, 12));
        yield* one(cat, WAITS.tabby);
      }
    },
    *rest(cat) {
      yield* rests(cat);
    },
  },

  // The calico lays her mouse at your feet.
  calico: {
    *work(cat) {
      while (!due(cat)) yield* works(cat, WORKS.calico);
    },
    *wait(cat) {
      yield* home(cat, trot);
      cat.did = null; // the mouse has not been laid down yet
      yield* WAITS.calico[0][1](cat);
      cat.did = 'calico-fetch';
      for (;;) {
        yield* sulks(cat);
        yield* one(cat, WAITS.calico);
      }
    },
    *rest(cat) {
      yield* goes(cat, cat.home);
      cat.flip = false;
      yield* rests(cat);
    },
  },

  // The orange one sits and gets restless.
  cheese: {
    *work(cat) {
      while (!due(cat)) yield* works(cat, WORKS.cheese);
    },
    *wait(cat) {
      yield* home(cat, run);
      cat.flip = false;
      for (;;) {
        yield* sulks(cat);
        yield sits('cheese-pounce', 8, rand(5, 9));
        yield* one(cat, WAITS.cheese);
      }
    },
    *rest(cat) {
      yield* goes(cat, cat.home);
      cat.flip = false;
      yield* rests(cat);
    },
  },

  // The tuxedo looks up at you from its laptop.
  ...alike((coat) => ({
    *work(cat) {
      while (!due(cat)) yield* works(cat, WORKS[coat]);
    },
    *wait(cat) {
      const shut = cat.did === `${coat}-done`; // its laptop is put away, and stays so while it waits
      for (;;) {
        yield* sulks(cat);
        yield shut ? sits(`${coat}-call`, 1, rand(5, 9)) : sits(`${coat}-watch`, 2, rand(5, 9));
        yield* one(cat, shut ? WAITS[coat].slice(1) : WAITS[coat]);
      }
    },
    *rest(cat) {
      yield* rests(cat);
    },
  })),
};

/* A cat in hand hangs by its scruff, in four frames drawn for that: hanging long, its legs trailing to the left,
   its back legs drawn up, its legs trailing to the right. The scruff is the top of the picture. Let go, it comes
   down in four more: let go, turning over, upright with its legs down, landed. What a cat was sitting at stays on
   the ground: `edge` is the corner path, in points from that picture's left and top, that parts the cat from it.
   `at`: the moves it is in, in the same place. `sits` is how far from the middle of that picture the cat itself
   sat: petted or played with, it is drawn there. */
const HANG = { long: 0, left: 1, tucked: 2, right: 3 };
const DROP = { loose: 0, turning: 1, upright: 2, landed: 3 };

/* Both were filmed as well. In the film of the hanging cat its legs swing from one side to the other in many small
   steps, and it draws them up and kicks; in that of the falling one it paddles, turns, reaches for the ground and gives
   way on it. The same names, for the frames of a film: */
const hands = ({ phases }) => (phases?.swing ? { left: phases.swing[0], long: phases.swing[(phases.swing.length - 1) / 2], right: phases.swing.at(-1), tucked: phases.kick[0] } : HANG);
const drops = ({ phases }) => (phases?.landed ? { loose: phases.loose[0], turning: phases.turning[0], upright: phases.upright.at(-1), landed: phases.landed[2] } : DROP);
const grips = (coat) => [best(`${coat}-hang`), best(`${coat}-fall`)];
const SWUNG = 0.5; // rad: swung out this far, its legs trail as far as they go
const STRUGGLE = 2; // beats of the films a frame of it takes, as it draws its legs up and kicks

const BESIDE = { tuxedo: { move: finest('tuxedo-watch'), at: ['tuxedo-watch', 'tuxedo-watch-fine', 'tuxedo-watch-flow', 'tuxedo-watch-2', 'tuxedo-watch-2-flow'], frame: 0, edge: [[93, 46], [93, 84], [70, 84]], sits: -20, film: { move: 'tuxedo-watch-flow', edge: [[94, 49], [94, 87], [70, 87]] } } };

/* What it sits at when its work is over is still there in the last picture of that. When it goes on to something else, that
   sinks into the ground: `edge` parts it from the cat, in points from the left and the top of the picture, and `foot` is
   how far down it stands. */
const STOWED = {
  tabby: { edge: [[53, 134], [53, 102], [88, 102], [88, 85], [100, 80], [125, 71], [168, 76], [168, 134]], foot: 134 },
  calico: { edge: [[105, 97], [105, 80], [190, 80], [190, 97]], foot: 97 },
  cheese: { edge: [[108, 96], [108, 90], [114, 90], [118, 83], [178, 83], [178, 96]], foot: 95 },
  ...alike(() => ({ edge: [[105, 112], [105, 98], [212, 98], [212, 112]], foot: 112 })),
};
const SINKS = 9; // ms for each point it goes down
const OPENS = /-(code|think|watch)/; // it sits at that again

const turned = (a, [x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; // the way CSS turns: y is down
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

/* How much of the stretch the body takes at `y` under the scruff: none in the head, all of it lower down. */
const gives = (y) => {
  const u = clamp((y - HEAD[0]) / HEAD[1], 0, 1);
  return u * u * (3 - 2 * u);
};

/* How far under the scruff a hanging cat ends when its body is longer by `s`. */
function hanging(tall, s) {
  let sum = 0;
  for (let y = 0; y < tall; y += BAND) sum += Math.min(BAND, tall - y) * (1 + s * gives(y + BAND / 2));
  return sum;
}

/* One step of a cat hanging from the hand. The scruff goes after the hand. The weight keeps the speed it had,
   is pulled down, and is held at its length from the scruff: so it lags when the hand moves and swings on. */
function dangle(h) {
  const near = 1 - Math.exp(-STEP * FOLLOW);
  const [mx, mh] = [(h.tx - h.nx) * near, (h.th - h.nh) * near];
  h.nx += mx;
  h.nh += mh;
  // Most of the way the scruff goes, the weight goes along as it is; only the rest of it sets it swinging.
  for (const at of ['bx', 'obx']) h[at] += mx * (1 - GIVE);
  for (const at of ['bh', 'obh']) h[at] += mh * (1 - GIVE);
  const keeps = 1 - DRAG * STEP;
  const [vx, vh] = [(h.bx - h.obx) * keeps, (h.bh - h.obh) * keeps];
  [h.obx, h.obh] = [h.bx, h.bh];
  h.bx += vx;
  h.bh += vh - PULL * STEP * STEP;
  const free = Math.atan2(h.nx - h.bx, h.nh - h.bh); // from straight down, the way CSS turns: the weight goes left
  const past = Math.abs(free) - SOFT;
  const lean = past > 0 ? Math.sign(free) * Math.min(SWING, SOFT + past * CUSHION) : free; // a cushion, not a wall
  h.bx = h.nx - Math.sin(lean) * h.len;
  h.bh = h.nh - Math.cos(lean) * h.len;
  if (Math.abs(lean) === SWING) [h.obx, h.obh] = [h.bx, h.bh]; // it was stopped at the end of its swing
  h.age += STEP;
  const rate = (lean - h.lean) / STEP;
  const [sx, sh] = [mx / STEP, mh / STEP]; // how fast the scruff goes
  // The lower body comes after a change in the swing, on the side the swing left, and springs back.
  h.bv += (-WHIP[0] * h.b - WHIP[1] * h.bv) * STEP + LAG * (rate - h.rate);
  h.b = clamp(h.b + h.bv * STEP, -0.35, 0.35);
  // Jerked up, the body is left behind and gets longer; a swing pulls it out a little too. Its paws do not go
  // into the ground: hanging low and straight, it is only as long as there is room for.
  h.sv += (-SPRING[0] * (h.s - LONG) - SPRING[1] * h.sv + 0.4 * rate * rate) * STEP + (TUG * (sh - h.sh)) / h.tall;
  const most = Math.max(SHORT, Math.min(0.4, ((h.nh - 2) / Math.max(0.3, Math.cos(lean)) - h.tall) / h.slack));
  h.s = clamp(h.s + h.sv * STEP, SHORT, most);
  if (h.s === most && h.sv > 0) h.sv = 0;
  h.rest = Math.min(LONG, most); // how long it is when nothing in it moves any more: let down on its paws, shorter
  // The speed it would leave the hand with: the hand's own, over the last moment. A point that began at the
  // pointer goes after it the way the scruff goes after the hand, so being taken up is not a throw, and a hand
  // that goes on up where the cat can follow no higher still throws it up.
  const [ux, uh] = [(h.px - h.gx) * near, (h.up - h.gh) * near];
  h.gx += ux;
  h.gh += uh;
  const fresh = 1 - Math.exp(-STEP / 0.06);
  h.vx += (ux / STEP - h.vx) * fresh;
  h.vh += (uh / STEP - h.vh) * fresh;
  h.quiet = Math.abs(lean) < TRAIL[1] && Math.abs(rate) < 0.6 ? h.quiet + STEP : 0;
  h.rate = rate;
  h.sh = sh;
  h.lean = lean;
  h.wide = Math.max(h.wide, Math.abs(lean));
  h.top = Math.max(h.top, h.nh - h.tall);
}

/* Which way a cat comes down next: whatever has not been had for a while, and not what the last one did. */
let bag = [];
let fellLast = null;
function wayDown() {
  const next = () => bag.filter((way) => way !== fellLast);
  if (!next().length) bag = [...DOWNS];
  fellLast = next()[Math.floor(Math.random() * next().length)];
  bag.splice(bag.indexOf(fellLast), 1);
  return fellLast;
}

/* Let go: what the cat does in the air. It leaves with the speed of the hand and of its own swing, and its middle
   flies the way a thrown thing does. On the way it turns the short way to upright, or if there is time for it falls
   on its back and turns round. It faces the way it flies. Let go over a place on the furniture it is put down
   there instead, straight from the hand. */
function launch(h, edges, place) {
  const { fall } = h;
  const [rx, ry] = turned(h.lean, h.r);
  let [vx, vh] = [h.vx - h.rate * ry, h.vh - h.rate * rx];
  const fast = Math.hypot(vx, vh);
  if (fast < 120) [vx, vh] = [0, 0]; // put down, not thrown
  else if (fast > FLING) [vx, vh] = [(vx * FLING) / fast, (vh * FLING) / fast];
  const [cx, ch] = [clamp(h.nx + rx, edges[0], edges[1]), h.nh - ry];
  const { upright, landed } = drops(fall);
  let floor = Math.min(ch, fall.mid[upright][1] - fall.low[upright]); // its middle is this high when its paws touch
  const ceil = Math.max(ch, window.innerHeight - GROUND - ROUND);
  const most = Math.sqrt(2 * FALL * (ceil - ch)); // not out through the top of the strip
  vh = Math.min(vh, most);
  const lasts = (low) => (vh + Math.sqrt(vh * vh + 2 * FALL * Math.max(0, ch - low))) / FALL; // s in the air
  let long = lasts(floor);
  const off = h.m.mid[hands(h.m).long][0] * h.side;
  const soft = fall !== MOVES[`${h.coat}-fall`]; // in its film it gives way by itself, and stands elsewhere in the picture
  if (place) {
    const [x1, h1] = [place.thing.x + place.dx + off, (place.brim ?? place.up) + fall.mid[upright][1] - fall.low[upright]];
    return {
      fall, soft, slip: soft ? fall.mid[landed][0] * h.side - off : 0, place, cx, ch, x0: cx, h0: ch, x1, h1, vx: 0, vh: 0, floor: h1, t: 0, from: h.lean, phi: h.lean, off, side: h.side, twists: false,
      long: clamp(Math.hypot(x1 - cx, h1 - ch) / 900, ...DOWNY), left: -Infinity, right: Infinity, down: null, q: 0, qv: 0,
    };
  }
  const side = Math.abs(vx) > 160 ? Math.sign(vx) : h.side;
  const m = seen.has(h.flips) && MOVES[h.flips];
  const low = m && m.mid[m.phases.reach.at(-1)][1] - m.low[m.phases.reach.at(-1)];
  const enough = (ground) => lasts(ground) > (Math.abs(vx) > HURLED[0] ? HURLED[1] : HIGH);
  const baby = young(h.coat); // until its film is here it goes over as it is
  let way = (m && enough(low)) || (baby && !m && enough(floor)) ? wayDown() : 'plain';
  if (baby && m && way === 'whirl') way = 'flip'; // it is a ball of fluff, and not long enough for that
  if (way === 'spins' && vh > -LEAPT) vh = Math.min(Math.max(vh, LEAPT), most);
  let wait = way === 'whirl' && m && !vx && !vh ? HOVER : 0;
  const flip = m && way !== 'plain' ? somersault(m, lasts(low) + wait, side, off, way, wait, vh > LEAPT) : null;
  if (flip) [floor, long, wait] = [low, lasts(low) + flip.wait, flip.wait];
  else long = lasts(floor);
  const over = baby && !m && (way === 'spins' || way === 'whirl') ? 2 * Math.PI * clamp(Math.floor((0.85 * long) / (1.3 * OVERS[0])), 1, 2) : 0; // it is all legs: a little slower
  return {
    fall, soft, slip: flip ? flip.slip : soft ? fall.mid[landed][0] * side - off : 0,
    cx, ch, vx, vh, floor, ceil, t: 0, from: h.lean, phi: h.lean, flip, long, side,
    off, // its middle was this far right of where it stood: let straight down, it stands there again
    to: flip ? flip.tips : side * over,
    turns: flip ? TIPS[0] : over ? 0.85 * long : clamp(0.85 * long, 0.18, 0.6), // s: it is upright a little before it is down
    way, wait, over: Boolean(over),
    twists: long > HIGH || Math.abs(vx) > 160, // dropped straight from low down, it has no time to
    left: edges[0], right: edges[1], hit: 0, down: null, q: 0, qv: 0,
  };
}

/* How the film goes with a fall that takes so long: it paddles on its back for as long as there is time, and ends
   that with its fifth frame, from which it can turn. It has turned round as its paws touch. What it does on the
   ground goes as it was drawn. At the end it sits, and further back in the picture than it does in any other: so the
   picture is put as much further on, a little at a time while it falls (`slip`). */
function somersault(m, long, side, off, way, wait, up) {
  const { back, twist, reach, land } = m.phases;
  const steps = m.order.flatMap((frame, i) => Array(m.holds[i]).fill(frame));
  const lands = steps.slice(steps.indexOf(land[0]));
  const on = -m.mid[land.at(-1)][0];
  const f = { m, way, wait, back, lands, on, slip: on * side - off, sits: (lands.indexOf(land.at(-1)) + 3) * m.per, tips: side * TIPS[1], turns: 0 };
  const from = wait + TIPS[0];
  const ends = (round, share) => {
    const per = clamp((share * (long - from)) / round.length, BRISK[1], m.per);
    return Object.assign(f, { from, round, per, at: long - STEP - round.length * per }); // a step early: it is not down before its last frame was seen
  };
  if (way === 'spins') {
    // Rolled up it goes over and over; it unrolls while it finishes the last turn, and reaches for the ground.
    ends([...twist.slice(-5), ...reach], 0.35);
    const open = f.at + 5 * f.per;
    const ahead = up ? Math.random() < 0.3 : Math.random() < 0.6; // thrown up it mostly goes over backwards
    const tips = ahead ? side * TIPS[1] : -0.25 * side;
    const a0 = tips - (side * Math.PI) / 2; // rolled up it lies the way it was drawn a quarter of a turn on
    const to = ahead ? side : -side;
    const most = Math.min(OVERS[1], Math.floor((open - from) / OVERS[0] + (to * a0) / (2 * Math.PI)));
    if (most >= 1) {
      const turns = 1 + Math.floor(Math.random() * most);
      return Object.assign(f, { open, turns, tips, ball: twist.slice(-7, -5), a0, a1: to * 2 * Math.PI * turns });
    }
  } else if (way === 'whirl') {
    // From its back to its feet, and on from there to its back with the same frames upside down.
    const half = [back.at(-2), twist.at(-6), twist.at(-4), twist.at(-1)];
    ends([...half.slice(1), ...reach], 0.3);
    const open = f.at + 3 * f.per;
    const pairs = Math.round((f.at - from) / (2 * DRILL[0]));
    if (pairs >= 1) return Object.assign(f, { open, half, turns: pairs + 0.5, beat: (f.at - from) / (2 * pairs * half.length), nose: side * DRILL[1] });
  }
  if (way !== 'flip') return somersault(m, long - wait, side, off, 'flip', 0); // there is no time for that
  return ends([...twist, ...reach], BRISK[0]);
}

/* How far something is that goes at one speed, and in the last part, `end`, slows down to nothing. */
const slows = (u, end) => (u < 1 - end ? u : 1 - end / 2 - (1 - u) ** 2 / (2 * end)) / (1 - end / 2);

/* Which of its frames is due, in the air and then on the ground. In the air also how far it is turned, whether it is
   upside down and how much longer it is than it was drawn. */
function rolled({ flip, t, down }) {
  const { m, back, round, per, at, lands } = flip;
  if (down != null) return { frame: lands[Math.min(lands.length - 1, Math.floor(down / m.per))] };
  const { way, from, open } = flip;
  const u = way === 'flip' ? 1 : clamp((t - from) / (open - from), 0, 1);
  const rad = u === 1 ? 0 : way === 'spins' ? flip.a0 + (flip.a1 - flip.a0) * slows(u, OVERS[2]) : flip.nose * Math.min(1, 4 * u, 3 * (1 - u));
  if (t >= at) return { frame: round[Math.min(round.length - 1, Math.floor((t - at) / per))], rad };
  if (way === 'spins') return { frame: flip.ball[t - from < m.per ? 0 : 1], rad };
  if (way === 'whirl') {
    const k = Math.max(0, Math.floor((t - from) / flip.beat));
    return { frame: flip.half[k % flip.half.length], rad, under: Math.floor(k / flip.half.length) % 2 === 1, long: DRILL[2] };
  }
  const left = Math.ceil((at - t) / m.per); // frames, until it turns
  return { frame: back[(((back.length - 1 - left) % back.length) + back.length) % back.length], rad };
}

/* Which frame a cat in the air is in, and in the film also on the ground. */
function falling(a) {
  const u = a.t / Math.max(a.long, 0.01);
  if (a.soft) {
    const { loose, turning, upright, landed } = a.fall.phases;
    if (a.down != null) return landed[Math.min(landed.length - 1, Math.floor((a.down / SIT) * landed.length))];
    const share = (list, from, to) => list[Math.floor(clamp((u - from) / (to - from), 0, 0.999) * list.length)];
    if (a.flip || u < (a.twists ? 0.25 : 0.35)) {
      const [still, up, down, half = up, other = down] = loose; // its legs up on one side, up on the other, and on the way there
      return [still, half, up, half, still, other, down, other][Math.floor((a.t * 1000) / REEL) % 8];
    }
    return u < 0.6 ? share(turning, a.twists ? 0.25 : 0.35, 0.6) : share(upright, 0.6, 0.9);
  }
  if (a.flip) return DROP.loose; // it only tips over in this
  if (a.over) return a.t < 0.92 * a.turns ? DROP.loose : DROP.upright;
  if (a.twists) return u < 0.22 ? DROP.loose : u < 0.58 ? DROP.turning : DROP.upright;
  return u < 0.4 ? DROP.loose : DROP.upright;
}

/* One step of a cat in the air. */
function tumble(h) {
  const a = h.air;
  a.t += STEP;
  if (a.t < a.wait) return; // nothing under it, and it has not noticed yet
  const u = Math.min(1, (a.t - (a.wait || 0)) / a.turns);
  a.phi = a.from + (a.to - a.from) * (1 - (1 - u) ** (a.over ? 1.3 : 3)); // it snaps round and eases in
  if (a.ch > a.floor || a.vh > 0) {
    a.vh -= (a.pull || FALL) * STEP;
    a.vx *= 1 - AIR * STEP;
    a.ch += a.vh * STEP;
    if (a.ch > a.ceil) [a.ch, a.vh] = [a.ceil, Math.min(a.vh, 0)];
    if (a.ch <= a.floor) [a.ch, a.hit, a.vh] = [a.floor, -a.vh, 0];
  } else a.vx *= 1 - 6 * STEP; // down before it is upright: it slides
  a.cx += a.vx * STEP;
  if (a.cx < a.left || a.cx > a.right) [a.cx, a.vx] = [clamp(a.cx, a.left, a.right), -0.35 * a.vx];
  if (a.ch <= a.floor && u >= 1) {
    a.down = 0;
    if (!a.flip && !a.soft) a.qv = -clamp(a.hit / 60, 4, 12); // the harder it comes down, the flatter it goes. In the film that is drawn
  }
}

/* One step of a cat that is put down on a place: it goes there from the hand without falling, slower and slower, and
   sinks in. */
function alight(h) {
  const a = h.air;
  a.t += STEP;
  const e = 1 - (1 - Math.min(1, a.t / a.long)) ** 2;
  [a.cx, a.ch, a.phi] = [a.x0 + (a.x1 - a.x0) * e, a.h0 + (a.h1 - a.h0) * e, a.from * (1 - e)];
  if (e === 1) [a.down, a.qv] = [a.place.thing.glass ? SIT : 0, a.soft ? 0 : -8]; // into the bowl it goes on without a stop
}

/* One step of a cat that has just landed: it is pressed flat, comes up again, and slides to a stop. */
function settle(h) {
  const a = h.air;
  a.down += STEP;
  a.qv += (-THUD[0] * a.q - THUD[1] * a.qv) * STEP;
  a.q += a.qv * STEP;
  a.vx *= 1 - 9 * STEP;
  a.cx = clamp(a.cx + a.vx * STEP, a.left, a.right);
}

const ROAMS = new Set(['calico', 'cheese']); // these go about while they work, the others sit at something

/* Along the ground with nothing in its mouth. A cat walks at fifty points a second, or its paws would slide. So it runs
   where the way is long, and walks the last of it, or the first if it leaves. One that has no walk runs. */
const WALKED = 150; // points
const STROLL = 240; // a way up to this long it walks all of
const walks = (coat) => Boolean(TAKES[`${coat}-walk`]);
function* goes(cat, to, leaves, gait = `${cat.coat}-walk`) {
  const far = Math.abs(to - cat.x);
  if (far <= 3) {
    if (far) cat.put((cat.x = to));
    return;
  }
  if (!walks(cat.coat)) return yield dash(cat, to);
  const walk = (x) => stroll(gait, x);
  if (far <= STROLL || young(cat.coat)) return yield walk(to);
  const turn = leaves ? cat.x + Math.sign(to - cat.x) * WALKED : to - Math.sign(to - cat.x) * WALKED;
  const [first, then] = leaves ? [walk(turn), dash({ coat: cat.coat, x: turn }, to)] : [dash(cat, turn), walk(to)];
  yield { ...first, ahead: then.move };
  yield then;
}

/* Its trip ends now and at x, and it goes on with what it does next. */
function ends(cat, x, now) {
  cat.put((cat.x = x));
  cat.step = null;
  cat.next(now);
}

// They come in from the right edge and leave by it. With less movement they fade, and so do kittens a few steps from their seat.
function* leave(cat) {
  if (!calm && !young(cat.coat)) return yield* goes(cat, width() + EDGE, true);
  if (!calm) {
    cat.el.classList.add('moves');
    const by = cradle(cat) - cat.x;
    yield* goes(cat, Math.abs(by) <= 2 * TODDLED ? cat.x + by : within(cat.x + Math.sign(by) * TODDLED)); // from the bowl, say, it would be on its way for a minute
  }
  cat.body.classList.add('out');
  yield { ms: 450 };
}

/* Petted for one round, or for some if they are short, and then whatever its session is doing by then. */
const PETTED = 8000; // ms, about
function strokes(move) {
  const s = cycle(move);
  const round = s.seq.length * s.per;
  return { ...s, ms: (s.loop ? Math.max(1, Math.round(PETTED / round)) : 1) * round };
}
function* treated(cat, move) {
  let wooed = false;
  for (const s of cat.on?.thing.glass ? [purrs(cat)] : young(cat.coat) ? cuddled(cat) : [strokes(move)]) {
    if (!wooed) woo(cat, s.move, s.ms);
    wooed = true;
    yield s;
  }
  fonder([cat], false);
  cat.busy = null;
  cat.aside(0);
  if (cat.prop) cat.prop.remove();
  cat.prop = null;
  yield* flaunts(cat, 'pet');
  yield* does(cat);
}

/* What a cat after the toy is shown in: looking at it (look), running (chase), crouched to jump (stalk), with the toy
   in its paws on the ground (grab), and batting at it over its head (bat). A coat that has one of them drawn, as
   <coat>-chase and so on, is shown in that. Until then it makes do with the nearest of what it has, and where it has
   nothing, with the frame it lands in: a cat gathered on its paws. Its jump (leap) and the way it slides to a stop
   and turns back (skid) are drawn by where it is and how fast it goes, further down. */
const UNTIL = {
  tabby: { look: ['tabby-pet', [[1, 1]]], bat: ['tabby-play', [[2, 2], [3, 2], [4, 2], [3, 2], [5, 2], [6, 2], [7, 2], [8, 2]]], grab: ['tabby-play', [[6, 2], [7, 2]]] },
  calico: { look: ['calico-play', [[1, 1]]], bat: ['calico-play', [[2, 2], [3, 2], [4, 2], [5, 2], [6, 3], [7, 2]]], grab: ['calico-flop', [[5, 2], [6, 2], [7, 2], [6, 2]]] },
  cheese: { look: ['cheese-play', [[1, 1]]], chase: ['cheese-zoom', STRIDE], stalk: ['cheese-pounce', [[1, 2], [2, 1], [3, 1], [2, 1], [3, 1]]], bat: ['cheese-play', [[5, 2], [6, 2], [7, 2], [8, 2]]], grab: ['cheese-pounce', [[4, 3], [2, 1], [3, 1]]] },
  tuxedo: { look: ['tuxedo-play', [[2, 1]]], bat: ['tuxedo-play', [[3, 2], [4, 2], [5, 3], [6, 2], [7, 2]]], grab: ['tuxedo-play', [[7, 2], [8, 3]]] },
};
const BOUND = [[4, 1], [2, 2], [3, 1]]; // of the frames it falls in: gathered on its paws, stretched, and with its legs down again
const TILTS = [0, 0.55, 0.4, 0.15]; // rad: and how far its head is raised in each, so that with a hop it is one bound after another
const LANDED = [[4, 1]];
const ROLES = ['look', 'chase', 'stalk', 'grab', 'bat'];
const best = (move) => (!calm && TAKES[move] ? TAKES[move][0] : MOVES[move] ? move : null); // its film before the drawing

/* One of those for a coat: the move, its frames in the order they are shown, and how long each stays up. */
function acts(coat, role) {
  const shown = best(`${coat}-${role}`);
  if (shown) return reel(shown);
  const pet = role === 'look' && !calm && TAKES[`${coat}-pet`]?.[0]; // that begins with it looking up
  if (pet) return { ...reel(pet), seq: [reel(pet).seq[0]] };
  const [move, list] = UNTIL[coat][role] || [`${coat}-fall`, role === 'chase' ? BOUND : LANDED];
  return { per: TICK, ...play(move, list) };
}

/* Its run: the frames, how far it has gone in a round by the end of each, and how high it hops meanwhile. Legs go
   round with the way it has gone, not with the clock. A drawn gallop has its paws on the ground in some frames and
   not in others: a paw that is down stays where it is, so those frames get no more of the way than the paw moves
   back in them, and the ones in the air get the rest. A coat that has no run drawn bounds along in the frames it
   falls in. */
function gait(coat) {
  if (young(coat)) return toddle(coat);
  const run = acts(coat, 'chase');
  const made = run.move === `${coat}-fall`;
  const { phases } = MOVES[run.move];
  const soars = phases ? [...phases.air, ...phases.fold] : run.seq.length === 14 ? SOARS : [];
  const tread = TREADS[run.move] || TREAD;
  const air = (GALLOP - (run.seq.length - soars.length) * tread) / Math.max(1, soars.length);
  let far = 0;
  const marks = run.seq.map((frame) => (far += made ? 55 : soars.length ? (soars.includes(frame) ? air : tread) : GALLOP / run.seq.length));
  return { ...run, marks, stride: far, made, hop: made ? 24 : 0, air: phases ? phases.air : SOARS.slice(0, 3) };
}

/* The gallop along a way at one speed. At that speed every other frame of a film is enough. */
function sprint(coat) {
  if (young(coat)) return toddle(coat);
  const { move, seq: all, stride } = gait(coat);
  const seq = all.length > 16 ? all.filter((_, i) => i % 2 === 0) : all;
  return { move, seq, per: REEL, speed: (stride / seq.length / REEL) * 1000, loop: true };
}

/* The canter that was filmed, if there is one that can be shown now. `by`: with every frame a paw that is down goes
   back this many points, as measured in the film, and the cat goes on by as much, so it does not slide. */
const PACED = {
  'calico-trot-flow': 8.1, 'calico-trot-flow-2': 8.2, 'cheese-trot-flow': 12.5, 'cheese-trot-flow-2': 10,
  'tabby-trot-flow': 9.5, 'tabby-trot-flow-2': 9.5, 'tuxedo-trot-flow': 12.2, 'tuxedo-trot-flow-2': 8.2,
};
/* Where it looks most like the gallop: there the one can go over into the other. [frame of the canter, of the gallop] */
const JOINTS = {
  'calico-trot-flow': [[4, 5], [9, 14], [15, 0], [22, 5], [27, 13], [36, 0]], 'calico-trot-flow-2': [[1, 13], [8, 0], [14, 5], [19, 13], [27, 0], [35, 5]],
  'cheese-trot-flow': [[0, 16], [5, 21], [12, 6], [17, 19], [22, 5], [27, 19], [32, 5]], 'cheese-trot-flow-2': [[1, 6], [7, 19], [18, 6], [24, 19]],
  'tabby-trot-flow': [[4, 7], [13, 21], [25, 7], [33, 21]], 'tabby-trot-flow-2': [[2, 21], [11, 7], [20, 21], [32, 7]],
  'tuxedo-trot-flow': [[0, 3], [8, 0], [14, 3], [22, 0], [27, 3], [34, 0]], 'tuxedo-trot-flow-2': [[2, 0], [12, 3], [22, 0], [30, 3]],
};
const FARTHER = 900; // points: a way longer than this it gallops
function canter(coat) {
  if (young(coat)) return toddle(coat);
  const film = take(`${coat}-trot`);
  return film ? { ...reel(film), loop: true, by: MOVES[film].by || PACED[film] || 9 } : null;
}

/* The canter for a cat after a toy: how far it has gone by the end of each frame, as in the gallop. */
function amble(coat) {
  const film = TAKES[`${coat}-trot`]?.find((name) => JOINTS[name]);
  if (calm || !film) return null;
  const { phases } = MOVES[gait(coat).move]; // the gallop as it was drawn first is only joined where it begins
  const { seq } = reel(film);
  const by = MOVES[film].by || PACED[film];
  return { move: film, seq, by, marks: seq.map((_, i) => (i + 1) * by), stride: seq.length * by, joints: phases ? JOINTS[film] : JOINTS[film].filter(([, fast]) => !fast || fast > 18).map(([slow]) => [slow, 0]) };
}

/* The run it is in: at a walk the canter, in a hurry the gallop. It goes over from the one to the other in a frame in
   which the two look alike, or at once if it was not running. Returns that run and which of its frames is due. */
function running(cat, b) {
  const want = b.amble && Math.abs(b.vx) < (b.going === b.amble ? b.hurry[1] : b.hurry[0]) ? b.amble : b.gait;
  const due = (g) => {
    const gone = b.ran % g.stride;
    return g.marks.findIndex((mark) => gone < mark);
  };
  const start = (frame) => {
    b.going = want;
    b.ran = frame ? want.marks[frame - 1] : 0;
  };
  if (!b.going || (want !== b.going && cat.move !== b.going.move)) start(0);
  let i = due(b.going);
  if (want !== b.going) {
    const own = want === b.amble ? 1 : 0; // which of a pair is the frame of the run it is in
    const n = b.going.seq.length;
    const joint = b.amble.joints.find((pair) => (pair[own] - b.strode + n) % n <= (i - b.strode + n) % n && pair[own] !== b.strode); // gone by since the last time
    if (joint) {
      start(joint[1 - own]);
      i = due(b.going);
    }
  }
  b.strode = i;
  return [b.going, i];
}

/* Every picture a coat may be shown in after a toy. */
const kit = (coat) => (young(coat) ? [...toys(coat), acts(coat, 'look').move] : [...ROLES.map((role) => acts(coat, role).move), ...['skid', 'leap'].map((part) => best(`${coat}-${part}`)), amble(coat)?.move].filter(Boolean));

/* A cat that goes after the toy: where it is and how fast it goes, which way it faces, what it is at and for how
   long, what it has in mind, and what it is shown in. */
function body(cat, wait) {
  const { coat } = cat;
  const fall = MOVES[`${coat}-fall`];
  const jump = best(`${coat}-leap`);
  const leap = jump && MOVES[jump].phases ? { move: jump, ...MOVES[jump] } : null;
  const skid = best(`${coat}-skid`);
  const crouched = leap && !best(`${coat}-stalk`); // no stalking drawn yet, but its jump is: that begins crouched
  return {
    x: cat.x, vx: 0, face: cat.flip ? -1 : 1, mode: 'look', t: 0, wait, rest: 0, far: 0, ran: 0, from: 0, round: null, quick: false, low: false, air: null, push: 0, still: 0, steps: 0, way: 1,
    lane: 0, fooled: false, amble: amble(coat), hurry: HURRY, going: null, strode: 0, slow: false, home: false, again: false, done: false, ways: playful(cat),
    fall, falls: `${coat}-fall`, leap, skid,
    fore: young(coat) ? TINY : leap ? REACH : FORE, least: young(coat) ? HOPS : LEAST, flops: young(coat) ? flops(coat) : null,
    // Its middle is this high when its paws touch: as it leaves the ground, and as it comes down.
    floor: leap ? leap.mid[leap.phases.spring.at(-1)][1] : fall.mid[DROP.upright][1] - fall.low[DROP.upright],
    gait: gait(coat),
    look: acts(coat, 'look'), grab: acts(coat, 'grab'), bat: acts(coat, 'bat'),
    stalk: crouched ? { move: leap.move, seq: [0, 0, 1, 1].map((i) => leap.phases.spring[i]), per: 70 } : acts(coat, 'stalk'),
    ...(young(coat) && thrilled(cat)),
  };
}

const turn = (b, mode, wait = 0) => void ([b.mode, b.t, b.wait] = [mode, 0, wait]);

/* It goes on as fast as it goes. Nobody goes off the strip after a toy; on the way back to a seat that is by the
   edge, `free`, it may. */
function fare(b, free) {
  b.x += b.vx * STEP;
  b.ran += Math.abs(b.vx) * STEP;
  if (!free && b.x !== within(b.x)) [b.x, b.vx] = [within(b.x), 0];
}

/* It stops. */
function halt(b, by = BRAKE) {
  b.vx -= Math.sign(b.vx) * Math.min(Math.abs(b.vx), by * STEP);
  fare(b);
}

/* It runs to a spot, no faster than `top`, and so that it can still stop there. One that stands goes only when the
   spot is further off than `idle`: it does not step after every swing of the toy. */
function head(b, to, top, free, idle = 36) {
  const gap = to - b.x;
  const want = Math.abs(gap) < (Math.abs(b.vx) < 30 ? idle : 12) && !free ? 0 : Math.sign(gap) * Math.min(top, Math.sqrt(1.8 * BRAKE * Math.abs(gap)));
  const gain = (want * b.vx >= 0 && Math.abs(want) > Math.abs(b.vx) ? DASH : BRAKE) * STEP;
  b.vx += clamp(want - b.vx, -gain, gain);
  fare(b, free);
  return want;
}

/* What a jump takes to bring its paws to a toy in the air: how fast up, how long until it is there, and how fast
   sideways. The toy swings, so it jumps at where the toy will be by then. Its middle has to come `r.bh - fore[1]`
   high for that. At one that hangs low it does not make a little hop: it jumps over it and comes down on it. */
function vault(b, r) {
  const want = clamp(r.bh - b.fore[1], b.floor, b.ways.most);
  const top = Math.max(want, b.floor + b.least);
  const vh = Math.sqrt(2 * HOP * (top - b.floor));
  const T = vh / HOP + Math.sqrt((2 * (top - want)) / HOP);
  const at = r.bx + clamp(r.sx * T, -90, 90);
  const side = Math.sign(at - b.x) || b.face;
  return { vh, T, side, at, need: (at - side * b.fore[0] - b.x) / T };
}

/* And to come down on one that is on the ground: low and long, the further the higher. */
function swoop(b, r) {
  const far = Math.abs(r.bx - b.x);
  const vh = Math.sqrt(2 * HOP * clamp(14 + far * 0.12, 20, 54));
  const T = (2 * vh) / HOP; // up and down again
  const side = Math.sign(r.bx - b.x) || b.face;
  return { vh, T, side, at: r.bx, need: (r.bx - side * GRASP - b.x) / T };
}

/* Its jump is drawn with its paws where they are while it is on the ground, so its middle goes ahead of where it
   stood: from the first of these frames that is shown, `first`, up to the one `i`, by this much. */
function shift(b, part, first, i) {
  if (!b.leap) return 0;
  const { mid, phases } = b.leap;
  return (mid[phases[part].at(i)][0] - mid[phases[part][first]][0]) * b.face;
}

const dips = (b) => (b.leap ? Math.round(b.leap.phases.land.length / 4) : 0); // out of a low jump it lands with this many of the frames left out

/* It leaves the ground. From here on it flies the way a thrown cat does, only pulled down harder: a jump is quick.
   Out of a run it keeps most of the speed it had. A toy that has got away from where it was is not jumped at. */
function spring(cat, b, r) {
  const up = r.bh > ALOFT;
  const plan = up ? vault(b, r) : swoop(b, r);
  const most = b.quick ? b.ways.fleet * FLEET * 1.2 : up ? 640 : 820;
  if (Math.abs(plan.need) > most * 1.3) return b.quick || b.t > b.wait + 1 ? turn(b, 'run') : undefined; // set to jump, it waits a while for the toy to come by
  const vx = b.quick ? clamp(plan.need, b.vx - 320, b.vx + 320) : clamp(plan.need, -most, most);
  b.face = Math.abs(vx) > 80 ? Math.sign(vx) : plan.side;
  b.air = {
    pull: HOP, low: !up, cx: b.x + shift(b, 'spring', b.quick ? 2 : 0, b.low ? 2 : -1), ch: b.floor, vx, vh: plan.vh, v0: plan.vh, floor: b.floor,
    ceil: window.innerHeight - GROUND - ROUND, left: within(-Infinity), right: within(Infinity),
    t: 0, turns: 0, from: 0, to: 0, phi: 0, tip: 0, hit: 0, down: null, q: 0, qv: 0,
  };
  r.did[up ? 'jump' : 'pounce']++;
  turn(b, 'air');
}

/* A toy in the air, and a cat that is free to go for it. Standing under one that hangs low and still, it may lie
   down and bat at it. Else it jumps when a jump would bring it there: out of a run, with the speed it has, or from
   where it stands, after it has crouched a while. One that is out of its reach it mostly only looks up at, and
   now and then jumps at all the same, as high as it can. True when it has made up its mind. */
function jumps(b, r, far) {
  const { ways } = b;
  const want = r.bh - b.fore[1]; // how high its middle has to come
  const can = want <= ways.most + CATCH / 2;
  const slow = Math.abs(b.vx) < 250;
  const plan = vault(b, r);
  const soon = (plan.at - plan.side * b.fore[0] - (b.x + b.vx * 0.08)) / plan.T; // how fast it would have to go, set to jump
  const fits = slow || ways.sets ? far < plan.T * 560 + 20 : soon * b.vx > 0 && Math.abs(soon - b.vx) < 300;
  if (!fits) return false;
  if (Math.random() >= (can ? ways.keen : ways.dares)) { // not this time
    b.rest = rand(0.35, 0.8);
    if (!can && slow) turn(b, 'sit', b.rest);
    return !can && slow;
  }
  if (slow && far < 46 && r.bh < 150 && r.speed < 200 && Math.random() < 0.3) {
    r.did.bat++;
    turn(b, 'bat');
    return true;
  }
  [b.quick, b.low] = [!slow && !ways.sets, false];
  turn(b, 'crouch', b.quick ? 0.08 : rand(...ways.crouch));
  return true;
}

/* A toy on the ground: from a little way off it is pounced on. True when the cat has set itself to. */
function pounces(b, r, far) {
  const { ways } = b;
  const slow = Math.abs(b.vx) < 250;
  if (far < 64 || far > (ways.ground ? 340 : 250)) return false; // near enough to put a paw on, or too far
  [b.quick, b.low] = [!slow && !ways.sets, true];
  turn(b, 'crouch', b.quick ? 0.08 : rand(...ways.crouch) * (ways.ground ? 0.3 : 1));
  return true;
}

/* A cat that is done with the toy, or the toy with it: it looks a moment longer, then goes back to its seat, and
   is done when it is there. One that went because the toy was too far off comes again when it is near. */
function wend(cat, b, r) {
  if (r && b.again && r.gone == null && Math.abs(r.bx - b.x) < NOTICE) {
    [b.home, b.again, b.far] = [false, false, 0];
    return turn(b, 'look', rand(...b.ways.looks) / 2);
  }
  if (b.mode !== 'home') {
    halt(b);
    if (b.t >= b.wait && Math.abs(b.vx) < 1) {
      if (young(cat.coat)) return void (b.done = true); // it toddles back by itself
      turn(b, 'home');
      b.slow = b.amble && Math.abs(cat.home - b.x) < FARTHER;
    }
    return;
  }
  const seat = cat.home + (cat.prop ? BESIDE[cat.coat].sits : 0);
  if (Math.abs(seat - b.x) < 3 && Math.abs(b.vx) < 150) return void ([b.x, b.done] = [seat, true]);
  head(b, seat, b.slow ? (b.amble.by / REEL) * 1000 : AMBLE, true);
  if (Math.abs(b.vx) > 40) b.face = Math.sign(b.vx);
}

/* One step of a cat after the toy. On the ground it is at one thing at a time: looking at the toy before it comes
   (look), running to it (run), sliding to a stop because the toy went the other way (skid), crouched to jump
   (crouch), batting at it over its head (bat), lying on the toy it has caught (grab), or only watching (sit). */
function act(cat, r) {
  const b = cat.sport;
  b.t += STEP;
  b.rest -= STEP;
  const a = b.air;
  if (a) {
    if (a.down == null) {
      tumble(b);
      if (r && a.ch > r.did.top) r.did.top = Math.round(a.ch);
    } else {
      settle(b);
      const mine = r && r.held === cat;
      if (a.down >= (mine ? 0.14 : b.leap ? DOWN : 0.16)) {
        [b.x, b.vx, b.air] = [within(a.cx + shift(b, 'land', a.low ? dips(b) : 0, -1)), a.vx, null];
        b.rest = rand(...b.ways.rests);
        if (b.fooled && !mine) duped(b);
        else turn(b, mine ? 'grab' : 'run');
        b.fooled = false;
      }
    }
    return;
  }
  if (!r || b.home) return wend(cat, b, r);
  const off = r.bx - b.x;
  const side = Math.sign(off) || b.face;
  const far = Math.abs(off);
  const mine = r.held === cat;
  const up = r.bh > ALOFT;
  if (cat !== r.cat && !mine) {
    b.far = far > BORED[0] ? b.far + STEP : 0;
    if (b.far > BORED[1]) return void ([b.home, b.again, b.mode, b.t, b.wait] = [true, true, 'sit', 0, 0]);
  }
  switch (b.mode) {
    case 'look':
      halt(b);
      if (!b.ways.aloof || b.wait - b.t < 0.35) b.face = side; // it looks the other way until it comes
      if (b.t >= b.wait && [b.amble, b.gait].every((g) => !g || ready(g.move))) turn(b, r.idle ? 'sit' : 'run'); // or it would slide there as it sits
      break;
    case 'sit':
      halt(b);
      if (r.gone == null) b.face = side;
      else if (Math.floor(b.t / 0.7) !== Math.floor((b.t - STEP) / 0.7)) b.face = -b.face; // the toy is gone: this way, then that
      if (!r.idle && b.t >= b.wait) turn(b, 'run');
      break;
    case 'grab':
      halt(b);
      if (!mine && (b.t >= b.wait || far > (r.kind === 'spray' ? 400 : 90))) {
        b.rest = rand(0.3, 0.6);
        turn(b, 'run');
      }
      break;
    case 'bat':
      halt(b);
      if (mine) turn(b, 'grab');
      else if (r.idle || r.held || far > 70 || r.bh > 170 || (!up && b.t > 0.3) || b.t > 2.4) {
        b.rest = rand(0.2, 0.5);
        turn(b, 'run');
      }
      break;
    case 'skid':
      if (b.round == null) {
        b.vx -= Math.sign(b.vx) * Math.min(Math.abs(b.vx), SLIDE * STEP);
        fare(b);
        if (off * b.vx > 0 && far > 60) turn(b, 'run'); // the toy is before it again
        else if (Math.abs(b.vx) < 30) {
          if (b.skid && !r.idle) [b.vx, b.round] = [0, 0];
          else {
            [b.face, b.vx] = [side, r.idle ? 0 : side * 160]; // it pushes off the other way
            turn(b, 'run');
          }
        }
        break;
      }
      b.round += STEP; // it turns where it is, and then pushes off
      if (b.round < ABOUT[0]) break;
      b.vx -= b.face * DASH * STEP;
      fare(b);
      if (b.round >= ABOUT[0] + ABOUT[1]) {
        b.face = -b.face;
        [b.going, b.ran, b.strode] = [b.gait, b.gait.marks[b.gait.air[0] - 1], b.gait.air[0]]; // stretched out in the air, as it was drawn last
        turn(b, 'run');
      }
      break;
    case 'flop': // a kitten fell over, or looks under its paws
      halt(b, b.slips);
      if (b.t >= b.wait) turn(b, r.idle ? 'sit' : 'run');
      break;
    case 'crouch':
      if (b.quick) {
        b.vx *= 1 - 2 * STEP;
        fare(b);
      } else {
        halt(b);
        b.face = side;
      }
      if (r.idle || r.held) {
        b.rest = rand(0.1, 0.4);
        turn(b, 'run');
      } else if (b.t >= b.wait) spring(cat, b, r);
      break;
    default: { // run
      if (young(cat.coat)) return after(cat, r, far, side, up);
      if (r.idle) {
        halt(b);
        if (Math.abs(b.vx) < 1) turn(b, 'sit');
        break;
      }
      const ready = b.rest <= 0 && !r.held && r.free <= 0;
      if (ready && (up ? jumps(b, r, far) : pounces(b, r, far))) break;
      // About to go for the toy it runs at the toy, where that will be in a moment; else to its own place beside it.
      const to = within(r.bx + (r.held ? 0 : clamp(r.sx * AHEAD, -160, 160)) + (ready ? b.lane * 0.3 : b.lane));
      const before = b.vx;
      const want = head(b, to, b.ways.fleet * FLEET, false, ready ? 36 : 80);
      if (want * before < 0 && Math.abs(before) > 380) {
        r.did.skid++;
        [b.vx, b.face, b.from, b.round] = [before, Math.sign(before), Math.abs(before), null];
        turn(b, 'skid');
        break;
      }
      if (Math.abs(b.vx) > 40) b.face = Math.sign(b.vx);
      else if (far > 16) b.face = side;
    }
  }
  if (b.mode === 'run' && young(cat.coat)) bides(cat, r, far);
}

/* Whether it only sits or stands there after the toy. */
const idles = ({ sport: b }) => !b.air && !b.home && /^(look|sit|run)$/.test(b.mode) && Math.abs(b.vx) < 1;

/* Such a one does not slide when somebody comes too near: it gets up, goes a few steps out of the way, no faster than its
   paws go, and sits down again. If that is a little too near only, it stays, and so does one that turns round or has only
   just come to a stop. */
const ASIDE = { up: 60, down: 12, least: 0.25, still: 0.1 }; // points a second: pushed harder than that it gets up, and less than that it sits down again; s: so long it goes at least, and so long it was still before
function makesWay(cat) {
  const { coat, sport: b } = cat;
  const [hard, way] = [Math.abs(b.push) / STEP, Math.sign(b.push)];
  b.still = idles(cat) ? b.still + STEP : 0;
  if (b.still < ASIDE.still) return void (b.steps = 0);
  if (!b.amble) return void (b.x = within(b.x + way * hard * STEP));
  if (b.steps > ASIDE.least && hard <= ASIDE.down) b.steps = 0;
  if (b.steps > ASIDE.least ? way !== b.way : !b.steps && hard > ASIDE.up) [b.steps, b.way] = [STEP, way];
  if (!b.steps) return;
  const most = young(coat) ? PATTER : (b.amble.by / REEL) * 1000;
  const x = within(b.x + b.way * clamp(hard, most / 2, most) * STEP);
  if (x === b.x) return void ([b.steps, b.push] = [0, 0]); // it is at the end of the strip
  b.ran += Math.abs(x - b.x);
  [b.x, b.face, b.steps] = [x, b.way, b.steps + STEP];
}

/* Whether it is where it wants to be as long as the toy does not move: nobody makes it get up either. */
const atEase = ({ sport: b }) => b.mode === 'sit' && !b.home && !b.air && b.vx === 0 && !b.steps && Math.abs(b.push) <= ASIDE.up * STEP;

/* Cats on the ground after the same toy do not stand in one heap: two that are too near each other are moved apart,
   a little at a time. One in the air is in nobody's way, and one that lies on the toy or under it stays. */
function shove() {
  const down = [...pack].filter(({ sport: b }) => !b.home && (!b.air || b.air.down != null));
  const at = (b) => (b.air ? b.air.cx : b.x);
  for (const cat of pack) cat.sport.push = 0;
  const by = (cat, d) => {
    const b = cat.sport;
    if (b.mode === 'grab' || b.mode === 'bat') return;
    if (b.air) b.air.cx = within(b.air.cx + d);
    else if (idles(cat)) b.push += d;
    else b.x = within(b.x + d);
  };
  for (let i = 0; i < down.length; i++) {
    for (let j = i + 1; j < down.length; j++) {
      const [p, q] = [down[i].sport, down[j].sport];
      const gap = at(q) - at(p);
      const less = elbowroom(down[i], down[j]) - Math.abs(gap);
      if (less <= 0) continue;
      const d = (gap < 0 ? -1 : 1) * less * 6 * STEP;
      by(down[i], -d);
      by(down[j], d);
    }
  }
  for (const cat of pack) makesWay(cat);
}

/* Where a cat's paws are: before it and up or down the way it flies; on the ground, before it; batting, over
   it. Sideways, and over the ground. */
function paws(cat) {
  if (young(cat.coat)) return grasps(cat);
  const b = cat.sport;
  const a = b.air;
  if (a && a.down == null) {
    if (b.leap && !a.low) {
      const [dx, dh] = rod && rod.held === cat ? HUGS : REACH;
      return [a.cx + b.face * dx, a.ch + dh];
    }
    const steep = Math.atan2(a.vh, Math.abs(a.vx) + 240);
    return [a.cx + b.face * FORE[0] * Math.cos(steep), a.ch + FORE[0] * Math.sin(steep) + FORE[1]];
  }
  const x = a ? a.cx : b.x;
  return b.mode === 'bat' ? [x + b.face * 8, 104] : b.mode === 'grab' ? [x + b.face * 16, 22] : [x + b.face * GRASP, 10];
}

/* Whether a cat is at something it could get the toy by: in the air, just come down, batting, or stepping up to
   one that lies on the ground. */
function reaches(b, r) {
  if (b.home) return false;
  if (b.air) return b.air.down == null ? b.air.t > 0.05 : b.air.down < 0.08;
  return b.mode === 'bat' || (b.mode === 'run' && r.bh <= ALOFT && Math.abs(b.vx) < 320 && b.rest <= 0);
}

/* The toy gets away: pulled back by a string that was drawn out, or else it jumps out of the paws. For a moment
   nobody can catch it, and then everybody is after it again, each a little later than the last. */
function loose(r) {
  const cat = r.held;
  const out = Math.hypot(r.nx - r.bx, r.nh - r.bh);
  const pull = Math.min(700, 300 + 3 * (out - LINE));
  const [vx, vh] = out > LINE ? [((r.nx - r.bx) / out) * pull, ((r.nh - r.bh) / out) * pull] : [rand(-320, 320), rand(420, 680)];
  [r.obx, r.obh] = [r.bx - vx * STEP, r.bh - vh * STEP];
  [r.held, r.free] = [null, SPRUNG];
  for (const each of pack) each.sport.rest = each === cat ? rand(0.3, 0.6) : Math.max(each.sport.rest, rand(0.05, 0.35));
}

/* One step of the toy and the paws. A paw that comes near enough has it: from then on the toy goes where the paws
   go, and the string is drawn out between them and the pointer. It is held for a while. Pulled hard, or the string
   drawn out too far, it comes free at once. */
function grasp(r) {
  r.free -= STEP;
  if (r.held) {
    const [x, h] = paws(r.held);
    r.bx += (x - r.bx) * 0.2; // drawn in, not there at once
    r.bh += (Math.max(LIES, h) - r.bh) * 0.2;
    [r.obx, r.obh] = [r.bx, r.bh];
    const out = Math.hypot(r.nx - r.bx, r.nh - r.bh);
    r.left -= STEP;
    const pull = ((r.nx - r.bx) * r.ux + (r.nh - r.bh) * r.uh) / Math.max(out, 1); // how fast its top goes away
    if (r.left <= 0 || r.gone != null || out > LINE * TAUT || (out > LINE && pull > YANK)) loose(r);
    return;
  }
  if (r.free > 0 || r.gone != null || r.inhand) return;
  for (const cat of pack) {
    const b = cat.sport;
    if (!reaches(b, r)) continue;
    const [x, h] = paws(cat);
    const off = b.mode === 'run' ? (r.bx - b.x) * b.face - clamp((r.bx - b.x) * b.face, 0, GRASP) : x - r.bx; // one that steps up to it has it anywhere under its front
    if (Math.hypot(off, h - r.bh) > CATCH) continue;
    if (r.kind === 'laser' || r.kind === 'spray') { // there is nothing there: it lies down on the dot and has not got it
      r.did.miss++;
      r.free = SPRUNG;
      if (b.air) b.fooled = b.air.low;
      else duped(b);
      return;
    }
    if (r.kind === 'ball' && !swat(cat, r)) return;
    [r.held, r.left] = [cat, rand(...KEPT)];
    r.did.catch++;
    if (!b.air) turn(b, 'grab');
    return;
  }
}

/* Whether the first picture it is in when it comes along is here. If not, all of them are asked for, and with the next frame
   so is it: it would leave its seat in the old one, with its laptop or the bowl still in that. */
function limber(cat) {
  if (ready(cat.on ? best(`${cat.coat}-leap`) : acts(cat.coat, 'look').move)) return true;
  for (const name of kit(cat.coat)) warm(name);
  return false;
}

/* The cats near the toy that are not after it yet see it and join in: each looks first, and comes a little later.
   A toy that goes by fast is seen from further off. A cat at work comes too. One that is in hand, in the air,
   being petted, on its way in or out, or off the strip does not. */
function enlist(r, now) {
  if (r.kind === 'spray') return beckon(r, now);
  if (r.gone != null) return;
  const reach = Math.hypot(r.ux, r.uh) > WHIZ[0] ? WHIZ[1] : NOTICE; // as fast as the hand goes: a toy that has jumped out of somebody's paws is not seen from further off
  const most = r.kind === 'ball' ? AFTER : PACK;
  const mates = new Set(kin(r.cat));
  const near = [...cats.values()].sort((a, b) => mates.has(b) - mates.has(a) || Math.abs(a.x - r.bx) - Math.abs(b.x - r.bx)); // its kin first, and then the nearest
  for (const cat of near) {
    if (pack.size >= most) return;
    if (cat.sport || !cat.state || cat.state === 'gone' || cat.held || cat.hung || cat.arc || cat.busy || pressed?.cat === cat || cat.body.classList.contains('out')) continue; // one that jumps joins in when it has landed
    const x = cat.where(now);
    if (Math.abs(x - r.bx) > (young(cat.coat) && cat.up ? strides(cat.coat) : reach) || x !== within(x)) continue; // for one far off a kitten does not come down
    if (!limber(cat)) continue;
    r.did.join++;
    cat.join(now, rand(...playful(cat).looks));
  }
}

/* Draws a cat after the toy. In the air its middle is where it flies. A coat that has its jump drawn, with the
   frames for each part of it (rising, at the top, coming down), is shown in those, leaning the way it goes; one that
   has not, in the frames it falls in, turned to point the way it goes. A long low pounce is the part of the run in
   which it is stretched out in the air. Just down, it is pressed flat and comes up. On the ground its legs go round
   with the way it has gone. */
function limn(cat, r) {
  const b = cat.sport;
  const a = b.air;
  const { grip, shade } = cat;
  cat.flip = b.face < 0;
  cat.face(); // it may still be in the picture it had before
  cat.x = a ? a.cx : b.x;
  cat.put(cat.x);
  if (cat.tagged === 'wait') cat.lift(a && a.down == null ? Math.round(a.ch + 72) : 112);
  if (a && a.down == null) {
    const up = a.ch - a.floor;
    const down = a.vh < 0 && up < 40; // nearly down: its legs come under it
    const u = a.vh / a.v0; // 1 as it leaves the ground, 0 at the top, and under 0 coming down
    shade.style.opacity = (1 - Math.min(up, 120) / 200).toFixed(2);
    if (b.leap && !(a.low && !b.gait.made && b.gait.air.length)) { // a kitten has no gallop to be stretched out in
      const { mid, phases } = b.leap;
      const part = (r && r.held === cat) || Math.abs(u) < 0.3 ? phases.top : u > 0 ? phases.rise : phases.fall;
      const through = part === phases.top ? (0.3 - u) / 0.6 : u > 0 ? (1 - u) / 0.7 : (-u - 0.3) / 0.7;
      const frame = part[clamp(Math.floor(through * part.length), 0, part.length - 1)];
      a.tip += ((down ? 0 : (b.face * LEANS * Math.abs(a.vx)) / FLEET) - a.tip) * 0.25;
      cat.show(b.leap.move, frame);
      const [mx, my] = [mid[frame][0] * b.face, mid[frame][1]];
      grip.style.transformOrigin = `${mx}px ${-my}px`;
      grip.style.transform = `translate(${-mx}px,${(my - a.ch).toFixed(1)}px) rotate(${a.tip.toFixed(3)}rad)`;
    } else if (!b.gait.made) {
      const { air } = b.gait;
      const frame = air[clamp(Math.floor(((1 - u) / 2) * air.length), 0, air.length - 1)];
      cat.show(b.gait.move, frame);
      a.tip = -b.face * 0.5 * Math.atan2(a.vh, Math.abs(a.vx) + 240);
      grip.style.transformOrigin = '0 -40px';
      grip.style.transform = `translateY(${((MOVES[b.gait.move].low?.[frame] || 0) - up).toFixed(1)}px) rotate(${a.tip.toFixed(3)}rad)`; // in some it was drawn over the ground already
    } else {
      const frame = down ? DROP.upright : DROP.turning;
      const steep = clamp(Math.atan2(a.vh, Math.abs(a.vx) + 240), -0.6, 1.2);
      a.tip += ((down ? 0 : -b.face * (steep + DIVE)) - a.tip) * 0.3;
      cat.show(b.falls, frame);
      const [mx, my] = [b.fall.mid[frame][0] * b.face, b.fall.mid[frame][1]];
      grip.style.transformOrigin = `${mx}px ${-my}px`;
      grip.style.transform = `translate(${-mx}px,${(my - a.ch).toFixed(1)}px) rotate(${a.tip.toFixed(3)}rad)`;
    }
    return;
  }
  const at = (s) => s.seq[Math.floor((b.t * 1000) / s.per) % s.seq.length];
  const leap = (part, first, u, end) => { // one of its frames on the ground, `u` of the way through them, with its paws where they are
    const list = b.leap.phases[part].slice(first, end);
    [move, frame] = [b.leap.move, list[clamp(Math.floor(u * list.length), 0, list.length - 1)]];
    dx = -b.leap.mid[list[0]][0] * b.face;
  };
  let [move, frame] = [b.look.move, b.look.seq[0]];
  let [tall, up, lean, dx] = [1, 0, 0, 0];
  if (a) {
    if (b.leap) leap('land', a.low ? dips(b) : 0, a.down / DOWN);
    else [move, frame] = [b.falls, DROP.landed];
    tall = 1 + a.q * (b.leap ? 0.4 : 1); // drawn, it is pressed flat already
  } else if (b.mode === 'skid') {
    if (b.skid) {
      const u = b.round == null ? 1 - Math.abs(b.vx) / b.from : b.round < ABOUT[0] ? b.round / ABOUT[0] : (b.round - ABOUT[0]) / ABOUT[1];
      const [first, n] = b.round == null ? [0, 5] : b.round < ABOUT[0] ? [5, 3] : [8, 4]; // sliding, turning round, pushing off: it is drawn the other way round by then
      [move, frame] = [b.skid, first + clamp(Math.floor(u * n), 0, n - 1)];
    } else [move, frame, lean] = [b.falls, DROP.landed, -b.face * 0.16]; // nothing drawn for it: gathered on its paws and leaning back
  } else if (b.mode === 'crouch') {
    const set = b.quick ? b.wait : 0.18; // s it takes to push off
    const last = b.wait - b.t; // s until it jumps
    if (b.leap && last < set) leap('spring', b.quick ? 2 : 0, 1 - last / set, b.low ? 3 : undefined); // for a low one it does not stand up
    else if (b.stalk.move.startsWith(`${cat.coat}-stalk`)) {
      // Drawn, it wiggles, and is at its flattest just before it pushes off: the frames are counted back from there.
      const flat = b.stalk.seq.lastIndexOf(b.stalk.flat) + 1;
      const n = b.stalk.seq.length;
      [move, frame] = [b.stalk.move, b.stalk.seq[(((flat - 1 - Math.floor((Math.max(0, last - set) * 1000) / b.stalk.per)) % n) + n) % n]];
    } else {
      [move, frame] = [b.stalk.move, at(b.stalk)];
      if (b.leap) dx = -b.leap.mid[frame][0] * b.face + 1.2 * Math.sin(b.t * 38); // it wiggles
      else tall = 0.9 + 0.04 * Math.sin(b.t * 20);
    }
  } else if (b.mode === 'grab' || b.mode === 'bat') [move, frame] = [b[b.mode].move, at(b[b.mode])];
  else if (b.mode === 'flop') [move, frame] = [b.flop.move, b.flop.seq[Math.min(b.flop.seq.length - 1, Math.floor((b.t * 1000) / b.flop.per))]];
  else if (b.steps || Math.abs(b.vx) > (young(cat.coat) ? 8 : b.mode === 'home' && b.slow ? 20 : 60)) {
    const [g, i] = running(cat, b);
    [move, frame] = [g.move, g.seq[i]];
    if (g.made) [up, lean] = [g.hop * Math.sin(Math.PI * Math.max(0, ((b.ran % g.stride) - g.marks[0]) / (g.stride - g.marks[0]))), -b.face * TILTS[i]];
  } else if (b.mode === 'run' && r && r.bh <= ALOFT) { // set for a toy on the ground
    [move, frame] = [b.stalk.move, b.stalk.seq[0]];
    if (move === b.leap?.move) dx = -b.leap.mid[frame][0] * b.face;
  }
  cat.show(move, frame);
  grip.style.transformOrigin = '0 0';
  grip.style.transform = dx || up || lean || tall !== 1 ? `translate(${dx.toFixed(1)}px,${(-up).toFixed(1)}px) rotate(${lean}rad) scale(${(1 / Math.sqrt(tall)).toFixed(3)},${tall.toFixed(3)})` : '';
  shade.style.opacity = '';
}

/* A cat is done with the game: it is where it stands, and from there it does what its session is doing by then. Or something
   else is `asked` of it at once, and whoever asks tells it what: else it might have jumped off already. */
function retire(cat, now, asked) {
  const b = cat.sport;
  if (!b) return;
  if (rod && rod.held === cat) loose(rod);
  pack.delete(cat);
  cat.sport = null;
  cat.x = b.air ? b.air.cx : b.x;
  cat.put(cat.x);
  cat.grip.style.transform = '';
  cat.grip.style.transformOrigin = '';
  cat.shade.style.opacity = '';
  cat.step = null;
  if (asked) return void cat.el.classList.remove('playing');
  cat.script = rested(cat);
  cat.next(now);
}

/* Works out what the toy and the cats after it have done up to now, and draws them. False when nothing moves any
   more: the toy hangs or lies still and has for a while, and every cat only sits and watches it. */
function romp(now) {
  going.owed = Math.min(going.owed + (now - going.t) / 1000, 0.1); // a page that stalled does not catch up
  going.t = now;
  if (rod && rod.gone != null && now - rod.gone > LOST) quit('lost', now);
  if (rod && rod.kind === 'ball' && !rod.inhand && now - rod.thrown > PLAYED) quit('done', now);
  const r = rod;
  if (r) {
    r.frames++;
    if (r.kind === 'ball' && r.speed > 5) r.moved = now;
    r.dull = now - r.moved > DULL && !r.held;
    const idle = r.dull || r.gone != null;
    if (r.idle && !idle) for (const cat of pack) if (cat.sport.mode === 'sit') [cat.sport.t, cat.sport.wait] = [0, rand(0.05, 0.5)]; // it moves again: not all at once
    r.idle = idle;
  }
  for (; going.owed >= STEP; going.owed -= STEP) {
    if (r) waft(r);
    for (const cat of pack) act(cat, r);
    shove();
    if (r) grasp(r);
  }
  let more = false;
  if (r) {
    enlist(r, now);
    trace(r);
    r.still = !r.held && Math.hypot(r.px - r.nx, r.ph - r.nh) < 0.05 && Math.hypot(r.bx - r.obx, r.bh - r.obh) < 0.003 && (r.bh <= LIES || Math.abs(r.bx - r.nx) < 0.5);
    more = !r.still || r.kind === 'ball' || (r.kind === 'spray' && (splashing(r) || r.gone != null)); // until it is gone
  }
  let done = false;
  for (const cat of [...pack]) {
    const b = cat.sport;
    if (b.done) {
      retire(cat, now);
      done = true;
      continue;
    }
    limn(cat, r);
    if (!(r && r.dull && r.gone == null && atEase(cat))) more = true;
  }
  if (done) {
    poke();
    point(last); // the pointer may be on a cat that has just come back
  }
  return more;
}

/* With less movement the one cat that was asked stays where it is: it bats at a toy that comes in reach over it,
   crouches at one that lies by it, and looks at one that is further off. A toy that went away with the pointer is
   looked about for and then given up: then there is nothing next. */
function nearby(cat, mind, now) {
  const r = rod;
  if (r.kind === 'ball' && !r.inhand && now - r.thrown > PLAYED) return void stow('done');
  const off = r.bx - cat.x;
  const side = Math.sign(off) || (cat.flip ? -1 : 1);
  const as = (role, more) => {
    r.did[role] = (r.did[role] || 0) + 1;
    return { ...acts(cat.coat, role), flip: side < 0, ...(role === 'look' ? { ms: 500 } : null), ...more };
  };
  if (r.gone != null) {
    if (now - r.gone > LOST) return void stow('lost');
    return as('look', { flip: mind.looks++ % 2 ? side > 0 : side < 0, ms: 700 }); // this way, then that
  }
  mind.looks = 0;
  return as(Math.abs(off) > PAW || r.bh > BEYOND ? 'look' : r.bh > ALOFT ? 'bat' : 'stalk');
}

function* teased(cat) {
  const mind = { looks: 0 }; // which way it last looked about
  while (rod && rod.cat === cat) {
    const s = nearby(cat, mind, performance.now());
    if (!s) break;
    yield s;
  }
  yield* rested(cat);
}

/* Done with the toy. A cat that sits at something and is not at its seat runs back to it, and is not to be caught
   on the way: that is for one whose game was cut short, the others have gone back by themselves. Then every cat does
   what its session is doing by then, and has its tag again. */
function* rested(cat) {
  if (cat.state !== 'gone' && !ROAMS.has(cat.coat) && !cat.place) {
    const seat = () => cat.home + (cat.prop ? BESIDE[cat.coat].sits : 0); // it may be moved meanwhile
    if (cat.up) yield ground(cat); // called away from the tower: down from it first
    for (let i = 0; i < 3 && Math.abs(cat.x - seat()) > 3; i++) {
      cat.busy = 'home';
      treads(cat);
      yield dash(cat, seat());
    }
    cat.put((cat.x = cat.home));
    cat.flip = false; // the ones that sit at something sit the way it was drawn
  }
  cat.busy = null;
  cat.el.classList.remove('playing');
  if (cat.prop) cat.prop.remove();
  cat.prop = null;
  yield* flaunts(cat, cat.game);
  yield* does(cat);
}

/* A new session takes the coat the fewest cats wear, unless it has kin here: see fur(). Among those, one that starts out working gets the tabby,
   who has a desk; one that starts out waiting gets the calico, who has something to bring you. */
const AT_WORK = ['tabby', 'tuxedo', 'cheese', 'calico', ...DYED];
const AT_REST = ['calico', 'cheese', 'tuxedo', 'tabby', ...DYED];


/* Whether it would go this step in the air: it is up on something, or was a moment ago, and only a jump takes it down
   from there. In the wheel it runs and stays where it is. */
const floats = (cat, step) => !calm && cat.up > 0 && step.to != null && !step.arc && Math.abs(step.to - cat.x) > 3;

class Cat {
  constructor(id, first, { kin: of = '', child = false, aide = false } = {}) {
    this.id = id;
    this.kin = of;
    this.child = child;
    this.aide = aide;
    this.self = welcomes(this, first); // who it is: see family.js
    this.coat = appears(this, first);
    this.slot = this.home = null;
    this.ashore = false; // it was put on the ground by hand, and is to stay off the furniture for now
    this.byHand = false; // and its seat is where it was put
    seat(this);
    seats.add(this.slot);
    recalls(this);
    this.comes = !calm; // it is on its way in
    const fades = !this.comes || young(this.coat);
    this.x = !this.comes ? this.home : fades ? cradle(this) : width() + EDGE + FILE * [...cats.values()].filter((cat) => cat.comes && !young(cat.coat)).length;
    this.flip = this.comes;
    this.state = null;
    this.wake = Infinity;
    this.puff = 0;
    this.off = 0; // points its picture is drawn aside
    this.lies = null; // how far over the ground its back was drawn, where that is known
    this.down = 0; // and how far its picture is let down for that
    this.did = null; // which of the ways to do a thing it took last
    this.sport = null; // while it is after the toy: its body, see body()
    this.up = 0; // how high over the ground it is: on a piece of furniture
    this.place = null; // the place on the furniture that is its own, and `on` once it is there
    this.on = null;
    this.arc = null; // while it jumps up or down: see bound()
    this.late = false; // and something else was asked of it meanwhile
    this.queued = null; // the next step, while its picture is being read, and since when it waits
    this.asked = 0;
    this.stood = null; // the place it was on last
    this.since = 0; // when it got there
    this.whim = null; // what a cat of the house feels like, and until when: see muses()
    this.perched = null; // the place it was put on by hand: there it stays
    this.whirls = 0; // put into the wheel by hand, it runs in it until then
    this.soaks = this.dry = 0; // it is to be in the bowl until then, and does not go in by itself before then
    this.pours = false; // while it pours itself in or out, and its tag on the way there: see soaks()
    this.slide = null;
    this.lofty = false; // at work it is to be on the tower, if there is a place to spare, until then or from then on
    this.until = 0;
    this.grasp = null; // in hand: where it was taken, how far the pointer has moved since, and from what place
    this.berth = null; // on the furniture: where its tag is, see spots()
    this.veil = null; // and what of the tower is in front of it
    this.curl = null; // the way it lies, or lay last: see curls()
    this.above = 0; // how much higher the tag is than it would be, so as not to cover another
    this.doing = this.told = null; // what its session was last said to do, which it may not have come to yet
    this.ran = -Infinity; // when its session last ran a command
    this.news = 0; // it has just become your turn: until when all of the tag is there
    this.peeks = false; // and it is there now because the pointer is on the cat, though there is less of it otherwise
    this.form = amount(this, 0); // how much that is

    this.el = document.createElement('div');
    this.el.className = !young(this.coat) ? 'cat' : this.comes ? 'cat kit moves' : 'cat kit';
    this.body = document.createElement('div');
    this.body.className = 'body';
    this.shade = document.createElement('div');
    this.shade.className = 'shade';
    this.grip = document.createElement('div'); // what turns about the scruff while the cat is in hand
    this.grip.className = 'grip';
    this.pic = document.createElement('div');
    this.pic.className = 'pic';
    this.tag = document.createElement('div');
    this.tag.className = 'tag';
    this.what = document.createElement('div');
    this.what.className = 'what';
    this.who = document.createElement('div');
    this.who.className = 'who';
    this.tag.append(this.what, this.who);
    this.grip.append(this.pic);
    this.body.append(this.shade, this.grip, this.tag);
    this.el.append(this.body);
    if (fades) this.body.classList.add('out');
    stage.append(this.el);
    this.put(this.x);
  }

  get nature() {
    return this.self.nature;
  }

  /* What it does, one step after another. Given something else to do it drops the step it was waiting to take. */
  get script() {
    return this.steps;
  }
  set script(steps) {
    this.steps = steps;
    this.queued = null;
  }

  /* Stands the cat at x, or sends it there over ms. On the furniture it stands on a whole pixel, as on the ground: with a
     part of one under its paws, the row below in its film would show there. */
  put(x, ms = 0, ease = 'linear') {
    this.el.style.transition = ms ? `transform ${ms}ms ${ease}` : 'none';
    this.el.style.transform = `translate3d(${Math.round(x)}px,${-dots(this.up)}px,0)`;
    crowded = true;
  }

  /* Where the cat is now, part way through a trip or not. */
  where(now) {
    const s = this.step;
    if (!s || s.to == null || !this.dur) return this.x;
    return this.from + (s.to - this.from) * Math.min(1, (now - this.t0) / this.dur);
  }

  /* Writes the tag. A cat whose turn it is to be answered gets the yellow tag, and the tag hops once. */
  label(s) {
    this.session = s;
    [this.said, this.brief] = housed(this) ? ['', ''] : [saying(s), WORDS[s.doing]];
    if (s.doing === 'run' || this.doing === 'run') this.ran = performance.now();
    this.doing = s.doing;
    this.told = s.state;
    begs(this, s, performance.now());
    crowded = true; // it may be wider now
    this.signs();
    if (s.state !== this.tagged) {
      this.tagged = s.state;
      this.tag.className = `tag ${s.state}`;
      this.news = s.state === 'wait' && level !== 'full' ? performance.now() + READ : 0;
      if (s.state === 'wait') this.hop();
    }
    this.lean();
  }

  /* Whose cat it is, and while all of the tag is there because of the pointer its own name as well. */
  signs() {
    if (!this.session) return;
    const who = housed(this) ? '' : [(this.peeks || level === 'full') && this.self.name, named(this.session)].filter(Boolean).join(' · ');
    if (who !== this.who.textContent) this.who.textContent = who;
  }

  /* Keeps the tag just over the cat's head for as long as this step lasts. */
  lift(tall) {
    if (tall === this.lifted) return;
    this.lifted = tall;
    crowded = true;
    this.lean();
    this.pin();
  }

  /* Its tag is to the left (-1) or right (1) of it, or over it. */
  get side() {
    return this.berth ? this.berth.side : 0;
  }

  /* Puts the tag where it goes: over the cat, or on the furniture where there is room for it. */
  pin() {
    const { side, clear, low, shift, tail } = this.berth || {};
    const { style } = this.tag;
    if (side) style.translate = `${side < 0 ? `calc(-100% - ${clear}px)` : `${clear}px`} ${-low}px`;
    else style.translate = `${shift ? `calc(-50% + ${shift}px)` : '-50%'} ${-(low ?? this.lifted + OVER + this.above)}px`;
    style.setProperty('--tail', tail == null ? '50%' : `${Math.round(tail)}px`);
  }

  lean() {
    const { side = 0, under, terse, open } = this.berth || {};
    const { classList } = this.tag;
    classList.toggle('left', side < 0);
    classList.toggle('right', side > 0);
    classList.toggle('under', Boolean(under));
    this.el.classList.toggle('open', Boolean(open) || this.peeks); // the whole of it, over whatever is there
    this.crop(terse ? 'terse' : this.peeks ? 'whole' : this.form);
  }

  /* Leaves so much of the tag: one of what amount() says, or only its first line (`terse`). */
  crop(how) {
    const small = how === 'small' || (how === 'terse' && this.form === 'small');
    for (const [name, on] of [['terse', how === 'terse'], ['small', small], ['name', how === 'name'], ['slim', how === 'name' && little(this)], ['none', how === 'none']]) this.tag.classList.toggle(name, on);
    const what = small ? this.brief : this.said;
    if (what !== this.what.textContent && !this.sorry) this.what.textContent = what;
  }

  /* Finds out how much of the tag is to be there now. */
  trim(now) {
    const [form, peeks] = this.meant(now);
    if (form === this.form && peeks === this.peeks) return;
    [this.form, this.peeks] = [form, peeks];
    this.signs();
    this.lean();
  }

  /* How much of its tag is to be there now, and whether all of it is because of the pointer. */
  meant(now) {
    const form = amount(this, now);
    return [form, form !== 'whole' && level !== 'none' && !housed(this) && looked(this)];
  }

  /* Where the tag is: left and right on the strip, low and high over the ground. Null when there is none. */
  tagBox() {
    if (this.form === 'none' && !this.peeks) return null;
    return this.berth ? this.berth.box : this.overhead([this.tag.offsetWidth, this.tag.offsetHeight]);
  }

  /* Where it is when the pointer is not on the cat. The tags are kept apart by this, so that nobody else's moves when the
     pointer comes to a cat, and none goes from under the pointer. */
  footprint() {
    if (!this.peeks) return this.tagBox();
    if (this.form === 'none') return null;
    return this.berth ? this.berth.rest || this.berth.box : this.overhead(size(this, this.form));
  }

  overhead([w, h]) {
    const low = this.up + this.lifted + OVER + this.above;
    return { left: this.x - w / 2, right: this.x + w / 2, low, high: low + h };
  }

  /* It is not on the furniture any more: from here on it is drawn over the ground, and its tag over it. */
  level() {
    [this.up, this.berth, this.above] = [0, null, 0];
    this.el.classList.remove('inside');
    tuck(this, null);
    this.lean();
    this.pin();
  }

  /* Puts it this much higher. */
  hoist(by) {
    if (by === this.above) return;
    this.above = by;
    this.pin();
  }

  /* The pointer takes the cat by the scruff: it stops what it was doing and hangs from the hand. `up` is how
     high over the ground the pointer is. */
  pick(now, px, up) {
    const air = this.hung?.air; // caught as it flew: it hangs where its middle is
    const flung = air && this.grasp.stir >= STIR; // and not only let down where it had been taken up
    if (air) {
      const [hangs] = grips(this.coat);
      const m = MOVES[hangs];
      this.x = air.cx - m.mid[hands(m).long][0] * (this.flip ? -1 : 1);
      this.up = Math.max(0, air.ch - m.mid[hands(m).long][1] + m.h - hanging(m.h, SHORT) - 2);
      this.hung = null;
      this.shade.style.transform = '';
    } else this.x = this.where(now);
    this.put(this.x);
    if (!air) this.taken = this.x; // caught, it is still the seat it was first taken from
    this.step = null;
    this.queued = null; // what it was waiting for a picture for: that would come while it is in hand
    if (this.arc) { // it was about to jump when it was pressed
      [this.arc, this.late] = [null, false];
      this.el.classList.remove('leaping');
    }
    this.held = true;
    this.wake = Infinity;
    if (this.busy) this.shade.style.transform = ''; // taken up while it is petted or played with: that is over
    this.busy = null;
    const high = this.up; // it is taken from a piece of furniture
    const beside = this.sitsAt();
    const g = (this.grasp = { x0: px, up0: up, px, up, stir: flung ? STIR : 0, left: this.on, perched: this.perched, whirls: this.whirls, rise: () => Math.max(0, high + g.up - g.up0) });
    this.perched = null;
    vacate(this);
    this.level();
    this.el.classList.add('held');
    this.el.classList.add('aloft');
    if (beside) this.part(beside);
    const [hangs, falls] = grips(this.coat);
    const m = MOVES[hangs];
    const ways = hands(m);
    this.show(hangs, ways.long);
    this.lift(m.h);
    if (calm) {
      this.by = this.x - px;
      this.grip.style.transform = 'translateY(-8px)';
      return;
    }
    const side = this.flip ? -1 : 1;
    const tall = m.h; // the scruff is at the top of the picture
    const neck = [m.peak[ways.long] * side, tall]; // right of the picture's middle, over its bottom
    const r = [m.mid[ways.long][0] * side - neck[0], tall - m.mid[ways.long][1]]; // the weight, from the scruff: right, down
    const len = Math.hypot(r[0], r[1]);
    const [nx, nh] = [this.x + neck[0], hanging(tall, SHORT) + 2 + high]; // gathered as it is, its paws are on the ground
    const low = hanging(tall, LONG) + UP;
    const [bx, bh] = [nx, nh - len]; // it starts straight under the scruff: only the hand sets it swinging
    this.hung = {
      coat: this.coat, m, hangs, ways, trail: 0, side, tall, neck, r, len, nx, nh, bx, bh, obx: bx, obh: bh, low,
      flips: `${this.coat}-flip-flow`, falls, fall: MOVES[falls],
      slack: hanging(tall, 1) - tall, // how much longer the whole cat gets for each 1 of stretch
      high: Math.max(low, Math.min(things.size ? Infinity : low + HOIST, window.innerHeight - GROUND - 2)), // as high as the top of the tower where there is one
      // The scruff hangs this far over the pointer and this far beside it: wherever the cat was taken, it is the
      // scruff that is in the hand, and the pointer itself is not shown meanwhile. Where the cat can go no
      // further the hand goes on without it, and the cat comes along again the moment the hand turns back.
      // One that is caught comes to the hand, and hangs from there by its middle.
      over: flung ? len : low + high - up, by: flung ? clamp(nx - px, -HEAD[0] / 2, HEAD[0] / 2) : nx - px, from: px, far: 0, up, px, gx: px, gh: up,
      floor: hanging(tall, SHORT) + 2, // let down this low it stands on its back paws, gathered
      lean: 0, rate: 0, t: now, owed: 0, still: false, age: 0, wide: 0, top: 0, frames: 0, quiet: 0, pose: ways.long,
      s: SHORT, sv: 0, rest: LONG, b: 0, bv: 0, sh: 0, vx: 0, vh: 0, // how much longer the body is, how far its lower end lags, how fast the scruff and the hand go
      air: null, // let go: its flight
    };
    if (air) [this.hung.obx, this.hung.obh] = [bx - air.vx * GIVE * STEP, bh - air.vh * GIVE * STEP]; // some of its speed goes into the swing
    this.grip.style.transformOrigin = `${neck[0]}px ${-tall}px`;
    this.cut(this.hung);
    warm(falls);
    warm(this.hung.flips); // by the time it is high enough up it is here, and if not it falls without
    this.carry(px, up, now);
  }

  /* Cuts the picture across the body into bands: each is a window on the same picture, as it hangs from the
     scruff, and can be moved, sheared and drawn out by itself. The whole picture is put away meanwhile. */
  cut(h) {
    this.spine = document.createElement('div');
    this.spine.className = 'spine';
    this.spine.style.left = `${h.neck[0]}px`;
    this.spine.style.top = `${-h.tall}px`;
    h.bands = [];
    for (let y = 0; y < h.tall; y += BAND) {
      const el = document.createElement('div');
      el.className = 'band';
      el.style.top = `${y}px`;
      const pic = document.createElement('div');
      pic.className = this.pic.className;
      for (const key of ['width', 'height', 'backgroundImage', 'backgroundSize', 'backgroundPositionX']) pic.style[key] = this.pic.style[key];
      if (h.m.cols || bare.has(this.pic)) { // in the bands it is no layer
        dress(pic, h.hangs, 0);
        turnTo(pic, h.hangs, h.pose);
      }
      pic.style.left = `${160 - h.m.w / 2 - h.neck[0]}px`; // a band is 320 wide and the scruff is at its middle
      pic.style.top = `${-y}px`;
      pic.style.bottom = 'auto';
      el.append(pic);
      this.spine.append(el);
      h.bands.push({ y, el, pic });
    }
    this.grip.append(this.spine);
    this.pic.style.visibility = 'hidden';
  }

  /* Draws the bands: under the head the body is longer by `s`, thinner by as much, and its lower end is off to
     one side by `b`. Next to each other the bands still meet, so the cat bends and has no steps. */
  shape(h) {
    const drawn = `${h.s.toFixed(3)} ${h.b.toFixed(3)}`;
    if (drawn === h.drawn) return;
    h.drawn = drawn;
    const aside = (y) => h.b * h.tall * Math.min(1.3, y / h.tall) ** 2;
    let at = 0; // where the top of the next band has got to
    for (const { y, el } of h.bands) {
      const k = 1 + h.s * gives(y + BAND / 2);
      const [d0, d1] = [aside(y), aside(y + BAND)];
      el.style.transform = `translate(${d0.toFixed(1)}px,${(at - y).toFixed(1)}px) skewX(${Math.atan2(d1 - d0, BAND * k).toFixed(3)}rad) scale(${(1 / Math.sqrt(k)).toFixed(3)},${k.toFixed(3)})`;
      at += BAND * k;
    }
  }

  /* What the cat is sitting at in what it is shown in now, if there is anything. */
  sitsAt() {
    const beside = BESIDE[this.coat];
    return beside && !this.up && beside.at.includes(this.move) ? beside : null; // from the tower it takes it along
  }

  /* What the cat was sitting at stays on the ground where it was: that part of the picture it sat in. */
  part(beside) {
    const { move, edge: way } = !calm && MOVES[beside.film.move] ? beside.film : beside;
    const stair = way.map(([x, y]) => `${x}px ${y}px`).join(', ');
    this.prop?.remove(); // it was called away before, and had just sat down again
    const [top, edge] = [`${way[0][1]}px`, `${way.at(-1)[0]}px`];
    this.prop = document.createElement('div');
    this.prop.className = 'cat';
    const pic = document.createElement('div');
    pic.className = this.pic.className;
    if (MOVES[move].dye) this.prop.shows = move;
    dress(pic, move, 0);
    turnTo(pic, move, beside.frame);
    pic.style.clipPath = `polygon(100% ${top}, ${stair}, ${edge} 100%, 100% 100%)`;
    this.prop.style.transform = this.el.style.transform;
    this.prop.append(pic);
    stage.append(this.prop);
  }

  /* What it sat at when its work was over goes down into the ground, where the cat was. */
  sink() {
    const { edge, foot } = STOWED[this.coat];
    const move = MOVES[this.move].then || this.move;
    const { w, h, stay, dye } = MOVES[move];
    this.sunk?.remove();
    const [el, hole, pic] = [0, 1, 2].map(() => document.createElement('div'));
    [el.className, pic.className] = ['cat stowed', 'pic'];
    dress(pic, move, 0);
    turnTo(pic, move, stay);
    pic.style.clipPath = `polygon(${edge.map(([x, y]) => `${x}px ${y}px`).join(', ')})`;
    hole.className = 'hole';
    hole.style.clipPath = `inset(${-h}px ${-w}px ${h - foot}px ${-w}px)`;
    hole.append(pic);
    el.append(hole);
    el.style.transform = this.el.style.transform;
    if (dye) el.shows = move;
    this.sunk = el;
    stage.append(el);
    const deep = foot - Math.min(...edge.map(([, y]) => y));
    pic.animate([{ transform: 'none' }, { transform: `translateY(${deep}px)` }], { duration: deep * SINKS + 250, easing: 'ease-in', fill: 'forwards' });
    setTimeout(() => {
      el.remove();
      if (this.sunk === el) this.sunk = null;
    }, deep * SINKS + 250);
  }

  /* The hand moves and the scruff goes after it. */
  carry(px, up, now) {
    const h = this.hung;
    const g = this.grasp;
    [g.px, g.up] = [px, Number.isFinite(up) ? up : g.up];
    g.stir = Math.max(g.stir, Math.hypot(g.px - g.x0, g.up - g.up0));
    if (!h) {
      if (things.size) this.grip.style.transform = `translateY(${-8 - Math.round(g.rise())}px)`;
      this.put((this.x = within(px + this.by)));
      return light(aim(this));
    }
    const off = h.neck[0];
    h.far = Math.max(h.far, Math.abs(px - h.from));
    if (Number.isFinite(up)) h.up = up;
    h.px = px;
    h.tx = within(px + h.by - off) + off;
    h.th = clamp(h.up + h.over, h.floor, h.high);
    [h.by, h.over] = [h.tx - px, h.th - h.up];
    if (things.size) light(aim(this));
    if (h.still) h.t = now; // it hung still, and nothing was worked out meanwhile
    h.still = false;
    if (now - h.t > 50) this.sway(now); // no frame came in time: the hand's own moves keep the cat with it
    fly();
  }

  /* Works out what the cat in hand or in the air has done up to now and draws it. False when there is nothing
     more to work out: the cat hangs still in the hand, or it has landed. */
  sway(now) {
    const h = this.hung;
    h.owed = Math.min(h.owed + (now - h.t) / 1000, 0.1); // a page that stalled does not catch up
    h.t = now;
    h.frames++;
    for (; h.owed >= STEP; h.owed -= STEP) (!h.air ? dangle : h.air.down != null ? settle : h.air.place ? alight : tumble)(h);
    const a = h.air;
    if (!a) return this.hang(h);
    const { fall, side } = a;
    if (a.down != null) {
      // Down: on its feet where it came down, pressed flat on the ground and coming up.
      const { frame } = a.flip ? rolled(a) : { frame: a.soft ? falling(a) : DROP.landed };
      this.show(a.flip ? h.flips : h.falls, frame);
      this.x = within(a.cx - a.off);
      if (a.place && this.place) this.up = a.place.up; // on the cushion, or behind the ring
      if (a.place) this.el.classList.toggle('inside', Boolean(a.place.thing.ring));
      this.put(this.x);
      const tall = 1 + a.q;
      this.grip.style.transformOrigin = '0 0';
      this.grip.style.transform = a.flip ? `translateX(${a.flip.on * side}px)` : a.soft ? '' : `scale(${(1 / Math.sqrt(tall)).toFixed(3)},${tall.toFixed(3)})`;
      if (a.flip) this.shade.style.transform = `translateX(${(a.flip.on + a.flip.m.mid[frame][0]) * side}px)`; // under its middle, wherever that is in the picture
      this.shade.style.opacity = '';
      if (a.down < (a.flip ? a.flip.sits : SIT)) return true;
      this.land(now);
      return false;
    }
    // In the air the cat stands under its middle, and so does its shade. It turns about its middle, and the
    // faster it rises or falls the longer it is drawn out.
    const film = a.flip && a.t >= a.flip.from; // it has tipped over, and the rest is in the film
    const { frame, rad = 0, under, long = 1 } = film ? rolled(a) : { frame: falling(a), rad: a.phi };
    if (film && this.move !== h.flips) this.lift(a.flip.m.h);
    this.show(film ? h.flips : h.falls, frame);
    const [mx, my] = (film ? a.flip.m : fall).mid[frame].map((by, i) => (i ? by : by * side));
    const slip = a.slip * Math.min(1, a.t / a.long);
    this.x = a.cx;
    this.put(this.x);
    const pull = film ? 1 / long : 1 + Math.min(0.14, Math.abs(a.vh) / 5000);
    this.grip.style.transformOrigin = `${mx}px ${-my}px`;
    this.grip.style.transform = `translate(${(slip - mx).toFixed(1)}px,${(my - a.ch).toFixed(1)}px) rotate(${rad ? rad.toFixed(3) : 0}rad) scale(${(film ? long : 1 / Math.sqrt(pull)).toFixed(3)},${(under ? -pull : pull).toFixed(3)})`;
    if (slip) this.shade.style.transform = `translateX(${slip.toFixed(1)}px)`;
    this.shade.style.opacity = a.place ? '0' : (1 - Math.min(Math.max(a.ch - a.floor, 0), 120) / 200).toFixed(2);
    return true;
  }

  /* Draws the cat in hand: which of its four frames, where the scruff is and how far it has swung. */
  hang(h) {
    let { pose } = h;
    const { phases } = h.m;
    const drawn = [...(phases?.tuck || []), ...(phases?.kick || []), h.ways.tucked]; // its legs up, one round of kicks, and still
    const up = Math.floor(((h.quiet - TUCK) * 1000) / REEL / STRUGGLE);
    if (h.m.cols && up >= 0) pose = drawn[Math.min(drawn.length - 1, up)];
    else if (h.m.cols) { // its legs are left behind, as far as it has swung
      const { swing } = phases;
      const reach = (swing.length - 1) / 2;
      h.trail += (clamp((h.lean * h.side) / SWUNG, -1, 1) - h.trail) * 0.35;
      pose = swing[Math.round(reach * (1 - h.trail))];
    } else if (Math.abs(h.lean) > TRAIL[0]) pose = h.lean * h.side > 0 ? HANG.left : HANG.right; // its legs are left behind
    else if (Math.abs(h.lean) < TRAIL[1]) pose = h.quiet > TUCK ? HANG.tucked : pose === HANG.tucked ? pose : HANG.long;
    if (pose !== h.pose) {
      h.pose = pose;
      this.show(h.hangs, pose);
      for (const band of h.bands) {
        turnTo(band.pic, h.hangs, pose);
        band.pic.style.left = `${160 - h.m.w / 2 - h.m.peak[pose] * h.side}px`; // each frame hangs from its own top
      }
    }
    this.x = h.nx - h.neck[0];
    this.put(this.x);
    const lift = h.nh - h.tall; // under 0 while it is still gathered and shorter than it was drawn
    this.grip.style.transform = `translate(0px,${(-lift).toFixed(1)}px) rotate(${h.lean.toFixed(3)}rad)`;
    this.shape(h);
    this.shade.style.opacity = (1 - Math.min(Math.max(lift, 0), 120) / 200).toFixed(2);
    // Still: it hangs straight, nothing in it moves any more, and it has drawn its legs up.
    h.still = pose === h.ways.tucked && (!h.m.cols || up >= drawn.length - 1) && Math.abs(h.rate) < 0.03 && Math.abs(h.lean) < 0.01 && Math.hypot(h.tx - h.nx, h.th - h.nh) < 0.05
      && Math.abs(h.sv) < 0.02 && Math.abs(h.s - h.rest) < 0.004 && Math.abs(h.bv) < 0.02 && Math.abs(h.b) < 0.004;
    return !h.still;
  }

  /* The bands go and the whole picture is back. */
  mend() {
    this.spine.remove();
    this.spine = null;
    this.pic.style.visibility = '';
  }

  /* Let go. Over the furniture, or near it, it gets a place on it and is put down there. Anywhere else it leaves the
     hand with the hand's speed, and where it comes down is its seat from now on: whoever takes this seat later sits
     there too. A cat that was only pressed, not carried anywhere, keeps its seat or its place. */
  drop(now) {
    const h = this.hung;
    const g = this.grasp;
    const place = aim(this);
    light(null);
    this.held = false;
    this.el.classList.remove('held');
    if (place) {
      [place.cat, this.place] = [this, place];
      if (g.stir < STIR) [this.perched, this.whirls] = [g.perched, g.whirls];
      else settles(this, place, now);
    }
    if (!h) {
      say({ cat: this.id, seat: this.slot, put: Math.round(this.x) });
      return this.land(now);
    }
    const a = (h.air = launch(h, [within(-Infinity), within(Infinity)], place));
    this.mend();
    this.flip = a.side < 0;
    this.pic.classList.toggle('flip', this.flip);
    this.lift(a.fall.h);
    say({ cat: this.id, seat: this.slot, put: Math.round(this.x), from: Math.round(h.nh - h.tall), top: Math.round(h.top), swung: Math.round(h.wide * 57.3), frames: h.frames, ms: Math.round(h.age * 1000), thrown: [Math.round(a.vx), Math.round(a.vh)], air: Math.round(a.long * 1000), flips: Boolean(a.flip), way: a.flip ? a.flip.way : a.way, turns: a.flip ? a.flip.turns : a.over ? a.to / (2 * Math.PI) : 0, ...(place ? { onto: place.thing.kind, high: place.up } : null) });
    h.t = now;
    h.still = false;
    if (!place) invoke('air', { ms: Math.round(1000 * a.long) + 200 }); // the pointer is followed all the way up meanwhile: it may catch it
    this.wake = now + Math.max(2500, 1000 * (a.long + (a.flip?.sits || 0) + 0.5)); // by then it is down, whether or not the fall was drawn
    this.sway(now); // the first of its frames in the air, at once
    fly();
  }

  /* Back on the ground, or on the furniture: it goes straight back to what its session is doing. Thrown so that it
     comes down at the foot of a piece, it climbs that. Otherwise it stays on the ground where it was put, but not in
     front of furniture. */
  land(now) {
    const flown = this.hung && this.hung.air;
    const { stir } = this.grasp;
    this.hung = this.grasp = null;
    if (this.spine) this.mend();
    const { place } = this;
    if (!place) {
      this.level(); // the piece may have been taken away meanwhile
      const foot = stir < STIR ? null : nearest([...things.values()].filter((thing) => Math.abs(this.x - thing.x) <= thing.w / 2), this.x, 0, this.coat);
      if (foot) settles(this, foot, now);
      else if (Math.abs(this.x - this.taken) > 4) {
        if (this.x !== within(this.x)) this.put((this.x = within(this.x))); // the screen got narrower while it fell
        this.home = aside(this.x);
        moved[this.slot] = Math.round(width() - this.home);
        [this.byHand, this.ashore, this.whim] = [true, true, null];
        if (!this.aide) lairs[this.id] = [moved[this.slot], Date.now()]; // the next agent that gets this kitten is another one
        keep();
        followed(this, now);
      } else this.put((this.x = this.taken)); // only pressed: it sits exactly where it sat
    }
    if (flown) say({ cat: this.id, seat: this.slot, down: Math.round(this.x), up: this.up });
    if (!ROAMS.has(this.coat)) this.flip = false; // the ones that sit at something sit the way it was drawn
    this.el.classList.remove('aloft');
    this.grip.style.transform = '';
    this.grip.style.transformOrigin = '';
    this.shade.style.transform = this.shade.style.opacity = '';
    if (this.prop) this.prop.remove();
    this.prop = null;
    this.was = null;
    vacant = true; // nobody moved while it was in hand
    this.script = does(this);
    if (place) return arrive(this, now, place, this.x, place.up);
    this.next(now);
  }

  /* Petted: it stops where it is, takes that once, and goes back to what its session is doing. What the session
     does may change meanwhile: the tag says so at once, and the cat turns to it when it is done. What it was
     sitting at stays where it was, as when it is taken up. With less movement it is the same: the cat goes
     nowhere. */
  treat(kind, now) {
    this.x = this.where(now);
    this.put(this.x);
    this.step = null;
    const beside = this.sitsAt();
    if (beside) {
      this.part(beside);
      this.aside(beside.sits);
    }
    this.busy = kind;
    this.was = null;
    this.leans = beside ? beside.sits : 0;
    this.script = treated(this, `${this.coat}-${kind}`);
    this.next(now);
    say({ cat: this.id, coat: this.coat, treat: kind });
  }

  /* Draws the cat and its shade this far to the right of where it stands; its tag stays. */
  aside(dx) {
    this.grip.style.transform = this.shade.style.transform = dx ? `translateX(${dx}px)` : '';
  }

  /* It stops where it is and turns to the toy. What it was sitting at stays where it was, and the cat, which sat
     beside it, goes back there afterwards. What its session does may change meanwhile: its tag says so at once,
     and the cat turns to it when it is done with the toy. */
  rouse(now, busy = 'play') {
    this.x = this.where(now);
    this.put(this.x);
    this.step = null;
    const beside = this.sitsAt();
    if (beside) this.part(beside);
    this.aside(0);
    if (beside) this.put((this.x += beside.sits)); // from here on it is where it was drawn: it will not stay there
    if (!calm) {
      vacate(this);
      this.el.classList.remove('inside');
      tuck(this, null);
      this.put(this.x);
    }
    this.busy = busy;
    this.game = busy === 'play' && rod?.kind === 'spray' ? 'water' : busy; // what it was, when it is done with it
    this.was = null;
    if (busy === 'play') this.el.classList.add('playing');
  }

  /* With less movement it plays where it is, one thing after another like any script. */
  tease(now) {
    this.rouse(now);
    this.script = teased(this);
    this.next(now);
  }

  /* Else it goes after the toy with the others, worked out every frame. It looks at the toy for `wait` s first. */
  join(now, wait) {
    this.rouse(now);
    this.queued = null;
    this.wake = Infinity;
    this.sport = body(this, wait);
    if (this.up) { // it was on a piece of furniture, and jumps down to it
      const { floor } = this.sport;
      this.sport.air = {
        pull: HOP, low: false, cx: this.x, ch: floor + this.up, vx: 0, vh: 160, v0: 400, floor, ceil: window.innerHeight - GROUND - ROUND, left: within(-Infinity), right: within(Infinity),
        t: 0, turns: 0, from: 0, to: 0, phi: 0, tip: 0, hit: 0, down: null, q: 0, qv: 0,
      };
      this.sport.mode = 'air';
      this.level();
    }
    this.sport.lane = LANES[pack.size % LANES.length];
    pack.add(this);
    limn(this, rod);
    for (const name of kit(this.coat)) warm(name); // while it looks
    say({ cat: this.id, coat: this.coat, joins: Math.round(wait * 1000) });
  }

  hop() {
    this.hopped = performance.now();
    this.tag.classList.remove('hop');
    void this.tag.offsetWidth; // so that the hop plays again
    this.tag.classList.add('hop');
  }

  set(state) {
    if (state === this.state) return;
    if (this.state) this.ashore = false; // but not when it has only just come
    if (state === 'work') begins(this, performance.now());
    if (this.held || this.hung) return void (this.state = state); // it starts on that when it is back on the ground
    if (this.busy) return void ([this.was, this.state] = [this.state, state]); // petted or played with: when that is done
    if (this.arc) return void ([this.was, this.state, this.late] = [this.state, state, true]); // when it has landed
    if (this.pours) return void ([this.was, this.state] = [this.state, state]); // when it is in the bowl, or out of it
    const now = performance.now();
    this.x = this.where(now);
    this.put(this.x);
    this.step = null;
    this.ended = this.state === 'work' && state === 'wait';
    this.was = this.state;
    this.state = state;
    void this.body.offsetWidth; // so that a new cat fades in from clear
    this.body.classList.remove('out');
    this.script = does(this);
    this.next(now);
    say({ cat: this.id, coat: this.coat, state, seat: this.slot });
  }

  next(now) {
    if (this.held || this.hung) return; // in hand or in the air it does nothing by itself: it goes on when it is down
    if (!this.queued) {
      if (this.step && this.step.to != null) this.x = this.step.to;
      if (this.step?.treads) this.put(this.x);
      const { script } = this;
      const { value, done } = script.owes ? { value: script.owes } : script.next();
      script.owes = null;
      if (done) return this.gone();
      [this.queued, this.asked] = [value, now];
      if (floats(this, value)) [script.owes, this.queued] = [value, ground(this)];
    }
    const s = afoot(this, this.queued);
    const before = this.step;
    const need = needs(s);
    if (need && !ready(need) && now - this.asked < PATIENT) return this.linger(now);
    this.queued = null;
    if ((before?.to != null) !== (s.to != null)) crowded = true; // only the tags of those that stay where they are are kept apart
    this.step = s;
    this.t0 = now;
    if (s.arc) return bound(this, now, s.arc, s.leap);
    s.starts?.(); // what goes with it, now that its picture is here
    if (s.flip != null) this.flip = s.flip;
    if (s.to != null) {
      if (s.to > width() && this.state !== 'gone') s.to = within(s.to); // the screen has become narrower meanwhile
      const far = Math.abs(s.to - this.x);
      this.from = this.x;
      this.dur = calm ? 0 : s.ms ?? (far / s.speed) * 1000;
      if (far > 1 && s.flip == null) this.flip = s.to < this.x !== Boolean(s.backs); // or it goes backwards, or faces the way it was told to while it slides
      if (s.treads && this.dur) this.put(this.x);
      else this.put(s.to, this.dur, s.ease);
    } else {
      this.dur = s.ms ?? s.seq.length * (s.per || TICK);
      const on = s.seq && beat(s);
      if (on) {
        this.t0 = Math.round(now / on) * on; // it begins on its own beat, or its frames would fall between two
        this.dur = Math.max(on, Math.round((now + this.dur) / on) * on - this.t0); // and so does the next step
      }
    }
    if (s.seq) {
      this.beats = beats(s);
      this.lift(s.tall ?? Math.max(...this.beats.map(([frame]) => MOVES[s.move].tall[frame])));
    }
    if (this.state === 'wait' && now - this.hopped > NUDGE) this.hop();
    this.draw(now);
    this.face();
    if (s.ahead) warm(s.ahead);
    if (before?.ahead && before.ahead === s.move && !kept().has(before.move)) discard(before.move);
  }

  /* The picture of the next step is not here yet: what goes round goes round a little longer, and anything else stops
     at its last frame. It takes a moment only. */
  linger(now) {
    hurries(needs(this.queued)); // others may only be read in time
    const s = this.step;
    this.wake = now + 1000; // it is woken when the picture is here
    if (!s || !s.loop || s.to != null) return;
    this.dur = now - this.t0 + 1000;
    this.draw(now);
  }

  /* Turns the picture the way the cat faces. */
  face() {
    this.pic.classList.toggle('flip', this.flip !== LEFT.has(this.move));
  }

  /* Puts up the frame that is due and works out when the next one is. A frame goes up on the beat nearest to when it
     is due, so that all cats change theirs together. */
  draw(now) {
    const s = this.step;
    const end = this.t0 + this.dur;
    if (!s.seq) return (this.wake = end);
    const { beats: list } = this;
    const round = list[list.length - 1][1];
    const on = beat(s);
    const t = now - this.t0 + 2 + on / 2;
    const gone = s.loop ? Math.floor(t / round) * round : 0;
    const i = list.findIndex(([, until]) => t - gone < until);
    const [frame, until, puff] = list[i < 0 ? list.length - 1 : i];
    this.show(s.move, frame, puff, s.offs?.[frame] ?? s.off);
    if (s.treads && this.dur) {
      const went = Math.min(1, (gone + (i > 0 ? list[i - 1][1] : 0)) / this.dur);
      this.el.style.transform = `translate3d(${Math.round(2 * (this.from + (s.to - this.from) * went)) / 2}px,0,0)`;
    }
    const due = this.t0 + gone + until;
    const more = list.length > 1 && (s.loop || (i >= 0 && i < list.length - 1));
    this.wake = more ? Math.min(end, on ? Math.round(due / on) * on : due) : end;
  }

  tick(now) {
    if (this.held) return void (this.wake = Infinity); // it is in hand until it is let go
    if (this.hung) return this.land(now); // its fall was not drawn to the end
    if (this.arc) return arrive(this, now, this.arc.place, this.arc.to, this.arc.high); // nor was its jump
    if (this.queued || now - this.t0 >= this.dur - 2) this.next(now);
    else this.draw(now);
  }

  show(move, frame, puff = 0, off = 0) {
    if (this.sport && this.move && !seen.has(move)) { // not read yet: in a game it stays as it is until then, or everybody would stop for that
      warm(move);
      return hurries(move);
    }
    if (this.fades) { // it has another coat now, see `swap`, or its own again and is still in the same picture
      this.fades = false;
      this.body.classList.remove('out');
    }
    const m = MOVES[move];
    const across = m.cols || (this.step && this.step.layer ? m.n : 0); // so many frames are in a row of a strip that is a layer
    if (move !== this.move || across !== this.across) {
      if (/-done-flow/.test(this.move) && !/-done-flow/.test(move) && !(this.state === 'work' && OPENS.test(move)) && !calm) this.sink();
      if (warmed.has(this.move)) since.set(this.move, performance.now());
      this.move = move;
      this.across = across;
      this.frame = -1;
      dress(this.pic, move, across);
      room(0); // the one it was in may go
      this.face();
      const inGlass = glazed(move);
      this.el.classList.toggle('dipped', inGlass);
      labels(this, inGlass);
      if (this.on?.thing.glass) this.on.thing.el.classList.toggle('full', inGlass);
    }
    this.casts(m.w * 0.72, move, frame);
    // One that lies on its back was drawn with a hind paw or its tail on the ground and its back well over it. It is let
    // down until its back is nearly there, the paw in front of it, and its shade goes up to it for the rest of the way.
    const lies = m.lies ? m.lies[frame] : null;
    if (off !== this.off || lies !== this.lies || (lies != null && frame !== this.frame)) {
      const goal = Math.min(DOWN_BY, 0.65 * (lies || 0));
      const down = lies != null && this.lies != null ? this.down + clamp(goal - this.down, -1, 1) : goal; // where one such film goes over into the next, not all at once
      Object.assign(this, { off, lies, down });
      const at = (by) => (off || by ? `${off}px ${by.toFixed(1)}px` : '');
      this.pic.style.translate = at(down);
      this.shade.style.translate = at(Math.min(0, down - (lies || 0)));
    }
    if (puff !== this.puff) {
      this.puff = puff;
      this.pic.style.scale = puff ? `1 ${1 + PUFF * puff}` : '';
    }
    if (frame !== this.frame) {
      const { turn, laps } = this.step || {};
      let on = laps && this.frame >= 0 ? (frame - this.frame + laps) % laps : 1; // some frames may have been passed over
      if (on > laps / 2) on -= laps; // or it is a step back
      this.frame = frame;
      if (this.on && this.on.thing.ring && turn) roll(this.on.thing, (this.flip ? -turn : turn) * on);
      if (across) winds(this.pic, m, frame, across);
      else this.pic.style.backgroundPositionX = `${-frame * m.w}px`;
    }
  }

  /* How wide its shade is and where. The film with the box is as wide as both of them: the shade is under the kitten, and
     under the box once that is where the kitten is. */
  casts(wide, move, frame) {
    let by = 0;
    if (/kit-box-/.test(move)) [wide, by] = frame < CLIMBED ? [48, 0] : [92, this.flip ? -64 : 64];
    if (`${wide} ${by}` === this.cast) return;
    this.cast = `${wide} ${by}`;
    this.shade.style.width = `${wide}px`;
    this.shade.style.left = `${by - wide / 2}px`;
  }

  gone() {
    vacate(this);
    this.prop?.remove(); // what it sat at, if it was in hand or in a game when the strip was hidden
    this.sunk?.remove();
    if (lairs[this.id]) keep(); // it was here until today
    cats.delete(this.id);
    seats.delete(this.slot);
    delete moved[this.slot];
    this.el.remove();
    this.wake = Infinity;
    say({ cat: this.id, left: true });
    if (!cats.size) invoke('curtain', { on: false });
  }
}

/* A film is a layer behind a window that is a point smaller at the top and at the sides than a frame is, or a little
   more: the paws stand on the bottom edge of theirs, and a line of them would show over the head of the cat in the row
   below. Both are laid out in whole pixels of the screen, of which a point may be 1.3. What is not whole a web view
   rounds, and draws a film out for it: its last rows and columns were up to a pixel off their places, that line was seen
   after all, and the cat hopped from one row to the next. So a film is laid out with as many pixels as it has itself, and
   the transform makes it as large as the cat is. The window is rounded down, and on both sides alike: turned around, a
   cat stays where it is. */
const RIM = 1;
let ratio = devicePixelRatio; // what the web view said when the films were laid out,
let grain = grains(); // and how many pixels a point was: see rescales()
const dots = (points) => Math.floor(points * grain + 0.01) / grain; // as much of it as is whole pixels
const pane = ({ w, h }) => [2 * dots(w / 2 - RIM), dots(h - RIM)];
/* How many pixels of the screen make a point: its own scale times how large the cats are. WebKit leaves the second out
   before Safari 26.5. But it lays out in 64ths of a pixel, and the length here comes down to a single one of them for every
   size from 0.8 to 1.5: how many points that is tells the size. */
function grains() {
  if (devicePixelRatio % 1 || !window.__TAURI__ || !/^Apple/.test(navigator.vendor)) return devicePixelRatio;
  const el = document.createElement('i');
  Object.assign(el.style, { position: 'absolute', width: '0.02px' });
  stage.append(el);
  const { width } = el.getBoundingClientRect();
  el.remove();
  return devicePixelRatio / (64 * width || 1);
}
/* How many pixels of the screen a frame is laid out with: as many as it has. But a layer that is wider than 2048 points
   WebKit draws in pieces, again and again as the film runs, and on an ordinary screen, with fewer than 1.5 pixels a point at
   every size of the cats, nearly every second film would be as wide as that. So there it is as many as the frame takes up,
   one for each point at least, and no more than go into one such layer. */
function cell({ w, h, px = 2 }, across) {
  if (grain >= 1.5 || !/^Apple/.test(navigator.vendor)) return [w * px, h * px];
  const wide = Math.min(Math.round(w * Math.max(1, grain)), Math.floor(2048 / across));
  return [wide, Math.round((h * wide) / w)];
}
function sizes(el, m, across) {
  const [wide, high] = pane(m);
  const [w, h] = cell(m, across);
  Object.assign(el.style, { width: `${wide}px`, height: `${high}px`, left: `${-wide / 2}px` });
  Object.assign(el.film.style, { width: `${(w * across) / grain}px`, height: `${(h * Math.ceil(m.n / across)) / grain}px` });
}
/* Puts the frame that is due behind the window. Drawn larger than it is, a film would be blended with the row below along
   the lower edge: so it lies lower by half of what a pixel of it is more than one of the screen, some tenths of a point. */
function winds(el, m, frame, across) {
  const [wide, high] = pane(m);
  const [w, h] = cell(m, across);
  const by = [m.w / w, m.h / h]; // points of the cat for a pixel of the film
  const x = (frame % across) * m.w + (m.w - wide) / 2;
  const y = Math.floor(frame / across) * m.h + m.h - high - Math.max(0, by[1] - 1 / grain) / 2;
  el.film.style.transform = `translate(${-x}px,${-y}px) scale(${by.map((each) => each * grain)})`;
}
/* The strip came to a screen of another scale, or the cats have another size now: every film is laid out for that. */
function rescales() {
  const was = grain;
  [ratio, grain] = [devicePixelRatio, grains()];
  if (grain === was) return;
  for (const cat of cats.values()) {
    if (cat.up && !cat.arc) cat.put(cat.x);
    const { pic, move, frame, across } = cat;
    if (!pic.film) continue;
    sizes(pic, MOVES[move], across);
    winds(pic, MOVES[move], frame, across);
  }
}
/* A picture that is no layer: the same for a film, which is in rows. */
function turnTo(el, move, frame) {
  const { w, h, cols = Infinity } = MOVES[move];
  el.style.backgroundPositionX = `${-(frame % cols) * w}px`;
  if (cols < Infinity) el.style.backgroundPositionY = `${-Math.floor(frame / cols) * h}px`;
}
/* Gives an element the picture of a move, its bottom at the ground and its middle at the cat's. A film is a layer
   of its own inside the element, and is let go of when the element shows something else. */
function dress(el, move, across = MOVES[move].cols) {
  const m = MOVES[move];
  const { style } = el;
  if (el.film) {
    el.film.remove();
    el.film.src = ''; // or the web view would keep it
    el.film = null;
  }
  el.classList.toggle('reel', Boolean(across));
  const at = address(move);
  if (at) bare.delete(el);
  else {
    bare.set(el, move);
    warm(move);
    hurries(move); // nothing is to be seen until then
  }
  if (across) {
    el.film = new Image();
    el.film.decoding = 'sync'; // it has been read: it is there at once
    if (at) el.film.src = at;
    sizes(el, m, across);
    el.append(el.film);
    style.backgroundImage = 'none';
    return;
  }
  Object.assign(style, { width: `${m.w}px`, height: `${m.h}px`, left: `${-m.w / 2}px` });
  style.backgroundImage = at ? `url(${at})` : 'none';
  style.backgroundSize = `${m.w * (m.cols || m.n || 8)}px ${m.h * (m.cols ? Math.ceil((m.n || 8) / m.cols) : 1)}px`;
  style.backgroundPositionY = '';
}

/* Where the picture of a move is. One of a dyed coat has no file: it is where it was put when it was dyed, and until then
   whatever is to show it is `bare`, and gets it as soon as it is here. */
const address = (move) => (!MOVES[move].dye ? `sprites/${move}.webp` : seen.has(move) ? warmed.get(move).src : null);
const bare = new Map(); // element -> the move
function clothes(name) {
  for (const [el, move] of bare) {
    if (move !== name) continue;
    bare.delete(el);
    if (el.film) el.film.src = address(name);
    else el.style.backgroundImage = `url(${address(name)})`;
  }
}

const wearing = (coat) => [...cats.values()].filter((c) => c.coat === coat).length;

/* A picture is read when a cat is about to be shown in it, and that cat goes on with what it does until it is here.
   Those of a game are read when the pointer comes to one in the menu, and those a cat is taken up in when it stays on that.
   They stay for as long as there is room: to make some, those that nobody needs now are let go of, the one that was
   shown longest ago first. Not during a game: there they are wanted at once. But a ball may lie about for long, and most go on
   with what they do: then only what it takes to play stays, and there is more room. */
const warmed = new Map(); // name -> the picture
const since = new Map(); // name -> when it was asked for, or last shown
const sharp = (name) => MOVES[name].px || 2; // pixels a point
const weighs = (name) => (MOVES[name].w * MOVES[name].h * (MOVES[name].n || 8) * 4 * sharp(name) ** 2) / 1e6; // MB
const total = (names) => [...names].reduce((sum, name) => sum + weighs(name), 0);
const needs = (step) => step.move || (step.arc && step.leap) || null; // the picture a step cannot do without

/* What must stay: what is shown, what is waited for or comes next in the same film, what a cat in hand hangs and falls in, and
   what it sat at, if that is dyed: it could not be read again. */
function kept() {
  const names = new Set();
  for (const cat of cats.values()) {
    for (const name of [cat.move, cat.queued && needs(cat.queued), cat.step?.ahead, ...(cat.step?.along || []), ...(cat === near || cat.hung ? grips(cat.coat) : []), cat.hung?.flips, cat.prop?.shows, cat.sunk?.shows]) if (name) names.add(name);
  }
  return names;
}
const fits = (name) => total([...new Set([...kept(), name, MOVES[name].then])].filter((each) => MOVES[each])) <= CAP;

inherits();
rears(); // what kittens do is made of the films there are

function discard(name) {
  const img = warmed.get(name);
  if (img && MOVES[name]?.dye) URL.revokeObjectURL(img.src);
  if (img) img.src = ''; // or the web view would keep it
  for (const list of [warmed, seen, since]) list.delete(name);
}

function room(more) {
  const ball = rod?.kind === 'ball';
  if (menu || (rod ? !ball : pack.size)) return;
  const stay = kept();
  if (ball) for (const { coat } of [rod.cat, ...pack]) for (const name of kit(coat)) stay.add(name);
  let sum = more + total(warmed.keys());
  for (const name of [...warmed.keys()].sort((a, b) => since.get(a) - since.get(b))) {
    if (sum <= (ball ? LOOSE : CAP)) return;
    if (stay.has(name) || !seen.has(name)) continue;
    sum -= weighs(name);
    discard(name);
  }
}

function warm(name) {
  if (warmed.has(name) || !MOVES[name]) return;
  room(weighs(name));
  const img = new Image();
  warmed.set(name, img);
  since.set(name, performance.now());
  const { dye } = MOVES[name];
  if (!dye) return loads(name, img, `sprites/${name}.webp`);
  const wanted = () => warmed.get(name) === img; // or it was let go of meanwhile
  const plain = () => wanted() && loads(name, img, `sprites/${dye[1]}.webp`); // better in the wrong coat than not there
  dyed(...dye).then((at) => {
    const gone = () => URL.revokeObjectURL(at);
    if (!wanted()) return gone();
    loads(name, img, at, () => (plain(), gone()));
  }, plain);
}

/* One could not be read: in the demo the line may be gone for a moment. A little later it is as if nobody had asked for it, so
   whoever needs it asks again, and for a cat that is in it that is done at once. One that is never there is asked for less often. */
const missed = new Map(); // name -> how often in a row it could not be read
function misses(name, img) {
  const wanted = () => warmed.get(name) === img; // or it was let go of meanwhile
  if (!wanted()) return;
  const times = missed.get(name) || 0;
  missed.set(name, times + 1);
  say({ pictures: [[name, 'missing']] });
  setTimeout(() => {
    if (!wanted()) return;
    discard(name);
    for (const cat of cats.values()) {
      if (cat.move !== name) continue;
      for (const { pic } of [cat, ...(cat.hung?.bands || [])]) {
        if (!pic.film) pic.style.backgroundImage = 'none'; // or the same address again would be nothing new
        bare.set(pic, name);
      }
      warm(name);
    }
  }, patience(times));
}

function loads(name, img, at, fails = () => misses(name, img)) {
  img.src = at;
  img.decode().then(
    () => {
      seen.add(name);
      missed.delete(name);
      clothes(name);
      for (const cat of cats.values()) if (cat.queued && needs(cat.queued) === name) cat.wake = performance.now();
      poke();
      say({ pictures: [[name, img.naturalWidth, img.naturalHeight]], held: Math.round(total(warmed.keys())) });
    },
    fails,
  );
}

/* The one timer: it sleeps until the first cat that needs a new frame or a new step. If something goes wrong with one of
   them, all go on a moment later. */
function pump() {
  timer = 0;
  if (paused) return;
  try {
    everybody();
  } catch (error) {
    clearTimeout(timer);
    timer = setTimeout(pump, OOPS);
    throw error;
  }
}
const OOPS = 1000; // ms
const patience = (times) => OOPS * 2 ** Math.min(times, 3); // until a picture is asked for again that was asked for in vain so many times before

function everybody() {
  const now = performance.now();
  if (ratio !== devicePixelRatio) rescales();
  let soon = Math.min(frolic(now), gambol(now));
  filming = [...cats.values()].some((cat) => cat.pic.film);
  for (const cat of [...cats.values()]) {
    if (cat.wake <= now + 2) cat.tick(now);
    if (cat.news && cat.news <= now + 2) [cat.news, crowded] = [0, true]; // its tag has been there for long enough
    soon = Math.min(soon, cat.wake, cat.news || Infinity);
  }
  if (mugs.size) soon = Math.min(soon, minds(now));
  if (calm && rod?.kind === 'ball' && !rod.inhand) { // the cat that was asked puts it away when its time is over, unless it was called away
    const until = rod.thrown + PLAYED + 1000;
    if (now > until) quit('done', now);
    else soon = Math.min(soon, until + 1);
  }
  if (vacant && things.size) {
    heed(now);
    for (const cat of cats.values()) soon = Math.min(soon, cat.wake);
  }
  if (crowded) {
    spread();
    if (last && !near && under(last.x, last.y, now, true)) { // a pointer that holds still is not heard of again, and somebody has sat down under it
      point(last);
      soon = 0; // what that changed is to be seen
    }
  }
  clearTimeout(timer); // somebody may have poked it meanwhile
  if (soon < Infinity) timer = setTimeout(pump, Math.max(16, soon - performance.now()));
}

function poke() {
  clearTimeout(timer);
  timer = paused ? 0 : setTimeout(pump, 0);
}

/* The one thing that runs every frame, and only while a cat swings in the hand or falls, or there is a game. */
function fly() {
  if (!flying && !paused) flying = requestAnimationFrame(flight);
}

function flight() {
  flying = 0;
  try {
    airborne();
  } catch (error) {
    setTimeout(fly, OOPS);
    throw error;
  }
}

function airborne() {
  const now = performance.now();
  let more = false;
  let down = false;
  if (!carried && last && [...cats.values()].some((cat) => cat.hung?.air)) point(last); // a cat flies past a pointer that holds still
  for (const cat of [...cats.values()]) {
    if (cat.arc) {
      if (glide(cat, now)) more = true;
      else down = true;
      continue;
    }
    if (!cat.hung || cat.hung.still) continue;
    if (cat.sway(now)) more = true;
    else if (!cat.hung) down = true;
  }
  if ((pack.size || spraying() || (rod && !calm)) && romp(now)) more = true; // a toy moves, and its time runs, with nobody after it too
  if (down) {
    poke();
    point(last); // the pointer may be on the cat that just landed
  }
  if (more) fly();
}

/* The cat of a session, a new one if it has none, is told what there is to say. */
function greets(s) {
  if (!cats.has(s.id)) cats.set(s.id, new Cat(s.id, s.state, s));
  const cat = cats.get(s.id);
  [cat.kin, cat.child] = [s.kin || '', Boolean(s.child)];
  if (cat.state === 'gone' && cat.home !== within(cat.home)) { // it was on its way out when the screen got narrower, and comes back
    seats.delete(cat.slot);
    seat(cat);
    seats.add(cat.slot);
  }
  remains(cat);
  cat.label(s);
  const { self } = cat;
  if (self.id && !family.cats.includes(self)) setTimeout(() => (relieves(cat, self), saves())); // it was sent away on its way out: somebody else has that session now
  else if (cat.stale) setTimeout(() => redress(cat)); // or changed
}

/* The sessions changed: new ones get a cat, the others change what they do, and the missing ones leave. Their agents come
   once everybody else has a seat. */
function apply(list) {
  const here = new Set(list.map((s) => s.id));
  expected = [...here];
  departs(here);
  errands = list.filter((s) => s.aide);
  list = list.filter((s) => !s.aide);
  coming = list.filter((s) => lairs[s.id] && !cats.has(s.id) && asPlaced(lairs[s.id][0])).map(({ id }) => ({ id, coat: '', home: placedAt(lairs[id][0]) }));
  for (const { id } of list) if (cats.get(id)?.state === 'gone') returning.add(cats.get(id));
  together(list).forEach(greets);
  coming = [];
  for (const s of [...list].sort((a, b) => RANKS.indexOf(b.state) - RANKS.indexOf(a.state))) cats.get(s.id).set(s.state); // those who go first onto the tower first
  returning.clear();
  if (things.size) {
    vacant = true;
  }
  for (const [id, cat] of cats) if (!here.has(id)) cat.set('gone');
  tends(true);
  saves();
  if (paused) vanish();
  if (menu && menu.cat.state === 'gone') shut('gone');
  if (rod && rod.cat.state === 'gone' && !housed(rod.cat)) quit('gone', performance.now()); // a cat of the house plays to the end
  for (const cat of [...pack]) if (cat.state === 'gone' && !housed(cat)) retire(cat, performance.now()); // it leaves from where it is
  poke();
}

/* Nobody sees the strip, and no timer runs: a cat whose session is over is gone at once. It would only be on its way out
   when the strip is seen again, with everybody else who left meanwhile. */
function vanish() {
  for (const cat of [...cats.values()]) if (cat.state === 'gone') cat.gone();
}

function say(what) {
  if (logging) invoke('note', { text: JSON.stringify(what) });
}

/* With PURRLORD_LOG set, every few seconds: what each cat shows and where, read back from the page itself. */
function report() {
  const shown = [...cats.values()].map((c) => {
    const box = c.pic.getBoundingClientRect();
    const tag = c.tag.getBoundingClientRect();
    return { coat: c.coat, state: c.state, says: [c.what.textContent, c.who.textContent], tag: [Math.round(tag.x), Math.round(tag.y), Math.round(tag.width), Math.round(tag.height)], move: c.move, frame: c.frame, x: Math.round(box.x + box.width / 2), top: Math.round(box.y), bottom: Math.round(box.bottom), w: box.width, h: box.height };
  });
  say({ strip: [width(), window.innerHeight], sharp: devicePixelRatio, hidden: document.hidden, cats: shown });
}

/* The seats moved (the screen changed size, or they were put back): everyone who is sitting moves with them. */
function reseat() {
  const now = performance.now();
  const out = new Set([...cats.values()].filter((cat) => Math.abs(cat.x - cat.home) > 3)); // these go to their seats by themselves
  const were = new Map([...cats.values()].map((cat) => [cat, cat.home]));
  if (menu) shut('resize'); // it would stay where its cat was, perhaps beyond the edge
  fit();
  replaceThings();
  seatAll();
  for (const cat of cats.values()) {
    const walking = cat.step && cat.step.to != null;
    const edge = cat.comes ? width() + EDGE : width() - NEAR;
    if (!cat.on && !cat.arc && !cat.up && !cat.held && !cat.hung && !cat.sport && cat.state !== 'gone') { // away from its seat, where the screen no longer is
      if (!walking) cat.x > edge && cat.put((cat.x = edge));
      else if (cat.step.to > width() || cat.where(now) > edge) ends(cat, Math.min(cat.where(now), edge), now);
    }
    if (cat.place || cat.arc || cat.up) continue; // it is on the furniture, or on its way
    if (walking && (cat.state === 'rest' || cat.state === 'wait') && cat.home !== were.get(cat)) again(cat, now); // it was on its way to the old seat, and would stay there
    const roaming = !calm && (out.has(cat) || (ROAMS.has(cat.coat) && cat.state === 'work'));
    const playing = ['play', 'nip', 'water', 'home'].includes(cat.busy);
    if (playing && cat.prop) cat.prop.style.transform = `translate3d(${Math.round(cat.home)}px,0,0)`; // what it sat at is at its seat, and it runs back there
    if (cat.state === 'gone' || cat.held || cat.hung || walking || roaming || playing) continue; // its next trip goes to the new seat
    cat.x = cat.home;
    cat.put(cat.x);
    if (cat.prop) cat.prop.style.transform = cat.el.style.transform; // what it sits at comes along
  }
}
window.addEventListener('resize', () => {
  rescales(); // those that hold still too
  reseat();
});

/* Another place for all of them was chosen: seats and furniture that were moved by hand are forgotten, and everybody goes to its new
   one, a kitten after its parent. Who is on the furniture or in a game goes there when it is done with that. */
function shifts(to, now) {
  if (!SPREADS[to]) return;
  flank = to;
  forgets();
  replaceThings(true); // the furniture goes along
  yields(now);
  const were = new Map([...cats.values()].map((cat) => [cat, cat.home]));
  for (const cat of cats.values()) {
    if (little(cat) || cat.state === 'gone') continue;
    seats.delete(cat.slot);
    cat.slot = null;
  }
  vacant = true;
  const there = calm || paused; // at once: nobody is to run, or nobody sees it
  if (there) reseat();
  else {
    fit();
    seatAll();
  }
  for (const cat of cats.values()) {
    if (cat.home === were.get(cat) || cat.state === 'gone' || cat.place || cat.up) continue;
    if (there && cat.x !== cat.home && !cat.held && !cat.hung && !cat.arc && !cat.sport && !cat.busy) cat.put((cat.x = cat.home)); // one that goes about would not go there by itself
    if (!there || cat.x !== cat.home || ROAMS.has(cat.coat)) again(cat, now);
  }
  poke();
}

/* The cat at a point of the strip: on the part of its picture that is cat, or on its tag. A tag that is all there only
   because the pointer is on its cat is in front of everything. It stays while the pointer goes from the cat to it, and
   where it is when it is cut down: or it would come and go under a pointer that holds still. `stays`: only one that is not
   on its way somewhere. When it was the cat that came to the pointer, a press while it walks past is meant for what is
   behind it. */
function under(x, y, now, stays) {
  return (!stays && flown(x, y)) || beneath(x, y, now, stays);
}

/* The cat in the air that the pointer can catch: it is fast, so near it counts, and near where it was a moment ago or will be
   in one, `ahead` seconds from now at most. One that is being put down on the furniture is as good as there. */
function flown(x, y, ahead = NEARLY[2]) {
  let [found, best] = [null, SNATCH];
  for (const cat of cats.values()) {
    const a = cat.hung?.air;
    if (!a || a.place || a.down != null || cat.state === 'gone') continue;
    for (let t = -NEARLY[0]; t <= ahead + 0.001; t += 0.02) {
      const [cx, ch] = [clamp(a.cx + a.vx * t, a.left, a.right), Math.max(a.floor, a.ch + a.vh * t - (FALL * t * t) / 2)];
      const off = Math.hypot(x - cx, over(y) - ch);
      if (off < best) [found, best] = [cat, off];
    }
  }
  return found;
}

function beneath(x, y, now, stays) {
  const paws = window.innerHeight - GROUND;
  const front = ({ sport, coat }) => (sport ? 1 + young(coat) : 0); // as in cats.css
  let [found, held] = [null, null];
  for (const cat of cats.values()) {
    if (cat.state === 'gone' || !cat.move || cat.hung || cat.arc || cat.busy === 'home' || (cat.sport && cat.sport.air)) continue; // nobody is caught in a jump, or running back from a game; for one that was thrown see `flown`
    if (stays && (cat.sport || (cat.queued ?? cat.step)?.to != null)) continue;
    const m = MOVES[cat.move];
    const at = cat.where(now);
    const off = Math.abs(x - at);
    const foot = paws - cat.up;
    const onCat = off <= m.w * GRIP && y >= foot - m.tall[cat.frame] - 4 && (!cat.up || y <= foot + 4);
    const box = cat.tagBox();
    const [tx, th] = [x - at + cat.x, paws - y]; // the box is where the cat was put
    const on = (each) => Boolean(each) && tx >= each.left && tx <= each.right && th >= each.low - 4 && th <= each.high;
    if (cat.peeks) {
      if (on(box)) return cat;
      const up = off <= m.w * GRIP + SLACK && th >= cat.up - 4 && th <= box.high;
      const across = cat.side && on({ ...box, left: Math.min(box.left, cat.x), right: Math.max(box.right, cat.x) });
      if (up || across || on(cat.footprint())) held = cat;
    }
    if ((onCat || on(box)) && !(found && front(found) > front(cat))) found = cat; // of two that are as far in front the one drawn last is on top
  }
  return found || held;
}

/* The strip lets clicks through, so it does not hear the pointer; the other side says where it is. When it comes
   to a cat the strip is told to take clicks, and when it leaves, to let them through again. */
const over = (y) => window.innerHeight - GROUND - y; // how high over the ground a point of the strip is

/* The pointer is on this now, or on nothing. The tag of a cat it comes to or leaves may be another one then. All of them
   are looked at: after a menu or a toy nobody knows any more which cat the pointer was on. */
function eye(one) {
  if (one === near) return;
  near = one;
  clearTimeout(dwells);
  const now = performance.now();
  const wrong = (cat) => {
    const [form, peeks] = cat.meant(now);
    return form !== cat.form || peeks !== cat.peeks || (cat === near ? cat.berth?.terse : cat.berth?.open);
  };
  if (![...cats.values()].some(wrong)) return;
  crowded = true;
  poke();
}

/* The pictures a cat is taken up in are read when the pointer has been on it for a moment, and not when it only goes past, or at
   once with a press. */
const DWELL = 130; // ms
let dwells = 0; // the timer of that
function gripped(cat) {
  for (const each of grips(cat.coat)) warm(each);
}

function point(at) {
  last = at;
  if (carried) return void (at && carried.carry(at.x, over(at.y), performance.now()));
  if (hauled) return void (at && haulThing(at.x));
  if (pressed) return; // the press itself says how it goes on
  if (rod && rod.inhand) return void (at && moveBall(at.x, over(at.y)));
  if (rod && rod.kind !== 'ball' && !menu) return (rod.kind === 'spray' ? wield : wave)(at, performance.now());
  if (menu) return browse(at, performance.now());
  const cat = at && !paused ? (atBall(at.x, at.y) && rod) || (atNip(at.x, at.y) && nip) || under(at.x, at.y, performance.now()) || (things.size ? thingAt(at.x, at.y) : null) : null;
  if (cat === near) return void (cat?.coat && !cat.hung && rub(cat, at.x, performance.now()));
  eye(cat);
  if (cat?.coat && !cat.hung) greet(cat, performance.now());
  stage.classList.toggle('reach', Boolean(cat));
  if (cat?.coat) dwells = setTimeout(() => gripped(cat), DWELL);
  invoke('grab', { on: Boolean(cat), carrying: false });
}

/* A cat's menu. The right button on a cat asks what to do with it. Each choice is a picture, and its name is there only for
   a screen reader. What belongs together stands together, with a hairline between the groups. The menu comes up by the pointer and over it,
   because under it is the ground. While it is up the strip takes clicks wherever the pointer
   goes. It is put away by choosing, by a press anywhere else, by the pointer leaving the strip, or by its staying
   off the menu and off the cat for a while. A cat in hand or in the air is not asked, and neither is one that is
   running back from a game. */
/* Which choice a point is on. Between two of them it is on the nearer one: a press anywhere on the menu chooses, but not on
   the line that only tells something. */
function row(x, y) {
  const [dx, dy] = [x - menu.left, y - menu.top];
  if (dx < 0 || dx >= menu.w || dy < 0 || dy >= menu.h) return -1;
  if (menu.mute && dy >= menu.mute[0] && dy < menu.mute[1]) return -1;
  const off = menu.rows.map(({ box: [l, t, w, h] }) => Math.hypot(Math.max(l - dx, 0, dx - l - w), Math.max(t - dy, 0, dy - t - h)));
  return off.lastIndexOf(Math.min(...off)); // the settings are on the line of the name, which leads to the profile
}
/* One choice: a picture, what it is called, and whether that is how things are now. */
function choice(kind, name, now, ...pictures) {
  const el = document.createElement('div');
  el.className = `choice as-${kind}${now ? ' now' : ''}`; // the toys themselves are called laser, ball and so on
  el.role = now == null ? 'menuitem' : 'menuitemradio';
  if (now != null) el.ariaChecked = String(now);
  el.ariaLabel = name;
  el.append(...pictures);
  return el;
}
const icon = (of = '') => Object.assign(document.createElement('i'), { className: `icon ${of}`.trim() });

/* All that can be done with this cat, group by group. The faces are those of kittens while it is one. The last choice shows
   it at both ages, and an arrow to the one it will be. */
function offered(cat, all) {
  const [baby, coat] = [young(cat.coat) ? 'baby' : '', grown(cat.coat)];
  const pictures = {
    pet: () => [icon(), meter(cat)],
    age: () => [icon(`${coat} ${baby}`.trim()), Object.assign(document.createElement('i'), { className: 'turns' }), icon(baby ? coat : `${coat} baby`)],
  };
  const there = (kind) => (kind === 'profile' ? shelf && cat.self.id : kind === 'settings' ? opens : kind === 'go' ? !housed(cat) : kind === 'age' ? !cat.aide : kind !== 'photo' || snaps); // an agent never has a seat of its own
  return Object.entries(GROUPS).map(([group, kinds]) => [group, kinds.filter(there)]).filter(([, kinds]) => kinds.length).flatMap(([group, kinds]) => {
    const el = document.createElement('div');
    el.className = `group ${group}`;
    el.role = 'group';
    all.append(el);
    if (group === 'names') el.append(Object.assign(document.createElement('span'), { className: 'called', textContent: cat.self.name }));
    if (group === 'natures') all.append(Object.assign(document.createElement('p'), { className: 'does', textContent: manner(cat.nature, baby) }));
    return kinds.map((kind) => {
      if (NATURES[kind] || kind === 'profile') {
        const made = choice(kind, WORDS[kind], kind === 'profile' ? null : kind === cat.nature, Object.assign(document.createElement('span'), { textContent: WORDS[kind] }));
        el.append(made);
        return { kind, el: made, at: kind === 'profile' ? el : made }; // its name leads to its profile too
      }
      const face = FACES.includes(kind);
      const name = WORDS[kind === 'age' ? (baby ? 'older' : 'younger') : kind];
      const made = choice(kind, name, face ? kind === coat : null, ...(pictures[kind] || (() => [icon(face ? `${kind} ${baby}`.trim() : '')]))());
      el.append(made);
      return { kind, el: made };
    });
  });
}

/* Under the natures there is what the one the pointer is on makes of a cat, or else the one it has. Kittens of some do something else. */
const manner = (nature, baby) => (baby && WORDS[`${nature}-kit-does`]) || WORDS[`${nature}-does`];
const teller = (el) => [...el.children].find((each) => each.className === 'does');
function tells() {
  const kind = menu.rows[menu.on]?.kind;
  const line = menu.cat.coat && teller(menu.el);
  if (line) line.textContent = manner(Object.hasOwn(NATURES, kind) ? kind : menu.cat.nature, young(menu.cat.coat));
}

/* The pictures of a game are read when the pointer comes to the toy in the menu, and not with the menu: there are many of them,
   and most who open it want something else. Those of the others are read as they join in. */
function fetches(cat, kind) {
  if (!TOYS.includes(kind)) return;
  if (kind === 'spray') douses(cat);
  if (kind === 'spray' && (young(cat.coat) || !likesWater(cat))) return; // it does not go after that one
  for (const name of [...(kind === 'rod' && MOVES.toy ? ['toy'] : []), ...kit(cat.coat)]) warm(name);
}

const around = (x, y) => x >= menu.left - ROOM && x < menu.left + menu.w + ROOM && y >= menu.top - ROOM && y < menu.top + menu.h + ROOM;

function ask(x, y, now) {
  if (rod && rod.kind !== 'ball' && !(spraying() && (menu || under(x, y, now)))) quit('press', now); // any press puts the toy away, but one that asks a cat with the bottle out
  if (menu && row(x, y) >= 0) return; // the right button on the menu itself
  const cat = carried || paused ? null : beneath(x, y, now);
  const thing = cat || carried || paused || !things.size ? null : thingAt(x, y);
  if (menu && menu.cat === (cat || thing) && Math.hypot(menu.at[0] - x, menu.at[1] - y) < 4) return; // one press asks twice, as a button and as a menu event, and not quite at the same spot
  if (menu) shut('asked');
  say({ ask: [Math.round(x), Math.round(y)], on: cat ? cat.id : thing ? thing.kind : null });
  if (!cat && !thing) return;
  clearTimeout(dwells); // nobody is taken up now
  const el = document.createElement('div');
  el.className = 'menu';
  el.role = 'menu';
  const rows = thing ? showcase(thing, el) : offered(cat, el);
  stage.append(el);
  const [w, h] = [el.offsetWidth, el.offsetHeight];
  if (cat) warm(take(`${cat.coat}-pet`) || finest(`${cat.coat}-pet`)); // by the time it is chosen this has been read; after the pictures on the choices, which it is laid out with
  const left = clamp(x + 4 + w > width() - 4 ? x - 4 - w : x + 4, 4, Math.max(4, width() - 4 - w)); // right of the pointer, or left of it at the edge of the screen
  const top = Math.max(4, y - 4 - h);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  for (const r of rows) {
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = r.at || r.el;
    r.box = [offsetLeft, offsetTop, offsetWidth, offsetHeight];
  }
  const line = cat && teller(el);
  const mute = line && [line.offsetTop, line.offsetTop + line.offsetHeight];
  // A piece of furniture has one too. In a low introduction not all of the choices are shown, see try.css.
  menu = { cat: cat || thing, el, rows: rows.filter(({ box }) => box[2]), left, top, w, h, mute, at: [x, y], on: -1, off: null };
  eye(menu.cat);
  stage.classList.remove('reach');
  stage.classList.remove('sprays');
  if (spraying()) eases(rod);
  invoke('toy', { on: true }); // the mark on its choices goes with the hand, as a toy does
  invoke('grab', { on: true, carrying: false });
  sobered(cat, now);
}

/* The pointer moves while the menu is up: the choice under it is marked. Off the strip the menu goes at once, because
   the other side lets clicks through there. Off the menu and off its cat for a while, it goes too. */
function browse(at, now) {
  if (!at || paused) return shut('left');
  const on = row(at.x, at.y);
  if (on !== menu.on) {
    menu.rows.forEach((r, i) => r.el.classList.toggle('on', i === on));
    menu.on = on;
    if (menu.cat.coat) fetches(menu.cat, menu.rows[on]?.kind);
    tells();
  }
  if (on >= 0 || around(at.x, at.y) || (menu.cat.coat ? under(at.x, at.y, now) : thingAt(at.x, at.y)) === menu.cat) menu.off = null;
  else if (menu.off == null) menu.off = now;
  else if (now - menu.off > LINGER) shut('away');
}

function choose(kind, now) {
  const { cat } = menu;
  if (kind === 'settings') return void (invoke('choose', { what: kind }), shut(kind)); // before the menu goes: whoever was in front is not to come back over the window
  if (!cat.coat) return void (shut(kind), alter(cat, kind));
  const here = cats.get(cat.id) === cat && cat.state !== 'gone' && !cat.held && !cat.hung; // or it went meanwhile
  if (kind === 'profile') return void (cat.self.id && invoke('profile', { id: cat.self.id }), shut(kind)); // so is this one
  if (kind === 'photo') return void (shut(kind), photograph(cat)); // everybody goes on with what they are at
  if (here && kind !== 'go') alights(cat, now); // it was on its way up or down
  const again_ = spraying() && kind === 'spray';
  if (spraying()) quit(again_ ? 'again' : 'other', now); // chosen once more it is put away
  if (here && TOYS.includes(kind) && !again_) bait(cat, now, kind); // before the menu goes: the strip goes on taking clicks without a gap
  shut(kind);
  if (here && calm && rod?.cat === cat && kind !== 'go' && !TOYS.includes(kind)) quit('other', now); // with less movement it was the only one who looked at the ball
  if (here && kind === 'pet') {
    if (cat.sport) retire(cat, now, true);
    cat.treat(kind, now);
  }
  if (here && kind === 'nip') {
    if (rod) quit('other', now); // the ball was still out
    strew(cat, now);
  }
  if (kind === 'go') visit(cat);
  if (here && FACES.includes(kind)) swap(cat, kind, now);
  if (here && NATURES[kind]) tempers(cat, kind, now);
  if (here && kind === 'age') swap(cat, grown(cat.coat), now, !young(cat.coat));
  poke();
}

/* Puts the menu away. The click that asked for it is done with, so the keyboard goes back to whoever had it, and
   from here on the strip takes clicks only where the pointer is on a cat. */
function shut(why) {
  menu.el.remove();
  menu = null;
  say({ menu: why });
  if (!rod || rod.kind === 'ball') invoke('toy', { on: false }); // or the toy that was chosen needs it on
  if (!spraying()) invoke('back'); // with the bottle out the strip keeps the keyboard, for Escape
  near = undefined;
  point(last);
}

/* Hangs the toy out for a cat: under the pointer, on its string. From now until it is put away the strip takes
   clicks wherever on it the pointer is, and the other side says where the pointer is all over the strip. The cat
   that was asked goes after it at once, and the others as it comes near them. */
function bait(cat, now, kind = 'rod') {
  if (rod) quit('other', now); // the ball was still out
  if (nip) sweep('other', now);
  if (cat.sport) retire(cat, now, kind !== 'spray' || !young(cat.coat)); // a kitten goes on with what it does, see below
  fetches(cat, kind); // a finger comes to nothing in the menu before it chooses
  const [line, toy] = [document.createElement('div'), document.createElement('div')];
  line.className = kind === 'ball' ? 'spot' : 'line';
  const drawn = kind === 'rod' && MOVES.toy; // until one is drawn it is a plain feather, made in the style sheet
  toy.className = kind === 'rod' ? (drawn ? 'toy' : 'toy plain') : kind;
  if (drawn) {
    Object.assign(toy.style, { width: `${drawn.w}px`, height: `${drawn.h}px`, marginLeft: `${-drawn.w / 2}px`, backgroundSize: `${drawn.w * (drawn.n || 8)}px ${drawn.h}px` });
    wears(toy, 'sprites/toy.webp');
  }
  stage.append(...(kind === 'laser' || kind === 'spray' ? [toy] : [line, toy]));
  const wand = kind === 'rod' ? document.createElement('div') : null; // the string hangs from its end
  if (wand) [wand.className] = ['wand', stage.append(wand)];
  const [px, ph] = last ? [last.x, over(last.y)] : [cat.x, 2 * LINE];
  const [bx, bh] = [px, Math.max(LIES, kind === 'rod' ? ph - LINE : ph)];
  rod = {
    kind, cat, line, toy, wand, px, ph, nx: px, nh: ph, bx, bh, obx: bx, obh: bh, tilt: 0, ux: 0, uh: 0, sx: 0, speed: 0,
    frame: null, kept: 0, lies: 1, wx: 0, wy: 0, // which frame it is shown in, and what that goes by
    held: null, left: 0, free: 0, // the cat that has it in its paws, for how long yet, and how long nobody can catch it
    gone: null, moved: now, since: now, dull: false, idle: false, still: false, frames: 0,
    did: { join: 0, skid: 0, jump: 0, pounce: 0, bat: 0, catch: 0, miss: 0, top: 0 }, // how often each happened and how high the highest jump went, for the log
    turned: 0, sh: 0, inhand: false, thrown: now, // the ball
  };
  if (kind === 'ball') { // it is tossed to where there is more room; with less movement it is put down by the cat
    [rod.bx, rod.bh] = calm ? [within(cat.x + (cat.flip ? -44 : 44)), WOOL] : [clamp(px, WOOL, width() - WOOL), Math.max(WOOL, ph)];
    if (calm) [rod.obx, rod.obh] = [rod.bx, rod.bh];
    else fling(rod, (px < width() / 2 ? 1 : -1) * rand(420, 560), 260);
  }
  if (kind === 'spray') fill(rod, now);
  trace(rod);
  if (kind !== 'ball') [near, crowded] = [cat, true]; // all of a tag is not brought up by a toy
  stage.classList.remove('reach');
  say({ cat: cat.id, coat: cat.coat, treat: 'play' });
  if (kind === 'spray' && young(cat.coat)) near = null; // the bottle alone is nothing to a kitten: it goes on with what it does until it is hit
  else if (kind === 'spray' && (calm || !likesWater(cat))) shies(cat, rod, now);
  else if (calm) cat.tease(now);
  else {
    if (!flying) [going.t, going.owed] = [now, 0];
    for (const each of pack) [each.busy, each.sport.again] = ['play', true]; // still on the way back from the last game: they may turn round
    cat.join(now, 0.1);
  }
  say({ toy: 'out', kind, cat: cat.id });
  if (kind !== 'ball') { // for the ball the strip takes clicks only where the pointer is on it, or on a cat
    invoke('toy', { on: true });
    invoke('grab', { on: true, carrying: false });
  }
  fly();
}

/* The pointer moves while the toy is out: the top of the string goes after it. Off the strip the other side lets
   clicks through, and the toy goes up and away out of sight until the pointer is back. */
function wave(at, now) {
  const r = rod;
  const off = !at || paused;
  const [px, ph] = off ? [r.px, window.innerHeight + LINE] : [at.x, over(at.y)];
  if (off !== (r.gone != null)) {
    r.gone = off ? now : null;
    invoke('grab', { on: !off, carrying: false });
  } else if (px === r.px && ph === r.ph) return; // it is where it was
  [r.px, r.ph, r.moved] = [px, ph, now];
  if (!calm) {
    if (!flying) going.t = now; // nothing was worked out while everything was still
    r.still = false;
    return fly();
  }
  [r.nx, r.nh, r.bx, r.bh] = [px, ph, px, Math.max(LIES, r.kind === 'rod' ? ph - LINE : ph)]; // with less movement it hangs straight down and does not swing
  trace(r);
}

/* One step of the toy on its string. The top of the string goes after the pointer. The toy keeps the speed it had,
   is pulled down, and is held within the string's length of the top: so it lags, swings on, and drags along the
   ground when the pointer is low. In a cat's paws it goes where they go instead. */
function waft(r) {
  if (r.kind === 'ball') return bowl(r);
  if (r.kind === 'spray') return squirt(r);
  const near = 1 - Math.exp(-STEP * (r.kind === 'laser' ? 60 : SWAY)); // the dot of the laser is where the pointer is
  [r.ux, r.uh] = [((r.px - r.nx) * near) / STEP, ((r.ph - r.nh) * near) / STEP]; // how fast the top goes
  r.nx += r.ux * STEP;
  r.nh += r.uh * STEP;
  if (r.held) return;
  const keeps = 1 - (r.bh <= LIES ? SCUFF : LIGHT) * STEP;
  const [vx, vh] = [(r.bx - r.obx) * keeps, (r.bh - r.obh) * keeps];
  [r.obx, r.obh] = [r.bx, r.bh];
  r.bx += vx;
  r.bh += vh - DROOP * STEP * STEP;
  if (r.kind === 'laser') [r.bx, r.bh] = [r.nx, r.nh];
  const [dx, dh] = [r.bx - r.nx, r.bh - r.nh];
  const out = Math.hypot(dx, dh);
  if (out > LINE) [r.bx, r.bh] = [r.nx + (dx / out) * LINE, r.nh + (dh / out) * LINE]; // the string is taut
  if (r.bh < LIES) r.bh = LIES; // it lies on the ground
  r.sx += ((r.bx - r.obx) / STEP - r.sx) * 0.1; // how fast it goes sideways, and how fast at all: evened out, because it swings
  r.speed += (Math.hypot(r.bx - r.obx, r.bh - r.obh) / STEP - r.speed) * 0.1;
}

/* Which of its frames the toy is shown in: its feathers trail behind the way it goes, harder when it goes faster,
   spread when it is jerked back and close up when it is pulled along the string. Lying on the ground is drawn too.
   One stays up for a few frames of the screen, or it would flutter. */
const PLUME = { hangs: 0, right: [1, 2], left: [3, 4], spread: 5, pulled: 6, lies: 7 };

function plume(r) {
  if (r.bh <= LIES) return PLUME.lies;
  if (calm || r.held) return PLUME.hangs;
  const [vx, vy] = [(r.bx - r.obx) / STEP, (r.obh - r.bh) / STEP]; // right and down, as on the screen
  const [c, s] = [Math.cos(r.tilt), Math.sin(r.tilt)];
  const [across, along] = [vx * c + vy * s, vy * c - vx * s];
  const jerk = Math.hypot(vx - r.wx, vy - r.wy); // how much that changed since the last frame
  [r.wx, r.wy] = [vx, vy];
  if (jerk > 420) return PLUME.spread;
  if (along < -500 && Math.abs(across) < 500) return PLUME.pulled;
  if (Math.abs(across) < 160) return PLUME.hangs;
  return PLUME[across > 0 ? 'right' : 'left'][Math.abs(across) > 620 ? 1 : 0];
}

/* Draws the string from the pointer to the toy, and the toy on the end of it: hanging the way the string runs, or
   lying on the ground away from the pointer. */
function trace(r) {
  if (r.kind === 'ball') return spin(r);
  if (r.kind === 'spray') return mist(r);
  const floor = window.innerHeight - GROUND;
  if (r.kind === 'laser') return void (r.toy.style.transform = `translate(${r.bx.toFixed(1)}px,${(floor - r.bh).toFixed(1)}px)`);
  const [dx, dy] = [r.bx - r.nx, r.nh - r.bh];
  const turn = Math.atan2(dy, dx); // the way CSS turns: straight down is a quarter turn
  if (r.wand) r.wand.style.transform = `translate(${r.nx.toFixed(1)}px,${(floor - r.nh).toFixed(1)}px)${r.nx < WAND ? ' scaleX(-1)' : ''} rotate(${calm ? 0 : clamp(dx * 0.12, -14, 14).toFixed(1)}deg)`; // it gives a little with the pull
  r.line.style.transform = `translate(${r.nx.toFixed(1)}px,${(floor - r.nh).toFixed(1)}px) rotate(${turn.toFixed(3)}rad) scaleX(${(Math.hypot(dx, dy) / 100).toFixed(3)})`;
  const lie = r.bh <= LIES ? (dx < 0 ? 1.3 : -1.3) : turn - Math.PI / 2;
  r.tilt = calm ? lie : r.tilt + (lie - r.tilt) * 0.35;
  if (MOVES.toy) {
    const frame = plume(r);
    if (frame === r.frame) r.kept = 0;
    else if (r.frame == null || calm || frame === PLUME.lies || r.frame === PLUME.lies || ++r.kept > 3) {
      [r.frame, r.kept] = [frame, 0];
      r.toy.style.backgroundPositionX = `${-frame * MOVES.toy.w}px`;
    }
    if (r.frame === PLUME.lies) { // its bead is 6 points under the top of that frame and the feathers lie to the right of it
      if (Math.abs(dx) > 4) r.lies = dx < 0 ? -1 : 1;
      r.toy.style.transform = `translate(${r.bx.toFixed(1)}px,${(floor - r.bh - 6).toFixed(1)}px) scaleX(${r.lies})`;
      return;
    }
  }
  r.toy.style.transform = `translate(${r.bx.toFixed(1)}px,${(floor - r.bh).toFixed(1)}px) rotate(${r.tilt.toFixed(3)}rad)`;
}

/* Puts the toy away. The press that did it is done with, so the keyboard goes back to whoever had it, and from here
   on the strip takes clicks only where the pointer is on a cat. */
function stow(why) {
  const { kind, line, toy, wand, inhand, since, did, frames } = rod;
  if (wand) wand.remove();
  if (kind === 'spray') drain(rod);
  rod = null;
  if (kind === 'ball') { // it fades away where it lies
    for (const el of [line, toy]) el.classList.add('gone');
    setTimeout(() => [line, toy].forEach((el) => el.remove()), 400);
  } else [line, toy].forEach((el) => el.remove());
  say({ toy: why, kind, ms: Math.round(performance.now() - since), did, frames });
  if (inhand) {
    stage.classList.remove('carry');
    invoke('grab', { on: true, carrying: false });
  }
  if (kind !== 'ball') {
    invoke('toy', { on: false });
    invoke('back');
  }
  near = undefined;
  point(last);
}

/* Puts the toy away and sends the cats back. Each looks a moment longer where the toy was, its own while, and
   then goes to its seat: they do not all turn round at once. From here on they are not to be caught until they
   are back. When the strip is hidden, or less movement was just asked for, nobody runs: each is done at once.
   With less movement there is only the one cat, which stops where it is and turns to what comes next. */
function quit(why, now) {
  const { cat, kind } = rod;
  if (!paused && why !== 'calm') played(rod);
  for (const each of pack) {
    const b = each.sport;
    each.busy = 'home';
    if (b.mode !== 'home') [b.wait, b.t] = [rand(0.05, 0.9), 0];
    [b.home, b.again, b.owes] = [true, false, null];
    if (!b.air && b.mode !== 'home') b.mode = 'sit';
  }
  stow(why);
  if (kind === 'spray') dries(why, now);
  if (cat.sport || (kind === 'spray' && pack.size)) {
    if (paused || why === 'calm') for (const each of [...pack]) retire(each, now);
    else {
      if (!flying) going.t = now;
      fly();
    }
  } else if (kind !== 'spray' && cat.busy === 'play') { // or it was taken out of the game long ago
    cat.x = cat.where(now);
    cat.put(cat.x);
    cat.step = null;
    cat.next(now);
  }
  poke();
}

function pick(event) {
  const now = performance.now();
  const [x, y] = [event.clientX, event.clientY];
  const other = event.button === 2 || (event.button === 0 && event.ctrlKey); // the right button, or what a Mac takes for it
  if (rod && rod.kind !== 'ball' && !other && !menu) {
    event.preventDefault();
    if (spraying()) return event.button ? undefined : squeeze(event, now);
    return quit('press', now); // a press that puts the toy away does nothing else: nobody is picked up
  }
  if (menu) {
    event.preventDefault();
    const on = row(x, y);
    if (on >= 0 && event.button === 0 && !other) return choose(menu.rows[on].kind, now);
    if (on >= 0) return; // another button on the menu
    shut('elsewhere');
    if (!other) return; // a press that puts the menu away does nothing else
  }
  if (other) return ask(x, y, now);
  if (!event.button && !carried && atBall(x, y)) {
    event.preventDefault();
    stage.setPointerCapture?.(event.pointerId);
    return takeBall(x, y);
  }
  const cat = carried || event.button ? null : flown(x, y, NEARLY[1]) || beneath(x, y, now);
  say({ press: [Math.round(x), Math.round(y)], on: cat ? cat.id : null });
  const thing = !cat && !carried && !event.button && things.size ? thingAt(x, y) : null;
  if (thing) {
    event.preventDefault();
    stage.setPointerCapture?.(event.pointerId);
    return hold(thing, x);
  }
  if (cat?.hung) { // out of the air: there is no time to see whether it was a click
    event.preventDefault();
    eye(cat);
    clearTimeout(dwells);
    stage.setPointerCapture?.(event.pointerId);
    return takes(cat, x, y, now);
  }
  if (atNip(x, y) || (cat && cat.busy === 'nip')) {
    event.preventDefault();
    return sweep('press', now);
  }
  if (!cat) return;
  if (cat.sport) retire(cat, now); // out of a game with the ball
  event.preventDefault();
  eye(cat);
  clearTimeout(dwells);
  gripped(cat);
  hurries(grips(cat.coat)[0]); // it may hang in that one in a moment
  stage.setPointerCapture?.(event.pointerId);
  pressed = { cat, x, y, timer: setTimeout(lift, CLICK[0]) };
}

/* A piece of furniture is in hand. */
function hold(thing, x) {
  hauled = { thing, by: thing.x - x };
  stage.classList.add('hauls');
  invoke('grab', { on: true, carrying: true });
}

/* The press was held or the pointer moved with it: it was no click, and the cat comes along. */
function lift() {
  const { cat, x, y, timer } = pressed;
  clearTimeout(timer);
  pressed = null;
  if (cats.get(cat.id) !== cat || cat.state === 'gone' || cat.hung || paused) return; // it went meanwhile
  const thing = cat.on?.thing;
  if (thing?.glass && !cat.pours && over(y) < thing.h / 2) return hold(thing, x); // it is the bowl that is taken hold of down there, and the cat comes along in it
  if (cat.sport) retire(cat, performance.now(), true); // a game got hold of it meanwhile
  takes(cat, x, y, performance.now());
}

function takes(cat, x, y, now) {
  carried = cat;
  cat.pick(now, x, over(y));
  stage.classList.add('carry');
  invoke('grab', { on: true, carrying: true });
}

/* A click on a cat: the window its session runs in comes to the front. If the session has none, or it is not to be found,
   the cat's tag says so for a moment. A cat of the house has no session: it is petted, and the keyboard goes back to
   whoever had it. */
async function visit(cat) {
  if (housed(cat)) return fuss(cat, performance.now()), void invoke('back');
  sobered(cat, performance.now());
  say({ go: cat.id });
  sorry(cat, await invoke('go', { id: cat.id }));
}

/* The word for why its window did not come, or none if it did. It may have been asked for in the menu under the cat in the
   menu bar. */
function sorry(cat, word) {
  if (!word) return;
  clearTimeout(cat.sorry);
  cat.what.textContent = cat.sorrow = WORDS[word];
  cat.sorry = setTimeout(() => {
    cat.sorry = null;
    cat.lean(); // it says again what it said
    crowded = true;
    poke();
  }, SORRY);
  crowded = true; // all of its tag is to be there
  poke();
}

function drop(event) {
  if (pressed) {
    const { cat, timer } = pressed;
    clearTimeout(timer);
    pressed = null;
    if (event?.type !== 'pointercancel') visit(cat);
    return point(last);
  }
  if (rod && rod.inhand) return throwBall();
  if (spraying() && rod.on) return eases(rod);
  if (hauled) {
    setDown();
    stage.classList.remove('hauls');
    invoke('grab', { on: true, carrying: false });
    return poke();
  }
  if (!carried) return;
  try {
    carried.drop(performance.now());
  } finally { // whatever happens to it, the hand is empty: or nobody could be picked up any more
    carried = null;
    stage.classList.remove('carry');
    invoke('grab', { on: true, carrying: false }); // the pointer is still on it; when it leaves, point() lets go
    poke();
  }
}

/* The strip is taken away under the hand, and will not hear the button come up: what was in it is let go of. */
function empties() {
  if (pressed) clearTimeout(pressed.timer);
  pressed = null;
  drop();
}

stage.addEventListener('pointerdown', pick);
stage.addEventListener('pointermove', (event) => {
  if (pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > CLICK[1]) lift();
  const ball = rod && rod.inhand;
  const pours = spraying() && rod.on;
  if (menu) return browse((last = { x: event.clientX, y: event.clientY }), performance.now()); // where the web view hears this it is there before the other side says it
  if (!carried && !hauled && !ball && !pours) return;
  if (event.buttons === 0) return drop(); // the button came up somewhere the strip did not hear it
  if (hauled) return haulThing(event.clientX);
  if (ball) return moveBall(event.clientX, over(event.clientY));
  if (pours) return wield({ x: event.clientX, y: event.clientY }, performance.now());
  carried.carry(event.clientX, over(event.clientY), performance.now());
});
/* Less movement or all of it. The page marks itself for the style sheet and tells the menu, which then offers the
   other one. A cat that is in the air when this changes comes down the way it went up. */
function hush(less) {
  calm = less;
  stage.classList.toggle('calm', calm);
  stage.classList.toggle('lively', !calm);
  invoke('moving', { calm });
  say({ calm, system: SYSTEM.matches, chosen });
  if (rod) quit('calm', performance.now()); // a game is played one way or the other
  sweep('calm');
  if (calm) for (const cat of [...pack]) retire(cat, performance.now());
  if (calm) sobered(airing(), performance.now());
  if (calm) for (const cat of cats.values()) if (mugs.has(cat) || cat.on?.thing.ring || cat.on?.thing.glass || (cat.state === 'work' && ROAMS.has(cat.coat))) again(cat, performance.now()); // nobody runs in the wheel, shoves a mug or goes about at its work then, and one in the bowl holds still
  if (calm) for (const cat of cats.values()) { // and who is on its way is there
    if (cat.step?.to == null) continue;
    const now = performance.now();
    if (cat.state === 'gone') cat.script = leave(cat);
    ends(cat, cat.state === 'gone' ? cat.where(now) : cat.step.to, now);
  }
  vacant = true;
}

/* How much the tags say was chosen, in the menu or in the settings window. */
function voice(how) {
  level = ['full', 'mine', 'none'].includes(how) ? how : 'brief';
  stage.classList.toggle('bare', level === 'none');
  for (const cat of cats.values()) cat.sized = null; // there was nothing to measure while they were hidden
  crowded = true;
  poke();
}

stage.addEventListener('pointerup', drop);
stage.addEventListener('pointercancel', drop);
// The web view's own menu (Reload and the like) has no business on the strip: a cat's menu comes up instead. A
// press with the Control key held is a right click on a Mac, and may be heard of here only.
stage.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  ask(event.clientX, event.clientY, performance.now());
});

(async () => {
  fit();
  // Before anything is asked: the strip may be shown or hidden right after the answer.
  let [pause, heard] = [() => {}, false];
  await listen('curtain', (event) => {
    [onstage, heard] = [event.payload, true];
    pause();
  });
  const said = await invoke('hello');
  logging = said.log;
  speaks(said);
  chosen = said.calm ?? null;
  snaps = Boolean(said.photo);
  shelf = Boolean(said.profiles);
  opens = Boolean(said.settings);
  frugal = Boolean(said.lean);
  if (SPREADS[said.spread]) flank = said.spread;
  fit();
  voice(said.tags);
  hush(chosen ?? SYSTEM.matches);
  SYSTEM.addEventListener?.('change', () => {
    if (chosen == null) hush(SYSTEM.matches);
  });
  pause = () => {
    paused = !onstage || covered;
    if (paused && menu) shut('hidden');
    if (paused && rod) quit('hidden', performance.now());
    if (paused) sweep('hidden');
    if (paused) empties();
    if (paused) for (const cat of [...pack]) retire(cat, performance.now()); // on the way back from a game: there at once
    if (paused) sobered(airing(), performance.now());
    if (paused) vanish();
    poke();
    fly();
  };
  if (said.away && !heard) onstage = false; // it died while the strip was out of sight, and was loaded again
  if (!onstage) pause();
  document.addEventListener('visibilitychange', () => {
    covered = document.hidden;
    say({ covered });
    pause();
  });
  await listen('lean', (event) => {
    frugal = event.payload;
    say({ frugal });
  });
  await listen('cats', (event) => apply(event.payload));
  await listen('tags', (event) => voice(event.payload));
  await listen('words', (event) => speaks(event.payload));
  await listen('point', (event) => point(event.payload));
  await listen('amend', (event) => amends(event.payload));
  await listen('lost', empties);
  await listen('sorry', ({ payload: [id, word] }) => cats.has(id) && sorry(cats.get(id), word));
  await listen('photo', () => photograph());
  await listen('calm', (event) => hush((chosen = event.payload)));
  await listen('thing', (event) => furnish(event.payload));
  await listen('spread', (event) => shifts(event.payload, performance.now()));
  await listen('seats', () => {
    forgets();
    replaceThings(true);
    vacant = true;
    reseat();
  });
  furnish();
  apply(await invoke('cats'));
  if (logging) {
    setInterval(report, 3000);
    // Do frames come to this window at all, and how fast? A cat in hand is drawn by them.
    const t0 = performance.now();
    let n = 0;
    const count = () => (++n < 10 ? requestAnimationFrame(count) : say({ frames: n, ms: Math.round(performance.now() - t0) }));
    requestAnimationFrame(count);
  }
})();
