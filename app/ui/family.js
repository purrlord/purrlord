/* The cats that live with you. Each has a name, a coat, a nature, how fond it is of you and the day it came, and all that is
   changed in its own window (profiles.html) or in its menu. A session does not bring a cat of its own: one of these comes
   and takes the session on, the one that has been away the longest, and it stays the cat of that session. If all of them are
   out another one moves in, up to seven grown ones and seven kittens. After that whoever comes is a guest: it is as much
   of a cat, but has no name and is in no list. More can be taken in by hand.

   The strip keeps all of it. The window hears from here how they are, and asks for what is to be changed: see `amends`. */
const MOVE_IN = 7; // so many of each age move in by themselves
const HOLDS = 20; // and so many can live here
const LETTERS = 16; // of a name, at most
const tidy = (name) => [...String(name).replace(/\s+/g, ' ').trim()].slice(0, LETTERS).join('').trim();
const COATS = Object.keys(KINDRED);
const DAY = 24 * 60 * 60 * 1000;

/* `cats`: who lives here. `who`: session -> its cat, one of these or a guest, the one that came last at the end; 300 of
   them are remembered (HAD), and those of the house always. `next`: the number of the next one that moves in. */
const family = (() => {
  const read = (name) => {
    try {
      const kept = JSON.parse(localStorage.getItem(name));
      return kept && typeof kept === 'object' ? kept : {};
    } catch {
      return {};
    }
  };
  const sound = (each) => each && typeof each === 'object' && COATS.includes(each.coat);
  const kept = read('family');
  if (Array.isArray(kept.cats) && kept.who && typeof kept.who === 'object') {
    const all = kept.cats.filter((each, i, list) => sound(each) && each.id && list.findIndex((other) => other?.id === each.id) === i).slice(0, HOLDS).map(cat);
    const who = Object.entries(kept.who).map(([id, one]) => [id, typeof one === 'string' ? all.find((each) => each.id === one) : sound(one) && cat(one)]);
    const last = Math.max(0, ...all.map(({ id }) => Number(id.slice(1)) || 0));
    return { cats: all, who: Object.fromEntries(who.filter(([, one]) => one)), next: Math.max(Number(kept.next) || 0, last + 1) };
  }
  /* Before, only the coat of each session's cat was kept, and how fond each coat was. The first of a coat has all of that
     now. `was`: that of a session comes back in the coat it had. */
  const [coats, ages, fond] = ['coats', 'ages', 'fond'].map(read);
  const babies = (coat) => { // whoever had this coat was a kitten
    const those = Object.keys(coats).filter((id) => coats[id] === coat);
    return those.length > 0 && those.every((id) => ages[id]);
  };
  const all = COATS.filter((coat) => fond[coat] > 0).map((coat, i) => cat({ id: `c${i + 1}`, coat, kit: babies(coat), nature: KINDRED[coat], fond: fond[coat] }));
  const who = Object.entries(coats).filter(([, coat]) => COATS.includes(coat)).map(([id, coat]) => [id, { ...cat({ coat, nature: KINDRED[coat] }), kit: ages[id], was: true }]);
  return { cats: all, who: Object.fromEntries(who), next: all.length + 1 };

  function cat({ id, name, coat, kit, nature, fond, since, was }) {
    const one = { name: typeof name === 'string' ? tidy(name) : null, coat, kit: was ? kit : Boolean(kit), nature: Object.hasOwn(NATURES, nature) ? nature : KINDRED[coat], fond: fond > 0 ? Math.floor(fond) : 0, since: Number.isFinite(since) ? since : Date.now() };
    return { ...(id && { id: String(id) }), ...one, ...(was && { was }) }; // a guest has no id
  }
})();

let written = ''; // what was written down last
function saves(again_ = false) {
  while (Object.keys(family.who).length > HAD) {
    const old = Object.keys(family.who).find((id) => !housed({ id }) && !cats.has(id));
    if (!old) break;
    delete family.who[old];
  }
  try {
    const text = JSON.stringify({ ...family, who: Object.fromEntries(Object.entries(family.who).map(([id, one]) => [id, one.id || one])) });
    if (text !== written) localStorage.setItem('family', text);
    written = text;
  } catch {
    // nowhere to keep it: it lasts until the app closes
  }
  shares(again_);
}

/* It is out already: on the strip, or about to come because its session is there (`expected`). */
let expected = [];
const abroad = (one, cat, but = () => false) => [...cats.values()].some((each) => each !== cat && each.self === one && !but(each)) || expected.some((id) => id !== cat.id && family.who[id] === one);
const lastly = (one) => Object.values(family.who).lastIndexOf(one); // the least is the one that has been away the longest
const longest = (list) => list.reduce((a, b) => (!a || lastly(b) < lastly(a) ? b : a), null);
const roomy = (kit) => family.cats.length < HOLDS && family.cats.filter((each) => each.kit === kit).length < MOVE_IN;

/* A cat for one that comes to the strip: who it was before, or whoever `comes`. If that is a cat of the house by now, the
   session has it all the same: as one of the house it is on its way out. */
function welcomes(cat, first) {
  const had = family.who[cat.id];
  const theirs = had && !(cat.aide && had.kit === false); // an agent is always small, and that one has grown up since
  const one = (theirs && !(had.id && abroad(had, cat, housed)) && (had.was ? returns(cat, had) : had)) || comes(cat, first, had);
  delete family.who[cat.id];
  family.who[cat.id] = one;
  return one;
}

/* The cat of a session from before anybody lived here. */
function returns(cat, { coat, kit = Boolean(cat.child), nature }) {
  const like = family.cats.filter((each) => each.coat === coat && each.kit === kit && !abroad(each, cat));
  return longest(like) || (roomy(kit) ? moves(coat, kit, nature) : guest(coat, kit, nature));
}

/* Somebody who is not out yet: of the coat there is least of on the strip, and of those the one that has been away the longest.
   A litter is as mixed as the cats there are: only its first kitten looks like the cat whose session started it, and no two
   are alike while there are coats left. A cat whose kittens are there already looks like the first of them. If there is
   nobody like that one moves in, and if there is no room for it anybody will do. `had`: whom it had before, and who is out for
   somebody else now: then it is one of that age, and of that coat if there is one. */
function comes(cat, first, had) {
  const kit = had && !cat.aide ? had.kit : tiny(cat);
  const coat = fur(cat, first, kit);
  const mates = kin(cat);
  const litter = mates.filter((each) => each.child).map((each) => grown(each.coat));
  const like = mates.find((each) => !each.child);
  const suits = (each) => (!kit ? !litter.length || each.coat === coat : like && !litter.includes(grown(like.coat)) ? each.coat === coat : !litter.includes(each.coat));
  const free = family.cats.filter((each) => each.kit === kit && SCRIPTS[kit ? `${each.coat}kit` : each.coat] && !abroad(each, cat));
  const pick = (list) => {
    const least = Math.min(...list.map((each) => wearing(each.coat) + wearing(`${each.coat}kit`)));
    return longest(list.filter((each) => wearing(each.coat) + wearing(`${each.coat}kit`) === least));
  };
  return (had && pick(free.filter((each) => each.coat === had.coat))) || pick(free.filter(suits)) || (roomy(kit) ? moves(coat, kit) : pick(free) || guest(coat, kit));
}

/* Whether a kitten comes. For what another session started, always. For a session of its own there are to be as many
   kittens as grown ones: whoever there are less of on the strip, and either if there are as many. One whose kittens are
   there already is grown. */
function tiny(cat) {
  if (cat.child) return true;
  if (kin(cat).some((each) => each.child)) return false;
  const there = [...cats.values()].filter((each) => each !== cat && !leaves(each));
  const kits = there.filter((each) => each.self.kit).length;
  return kits * 2 === there.length ? Math.random() < 0.5 : kits * 2 < there.length;
}

const guest = (coat, kit, nature = natured(coat)) => ({ name: '', coat, kit, nature, fond: 0, since: Date.now() });
function moves(coat, kit, nature) {
  const one = { id: `c${family.next++}`, ...guest(coat, kit, nature), name: christened(coat) };
  family.cats.push(one);
  return one;
}

/* A name nobody has yet, in the language of now. Before the words are there it has none: null, and gets one with them.
   One that says a colour (`name:coat`) is only for cats of that coat. */
function christened(coat) {
  if (!WORDS.names) return null;
  const names = WORDS.names.split(',').map((each) => each.trim().split(':')).filter(([, only]) => !only || only === coat).map(([name]) => name);
  const had = new Set(family.cats.map(({ name }) => name));
  const free = names.filter((each) => !had.has(each));
  if (free.length) return any(free);
  for (let n = 2; ; n++) for (const name of names) if (!had.has(`${name} ${n}`)) return `${name} ${n}`;
}
function christens() {
  for (const each of family.cats) each.name ??= christened(each.coat);
  shares();
}

/* What the window is told, whenever that is something else: who lives here and how they are, and whether there is room for
   more. It hears that one is at work, and not on what. */
let told = '';
function shares(again_ = false) {
  const midnight = (time) => new Date(time).setHours(0, 0, 0, 0);
  const list = family.cats.map((one) => {
    const cat = [...cats.values()].find((each) => each.self === one && each.state !== 'gone');
    const { id, name, coat, kit, nature, since } = one;
    const days = Math.max(1, Math.round((midnight(Date.now()) - midnight(since)) / DAY) + 1);
    return { id, name: name ?? '', coat, kit, nature, hearts: hearts(one), fond: one.fond > 0, days, at: !cat ? '' : cat.state === 'work' ? 'work' : 'out', aide: Boolean(cat?.aide) };
  });
  const news = { cats: list, full: family.cats.length >= HOLDS };
  if (!again_ && JSON.stringify(news) === told) return;
  told = JSON.stringify(news);
  invoke('family', { news });
}

/* Something about one of them was changed in the window, or one is to come or to leave. */
function amends({ id, what, to }) {
  const now = performance.now();
  if (what === 'add') {
    if (family.cats.length < HOLDS) {
      const many = (coat) => family.cats.filter((each) => each.coat === coat).length;
      const coats = COATS.filter((coat) => SCRIPTS[coat]);
      moves(coats.reduce((a, b) => (many(b) < many(a) ? b : a)), false);
    }
    return saves();
  }
  const one = family.cats.find((each) => each.id === id);
  const those = one ? [...cats.values()].filter((each) => each.self === one) : []; // two, when it leaves as one of the house and a session has it already
  const cat = those.find((each) => each.state !== 'gone') ?? those[0];
  if (one && what === 'name') {
    one.name = tidy(to);
    if (cat?.session) cat.label(cat.session);
  } else if (one && what === 'nature' && Object.hasOwn(NATURES, to)) {
    if (cat) tempers(cat, to, now);
    else one.nature = to;
  } else if (one && what === 'coat' && COATS.includes(to)) {
    one.coat = to;
    those.forEach(redress);
  } else if (one && what === 'age' && !cat?.aide) { // an agent never is a grown one
    one.kit = to === 'kitten';
    those.forEach(redress);
  } else if (one && what === 'leave') {
    family.cats.splice(family.cats.indexOf(one), 1);
    for (const each of Object.keys(family.who)) if (family.who[each] === one && each !== cat?.id) delete family.who[each];
    if (cat) relieves(cat, one);
  }
  saves(true); // the window shows what is so, also when nothing came of it
}

/* It leaves while its session is there. Somebody else who is free takes that on, or else a guest: nobody moves in just
   because one was sent away. */
function relieves(cat, one) {
  if (cat.state === 'gone') return void delete family.who[cat.id];
  const free = family.cats.filter((each) => each.kit === one.kit && SCRIPTS[one.kit ? `${each.coat}kit` : each.coat] && !abroad(each, cat));
  cat.self = family.who[cat.id] = longest(free) || guest(one.coat, one.kit);
  if (menu?.cat === cat) shut('left');
  replays(cat);
  if (cat.session) cat.label(cat.session);
  redress(cat);
}

/* It looks as is written down about it, as soon as nobody holds it and it is not in the air. */
function redress(cat) {
  if (cats.get(cat.id) !== cat) return;
  cat.stale = cat.state === 'gone'; // it is leaving. If its session is back before it has left, it is seen to then
  if (cat.stale) return;
  if (cat.held || cat.hung) return void setTimeout(() => redress(cat), 300);
  const now = performance.now();
  if (cat.arc) arrive(cat, now, cat.arc.place, cat.arc.to, cat.arc.high);
  if (menu?.cat === cat) shut('changed');
  swap(cat, cat.self.coat, now, cat.self.kit);
  poke();
}
