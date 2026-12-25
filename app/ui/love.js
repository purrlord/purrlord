/* Fondness. A cat that is petted or played with grows fonder of you. That is counted for each coat and not for each cat,
   because a cat goes when its session is over: the next one of that coat remembers. Nothing ever takes it away. It shows in
   hearts that pop up over the cat's head and are gone like steam, more of them the fonder it is, and as five small hearts
   in its menu, beside the petting. No number is shown anywhere. */

const FOND = [3, 10, 25, 50, 100]; // how often it was petted or played with when it gets its first heart, its second…
const HEART = 1700; // ms: from popping up until it is gone
const SHY = { tuxedo: 2600 }; // ms: how much later the first heart comes: it does not let on at once that it likes this
const KEEN = 3; // with so many hearts one comes up as soon as the pointer is on the cat…
const GREETS = 180_000; // …but not again for so many ms
const BURST = [0, 110, 200, 320, 450]; // ms: when it has got another heart
const RUB = { turn: 10, turns: 3, within: 1400 }; // points, times, ms: a pointer that turns back so often on a cat pets it

const fondness = (() => { // coat -> how often
  try {
    return JSON.parse(localStorage.getItem('fond')) || {};
  } catch {
    return {};
  }
})();
const hearts = (coat) => FOND.filter((n) => (fondness[grown(coat)] || 0) >= n).length;

/* Hearts pop up beside a cat's head, one after each of so many ms, and go along with the cat. Petted beside what it sits
   at, a cat is drawn so far aside of where it stands (`leans`). */
function pop(cat, waits, move = cat.move) {
  const m = MOVES[move];
  const off = (cat.busy === 'pet' && cat.leans) || 0;
  if (!m || !waits.length) return;
  const side = cat.flip ? -1 : 1; // where its head is
  const list = waits.map((wait, i) => {
    const el = document.createElement('div');
    el.className = 'heart';
    el.append(document.createElement('i')); // the light on it
    const out = waits === BURST ? (((i * 2) % 5) - 2) * side : 0; // a burst goes up like a fan
    const sway = out ? out * rand(12, 15) : rand(5, 11) * (i % 2 ? -side : side);
    el.style.left = `${Math.round(off + side * m.w * 0.24 + out * 5)}px`;
    el.style.bottom = `${Math.round((move === cat.move ? m.tall[cat.frame || 0] : m.tall[0]) * 0.9)}px`;
    el.style.setProperty('--sway', `${Math.round(sway)}px`);
    el.style.setProperty('--ends', `${Math.round(sway * (out ? 1.5 : -0.6))}px`);
    el.style.animationDelay = `${Math.round(wait)}ms`;
    return el;
  });
  cat.body.append(...list);
  setTimeout(() => {
    for (const el of list) el.remove();
  }, Math.max(...waits) + HEART + 100);
}

/* While it is petted: one heart, and one more for each it has in its menu, spread over the time it takes. */
function woo(cat, move, ms) {
  const first = Math.min(700 + (SHY[cat.coat] || 0), ms / 2);
  const most = 1 + Math.floor((ms - first) / 700); // a kitten is not petted for long
  const n = Math.min(1 + hearts(cat.coat), most);
  pop(cat, Array.from({ length: n }, (_, i) => first + (i * (ms - first)) / n), move);
}

/* It was petted to the end, or these were played with: each of their coats is fonder of you by one. */
function fonder(list, shows = true) {
  for (const coat of new Set(list.map((cat) => grown(cat.coat)))) {
    const had = hearts(coat);
    fondness[coat] = (fondness[coat] || 0) + 1;
    const more = hearts(coat) > had;
    for (const cat of list) if (grown(cat.coat) === coat && (more || shows)) pop(cat, more ? BURST : [rand(0, 500)]);
  }
  try {
    localStorage.setItem('fond', JSON.stringify(fondness));
  } catch {
    // nowhere to keep it: it lasts until the app closes
  }
  say({ fond: fondness });
}

/* A toy is put away. If it was a game, all that came to it are fonder of you; if it was the water, those that like that. */
function played({ kind, did }) {
  const game = kind === 'spray' ? did.bask + did.splash : did.bat + did.catch + did.pounce;
  const list = [...pack].filter((cat) => kind !== 'spray' || likesWater(cat));
  if (game > 0 && list.length) fonder(list);
}

/* The five small hearts in a cat's menu. */
function meter(coat) {
  const el = document.createElement('span');
  el.className = 'fond';
  el.append(...FOND.map((_, i) => {
    const one = document.createElement('i');
    if (i < hearts(coat)) one.className = 'full';
    return one;
  }));
  return el;
}

/* Rubbed with the pointer, to and fro, a cat is petted, as if that had been chosen in its menu. Rubbed while it is petted
   it gives another heart. Going over it on the way to somewhere else does nothing: that is one way only. */
let rubbed = null; // which cat, how far the pointer went one way, which way, and when it turned back
function rub(cat, x, now) {
  if (rubbed?.cat !== cat) return void (rubbed = { cat, x, way: 0, turns: [] });
  const r = rubbed;
  const way = Math.sign(x - r.x);
  if (way === r.way) r.x = x;
  else if (Math.abs(x - r.x) >= RUB.turn) {
    if (r.way) r.turns.push(now);
    [r.x, r.way] = [x, way];
  }
  r.turns = r.turns.filter((t) => now - t < RUB.within);
  if (r.turns.length < RUB.turns) return;
  r.turns = [];
  fuss(cat, now);
}
function fuss(cat, now) {
  if (cat.busy === 'pet') return pop(cat, [0]);
  if (cat.busy || cat.sport || cat.held || cat.hung || cat.arc || cat.state === 'gone') return;
  cat.treat('pet', now);
  poke();
}

/* The pointer has come to a cat that is fond of you. */
function greet(cat, now) {
  if (cat.busy || hearts(cat.coat) < KEEN || now - (cat.greeted ?? -Infinity) < GREETS) return;
  cat.greeted = now;
  pop(cat, [250]);
}
