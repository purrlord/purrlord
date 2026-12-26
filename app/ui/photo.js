'use strict';
/* A photo of the cats, to show to somebody.

   It is no picture of the screen. The page draws once more what it shows, on a canvas of its own: so nothing of what is
   behind the cats can be on it, and the system has nothing to be asked for. Only what POSES and PARTS name is drawn. The tags
   are not among that and must never be, because they say what the sessions are called and what they ask. The only writing
   on it is the name of the app.

   The cats are as they are at that moment, in the same order and at the same height, but nearer to each other than on the
   screen: what is empty between them is cut out. Nothing of this runs until a photo is asked for, and nothing is kept of it
   afterwards.

   This is read before cats.js, and only uses what is in there once the page is up. */

const PRINT = [1600, 840]; // pixels: no wider for its height than what is shown uncut wherever people post pictures
const WALL = '#cdd5c4'; // a dull green, which none of the coats has and none of the furniture: all of them stand out from it
const SIGN = { text: 'Purrlord', size: 28, ink: 'hsl(24 30% 20% / 0.55)', off: 44 };
const MATS = [80, 64, 104]; // pixels left free at the sides, over them and under them
const MIDDLE = 0.53; // so far down is the middle of them where there is room
const LARGE = 3.4; // pixels a point at most: the films have one and a half, and any larger that is seen
const APIECE = 26; // points between two that stand apart
const ROUGH = 0.5; // pixels a point, to find out how far each reaches
const POSES = '.cat, .thing, .mug, .ball, .spot, .nip, .pouch'; // what stands on the strip by itself
const PARTS = '.body, .shade, .grip, .pic, .pic > img, .spine, .band, .veil, .part, .mug > *'; // and what of that is drawn
const NOTED = 4000; // ms: so long it says that there is a photo

let snaps = false; // photos can be kept: not in the introduction
let shelf = false; // there is a window that shows who lives here: neither in the introduction nor in the browser
let opens = false; // and one with the settings, to which the menus lead
let snapping = false; // one is being made
let noted = null; // what is said about the last one: { el, timer }

/* What there is to be on it, from the back to the front: the furniture, what lies about, and the cats that are on the strip. */
function posing() {
  const off = new Set([...cats.values()].filter((cat) => { const x = cat.where(performance.now()); return x < 0 || x > width(); }).map((cat) => cat.el));
  const all = [...stage.children].filter((el) => el.matches(POSES) && !off.has(el));
  const deep = new Map(all.map((el) => [el, Number(getComputedStyle(el).zIndex) || 0]));
  return all.sort((a, b) => deep.get(a) - deep.get(b));
}

const sheetOf = (style) => /url\("?([^")]+)"?\)/.exec(style.backgroundImage)?.[1];
const drawnOf = (el) => [el, ...[...el.children].filter((kid) => kid.matches(PARTS)).flatMap(drawnOf)];

/* The pictures these are made of, read: address -> the picture, or null where there is none. A film is there already, in its
   layer. By the time they have been read the cats may be shown in others: so it looks again until none is missing. */
async function plates() {
  const read = new Map();
  for (let tries = 0; tries < 8; tries++) {
    const missing = new Set(posing().flatMap(drawnOf).map((el) => sheetOf(getComputedStyle(el))).filter((src) => src && !read.has(src)));
    if (!missing.size) break;
    await Promise.all([...missing].map((src) => {
      const img = new Image();
      img.src = src;
      return img.decode().then(() => read.set(src, img), () => read.set(src, null));
    }));
  }
  return read;
}

/* Draws an element and what is in it where the page has them, by the same styles and in the same steps as the browser. */
function exposes(g, el, read, dim = 1) {
  const s = getComputedStyle(el);
  const light = dim * Number(s.opacity);
  if (s.display === 'none' || !light) return;
  const list = (value) => (!value || value === 'none' ? [] : value.split(' ').map((each) => parseFloat(each) || 0));
  const [left, top, w, h] = [s.left, s.top, s.width, s.height].map((each) => parseFloat(each) || 0);
  const [ox = 0, oy = 0] = list(s.transformOrigin);
  const [tx = 0, ty = 0] = list(s.translate);
  const [kx = 1, ky = kx] = list(s.scale);
  const [, turned] = /^matrix\((.+)\)/.exec(s.transform) || [];
  g.save();
  g.translate(left + ox + tx, top + oy + ty);
  g.scale(kx, ky);
  if (turned) g.transform(...turned.split(',').map(Number));
  g.translate(-ox, -oy);
  const [, corners] = /^polygon\((.+)\)/.exec(s.clipPath) || [];
  if (corners) cuts(g, corners.split(',').map((at) => at.trim().split(' ').map((v, i) => (v.endsWith('%') ? (parseFloat(v) / 100) * [w, h][i] : parseFloat(v)))));
  if (s.visibility !== 'hidden') {
    g.globalAlpha = light;
    const sheet = read.get(sheetOf(s));
    if (el.matches('img')) g.drawImage(el, 0, 0, w, h);
    else if (el.matches('.shade, .spot')) dims(g, w, h);
    else if (sheet) pastes(g, s, sheet, w, h);
  }
  if (s.overflow === 'hidden') cuts(g, [[0, 0], [w, 0], [w, h], [0, h]]);
  for (const kid of el.children) if (kid.matches(PARTS)) exposes(g, kid, read, light);
  g.restore();
}

function cuts(g, corners) {
  g.beginPath();
  corners.forEach((at, i) => (i ? g.lineTo(...at) : g.moveTo(...at)));
  g.closePath();
  g.clip();
}

/* The part of its sheet that an element shows. */
function pastes(g, s, sheet, w, h) {
  const each = (value, whole) => (value.endsWith('%') ? (parseFloat(value) / 100) * whole : parseFloat(value) || 0);
  const [wide, high = wide] = s.backgroundSize.split(' ');
  g.save();
  cuts(g, [[0, 0], [w, 0], [w, h], [0, h]]);
  g.drawImage(sheet, each(s.backgroundPositionX, 0), each(s.backgroundPositionY, 0), each(wide, w), each(high, h));
  g.restore();
}

/* The shade under a cat. */
function dims(g, w, h) {
  g.save();
  g.translate(w / 2, h / 2);
  g.scale(w / 2, h / 2);
  const fades = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  fades.addColorStop(0, 'rgba(14, 19, 27, 0.3)'); // --shade
  fades.addColorStop(1, 'rgba(14, 19, 27, 0)');
  g.fillStyle = fades;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

/* How far each of them reaches, in points: from the left of the strip, and up from the ground. It is drawn small and looked
   at. Null when nothing of it is to be seen. */
function reaching(el, read, g, [w, h]) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.scale(ROUGH, ROUGH);
  exposes(g, el, read);
  const { data } = g.getImageData(0, 0, w, h);
  let [left, right, top] = [w, -1, h];
  for (let y = 0, i = 3; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      if (data[i] < 100) continue; // the shade is thinner than that
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
    }
  }
  return right < 0 ? null : { left: left / ROUGH, right: (right + 1) / ROUGH, high: window.innerHeight - GROUND - top / ROUGH, alive: el.matches('.cat, .mug'), els: [el] };
}

/* Where each goes on the photo. What overlaps stays together, and what is empty between them and the next is cut out. The
   cats and the furniture they are at say how large it all is. Furniture nobody is at is there only if there is room left for
   it, what is nearest to a cat first: the cats are never smaller for it. */
function framed(all) {
  const groups = [];
  for (const one of [...all].sort((a, b) => a.left - b.left)) {
    const near = groups.at(-1);
    if (!near || one.left >= near.right) groups.push({ ...one });
    else Object.assign(near, { right: Math.max(near.right, one.right), high: Math.max(near.high, one.high), alive: near.alive || one.alive, els: [...near.els, ...one.els] });
  }
  const gaps = (list) => list.map(({ left }, i) => (i ? Math.min(APIECE, left - list[i - 1].right) : 0));
  const spans = (list) => [list.reduce((sum, { left, right }) => sum + right - left, gaps(list).reduce((a, b) => a + b, 0)), Math.max(...list.map(({ high }) => high))];
  const [side, over, under] = MATS;
  const room = [PRINT[0] - 2 * side, PRINT[1] - over - under];
  let there = groups.filter(({ alive }) => alive);
  const size = Math.min(LARGE, ...spans(there).map((each, i) => room[i] / each));
  const off = (one) => Math.min(...groups.filter(({ alive }) => alive).map((each) => Math.max(one.left - each.right, each.left - one.right)));
  for (const one of groups.filter(({ alive }) => !alive).sort((a, b) => off(a) - off(b))) {
    const more = groups.filter((each) => each === one || there.includes(each));
    if (spans(more).every((each, i) => each * size <= room[i] + 0.01)) there = more;
  }
  const [wide, high] = spans(there);
  const base = Math.min(PRINT[1] - under, MIDDLE * PRINT[1] + (high * size) / 2);
  const at = new Map(); // where the left edge of the strip would be for each
  let x = (PRINT[0] - wide * size) / 2;
  gaps(there).forEach((gap, i) => {
    const { left, right, els } = there[i];
    x += gap * size;
    for (const el of els) at.set(el, x - left * size);
    x += (right - left) * size;
  });
  return { size, at, up: base - (window.innerHeight - GROUND) * size };
}

/* The photo, on a canvas. Null when no cat is there to be seen. */
async function develops() {
  const read = await plates();
  // From here on in one go: the cats do not move meanwhile.
  const poses = posing();
  const small = document.createElement('canvas');
  const room = [Math.ceil(width() * ROUGH), Math.ceil(window.innerHeight * ROUGH)];
  [small.width, small.height] = room;
  const rough = small.getContext('2d', { willReadFrequently: true });
  const all = poses.map((el) => reaching(el, read, rough, room)).filter(Boolean);
  small.width = small.height = 0; // or it would be held for a while yet
  if (!all.some(({ alive }) => alive)) return null;
  const { size, at, up } = framed(all);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = PRINT;
  const g = canvas.getContext('2d');
  g.fillStyle = WALL;
  g.fillRect(0, 0, ...PRINT);
  g.imageSmoothingQuality = 'high';
  for (const el of poses) {
    if (!at.has(el)) continue;
    g.setTransform(size, 0, 0, size, at.get(el), up);
    exposes(g, el, read);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.fillStyle = SIGN.ink;
  g.font = `600 ${SIGN.size}px ${getComputedStyle(document.documentElement).getPropertyValue('--font')}`;
  g.textAlign = 'right';
  g.fillText(SIGN.text, PRINT[0] - SIGN.off, PRINT[1] - SIGN.off);
  return canvas;
}

/* Takes a photo, has the other side keep it, and says so. From a cat's menu that is said over this cat, and otherwise over
   the one in the middle. */
async function photograph(cat) {
  if (!snaps || snapping) return;
  snapping = true;
  try {
    const canvas = await develops();
    if (!canvas) return notes(cat, WORDS['photo-none']);
    const file = await new Promise((done) => canvas.toBlob(done, 'image/png'));
    canvas.width = canvas.height = 0;
    const clock = new Date();
    const taken = new Date(clock - clock.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '.');
    const copied = await invoke('photo', new Uint8Array(await file.arrayBuffer()), { headers: { taken } });
    say({ photo: file.size, copied });
    notes(cat, WORDS['photo-done'], WORDS[copied ? 'photo-copied' : 'photo-at']);
  } catch (error) {
    say({ photo: String(error) });
    notes(cat, WORDS['photo-lost']);
  } finally {
    snapping = false;
  }
}

/* Two lines over a cat for a moment, clear of the tags there. */
function notes(cat, ...lines) {
  if (noted) unnotes();
  const here = [...cats.values()].filter((each) => each.state !== 'gone');
  const now = performance.now();
  const middle = here.reduce((sum, each) => sum + each.where(now), 0) / here.length;
  const over = here.includes(cat) ? cat : here.sort((a, b) => Math.abs(a.where(now) - middle) - Math.abs(b.where(now) - middle))[0];
  const el = document.createElement('div');
  el.className = 'note';
  el.role = 'status';
  for (const [i, line] of lines.entries()) el.append(Object.assign(document.createElement('div'), { className: i ? 'who' : 'what', textContent: line }));
  stage.append(el);
  const [w, h] = [el.offsetWidth, el.offsetHeight];
  const x = clamp(over ? over.where(now) : width() / 2, w / 2 + 8, width() - w / 2 - 8);
  const tops = here.filter((each) => Math.abs(each.where(now) - x) < (w + 216) / 2).map((each) => each.tagBox()?.high ?? each.up + each.lifted);
  el.style.left = `${Math.round(x - w / 2)}px`;
  el.style.top = `${Math.max(4, Math.round(window.innerHeight - GROUND - Math.max(0, ...tops) - OVER - h))}px`;
  noted = { el, timer: setTimeout(unnotes, NOTED) };
}

function unnotes() {
  clearTimeout(noted.timer);
  noted.el.remove();
  noted = null;
}
