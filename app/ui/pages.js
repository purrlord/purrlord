/* What the app's own windows have in common: their words, in the language of now; the choices, each asked for by the name
   the other side knows it by, and shown as that says it is; and cats out of the films of the strip. The windows keep
   nothing themselves.

   In a page `data-say` is where the words for an element are, and `data-name` where those for its accessible name are.
   `data-pick` is what a button or a tick asks for, and `data-is` what of the news says whether it is on. `data-one` is
   what a choice of one is about: `tags` asks for `tags-` and the value. `data-when` is there only while that is on.
   `data-newer` says which newer version there is, `data-keys` which keys lead to who waits, and `data-keys-why` what there
   is to say about them. A `.word` is bold while it is chosen: `data-word` keeps the room for that. */
const { core: { invoke }, event: { listen } } = window.__TAURI__;
const all = (which) => document.querySelectorAll(which);
const pick = (what) => invoke('choose', { what });

let words = {};
const say = (at) => at.split('.').reduce((found, key) => found?.[key], words) ?? '';
let spoken = () => {}; // what else a page does with a language
function speaks(said) {
  words = said.words;
  document.documentElement.lang = said.lang;
  for (const el of all('[data-say]')) el.textContent = say(el.dataset.say);
  for (const el of all('.word[data-say]')) el.dataset.word = el.textContent;
  for (const el of all('[data-name]')) el.ariaLabel = say(el.dataset.name);
  spoken(said);
}

let shown = () => {}; // and with the news
function shows(now) {
  now.calm ??= SYSTEM.matches; // the strip has yet to say it
  for (const box of all('[data-is]')) box.checked = now[box.dataset.is];
  const is = { size: now.size, tags: now.tags, tower: now.shape, wheel: now.ring, spread: now.spread, screen: now.screen, house: now.house, language: now.language };
  const more = { language: now.languages, screen: now.screens ?? [] }; // what there is to choose behind the one that is always there
  for (const one of all('select[data-one]')) {
    const about = one.dataset.one;
    const had = [...one.options].slice(1);
    if (more[about] && String(had.map((each) => [each.value, each.text])) !== String(more[about])) {
      for (const each of had) each.remove();
      for (const [value, name] of more[about]) one.append(Object.assign(new Option(name, value), about === 'language' && { lang: value }));
    }
    one.value = is[about];
  }
  for (const one of all('input[data-one]')) one.checked = one.value === is[one.dataset.one];
  for (const el of all('[data-when]')) el.hidden = !now[el.dataset.when];
  for (const el of all('[data-unless]')) el.hidden = now.found.includes(el.dataset.unless);
  for (const el of all('[data-version]')) el.textContent = now.version;
  for (const el of all('[data-newer]')) el.textContent = say('settings.newer').replace('{n}', now.newer ?? '');
  for (const el of all('[data-keys]')) el.textContent = now.listens ? say('settings.keys-press') : now.keys ?? say('settings.keys-set');
  for (const el of all('[data-keys-why]')) el.textContent = say(`settings.keys-${now.refused ?? (now.listens ? 'hint' : 'why')}`);
  listens = now.listens;
  still = now.calm;
  shown(now);
}

for (const el of all('[data-pick]')) el.addEventListener(el.matches('button') ? 'click' : 'change', () => pick(el.dataset.pick));
for (const el of all('[data-one]')) el.addEventListener('change', () => pick(`${el.dataset.one}-${el.value}`));

/* WebKit takes an arrow key among a few choices for a click on the next one, and would not show where the keyboard is: see
   `.keys` in pages.css. */
addEventListener('keydown', () => document.documentElement.classList.add('keys'), true);
addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'), true);

// The web view's own menu (Reload and the like) has no business here, except where somebody writes and may want to paste.
addEventListener('contextmenu', (event) => event.target.type === 'text' || event.preventDefault());

/* While the other side waits for keys, all that are pressed go there: which are held, the place of the one that is pressed
   with them, and the number of the sign on it. Escape alone leaves it as it was. */
let listens = false;
addEventListener('keydown', (event) => {
  if (!listens) return;
  event.preventDefault();
  if (event.repeat || ['Control', 'Alt', 'AltGraph', 'Shift', 'Meta', 'CapsLock'].includes(event.key)) return;
  const held = ['ctrl', 'alt', 'shift', 'meta'].filter((each) => event[`${each}Key`]);
  pick(event.code === 'Escape' && !held.length ? 'keys-back' : `keys-${[...held, event.code, event.keyCode].join('+')}`);
});

/* A cat that holds still, out of stills/cats.webp: it sits, sleeps or is a loaf, `by` times as large as on the strip. */
function poses(el, pose, coat, kit, by) {
  const { sheet, cut, [`${pose}-${coat}${kit ? 'kit' : ''}`]: [left, top, wide, high] } = window.STILLS;
  const px = (v) => `${((v * by) / cut[pose]).toFixed(2)}px`;
  Object.assign(el.style, { width: px(wide), height: px(high), backgroundImage: 'url(stills/cats.webp)', backgroundSize: sheet.map(px).join(' '), backgroundPosition: `${px(-left)} ${px(-top)}` });
}

/* Films. `data-film` is the move, `data-by` how large it is, and `data-still` the frame of it that is shown while nothing
   is to move. Only those that can be seen go on. */
const SYSTEM = matchMedia('(prefers-reduced-motion: reduce)');
let still = false; // the cats of the strip hold still, and so do those here: as chosen in the app, or else as the system asks
const seen = new Set();
const eyes = new IntersectionObserver((list) => {
  for (const { target, isIntersecting } of list) seen[isIntersecting ? 'add' : 'delete'](target);
});
function frame(el, nth) {
  const { w, h, cols } = window.MOVES[el.dataset.film];
  const by = Number(el.dataset.by || 1);
  el.style.backgroundPosition = `${-(nth % cols) * w * by}px ${-Math.floor(nth / cols) * h * by}px`;
}
for (const el of all('[data-film]')) {
  const { film, by = 1, still: first = 0 } = el.dataset;
  const { w, h, cols, n } = window.MOVES[film];
  Object.assign(el.style, { width: `${w * by}px`, height: `${h * by}px`, backgroundImage: `url(sprites/${film}.webp)`, backgroundSize: `${cols * w * by}px ${Math.ceil(n / cols) * h * by}px` });
  frame(el, Number(first));
  eyes.observe(el);
}
let beat = 0;
if (all('[data-film]').length) setInterval(() => {
  if (still || document.hidden) return;
  beat++;
  for (const el of seen) {
    const { order } = window.MOVES[el.dataset.film];
    frame(el, order[beat % order.length]);
  }
}, 1000 / 24);

// Once the page's own script has said what else is to be done. The window is not shown before there is something in it.
let besides = async () => {}; // what a page has to hear before that
addEventListener('DOMContentLoaded', async () => {
  const more = besides();
  await Promise.all([listen('words', ({ payload }) => speaks(payload)), listen('settings', ({ payload }) => shows(payload))]);
  const [said, now] = await Promise.all([invoke('words'), invoke('settings')]);
  speaks(said);
  shows(now);
  // Whoever comes back may have been in the settings of the system, where the app can be kept from opening at login too.
  addEventListener('focus', async () => shows(await invoke('settings')));
  await more;
  invoke('ready');
});
