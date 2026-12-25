'use strict';
/* The other side of the strip, as app/ui/try.js is it in the introduction: made-up sessions, a pointer that is told of, and
   what is kept only until the page is closed. On top of that the page has buttons for the toys and is used with a finger.

   Of the scripts of the app this uses, by name (site/build.mjs looks whether they are still there):
   global cats, begins, rod, nip, menu, pressed, hauled, calm, bait, strew, quit, sweep, shut, retire, row, over, within, things, put, replaceThings, spraying, stirs, eases, LINE, GROUND */
(() => {
  const root = document.documentElement;
  const stage = document.getElementById('stage');
  const all = (what) => [...document.querySelectorAll(what)];
  let up = false; // the scripts of the app are there

  /* --- The size of the strip ---------------------------------------------------------------------------------- */

  /* On a phone the cats are drawn smaller, so that three of them have room beside each other. The strip goes by the size of
     the window, and is told that of the stage instead: this many points of its own. */
  const ROOMY = [560, 640]; // points: a window as wide and as high as this shows the cats in their full size
  const SMALLEST = 0.64;
  let scale = 1;
  let size = [0, 0];
  function fits() {
    scale = Math.min(1, Math.max(SMALLEST, Math.min(root.clientWidth / ROOMY[0], root.clientHeight / ROOMY[1])));
    root.style.setProperty('--scale', scale.toFixed(3));
    size = [stage.clientWidth, stage.clientHeight];
  }
  fits();
  addEventListener('resize', fits); // before the strip hears of it
  for (const [i, name] of ['innerWidth', 'innerHeight'].entries()) Object.defineProperty(window, name, { get: () => size[i], configurable: true });
  /* How much there is room for: 'all' of it, 'some', or 'few' cats and at most the tower. */
  function room() {
    const [w, h] = [root.clientWidth, root.clientHeight];
    return w >= 1360 && h >= 700 ? 'all' : w >= 900 && h >= 640 ? 'some' : 'few';
  }
  const narrow = () => root.clientWidth < 640;

  /* --- What the strip keeps ----------------------------------------------------------------------------------- */

  const kept = {
    coats: JSON.stringify({ login: 'tuxedo', payment: 'cheese', docs: 'tabby', search: 'calico', tests: 'cheese' }),
    things: JSON.stringify(furniture()),
    seats: JSON.stringify(seats()),
  };
  const own = { getItem: (key) => kept[key] ?? null, setItem: (key, value) => void (kept[key] = value) };
  Object.defineProperty(window, 'localStorage', { value: own, configurable: true });

  /* What stands where, in points from the right edge: beside the words, or under them where there is room for that. */
  function furniture() {
    const none = { up: false };
    if (room() === 'all') return { tower: { up: true, at: 220 }, wheel: { up: true, at: 560 }, bowl: { up: true, at: 750 }, basin: none };
    if (room() === 'some') return { tower: { up: true, at: 208 }, wheel: none, bowl: none, basin: none };
    return { tower: roomy() ? { up: true, at: 206 } : none, wheel: none, bowl: none, basin: none };
  }
  function roomy() {
    return size[1] - document.querySelector('main').getBoundingClientRect().bottom / scale > 470;
  }
  /* And where some of the cats sit. The app would leave room for six of them, too close together for the few there are here. */
  function seats() {
    const at = room() !== 'few' ? { payment: 150, tests: 274, search: 400 } : roomy() ? { payment: 124, tests: 236 } : { login: 124, payment: 300, tests: 430 };
    return Object.fromEntries(Object.entries(at).map(([id, x]) => [id, [size[0] - x, Date.now()]]));
  }

  /* The window has another size now, or a phone was turned: what there is no longer room for goes, and what there is comes. */
  let settling = 0;
  addEventListener('resize', () => {
    clearTimeout(settling);
    settling = setTimeout(() => {
      if (!up) return;
      const wanted = furniture();
      if (Object.entries(wanted).every(([kind, { up }]) => up === things.has(kind))) return acts();
      for (const [kind, { up, at }] of Object.entries(wanted)) {
        if (up !== things.has(kind)) tells('thing', kind);
        if (up) put[kind].at = at;
      }
      replaceThings();
      tells('tags', level());
      acts();
    }, 200);
  });

  /* --- The words ---------------------------------------------------------------------------------------------- */

  /* The first of the languages that are read here which the page speaks. Traditional Chinese is none of them, as in the app. */
  function fitting() {
    const asked = new URLSearchParams(location.search).get('lang');
    for (const each of [asked, ...navigator.languages]) {
      const tag = String(each || '').toLowerCase();
      if (/^zh(-hans|-cn|-sg|$)/.test(tag)) return 'zh-Hans';
      if (SAID[tag.split('-')[0]]) return tag.split('-')[0];
    }
    return 'en';
  }
  const { SAID } = window;
  let lang = fitting();
  const say = (at) => at.split('.').reduce((from, key) => from[key], SAID[lang]);
  const spoken = () => ({ lang, words: { strip: SAID[lang].strip, menu: SAID[lang].menu } });
  function speak() {
    root.lang = lang;
    document.title = say('title');
    document.querySelector('meta[name="description"]').content = say('lead');
    for (const el of all('[data-says]')) el.textContent = say(el.dataset.says);
    for (const el of all('[data-label]')) el.ariaLabel = say(el.dataset.label);
  }
  const tongue = document.querySelector('.tongue');
  tongue.append(...Object.entries(SAID).map(([each, { language }]) => Object.assign(new Option(language, each), { lang: each })));
  tongue.value = lang;
  tongue.addEventListener('change', () => {
    lang = tongue.value;
    const url = new URL(location.href);
    url.searchParams.set('lang', lang);
    try {
      history.replaceState(null, '', url);
    } catch {
      // opened from the disk
    }
    speak();
    tells('words', spoken());
    acts();
  });
  speak();

  /* --- The sessions ------------------------------------------------------------------------------------------- */

  /* What each does, one after the other and round again: [state, doing, on what, for so many seconds]. One that waits goes on
     when its bubble is pressed, or after that time, as if it had been answered elsewhere. */
  const code = (on, secs) => ['work', 'code', on, secs];
  const run = (on, secs) => ['work', 'run', on, secs];
  const reads = (on, secs) => ['work', 'read', on, secs];
  const plan = (secs) => ['work', 'plan', '', secs];
  const think = (secs) => ['work', 'think', '', secs];
  const ask = (secs) => ['wait', 'ask', 'samples.ask', secs];
  const report = (secs) => ['wait', 'report', '', secs];
  const rest = (secs) => ['rest', 'rest', '', secs];
  const WAITED = 9.6; // min: so long the first one has been waiting already. At ten the mug goes over
  const MOST = 2; // no more than this wait at a time
  const plays = [
    { id: 'login', title: 'samples.ask-name', mins: WAITED, steps: [ask(80), run('deploy.sh', 16), think(9), code('login.ts', 30), report(30), rest(20), plan(18), code('session.ts', 24)] },
    { id: 'payment', title: 'samples.work-name', kin: 'payment', steps: [code('checkout.ts', 26), run('pnpm test', 18), think(10), code('refund.ts', 26), report(28), rest(18), reads('invoice.ts', 16)] },
    { id: 'docs', title: 'samples.rest-name', steps: [rest(22), reads('README.md', 20), code('install.md', 28), think(9), report(26), rest(30), plan(16)] },
    { id: 'search', title: 'samples.report-name', steps: [reads('index.ts', 18), plan(16), code('search.ts', 28), run('pnpm bench', 18), ask(50), code('rank.ts', 24), rest(16)] },
    { id: 'tests', title: 'samples.tests', kin: 'payment', child: true, steps: [code('cart.test.ts', 34), think(10), run('pnpm test', 14), code('tax.test.ts', 30), report(20), reads('cart.ts', 16)] },
  ];
  const here = () => plays.filter(({ id }) => room() !== 'few' || !(narrow() ? ['search', 'docs'] : ['search']).includes(id));
  for (const one of plays) Object.assign(one, { at: 0, spent: 0 });

  const state = (one) => one.steps[one.at][0];
  function sessions() {
    return here().map((one) => {
      const [now, doing, on] = one.steps[one.at];
      return {
        id: one.id, kin: one.kin || '', child: Boolean(one.child), born: 0, state: now, doing, title: say(one.title),
        detail: on.startsWith('samples.') ? say(on) : on, mins: now === 'wait' ? (one.mins || 0) + Math.floor(one.spent / 60) : 0,
      };
    });
  }
  function acts() {
    // One that was seated on the ground stays there. But who runs a command is to run in the wheel.
    for (const one of here()) if (one.steps[one.at][1] === 'run' && cats.has(one.id)) cats.get(one.id).ashore = false;
    tells('cats', sessions());
  }
  function goesOn(one) {
    const waiting = here().filter((each) => each !== one && state(each) === 'wait').length;
    do one.at = (one.at + 1) % one.steps.length; while (state(one) === 'wait' && waiting >= MOST);
    [one.spent, one.mins] = [0, 0];
  }
  setInterval(() => {
    if (!up || document.hidden) return;
    const minute = plays.some((one) => state(one) === 'wait' && one.spent % 60 === 59);
    const done = plays.filter((one) => ++one.spent >= one.steps[one.at][3]);
    done.forEach(goesOn);
    if (done.length || minute) acts();
  }, 1000);

  /* --- The other side ----------------------------------------------------------------------------------------- */

  const heard = {};
  const level = () => (narrow() ? 'brief' : 'full'); // how much the bubbles say
  const tells = (name, payload) => heard[name]?.({ payload });
  let wants = false; // the strip takes clicks where the pointer is now
  const does = {
    hello: () => ({ log: true, tags: level(), spread: 'left', calm: null, ...spoken() }), // with `log` it says what it does, see `note`
    cats() {
      up = true;
      // Whoever works does so on the ground, where there is more to see and to take hold of. The tower is for those that wait or rest.
      const { begins } = window;
      window.begins = (cat, now) => {
        begins(cat, now);
        [cat.lofty, cat.until] = [false, Infinity];
      };
      return sessions();
    },
    go({ id }) { // a cat or its bubble was clicked
      const one = plays.find((each) => each.id === id);
      if (state(one) !== 'wait') return false; // there is no window to open here, and its bubble says so
      goesOn(one);
      acts();
      return true;
    },
    grab({ on }) {
      wants = on;
      settles();
    },
    note({ text }) {
      const { toy } = JSON.parse(text);
      if (toy === 'out' && hands !== 'mouse') dangles();
      marks();
    },
  };
  window.PURRLORD = {
    core: { invoke: async (name, args) => does[name]?.(args) },
    event: { listen: async (name, hears) => void (heard[name] = hears) },
  };

  /* --- The pointer -------------------------------------------------------------------------------------------- */

  /* All of it is heard here first and passed on to the strip in the strip's own points. A mouse is told of wherever it is. A
     finger is nowhere until it touches, so where it comes down is told first, and then it is known whether there is a cat. */
  let hands = 'mouse'; // what was used last: mouse, finger or keys
  let mouse = null; // where that is, in points of the window
  let held = null; // the press that is the strip's: whose bubble it is on (`says`), and whether it only takes a toy along (`leads`)
  const local = ({ x, y }) => ({ x: x / scale, y: y / scale });
  const button = (at) => at && document.elementsFromPoint(at.x, at.y).find((el) => !stage.contains(el))?.closest('a, button, select');
  const onHand = () => rod && rod.kind !== 'ball'; // a toy that goes where the pointer goes

  /* Whether a press here is for the strip. With a toy on the pointer or a menu up it takes all of them, but for the buttons
     of the page: they put the toy away again. */
  function takes(at) {
    if (!up || !wants || !at) return false;
    if (menu) return row(at.x / scale, at.y / scale) >= 0 || !button(at);
    return !(onHand() && button(at));
  }
  function settles() {
    stage.classList.toggle('takes', held != null || (hands === 'mouse' && takes(mouse)));
  }
  function passes(type, event, { x, y }) {
    const { pointerId, pointerType, button, buttons, ctrlKey } = event;
    const same = new PointerEvent(type, { pointerId, pointerType, button, buttons, ctrlKey, clientX: x, clientY: y, cancelable: true });
    stage.dispatchEvent(same);
    if (same.defaultPrevented) event.preventDefault();
  }

  /* A finger is broader than a pointer: it has the ball when it is near it, and a cat when it is just beside it. */
  const NEARLY = [[0, 0], [-16, 0], [16, 0], [0, -16], [0, 16]];
  function feels(at) {
    if (rod?.kind === 'ball' && !menu) {
      const ball = { x: rod.bx, y: innerHeight - GROUND - rod.bh };
      if (Math.hypot(ball.x - at.x, ball.y - at.y) * scale < 36) return tells('point', ball), ball;
    }
    for (const [dx, dy] of menu || onHand() ? [[0, 0]] : NEARLY) {
      const near = { x: at.x + dx / scale, y: at.y + dy / scale };
      tells('point', near);
      if (wants) return near;
    }
    tells('point', null);
    return at;
  }
  const RAISED = 32; // points: the dot of the laser is so far over the finger, or that would cover it
  const above = (at) => (rod?.kind === 'laser' ? { x: at.x, y: at.y - RAISED / scale } : at);

  /* The cat whose bubble this is on. It is asked before the strip hears of the finger: then all of the bubble comes up, and
     that may be somewhere else. */
  function speaker({ x, y }) {
    const now = performance.now();
    return [...cats.values()].find((cat) => {
      const box = cat.tagBox(); // null where there is no tag
      if (!box || cat.state === 'gone') return false;
      const [tx, th] = [x - cat.where(now) + cat.x, over(y)];
      return tx >= box.left - 4 && tx <= box.right + 4 && th >= box.low - 4 && th <= box.high + 4;
    });
  }

  function comes(event) {
    if (!event.isPrimary || !up) return;
    const at = { x: event.clientX, y: event.clientY };
    const finger = event.pointerType === 'touch';
    hands = finger ? 'finger' : 'mouse';
    if (finger && onHand() && !menu && button(at)) return; // it is for the button
    rests();
    if (!finger) mouse = at;
    let to = local(at);
    const says = finger ? speaker(to) : null;
    if (finger) to = feels(to);
    else tells('point', to);
    if (!takes(at)) return void (finger && !onHand() && tells('point', null));
    held = { id: event.pointerId, at, since: performance.now(), says, leads: finger && onHand() && !spraying() && !menu, moved: false };
    if (held.leads) tells('point', above(to)); // the toy comes to the finger, and is not put away by it
    else passes('pointerdown', event, to);
    event.stopImmediatePropagation();
    settles();
  }
  function goes(event) {
    if (!event.isPrimary || !up) return;
    const at = { x: event.clientX, y: event.clientY };
    if (event.pointerType !== 'touch') {
      [hands, mouse] = ['mouse', at];
      rests();
    } else if (!held) return;
    const to = local(at);
    if (held && Math.hypot(at.x - held.at.x, at.y - held.at.y) > 6) held.moved = true;
    tells('point', held?.leads ? above(to) : to);
    if (held && !held.leads) passes('pointermove', event, to);
    if (held && event.pointerType !== 'touch' && !event.buttons) held = null; // it came up where the page did not hear it
    event.stopImmediatePropagation();
    settles();
  }
  function ends(event) {
    if (held?.id !== event.pointerId) return;
    const { leads, moved, since, says } = held;
    held = null;
    event.stopImmediatePropagation();
    const to = local({ x: event.clientX, y: event.clientY });
    const finger = event.pointerType === 'touch';
    if (leads) return settles(); // the toy stays where the finger left it
    if (finger && event.type === 'pointerup' && pressed && pressed.cat !== says) {
      passes('pointercancel', event, to); // no click but a tap: it asks for the menu
      passes('contextmenu', event, to);
    } else if (finger && hauled && !moved && performance.now() - since < 300) {
      passes('pointerup', event, to);
      passes('contextmenu', event, to);
    } else passes(event.type, event, to);
    if (finger && !menu && !onHand()) tells('point', null); // it is nowhere now
    settles();
  }
  const first = { capture: true };
  addEventListener('pointerdown', comes, first);
  addEventListener('pointermove', goes, first);
  addEventListener('pointerup', ends, first);
  addEventListener('pointercancel', ends, first);
  addEventListener('contextmenu', (event) => {
    if (!event.isTrusted) return;
    event.stopImmediatePropagation();
    if (hands === 'finger' ? held : takes(mouse)) event.preventDefault();
    if (hands === 'mouse' && takes(mouse)) passes('contextmenu', event, local(mouse));
  }, first);
  // A finger on a cat neither scrolls the page nor picks out its words.
  addEventListener('touchstart', (event) => held && event.preventDefault(), { capture: true, passive: false });
  root.addEventListener('pointerleave', ({ pointerType }) => {
    if (pointerType === 'touch' || held) return;
    mouse = null;
    tells('point', null);
    settles();
  });
  // A cat may walk up to a mouse that holds still, or away from it, and a menu goes when that has left it for a while.
  setInterval(() => {
    if (!up || !mouse || held || hands !== 'mouse' || document.hidden) return;
    tells('point', local(mouse));
    settles();
  }, 250);

  /* --- The toys ----------------------------------------------------------------------------------------------- */

  const toys = all('[data-toy]');
  const out = () => (rod ? rod.kind : nip ? 'nip' : null);
  function marks() {
    if (!up) return;
    for (const el of toys) if (el.ariaPressed != null) el.ariaPressed = String(el.dataset.toy === out());
  }

  /* Who is asked: somebody who is free, on the ground if there is one, the one that was asked longest ago. */
  const asked = new Map();
  function somebody() {
    const free = [...cats.values()].filter((cat) => cat.state !== 'gone' && !cat.held && !cat.hung && !cat.arc);
    const cost = (cat) => (cat.busy || cat.sport ? 8 : 0) + (cat.step?.to != null ? 4 : 0) + (cat.up ? 2 : 0) + (cat.child ? 1 : 0);
    const cat = free.sort((a, b) => cost(a) - cost(b) || (asked.get(a.id) || 0) - (asked.get(b.id) || 0))[0];
    if (cat) asked.set(cat.id, performance.now());
    return cat;
  }

  /* As if it had been chosen in the menu of that cat: see choose() in cats.js. */
  function brings(kind, from) {
    const now = performance.now();
    if (menu) shut('other');
    if (kind !== 'pet' && kind === out()) return kind === 'nip' ? sweep('press', now) : quit('press', now);
    if (onHand() || (rod && kind === 'nip')) quit('other', now);
    const cat = somebody();
    if (!cat) return;
    if (kind === 'pet') {
      if (cat.sport) retire(cat, now);
      cat.treat('pet', now);
    } else {
      const falls = kind === 'ball' || kind === 'nip'; // these come out of the button
      if (falls || hands !== 'mouse') tells('point', falls ? from : swings(cat, kind, 0));
      if (kind === 'nip') {
        if (cat.sport) retire(cat, now);
        strew(cat, now);
      } else bait(cat, now, kind);
    }
    if (hands === 'mouse') tells('point', mouse && local(mouse));
    else if (!onHand()) tells('point', null);
  }

  /* Nobody holds it: it was taken out with the keyboard or with a tap. The feather and the dot go to and fro before the cat by
     themselves until somebody takes them, and the bottle sprays a few times. */
  let dangling = 0;
  function rests() {
    cancelAnimationFrame(dangling);
    dangling = 0;
  }
  function swings(cat, kind, t) {
    const floor = innerHeight - GROUND;
    const x = cat.where(performance.now());
    if (kind === 'spray') return { x: x + (x > innerWidth / 2 ? -130 : 130), y: floor - 72 };
    const far = Math.min(200, innerWidth / 4);
    const middle = Math.min(Math.max(x, within(0) + far), within(Infinity) - far); // it is not to stop at the edge
    return { x: middle + far * Math.sin(t * 1.3) * Math.cos(t * 0.45), y: floor - (kind === 'laser' ? 14 : LINE + 44 + 34 * Math.sin(t * 2.1)) };
  }
  function dangles() {
    rests();
    const [mine, t0, { cat, kind }] = [rod, performance.now(), rod];
    if (kind === 'ball') return;
    const middle = { where: ((x) => () => x)(cat.where(t0)) }; // where it sat, and not where it runs
    let sprays = 0;
    const next = () => {
      dangling = 0;
      if (rod !== mine || menu) return;
      const t = (performance.now() - t0) / 1000;
      if (kind === 'spray') {
        const on = t % 2 > 0.7 && sprays < 3;
        if (on && !rod.on) {
          rod.on = true;
          stirs(performance.now());
        } else if (!on && rod.on) {
          eases(rod);
          sprays++;
        }
        if (sprays >= 3) return;
      } else tells('point', swings(middle, kind, t));
      if (!calm || kind === 'spray') dangling = requestAnimationFrame(next);
    };
    tells('point', swings(middle, kind, 0));
    dangling = requestAnimationFrame(next);
  }

  addEventListener('keydown', ({ key }) => {
    hands = 'keys';
    if (up && key === 'Escape' && onHand() && !spraying()) quit('escape', performance.now()); // the menu and the bottle hear it themselves
  }, first);
  for (const el of toys) {
    el.addEventListener('click', () => {
      if (!up) return;
      const { left, top, width, height } = el.getBoundingClientRect();
      brings(el.dataset.toy, local({ x: left + width / 2, y: top + height / 2 }));
      marks();
      settles();
    });
  }
})();
