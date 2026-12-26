/* The mug. A cat that has been waiting for your answer for five minutes has a mug beside it. It puts a paw to it, looks
   at you, and shoves it a little nearer to the edge, and so on for five minutes more: how near the mug is to the edge says how
   long you have kept it waiting. After ten minutes the mug goes over. The cat looks down after it, and then at you as if
   nothing had happened. On the ground there is no edge, and it tips the mug over. Once you answer, the mug is gone. One that
   was waiting for longer than that already when it came gets none. A kitten does it too, in its own way: see pokes().

   The paw takes the mug along, frame by frame: `tips` of <coat>-cup-flow, and of <kitten>-poke-flow, says how far it reaches
   in each. <coat>-peer-flow is the look down after it. */

const FED = [5, 10]; // min that it has waited: the mug is there, the mug goes over
const NUDGES = 5; // shoves, the last of which takes it over the edge
const SHOVE = 5; // points: how far a paw takes it each time
const HOOKS = 1.5; // points of the paw that are behind the mug
const LURKS = 37; // points from the middle of a kitten that lies in wait to the mug: its nose is nearly at it
const STARTLE = [18, 30]; // points that a kitten jumps back from it, up on something and on the ground
const LEAVES = 40; // s: how long it lies there afterwards
const MUGS = 3; // no more of them at a time
const RIMS = { round: { edge: 5, high: 12 }, flat: { edge: 0, high: 0 } }; // by the kind of place: how far beyond its width the mug goes over, and how high over it the mug stands
const DROPS = 2400; // points a second, each second
const TIPPING = 260; // ms it takes to go over the edge
const TILT = 58; // degrees: from there on it falls

const mugs = new Map(); // cat -> its mug

const shoves = (coat) => TAKES[`${coat}-${young(coat) ? 'poke' : 'cup'}`]?.[0];
const stares = (coat) => TAKES[`${coat}-${young(coat) ? 'poke' : 'peer'}`]?.[0];
const GAPES = 9; // the frame in which a kitten that has crept back looks where the mug went
const heaves = (coat) => (young(coat) && TAKES[`${coat}-cup`]?.[0]) || null; // a kitten with all its weight against it
const jabs = ({ poke }) => poke.slice(0, 11); // of a kitten: from where it lies to where its paw is all the way out
const pushes = ({ phases }) => phases.push || jabs(phases).slice(-3); // the frames in which the paw takes the mug along

/* How long it has been waiting for an answer, in minutes. */
const starved = (cat, now) => (cat.begged == null ? 0 : (now - cat.begged) / 60000);

/* Its session is waiting for an answer, or not any more: a report can wait, and no answer helps a limit that is used up.
   The time comes in whole minutes, so the first word of it counts. */
function begs(cat, s, now) {
  if (s.state !== 'wait' || s.doing === 'report' || s.doing === 'limit') return void (cat.begged = cat.spilt = null);
  if ((s.mins || 0) < cat.waited) { // answered, and it asked the next thing before anybody looked
    cat.begged = cat.spilt = null;
    if (mugs.has(cat)) wipes(mugs.get(cat));
  }
  cat.waited = s.mins || 0;
  cat.begged = Math.min(cat.begged ?? now, now - cat.waited * 60000);
  const { step, beats: list } = cat;
  if (!step?.loop || step.to != null || !list || mugs.has(cat) || !hungry(cat, now) || starved(cat, now) >= FED[1]) return;
  const round = list.at(-1)[1]; // it is time for the mug: what it goes round in for a minute ends with this round
  cat.dur = Math.min(cat.dur, Math.ceil((now - cat.t0) / round) * round);
}

/* Where the mug stands for a cat that is where it is now: { from, over, high }, the left side of the mug at first and as it
   goes over, from the middle of the cat, and how high over the cat's paws. Null if there is no room for it. */
function berths(cat) {
  const film = MOVES[shoves(cat.coat)];
  const { body } = PROPS['prop-cup'];
  if (cat.on) {
    const rim = !cat.on.lies && RIMS[cat.on.sort];
    if (!rim) return null;
    const over = Math.round(cat.on.w / 2 + rim.edge - (body[1] - body[0]) / 2);
    return { from: over - NUDGES * SHOVE, over, high: rim.high };
  }
  if (cat.up) return null;
  const from = Math.round(film.tips[pushes(film)[film.phases.push ? 0 : 2]] - HOOKS) - 12;
  const over = from + NUDGES * SHOVE;
  const far = cat.x + over + 60; // it lies there afterwards, with what was in it
  if (far > width()) return null;
  for (const each of cats.values()) if (each !== cat && !each.up && each.state !== 'gone' && each.home > cat.x && each.home - 40 < far) return null;
  return { from, over, high: 0 };
}

const hungry = (cat, now) => shoves(cat.coat) && stares(cat.coat) && PROPS['prop-cup'] && cat.state === 'wait' && !cat.spilt && starved(cat, now) >= FED[0];

/* Puts the mug beside a cat that is to have one now. */
function serves(cat, now) {
  if (!hungry(cat, now) || starved(cat, now) >= FED[1]) return null;
  if (mugs.has(cat)) wipes(mugs.get(cat)); // it begins anew, in another coat say
  if (mugs.size >= MUGS) return null;
  const place = berths(cat);
  if (!place) return null;
  const el = document.createElement('div');
  el.className = 'mug fresh';
  const pic = document.createElement('i');
  const { w, h, n } = PROPS['prop-cup'];
  Object.assign(pic.style, { left: `${-w / 2}px`, width: `${w}px`, height: `${h}px`, backgroundImage: 'url(sprites/prop-cup.webp)', backgroundSize: `${w * n}px ${h}px` });
  el.append(pic);
  if (cat.on) {
    el.classList.add('onto');
    el.style.setProperty('--floor', cat.el.style.getPropertyValue('--floor'));
  }
  const done = Math.min(NUDGES - 1, Math.floor(((starved(cat, now) - FED[0]) / (FED[1] - FED[0])) * NUDGES));
  const mug = { cat, el, pic, place, at: cat.x, up: cat.up, done, left: place.from + done * SHOVE, high: place.high, turn: 0, wake: Infinity };
  mugs.set(cat, mug);
  stage.append(el);
  lays(mug);
  void el.offsetWidth; // so that it fades in from clear
  el.classList.remove('fresh');
  crowded = true; // the tag goes out of its way
  say({ cat: cat.id, mug: 'there', done });
  return mug;
}

/* Draws the mug where it is. */
function lays(mug) {
  const { w, body } = PROPS['prop-cup'];
  const x = mug.at + mug.left - body[0] + w / 2; // of the middle of its picture
  mug.el.style.transform = `translate3d(${(Math.round(x * 2) / 2).toFixed(1)}px,${(-(mug.up + mug.high)).toFixed(1)}px,0)`;
  mug.pic.style.transform = mug.turn ? `rotate(${mug.turn.toFixed(1)}deg)` : '';
}
const fills = (mug, n) => void (mug.pic.style.backgroundPositionX = `${-n * PROPS['prop-cup'].w}px`); // full, empty, falling, lying

/* What it covers of the strip, for the tags. */
const bulk = (mug) => ({ left: mug.at + mug.left, right: mug.at + mug.left + 32, low: mug.up + mug.high, high: mug.up + mug.high + 30 });

/* Once for every beat of the cats: the paw takes the mug along, and one that has gone over falls. The mug of a cat that is not
   at it any more goes. Gives the time of the next look. */
function minds(now) {
  let soon = Infinity;
  for (const mug of [...mugs.values()]) {
    const { cat } = mug;
    if (mug.gone) continue;
    if (mug.falls != null) {
      soon = Math.min(soon, plunges(mug, now));
      continue;
    }
    if (cats.get(cat.id) !== cat || cat.state !== 'wait' || cat.begged == null || cat.held || cat.hung || cat.busy || cat.sport || cat.arc || cat.step?.to != null || cat.up !== mug.up) {
      wipes(mug);
      continue;
    }
    if (cat.x !== mug.at) [mug.at, crowded] = [cat.x, true]; // the tower was moved, and the cat with it
    const film = MOVES[cat.move];
    if (mug.shoved && [shoves(cat.coat), heaves(cat.coat)].includes(cat.move) && pushes(film).includes(cat.frame)) {
      const paw = cat.frame === pushes(film).at(-1) ? mug.aim : cat.off + film.tips[cat.frame] - HOOKS;
      mug.left = Math.max(mug.left, Math.min(mug.aim, paw));
      if (mug.left >= mug.place.over) spills(mug, now);
    }
    lays(mug);
    soon = Math.min(soon, now + (mug.falls == null ? 1000 : REEL));
  }
  return soon;
}

/* It goes over the edge, or, on the ground, on its side. */
function spills(mug, now) {
  mug.falls = now;
  mug.el.classList.remove('onto'); // in front of everything on its way down
  const { w, body } = PROPS['prop-cup'];
  mug.pic.style.transformOrigin = `${body[1] + (mug.up ? -(body[1] - body[0]) / 2 : 0)}px 100%`; // round the edge, or round its own
  mug.cat.spilt = true;
  mug.drop = mug.up + mug.high;
  const room = width() - 34 - (mug.at + mug.left);
  const long = Math.sqrt((2 * mug.drop) / DROPS); // s that it falls, more or less
  mug.vx = mug.drop ? Math.max(0, Math.min(70, (room - w) / (long || 1))) : 0;
  mug.spin = mug.drop > 100 ? 450 : 90; // degrees that it has turned by the time it is down
  say({ cat: mug.cat.id, mug: 'over', drop: mug.drop });
}

function plunges(mug, now) {
  const t = now - mug.falls;
  if (mug.lies != null) {
    if (now - mug.lies > LEAVES * 1000) return wipes(mug), Infinity;
    const since = now - mug.lies;
    if (since > 700) return mug.lies + LEAVES * 1000 + 20;
    const hop = since < 220 && !calm ? Math.sin((since / 220) * Math.PI) : 0;
    mug.high = (mug.drop ? 9 : 2) * hop;
    mug.turn = -14 * hop;
    lays(mug);
    mug.coffee.style.scale = `${(1 - (1 - Math.min(1, since / 650)) ** 3).toFixed(3)} 1`;
    return now + REEL;
  }
  if (t < TIPPING && !calm) {
    mug.turn = (mug.drop ? TILT : 90) * (t / TIPPING) ** 2;
    lays(mug);
    return now + REEL;
  }
  const s = (t - TIPPING) / 1000;
  const low = mug.drop - 85 * s - (DROPS / 2) * s * s;
  if (low > 0 && !calm) {
    if (!mug.loose) { // from here on it turns round its own middle
      const { w, h, body } = PROPS['prop-cup'];
      const a = (TILT * Math.PI) / 180;
      const [dx, dy] = [w / 2 - (body[0] + body[1]) / 2, 14]; // from the edge it turned round to its middle
      mug.loose = mug.left + dx * Math.cos(a) + dy * Math.sin(a) - dx;
      mug.drop += dy * Math.cos(a) - dx * Math.sin(a) - h / 2;
      mug.pic.style.transformOrigin = '50% 50%';
      fills(mug, 1);
      mug.long = (-85 + Math.sqrt(85 ** 2 + 2 * DROPS * mug.drop)) / DROPS;
    }
    [mug.left, mug.high] = [mug.loose + mug.vx * s, Math.max(0, mug.drop - 85 * s - (DROPS / 2) * s * s) - mug.up];
    mug.turn = TILT + (mug.spin - TILT) * Math.min(1, s / mug.long);
    lays(mug);
    return now + REEL;
  }
  if (!mug.loose) mug.left += mug.up ? 24 : 14; // it lies where it has come to
  else mug.left = Math.max(mug.left, mug.loose + mug.vx * mug.long);
  [mug.lies, mug.up, mug.high, mug.turn] = [now, 0, 0, 0];
  mug.pic.style.transformOrigin = '50% 100%';
  fills(mug, 3);
  const { w, h } = PROPS['prop-coffee'];
  mug.coffee = document.createElement('b');
  Object.assign(mug.coffee.style, { left: '6px', bottom: '-3px', width: `${w}px`, height: `${h}px`, scale: '0 1' });
  mug.el.prepend(mug.coffee);
  lays(mug);
  return now + REEL;
}

/* It is not needed any more. */
function wipes(mug) {
  mug.gone = true;
  mugs.delete(mug.cat);
  mug.el.classList.add('fresh');
  setTimeout(() => mug.el.remove(), 600);
  crowded = true;
  say({ cat: mug.cat.id, mug: 'gone' });
}

/* Which shove is next, if it is time for one. */
const owes = (cat, mug) => (mug.done >= Math.floor(((starved(cat, performance.now()) - FED[0]) / (FED[1] - FED[0])) * NUDGES) ? null : mug.done + 1);

/* What the cat does with it: a part of the script of one that waits. */
function* sulks(cat) {
  const mug = serves(cat, performance.now());
  if (!mug) return;
  if (young(cat.coat)) return yield* pokes(cat, mug);
  const [push, look] = [shoves(cat.coat), stares(cat.coat)];
  const { reach, push: shove, back } = MOVES[push].phases;
  const off = () => Math.round(mug.left + HOOKS - MOVES[push].tips[shove[0]]); // where it has to sit for its paw to come down on the mug
  let sat = off();
  const face = (more) => ({ flip: false, off: sat, ...more });
  const mine = () => mugs.get(cat) === mug && mug.falls == null;
  if (calm) { // it only stands nearer every time one looks
    while (mine() && starved(cat, performance.now()) < FED[1]) {
      mug.left = mug.place.from + SHOVE * Math.min(NUDGES - 1, Math.floor(((starved(cat, performance.now()) - FED[0]) / (FED[1] - FED[0])) * NUDGES));
      sat = off();
      yield poised(push, 0, 10, face());
    }
    if (mine()) spills(mug, performance.now());
    yield poised(look, MOVES[look].phases.down.at(-1), 6, face());
    return yield poised(look, 0, 10, face());
  }
  while (mine()) {
    const due = owes(cat, mug);
    yield poised(push, 0, due ? rand(0.6, 1.5) : rand(5, 10), face());
    if (!mine()) return;
    const [was, will] = [sat, off()];
    sat = will;
    const offs = Object.fromEntries(reach.map((frame, i) => [frame, was + Math.round(((will - was) * Math.min(1, i / (reach.length * 0.6)))) ])); // it scoots along while it lifts its paw
    yield shots(push, reach, face({ offs }));
    yield poised(push, reach.at(-1), due ? rand(0.4, 1) : rand(0.8, 2.2), face()); // a paw on it, and no more than that
    if (!due) {
      yield shots(push, [...reach].reverse(), face());
      continue;
    }
    if (!mine()) return;
    const last = due >= NUDGES;
    mug.aim = last ? mug.place.over : mug.place.from + due * SHOVE;
    mug.shoved = true;
    mug.done = due;
    yield shots(push, shove, face({ ahead: last ? look : undefined }));
    mug.shoved = false;
    if (mine()) mug.left = Math.max(mug.left, mug.aim); // should frames have been passed over
    if (last && mine()) spills(mug, performance.now());
    yield poised(push, shove.at(-1), last ? 0.12 : rand(0.3, 0.9), face(last ? { ahead: look } : {}));
    yield shots(push, last ? back.filter((_, i) => i % 2 === 0) : back, face(last ? { ahead: look } : {}));
  }
  if (!cat.spilt) return;
  yield* peers(cat, look, face, 1.4);
  yield poised(look, MOVES[look].phases.up.at(-1), rand(3, 5), face()); // who, me?
  yield shots(look, MOVES[look].phases.home, face());
}

function* peers(cat, look, face, secs) {
  const { down, tilt, back, up } = MOVES[look].phases;
  yield shots(look, down, face());
  yield poised(look, down.at(-1), secs, face());
  yield shots(look, tilt, face());
  yield poised(look, tilt.at(-1), secs + 0.4, face());
  yield shots(look, [...back, ...up], face());
}

/* A kitten lies in wait for the mug, as if that were alive, and pokes it with a paw that is hardly long enough. Every other
   time it leans against it with all its weight, until its feet slip away and it flops on its belly. When the mug goes
   over the kitten gets such a fright that it jumps. Then it creeps back, looks where it went, and up at you. */
function* pokes(cat, mug) {
  const film = shoves(cat.coat);
  const { tips, phases } = MOVES[film];
  const [reach, creep] = [jabs(phases), phases.again];
  const [out, look, up] = [reach.at(-1), GAPES, creep.at(-1)];
  const there = creep.indexOf(look);
  const mine = () => mugs.get(cat) === mug && mug.falls == null;
  const lurks = () => Math.round(mug.left) - LURKS;
  const held = (frame, secs, off) => poised(film, frame, secs, { flip: false, off });
  const moved = (frames, from, to) => shots(film, frames, { flip: false, offs: Object.fromEntries(frames.map((frame, i) => [frame, Math.round(from + ((to - from) * (i + 1)) / frames.length)])) });
  let at = lurks();
  if (calm) { // it only lies there, and the mug stands nearer to the edge every time one looks
    while (mine() && starved(cat, performance.now()) < FED[1]) {
      mug.done = Math.max(mug.done, Math.min(NUDGES - 1, owes(cat, mug) ?? 0));
      mug.left = mug.place.from + SHOVE * mug.done;
      yield held(0, 10, (at = lurks()));
    }
    if (mine()) spills(mug, performance.now());
    yield held(look, 6, at);
    return yield held(up, 10, at);
  }
  while (mine()) {
    const due = owes(cat, mug);
    yield held(0, due ? rand(0.8, 1.8) : rand(4, 9), at);
    if (!mine()) return;
    if (due) [mug.aim, mug.shoved, mug.done] = [due >= NUDGES ? mug.place.over : mug.place.from + due * SHOVE, true, due];
    const heave = due && due < NUDGES && due % 2 === 0 && heaves(cat.coat);
    if (heave) {
      const { tips: reaches, phases: { push, slip } } = MOVES[heave];
      const { seq } = reel(heave);
      const stands = Math.round(mug.left + HOOKS - reaches[push[0]]); // where its paws are on the mug
      const goes = Math.round(mug.aim + HOOKS - reaches[push.at(-1)]);
      const along = (frame) => clamp(push.indexOf(frame) / (push.length - 1), 0, 1);
      const done = seq.lastIndexOf(slip[0]);
      const at_ = (frame) => Math.round(push.includes(frame) ? stands + (goes - stands) * along(frame) : seq.indexOf(frame) < seq.indexOf(push[0]) ? stands : goes);
      yield shots(heave, seq.slice(0, done), { flip: false, offs: Object.fromEntries(seq.map((frame) => [frame, at_(frame)])) });
      mug.shoved = false;
      if (mine()) mug.left = Math.max(mug.left, mug.aim);
      yield shots(heave, seq.slice(done), { flip: false, off: goes });
      at = lurks();
      continue;
    }
    const near = Math.round((due ? mug.aim : mug.left - 3) + HOOKS - tips[out]); // or it does not quite dare
    yield moved(reach.slice(1), at, near);
    mug.shoved = false;
    if (due && mine()) mug.left = Math.max(mug.left, mug.aim); // should frames have been passed over
    if (due >= NUDGES && mine()) spills(mug, performance.now());
    at = near;
    yield held(out, mug.falls == null ? rand(0.2, 0.6) : 0.08, at);
    if (mine()) yield moved([...reach].reverse().slice(1), near, (at = lurks()));
  }
  if (!cat.spilt) return;
  const far = at - STARTLE[cat.on ? 0 : 1];
  const spook = take(`${cat.coat}-spook`);
  if (spook) { // every hair on end
    const { start, hop } = MOVES[spook].phases;
    const { seq } = reel(spook);
    yield shots(spook, seq, { flip: false, offs: Object.fromEntries(seq.map((frame) => [frame, start.includes(frame) ? at : hop.includes(frame) ? Math.round(at + ((far - at) * (hop.indexOf(frame) + 1)) / hop.length) : far])) });
  } else yield moved(phases.fright, at, far);
  yield held(creep[0], 0.6, far);
  yield moved(creep.slice(1, there + 1), far, (at += 6));
  yield held(look, 1.6, at);
  yield moved(creep.slice(there + 1), at, at);
  yield held(up, rand(3, 5), at);
  yield moved(creep.slice(there).reverse(), at, 0);
}
