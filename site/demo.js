'use strict';
/* The other side of the strip, as app/ui/try.js is it in the introduction: made-up sessions, a pointer that is told of, and
   what is kept only until the page is closed. On top of that the page has buttons for the toys and is used with a finger.

   Of the scripts of the app this uses, by name (site/build.mjs looks whether they are still there):
   global cats, rod, nip, menu, pressed, hauled, bait, strew, quit, sweep, shut, retire, row, over, within, things, put, replaceThings, fuss, spraying, stirs, eases, photograph, seeks, LINE, GROUND */
(() => {
  const root = document.documentElement;
  const stage = document.getElementById('stage');
  const all = (what) => [...document.querySelectorAll(what)];
  const the = (what) => document.querySelector(what);
  let up = false; // the scripts of the app are there

  /* --- The size of the strip ---------------------------------------------------------------------------------- */

  /* In a window that is not wide enough for all of the furniture and the cats beside it they are drawn smaller. The strip
     goes by the size of the window, and is told that of the stage instead: this many points of its own. */
  const ROOMY = [1280, 640]; // points: a window as wide and as high as this shows the cats in their full size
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
  const narrow = () => root.clientWidth < 640;

  /* --- What the strip keeps ----------------------------------------------------------------------------------- */

  const kept = {
    family: JSON.stringify({ // their menus have the other coats and natures. More than half of them are kittens
      cats: [['tuxedo', 'tease'], ['cheese', 'rascal'], ['tabby', 'lookout', true], ['calico', 'lounger', true], ['cheese', 'lovebug', true]].map(([coat, nature, kit = false], i) => ({ id: `c${i + 1}`, coat, nature, kit })),
      who: { login: 'c1', payment: 'c2', docs: 'c3', search: 'c4', tests: 'c5' },
    }),
    get things() { // asked for when the pictures of the furniture are known, and the words are there
      return (laid = JSON.stringify(furniture()));
    },
  };
  let laid = ''; // where all of it was put the last time. Since then somebody may have moved a piece, or put it away
  const own = { getItem: (key) => kept[key] ?? null, setItem: (key, value) => void Object.defineProperty(kept, key, { value, configurable: true }) };
  Object.defineProperty(window, 'localStorage', { value: own, configurable: true });

  /* What is up and where, in points from the right edge: all of it, as in the app, one piece beside the other from the right,
     but for what would stand behind the words. For each its picture, how much room there is to be above it for whoever is on it
     and the tag of who runs in it, and how much between it and the last one: before the bowl one sits and works. */
  const PIECES = { tower: ['prop-tower', 150, 16], wheel: ['prop-wheel-ring', 72, 12], bowl: ['prop-bowl', 64, 12], basin: ['prop-bowl-small', 40, 240] };
  function furniture() {
    const range = document.createRange();
    const words = all('h1 span, .lead, .trust, .get, .how').flatMap((el) => (range.selectNodeContents(el), [...range.getClientRects()]));
    words.push(...all('.toys button > *').map((el) => el.getBoundingClientRect())); // of the names a phone does not show no more than a point
    let from = 0;
    return Object.fromEntries(Object.entries(PIECES).map(([kind, [prop, over, by]]) => {
      const { w, h } = window.PROPS[prop];
      const [left, top] = [(size[0] - from - by - w) * scale, (size[1] - h - over) * scale];
      if (left < 0 || words.some((each) => each.right > left && each.left < left + w * scale && each.bottom > top)) return [kind, { up: false }];
      from += by + w;
      return [kind, { up: true, at: from - w / 2 }];
    }));
  }

  /* The window has another size now, or a phone was turned: what there is no longer room for goes, and what there is comes. */
  function arranges() {
    if (!up) return;
    const now = furniture();
    if (JSON.stringify(now) !== laid) {
      laid = JSON.stringify(now);
      for (const [kind, { up, at }] of Object.entries(now)) {
        if (up !== things.has(kind)) tells('thing', kind);
        if (up) put[kind].at = at;
      }
      replaceThings();
    }
    acts();
  }
  let settling = 0;
  addEventListener('resize', () => {
    clearTimeout(settling);
    settling = setTimeout(arranges, 200);
  });
  document.fonts.addEventListener('loadingdone', arranges); // until then the words may be higher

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
    the('meta[name="description"]').content = `${say('lead')} ${say('trust')}`;
    for (const el of all('[data-says]')) el.textContent = say(el.dataset.says);
    for (const el of all('[data-label]')) el.ariaLabel = say(el.dataset.label);
  }
  const tongue = the('.tongue');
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
     when its bubble is pressed, or after that time, as if it had been answered elsewhere. One that is over leaves, and comes
     back when somebody takes it up again. */
  const code = (on, secs) => ['work', 'code', on, secs];
  const run = (on, secs) => ['work', 'run', on, secs];
  const reads = (on, secs) => ['work', 'read', on, secs];
  const plan = (secs) => ['work', 'plan', '', secs];
  const think = (secs) => ['work', 'think', '', secs];
  const ask = (secs) => ['wait', 'ask', 'samples.ask', secs];
  const report = (secs) => ['wait', 'report', '', secs];
  const rest = (secs) => ['rest', 'rest', '', secs];
  const done = (secs) => ['over', '', '', secs];
  const WAITED = 9.6; // min: so long the first one has been waiting already. At ten the mug goes over
  const MOST = 2; // no more than this wait at a time
  const plays = [
    { id: 'login', title: 'samples.ask-name', mins: WAITED, steps: [ask(80), code('login.ts', 40), run('deploy.sh', 20), report(50), rest(90), plan(20), code('session.ts', 40)] },
    { id: 'payment', title: 'samples.work-name', kin: 'payment', steps: [run('pnpm test', 26), code('checkout.ts', 60), report(50), rest(80), reads('invoice.ts', 20), code('refund.ts', 40)] },
    { id: 'docs', title: 'samples.rest-name', steps: [code('install.md', 45), reads('README.md', 20), report(40), rest(100)] },
    { id: 'search', title: 'samples.report-name', steps: [rest(60), done(8), reads('index.ts', 20), code('search.ts', 30), run('pnpm bench', 24), ask(50), code('rank.ts', 40)] },
    { id: 'tests', title: 'samples.tests', kin: 'payment', child: true, steps: [code('cart.test.ts', 50), run('pnpm test', 20), code('tax.test.ts', 40), rest(60), done(8)] },
  ];
  const here = () => plays.filter((one) => state(one) !== 'over' && !(narrow() && one.id === 'docs'));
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
  const acts = () => tells('cats', sessions());
  function goesOn(one) {
    const waiting = here().filter((each) => each !== one && state(each) === 'wait').length;
    do one.at = (one.at + 1) % one.steps.length; while (state(one) === 'wait' && waiting >= MOST);
    [one.spent, one.mins] = [0, 0];
  }
  setInterval(() => {
    if (!up || document.hidden) return;
    const minute = plays.some((one) => state(one) === 'wait' && one.spent % 60 === 59);
    const next = plays.filter((one) => ++one.spent >= one.steps[one.at][3]);
    next.forEach(goesOn);
    if (next.length || minute) acts();
  }, 1000);

  /* --- Pictures that did not come ------------------------------------------------------------------------------- */

  /* What a rule of a style sheet shows is asked for only once as well: the toys, the faces in the menus and the buttons of
     this page. So is the o in its name. They are sought as the strip seeks its furniture, and put on anew when they are here.
     With a # behind it the address is another one to the style sheet, and the same to the server. */
  function mends() {
    const o = the('.mark img');
    seeks(o.getAttribute('src'), ({ src }) => o.naturalWidth || (o.src = `${src}#`));
    for (const { sheet } of all('link[rel="stylesheet"]')) {
      try {
        for (const { selectorText, cssText, style } of sheet.cssRules) {
          const [, at] = (selectorText && /url\("?([^")]+)/.exec(cssText)) || [];
          if (at) seeks(at, ({ src }) => (style.backgroundImage = `url(${src}#)`));
        }
      } catch {
        // opened from the disk
      }
    }
  }

  /* --- The other side ----------------------------------------------------------------------------------------- */

  const heard = {};
  const tells = (name, payload) => heard[name]?.({ payload });
  let wants = false; // the strip takes clicks where the pointer is now
  const does = {
    hello: () => ({ log: true, tags: 'brief', spread: 'left', calm: false, photo: true, ...spoken() }), // they run and jump whatever the system says; with `log` it says what it does, see `note`
    cats() {
      up = true;
      setTimeout(mends, 1000); // the cats come first
      return sessions();
    },
    go({ id }) { // a cat or its bubble was clicked
      const one = plays.find((each) => each.id === id);
      if (state(one) === 'wait') { // as if it had been answered
        goesOn(one);
        acts();
      } else fuss(cats.get(id), performance.now());
      return 'lost'; // there is no window to open here, and its bubble says that the app would
    },
    photo: (png, { headers }) => shows(new File([png], `Purrlord ${headers.taken}.png`, { type: 'image/png' })), // under the name it has in the app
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
    core: { invoke: async (name, args, more) => does[name]?.(args, more) },
    event: { listen: async (name, hears) => void (heard[name] = hears) },
  };

  /* --- The pointer -------------------------------------------------------------------------------------------- */

  /* All of it is heard here first and passed on to the strip in the strip's own points. A mouse is told of wherever it is. A
     finger is nowhere until it touches, so where it comes down is told first, and then it is known whether there is a cat. */
  let hands = 'mouse'; // what was used last: mouse, finger or keys
  let mouse = null; // where that is, in points of the window
  let held = null; // the press that is the strip's: whose bubble it is on (`says`), and whether it only takes a toy along (`leads`)
  const local = ({ x, y }) => ({ x: x / scale, y: y / scale });
  const opened = () => the('dialog[open]'); // something is in front of it all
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
    if (!event.isPrimary || !up || opened()) return;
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
    if (!event.isPrimary || !up || opened()) return;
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
    if (!event.isTrusted || opened()) return;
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
  // A cat may walk up to a mouse that holds still, or away from it. So it is told of as often as in the app: see POINTER in main.rs.
  let beat = 0;
  setInterval(() => {
    if (!up || !mouse || held || hands !== 'mouse' || document.hidden || (!wants && !rod && ++beat % 6)) return;
    tells('point', local(mouse));
    settles();
  }, 40);

  /* --- What comes up in front of it all --------------------------------------------------------------------------- */

  /* The files there are of the app, or a photo. The strip hears of no pointer meanwhile, and what was in the hand is let go of. */
  function opens(dialog) {
    if (opened()) return; // a photo takes a moment, and something else may have been asked for since
    [held, mouse] = [null, null];
    rests();
    tells('lost');
    tells('point', null);
    settles();
    dialog.showModal();
    dialog.focus(); // and none of its buttons is marked before the keyboard has been to it
  }
  for (const dialog of all('dialog')) {
    dialog.addEventListener('click', ({ clientX: x, clientY: y, detail }) => { // beside it. With the keyboard a click is nowhere
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      if (detail && (x < left || x > right || y < top || y > bottom)) dialog.close();
    });
  }

  /* The app is for a computer. What this is on: a phone or a tablet, which some say is a Mac, or one of the two it runs on. */
  const { userAgent, maxTouchPoints, userAgentData } = navigator;
  const MAC = /Macintosh/.test(userAgent) && maxTouchPoints < 2;
  const WINDOWS = /Windows NT/.test(userAgent);
  const HANDHELD = /iPhone|iPad|Android/.test(userAgent) || (/Macintosh/.test(userAgent) && !MAC);

  const files = the('.files');
  const suits = (name) => all('[data-file]').forEach((el) => (el.className = el.dataset.file === name ? 'main' : 'other'));
  if (WINDOWS) {
    files.prepend(the('[data-file^="windows"]').closest('section'));
    suits('windows-setup.exe');
  } else if (MAC) {
    suits('apple-silicon.zip'); // most have one, and only some browsers say so
    userAgentData?.getHighEntropyValues?.(['architecture']).then(({ architecture }) => architecture === 'x86' && suits('intel.zip'), () => {});
  }

  /* The names of the files have the version in them, so GitHub is asked which are the newest, once somebody wants one. Without
     an answer the links lead to the page of the newest release, where they are too. */
  const NEWEST = 'https://api.github.com/repos/purrlord/purrlord/releases/latest';
  let looked = false;
  async function looks() {
    if (looked) return;
    looked = true;
    try {
      const { assets } = await (await fetch(NEWEST)).json();
      for (const el of all('[data-file]')) el.href = assets.find(({ name }) => name.endsWith(`-${el.dataset.file}`))?.browser_download_url || el.href;
    } catch {
      looked = false; // the next time, perhaps
    }
  }
  const [get, send, needs] = all('.get > *');
  get.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || !files.showModal) return; // in a tab of its own, or a browser too old for this
    event.preventDefault();
    looks();
    opens(files);
  });

  /* On a phone the address of the page is sent to the computer instead. */
  if (HANDHELD) {
    [get.hidden, send.hidden, needs.dataset.says] = [true, false, 'there'];
    speak();
  }
  send.addEventListener('click', async () => {
    const url = `${the('link[rel="canonical"]').href}?lang=${lang}`;
    try {
      if (navigator.share) return await navigator.share({ url });
      await navigator.clipboard.writeText(url);
      needs.textContent = say('sent');
    } catch (error) {
      if (error.name !== 'AbortError') needs.textContent = url; // to be copied by hand
    }
  });

  /* A photo was taken. The app puts it into a folder; here it is shown, and saved or passed on from there. */
  const photo = the('.photo');
  const [share, save] = photo.querySelectorAll('.main');
  let taken = null;
  function shows(file) {
    if (save.href) URL.revokeObjectURL(save.href);
    taken = file;
    [save.href, save.download] = [URL.createObjectURL(file), file.name];
    photo.querySelector('img').src = save.href;
    share.hidden = !(HANDHELD && navigator.canShare?.({ files: [file] }));
    save.className = share.hidden ? 'main' : 'other';
    opens(photo);
  }
  share.addEventListener('click', () => navigator.share({ files: [taken] }).catch(() => {})); // thought better of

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
    if (kind === 'photo') return void photograph();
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
      dangling = requestAnimationFrame(next);
    };
    tells('point', swings(middle, kind, 0));
    dangling = requestAnimationFrame(next);
  }

  addEventListener('keydown', (event) => {
    hands = 'keys';
    if (opened()) event.stopImmediatePropagation(); // it is for what is in front
    else if (up && event.key === 'Escape' && onHand() && !spraying()) quit('escape', performance.now()); // the menu and the bottle hear it themselves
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
