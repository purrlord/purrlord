/* Kittens. A session that another one started is shown as a kitten: of the same coat as the cat of the one that started
   it, and close beside that. About half of the other sessions have one too, see `tiny`. It does what the grown ones do,
   in pictures of its own, <coat>kit-<move>, all of which are films. It toddles wherever it goes, to its seat and back.
   Only a toy makes it run, and then it bounces. */

const young = (coat) => coat.endsWith('kit');
const grown = (coat) => (young(coat) ? coat.slice(0, -3) : coat);
/* A session of yours may have a kitten, or be given one in its menu. It only looks like one: its seat and its tag are
   those of a grown one. A `little` one is both, a kitten and somebody's: it sits at their side, and its tag is small. */
const little = (cat) => Boolean(cat.child) && young(cat.coat);
const TODDLED = 110; // points: so far from its seat it shows up, and so far it goes before it is gone

/* What a kitten of each coat works at, besides the things all of them do. `sits`: that is done sitting, and so on the
   tower too. `hauls`: that is carried to a spot beside its seat and back. `calls`: the frame of its calling in which it
   only sits and looks up at you. `slips`: what goes wrong at its work now and then. */
const LITTER = {
  tabby: { sits: ['code', 'knead'], calls: 77, slips: 'code-doze' },
  tuxedo: { sits: ['watch-2', 'plan'], calls: 0, slips: 'watch-doze' },
  cheese: { sits: ['type'], hauls: 'carry', calls: 0, slips: 'type-catch' },
  calico: { sits: ['file'], hauls: 'report', calls: 0, slips: 'spill' },
};

const HAD = 300; // the cats of so many sessions are remembered: see family.js

/* The coat for a cat that comes, if it is to be a new one: the one there is least of on the strip, then in the house, and
   of those the one that has not come for the longest time. For a litter see `comes`. */
function fur(cat, first, kit = Boolean(cat.child)) {
  const list = first === 'work' ? AT_WORK : AT_REST;
  const mates = kin(cat);
  const litter = mates.filter((each) => each.child);
  const came = Object.values(family.who).map((each) => each.coat);
  const rarest = (...counts) => {
    const less = (a, b) => counts.map((count) => count(a) - count(b)).find(Boolean) < 0;
    return list.reduce((a, b) => (less(b, a) ? b : a));
  };
  const all = (coat) => wearing(coat) + wearing(`${coat}kit`);
  const house = (coat) => family.cats.filter((each) => each.coat === coat && each.kit === kit).length;
  const last = (coat) => came.lastIndexOf(coat);
  if (!cat.child) return litter.length ? grown(litter[0].coat) : rarest(kit ? all : wearing, all, house, last);
  const like = mates.find((each) => !each.child);
  const inLitter = (coat) => litter.filter((each) => grown(each.coat) === coat).length;
  return like && !inLitter(grown(like.coat)) ? grown(like.coat) : rarest(inLitter, all, house, last);
}

/* How it looks here: as it is, or where its coat cannot be dyed in another one. */
function appears(cat, first) {
  const { coat, kit } = cat.self;
  const shown = SCRIPTS[coat] ? coat : fur(cat, first);
  return kit && SCRIPTS[`${shown}kit`] ? `${shown}kit` : shown;
}

/* Another coat or another age for a cat that is here, chosen in its menu: it is gone in a wink, and there sits the other one
   and goes on with what its session does. */
function swap(cat, coat, now, baby = young(cat.coat)) {
  const to = baby ? `${coat}kit` : coat;
  if (to === cat.coat || !SCRIPTS[to]) return;
  const was = cat.coat;
  const grows = baby !== young(was); // or the other way round
  if (cat.sport) retire(cat, now, true);
  if (cat.prop) cat.prop.remove();
  cat.aside(0);
  if (cat.place) vacate(cat);
  [cat.coat, cat.busy, cat.prop, cat.did, cat.curl, cat.leans, cat.was] = [to, null, null, null, null, 0, null];
  if (grows) {
    cat.el.classList.toggle('kit', baby);
    cat.el.classList.remove('moves');
    if (cat.child) resettles(cat);
    cat.trim(now);
    cat.lean();
  }
  if (coat !== grown(was)) cat.self.coat = coat; // one that cannot be dyed here is still what it is
  cat.self.kit = baby;
  saves();
  again(cat, now);
  cat.fades = Boolean(cat.queued); // its picture is not here yet: the old one fades until it is, and with it the cat comes back
  cat.body.classList.toggle('out', cat.fades); // or it was given back the one it is still seen in
  crowded = true;
  say({ cat: cat.id, coat: cat.coat, swapped: true });
}

/* The seat of a kitten is at the side of its parent, and that of a grown one is in the row: at another age it gets one of the
   other kind. Where it was put by hand it stays. */
function resettles(cat) {
  const [{ slot, home, byHand }, put] = [cat, moved[cat.slot]];
  seats.delete(slot);
  if (byHand) delete moved[slot];
  cat.slot = null;
  seat(cat);
  seats.add(cat.slot);
  if (byHand) [moved[cat.slot], cat.home] = [put, home];
}

/* A little one takes up less room: a way that has one at one end counts as so many times as long when seats are given, and
   it fits in between two grown cats. They lie closer to each other still. */
const CLOSE = 90; // points: and nobody walks nearer to a kitten than this, nor a kitten to anybody
const small = (a, b) => 1 + little(a) + little(b);

/* A kitten sits by the cat of the session that started its own, or by the others of its litter, wherever cats have been
   put by hand: only where it was put itself it stays. While that one is on the furniture they sit beside that. Its seat has
   a number of its own, from NURSERY on, so that it never gets a seat that was moved for somebody else. */
const NURSERY = 100;
const SNUG = [[71, 107, 100], [56, 88, 80]]; // points, at least, to others of the litter, to the parent and to anybody else; and where that is too much to be near

const parent = (cat) => kin(cat).find((each) => !each.child && each.home != null);
function anchor(cat) {
  const by = parent(cat) || kin(cat).find((each) => each.home != null);
  return !by ? cat.home : by.place ? by.place.thing.x : by.home;
}

function nestles(cat) {
  if (cat.slot == null) {
    for (cat.slot = NURSERY; seats.has(cat.slot); cat.slot++);
    delete moved[cat.slot]; // that was somebody else
  }
  const there = [...cats.values()].filter((each) => each !== cat && each.home != null && !leaves(each) && (cat.aide || !each.aide));
  cat.home = cat.byHand && moved[cat.slot] != null ? lodged(cat, there) : burrow(cat);
}

/* The place for its seat, wherever it is now. One that only `asks` whether there is room beside its parent hears of no place
   further off, or the whole strip would be gone through for it. */
function burrow(cat, asks) {
  const there = [...cats.values()].filter((each) => each !== cat && each.home != null && !leaves(each) && (cat.aide || !each.aide));
  const mates = new Set(kin(cat));
  const out = taken();
  const [low, high] = [NEAR, width() - FIRST];
  const spots = [];
  for (let x = high; x >= low; x -= 3) if (!blocks(out, x)) spots.push(x);
  const off = (x) => clearance(cat, x, there);
  const roomy = () => spots.reduce((a, b) => (off(b) > off(a) ? b : a), high);
  const to = anchor(cat);
  if (to == null) return planned().at.find((x) => off(x) >= gap() - 1) ?? roomy(); // it is alone
  const tight = Math.min(1, gap() / GAP); // on a narrow screen everybody is nearer to each other
  let best = null;
  for (const [mate, own, other] of SNUG) {
    const apt = (x) => there.every((each) => Math.abs(each.home - x) >= tight * (mates.has(each) ? (young(each.coat) ? mate : own) : other) - 0.5);
    const near = [...there.flatMap((each) => [mate, own, other].flatMap((by) => [each.home - tight * by, each.home + tight * by])).filter((x) => x >= low && x <= high && !blocks(out, x)), ...spots]
      .filter((x) => (!cat.aide || Math.abs(x - to) <= LEASH) && apt(x) && (!cat.aide || hugs(cat, x))).sort((a, b) => Math.abs(a - to) - Math.abs(b - to))[0];
    if (near != null && (best == null || Math.abs(near - to) < Math.abs(best - to) - 60)) best = near;
    if (best != null && Math.abs(best - to) <= LEASH) break;
  }
  return best ?? (asks && !hugs(cat, high) ? high : roomy());
}

/* Those that chose first may have taken all the room there was beside the cat of another one, where furniture leaves little:
   then that kitten chooses first, if the farthest is nearer to its own by so much that way. Says who has another seat. */
function huddles(list, least = 1) {
  const kits = list.filter((cat) => little(cat) && !cat.aide && !cat.byHand);
  const off = (cat) => Math.abs(cat.home - anchor(cat));
  const farthest = () => Math.max(...kits.map(off));
  const lost = kits.filter((cat) => off(cat) > LEASH);
  if (!lost.length) return [];
  const [was, homes] = [farthest(), kits.map(({ home }) => home)];
  for (const cat of kits) cat.home = null;
  for (const cat of new Set([...lost, ...kits])) nestles(cat);
  if (farthest() > was - least) kits.forEach((cat, i) => (cat.home = homes[i]));
  return kits.filter((cat, i) => cat.home !== homes[i]);
}

/* An agent that a session has sent off (`aide`) has a kitten too, but only while there is room for it right beside the cat
   of that session: farther off it would seem to be somebody else's. No session makes room for it. They get their seats as
   if it were not there, and then it moves over, or goes. */
const HUG = 180; // points: as far as the second of two on the same side

/* Whether a kitten that sits there is beside its parent, nobody else's cat is as near to it, and it sits on nobody. */
function hugs(cat, x) {
  const by = parent(cat);
  if (!by) return false;
  const tight = Math.min(1, gap() / GAP);
  const far = Math.abs(x - anchor(cat));
  const mates = new Set(kin(cat));
  const [mate, own, other] = SNUG[1];
  const clear = (each) => {
    const off = Math.abs(each.home - x);
    if (mates.has(each)) return off >= tight * (young(each.coat) ? mate : own) - 0.5;
    return off >= tight * other - 0.5 && (off > far || young(each.coat));
  };
  return far <= (by.place ? LEASH : HUG * tight) && [...cats.values()].every((each) => each === cat || each.home == null || each.state === 'gone' || clear(each));
}

/* Whether this agent has a kitten now. One that is here stays where it is as long as it can. */
function lodges(s) {
  const here = cats.get(s.id);
  if (here && (here.byHand || here.sport || here.held || here.hung)) return true; // put there by hand, or in a game
  const cat = here || { ...s, coat: 'tabbykit', home: null };
  if (here && hugs(here, here.home)) return true;
  const x = burrow(cat, true);
  if (!hugs(cat, x)) return false;
  if (here) {
    here.home = x;
    if (here.state !== 'gone') again(here, performance.now());
  }
  return true;
}

/* Each agent that is at work gets its kitten, or has to do without for now. With `fresh`, those that are here are told what is new. */
let errands = []; // the agents, as last heard of
function tends(fresh) {
  for (const s of errands) {
    const cat = cats.get(s.id);
    if (!lodges(s)) cat?.set('gone');
    else if (fresh || !cat || cat.state === 'gone') {
      greets(s);
      cats.get(s.id).set(s.state);
    }
  }
}

/* Where a kitten shows up, and where it goes when its session is over: a few steps from its seat, on the side its parent
   sits on. From the edge of the strip it would be on its way for a minute. */
function cradle(cat) {
  const by = Math.sign(anchor(cat) - cat.home) * TODDLED || TODDLED;
  const x = cat.home + by;
  return within(x) === x ? x : cat.home - by;
}

/* Where a grown one that has kittens goes while it works: to a place with nobody at it on this side of them if there is
   one, or else past them, and never on top of one. */
function astride(cat) {
  const near = nook(cat);
  if (near != null) return near;
  const homes = [...cats.values()].filter((each) => each !== cat && each.home != null && !each.place && each.state !== 'gone');
  const out = taken();
  const most = moved[cat.slot] == null ? 480 : 240;
  const spots = [];
  for (let far = 60; far <= most; far += 10) for (const x of [cat.home - far, cat.home + far]) {
    if (x === within(x) && !blocks(out, x) && homes.every((each) => Math.abs(each.home - x) >= (young(each.coat) ? CLOSE : BODY))) spots.push(x);
  }
  return spots.length ? any(spots.slice(0, 6)) : within(cat.home - 30);
}

/* A film for about so long, in whole rounds, from this frame on. */
function rounds(move, secs, first = 0) {
  const { seq, ...r } = reel(take(move));
  const at = Math.max(0, seq.indexOf(first));
  const round = seq.length * r.per;
  return { ...r, seq: [...seq.slice(at), ...seq.slice(0, at)], ms: Math.max(1, calm ? 1 : Math.round((secs * 1000) / round)) * round, loop: true, flip: false };
}
const poses = (move, frame, secs) => ({ ...reel(TAKES[move][0]), seq: [frame], ms: secs * 1000, flip: false });

function* seatward(cat) {
  while (!cat.on && cat.x !== cat.home) yield* goes(cat, cat.home); // it takes long, and its seat may be moved meanwhile; on the tower it is where it is to be
  cat.el.classList.remove('moves');
}

function* dozes(cat) {
  for (let left = rand(120, 300); left > 0 && !calm; ) {
    const film = take(`${cat.coat}-sleep`);
    const s = rolls(film, { ...calmly(film), flip: false });
    yield s;
    left -= s.ms / 1000;
  }
}

/* It carries what it has to a spot beside its seat, stands there a moment, and carries it back, a few times. Where there
   is no such spot it does what it does sitting. */
function* hauls(cat, move, instead) {
  for (let more = Math.round(rand(2, 4)); more; more--) {
    const to = nook(cat);
    if (to == null) return yield cycle(instead, { flip: false });
    for (const x of [to, cat.home]) {
      yield stroll(move, x);
      const { flip, ...stands } = poses(move, 0, rand(0.8, 2));
      yield stands;
    }
  }
}

/* Everything that goes by the coat of a cat gets an entry for its kitten. Called when all of that is there. */
function rears() {
  for (const [coat, { sits, hauls: load, calls: up }] of Object.entries(LITTER)) {
    const kit = `${coat}kit`;
    if (!TAKES[`${kit}-walk`]) continue;
    const named = (move) => `${kit}-${move}`;
    WORKS[kit] = sits.map(named).map(once);
    if (load) WORKS[kit].push([named(load), (cat) => hauls(cat, named(load), named(sits[0]))]);
    WAITS[kit] = [
      [named('call'), () => [rounds(named('call'), rand(6, 14), up)]],
      [named('bell'), () => [rounds(named('bell'), rand(6, 12))]],
    ];
    RESTS[kit] = [
      [named('loaf'), (cat) => loafs(cat.curl || named('loaf'), 12)],
      [named('sleep'), dozes],
      [named('groom'), () => [rounds(named('groom'), rand(8, 16))]],
      [named('walk'), ambles],
      ...(TAKES[named('waddle')] ? [[named('waddle'), ambles]] : []), // it goes for a stroll more often than a grown cat, see saunters()
    ];
    SCRIPTS[kit] = {
      *work(cat) {
        for (;;) {
          yield* seatward(cat);
          yield* one(cat, WORKS[kit]);
        }
      },
      *wait(cat) { // it sits and looks up at you, and calls
        yield* seatward(cat);
        for (;;) {
          yield* sulks(cat);
          yield poses(named('call'), up, rand(4, 8));
          yield* one(cat, WAITS[kit]);
        }
      },
      *rest(cat) {
        yield* seatward(cat);
        cat.flip = false;
        yield* rests(cat);
      },
    };
    for (const move of sits) SEATED.add(named(move));
    ROAMS.add(kit); // it goes back to its seat by itself, at its own pace
    DRIFTS[kit] = TINY_DRIFT;
    UNTIL[kit] = {
      look: [named('bat-flow'), [[1, 1]]],
      stalk: [named('stalk-flow'), [[1, 1]]],
      grab: [named('grab-flow'), [[1, 3], [4, 3], [7, 3], [10, 3]]],
      bat: [named('bat-flow'), [[1, 6], [12, 2], [13, 2], [14, 2], [15, 2]]],
    };
  }
}

/* The way it goes: its legs go round with the way it has gone, as in the run of a grown one, only slowly. */
function toddle(coat) {
  const r = reel(take(`${coat}-walk`));
  const { by } = MOVES[r.move];
  return { ...r, by, marks: r.seq.map((_, i) => (i + 1) * by), stride: r.seq.length * by, made: false, hop: 0, air: [], speed: (by / REEL) * 1000, loop: true };
}

/* Whatever sends a kitten somewhere, it walks: a step made for a grown one, that runs there, is one of its walk. */
function afoot(cat, s) {
  if (!young(cat.coat) || s.to == null || s.arc || s.ms != null || (s.speed <= HASTE && !/-(chase|zoom|trot)\b/.test(s.move))) return s;
  const { flip, along, ahead } = s;
  return { ...stroll(`${cat.coat}-walk`, s.to), ...(flip != null && { flip }), ...(along && { along }), ...(ahead && { ahead }) };
}
const HASTE = 45; // points a second: with a load it goes 38
const REACHED = 5; // s: what it cannot walk to in so long it only follows with its eyes
const strides = (coat) => REACHED * toddle(coat).speed;

/* Powder too far off for it: it looks there for a while, and sniffs. */
function gazes(cat, mine, now) {
  if (cat.sport) retire(cat, now, true);
  cat.rouse(now, 'nip');
  cat.script = (function* () {
    const flip = faces(cat, mine.x);
    for (let n = 2; n && nip === mine && cat.state !== 'gone'; n--) {
      yield { ...acts(cat.coat, 'look'), loop: true, ms: rand(1.5, 3) * 1000, flip };
      yield { ...rounds(`${cat.coat}-peek`, 3), flip };
    }
    yield* rested(cat);
  })();
  cat.next(now);
}

/* What a kitten gets up to: it jumps at nothing and lands on its belly (flub), falls over for no reason (topple), goes
   after its own tail (tail), forgets what it was about (blank), sniffs at something (peek), or pokes it and gets a fright
   (poke). At its work something goes wrong as often as not. Every now and then, one kitten at a time, and never one that
   waits for you. */
const ANTICS = ['flub', 'topple', 'tail', 'blank', 'peek', 'poke'];
const EVERY = [20, 60]; // s from the beginning of one to that of the next: the longest takes half of the first
const HOPPED = 36; // points: a hop takes it no further than this
let frolics = 0; // when the next one is due
let rogue = null; // and who was the last

function* prank(cat, move) {
  const { slips } = LITTER[grown(cat.coat)];
  const flip = move === slips ? false : roomier(cat) !== (move === 'poke'); // it hops back from what it pokes
  yield* tricks(cat, move, flip, [5, 9]);
  cat.flip = false;
  yield* does(cat);
}

/* One of the antics, wherever it is: those that only go on and on for so many seconds. */
function* tricks(cat, move, flip, secs = [2, 4]) {
  const name = `${cat.coat}-${move}`;
  if (!TAKES[name]) return;
  if (move === 'blank' || move === 'peek') yield { ...rounds(name, rand(...secs)), flip };
  else if (MOVES[TAKES[name][0]].stay != null) yield* through(name, rand(1, 4), [], { flip });
  else yield* acting(cat, name, flip);
}

/* How far off the next cat or its seat is on that side. */
function leeway(cat, side) {
  const now = performance.now();
  const others = [...cats.values()].filter((each) => each !== cat && each.state !== 'gone' && !each.on);
  return Math.min(400, ...others.flatMap((each) => [each.where(now), each.home]).map((x) => (x - cat.x) * side).filter((off) => off > 0));
}
/* The side on which there is more of it: true is the left. */
const roomier = (cat) => (leeway(cat, -1) === leeway(cat, 1) ? Math.random() < 0.5 : leeway(cat, -1) > leeway(cat, 1));

/* How fast it goes in that frame of a film, in points a second. A part of it that has a pace may lie within a longer one. */
const goesAt = ({ phases = {}, paces = {} }, frame) => paces[Object.keys(paces).find((each) => phases[each].includes(frame))] || 0;

/* A film once through, in which it goes on or back in some of the phases, as fast as is written with them, or stays. Or in the
   film it is written how far it has gone by the end of each frame, `marks`: of that it goes `share`, as there is room. Where
   it goes about as fast in one frame as in the one before, that is one step. */
const EVENLY = 0.8; // points
function* acting(cat, move, flip, stays, share = 1) {
  const film = take(move);
  if (!film) return;
  if (MOVES[film].marks) return yield* skips(cat, film, flip, stays ? 0 : share);
  const { seq, per } = reel(film);
  const pace = (frame) => goesAt(MOVES[film], frame);
  for (let i = 0; i < seq.length; ) {
    if (calm) return; // that was chosen in the middle of it
    let n = i;
    while (n < seq.length && pace(seq[n]) === pace(seq[i])) n++;
    const ms = (n - i) * per;
    const by = ((pace(seq[i]) * ms) / 1000) * (flip ? -1 : 1);
    yield { move: film, seq: seq.slice(i, n), per, ms, flip, ...(by && !stays && { to: within(cat.x + by) }) };
    i = n;
  }
}

function* skips(cat, film, flip, share) {
  for (const { seq, ...part } of halves(film)) {
    const { marks } = MOVES[part.move];
    const by = (i) => marks[i] - (marks[i - 1] || 0);
    for (let i = 0; i < seq.length; ) {
      if (calm) return;
      let n = i + 1;
      while (n < seq.length && !by(n) === !by(i) && Math.abs(by(n) - by(i)) < EVENLY) n++;
      const far = (marks[n - 1] - (marks[i - 1] || 0)) * share * (flip ? -1 : 1);
      yield { ...part, seq: seq.slice(i, n), ms: (n - i) * part.per, flip, ...(far && { to: within(cat.x + far) }) };
      i = n;
    }
  }
}

/* One of them is up to something, if it is time. Returns when to look again. */
function frolic(now) {
  const kits = [...cats.values()].filter((cat) => young(cat.coat));
  if (!kits.length) return (frolics = 0) || (errands.length ? gathers(now) : Infinity);
  const next = gathers(now);
  if (calm) return (frolics = 0) || next;
  if (!frolics) frolics = now + rand(...EVERY) * 1000;
  if (now < frolics) return Math.min(next, frolics);
  if (kits.some(romping)) return Math.min(next, (frolics = now + 5000)); // one at a time: see romps.js
  const idle = (cat) => (cat.state === 'work' || cat.state === 'rest') && !(cat.held || cat.hung || cat.busy || cat.arc || cat.sport || cat.up || cat.place || cat.queued || cat.comes || cat.body.classList.contains('out'))
    && cat.step?.seq && cat.step.to == null && !cat.move.includes('-sleep') && Math.abs(cat.x - cat.home) <= 3 && cat !== airing();
  const able = kits.filter(idle);
  const cat = any(able.length > 1 ? able.filter((each) => each !== rogue) : able);
  if (!cat) return Math.min(next, (frolics = now + 5000));
  frolics = now + rand(...EVERY) * 1000;
  rogue = cat;
  const { slips } = LITTER[grown(cat.coat)];
  const tight = Math.max(leeway(cat, -1), leeway(cat, 1)) < CLOSE + HOPPED;
  const move = cat.state === 'work' && Math.random() < 0.5 ? slips : (cat.state === 'rest' ? (list) => inclined(cat, list) : any)(ANTICS.filter((each) => each !== cat.antic && !(tight && /flub|poke/.test(each))));
  cat.antic = move;
  cat.step = null;
  cat.script = prank(cat, move);
  cat.next(now);
  say({ cat: cat.id, antic: move });
  return Math.min(next, frolics);
}

/* Petted, it leans into the hand, and then throws itself on its back. */
function* cuddled(cat) {
  const { flip } = cat;
  yield { ...rounds(`${cat.coat}-pet`, rand(7, 12)), flip };
  if (!calm && !cat.up) yield { ...rounds(`${cat.coat}-roll`, rand(4, 10)), flip };
}

/* Its parent was put somewhere else by hand: those that were not put anywhere themselves go after it. */
function followed(cat, now) {
  if (!cat.child) for (const each of kin(cat)) if (Math.abs(each.home - cat.home) > NESTLE) flits(each, now);
}

/* Now and then every kitten that sits far from the cat of its session looks whether there is room nearer to it, and goes
   there: that one may have come later, or have gone up the tower, or somebody has left. That of an agent goes if there
   is none, and is back when there is. */
const LEASH = 330; // points: as far as this it stays where it is
const LOOKS = 3000; // ms from one time to the next
const RESEATS = 20000; // and one that has just moved does not move again for so long
let gathered = 0; // when they looked last

function gathers(now) {
  if (now < gathered + LOOKS && now >= gathered) return gathered + LOOKS;
  gathered = now;
  const many = cats.size;
  tends(false);
  if (cats.size > many) saves(); // somebody came
  else shares(); // or has gone
  for (const cat of cats.values()) {
    if (!cat.aide && little(cat) && cat.home != null && now - (cat.flitted ?? -RESEATS) >= RESEATS && Math.abs(cat.home - anchor(cat)) > LEASH) flits(cat, now, 100);
  }
  const settled = (cat) => cat.home != null && now - (cat.flitted ?? -RESEATS) >= RESEATS && !(cat.place || cat.held || cat.hung || cat.arc || cat.sport || cat.busy) && cat.state !== 'gone';
  for (const cat of huddles([...cats.values()].filter(settled), 100)) {
    cat.flitted = now;
    again(cat, now);
  }
  return now + LOOKS;
}

/* It gets another seat, if that is nearer to its parent by so much, and goes there. */
function flits(cat, now, least = 0) {
  if (!little(cat) || cat.byHand || cat.place || cat.held || cat.hung || cat.state === 'gone') return;
  const was = cat.home;
  const to = anchor(cat);
  nestles(cat);
  if (Math.abs(was - to) - Math.abs(cat.home - to) < Math.max(1, least)) return void (cat.home = was);
  cat.flitted = now;
  again(cat, now);
}

/* A kitten and a toy. It is thrilled, and bounces after it like a ball of wool, not half as fast as a grown one runs.
   That does not last: it stops and looks about, or its paws slip away and it lands flat on its belly, and after a few such
   bursts it has to sit for a while. Close to the toy it patters. What is over its head it bats at, or jumps for, not high;
   what lies near it on the ground it pounces on; and the dot of the laser it slaps with both paws, and then looks under
   them. The rest is as for the grown ones, see act(). */
const TINY = [26, 32]; // its paws in a jump: so far from its middle, and so much over it
const HOPS = 34; // points: and a jump takes that at least so much up
const OVERHEAD = 112; // a toy no higher than this it can bat at from where it sits

/* How thrilled it is. What its nature has as `glee` (see NATURES) goes before what is written here. `fleet`: its share
   of the top speed. `reach`: at a toy farther off than so many points it only looks. `burst`: so many s it bounces along at
   a time, and `pause`: s it looks about then. After so many `bursts` it is tired, and sits for so many s (`tired`). `trips`:
   how often a burst ends on its belly, and `turns`: how often it does when the toy goes back the way it came. `bored`: how
   often it only looks after a toy that is too quick for it. */
const GLEE = { fleet: 0.42, reach: 800, burst: [1.2, 2.6], pause: [0.5, 1.1], bursts: [2, 4], tired: [2.5, 4.5], trips: 0.35, turns: 0.4, bored: 0.12 };
const PATTER = 90; // points a second: as fast as it goes in a walk
const BOUNCY = [95, 125]; // slower than the first it walks, and faster than the second it bounces, as in HURRY
const GATHERED = [5, 4, 7]; // the frames of a hop with all four paws on the ground: there it goes over into its walk and back
const MIDAIR = [9, 150]; // from this frame of a hop to its last it is in the air, and goes on there at so many points a second at least
const LEAD = 4; // frames: the plop and the dab begin with so many that lead over from a kitten just down from a hop
const EAGER = [1100, 1500]; // points a second a second: so hard it speeds up and slows down
const SLIPS = 700; // and so hard it comes to rest on its belly
const QUICK = 260; // points a second: a toy as fast as this is too quick for it
const HUDDLE = 60; // points: two kittens on the ground nearer to each other than this are moved apart, as with APART
const ELBOWS = 88; // points: it comes no nearer than this to a grown one that is jumping about there

const filmed = (coat, move) => TAKES[`${coat}-${move}`]?.[0];
const flops = (coat) => ['topple', 'tail'].map((move) => reel(filmed(coat, move)));
const toys = (coat) => ['bat', 'walk', 'bound', 'stalk', 'grab', 'leap', 'topple', 'tail', 'plop', 'dab'].map((move) => filmed(coat, move)).filter(Boolean);

/* Without the pictures of it bouncing it walks there, if that is near. */
function gleeful({ coat, nature }) {
  const glee = { ...GLEE, ...NATURES[nature].plays.glee };
  return filmed(coat, 'bound') ? glee : { ...glee, fleet: toddle(coat).speed / FLEET, reach: strides(coat) };
}

/* It has all its bursts before it. */
const fresh = (glee) => ({ glee, vim: rand(...glee.burst), bursts: Math.round(rand(...glee.bursts)) });

/* What only a kitten after a toy has, see body(). */
function thrilled(cat) {
  const { coat } = cat;
  const [hop, walk] = [filmed(coat, 'bound'), toddle(coat)];
  const glee = gleeful(cat);
  const once = (move) => filmed(coat, move) && reel(filmed(coat, move));
  const own = { ...fresh(glee), best: rand(0.82, 1), spent: false, plop: once('plop'), dab: once('dab') };
  if (!hop) return { ...own, hurry: [Infinity, Infinity] };
  const { marks } = MOVES[hop]; // how far it has gone by the end of each frame: little while a paw is down, and the rest in the air
  const gait = { ...walk, move: hop, seq: reel(hop).seq, marks, stride: marks.at(-1) };
  return { ...own, gait, amble: { ...walk, joints: GATHERED.flatMap((down) => walk.seq.flatMap((_, i) => (i % 4 ? [] : [[i, down]]))) }, hurry: BOUNCY };
}

/* In the air, in a hop. That one it makes to the end. */
const hopping = (b) => b.going === b.gait && b.going?.move !== b.amble?.move && b.strode >= MIDAIR[0] && Math.abs(b.vx) > 60;

/* It is at one of its films, once through, and slides on meanwhile if it was quick. */
function flop(b, reel, what, slips = BRAKE) {
  [b.flop, b.slips, b.spent, b.owes] = [reel, slips, false, null];
  turn(b, 'flop', (reel.seq.length * reel.per) / 1000);
  if (rod) rod.did[what] = (rod.did[what] || 0) + 1;
  return true;
}

/* The same out of a bounce: it comes down first, and the film leads over from there. */
function lands(b, reel, what, slips) {
  const bounces = b.mode === 'run' && Math.abs(b.vx) > 8 && b.going === b.gait && b.going?.move !== b.amble?.move;
  if (!bounces) return flop(b, { ...reel, seq: reel.seq.slice(LEAD) }, what, slips);
  if (!hopping(b)) return flop(b, reel, what, slips);
  b.owes = () => lands(b, reel, what, slips);
  return true;
}

/* Its paws slip away, and it is flat on its belly. */
const plops = (b) => (b.plop ? lands(b, b.plop, 'plop', SLIPS) : flop(b, any(b.flops), 'flop'));

/* Head over heels where it is, more often after a quick one. */
const topples = (b, r) => Math.random() < (r.speed < QUICK ? 0.04 : 0.12) && flop(b, any(b.flops), 'flop');

/* It has jumped on the dot of the laser, and there is nothing there. A kitten has to look under its paws first. */
const duped = (b) => (b.dab ? lands(b, b.dab, 'dab') : turn(b, 'grab', rand(...FOOLED)));

/* It would set off, but what it sees is too far: it goes on looking, without getting up for a moment in between. */
function bides(cat, r, far) {
  const b = cat.sport;
  if (Math.abs(b.vx) < 8 && far > b.glee.reach && !topples(b, r)) turn(b, 'sit', rand(0.4, 1));
}

/* How near each other two cats on the ground may be, see shove(). A kitten that bounces along gets past another, and closely
   past a grown one: held back by it, it would be on the spot with its paws going. Two that bounce the same way are half a
   kitten apart. One that is flat on the ground cannot make room, so a grown one goes past behind it: in a corner it would
   run on the spot, and press two of them into one. */
function elbowroom(...two) {
  const kits = two.filter(({ coat }) => young(coat));
  const quick = kits.filter(({ sport }) => Math.abs(sport.vx) > BOUNCY[1]);
  if (kits.length === 1 && kits[0].sport.mode === 'flop') return 0;
  if (!quick.length) return kits.length === 2 ? HUDDLE : APART;
  if (kits.length < 2) return ELBOWS / 2;
  return quick.length === 2 && quick[0].sport.vx * quick[1].sport.vx > 0 ? HUDDLE * 0.7 : 0;
}

/* It goes there, or comes to a stop where that is `null`, not from one step to the next. */
function scampers(b, to, top, idle) {
  const gap = to == null ? 0 : to - b.x;
  const want = Math.abs(gap) < (Math.abs(b.vx) < 30 ? idle : 6) ? 0 : Math.sign(gap) * Math.min(top, Math.sqrt(1.6 * EAGER[1] * Math.abs(gap)));
  const way = b.vx < 0 ? -1 : 1;
  const goal = hopping(b) ? way * Math.max(MIDAIR[1], want * way) : want; // the hop it is in it makes to the end
  const gain = (goal * b.vx >= 0 && Math.abs(goal) > Math.abs(b.vx) ? EAGER[0] : EAGER[1]) * STEP;
  b.vx += clamp(goal - b.vx, -gain, gain);
  fare(b);
  return want;
}

/* Where it can go on the way to a spot, with the grown ones that are after the same toy: not under their paws. */
function amid(cat, to) {
  const { x } = cat.sport;
  for (const each of pack) {
    const { x: stood, air: a, home } = each.sport;
    if (young(each.coat) || home) continue;
    const down = a && a.down == null ? within(a.cx + a.vx * Math.max(0, (a.vh + Math.sqrt(a.vh * a.vh + 2 * a.pull * Math.max(0, a.ch - a.floor))) / a.pull)) : a ? a.cx : stood; // where it lands
    const side = Math.sign(x - down) || 1;
    if ((to - down) * side >= ELBOWS) continue;
    to = down + side * ELBOWS;
    if (Math.abs(within(to) - down) < ELBOWS / 2) to = down - side * ELBOWS; // no room in the corner: out past it on the other side
  }
  return within(to);
}

/* And at the toy, where another kitten sits before it already: beside that one, and not on the spot with its paws going. */
function alongside(cat, to) {
  const { x } = cat.sport;
  const way = Math.sign(to - x);
  for (const { coat, sport: b } of pack) {
    const gap = (b.x - x) * way;
    if (young(coat) && !b.home && !b.air && gap > 0 && gap < HUDDLE + 12) to = way > 0 ? Math.min(to, Math.max(x, b.x - HUDDLE)) : Math.max(to, Math.min(x, b.x + HUDDLE));
  }
  return to;
}

function after(cat, r, far, side, up) {
  const b = cat.sport;
  const { glee } = b;
  const pace = Math.abs(b.vx);
  if (b.owes) {
    if (!hopping(b)) return void b.owes();
    return void scampers(b, b.x + b.face * glee.reach, pace, 0);
  }
  if (r.idle || b.spent || (far > glee.reach * (pace > 8 ? 1.2 : 1))) { // it stops, and only then looks about or sits down
    scampers(b, null, 0, 0);
    if (Math.abs(b.vx) > 8) return;
    b.vx = 0;
    if (!b.spent) return turn(b, 'sit', r.idle ? 0 : rand(0.4, 1));
    [b.spent, b.vim] = [false, rand(...glee.burst)];
    if (--b.bursts > 0) return turn(b, 'sit', rand(...glee.pause));
    b.bursts = Math.round(rand(...glee.bursts));
    r.did.tired = (r.did.tired || 0) + 1;
    return turn(b, 'sit', rand(...glee.tired));
  }
  if (pace > b.hurry[0] && (b.vim -= STEP) <= 0) {
    if (pace < 200 || Math.random() >= glee.trips) return void (b.spent = true);
    b.vim = rand(...glee.burst);
    return void plops(b);
  }
  if (b.rest <= 0 && !hopping(b) && !r.held && r.free <= 0 && (up || far > 34)) { // what lies at its paws it takes, see reaches()
    b.rest = rand(0.4, 1); // it makes up its mind so often
    const slow = r.speed < QUICK;
    if (pace < 200 && up && far < 46 && r.bh < OVERHEAD && slow) {
      r.did.bat++;
      return turn(b, 'bat');
    }
    if (pace < 200 && ((up && far < 70 && r.bh < 190 && Math.random() < b.ways.keen) || (!up && far > 34 && far < 110))) {
      [b.quick, b.low] = [false, !up];
      return turn(b, 'crouch', rand(...b.ways.crouch));
    }
    if (pace < 8 && far > 130 && topples(b, r)) return;
    if (!slow && Math.random() < glee.bored) return void (b.spent = true); // too fast: it only looks
  }
  const was = b.vx;
  let spot = amid(cat, r.bx + b.lane * 0.3);
  if (Math.abs(spot - b.x) < 2 * HUDDLE) spot = alongside(cat, spot);
  const near = Math.abs(spot - b.x) < 60 && pace < b.hurry[1];
  const want = scampers(b, spot, near ? PATTER : b.best * glee.fleet * FLEET, 26);
  if (want * was < 0 && pace > 200 && !b.turned) { // the toy has gone back: it wants to, too, but its paws go on
    b.turned = true;
    if (Math.random() < glee.turns) return void plops(b);
  }
  if (want * b.vx > 0) b.turned = false;
  if (Math.abs(b.vx) > 4) b.face = Math.sign(b.vx);
  else if (far > 16) b.face = side;
}

/* Where its paws are, as in paws(). */
function grasps(cat) {
  const b = cat.sport;
  const a = b.air;
  if (a && a.down == null) {
    const [dx, dh] = rod && rod.held === cat ? [12, 22] : TINY;
    return [a.cx + b.face * dx, a.ch + dh];
  }
  const x = a ? a.cx : b.x;
  return b.mode === 'bat' ? [x + b.face * 12, 76] : b.mode === 'grab' ? [x + b.face * 10, 16] : [x + b.face * 28, 8];
}
