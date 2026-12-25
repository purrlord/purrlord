'use strict';
/* The ball of wool. It is thrown, bounces, rolls and comes to rest, and the cats nearest to it run after it and bat
   it on. The pointer can take it and throw it again as often as it likes: it goes on as fast as the hand went. Clicks
   beside it go through, as ever. When nobody has thrown it for a while it is gone, and the cats go back.

   It is a toy like the one on the string (see bait() in cats.js, and body() for the cats after it), and is kept in the
   same `rod`. This is read before cats.js and only uses what is in there once the page is up. */

const WOOL = 15; // points: from its middle to its edge
const PLAYED = 25000; // ms after it was last thrown until it is gone
const FALLS = 1700; // points a second a second
const BOUNCE = 0.55; // of its speed, up from the ground
const ROLLS = 420; // points a second a second: it slows down by this much as it rolls
const THROWN = [2000, 1300]; // points a second: no faster than this, sideways and up
const SWATS = [[300, 640], [60, 280]]; // how hard a cat bats it on, and how high
const KEEPS = 0.28; // how often a cat lies down on it for a moment instead
const STRAYS = 350; // points: it is batted back from further off than this
const AFTER = 3; // no more cats than this are after it at once

/* It goes off this fast, from where it is. */
const fling = (r, vx, vh) => void ([r.obx, r.obh] = [r.bx - vx * STEP, r.bh - vh * STEP]);

/* One step of the ball. In hand it goes where the pointer goes, and in a cat's paws where they go. */
function bowl(r) {
  if (r.inhand) {
    const near = 1 - Math.exp(-STEP * 40);
    [r.obx, r.obh] = [r.bx, r.bh];
    r.bx += (clamp(r.px, WOOL, width() - WOOL) - r.bx) * near;
    r.bh += (Math.max(WOOL, r.ph) - r.bh) * near;
  } else if (!r.held) {
    let [vx, vh] = [(r.bx - r.obx) / STEP, (r.bh - r.obh) / STEP];
    if (r.bh <= WOOL && vh <= 0) {
      vx -= Math.sign(vx) * Math.min(Math.abs(vx), ROLLS * STEP);
      const past = r.bx - within(r.bx);
      if (Math.abs(past) > 20) vx -= Math.sign(past) * 2 * ROLLS * STEP; // no cat goes that near to the edge: it rolls back to where they can get it
    } else vh -= FALLS * STEP;
    [r.obx, r.obh] = [r.bx, r.bh];
    let [x, h] = [r.bx + vx * STEP, r.bh + vh * STEP];
    const [low, high] = [WOOL, width() - WOOL];
    if (x < low || x > high) [x, vx] = [clamp(x, low, high), -vx * 0.6]; // the edge of the screen
    const top = window.innerHeight - GROUND - WOOL;
    if (h > top) [h, vh] = [top, 0];
    if (h < WOOL) [h, vh] = [WOOL, vh < -90 ? -vh * BOUNCE : 0];
    r.turned += (x - r.bx) / WOOL;
    [r.bx, r.bh] = [x, h];
    fling(r, vx, vh);
  }
  [r.ux, r.uh] = [(r.bx - r.obx) / STEP, (r.bh - r.obh) / STEP];
  [r.nx, r.nh] = [r.bx, r.bh]; // no string pulls it back
  r.sx += (r.ux - r.sx) * 0.1;
  r.sh += (r.uh - r.sh) * 0.1;
  r.speed += (Math.hypot(r.ux, r.uh) - r.speed) * 0.1;
}

/* A cat has got to it: it bats it on, mostly the way it faces, or lies down on it for a moment. True when it keeps it. */
function swat(cat, r) {
  const b = cat.sport;
  if (Math.random() < KEEPS) return true;
  r.did.bat++;
  const away = r.cat.home - r.bx; // too far from where the game began it is batted back
  const way = Math.abs(away) > STRAYS ? Math.sign(away) : b.face;
  fling(r, way * rand(...SWATS[0]), rand(...SWATS[1]));
  r.free = 0.3;
  if (!b.air) turn(b, 'grab', 0.16); // its paw is still out
  return false;
}

/* Draws it, and its shade on the ground. */
function spin(r) {
  const floor = window.innerHeight - GROUND;
  const off = Math.min(r.bh - WOOL, 240) / 300; // the higher, the smaller and fainter its shade
  r.toy.style.transform = `translate(${r.bx.toFixed(1)}px,${(floor - r.bh).toFixed(1)}px) rotate(${r.turned.toFixed(3)}rad)`;
  r.line.style.transform = `translate(${r.bx.toFixed(1)}px,${floor}px) scale(${(1 - off).toFixed(3)})`;
  r.line.style.opacity = (1 - off).toFixed(2);
}

const atBall = (x, y) => Boolean(rod) && rod.kind === 'ball' && Math.hypot(x - rod.bx, over(y) - rod.bh) <= WOOL + 5;

/* The pointer has taken it, out of a cat's paws too. */
function takeBall(x, y) {
  const r = rod;
  if (r.held) loose(r);
  r.inhand = true;
  stage.classList.add('carry');
  invoke('grab', { on: true, carrying: true });
  moveBall(x, over(y));
}

function moveBall(x, h) {
  const r = rod;
  const now = performance.now();
  [r.px, r.ph, r.moved, r.thrown] = [x, h, now, now];
  if (calm) { // it is only carried about
    [r.bx, r.bh] = [clamp(x, WOOL, width() - WOOL), Math.max(WOOL, h)];
    return spin(r);
  }
  if (!flying) going.t = now;
  fly();
}

/* Let go, it is thrown. With less movement it is put down where it is. */
function throwBall() {
  const r = rod;
  r.inhand = false;
  r.thrown = performance.now();
  stage.classList.remove('carry');
  invoke('grab', { on: true, carrying: false });
  if (calm) {
    r.bh = WOOL;
    spin(r);
  } else fling(r, clamp(r.sx, -THROWN[0], THROWN[0]), clamp(r.sh, -THROWN[1], THROWN[1]));
  say({ ball: [Math.round(r.sx), Math.round(r.sh)] });
  near = undefined;
  point(last);
}
