/* House cats: the ones that live here while there is no session. The other side sends them in the same list, always
   resting, with an id that says so, and takes them out of it as soon as a session has a cat.

   What tells them from the cat of a session is that they have no tag, whatever was chosen for those: a tag is what a
   session has to say. For the same reason there is no session to open in their menu. A click on one pets it.

   A cat that rests for a session is there to be forgotten: it lies as high up as it can and sleeps most of the time, and
   so it should. Nobody would look at that for a day. So one that lives here has whims. For some minutes it is on the
   tower, or in the bowl, or it runs in the wheel for a moment, or it lies down somewhere on the floor, and then it feels
   like something else. In between it does what every resting cat does, only sooner. Where it is put by hand it stays for
   a while and not for ever, because no session will ever tell it to do something else. */

const HOUSE = 'house:'; // as in home.rs
const housed = (cat) => cat.id.startsWith(HOUSE);

/* What it may feel like: how often, and for how many s. It leaves off when it is done with what it is at, so it may take
   longer, but for the wheel and the bowl. */
const WHIMS = {
  floor: { often: 3, lasts: [60, 180] },
  tower: { often: 3, lasts: [120, 300] },
  bowl: { often: 1.5, lasts: [80, 180] },
  wheel: { often: 1.5, lasts: [20, 40] },
};
const OBEYS = [300, 600]; // s: so long it stays where it was put by hand
const FIDGETS = { loaf: [12, 30], sleep: [70, 160] }; // s: how long it lies there before it does something, and how long it sleeps
const FAR = 3; // seats: when it lies down somewhere else, that is no further off than this

/* So many s for this, or as many as a cat of the house takes. */
const spends = (cat, what, ...secs) => rand(...(housed(cat) ? FIDGETS[what] : secs));

/* It has had enough of where it is. */
const bored = (cat, now) => Boolean(cat.whim) && now >= cat.whim.until;

/* What it could do now by itself. A kitten has only the floor and its bowl, and with less movement nobody goes anywhere. */
function whims(cat, now) {
  const wheel = things.get('wheel');
  const tower = things.get('tower');
  const bowl = glassOf(cat.coat);
  const [able, first] = [legs(cat.coat), !cat.whim];
  const free = (place) => empty(place) || place.cat === cat;
  return Object.keys(WHIMS).filter((kind) => kind !== cat.whim?.kind && {
    floor: true,
    tower: able && tower?.places.some(free),
    bowl: !calm && !first && bowl && pours(cat.coat) && free(bowl.places[0]),
    wheel: !calm && !first && able && wheel && free(wheel.places[0]) && now >= cat.whirls,
  }[kind]);
}

/* What it feels like from now on, if it is time for that. `kind` is the one of the furniture it is to be on, or the floor. */
function muses(cat, now) {
  if (!cat.whim && (cat.perched || cat.ashore)) return void (cat.whim = { kind: null, until: now + rand(...OBEYS) * 1000 }); // it was put here
  if (cat.whim && !bored(cat, now)) return;
  [cat.perched, cat.ashore] = [null, false];
  const list = whims(cat, now);
  const often = (kind) => WHIMS[kind].often * taste(cat, kind);
  let at = Math.random() * list.reduce((sum, kind) => sum + often(kind), 0);
  const kind = list.find((each) => (at -= often(each)) < 0) || 'floor';
  const first = !cat.whim;
  cat.whim = { kind, until: now + rand(...WHIMS[kind].lasts) * 1000 };
  if (kind === 'floor' && !first) strays(cat);
  say({ cat: cat.id, whim: kind });
}

/* It takes another seat, not far from the one it has, unless it was given that one by hand. */
function strays(cat) {
  if (calm || cat.byHand || moved[cat.slot] != null) return;
  const others = [...cats.values()].filter((each) => each !== cat && each.home != null && each.state !== 'gone');
  const free = Array.from({ length: SEATS }, (_, n) => n).filter((n) => !seats.has(n) && moved[n] == null && Math.abs(seatX(n) - cat.home) <= FAR * gap() + 1 && others.every((each) => Math.abs(each.home - seatX(n)) >= BODY));
  if (!free.length) return;
  seats.delete(cat.slot);
  cat.slot = any(free);
  cat.home = seatX(cat.slot);
  seats.add(cat.slot);
}

/* A session has a cat now, and those that live here go. Their seats are free at once: whoever comes gets the first ones. One
   that is being played with goes when the game is over. */
function departs(here) {
  for (const cat of cats.values()) {
    if (!housed(cat) || here.has(cat.id) || cat.state === 'gone') continue;
    seats.delete(cat.slot);
    delete moved[cat.slot];
    cat.slot = null;
    cat.set('gone');
  }
}

/* It was on its way out and is to stay after all. */
function remains(cat) {
  if (cat.slot != null) return;
  seat(cat);
  seats.add(cat.slot);
  cat.whim = null;
  recalls(cat);
}
