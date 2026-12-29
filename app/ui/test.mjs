// node app/ui/test.mjs
// Runs cats.js against a made-up page and a made-up clock: sessions come, change state and go, and every time the
// page's one timer fires the cats are checked. It also counts how often the timer fires, because that is the load.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import './pages.test.mjs'; // the settings, the help and the introduction

const here = new URL('.', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, here), 'utf8');

// A clock that only moves when the test moves it.
let now = 0;
let ids = 0;
const timers = new Map(); // id -> { at, fn }
const clock = {
  setTimeout: (fn, ms = 0) => (timers.set(++ids, { at: now + Math.max(0, ms), fn }), ids),
  clearTimeout: (id) => void timers.delete(id),
  setInterval: () => 0,
};
let fires = 0;
function advance(ms, each) {
  const until = now + ms;
  for (;;) {
    const due = [...timers].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
    if (!due) break;
    timers.delete(due[0]);
    now = Math.max(now, due[1].at);
    due[1].fn();
    fires++;
    each?.();
  }
  now = until;
}

// Just enough of a page.
let tagWide = 120;
/* The choices of a menu, which stand in groups, and where each is, as cats.css has it. Of a cat: petting, and beside it the
   toys; under these the session's window, if it has one, and a photo, if there can be one, and beside that the coats and
   the age, and under all of that its nature, and a line that says what comes of it. Of a piece of furniture: its looks side by side, and beside them putting it away. */
const rows = (menu) => menu.children.flatMap((group) => group.children);
const being = (menu) => menu.children.find((group) => group.classList.contains('being'));
const dyes = (group) => group.children.length > 5; // with the dyed coats there are two rows of faces, and everything beside them stands in the middle
const wide = (menu) => {
  const [first, second] = menu.children.map((group) => group.children.length);
  if (menu.classList.contains('looks')) return [second ? 116 * first + 13 : 0, 72, second ? 124 : 72];
  return [113, Math.max(332, 64 * second + 8), dyes(being(menu)) ? 314 : 270]; // the left, how wide and how high all of it is
};
const placed = (el) => {
  const [group, menu] = [el.parent, el.parent.parent];
  const [i, nth] = [group.children.indexOf(el), menu.children.indexOf(group)];
  const [left, right] = wide(menu);
  if (menu.classList.contains('looks')) return el.classList.contains('as-away') ? [left + 8, left ? 34 : 8, 56, 56] : [8 + 116 * i, 8, 112, 108];
  if (nth === 0) return [8, 8, 96, 112];
  if (nth === 1) return [left + 8 + (i * (right - 16 - 56)) / (group.children.length - 1), 36, 56, 56];
  const low = dyes(being(menu)) ? 22 : 0;
  if (group.classList.contains('natures')) return [8 + (i * (left + right - 16 - 64)) / 5, 210 + 2 * low, 64, 28];
  if (group.classList.contains('opens')) return group.children.length > 1 ? [8 + 48 * i, 141 + low, 48, 48] : [28, 137 + low, 56, 56];
  const from = nth === 2 ? (left + right - 332) / 2 : left; // a cat of the house has no window: these stand in the middle
  if (low) return i < 7 ? [from + 8 + 52 * (i % 4), 137 + 52 * Math.floor(i / 4), 48, 48] : [from + 236, 163, 88, 48];
  return i < 4 ? [from + 8 + 52 * i, 141, 48, 48] : [from + 236, 141, 88, 48];
};
let larger = 1; // so many of them are a point: how large the cats are
function element(tag = 'div') {
  const classes = new Set();
  return {
    // of selectors only what the app asks for: a class, a tag or anything, and whose child it is
    matches(list) {
      const is = (el, one) => one === '*' || (one[0] === '.' ? el.classList.contains(one.slice(1)) : one === tag);
      return list.split(', ').some((each) => { const [one, over] = each.split(' > ').reverse(); return is(this, one) && (!over || (this.parent && is(this.parent, over))); });
    },
    style: { setProperty(name, value) { this[name] = value; }, getPropertyValue(name) { return String(this[name] ?? ''); } },
    textContent: '',
    children: [],
    // toggle() with no second value flips the class, as in a browser
    // as in a browser, setting className replaces every class
    get className() { return [...classes].join(' '); },
    set className(names) { classes.clear(); for (const c of names.split(' ').filter(Boolean)) classes.add(c); },
    get tagClasses() { return [...classes]; },
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
    append(...kids) { for (const k of kids) { k.remove(); k.parent = this; this.children.push(k); } },
    prepend(kid) { kid.remove(); kid.parent = this; this.children.unshift(kid); },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((k) => k !== this); },
    get offsetLeft() { return classes.has('choice') ? placed(this)[0] : 0; },
    get offsetTop() { return classes.has('choice') ? placed(this)[1] : classes.has('does') ? wide(this.parent)[2] - 24 : 0; },
    get offsetWidth() { // as cats.css has it
      if (classes.has('menu')) return wide(this)[0] + wide(this)[1];
      if (classes.has('choice')) return placed(this)[2];
      if (stage.classList.contains('bare')) return 0;
      return Math.min(tagWide, classes.has('small') || classes.has('slim') ? 92 : classes.has('name') ? 132 : Infinity);
    },
    get offsetHeight() { return classes.has('menu') ? wide(this)[2] : classes.has('choice') ? placed(this)[3] : classes.has('does') ? 24 : classes.has('terse') ? 26 : classes.has('name') ? 24 : 44; },
    swings: [], // what was animated by hand
    animate(frames, how) { const swing = [frames, how]; this.swings.push(swing); return { cancel: () => void (swing.over = true) }; },
    heard: {},
    addEventListener(name, fn) { this.heard[name] = fn; },
    setPointerCapture() {},
    // a picture read back from a canvas: everything is drawn but its upper right quarter
    getContext() { return { drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Proxy({}, { get: (_, i) => { const at = (i - 3) / 4; return at % w > w / 2 && at / w < h / 2 ? 0 : 255; } }) }) }; },
    getBoundingClientRect() { // a web view lays out in whole 64ths of its own pixels
      return { x: 0, y: 0, width: Math.floor((parseFloat(this.style.width) || 0) * larger * 64) / 64 / larger, height: 0, bottom: 0 };
    },
  };
}
const said = (lang) => ({ lang, words: JSON.parse(read(`words/${lang}.json`)) }); // as the other side says it
const stage = element();
const root = {}; // the page's own element: it says which language the page is in
const calls = { curtain: [], note: [], family: [], profile: [], grab: [], moving: [], back: [], toy: [], go: [], things: [], air: [] };
let opens = ''; // the word for why the window of a clicked cat does not open: none if it does
const WEEK = 7 * 24 * 60 * 60 * 1000;
const kept = { seats: JSON.stringify({ s3: [1300, Date.now() - WEEK / 2], old: [500, Date.now() - WEEK - 1], 2: 700 }), things: JSON.stringify({ wheel: { up: false }, tower: { up: false }, bowl: { up: false } }) }; // what the page keeps between runs: the cat of s3 was moved before, that of another session as well, but more than a week ago, there is a seat as they were kept once, by its number, and the furniture was taken away
const heard = {};
const system = { matches: false, addEventListener(name, fn) { this.changed = fn; } }; // the system's own "reduce motion"
const windowHeard = {};
const window = {
  innerWidth: 1600,
  innerHeight: 480,
  addEventListener: (name, fn) => void (windowHeard[name] = fn),
  __TAURI__: {
    core: { invoke: async (name, args) => (name === 'hello' ? { log: true, tags: 'full', ...said('ko') } : name === 'cats' ? [] : name === 'go' ? (calls.go.push(args), opens) : void calls[name].push(args)) },
    event: { listen: async (name, fn) => void (heard[name] = fn) },
  },
};
const unread = new Set(); // pictures that take for ever to read
let spoilt = null; // and those that cannot be read, a pattern
const awaited = new Map(); // and what is waited for with each
const unread_ = (name) => { for (const list of ['warmed', 'seen', 'since']) vm.runInContext(list, context).delete(name); }; // as if it had never been asked for
const done = (value) => ({ then: (ok) => done(ok ? ok(value) : value), catch: () => done(value) }); // read at once: the test's clock does not wait for promises
const page = (window) => ({
  window, ...clock, console,
  requestAnimationFrame: (fn) => clock.setTimeout(fn, 16), // a frame is a timer here: the test's clock runs it

  document: { documentElement: root, getElementById: () => stage, createElement: element, hidden: false, addEventListener: (name, fn) => void (heard[name] = fn) },
  performance: { now: () => now },
  matchMedia: () => system,
  navigator: { language: 'ko-KR', vendor: 'Google Inc.' },
  localStorage: { getItem: (key) => kept[key] ?? null, setItem: (key, value) => void (kept[key] = value) },
  Image: function () { // a picture is an element too
    const img = element('img');
    const waits = []; // told once the test lets the picture be read
    img.decode = () => (spoilt?.test(img.src) ? { then: (_, no) => void no(new Error('cannot be read')) } : unread.has(img.src) ? { then: (read) => { waits.push(read); awaited.set(img.src, () => waits.splice(0).forEach((fn) => fn())); } } : done());
    let at = '';
    return Object.defineProperty(img, 'src', { get: () => at, set(value) { // what listens to it hears at once what has become of it
      at = value;
      if (!img.onload) return;
      if (spoilt?.test(at)) return img.onerror();
      if (!unread.has(at)) return img.onload();
      const others = awaited.get(at);
      awaited.set(at, () => (others?.(), img.onload()));
    } });
  },
  devicePixelRatio: 2,
});
/* A script of the page. In a round only what another session started is a kitten, so that it is known who is one; who else
   is has a round of its own, with `mixed`. */
let mixed = false;
function loads(name, world) {
  vm.runInContext(read(name), world);
  if (name === 'family.js' && !mixed) vm.runInContext('tiny = (cat) => Boolean(cat.child)', world);
}
const context = vm.createContext(page(window));
vm.runInContext('let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;', context); // the same run every time
vm.runInContext(read('sprites/moves.js'), context);
Object.assign(window.MOVES, JSON.parse(read('test.drawn.json'))); // first drawings that the app does without: here the films are taken away, and the cats need something to be shown in
const newTower = Object.fromEntries(['prop-tower', 'prop-tower-front', 'prop-tower-pom'].map((name) => [name, window.PROPS[name]])); // it has a test of its own, and the others are for one with five boards
for (const name of Object.keys(newTower)) delete window.PROPS[name];
window.PROPS['prop-tower'] = { w: 283, h: 300, perches: [[216.3, 65.5, 131.1], [65.1, 104.9, 120.7], [212.4, 160.3, 130.5], [67.3, 210.3, 131.1], [140.6, 297.6, 133.5]] };
const films = Object.fromEntries(Object.entries(window.MOVES).filter(([, m]) => m.cols));
for (const name of Object.keys(films)) delete window.MOVES[name]; // the films have a test of their own, with made-up ones
vm.runInContext(read('dye.js'), context); // there is nothing here to dye with, so only the coats there are pictures of; the others have a test of their own
vm.runInContext(read('sight.js'), context);
vm.runInContext(read('things.js'), context);
vm.runInContext(read('ball.js'), context);
vm.runInContext(read('nip.js'), context);
vm.runInContext(read('kits.js'), context);
vm.runInContext(read('romps.js'), context);
vm.runInContext(read('natures.js'), context);
loads('family.js', context);
vm.runInContext(read('water.js'), context);
vm.runInContext(read('love.js'), context);
vm.runInContext(read('cup.js'), context);
vm.runInContext(read('home.js'), context);
vm.runInContext(read('photo.js'), context);
vm.runInContext(read('cats.js'), context);
await new Promise((done) => setImmediate(done)); // the page's start-up awaits
await new Promise((done) => setImmediate(done));
assert.ok(heard.cats && heard.curtain, 'the page listens for cats and for the curtain');
// Which cat a session had and which came last is not kept, but where that is what is looked at: the rounds say who is who
// by the order they come in.
/* The cat of each session as it is written down, and the other way round. */
const household = () => {
  const { cats: all, who } = JSON.parse(kept.family);
  return Object.fromEntries(Object.entries(who).map(([id, one]) => [id, typeof one === 'string' ? all.find((each) => each.id === one) : one]));
};
const each_ = (what) => Object.fromEntries(Object.entries(household()).map(([id, one]) => [id, one[what]]));
const settles = (list) => (kept.family = JSON.stringify({ cats: Object.values(list).map((one, i) => ({ id: `c${i + 1}`, name: `N${i + 1}`, coat: 'calico', nature: 'lounger', ...one })), who: Object.fromEntries(Object.keys(list).map((id, i) => [id, `c${i + 1}`])) }));
const remembers = (on) => vm.runInContext(on ? 'welcomes = keeps' : 'Object.assign(family, { cats: [], who: {} }); welcomes = (cat, first) => family.who[cat.id] || guest(fur(cat, first), Boolean(cat.child))', context);
vm.runInContext('var keeps = welcomes', context);
vm.runInContext('natured = (coat) => KINDRED[coat]', context); // so that each is known by its coat here too. Natures have a test of their own, and so has who lives here
remembers(false);

{ // The files share one scope: of two functions with the same name only the last would be there.
  const names = ['dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js'].flatMap((name) => [...read(name).matchAll(/^(?:async )?function\*? (\w+)/gm)].map(([, each]) => each));
  assert.deepEqual(names.filter((each, i) => names.indexOf(each) !== i), []);
}
const cats = vm.runInContext('cats', context);
assert.deepEqual(Object.keys(vm.runInContext('lairs', context)), ['s3'], 'who has not been here for a week is forgotten');
const lairs = () => Object.fromEntries(Object.entries(JSON.parse(kept.seats)).map(([id, [x]]) => [id, x]));
const MOVES = window.MOVES;
const EDGE = vm.runInContext('EDGE', context);
const LEFT = vm.runInContext('LEFT', context); // the moves that were drawn facing left
const finest = vm.runInContext('finest', context);

function check() {
  for (const cat of cats.values()) {
    assert.ok(MOVES[cat.move], `${cat.coat} shows a move that exists: ${cat.move}`);
    assert.ok(Number.isInteger(cat.frame) && cat.frame >= 0 && cat.frame < (MOVES[cat.move].n || 8), `${cat.move} frame ${cat.frame}`);
    assert.ok(cat.move.startsWith(`${cat.coat}-`), `${cat.coat} only shows its own pictures, not ${cat.move}`);
    const { backgroundImage, backgroundSize } = cat.pic.style;
    if (backgroundImage !== 'none') assert.ok(/^[1-9][\d.]*px [1-9][\d.]*px$/.test(backgroundSize), `${cat.move} can be seen: its picture is ${backgroundSize}`);
    const x = cat.where(now);
    if (cat.side) { // its tag is beside it
      const { left, right } = cat.tagBox() || { left: 0, right: 0 }; // or it has none
      assert.ok(left >= 0 && right <= window.innerWidth, `${cat.coat}'s tag is from ${left} to ${right}`);
    } else if (!cat.arc) assert.ok(x >= (cat.sport || cat.busy === 'home' ? 72 : 116) && x <= window.innerWidth + EDGE + (cat.comes || cat.place ? 500 : 0) + 1, `${cat.coat} is at ${x}: its tag would be cut off`);
    assert.ok(cat.wake > now - 17, `${cat.coat} asks to be woken in the past`); // the timer never sleeps less than 16 ms, and a frame of another cat's fall may come in between
    if (!cat.queued) assert.equal(cat.pic.classList.contains('flip'), cat.flip !== LEFT.has(cat.move), `${cat.coat} faces the way it is going in ${cat.move}`);
    assert.equal(typeof cat.flip, 'boolean');
    const stands = cat.on || cat.stood;
    if (cat.up && !cat.arc && !cat.held && !cat.hung && !cat.sport && !cat.late) assert.ok(stands && Math.abs(x - stands.thing.x - stands.dx) <= stands.w / 2 + 4, `${cat.coat} is on something and not in the air: ${cat.up} up at ${Math.round(x)} in ${cat.move}, ${cat.state}`);
    const reach = MOVES[cat.move].tall[cat.frame];
    if (!cat.sport && !cat.arc) assert.ok(cat.lifted >= reach && (cat.on || cat.up || cat.lifted <= MOVES[cat.move].h), `${cat.coat}'s tag is over its head: ${cat.lifted} over ${reach}`);
    const { berth } = cat;
    assert.equal(cat.tag.style.translate, berth?.side ? `${berth.side < 0 ? `calc(-100% - ${berth.clear}px)` : `${berth.clear}px`} ${-berth.low}px` : `${berth?.shift ? `calc(-50% + ${berth.shift}px)` : '-50%'} ${-(berth ? berth.low : cat.lifted + 10 + cat.above)}px`, 'the tag is where it belongs');
    assert.deepEqual([cat.tag.classList.contains('left'), cat.tag.classList.contains('right'), cat.tag.classList.contains('terse')], [cat.side < 0, cat.side > 0, Boolean(berth?.terse)]);
    if (!cat.hung && !cat.busy && !cat.place && !cat.up && !cat.arc && !(cat.step && cat.step.to != null) && Math.abs(x - cat.home) <= 3 && (cat.coat === 'tabby' || cat.coat === 'tuxedo')) assert.equal(cat.flip, false, `${cat.coat} has no reason to turn around at its seat`);
  }
}

/* Goes on until a cat is shown in this move: what it does and when is left to chance. */
const until = (cat, move, each = check) => {
  for (let i = 0; i < 6000 && cat.move !== finest(move); i++) advance(250, each);
  assert.equal(cat.move, finest(move), `${cat.coat} comes to ${move} in time`);
};

const KIND = { work: 'code', wait: 'report', rest: 'rest' };
const session = (state, i, more) => ({ id: `s${i}`, state, doing: KIND[state], title: `세션 ${i}`, detail: state === 'work' ? 'cats.js' : '', mins: 0, born: i, ...more });
const send = (...states) => heard.cats({ payload: states.flatMap((state, i) => (state ? [session(state, i)] : [])) });
const tags = () => [...cats.values()].map((c) => `${c.what.textContent} / ${c.who.textContent} / ${c.tag.tagClasses.join(' ')}`);
const count = (ms) => { const before = fires; advance(ms, check); return (fires - before) / (ms / 1000); };

// Four sessions start working: one cat each, each in a different coat, and the page asks for nothing else.
send('work', 'work', 'work', 'work');
const coat = (i) => cats.get(`s${i}`).coat;
assert.equal(coat(0), 'tabby', 'the first session to work gets the cat with the desk');
assert.equal(new Set([0, 1, 2, 3].map(coat)).size, 4, 'four sessions, four coats');
const [second, third] = [coat(1), coat(2)];
assert.deepEqual(tags(), [0, 1, 2, 3].map((i) => `코딩 중 · cats.js / 세션 ${i} / tag work`), 'every tag says what its session does and which it is');
const called = (id) => vm.runInContext('named', context)({ id, title: '로그인 고치기' });
assert.deepEqual(['claude:1', 'codex:1', 'opencode:ses_1', 'gemini:1'].map(called), ['로그인 고치기', 'Codex · 로그인 고치기', 'OpenCode · 로그인 고치기', 'Gemini · 로그인 고치기'], 'a session that is not one of Claude Code says whose it is');
const busy = count(60_000);

// What a session is doing changes while it works: only the words change, the cat goes on.
const coding = cats.get('s0');
const step = coding.step;
heard.cats({ payload: [session('work', 0, { doing: 'run', detail: '테스트 돌리기' }), session('work', 1, { doing: 'think', detail: '' }), session('work', 2), session('work', 3)] });
assert.deepEqual(tags().slice(0, 2), ['명령 실행 중 · 테스트 돌리기 / 세션 0 / tag work', '생각하는 중 / 세션 1 / tag work']);
assert.equal(coding.step, step, 'the tabby was not interrupted');

// Two walkers never stand on the same spot for long while working; the sitters stay on their seats.
const seated = [...cats.values()].filter((c) => c.coat === 'tabby' || c.coat === 'tuxedo');
assert.ok(seated.every((c) => c.where(now) === c.home), 'the tabby and the tuxedo stay at their seats');

// Their turns end: everyone goes home and holds still between small moves.
send('wait', 'wait', 'wait', 'wait');
assert.deepEqual(tags(), [0, 1, 2, 3].map((i) => `보고 올림 · 방금 / 세션 ${i} / tag wait hop`), 'a waiting tag is the yellow one and hops');
heard.cats({ payload: [session('wait', 0, { mins: 3 }), session('wait', 1, { doing: 'ask', detail: '오늘 배포할까요?' }), session('wait', 2, { doing: 'stuck', mins: 12 }), session('wait', 3)] });
assert.deepEqual(tags().slice(0, 3).map((t) => t.split(' / ')[0]), ['보고 올림 · 3분 전', '답 기다림 · 오늘 배포할까요?', '권한 창 확인 · 12분째']);
advance(20_000, check);
assert.ok([...cats.values()].every((c) => Math.abs(c.where(now) - c.home) < 1), 'everyone waits at its seat');
const waiting = count(60_000);

// Nothing happens for a long time: resting cats ask for little.
heard.cats({ payload: [0, 1, 2, 3].map((i) => session('rest', i, { mins: 25 })) });
assert.equal(tags()[0], '쉬는 중 · 25분째 / 세션 0 / tag rest');
advance(20_000, check);
const resting = count(600_000); // long enough that it does not go by who happens to be in a film

// Back to work from rest, then one session ends while the others go on.
send('work', 'work', 'work', 'work');
advance(10_000, check);
send('work', null, 'work', 'work');
advance(15_000, check);
assert.equal(cats.size, 3, 'the second cat has left');
send('work', 'work', 'work', 'work');
advance(1_000, check);
assert.equal(coat(1), second, 'a new session takes the coat nobody wears');

// A cat that is leaving is called back; then everything ends and the page says the strip can be hidden.
send('work', 'work', null, 'work');
advance(300, check);
send('work', 'work', 'work', 'work');
advance(5_000, check);
assert.equal(cats.size, 4, 'the cat that was leaving came back');
assert.equal(coat(2), third, 'and it is the same cat');
send();
advance(15_000, check);
assert.equal(cats.size, 0, 'everyone has left');
assert.equal(stage.children.length, 0, 'and nothing is left on the page');
assert.equal(calls.curtain.at(-1).on, false, 'the page asks for the strip to be hidden');
assert.equal(timers.size, 0, 'with no cats there is no timer');

// Paused (the strip is hidden): nothing fires.
send('work');
heard.curtain({ payload: false });
const hidden = count(30_000);
heard.curtain({ payload: true });
advance(2_000, check);
// Nor when it is on the screen and something covers all of it; and it takes both to go on.
context.document.hidden = true;
heard.visibilitychange();
assert.equal(count(30_000), 0, 'nobody can see them');
heard.curtain({ payload: true });
assert.equal(count(5_000), 0, 'not yet');
context.document.hidden = false;
heard.curtain({ payload: false });
heard.visibilitychange();
assert.equal(count(5_000), 0, 'nor now');
heard.curtain({ payload: true });
assert.ok(count(60_000) > 0.5, 'they go on');
advance(2_000, check);

// A cat is picked up and put down. The strip takes clicks only while the pointer is on a cat.
send();
advance(15_000, check);
send('wait', 'wait');
advance(20_000, check);
const [carriedCat, other] = [cats.get('s0'), cats.get('s1')];
const floor = window.innerHeight;
const grabbed = () => `${calls.grab.at(-1).on ? 'takes clicks' : 'lets clicks through'} ${calls.grab.at(-1).carrying ? 'carrying' : 'empty-handed'}`;
const press = (x, y) => ({ clientX: x, clientY: y, button: 0, pointerId: 1, preventDefault() {} });
assert.equal(carriedCat.home, 1600 - 120, 'the first seat is where it always was');
heard.point({ payload: { x: 300, y: floor - 30 } });
assert.equal(calls.grab.length, 0, 'the pointer is on nobody: clicks go through');
// Most presses below pick a cat up at once, as if they had already been held for a while; the ones that are clicks
// come through `tap`.
const down = stage.heard.pointerdown;
stage.heard.pointerdown = (event) => {
  down(event);
  vm.runInContext('if (pressed) lift()', context);
};
stage.heard.pointerdown(press(300, floor - 30));
assert.equal(calls.grab.length, 0, 'and a click there picks nobody up');
heard.point({ payload: { x: carriedCat.home + 6, y: 6 } });
assert.equal(calls.grab.length, 0, 'over a cat is not on it');
heard.point({ payload: { x: carriedCat.home + 6, y: floor - 30 } });
assert.equal(grabbed(), 'takes clicks empty-handed', 'the pointer is on a cat: the strip takes clicks');
const [hanging, SHORT, LONG] = ['hanging', 'SHORT', 'LONG'].map((name) => vm.runInContext(name, context));
const hand = (x, up) => ({ clientX: x, clientY: floor - 8 - up }); // the pointer, this high over the ground
const over_ = (y) => floor - 8 - y; // and the other way round
// How the page has drawn a cat in hand: how far it is raised and how far it has swung.
const drawn = (cat) => {
  const m = /^translate\(([-\d.]+)px,([-\d.]+)px\) rotate\(([-\d.]+)rad\)/.exec(cat.grip.style.transform);
  return { up: -Number(m[2]), turn: Number(m[3]) };
};
const paws = (cat) => cat.hung.nh - hanging(cat.hung.tall, cat.hung.s); // how far over the ground a cat that hangs straight ends
const hangs = `${carriedCat.coat}-hang`;
const tall = MOVES[hangs].h;
stage.heard.pointerdown(press(carriedCat.home + 6, floor - 30));
assert.equal(grabbed(), 'takes clicks carrying');
assert.ok(carriedCat.el.classList.contains('held'));
assert.equal(carriedCat.move, hangs, 'in hand it shows the frames it hangs in');
assert.equal(carriedCat.frame, 0, 'the long one first');
assert.equal(carriedCat.hung.bands.length, Math.ceil(tall / 10), 'cut into bands from its scruff to its paws');
assert.equal(carriedCat.pic.style.visibility, 'hidden', 'and the whole picture is put away');
assert.equal(carriedCat.hung.s, SHORT, 'just taken, it is still gathered');
assert.ok(carriedCat.hung.nh < tall - 10, 'so its scruff is no higher than it sat');
let longest = -1;
advance(300, () => { check(); longest = Math.max(longest, carriedCat.hung.s); });
assert.ok(longest > LONG + 0.05, `taken up, it is drawn out past how it hangs and springs back: ${longest.toFixed(2)}`);
assert.ok(paws(carriedCat) >= 10, 'its paws are off the ground');
assert.ok(Math.abs(carriedCat.where(now) - carriedCat.taken) < 0.01, 'taken and not carried anywhere, it hangs where it sat');
const { by, over } = carriedCat.hung; // the scruff stays this far beside the pointer and this far over it
assert.ok(over > 60, 'the scruff is well over the pointer: the cat was taken by its body');
stage.heard.pointermove(hand(500, 60));
advance(400, check);
assert.ok(Math.abs(carriedCat.hung.nx - (500 + by)) < 1, 'carried off, its scruff goes where the hand goes');
assert.ok(Math.abs(carriedCat.hung.nh - (60 + over)) < 1, 'and up as far as the hand went up');
assert.ok(Math.abs(drawn(carriedCat).up - (carriedCat.hung.nh - tall)) < 0.06, 'and it is drawn there');
assert.ok(carriedCat.hung.nh < carriedCat.hung.high - 5, 'there is room over it yet');
stage.heard.pointermove(hand(500, 300));
advance(400, check);
assert.equal(carriedCat.hung.nh.toFixed(1), carriedCat.hung.high.toFixed(1), 'raised as far as it goes, it stops and the hand goes on');
assert.ok(carriedCat.hung.high + 70 < floor - 8, 'with the top of the strip left free over it');
stage.heard.pointermove(hand(500, 280));
advance(400, check);
assert.ok(Math.abs(carriedCat.hung.nh - (carriedCat.hung.high - 20)) < 1, 'and comes down with the hand the moment it turns back');
stage.heard.pointermove(hand(500, 262)); // a little over where it hangs clear of the ground
advance(400, check);
heard.cats({ payload: [session('work', 0), session('wait', 1)] });
advance(5_000, check);
assert.ok(Math.abs(carriedCat.hung.nx - (500 + by)) < 1, 'its session went back to work, and it stays in hand');
assert.ok(carriedCat.hung.still, 'left alone it hangs still');
assert.equal(carriedCat.frame, 2, 'with its back legs drawn up');
assert.ok(Math.abs(drawn(carriedCat).turn) < 0.02, 'straight under its scruff');
assert.ok(Math.abs(carriedCat.hung.s - LONG) < 0.01, 'a little longer than it was drawn');
const frames = carriedCat.hung.frames;
advance(5_000, check);
assert.equal(carriedCat.hung.frames, frames, 'and a cat that hangs still asks for no frames');

// Shaken from side to side it swings, its legs trailing on the side it swung out to; left alone the swing dies down.
let widest = 0;
const seen = new Set();
for (let i = 0; i < 8; i++) {
  stage.heard.pointermove(hand(i % 2 ? 440 : 560, 262));
  advance(190, () => { check(); widest = Math.max(widest, Math.abs(drawn(carriedCat).turn)); seen.add(carriedCat.frame); });
}
assert.ok(widest > 0.5, `shaken, it swings: ${widest.toFixed(2)} rad`);
assert.ok(widest <= 1.26, 'but never over the top');
assert.ok(seen.has(1) && seen.has(3), `its legs trail to either side: frames ${[...seen]}`);
stage.heard.pointermove(hand(500, 262));
advance(6_000, check);
assert.ok(carriedCat.hung.still && carriedCat.frame === 2, 'the swing dies down');

// Shaken up and down it gets longer and shorter, and its paws stay out of the ground.
let [most, least, lowest] = [-1, 1, 99];
for (let i = 0; i < 10; i++) {
  stage.heard.pointermove(hand(500, i % 2 ? 222 : 292));
  advance(150, () => { check(); most = Math.max(most, carriedCat.hung.s); least = Math.min(least, carriedCat.hung.s); lowest = Math.min(lowest, paws(carriedCat)); });
}
assert.ok(most - least > 0.15, `shaken, it springs: from ${least.toFixed(2)} to ${most.toFixed(2)}`);
assert.ok(lowest > -0.01, `and never reaches into the ground: ${lowest.toFixed(1)}`);
stage.heard.pointermove(hand(500, 262));
advance(4_000, check);

// The hand cannot take it under the ground, over the top of the strip, or off the screen.
stage.heard.pointermove(hand(500, -400));
advance(900, check);
assert.equal(carriedCat.hung.nh.toFixed(1), carriedCat.hung.floor.toFixed(1), 'let right down, it stands on its back paws');
assert.ok(carriedCat.hung.s < SHORT + 0.03 && paws(carriedCat) > -0.01, 'gathered, and no lower');
advance(4_000, check);
assert.ok(carriedCat.hung.still, 'and left standing there it asks for no frames either');
stage.heard.pointermove(hand(500, 400));
advance(600, check);
assert.equal(carriedCat.hung.nh.toFixed(1), carriedCat.hung.high.toFixed(1), 'held high, it goes no higher than it may');
heard.point({ payload: { x: 420, y: floor - 8 - 120 } });
advance(600, check);
assert.ok(Math.abs(carriedCat.hung.nx - (420 + carriedCat.hung.by)) < 1 && Math.abs(carriedCat.hung.by - by) < 0.01, 'the pointer is followed this way too');
stage.heard.pointermove(hand(-50, 120));
advance(900, check);
assert.ok(Math.abs(carriedCat.where(now) - 116) < 1, 'it cannot be carried so far that its tag is cut off');

// Let go in the middle of a swing, it drops, turns itself upright on the way and lands on its feet.
stage.heard.pointermove(hand(560, 400)); // up as high as it goes
advance(500, check);
stage.heard.pointermove(hand(500, 400));
advance(250, check); // the hand has stopped by now, and the cat still swings
for (let i = 0; i < 60 && Math.abs(drawn(carriedCat).turn) < 0.15; i++) advance(16, check); // at the end of a swing
const askew = Math.abs(drawn(carriedCat).turn);
assert.ok(askew > 0.1, `it is let go askew: ${askew} rad`);
const from = carriedCat.where(now);
stage.heard.pointerup({});
assert.equal(grabbed(), 'takes clicks empty-handed');
assert.ok(!carriedCat.el.classList.contains('held'));
assert.ok(carriedCat.el.classList.contains('aloft'), 'it is in the air');
assert.equal(carriedCat.move, `${carriedCat.coat}-fall`, 'in the frames it falls in');
assert.ok(!carriedCat.spine && !carriedCat.grip.children.some((kid) => kid.className === 'spine') && carriedCat.pic.style.visibility === '', 'the bands are gone and the whole picture is back');
assert.equal(lairs().s0, undefined, 'its seat is not kept before it is down');
const falling = now;
let [landed, spot] = [0, null];
const fell = [];
advance(1_500, () => {
  check();
  if (carriedCat.hung && fell.at(-1) !== carriedCat.frame) fell.push(carriedCat.frame);
  if (!carriedCat.hung && !landed) [landed, spot] = [now, carriedCat.where(now)];
});
assert.deepEqual([fell[0], fell.at(-2), fell.at(-1)], [0, 2, 3], `let go, then upright with its legs down, then landed: frames ${fell}`);
assert.ok(landed - falling > 300 && landed - falling < 1_200, `the fall and the landing take a moment: ${landed - falling} ms`);
const put = carriedCat.home;
assert.ok(Math.abs(put - from) < 90, `it comes down about where it was let go: ${Math.round(put - from)} off`);
assert.equal(spot, put, 'and that is where it is');
assert.deepEqual(lairs(), { s3: 1300, s0: Math.round(1600 - put) }, 'where it came down is its seat, and the seat is kept');
assert.equal(carriedCat.grip.style.transform, '', 'upright and on the ground');
assert.ok(!carriedCat.el.classList.contains('aloft'));
advance(30_000, check);
assert.equal(carriedCat.state, 'work', 'it does what its session does now');
assert.ok(Math.abs(carriedCat.where(now) - put) <= 140, 'and works close to where it was put');
assert.equal(other.home, 1600 - 120 - 232, 'nobody else moved');
heard.point({ payload: null });
assert.equal(grabbed(), 'lets clicks through empty-handed', 'the pointer left: clicks go through again');

// Thrown: let go while the hand is moving fast, it flies on that way, upright, and lands further on. (Its film has a test of its own.)
heard.point({ payload: { x: other.home, y: floor - 30 } });
stage.heard.pointerdown(press(other.home, floor - 30));
advance(600, check);
for (let i = 1; i <= 12; i++) {
  stage.heard.pointermove(hand(other.home - i * 20, 22 + i * 4));
  advance(16, check);
}
const let_go = other.where(now);
stage.heard.pointerup({});
const flight = other.hung.air;
assert.ok(flight.vx < -600 && !flight.flip, `it leaves the hand fast: ${Math.round(flight.vx)} points a second`);
assert.ok(other.flip, 'facing the way it flies');
let round = 0;
const leant = Math.abs(other.hung.lean);
advance(2_000, () => { check(); if (other.hung) round = Math.max(round, Math.abs(other.hung.air.phi)); });
assert.ok(!other.hung, 'it is down');
assert.ok(round <= leant + 0.01, `the picture is not turned over: ${round.toFixed(1)} rad`);
assert.ok(other.home < let_go - 150 && other.home >= 116, `and landed further on: ${Math.round(let_go - other.home)} points`);
assert.equal(other.grip.style.transform, '');
heard.point({ payload: null });

// Thrown up: the hand goes on up past where the cat can be raised. Let go there, the cat flies up into the room
// the strip keeps over it and comes down where it was.
const under = other.home;
heard.point({ payload: { x: under, y: floor - 30 } });
stage.heard.pointerdown(press(under, floor - 30));
advance(600, check);
for (let i = 1; i <= 12; i++) {
  stage.heard.pointermove(hand(under, 22 + i * 20));
  advance(16, check);
}
assert.ok(other.hung.nh <= other.hung.high + 0.01 && other.hung.up + other.hung.over < other.hung.high + 0.01, 'the hand went on and the cat is no higher than it may be');
stage.heard.pointerup({});
const tossed = other.hung.air;
const [left_at, rising] = [tossed.ch, tossed.vh];
assert.ok(rising > 300 && Math.abs(tossed.vx) < 1, `it leaves the hand upwards: ${Math.round(rising)} points a second`);
let peak = 0;
advance(2_000, () => { check(); if (other.hung) peak = Math.max(peak, other.hung.air.ch); });
assert.ok(peak > left_at + 25 && peak <= tossed.ceil + 0.01, `it goes up ${Math.round(peak - left_at)} points and stays on the strip`);
assert.ok(!other.hung && other.home === under, 'and comes down where it was');
heard.point({ payload: null });

// A cat that comes back sits where it was put; the menu puts every seat back.
send();
advance(20_000, check);
send('wait', 'wait', 'wait', 'wait');
advance(20_000, check);
assert.deepEqual([0, 1, 2, 3].map((i) => cats.get(`s${i}`).home), [1600 - Math.round(1600 - put), 1600 - lairs().s1, 1600 - 120 - 464, 1600 - 1300], 'those of s0, s1 and s3 are where they were put, now and before this run');
heard.seats();
assert.deepEqual([0, 1, 2, 3].map((i) => cats.get(`s${i}`).home), [0, 1, 2, 3].map((n) => 1600 - 120 - 232 * n));
assert.ok([...cats.values()].every((c) => c.where(now) === c.home), 'and everyone is on them');
assert.deepEqual(JSON.parse(kept.seats), {});

// A cat that is pressed and let go where it sits has not been moved.
const pressed = cats.get('s1');
const WAITING = ['cheese-pounce', 'cheese-call', 'cheese-bell'].map(finest);
heard.point({ payload: { x: pressed.home, y: floor - 30 } });
stage.heard.pointerdown(press(pressed.home, floor - 30));
advance(200, check);
stage.heard.pointermove(hand(pressed.home + 2, 22));
advance(200, check);
stage.heard.pointerup({});
advance(1_000, check);
assert.equal(pressed.home, 1600 - 120 - 232);
assert.equal(pressed.where(now), pressed.home, 'it is back where it sat');
assert.deepEqual(JSON.parse(kept.seats), {}, 'no seat was kept');
heard.point({ payload: null });

// Only clicked, it is taken up a little and set down again: the way up into the hand is not a throw.
heard.point({ payload: { x: pressed.home, y: floor - 30 } });
stage.heard.pointerdown(press(pressed.home, floor - 30));
advance(80, check);
stage.heard.pointerup({});
assert.ok(pressed.hung.air, 'let go at once, it is in the air');
assert.deepEqual([pressed.hung.air.vx, pressed.hung.air.vh], [0, 0], 'and falls from where it was, not thrown up');
advance(1_000, check);
assert.equal(pressed.where(now), pressed.home, 'back where it sat');
heard.point({ payload: null });

// A click opens the window of the session, and the cat stays where it is. A press that is held a moment longer, or
// goes somewhere, picks the cat up as before. When there is no window, or none is found, the tag says so for a while.
const tap = (x, y) => (down(press(x, y)), advance(90, check), stage.heard.pointerup({ type: 'pointerup' }));
const [held0, went] = [calls.grab.filter((each) => each.carrying).length, () => calls.go.map((each) => each.id)];
heard.point({ payload: { x: pressed.home, y: floor - 30 } });
tap(pressed.home, floor - 30);
await null;
assert.deepEqual([went(), pressed.held, pressed.where(now)], [['s1'], false, pressed.home], 'a click opens the session and picks nobody up');
const wrote = pressed.what.textContent;
for (const [word, says] of [['lost', '창을 못 찾았어요'], ['bare', '창 없이 도는 세션이에요']]) {
  opens = word;
  tap(pressed.home, floor - 30);
  for (let i = 0; i < 5; i++) await null;
  assert.equal(pressed.what.textContent, says);
  advance(3_000, check);
  assert.equal(pressed.what.textContent, wrote, 'and then what it said before');
  heard.sorry({ payload: ['s1', word] });
  assert.equal(pressed.what.textContent, says, 'also when it was asked for in the menu bar');
  advance(3_000, check);
  assert.equal(pressed.what.textContent, wrote);
}
heard.sorry({ payload: ['nobody', 'lost'] }); // a session that has no seat
opens = '';
assert.equal(calls.grab.filter((each) => each.carrying).length, held0, 'nobody was carried');
down(press(pressed.home, floor - 30));
advance(200, check);
assert.ok(pressed.held, 'held longer than a click, it is picked up');
stage.heard.pointerup({ type: 'pointerup' });
advance(3_000, check);
down(press(pressed.home, floor - 30));
stage.heard.pointermove({ clientX: pressed.home + 9, clientY: floor - 30, buttons: 1 });
assert.ok(pressed.held, 'and so it is when the pointer goes somewhere with it');
stage.heard.pointermove({ clientX: pressed.home, clientY: floor - 30, buttons: 1 });
stage.heard.pointerup({ type: 'pointerup' });
down(press(pressed.where(now), floor - 30));
stage.heard.pointercancel({ type: 'pointercancel' });
assert.equal(went().length, 3, 'neither of them is a click, and a press that is broken off is none');
advance(6_000, check);
heard.point({ payload: null });

// The other button picks nobody up, and the web view's own menu does not come up. The cat's own menu does: by the
// pointer and over it, and once, though the press and the menu event both ask for it.
const menus = () => stage.children.filter((kid) => kid.className === 'menu');
const right = (x, y) => ({ ...press(x, y), button: 2 });
const rowAt = (i) => { // the middle of a choice: petted, the toys, catnip, and before all these the session's window
  const { style } = menus()[0];
  const [l, t, w, h] = placed(rows(menus()[0]).at(i));
  return [parseFloat(style.left) + l + w / 2, parseFloat(style.top) + t + h / 2];
};
const catAt = vm.runInContext('under', context);
heard.point({ payload: { x: pressed.home, y: floor - 30 } });
stage.heard.pointerdown(right(pressed.home, floor - 30));
assert.ok(!pressed.held, 'the right button takes nobody');
let stopped = false;
stage.heard.contextmenu({ clientX: pressed.home + 0.4, clientY: floor - 30 - 0.6, preventDefault() { stopped = true; } }); // a real press and its menu event are not quite at the same spot
stage.heard.pointerup({});
assert.ok(stopped, 'and no menu with Reload in it');
assert.equal(menus().length, 1, 'the menu of the strip itself comes up, once');
assert.equal(calls.back.length, 0, 'and is not put away and brought up again by the second asking');
assert.deepEqual(rows(menus()[0]).map((kid) => kid.ariaLabel), ['쓰다듬기', '낚싯대', '레이저', '공 던지기', '물뿌리개', '캣잎', '세션 열기', '고등어', '삼색이', '치즈', '턱시도', '아기로 되돌리기', '요망이', '껌딱지', '빼꼼이', '장꾸', '늘보', '깔끔이']);
{ // None of that is written there but its nature: it is all pictures, and what a screen reader says. What belongs together is in one group.
  const all = (el) => [el, ...el.children.flatMap(all)];
  assert.ok(menus()[0].children.slice(0, -2).flatMap(all).every((el) => el.textContent === '' && !el.title));
  assert.deepEqual(rows(menus()[0]).slice(-6).map((el) => el.children[0].textContent), ['요망이', '껌딱지', '빼꼼이', '장꾸', '늘보', '깔끔이']);
  assert.deepEqual(menus()[0].children.map((group) => group.children.length), [1, 5, 1, 5, 6, 0]);
  const [does, manner] = [JSON.parse(read('words/ko.json')).menu, vm.runInContext('manner', context)];
  assert.equal(menus()[0].children.at(-1).textContent, does[`${pressed.nature}-does`], 'under them there is what it is like');
  assert.deepEqual([manner('lovebug', false), manner('lovebug', true), manner('tease', true)], [does['lovebug-does'], does['lovebug-kit-does'], does['tease-does']], 'some kittens do something else');
}
assert.deepEqual(rows(menus()[0]).filter((kid) => kid.classList.contains('now')).map((kid) => kid.tagClasses[1]), [`as-${pressed.coat}`, `as-${pressed.nature}`], 'and which of the four it is, and what it is like');
{ // Each has a picture of its own in the one sheet, and a press between two of them, or in the rim, chooses the nearer.
  const css = read('cats.css');
  const layer = (what) => Number(css.match(new RegExp(`(?:^|\\n)${what} \\{[^}]*z-index: (\\d+)`))[1]);
  assert.ok(layer('\\.playing') < layer('\\.playing\\.kit') && layer('\\.playing\\.kit') <= layer('\\.toy') && layer('\\.toy') < layer('\\.menu'), 'a kitten is in front of a grown cat, the toy in front of both, and the menu over all');
  const nth = (kid) => {
    const [icon] = kid.children;
    const by = icon.tagClasses[1] ? `\\.icon\\.${icon.tagClasses[1]}` : `\\.${kid.tagClasses.find((c) => c.startsWith('as-'))} \\.icon`;
    return css.match(new RegExp(`${by} \\{\\s*--nth: (\\d+)`))?.[1];
  };
  assert.deepEqual(rows(menus()[0]).slice(0, 11).map(nth), Array.from({ length: 11 }, (_, i) => String(i)));
  assert.match(css, /\.as-away \.icon \{\s*--nth: 11/);
  const { left, top } = vm.runInContext('menu', context);
  const at = (x, y) => vm.runInContext('row', context)(left + x, top + y);
  assert.deepEqual([at(1, 1), at(112, 60), at(113, 60), at(181, 60), at(182, 60), at(444, 1), at(28, 128), at(28, 129), at(338, 165), at(444, 198), at(1, 245), at(444, 245)], [0, 0, 1, 1, 2, 5, 0, 6, 11, 11, 12, 17]);
  assert.deepEqual([at(-1, 40), at(445, 40), at(40, -1), at(40, 270)], [-1, -1, -1, -1]);
  assert.deepEqual([at(40, 246), at(40, 269)], [-1, -1], 'the line under the natures is no choice');
}
const besides = pressed.home + 4 + 445 > window.innerWidth - 4 ? pressed.home - 4 - 445 : pressed.home + 4; // left of the pointer where there is no room on its right
assert.deepEqual([menus()[0].style.left, menus()[0].style.top], [`${besides}px`, `${floor - 30 - 4 - 270}px`], 'by the pointer and over it');
assert.equal(grabbed(), 'takes clicks empty-handed');

// The pointer goes from the cat to the menu: the strip goes on taking clicks, and the row under the pointer is marked.
const grabs = calls.grab.length;
const [mx, my] = rowAt(1);
assert.notEqual(catAt(mx, my, now), pressed, 'that choice is not over the cat');
heard.point({ payload: { x: mx, y: my } });
assert.equal(calls.grab.length, grabs, 'nothing is let through while the menu is up');
assert.deepEqual(rows(menus()[0]).map((kid) => kid.classList.contains('on')), Array.from({ length: 18 }, (_, i) => i === 1));

// Chosen: the menu goes, the keyboard goes back, and a toy hangs from the pointer on its string. The strip goes on
// taking clicks though the pointer is on no cat, and the other side hears that a toy is out.
/* What has been drawn for the toy so far is put aside for the rounds below, so that they say the same whatever is
   drawn later: they are played in the frames each coat had before. Further down it is all put back for a round
   with every coat. */
const shelf = Object.fromEntries(Object.entries(MOVES).filter(([name]) => /-(chase|skid|stalk|leap|grab|bat|look)$/.test(name) || name === 'toy'));
const shelve = () => Object.keys(shelf).forEach((name) => { unread_(name); delete MOVES[name]; });
shelve();
const rod = () => vm.runInContext('rod', context);
const pack = vm.runInContext('pack', context);
const frame = () => vm.runInContext('flying', context); // the frame that is asked for, or 0
const toys = () => stage.children.filter((kid) => kid.className === 'line' || kid.className.startsWith('toy'));
const lure = (x, up) => heard.point({ payload: { x, y: floor - 8 - up } }); // the pointer, this high over the ground
const seatOf = (cat) => Math.abs(cat.where(now) - cat.home) <= 2; // so near its seat a cat does not walk the rest
/* What is true of every cat that is after the toy, whatever it is at. */
const checkGame = () => {
  check();
  for (const cat of pack) {
    const b = cat.sport;
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.vx), `${cat.coat} is somewhere`);
    assert.ok(Math.abs(b.air ? b.air.vx : b.vx) <= 950 * 1.2 + 1, `${cat.coat} goes no faster than a cat can: ${b.vx}`);
    if (b.air) assert.ok(b.air.ch <= 480 - 8 - 70, `${cat.coat} stays under the top of the strip: ${b.air.ch}`);
    assert.ok(cat.el.classList.contains('playing') && ['play', 'home'].includes(cat.busy));
  }
};
/* Lets the time go by, with move(t) called 25 times a second to move the pointer, and keeps what each cat was at, how far off the ground it came, and who had the toy. */
const watch = (ms, move) => {
  const seen = new Map();
  const had = new Set();
  const from = now;
  const look = () => {
    checkGame();
    if (rod() && rod().held) had.add(rod().held);
    for (const cat of pack) {
      const b = cat.sport;
      const s = seen.get(cat) || { modes: new Set(), moves: new Set(), top: 0, first: now - from, xs: [] };
      s.modes.add(b.mode);
      s.moves.add(cat.move);
      s.xs.push(cat.where(now));
      if (b.air) s.top = Math.max(s.top, b.air.ch - b.air.floor);
      seen.set(cat, s);
    }
  };
  for (let t = 0; t < ms; t += 40) {
    move?.(t);
    advance(40, look);
  }
  return { seen, had };
};
/* The pointer goes from side to side round `x`, as the other side says it: 25 times a second. */
const whip = (x, wide, up, round, ms) => {
  for (let t = 0; t < ms; t += 40) {
    lure(x + wide * Math.sin((t / round) * 2 * Math.PI), up);
    advance(40, checkGame);
  }
};

assert.ok(!pressed.busy && WAITING.includes(pressed.move), `it waits as before, in ${pressed.move}`);
stage.heard.pointerdown(press(mx, my));
stage.heard.pointerup({});
assert.equal(menus().length, 0, 'chosen, the menu is gone');
assert.equal(calls.back.length, 1, 'and the keyboard goes back to whoever had it');
assert.ok(calls.toy.length === 2 && calls.toy.every(({ on }) => on), 'the other side hears that the pointer is to be followed: first the menu went with it, and now the toy');
assert.equal(grabbed(), 'takes clicks empty-handed', 'and the strip takes clicks wherever the pointer is');
assert.ok(!pressed.held && !pressed.hung, 'a press on the menu takes nobody');
assert.equal(pressed.busy, 'play');
assert.ok(pressed.el.classList.contains('playing'), 'it is drawn in front of the cats it will run past');
assert.deepEqual(toys().map((kid) => kid.className), ['line', 'toy plain'], 'a string, and a feather until a toy is drawn');
assert.deepEqual([rod().bx, Math.round(rod().bh)], [mx, Math.max(5, floor - 8 - my - 84)], 'it hangs under the pointer by its string');
assert.deepEqual([...pack], [pressed], 'the cat that was asked goes after it, and so far nobody else');

// The toy hangs in the air near the seats of three cats. The cat that was asked jumps at it, higher than it is tall,
// and gets it now and then; the two next to it look first and then join in, though one of them works; the one that
// is far off goes on with what it was at.
heard.cats({ payload: [0, 1, 2, 3].map((i) => session(i === 0 ? 'work' : 'wait', i)) });
advance(40);
const [desk, , beside, faraway] = [0, 1, 2, 3].map((i) => cats.get(`s${i}`));
let nearest = Infinity; // how near the toy came to the one that is far off: a cat may run that way with it
const first = watch(5_800, (t) => { // not so fast that it is seen from far off
  nearest = Math.min(nearest, Math.abs(rod().bx - faraway.home));
  const u = Math.min(1, t / 800);
  lure(pressed.home + 170 * u, 40 + 214 * u);
});
assert.ok(rod().did.jump >= 2, `a toy in the air is jumped at: ${rod().did.jump} times in 5 s`);
assert.ok(first.had.has(pressed) || first.seen.get(pressed).modes.has('air'), 'the cat that was asked jumps at it, or runs about with it');
assert.ok(Math.max(...[...first.seen.values()].map((each) => each.top)) > 80, 'and they jump well off the ground');
assert.ok(rod().did.catch >= 1 && first.had.size >= 1, 'and somebody gets it');
if (nearest > 450) { // unless somebody ran that way with it
  assert.deepEqual([...pack].map((cat) => cat.id).sort(), ['s0', 's1', 's2'], 'the cats near it join in, and one far off does not');
  assert.ok(!faraway.busy && seatOf(faraway), 'that one goes on as before');
}
for (const cat of [desk, beside]) {
  assert.ok(first.seen.get(cat).modes.has('look') && first.seen.get(cat).first < 1_000, `${cat.coat} looks at it first`);
  const { xs } = first.seen.get(cat);
  const still = xs.findIndex((x) => Math.abs(x - xs[0]) > 2);
  assert.ok(still * 8 >= 120, `${cat.coat} comes a little later: ${still} frames after it saw it`); // a frame and a timer of another cat may come every 16 ms
}
assert.equal(desk.what.textContent, '코딩 중 · cats.js', 'the tag of the one that works says so all the while');

// Caught, it is held for a moment, goes where the paws go, and is let go of again; pulled hard, it comes free at once.
const held = () => { for (let t = 0; t < 30_000 && !rod().held; t += 20) advance(20, checkGame); return rod().held; };
const got = held();
assert.ok(got, 'somebody gets it again');
advance(100, checkGame);
if (rod().held) assert.ok(Math.hypot(rod().bx - got.where(now), 0) < 60, 'the toy is at its paws');
const kept0 = now;
while (rod().held === got) advance(20, checkGame);
assert.ok(now - kept0 < 1_300, `and is let go of soon: after ${now - kept0} ms`);
advance(300, checkGame);
const yanked = held();
assert.ok(yanked, 'and once more');
lure(yanked.where(now) + (yanked.where(now) < 800 ? 230 : -230), 200); // not so far that the string would not reach
const pulled = now;
while (rod().held === yanked) advance(20, checkGame);
assert.ok(now - pulled <= 60, `pulled away hard, it comes free at once: after ${now - pulled} ms`);

// Low over the ground or on it, the toy is pounced on: a long low jump.
const pounces = rod().did.pounce;
lure(pressed.where(now) + 160, 20);
watch(1_200);
lure(pressed.where(now) - 200, 20);
watch(4_000);
assert.ok(rod().did.pounce > pounces, 'on the ground, it is pounced on');

// It is whipped from side to side: the cats gain speed as they go, slide when it turns back, and only then turn.
lure(pressed.home, 200);
advance(1_000, checkGame);
const slid = [];
let speed = 0;
whip(pressed.home, 330, 190, 1_700, 8_000);
for (const cat of pack) speed = Math.max(speed, Math.abs(cat.sport.vx));
for (let t = 0; t < 4_000; t += 40) {
  lure(pressed.home + 330 * Math.sin((t / 1_700) * 2 * Math.PI), 190);
  for (let k = 0; k < 2; k++) {
    advance(20, checkGame);
    for (const cat of pack) {
      const b = cat.sport;
      speed = Math.max(speed, Math.abs(b.vx));
      if (b.mode === 'skid' && b.round == null && Math.abs(b.vx) > 200) slid.push([b.face, Math.sign(b.vx)]);
    }
  }
}
assert.ok(speed > 700, `they run: ${Math.round(speed)} points a second`);
assert.ok(rod().did.skid >= 4 && slid.length > 10, 'and slide on when the toy turns back');
assert.ok(slid.every(([face, way]) => face === way), 'facing the way they slide');

// A toy that nobody moves is only watched after a while, and then the page is left alone.
lure(pressed.home - 60, 84 + 150);
advance(20_000, checkGame); // ten seconds until it is dull, and some more for a toy that was caught last thing to hang still
assert.ok([...pack].every((cat) => cat.sport.mode === 'sit'), 'everybody sits and watches it');
assert.equal(frame(), 0, 'no frame is asked for');
const drawnToy = rod().frames;
const quietFires = fires;
advance(10_000, check);
assert.deepEqual([rod().frames, frame()], [drawnToy, 0], 'and nothing is worked out');
assert.ok(fires - quietFires < 60, `but for the cats that are not in it: ${fires - quietFires} timer fires in 10 s`);
lure(pressed.home - 300, 84 + 120);
assert.ok(frame(), 'it moves again');
const wakes = watch(1_500);
assert.ok([...wakes.seen.values()].every((s) => ['run', 'crouch', 'air'].some((mode) => s.modes.has(mode))), 'and they are after it again');

// Its session goes back to work meanwhile: the tag says so at once, and the game goes on. The cat that joined in
// from far off goes back when the toy has been too far away for a while; the one that was asked does not.
heard.cats({ payload: [0, 1, 2, 3].map((i) => session(i === 1 || i === 0 ? 'work' : 'wait', i)) });
assert.equal(pressed.what.textContent, '코딩 중 · cats.js', 'the tag does not wait for the cat');
assert.equal(pressed.busy, 'play', 'and the cat is not called away');
const joined = [...pack].filter((cat) => cat !== pressed);
assert.ok(joined.length >= 2);
for (const cat of pack) [cat.sport.x, cat.sport.vx, cat.sport.air, cat.sport.mode] = [cat.home, 0, null, 'run'];
for (const cat of pack) cat.sport.ways = { ...cat.sport.ways, fleet: 0.01 }; // held up on the way, so that the toy stays far from them
lure(desk.home > 800 ? 160 : 1440, 90);
advance(2_500, checkGame);
assert.ok(pack.has(desk), 'not at once');
advance(3_000, checkGame);
assert.ok(!pack.has(desk) && !desk.busy && !desk.sport, 'a toy that is far away for long is given up');
assert.ok(pack.has(pressed) && !pressed.sport.home, 'but not by the cat that was asked, though it is as far');
pressed.sport.ways = vm.runInContext('NATURES.rascal.plays', context);
advance(1_000, checkGame);

// The pointer leaves the strip: clicks go through again, the toy goes up out of sight, and the cat looks about for
// it. The pointer comes back in time, and the game goes on.
heard.point({ payload: null });
assert.equal(grabbed(), 'lets clicks through empty-handed', 'off the strip, clicks go through');
const looked = new Set();
advance(3_500, () => { checkGame(); if (pressed.sport.mode === 'sit') looked.add(pressed.flip); });
assert.ok(rod().bh > floor - 8, 'the toy went up and away with the pointer');
assert.equal(looked.size, 2, 'the cat looks this way and that');
lure(pressed.where(now) + 400, 20);
assert.equal(grabbed(), 'takes clicks empty-handed', 'the pointer is back');
const again = watch(1_500);
assert.ok(again.seen.get(pressed).moves.has(vm.runInContext('gait', context)('cheese').move), `and the cat is after the toy again: ${[...again.seen.get(pressed).moves]}`);

// It leaves for good: after a few seconds the toy is given up, with nobody pressing anything. Everybody goes back to
// its seat, turns to what its session is doing by now, and no frame is asked for any more.
heard.point({ payload: null });
advance(3_500, checkGame);
assert.ok(rod(), 'not at once');
advance(1_000, checkGame);
assert.equal(rod(), null, 'the toy is given up');
assert.equal(toys().length, 0, 'and put away');
assert.equal(calls.toy.at(-1).on, false, 'the other side hears that too');
for (const cat of pack) assert.equal(cat.busy, 'home', 'and they go back');
advance(6_000, checkGame);
assert.deepEqual([pack.size, frame()], [0, 0], 'everybody is back, and no frame is asked for');
assert.ok([...cats.values()].every((cat) => !cat.busy && !cat.sport && !cat.el.classList.contains('playing')), 'among the others again');
assert.deepEqual([pressed.state, desk.state, beside.state], ['work', 'work', 'wait'], 'each at what its session does');
send('wait', 'wait', 'wait', 'wait');
advance(15_000, check);
assert.ok([...cats.values()].every(seatOf) && pressed.move.startsWith('cheese-'), 'and then they wait at their seats as before');

/* Asks a cat, moves the pointer to a row of its menu and presses there. */
const treat = (cat, i) => {
  const x = cat.where(now);
  heard.point({ payload: { x, y: floor - 30 } });
  stage.heard.pointerdown(right(x, floor - 30));
  stage.heard.pointerup({});
  const [rx, ry] = rowAt(i);
  heard.point({ payload: { x: rx, y: ry } });
  stage.heard.pointerdown(press(rx, ry));
  stage.heard.pointerup({});
};

// The tuxedo is petted beside its laptop, which stays where it stood. Its session goes back to work meanwhile: the
// tag says so at once, and the cat turns to it when the petting is over.
const spoiled = [...cats.values()].find((c) => c.coat === 'tuxedo');
const things = stage.children.length;
until(spoiled, 'tuxedo-watch');
treat(spoiled, 0);
assert.equal(spoiled.move, finest('tuxedo-pet'));
assert.equal(stage.children.length, things + 1, 'the laptop is on the ground by itself');
assert.equal(spoiled.grip.style.transform, 'translateX(-20px)', 'and the cat is drawn where it sat, beside it');
assert.equal(spoiled.shade.style.transform, 'translateX(-20px)', 'with its shade under it');
advance(1_000, check);
heard.cats({ payload: [0, 1, 2, 3].map((i) => session(`s${i}` === spoiled.id ? 'work' : 'wait', i)) });
assert.equal(spoiled.what.textContent, '코딩 중 · cats.js', 'the tag does not wait for the cat');
assert.deepEqual([spoiled.move, spoiled.busy], [finest('tuxedo-pet'), 'pet'], 'and the cat is not cut short');
advance(MOVES['tuxedo-pet'].order.length * 125 - 1_000 + 70, check); // it ends on the beat
assert.ok(!spoiled.busy && !spoiled.prop && spoiled.grip.style.transform === '' && spoiled.shade.style.transform === '', 'petted, it is back at its laptop');
assert.equal(stage.children.length, things);
assert.equal(spoiled.state, 'work');
assert.ok(vm.runInContext('WORKS', context).tuxedo.some(([move]) => finest(move) === spoiled.move), `and now it works: ${spoiled.move}`);
send('wait', 'wait', 'wait', 'wait');
advance(1_000, check);
heard.point({ payload: null });

// Taken by the scruff while it is petted: the petting is over, and it hangs from the hand as at any other time.
treat(pressed, 0);
advance(1_000, check);
assert.deepEqual([pressed.move, pressed.busy], [finest('cheese-pet'), 'pet']);
heard.point({ payload: { x: pressed.home, y: floor - 30 } });
stage.heard.pointerdown(press(pressed.home, floor - 30));
assert.ok(pressed.held && pressed.hung && !pressed.busy, 'the left button takes it out of the petting');
assert.equal(pressed.move, 'cheese-hang');
advance(300, check);

// A cat in hand is not asked, and neither is one in the air. With one button down the next one is no new press:
// only the menu event comes.
stage.heard.contextmenu({ clientX: pressed.home, clientY: floor - 30, preventDefault() {} });
assert.equal(menus().length, 0, 'no menu for a cat in hand');
assert.ok(pressed.held, 'and it stays in hand');
stage.heard.pointerup({});
assert.ok(pressed.hung.air);
stage.heard.pointerdown(right(pressed.where(now), floor - 30));
stage.heard.pointerup({});
assert.equal(menus().length, 0, 'no menu for a cat in the air');
advance(2_000, check);
assert.ok(!pressed.hung && !pressed.busy && WAITING.includes(pressed.move), `put down, it waits as before, in ${pressed.move}`);
assert.equal(pressed.where(now), pressed.home);
assert.deepEqual(JSON.parse(kept.seats), {});
heard.point({ payload: null });

// Played with, the tuxedo leaves its laptop where it stood. A press anywhere puts the toy away and does nothing else:
// the cat under it is not picked up. Then everybody goes back, not all at the same moment, and is not to be caught
// or asked on the way; the tuxedo goes back to its laptop.
until(spoiled, 'tuxedo-watch');
const atLaptop = stage.children.length;
treat(spoiled, 1);
assert.equal(spoiled.busy, 'play');
assert.equal(stage.children.length, atLaptop + 4, 'its laptop, a stick, a string and a feather');
assert.equal(spoiled.where(now), spoiled.home - 20, 'the cat itself is where it was drawn, beside the laptop');
assert.equal(spoiled.grip.style.transform, '', 'and no longer only drawn there');
lure(spoiled.home - 480, 20);
advance(900, checkGame);
assert.ok(spoiled.where(now) < spoiled.home - 150 && spoiled.flip, 'it runs off after the toy');
assert.equal(spoiled.move, 'tuxedo-fall', 'in the nearest frames it has');
assert.notEqual(spoiled.prop.style.transform, spoiled.el.style.transform, 'and the laptop stays');
whip(spoiled.home, 300, 200, 1_700, 3_400);
const crowd = [...pack];
assert.ok(crowd.length >= 3, `others joined in: ${crowd.length}`);
const backs = calls.back.length;
stage.heard.pointerdown(press(spoiled.where(now), floor - 30));
stage.heard.pointerup({});
assert.equal(rod(), null, 'a press puts the toy away');
assert.equal(toys().length, 0);
assert.equal(calls.toy.at(-1).on, false);
assert.equal(calls.back.length, backs + 1, 'and the keyboard goes back');
assert.ok(crowd.every((cat) => !cat.held && !cat.hung), 'nobody under that press is picked up');
assert.ok(crowd.every((cat) => cat.busy === 'home' && cat.el.classList.contains('playing')), 'they go back, still in front of the cats they run past');
assert.equal(catAt(spoiled.where(now), floor - 30, now), null, 'and are not to be caught on the way');
stage.heard.pointerdown(right(spoiled.where(now), floor - 30));
stage.heard.pointerup({});
assert.equal(menus().length, 0, 'or asked');
const back = new Map();
advance(6_000, () => { checkGame(); for (const cat of crowd) if (!cat.busy && !back.has(cat)) back.set(cat, now); });
assert.equal(back.size, crowd.length, 'all of them come back');
assert.ok(new Set(back.values()).size > 1, 'one after the other');
assert.ok(!spoiled.prop && !spoiled.flip && !spoiled.el.classList.contains('playing'), 'the tuxedo is back');
assert.ok(spoiled.where(now) === spoiled.home && /-(watch|watch-fine|call|bell)$/.test(spoiled.move), `at its seat, and it waits: ${spoiled.move}`);
assert.deepEqual([stage.children.length, pack.size, frame()], [atLaptop, 0, 0]);
advance(10_000, check);
assert.ok([...cats.values()].every(seatOf), 'everybody is at its seat');
heard.point({ payload: null });

// The other button puts the toy away too, and then asks the cat under it as at any other time.
treat(pressed, 1);
assert.ok(rod());
stage.heard.pointerdown(right(cats.get('s0').home, floor - 30));
stage.heard.contextmenu({ clientX: cats.get('s0').home, clientY: floor - 30, preventDefault() {} });
stage.heard.pointerup({});
assert.equal(rod(), null);
assert.equal(menus().length, 1, 'the menu of the cat that was asked');
heard.point({ payload: null });
assert.equal(menus().length, 0);
advance(3_000, check);

// A session ends while its cat is in the game: that cat leaves and the game goes on without it. When it is the cat
// that was asked, or the strip is hidden, no toy is left behind and nobody stays in the game.
treat(pressed, 1);
whip(pressed.home, 200, 200, 1_700, 2_000);
const goner = [...pack].find((cat) => cat !== pressed);
assert.ok(goner);
heard.cats({ payload: [0, 1, 2, 3].filter((i) => `s${i}` !== goner.id).map((i) => session('wait', i)) });
assert.ok(rod() && !pack.has(goner) && goner.state === 'gone', 'one of them leaves');
advance(4_000, checkGame);
assert.ok(rod() && !goner.busy && !goner.sport, 'and is not in the game any more');
heard.cats({ payload: [0, 1, 2, 3].filter((i) => i !== 1 && `s${i}` !== goner.id).map((i) => session('wait', i)) });
assert.equal(rod(), null, 'the cat that was asked is leaving');
assert.equal(toys().length, 0);
assert.ok(pressed.state === 'gone' && !pressed.sport);
send('wait', 'wait', 'wait', 'wait'); // and is back before it has left the strip
advance(20_000, checkGame);
assert.deepEqual([pack.size, frame(), cats.size], [0, 0, 4]);
assert.ok(cats.get('s1') === pressed && [...cats.values()].every((cat) => !cat.busy && seatOf(cat)));
treat(pressed, 1);
whip(pressed.home, 200, 200, 1_700, 2_000);
assert.ok(pack.size >= 2);
heard.curtain({ payload: false });
assert.deepEqual([rod(), pack.size], [null, 0], 'the strip was hidden');
heard.curtain({ payload: true });
advance(15_000, check);
treat(pressed, 1);
whip(pressed.home, 200, 200, 1_700, 2_000);
stage.heard.pointerdown(press(pressed.where(now), floor - 30));
stage.heard.pointerup({});
assert.ok(pack.size >= 2);
heard.curtain({ payload: false });
assert.equal(pack.size, 0, 'it was hidden while they were on their way back');
heard.curtain({ payload: true });
advance(15_000, check);
assert.ok([...cats.values()].every((cat) => !cat.busy && seatOf(cat)), 'and shown again, everybody goes on at its seat');
heard.point({ payload: null });

// What has really been drawn for the toy by now is put back, and every coat goes through a round with it: it shows
// nothing but what it was given, and it is back at its seat afterwards. The legs of a drawn run go round with the way
// it has gone: while a paw is on the ground, the cat goes on by as much as the paw is drawn moving back.
Object.assign(MOVES, shelf);
const kit = (coat) => new Set([...vm.runInContext(`kit('${coat}')`, context), `${coat}-fall`]);
for (const cat of [...cats.values()]) {
  const own = kit(cat.coat);
  treat(cat, 1);
  const shown = new Set();
  const peaks = [];
  const each = () => {
    checkGame();
    for (const one of pack) assert.ok(kit(one.coat).has(one.move), `${one.coat} shows only what it was given, not ${one.move}`);
    for (const { sport: b, frame: drawn } of pack) {
      if (b.mode !== 'run' || b.air || Math.abs(b.vx) <= 60) continue;
      assert.equal(drawn, b.gait.seq[b.gait.marks.findIndex((mark) => b.ran % b.gait.stride < mark)], 'its legs go by the way it has gone');
    }
    if (cat.sport) {
      shown.add(cat.move);
      if (cat.sport.air) peaks.push(cat.sport.air.ch - cat.sport.air.floor);
    }
  };
  const jumped = () => Math.max(0, ...peaks) > 80;
  for (let t = 0; t < 12_000 || (t < 60_000 && !jumped()); t += 40) { // now and then one takes its time
    const low = t % 12_000 > 8_000;
    lure(cat.home - 120 + 260 * Math.sin((t / (low ? 3_000 : 2_600)) * 2 * Math.PI), low ? 40 : 230);
    advance(40, each);
  }
  assert.ok(jumped(), `${cat.coat} jumps: ${Math.round(Math.max(...peaks, 0))}`);
  assert.ok(own.size - shown.size < own.size - 2, `${cat.coat} showed more than one thing: ${[...shown]}`);
  for (const name of [`${cat.coat}-chase`, `${cat.coat}-leap`]) if (MOVES[name]) assert.ok(shown.has(name), `${name} was drawn and is shown`);
  if (MOVES.toy) assert.equal(toys()[1].style.backgroundImage, 'url(sprites/toy.webp)');
  stage.heard.pointerdown(press(cat.where(now), floor - 30));
  stage.heard.pointerup({});
  advance(15_000, checkGame);
  assert.deepEqual([pack.size, frame()], [0, 0]);
  assert.ok([...cats.values()].every((one) => !one.busy && seatOf(one)), 'everybody is back at its seat');
  heard.point({ payload: null });
  const drawnRun = vm.runInContext(`gait('${cat.coat}')`, context);
  if (drawnRun.seq.length === 14) {
    const steps = drawnRun.marks.map((mark, i) => mark - (drawnRun.marks[i - 1] ?? 0));
    assert.ok([0, 1, 2, 3, 4, 8, 9, 10, 11, 12].every((i) => steps[i] === 15) && Math.abs(drawnRun.stride - 300) < 1, `${cat.coat}: ${steps}`);
  }
}
shelve();

// A press anywhere else puts the menu away and does nothing more: the cat under that press is not picked up. A
// press with the Control key held is a right click on a Mac.
const bystander = cats.get('s0');
heard.point({ payload: { x: pressed.home, y: floor - 30 } });
stage.heard.pointerdown({ ...press(pressed.home, floor - 30), ctrlKey: true });
stage.heard.pointerup({});
assert.ok(menus().length === 1 && !pressed.held, 'asked with the Control key, it is not picked up');
heard.point({ payload: { x: bystander.home, y: floor - 30 } });
stage.heard.pointerdown(press(bystander.home, floor - 30));
stage.heard.pointerup({});
assert.equal(menus().length, 0, 'a press elsewhere puts the menu away');
assert.ok(!bystander.held && !bystander.hung, 'and takes nobody');
assert.equal(grabbed(), 'takes clicks empty-handed', 'the pointer is on that cat now');

// The right button on another cat brings the menu to that cat.
stage.heard.pointerdown(right(pressed.home, floor - 30));
stage.heard.pointerup({});
stage.heard.pointerdown(right(bystander.home, floor - 30));
stage.heard.contextmenu({ clientX: bystander.home, clientY: floor - 30, preventDefault() {} });
stage.heard.pointerup({});
assert.equal(menus().length, 1);
assert.equal(menus()[0].style.left, `${bystander.home - 4 - 445}px`, 'the menu is by the cat that was asked last: left of the pointer, so near the edge of the screen');

// The pointer goes off the menu and off its cat but stays on the strip: after a while the menu goes by itself.
const off = { x: bystander.home - 116, y: 40 };
assert.equal(catAt(off.x, off.y, now), null);
heard.point({ payload: off });
advance(600, check);
heard.point({ payload: off });
assert.equal(menus().length, 1, 'not at once');
heard.point({ payload: { x: rowAt(0)[0], y: rowAt(0)[1] } });
advance(600, check);
heard.point({ payload: off });
advance(600, check);
heard.point({ payload: off });
assert.equal(menus().length, 1, 'it came back to the menu meanwhile: the wait starts over');
advance(600, check);
heard.point({ payload: off });
assert.equal(menus().length, 0, 'left alone for more than a second, the menu goes');
assert.equal(grabbed(), 'lets clicks through empty-handed');

// The pointer leaves the strip: the menu goes at once, because clicks go through from there on.
heard.point({ payload: { x: pressed.home, y: floor - 30 } });
stage.heard.pointerdown(right(pressed.home, floor - 30));
stage.heard.pointerup({});
assert.equal(menus().length, 1);
heard.point({ payload: null });
assert.equal(menus().length, 0);
assert.equal(grabbed(), 'lets clicks through empty-handed');

// The cat's session ends while its menu is up, or the strip is hidden: no menu is left behind.
const ended = [...cats.values()].find((c) => c.coat === 'tabby');
heard.point({ payload: { x: ended.home, y: floor - 30 } });
stage.heard.pointerdown(right(ended.home, floor - 30));
stage.heard.pointerup({});
assert.equal(menus().length, 1);
heard.cats({ payload: [0, 1, 2, 3].filter((i) => `s${i}` !== ended.id).map((i) => session('wait', i)) });
assert.equal(menus().length, 0, 'its cat is leaving');
send('wait', 'wait', 'wait', 'wait');
advance(3_000, check);
assert.equal(cats.size, 4);
heard.point({ payload: { x: pressed.home, y: floor - 30 } });
stage.heard.pointerdown(right(pressed.home, floor - 30));
stage.heard.pointerup({});
heard.curtain({ payload: false });
assert.equal(menus().length, 0, 'the strip was hidden');
heard.curtain({ payload: true });
advance(1_000, check);
heard.point({ payload: null });
assert.equal(calls.grab.at(-1).on, false);

// The button comes up where the strip does not hear it: the next move of the pointer, no button down, lets go.
heard.point({ payload: { x: pressed.home, y: floor - 30 } });
stage.heard.pointerdown(press(pressed.home, floor - 30));
advance(200, check);
assert.ok(pressed.held);
stage.heard.pointermove({ ...hand(pressed.home, 22), buttons: 0 });
assert.ok(!pressed.held, 'a cat is not left in a hand that has opened');
advance(1_000, check);
heard.point({ payload: null });

// The tuxedo is lifted without its laptop, which stays where it stood until the cat is down again.
const tuxedo = [...cats.values()].find((c) => c.coat === 'tuxedo');
until(tuxedo, 'tuxedo-watch');
const before = stage.children.length;
heard.point({ payload: { x: tuxedo.home - 10, y: floor - 40 } });
stage.heard.pointerdown(press(tuxedo.home - 10, floor - 40));
assert.equal(stage.children.length, before + 1, 'the laptop is on the ground by itself');
assert.ok(tuxedo.prop.children[0].style.clipPath.startsWith('polygon(100%'), 'cut out of the picture the cat sat in');
assert.equal(tuxedo.move, 'tuxedo-hang', 'and the cat hangs without it');
assert.equal(tuxedo.prop.style.transform, tuxedo.el.style.transform);
stage.heard.pointermove(hand(tuxedo.home - 200, 120));
advance(500, check);
assert.notEqual(tuxedo.prop.style.transform, tuxedo.el.style.transform, 'the cat went, the laptop did not');

// The strip is hidden with a cat in the air: when it is shown again the cat comes down.
stage.heard.pointerup({});
heard.curtain({ payload: false });
advance(5_000);
assert.ok(tuxedo.hung, 'nothing was drawn while the strip was hidden');
heard.curtain({ payload: true });
advance(2_000, check);
assert.ok(!tuxedo.hung && !tuxedo.prop, 'it is down, and its laptop is beside it again');
assert.equal(stage.children.length, before);
heard.seats();
heard.point({ payload: null });

// Less movement. The system asks for it and the menu was never set: nobody walks in, and a cat in hand is lifted
// a little and carried, with no swing and no fall.
assert.equal(calls.moving.at(-1).calm, false, 'the page said at the start that its cats move');
assert.ok(stage.classList.contains('lively'));
system.matches = true;
system.changed();
assert.equal(calls.moving.at(-1).calm, true, 'the menu is told, so that it offers to turn movement on');
assert.ok(stage.classList.contains('calm') && !stage.classList.contains('lively'));
heard.cats({ payload: [session('work', 0), session('wait', 1), session('work', 2)] });
const late = cats.get('s2');
assert.equal(late.where(now), late.home, 'a cat that comes now is simply there');
const quiet = cats.get('s1');
heard.point({ payload: { x: quiet.home, y: floor - 30 } });
stage.heard.pointerdown(press(quiet.home, floor - 30));
assert.ok(quiet.held && !quiet.hung, 'taken up, it does not hang');
assert.equal(quiet.grip.style.transform, 'translateY(-8px)');
stage.heard.pointermove(hand(quiet.home - 300, 120));
advance(300, check);
assert.equal(quiet.where(now), 1600 - 120 - 232 - 300, 'it goes where the hand goes');
assert.equal(quiet.grip.style.transform, 'translateY(-8px)', 'and no higher');
stage.heard.pointerup({});
assert.ok(!quiet.held && !quiet.el.classList.contains('aloft'), 'let go, it is down at once');
assert.equal(quiet.home, 1600 - 120 - 232 - 300);
heard.point({ payload: null });

// The menu turns movement on, whatever the system asks: now a cat in hand hangs and swings.
heard.calm({ payload: false });
assert.equal(calls.moving.at(-1).calm, false);
assert.ok(stage.classList.contains('lively') && !stage.classList.contains('calm'));
// The calico may be walking by just there, and then the press would be hers.
const alone = () => seatOf(quiet) && [...cats.values()].every((cat) => cat === quiet || Math.abs(cat.where(now) - quiet.home) > 160);
for (let i = 0; i < 600 && !alone(); i++) advance(100, check);
heard.point({ payload: { x: quiet.home, y: floor - 30 } });
stage.heard.pointerdown(press(quiet.home, floor - 30));
assert.ok(quiet.hung, 'it hangs by its scruff');
for (const x of [-160, 160, -160, 160]) {
  stage.heard.pointermove(hand(quiet.home + x, 120));
  advance(120, check);
}
assert.ok(Math.abs(drawn(quiet).turn) > 0.2, 'and a shake swings it');
stage.heard.pointerup({});
advance(2_000, check);
assert.ok(!quiet.hung, 'let go, it comes down');
system.changed();
assert.equal(calls.moving.at(-1).calm, false, 'what the menu was set to goes before the system');
heard.point({ payload: null });

// The menu turns it down again; then the rest of this run goes on with all of it.
heard.calm({ payload: true });
assert.ok(stage.classList.contains('calm'));
// With less movement a cat is played with all the same, but it goes nowhere: it looks at the toy and bats at it
// when it comes in reach. The toy hangs straight under the pointer and asks for no frames.
for (let i = 0; i < 80 && catAt(quiet.where(now), floor - 30, now) !== quiet; i++) advance(250, check); // another one may be walking past in front of it
treat(quiet, 1);
assert.equal(quiet.busy, 'play');
const stays = quiet.where(now);
lure(stays - 400, 20);
advance(2_000, check);
assert.equal(quiet.where(now), stays, 'it does not run');
assert.ok(quiet.flip && quiet.frame === 0, 'it looks at the toy');
assert.deepEqual([rod().bx, rod().bh, rod().frames], [stays - 400, 5, 0], 'which hangs straight down, lies on the ground, and was never worked out');
lure(stays + 10, 84 + 60);
const gentle = new Set();
advance(2_000, () => { check(); gentle.add(quiet.frame); });
assert.ok(quiet.where(now) === stays && gentle.has(10), `in reach, it bats at it where it is: frames ${[...gentle]}`);
stage.heard.pointerdown(press(stays, floor - 30));
stage.heard.pointerup({});
assert.ok(rod() === null && !quiet.held && !quiet.busy, 'a press puts the toy away and the cat is done');
advance(4_000, check);
heard.point({ payload: null });
heard.calm({ payload: false });
heard.cats({ payload: [session('work', 0), session('wait', 1)] });
advance(15_000, check);
assert.equal(cats.size, 2);
heard.seats();

// A move that was drawn again with frames in between is shown in those: the frames a script counts are found in it,
// and the last half tick of each is on the way to the next. One that was not is shown as it is.
const [play, reel, one, ready, WORKS, WAITS, RESTS] = ['play', 'reel', 'one', 'ready', 'WORKS', 'WAITS', 'RESTS'].map((name) => vm.runInContext(name, context));
const seq = (step) => [...step.seq];
assert.deepEqual([play('tabby-code', [[1, 1], [2, 2]]).move, seq(play('tabby-code', [[1, 1], [2, 2]]))], ['tabby-code-fine', [0, 1, 2, 2, 2, 2]]);
assert.deepEqual(seq(play('calico-fetch', [[4, 1], [5, 1], [4, 1]])), [6, 8, 9, 8, 6, 6], 'by the frame that leads to a stop, and not the one that walks on');
assert.deepEqual(seq(play('tabby-stretch', [[4, 1], [7, 1], [1, 1]])), [6, 15, 12, 12, 0, 0], 'a way across that was drawn is taken, and where there is none it goes at once');
assert.deepEqual([play('tabby-loaf', [[1, 1], [2, 1]]).move, seq(play('tabby-loaf', [[1, 1], [2, 1]]))], ['tabby-loaf', [0, 1]]);
for (const [name, m] of Object.entries(MOVES)) {
  const { seq: shown, per } = reel(name);
  assert.ok([...shown].every((frame) => Number.isInteger(frame) && frame >= 0 && frame < (m.n || 8)) && per > 0, `${name} can be shown from its first frame to its last`);
  assert.equal(shown.length, m.holds ? m.holds.reduce((a, b) => a + b, 0) : m.order.length, `${name}: every frame for its number of beats`);
}

// Of several ways to do a thing none is taken twice in a row, and all of them come up. With less movement it is
// always the first.
for (const [what, all] of Object.entries({ WORKS, WAITS, RESTS })) {
  for (const [coat, ways] of Object.entries(all)) {
    for (const [move] of ways) assert.ok(MOVES[finest(move)] || films[`${move}-flow`], `${what} ${coat}: ${move} is drawn`);
    const it = { did: null, coat, x: 900, home: 900, slot: 0 };
    const took = Array.from({ length: 200 }, () => (one(it, ways).next(), it.did));
    assert.ok(took.every((way, i) => way !== took[i - 1]), `${what} ${coat}: never the same twice in a row`);
    assert.equal(new Set(took).size, ways.length, `${what} ${coat}: all of them, by and by`);
  }
}
// The ones that go somewhere are back at the seat when they are done with it, for as long as the page is that wide.
for (const coat of ['calico', 'cheese']) {
  for (const [move, does] of WORKS[coat]) {
    const it = { did: null, coat, x: 900, home: 900, slot: 0 };
    for (const step of does(it)) if (step.to != null) it.x = step.to;
    assert.equal(it.x, it.home, `${move} ends at the seat`);
  }
}
const reader = { did: null, coat: 'tabby', x: 900, home: 900, slot: 0 };
heard.calm({ payload: true });
for (let i = 0; i < 20; i++) assert.equal((one(reader, WORKS.tabby).next(), reader.did), 'tabby-code', 'with less movement always the first');
heard.calm({ payload: false });

// Four cats rest for an hour. Each lies as a loaf and does small things, falls asleep and breathes, and never
// leaves its seat; its tag stays where it is while the head goes up and down.
send('rest', 'rest', 'rest', 'rest');
advance(15_000, check);
const slept = new Map([...cats.values()].map((cat) => [cat, { moves: new Set(), breath: new Set(), lifts: new Map() }]));
advance(3_600_000, () => {
  check();
  for (const [cat, { moves, breath, lifts }] of slept) {
    moves.add(cat.move);
    assert.ok(Math.abs(cat.where(now) - cat.home) <= 2, `${cat.coat} rests at its seat`); // it does not get up for less
    if (cat.move === `${cat.coat}-sleep`) breath.add(cat.frame);
    if (/-(loaf|sleep)$/.test(cat.move)) lifts.set(cat.move, (lifts.get(cat.move) || new Set()).add(cat.lifted));
  }
});
for (const [cat, { moves, breath, lifts }] of slept) {
  for (const what of ['loaf', 'sleep', 'groom']) assert.ok(moves.has(`${cat.coat}-${what}`) || (what === 'groom' && moves.has('calico-flop-fine')), `${cat.coat} comes to ${what}: ${[...moves]}`);
  assert.ok([0, 1, 2, 3].every((frame) => breath.has(frame)) && breath.size > 8, `asleep it breathes and dreams: frames ${[...breath]}`);
  assert.ok([...lifts.values()].every((heights) => heights.size === 1), `${cat.coat}'s tag stays at one height`);
}

// Frames go up on one common beat, so that the page is drawn once for several cats. A trip ends when it ends, and a
// frame a moment after that may be late: nearly all of them, then.
send('work', 'work', 'work', 'work');
advance(20_000, check);
let [together, changes] = [0, 0];
const frameOf = new Map();
advance(60_000, () => {
  for (const cat of cats.values()) {
    const shown = `${cat.move} ${cat.frame}`;
    if (frameOf.get(cat) !== shown && (cat.coat === 'tabby' || cat.coat === 'tuxedo')) {
      changes++;
      if (now % 62.5 < 0.01 || now % 62.5 > 62.49) together++;
    }
    frameOf.set(cat, shown);
  }
});
assert.ok(changes > 100 && together / changes > 0.95, `on the beat: ${together} of ${changes}`);

// With less movement a resting cat lies still, and it is a loaf all the same.
heard.calm({ payload: true });
send('rest', 'rest', 'rest', 'rest');
advance(40_000, check);
const stillness = count(300_000);
assert.ok(stillness < 0.3, `it leaves the page alone: ${stillness.toFixed(2)} a second`);
for (const cat of cats.values()) assert.deepEqual([cat.move, cat.frame], [`${cat.coat}-loaf`, 0]);
heard.calm({ payload: false });

// The tabby's stretch was drawn facing the other way: it is turned round, so that the cat faces one way all along.
send('wait', 'wait', 'wait', 'wait');
const byCoat = (coat) => [...cats.values()].find((c) => c.coat === coat);
until(byCoat('tabby'), 'tabby-stretch');
assert.ok(!byCoat('tabby').flip && byCoat('tabby').pic.classList.contains('flip'));
until(byCoat('tabby'), 'tabby-call');
assert.ok(!byCoat('tabby').flip && !byCoat('tabby').pic.classList.contains('flip'));

// Whichever way the tuxedo works at its laptop, the laptop stays when the cat is lifted, in the picture it was cut
// from. Lifted from before its board it leaves nothing behind.
send('work', 'work', 'work', 'work');
for (const [move, stays] of [['tuxedo-watch-2', true], ['tuxedo-plan', false]]) {
  const cat = byCoat('tuxedo');
  until(cat, move);
  heard.point({ payload: { x: cat.home - 10, y: floor - 40 } });
  stage.heard.pointerdown(press(cat.home - 10, floor - 40));
  assert.equal(Boolean(cat.prop), stays, `${move}: ${stays ? 'the laptop stays' : 'there is no laptop'}`);
  if (stays) assert.deepEqual([cat.prop.children[0].style.width, cat.prop.children[0].style.backgroundImage], [`${MOVES['tuxedo-watch-fine'].w}px`, 'url(sprites/tuxedo-watch-fine.webp)']);
  stage.heard.pointerup({});
  heard.point({ payload: null });
  advance(2_000, check);
}

// A cat goes on with what it does until the picture of what it does next has been read: what goes round goes round,
// anything else stops where it ends.
send('rest', 'rest', 'rest', 'rest');
advance(8_000, check);
send('work', 'work', 'work', 'work');
advance(8_000, check);
vm.runInContext("for (const name of [...warmed.keys()]) if (name.endsWith('-loaf')) for (const list of [warmed, seen, since]) list.delete(name);", context);
for (const coat of ['tabby', 'cheese', 'calico', 'tuxedo']) unread.add(`sprites/${coat}-loaf.webp`);
send('rest', 'rest', 'rest', 'rest');
advance(1_500, check);
const idling = ['tabby', 'tuxedo'].map(byCoat);
assert.ok(idling.every((cat) => cat.queued && !cat.move.endsWith('-loaf')), 'it is not shown in a picture that is not here');
for (const go of awaited.values()) go();
unread.clear();
advance(100, check);
assert.ok(idling.every((cat) => !cat.queued && cat.move.endsWith('-loaf')), 'and is at once when it is');
vm.runInContext("for (const name of [...warmed.keys()]) if (name.endsWith('-sleep')) for (const list of [warmed, seen, since]) list.delete(name);", context);
unread.add('sprites/tabby-sleep.webp');
const drowsy = byCoat('tabby');
drowsy.script = (function* () { yield { move: 'tabby-loaf', seq: [0, 1, 2], per: 125, ms: 375, loop: true }; for (;;) yield { move: 'tabby-sleep', seq: [0], ms: 1000 }; })();
drowsy.next(now);
vm.runInContext('poke()', context);
advance(1_000, check);
assert.equal(drowsy.move, 'tabby-loaf');
const rounds = new Set();
advance(1_000, () => { check(); rounds.add(drowsy.frame); });
assert.equal(rounds.size, 3, 'what goes round does so until then');
advance(4_000, check);
assert.equal(drowsy.move, 'tabby-sleep', 'but it does not wait for ever');
unread.clear();
awaited.clear();
vm.runInContext("warmed.delete('tabby-sleep')", context);
send('work', 'work', 'work', 'work');
advance(1_000, check);
send('rest', 'rest', 'rest', 'rest');
advance(15_000, check);
until(byCoat('cheese'), 'cheese-loaf');

// The toy's feathers trail behind the way it goes.
const plume = vm.runInContext('plume', context);
const flies = (vx, vh, more) => plume({ bx: vx / 120, bh: 200 + vh / 120, obx: 0, obh: 200, tilt: 0, wx: vx, wy: -vh, held: null, ...more });
assert.deepEqual([flies(0, 0), flies(300, 0), flies(900, 0), flies(-300, 0), flies(-900, 0)], [0, 1, 2, 3, 4], 'hanging, to the right, fast, to the left, fast');
assert.equal(flies(0, 900), 6, 'pulled up they close');
assert.equal(flies(600, 0, { wx: -300 }), 5, 'jerked back they spread');
assert.equal(flies(900, 0, { held: {} }), 0, 'in a cat\'s paws they hang');
assert.equal(plume({ bx: 5, obx: 0, bh: 5, obh: 5, tilt: 0, wx: 0, wy: 0 }), 7, 'on the ground it lies');
MOVES.toy = shelf.toy; // drawn again from here on
const hung = { bx: 300, bh: 5, nx: 260, nh: 80, obx: 300, obh: 5, tilt: 0.3, wx: 0, wy: 0, frame: null, kept: 0, lies: 1, held: null, line: element(), toy: element() };
vm.runInContext('trace', context)(hung);
assert.equal(hung.toy.style.transform, `translate(300.0px,${floor - 8 - 11}.0px) scaleX(1)`, 'on the ground it is not turned with the string');
assert.equal(hung.toy.style.backgroundPositionX, `${-7 * MOVES.toy.w}px`);
Object.assign(hung, { nx: 340 });
vm.runInContext('trace', context)(hung);
assert.ok(hung.toy.style.transform.endsWith('scaleX(-1)'), 'and its feathers point away from the string');
Object.assign(hung, { bh: 100, obh: 100, nx: 300, nh: 184 });
vm.runInContext('trace', context)(hung);
assert.deepEqual([hung.toy.style.backgroundPositionX, hung.toy.style.transform.includes('rotate(')], ['0px', true], 'picked up, it hangs again');
send('work', 'wait');
advance(15_000, check);

// Moves taken from a film: twenty-four frames a second, in rows, on a layer that is moved behind a window as big as
// the cat.
send();
advance(15_000, check);
const film = (coat, px) => ({ w: 160, h: 126, n: 50, cols: 12, ...(px && { px }), tall: MOVES[`${coat}-loaf`] && Array(50).fill(120), order: Array.from({ length: 50 }, (_, i) => i), per: 0.041667, loop: true });
const reels = { 'tabby-code': ['tabby-code-flow', 'tabby-code-flow-2'], 'tuxedo-watch': ['tuxedo-watch-flow'], 'cheese-type': ['cheese-type-flow'], 'calico-file': ['calico-file-flow'], 'calico-loaf': ['calico-loaf-flow'], 'calico-sleep': ['calico-sleep-flow'], 'calico-groom': ['calico-groom-flow'] };
for (const [move, names] of Object.entries(reels)) for (const name of names) MOVES[name] = film(move.split('-')[0], name === 'tabby-code-flow' ? undefined : 1.5);
Object.assign(vm.runInContext('TAKES', context), reels);
const [warmed, since, kept_, total, CAP, weighs] = ['warmed', 'since', 'kept', 'total', 'CAP', 'weighs'].map((name) => vm.runInContext(name, context));
assert.ok(Math.abs(weighs('tabby-code-flow') - 16.128) < 0.001 && Math.abs(weighs('tabby-code-flow-2') - 9.072) < 0.001, 'a film weighs what its pixels weigh');
send('work');
const filmed = cats.get('s0');
assert.equal(filmed.coat, 'tabby');
const SCALES = [2, 1.25, 1.3, 0.8, 1, 1.2, 1.4, 1.5, 1.6, 1.625, 1.75, 1.95, 2.275, 2.6].map(Math.fround); // pixels a point: the screen's own times how large the cats are
/* What the strip may be shown by: whose web view it is, the ratio that one tells, how large the cats are and how many
   pixels a point is. A WebKit from before Safari 26.5 does not say how large they are. */
const [GOOGLE, APPLE] = ['Google Inc.', 'Apple Computer, Inc.'];
const TOLD = [...SCALES.map((scale) => [GOOGLE, scale, 1, scale]), ...SCALES.map((scale) => [APPLE, scale, scale < 1.5 ? scale : scale / 2, scale])];
const UNTOLD = [1, 2].flatMap((ratio) => [0.8, 1, 1.3].map((size) => [APPLE, ratio, size, ratio * size]));
let shownBy = TOLD[0];
const goesTo = (on) => {
  shownBy = on;
  [context.navigator.vendor, context.devicePixelRatio, larger] = on;
};
/* Looks whether a frame is behind its window so that nothing of the others around it shows. A web view makes whole pixels
   of what is laid out, and draws a film out for that: so it has to be whole by itself, a pixel of the film for one of the
   screen, and the window too. And that is the same for every frame, or the cat would hop. On an ordinary screen WebKit has
   whole frames of another size, so that all of the film goes into one layer. */
const windows = new Map();
const behind = (pic, { w, h, px = 2, n, cols }, frame) => {
  const [vendor, , , scale] = shownBy;
  const [here, near] = [`frame ${frame} of ${w} by ${h} at ${scale}, ${vendor}`, (one, other) => Math.abs(one - other) < 0.02];
  const { width, height, transform } = pic.film.style;
  const [, x, y, by = 1, high = by] = /^translate\((.+?)px,(.+?)px\)(?: scale\((.+?)(?:,(.+))?\))?$/.exec(transform).map((each) => (each === undefined ? each : Number(each)));
  const rows = Math.ceil(n / cols);
  const film = [parseFloat(width) * scale, parseFloat(height) * scale]; // so many pixels of the screen it is laid out with
  const laid = [film[0] / cols, film[1] / rows]; // and a frame of it
  if (scale < 1.5 && vendor === APPLE) {
    assert.ok(near(film[0], Math.round(laid[0]) * cols) && near(film[1], Math.round(laid[1]) * rows), `${here}: it is laid out with ${laid} pixels`);
    assert.ok(film[0] < 2048.1 && laid[0] > Math.min(w, Math.floor(2048 / cols)) - 0.1, `${here}: ${laid[0]} pixels of one are too many or too few`);
  } else assert.ok(near(film[0], w * px * cols) && near(film[1], h * px * rows), `${here}: it has ${w * px} by ${h * px} pixels and is laid out with ${laid}`);
  assert.ok(near(film[0] * by, w * cols * scale) && near(film[1] * high, h * rows * scale), `${here}: it is drawn ${laid[0] * by} by ${laid[1] * high} pixels large`);
  const [wide, tall, left] = ['width', 'height', 'left'].map((side) => parseFloat(pic.style[side]));
  assert.ok([wide, tall, left].every((each) => near(each * scale, Math.round(each * scale))), `${here}: its window is ${[wide, tall, left].map((each) => each * scale)} pixels`);
  const [size, was] = [`${wide} ${tall} ${left}`, windows.get(`${w} ${h} ${scale}`)];
  assert.equal(size, was ?? size, `${here}: its window is another one`);
  windows.set(`${w} ${h} ${scale}`, size);
  const [aside, over] = [-x - (frame % cols) * w, -y - Math.floor(frame / cols) * h]; // points of the frame that are left out
  const under = h - over - tall;
  assert.ok(left === -wide / 2 && Math.abs(2 * aside + wide - w) < 0.001, `${here}: turned around it would be somewhere else`);
  for (const rim of [aside, over + under]) assert.ok(rim > 0.999 && rim < 1.001 + 1 / scale, `${here}: ${rim} points are left out at the side or at the top`);
  // The middle of the last row of the screen's pixels is not below that of the film's last one, or the row after it would be blended in. The paws are there: they lose less than half a pixel of the film.
  const half = h / laid[1] / 2;
  assert.ok(under + 0.5 / scale > half - 0.001 && under > -0.001 && under < half, `${here}: ${under} points are left out at the bottom`);
};
for (const name of reels['tabby-code']) {
  for (let i = 0; i < 20_000 && filmed.move !== name; i++) advance(100, check);
  assert.equal(filmed.move, name, 'the film is shown');
  const sheet = filmed.pic.film;
  const size = MOVES[name].px ? 0.75 : 1;
  assert.ok(filmed.pic.classList.contains('reel') && filmed.pic.children.includes(sheet) && filmed.pic.style.backgroundImage === 'none', 'on a layer of its own, and nothing under it');
  assert.deepEqual([sheet.src, sheet.style.width, sheet.style.height], [`sprites/${name}.webp`, `${1920 * size}px`, `${630 * size}px`], 'the whole strip, five rows of twelve, a point for every two of its pixels');
  assert.deepEqual(['width', 'height', 'left'].map((each) => filmed.pic.style[each]), ['158px', '125px', '-79px'], 'through a window that leaves out the rim, where the paws of the row above end');
  const [began, showed] = [now, []];
  while (filmed.move === name && now - began < 200_000) { // it may be shown the same one again
    const { frame } = filmed;
    if (showed.at(-1)?.frame !== frame) {
      showed.push({ frame, at: now });
      behind(filmed.pic, MOVES[name], frame);
      goesTo(TOLD[showed.length % TOLD.length]); // the strip comes to another screen, and from the next frame on it is as if it had always been there
      if (showed.length % 3) { // of one with another size the page is told, and does not wait for that
        windowHeard.resize();
        advance(0, check);
        behind(filmed.pic, MOVES[name], filmed.frame);
      }
    }
    advance(5, check);
  }
  goesTo(TOLD[0]);
  assert.ok(showed.every(({ frame }, i) => !i || frame === (showed[i - 1].frame + 1) % 50), 'every frame in its turn, and round again without a gap');
  assert.equal(showed.at(-1).frame, 49, 'it stops where it began');
  const pace = (showed.length - 1) / ((showed.at(-1).at - showed[0].at) / 1000);
  assert.ok(Math.abs(pace - 24) < 0.2, `twenty-four a second: ${pace.toFixed(2)}`);
  assert.ok(filmed.pic.film !== sheet && sheet.src === '' && !filmed.pic.children.includes(sheet), 'let go of when the cat does something else');
}
until(filmed, 'tabby-code-2'); // there is no film of that one
assert.ok(!filmed.pic.film && !filmed.pic.classList.contains('reel') && filmed.pic.style.backgroundImage.startsWith('url('), 'and a drawn one is a background again');

// No more is held than there is room for, unless more than that is needed; what is needed is never let go of, and by
// and by each film has its turn.
send('work', 'work', 'work', 'work');
const turns = new Set();
let [filmed_, woken, heaviest] = [0, 0, 0];
vm.runInContext('var reads = 0; { const read = warm; warm = (name) => { if (!warmed.has(name)) reads++; read(name); }; }', context);
advance(3_600_000, () => {
  check();
  const sum = total(warmed.keys());
  heaviest = Math.max(heaviest, sum);
  assert.ok(sum <= Math.max(CAP, total(kept_())) + 0.001, `${sum} MB of pictures`);
  for (const cat of cats.values()) {
    assert.ok(warmed.has(cat.move), `${cat.move} is shown and was let go of`);
    if (cat.move.includes('-flow')) turns.add(cat.move);
  }
});
const reads = vm.runInContext('reads', context) / 60;
console.log(`pictures read a minute: ${reads.toFixed(1)}`);
{ // What is here already comes first, but not always.
  const picked = vm.runInContext("seen.add('here'); const got = Array.from({ length: 4000 }, () => handy(['here', 'far'], (name) => name)).filter((name) => name === 'here').length / 4000; seen.delete('here'); [got, tight()]", context);
  assert.ok(Math.abs(picked[0] - (picked[1] ? 1 : 0.8)) < 0.05, `${picked}: and where there is no room for more, always`);
}
assert.ok(reads < 16, `${reads.toFixed(1)} pictures read a minute: each is as much work as four seconds of film`);
assert.ok(heaviest > CAP * 0.7, `and there is something to let go of: ${heaviest}`);
for (let i = 0; i < 600; i++) { // the drawn moves keep the time of the films
  const before = fires;
  const film = () => [...cats.values()].some((c) => c.pic.film);
  const was = film();
  advance(1_000, check);
  if (was && film()) [filmed_, woken] = [filmed_ + 1, woken + fires - before];
}
assert.ok(filmed_ > 60 && woken / filmed_ < 24.6, `woken ${(woken / filmed_).toFixed(1)} times a second with a film up, ${filmed_} s of it`);
for (const each of ['tabby-code-flow-2', 'tuxedo-watch-flow', 'cheese-type-flow', 'calico-file-flow']) assert.ok(turns.has(each), `${each} came up`);
{ // On the battery every other frame is left out: of the films, and of what is drawn beside them or without them.
  const rate = () => { const a = fires; advance(60_000, check); return (fires - a) / 60; };
  send('work', 'work', 'work', 'work');
  advance(5_000, check);
  const plugged = rate();
  heard.lean({ payload: true });
  advance(5_000, check);
  const saved = rate();
  assert.ok(plugged > 16 && saved < 14 && saved < plugged * 0.8, `woken ${plugged.toFixed(1)} times a second, and ${saved.toFixed(1)} on the battery`);
  const filmed = () => [...cats.values()].find((cat) => cat.pic.film && cat.step.loop && cat.wake > now && cat.t0 > now - 5_000);
  for (let i = 0; i < 3_000 && !filmed(); i++) advance(100, check);
  const one = filmed();
  const showed = [];
  const { step } = one;
  for (let i = 0; i < 400 && one.step === step; i++) { if (showed.at(-1) !== one.frame) showed.push(one.frame); advance(5, check); }
  showed.shift(); // it may have begun between two beats
  assert.ok(showed.length > 5 && showed.every((frame, i) => !i || (frame - showed[i - 1] + 50) % 50 === 2), `every other one: ${showed.slice(0, 12)}`);
  heard.lean({ payload: false });
  advance(5_000, check);
  assert.ok(rate() > 16, 'plugged in again it is as before');
}
// Something filmed once through is left in the frame that is named for it, and not at that place in the order.
{
  const names = ['through', 'TAKES'].map((name) => vm.runInContext(name, context));
  MOVES['calico-nap-flow'] = { ...MOVES['calico-loaf'], cols: 12, n: 6, tall: Array(6).fill(60), order: [0, 1, 2, 3, 3, 4, 5], stay: 3, per: 0.041667 };
  names[1]['calico-nap'] = ['calico-nap-flow'];
  const steps = [...names[0]('calico-nap', 2, [])];
  assert.deepEqual(steps.map((each) => [...each.seq]), [[0, 1, 2, 3, 3], Array(48).fill(3), [4, 5]], 'held for two seconds, and breathing');
  delete names[1]['calico-nap'];
  delete MOVES['calico-nap-flow'];
}

// One too long for a strip comes in two. The second is no take of its own, it is read while the first is shown, and the
// first is let go of when the second is up. Backwards it is the other way round.
{
  const [TAKES_, through, halves, seen_] = ['TAKES', 'through', 'halves', 'seen'].map((name) => vm.runInContext(name, context));
  for (const name of Object.values(TAKES_).flat()) assert.ok(!MOVES[name]?.after, `${name} is the second half of a film`);
  for (const [name, { then, after }] of Object.entries(MOVES)) {
    if (then) assert.equal(MOVES[then]?.after, name, `${name} goes on in ${then}`);
    if (after) assert.equal(MOVES[after]?.then, name, `${name} comes after ${after}`);
  }
  const both = ['tabby-code-flow', 'tabby-code-flow-end'];
  const half = (n, more) => ({ w: 160, h: 126, n, cols: 12, px: 1.25, tall: Array(n).fill(120), order: Array.from({ length: n }, (_, i) => i), per: 0.041667, loop: false, ...more });
  const was = MOVES[both[0]];
  send();
  advance(15_000, check);
  Object.assign(MOVES, { [both[0]]: half(30, { then: both[1] }), [both[1]]: half(24, { after: both[0], stay: 20 }) });
  const made = vm.createContext({ MOVES });
  vm.runInContext(read('cats.js').match(/^const TAKES = .*\nfor .*$/m)[0], made);
  const takes = vm.runInContext('TAKES', made)['tabby-code'];
  assert.ok(takes.includes(both[0]) && !takes.includes(both[1]), 'only the first half is a take');
  send('work');
  advance(3_000, check);
  vm.runInContext("TAKES['tabby-code'] = ['tabby-code-flow']", context);
  assert.deepEqual([...through('tabby-code', 2, [])].map((each) => [each.move, each.seq.length, Boolean(each.breathes)]), [[both[0], 30, false], [both[1], 21, false], [both[1], 48, true], [both[1], 3, false]], 'left in the frame that is named, in whichever of the two');
  const one = cats.get('s0');
  for (const back of [false, true]) {
    const [first, second] = back ? [...both].reverse() : both;
    both.forEach((name) => vm.runInContext(`discard('${name}')`, context));
    one.script = (function* () { yield* halves(both[0], back); while (true) yield { move: 'tabby-code', seq: [0], ms: 5000 }; })();
    [one.step, one.queued] = [null, null];
    one.next(now);
    const showed = [];
    for (let i = 0; i < 1000 && one.move !== 'tabby-code'; i++) {
      if (one.pic.film && showed.at(-1) !== `${one.move} ${one.frame}`) showed.push(`${one.move} ${one.frame}`);
      if (one.move === first && one.frame === (back ? 10 : 20)) assert.ok(seen_.has(first) && seen_.has(second) && kept_().has(second), 'the next is here before it is wanted');
      if (one.move === second) assert.ok(seen_.has(second) && !warmed.has(first), 'and then there is one of them');
      advance(10, check);
    }
    const all = [...Array.from({ length: 30 }, (_, i) => `${both[0]} ${i}`), ...Array.from({ length: 24 }, (_, i) => `${both[1]} ${i}`)];
    if (back) all.reverse();
    assert.deepEqual(showed, all.slice(all.length - showed.length), 'every frame of both in its turn');
    assert.ok(showed.length >= all.length - 1, 'but for the first, if it began between two beats');
  }
  MOVES[both[0]] = was;
  delete MOVES[both[1]];
  Object.assign(vm.runInContext('TAKES', context), reels);
  send();
  advance(15_000, check);
}

// Resting too, and a cat can be taken up out of a film.
send('rest', 'rest', 'rest', 'rest');
const lying = [...cats.values()].find((c) => c.coat === 'calico');
for (const each of ['calico-loaf-flow', 'calico-sleep-flow', 'calico-groom-flow']) {
  for (let i = 0; i < 160_000 && lying.move !== each; i++) advance(100, check); // it does something but every few minutes
  assert.equal(lying.move, each, 'a resting cat is shown in its films');
}
for (let i = 0, slept = 0; i < 7200; i++) { // it wakes after some minutes, in a film as well
  advance(1000, check);
  slept = lying.move.includes('-sleep') ? slept + 1 : 0;
  assert.ok(slept < 540, 'it has slept for nine minutes');
}
heard.point({ payload: { x: lying.home, y: floor - 40 } });
stage.heard.pointerdown(press(lying.home, floor - 40));
assert.deepEqual([lying.move, lying.pic.film, lying.hung.bands.length > 5], ['calico-hang', null, true]);
stage.heard.pointerup({});
heard.point({ payload: null });
advance(3_000, check);
// With less movement there are none.
heard.calm({ payload: true });
advance(60_000, check);
send('work', 'work', 'work', 'work');
advance(60_000, () => { check(); for (const cat of cats.values()) assert.ok(!cat.move.includes('-flow')); });
heard.calm({ payload: false });
for (const move of Object.keys(reels)) vm.runInContext(`delete TAKES['${move}']`, context);
send('work', 'wait');
advance(15_000, check);
for (const names of Object.values(reels)) for (const each of names) { unread_(each); delete MOVES[each]; }

// Furniture. What was taken away stays away until the menu asks for it; the menu is told what is up.
Object.assign(MOVES, shelf); // everything is drawn from here on
const pieces = vm.runInContext('things', context);
const PROPS = window.PROPS;
const { perches } = PROPS['prop-tower'];
PROPS['prop-tower'].perches = [1, 3, 4].map((i) => perches[i]); // three of them will do at first
assert.equal(pieces.size, 0);
assert.deepEqual({ ...calls.things.at(-1) }, { wheel: false, tower: false, bowl: false, basin: false, ring: 'new', old: false, reach: 0 }, 'all were taken away before');
send();
advance(15_000, check);
window.innerWidth = 3000;
vm.runInContext('reseat()', context);
heard.thing({ payload: 'tower' });
assert.deepEqual({ ...calls.things.at(-1) }, { wheel: false, tower: true, bowl: false, basin: false, ring: 'new', old: false, reach: PROPS['prop-tower'].h + 100 });
const tower = pieces.get('tower');
assert.ok(tower.x + tower.w / 2 < vm.runInContext('seatX', context)(5) - 116, 'it stands clear of the seats');
assert.equal(JSON.parse(kept.things).tower.up, true, 'and is kept');
// Every way to be on it: on a place, at the height of its cushion, facing whichever way, its tag beside it.
const onTower = (cat) => cat.on && !cat.arc;
const high = [...PROPS['prop-tower'].perches].map(([, h]) => Math.round(h) - 4);
let leaps = 0;
const flights = () => { check(); for (const cat of cats.values()) if (cat.arc) leaps = Math.max(leaps, cat.arc.top); };
send('rest', 'rest', 'rest', 'rest');
advance(25_000, flights);
const riders = [...cats.values()].filter(onTower);
assert.equal(riders.length, 3, 'three rest on it, and the fourth has no place');
assert.ok(riders.some((c) => c.coat === 'calico'), 'the one that rolls about on the ground among them');
assert.deepEqual(riders.map((c) => c.up).sort((x, y) => x - y), high, 'each at the height of its own');
for (const cat of riders) {
  assert.equal(cat.where(now), tower.x + cat.on.dx, 'over the middle of it');
  assert.equal(cat.el.style.transform, `translate3d(${Math.round(cat.x)}px,${-cat.up}px,0)`);
  assert.ok(new RegExp(`^${cat.coat}-(loaf|sleep|groom)`).test(cat.move), `it rests there: ${cat.move}`);
  assert.ok(cat.side && cat.tag.classList.contains(cat.side < 0 ? 'left' : 'right'), 'its tag is beside it');
}
const grounded = [...cats.values()].find((c) => !c.place);
assert.ok(grounded.up === 0 && grounded.where(now) === grounded.home, 'the fourth is at its seat');
assert.ok(leaps > 300 && leaps < 420, `nobody jumps out of the strip: ${leaps}`);
const boxes = () => [...cats.values()].map((c) => c.tagBox());
const clash = (list) => list.some((p, i) => list.some((q, j) => j > i && p.left < q.right && q.left < p.right && p.low < q.high && q.low < p.high));
assert.ok(!clash(boxes()), 'no tag covers another');
// On the lower places nobody sits up to groom, and nobody rolls about on any.
advance(1_800_000, () => {
  check();
  for (const cat of cats.values()) if (onTower(cat)) assert.ok(!/-flop/.test(cat.move) && (!/-groom/.test(cat.move) || cat.up === high[2]), `${cat.move} at ${cat.up}`);
});
assert.ok([...cats.values()].filter(onTower).length === 3, 'and there they stay');
advance(120_000, check);
const dozing = count(600_000);
assert.ok(dozing < 7, `resting up there costs no more than on the ground: ${dozing}`);
// One of them has something to do, and there is one without a place: it comes down, and the fourth gets the place.
const top = [...cats.values()].find((c) => c.up === high[2]);
const four = (state, ...who) => heard.cats({ payload: [0, 1, 2, 3].map((i) => session(who.some((c) => c.id === `s${i}`) ? state : 'rest', i)) });
four('work', top);
assert.ok(!top.place, 'it gives up its place at once');
advance(15_000, check);
assert.deepEqual([top.up, top.on, top.side], [0, null, 0], 'and is on the ground');
assert.ok(grounded.on, 'the one that had none is on it now');
// Told something else in the middle of a jump, it lands first.
four('rest');
advance(10_000, check);
assert.ok(!top.place, 'there is none left for it');
four('work', grounded);
for (let i = 0; i < 2000 && !top.arc; i++) advance(20, check);
assert.ok(top.arc && !grounded.place);
four('work', top);
assert.ok(top.arc, 'the jump goes on');
advance(20_000, check);
assert.deepEqual([top.up, top.on, Boolean(grounded.on)], [0, null, true]);
// The pointer. Clicks go through beside it and are taken on it; dragged, it takes the cats on it along and stays there.
heard.cats({ payload: [0, 1, 2, 3].map((i) => session('rest', i)) });
advance(30_000, check);
const ridden = [...cats.values()].filter(onTower);
heard.point({ payload: { x: tower.x + 300, y: floor - 60 } });
assert.equal(grabbed(), 'lets clicks through empty-handed');
heard.point({ payload: { x: tower.x + 90, y: floor - 20 } });
assert.equal(grabbed(), 'takes clicks empty-handed', 'on the tower');
heard.point({ payload: { x: tower.x + 100, y: floor - 8 - 170 } });
assert.equal(grabbed(), 'lets clicks through empty-handed', 'and where nothing is drawn of it they go through');
heard.point({ payload: { x: tower.x + 90, y: floor - 20 } });
stage.heard.pointerdown(press(tower.x + 90, floor - 20));
assert.equal(grabbed(), 'takes clicks carrying');
const wasAt = tower.x;
stage.heard.pointermove({ clientX: wasAt + 90 + 200, clientY: floor - 90, buttons: 1 });
assert.equal(tower.x, wasAt + 200);
assert.ok(ridden.every((c) => c.x === tower.x + c.on.dx), 'the cats on it come along');
stage.heard.pointerup({});
assert.equal(JSON.parse(kept.things).tower.at, 3000 - wasAt - 200, 'where it was put is kept');
stage.heard.pointerdown(press(tower.x + 90, floor - 20));
stage.heard.pointermove({ clientX: -500, clientY: floor, buttons: 1 });
stage.heard.pointerup({});
assert.equal(tower.x, Math.max(tower.w / 2 + 4, ...tower.places.map(({ dx }) => 116 - dx)), 'it cannot be dragged off the screen');
heard.seats({});
assert.equal(tower.x, wasAt, 'back to the first places, the furniture too');
// A cat is picked up from it: it hangs from where it was, and its place is free. The one at its seat is not to take it.
const spare = [...cats.values()].find((c) => !c.on);
spare.ashore = true; // as if it had been put there
const taken = [...cats.values()].find((c) => c.up === high[1]);
heard.point({ payload: { x: taken.x, y: floor - 8 - taken.up - 20 } });
stage.heard.pointerdown(press(taken.x, floor - 8 - high[1] - 20));
assert.deepEqual([taken.up, taken.place, taken.hung.nh > high[1]], [0, null, true], 'in hand, at the height it lay at');
advance(500, check);
stage.heard.pointermove(hand(tower.x - 330, 200));
advance(3_000, check); // it hangs still again
stage.heard.pointerup({});
heard.point({ payload: null });
advance(60_000, check);
const lay = taken.home; // where it came down
assert.ok(Math.abs(lay - tower.x) > tower.w);
assert.deepEqual([taken.up, taken.where(now), taken.on], [0, lay, null], 'where it was put it stays, however long it rests');
const carry = (cat, x) => {
  heard.point({ payload: { x: cat.x, y: floor - 8 - cat.up - 20 } });
  stage.heard.pointerdown(press(cat.x, floor - 8 - cat.up - 20));
  advance(300, check);
  stage.heard.pointermove(hand(x, 300));
  advance(500, check);
  stage.heard.pointerup({});
  heard.point({ payload: null });
  advance(30_000, check);
};
carry(taken, tower.x);
assert.ok(taken.on, 'put down at the tower it is back on it');
assert.equal(taken.home, lay, 'and its seat stays where it was put last');
carry(taken, tower.x - 480);
assert.ok(!taken.on && taken.home !== lay);
four('wait', taken);
advance(30_000, check);
assert.ok(taken.on, 'or when its session does something else');
four('rest');
heard.seats({});
advance(20_000, check);
// Petted up there it stays; a toy that comes near brings it down.
const petted = [...cats.values()].find((c) => c.up === high[0]);
petted.treat('pet', now);
assert.deepEqual([petted.move, petted.up], [finest(`${petted.coat}-pet`), high[0]]);
advance(12_000, check);
assert.ok(petted.on && !petted.busy, 'still there');
heard.point({ payload: { x: petted.x, y: floor - 60 } });
vm.runInContext('bait', context)(petted, now);
assert.ok(petted.sport.air && petted.up === 0 && !petted.place, 'it jumps down to the toy');
let falls = petted.sport.air.ch;
const standing = petted.sport.floor;
advance(1_000, () => { check(); if (petted.sport?.air) falls = Math.min(falls, petted.sport.air.ch); });
assert.ok(falls <= standing, 'and is on the ground');
stage.heard.pointerdown(press(400, floor - 300));
heard.point({ payload: null });
advance(40_000, check);
assert.equal([...cats.values()].filter(onTower).length, 3, 'after the game they are back');
// With less movement they are there without a jump, and hold still.
heard.calm({ payload: true });
for (const state of ['wait', 'rest']) {
  send(state, state, state, state);
  advance(2_000, () => { check(); for (const cat of cats.values()) assert.ok(!cat.arc && !/-(leap|chase)/.test(cat.move)); });
  assert.equal([...cats.values()].filter(onTower).length, 3);
}
heard.calm({ payload: false });
// Taken away, whoever is on it jumps down.
heard.thing({ payload: 'tower' });
advance(20_000, check);
assert.ok([...cats.values()].every((c) => c.up === 0 && !c.place && c.where(now) === c.home), 'everyone is at its seat');
assert.ok(!stage.children.includes(tower.el) && JSON.parse(kept.things).tower.up === false);

// Taken away under a cat in the middle of its jump: it lands, and then comes down.
heard.thing({ payload: 'tower' });
const airborne = () => [...cats.values()].find((c) => c.arc && c.arc.place);
for (let i = 0; i < 2000 && !airborne(); i++) advance(20, check);
const caught = airborne();
heard.thing({ payload: 'tower' });
assert.ok(caught.arc && !caught.place, 'the jump goes on');
advance(20_000, check);
assert.ok([...cats.values()].every((c) => c.up === 0 && !c.arc && c.where(now) === c.home), 'everyone is at its seat');

// The wheel is for a cat whose session runs a command, one at a time.
heard.thing({ payload: 'wheel' });
const wheelUp = pieces.get('wheel');
const runs = (...who) => heard.cats({ payload: [0, 1, 2, 3].map((i) => session('work', i, who.includes(i) ? { doing: 'run', detail: 'pnpm test' } : {})) });
runs();
advance(20_000, check);
assert.ok([...cats.values()].every((c) => !c.place), 'nobody runs in it for nothing');
runs(1, 2);
advance(8_000, check);
const runner = [...cats.values()].find((c) => c.on);
assert.ok(runner && [...cats.values()].filter((c) => c.place).length === 1, 'one of the two has it');
assert.deepEqual([runner.move, runner.up, runner.x], [`${runner.coat}-chase`, 46, wheelUp.x]);
assert.ok(runner.el.classList.contains('inside'), 'behind the rim');
const turning = () => { const before = wheelUp.turned; advance(REEL_ + 1, check); return wheelUp.turned - before; };
const REEL_ = 1000 / 24;
const each = [turning(), turning(), turning()].map((by) => ((by + 540) % 360) - 180).filter(Boolean); // a look may fall between two beats
assert.ok(each.length > 1 && each.every((by) => Math.sign(by) === (runner.flip ? -1 : 1) && Math.abs(by) <= 18), `the wheel turns with every frame, the way it runs: ${each}`);
assert.equal(wheelUp.ring.style.transform, `rotate(${wheelUp.turned}deg)`);
assert.equal(wheelUp.floor.style.transform, wheelUp.ring.style.transform, 'the floor inside it turns with its front');
assert.ok(wheelUp.back.style.transform === wheelUp.el.style.transform && wheelUp.back.children[0] === wheelUp.floor && stage.children.includes(wheelUp.back), 'and stands where the wheel does');
assert.ok(runner.pic.film && runner.pic.classList.contains('reel'), 'its picture is a layer that is moved');
assert.equal(runner.pic.film.style.width, `${MOVES[runner.move].w * 14}px`);
assert.ok(runner.lifted + runner.up >= wheelUp.h - 1, 'its tag is over the wheel');
// The command is over. For a while it goes on, and a command that starts meanwhile keeps it there.
const second_ = [1, 2].find((i) => cats.get(`s${i}`) !== runner);
runs(second_);
advance(6_000, check);
assert.ok(runner.on, 'it does not jump out at once');
advance(20_000, check);
assert.ok(!runner.place && runner.up === 0, 'and then it does');
assert.ok(cats.get(`s${second_}`).on, 'the other one has its turn');
// Its turn is over: out of the wheel, which stops.
send('work', 'wait', 'wait', 'work');
advance(12_000, check);
assert.ok([...cats.values()].every((c) => !c.place && c.up === 0));
assert.ok([1, 2].every((i) => !cats.get(`s${i}`).pic.film), 'the layer is let go of');
const still = wheelUp.turned;
advance(5_000, check);
assert.equal(wheelUp.turned, still, 'nobody in it, it does not turn');
assert.ok([1, 2].every((i) => cats.get(`s${i}`).where(now) === cats.get(`s${i}`).home));
// With less movement nobody runs in it.
heard.calm({ payload: true });
runs(0, 1, 2, 3);
advance(20_000, check);
assert.ok([...cats.values()].every((c) => !c.place));
heard.calm({ payload: false });
advance(8_000, check);
assert.ok([...cats.values()].some((c) => c.on), 'and with all of it somebody does');
heard.calm({ payload: true });
advance(1_000, check);
assert.ok([...cats.values()].every((c) => !c.on), 'until that changes');
heard.calm({ payload: false });
{ // Where there is a film of its canter it runs in that, and the wheel goes as fast as its paws do.
  const which = [0, 1, 2, 3].find((i) => ['tabby', 'tuxedo'].includes(cats.get(`s${i}`).coat)); // one that has a seat to go back to
  const runner = cats.get(`s${which}`);
  advance(20_000, check);
  runs(which);
  advance(15_000, check);
  const film = `${runner.coat}-trot-flow`;
  const [TAKES, bait] = ['TAKES', 'bait'].map((name) => vm.runInContext(name, context));
  const by = vm.runInContext('PACED', context)[film];
  MOVES[film] = { ...MOVES[`${runner.coat}-chase`], n: 40, cols: 12, order: Array.from({ length: 40 }, (_, i) => i), tall: Array(40).fill(70), per: 0.041667 };
  delete MOVES[film].holds;
  TAKES[`${runner.coat}-trot`] = [film];
  advance(4_000, check);
  assert.ok(runner.on && runner.move === film, `${runner.move}`);
  const was = wheelUp.turned;
  advance(500, check);
  const went = Math.abs(((wheelUp.turned - was + 540) % 360) - 180);
  const due = (((by * 12) / 94.1) * 180) / Math.PI; // as far round as a paw that is down goes back in half a second
  assert.ok(Math.abs(went - due) < 9, `the wheel goes as fast as the paws: ${went} ${due}`);
  // It goes to its seat in it too, as fast as its paws go: from the furniture, and after a game.
  runner.home = runner.x + 700;
  heard.cats({ payload: [0, 1, 2, 3].map((i) => session(i === which ? 'wait' : 'work', i)) });
  for (let i = 0; i < 200 && !(runner.step?.to === runner.home && runner.move === film); i++) advance(50, check);
  const [x0, at] = [runner.where(now), now];
  advance(500, check);
  const speed = Math.abs(runner.where(now) - x0) / ((now - at) / 1000);
  assert.ok(Math.abs(speed - by * 24) < 5, `${speed} points a second`);
  advance(15_000, check);
  assert.equal(runner.where(now), runner.home);
  heard.point({ payload: { x: runner.home - 60, y: floor - 60 } });
  bait(runner, now, 'rod');
  advance(600, check);
  heard.point({ payload: { x: runner.home - 500, y: floor - 20 } });
  advance(3_000, check);
  stage.heard.pointerdown(press(300, floor - 300));
  heard.point({ payload: null });
  const paces = [];
  advance(6_000, () => { check(); if (runner.sport?.mode === 'home' && runner.move === film) paces.push(Math.abs(runner.sport.vx)); });
  assert.ok(paces.length > 20, `it canters home: ${paces.length}`);
  assert.ok(Math.abs(Math.max(...paces.slice(10)) - by * 24) < 25, `no faster than its paws go: ${Math.max(...paces.slice(10))}`);
  delete TAKES[`${runner.coat}-trot`];
  advance(20_000, check);
  unread_(film);
  delete MOVES[film];
  runner.home = vm.runInContext('seatX', context)(runner.slot);
  runs(0, 1, 2, 3);
}
// A session that ends takes its cat out of the wheel and off the strip.
advance(8_000, check);
send();
advance(20_000, check);
assert.equal(cats.size, 0);
assert.ok(wheelUp.places.every((place) => !place.cat));
heard.thing({ payload: 'wheel' });
assert.deepEqual({ ...calls.things.at(-1) }, { wheel: false, tower: false, bowl: false, basin: false, ring: 'new', old: false, reach: 0 });
assert.equal(stage.children.length, 0, 'and nothing is left of it all');
window.innerWidth = 1600;
vm.runInContext('reseat()', context);

// Two cats put down side by side: the tag of the one that waits stays, and the other's goes up over it.
send('work', 'wait');
advance(15_000, check);
const [working, waits] = [cats.get('s0'), cats.get('s1')];
const sits = (cat, x) => {
  cat.put((cat.home = cat.x = x));
  cat.script = (function* () { for (;;) yield { move: `${cat.coat}-loaf`, seq: [0], ms: 1000 }; })();
  cat.next(now);
};
sits(waits, 1000);
sits(working, 1040);
advance(3_000, check);
assert.ok(!clash(boxes()), 'they do not cover each other');
assert.ok(working.above > 0 && waits.above === 0, `the one that waits keeps its place: ${working.above} ${waits.above}`);
sits(working, 1400);
advance(3_000, check);
assert.equal(working.above, 0, 'apart again, it comes down');
send();
advance(15_000, check);
send('work', 'wait');
advance(15_000, check);

{ // The laser: a red dot where the pointer is, with no string. Cats go after it as after the feather, and never get it.
send();
advance(20_000, check);
send('work', 'wait', 'rest', 'work');
advance(20_000, check);
const out = () => vm.runInContext('rod', context);
const offer = vm.runInContext('bait', context);
const shapes = (name) => stage.children.filter((el) => el.className.split(' ')[0] === name);
const asked = cats.get('s1');
heard.point({ payload: { x: asked.x - 60, y: floor - 30 } });
offer(asked, now, 'laser');
assert.deepEqual({ ...calls.toy.at(-1) }, { on: true }, 'the pointer is followed all over the strip');
assert.equal(grabbed(), 'takes clicks empty-handed');
assert.ok(shapes('laser').length === 1 && !shapes('line').length, 'a dot and no string');
let prone = 0;
for (let t = 0; t < 40_000; t += 50) {
  const x = 800 + 420 * Math.sin(t / 1700) + (t % 9000 < 3000 ? 0 : 60 * Math.sin(t / 230));
  heard.point({ payload: { x, y: floor - 14 - (t % 12_000 > 8_000 ? 150 : 0) } });
  advance(50, () => { check(); if (out().held) throw new Error('somebody has got the dot'); });
  assert.ok(Math.abs(out().bx - x) < 45, 'the dot is where the pointer is');
  if ([...cats.values()].some((c) => c.sport?.mode === 'grab')) prone++;
}
const { did: missed } = out();
assert.ok(missed.miss > 5 && missed.pounce > 3 && missed.jump > 0 && !missed.catch, `they go for it: ${JSON.stringify(missed)}`);
assert.ok(prone > 20, `and lie down on it: ${prone}`);
stage.heard.pointerdown(press(300, floor - 300));
assert.ok(!out() && !shapes('laser').length, 'a press puts it away');
assert.deepEqual({ ...calls.toy.at(-1) }, { on: false });
heard.point({ payload: null });
advance(12_000, check);
assert.ok([...cats.values()].every((c) => !c.sport && !c.busy), 'and they go back');

{ // With the films of their runs and jumps: slow they canter, fast they gallop, and go over from the one to the other
  // in a frame in which the two look alike. A paw that is down stays where it is.
  const TAKES = vm.runInContext('TAKES', context);
  const [JOINTS, HURRY, TREADS, PACED] = ['JOINTS', 'HURRY', 'TREADS', 'PACED'].map((name) => vm.runInContext(name, context));
  const mine = Object.keys(films).filter((name) => /-(chase|leap|stalk|grab|bat|trot)-flow$/.test(name));
  for (const name of mine) {
    MOVES[name] = films[name];
    TAKES[name.replace('-flow', '')] = [name];
  }
  heard.point({ payload: { x: 800, y: floor - 60 } });
  const lead = [...cats.values()].find((c) => c.state !== 'gone' && !c.on);
  vm.runInContext('bait', context)(lead, now, 'rod');
  const [runs_, joints, over, fine] = [new Set(), [], [], []];
  const last = new Map();
  const see = () => {
    check();
    for (const cat of pack) {
      const b = cat.sport;
      const was = last.get(cat);
      const is = { move: cat.move, frame: cat.frame, x: b.x, v: Math.abs(b.vx), ran: b.ran, going: b.going, mode: b.mode };
      last.set(cat, is);
      runs_.add(cat.move.replace(/^[a-z]+-/, ''));
      if (!was || !was.going || !is.going) continue;
      const [p, q] = [was, is].map(({ move }) => (/-chase-flow$/.test(move) ? 'fast' : /-trot-flow$/.test(move) ? 'slow' : null));
      if (p && q && p !== q) joints.push([cat.coat, was.frame, is.frame, q]);
      if (q) (q === 'slow' && is.v > HURRY[1] + 180 ? over : fine).push(is.v);
    }
  };
  for (let i = 0; i < 900; i++) { // now a little way, now far
    const wide = i % 90 < 45 ? 90 : 620;
    heard.point({ payload: { x: 800 + wide * Math.sin(i / (wide > 100 ? 7 : 16)), y: floor - 14 } });
    advance(50, see);
  }
  for (const each of ['chase-flow', 'trot-flow', 'leap-flow', 'stalk-flow']) assert.ok(runs_.has(each), `${each}: ${[...runs_]}`);
  assert.ok(joints.length > 10, `${joints.length} times from one run to the other`);
  for (const [coat, from, to, q] of joints) {
    const pairs = JOINTS[`${coat}-trot-flow`];
    const near = (a, b, n) => Math.min((a - b + n) % n, (b - a + n) % n);
    const n = films[`${coat}-trot-flow`].n;
    assert.ok(pairs.some(([slow, fast]) => (q === 'fast' ? near(to, fast, 22) <= 2 : near(to, slow, n) <= 2)), `${coat} goes over into frame ${to} (${q}), from ${from}`);
  }
  assert.ok(over.length < fine.length * 0.05, `hardly ever a canter in a hurry: ${over.length} of ${fine.length}`);
  for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) {
    const g = vm.runInContext('gait', context)(coat);
    assert.equal(g.move, `${coat}-chase-flow`);
    const steps = g.marks.map((mark, i) => mark - (g.marks[i - 1] || 0));
    assert.ok(Math.abs(g.stride - 300) < 1e-6 && [...films[g.move].phases.back, ...films[g.move].phases.front].every((i) => Math.abs(steps[i] - TREADS[g.move]) < 1e-9), 'on a paw it goes as far as the paw goes back');
    const c = vm.runInContext('amble', context)(coat);
    assert.ok(Math.abs(c.stride - PACED[c.move] * c.seq.length) < 1e-9);
  }
  stage.heard.pointerdown(press(300, floor - 300));
  heard.point({ payload: null });
  const back = new Set();
  advance(15_000, () => { check(); for (const cat of cats.values()) if (cat.sport?.mode === 'home') back.add(cat.move.replace(/^[a-z]+-/, '')); });
  assert.ok(back.has('trot-flow') && pack.size === 0, `they canter home: ${[...back]}`);
  for (const name of mine) delete TAKES[name.replace('-flow', '')];
  advance(20_000, check);
  for (const name of mine) { unread_(name); delete MOVES[name]; }
  heard.calm({ payload: true });
  advance(1_000, check);
  heard.calm({ payload: false });
  advance(10_000, check);
}
// Wherever it is thrown, the ball comes to rest where a cat can get at it.
for (const [x, vx] of [[1500, 900], [1500, 300], [100, -900], [1584, 0], [800, 1900]]) {
  const [bowl, STEP] = ['bowl', 'STEP'].map((name) => vm.runInContext(name, context));
  const r = { bx: x, bh: 15, obx: x - vx * STEP, obh: 15, ux: 0, uh: 0, sx: 0, sh: 0, speed: 0, turned: 0 };
  for (let t = 0; t < 12; t += STEP) bowl(r);
  assert.ok(Math.abs(r.ux) < 1 && Math.abs(r.bx - vm.runInContext('within', context)(r.bx)) <= 21, `from ${x} at ${vx} it stops at ${Math.round(r.bx)}`);
}
// The ball: tossed from the pointer to where there is room. It rolls and bounces within the screen, a few cats go
// after it and bat it on, and clicks go through beside it.
heard.point({ payload: { x: asked.x - 40, y: floor - 60 } });
offer(asked, now, 'ball');
heard.point({ payload: { x: 40, y: floor - 150 } });
assert.equal(calls.toy.at(-1).on, false, 'the other side does not follow the pointer all over the strip for it');
assert.equal(grabbed(), 'lets clicks through empty-handed');
assert.ok(shapes('ball').length === 1 && shapes('spot').length === 1);
let [most, turned_, farthest] = [0, 0, 0];
const watchBall = () => {
  check();
  const r = out();
  if (!r) return;
  assert.ok(r.bx >= 15 && r.bx <= window.innerWidth - 15 && r.bh >= 5 && r.bh < floor, `the ball is on the strip: ${r.bx} ${r.bh}`);
  most = Math.max(most, vm.runInContext('pack', context).size);
  farthest = Math.max(farthest, Math.abs(r.bx - r.cat.home));
  turned_ = Math.max(turned_, Math.abs(r.turned));
};
advance(12_000, watchBall);
assert.ok(out().did.bat > 0, `they bat it on: ${JSON.stringify(out().did)}`);
assert.ok(most >= 1 && most <= 3, `no more than three are after it: ${most}`);
assert.ok(turned_ > 5, 'and it rolls');
assert.ok(farthest < 1350, `it stays about where the game began: ${farthest}`);
// The pointer takes it, and it goes on the way the hand went. Nobody has it as long as it is in hand.
const reachBall = () => { const r = out(); return [r.bx, floor - 8 - r.bh]; };
heard.point({ payload: { x: reachBall()[0], y: reachBall()[1] } });
assert.equal(grabbed(), 'takes clicks empty-handed', 'on the ball');
stage.heard.pointerdown(press(...reachBall()));
assert.equal(grabbed(), 'takes clicks carrying');
stage.heard.pointermove(hand(700, 120));
advance(1_500, () => { watchBall(); assert.ok(out().inhand && !out().held); });
assert.ok(Math.hypot(out().bx - 700, out().bh - 120) < 3, 'it is where the hand is');
for (let i = 0; i < 60; i++) { // held out right before their noses
  const nose = [...cats.values()].find((c) => c.sport && !c.sport.air);
  if (nose) stage.heard.pointermove(hand(nose.sport.x + 30 * nose.sport.face, 22));
  advance(60, () => { watchBall(); assert.ok(out().inhand && !out().held); });
}
stage.heard.pointermove(hand(700, 120));
advance(1_500, watchBall);
for (let k = 1; k <= 8; k++) { stage.heard.pointermove(hand(700 + 14 * k, 120 + 6 * k)); advance(16, watchBall); }
stage.heard.pointerup({});
heard.point({ payload: null });
assert.ok(out().sx > 450 && out().sh > 150, `thrown: ${out().sx} ${out().sh}`);
const [from, batted] = [out().bx, out().did.bat];
advance(300, watchBall);
assert.ok(out().held || out().did.bat > batted || Math.abs(out().bx - from) > 60, 'and off it goes, unless somebody gets it at once');
// It is taken out of a cat's paws too.
for (let i = 0; i < 2500 && !out().held; i++) advance(20, watchBall);
assert.ok(out().held, 'somebody lies on it');
stage.heard.pointerdown(press(...reachBall()));
assert.ok(out().inhand && !out().held);
stage.heard.pointerup({});
// A cat at the game can be taken out of it.
let player = null;
for (let i = 0; i < 1000 && !player; i++) {
  advance(20, watchBall);
  player = [...cats.values()].find((c) => c.sport && !c.sport.air && !c.sport.home && Math.abs(c.x - out().bx) > 80 && catAt(c.x, floor - 40, now) === c);
}
stage.heard.pointerdown(press(player.x, floor - 40));
assert.ok(!player.sport && out(), 'it is out of the game, and the game goes on');
advance(300, watchBall);
assert.ok(player.held, 'and in hand');
stage.heard.pointerup({});
heard.point({ payload: null });
// Nobody throws it any more: it goes, and so do they.
advance(27_000, watchBall);
assert.equal(out(), null);
advance(500, check);
assert.ok(!shapes('ball').length && !shapes('spot').length, 'it is gone');
advance(12_000, check);
assert.ok([...cats.values()].every((c) => !c.sport && !c.busy), 'and everybody is back');
// Another toy may be asked for while it is out, and it may be petted: the ball makes way for the first.
offer(cats.get('s2'), now, 'ball');
advance(2_000, watchBall);
offer(cats.get('s2'), now, 'rod');
assert.equal(out().kind, 'rod');
advance(3_000, check);
assert.ok(!shapes('ball').length && cats.get('s2').sport);
stage.heard.pointerdown(press(300, floor - 300));
advance(12_000, check);
// With less movement it lies by the cat, which plays with it where it is, and it is carried but not thrown.
heard.calm({ payload: true });
advance(1_000, check);
const [quietly, stood] = [cats.get('s2'), cats.get('s2').where(now)];
offer(quietly, now, 'ball');
const put_ = out().bx;
advance(5_000, () => { check(); assert.ok(out().bx === put_ && !quietly.sport); });
assert.ok(Math.abs(put_ - stood) < 60 && quietly.busy === 'play' && quietly.where(now) === stood);
stage.heard.pointerdown(press(...reachBall()));
stage.heard.pointermove(hand(put_ + 200, 90));
stage.heard.pointerup({});
assert.deepEqual([out().bx, out().bh], [put_ + 200, 15], 'put down, it stays there');
advance(27_000, check);
assert.ok(!out() && quietly.busy !== 'play', 'and is gone after a while');
offer(quietly, now, 'laser');
heard.point({ payload: { x: stood + 30, y: floor - 20 } });
assert.deepEqual([out().bx, out().bh], [stood + 30, 12]);
stage.heard.pointerdown(press(300, floor - 300));
heard.point({ payload: null });
heard.calm({ payload: false });
send();
advance(20_000, check);
send('work', 'wait');
advance(15_000, check);
}

// What slides and turns on the ground was drawn on the ground: from a film the cat may come out well over it.
for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) {
  const { low, phases: { slide, turn } } = films[`${coat}-skid-flow`];
  assert.ok([...slide, ...turn].every((f) => low[f] <= 4), `${coat} skids in the air: ${low}`);
}

// Where a cat lies on its back with a paw or its tail lower than that, its picture is let down and its shade comes up to it.
for (const [name, m] of Object.entries(films)) if (m.lies) {
  assert.equal(m.lies.length, m.n, `${name}: how it lies is known of every frame`);
  const [cat, shown] = [Object.create(cats.values().next().value), { ...m }];
  const set = () => ({ translate: '', width: '', left: '', transform: '' });
  Object.assign(cat, { pic: { style: set(), classList: { toggle() {} }, film: { style: set() } }, shade: { style: set() }, move: name, across: m.cols, frame: -1, off: 0, lies: null, down: 0, step: null, on: null });
  MOVES[name] = shown;
  let was = null;
  for (const frame of [...m.order, ...m.order]) {
    cat.show(name, frame);
    const [down, up] = [cat.pic, cat.shade].map((el) => Number(el.style.translate.split(' ')[1]?.replace('px', '') || 0));
    assert.ok(down >= 0 && down <= 7 && up <= 0 && m.lies[frame] - down + up <= 0.11, `${name} ${frame}: ${down} down and its shade ${up} up, for a back ${m.lies[frame]} over the ground`);
    if (was != null) assert.ok(Math.abs(down - was) <= 1.11, `${name} ${frame} jumps from ${was} to ${down}`);
    was = down;
  }
  delete MOVES[name];
}
for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) for (const way of ['roll', 'daze']) assert.ok(films[`${coat}-${way}-flow`].lies, `${coat}-${way}: how it lies is known`);

{ // On every screen and in every size of the cats nothing of the frames around shows beside one: in every size of film there is.
  const sizes = new Map(Object.entries(films).map(([name, m]) => [[m.w, m.h, m.px, Math.ceil(m.n / m.cols)].join(), name]));
  const cat = Object.assign(Object.create(cats.values().next().value), { pic: element(), shade: element(), step: null, on: null });
  for (const on of [...UNTOLD, ...TOLD.toReversed()]) {
    goesTo(on);
    windowHeard.resize();
    for (const name of sizes.values()) {
      const m = (MOVES[name] = films[name]);
      vm.runInContext('dress', context)(cat.pic, name);
      Object.assign(cat, { move: name, across: m.cols, frame: -1, off: 0, lies: null, down: 0 });
      for (const frame of new Set([0, 1, m.cols - 1, m.cols, m.n - 1])) {
        cat.show(name, frame);
        behind(cat.pic, m, frame);
      }
      delete MOVES[name];
    }
  }
}

{ // Catnip: powder falls from the pointer, the cats near it come running, and every one goes through it in its own way.
  // When it is gone one of them races about, the others lie dazed, and then they go back to what they do.
  const TREATS = vm.runInContext('Object.values(GROUPS).flat()', context);
  const nip = () => vm.runInContext('nip', context);
  const powder = () => stage.children.filter((el) => el.classList.contains('nip') && !el.classList.contains('gone'));
  const leaves = () => stage.children.filter((el) => el.classList.contains('leaf') && !el.classList.contains('hops'));
  const high = () => [...cats.values()].filter((c) => c.busy === 'nip');
  const PARTS = { sniff: /-groom/, rub: /-pet/, roll: /-(flop|pet)/, daze: /-loaf/ };
  assert.equal(TREATS[5], 'nip');
  const give = (cat, x) => {
    const at = [cat.where(now), floor - 30];
    stage.heard.pointerdown({ ...press(...at), button: 2 });
    const menu = vm.runInContext('menu', context);
    assert.ok(menu, 'the menu is up');
    heard.point({ payload: { x, y: menu.top + menu.h - 4 } });
    stage.heard.pointerdown(press(...rowAt(5)));
    stage.heard.pointerup({});
  };
  for (const round of [0, 1, 2]) {
    window.innerWidth = 2400;
    vm.runInContext('reseat()', context);
    heard.seats();
    heard.cats({ payload: ['work', 'wait', 'rest', 'work', 'rest'].map((state, i) => session(state, i)) });
    advance(25_000, check);
    const asked = [...cats.values()][round];
    const grabs = calls.grab.length;
    give(asked, asked.home - 40);
    const { x } = nip();
    assert.ok(Math.abs(x - (asked.home - 40)) < 1, 'it lies under the pointer');
    assert.ok(powder().length >= 1 && leaves().length >= 9, 'leaves fall');
    assert.ok(high().length >= 3 && high().includes(asked), `${high().length} cats smell it`);
    heard.point({ payload: { x: 300, y: 40 } });
    advance(50, check);
    assert.equal(calls.grab.at(-1).on, false, 'clicks beside it go through');
    const who = high();
    const came = new Map();
    const shown = new Map(who.map((c) => [c, []]));
    const dazed = new Set();
    let least = Infinity;
    for (let t = 0; t < 19_500; t += 100) {
      advance(100, check);
      for (const cat of who) {
        assert.equal(cat.busy, 'nip', `${cat.coat} is at it`);
        if (cat.step?.to != null && !came.has(cat)) came.set(cat, t);
        const list = shown.get(cat);
        const part = cat.move.replace(/^[a-z]+-/, '').replace(/-(fine|flow).*/, '');
        if (list.at(-1) !== part) list.push(part);
        if (t > 9_000) for (const other of who) if (other !== cat) least = Math.min(least, Math.abs(cat.where(now) - other.where(now)));
      }
      if (t === 12_000) { // the window changes its size: nobody is taken off to its seat
        const at = who.map((c) => c.where(now));
        vm.runInContext('reseat()', context);
        assert.deepEqual(who.map((c) => c.where(now)), at);
      }
      if (t === 6_000) { // its session changes meanwhile: the tag at once, the cat later
        heard.cats({ payload: ['wait', 'wait', 'rest', 'work', 'rest'].map((state, i) => session(state, i)) });
        assert.ok(cats.get('s0').tag.classList.contains('wait') && cats.get('s0').busy !== null, 'its tag says so at once');
      }
    }
    assert.ok(new Set(came.values()).size > 1, 'they do not all come in the same moment');
    assert.ok(least > 60, `nobody sits on anybody: ${least}`);
    assert.equal(leaves().length, 0, 'the leaves have landed');
    for (const cat of who) {
      const list = shown.get(cat);
      assert.ok(list.some((each) => PARTS.roll.test(`-${each}`)) && list.some((each) => PARTS.sniff.test(`-${each}`)), `${cat.coat}: ${list}`);
    }
    // The powder goes, and they are dazed.
    advance(1_500, check);
    assert.ok(!nip() && !powder().length, 'after twenty seconds it is gone');
    const until = new Map();
    for (let t = 0; t < 25_000; t += 100) {
      advance(100, check);
      for (const cat of who) {
        if (cat.busy === 'nip' && PARTS.daze.test(cat.move)) dazed.add(cat);
        if (cat.busy !== 'nip' && !until.has(cat)) until.set(cat, t);
      }
    }
    assert.equal(dazed.size, who.length - 1, 'every one of them but the one that races');
    assert.ok(new Set(until.values()).size > 1, 'and they do not all go in the same moment');
    for (const each of cats.values()) assert.ok(!each.busy && (each.coat === 'calico' || each.coat === 'cheese' || each.where(now) === each.home), `${each.coat} is back`);
    assert.ok(!stage.children.some((el) => /nip|leaf/.test(el.className)), 'nothing is left of it');
    assert.ok(calls.grab.length > grabs);
  }
  // The pictures are not equally wide: the tuxedo's tail lies out behind it. They sit so far apart that no picture is
  // more than a little over the next one, in the middle of the strip and at its ends. Who finds no room stays away.
  {
    const seen = new Set();
    let few = Infinity;
    const TAKES = vm.runInContext('TAKES', context);
    const mine = Object.keys(films).filter((name) => /^(tabby|calico|cheese|tuxedo)-(sniff|rub|roll|daze|tumble)-flow$/.test(name));
    assert.ok(mine.length >= 16);
    for (const name of mine) [MOVES[name], TAKES[name.replace('-flow', '')]] = [films[name], [name]];
    for (const wide of [2400, 1100]) for (const where of [0.5, 0.03, 0.97]) for (const first of [0, 1, 2, 3]) {
      heard.cats({ payload: [] });
      advance(12_000);
      window.innerWidth = wide;
      vm.runInContext('reseat()', context);
      heard.seats();
      heard.cats({ payload: ['rest', 'rest', 'rest', 'rest', 'rest', 'rest'].map((state, i) => session(state, i)) });
      advance(25_000);
      const asked = [...cats.values()].find((c) => c.slot === first && c.state);
      give(asked, wide * where);
      const who = high();
      assert.ok(who.includes(asked), 'the one that was asked always has room');
      few = Math.min(few, who.length);
      for (let t = 0; t < 24_000; t += 100) {
        advance(100);
        const down = who.filter((c) => c.busy === 'nip' && !/chase|skid|zoom|leap|fall/.test(c.move) && t > 8_000); // all but one that runs
        for (const one of down) for (const two of down) {
          if (one === two || one.coat > two.coat) continue;
          const sum = (MOVES[one.move].w + MOVES[two.move].w) / 2;
          const over = sum - Math.abs(one.where(now) - two.where(now));
          assert.ok(over <= Math.max(30, 0.12 * sum), `${one.coat} ${one.move} and ${two.coat} ${two.move}: ${Math.round(over)} points over each other, ${wide} wide, at ${where}`);
          if (one.coat === 'tuxedo' || two.coat === 'tuxedo') seen.add(`${one.move} ${two.move}`);
        }
      }
      assert.ok(who.every((c) => c.where(now) >= 0 && c.where(now) <= wide), 'all on the strip');
      advance(30_000);
    }
    assert.ok(['roll', 'daze'].every((part) => [...seen].some((pair) => pair.includes(`tuxedo-${part}`))) && few >= 3, `${few} came, ${[...seen]}`);
    for (const name of mine) {
      delete TAKES[name.replace('-flow', '')];
      unread_(name);
      delete MOVES[name];
    }
    window.innerWidth = 2400;
    vm.runInContext('reseat()', context);
    heard.cats({ payload: ['wait', 'wait', 'rest', 'work', 'rest'].map((state, i) => session(state, i)) });
    advance(25_000);
  }

  // In what was filmed: how soon they come, how long they roll, and in what order. Once as it is until there is a film of a
  // cat going right over, and once with one.
  for (const over of [false, true]) for (const round of [0, 1, 2, 3]) {
    const TAKES = vm.runInContext('TAKES', context);
    const [heady, DRIFTS] = ['heady', 'DRIFTS'].map((name) => vm.runInContext(name, context));
    const mine = Object.keys(films).filter((name) => /^(tabby|calico|cheese|tuxedo)-(sniff|rub|roll|daze|chase|skid)-flow$/.test(name));
    for (const name of mine) [MOVES[name], TAKES[name.replace('-flow', '')]] = [films[name], [name]];
    if (over) for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) { // as it will be handed over: two seconds, on its back in the twentieth frame
      const name = `${coat}-tumble-flow`;
      const all = Array.from({ length: 48 }, (_, i) => i);
      MOVES[name] = films[name] || { w: 190, h: 80, n: 48, cols: 12, px: 1.5, per: 0.041667, tall: all.map(() => 60), order: all, holds: all.map(() => 1), phases: { down: all.slice(0, 20), back: [20], up: all.slice(21) } };
      TAKES[`${coat}-tumble`] = [name];
      mine.push(name);
    }
    heard.cats({ payload: [] });
    advance(12_000);
    window.innerWidth = 2400;
    vm.runInContext('reseat()', context);
    heard.seats();
    heard.cats({ payload: ['work', 'wait', 'rest', 'work', 'rest'].map((state, i) => session(state, i)) });
    advance(25_000, check);
    const asked = [...cats.values()][round];
    give(asked, asked.home - 40);
    const powder_ = nip();
    const who = high();
    const start = now;
    const seen = new Map(who.map((c) => [c, { x: c.where(now), order: [], rolls: 0, sniffs: 0, went: null, rolled: null, spots: new Set() }]));
    let hopped = 0;
    for (const cat of who) assert.ok(cat.step.move === vm.runInContext('acts', context)(cat.coat, 'look').move && cat.flip === powder_.x < cat.x, `${cat.coat} pricks up its ears and looks there at once`);
    for (let t = 20; t <= 20_000; t += 20) {
      advance(20, check);
      hopped = Math.max(hopped, stage.children.filter((el) => el.classList.contains('hops')).length);
      for (const [cat, was] of seen) {
        const part = /-(sniff|rub|roll|tumble|chase)-flow/.exec(cat.move)?.[1];
        const { step } = cat;
        const phase = part === 'tumble' ? (cat.frame < MOVES[cat.move].phases.back[0] ? 'down' : 'up') : part; // each coat is on its back in a frame of its own
        if (part && was.order.at(-1) !== phase) was.order.push(phase);
        if (was.went == null && (step.to != null || step.arc || part === 'sniff')) was.went = t;
        if (part === 'sniff') was.sniffs += 20;
        if (part === 'roll' || part === 'tumble') {
          was.rolls += 20;
          was.rolled ??= t;
          was.spots.add(Math.round(cat.where(now)));
          assert.equal(cat.flip, step.flip, `${cat.coat} is not turned about by going aside`);
        }
      }
    }
    assert.ok(hopped >= 8 && hopped <= 90, `leaves hop up where they come down: ${hopped}`);
    for (const [cat, was] of seen) {
      const { aloof = 0, spins } = heady(cat);
      const drift = DRIFTS[cat.coat];
      const far = Math.abs(was.x - powder_.x);
      assert.ok(was.went >= aloof * 1000 && was.went <= aloof * 1000 + 400, `${cat.coat} goes after ${was.went} ms`);
      assert.ok(was.sniffs > 0 && was.sniffs <= 1000, `${cat.coat} sniffs for ${was.sniffs} ms`);
      if (process.env.NIP) console.log(over, round, cat.coat, `off ${Math.round(far)}`, `went ${was.went}`, `rolled ${was.rolled}`, `share ${(was.rolls / 20_000).toFixed(2)}`, was.order.join(' '));
      if (far < 1000) assert.ok(was.rolls > 14_000, `${cat.coat} rolls about for ${was.rolls} ms of the twenty seconds, from ${Math.round(far)} off`);
      assert.ok(Math.max(...was.spots) - Math.min(...was.spots) >= 1.9 * drift, `${cat.coat} gets from one side to the other: ${[...was.spots]}`);
      const order = was.order.join(' ');
      if (over) assert.ok(spins === 2 ? /^(chase )?sniff down up down up down roll up down/.test(order) && !/rub/.test(order) : /^(chase )?sniff (down up )?down roll up rub (down up )?down roll up rub/.test(order), `${cat.coat}: ${order}`);
    }
    assert.ok(Math.min(...[...seen.values()].map((was) => was.rolled)) <= 2_500, 'the quickest rolls within two and a half seconds');
    // Then one of them races off and back, and the others lie dazed.
    const far = new Map(who.map((c) => [c, 0]));
    const dazed = new Set();
    const at = new Map(who.map((c) => [c, c.where(now)]));
    for (let t = 0; t < 14_000; t += 50) {
      advance(50, check);
      for (const cat of who) {
        if (cat.busy !== 'nip') continue;
        if (/-daze-flow/.test(cat.move)) dazed.add(cat);
        far.set(cat, Math.max(far.get(cat), Math.abs(cat.where(now) - at.get(cat))));
      }
    }
    const raced = who.filter((c) => far.get(c) > 300);
    assert.ok(raced.length === 1 && !dazed.has(raced[0]) && dazed.size === who.length - 1, `${raced.length} raced and ${dazed.size} of ${who.length} lay dazed`);
    advance(20_000, check);
    assert.ok([...cats.values()].every((c) => !c.busy) && !stage.children.some((el) => /nip|leaf/.test(el.className)));
    if (over && round === 3) console.log(`catnip: after ${Math.min(...[...seen.values()].map((was) => was.rolled))} ms the first rolls, for ${[...seen.values()].map((was) => Math.round(was.rolls / 200)).join(', ')} % of the time`);
    heard.cats({ payload: [] });
    advance(12_000);
    for (const name of mine) {
      delete TAKES[name.replace('-flow', '')];
      unread_(name);
      delete MOVES[name];
    }
    heard.cats({ payload: ['wait', 'wait', 'rest', 'work', 'rest'].map((state, i) => session(state, i)) });
    advance(25_000);
  }

  // A press on the powder, or on a cat that is at it, ends it at once. It does not take the cat up nor open its session.
  for (const on of ['powder', 'cat']) {
    const asked = [...cats.values()][2];
    const went = calls.go.length;
    give(asked, asked.home - 200);
    const who = high();
    advance(on === 'cat' ? 9_000 : 500, check);
    const at = on === 'cat' ? [asked.where(now), floor - 12] : [nip().x, floor - 4];
    heard.point({ payload: { x: at[0], y: at[1] } });
    assert.equal(calls.grab.at(-1).on, true, 'here the strip takes clicks');
    stage.heard.pointerdown(press(...at));
    stage.heard.pointerup({});
    assert.ok(!nip() && !powder().length && !vm.runInContext('carried || pressed', context) && calls.go.length === went, `a press on the ${on}`);
    heard.point({ payload: null });
    advance(800, check);
    assert.ok(who.every((c) => c.busy !== 'nip'), 'they leave off');
    advance(15_000, check);
    assert.ok([...cats.values()].every((c) => !c.busy));
  }
  // One that is too far off does not smell it, and one that lies on the tower jumps down for it.
  window.innerWidth = 4000;
  vm.runInContext('reseat()', context);
  heard.seats();
  heard.thing({ payload: 'tower' });
  heard.cats({ payload: ['wait', 'wait', 'rest', 'rest', 'wait', 'wait'].map((state, i) => session(state, i)) });
  advance(40_000, check);
  const lain = [...cats.values()].filter((c) => c.on);
  assert.equal(lain.length, 3, 'as many as there are places');
  const beside = lain[0].x + 300;
  give([...cats.values()].find((c) => !c.on), beside);
  const smelt = high();
  assert.ok(lain.every((c) => smelt.includes(c)));
  for (const cat of cats.values()) if (!smelt.includes(cat)) assert.ok(Math.abs(cat.where(now) - beside) > 1000 || smelt.length === 6, `${cat.coat} is ${Math.abs(cat.where(now) - beside)} off`);
  assert.ok(smelt.length < cats.size, 'not everybody');
  const leapt = new Set();
  advance(12_000, () => { check(); for (const cat of lain) if (cat.arc) leapt.add(cat); });
  assert.ok(leapt.size === 3 && lain.every((c) => c.up === 0 && !c.on && Math.abs(c.where(now) - beside) < 800), 'down from the tower');
  stage.heard.pointerdown(press(nip().x, floor - 4));
  stage.heard.pointerup({});
  heard.point({ payload: null });
  advance(30_000, check);
  assert.equal([...cats.values()].filter((c) => c.on).length, 3, 'and up again');
  // On a wide screen all of them may be far off: three come all the same, the nearest.
  const alone = [...cats.values()].find((c) => !c.on);
  give(alone, 200);
  const far = [...cats.values()].filter((c) => c !== alone).sort((a, b) => a.where(now) - b.where(now));
  assert.ok(far[2].where(now) > 1300, `${far.map((c) => Math.round(c.where(now)))}`);
  assert.deepEqual(new Set(high()), new Set([alone, ...far.slice(0, 3)]));
  advance(10_000, check);
  assert.ok(high().length === 4 && high().every((c) => Math.abs(c.where(now) - 200) < 700), 'they have run all the way');
  stage.heard.pointerdown(press(nip().x, floor - 4));
  stage.heard.pointerup({});
  heard.point({ payload: null });
  advance(30_000, check);
  // One that is running back from another game turns round.
  vm.runInContext('bait', context)(alone, now, 'laser');
  heard.point({ payload: { x: alone.x - 500, y: floor - 20 } });
  advance(3_000, check);
  const gang = [...pack];
  stage.heard.pointerdown(press(300, floor - 300));
  const back_ = () => gang.filter((c) => c !== alone && c.busy === 'home' && !c.sport?.air && !c.arc); // nobody is called out of the air
  for (let t = 0; t < 6_000 && (t < 200 || !back_().length); t += 50) advance(50, check); // they do not all go in the same moment
  const running = back_();
  assert.ok(gang.length > 1 && running.length, `${gang.length} were after the dot`);
  vm.runInContext('strew', context)([...cats.values()].find((c) => !c.busy) || alone, now);
  assert.ok(running.some((c) => c.busy === 'nip' && !c.sport) && running.every((c) => c.busy === 'nip' || high().length >= 4), 'back they come');
  advance(45_000, check);
  assert.ok([...cats.values()].every((c) => !c.busy));
  heard.thing({ payload: 'tower' });
  advance(20_000, check);
  heard.cats({ payload: ['work', 'wait', 'rest', 'work', 'rest'].map((state, i) => session(state, i)) });
  advance(40_000, check);
  window.innerWidth = 2400;
  vm.runInContext('reseat()', context);
  heard.seats();
  advance(20_000, check);
  // The tuxedo leaves its laptop behind for a game, and is called to the powder on its way back to it.
  const tux = [...cats.values()].find((c) => c.coat === 'tuxedo');
  heard.cats({ payload: [...cats.values()].map((c) => session('work', Number(c.id.slice(1)))) });
  advance(20_000, check);
  for (let t = 0; t < 300_000 && !(tux.sitsAt() && !tux.busy); t += 500) advance(500, check); // it does other work too
  assert.ok(tux.sitsAt(), 'it sits at its laptop at some time');
  vm.runInContext('bait', context)(tux, now, 'rod');
  heard.point({ payload: { x: tux.home - 500, y: floor - 60 } });
  advance(3_000, check);
  assert.ok(tux.prop && tux.sport, 'it is after the feather, and the laptop stands where it was');
  stage.heard.pointerdown(press(300, floor - 300));
  advance(40, check);
  for (let t = 0; t < 3_000 && tux.sport?.air; t += 40) advance(40, check);
  assert.equal(tux.busy, 'home');
  vm.runInContext('strew', context)([...cats.values()].find((c) => c !== tux && !c.busy) || [...cats.values()].find((c) => c !== tux), now);
  assert.ok(tux.busy === 'nip' && tux.prop);
  heard.point({ payload: null });
  advance(45_000, check);
  assert.deepEqual([tux.busy, tux.where(now)], [null, tux.home], 'back at its laptop');
  // Out while it lies there: the feather, the end of a session, the strip hidden, less movement.
  const asked = [...cats.values()][2];
  give(asked, asked.home - 100);
  advance(3_000, check);
  vm.runInContext('bait', context)(asked, now, 'rod');
  assert.ok(!nip() && !powder().length && asked.sport, 'only one thing at a time');
  advance(3_000, check);
  stage.heard.pointerdown(press(300, floor - 300));
  heard.point({ payload: null });
  advance(15_000, check);
  give(asked, asked.home - 100);
  advance(3_000, check);
  heard.cats({ payload: ['work', 'wait', 'rest', 'work', 'rest'].map((state, i) => session(state, i)).filter((each) => each.id !== asked.id) });
  advance(40_000, check);
  assert.ok(!cats.has(asked.id), 'its session ended: it goes');
  heard.cats({ payload: ['work', 'wait', 'rest', 'work'].map((state, i) => session(state, i)) });
  advance(15_000, check);
  const one = [...cats.values()][1];
  give(one, one.home + 60);
  advance(4_000, check);
  heard.curtain({ payload: false });
  assert.ok(!nip());
  heard.curtain({ payload: true });
  advance(15_000, check);
  assert.ok([...cats.values()].every((c) => !c.busy));
  heard.calm({ payload: true });
  advance(2_000, check);
  const places = new Map([...cats.values()].map((c) => [c, c.where(now)]));
  give(one, one.home + 300);
  assert.ok(!leaves().length && powder().length === 1 && Math.abs(nip().x - one.where(now)) <= 90, 'with less movement it is put down before the one that was asked');
  advance(18_000, () => { check(); assert.deepEqual(high(), [one]); for (const [cat, was] of places) if (cat.sitsAt || cat === one) assert.ok(cat !== one || Math.abs(cat.where(now) - was) < 30, 'which stays where it is'); });
  advance(12_000, check);
  assert.ok(!one.busy && !nip());
  give(one, one.home);
  heard.calm({ payload: false });
  assert.ok(!nip());
  send();
  advance(40_000, check);
  window.innerWidth = 1600;
  vm.runInContext('reseat()', context);
  heard.seats();
  send('work', 'wait');
  advance(15_000, check);
}

{ // Water. One cat in three is fond of it, by its nature and its session. Those come running, jump at the jet and splash about; the
  // others back away, and one that is hit runs off, shakes itself and is left alone unless it is sprayed again.
  const [likes, KEEP, SPOOKS] = ['likesWater', 'ALOOF[0]', 'SPOOKS'].map((name) => vm.runInContext(name, context));
  const bottle = () => vm.runInContext("rod && rod.kind === 'spray' ? rod : null", context);
  const wetness = () => stage.children.filter((el) => /^(spray|wet|pool)\b/.test(el.className));
  const ids = Array.from({ length: 6000 }, (_, i) => ({ id: `${(i * 7919).toString(16)}-${i}` }));
  const kinds = vm.runInContext('Object.keys(NATURES)', context);
  const shares = kinds.map((nature) => ids.filter(({ id }) => likes({ id, nature })).length / ids.length);
  const share = shares.reduce((a, b) => a + b) / kinds.length;
  assert.ok(share > 0.31 && share < 0.36, `about one in three: ${share}`);
  assert.deepEqual([shares[kinds.indexOf('rascal')], shares[kinds.indexOf('neatnik')]], [1, 0], 'of some all, and of some none');
  assert.deepEqual(ids.slice(0, 50).map((one) => likes({ ...one, nature: 'lovebug' })), ids.slice(0, 50).map(({ id }) => likes({ id, coat: 'tabby', nature: 'lovebug' })), 'and always the same ones, whatever their coat');
  vm.runInContext("natured_ = natured; natured = () => 'lovebug'", context); // every other one of these is
  const pickIds = (fond, n) => Array.from({ length: 400 }, (_, i) => `water-${i}`).filter((id) => likes({ id, nature: 'lovebug' }) === fond).slice(0, n);
  const [fans, foes] = [pickIds(true, 6), pickIds(false, 6)];
  const troupe = (list, state = () => 'rest') => heard.cats({ payload: list.map((id, i) => session(state(i), i, { id })) });
  const wide = (points) => { window.innerWidth = points; vm.runInContext('reseat()', context); heard.seats(); };
  const choose_ = (cat, x, up = 90) => {
    const at = [cat.where(now), floor - 8 - cat.up - 22];
    stage.heard.pointerdown(right(...at));
    stage.heard.pointerup({});
    assert.equal(menus().length, 1, `${cat.coat} is asked`);
    const spot = rowAt(rows(menus()[0]).findIndex((kid) => kid.ariaLabel === '물뿌리개'));
    heard.point({ payload: { x: spot[0], y: spot[1] } });
    stage.heard.pointerdown(press(...spot));
    stage.heard.pointerup({});
    if (x != null) lure(x, up);
  };
  const hose = (x, up) => stage.heard.pointerdown(press(x, floor - 8 - up));
  const shutOff = () => stage.heard.pointerup({ type: 'pointerup' });
  const seeing = (each) => () => {
    check();
    const r = bottle();
    if (r) assert.ok(r.drops.length <= 28 && r.plays.length <= 7 && r.pools.length <= 7 && r.drops.every((d) => d.h > 0 && d.x >= 0 && d.x <= window.innerWidth), 'the drops are over the ground');
    for (const cat of cats.values()) {
      if (cat.sport && !cat.sport.home) assert.ok(likes(cat), `${cat.coat} is not fond of water and does not go after it`);
      if (cat.busy === 'water') assert.ok(!cat.el.classList.contains('playing') && !likes(cat), 'the tag of one that keeps away stays as it is');
    }
    each?.();
  };
  const back = (why) => {
    assert.ok(!bottle(), `${why}: the bottle is gone`);
    assert.deepEqual({ ...calls.toy.at(-1) }, { on: false });
    assert.ok(!stage.classList.contains('sprays'));
    heard.point({ payload: null });
    advance(20_000, check);
    assert.equal(wetness().length, 0, `${why}: nothing is left of it`);
    for (const cat of cats.values()) assert.ok(!cat.busy && !cat.sport && (cat.on || cat.coat === 'calico' || cat.coat === 'cheese' || seatOf(cat)), `${why}: ${cat.coat} is back, ${cat.busy} at ${cat.where(now) - cat.home}`);
  };
  heard.cats({ payload: [] });
  advance(15_000, check);
  wide(2400);

  // Fond of it: they come from wherever they see it, and are after the jet.
  troupe(fans.slice(0, 4), (i) => ['rest', 'work', 'wait', 'rest'][i]);
  advance(25_000, check);
  const first = cats.get(fans[0]);
  const backs = calls.back.length;
  choose_(first, first.home - 200, 110);
  assert.deepEqual([{ ...calls.toy.at(-1) }, calls.back.length], [{ on: true }, backs], 'the pointer is followed everywhere, and the strip keeps the keyboard');
  assert.equal(grabbed(), 'takes clicks empty-handed');
  assert.ok(stage.classList.contains('sprays') && wetness().length === 1, 'the pointer is a bottle');
  const { x: sprayX } = { x: first.home - 200 };
  advance(4_000, seeing());
  const came = [...cats.values()].filter((c) => c.sport);
  assert.ok(came.length >= 3, `they come: ${came.length}`);
  assert.ok(came.filter((c) => !c.sport.home).every((c) => Math.abs(c.where(now) - sprayX) < 330), `and are near it: ${came.map((c) => Math.round(c.where(now) - sprayX))}`);
  assert.equal(bottle().did.drops, 0, 'nobody has sprayed yet');
  hose(sprayX, 110);
  let [up_, dropped] = [0, 0];
  const at_ = new Set();
  for (let t = 0; t < 16_000 || (t < 60_000 && bottle().did.splash < 3); t += 40) { // how often they come down in it is chance
    if (t % 4_000 === 0) stage.heard.pointermove({ ...hand(sprayX + (t % 8_000 ? 240 : 0), 110), buttons: 1 });
    advance(40, seeing(() => {
      dropped = Math.max(dropped, bottle().drops.length);
      for (const cat of pack) { at_.add(cat.sport.mode); if (cat.sport.air) up_ = Math.max(up_, cat.sport.air.ch - cat.sport.air.floor); }
    }));
  }
  const poured = { ...bottle().did };
  assert.ok(dropped > 5 && poured.drops > 200, `drops: ${dropped} at a time, ${poured.drops}`);
  assert.ok(poured.jump + poured.pounce > 6 && up_ > 80, `they jump at it: ${JSON.stringify(poured)}, ${Math.round(up_)} up`);
  assert.ok(poured.splash > 2 && poured.bask > 0 && at_.has('grab'), `splash about and enjoy it: ${JSON.stringify(poured)}`);
  { // All of the water is drawn. Every pull of the trigger is one puff, which starts at the nozzle, and the nozzle is where the pointer is.
    const PROPS_ = vm.runInContext('PROPS', context);
    const nth = (el, name) => Math.round(-parseFloat(el.style.backgroundPositionX) / PROPS_[name].w);
    const [trigger, puffs, frames, kinds] = [new Set(), new Set(), new Set(), new Set()];
    for (const x of [sprayX, sprayX - 300]) stage.heard.pointermove({ ...hand(x, 110), buttons: 1 }); // it points away from the edge of the strip
    advance(500, seeing());
    const [before, since_] = [bottle().did.pulls, now];
    for (let t = 0; t < 6_000; t += 20) {
      advance(20, seeing());
      const r = bottle();
      trigger.add(nth(r.toy, 'prop-spray'));
      for (const play of r.plays) {
        kinds.add(play.name);
        const i = nth(play.el, play.name);
        assert.ok(i >= 0 && i < PROPS_[play.name].n, `${play.name}: ${i}`);
        if (play.name !== 'prop-water-puff') continue;
        if (play.t > since_) puffs.add(play); // one or two are still in the air from before
        frames.add(i);
        if (i < PROPS_[play.name].holds) assert.deepEqual([play.x, play.h, play.way], [r.nx, r.nh, r.way], 'it comes out of the nozzle');
      }
      for (const { el, size, full } of r.pools) assert.ok(el.style.backgroundImage === `url(sprites/prop-pool-${size}.webp)` && size === (full < 0.35 ? 's' : full < 0.75 ? 'm' : 'l'));
    }
    const pulls = bottle().did.pulls - before;
    assert.ok(pulls >= 12 && Math.abs(puffs.size - pulls) <= 1, `a puff for every pull: ${puffs.size} for ${pulls}`);
    assert.deepEqual([...trigger].sort(), [0, 1, 2, 3, 4, 5], 'the trigger is pulled and let go');
    assert.equal(frames.size, PROPS_['prop-water-puff'].n, 'all of the puff is seen');
    assert.ok(kinds.has('prop-water-burst') || kinds.has('prop-water-crown'), 'and it splashes where it lands');
    const [nx, ny] = PROPS_['prop-spray'].nozzle;
    assert.equal(bottle().toy.style.margin, `${-ny}px 0 0 ${-nx}px`);
    const spaced = bottle().pools.map((pool) => pool.x).sort((a, b) => a - b);
    assert.ok(spaced.every((x, i) => !i || x - spaced[i - 1] >= 92), `no puddle on another: ${spaced}`);
    const { el: drying } = vm.runInContext('(() => { puddle(rod, 200, performance.now()); const pool = rod.pools.pop(); shrinks(pool); return pool; })()', context);
    const stages = new Set();
    for (let t = 0; t < 2_000 && stage.children.includes(drying); t += 20) {
      stages.add(nth(drying, 'prop-pool-dry'));
      advance(20, seeing());
    }
    assert.ok(stages.size === PROPS_['prop-pool-dry'].n && !stage.children.includes(drying), `it dries up piece by piece and is gone: ${stages.size}`);
  }
  for (let t = 0; t < 60_000 && !bottle().pools.length; t += 500) { stage.heard.pointermove({ ...hand(sprayX + (t % 4_000 ? 240 : -200), 110), buttons: 1 }); advance(500, seeing()); } // they may have caught all of it so far
  assert.ok(bottle().pools.length > 0, 'the ground is wet');
  lure(sprayX - 300, 110);
  advance(3_000, seeing());
  const damp_ = () => bottle().pools.some((pool) => pool.full > 0.25 && now - pool.fed < 1_000 && Math.abs(pool.x - bottle().nx) < 500);
  for (let t = 0; t < 60_000 && !damp_(); t += 100) advance(100, seeing()); // they may catch all of it for a while
  if (!damp_()) vm.runInContext('for (let i = 0; i < 12; i++) puddle(rod, rod.nx - 60, performance.now())', context); // or all of it for a minute
  assert.ok(damp_(), 'there is a puddle near them');
  shutOff();
  advance(1_200, seeing());
  const { drops: stopped, splash: splashed } = bottle().did;
  assert.equal(bottle().drops.filter((d) => d.jet).length, 0);
  advance(5_000, seeing());
  assert.equal(bottle().did.drops, stopped, 'let go it is off');
  assert.ok(bottle().did.splash > splashed, `and they go on in the puddles: ${JSON.stringify([bottle().pools.map((p) => [p.x | 0, p.full.toFixed(2)]), bottle().nx, bottle().bx, bottle().bh, bottle().free, [...pack].map(({ sport: b }) => [b.mode, b.x | 0, b.rest.toFixed(1), b.home])])}`);
  // Nobody touches it: they sit and watch, and nothing is worked out any more. Then it is put away by itself.
  advance(13_000, seeing());
  assert.ok(bottle() && !frame(), 'it lies still');
  advance(9_000, check);
  back('not used');

  { // One that is wet leaves prints on its way back, six at most, which are gone within four seconds; a dry one leaves none.
    const feet = () => stage.children.filter((el) => /\btread\b/.test(el.className));
    const goes = (cat, wet, from) => {
      Object.assign(context, { cat_: cat, wet_: wet, from_: from });
      vm.runInContext('cat_.soaked = wet_; cat_.x = from_; cat_.put(from_); cat_.step = null; cat_.script = rested(cat_); cat_.next(performance.now()); poke()', context);
      const [born, seen] = [new Map(), new Set()];
      let most = 0;
      for (let t = 0; t < 12_000; t += 20) {
        advance(20, check);
        for (const el of feet()) {
          if (!born.has(el)) born.set(el, now);
          assert.ok(now - born.get(el) < 4_000, 'it dries');
          assert.equal(Math.sign(Number(el.style.transform.match(/scale\((-?[\d.]+)/)[1])), Math.sign(cat.home - from), 'its toes point the way it goes');
          seen.add(el.style.backgroundPositionX);
        }
        most = Math.max(most, feet().length);
      }
      assert.equal(feet().length, 0);
      return [born.size, seen.size, most];
    };
    const one = [...cats.values()].find((c) => !c.busy && !c.on && !c.sport && !c.up && !['calico'].includes(c.coat));
    const off = one.home + (one.home > 1_200 ? -600 : 600);
    const [prints, pictures] = goes(one, now, off);
    assert.ok(prints === 6 && pictures === vm.runInContext("PROPS['prop-water-paw'].n", context), `prints: ${prints}, ${pictures} pictures of them`);
    assert.equal(goes(one, 0, off)[0], 0, 'a dry cat leaves none');
    assert.equal(goes(one, now - 30_000, off)[0], 0, 'nor one that has dried since');
    heard.calm({ payload: true });
    assert.equal(goes(one, now, off)[0], 0, 'and with less movement there are none');
    heard.calm({ payload: false });
    advance(4_000, check);
    // And in earnest: those that were after the water when the bottle is put away.
    const x = first.home > 1_200 ? 200 : 2_200;
    choose_(first, x, 60);
    advance(6_000, seeing());
    hose(x, 60);
    const soaked = () => [...pack].filter((c) => c.soaked && now - c.soaked < 5_000 && !c.sport.air && Math.abs(c.sport.x - c.home) > 400);
    for (let t = 0; t < 60_000 && !soaked().length; t += 100) advance(100, seeing());
    const wet = soaked().length;
    assert.ok(wet, 'somebody is hit');
    Object.assign(context, { now_: now });
    vm.runInContext("quit('escape', now_)", context);
    const born = new Set();
    const all = pack.size;
    for (let t = 0; t < 25_000; t += 20) { advance(20, check); for (const el of feet()) born.add(el); }
    assert.ok(born.size >= wet * 4 && born.size <= all * 6, `${wet} to ${all} wet cats go back, and leave ${born.size} prints`);
    assert.equal(feet().length, 0, 'which are gone');
  }

  // The others: the bottle comes near and they back off with their eyes on it; one that is far away minds nothing.
  heard.cats({ payload: [] });
  advance(15_000, check);
  troupe(foes.slice(0, 5), (i) => ['rest', 'wait', 'work', 'wait', 'rest'][i]);
  advance(25_000, check);
  const shy = [...cats.values()].filter((c) => c.home < 2000)[0];
  const near_ = shy.home + 120;
  choose_(shy, near_, 100);
  let crept = 0;
  advance(9_000, seeing(() => { if (shy.step?.backs) { crept++; assert.equal(shy.flip, bottle().nx < shy.where(now), 'it creeps backwards, its eyes on the bottle'); } }));
  assert.ok(crept > 5, 'it backs away');
  assert.equal(shy.busy, 'water');
  assert.ok(Math.abs(shy.where(now) - near_) >= Math.min(KEEP, shy.home - 116) - 60, `and keeps off: ${Math.round(shy.where(now) - near_)}`);
  assert.equal(pack.size, 0);
  assert.ok([...cats.values()].filter((c) => Math.abs(c.home - near_) > SPOOKS + 500).every((c) => !c.busy), 'one that is far off goes on with what it does');
  // Its session changes meanwhile: the tag at once.
  troupe(foes.slice(0, 5), () => 'wait');
  assert.ok(shy.tag.classList.contains('wait') && shy.busy === 'water', 'its tag says so at once');
  // Hit it jumps, runs, shakes itself and then washes. The bottle alone does not bother it again; the water does.
  const drench = () => {
    for (let t = 0; t < 12_000 && !bottle().met.get(shy)?.runs; t += 40) {
      const side = shy.where(now) > window.innerWidth / 2 ? 1 : -1;
      const x = shy.where(now) - side * 150;
      if (!bottle().on) { lure(x - side * 60, 60); lure(x, 60); hose(x, 60); } else stage.heard.pointermove({ ...hand(x, 60), buttons: 1 });
      advance(40, seeing());
    }
    assert.ok(bottle().met.get(shy)?.runs, 'it is hit');
    shutOff();
    return shy.where(now);
  };
  for (const round of [1, 2]) {
    const hitAt = drench();
    const seen_ = new Set();
    let [shook, high_] = [0, 0];
    advance(9_000, seeing(() => { seen_.add(shy.move.replace(/^[a-z]+-/, '').replace(/-(fine|flow).*/, '')); if (shy.arc) high_ = Math.max(high_, shy.arc.top - shy.arc.h0); if (shy.off) shook++; }));
    assert.ok(high_ > 60, `${round}: it jumps: ${high_}`);
    assert.ok([...seen_].some((each) => /chase/.test(each)) && shook > 3, `${round}: it runs and shakes itself: ${[...seen_]} ${shook}`);
    assert.ok(Math.abs(shy.where(now) - hitAt) > 200, `${round}: it is well away: ${Math.round(shy.where(now) - hitAt)}`);
    advance(6_000, seeing(() => seen_.add(shy.move.replace(/^[a-z]+-/, '').replace(/-(fine|flow).*/, ''))));
    assert.ok(seen_.has('groom') && seen_.has('loaf'), `${round}: it glares and washes: ${[...seen_]}`);
    if (shy.busy !== 'water') continue; // it has gone back already: its seat is far from here
    const stays = shy.where(now);
    lure(stays - 60, 120);
    advance(4_000, seeing());
    assert.ok(shy.where(now) === stays || !shy.busy, `${round}: the bottle alone does not bother it any more`);
  }
  stage.heard.pointerdown(right(8, 30));
  stage.heard.pointerup({});
  back('the right button beside them');

  // With the tower up they go up it, highest first, and come down again if they are hit there.
  wide(3000);
  heard.thing({ payload: 'tower' });
  troupe(foes.slice(0, 4), () => 'work');
  advance(60_000, check);
  const tower = vm.runInContext("things.get('tower')", context);
  const refuge = vm.runInContext('refuge', context);
  const grounded = () => [...cats.values()].find((c) => !c.on && !c.arc && !c.up && !c.place && !(c.step?.to != null) && refuge(c));
  for (let t = 0; t < 900_000 && !grounded(); t += 500) advance(500, check); // now and then somebody comes down from it
  const climber = grounded();
  assert.ok(climber, 'one is on the ground');
  const beside_ = () => climber.where(now) + (climber.where(now) > 1500 ? -140 : 140);
  choose_(climber, beside_() + (climber.where(now) > 1500 ? -60 : 60), 60);
  lure(beside_(), 60);
  hose(beside_(), 60);
  for (let t = 0; t < 4_000 && !bottle().met.get(climber)?.runs; t += 40) { stage.heard.pointermove({ ...hand(beside_(), 60), buttons: 1 }); advance(40, seeing()); }
  assert.ok(bottle().met.get(climber)?.runs, 'it is hit where it lies');
  shutOff();
  for (let t = 0; t < 12_000 && !(climber.on && !climber.arc); t += 100) advance(100, seeing());
  assert.ok(climber.on?.thing === tower || tower.places.every((place) => place.cat || place.lies), `up the tower, if nobody took the last place meanwhile: ${JSON.stringify([climber.move, climber.busy, climber.state, climber.x, climber.place?.up, tower.x, tower.places.map((p) => [p.up, p.sort, p.lies, p.cat?.id])])}`);
  if (climber.on) {
    assert.ok(!climber.on.lies, 'where it can sit');
    advance(5_000, seeing());
    const perch = climber.on;
    for (let t = 0; t < 6_000 && climber.on; t += 40) {
      const x = climber.where(now) + 60;
      if (!bottle().on) { lure(x + 60, climber.up + 60); lure(x, climber.up + 40); hose(x, climber.up + 40); } else stage.heard.pointermove({ ...hand(x, climber.up + 40), buttons: 1 });
      advance(40, seeing());
    }
    assert.ok(!climber.on && !perch.cat, 'sprayed up there too it comes down');
    shutOff();
    advance(8_000, seeing());
    assert.ok(climber.up === 0 && Math.abs(climber.where(now) - bottle().nx) > 300, 'and is off');
  } else {
    hose(beside_(), 200); // or the bottle would be put away by itself before the end of this
    advance(200, seeing());
    shutOff();
  }
  // With every place on it taken it runs along the ground.
  const taken_ = tower.places.map((place) => place.cat);
  for (const place of tower.places) place.cat ||= climber;
  assert.equal(refuge(climber), null);
  tower.places.forEach((place, i) => (place.cat = taken_[i]));
  // Up there when the tower is taken away: it comes down to the ground.
  const second_ = [...cats.values()].find((c) => c !== climber && !c.on && !c.up && !c.arc) || climber;
  vm.runInContext('(cat, now) => flinch(cat, rod, now)', context)(second_, now);
  for (let t = 0; t < 15_000 && !(second_.on && !second_.arc); t += 100) advance(100, seeing());
  heard.thing({ payload: 'tower' });
  advance(9_000, seeing());
  assert.equal(second_.up, 0, 'not in the air');
  vm.runInContext('window', context);
  windowHeard.keydown({ key: 'a' });
  assert.ok(bottle());
  windowHeard.keydown({ key: 'Escape' });
  back('Escape');

  // Both kinds together, a press chosen twice, and the ways it can end by itself.
  heard.cats({ payload: [] });
  advance(20_000, check);
  const both = [fans[0], foes[0], fans[1], foes[1], foes[2]];
  troupe(both, (i) => ['work', 'work', 'wait', 'rest', 'wait'][i]);
  advance(30_000, check);
  const mid = cats.get(foes[0]);
  const start = () => { choose_(mid, mid.where(now) - 160, 80); };
  for (const why of ['again', 'lost', 'hidden', 'gone', 'other']) {
    start();
    advance(1_500, seeing());
    hose(mid.where(now) - 150, 60);
    advance(5_000, seeing());
    shutOff();
    assert.ok(pack.size && [...cats.values()].some((c) => c.busy === 'water'), `${why}: some come and some keep away`);
    if (why === 'again') {
      const one = [...cats.values()].find((c) => !c.arc && !c.sport?.air && catAt(c.where(now), floor - 30, now) === c);
      choose_(one);
    } else if (why === 'lost') {
      heard.point({ payload: null });
      assert.equal(grabbed(), 'lets clicks through empty-handed');
      advance(2_000, seeing());
      lure(mid.home - 200, 100);
      advance(500, seeing());
      assert.ok(bottle() && grabbed() === 'takes clicks empty-handed', 'back in time');
      heard.point({ payload: null });
      advance(4_500, seeing());
    } else if (why === 'hidden') {
      heard.curtain({ payload: false });
      heard.curtain({ payload: true });
    } else if (why === 'gone') {
      troupe(both.filter((id) => id !== mid.id), () => 'wait');
      advance(20_000, check);
      assert.ok(!cats.has(mid.id), 'its session ended: it goes');
    } else {
      vm.runInContext('bait', context)([...cats.values()][0], now, 'laser');
      advance(3_000, check);
      stage.heard.pointerdown(press(300, floor - 300));
    }
    back(why);
    if (why === 'gone') {
      troupe(both, () => 'wait');
      advance(20_000, check);
      Object.setPrototypeOf(mid, cats.get(foes[0])); // the cat of that session is another one now
      for (const key of Object.keys(mid)) delete mid[key];
    }
  }

  // With less movement there is only the one that was asked. It stays where it is, wet or dry.
  heard.calm({ payload: true });
  advance(2_000, check);
  for (const id of [fans[0], foes[0]]) {
    const one = cats.get(id);
    const stood = one.where(now);
    choose_(one, stood - 140, 60);
    lure(stood - 180, 60);
    lure(stood - 140, 60);
    const seen_ = new Set();
    advance(1_500, () => { check(); seen_.add(one.move); });
    hose(stood - 140, 60);
    advance(4_000, () => { check(); seen_.add(one.move); });
    shutOff();
    assert.ok(bottle().did.hit > 0, 'it gets wet');
    assert.ok([...cats.values()].every((c) => (c === one ? c.busy === 'water' : !c.busy)) && Math.abs(one.where(now) - stood) <= 20, 'nobody goes anywhere'); // the tuxedo sits beside the middle of its picture
    assert.ok([...seen_].some((move) => (likes(one) ? /-pet/ : /-groom/).test(move)), `${[...seen_]}`);
    windowHeard.keydown({ key: 'Escape' });
    back('with less movement');
  }
  heard.calm({ payload: false });
  heard.cats({ payload: [] });
  advance(20_000, check);

  // As they were filmed: one that is hit goes up with its back arched, in the film of that and off the ground, and
  // shakes itself in one go; one that is fond of water splashes about in whole rounds of its film.
  const TAKES = vm.runInContext('TAKES', context);
  const mine = Object.keys(films).filter((name) => /^(tabby|calico|cheese|tuxedo)-(splash|shake|spook)-flow$/.test(name));
  assert.equal(mine.length, 12, `each coat has the three of them: ${mine}`);
  for (const name of mine) [MOVES[name], TAKES[name.replace('-flow', '')]] = [films[name], [name]];
  troupe(foes.slice(0, 4), () => 'work');
  advance(25_000, check);
  assert.equal(new Set([...cats.values()].map((c) => c.coat)).size, 4);
  for (const one of [...cats.values()]) {
    choose_(one, one.where(now) - 140, 60);
    advance(600, seeing());
    const [spook, shake] = ['spook', 'shake'].map((part) => `${one.coat}-${part}-flow`);
    vm.runInContext('(cat, now) => flinch(cat, rod, now)', context)(one, now);
    const { phases, order: turns } = films[spook];
    const [up, shaken_] = [[], []];
    let [high_, still_] = [0, new Set()];
    for (let t = 0; t < 9_000; t += 16) {
      advance(16, seeing());
      if (one.arc) {
        assert.equal(one.move, spook, 'it jumps the way one does that has had a fright');
        if (up.at(-1) !== one.frame) up.push(one.frame);
        high_ = Math.max(high_, -(/,(-?[\d.]+)px\)$/.exec(one.grip.style.transform)?.[1] ?? 0)); // so far its paws are up
      } else if (one.move === shake) {
        if (shaken_.at(-1) !== one.frame) shaken_.push(one.frame);
        still_.add(Math.round(one.where(now)));
      }
    }
    assert.ok(high_ > 60 && high_ < 120, `${one.coat}: off the ground: ${high_}`);
    assert.ok(up.every((frame, i) => !i || turns.indexOf(frame) > turns.indexOf(up[i - 1])) && ['spring', 'rise', 'top', 'fall', 'land'].every((part) => up.some((frame) => phases[part].includes(frame))), `${one.coat}: all of the jump, in its order: ${up}`);
    const { order, holds } = films[shake];
    if (shaken_[0] !== 0) shaken_.unshift(0); // it is shown for 41 ms, and may be over when this looks
    assert.deepEqual(shaken_, [...order].filter((frame, i) => frame !== order[i - 1]), `${one.coat}: it shakes itself once, from the first frame to the last`);
    assert.ok(still_.size === 1 && holds.length === order.length, `${one.coat}: and stands still for it: ${[...still_]}`);
    windowHeard.keydown({ key: 'Escape' });
    back(`${one.coat} has been hit`);
  }
  heard.cats({ payload: [] });
  advance(20_000, check);
  troupe(fans.slice(0, 4), () => 'rest');
  advance(25_000, check);
  const wet_ = new Set();
  const asks = [...cats.values()][0];
  choose_(asks, asks.home - 200, 110);
  for (let t = 0; t < 90_000 && wet_.size < 4; t += 100) {
    if (t % 9_000 === 0) hose(sprayX + (t % 18_000 ? 260 : 0), 110);
    if (t % 9_000 === 6_000) shutOff();
    advance(100, seeing(() => {
      for (const { sport: b, move, coat } of cats.values()) {
        if (move !== `${coat}-splash-flow`) continue;
        const long_ = (b.grab.seq.length * b.grab.per) / 1000;
        assert.ok(b.mode === 'grab' && b.wallows && [1, 2].some((n) => Math.abs(b.wait - n * long_) < 1e-6), `${coat} splashes about in whole rounds: ${b.wait} of ${long_}`);
        wet_.add(coat);
      }
    }));
  }
  assert.equal(wet_.size, 4, `every coat splashes about: ${[...wet_]}`);
  windowHeard.keydown({ key: 'Escape' });
  back('with the films');
  for (const name of mine) {
    delete TAKES[name.replace('-flow', '')];
    unread_(name);
    delete MOVES[name];
  }
  heard.cats({ payload: [] });
  advance(20_000, check);
  wide(1600);
  send('work', 'wait');
  advance(15_000, check);
  vm.runInContext('natured = natured_', context);
}

{ // When there is no more room the picture that was shown longest ago is let go of, and is read again when it is wanted.
  const [warmed, seen, since, kept, CAP] = ['warmed', 'seen', 'since', 'kept', 'CAP'].map((name) => vm.runInContext(name, context));
  const [warm, total, room, bait] = ['warm', 'total', 'room', 'bait'].map((name) => vm.runInContext(name, context));
  const spare = () => [...warmed.keys()].filter((name) => !kept().has(name));
  spare().forEach(unread_);
  const list = Object.keys(MOVES).filter((name) => !warmed.has(name) && name !== 'calico-groom' && !MOVES[name].cols && /-(work|type|file|plan|watch|groom|loaf|sleep|code)/.test(name));
  warm('calico-groom');
  const img = warmed.get('calico-groom');
  now += 1;
  let i = 0;
  while (total([...warmed.keys(), list[i]]) < CAP) { warm(list[i++]); now += 1; } // nobody does anything meanwhile
  assert.ok(seen.has('calico-groom'), 'not while there is room');
  const pet = [...cats.values()][0];
  bait(pet, now, 'rod');
  const all = [...warmed.keys()];
  warm(list[i++]);
  warm(list[i++]);
  assert.ok(all.every((name) => warmed.has(name)), 'nothing is let go of in the middle of a game');
  stage.heard.pointerdown(press(300, floor - 300));
  advance(12_000, check);
  const lies = [...cats.values()][0];
  since.set(lies.move, 0);
  warm(list[i - 1]);
  since.set(list[i - 1], now);
  room(0);
  assert.ok(total(warmed.keys()) <= CAP);
  assert.ok(!seen.has('calico-groom') && !warmed.has('calico-groom') && img.src === '', 'then the oldest goes');
  assert.ok(warmed.has(list[i - 1]), 'and the last one that was read stays');
  assert.ok([...cats.values()].every((c) => seen.has(c.move)), 'as does what is shown, however long ago it was read');
  vm.runInContext('ready', context)('calico-groom');
  assert.ok(seen.has('calico-groom'), 'asked for, it is read again');
  // The pictures a cat is taken up in are read when the pointer comes to it, and stay while it is there.
  for (const each of ['hang', 'fall']) unread_(`${lies.coat}-${each}`);
  heard.point({ payload: { x: lies.where(now), y: floor - 30 } });
  const [hangs, falls] = ['hang', 'fall'].map((each) => `${lies.coat}-${each}`);
  advance(100);
  heard.point({ payload: null });
  advance(100);
  assert.ok(!warmed.has(hangs) && !warmed.has(falls), 'it only went past');
  heard.point({ payload: { x: lies.where(now), y: floor - 30 } });
  advance(200);
  assert.ok(seen.has(hangs) && seen.has(falls), 'here before it is pressed');
  for (const name of [hangs, falls]) since.set(name, 0);
  room(CAP);
  assert.ok(seen.has(hangs) && seen.has(falls) && spare().length === 0, 'and all the rest may go');
  heard.point({ payload: null });
  room(CAP);
  assert.ok(!seen.has(hangs), 'they go when the pointer has gone');
}

{ // The whole tower: a cat on every place, and never two on one. What there is no place for rests on the ground.
  send();
  advance(20_000, check);
  window.innerWidth = 3000;
  vm.runInContext('reseat()', context);
  heard.seats();
  PROPS['prop-tower'].perches = perches;
  heard.thing({ payload: 'tower' });
  tagWide = 216;
  const tower = pieces.get('tower');
  const six = (...busy) => [0, 1, 2, 3, 4, 5].map((i) => session(busy.includes(i) ? 'work' : 'rest', i));
  const up = () => [...cats.values()].filter((c) => c.on && !c.arc);
  const watchTower = () => {
    check();
    const held = [...cats.values()].filter((c) => c.place).map((c) => c.place);
    assert.equal(new Set(held).size, held.length, 'nobody shares a place');
    for (const place of tower.places) if (place.cat) assert.equal(place.cat.place, place);
  };
  const apart = () => {
    const boxes = [...cats.values()].filter((c) => !c.arc && !(c.step?.to != null)).map((c) => [c, c.tagBox()]);
    for (const [a, p] of boxes) for (const [b, q] of boxes) if (a !== b) assert.ok(p.right <= q.left || q.right <= p.left || p.low >= q.high || q.low >= p.high, `the tags of ${a.id} and ${b.id}: ${JSON.stringify([p, q])}`);
  };
  assert.ok(tower.places.length >= 5);
  heard.cats({ payload: six().slice(0, 4) });
  advance(40_000, watchTower);
  assert.equal(up().length, 4, 'four at a time');
  assert.equal(new Set(up().map((c) => c.on)).size, 4);
  apart();
  const four = new Map(up().map((c) => [c, [c.on, c.x, c.up]]));
  heard.cats({ payload: six().slice(0, 5) });
  advance(40_000, watchTower);
  assert.equal(up().length, 5, 'and a fifth finds a place too');
  apart();
  for (const [i, scale] of SCALES.entries()) { // on whole pixels of any screen: with a part of one under its paws, the row below in its film would show there
    context.devicePixelRatio = scale;
    if (i % 2) windowHeard.resize();
    else advance(2000, watchTower); // the page is not told of a screen that is as wide as the last one, and finds out as soon as somebody moves
    for (const cat of up()) {
      const high = -scale * /,(.+)px,0\)$/.exec(cat.el.style.transform)[1];
      assert.ok(Math.abs(high - Math.round(high)) < 0.02 && high < cat.up * scale + 0.02 && high > cat.up * scale - 1, `${cat.up} points up it stands on ${high} pixels at ${scale}`);
    }
  }
  context.devicePixelRatio = 2;
  windowHeard.resize();
  advance(20, watchTower);
  for (const [cat, [on, x, high]] of four) assert.deepEqual([cat.on === on, cat.x, cat.up], [true, x, high], 'the others lie where they lay');
  heard.cats({ payload: six() });
  advance(40_000, watchTower);
  const last = cats.get('s5');
  assert.deepEqual([up().length, last.place, last.up, last.where(now)], [5, null, 0, last.home], 'the sixth rests at its seat');
  assert.ok(new RegExp(`^${last.coat}-(loaf|sleep|groom|flop)`).test(last.move));
  apart();
  // One has something to do. It comes down; the others do not stir, and the sixth gets its place.
  const third = tower.places[2].cat;
  const stay = up().filter((c) => c !== third).map((c) => [c, c.on]);
  const moved = [];
  heard.cats({ payload: six(Number(third.id.slice(1))) });
  advance(30_000, () => { watchTower(); for (const [cat, on] of stay) if (cat.on !== on || cat.arc) moved.push(cat.id); });
  assert.deepEqual(moved, [], 'nobody else gets up for it');
  assert.deepEqual([third.up, third.on, last.on === tower.places[2]], [0, null, true]);
  heard.cats({ payload: six() });
  advance(10_000, watchTower);
  assert.deepEqual([third.up, third.where(now)], [0, third.home], 'and there it rests too');
  apart();
  // No place is gone to over more than two others, and each jump of the way is one a cat can do.
  const ways = vm.runInContext('ways', context);
  for (const place of tower.places) {
    const way = ways(place);
    assert.ok(way.length <= 3 && way.at(-1) === place, `${place.up}: ${way.map((each) => each.up)}`);
    way.forEach((each, i) => assert.ok(each.up - (i ? way[i - 1].up : 0) <= 240));
  }
  // One that waits for the picture of its jump down is nowhere any more, but its tag is still beside it.
  const down = tower.places[4].cat;
  unread_(`${down.coat}-leap`);
  const leap = `sprites/${down.coat}-leap.webp`;
  unread.add(leap);
  heard.cats({ payload: six(Number(down.id.slice(1))) });
  advance(1_000, () => { watchTower(); vm.runInContext('spread', context)(); });
  assert.ok(down.queued && !down.on && down.up > 200 && down.side, 'it waits');
  unread.delete(leap);
  awaited.get(leap)();
  awaited.delete(leap);
  advance(30_000, watchTower);
  assert.deepEqual([down.up, down.side], [0, 0]);
  // By the edge of the screen all the tags are on the same side, and still none covers another.
  vm.runInContext('shiftThing', context)(tower, vm.runInContext('inside', context)(tower, 0));
  assert.ok(tower.places.every(({ dx }) => tower.x + dx >= 116) && tower.x < 230, `${tower.x}`);
  heard.cats({ payload: [] });
  advance(45_000, check); // it is a long way out
  assert.equal(cats.size, 0);
  heard.cats({ payload: six() });
  advance(60_000, watchTower);
  assert.equal(up().length, 5);
  assert.ok(up().every((c) => c.side >= 0 && c.tagBox().left >= 4), 'there is no room to the left');
  apart();
  // On the way up a free place is stepped on rather than one that is taken.
  heard.cats({ payload: [] });
  advance(45_000, check);
  tower.places[1].cat = {};
  assert.deepEqual([...ways(tower.places[4])].map((each) => tower.places.indexOf(each)), [0, 3, 4], 'past the one that lies on the second');
  tower.places[1].cat = null;
  assert.deepEqual([...ways(tower.places[4])].map((each) => tower.places.indexOf(each)), [1, 3, 4]);
  // Kin goes up before others: with one place left, the one whose kin is up there gets it.
  heard.cats({ payload: [] });
  advance(45_000, check); // it is a long way out
  assert.equal(cats.size, 0);
  const of = (i, kin, state) => ({ ...session(state, i), kin, child: kin === 'a' && i !== 1 });
  const those = [of(0, 'x', 'rest'), of(1, 'a', 'rest'), of(2, 'y', 'rest'), of(3, 'z', 'rest'), of(4, 'v', 'rest'), of(5, 'a', 'rest')];
  heard.cats({ payload: those.slice(0, 4) });
  advance(40_000, watchTower);
  assert.equal(up().length, 4);
  const empty = tower.places.find((each) => !each.cat);
  empty.cat = { place: empty, perched: empty }; // somebody has it for now
  heard.cats({ payload: those });
  advance(20_000, watchTower);
  assert.deepEqual(['s4', 's5'].map((id) => cats.get(id).place), [null, null]);
  empty.cat = null;
  vm.runInContext('heed', context)(now);
  assert.deepEqual([cats.get('s4').place, cats.get('s5').place?.thing], [null, tower], 'its kin first');
  heard.cats({ payload: [] });
  advance(45_000, check); // it is a long way out
  assert.equal(cats.size, 0);
  heard.thing({ payload: 'tower' });
  assert.equal(pieces.size, 0);
  tagWide = 120;
  window.innerWidth = 1600;
  vm.runInContext('reseat()', context);
  heard.seats();
  send('work', 'wait');
  advance(15_000, check);
}

{ // Cats whose sessions belong together sit close together, next to the one that started them, and apart from others.
  send();
  advance(20_000, check);
  assert.equal(cats.size, 0);
  heard.seats();
  tagWide = 216; // as wide as they get
  const [NESTLE, ELBOW] = ['NESTLE', 'ELBOW'].map((name) => vm.runInContext(name, context));
  const of = (id, kin, state = 'wait', more = {}) => ({ ...session(state, Number(id.slice(1)), more), id, kin: kin && `local_${kin}`, child: Boolean(kin) && kin !== id });
  const come = (...list) => { heard.cats({ payload: list }); advance(12_000, check); };
  const at = (id) => cats.get(id).home;
  const homes = () => Object.fromEntries([...cats].map(([id, cat]) => [id, cat.home]));
  const apart = () => {
    for (const a of cats.values()) for (const b of cats.values()) if (a !== b) assert.ok(Math.abs(a.home - b.home) >= (a.kin && a.kin === b.kin ? NESTLE : ELBOW) - 1, `${a.id} ${b.id}: ${Math.abs(a.home - b.home)}`);
  };
  const covers = () => { // tags that cover each other, of cats that are where they belong
    const boxes = [...cats.values()].filter((cat) => cat.where(now) === cat.home && !(cat.step?.to != null)).map((cat) => [cat, cat.tagBox()]);
    for (const [a, p] of boxes) for (const [b, q] of boxes) if (a !== b) assert.ok(p.right <= q.left || q.right <= p.left || p.low + a.above >= q.high + b.above || q.low + b.above >= p.high + a.above, `the tags of ${a.id} and ${b.id}`);
    return boxes.length;
  };
  // All at once, in any order: kin side by side, the one that started them first.
  come(of('s1', 'a'), of('s2', ''), of('a', 'a'), of('s3', 'a'), of('s4', ''));
  apart();
  assert.deepEqual([at('a') - at('s1'), at('a') - at('s3')].map(Math.abs).sort((a, b) => a - b), [NESTLE, 2 * NESTLE], 'at its side');
  assert.equal(covers(), 5);
  assert.ok([...cats.values()].some((cat) => cat.above > 0), 'tags that have no room side by side are put one over the other');
  // One more comes: to them, and nobody else moves.
  const before = homes();
  come(of('s1', 'a'), of('s2', ''), of('a', 'a'), of('s3', 'a'), of('s4', ''), of('s5', 'a'));
  for (const [id, home] of Object.entries(before)) assert.equal(at(id), home, `${id} stays`);
  apart();
  covers();
  // One goes: the others stay, and the next of them takes that place or one beside them.
  come(of('s2', ''), of('a', 'a'), of('s3', 'a'), of('s4', ''), of('s5', 'a'));
  const left = homes();
  come(of('s2', ''), of('a', 'a'), of('s3', 'a'), of('s4', ''), of('s5', 'a'), of('s6', 'a'));
  for (const [id, home] of Object.entries(left)) assert.equal(at(id), home, `${id} stays`);
  apart();
  // No room beside the one that started them: they gather as near to it as they can.
  come();
  advance(10_000, check);
  come(of('s1', ''));
  come(of('s1', ''), of('a', 'a'));
  come(of('s1', ''), of('a', 'a'), of('s2', ''));
  come(of('s1', ''), of('a', 'a'), of('s2', ''), of('s3', 'a'));
  come(of('s1', ''), of('a', 'a'), of('s2', ''), of('s3', 'a'), of('s4', 'a'));
  apart();
  assert.equal(Math.abs(at('s3') - at('s4')), NESTLE, 'close to each other all the same');
  // Moved by hand, a cat stays where it was put, whoever comes; and all of them stay where they are when only what they do changes.
  const mover = cats.get('s4');
  heard.point({ payload: { x: mover.where(now), y: floor - 30 } });
  stage.heard.pointerdown(press(mover.where(now), floor - 30));
  if (!mover.held) advance(400, check);
  assert.ok(mover.held);
  stage.heard.pointermove(hand(300, 40));
  advance(2_000, check);
  stage.heard.pointerup({});
  heard.point({ payload: null });
  advance(4_000, check);
  const set = homes();
  assert.ok(Math.abs(set.s4 - 300) < 40);
  come(of('s1', '', 'work'), of('a', 'a', 'rest'), of('s2', ''), of('s3', 'a', 'work'), of('s4', 'a', 'rest'), of('s5', 'a'));
  for (const [id, home] of Object.entries(set)) assert.equal(at(id), home, `${id} stays`);
  window.innerWidth = 1500;
  vm.runInContext('reseat()', context);
  assert.ok(Math.abs(at('s4') - (set.s4 - 100)) < 1, 'also when the screen changes: as far from its edge');
  window.innerWidth = 1600;
  vm.runInContext('reseat()', context);
  heard.seats();
  advance(8_000, check);
  apart();
  assert.equal(Math.max(...Object.values(homes())), 1480, 'and put back, all of them are seated anew from the edge');
  // One of them sleeps: so do the others that rest, before long.
  heard.cats({ payload: [of('s1', '', 'work'), of('a', 'a', 'rest'), of('s3', 'a', 'rest'), of('s4', 'a', 'rest')] });
  advance(120_000, check);
  const nap = () => [...cats.values()].filter((cat) => cat.kin && cat.move.includes('-sleep')).length;
  let together = 0;
  for (let i = 0; i < 1800; i++) { advance(1_000, check); together = Math.max(together, nap()); }
  assert.equal(together, 3, 'all three at once');
  // The one that is asked to play is joined by its kin before anybody else.
  come(of('s1', ''), of('s2', ''), of('a', 'a'), of('s3', 'a'), of('s4', 'a'), of('s5', ''));
  const [bait, enlist] = ['bait', 'enlist'].map((name) => vm.runInContext(name, context));
  bait(cats.get('s3'), now, 'ball');
  Object.assign(rod(), { bx: at('s3'), ux: 0, uh: 0 });
  enlist(rod(), now);
  assert.deepEqual([...pack].map((cat) => cat.id).sort(), ['a', 's3', 's4'], 'three may, and they are the three');
  tagWide = 120;
  stage.heard.pointerdown(press(300, floor - 300));
  vm.runInContext("quit('done', performance.now())", context);
  advance(20_000, check);
  send();
  advance(20_000, check);
  heard.seats();
  send('work', 'wait');
  advance(15_000, check);
}

{ // Furniture by hand. Nobody has to know what the sessions do: a cat that is let go over it, or near it, sits there.
  send();
  advance(20_000, check);
  window.innerWidth = 3000;
  vm.runInContext('reseat()', context);
  heard.seats();
  // Nothing was ever chosen: the pieces are up from the start, side by side, the bowl only where there is room for it.
  // What was taken away stays away.
  const run = (code) => vm.runInContext(code, context);
  run("for (const kind of KINDS) delete put[kind]; furnish()");
  assert.deepEqual([...pieces.keys()], ['wheel', 'tower', 'bowl', 'basin']);
  for (const wide of [3000, 2560, 1920, 1728, 1512, 3000, 1728, 1512]) {
    window.innerWidth = wide;
    run('reseat()');
    const bowl = pieces.get('bowl');
    if (wide >= 1920 || wide <= 1512) assert.equal(Boolean(bowl), wide >= 1920, `${wide}: ${[...pieces.keys()]}`);
    assert.equal(calls.things.at(-1).bowl, Boolean(bowl), 'and the menu knows');
    if (bowl) for (const other of pieces.values()) assert.ok(other === bowl || bowl.x - 138 >= other.x + other.w / 2 || bowl.x + bowl.w / 2 <= other.x - other.w / 2, `${wide}: ${bowl.x}, clear of the ${other.kind} at ${other.x}, and so is a cat before it`);
    if (bowl) assert.ok(bowl.x - 96 >= 116, 'which is all on the screen');
    const basin = pieces.get('basin');
    assert.ok(!basin || bowl, 'there is none for the kittens without the other one');
    if (wide >= 1920) assert.ok(basin, `${wide}: there is one for the kittens too`);
    if (basin) for (const other of pieces.values()) assert.ok(other === basin || basin.x - 53 - 24 >= other.x + other.w / 2 || basin.x + basin.w / 2 <= other.x - (other === bowl ? 138 : other.w / 2), `${wide}: ${basin.x}, clear of the ${other.kind} at ${other.x}`);
    if (basin) assert.ok(basin.x - 53 >= 116 && Math.abs(basin.x - bowl.x) < 200, `beside the other one: ${basin.x} ${bowl.x}`);
    const [wheel, tower] = ['wheel', 'tower'].map((kind) => pieces.get(kind));
    assert.ok(tower.x + tower.w / 2 < wheel.x - wheel.w / 2 && tower.x - tower.w / 2 >= 0, `${wide}: ${tower.x} ${wheel.x}`);
    const at = [0, 1, 2, 3, 4, 5].map((n) => run('seatX')(n));
    for (const x of at) assert.ok([tower, wheel].every((thing) => Math.abs(x - thing.x) >= thing.w / 2 + 84 - 0.01), `${wide}: nobody sits in front of them: ${at}`);
    at.forEach((x, i) => assert.ok(!i || at[i - 1] - x >= 92 - 0.01, `${wide}: ${at}`));
  }
  heard.thing({ payload: 'bowl' }); // asked for, it is up on any screen, and stays up
  assert.ok(pieces.get('bowl') && ['wheel', 'tower'].every((kind) => Math.abs(pieces.get(kind).x - pieces.get('bowl').x) > (pieces.get(kind).w + 97) / 2));
  run('reseat()');
  assert.ok(pieces.has('bowl'));
  heard.thing({ payload: 'basin' }); // each of the bowls goes by itself, and the basin has its own place where the other one is away
  assert.deepEqual([calls.things.at(-1).bowl, calls.things.at(-1).basin], [true, true]);
  heard.thing({ payload: 'bowl' });
  assert.deepEqual([calls.things.at(-1).bowl, calls.things.at(-1).basin], [false, true]);
  run('reseat()');
  assert.ok(pieces.has('basin') && !pieces.has('bowl'));
  heard.thing({ payload: 'bowl' });
  assert.ok(pieces.has('basin') && pieces.has('bowl'));
  heard.thing({ payload: 'basin' });
  assert.ok(!pieces.has('basin') && pieces.has('bowl'));
  heard.thing({ payload: 'bowl' });
  assert.ok(!pieces.has('basin') && !pieces.has('bowl'));
  heard.thing({ payload: 'wheel' });
  run('furnish()');
  assert.deepEqual([...pieces.keys()], ['tower'], 'what was taken away is not put up again');
  heard.thing({ payload: 'tower' });
  run('furnish()');
  assert.equal(pieces.size, 0);
  window.innerWidth = 3000;
  run('reseat()');
  heard.cats({ payload: [0, 1, 2, 3, 4, 5].map((i) => session('work', i)) });
  advance(15_000, check);
  heard.thing({ payload: 'tower' });
  const tower = pieces.get('tower');
  const all = (...states) => heard.cats({ payload: [0, 1, 2, 3, 4, 5].map((i) => session(states[i] ?? states[0], i)) });
  const id = (cat) => Number(cat.id.slice(1));
  const watch = () => {
    check();
    for (const place of tower.places) if (place.cat) assert.equal(place.cat.place, place, 'one cat to a place');
    for (const cat of cats.values()) if (cat.on) assert.equal(cat.on, cat.place);
  };
  const lights = () => stage.children.flatMap((el) => el.children).filter((el) => el.className === 'glow');
  // Takes a cat by its middle, and lets its paws come to this spot.
  const bring = (cat, x, paws) => {
    const [px, up] = [cat.where(now), cat.up + 30];
    heard.point({ payload: { x: px, y: floor - 8 - up } });
    cat.pick(now, px, up);
    run('carried = null');
    vm.runInContext('(cat) => { carried = cat; }', context)(cat);
    advance(200, watch);
    const h = cat.hung;
    const to = [x + h.neck[0] - h.by, paws + h.tall - h.over];
    for (let i = 1; i <= 10; i++) {
      stage.heard.pointermove({ clientX: px + ((to[0] - px) * i) / 10, clientY: floor - 8 - up - ((to[1] - up) * i) / 10, buttons: 1 });
      advance(30, watch);
    }
    advance(400, watch);
  };
  const release = () => { stage.heard.pointerup({}); heard.point({ payload: null }); };

  // All six work. Some are up there by themselves with what they do sitting; the tabbies are at their desks.
  advance(30_000, watch);
  const climbed = () => [...cats.values()].filter((c) => c.on && !c.arc);
  assert.ok(climbed().length >= 3, `${climbed().length} have gone up with their work`);
  assert.ok(climbed().every((c) => c.coat !== 'tabby'), 'but nobody who has a desk');
  assert.ok(climbed().every((c) => /-(type|watch|watch-2|file)(-fine)?$/.test(c.move)), `and they do there what is done sitting: ${climbed().map((c) => c.move)}`);
  assert.ok(climbed().every((c) => !c.perched));
  { // One that is to make room for one that waits leaves off what it does up there at once.
    const settled = () => climbed().find((c) => !c.held && !c.hung && !c.busy && !c.sport);
    for (let i = 0; i < 600 && !settled(); i++) advance(100, watch);
    const sitter = settled();
    const { place, script } = sitter;
    const asker = [...cats.values()].find((c) => !c.place && c.coat !== 'tabby') || [...cats.values()].find((c) => c !== sitter && c.coat !== 'tabby');
    if (asker.place) run('vacate')(asker);
    const had = tower.places.map((each) => each.cat);
    for (const each of tower.places) if (each !== place) each.cat = { state: 'wait', place: each, perched: each };
    const { state, told } = asker;
    asker.state = asker.told = 'wait';
    assert.equal(run('claim')(asker, 'tower'), place);
    assert.ok(sitter.script !== script && sitter.place !== place, 'it is on its way down');
    run('vacate')(asker);
    [asker.state, asker.told] = [state, told];
    tower.places.forEach((each, i) => { if (each !== place) each.cat = had[i]; });
    run('again')(asker, now);
    advance(5_000, watch);
  }

  // One is let go over each place in turn: it gets that one, at once and without falling, whatever its session does.
  const tabby = [...cats.values()].find((c) => c.coat === 'tabby');
  for (const cat of cats.values()) if (cat !== tabby) { cat.ashore = true; run('vacate')(cat); run('again')(cat, now); } // the others are out of the way
  advance(20_000, watch);
  assert.equal(climbed().length, 0);
  for (const place of tower.places) {
    const home = tabby.home;
    bring(tabby, tower.x + place.dx + 14, place.up + 12);
    assert.equal(lights().length, 1, 'the place is lit, and only one');
    assert.ok(tower.el.children.includes(lights()[0]) && Math.abs(parseFloat(lights()[0].style.bottom) - place.up) < 40);
    let low = Infinity;
    release();
    assert.equal(lights().length, 0);
    advance(700, () => { check(); if (tabby.hung?.air?.down == null && tabby.hung) low = Math.min(low, tabby.hung.air.ch); assert.ok(!tabby.arc); });
    assert.equal(tabby.on, place, `at ${place.up}`);
    assert.deepEqual([tabby.up, tabby.x, tabby.home], [place.up, tower.x + place.dx, home]);
    assert.ok(low >= place.up, `it does not fall: ${low}`);
    assert.ok(/^tabby-knead/.test(tabby.move), `and works there: ${tabby.move}`);
  }
  // It stays whatever its session does, for as long as that lasts, and does each of it there.
  const mine = tabby.on;
  for (const state of ['wait', 'rest', 'work', 'rest', 'wait', 'work']) {
    all(...[0, 1, 2, 3, 4, 5].map((i) => (i === id(tabby) ? state : 'work')));
    advance(state === 'work' ? 1_200_000 : 60_000, () => { check(); assert.ok(tabby.on === mine && !tabby.arc, `it stays while its session is at ${state}`); });
  }
  // Pressed for a moment and not carried anywhere, one is back on its place, and nothing else is changed by that.
  for (const by of [mine, null]) {
    tabby.perched = by;
    tabby.pick(now, tabby.x, tabby.up + 30);
    vm.runInContext('(cat) => { carried = cat; }', context)(tabby);
    advance(600, check);
    release();
    advance(600, check);
    assert.deepEqual([tabby.on === mine || !by, tabby.perched, tabby.whirls], [true, by, 0]);
  }
  advance(10_000, check);
  // While it is in hand nobody else goes to its place, however long that takes.
  const eager = [...cats.values()].find((c) => c.coat === 'cheese');
  const others = tower.places.filter((each) => each !== mine);
  for (const each of others) each.cat = { place: each, perched: each };
  bring(tabby, tower.x + mine.dx, mine.up);
  release();
  advance(1_000, check);
  assert.equal(tabby.on, mine);
  bring(tabby, tower.x - 700, 60);
  eager.ashore = false;
  vm.runInContext('vacant = true', context);
  advance(8_000, check);
  assert.ok(!mine.cat && !eager.place, 'nobody has gone up');
  eager.ashore = true;
  bring(tabby, tower.x + mine.dx, mine.up);
  release();
  advance(1_000, check);
  assert.equal(tabby.on, mine);
  for (const each of others) each.cat = null;
  eager.ashore = true;
  // The tuxedo takes its laptop along when it is taken off the tower: none is left hanging in the air.
  const tux = [...cats.values()].find((c) => c.coat === 'tuxedo');
  bring(tux, tower.x + others[0].dx, others[0].up);
  release();
  for (let t = 0; t < 600_000 && !/-watch(-fine)?$/.test(tux.move); t += 500) advance(500, check);
  assert.ok(tux.on && /-watch/.test(tux.move));
  bring(tux, tower.x + 900, 60);
  assert.equal(tux.prop ?? null, null);
  release();
  advance(3_000, check);
  // The pointer alone is near the tower, or the cat is a little beside it: that is enough. Further off it is put on the ground.
  for (const [off, on] of [[tower.w / 2 + 60, true], [tower.w / 2 + 130, false]]) {
    bring(tabby, tower.x + off, 90);
    release();
    advance(1_500, check);
    assert.equal(Boolean(tabby.on), on, `${off} from its middle`);
  }
  assert.ok(tabby.ashore && !tabby.perched);
  advance(60_000, check);
  assert.ok(!tabby.place && tabby.where(now) === tabby.home, 'taken off again, it stays off');

  // One whose turn it is goes to the top, and whoever is there by itself makes room.
  heard.seats({});
  all('work');
  advance(40_000, watch);
  const crest = tower.places.at(-1);
  for (let i = 0; i < 3; i++) {
    const caller = [...cats.values()].filter((c) => c.on !== crest)[i];
    const was = caller.on;
    let low = Infinity;
    all(...[0, 1, 2, 3, 4, 5].map((n) => (n === id(caller) ? 'wait' : 'work')));
    advance(20_000, () => { watch(); low = Math.min(low, caller.arc ? caller.lifted : caller.up); });
    assert.equal(caller.on, crest, `${caller.coat} waits at the top`);
    if (was) assert.ok(low > 0, 'from place to place, not by way of the ground');
    assert.ok(/-(call|bell|stretch|fetch|report|pounce|watch)/.test(caller.move) && caller.x === tower.x + crest.dx, caller.move);
  }
  // Two wait: the second gets the highest that is left. One that was put at the top by hand stays there all the same.
  all('wait', 'wait', 'work', 'work', 'work', 'work');
  advance(25_000, watch);
  const waiting = [cats.get('s0'), cats.get('s1')];
  assert.deepEqual(waiting.map((c) => c.up).sort((a, b) => b - a), [crest.up, tower.places.at(-2).up]);
  all('rest');
  advance(30_000, watch);
  crest.cat.perched = crest;
  const settled = crest.cat;
  const other = [...cats.values()].find((c) => c !== settled);
  all(...[0, 1, 2, 3, 4, 5].map((n) => (n === id(other) ? 'wait' : 'rest')));
  advance(25_000, watch);
  assert.deepEqual([settled.on, other.on], [crest, tower.places.at(-2)]);

  // Every place is taken: one that is let go over the tower comes down on the ground, beside it.
  all('rest');
  advance(30_000, watch);
  assert.equal(climbed().length, 5);
  const sixth = [...cats.values()].find((c) => !c.place);
  bring(sixth, tower.x, 120);
  assert.equal(lights().length, 0, 'there is no place to light');
  release();
  advance(10_000, watch);
  assert.ok(!sixth.place && sixth.up === 0 && Math.abs(sixth.where(now) - tower.x) >= tower.w / 2 + 84 - 1, `not in front of it: ${sixth.where(now) - tower.x}`);
  // Its session ends: the place is free again.
  heard.cats({ payload: [0, 1, 2, 3, 4, 5].filter((i) => i !== id(settled)).map((i) => session('rest', i)) });
  advance(30_000, check);
  assert.ok(!cats.has(settled.id) && crest.cat !== settled);

  // Taken away and put up again, the tower is anybody's: nobody has a place there from before.
  for (const place of tower.places) if (place.cat) place.cat.perched = place;
  heard.thing({ payload: 'tower' });
  assert.ok([...cats.values()].every((c) => !c.perched));
  advance(20_000, check);
  heard.thing({ payload: 'tower' });
  advance(20_000, check);

  // The tower is dragged to where somebody sits, moved there by hand or not: that cat goes aside, and nobody else.
  heard.seats({});
  heard.cats({ payload: [] });
  advance(45_000, check);
  heard.thing({ payload: 'tower' });
  heard.cats({ payload: [0, 1, 2, 3].map((i) => session('wait', i)) });
  advance(15_000, check);
  heard.thing({ payload: 'tower' });
  const again_ = pieces.get('tower');
  for (const cat of cats.values()) { cat.ashore = true; run('vacate')(cat); run('again')(cat, now); }
  advance(20_000, check);
  const seated_ = cats.get('s2');
  const homes = new Map([...cats.values()].map((c) => [c, c.home]));
  const grab = [again_.x + 90, floor - 20];
  heard.point({ payload: { x: grab[0], y: grab[1] } });
  stage.heard.pointerdown(press(...grab));
  stage.heard.pointermove({ clientX: grab[0] + seated_.home - again_.x, clientY: grab[1], buttons: 1 });
  stage.heard.pointerup({});
  heard.point({ payload: null });
  assert.ok(Math.abs(again_.x - homes.get(seated_)) < 1);
  advance(15_000, check);
  for (const [cat, home] of homes) {
    assert.ok(Math.abs(cat.home - again_.x) >= again_.w / 2 + 84 - 1, `${cat.id} is clear of it`);
    if (Math.abs(home - again_.x) >= again_.w / 2 + 84) assert.equal(cat.home, home, `${cat.id} stays`);
    assert.equal(cat.where(now), cat.home);
    for (const each of cats.values()) if (each !== cat) assert.ok(Math.abs(each.home - cat.home) > 170, 'and none sits on another');
  }
  heard.cats({ payload: [] });
  advance(45_000, check);
  heard.seats({});
  heard.thing({ payload: 'tower' });

  // The wheel: let go over it, a cat runs in it for a while, and then does what its session does.
  heard.cats({ payload: [session('wait', 0), session('rest', 1)] });
  advance(15_000, check);
  heard.thing({ payload: 'wheel' });
  const wheel = pieces.get('wheel');
  const racer = cats.get('s0');
  bring(racer, wheel.x + 20, 60);
  assert.ok(lights().length === 1 && wheel.el.children[0] === lights()[0], 'lit from behind the ring');
  release();
  advance(1_000, check);
  assert.ok(racer.on === wheel.places[0] && /-chase/.test(racer.move) && racer.el.classList.contains('inside'), racer.move);
  advance(20_000, check);
  assert.ok(racer.on, 'for a while');
  advance(25_000, check);
  assert.deepEqual([racer.on, racer.up, racer.where(now)], [null, 0, racer.home]);
  heard.calm({ payload: true });
  racer.pick(now, racer.x, 30);
  vm.runInContext('(cat) => { carried = cat; }', context)(racer);
  stage.heard.pointermove({ clientX: wheel.x, clientY: floor - 60, buttons: 1 });
  assert.equal(lights().length, 0);
  release();
  advance(3_000, check);
  assert.ok(!racer.on && Math.abs(racer.where(now) - wheel.x) >= wheel.w / 2 + 84 - 1, 'with less movement nobody runs in it');
  heard.thing({ payload: 'wheel' });
  heard.thing({ payload: 'tower' });
  advance(3_000, check);
  // With less movement a cat follows the pointer up all the same, and is put on the tower.
  const flat = pieces.get('tower');
  const quiet = cats.get('s1');
  quiet.pick(now, quiet.x, quiet.up + 30);
  vm.runInContext('(cat) => { carried = cat; }', context)(quiet);
  stage.heard.pointermove({ clientX: flat.x + flat.places[2].dx, clientY: floor - 8 - flat.places[2].up - 30, buttons: 1 });
  assert.equal(lights().length, 1);
  release();
  advance(1_000, check);
  assert.equal(quiet.on, flat.places[2]);
  heard.calm({ payload: false });
  heard.thing({ payload: 'tower' });
  heard.cats({ payload: [] });
  advance(45_000, check);

  // Three cats were put down at nearly the same spot in earlier runs. Only one of them sits there.
  Object.assign(run('lairs'), { s0: [377, Date.now()], s1: [374, Date.now()], s2: [385, Date.now()] });
  heard.cats({ payload: [0, 1, 2, 3, 4, 5].map((i) => session('wait', i)) });
  advance(15_000, check);
  const at = [...cats.values()].map((c) => c.home).sort((a, b) => a - b);
  assert.ok(at.includes(3000 - 377), `${at}`);
  at.forEach((x, i) => assert.ok(!i || x - at[i - 1] >= 119, `nobody sits on anybody: ${at}`));
  // Put down there by hand, now, one may sit as near to another as it was put.
  const [one, two] = [cats.get('s0'), cats.get('s3')];
  bring(two, one.home + 40, 0);
  advance(3_000, check); // until it hangs still
  release();
  advance(15_000, check);
  assert.ok(Math.abs(two.home - one.home - 40) < 30, `${two.home - one.home}`);
  const near = two.home - one.home;
  run('reseat()');
  assert.ok(Math.abs(two.home - one.home - near) < 1, 'and stays there');
  heard.seats({});
  heard.cats({ payload: [] });
  advance(45_000, check);
  assert.equal(cats.size, 0);
  window.innerWidth = 1600;
  run('reseat()');
  send('work', 'wait');
  advance(15_000, check);
}

{ // An hour of work: the ones that can do it sitting are up on the tower for some minutes and on the ground for some.
  send();
  advance(20_000, check);
  window.innerWidth = 3000;
  vm.runInContext('reseat()', context);
  heard.thing({ payload: 'tower' });
  heard.cats({ payload: [0, 1, 2, 3].map((i) => session('work', i)) });
  advance(20_000, check);
  const share = new Map([...cats.values()].map((c) => [c, 0]));
  const kinds = new Map([...cats.values()].map((c) => [c, new Set()]));
  for (let t = 0; t < 7_200; t++) {
    advance(1_000, check);
    for (const cat of cats.values()) {
      if (cat.on) share.set(cat, share.get(cat) + 1 / 7_200);
      kinds.get(cat).add(cat.move.replace(/^[a-z]+-|-fine$/g, ''));
    }
  }
  for (const [cat, part] of share) {
    if (cat.coat === 'tabby') assert.equal(part, 0, 'it has a desk');
    else assert.ok(part > 0.4 && part < 0.85, `${cat.coat} is up there ${part} of the time`);
  }
  const seen_ = Object.fromEntries([...kinds].map(([cat, set]) => [cat.coat, set]));
  assert.ok(seen_.calico.has('report') && seen_.cheese.has('carry') && seen_.tuxedo.has('plan'), 'and nobody forgets what needs the ground');
  heard.thing({ payload: 'tower' });
  send();
  advance(45_000, check);
  window.innerWidth = 1600;
  vm.runInContext('reseat()', context);
  send('work', 'wait');
  advance(15_000, check);
}

{ // The tower with six places of four kinds, a front, and a pompom on a string.
  const stood = ['wheel', 'tower'].filter((kind) => pieces.has(kind));
  for (const kind of stood) heard.thing({ payload: kind });
  send();
  advance(20_000, check);
  window.innerWidth = 3008;
  vm.runInContext('reseat()', context);
  const old = PROPS['prop-tower'];
  Object.assign(PROPS, newTower);
  for (const kind of ['wheel', 'tower']) heard.thing({ payload: kind });
  heard.seats();
  const TAKES = vm.runInContext('TAKES', context);
  const breads = ['tabby', 'calico', 'cheese', 'tuxedo'].map((coat) => `${coat}-bread`);
  for (const name of breads) [MOVES[`${name}-flow`], TAKES[name]] = [films[`${name}-flow`], [`${name}-flow`]]; // the second way to lie
  tagWide = 216;
  const [tower, wheel] = ['tower', 'wheel'].map((kind) => pieces.get(kind));
  const { places } = tower;
  const [shift, untangled, trunk, dangles] = ['shiftThing', 'untangle', 'trunk', 'dangling'].map((name) => vm.runInContext(name, context));
  assert.deepEqual([...places].map((each) => [each.sort, each.lies]), [['round', false], ['house', true], ['flat', false], ['flat', false], ['round', false], ['hammock', true]]);
  assert.ok(Math.abs(wheel.x - tower.x) - (wheel.w + tower.w) / 2 >= tagWide + 10, 'at first there is room for a tag between the two');
  const set = (...states) => heard.cats({ payload: states.flatMap((state, i) => (state ? [session(state === 'run' ? 'work' : state, i, state === 'run' ? { doing: 'run', detail: 'pnpm test' } : {})] : [])) });
  const settled = (c) => (c.berth || !c.on) && c.lifted != null && !c.arc && !c.queued && !(c.step?.to != null);
  const over = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.high, b.high) - Math.max(a.low, b.low));
  const seen = new Set();
  const lay = new Map();
  const puffs = new Set();
  const stood_ = new Map();
  let past = 0;
  let [hides, covers, looked] = [0, 0, 0]; // a tag another cat, a tag another tag
  const look = () => {
    check();
    for (const c of cats.values()) {
      if (c.on !== stood_.get(c)) {
        if (c.on && !c.on.thing.ring && stood_.has(c)) assert.ok(tower.swings > now, 'the pompom swings when somebody lands');
        stood_.set(c, c.on);
      }
      if (!c.arc) continue;
      if (now - c.arc.t0 > 300) assert.ok(!c.veil && !c.el.classList.contains('onto'), 'in the air it is in front of the tower');
      const [dx, high] = [c.x - tower.x - tower.dangles.x, Number(c.grip.style.transform.match(/,(-?[\d.]+)px\)/)?.[1] ?? NaN)];
      if (c.up === 0 && Math.abs(dx) < 50 && Math.abs(-high + 40 - tower.dangles.up) < 30) { assert.ok(tower.swings > now - 200, 'and the pompom swings as it comes past'); past++; }
    }
    const list = [...cats.values()].filter(settled);
    for (const c of list) {
      if (!c.on) lay.delete(c);
      if (!c.on) assert.ok(c.up || (!c.veil && !c.el.classList.contains('onto')), 'nothing of the tower is in front of one that is not on it');
      else if (!c.on.thing.ring) {
        assert.equal(Boolean(c.veil), c.on.sort !== 'flat', c.on.sort);
        assert.ok(c.el.classList.contains('onto') && c.el.style['--floor'] === places.indexOf(c.on));
        if (c.veil) assert.ok(c.body.children.indexOf(c.veil) < c.body.children.indexOf(c.tag), 'its tag is in front of that');
        const how = c.move.replace(`${c.coat}-`, '').replace(/-(flow|fine).*/, '');
        seen.add(`${c.on.sort} ${how}`);
        if (/^(loaf|bread)$/.test(how)) {
          if (lay.has(c)) assert.ok(lay.get(c) === how, 'it lies the way it lay down until it gets up');
          lay.set(c, how);
        } else if (how !== 'sleep') lay.delete(c);
        if (how === 'bread') puffs.add(c.pic.style.scale || '1 1');
        else assert.ok(!c.pic.style.scale, 'only the film in which it lies still needs air');
        assert.equal(Boolean(c.pic.style.translate), how === 'bat', 'it sits up nearer to the pompom to give it a pat');
        if (c.on.lies) assert.ok(/^(loaf|bread|sleep)$/.test(how), `${c.move} in the ${c.on.sort}`);
        if (c.on.sort === 'house') assert.equal(c.flip, false, 'its face is in the door');
        if (c.tagged === 'wait' && c.berth.terse) assert.ok(list.some((d) => d !== c && d.on && (d.tagged === 'wait' || d.on.thing.ring)), 'a yellow one is cut down only between yellow ones, or beside the wheel');
        const { box, side, clear, shift: by } = c.berth;
        assert.ok(Math.abs(box.left - (side ? c.x + (side < 0 ? -clear - tagWide : clear) : c.x + by - tagWide / 2)) < 1, 'the tag is where its box is');
        assert.ok(c.berth.box.left >= 4 && c.berth.box.right <= 3004, 'on the screen');
        assert.ok(c.berth.side ? Math.abs(c.berth.low + c.berth.tail - (c.lifted - 22)) <= 26 : Math.abs(c.berth.tail + c.berth.shift - tagWide / 2) < 1, 'its point is by its head');
      }
      for (const d of list) if (c !== d) {
        looked++;
        if (over(c.tagBox(), trunk(d)) > 500) hides++; // a corner over a paw is nothing
        if (over(c.tagBox(), d.tagBox())) covers++;
      }
    }
  };
  const clean = (what, most = 0) => {
    assert.ok(looked > 1000 && !hides && covers / looked <= most, `${what}: ${hides} and ${covers} of ${looked}`);
    [hides, covers, looked] = [0, 0, 0];
  };
  set('rest', 'rest', 'rest', 'rest', 'rest', 'rest');
  advance(60_000, look);
  assert.ok(places.every((each) => each.cat), 'there is one on every place');
  [hides, covers, looked] = [0, 0, 0];
  const jumps = tower.pom.swings.length;
  assert.ok(jumps > 0, 'the pompom swung as they jumped up');
  let pats = 0;
  let was = null;
  const lies_ = ['house bread', 'flat bread', 'flat loaf', 'round bread', 'round loaf'];
  const watched = () => {
    look();
    const [by] = [...cats.values()].filter((c) => c.on && dangles(c.on));
    const now_ = by && by.move === `${by.coat}-bat`;
    if (now_ && !was) pats++;
    was = now_;
  };
  advance(1_500_000, watched);
  assert.ok(pats <= 40, `${pats} pats in 25 minutes`);
  for (let i = 0; i < 40 && (!pats || was || lies_.some((each) => !seen.has(each))); i++) advance(300_000, watched); // it is all by chance: until everything was there once
  clean('six at rest');
  assert.ok(pats >= 1, `now and then it gets a pat: ${pats}`);
  const swung = tower.pom.swings.length - jumps;
  assert.ok(swung >= pats && swung <= pats * 2, `and is still but for that: ${swung} ${pats}`);
  assert.equal(tower.pom.swings.at(-1)[0].at(-1).transform, 'rotate(0deg)', 'it hangs straight again');
  assert.ok(seen.has('round groom') && !seen.has('flat flop') && !seen.has('round flop'), [...seen].join());
  for (const each of lies_) assert.ok(seen.has(each), `${each}: ${[...seen].join()}`);

  const curls = vm.runInContext('curls', context);
  const again = Array.from({ length: 2000 }, () => curls({ coat: 'tabby', curl: 'tabby-loaf' })).filter((each) => each === 'tabby-loaf').length;
  assert.ok(again > 450 && again < 750, `it seldom lies the same way twice: ${again} of 2000`);
  assert.ok(!seen.has('house loaf'), 'the long one does not go into the house');
  const air = [...puffs].map((each) => Number(each.split(' ')[1])).sort();
  assert.ok(air.length === 4 && air[0] === 1 && air[3] > 1.01 && air[3] < 1.03, `it breathes: ${air}`);

  // One that waits for you goes to the highest place where it can sit.
  set('rest', 'wait', 'rest', 'rest', 'rest', 'rest');
  advance(40_000, look);
  const calls_ = cats.get('s1');
  assert.deepEqual([calls_.on, calls_.up], [places[4], places[4].up]);
  // Dropped into the hammock it lies there, and its tag says what it did.
  set();
  advance(45_000, look);
  set('work', 'wait');
  advance(20_000, check);
  for (const [id, state, ...where] of [['s1', 'wait', places[5], places[1]], ['s0', 'work', places[5]]]) {
    for (const place of where) {
      const cat = cats.get(id);
      heard.point({ payload: { x: cat.x, y: floor - 8 - cat.up - 20 } });
      stage.heard.pointerdown(press(cat.x, floor - 8 - cat.up - 20));
      advance(300, check);
      assert.ok(!cat.veil, 'in hand nothing is in front of it');
      stage.heard.pointermove(hand(tower.x + place.dx + cat.hung.neck[0] - cat.hung.by, place.up + 10 + cat.hung.tall - cat.hung.over));
      advance(800, check);
      assert.ok(vm.runInContext('lit', context) === place, 'that place is lit');
      if (place === places[5]) { // and past the pompom on its way
        const swings = tower.pom.swings.length;
        for (const dx of [100, 60, 20, -20]) {
          stage.heard.pointermove(hand(tower.x + tower.dangles.x + dx, tower.dangles.up - 75 + cat.hung.tall - cat.hung.over));
          advance(200, check);
        }
        assert.ok(tower.pom.swings.length > swings, 'it swings when a cat is carried past it');
        stage.heard.pointermove(hand(tower.x + place.dx + cat.hung.neck[0] - cat.hung.by, place.up + 10 + cat.hung.tall - cat.hung.over));
        advance(800, check);
      }
      stage.heard.pointerup({});
      heard.point({ payload: null });
      advance(8_000, look);
      assert.ok(cat.on === place, `put into the ${place.sort} it is there`);
      assert.ok(/-(loaf|bread|sleep)/.test(cat.move), `it lies in the ${place.sort}: ${cat.move}`);
      assert.equal(cat.tagged, state);
    }
  }
  // Called to a game from there, nothing of the tower is in front of it any more.
  const lies = cats.get('s0');
  assert.ok(lies.veil);
  lies.tease(now);
  assert.ok(!lies.veil && !lies.el.classList.contains('onto'));
  // By itself it goes to neither of the two.
  set();
  advance(45_000, look);
  set('wait', 'wait', 'wait', 'wait', 'work', 'work');
  advance(60_000, () => { look(); for (const c of cats.values()) assert.ok(!c.on?.lies); });

  // As the user has it: by the right edge, and the wheel next to it.
  shift(tower, vm.runInContext('inside', context)(tower, 3008));
  shift(wheel, tower.x - 211);
  untangled();
  assert.ok(tower.x + tower.w / 2 <= 3008 && tower.x - wheel.x >= (tower.w + wheel.w) / 2, 'they do not stand in each other');
  let cut = 0;
  for (const states of [['run', 'wait', 'rest', 'rest', 'rest', 'rest'], ['run', 'wait', 'wait', 'rest', 'rest', 'rest'], ['run', 'rest', 'rest', 'rest', 'rest', 'rest'], ['run', 'work', 'work', 'wait', 'work', 'rest'], ['run', 'wait', 'wait', 'wait', 'rest', 'rest']]) {
    set();
    advance(45_000, look);
    set(...states);
    advance(40_000, look);
    [hides, covers, looked] = [0, 0, 0];
    advance(120_000, look);
    clean(states.join(), states.filter((each) => each === 'wait').length > 2 ? 0.03 : 0); // three yellow ones that may not be cut down hardly fit
  }
  // Nothing is left but to cut a tag down: the wheel in front of the tower, on purpose.
  shift(wheel, tower.x - 150);
  set('run', 'wait', 'wait', 'rest', 'rest', 'rest');
  advance(60_000, check);
  let short = null;
  advance(300_000, () => { look(); short ||= [...cats.values()].find((c) => c.berth?.terse); if (short) cut++; });
  assert.ok(cut, 'one is cut down');
  assert.ok(past, 'somebody came past the pompom');
  set('run', 'wait', 'wait', 'wait', 'rest', 'rest');
  advance(150_000, look); // the yellow ones are not
  set('run', 'wait', 'wait', 'rest', 'rest', 'rest');
  advance(60_000, look);
  for (let i = 0; i < 4000 && !short.berth?.terse; i++) advance(100, check);
  assert.ok(short.tag.classList.contains('terse') && short.tag.offsetHeight === 26);
  const { x, up } = short;
  const [{ i: where }] = [short.berth];
  heard.point({ payload: { x, y: floor - 8 - up - 20 } });
  advance(200, check);
  assert.ok(!short.berth.terse && short.berth.open && short.el.classList.contains('open') && !short.tag.classList.contains('terse'), 'all of it is there under the pointer');
  assert.equal(short.berth.i, where, 'where it was');
  advance(3_000, check);
  assert.ok(short.berth.open, 'for as long as the pointer is there');
  heard.point({ payload: null });
  advance(200, check);
  assert.ok(!short.berth.open && !short.el.classList.contains('open'));

  // Where the narrower one stood by the edge the wider one still is on the screen.
  for (const kind of ['wheel', 'tower']) heard.thing({ payload: kind });
  vm.runInContext("put", context).tower.at = 145;
  vm.runInContext("put", context).wheel.at = 356;
  for (const kind of ['wheel', 'tower']) heard.thing({ payload: kind });
  const [t2, w2] = ['tower', 'wheel'].map((kind) => pieces.get(kind));
  assert.ok(t2.x + t2.w / 2 <= 3008 && Math.abs(t2.x - w2.x) >= (t2.w + w2.w) / 2, `${t2.x} ${w2.x}`);
  for (const kind of ['wheel', 'tower']) heard.thing({ payload: kind });
  for (const name of Object.keys(newTower)) delete PROPS[name];
  PROPS['prop-tower'] = old;
  for (const kind of stood) heard.thing({ payload: kind });
  heard.seats();
  send();
  advance(45_000, check);
  for (const name of breads) {
    delete TAKES[name];
    unread_(`${name}-flow`);
    delete MOVES[`${name}-flow`];
  }
  window.innerWidth = 1600;
  vm.runInContext('reseat()', context);
  tagWide = 120;
  send('work', 'wait');
  advance(15_000, check);
}

{ // Let go high up, or hurled, a cat tips over, falls on its back, turns round and lands on its feet, where it would
  // have come down without all that. From lower down, and onto the furniture, it comes as it always did.
  const [TAKES, TIPS, HIGH] = ['TAKES', 'TIPS', 'HIGH'].map((name) => vm.runInContext(name, context));
  const mine = Object.keys(films).filter((name) => /^(tabby|calico|cheese|tuxedo)-flip-flow$/.test(name));
  assert.equal(mine.length, 4);
  for (const name of mine) MOVES[name] = films[name];
  heard.cats({ payload: [] });
  advance(20_000);
  window.innerWidth = 2400;
  vm.runInContext('reseat()', context);
  heard.seats();
  const kinds = [...pieces.keys()];
  for (const kind of kinds) heard.thing({ payload: kind });
  send('wait', 'wait', 'wait', 'wait');
  advance(30_000, check);
  const shift = (el, what) => Number(new RegExp(`${what}\\((-?[\\d.]+)`).exec(el.style.transform || '')?.[1] ?? 0);
  /* Takes the cat up, brings it `high` up, moves the hand by `by` a frame, lets go, and looks at it until it is down.
     Of the ways to come down it is given this one. */
  const fly = (cat, high, by = [0, 0], n = 12, way = 'flip') => {
    const x = cat.where(now);
    heard.point({ payload: { x, y: floor - 30 } });
    stage.heard.pointerdown(press(x, floor - 30));
    advance(300, check);
    for (let i = 1; i <= 20; i++) { stage.heard.pointermove(hand(x, 22 + (high * i) / 20)); advance(16, check); }
    advance(900, check);
    const film = `${cat.coat}-flip-flow`;
    if (cat.hung) assert.ok(vm.runInContext('kept', context)().has(film), 'its picture is here while it is in hand');
    if (by[0] || by[1]) for (let i = 1; i <= n; i++) { stage.heard.pointermove(hand(x + by[0] * i, 22 + high + by[1] * i)); advance(16, check); }
    const at = cat.where(now);
    vm.runInContext(`bag = ['${way}']; fellLast = null`, context);
    stage.heard.pointerup({});
    heard.point({ payload: null });
    const air = cat.hung?.air && { ...cat.hung.air }; // as it leaves the hand
    const seen_ = [];
    let last = null;
    for (let t = 0; t < 3_000 && cat.hung; t += 8) {
      const a = cat.hung.air;
      const m = MOVES[cat.move];
      const side = cat.flip ? -1 : 1;
      const drawnAt = cat.x + (a.down == null ? shift(cat.grip, 'translate') : shift(cat.grip, 'translateX')) + m.mid[cat.frame][0] * side; // its middle
      const turned_ = Number(/rotate\((-?[\d.]+)rad/.exec(cat.grip.style.transform)?.[1] ?? 0);
      seen_.push({ t: a.t, down: a.down, move: cat.move, frame: cat.frame, at: drawnAt, turned: turned_, under: /scale\([\d.]+,-/.test(cat.grip.style.transform), high: a.ch, vx: a.vx, shade: cat.x + shift(cat.shade, 'translateX') });
      last = { flip: cat.flip, tag: cat.lifted };
      advance(8, check);
    }
    assert.ok(!cat.hung, 'it is down');
    assert.ok(!cat.grip.style.transform && !cat.shade.style.transform, 'and nothing of it is left');
    return { air, seen: seen_, at, film, last };
  };
  let rolls = 0;
  for (const cat of [...cats.values()]) for (const [high, by, how] of [[200, [0, 0], 'high'], [260, [0, 0], 'high'], [120, [18, 3], 'right'], [120, [-18, 3], 'left'], [150, [0, 20], 'up'], [20, [0, 0], 'low'], [60, [0, 0], 'low']]) {
    heard.seats(); // everybody at a seat of its own, or another one is taken
    advance(15_000, check);
    const from = cat.x;
    const { air, seen, film } = fly(cat, high, by);
    const { phases, mid, low } = films[film];
    const what = `${cat.coat} ${how} ${high}`;
    if (how === 'low') {
      assert.ok(!air.flip && seen.every((each) => each.move === `${cat.coat}-fall`), `${what}: as it always did`);
      assert.ok(air.long <= HIGH);
      continue;
    }
    assert.ok(air.flip, `${what}: ${air.long.toFixed(2)} s in the air`);
    rolls++;
    const up = seen.filter((each) => each.down == null);
    const tips = up.filter((each) => each.t < TIPS[0]);
    const turns = up.filter((each) => each.t >= TIPS[0]);
    assert.ok(tips.length > 3 && tips.every((each) => each.move === `${cat.coat}-fall` && each.frame === 0), `${what}: first it tips over`);
    assert.ok(Math.abs(tips.at(-1).turned) > 0.9 && Math.sign(tips.at(-1).turned) === (cat.hung ? 0 : air.side), `${what}: its head goes the way it faces`);
    assert.ok(turns.every((each) => each.move === film && each.turned === 0), `${what}: then the film has it, and nothing is turned`);
    const frames = turns.map((each) => each.frame).filter((frame, i, all) => frame !== all[i - 1]);
    const first = frames.findIndex((frame) => !phases.back.includes(frame));
    const back = frames.slice(0, first);
    assert.ok(back.length >= 1 && back.at(-1) === phases.back.at(-2), `${what}: on its back up to the frame it can turn from: ${back}`);
    assert.ok(back.every((frame, i) => !i || frame === (back[i - 1] + 1) % phases.back.length), `${what}: ${back}`);
    assert.deepEqual(frames.slice(first), [...phases.twist, ...phases.reach], `${what}: every frame of the turn, and it is done in the air`);
    const paws_ = turns.at(-1).high - (mid[phases.reach.at(-1)][1] - low[phases.reach.at(-1)]);
    assert.ok(paws_ > -1 && paws_ < 25, `${what}: its paws are down as it is: ${paws_}`);
    const ground = seen.filter((each) => each.down != null).map((each) => each.frame).filter((frame, i, all) => frame !== all[i - 1]);
    assert.deepEqual(ground, [...phases.land], `${what}: it goes down on its feet and sits up: ${ground}`);
    // Its middle never jumps, and where it sits in the end is where every other picture has it.
    for (let i = 1; i < seen.length; i++) {
      const [a, b] = [seen[i - 1], seen[i]];
      const most = 6 + Math.abs(a.vx) * 0.018 + (b.down != null ? Math.abs(mid[b.frame][0] - (a.down != null ? mid[a.frame][0] : 0)) : 0);
      assert.ok(Math.abs(b.at - a.at) <= most, `${what}: from ${a.move} ${a.frame} to ${b.frame} it jumps by ${(b.at - a.at).toFixed(1)}`);
      assert.ok(Math.abs(b.shade - b.at) <= 9, `${what}: its shade is ${(b.shade - b.at).toFixed(1)} beside it in ${b.frame}`);
    }
    assert.ok(Math.abs(seen.at(-1).at - cat.home) <= 2.5 || how === 'right' || how === 'left' || cat.place, `${what}: it sits at ${seen.at(-1).at} and its seat is at ${cat.home}`);
    if (how === 'high' || how === 'up') assert.ok(Math.abs(cat.home - from) <= 4, `${what}: let straight down it stands where it stood: ${cat.home - from}`);
    if ((how === 'right' && from < 1_800) || (how === 'left' && from > 600)) assert.ok((cat.home - from) * (how === 'left' ? -1 : 1) > 60, // and not back from the edge
      `${what}: ${cat.home - from}`);
  }
  assert.equal(rolls, 20);
  // The other ways to come down from high up: as from low down, head over heels, and whirling about its own length.
  const over = new Set(); // how many times, and which way
  const whole = (rad) => Math.abs(rad / (2 * Math.PI) - Math.round(rad / (2 * Math.PI)));
  for (const cat of [...cats.values()]) for (const [way, high, by, how] of [
    ['plain', 260, [0, 0], 'high'], ['spins', 200, [0, 0], 'high'], ['spins', 260, [0, 0], 'high'], ['spins', 260, [0, 0], 'high'], ['spins', 150, [0, 20], 'up'], ['spins', 120, [18, 3], 'thrown'],
    ['whirl', 200, [0, 0], 'high'], ['whirl', 260, [0, 0], 'high'], ['whirl', 150, [0, 20], 'up'],
  ]) {
    heard.seats();
    advance(15_000, check);
    const from = cat.x;
    const { air, seen, film } = fly(cat, high, by, 12, way);
    const { phases, mid, low } = films[film];
    const what = `${cat.coat} ${way} ${how} ${high}`;
    if (how !== 'thrown') assert.ok(Math.abs(cat.home - from) <= 4, `${what}: let straight down it stands where it stood: ${cat.home - from}`);
    if (way === 'plain') {
      assert.ok(!air.flip && air.long > HIGH && seen.every((each) => each.move === `${cat.coat}-fall` && !each.under), `${what}: as from low down`);
      continue;
    }
    assert.ok(air.flip.way === way && air.flip.turns >= 1, `${what}: ${air.flip.way} ${air.flip.turns} in ${air.long.toFixed(2)} s`);
    const up = seen.filter((each) => each.down == null);
    const turns = up.filter((each) => each.move === film);
    assert.ok(turns.length > 20 && turns.at(-1).turned === 0 && !turns.at(-1).under, `${what}: it is upright before it is down`);
    const paws_ = turns.at(-1).high - (mid[phases.reach.at(-1)][1] - low[phases.reach.at(-1)]);
    assert.ok(paws_ > -1 && paws_ < 25, `${what}: its paws are down as it is: ${paws_}`);
    const frames = turns.map((each) => each.frame).filter((frame, i, all) => frame !== all[i - 1]);
    assert.deepEqual(frames.slice(-phases.reach.length), [...phases.reach], `${what}: it reaches for the ground: ${frames}`);
    assert.deepEqual(seen.filter((each) => each.down != null).map((each) => each.frame).filter((frame, i, all) => frame !== all[i - 1]), [...phases.land], `${what}: and goes down on its feet`);
    for (let i = 1; i < seen.length; i++) {
      const [a, b] = [seen[i - 1], seen[i]];
      const most = 6 + Math.abs(a.vx) * 0.018 + (b.down != null ? Math.abs(mid[b.frame][0] - (a.down != null ? mid[a.frame][0] : 0)) : 0);
      assert.ok(Math.abs(b.at - a.at) <= most, `${what}: from ${a.move} ${a.frame} to ${b.frame} it jumps by ${(b.at - a.at).toFixed(1)}`);
    }
    if (way === 'spins') {
      const first = turns[0].turned;
      const last = turns.filter((each) => each.turned).at(-1).turned;
      assert.ok(whole(last) < 0.03, `${what}: the last turn is a whole one: ${last}`);
      assert.ok(Math.abs(Math.round(last / (2 * Math.PI))) === air.flip.turns && Math.abs(last - first) > 2 * Math.PI * (air.flip.turns - 0.45), `${what}: ${first} to ${last}, ${air.flip.turns} times`);
      const steps = turns.filter((each) => each.turned).map((each, i, all) => (i ? each.turned - all[i - 1].turned : 0)).slice(1);
      assert.ok(steps.every((by_) => Math.sign(by_) === Math.sign(last) || !by_) && steps.every((by_) => Math.abs(by_) < 0.75), `${what}: it goes on turning the same way: ${Math.max(...steps.map(Math.abs))}`);
      assert.ok(turns.every((each) => !each.under), what);
      over.add(Math.sign(last) * air.side * air.flip.turns);
    } else {
      const halves = turns.filter((each, i) => i && each.under !== turns[i - 1].under).length;
      assert.equal(halves, (air.flip.turns - 0.5) * 2, `${what}: once on its back for every time it goes round`);
      if (how === 'high') {
        const still_ = seen.filter((each) => each.t < air.wait);
        assert.ok(air.wait > 0.1 && still_.length > 8 && still_.every((each) => each.high === still_[0].high && each.move === `${cat.coat}-fall`), `${what}: first it hangs in the air`);
      } else assert.equal(air.wait, 0, `${what}: thrown, it does not stop`);
    }
  }
  assert.ok([...over].some((n) => n > 0) && [...over].some((n) => n < 0) && [...over].some((n) => Math.abs(n) > 1), `forwards and backwards, once and more: ${[...over]}`);
  { // Nobody comes down the way the last one did, and all of them come round.
    const had = vm.runInContext('bag = []; fellLast = null; Array.from({ length: 200 }, wayDown)', context);
    assert.ok(had.every((way, i) => !i || way !== had[i - 1]), 'never the same twice running');
    const counts = Object.fromEntries(['plain', 'flip', 'spins', 'whirl'].map((way) => [way, had.filter((each) => each === way).length]));
    assert.ok(Object.values(counts).every((n) => n >= 25) && counts.flip < 70, JSON.stringify(counts));
  }
  // Hurled from no great height there is less time, and it is enough; let go there it is not.
  const one = [...cats.values()][1];
  heard.seats();
  advance(15_000, check);
  const hurled = fly(one, 80, [-22, 0]);
  assert.ok(hurled.seen.filter((each) => each.move === `${one.coat}-fall`).every((each) => each.frame === 0), 'and it tips over in the one frame');
  assert.ok(hurled.air.flip && hurled.air.long < HIGH && hurled.air.vx < -650, `${hurled.air.long.toFixed(2)} s, ${Math.round(hurled.air.vx)} points a second`);
  advance(15_000, check);
  heard.seats();
  advance(15_000, check);
  const placed = fly(one, 80);
  assert.ok(!placed.air.flip && placed.air.long < HIGH, `${placed.air.long.toFixed(2)} s`);
  { // Thrown, a cat can be caught out of the air, as often as one likes, and thrown on from there.
    const luck = vm.runInContext('[seed, bag, fellLast]', context); // this round leaves the others' luck alone
    const lets = () => calls.grab.at(-1);
    const middle = (a) => ({ x: a.cx, y: floor - 8 - a.ch });
    const swings = [];
    for (const cat of cats.values()) for (const [high, by, wait] of [[120, [18, 6], 150], [120, [-18, 6], 250], [200, [0, 18], 350], [60, [12, 14], 90]]) {
      heard.seats();
      advance(15_000, check);
      const x = cat.where(now);
      const what = `${cat.coat} ${high} ${by}`;
      const toss = (from, up) => {
        for (let i = 1; i <= 10; i++) { stage.heard.pointermove(hand(from + by[0] * i, up + by[1] * i)); advance(16, check); }
        stage.heard.pointerup({});
        assert.ok(cat.hung.air && !cat.held, `${what}: it flies`);
        assert.ok(calls.air.at(-1).ms > cat.hung.air.long * 1000, `${what}: the other side follows the pointer meanwhile`);
      };
      heard.point({ payload: { x, y: floor - 30 } });
      stage.heard.pointerdown(press(x, floor - 30));
      for (let i = 1; i <= 20; i++) { stage.heard.pointermove(hand(x, 22 + (high * i) / 20)); advance(16, check); }
      advance(300, check);
      toss(x, 22 + high);
      for (let again = 0; again < 3; again++) {
        heard.point({ payload: { x: cat.hung.air.cx + (cat.hung.air.cx > 1200 ? -700 : 700), y: 20 } });
        assert.ok(!lets().on, `${what}: far from it clicks go through`);
        advance(wait, check);
        const a = cat.hung.air;
        assert.ok(a.down == null, `${what}: it is still in the air`);
        const { x: mx, y: my } = middle(a);
        heard.point({ payload: { x: mx + 30, y: my + 30 } });
        assert.ok(lets().on && !lets().carrying, `${what}: near it the strip takes them`);
        const [was, vx] = [[a.cx, a.ch], a.vx];
        // The other button does nothing to it, and nor does a press that is far off.
        stage.heard.contextmenu({ clientX: mx, clientY: my, preventDefault() {} });
        assert.ok(cat.hung.air === a && !vm.runInContext('menu', context), `${what}: no menu up there`);
        down(press(mx + 200 * (mx > 1200 ? -1 : 1), my));
        assert.ok(cat.hung.air === a, `${what}: a press beside it does not catch it`);
        stage.heard.pointerup({});
        down(press(mx + 30, my + 30));
        assert.ok(cat.held && cat.hung && !cat.hung.air && lets().carrying, `${what}: caught, at once`);
        const h = cat.hung;
        assert.equal(cat.move, h.hangs, what);
        assert.ok(Math.abs(h.nx + h.r[0] - was[0]) < 1 + Math.abs(vx) * 0.02 && Math.abs(h.nh - h.r[1] - was[1]) < 45, `${what}: it hangs where it flew: ${[h.nx + h.r[0] - was[0], h.nh - h.r[1] - was[1]].map(Math.round)}`);
        assert.ok(!cat.shade.style.transform && cat.hung.bands.length, what);
        let wide = 0;
        advance(120, () => { check(); wide = Math.max(wide, Math.abs(h.lean)); });
        swings.push([Math.abs(vx), wide]);
        advance(600, check);
        const within = vm.runInContext('within', context);
        assert.ok(Math.abs(h.nx - h.neck[0] - within(mx + 30 - h.neck[0])) <= 16, `${what}: it came to the hand: ${Math.round(h.nx - mx - 30)}`);
        if (again < 2) toss(mx + 30, over_(my + 30));
      }
      // Put down where it was caught, that is its seat.
      stage.heard.pointermove(hand(700, 20));
      advance(900, check);
      stage.heard.pointerup({});
      heard.point({ payload: null });
      const { place, hung: { air } } = cat;
      advance(3_000, check);
      assert.ok(!cat.hung && !cat.held, what);
      assert.ok(place || vm.runInContext('aside', context)(air.cx - air.off) === cat.home, `${what}: it stays where it was put: ${cat.home}`);
      assert.ok(!cat.grip.style.transform && !cat.spine, `${what}: and nothing of all that is left`);
    }
    assert.ok(swings.some(([, wide]) => wide > 0.15), `it swings with the speed it had: ${swings.map(([, w]) => w.toFixed(2))}`);
    // One that is let straight down may be caught as well; one that is put on the furniture is as good as there.
    assert.ok(!vm.runInContext('flown', context)(700, 400), 'nobody is in the air now');
    context.luck = luck;
    vm.runInContext('[seed, bag, fellLast] = luck', context);
  }
  // Its picture did not come in time: it falls without.
  advance(15_000, check);
  {
    const film = `${one.coat}-flip-flow`;
    const x = one.where(now);
    stage.heard.pointerdown(press(x, floor - 30));
    advance(300, check);
    for (let i = 1; i <= 20; i++) { stage.heard.pointermove(hand(x, 22 + 10 * i)); advance(16, check); }
    advance(900, check);
    vm.runInContext('seen', context).delete(film);
    stage.heard.pointerup({});
    assert.ok(one.hung.air && !one.hung.air.flip && one.hung.air.long > HIGH);
    advance(3_000, check);
    vm.runInContext('seen', context).add(film);
  }
  // Onto the furniture it is put, from however high.
  heard.thing({ payload: 'tower' });
  advance(60_000, check);
  {
    const tower = pieces.get('tower');
    const place = tower.places[0];
    if (place.cat) { const { cat } = place; vm.runInContext('vacate', context)(cat); }
    const x = one.x;
    stage.heard.pointerdown(press(x, floor - 30 - one.up));
    advance(300, check);
    stage.heard.pointermove(hand(tower.x + place.dx + one.hung.neck[0] - one.hung.by, place.up + 60 + one.hung.tall - one.hung.over));
    advance(900, check);
    const lit = vm.runInContext('lit', context);
    stage.heard.pointerup({});
    if (lit) assert.ok(one.hung.air.place === lit && !one.hung.air.flip, 'it is put there');
    assert.ok(lit, 'over a place');
    advance(20_000, check);
  }
  heard.thing({ payload: 'tower' });
  advance(20_000, check);
  for (const kind of kinds) heard.thing({ payload: kind });
  send();
  advance(20_000);
  for (const name of mine) { unread_(name); delete MOVES[name]; }
}

{ // They walk: in and out, and now and then a little way from their seat and back when they rest.
  const stood = ['wheel', 'tower'].filter((kind) => pieces.has(kind));
  for (const kind of stood) heard.thing({ payload: kind });
  send();
  advance(45_000, check);
  assert.equal(cats.size, 0);
  const [TAKES, REEL, BODY, taken, blocks, reseat] = ['TAKES', 'REEL', 'BODY', 'taken', 'blocks', 'reseat'].map((name) => vm.runInContext(name, context));
  const mine = Object.keys(films).filter((name) => /^(tabby|calico|cheese|tuxedo)-(walk|trot|chase|groom)-flow$/.test(name));
  assert.equal(mine.length, 16);
  const had = Object.fromEntries(mine.map((name) => [name, [MOVES[name], TAKES[name.replace('-flow', '')]]]));
  for (const name of mine) [MOVES[name], TAKES[name.replace('-flow', '')]] = [films[name], [name]];
  const walking = (c) => c.move.endsWith('-walk-flow') && c.step?.to != null;
  const been = new Map(); // where each was, and in which step
  let strode = 0;
  const look = () => {
    check();
    for (const c of cats.values()) {
      const x = c.where(now);
      if (c.step?.to != null) assert.equal(c.up, 0, `${c.coat} walks on the ground`);
      const last = been.get(c);
      if (last && last.step === c.step && walking(c) && now > last.at) {
        const pace = (Math.abs(x - last.x) / (now - last.at)) * REEL;
        assert.ok(Math.abs(pace - MOVES[c.move].by) < 0.02 || x === c.step.to, `${c.coat} walks ${pace.toFixed(2)} points a frame, and its paws ${MOVES[c.move].by}`);
        assert.equal(c.flip, c.step.to < c.from, `${c.coat} looks where it walks`);
      }
      const drawn_ = Number(/translate3d\(([-\d.]+)px/.exec(c.el.style.transform)[1]);
      if (walking(c) && c.dur) {
        const { by, n } = MOVES[c.move];
        assert.equal(c.el.style.transition, 'none', 'it goes on with its frames, and not between them');
        assert.ok(Math.abs(drawn_ - x) <= 2 * by + 0.5, `${c.coat} is drawn at ${drawn_} and is at ${x}`);
        if (last && last.step === c.step) {
          const on = (c.frame - last.frame + n) % n;
          assert.ok(Math.abs(Math.abs(drawn_ - last.drawn_) - on * by) <= 0.51 || Math.abs(drawn_ - c.step.to) <= 0.5, `${c.coat}: ${on} frames on and ${drawn_ - last.drawn_} points, its paws slide`);
          if (on) strode++;
        }
      } else if (c.step && c.step.to == null && !c.on && !c.up && !c.arc && !c.held && !c.busy && !c.queued) assert.ok(Math.abs(drawn_ - x) <= 0.5, `${c.coat} is drawn where it stopped`);
      been.set(c, { x, at: now, step: c.step, drawn_, frame: c.frame });
    }
  };
  // In from the right edge, from out of sight, the last of the way at a walk: whatever its session does.
  window.innerWidth = 1600;
  reseat();
  heard.seats();
  for (const state of ['work', 'rest', 'wait']) {
    send(state, state, state, state, state, state);
    const came = new Map([...cats.values()].map((c) => [c, { from: c.where(now), walked: 0 }]));
    for (const [c, { from }] of came) assert.ok(from >= 1600 + 108 && !c.body.classList.contains('out') && c.comes, `${c.coat} comes in at ${from}`);
    assert.equal(new Set([...came.values()].map(({ from }) => from)).size, 6, 'one after another');
    let late = 0;
    for (let t = 0; t < 12_000 && [...came.keys()].some((c) => c.comes); t += 50) {
      const before = new Map([...cats.values()].map((c) => [c, c.where(now)]));
      advance(50, look);
      late = t;
      for (const [c, x] of before) {
        if (!c.comes) continue;
        assert.ok(c.where(now) <= x && c.where(now) >= c.home, 'straight to its seat');
        if (walking(c)) came.get(c).walked += x - c.where(now);
      }
    }
    assert.ok(late < 9_000, `the last is there after ${late} ms`);
    for (const [c, { walked }] of came) assert.ok(!c.comes && walked > 130 && walked < 245, `${c.coat} walked ${Math.round(walked)} points of it`);
    // And out by it: it sets off at a walk, and runs when the way is long.
    advance(3_000, look);
    const leaving = [...cats.values()].map((c) => ({ c, from: c.where(now), first: null, moves: new Set() }));
    send();
    for (let t = 0; t < 12_000 && cats.size; t += 50) {
      advance(50, look);
      late = t;
      for (const each of leaving) if ([...cats.values()].includes(each.c)) {
        assert.ok(!each.c.body.classList.contains('out'), 'nobody fades');
        if (!each.c.queued) each.first ||= each.c.move;
        each.moves.add(each.c.move.split('-')[1]);
        each.to = each.c.where(now);
      }
    }
    assert.ok(!cats.size && late < 11_000, `all gone after ${late} ms`);
    for (const { c, from, moves, to } of leaving) {
      assert.ok(moves.has('walk') && to > 1600 + 60, `${c.coat} walks out: ${[...moves]}, last seen at ${Math.round(to)}`);
      assert.equal(moves.has('trot') || moves.has('chase'), 1600 + 112 - from > 240, `${c.coat} runs only if it is far: ${[...moves]} from ${from}`);
    }
  }
  // Its seat is put elsewhere while it comes: it goes there.
  send('work');
  advance(2_500, look);
  window.innerWidth = 1540;
  reseat();
  advance(9_000, look);
  assert.ok([...cats.values()].every(seatOf), 'it is at the seat as it is now');
  window.innerWidth = 1600;
  reseat();
  send();
  advance(15_000, look);

  // At rest: up, to a free spot beside the seat, a while there, and back. All of them like that as much as each other here.
  const rounds = (minutes, each = () => {}) => {
    const trips = [];
    const open = new Map();
    for (let t = 0; t < minutes * 1200; t++) {
      advance(50, look);
      for (const c of cats.values()) {
        const off = Math.abs(c.where(now) - c.home);
        if (c.place || c.up || c.arc) open.delete(c); // it goes up there, or comes down
        else if (off > 3 && !open.has(c) && c.did === `${c.coat}-walk`) open.set(c, { c, far: 0, sat: 0, washed: false, since: now, moves: new Set() });
        const trip = open.get(c);
        if (!trip) continue;
        if (off <= 3) {
          trips.push({ ...trip, ms: now - trip.since });
          open.delete(c);
          continue;
        }
        trip.far = Math.max(trip.far, off);
        trip.moves.add(c.move);
        if (c.step.to == null) {
          trip.sat += 50;
          assert.ok(vm.runInContext('kept', context)().has(`${c.coat}-walk-flow`), 'the picture it goes back in stays read');
        }
        for (const other of cats.values()) if (other !== c && !other.place) assert.ok(Math.abs(other.home - c.where(now)) >= Math.min(BODY, Math.abs(other.home - c.home)) - 1, `${c.coat} does not walk into ${other.coat}`);
        assert.ok(!blocks(taken(), c.where(now)), `${c.coat} does not walk in front of the furniture`);
        assert.ok(c.where(now) >= 115 && c.where(now) <= window.innerWidth - 115, `${c.coat} does not walk to the edge`);
        each(c, trip);
      }
    }
    return trips;
  };
  send('rest', 'rest', 'rest', 'rest');
  for (const cat of cats.values()) cat.self.nature = 'tease';
  advance(12_000, look);
  const trips = rounds(120); // in one hour they may all have been short ones
  assert.equal(new Set(trips.map(({ c }) => c.coat)).size, 4, 'all four do it');
  assert.ok(trips.length >= 16 && trips.length <= 160, `${trips.length} times in two hours, the four of them`);
  for (const { c, far, sat, moves, ms } of trips) {
    assert.ok(far >= 57 && far <= 231 && sat >= 2_400 && sat < 23_000 && ms < 34_000, `${c.coat}: ${Math.round(far)} points, sat for ${sat} ms, back after ${ms}`);
    assert.deepEqual([...moves].map((name) => name.split('-')[1]).filter((name) => !['walk', 'groom'].includes(name)), [], 'empty-handed, and in no hurry');
  }
  assert.ok(trips.some(({ sat }) => sat > 12_000) && trips.some(({ sat }) => sat < 7_000), 'some wash themselves there and some do not');

  // Asked for on the way it hurries back; the strip changes, and it finds its seat.
  const out_ = (c) => c.state === 'rest' && walking(c) && Math.abs(c.where(now) - c.home) > 50;
  const astray = (what = out_) => {
    for (let i = 0; i < 60_000 && ![...cats.values()].some(what); i++) advance(50, look);
    return [...cats.values()].find(what);
  };
  for (let i = 0; i < 4; i++) {
    const c = astray();
    assert.ok(c, 'somebody is out');
    const id = [...cats].find(([, each]) => each === c)[0];
    heard.cats({ payload: [0, 1, 2, 3].map((n) => session(`s${n}` === id ? 'wait' : 'rest', n)) });
    advance(100, look);
    assert.ok(!c.move.includes('walk'), `${c.coat} does not walk now: ${c.move}`);
    for (let t = 0; t < 4_000 && !seatOf(c); t += 50) advance(50, look);
    assert.ok(seatOf(c), `${c.coat} is back`);
    send('rest', 'rest', 'rest', 'rest');
  }
  for (const sits of [false, true]) {
    const gone_ = astray(sits ? (c) => c.step.to == null && Math.abs(c.where(now) - c.home) > 50 : out_);
    const at = gone_.where(now);
    window.innerWidth = 1570; // by less than they walk, or its new seat might be where it is
    reseat();
    assert.ok(Math.abs(gone_.where(now) - at) < 1, 'it goes on from where it is');
    for (let t = 0; t < 40_000 && !seatOf(gone_); t += 50) advance(50, look);
    assert.ok(seatOf(gone_));
    window.innerWidth = 1600;
    reseat();
  }
  // Where they sit close together there is nowhere to go.
  send();
  advance(20_000, look);
  window.innerWidth = 1080;
  reseat();
  heard.seats();
  send('rest', 'rest', 'rest', 'rest', 'rest', 'rest');
  advance(12_000, look);
  assert.equal(rounds(20).length, 0);
  window.innerWidth = 1600;
  reseat();
  heard.seats();

  // The calico has her mouse only when she brings it. To her papers and to rest she goes without.
  send();
  advance(20_000, look);
  const [WORKS_, SCRIPTS] = ['WORKS', 'SCRIPTS'].map((name) => vm.runInContext(name, context));
  const she = { did: null, coat: 'calico', x: 700, home: 900, slot: 0, state: 'work' };
  const first = (steps) => steps.next().value.move;
  assert.equal(first(WORKS_.calico.find(([move]) => move === 'calico-file')[1](she)), 'calico-walk-flow');
  assert.equal(first(SCRIPTS.calico.rest({ ...she })), 'calico-walk-flow');
  assert.ok(first(SCRIPTS.calico.wait({ ...she })).startsWith('calico-fetch'), 'she brings it');
  assert.equal(first(SCRIPTS.cheese.rest({ ...she, coat: 'cheese' })), 'cheese-walk-flow');
  assert.ok(!first(SCRIPTS.cheese.wait({ ...she, coat: 'cheese' })).includes('walk'), 'it is waited for');

  // With furniture about: nobody walks in front of it, and whoever sits up there stays.
  window.innerWidth = 3008;
  reseat();
  heard.seats();
  vm.runInContext('put', context).wheel = { at: 120 + 2 * 232 }; // among the seats
  heard.thing({ payload: 'wheel' });
  send('rest', 'rest', 'rest', 'rest', 'rest', 'rest');
  advance(20_000, look);
  const wheel = pieces.get('wheel');
  assert.ok([...cats.values()].filter((c) => Math.abs(c.home - wheel.x) < wheel.w / 2 + 250).length >= 2, 'some sit beside it');
  const spots_ = () => {
    for (const c of cats.values()) for (let i = 0; i < 200; i++) {
      const x = vm.runInContext('nook', context)(c);
      if (x != null) for (const [from, to] of taken()) assert.ok(Math.max(x, c.home) <= from + 1 || Math.min(x, c.home) >= to - 1, `${c.coat} would pass the wheel from ${c.home} to ${x}`);
      assert.ok(x == null || (!blocks(taken(), x) && Math.abs(x - c.home) >= 60 && [...cats.values()].every((each) => each === c || Math.abs(each.home - x) >= BODY)), `${c.coat} from ${c.home} to ${x}`);
    }
  };
  spots_();
  assert.ok(rounds(40).length > 10);
  const next_ = [...cats].reduce((a, b) => (Math.abs(b[1].home - wheel.x) < Math.abs(a[1].home - wheel.x) ? b : a)); // the one beside the wheel, and nobody on the other side of it
  heard.cats({ payload: [session('rest', Number(next_[0].slice(1)))] });
  advance(20_000, look);
  assert.equal(cats.size, 1);
  spots_();
  heard.thing({ payload: 'wheel' });
  send();
  advance(30_000, look);

  // By the right edge with the wheel beside it, as somebody has it. Who comes to rest walks up to the tower, and who is
  // waited for runs.
  Object.assign(vm.runInContext('put', context), { tower: { at: 160 }, wheel: { at: 430 } });
  for (const kind of ['tower', 'wheel']) heard.thing({ payload: kind });
  const [tower, ring] = ['tower', 'wheel'].map((kind) => pieces.get(kind));
  send('rest', 'rest', 'rest');
  const ways = new Map([...cats.values()].map((c) => [c, new Set()]));
  const track = () => { look(); for (const [c, set] of ways) if (!c.on) set.add(c.move.split('-')[1]); };
  advance(15_000, track);
  for (const [c, set] of ways) assert.ok(c.on?.thing === tower && set.has('walk') && !c.comes, `${c.coat} walks up to it: ${[...set]}`);

  // Now and then one comes down, sits somewhere beside the furniture, and goes up to its own place again.
  const outings = (minutes) => {
    const list = [];
    const down = new Map();
    for (let t = 0; t < minutes * 1200; t++) {
      advance(50, look);
      for (const c of cats.values()) {
        const trip = down.get(c);
        if (c.place && !c.on && !trip) {
          down.set(c, { c, place: c.place, sat: 0, at: null, since: now });
          for (const other of cats.values()) if (other.on) assert.equal(vm.runInContext('nook', context)(other), null, 'one at a time');
        }
        if (!trip) continue;
        assert.equal(c.place, trip.place, 'its place is kept');
        if (c.on) {
          assert.equal(c.on, trip.place);
          list.push({ ...trip, ms: now - trip.since });
          down.delete(c);
        } else if (!c.arc && c.step.to == null && c.move.includes('-groom')) [trip.sat, trip.at] = [trip.sat + 50, c.where(now)];
      }
      assert.ok(down.size <= 1, 'one at a time');
    }
    return list;
  };
  const outs = outings(90);
  assert.ok(outs.length >= 2 && outs.length <= 60, // about eleven, by chance
    `${outs.length} times in an hour and a half, the three of them`);
  for (const { c, sat, at, ms } of outs) {
    assert.ok(sat > 2_000 && !blocks(taken(), at), `${c.coat} sat at ${at} for ${sat} ms`);
    assert.ok(ms < 45_000, `${c.coat} is up again after ${ms} ms`);
  }
  // Not past somebody who runs in the wheel, and not one that was put up there.
  heard.cats({ payload: [session('rest', 0), session('rest', 1), session('rest', 2), session('work', 3, { doing: 'run', detail: 'pnpm test' })] });
  advance(15_000, look);
  assert.ok(ring.places[0].cat?.on, 'the wheel is taken');
  for (const c of cats.values()) if (c.on?.thing === tower) for (let i = 0; i < 50; i++) assert.equal(vm.runInContext('nook', context)(c), null);
  send('rest', 'rest', 'rest');
  advance(30_000, look);
  for (let i = 0; i < 2_000 && ![...cats.values()].every((c) => c.on && !c.arc && !c.queued?.arc && c.step?.to == null); i++) advance(50, look); // and none about to jump down
  for (const c of cats.values()) c.perched = c.on;
  assert.equal(outings(30).length, 0);
  for (const c of cats.values()) c.perched = null;
  // Called while it is down, it runs back up. The tower is taken away: it goes to its seat.
  const down = () => [...cats.values()].find((c) => c.place && !c.on && !c.arc && c.step.to == null);
  for (let i = 0; i < 80_000 && !down(); i++) advance(50, look);
  const called = down();
  assert.ok(called);
  heard.cats({ payload: [0, 1, 2].map((n) => session(cats.get(`s${n}`) === called ? 'wait' : 'rest', n)) });
  advance(100, look);
  for (let i = 0; i < 120 && !called.on; i++) {
    assert.ok(!called.move.includes('walk'), `it hurries: ${called.move}`);
    advance(50, look);
  }
  assert.ok(called.on?.thing === tower);
  send('rest', 'rest', 'rest');
  for (let i = 0; i < 80_000 && !down(); i++) advance(50, look);
  const left = down();
  assert.ok(left);
  heard.thing({ payload: 'tower' });
  advance(25_000, look);
  assert.ok(seatOf(left) && !left.place, 'it has nowhere else to go');
  heard.thing({ payload: 'tower' });
  send('rest', 'rest', 'rest', 'rest', 'rest', 'rest');
  advance(20_000, look);
  assert.ok([...cats.values()].some((c) => c.on));
  send();
  advance(30_000, look);
  assert.equal(cats.size, 0, 'they jump down and leave');

  assert.ok(strode > 2_000, `${strode} frames of it were looked at`);

  // The screen becomes much narrower while one sits a little way from its seat, or walks there: it is not left outside.
  {
    const cut = { sits: 0, walks: 0 };
    for (let i = 0; i < 60 && (cut.sits < 3 || cut.walks < 3); i++) {
      window.innerWidth = 3400;
      vm.runInContext('reseat()', context);
      heard.seats();
      send('rest', 'rest', 'rest', 'rest');
      advance(40_000);
      const how = cut.sits < 3 ? 'sits' : 'walks';
      const away = () => [...cats.values()].find((c) => !c.on && !c.arc && c.x > 1_700 && (how === 'sits' ? c.step?.to == null && Math.abs(c.x - c.home) > 30 && c.move.includes('-groom') : c.step?.to != null && c.step.to !== c.home && c.move.includes('-walk')));
      for (let t = 0; t < 900_000 && !away(); t += 500) advance(500);
      const cat = away();
      if (!cat) continue;
      cut[how]++;
      window.innerWidth = 1600;
      vm.runInContext('reseat()', context);
      if (how === 'sits') assert.ok(cat.where(now) <= 1600, `${cat.coat} sits at ${cat.where(now)}`);
      let outside = 0;
      for (let t = 0; t < 30_000; t += 100) {
        advance(100);
        if (cat.where(now) > 1600) outside += 100;
      }
      assert.equal(outside, 0, `${cat.coat} was outside for ${outside} ms`);
    }
    assert.ok(cut.sits >= 3 && cut.walks >= 3, JSON.stringify(cut));
    // And those who are only coming in come in from where the edge is now, on to their new seats.
    const kinds = [...pieces.keys()];
    for (const kind of kinds) heard.thing({ payload: kind });
    assert.equal(pieces.size, 0);
    heard.cats({ payload: [] });
    advance(20_000);
    window.innerWidth = 3400;
    vm.runInContext('reseat()', context);
    send('work', 'work', 'work', 'work');
    advance(300);
    window.innerWidth = 1600;
    vm.runInContext('reseat()', context);
    for (let t = 0; t < 40_000; t += 100) {
      for (const c of cats.values()) assert.ok(c.where(now) <= 1600 + EDGE, `${c.coat} is at ${c.where(now)} after ${t} ms`);
      advance(100);
    }
    assert.ok([...cats.values()].every((c) => c.where(now) <= 1600), 'they are all in');
    for (const kind of kinds) heard.thing({ payload: kind });
    window.innerWidth = 3008;
    vm.runInContext('reseat()', context);
    heard.seats();
    advance(40_000);
  }

  // With less movement nobody walks: they are there, and they are gone. Who is on its way when that is chosen is there at once.
  heard.cats({ payload: [] });
  advance(20_000);
  send('rest', 'rest', 'work', 'wait', 'rest');
  advance(1_500);
  const gone_ = [...cats.values()].at(-1);
  send('rest', 'rest', 'work', 'wait');
  advance(100);
  assert.ok([...cats.values()].filter((c) => c.step?.to != null && c.dur > 500).length >= 4, 'they are on their way in');
  assert.ok(gone_.state === 'gone' && gone_.step.to != null, 'and one goes out again');
  heard.calm({ payload: true });
  assert.ok(gone_.body.classList.contains('out') && gone_.step.to == null, 'it fades where it is');
  advance(100, look);
  for (const c of cats.values()) assert.ok(c === gone_ || Math.abs(c.x - c.home) < 1 || c.place, `${c.coat} is where it is to be`);
  for (let i = 0; i < 3_000; i++) {
    advance(200, look);
    if (i === 100) { // a new one is at its seat at once
      send('rest', 'rest', 'work', 'wait', 'rest');
      const new_ = [...cats.values()].at(-1);
      assert.ok(!new_.comes && new_.where(now) === new_.home, 'it does not come from anywhere');
    }
    for (const c of cats.values()) assert.ok(!(c.step?.to != null && c.dur > 0), 'nobody goes anywhere');
  }
  send();
  for (const c of cats.values()) assert.ok(c.body.classList.contains('out'), `${c.coat} fades`);
  advance(1_000, look);
  assert.equal(cats.size, 0);
  heard.calm({ payload: false });
  for (const kind of ['wheel', 'tower']) heard.thing({ payload: kind });
  heard.seats();
  for (const [name, [was, takes]] of Object.entries(had)) {
    unread_(name);
    if (was) MOVES[name] = was;
    else delete MOVES[name];
    if (takes) TAKES[name.replace('-flow', '')] = takes;
    else delete TAKES[name.replace('-flow', '')];
  }
  window.innerWidth = 1600;
  reseat();
  for (const kind of stood) heard.thing({ payload: kind });
  heard.seats();
  send('work', 'wait');
  advance(15_000, check);
}

{ // In the wheel a cat walks, canters, runs flat out and stops, each coat in its own way. Whatever it does the wheel goes
  // on by as much as the paws that are down go back.
  const run = (code) => vm.runInContext(code, context);
  const luck = run('seed'); // what comes after this is to go as if this had not been
  const [TAKES, PACED, TREADS, STARTS, JOINTS, STANDS] = ['TAKES', 'PACED', 'TREADS', 'STARTS', 'JOINTS', 'STANDS'].map(run);
  const coats = ['tabby', 'calico', 'cheese', 'tuxedo'];
  const mine = coats.flatMap((coat) => ['walk-flow', 'trot-flow', 'trot-flow-2', 'chase-flow'].map((way) => `${coat}-${way}`));
  const had = Object.fromEntries(mine.map((name) => [name, [MOVES[name], TAKES[name.split('-flow')[0]]]]));
  for (const name of mine) {
    MOVES[name] = films[name];
    unread_(name);
    TAKES[name.split('-flow')[0]] = mine.filter((each) => each.split('-flow')[0] === name.split('-flow')[0]);
    assert.deepEqual([...films[name].order], [...films[name].order].map((_, i) => i), `${name}: one frame after another`);
  }
  for (const [film, pairs] of Object.entries(STARTS)) for (const [a, b] of pairs) assert.ok(a < films[`${film.split('-')[0]}-walk-flow`].n && b < films[film].n);
  for (const coat of coats) assert.ok(STANDS[coat] < films[`${coat}-walk-flow`].n);
  send();
  advance(20_000, check);
  window.innerWidth = 3000;
  run('reseat()');
  heard.seats();
  heard.thing({ payload: 'wheel' });
  const wheel = pieces.get('wheel');
  const crew = (...doing) => heard.cats({ payload: doing.map((what, i) => session(what === 'run' ? 'work' : what, i, what === 'run' ? { doing: 'run', detail: 'pnpm test' } : {})) });
  crew('work', 'work', 'work', 'work');
  advance(20_000, check);
  const share = {};
  const pace = (move) => /-(walk|trot|chase)-flow/.exec(move)[1];
  const points = (move) => MOVES[move].by || PACED[move] || TREADS[move];
  for (const [i, cat] of [...cats.values()].entries()) {
    crew(...[0, 1, 2, 3].map((k) => (k === i ? 'run' : 'work')));
    let far = 0;
    while (!(cat.on && !cat.arc) && (far += 20) < 20_000) advance(20, check);
    assert.ok(cat.on?.thing === wheel, `${cat.coat} is in the wheel`);
    const took = { walk: 0, trot: 0, chase: 0, still: 0 };
    const halves = {};
    let [was, halts, quick, over] = [null, 0, [], []];
    advance(900_000, () => {
      check();
      const at = [cat.move, cat.frame, wheel.turned || 0, wheel.ring.swings.length];
      const still = cat.step.breathes;
      took[still ? 'still' : pace(cat.move)] += 1;
      if (was) {
        const went = ((((at[2] - was[2]) * (cat.flip ? -1 : 1) + 540) % 360) + 360) % 360 - 180;
        const paws = (went * Math.PI * wheel.inner) / 180; // points
        quick.push(paws);
        const half = Math.floor((now + 5) / 500); // a beat on the border belongs to what comes after
        halves[half] = (halves[half] || 0) + paws / 12; // points in a beat, over half a second
        if (at[0] === was[0]) {
          const { n } = MOVES[at[0]];
          let frames = (at[1] - was[1] + n) % n;
          if (frames > n / 2) frames -= n;
          if (!still) assert.ok(Math.abs(paws - frames * points(at[0])) < 0.01, `${cat.coat}: ${frames} frames of ${at[0]} and ${paws} points of the wheel`);
        } else {
          over.push([was[0], was[1], at[0], at[1]]);
          assert.ok(Math.abs(paws) <= 22.1, `${paws}`);
        }
        if (at[3] > was[3]) halts++;
        if (still && cat.frame === was[1]) assert.ok(Math.abs(paws) < 0.01, 'it stands, and the wheel only swings');
      }
      was = at;
    });
    const slow = Array.from({ length: 1_790 }, (_, k) => halves[Math.floor((now + 5) / 500) - 1_795 + k] || 0);
    const most = Math.max(...slow.map((v, k) => (k ? Math.abs(v - slow[k - 1]) : 0)));
    assert.ok(most < 6, `${cat.coat} is no faster all at once: ${most.toFixed(1)}`);
    assert.ok(Math.max(...slow) > 1.7 * points(`${cat.coat}-chase-flow`) && slow.filter((v) => !v).length > 10, 'as fast as it gets, and not at all');
    assert.ok(quick.every((by) => by > -2.6), 'it never turns back but to stop');
    // From one film into another only where its legs are alike, or a frame or two from there.
    const near_ = (a, b, n) => Math.min((a - b + n) % n, (b - a + n) % n) <= 2;
    for (const [from, a, to, b] of over) {
      const [x, y] = [pace(from), pace(to)];
      const [slower, i_, faster, j_] = { walk: 0, trot: 1, chase: 2 }[x] < { walk: 0, trot: 1, chase: 2 }[y] ? [from, a, to, b] : [to, b, from, a];
      const pairs = pace(faster) === 'chase' ? JOINTS[slower] : STARTS[faster];
      assert.ok(pairs?.some(([p, q]) => near_(i_, p, MOVES[slower].n) && near_(j_, q, MOVES[faster].n)), `${from} ${a} to ${to} ${b}`);
    }
    assert.ok(over.length > 20 && halts >= 1, `${cat.coat}: ${over.length} times into another pace, ${halts} halts`);
    const all = Object.values(took).reduce((a, b) => a + b);
    share[cat.coat] = Object.fromEntries(Object.entries(took).map(([k, v]) => [k, v / all]));
    // The swing after a halt is over at once when it goes.
    far = 0;
    const before = wheel.ring.swings.length;
    while (wheel.ring.swings.length === before && (far += 20) < 600_000) advance(20, check);
    const swings = [wheel.ring.swings.at(-1), cat.grip.swings.at(-1)];
    assert.ok(swings.every((each) => each && !each.over && each[1].duration < 4_000) && /translateY\(-98px\) rotate/.test(swings[1][0][1].transform.replace(/\.\d+/g, '')), JSON.stringify(swings[1]?.[0][1]));
    advance(500, check);
    crew(...[0, 1, 2, 3].map((k) => (k === i ? 'wait' : 'work')));
    assert.ok(swings.every((each) => each.over), 'neither goes on swinging');
    advance(15_000, check);
    assert.ok(!cat.on && Math.abs(cat.where(now) - cat.home) < 90);
  }
  const line = Object.entries(share).map(([coat, each]) => `${coat} ${Object.values(each).map((v) => Math.round(v * 100)).join('/')}`).join(', ');
  console.log(`in the wheel, % at a walk, a canter, flat out and still: ${line}`);
  for (const way of ['walk', 'trot', 'chase']) assert.ok(Math.max(...coats.map((coat) => share[coat][way])) - Math.min(...coats.map((coat) => share[coat][way])) < 0.3, `at work all of them ${way} alike`);
  // When the command is over it goes on for a while and then does something else; the next one is let in.
  crew('run', 'work', 'work', 'work');
  advance(20_000, check);
  assert.ok(cats.get('s0').on?.thing === wheel);
  crew('work', 'work', 'work', 'work');
  advance(8_000, check);
  assert.ok(cats.get('s0').on?.thing === wheel, 'it goes on for a while');
  advance(17_000, check);
  assert.ok(!cats.get('s0').on, `ten seconds, and what it stands still for: ${cats.get('s0').move}`);
  // With less movement nobody is in it.
  crew('run', 'work', 'work', 'work');
  advance(20_000, check);
  assert.ok(cats.get('s0').on);
  heard.calm({ payload: true });
  advance(5_000, check);
  assert.ok(!cats.get('s0').on);
  heard.calm({ payload: false });
  heard.thing({ payload: 'wheel' });
  crew('work', 'work', 'work', 'work');
  advance(20_000, check);
  for (const [name, [was, takes]] of Object.entries(had)) {
    unread_(name);
    if (was) MOVES[name] = was;
    else delete MOVES[name];
    if (takes) TAKES[name.split('-flow')[0]] = takes;
    else delete TAKES[name.split('-flow')[0]];
  }
  window.innerWidth = 1600;
  run('reseat()');
  heard.seats();
  send('work', 'wait');
  advance(15_000, check);
  run(`seed = ${luck}`);
}

{ // The bowl: one cat at a time pours itself in, fills it, and pours itself out again. In all those pictures there is a
  // bowl already, so the one that stands there is away exactly as long as one of them is shown.
  const run = (code) => vm.runInContext(code, context);
  const luck = run('seed'); // what comes after this is to go as if this had not been
  const [reseat, TAKES] = [run('reseat'), run('TAKES')];
  const coats = ['tabby', 'calico', 'cheese', 'tuxedo'];
  const mine = coats.flatMap((coat) => ['pour-flow', 'pour-flow-end', 'bowl-flow'].map((way) => `${coat}-${way}`));
  for (const name of mine) {
    MOVES[name] = /-pour-flow$/.test(name) ? { ...films[name], fits: /^(calico|tuxedo)/.test(name) } : films[name]; // these pour themselves in, the others jump
    unread_(name);
    if (!name.endsWith('-end')) TAKES[name.replace('-flow', '')] = [name];
    const flick = MOVES[name].phases?.flick;
    assert.ok(!flick || flick.length === 8 || flick.length === 16, `${name}: its tail takes sixteen beats, however many pictures there are`);
  }
  send();
  advance(20_000, check);
  window.innerWidth = 3000;
  heard.seats();
  reseat();
  const glazed = (cat) => /-(pour|bowl)-flow/.test(cat.move);
  const bowl = () => pieces.get('bowl');
  const inIt = () => [...cats.values()].filter((c) => c.on && c.on.thing === bowl());
  const shown = []; // the pictures of the last trip: [move, frame]
  let track = null;
  const look = () => {
    check();
    if (bowl()) {
      assert.ok(inIt().length <= 1, 'one cat at a time');
      const [cat] = inIt();
      assert.equal(bowl().el.classList.contains('full'), Boolean(cat && glazed(cat)), `there is one bowl, neither two nor none: ${cat?.move}`);
      for (const each of cats.values()) {
        assert.equal(Boolean(each.sticker), glazed(each), 'the label is on the glass, whichever picture that is in');
        if (each.sticker) assert.ok(each.sticker.parent === each.body && each.body.children.indexOf(each.sticker) < each.body.children.indexOf(each.tag) && each.sticker.style.left === bowl().el.children[1].style.left);
      }
      if (cat) assert.ok(cat.place === cat.on && cat.x === bowl().x && cat.up === 0, `the cat is where the bowl is: ${cat.x} ${bowl().x} up ${cat.up} ${cat.move} busy ${cat.busy} ${cat.place === cat.on} ${cat.pours}`);
    }
    for (const c of cats.values()) if (glazed(c)) assert.ok(c.on?.thing === bowl() && c.off === -38 && !c.flip, `${c.coat}: nobody is shown in a bowl that is not there`);
    if (track && (shown.at(-1)?.[0] !== track.move || shown.at(-1)[1] !== track.frame)) shown.push([track.move, track.frame]);
  };
  const until = (what, most, done) => {
    for (let t = 0; t < most; t += 20) {
      if (done()) return t;
      advance(20, look);
    }
    assert.fail(`${what}: not within ${most} ms`);
  };
  const follow = (cat) => { track = cat; shown.length = 0; };
  const frames = (name) => shown.filter(([move]) => move === name).map(([, frame]) => frame);
  const now_ = {}; // what each session does
  const set = (more) => { Object.assign(now_, more); send(...[0, 1, 2, 3].map((i) => now_[i])); };
  const index = (cat) => Number(cat.id.slice(1));

  // It is put up from the menu: a cat that rests has a look at it at once, the others stay where they are.
  set({ 0: 'work', 1: 'work', 2: 'work', 3: 'work' });
  advance(20_000, look);
  assert.deepEqual([...cats.values()].map((c) => c.coat).sort(), [...coats].sort());
  for (const cat of cats.values()) {
    const i = index(cat);
    const { coat } = cat;
    set({ [i]: 'rest' });
    advance(6_000, look);
    follow(cat);
    heard.thing({ payload: 'bowl' });
    assert.equal(calls.things.at(-1).bowl, true, 'the menu ticks it');
    assert.ok(calls.things.at(-1).reach >= bowl().h + 90, "the pointer is followed as high as its tag");
    // It pours itself in where that was drawn for a bowl of this size, and jumps in where it was not.
    const whole = Boolean(MOVES[`${coat}-pour-flow`].fits);
    const halves = whole ? [`${coat}-pour-flow`, `${coat}-pour-flow-end`] : [`${coat}-pour-flow-end`];
    until(`${coat} goes to the bowl`, 15_000, () => cat.pours);
    if (!whole) assert.ok(shown.some(([move]) => /-leap/.test(move)) && frames(`${coat}-pour-flow-end`)[0] === 13, 'it jumps in');
    if (whole) assert.ok(Math.abs(frames(`${coat}-pour-flow`)[0]) <= 4);
    const [frames_, how] = whole ? cat.tag.swings.at(-1) : [];
    if (whole) assert.ok(/-96px/.test(frames_[0].transform) && /\(0px/.test(frames_[1].transform) && how.duration > 1000, 'its tag comes along from where it sat');
    until(`${coat} is in`, 6_000, () => !cat.pours);
    assert.deepEqual(shown.map(([move]) => move).filter((move, k, all) => /-(pour|bowl)-/.test(move) && move !== all[k - 1]), [...halves, `${coat}-bowl-flow`]);
    for (const name of halves) {
      const got = frames(name);
      assert.ok(got.at(-1) === 28 && got.every((frame, k) => !k || frame === got[k - 1] + 1), `${name}: every picture, one after the other: ${got}`);
    }
    // Its session has something to say meanwhile: it stays, and its tag is over it, all of it and in yellow.
    set({ [i]: 'wait' });
    advance(4_000, look);
    assert.equal(cat.move, `${coat}-bowl-flow`);
    const box = cat.tagBox();
    assert.ok(cat.tag.className.includes('wait') && !cat.berth.terse && Math.abs((box.left + box.right) / 2 - bowl().x) < 30 && box.low >= 80 && box.high <= 480, `${coat}: ${JSON.stringify(box)}`);
    // Petted in there it shuts its eyes, and it does not come out for that.
    cat.treat('pet', now);
    follow(cat);
    advance(3_000, look);
    assert.ok(frames(`${coat}-bowl-flow`).includes(MOVES[`${coat}-bowl-flow`].phases.blink[1]), 'it shuts its eyes');
    until('and is done', 8_000, () => !cat.busy);
    // Back to work: out the same way, and only then is the bowl free.
    follow(cat);
    set({ [i]: 'work' });
    const took = until(`${coat} is out`, 8_000, () => !cat.on);
    assert.ok(took < 4_500, `it is not long about it: ${took}`);
    if (!whole) until('and down beside it', 2_000, () => !cat.arc && !cat.up);
    for (const name of halves.toReversed()) {
      const got = frames(name);
      assert.ok(got[0] >= 27 && got.at(-1) === (whole ? 0 : 13) && got.every((frame, k) => !k || frame === got[k - 1] - 1), `${name}: the same way back: ${got}`);
    }
    assert.ok(!bowl().places[0].cat && Math.abs(cat.x - (bowl().x - 96)) < 1, 'beside it');
    follow(null);
    advance(8_000, look);
    assert.equal(cat.where(now) === cat.home || Boolean(cat.step?.to) || cat.coat !== 'tabby', true);
    heard.thing({ payload: 'bowl' });
    assert.ok(!bowl() && calls.things.at(-1).bowl === false);
    advance(2_000, look);
  }

  // Everybody rests for three hours: now and then one goes in by itself, for some minutes, and not always the same.
  heard.thing({ payload: 'bowl' });
  set({ 0: 'rest', 1: 'rest', 2: 'rest', 3: 'rest' });
  const trips = [];
  let full = 0;
  for (let t = 0, last = null; t < 10_800_000; t += 1_000) {
    advance(1_000, look);
    const [cat] = inIt();
    if (cat) full++;
    if (cat && !last) trips.push({ cat, from: now });
    if (!cat && last) trips.at(-1).to = now;
    last = cat;
  }
  if (trips.length && !trips.at(-1).to) trips.pop(); // still in there
  assert.ok(trips.length >= 6, `${trips.length} went in`);
  assert.ok(new Set(trips.map(({ cat }) => cat.coat)).size >= 3, 'different ones');
  assert.ok(trips.every(({ from, to }) => to - from > 175_000 && to - from < 450_000), `for some minutes: ${trips.map(({ from, to }) => Math.round((to - from) / 1000))}`);
  assert.ok(full / 10_800 < 0.8, `it is empty at times: ${(full / 108).toFixed(0)} %`);

  // By hand. It is lit up while the cat is over it, however high, and the cat is in there the moment it is let go.
  set({ 0: 'work', 1: 'work', 2: 'work', 3: 'work' });
  advance(30_000, look);
  assert.equal(inIt().length, 0, 'nobody is in there who has work to do');
  const bring = (cat, x, paws) => {
    const [px, up] = [cat.where(now), (cat.on ? 120 : 30)];
    heard.point({ payload: { x: px, y: floor - 8 - up } });
    stage.heard.pointerdown(press(px, floor - 8 - up));
    advance(400, look);
    const h = cat.hung;
    const to = [x + h.neck[0] - h.by, paws + h.tall - h.over];
    for (let i = 1; i <= 10; i++) {
      stage.heard.pointermove({ clientX: px + ((to[0] - px) * i) / 10, clientY: floor - 8 - up - ((to[1] - up) * i) / 10, buttons: 1 });
      advance(30, look);
    }
    advance(400, look);
  };
  const release = () => { stage.heard.pointerup({}); heard.point({ payload: null }); };
  const lights = () => bowl().el.children.filter((el) => el.className === 'glow').length;
  const [one, two] = [...cats.values()];
  for (const high of [30, 120, 220]) {
    bring(one, bowl().x + 20, high);
    assert.equal(lights(), 1, `it is lit from ${high}`);
    release();
    assert.equal(lights(), 0);
    follow(one);
    until('it is in', 900, () => one.on === bowl().places[0] && one.move.endsWith('-pour-flow-end'));
    until('and settles', 1_500, () => !one.pours);
    assert.equal(frames(`${one.coat}-pour-flow`).length, 0, 'it does not climb in');
    assert.ok([13, 14].includes(frames(`${one.coat}-pour-flow-end`)[0]), 'from where it is over the rim'); // that one is up for hardly longer than it takes to look again
    advance(1_000, look);
    if (high < 220) {
      bring(one, bowl().x - 500, 40);
      assert.ok(!bowl().places[0].cat && !bowl().el.classList.contains('full'), 'taken out, the bowl is empty');
      release();
      advance(3_000, look);
      assert.equal(one.on, null);
    }
  }
  // There it stays, whatever its session does, and nobody else gets in, by hand or not.
  for (const state of ['rest', 'wait', 'work']) {
    set({ [index(one)]: state });
    advance(1_200_000, look);
    assert.equal(inIt()[0], one, state);
  }
  bring(two, bowl().x, 120);
  assert.equal(lights(), 0, 'it is taken');
  release();
  advance(6_000, look);
  assert.ok(inIt()[0] === one && !two.on && Math.abs(two.where(now) - bowl().x) > 100, 'that one is put down beside it');

  // A click on it is a click on the cat, high or low. Pressed and moved low down it is the bowl that comes along, cat and all.
  const went = calls.go.length;
  tap(bowl().x, floor - 8 - 20);
  assert.equal(calls.go.length, went + 1, 'its session comes to the front');
  const stood = bowl().x;
  stage.heard.pointerdown(press(stood + 5, floor - 8 - 20));
  stage.heard.pointermove({ clientX: stood + 25, clientY: floor - 28, buttons: 1 });
  assert.ok(!one.held && !one.hung);
  stage.heard.pointermove({ clientX: stood - 195, clientY: floor - 60, buttons: 1 });
  advance(300, look);
  assert.ok(Math.abs(bowl().x - (stood - 200)) < 1 && one.x === bowl().x && one.on, `the bowl with the cat in it: ${bowl().x} ${stood}`);
  stage.heard.pointerup({});
  assert.equal(JSON.parse(kept.things).bowl.at, 3000 - Math.round(bowl().x), 'where it was put is kept');
  stage.heard.pointerdown(press(bowl().x, floor - 28));
  stage.heard.pointermove({ clientX: -4000, clientY: floor - 28, buttons: 1 });
  assert.equal(bowl().x, 116 + 96, 'it leaves room for the one that goes in');
  stage.heard.pointerup({});
  heard.seats();
  advance(500, look);
  assert.equal(bowl().x, stood);

  // A game calls it out over the rim, and it goes back in afterwards: it was put there.
  const bait = run('bait');
  bait(one, now, 'laser');
  assert.ok(!one.on && !bowl().el.classList.contains('full'));
  advance(1_500, look);
  assert.ok(one.sport && Math.abs(one.up) < 1);
  run("quit('done', performance.now())");
  until('it goes back in', 60_000, () => one.on && !one.pours);
  run('strew')(one, now);
  until('and out for catnip', 1_500, () => !one.on);
  until('and in again', 120_000, () => one.on && !one.pours && !one.busy);

  // The bottle alone does not bother one that is in there. The water does: it jumps out over the rim and runs. One that
  // is fond of water comes out by itself.
  run('fond_ = likesWater');
  const other = [...cats.values()].find((cat) => cat !== one);
  for (const [fond, asked] of [[false, other], [false, one], [true, other]]) {
    run(`likesWater = () => ${fond}`);
    run('bait')(asked, now, 'spray');
    for (const off of [230, 170]) lure(bowl().x - off, 60); // it points the way it was moved
    if (!fond && asked === other) {
      advance(4_000, look);
      assert.ok(one.on && !one.busy, 'it stays where it is');
      stage.heard.pointerdown(press(bowl().x - 170, floor - 8 - 60));
    }
    let most = 0;
    until(`out, ${fond}, ${asked === one}`, 4_000, () => !one.on);
    until('down', 4_000, () => { most = Math.max(most, one.up, one.sport?.air?.ch || 0); return !one.up && !one.arc && !one.sport?.air; });
    assert.ok(fond ? one.sport : one.busy === 'water');
    assert.ok(fond || most > 60, `over the rim: ${most}`);
    stage.heard.pointerup({});
    advance(6_000, look);
    run("quit('done', performance.now())");
    until('and in once more', 180_000, () => one.on && !one.pours && !one.busy);
  }
  run('likesWater = fond_');

  // What its session does may change while it pours, as often as it likes; it leaves off nothing in the middle.
  bring(one, bowl().x - 700, 40);
  release();
  advance(5_000, look);
  set({ [index(one)]: 'rest' });
  advance(8_000, look);
  const covet = (cat) => { cat.soaks = now + 300_000; cat.ashore = false; run('again')(cat, now); };
  for (const [first, then, ends] of [['work', 'rest', true], ['wait', 'wait', true], ['rest', 'work', false]]) {
    set({ [index(one)]: 'rest' });
    advance(6_000, look);
    covet(one);
    until('it pours', 20_000, () => one.pours);
    follow(one);
    advance(400, look);
    set({ [index(one)]: first });
    advance(400, look);
    set({ [index(one)]: then });
    until('it is in', 5_000, () => frames(`${one.coat}-pour-flow-end`).includes(28)); // all the way
    assert.ok(frames(`${one.coat}-pour-flow-end`).every((frame, k, all) => !k || frame === all[k - 1] + 1));
    advance(6_000, look);
    assert.equal(Boolean(one.on), ends, `${first}, ${then}`);
    set({ [index(one)]: 'work' });
    until('and out', 8_000, () => !one.on);
  }

  // The bowl is taken away with a cat in it, or while one pours itself in: it jumps down and goes on with its things.
  for (const early of [true, false]) {
    one.soaks = 0;
    set({ [index(one)]: 'rest' });
    advance(6_000, look);
    covet(one);
    until('it pours', 20_000, () => one.pours);
    advance(early ? 900 : 6_000, look);
    heard.thing({ payload: 'bowl' });
    advance(300, look);
    assert.ok(!one.on && !one.pours && !glazed(one));
    advance(8_000, look);
    assert.ok(one.up === 0 && !one.arc && one.state === 'rest');
    heard.thing({ payload: 'bowl' });
    advance(100, look);
    set({ [index(one)]: 'work' });
    advance(12_000, look);
  }

  // With less movement it is in there without having gone in, and nothing of it moves.
  one.soaks = 0;
  set({ [index(one)]: 'rest' });
  advance(6_000, look);
  covet(one);
  until('it is in', 20_000, () => one.on && !one.pours);
  advance(500, look);
  heard.calm({ payload: true });
  follow(one);
  advance(60_000, look);
  assert.deepEqual(shown, [[`${one.coat}-bowl-flow`, 0]], 'it holds still');
  set({ [index(one)]: 'work' });
  advance(1_000, look);
  assert.ok(!one.on && Math.abs(one.where(now) - one.home) < 1, 'out, and at its seat');
  set({ [index(two)]: 'rest' });
  two.perched = bowl().places[0];
  run('again')(two, now);
  advance(1_000, look);
  assert.ok(two.on === bowl().places[0] && two.frame === 0 && glazed(two));
  heard.calm({ payload: false });
  advance(20_000, look);
  assert.equal(inIt()[0], two);

  // Its session ends: it pours itself out and leaves, also if that comes while it pours itself in. Nobody without the
  // pictures for it goes near the bowl.
  heard.cats({ payload: [0, 1, 2, 3].filter((i) => i !== index(two)).map((i) => session(now_[i], i)) });
  until('it leaves', 40_000, () => !cats.has(two.id));
  assert.equal(bowl().places[0].cat, null);
  set({ [index(one)]: 'rest' });
  advance(6_000, look);
  covet(one);
  until('it pours', 20_000, () => one.pours);
  advance(200, look);
  heard.cats({ payload: [0, 1, 2, 3].filter((i) => i !== index(one)).map((i) => session(now_[i], i)) });
  until('it leaves', 40_000, () => !cats.has(one.id));
  assert.ok(!bowl().places[0].cat && !bowl().el.classList.contains('full'));

  // Six cats with everything up, and whatever comes: sessions that change, cats that are carried to one place and
  // another, games, catnip, the bowl dragged about and taken away. There is never a bowl too many or too few.
  for (const kind of ['tower', 'wheel']) heard.thing({ payload: kind });
  const { random } = run('Math');
  const pick = (list) => list[Math.floor(random() * list.length)];
  const states = ['work', 'work', 'rest', 'rest', 'rest', 'wait'];
  const does_ = [0, 1, 2, 3, 4, 5].map(() => 'rest');
  const told = () => heard.cats({ payload: does_.map((state, i) => session(state === 'run' ? 'work' : state, i, state === 'run' ? { doing: 'run' } : {})) });
  told();
  advance(20_000, look);
  const been = new Set();
  const see = () => { look(); if (inIt().length) been.add(inIt()[0].id); };
  for (let round = 0; round < 260; round++) {
    const cat = pick([...cats.values()].filter((c) => c.state !== 'gone'));
    const what = random();
    if (what < 0.45) {
      does_[Math.floor(random() * 6)] = pick([...states, 'run']);
      told();
    } else if (what < 0.65 && !cat.arc && !cat.sport && cat.busy !== 'home') {
      const px = cat.where(now);
      stage.heard.pointerdown(press(px, floor - 8 - cat.up - (cat.on?.thing === bowl() ? 110 : 25)));
      advance(300, see);
      const to = pick([bowl()?.x ?? 700, bowl()?.x ?? 700, pieces.get('tower').x, 400, 1800, 2600]);
      for (let i = 1; i <= 8; i++) {
        stage.heard.pointermove({ clientX: px + ((to - px) * i) / 8, clientY: floor - 8 - 40 - i * 16, buttons: 1 });
        advance(30, see);
      }
      stage.heard.pointerup({});
      heard.point({ payload: null });
    } else if (what < 0.72 && !cat.held && !cat.hung && !cat.arc) bait(cat, now, pick(['ball', 'laser']));
    else if (what < 0.76 && !cat.held && !cat.hung && !cat.arc && ![...cats.values()].some((c) => c.busy === 'home' || c.where(now) < 140)) run('strew')(cat, now); // one right at the edge would be over it for a moment
    else if (what < 0.8 && !cat.held && !cat.hung && !cat.arc && !cat.sport && !cat.busy) cat.treat('pet', now), run('poke')(); // as the menu does: or nobody wakes it for its next picture
    else if (what < 0.84) heard.thing({ payload: 'bowl' });
    else if (what < 0.88 && bowl() && ![...cats.values()].some((c) => c.up && !c.on && c.stood?.thing === bowl())) run('shiftThing')(bowl(), run('inside')(bowl(), 300 + random() * 2400)), run('yields')(now);
    else if (what < 0.9) heard.seats();
    advance(random() * 9_000, see);
    if (run('rod')) run("quit('done', performance.now())");
  }
  assert.ok(been.size >= 2, `${been.size} of them were in there`);
  does_.fill('work');
  told();
  for (const cat of cats.values()) cat.perched = null;
  if (!bowl()) heard.thing({ payload: 'bowl' });
  heard.seats();
  advance(60_000, look);
  assert.equal(inIt().length, 0);
  for (const kind of ['tower', 'wheel']) heard.thing({ payload: kind });
  send('rest', 'rest', 'rest', 'rest');
  advance(30_000, look);
  until('nobody is in it or on the way', 600_000, () => ![...cats.values()].some((c) => (c.on || c.place)?.thing === bowl()));
  for (const name of mine) {
    unread_(name);
    delete MOVES[name];
    delete TAKES[name.replace('-flow', '')];
  }
  set({ 0: 'rest', 1: 'rest', 2: 'rest', 3: 'rest' });
  advance(1_800_000, look);
  assert.equal(inIt().length, 0);
  const plain = [...cats.values()][0];
  bring(plain, bowl().x, 100);
  assert.equal(lights(), 0);
  release();
  advance(4_000, look);
  assert.ok(!plain.on && Math.abs(plain.where(now) - bowl().x) > 100);
  heard.thing({ payload: 'bowl' });
  window.innerWidth = 1600;
  reseat();
  heard.seats();
  send('work', 'wait');
  advance(15_000, check);
  run(`seed = ${luck}`);
}

// On a narrow screen six seats still fit, closer together, and nobody's tag is cut off.
const seatX = vm.runInContext('seatX', context);
window.innerWidth = 1080;
assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => Math.round(seatX(n))), [960, 791, 622, 454, 285, 116]);
vm.runInContext('reseat()', context);
assert.equal(stage.style['--tag-most'], '152px', 'tags are cut short before they reach the next seat');
window.innerWidth = 1600;
vm.runInContext('reseat()', context);
assert.equal(stage.style['--tag-most'], '216px');
assert.deepEqual([1, 2, 5].map((n) => seatX(n)), [1600 - 120 - 232, 1600 - 120 - 464, 1600 - 120 - 1160]);

heard.cats({ payload: [session('wait', 0, { doing: 'permit', detail: 'cargo publish' }), session('wait', 1, { doing: 'ask', mins: 3 })] });
assert.deepEqual(['s0', 's1'].map((id) => cats.get(id).what.textContent), ['허락 기다림 · cargo publish', '답 기다림 · 3분째']);

{ // Kittens: a session that another one started. All of this with every film there is, as in the app.
  const TAKES = vm.runInContext('TAKES', context);
  for (const [name, m] of Object.entries(films)) {
    MOVES[name] = m;
    const takes = (TAKES[name.split('-flow')[0]] ||= []);
    if (!m.after && !takes.includes(name)) takes.push(name);
  }
  vm.runInContext('rears()', context);
  const [reseat, CAP, warmed, total] = ['reseat', 'CAP', 'warmed', 'total'].map((name) => vm.runInContext(name, context));
  const of = (id, kin, state, child = kin !== id) => ({ ...session(state, 0), id, kin: kin && `local_${kin}`, child });
  const come = (...list) => heard.cats({ payload: list });
  const kits = () => [...cats.values()].filter((c) => c.coat.endsWith('kit'));
  const part = (cat) => cat.move.replace(/^[a-z]+-/, '').replace(/-flow.*/, '');
  const look = () => {
    check();
    for (const cat of kits()) {
      assert.ok(!/-(chase|zoom|trot)/.test(cat.move), `${cat.coat} never runs: ${cat.move}`);
      if (!cat.sport) assert.ok(!/-(bound|plop|dab)/.test(cat.move), `${cat.coat} only bounces after a toy: ${cat.move}`);
      if (/^(flub|poke)$/.test(part(cat))) { // a little hop
        if (cat.step?.to != null) assert.ok(Math.abs(cat.step.to - cat.from) < 90 && Math.abs(cat.step.to - cat.from) / cat.dur < 0.12, `${cat.coat}: ${cat.step.to - cat.from}`);
        continue;
      }
      if (cat.step?.to != null && cat.dur > 0 && !cat.busy) assert.ok(Math.abs(cat.step.to - cat.from) / cat.dur < 0.04, `${cat.coat} goes at its own pace: ${Math.abs(cat.step.to - cat.from) / cat.dur} in ${cat.move}`);
      if (cat.step?.to != null && !calm() && !cat.busy) assert.match(part(cat), /^(walk|waddle|carry|report|crab)$/, 'and on its own legs');
      if (part(cat) === 'waddle') assert.match(cat.state, /^rest$/, `${cat.coat} waddles when it has time, not in ${cat.state}`);
    }
  };
  { // For a little way at rest it mostly waddles, whatever its coat, and it walks the rest of the time. A grown cat never does.
    const saunters = vm.runInContext('saunters', context);
    for (const coat of vm.runInContext('Object.keys(RESTS)', context)) {
      const gaits = Array.from({ length: 200 }, () => saunters(coat));
      const share = gaits.filter((gait) => gait === `${coat}-waddle`).length / 200;
      assert.ok(coat.endsWith('kit') ? share > 0.5 && share < 0.9 : share === 0, `${coat} waddles ${share} of the time`);
      assert.ok(gaits.every((gait) => gait.endsWith('-waddle') || gait === `${coat}-walk`));
      if (share) assert.ok(MOVES[`${coat}-waddle-flow`].by < MOVES[`${coat}-walk-flow`].by, `${coat} waddles slower than it walks`);
    }
  }
  const calm = () => vm.runInContext('calm', context);
  const SLIPS = /^(code-doze|watch-doze|type-catch|spill)$/;
  const PLAYS = new RegExp(`^(flub|topple|tail|blank|peek|poke|${vm.runInContext('Object.keys(ROMPS)', context).join('|')})$`);
  const antic = (cat) => !cat.busy && !cat.sport && (PLAYS.test(part(cat)) || SLIPS.test(part(cat)));
  const clear = () => {
    come();
    advance(120_000, look);
    assert.equal(cats.size, 0, 'everybody has left');
  };
  window.innerWidth = 3008;
  reseat();
  heard.seats();
  clear();

  // Of its parent's coat, whichever that is, beside it, and from a few steps off: it does not cross the strip.
  const DOES = {
    work: { tabbykit: /^(code|knead)$/, tuxedokit: /^(watch-2|plan)$/, cheesekit: /^(type|carry)$/, calicokit: /^(file|report)$/ },
    wait: /^(call|bell)$/,
    rest: /^(loaf|sleep|groom|walk|waddle|tilt|teddy|box|rump|meer)$/, // the last of these are what it does now and then, see natures.js
  };
  const coats = new Set();
  come(of('a', 'a', 'work'), of('b', 'b', 'work'), of('c', 'c', 'work'), of('d', 'd', 'work'));
  advance(15_000, look);
  assert.equal(new Set([...cats.values()].map((c) => c.coat)).size, 4);
  for (const parent of ['a', 'b', 'c', 'd']) {
    const others = ['a', 'b', 'c', 'd'].map((id) => of(id, id, 'work'));
    const homes = others.map(({ id }) => cats.get(id).home);
    come(...others, of('k', parent, 'work'));
    const [kit, mother] = [cats.get('k'), cats.get(parent)];
    coats.add(kit.coat);
    assert.equal(kit.coat, `${mother.coat}kit`, 'of the same coat');
    assert.ok(Math.abs(kit.home - mother.home) <= 130, `beside it: ${Math.abs(kit.home - mother.home)}`);
    for (const { id } of others) assert.ok(Math.abs(kit.home - cats.get(id).home) >= 100, 'and on nobody');
    assert.ok(Math.abs(kit.where(now) - kit.home) <= 110, 'it shows up a few steps from there');
    assert.ok(kit.step.to === kit.home && /-walk/.test(kit.move), 'and walks');
    assert.ok(kit.el.classList.contains('moves'), 'without its tag: that would cover the parent');
    advance(6_000, look);
    assert.ok(!kit.comes && !kit.el.classList.contains('moves'), 'it is there, and works');
    assert.equal(kit.what.textContent, '코딩 중', 'over a kitten there is only room for what it does');
    heard.point({ payload: { x: kit.where(now), y: floor - 30 } });
    advance(20, look);
    assert.equal(kit.what.textContent, '코딩 중 · cats.js', 'and all of it when the pointer is on it');
    heard.point({ payload: { x: 300, y: 20 } });
    advance(20, look);
    assert.equal(kit.what.textContent, '코딩 중');
    const from = kit.home;
    for (let t = 0; t < 120_000; t += 500) {
      advance(500, look);
      for (const { id } of others) assert.ok(kit.where(now) === from || Math.abs(kit.where(now) - cats.get(id).home) >= 90, 'it walks over nobody');
    }
    come(...others);
    const left = now;
    for (let t = 0; t < 15_000 && cats.has('k'); t += 100) {
      advance(100, look);
      assert.ok(Math.abs(kit.where(now) - kit.home) <= 250);
    }
    assert.ok(!cats.has('k') && kit.body.classList.contains('out') && now - left < 15_000, 'it walks off a little and is gone');
    assert.deepEqual(others.map(({ id }) => cats.get(id).home), homes, 'and nobody has moved for it');
  }
  assert.equal(coats.size, 4);

  // What it does tells what its session does. Four at once, one of each coat, whose parents are not there.
  clear();
  const shown = new Map(); // coat -> state -> what it was shown in
  for (const state of ['work', 'wait', 'rest', 'work', 'rest', 'wait']) {
    come(...['a', 'b', 'c', 'd'].map((kin) => of(`k${kin}`, kin, state)));
    if (!shown.size) for (const cat of kits()) shown.set(cat.coat, { work: new Set(), wait: new Set(), rest: new Set() });
    assert.equal(shown.size, 4);
    advance(12_000, look); // it may have been on its way
    for (let t = 0; t < 700_000; t += 500) {
      advance(500, look);
      for (const kit of kits()) {
        if (state !== 'wait' && (antic(kit) || (part(kit) === 'walk' && kit.step?.to === kit.home))) continue; // up to something, or back from it
        shown.get(kit.coat)[state].add(part(kit));
        assert.match(part(kit), DOES[state][kit.coat] || DOES[state], `${kit.coat} at ${state}`);
        assert.ok(Math.abs(kit.where(now) - kit.home) <= 240, 'it stays by its seat');
        if (state === 'wait') assert.ok(kit.where(now) === kit.home && !kit.flip, 'it waits where it sits, turned to you');
      }
    }
  }
  for (const [coat, { work, wait, rest }] of shown) {
    assert.ok(work.size === 2 && wait.size === 2 && rest.size >= 2, `${coat} does what it can: ${[...work, '/', ...wait, '/', ...rest]}`); // it may not come to one of them for long
    for (const each of work) assert.ok(!wait.has(each) && !rest.has(each), `${coat}: ${each}`);
  }
  const rested = new Set([...shown.values()].flatMap(({ rest }) => [...rest]));
  for (const each of ['loaf', 'sleep', 'groom', 'walk']) assert.ok(rested.has(each), `and between them they do all there is to rest with, also ${each}`);
  assert.ok(total(warmed.keys()) <= CAP + 24, `${Math.round(total(warmed.keys()))} MB of pictures are held`);

  // A litter: the parent has one on each side. The first looks like it, and no two are alike while there are coats left.
  // A parent that comes later looks like its kitten.
  clear();
  come(of('a', 'a', 'work'), of('k', 'a', 'work'), of('l', 'a', 'wait'), of('b', 'b', 'rest'));
  advance(20_000, look);
  assert.equal(cats.get('k').coat, `${cats.get('a').coat}kit`);
  assert.notEqual(cats.get('l').coat, cats.get('k').coat, 'the second one does not');
  assert.notEqual(cats.get('b').coat, cats.get('a').coat, 'and somebody else is not');
  clear();
  come(of('m', 'x', 'rest'), of('n', 'x', 'work'), of('o', 'y', 'rest'));
  advance(20_000, look);
  assert.equal(new Set(['m', 'n', 'o'].map((id) => cats.get(id).coat)).size, 3);
  assert.equal(kits().length, 3);
  come(of('m', 'x', 'rest'), of('n', 'x', 'work'), of('o', 'y', 'rest'), of('y', 'y', 'work'));
  assert.equal(`${cats.get('y').coat}kit`, cats.get('o').coat);
  advance(20_000, look);

  remembers(true);
  const luck = vm.runInContext('seed', context); // this round leaves the others' luck alone
  // Five sessions started by one: all four coats, and none of them three times. Whoever was here before looks the same when
  // it comes again, and one more session on its own gets the coat that has not come for the longest time.
  clear();
  let swaps = 0;
  const rand_ = vm.runInContext('rand', context);
  const five = ['p1', 'p2', 'p3', 'p4', 'p5'];
  come(of('p', 'p', 'work'), ...five.map((id) => of(id, 'p', 'work')));
  advance(20_000, look);
  const looks = () => ['p', ...five].map((id) => cats.get(id).coat).join();
  const looked = looks();
  const each = five.map((id) => cats.get(id).coat);
  assert.ok(new Set(each).size === 4 && each[0] === `${cats.get('p').coat}kit`, `${each}`);
  clear();
  come(...five.map((id) => of(id, 'p', 'rest')).reverse(), of('p', 'p', 'rest'));
  advance(20_000, look);
  assert.equal(looks(), looked);
  clear();
  // Four live here now, and one that is alone is each of them in turn.
  come(...['t1', 't2', 't3', 't4'].map((id) => of(id, id, 'work')));
  advance(20_000, look);
  clear();
  const singly = [];
  for (const id of ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8']) {
    come(of(id, id, 'work'));
    advance(5_000, look);
    singly.push(cats.get(id).coat);
    clear();
  }
  for (let i = 0; i < 5; i++) assert.equal(new Set(singly.slice(i, i + 4)).size, 4, `one after another: ${singly}`);

  // Another cat, chosen in the menu, for a grown one and a kitten, at whatever they are.
  come(of('g', 'g', 'work'), of('h', 'g', 'wait'), of('i', 'i', 'rest'));
  advance(20_000, look);
  for (const id of ['g', 'h', 'i', 'g', 'h', 'i', 'g', 'i']) {
    const cat = cats.get(id);
    for (const [nth, coat] of ['tabby', 'calico', 'cheese', 'tuxedo'].entries()) {
      const had = [cat.coat, cat.state];
      if (cat.arc || cat.busy) advance(8_000, look);
      const box = cat.where(now);
      stage.heard.pointerdown({ ...press(box, floor - cat.up - 24), button: 2 });
      const menu = vm.runInContext('menu', context);
      if (menu?.cat !== cat) { // somebody else sits in front of it there
        if (menu) vm.runInContext('shut("elsewhere")', context);
        advance(1_000, look);
        continue;
      }
      stage.heard.pointerdown(press(...rowAt(7 + nth)));
      stage.heard.pointerup({});
      assert.equal(cat.coat, had[0].endsWith('kit') ? `${coat}kit` : coat);
      assert.equal(cat.state, had[1], 'it goes on with what its session does');
      assert.equal(household()[id].coat, coat, 'and that is kept');
      advance(rand_(300, 9_000), look);
      assert.ok(cat.move.startsWith(`${cat.coat}-`), `${cat.coat}: ${cat.move}`);
      swaps++;
    }
  }
  assert.ok(swaps > 16, `${swaps} times`);
  remembers(false);
  vm.runInContext(`seed = ${luck}`, context);
  clear();

  // Wherever cats have been put by hand before, and in whatever order they come, a kitten sits by the cat of its session,
  // and by the tower while that one is up there. Its seat is not one that was moved for somebody else, nor is it kept.
  const [lairs_, blocks, taken, things] = ['lairs', 'blocks', 'taken', 'things'].map((name) => vm.runInContext(name, context));
  const saved = { ...lairs_ };
  const gaps = [];
  const random = vm.runInContext('Math.random', context);
  const dice = (n) => Math.floor(random() * n);
  const shuffled = (list) => list.map((each) => [dice(1e6), each]).sort((a, b) => a[0] - b[0]).map(([, each]) => each);
  const PARENT = { k: 'a', l: 'a', m: 'a', n: 'b' };
  const gathered = (most) => {
    for (const cat of kits()) {
      const by = cats.get(PARENT[cat.id]);
      const mates = kits().filter((each) => each !== cat && PARENT[each.id] === PARENT[cat.id]);
      const to = by ? (by.place ? by.place.thing.x : by.home) : mates.length ? mates.reduce((a, b) => (Math.abs(a.home - cat.home) < Math.abs(b.home - cat.home) ? a : b)).home : cat.home;
      gaps.push(Math.abs(cat.home - to));
      assert.ok(gaps.at(-1) <= most, `${cat.id} sits ${gaps.at(-1)} from its own: ${[...cats.values()].map((c) => `${c.id} ${Math.round(c.home)}`)}`);
      assert.ok(cat.slot >= 100 && !blocks(taken(), cat.home), 'on a seat of its own, and not behind furniture');
      for (const each of cats.values()) if (each !== cat && !each.place) assert.ok(Math.abs(each.home - cat.home) >= 55, `on nobody: ${each.id} ${cat.id}`);
    }
  };
  for (let round = 0; round < 36; round++) {
    clear();
    for (const id of Object.keys(lairs_)) delete lairs_[id];
    for (const id of ['a', 'b']) if (dice(10) < 7) lairs_[id] = [120 + dice(2700), Date.now()];
    const tower = round % 4 === 3;
    if (tower !== things.has('tower')) heard.thing({ payload: 'tower' });
    const all = shuffled([of('a', 'a', tower ? 'rest' : 'work'), of('b', 'b', 'work'), of('k', 'a', 'work'), of('l', 'a', 'rest'), of('m', 'a', 'wait'), of('n', 'b', 'work')]);
    for (let i = round % 3 ? 1 : all.length; i <= all.length; i++) {
      come(...all.slice(0, i));
      advance(6_000, look);
    }
    advance(60_000, look);
    gathered(600);
    if (tower) assert.equal(cats.get('a').place?.thing.kind, lairs_.a && cats.get('a').byHand ? undefined : 'tower', 'it goes up, unless it was put on the ground');
    assert.ok(kits().every((cat) => !cat.place), 'no kitten climbs up there by itself');
    reseat();
    gathered(600);
    const settled = () => kits().every((cat) => cat.up || Math.abs(cat.where(now) - cat.home) < 240);
    for (let t = 0; t < 240_000 && !settled(); t += 1_000) advance(1_000, look); // the whole strip is a long way at that pace
    assert.ok(settled(), 'and that is where they are');
    come(...all.filter(({ id }) => id !== 'a')); // its parent goes: they stay together
    advance(20_000, look);
  }
  // Between the tower and the edge there is little room. Those that choose first do not take all of what is beside the cat of
  // the last one when everybody is seated anew.
  clear();
  for (const id of Object.keys(lairs_)) delete lairs_[id];
  Object.assign(lairs_, { a: [2519, Date.now()], b: [2715, Date.now()] });
  if (!things.has('tower')) heard.thing({ payload: 'tower' });
  const six = [of('l', 'a', 'rest'), of('a', 'a', 'work'), of('m', 'a', 'wait'), of('b', 'b', 'work'), of('k', 'a', 'work'), of('n', 'b', 'work')];
  for (let i = 1; i <= six.length; i++) {
    come(...six.slice(0, i));
    advance(6_000, look);
  }
  advance(30_000, look);
  gathered(330);
  reseat();
  gathered(330);
  gaps.sort((a, b) => a - b);
  assert.ok(gaps[Math.floor(gaps.length * 0.9)] <= 330, `most of them closely: ${gaps[Math.floor(gaps.length * 0.9)]}`);
  if (things.has('tower')) heard.thing({ payload: 'tower' });
  clear();
  for (const id of Object.keys(lairs_)) delete lairs_[id];
  Object.assign(lairs_, saved);

  // Its seat is moved while it is on its way: it goes on to the new one, and does not lie down where the old one was.
  for (const state of ['rest', 'wait', 'work']) {
    clear();
    come(of('a', 'a', 'work'), of('k', 'a', state));
    advance(20_000, look);
    const kit = cats.get('k');
    const seat_ = kit.home;
    kit.home = seat_ - 180;
    vm.runInContext("again(cats.get('k'), performance.now())", context);
    advance(3_000, look);
    assert.ok(kit.step.to === seat_ - 180 && kit.where(now) < seat_, 'it is on its way');
    kit.home = seat_;
    advance(40_000, look);
    assert.ok(Math.abs(kit.where(now) - seat_) <= 40, `${state}: it went on to its seat: ${kit.where(now) - seat_}`);
  }
  clear();

  // The parent comes last: it sits down by them, and nobody gets up.
  come(of('k', 'a', 'work'), of('l', 'a', 'wait'));
  advance(20_000, look);
  const sat = kits().map((cat) => cat.home);
  come(of('k', 'a', 'work'), of('l', 'a', 'wait'), of('a', 'a', 'work'));
  advance(40_000, look);
  assert.deepEqual(kits().map((cat) => cat.home), sat);
  assert.ok(sat.every((x) => Math.abs(x - cats.get('a').home) <= 330));

  // Every now and then one of them is up to something, never two at once, and never one that waits for you.
  clear();
  const crew = (last) => [of('a', 'a', 'work'), of('k', 'a', 'work'), of('l', 'a', 'rest'), of('m', 'a', 'wait'), of('b', 'b', 'rest'), of('n', 'b', 'work'), of('o', 'b', last)];
  come(...crew('work'));
  advance(10_000, look);
  vm.runInContext('ROMPING.taste = () => 0', context); // these are for the pranks alone; what else kittens do has a test of its own
  const pranks = []; // who, what and when
  const doing = new Map();
  for (let t = 0; t < 3_600_000; t += 250) {
    if (t === 1_800_000) come(...crew('wait'));
    advance(250, look);
    for (const cat of [cats.get('a'), cats.get('b')]) {
      const still = cat.step && cat.step.to == null && !cat.busy;
      if (still) for (const each of kits()) assert.ok(Math.abs(cat.where(now) - each.home) >= 85, `no parent stands on a kitten: ${cat.move} ${cat.where(now) - each.home}`);
    }
    const at = kits().filter(antic);
    assert.ok(at.length <= 1, `one at a time: ${at.map((c) => c.move)}`);
    for (const cat of kits()) {
      const what = at.includes(cat) ? part(cat) : null;
      if (what && what !== doing.get(cat)) pranks.push({ id: cat.id, what, when: now, state: cat.state });
      doing.set(cat, what);
      if (what) assert.ok(Math.abs(cat.where(now) - cat.home) < 90, 'close to its seat');
      for (const other of cats.values()) if (what && other !== cat && cat.where(now) !== cat.home) assert.ok(Math.abs(cat.where(now) - other.home) >= 85, `${what} ${cat.where(now) - other.home}`);
    }
  }
  const between = pranks.slice(1).map(({ when }, i) => (when - pranks[i].when) / 1000);
  assert.ok(Math.min(...between) > 19 && Math.max(...between) < 100, `now and then: ${Math.min(...between)} to ${Math.max(...between)} s`);
  assert.ok(pranks.some(({ what }) => SLIPS.test(what)) && pranks.every(({ what, state }) => state === 'work' || (state === 'rest' && PLAYS.test(what))), 'and at work it goes wrong');
  assert.ok(['k', 'l', 'n', 'o'].every((id) => pranks.some((each) => each.id === id)) && !pranks.some(({ id }) => id === 'm'));

  vm.runInContext('ROMPING.taste = () => 1', context);

  clear(); // one that has room does everything
  come(of('a', 'a', 'work'), of('k', 'a', 'rest'));
  const done = new Set();
  for (let t = 0; t < 14_400_000 && done.size < 6; t += 500) {
    advance(500, look);
    for (const cat of kits()) if (antic(cat) && !vm.runInContext('ROMPS', context)[part(cat)]) done.add(part(cat));
  }
  assert.equal(done.size, 6, [...done].join());
  clear();
  come(...crew('wait'));
  advance(20_000, look);

  // The parent is put somewhere else, and they go after it. One that was put somewhere itself stays.
  const mother = cats.get('a');
  const settled = new Map(kits().map((cat) => [cat.id, cat.home]));
  const carry = (cat, x) => {
    const at = [cat.where(now), floor - 8 - cat.up - 20];
    heard.point({ payload: { x: at[0], y: at[1] } });
    stage.heard.pointerdown(press(...at));
    advance(300);
    for (let i = 1; i <= 10; i++) {
      stage.heard.pointermove({ ...hand(at[0] + ((x - at[0]) * i) / 10, 60), buttons: 1 });
      advance(30);
    }
    advance(1_500);
    stage.heard.pointerup({});
    heard.point({ payload: { x: 5, y: 5 } });
    advance(1_500);
  };
  carry(cats.get('l'), 400);
  const alone = cats.get('l').home;
  assert.ok(Math.abs(alone - 400) < 60);
  assert.equal(lairs().l, Math.round(window.innerWidth - alone), 'and that is kept for its session');
  carry(mother, 1_100);
  assert.ok(Math.abs(mother.home - 1_100) < 60);
  for (const id of ['k', 'm']) assert.ok(cats.get(id).home !== settled.get(id) && Math.abs(cats.get(id).home - mother.home) < 260, `${id} goes after it: ${cats.get(id).home}`);
  assert.equal(cats.get('l').home, alone);
  assert.equal(cats.get('n').home, settled.get('n'), 'and those of somebody else stay');
  advance(90_000, look);
  for (const id of ['k', 'm']) assert.ok(Math.abs(cats.get(id).where(now) - cats.get(id).home) < 240);
  heard.seats();

  // A toy: they bounce after it, not half as fast as a grown one, bat at it over their heads, jump a little, and get hold of
  // it. They stop and look about, land on their bellies, and get tired.
  clear();
  come(of('a', 'a', 'work'), of('k', 'a', 'work'), of('l', 'a', 'rest'));
  advance(20_000, look);
  const [bait, rod] = [vm.runInContext('bait', context), () => vm.runInContext('rod', context)];
  const player = cats.get('k');
  for (const cat of kits()) cat.self.nature = 'lovebug'; // the pace and the reach of which are as GLEE says
  const sports = new Set();
  let [top, fast] = [0, 0];
  const [least, [midair], within] = vm.runInContext('[BOUNCY, MIDAIR, within]', context);
  const [late, steps, before] = [new Map(), new Map(), new Map()];
  let heaped = 0;
  const heaps = new Map();
  let [longest, paced, stuck] = [0, 0, 0];
  const stood = new Map();
  let [slid, aside, hasty] = [0, 0, 0]; // points somebody was moved as it sat, those it went out of the way on its own paws, and how often it did that as it was still running
  const played = () => {
    check();
    for (const cat of cats.values()) {
      const [b, last] = [cat.sport, stood.get(cat)];
      const stands = b && !b.air && !b.home && /^(look|sit|run)$/.test(b.mode) && Math.abs(b.vx) < 1;
      stood.set(cat, stands ? [b, b.x, b.steps] : false);
      if (b?.steps && last === false) hasty++;
      if (!stands || last?.[0] !== b) continue;
      const by = Math.abs(b.x - last[1]);
      if (!b.steps && !last[2]) slid += by;
      else if (b.steps && last[2]) [aside, slid] = [aside + by, slid + (/-(walk|trot)-/.test(cat.move) ? 0 : by)];
    }
    for (const cat of kits()) {
      assert.ok(!/-(chase|zoom|trot|skid)/.test(cat.move), cat.move);
      const b = cat.sport;
      const last = before.get(cat);
      before.set(cat, b && [b, part(cat), Math.abs(b.vx) > 60 && within(b.x + 30 * b.face) === b.x + 30 * b.face ? b.strode : 0]); // held up at the end of the strip it cannot make the hop to the end
      if (!b) continue;
      if (last?.[0] === b && last[1] === 'bound' && /^(bat|crouch)$/.test(b.mode)) assert.ok(last[2] < midair, `it comes down before it bats or crouches: ${last[2]}`);
      if (last?.[0] === b && last[1] === 'bound' && /plop|dab/.test(part(cat))) assert.ok(last[2] < midair, `it comes down first, and then lands on its belly or slaps: ${last[2]}`);
      for (const other of kits()) {
        const o = other.sport;
        const on = o && other.id > cat.id && !b.air && !o.air && Math.abs(b.x - o.x) < 20;
        const both = `${cat.id} ${other.id}`;
        heaps.set(both, on ? heaps.get(both) || now : 0);
        if (on) heaped = Math.max(heaped, now - heaps.get(both));
      }
      sports.add(b.mode);
      if (b.air) top = Math.max(top, b.air.ch);
      else fast = Math.max(fast, Math.abs(b.vx));
      // Quick it bounces, slow it walks: one passes over into the other where the feet agree, and that is soon.
      const wrong = b.mode === 'run' && Math.abs(b.vx) > 8 && (Math.abs(b.vx) > least[1] ? part(cat) !== 'bound' : Math.abs(b.vx) < least[0] && part(cat) !== 'walk');
      if (!wrong) late.delete(cat);
      else if (!late.has(cat)) late.set(cat, now);
      else longest = Math.max(longest, now - late.get(cat));
      // How far it gets while its paws go so far, a quarter of a second at a time.
      const from = steps.get(cat);
      const on = b.mode === 'run' && !b.air && from && from.going === b.going && b.ran >= from.ran && Math.sign(b.vx) === from.way;
      if (on && now - from.at < 250) continue;
      if (on && b.ran - from.ran > 20) [paced, stuck] = [paced + 1, stuck + (Math.abs(b.x - from.x) < 0.6 * (b.ran - from.ran))];
      steps.set(cat, { x: b.x, ran: b.ran, going: b.going, way: Math.sign(b.vx), at: now });
    }
  };
  const swing = (kind, secs, at) => {
    heard.point({ payload: { x: player.x, y: floor - 250 } });
    bait(player, now, kind);
    for (let t = 0; t < secs; t += 0.05) {
      const [x, h] = at(t);
      heard.point({ payload: { x, y: floor - h } });
      advance(50, played);
    }
    const { did } = rod();
    stage.heard.pointerdown(press(300, floor - 300));
    heard.point({ payload: null });
    advance(60_000, played);
    assert.ok(kits().every((cat) => !cat.sport && !cat.busy && Math.abs(cat.where(now) - cat.home) < 240), 'and then they go back');
    return did;
  };
  const line = vm.runInContext('LINE', context);
  const here = player.home;
  const slow = swing('rod', 90, (t) => [here + 150 * Math.sin(t / 12), line + 40 + 50 * Math.sin(t / 3)]);
  assert.ok(slow.join >= 1 && slow.catch > 0 && slow.bat > 0 && slow.jump > 0 && slow.pounce > 0, JSON.stringify(slow));
  assert.ok(sports.has('run') && sports.has('grab') && sports.has('crouch'));
  for (const [name, m] of Object.entries(MOVES)) if (m.marks) { // how far it has gone by the end of each frame, in the order they are shown
    assert.equal(m.marks.length, m.order.length, name);
    const runs = name.includes('-bound-'); // it is never still in that; one that hops along sideways is while it is on the ground
    if (runs) assert.deepEqual([...m.order], Array.from({ length: m.n }, (_, i) => i), name);
    assert.ok(m.marks.at(-1) > 0 && m.marks.every((mark, i) => (runs ? mark > (m.marks[i - 1] || 0) : mark >= (m.marks[i - 1] || 0))), name);
  }
  const fleet = vm.runInContext('GLEE.fleet * FLEET', context);
  assert.ok(top < 125 && fast > 300 && fast <= fleet + 1 && fleet < vm.runInContext('FLEET', context) / 2, `they do not jump high: ${top}, and bounce, but not half as fast as the others run: ${fast}`);
  const quick = swing('rod', 60, (t) => [here + 380 * Math.sin(t * 2.4), line + 60]);
  const both = (what) => (slow[what] || 0) + (quick[what] || 0);
  assert.ok(both('plop') > 0 && both('tired') > 0 && sports.has('flop') && sports.has('sit'), JSON.stringify(quick));
  // It goes to a ball that lies as far off as it could never walk, but at one that is farther still it only looks.
  const lying = (off, secs) => {
    heard.point({ payload: { x: here + off, y: floor - 60 } });
    bait(player, now, 'ball'); // by itself: a grown one on its way there shoves it along
    const put = () => rod() && Object.assign(rod(), { bx: here + off, obx: here + off, bh: 15, obh: 15, free: 1 }); // nobody bats it nearer
    put();
    if (!player.sport) player.join(now, 0.1);
    const from = player.sport.x;
    const as = new Set();
    advance(secs * 1000, () => { put(); played(); if (player.sport) as.add(player.sport.mode); });
    const went = player.sport.x - from;
    vm.runInContext("quit('done', performance.now())", context);
    advance(60_000, played);
    return [went, as];
  };
  assert.ok(lying(-330, 6)[0] < -120, 'it goes there');
  const [still, as] = lying(-vm.runInContext('GLEE.reach', context) - 200, 3);
  assert.ok(Math.abs(still) < 60 && [...as].every((mode) => /^(look|sit|flop|run)$/.test(mode)), `it looks after it: ${[...as]} ${still}`);
  // What lies at its paws it takes, and a dot that does not move is left alone after a while, or the page would never rest.
  for (const [kind, off, up] of [['rod', -110, 94], ['laser', 0, 10]]) {
    heard.point({ payload: { x: player.where(now) + off, y: floor - up } });
    bait(player, now, kind);
    advance(5_000, played);
    if (kind === 'rod') assert.ok(rod().did.catch > 0, JSON.stringify(rod().did));
    advance(15_000, played);
    const did = JSON.stringify(rod().did);
    advance(20_000, played);
    assert.deepEqual([JSON.stringify(rod().did), player.sport.mode], [did, 'sit'], kind);
    vm.runInContext("quit('done', performance.now())", context);
    advance(60_000, played);
  }
  // Two that sit too near each other by a toy that nobody moves go apart first, and are not left in the middle of a step.
  heard.point({ payload: { x: player.where(now), y: floor - 10 } });
  bait(player, now, 'laser');
  const next = kits().find((cat) => cat !== player);
  if (!next.sport) next.join(now, 0.1);
  advance(20_000, played);
  const pair = [player, next];
  assert.deepEqual(pair.map((cat) => cat.sport?.mode), ['sit', 'sit']);
  const middle = (player.sport.x + next.sport.x) / 2;
  pair.forEach(({ sport: b }, i) => Object.assign(b, { x: middle + (i ? 12 : -12), still: 0 })); // they have only just sat down
  stood.clear();
  vm.runInContext('fly()', context);
  advance(5_000, played);
  assert.ok(pair.every((cat) => cat.sport.mode === 'sit' && !cat.sport.steps && part(cat) !== 'walk') && Math.abs(player.sport.x - next.sport.x) > 50, pair.map((cat) => `${cat.move} ${cat.sport.x.toFixed()}`).join());
  vm.runInContext("quit('done', performance.now())", context);
  advance(60_000, played);
  // How thrilled it is depends on its nature: every one of them bounces, and a rascal far more than a lounger. Another
  // nature that is chosen in the middle of it counts at once.
  const [NATURES, GLEE] = vm.runInContext('[NATURES, GLEE]', context);
  const bounced = {};
  for (const nature of Object.keys(NATURES)) {
    heard.point({ payload: { x: player.x, y: floor - 250 } });
    bait(player, now, 'laser');
    advance(1_000, played);
    vm.runInContext('tempers', context)(player, nature, now);
    const { glee } = player.sport;
    assert.deepEqual({ ...glee }, { ...GLEE, ...NATURES[nature].plays.glee }, nature);
    assert.ok(player.sport.vim >= glee.burst[0] && player.sport.bursts >= glee.bursts[0], `${nature}: and it has all its bursts before it`);
    bounced[nature] = 0;
    for (let t = 0; t < 120; t += 0.05) {
      heard.point({ payload: { x: here - 400 + 400 * Math.sin(t), y: floor - 10 } });
      const { x } = player.sport;
      advance(50, played);
      if (part(player) === 'bound') bounced[nature] += Math.abs(player.sport.x - x);
    }
    vm.runInContext("quit('done', performance.now())", context);
    advance(60_000, played);
  }
  assert.ok(Math.min(...Object.values(bounced)) > 500 && bounced.rascal > bounced.lounger * 1.5, JSON.stringify(bounced));
  player.self.nature = 'lovebug';
  // A kitten in a game is drawn in front of a grown one, and that is the one that is pressed, whoever came first. What it was
  // about to do in one game it does not do in the next.
  come(of('a', 'a', 'work'), of('k', 'a', 'work'), of('l', 'a', 'rest'), of('z', 'z', 'work'));
  advance(20_000, look);
  heard.point({ payload: { x: player.x, y: floor - 250 } });
  bait(player, now, 'ball');
  const big = cats.get('z');
  if (!big.sport) big.join(now, 0.1);
  Object.assign(big.sport, { x: player.sport.x, air: null });
  big.x = player.x = player.sport.x;
  assert.equal(vm.runInContext('under', context)(player.x, floor - 20, now), player);
  player.sport.owes = () => assert.fail('it slaps at a dot that is long gone');
  vm.runInContext("quit('done', performance.now())", context);
  assert.equal(player.sport.owes, null);
  advance(60_000, played);
  come(of('a', 'a', 'work'), of('k', 'a', 'work'), of('l', 'a', 'rest'));
  advance(20_000, look);
  const afoot = vm.runInContext('afoot', context);
  for (const move of ['chase', 'zoom', 'trot']) assert.match(afoot(player, { move: `${player.coat}-${move}-flow`, seq: [0], speed: 200, to: 5 }).move, /kit-walk/);
  assert.match(afoot(player, { move: `${player.coat}-stalk-flow`, seq: [0], speed: 85, to: 5 }).move, /kit-walk/);
  assert.equal(afoot(cats.get('a'), { move: 'tabby-chase-flow', speed: 200, to: 5 }).move, 'tabby-chase-flow');
  const dot = swing('laser', 60, (t) => [here + 120 * Math.sin(t / 8), 10]);
  assert.ok(dot.dab > 0 && dot.catch === 0, `it slaps the dot and looks under its paws: ${JSON.stringify(dot)}`);
  // Nobody stands on a kitten: the grown one runs past it, and that is all. One that sits in the way gets up for that.
  assert.ok(aside > 500 && slid < 20 && !hasty, `they go ${aside.toFixed()} points out of the way, slide ${slid.toFixed(1)}, and ${hasty} times it was still running`);
  assert.ok(longest < 400, `feet that do not go with how fast it is: ${longest} ms`);
  assert.ok(heaped < 2_000, `one kitten sits on another: ${heaped} ms`);
  let [near, all] = [0, 0];
  const apart = () => {
    played();
    const [p, q] = [player.sport, cats.get('a').sport];
    if (!p || !q || p.air || q.air || p.mode === 'flop') return; // flat on its belly it cannot get out of the way
    all++;
    if (Math.abs(p.x - q.x) < 44 && Math.abs(p.vx) < 150 && Math.abs(q.vx) < 150) near++;
  };
  heard.point({ payload: { x: here, y: floor - 250 } });
  bait(cats.get('a'), now, 'rod');
  for (let t = 0; t < 60; t += 0.05) {
    heard.point({ payload: { x: here + 200 * Math.sin(t / 3), y: floor - line - 50 * Math.sin(t) } });
    advance(50, apart);
  }
  assert.ok(all > 200 && near / all < 0.05, `they stand on each other: ${near} of ${all}`);
  assert.ok(paced > 100 && stuck / paced < 0.15, `on the spot with its paws going: ${stuck} of ${paced}`);
  // With less movement the game is over at once, and in the next one nobody goes anywhere.
  heard.calm({ payload: true });
  assert.ok(kits().every((cat) => !cat.sport));
  advance(1_000);
  bait(player, now, 'rod');
  const put = player.where(now);
  for (let t = 0; t < 10; t += 0.1) {
    heard.point({ payload: { x: here + 200 * Math.sin(t), y: floor - 120 } });
    advance(100, () => { for (const cat of kits()) assert.ok(!cat.sport && !/-(bound|plop|dab)/.test(cat.move), cat.move); });
  }
  assert.equal(player.where(now), put);
  heard.calm({ payload: false });
  heard.point({ payload: null });
  advance(60_000);
  heard.point({ payload: { x: player.x, y: floor - 60 } });
  bait(player, now, 'ball');
  advance(26_000, played);
  assert.ok(!rod() || rod().thrown < now);
  advance(90_000, played);
  assert.ok(!rod() && kits().every((cat) => !cat.sport && !cat.busy));

  // Petted, taken up, thrown, put on the tower and called down from it.
  clear();
  come(of('m', 'x', 'rest'), of('n', 'x', 'work'), of('o', 'y', 'work'), of('y', 'y', 'work'));
  advance(20_000, look);
  const kit = cats.get('o');
  kit.treat('pet', now);
  assert.equal(part(kit), 'pet');
  const pleased = new Set();
  for (let t = 0; t < 120_000 && kit.busy; t += 500) {
    pleased.add(part(kit));
    advance(500, look);
  }
  assert.deepEqual([...pleased], ['pet', 'roll'], 'it likes that');
  assert.equal(kit.busy, null, 'it goes back to what it does');
  const hold = (up) => {
    const at = [kit.where(now), floor - 8 - kit.up - 20];
    heard.point({ payload: { x: at[0], y: at[1] } });
    stage.heard.pointerdown(press(...at));
    assert.ok(kit.held && kit.move.replace(/-flow$/, '') === `${kit.coat}-hang`, 'it hangs by its scruff');
    for (const pic of [kit.pic, ...kit.hung.bands.map((band) => band.pic)]) assert.ok(!pic.style.backgroundSize || pic.style.backgroundSize.split(' ').every((side) => parseFloat(side) > 0), `and it can be seen: ${pic.style.backgroundSize}`);
    advance(300, look);
    for (let i = 1; i <= 10; i++) {
      stage.heard.pointermove({ ...hand(at[0], 20 + (up * i) / 10), buttons: 1 });
      advance(30, look);
    }
  };
  hold(200);
  assert.ok(kit.hung.nh > 200);
  for (let i = 0; i < 6; i++) {
    stage.heard.pointermove({ ...hand(kit.hung.px - 40, 220), buttons: 1 });
    advance(16, look);
  }
  stage.heard.pointerup({});
  assert.equal(kit.move.replace(/-flow$/, ''), `${kit.coat}-fall`);
  advance(4_000, look);
  assert.ok(!kit.hung && !kit.up && Math.abs(kit.where(now) - kit.home) <= 240, 'it is down, and that is its seat');
  // Thrown up it paddles on its back, rolls up into a ball, and comes down flat on its belly. It does not lie there: it
  // blinks and sits up.
  const tumbles = MOVES[`${kit.coat}-flip-flow`];
  for (const way of ['plain', 'flip', 'spins', 'whirl']) {
    advance(4_000, look);
    hold(220);
    advance(600, look);
    vm.runInContext(`bag = ['${way}']; fellLast = null`, context);
    stage.heard.pointerup({});
    const { air } = kit.hung;
    assert.ok(!air.over && Boolean(air.flip) === (way !== 'plain'), `a kitten ${way}`);
    if (way === 'flip' || way === 'whirl') assert.equal(air.flip.way, 'flip', 'it is too short for a whirl');
    if (air.flip?.ball) assert.deepEqual([...air.flip.ball], [...tumbles.phases.twist.slice(-7, -5)]);
    const shown = new Set();
    let lay = 0;
    for (let t = 0; t < 8_000 && kit.hung; t += 8) {
      if (kit.move === `${kit.coat}-flip-flow`) shown.add(kit.frame);
      if (kit.hung.air.down != null) lay += 8;
      advance(8, look);
    }
    assert.ok(!kit.hung, 'it is down');
    assert.ok(lay < 1_900, `a kitten ${way}: up again after ${lay} ms`);
    if (way !== 'plain') for (const frame of [tumbles.phases.reach.at(-1), ...tumbles.phases.land]) assert.ok(shown.has(frame), `a kitten ${way}: ${frame} of ${[...shown]}`);
  }
  advance(4_000, look);
  heard.point({ payload: { x: 5, y: 5 } });
  heard.thing({ payload: 'tower' });
  advance(30_000, look);
  const tower = vm.runInContext('things', context).get('tower');
  assert.ok(!kit.place, 'it does not go up by itself');
  for (const state of ['wait', 'rest', 'work', 'gone']) {
    const all = (own) => [of('m', 'x', 'rest'), of('n', 'x', 'work'), ...(own === 'gone' ? [] : [of('o', 'y', own)]), of('y', 'y', 'work')];
    come(...all('work'));
    if (!kit.on) {
      hold(120);
      const place = tower.places.find((each) => !each.cat);
      stage.heard.pointermove({ ...hand(tower.x + place.dx, place.up + 40), buttons: 1 });
      advance(600, look);
      stage.heard.pointerup({});
      heard.point({ payload: { x: 5, y: 5 } });
      advance(20_000, look);
      assert.ok(kit.on && kit.on.thing === tower, 'put there, it is on the tower');
    }
    come(...all(state));
    if (state === 'gone') break;
    for (let t = 0; t < 200_000; t += 500) {
      advance(500, look);
      if (kit.on) assert.ok(kit.step?.to == null && !antic(kit), 'it goes nowhere up there, and keeps out of mischief');
      if (kit.on || (!antic(kit) && kit.step?.to == null)) assert.match(part(kit), { work: /^(code|knead|type|file|watch-2|plan)$/, wait: /^(call|bell)$/, rest: /^(loaf|sleep|groom|walk|leap|tilt|teddy|box|rump|meer)$/ }[state]);
    }
  }
  for (let t = 0; t < 30_000 && cats.has('o'); t += 100) advance(100, look);
  assert.ok(!cats.has('o'), 'it comes down and is gone');
  heard.thing({ payload: 'tower' });

  // Catnip is for kittens too, and they walk to it.
  clear();
  come(of('a', 'a', 'work'), of('k', 'a', 'rest'), of('l', 'a', 'wait'));
  advance(20_000, look);
  for (const by of [0, 400, 1100]) { // near them, a walk away, and too far
    const at = Math.round(cats.get('k').where(now)) - by;
    vm.runInContext(`last = { x: ${at}, y: 300 }; strew(cats.get("a"), performance.now())`, context);
    assert.ok(kits().every((c) => c.busy === 'nip'));
    let went = 0;
    advance(15_000, () => { look(); if (kits().some((c) => c.busy === 'nip' && (c.step?.to != null || /-(roll|leap)/.test(c.move)))) went++; });
    assert.equal(went > 0, by < 1000, by < 1000 ? 'they go' : 'they only look there');
    if (by === 400) { // they come on foot, late, and it lies there until they have had their go
      const rolled = new Set();
      for (let t = 0; t < 20_000; t += 100) {
        advance(100, look);
        for (const c of kits()) if (/-(topple|roll|tail)/.test(c.move) && c.busy === 'nip') rolled.add(c);
        assert.ok(kits().every((c) => !/-(chase|zoom|trot)/.test(c.move)), 'on foot');
      }
      assert.equal(rolled.size, 2, 'and both roll in it');
    }
    advance(45_000, look);
    assert.ok(kits().every((c) => !c.busy), 'and back');
  }
  advance(60_000, look);
  { // First it sniffs until it sneezes, which gives it a turn, and then it pats at the powder.
    vm.runInContext("last = { x: Math.round(cats.get('k').where(performance.now())) - 60, y: 300 }; strew(cats.get('a'), performance.now())", context);
    const seen_ = new Map(kits().map((each) => [each, []]));
    advance(60_000, () => {
      look();
      for (const [each, list] of seen_) if (each.move === `${each.coat}-sniff-flow` && list.at(-1) !== each.frame) list.push(each.frame);
    });
    for (const [each, list] of seen_) {
      const { sniff, sneeze, who, pat } = MOVES[`${each.coat}-sniff-flow`].phases;
      const firsts = [sniff[0], sneeze.at(-1), who[0], pat[0]].map((frame) => list.indexOf(frame));
      assert.ok(firsts.every((at, i) => at >= 0 && (!i || at > firsts[i - 1])), `${each.coat} sneezes: ${firsts}`);
    }
    advance(60_000, look);
    assert.ok(kits().every((c) => !c.busy), 'and back');
  }

  // Water: the bottle is nothing to them, asked from their own menu too, but one that is hit shakes itself or enjoys it,
  // where it is.
  const fond = vm.runInContext('likesWater', context);
  for (const own of [false, true]) for (const [id, state] of [['k', 'rest'], ['l', 'wait']]) { // one at a time, or another sits in the way
    clear();
    come(of('a', 'a', 'work'), of(id, 'a', state));
    advance(20_000, look);
    const [wet, parent] = [cats.get(id), cats.get('a')];
    vm.runInContext('last = { x: 1500, y: 300 }', context);
    for (let t = 0; t < 60_000 && !(wet.where(now) === wet.home && wet.step.to == null && !antic(wet)); t += 100) advance(100, look); // it may be on a walk
    context.asked = own ? wet : parent;
    vm.runInContext("bait(asked, performance.now(), 'spray')", context);
    const at = [wet.where(now) + (wet.home > parent.home ? 90 : -90), floor - 36]; // low: it may lie there asleep
    heard.point({ payload: { x: at[0] + (wet.home > parent.home ? 60 : -60), y: at[1] } });
    heard.point({ payload: { x: at[0], y: at[1] } });
    advance(1_500, look);
    assert.ok(kits().every((c) => !c.sport && c.busy !== 'water'), 'the bottle alone is nothing to them');
    vm.runInContext('frolics = performance.now() + 60_000', context); // and nobody falls over just then: the water goes over one that lies there
    stage.heard.pointerdown(press(...at));
    const did = new Set();
    for (let t = 0; t < 12_000 && wet.busy !== 'water'; t += 40) { // from further and further off, or it all goes over its head or into another one's coat
      const x = at[0] + Math.sign(at[0] - wet.home) * ((t / 10) % 130);
      heard.point({ payload: { x: Math.min(window.innerWidth - 20, Math.max(20, x)), y: at[1] } });
      advance(40, look);
    }
    const stood = wet.where(now); // at home, or where it was playing
    advance(2_500, () => { look(); if (wet.busy === 'water') did.add(part(wet)); });
    stage.heard.pointerup({ type: 'pointerup' });
    const hopped = wet.where(now) - stood; // one that does not like it may hop back once, away from the water
    assert.ok(did.size && (hopped === 0 || (did.has('spook') && !fond(wet) && Math.abs(hopped) < 60 && Math.sign(hopped) === Math.sign(stood - at[0]))), `${wet.coat} is hit and stays: ${[...did]}, ${hopped} away`);
    vm.runInContext("quit('escape', performance.now())", context);
    for (let t = 0; t < 30_000; t += 500) {
      advance(500, () => { look(); if (wet.busy === 'water') did.add(part(wet)); });
    }
    assert.ok(did.has(fond(wet) ? 'splash' : 'groom'), `${wet.coat}: ${[...did]}`);
    assert.ok(kits().every((c) => !c.busy && !c.sport), 'and back');
    heard.point({ payload: { x: 5, y: 5 } });
  }
  { // As it was filmed: it ducks, shakes itself once, is thrown on its bottom by it and sits up, all where it is. Water flies
    // off its coat only while it shakes.
    clear();
    come(of('a', 'a', 'work'), of('k', 'a', 'rest'), of('l', 'a', 'wait'));
    advance(20_000, look);
    const [wet] = kits();
    wet.self.nature = 'neatnik'; // which never is
    const film = `${wet.coat}-shake-flow`;
    vm.runInContext('frolics = performance.now() + 60_000', context);
    for (let t = 0; t < 60_000 && (wet.busy || antic(wet) || wet.step.to != null); t += 100) advance(100, look);
    context.asked = cats.get('a');
    vm.runInContext("last = { x: 1500, y: 300 }; bait(asked, performance.now(), 'spray')", context);
    assert.ok(vm.runInContext('(cat) => drips(cat, rod, performance.now())', context)(wet) !== false && wet.busy === 'water');
    const from = wet.where(now);
    const [spook, scared] = [MOVES[`${wet.coat}-spook-flow`], []];
    for (let t = 0; t < 6_000 && wet.move !== film; t += 16) {
      if (wet.move === `${wet.coat}-spook-flow` && scared.at(-1) !== wet.frame) scared.push(wet.frame);
      advance(16, look);
    }
    assert.deepEqual(scared, [...spook.order].filter((frame, i) => frame !== spook.order[i - 1]), 'a fright first, all of it');
    assert.ok(Math.abs(wet.where(now) - from) > 25 && Math.abs(wet.where(now) - from) < 60, `one hop: ${wet.where(now) - from}`);
    const [stood, frames, flew, known] = [wet.where(now), [wet.frame], new Set(), new Set()];
    for (let t = 0; t < 12_000; t += 16) {
      advance(16, look);
      if (wet.move !== film) break;
      if (frames.at(-1) !== wet.frame) frames.push(wet.frame);
      const { drops } = vm.runInContext('rod', context);
      if (drops.some((each) => !known.has(each))) flew.add(wet.frame);
      drops.forEach((each) => known.add(each));
      assert.equal(wet.where(now), stood, 'it stays where it is');
    }
    const { order, phases } = MOVES[film];
    assert.deepEqual(frames, [...order].filter((frame, i) => frame !== order[i - 1]), 'once, from the first frame to the last');
    assert.ok(flew.size > 5 && [...flew].every((frame) => phases.shake.includes(frame) || frame === phases.over[0]), `water flies off it while it shakes, and not before or after: ${[...flew]}`);
    advance(500, look);
    assert.equal(part(wet), 'groom', 'and then it washes');
    const moves = new Set();
    vm.runInContext('(cat) => drips(cat, rod, performance.now())', context)(wet);
    advance(3_000, () => { look(); moves.add(part(wet)); });
    assert.ok(moves.has('shake') && !moves.has('spook'), `by the second time it knows: ${[...moves]}`);
    vm.runInContext("quit('escape', performance.now())", context);
    advance(20_000, look);
    assert.ok(!wet.busy);
    heard.point({ payload: { x: 5, y: 5 } });
  }
  for (const how of ['ends', 'calm', 'crowded']) { // In the middle of the fright its session ends, or less movement is asked for; or somebody sits where it would hop.
    clear();
    come(of('a', 'a', 'work'), of('k', 'a', 'rest'), of('l', 'a', 'wait'));
    advance(20_000, look);
    const [wet] = kits();
    wet.self.nature = 'neatnik'; // which never is
    vm.runInContext('frolics = performance.now() + 60_000', context);
    for (let t = 0; t < 60_000 && (wet.busy || antic(wet) || wet.step.to != null); t += 100) advance(100, look);
    Object.assign(context, { asked: cats.get('a'), wet });
    vm.runInContext("last = { x: 1500, y: 300 }; bait(asked, performance.now(), 'spray')", context);
    const [sat, next] = [wet.where(now), kits().find((c) => c !== wet)];
    if (how === 'crowded') { // the water comes from the other side
      next.x = next.home = sat - 60;
      vm.runInContext('rod.nx = wet.x + 80', context);
    }
    vm.runInContext('drips(wet, rod, performance.now())', context);
    advance(150, look);
    assert.equal(part(wet), 'spook');
    if (how === 'crowded') {
      for (let t = 0; t < 6_000 && part(wet) === 'spook'; t += 40) { advance(40, look); assert.equal(wet.where(now), sat, 'not on top of the next one'); }
      assert.equal(part(wet), 'shake');
    } else if (how === 'calm') {
      vm.runInContext("quit('escape', performance.now()); hush(true)", context);
      advance(3_000, look);
      assert.ok(!wet.busy && Math.abs(wet.where(now) - wet.home) < 1, `with less movement it is back at once: ${wet.busy}, ${wet.where(now) - wet.home}`);
      vm.runInContext('hush(false)', context);
    } else {
      come(...['a', next.id].map((id) => of(id, 'a', 'work')));
      vm.runInContext("quit('gone', performance.now())", context);
      for (let t = 0; t < 1_000; t += 40) advance(40, look);
      assert.ok(!['spook', 'shake', 'groom'].includes(part(wet)), `it goes at once, and does not dry itself first: ${part(wet)}`);
    }
    vm.runInContext("if (rod) quit('escape', performance.now())", context);
    advance(20_000, look);
    heard.point({ payload: { x: 5, y: 5 } });
  }
  { // One that is fond of water pats at the puddle, where it sits: it splashes when a paw comes down, and not between.
    clear();
    come(of('a', 'a', 'work'), of('k', 'a', 'rest'));
    advance(20_000, look);
    const wet = cats.get('k');
    wet.self.nature = 'rascal'; // which always is
    assert.ok(fond(wet));
    const film = `${wet.coat}-splash-flow`;
    vm.runInContext('frolics = performance.now() + 60_000', context);
    for (let t = 0; t < 60_000 && (wet.busy || antic(wet) || wet.step.to != null); t += 100) advance(100, look);
    context.asked = cats.get('a');
    vm.runInContext("last = { x: 1500, y: 300 }; bait(asked, performance.now(), 'spray')", context);
    vm.runInContext('(cat) => drips(cat, rod, performance.now())', context)(wet);
    const [stood, shown, flew, known] = [wet.where(now), new Set(), new Set(), new Set()];
    let ms = 0;
    for (; ms < 15_000 && (wet.move === film || !shown.size); ms += 16) {
      advance(16, look);
      if (wet.move !== film) continue;
      shown.add(wet.frame);
      const { drops } = vm.runInContext('rod', context);
      if (drops.some((each) => !known.has(each))) flew.add(wet.frame);
      drops.forEach((each) => known.add(each));
      assert.equal(wet.where(now), stood, 'it stays where it is');
    }
    const { order, phases } = MOVES[film];
    assert.deepEqual([...shown].sort((a, b) => a - b), [...new Set(order)].sort((a, b) => a - b), 'all of it, once or twice');
    assert.ok(ms > order.length * 40 && ms < order.length * 90, `${ms} ms`);
    const next = new Set(phases.slap.flatMap((frame) => [frame, order[order.lastIndexOf(frame) + 1]])); // looked at a moment later
    assert.ok(flew.size >= 2 && [...flew].every((frame) => next.has(frame)), `the water flies where a paw hits it: ${[...flew]}, ${phases.slap}`);
    vm.runInContext("quit('escape', performance.now())", context);
    advance(20_000, look);
    assert.ok(!wet.busy);
    heard.point({ payload: { x: 5, y: 5 } });
  }
  clear();
  come(of('a', 'a', 'work'), of('k', 'a', 'rest'), of('l', 'a', 'wait'));
  advance(20_000, look);

  { // Four of them, each in another coat, are hit at the same moment: none is without its picture for a moment.
    clear();
    const ids = Object.fromEntries(['tabbykit', 'cheesekit', 'tuxedokit', 'calicokit'].map((coat) => [coat, null]));
    come(...['a', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r'].map((id, i) => of(id, i < 1 ? 'a' : i < 5 ? 'a' : 'b', i ? 'rest' : 'work')));
    advance(20_000, look);
    for (const each of kits()) ids[each.coat] ??= each;
    const wet = Object.values(ids).filter(Boolean);
    assert.equal(wet.length, 4, 'one in each coat');
    vm.runInContext('frolics = performance.now() + 60_000', context);
    context.asked = cats.get('a');
    vm.runInContext("last = { x: 1500, y: 300 }; bait(asked, performance.now(), 'spray')", context);
    advance(1_000, look);
    for (const each of wet) vm.runInContext('(cat) => drips(cat, rod, performance.now())', context)(each);
    const [seen_, moves] = [vm.runInContext('seen', context), new Set()];
    advance(12_000, () => {
      look();
      for (const each of wet) {
        moves.add(each.move);
        assert.ok(seen_.has(each.move), `${each.move} is shown before it was read`);
      }
    });
    assert.equal(new Set([...moves].filter((move) => /-(shake|splash)-flow/.test(move)).map((move) => move.split('-')[0])).size, 4, `each in its own films: ${[...moves]}`);
    vm.runInContext("quit('escape', performance.now())", context);
    advance(20_000, look);
    const [CAP, held, stays] = ['CAP', 'total(warmed.keys())', 'total(kept())'].map((name) => vm.runInContext(name, context));
    vm.runInContext('room(0)', context);
    assert.ok(vm.runInContext('total(warmed.keys())', context) <= Math.max(CAP, stays), `and afterwards they are let go of: ${held}`);
    heard.point({ payload: { x: 5, y: 5 } });
  }

  { // What only kittens do, by themselves: every few minutes one of them, which goes nowhere and comes back to how it lay.
    const [ROMPS, romping] = ['ROMPS', 'romping'].map((name) => vm.runInContext(name, context));
    const due = () => vm.runInContext('romped = performance.now() + 1', context);
    const quiet = () => vm.runInContext('frolics = performance.now() + 600_000', context);
    const only = (...romps) => { // whoever wants a say in it has it: nothing but these
      context.wanted = romps;
      vm.runInContext('ROMPING.taste = (cat, romp) => (wanted.length === 0 || wanted.includes(romp) ? 1 : 0)', context);
    };
    const made = (coat) => Object.keys(ROMPS).filter((romp) => MOVES[`${coat}-${romp}-flow`]);
    const littered = ['a', 'b', 'c', 'd'].map((id) => of(id, id, 'work'));
    const first = (state) => { // a kitten of the first coat, tabby, and its parent
      clear();
      vm.runInContext("family.who.r = guest('tabby', true)", context);
      come(of('r', 'r', state, false));
      advance(12_000, look);
      return cats.get('r');
    };
    const starts = (cat) => {
      for (let t = 0; t < 600_000 && !romping(cat); t += 40) {
        quiet();
        if (cat.step?.to == null && cat.move.includes('-loaf')) due();
        advance(40, look);
      }
      assert.ok(romping(cat), `${cat.coat} does something of its own: ${cat.move}`);
    };
    for (const coat of ['tabbykit', 'cheesekit', 'calicokit', 'tuxedokit']) for (const romp of made(coat)) {
      const m = MOVES[`${coat}-${romp}-flow`];
      assert.ok(m.per > 0.0416 && m.per < 0.0417 && m.loop === false, `${coat}-${romp} is a film, played once`);
    }

    only('nod');
    let kit = first('rest');
    starts(kit);
    let ends = 0;
    let shown_ = kit.frame;
    for (; romping(kit) && ends < 120_000; ends += 20) {
      quiet();
      advance(20, look);
      assert.ok(kit.where(now) === kit.home, 'it stays where it is');
      if (romping(kit)) shown_ = kit.frame;
    }
    assert.ok(ends > 20_000 && ends < 70_000, `it sleeps a while and wakes: ${ends}`);
    assert.equal(shown_, MOVES['tabbykit-nod-flow'].order.at(-1), 'the last that is seen is the end of it');
    assert.match(part(kit), /^loaf$/, 'and it lies as before');

    // Each of the others too: it is over after a while, near its seat, and then the kitten lies there as before. Those of any coat.
    for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) for (const romp of made(`${coat}kit`)) {
      only(romp);
      clear();
      vm.runInContext(`family.who.r = guest('${coat}', true)`, context);
      const family = romp === 'snug' ? [of('r', 'r', 'rest', false)] : [];
      if (family.length) { // towards its parent, and not without one
        come(...family);
        advance(12_000, look);
        for (let t = 0; t < 400_000; t += 500) { quiet(); due(); advance(500, look); assert.ok(!romping(cats.get('r')), 'there is nobody to knead'); }
        clear();
        vm.runInContext(`family.who.a = guest('${coat}', false)`, context);
        come(of('a', 'a', 'work'), of('r', 'a', 'rest'));
      } else come(of('r', 'r', 'rest', false));
      advance(12_000, look);
      const one = cats.get('r');
      assert.equal(one.coat, `${coat}kit`);
      starts(one);
      assert.equal(part(one), romp, 'what it is inclined to');
      const m = MOVES[`${coat}kit-${romp}-flow`];
      if (romp === 'snug') assert.equal(one.flip, cats.get('a').home < one.home, 'it faces its parent');
      let last = one.frame;
      let far = 0;
      let took = 0;
      for (; romping(one) && took < 90_000; took += 20) {
        quiet();
        advance(20, look);
        far = Math.max(far, Math.abs(one.where(now) - one.home));
        if (romping(one)) last = one.frame;
      }
      assert.ok(took > 3_000 && took < 75_000, `${coat} ${romp}: ${took} ms`);
      assert.equal(last, m.order.at(-1), `${coat} ${romp} to its end`);
      if (`${coat}-${romp}` !== 'tabby-meer') assert.equal(m.order.at(-1), m.order[0], 'which is how it began'); // that one was drawn twice, and looks the same
      assert.ok(m.paces ? far > 15 && far < 40 : far === 0, `${coat} ${romp}: ${far} from its seat`);
      for (let t = 0; t < 8_000 && part(one) !== 'loaf'; t += 20) { quiet(); advance(20, look); }
      assert.ok(part(one) === 'loaf' && one.where(now) === one.home && !one.flip, `and it lies as before: ${one.move}`);
    }
    vm.runInContext('delete family.who.a', context);

    // When its parent washes itself a kitten soon does too, but no sooner after the last of these than ever.
    if (made('tabbykit').includes('wash')) {
      only('wash');
      clear();
      vm.runInContext("family.who.a = guest('tabby', false)", context);
      come(of('a', 'a', 'rest'), of('r', 'a', 'rest'));
      advance(12_000, look);
      const could = () => !romping(cats.get('r')) && vm.runInContext("rompable(cats.get('r')).length > 0 && nestled(cats.get('r')) && !groomed(cats.get('r')) && performance.now() - began > 130_000 && cats.get('a').step?.to == null", context);
      for (let tries = 1; ; tries++) {
        for (let t = 0; t < 7_200_000 && !could(); t += 100) { quiet(); advance(100, look); }
        assert.ok(could(), 'it lies beside its parent and has done nothing for a while');
        vm.runInContext("{ romped = performance.now() + 200_000; const a = cats.get('a'); a.step = null; a.script = (function* () { yield rounds('tabby-groom', 14); yield* does(a); })(); a.next(performance.now()); }", context);
        let [after, itself, off] = [0, 0, false]; // ms, for so long of that it was washing by itself, and whether it had just gone to sleep or for a stroll
        for (; after < 40_000 && !romping(cats.get('r')); after += 100) { const { move } = cats.get('r'); itself += move.includes('-groom') ? 100 : 0; off ||= /-(sleep|walk|waddle)/.test(move); quiet(); advance(100, look); }
        if (off && tries < 8) continue; // it is up to something else: another time
        assert.ok(after >= 1_000 && after - itself < 6_000 && romping(cats.get('r')), `a little later: ${after}, and ${itself} of that it washed by itself`);
        break;
      }
      vm.runInContext('delete family.who.a', context);
    }

    only(); // as they like
    const seenAt = [];
    let was = false;
    come(...littered, of('r', 'r', 'rest', false), of('k', 'a', 'rest'), of('l', 'b', 'wait'), of('p', 'c', 'work'));
    for (let t = 0; t < 3_600_000; t += 500) {
      advance(500, look);
      const at = kits().filter(romping);
      const up = kits().filter((cat) => romping(cat) || antic(cat));
      assert.ok(up.length < 2, `one at a time, pranks and all: ${up.map((cat) => cat.move)}`);
      for (const cat of at) assert.ok(ROMPS[part(cat)].in.includes(cat.state), `${cat.coat} does not do that at ${cat.state}`);
      if (at.length && !was) seenAt.push(now);
      was = at.length > 0;
    }
    assert.ok(seenAt.length > 4 && seenAt.length < 31, `${seenAt.length} times in an hour`);
    for (let i = 1; i < seenAt.length; i++) assert.ok(seenAt[i] - seenAt[i - 1] > 119_000, 'never twice in two minutes');

    only('nod');
    // Three that could: hidden for a while in the middle of it, there is still only one at it.
    clear();
    vm.runInContext("for (const id of ['r', 'nod-1', 'nod-2']) family.who[id] = guest('tabby', true)", context);
    come(...['r', 'nod-1', 'nod-2'].map((id) => of(id, id, 'rest', false)));
    advance(15_000, look);
    due();
    for (let t = 0; t < 60_000 && !kits().some(romping); t += 40) advance(40, look);
    advance(2_000, look);
    heard.curtain({ payload: false });
    advance(301_000);
    heard.curtain({ payload: true });
    for (let t = 0; t < 120_000; t += 100) {
      advance(100, look);
      assert.ok(kits().filter(romping).length < 2, 'one at a time after that too');
    }

    // Less movement and back is no way to have it sooner, and a kitten without the pictures wakes nobody.
    kit = first('rest');
    starts(kit);
    const from = vm.runInContext('romped', context);
    heard.calm({ payload: true });
    advance(1_000, look);
    heard.calm({ payload: false });
    advance(100, look);
    assert.ok(vm.runInContext('romped', context) >= from, 'what was agreed stays');
    clear();
    vm.runInContext("family.who['nod-3'] = guest('tabby', true)", context);
    come(of('nod-3', 'nod-3', 'wait', false));
    advance(12_000, look);
    assert.equal(vm.runInContext('gambol(performance.now())', context), Infinity, 'nothing it could do while it waits');

    // Whatever comes, it is not in the way of that.
    kit = first('rest');
    starts(kit);
    advance(9_000, look);
    come(of('r', 'r', 'wait', false));
    advance(200, look);
    assert.match(part(kit), /^(call|bell|walk)$/, `it waits for you at once: ${kit.move}`);
    kit = first('rest');
    starts(kit);
    advance(3_000, look);
    kit.treat('pet', now);
    advance(200, look);
    assert.equal(part(kit), 'pet', 'petted');
    advance(60_000, look);
    kit = first('rest');
    starts(kit);
    advance(3_000, look);
    stage.heard.pointerdown(press(kit.where(now), floor - 24));
    heard.point({ payload: { x: kit.where(now) + 60, y: floor - 160 } });
    advance(400, look);
    assert.ok(/^(hang|fall)$/.test(part(kit)), `taken up: ${kit.move}`);
    stage.heard.pointerup({});
    advance(20_000, look);
    kit = first('rest');
    starts(kit);
    advance(3_000, look);
    heard.calm({ payload: true });
    advance(1_500, look);
    assert.ok(!romping(kit), `with less movement it stops at once: ${kit.move}`);
    advance(60_000, look);
    assert.deepEqual([part(kit), kit.frame], ['loaf', 0], 'and lies still');
    for (let t = 0; t < 900_000; t += 500) {
      advance(500, look);
      assert.ok(!romping(kit));
    }
    heard.calm({ payload: false });

    // One that is asked what to do has its menu over it and lies there until that is away.
    kit = first('rest');
    for (let t = 0; t < 60_000 && !(kit.step?.to == null && part(kit) === 'loaf'); t += 500) advance(500, look);
    vm.runInContext("menu = { cat: cats.get('r') }", context);
    assert.equal(vm.runInContext("rompable(cats.get('r')).length", context), 0, 'under its menu it does nothing of the kind');
    vm.runInContext('menu = null', context);
    assert.equal(vm.runInContext("rompable(cats.get('r')).length", context), 1);
    // Its session ends at the very moment less movement is asked for: it goes like any other.
    starts(kit);
    advance(3_000, look);
    heard.calm({ payload: true });
    come();
    advance(5_000, look);
    assert.ok(!cats.has('r'), 'and is not kept');
    heard.calm({ payload: false });
    // The parent has only just come and has no picture yet.
    clear();
    vm.runInContext("family.who.a = guest('tabby', false)", context);
    come(of('a', 'a', 'rest'), of('r', 'a', 'rest'));
    advance(12_000, look);
    const was_ = cats.get('a').move;
    cats.get('a').move = undefined;
    assert.equal(vm.runInContext("groomed(cats.get('r'))", context) || false, false);
    cats.get('a').move = was_;
    // Nor does a parent that washes itself bring one on in the first seconds.
    vm.runInContext('[lull, began, romped] = [true, -Infinity, 0]; gambol(performance.now())', context);
    assert.ok(vm.runInContext("began + ROMPING.whiles[0] * 1000 - performance.now()", context) >= 44_000);
    vm.runInContext('delete family.who.a', context);
    only();
    vm.runInContext('ROMPING.taste = () => 1', context);
    vm.runInContext("for (const id of ['r', 'nod-1', 'nod-2', 'nod-3']) delete family.who[id]", context);
    clear();
    come(of('a', 'a', 'work'), of('k', 'a', 'rest'), of('l', 'a', 'wait'));
    advance(20_000, look);
  }

  // With less movement nobody goes anywhere.
  heard.calm({ payload: true });
  come(of('a', 'a', 'work'), of('k', 'a', 'rest'), of('l', 'a', 'wait'), of('p', 'a', 'work'));
  assert.ok(!cats.get('p').comes);
  advance(100_000, look); // what they are at goes to its end
  for (let t = 0; t < 120_000; t += 500) {
    advance(500, look);
    for (const cat of kits()) assert.ok(cat.where(now) === cat.home && !(cat.step?.to != null && cat.dur > 0), `${cat.coat} stays: ${cat.move}`);
    assert.deepEqual([part(cats.get('k')), cats.get('k').frame], ['loaf', 0], 'the one that rests lies still');
  }
  cats.get('l').treat('pet', now);
  advance(120_000, look);
  come();
  advance(1_000, look);
  assert.equal(cats.size, 0);
  heard.calm({ payload: false });

  {
    // The kittens have a small bowl beside the other one, which goes up and away with that. Only a kitten fits in there. It
    // walks up, climbs over the rim, goes in headlong, and is in there like the others in theirs.
    const run = (code) => vm.runInContext(code, context);
    const [bowl, basin] = ['bowl', 'basin'].map((kind) => () => pieces.get(kind));
    const glazed = (cat) => /-(pour|bowl)-flow/.test(cat.move);
    let track = null;
    const shown = [];
    const see = () => {
      look();
      for (const cat of cats.values()) {
        const own = cat.coat.endsWith('kit') ? basin() : bowl();
        assert.equal(Boolean(cat.sticker), glazed(cat), 'the label is on the glass, whichever picture that is in');
        if (glazed(cat)) assert.ok(cat.on?.thing === own && cat.on === cat.place && cat.x === own.x && !cat.up && cat.off === -own.off && !cat.flip, `${cat.coat} in ${cat.on?.thing.kind}: ${cat.x} ${own?.x} ${cat.off}`);
      }
      for (const each of [bowl(), basin()]) if (each) assert.equal(each.el.classList.contains('full'), [...cats.values()].some((cat) => cat.on?.thing === each && glazed(cat)), `there is one ${each.kind}, neither two nor none`);
      if (track && glazed(track) && shown.at(-1) !== track.frame) shown.push(track.frame);
    };
    const until = (what, most, done) => {
      for (let t = 0; t < most; t += 20) {
        if (done()) return t;
        advance(20, see);
      }
      assert.fail(`${what}: not within ${most} ms`);
    };
    for (const kind of ['bowl', 'basin']) if (pieces.has(kind)) heard.thing({ payload: kind });
    assert.ok(!bowl() && !basin());
    const does = { a: 'work', b: 'work', k: 'work', l: 'work' };
    const now_ = (more) => come(...Object.entries(Object.assign(does, more)).map(([id, state]) => of(id, { k: 'a', l: 'b' }[id] || id, state)));
    now_();
    advance(40_000, look);
    heard.thing({ payload: 'bowl' });
    assert.ok(bowl() && !basin(), 'the other one is asked for by itself');
    heard.thing({ payload: 'basin' });
    assert.ok(bowl() && basin() && calls.things.at(-1).bowl === true && calls.things.at(-1).basin === true);
    for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) {
      const free = (kind, who) => run('nearest')([pieces.get(kind)], pieces.get(kind).x, 40, who);
      assert.ok(free('bowl', coat) === bowl().places[0] && !free('basin', coat), 'a cat gets into the big one');
      assert.ok(free('basin', `${coat}kit`) === basin().places[0] && !free('bowl', `${coat}kit`), 'and a kitten into the small one');
    }
    for (const id of ['k', 'l']) {
      const cat = cats.get(id);
      now_({ [id]: 'rest' });
      advance(3_000, see);
      [cat.soaks, cat.ashore] = [now + 900_000, false];
      run('again')(cat, now);
      [track, shown.length] = [cat, 0];
      until(`${cat.coat} goes to the small bowl`, 120_000, () => cat.pours);
      until(`${cat.coat} is in`, 6_000, () => !cat.pours);
      const { n, order, phases } = MOVES[`${cat.coat}-pour-flow`];
      const film = [...order].filter((frame, i) => frame !== order[i - 1]);
      const late = film.indexOf(shown[0]); // the first of them may be over before the page is drawn
      assert.ok(late >= 0 && late <= 4, `${cat.coat}: from the beginning: ${shown[0]}`);
      assert.deepEqual(shown.slice(0, film.length - late), film.slice(late), `${cat.coat}: every picture, one after the other`);
      const { sit = [], dry = [] } = phases; // it comes up and sits down only on the way in, and turns its head only once it is out
      assert.equal(new Set([...film, ...dry]).size, n, 'and none is left out');
      advance(1_000, see);
      assert.equal(cat.move, `${cat.coat}-bowl-flow`);
      now_({ [id]: 'wait' });
      advance(4_000, see);
      const box = cat.tagBox();
      assert.ok(cat.move === `${cat.coat}-bowl-flow` && Math.abs((box.left + box.right) / 2 - basin().x) < 130 && (box.low >= 45 || box.right < basin().x - 25 || box.left > basin().x + 25), `${cat.coat} stays, and its tag is over it or beside it: ${JSON.stringify(box)}`);
      cat.treat('pet', now);
      shown.length = 0;
      advance(3_000, see);
      assert.ok(cat.on && shown.includes(MOVES[`${cat.coat}-bowl-flow`].phases.blink[1]), 'petted in there it shuts its eyes');
      until('and is done', 10_000, () => !cat.busy);
      shown.length = 0;
      now_({ [id]: 'work' });
      assert.ok(until(`${cat.coat} is out`, 8_000, () => !cat.on) < 3_500, 'it pops out');
      const out = shown.splice(shown.lastIndexOf(sit.length) + 1);
      assert.ok(shown.length && shown.slice(1).every((frame, i) => frame < shown[i] || frame > 60), `the same way back: ${shown}`);
      assert.deepEqual(out, [...dry], 'and looks round');
      assert.ok(!basin().places[0].cat && Math.abs(cat.x - (basin().x - 53)) < 1, 'beside it');
      advance(60_000, see);
      assert.ok(cat.where(now) === cat.home || cat.step?.to != null, 'and goes back to its seat');
    }
    track = null;
    // They do it by themselves too, now and then.
    now_({ a: 'work', b: 'work', k: 'rest', l: 'rest' });
    let [went, was] = [0, null];
    for (let t = 0; t < 10_800_000; t += 1_000) {
      advance(1_000, see);
      const { cat } = basin().places[0];
      if (cat && !was) went++;
      was = cat;
    }
    assert.ok(went >= 4, `${went} times in three hours`);
    // It comes along when the other one is dragged, until it was dragged itself. Taken away it stays away, whatever becomes of the other one.
    const haul = (kind, by) => { const thing = pieces.get(kind); run('hold')(thing, thing.x); run('haulThing')(thing.x + by); run('setDown')(); advance(200, see); };
    const apart = bowl().x - basin().x;
    haul('bowl', -90);
    assert.equal(bowl().x - basin().x, apart, 'it comes along');
    haul('basin', -120);
    const stood = basin().x;
    haul('bowl', 60);
    assert.equal(basin().x, stood, 'and now it stays');
    run('reseat()');
    assert.equal(basin().x, stood);
    heard.seats();
    advance(500, see);
    assert.equal(bowl().x - basin().x, apart, 'back where they stood');
    run('alter')(basin(), 'away');
    advance(3_000, see);
    assert.ok(!basin() && bowl());
    run('furnish()');
    assert.ok(!basin(), 'it stays away');
    heard.thing({ payload: 'bowl' });
    heard.thing({ payload: 'bowl' });
    assert.ok(!basin() && bowl());
    heard.thing({ payload: 'basin' });
    assert.ok(basin() && bowl());
    // The bowls are taken away with somebody in there, or on the way in, and a kitten in hand is let go over it.
    const kit = cats.get('k');
    for (const at of ['in', 'pours']) {
      now_({ k: 'rest', l: 'work' });
      [kit.soaks, kit.ashore] = [now + 900_000, false];
      run('again')(kit, now);
      until('it pours', 120_000, () => kit.pours);
      if (at === 'in') until('it is in', 6_000, () => !kit.pours);
      else advance(900, see);
      heard.thing({ payload: 'basin' });
      advance(100, see);
      assert.ok(!kit.on && !kit.pours && !glazed(kit) && !basin() && bowl(), at);
      advance(30_000, see);
      heard.thing({ payload: 'basin' });
    }
    advance(60_000, see);
    now_({ k: 'work', l: 'work' });
    until('nobody is in there', 60_000, () => !basin().places[0].cat);
    advance(60_000, see);
    const px = kit.where(now);
    heard.point({ payload: { x: px, y: floor - 28 } });
    stage.heard.pointerdown(press(px, floor - 28));
    advance(400, see);
    for (let i = 1; i <= 20; i++) {
      stage.heard.pointermove({ clientX: px + ((basin().x - px) * i) / 20, clientY: floor - 28 - i * 6, buttons: 1 });
      advance(30, see);
    }
    advance(400, see);
    stage.heard.pointerup({});
    heard.point({ payload: null });
    until('it is in there with a plop', 1_500, () => kit.on === basin().places[0]);
    until('and settles', 2_500, () => !kit.pours);
    advance(600_000, see);
    assert.ok(kit.on === basin().places[0], 'it was put there, and stays, whatever its session does');
    heard.thing({ payload: 'bowl' });
    assert.ok(!bowl() && basin() && kit.on === basin().places[0], 'the big one goes, and it stays in the small one');
    heard.thing({ payload: 'basin' });
    assert.ok(!bowl() && !basin());
    heard.seats();
    advance(30_000, look);
    come();
    advance(120_000, look);
    assert.equal(cats.size, 0);
  }
}

{ // Fondness: hearts while a cat is petted, and one more of them in its menu for every so many times.
  const love = (coat) => by(coat).self.fond;
  const above = (cat) => cat.body.children.filter((el) => el.className === 'heart');
  const set = (coat, n) => (by(coat).self.fond = n);
  const waits = (cat) => above(cat).map((el) => parseFloat(el.style.animationDelay));
  heard.point({ payload: null });
  heard.cats({ payload: [] });
  advance(12_000);
  window.innerWidth = 2400;
  vm.runInContext('reseat()', context);
  heard.seats();
  const four = () => heard.cats({ payload: ['rest', 'rest', 'rest', 'rest'].map((state, i) => session(state, i)) });
  four();
  advance(25_000, check);
  const by = (coat) => [...cats.values()].find((c) => c.coat === coat);
  const pets = (cat) => { // in its menu; then the pointer goes away
    treat(cat, 0);
    heard.point({ payload: null });
    assert.equal(cat.busy, 'pet');
  };
  const over = (cat, each) => {
    let took = 0;
    for (; cat.busy === 'pet' && took < 60_000; took += 50) { advance(50, check); each?.(took); }
    return took;
  };
  for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) set(coat, 0);
  for (const cat of [...cats.values()]) {
    pets(cat);
    assert.equal(above(cat).length, 1, `${cat.coat} gives one heart to somebody it does not know yet`);
    assert.ok(cat.coat === 'tuxedo' ? waits(cat)[0] > 2000 : waits(cat)[0] < 1000, `${cat.coat} after ${waits(cat)[0]} ms`);
    const took = over(cat);
    assert.ok(took >= 4_000 && took <= 16_000, `${cat.coat} is petted for ${took} ms`);
    assert.equal(love(cat.coat), 1, 'and that is remembered');
    advance(3_000, check);
    assert.equal(above(cat).length, 0, 'the hearts are gone');
  }
  // Another heart in the menu at the third time, and then more of them go up.
  const cat = by('cheese');
  const full = () => {
    const x = cat.where(now);
    heard.point({ payload: { x, y: floor - 30 } });
    stage.heard.pointerdown(right(x, floor - 30));
    stage.heard.pointerup({});
    const small = rows(menus()[0]).flatMap((row) => row.children).filter((el) => el.className === 'fond').flatMap((el) => el.children);
    assert.equal(small.length, 5);
    heard.point({ payload: null });
    assert.equal(menus().length, 0);
    return small.filter((el) => el.className === 'full').length;
  };
  assert.equal(full(), 0);
  set('cheese', 2);
  pets(cat);
  over(cat);
  assert.deepEqual([love('cheese'), above(cat).length, full()], [3, 5, 1], 'a burst of them for the first');
  advance(3_000, check);
  set('cheese', 60);
  cat.greeted = now; // or it gives one more, for the pointer that comes to it
  pets(cat);
  const many = waits(cat);
  assert.ok(many.length === 5 && many.every((t, i) => !i || t - many[i - 1] >= 600), `one after another: ${many}`);
  assert.ok(Math.max(...many) < over(cat), 'and all of them while it is petted');
  assert.equal(full(), 4);
  // Taken by the scruff in the middle of it, it is no fonder of you than before.
  advance(3_000, check);
  const before = love('tabby');
  pets(by('tabby'));
  advance(1_500, check);
  carry(by('tabby'), by('tabby').home);
  advance(10_000, check);
  assert.equal(love('tabby'), before);

  // Rubbed with the pointer it is petted too. Going over it is not enough, nor is going to and fro slowly.
  const pass = (one, xs, ms) => {
    for (const dx of xs) {
      heard.point({ payload: { x: one.where(now) + dx, y: floor - 30 } });
      advance(ms, check);
    }
  };
  const calico = by('calico');
  assert.ok(!calico.busy);
  pass(calico, [-24, -12, 0, 12, 24], 40);
  assert.ok(!calico.busy, 'over it');
  pass(calico, [-20, 20, -20, 20, -20, 20], 900);
  assert.ok(!calico.busy, 'slowly');
  pass(calico, [0, 3, -3, 3, -3, 3, -3, 3], 60);
  assert.ok(!calico.busy, 'a hand that trembles');
  const rubs = [-20, 0, 20, 0, -20, 0, 20, 0, -20, 0, 20];
  pass(calico, rubs, 50);
  assert.equal(calico.busy, 'pet', 'to and fro');
  const had = above(calico).length;
  pass(calico, rubs, 50);
  assert.ok(above(calico).length > had, 'and more hearts for more of it');
  const fond = love('calico');
  over(calico);
  assert.equal(love('calico'), fond + 1, 'but it counts once');
  heard.point({ payload: null });
  advance(3_000, check);

  // One that is fond of you shows it when the pointer comes to it, and not every time.
  const comes = (one) => {
    heard.point({ payload: { x: one.where(now), y: floor - 30 } });
    const n = above(one).length;
    heard.point({ payload: null });
    advance(3_000, check);
    return n;
  };
  set('calico', 24);
  assert.equal(comes(calico), 0);
  set('calico', 25);
  assert.deepEqual([comes(calico), comes(calico)], [1, 0]);
  advance(180_000, check);
  assert.equal(comes(calico), 1, 'three minutes later');

  // Played with, all that came are fonder of you; a toy that was only shown is no game.
  const sums = () => ['tabby', 'calico', 'cheese', 'tuxedo'].map(love);
  const ends_ = (did) => {
    const was = sums();
    heard.point({ payload: { x: calico.where(now), y: floor - 60 } });
    vm.runInContext('bait', context)(calico, now, 'rod');
    advance(300);
    const coats = [...pack].map((c) => c.coat);
    Object.assign(vm.runInContext('rod', context).did, { bat: 0, catch: 0, pounce: 0, ...did });
    stage.heard.pointerdown(press(400, floor - 300));
    stage.heard.pointerup({});
    heard.point({ payload: null });
    const now_ = sums();
    const more = ['tabby', 'calico', 'cheese', 'tuxedo'].filter((_, i) => now_[i] > was[i]);
    advance(30_000, check);
    return [coats.sort().join(), more.sort().join()];
  };
  const [, none] = ends_({});
  assert.equal(none, '');
  const [came, fonder_] = ends_({ bat: 2 });
  assert.ok(came.includes('calico') && fonder_ === came, `${came} came, and ${fonder_} are fonder`);
  heard.cats({ payload: [] });
  advance(12_000);
}

{ // The place of all of them is chosen in the settings: they walk there, a kitten on its paws and beside its parent.
  const flank = (to) => heard.spread({ payload: to });
  const run = (code) => vm.runInContext(code, context);
  heard.point({ payload: null });
  heard.cats({ payload: [] });
  advance(60_000);
  const [was, wheel_] = [window.innerWidth, run("[...things.keys()].join()")];
  window.innerWidth = 3000;
  run('reseat')();
  heard.seats();
  const homes = () => [...cats.values()].map((cat) => cat.home);
  const crew = (n) => heard.cats({ payload: Array.from({ length: n }, (_, i) => session(['rest', 'work', 'wait', 'rest', 'work', 'wait'][i], i)) });
  const settled = () => { for (let t = 0; t < 90_000 && [...cats.values()].some((c) => !c.up && !c.place && !['calico', 'cheese'].includes(c.coat) && c.x !== c.home); t += 500) advance(500, check); };
  crew(3);
  advance(60_000, check);
  const first = homes();
  assert.ok(Math.min(...first) > 1_500, `they begin at the right: ${first}`);
  const middle = (list) => (Math.min(...list) + Math.max(...list)) / 2;
  for (const [to, apt] of [['left', (h) => Math.max(...h) < 900 && Math.min(...h) < 130], ['center', (h) => Math.abs(middle(h) - 1_500) < 240], ['wide', (h) => Math.max(...h) - Math.min(...h) > 2_300], ['right', (h) => h.every((x) => first.includes(x))]]) {
    const from = new Map([...cats.values()].map((c) => [c, c.where(now)]));
    flank(to);
    assert.ok([...cats.values()].every((c) => Math.abs(c.where(now) - from.get(c)) < 5), 'nobody is there at once');
    let far = 0;
    let before = new Map([...cats.values()].map((c) => [c, c.where(now)]));
    for (let t = 0; t < 4_000; t += 20) {
      advance(20, check);
      for (const c of cats.values()) { far = Math.max(far, Math.abs(c.where(now) - before.get(c))); before.set(c, c.where(now)); }
    }
    assert.ok(far < 60, `they go there on their paws: ${far}`);
    settled();
    if (!wheel_) assert.ok(apt(homes()), `${to}: ${homes()}`);
    for (const c of cats.values()) if (!c.up && !c.place && !['calico', 'cheese'].includes(c.coat)) assert.equal(c.x, c.home, `${c.coat} sits there`);
    const all = homes().sort((a, b) => a - b);
    assert.ok(all.every((x, i) => !i || x - all[i - 1] >= 90), `${to}: with room between them: ${all}`);
  }
  // Six of them, with and without furniture, on wide and narrow screens: always on the screen, apart, and not behind a piece.
  crew(6);
  for (const wide of [3000, 1512, 1000]) for (const kinds of [[], ['wheel', 'tower', 'bowl', 'basin']]) {
    window.innerWidth = wide;
    run('reseat')();
    for (const kind of ['wheel', 'tower', 'bowl', 'basin']) if (run('[...things.keys()]').includes(kind) !== kinds.includes(kind)) heard.thing({ payload: kind });
    for (const to of ['left', 'center', 'wide', 'right']) {
      flank(to);
      const { at, out, gap } = run('planned()');
      assert.equal(at.length, 6);
      assert.ok(at.every((x, i) => x >= 115 && x <= wide - 115 && (!i || at[i - 1] - x >= Math.min(90, (wide - 236) / 5 - 1))), `${to} ${wide} ${kinds}: ${at}`);
      assert.ok(at.every((x) => !out.some(([a, b]) => x > a && x < b)), `${to} ${wide} ${kinds}: nobody sits behind it: ${at}`);
      assert.ok(gap <= 232, 'a tag is no wider than it was');
      if (kinds.length && wide > 1000) {
        const all = ['wheel', 'tower', 'bowl'].map((kind) => pieces.get(kind));
        assert.ok(all.every((one) => all.every((other) => one === other || Math.abs(one.x - other.x) >= (one.w + other.w) / 2 - 1)), `apart at ${wide}, ${to}: ${all.map((one) => `${one.kind} ${one.x}`)}`);
      }
      if (!kinds.length || wide < 3000) continue;
      // The furniture is where they are: beside them, on either side of them, or all over the screen.
      const [wheel, tower, bowl, basin] = kinds.map((kind) => pieces.get(kind));
      const [least, most] = [Math.min(...at), Math.max(...at)];
      const where_ = `${to}: wheel ${wheel.x} tower ${tower.x} bowl ${bowl.x} basin ${basin.x} seats ${at}`;
      if (to === 'right') assert.ok([wheel, tower, bowl, basin].every(({ x }) => x < least), where_);
      if (to === 'left') assert.ok([wheel, tower, bowl, basin].every(({ x }) => x > most), where_);
      if (to === 'center') assert.ok(tower.x < least && wheel.x > most, where_);
      if (to === 'wide') assert.ok(tower.x < 900 && wheel.x > 2_100 && Math.abs(bowl.x - 1_500) < 200, where_);
      const all = [wheel, tower, bowl, basin];
      assert.ok(all.every((one) => all.every((other) => one === other || Math.abs(one.x - other.x) >= (one.w + other.w) / 2 - 1)), `apart: ${where_}`);
      // One that was dragged goes along too.
      run('hold')(wheel, wheel.x); run('haulThing')(wheel.x + 60); run('setDown')();
      const [stood, slid] = [wheel.x, wheel.el.swings.length];
      flank(to);
      assert.ok(wheel.x === stood - 60 && wheel.el.swings.length === slid + 1, `${to}: back beside them, and seen on its way`);
    }
  }
  // Another screen is chosen for them, a laptop's or one that stands on end: all are on it, and where they were once they
  // are back.
  const screen = (wide) => { window.innerWidth = wide; run('reseat')(); };
  screen(3008);
  flank('right');
  for (const [kind, x] of [['tower', 420], ['wheel', 900], ['bowl', 1_500]]) { const thing = pieces.get(kind); run('hold')(thing, thing.x); run('haulThing')(x); run('setDown')(); }
  const sits = [...cats.values()].find((cat) => !cat.place);
  [run('moved')[sits.slot], run('lairs')[sits.id]] = [1_000, [1_000, Date.now()]];
  run('seatAll')();
  const [stood_, sat, wrote] = [['tower', 'wheel', 'bowl'].map((kind) => pieces.get(kind).x), sits.home, kept.things];
  assert.deepEqual([stood_, sat], [[420, 900, 1_500], 2_008]);
  for (const wide of [1512, 1080, 3008, 1080, 1512]) {
    screen(wide);
    const all = ['tower', 'wheel', 'bowl'].map((kind) => pieces.get(kind));
    const where_ = `${wide}: ${all.map(({ kind, x }) => `${kind} ${x}`)} seat ${sits.home}`;
    assert.ok(all.every(({ x, w }) => x - w / 2 >= 0 && x + w / 2 <= wide) && sits.home >= 0 && sits.home <= wide, where_);
    assert.ok(Math.abs(all[0].x - all[1].x) >= (all[0].w + all[1].w) / 2 - 1, `the wheel is not in the tower: ${where_}`);
    screen(3008);
    assert.deepEqual([['tower', 'wheel', 'bowl'].map((kind) => pieces.get(kind).x), sits.home], [stood_, sat], `back from ${where_}`);
  }
  assert.equal(kept.things, wrote, 'nothing was written over on the way');
  for (const kind of run('[...things.keys()]')) heard.thing({ payload: kind });
  screen(3000);
  // A seat that was moved by hand is forgotten when another place is chosen, or the same one again.
  crew(2);
  advance(60_000, check);
  const [one] = cats.values();
  const put_ = (cat, x) => { [run('moved')[cat.slot], run('lairs')[cat.id], cat.home, cat.x, cat.byHand] = [3_000 - x, [3_000 - x, Date.now()], x, x, true]; cat.put(x); run('keep')(); };
  put_(one, 1_200);
  flank('right');
  assert.deepEqual([Object.keys(run('moved')), lairs()], [[], {}]);
  settled();
  assert.ok(homes().every((x) => first.includes(x) || x > 1_500));
  // Where a cat was put belongs to its session: it is there again when it comes back, whoever has come before it, and nobody else gets that seat.
  heard.cats({ payload: [] });
  advance(60_000);
  const who = (...ids) => heard.cats({ payload: ids.map((id, i) => ({ ...session('wait', i), id })) });
  who('put');
  advance(30_000, check);
  put_(cats.get('put'), 2_560);
  who();
  advance(60_000);
  assert.ok(!cats.has('put') && !Object.keys(run('moved')).length && lairs().put === 440);
  who('new');
  advance(30_000, check);
  assert.equal(cats.get('new').home, first[0] > first[1] ? first[0] : Math.max(...first), 'the first seat is where it was');
  who();
  advance(60_000);
  run('lairs').put[1] -= WEEK / 2;
  who('new', 'more', 'put'); // the second seat is close to that spot
  assert.ok(Date.now() - JSON.parse(kept.seats).put[1] < WEEK / 4, 'and the week begins anew');
  advance(30_000, check);
  assert.deepEqual([cats.get('put').home, cats.get('put').byHand], [2_560, true], 'all at once, as when the app starts: it is there first');
  assert.ok(['new', 'more'].every((id) => Math.abs(cats.get(id).home - 2_560) >= 120), `the others keep off: ${homes()}`);
  who();
  advance(60_000);
  who('new');
  advance(30_000, check);
  cats.get('new').home = 2_600;
  who('new', 'put');
  assert.ok(Math.abs(cats.get('put').home - 2_600) >= 120 && lairs().put === 440, 'somebody sits there: it goes elsewhere this time');
  // A week later it is forgotten, unless it is here.
  const today = Date.now();
  context.later = today + WEEK + 1_000;
  run('Date.now = () => later');
  run('lairs').gone_ = [900, today];
  run('keep')();
  assert.deepEqual(Object.keys(lairs()), ['put'], 'who is here is not forgotten');
  heard.seats();
  assert.deepEqual([lairs(), Object.keys(run('moved'))], [{}, []], 'back to the first seats: nothing is kept');
  // Kittens: they walk, and end beside their parent.
  heard.cats({ payload: [] });
  advance(60_000);
  heard.cats({ payload: [{ ...session('rest', 0), id: 'mum', kin: 'local_f' }, { ...session('rest', 1), id: 'one', kin: 'local_f', child: true }, { ...session('work', 2), id: 'two', kin: 'local_f', child: true }] });
  advance(60_000, check);
  flank('left');
  const paces = new Set();
  const little = [...cats.values()].filter((c) => c.coat.endsWith('kit'));
  assert.equal(little.length, 2);
  for (let t = 0; t < 120_000; t += 100) { advance(100, check); for (const c of little) if (c.step?.to != null) paces.add(c.move.split('-')[1]); }
  assert.ok(paces.has('walk') && ![...paces].some((each) => /^(chase|zoom|trot|leap)$/.test(each)), `a kitten only walks, whatever it is up to on the way: ${[...paces]}`);
  const [mum] = [...cats.values()].filter((c) => !c.child);
  const back = () => little.every((c) => c.x === c.home);
  for (let t = 0; t < 60_000 && !back(); t += 250) advance(250, check); // one may just be on its way back from a little walk
  assert.ok(mum.home < 1_300 && little.every((c) => Math.abs(c.home - mum.home) < 330) && back(), `beside it: ${homes()}, and they are at ${little.map((c) => `${c.x.toFixed()} ${c.move}`)}`);
  // With less movement they are there at once.
  heard.calm({ payload: true });
  flank('right');
  assert.ok([...cats.values()].every((c) => c.x === c.home && c.home > 1_500), `at once: ${JSON.stringify([...cats.values()].map((c) => [c.coat, c.x, c.home, c.busy, c.move, c.step?.to ?? null, c.up, Boolean(c.place), Boolean(c.arc), c.state]))}`);
  heard.calm({ payload: false });
  heard.cats({ payload: [] });
  advance(60_000);
  window.innerWidth = was;
  run('reseat')();
  heard.seats();
}

{ // The seats change while cats that rest or wait walk back to theirs: they go to the new ones, and not to the old.
  const reseat = vm.runInContext('reseat', context);
  heard.point({ payload: null });
  heard.cats({ payload: [] });
  advance(60_000);
  window.innerWidth = 2400;
  reseat();
  heard.seats();
  heard.cats({ payload: [{ ...session('work', 0), kin: 'local_a' }, session('rest', 1), session('wait', 2), { ...session('rest', 3), kin: 'local_a', child: true }] });
  advance(60_000, check);
  const three = [1, 2, 3].map((i) => cats.get(`s${i}`));
  for (const cat of three) {
    cat.x = cat.home - 300;
    vm.runInContext('again', context)(cat, now);
  }
  advance(200);
  const old = three.map((cat) => cat.home);
  const back = three.filter((cat) => cat.step.to === cat.home);
  assert.ok(back.length > 1, 'they are on their way back');
  window.innerWidth = 1900;
  reseat();
  assert.ok(three.every((cat, i) => Math.abs(cat.home - old[i]) > 100));
  advance(60_000);
  for (const cat of three) assert.ok(Math.abs(cat.where(now) - cat.home) <= (cat.state === 'rest' ? vm.runInContext('STROLL', context) : 90), `${cat.coat} is at ${cat.where(now)} and its seat at ${cat.home}`); // one that rests may be on a stroll
  window.innerWidth = 2400;
  reseat();
}

{ // What nobody was looking at, or what changed under the cats: each of these went wrong once.
  const run = (code) => vm.runInContext(code, context);
  const [luck, reseat, seatX] = ['seed', 'reseat', 'seatX'].map(run);
  const BODY = run('BODY');
  const wide = (width) => { window.innerWidth = width; reseat(); };
  const nobody = () => { heard.point({ payload: null }); send(); advance(60_000, check); assert.equal(cats.size, 0); };
  const onIt = () => Boolean(calls.grab.at(-1)?.on);
  const put = (cat, x, wait = 5_000) => {
    const y = 480 - 8 - cat.up - 30;
    stage.heard.pointerdown(press(cat.where(now), y));
    const from = cat.where(now);
    for (let i = 1; i <= 20; i++) {
      advance(40);
      stage.heard.pointermove({ clientX: from + ((x - from) * i) / 20, clientY: y, buttons: 1 });
    }
    advance(4_000); // the hand holds still until it hangs still: nothing is thrown
    stage.heard.pointerup({});
    advance(wait);
  };
  wide(2560);
  nobody();
  heard.seats();

  // The pointer holds still, and is not heard of again. A cat that walks past it leaves the clicks to what is behind it, and
  // one that sits down there takes them, as if the pointer had come to it.
  const [first, past] = [seatX(0), seatX(0) + 60];
  for (const [x, sits] of [[first, true], [past, false]]) {
    calls.grab.length = 0;
    heard.point({ payload: { x, y: 480 - 8 - 25 } });
    send('wait');
    const cat = cats.get('s0');
    let by = false;
    advance(20_000, () => {
      if (cat.step?.to == null) return;
      run('crowded = true'); // as when somebody else sits down in that moment
      by ||= Math.abs(cat.where(now) - x) < 10;
      assert.ok(!onIt(), 'it only walks past');
    });
    assert.ok(by || sits, 'it did come past');
    assert.ok(Math.abs(cat.where(now) - first) < 1, 'and sits at its seat');
    assert.equal(onIt(), sits);
    const waits = cat.queued;
    cat.queued = { to: 0 }; // it is to go on as soon as the picture for that is there
    assert.equal(run('under')(first, 480 - 8 - 25, now, true), null);
    cat.queued = waits;
    nobody();
  }
  // What the pointer brings up on a cat that says little comes up then too.
  heard.tags({ payload: 'brief' });
  heard.calm({ payload: true });
  heard.point({ payload: { x: first, y: 480 - 8 - 25 } });
  send('rest');
  for (let i = 0; i < 100 && !onIt(); i++) advance(50);
  advance(100);
  assert.ok(onIt() && cats.get('s0').peeks);
  heard.calm({ payload: false });
  heard.tags({ payload: 'full' });
  nobody();

  // The screen gets narrower. Cats that were put where it no longer is do not sit in one heap at its edge, those that were
  // put close together elsewhere stay so, and when it is wide again everybody is where it was put.
  send('wait', 'wait', 'wait', 'wait', 'wait');
  advance(30_000, check);
  const five = [0, 1, 2, 3, 4].map((i) => cats.get(`s${i}`));
  const spots = [300, 700, 1100, 1900, 1960];
  five.forEach((cat, i) => put(cat, spots[i]));
  const homes = () => five.map((cat) => Math.round(cat.home));
  const were = homes();
  were.forEach((x, i) => assert.ok(Math.abs(x - spots[i]) < 30, `put at ${spots[i]}: ${x}`));
  const known = kept.seats;
  const apart = (list) => {
    for (const a of list) for (const b of list) if (a !== b && ![a, b].every((cat) => cat === five[3] || cat === five[4])) assert.ok(Math.abs(a.home - b.home) >= BODY, `${a.home} and ${b.home}`);
    for (const { home } of list) assert.ok(home >= 116 && home <= window.innerWidth - 116, `${home} is on the screen`);
  };
  wide(1440);
  advance(30_000, check);
  apart(five);
  assert.deepEqual(homes().slice(3), were.slice(3).map((x) => x - 1120), 'these two fit there, and are as close as they were put');
  for (const cat of five) assert.ok(Math.abs(cat.where(now) - cat.home) < 1);
  assert.equal(kept.seats, known, 'where they were put is not forgotten');
  wide(2560);
  advance(30_000, check);
  assert.deepEqual(homes(), were);
  heard.cats({ payload: [1, 2, 3, 4].map((i) => session('wait', i)) }); // and one that comes back meanwhile knows its place too
  advance(30_000, check);
  wide(1440);
  send('wait', 'wait', 'wait', 'wait', 'wait');
  advance(30_000, check);
  five[0] = cats.get('s0');
  apart(five);
  wide(2560);
  advance(30_000, check);
  assert.deepEqual(homes(), were);

  // All of them come back at once, and one that has to sit elsewhere leaves the others theirs.
  put(five[2], 1468);
  const three = homes().slice(0, 3);
  nobody();
  wide(1440);
  send('wait', 'wait', 'wait');
  advance(30_000, check);
  assert.equal(Math.round(cats.get('s2').home), three[2] - 1120);
  wide(2560);
  advance(30_000, check);
  assert.deepEqual([0, 1, 2].map((i) => Math.round(cats.get(`s${i}`).home)), three);
  // One that was on its way out meanwhile and comes back has its seat on the screen.
  nobody();
  heard.seats();
  send('wait');
  advance(20_000, check);
  put(cats.get('s0'), 2050);
  send();
  advance(300);
  wide(1440);
  send('wait');
  assert.equal(cats.size, 1);
  advance(20_000); // it walks in from beyond the edge
  assert.ok(Math.abs(cats.get('s0').home - 930) < 30 && Math.abs(cats.get('s0').where(now) - cats.get('s0').home) < 1, `${cats.get('s0').where(now)}, ${cats.get('s0').home}`);
  // With furniture nearly from edge to edge they sit in front of it, and not on each other.
  wide(2560);
  const had = [...run('things').keys()];
  for (const kind of ['tower', 'wheel', 'bowl']) if (!had.includes(kind)) heard.thing({ payload: kind });
  send('wait', 'wait', 'wait');
  advance(30_000, check);
  [1700, 1850, 2000].forEach((x, i) => put(cats.get(`s${i}`), x));
  for (const width of [1440, 1280, 1024]) {
    wide(width);
    advance(10_000, check);
    const [a, b, c] = [...cats.values()].map((cat) => cat.home).sort((a, b) => a - b);
    assert.ok(b - a >= BODY && c - b >= BODY, `${width}: ${a}, ${b}, ${c}`);
  }
  wide(2560);
  for (const kind of ['tower', 'wheel', 'bowl']) if (!had.includes(kind)) heard.thing({ payload: kind });
  nobody();
  heard.seats();
  send('wait', 'wait', 'wait', 'wait', 'wait');
  advance(30_000, check);
  [0, 1, 2, 3, 4].forEach((i) => (five[i] = cats.get(`s${i}`)));

  // It gets narrower while a cat falls that nobody sees fall, or while there is a menu.
  put(five[0], 2300, 60);
  assert.ok(five[0].hung?.air, 'it is still in the air');
  heard.curtain({ payload: false });
  wide(1440);
  advance(5_000);
  heard.curtain({ payload: true });
  advance(10_000);
  assert.ok(five[0].home <= 1440 - 116 && five[0].where(now) <= 1440 - 116, `${five[0].where(now)} is on the screen`);
  wide(2560);
  put(five[1], 2100); // and one that was only pressed is where it was put, all the same
  const once = kept.seats;
  stage.heard.pointerdown(press(five[1].where(now), 480 - 8 - 30));
  advance(1_000);
  stage.heard.pointerup({});
  advance(50);
  heard.curtain({ payload: false });
  wide(1440);
  advance(5_000);
  heard.curtain({ payload: true });
  advance(10_000);
  assert.ok(five[1].where(now) <= 1440 - 116 && five[1].home <= 1440 - 116);
  assert.equal(kept.seats, once);
  wide(2560);
  const asked = five[4];
  heard.point({ payload: { x: asked.where(now), y: 480 - 8 - 25 } });
  stage.heard.pointerdown(right(asked.where(now), 480 - 8 - 25));
  assert.ok(run('menu'));
  wide(1440);
  assert.equal(run('menu'), null, 'its menu would stay beyond the edge');
  wide(2560);
  heard.seats();
  nobody();

  // The cats are hidden, or something covers them, for as long as it takes. No timer runs then, and still nothing is left
  // of the sessions that ended meanwhile, or that had just ended.
  const left = () => [cats.size, run('seats').size, stage.children.filter((el) => el.className.split(' ')[0] === 'cat').length];
  const hides = { hidden: (on) => heard.curtain({ payload: !on }), covered: (on) => { context.document.hidden = on; heard.visibilitychange(); } };
  for (const [how, hide] of Object.entries(hides)) {
    send('work', 'rest');
    advance(20_000, check);
    send('work');
    advance(100);
    assert.equal(cats.size, 2, 'one is on its way out');
    hide(true);
    assert.deepEqual(left(), [1, 1, 1], how);
    for (let i = 0; i < 40; i++) heard.cats({ payload: [{ ...session('work', 0), id: `t${i}` }] });
    assert.deepEqual(left(), [1, 1, 1], how);
    assert.equal(timers.size, 0);
    send();
    assert.deepEqual(left(), [0, 0, 0], how);
    hide(false);
    advance(1_000);
    assert.deepEqual(left(), [0, 0, 0], how);
  }
  // One that sits at something was in hand when they were hidden: what it sat at goes too.
  send('work', 'work', 'work', 'work');
  advance(20_000, check);
  let sat;
  for (let i = 0; i < 2_000 && !sat; i++) {
    advance(250, check);
    sat = [...cats.values()].find((cat) => cat.sitsAt() && Math.abs(cat.where(now) - cat.home) < 1);
  }
  assert.ok(sat, 'one of them sits at something in time');
  stage.heard.pointerdown(press(sat.where(now), 480 - 8 - 30));
  for (let i = 1; i <= 10; i++) {
    advance(40);
    stage.heard.pointermove({ clientX: sat.home - 20 * i, clientY: 480 - 8 - 60, buttons: 1 });
  }
  assert.ok(sat.prop, 'it was taken away from it');
  heard.curtain({ payload: false });
  send();
  assert.deepEqual(left(), [0, 0, 0]);
  stage.heard.pointerup({});
  heard.curtain({ payload: true });
  advance(1_000);

  // With less movement nobody goes anywhere, also not from one moment to the next: the ones that go about at their work
  // sit at it, and with the tower up they work on in the place they have.
  const stood = [...run('things').keys()];
  for (const kind of stood) heard.thing({ payload: kind });
  heard.calm({ payload: true });
  send('work', 'work', 'work', 'work');
  for (const [tower, minutes] of [[false, 2], [true, 12]]) {
    if (tower) heard.thing({ payload: 'tower' });
    advance(5_000);
    const at = new Map([...cats.values()].map((cat) => [cat, [cat.where(now), cat.up]]));
    assert.deepEqual([...at.keys()].map((cat) => cat.coat).sort(), ['calico', 'cheese', 'tabby', 'tuxedo']);
    for (let i = 0; i < minutes * 60; i++) {
      advance(1_000);
      for (const [cat, was] of at) assert.deepEqual([cat.where(now), cat.up], was, `${cat.coat} is where it was`);
    }
  }
  send();
  advance(20_000);
  send('work', 'work', 'work', 'work', 'work', 'work', 'work', 'work');
  advance(20_000);
  const there = [...cats.values()].find((cat) => cat.place) || null;
  assert.ok(there, 'those that come to work now may be up there');
  const all = [...cats.values()].map((cat) => [cat, cat.where(now), cat.up]);
  advance(1_200_000);
  for (const [cat, x, up] of all) assert.deepEqual([cat.where(now), cat.up], [x, up], `${cat.coat} works on where it is`);
  const below = [...cats.values()].filter((cat) => !cat.place).map((cat) => [cat, cat.where(now)]);
  heard.cats({ payload: [...cats.keys()].filter((id) => id !== there.id).map((id) => session('work', Number(id.slice(1)))) });
  advance(20_000);
  for (const [cat, x] of below) assert.deepEqual([cat.where(now), cat.up], [x, 0], `${cat.coat} does not go up because somebody left`);
  heard.thing({ payload: 'tower' });
  // What a cat is on is put away while it is petted there: it is on the ground at once, and after that goes about its day.
  for (const [calm, kind] of [[true, 'tower'], [false, 'tower'], [false, 'wheel'], [false, 'bowl']]) {
    nobody();
    heard.calm({ payload: calm });
    heard.thing({ payload: kind });
    send(...Array(4).fill(kind === 'wheel' ? 'work' : 'rest'));
    advance(20_000, check);
    const place = pieces.get(kind).places.at(-1);
    const cat = place.cat || [...cats.values()].find((each) => each.state !== 'gone' && !each.place && (kind !== 'bowl' || run('pours')(each.coat)));
    cat.perched = place; // as if it had been put there
    if (cat.place !== place) run('again')(cat, now);
    for (let i = 0; i < 300 && (cat.on !== place || cat.arc || cat.pours); i++) advance(100, check);
    assert.equal(cat.on, place, `${cat.coat} is on the ${kind}`);
    cat.treat('pet', now);
    advance(500);
    assert.deepEqual([cat.busy, cat.on], ['pet', place]);
    heard.thing({ payload: kind });
    assert.deepEqual([cat.busy, cat.on, cat.up], ['pet', null, 0], `the ${kind} is gone, and ${cat.coat} is on the ground`);
    assert.match(cat.el.style.transform, /,-?0px,0\)$/, 'and drawn there');
    advance(60_000, check);
    assert.ok(cat.busy !== 'pet' && !cat.up, 'and has been petted enough');
  }
  heard.calm({ payload: true });
  nobody();
  // It is turned on while they go about, and the screen gets narrower then.
  for (let i = 0; i < 20; i++) {
    heard.calm({ payload: false });
    wide(2560);
    send('work', 'work', 'work', 'work');
    advance(10_000 + 700 * i);
    heard.calm({ payload: true });
    advance(100);
    const at = new Map([...cats.values()].map((cat) => [cat, cat.where(now)]));
    advance(5_000, () => at.forEach((x, cat) => assert.equal(cat.where(now), x, `${cat.coat} stays there`)));
    advance(60_000);
    wide(1440);
    for (const cat of cats.values()) assert.ok(Math.abs(cat.where(now) - cat.home) <= 3, `${cat.coat} is at ${cat.where(now)} and its seat at ${cat.home}`);
  }
  wide(2560);
  heard.calm({ payload: false });
  heard.thing({ payload: 'tower' });
  heard.thing({ payload: 'tower' });
  for (const kind of stood) heard.thing({ payload: kind });
  nobody();
  heard.seats();
  run(`seed = ${luck}`);
}

{ // How much the tags say. Up to here all of them said everything, as the menu had it when the page came up.
  const run = (code) => vm.runInContext(code, context);
  const reseat = run('reseat');
  const say_ = (level) => { heard.tags({ payload: level }); advance(20, check); };
  const at = (cat, up) => ({ payload: { x: Math.round(cat.where(now)), y: Math.round(floor - 8 - cat.up - up) } });
  const hover = (cat, up = 20) => { heard.point(at(cat, up)); advance(20, check); };
  const beside = (cat) => [...cats.values()].some((c) => c !== cat && Math.abs(c.where(now) - cat.where(now)) < 200); // one that goes about has stopped here: the pointer may be on that one
  const alone = (cat) => {
    for (let t = 0; t < 120_000 && beside(cat); t += 250) advance(250, check);
    assert.ok(!beside(cat), `nobody stays beside ${cat.id} for two minutes`);
  };
  const leave = () => { heard.point({ payload: null }); advance(20, check); };
  /* What is to be seen of a tag: its lines, the yellow ones marked. Where nothing is, nothing can be pressed either. */
  const reads = (cat) => {
    const has = (name) => cat.tag.classList.contains(name);
    const hidden = stage.classList.contains('bare') || has('none');
    assert.equal(cat.tagBox() === null, hidden, `${cat.id} has a tag or has none`);
    assert.ok(!(has('name') && has('small')) && !(has('none') && (has('name') || has('small'))));
    return hidden ? '' : `${has('wait') ? '! ' : ''}${has('name') ? '' : `${cat.what.textContent} / `}${cat.who.textContent}`;
  };
  const all = () => [...cats.values()].map(reads);
  const meet = (a, b) => a && b && a.left < b.right && b.left < a.right && a.low < b.high && b.low < a.high;
  assert.equal(run('level'), 'full', 'as it was told when it came up');
  for (const kind of [...pieces.keys()]) heard.thing({ payload: kind });
  heard.cats({ payload: [] });
  advance(60_000, check);
  assert.equal(cats.size, 0);
  window.innerWidth = 1600;
  reseat();
  heard.seats();
  tagWide = 200;
  const doing = [['wait', 'ask', { detail: '배포할까요?' }], ['wait', 'permit', { detail: 'cargo publish' }], ['wait', 'stuck', { mins: 9 }], ['wait', 'report', { mins: 3 }], ['work', 'code'], ['rest', 'rest', { mins: 12 }]];
  const list = (...others) => doing.map(([state, what, more], i) => session(state, i, { doing: what, ...more, ...others[i] }));
  // Who goes about and who sits is a matter of coats: these as they come, and two sets that once went wrong.
  const worn = [null, ['calico', 'cheese', 'tuxedo', 'tabby', 'calico', 'cheese'], ['tabby', 'calico', 'cheese', 'tuxedo', 'cheese', 'calico']][run('seed') % 3];
  if (worn) worn.forEach((coat, i) => run(`family.who.s${i} = guest('${coat}', false)`));
  heard.cats({ payload: list() });
  run('family.who = {}');
  if (worn) assert.deepEqual([...cats.values()].map(({ coat }) => coat).sort(), [...worn].sort());
  advance(40_000, check);
  const [asks, , , reports, works, rests] = [...cats.values()];
  const lines = ['! 답 기다림 · 배포할까요? / 세션 0', '! 허락 기다림 · cargo publish / 세션 1', '! 권한 창 확인 · 9분째 / 세션 2', '! 보고 올림 · 3분 전 / 세션 3', '코딩 중 · cats.js / 세션 4', '쉬는 중 · 12분째 / 세션 5'];
  const says = { full: lines, brief: [...lines.slice(0, 3), '! 세션 3', '세션 4', ''], mine: [...lines.slice(0, 3), '! 세션 3', '', ''], none: Array(6).fill('') };
  for (const level of ['full', 'brief', 'mine', 'none', 'mine', 'full', 'brief']) {
    say_(level);
    assert.deepEqual(all(), says[level], level);
    if (level === 'none') assert.ok([...cats.values()].every((c) => c.tag.offsetWidth === 0));
    // The pointer brings all of the tag of that cat, and of nobody else, and nobody's moves for it.
    for (const cat of cats.values()) {
      if (cat.step?.to != null || beside(cat)) continue; // it walks about
      const [i, before] = [[...cats.values()].indexOf(cat), [...cats.values()].map((c) => [c.above, c.lifted])];
      hover(cat);
      assert.deepEqual(all(), says[level].map((each, n) => (n === i && level !== 'none' ? lines[i] : each)), `${level}: the pointer is on ${cat.id}`);
      assert.equal(cat.el.classList.contains('open'), level !== 'none' && says[level][i] !== lines[i], 'it is in front of the others then');
      for (const [n, c] of [...cats.values()].entries()) if (c !== cat && !(c.step?.to != null)) assert.ok(c.above === before[n][0] || c.lifted !== before[n][1], `${c.id} keeps its tag where it was, or has just sat up or lain down`);
      leave();
      assert.deepEqual(all(), says[level], `${level}: and has left ${cat.id}`);
    }
  }
  say_('whatever');
  assert.equal(run('level'), 'brief', 'what nobody knows is what it is at first');

  // From the cat to its tag and about on it the tag stays, wherever the pointer rests; and it never comes and goes under
  // a pointer that holds still.
  let turns = 0;
  const still = (cat, x, up, ms) => { // the other side says where the pointer is again and again
    let [was, changes, tall, lies, passed] = [cat.peeks, 0, cat.lifted, cat.move, false];
    for (let t = 0; t < ms; t += 40) {
      heard.point({ payload: { x: Math.round(cat.where(now) + x), y: Math.round(floor - 8 - cat.up - up) } });
      advance(40, check);
      const by = run('near');
      if (by?.coat && by !== cat) passed = true; // somebody walks by in front of it, and the pointer is on that one meanwhile
      if (cat.peeks === was) continue;
      [was, changes] = [cat.peeks, changes + (tall === cat.lifted && lies === cat.move && !cat.arc && !passed)]; // it may sit up, and its tag go with its head, or curl up beside the pointer, or jump down
      [tall, lies] = [cat.lifted, cat.move];
      if (cat.peeks) passed = false;
    }
    turns += changes;
    return changes;
  };
  for (const cat of [rests, reports]) {
    for (let up = 10; up <= cat.lifted + 10 + 40; up += 3) {
      leave();
      alone(cat);
      hover(cat);
      if (up > cat.lifted + 10 + 40) break; // it has lain down meanwhile
      assert.ok(cat.peeks);
      const tall = cat.lifted;
      assert.equal(still(cat, 0, up, 200), 0, `${cat.id}: all of it is there with the pointer ${up} up`);
      if (cat.lifted === tall && !beside(cat)) assert.equal(run('near'), cat); // or it has just lain down, and its tag with it
    }
    alone(cat);
    hover(cat); // its head may have come down in the round before, and its tag from under the pointer
    for (const x of [-90, -45, 45, 90]) assert.equal(still(cat, x, cat.lifted + 30, 200), 0, 'and to either side of it');
    still(cat, 150, cat.lifted + 30, 200);
    assert.ok(!cat.peeks, 'past the end of it it goes');
    for (const x of [0, 30, 50, 60, 64, 70, 90]) for (const up of [20, 50, cat.lifted - 4, cat.lifted + 4, cat.lifted + 12, cat.lifted + 30, cat.lifted + 40]) {
      leave();
      alone(cat);
      assert.ok(still(cat, x, up, 4_000) <= 1, `${cat.id}: it does not come and go ${x} beside it and ${up} up`);
    }
  }
  assert.ok(turns > 10, `${turns}`);
  leave();

  // Where there is no tag nothing is pressed. Once it is there it is.
  const [took, gone_] = [() => calls.grab.at(-1).on, () => run('pressed') || run('carried')];
  alone(rests); // the tag of another can be pressed
  const place_ = { x: rests.where(now), y: floor - 8 - rests.lifted - 10 - 20 };
  heard.point({ payload: place_ });
  advance(20, check);
  assert.ok(!took() && !rests.peeks, 'the pointer is where the tag would be: clicks go through');
  down(press(place_.x, place_.y));
  assert.equal(gone_(), null, 'and nobody is pressed');
  hover(rests);
  heard.point({ payload: place_ });
  advance(20, check);
  assert.ok(took());
  down(press(place_.x, place_.y));
  assert.equal(run('pressed').cat, rests, 'with the tag there it is the cat that is pressed');
  opens = 'lost'; // its window is not to be found, and the tag says so also when the pointer has gone
  stage.heard.pointerup({ type: 'pointerup' });
  for (let i = 0; i < 5; i++) await null;
  leave();
  assert.equal(reads(rests), '창을 못 찾았어요 / 세션 5');
  advance(2_000, check);
  assert.equal(reads(rests), '창을 못 찾았어요 / 세션 5');
  advance(700, check);
  assert.equal(reads(rests), '', 'and then it goes');
  say_('none');
  hover(rests);
  tap(rests.where(now), floor - 30);
  for (let i = 0; i < 5; i++) await null;
  assert.equal(reads(rests), '', 'but not where the tags are hidden');
  opens = '';
  leave();
  advance(3_000, check);

  // It has just become your turn: all of it for six seconds, and once. While the pointer is on it it is not cut down.
  for (const level of ['brief', 'mine']) {
    say_(level);
    heard.cats({ payload: list({}, {}, {}, { state: 'work', doing: 'code' }) });
    advance(9_000, check);
    const before = reads(reports);
    assert.equal(before, level === 'brief' ? '세션 3' : '');
    heard.cats({ payload: list() });
    advance(20, check);
    assert.equal(reads(reports), lines[3]);
    advance(5_900, check);
    assert.equal(reads(reports), lines[3], 'for six seconds');
    assert.ok(!reports.el.classList.contains('open'), 'like any other');
    advance(100, check);
    assert.equal(reads(reports), '! 세션 3', 'and then only its name');
    const hopped = reports.hopped;
    advance(40_000, () => { check(); assert.equal(reads(reports), '! 세션 3', 'also when the tag hops again'); });
    for (let t = 0; t < 60_000 && !(reports.hopped > hopped); t += 500) advance(500, check); // it finishes what it is at first, and a film may be long
    assert.ok(reports.hopped > hopped);
    heard.cats({ payload: list({}, {}, {}, { state: 'work', doing: 'code' }) });
    advance(9_000, check);
    heard.cats({ payload: list() });
    advance(3_000, check);
    hover(reports);
    let stayed = true;
    advance(9_000, () => {
      check();
      stayed &&= run('near') === reports;
    });
    if (!stayed) { // somebody has walked by in front of it, and the pointer was on that one
      leave();
      continue;
    }
    assert.equal(reads(reports), lines[3], 'the pointer is on it');
    assert.ok(!reports.peeks, 'and it stays as it is until that has gone');
    leave();
    assert.equal(reads(reports), '! 세션 3');
    heard.cats({ payload: list({}, {}, {}, { state: 'work', doing: 'code' }) });
    advance(9_000, check);
    heard.cats({ payload: list() });
    advance(1_000, check);
    heard.cats({ payload: list({}, {}, {}, { state: 'work', doing: 'code' }) });
    advance(20, check);
    assert.equal(reads(reports), before, 'it is not your turn any more');
    heard.cats({ payload: list() });
    advance(9_000, check);
  }
  say_('brief');
  assert.equal(reads(asks), lines[0], 'a question is all there for as long as it waits');

  // A menu keeps the tag of its cat there, and when it is put away with the pointer somewhere else the tag goes too.
  hover(rests);
  stage.heard.pointerdown(right(rests.where(now), floor - 30));
  stage.heard.pointerup({});
  assert.equal(menus().length, 1);
  heard.point({ payload: { x: menus()[0].style.left ? parseFloat(menus()[0].style.left) + 10 : 0, y: floor - 60 } });
  advance(100, check);
  assert.ok(rests.peeks);
  heard.point({ payload: null });
  advance(4_000, check);
  assert.equal(menus().length, 0);
  assert.ok(!rests.peeks, 'the menu is gone, and so is the tag');

  // With a toy on the pointer the pointer is on no cat, though it was asked for on one.
  hover(rests);
  assert.ok(rests.peeks);
  run('bait(near, performance.now(), "rod"); poke()');
  advance(200, check);
  assert.ok(!rests.peeks);
  run('quit("press", performance.now())');
  leave();
  advance(20_000, check);
  assert.deepEqual(all(), says.brief);

  // Side by side on a small screen there is room for the names, but not for all of a tag. The names cover nothing, and
  // when the pointer brings all of one the others stay where they are, under it.
  window.innerWidth = 1150;
  reseat();
  heard.seats();
  heard.cats({ payload: [0, 1, 2, 3, 4, 5].map((i) => session('work', i)) });
  let [covers, higher] = [0, 0];
  for (let t = 0; t < 360_000; t += 3_000) {
    advance(3_000, check);
    const still_ = () => [...cats.values()].filter((c) => c.lifted != null && !c.arc && !(c.step?.to != null));
    for (const cat of still_()) {
      if (!still_().includes(cat)) continue; // it has left while the pointer was on another
      const others = still_().filter((c) => c !== cat).map((c) => [c, c.above]);
      const poses = () => still_().map((c) => `${c.id} ${c.x} ${c.lifted}`).join();
      const before = poses();
      for (const [c] of others) assert.ok(!meet(cat.tagBox(), c.tagBox()), `the names of ${cat.id} and ${c.id}`);
      higher += others.some(([c]) => c.above > 0);
      hover(cat, 10);
      const same = run('near') === cat && cat.peeks && poses() === before; // or another is in front of it there, or somebody has just sat up
      if (same) for (const [c, above] of others) {
        assert.equal(c.above, above, `${c.id} keeps its tag where it was`);
        covers += meet(cat.tagBox(), c.tagBox());
      }
      leave();
    }
    leave();
  }
  assert.ok(covers > 5 && higher > 20, `${covers} ${higher}`);

  // On the tower and in the wheel. No tag covers another or a cat; one that has none leaves its room to the others; and
  // the pointer brings all of a tag there too, without anybody else's moving.
  const boards = PROPS['prop-tower'];
  Object.assign(PROPS, newTower);
  window.innerWidth = 3008;
  reseat();
  heard.seats();
  for (const kind of ['wheel', 'tower']) heard.thing({ payload: kind });
  tagWide = 216;
  const [trunk, spread, tower] = ['trunk', 'spread', 'things.get("tower")'].map(run);
  const settled = (c) => (c.berth || !c.on) && c.lifted != null && !c.arc && !c.queued && !(c.step?.to != null);
  const states = { ask: { state: 'wait', doing: 'ask' }, report: { state: 'wait', doing: 'report' }, run: { state: 'work', doing: 'run' }, code: { state: 'work', doing: 'code' }, rest: { state: 'rest', doing: 'rest' } };
  const [met, sides] = [{ name: 0, whole: 0, none: 0 }, new Set()];
  let hovered = 0;
  run('shiftThing')(tower, run('inside')(tower, 3008)); // by the right edge: there is room on one side only
  run('shiftThing')(pieces.get('wheel'), tower.x - 211);
  run('untangle')();
  for (const level of ['brief', 'mine']) {
    say_(level);
    for (const six of [['run', 'report', 'report', 'rest', 'rest', 'rest'], ['run', 'report', 'report', 'report', 'code', 'rest'], ['code', 'code', 'ask', 'report', 'rest', 'rest'], ['rest', 'rest', 'rest', 'rest', 'rest', 'run']]) {
      heard.cats({ payload: [] });
      advance(60_000, check);
      heard.cats({ payload: six.map((each, i) => session('work', i, states[each])) });
      advance(50_000, check);
      for (let t = 0; t < 40_000; t += 500) {
        advance(500, check);
        const there = [...cats.values()].filter(settled);
        for (const c of there) {
          met[c.form]++;
          if (c.berth && c.form !== 'none') sides.add(c.side);
          for (const d of there) if (c !== d) {
            assert.ok(!meet(c.tagBox(), d.tagBox()), `${level}, ${six}: the tags of ${c.id} and ${d.id}`);
            const [box, body] = [c.tagBox(), trunk(d)];
            assert.ok(!box || Math.max(0, Math.min(box.right, body.right) - Math.max(box.left, body.left)) * Math.max(0, Math.min(box.high, body.high) - Math.max(box.low, body.low)) <= 500, `${level}, ${six}: the tag of ${c.id} covers ${d.id}`);
          }
        }
      }
      for (const cat of cats.values()) {
        if (!settled(cat) || !cat.up || cat.form === 'whole') continue;
        advance(6_000, check); // a better spot that came free is taken by now
        spread();
        if (!settled(cat)) continue;
        const others = [...cats.values()].filter((c) => c !== cat && settled(c)).map((c) => [c, c.tagBox()]);
        const poses = () => [...cats.values()].filter(settled).map((c) => `${c.id} ${c.x} ${c.up} ${c.lifted}`).join();
        const before = poses();
        const { translate } = cat.tag.style;
        hover(cat);
        if (!cat.peeks || !cat.berth || poses() !== before) { // it went off just then, or somebody has sat up
          leave();
          continue;
        }
        hovered++;
        const { left, right, low, high } = cat.tagBox();
        assert.ok(right - left === 216 && high - low === 44 && left >= 4 && right <= 3004 && low >= 0, 'all of it, on the screen');
        assert.ok(cat.berth.open && reads(cat).includes(' / '));
        if (cat.form === 'none') assert.equal(cat.tag.style.translate, translate, 'it comes up where it is to be, and does not slide there');
        else if (!cat.on?.thing.ring && cat.berth.at === cat.berth.i) assert.ok(left <= cat.berth.rest.left && right >= cat.berth.rest.right && low <= cat.berth.rest.low && high >= cat.berth.rest.high, 'and over what was there of it');
        else if (!cat.on?.thing.ring) {
          const { box } = run('spots')(cat, [216, 44])[cat.berth.i];
          assert.ok(box.left < 4 || box.right > 3004 || box.low < 0, `there is room for all of it where it was: ${JSON.stringify(box)}`);
        }
        for (const [c, box] of others) assert.deepEqual(c.tagBox(), box, `${c.id} keeps its tag where it was`);
        assert.equal(still(cat, 0, 20, 2_000), 0);
        if (!cat.peeks) { // it has jumped off meanwhile, or somebody has passed
          leave();
          continue;
        }
        const there = cat.tagBox(); // it may have sat up or lain down
        assert.equal(still(cat, (there.left + there.right) / 2 - cat.x, (there.low + there.high) / 2 - cat.up, 400), 0, 'nor does it go with the pointer on it');
        leave();
        assert.ok(!cat.peeks && !cat.berth?.open);
      }
    }
  }
  assert.ok(met.name > 100 && met.none > 100 && hovered > 12 && sides.size > 1, `${JSON.stringify(met)} ${hovered} ${[...sides]}`);

  // Kittens: there is no room over one for more than what it does, and while it works its parent is right there.
  heard.cats({ payload: [] });
  advance(60_000, check);
  for (const kind of ['wheel', 'tower']) heard.thing({ payload: kind });
  for (const name of Object.keys(newTower)) delete PROPS[name];
  PROPS['prop-tower'] = boards;
  const pair = (own) => [{ ...session('work', 0), id: 'a', kin: 'local_a' }, { ...session('work', 1, own), id: 'k', kin: 'local_a', child: true }];
  const lay = { full: { code: '코딩 중 / 세션 1', rest: '쉬는 중 / 세션 1', ask: '! 답 기다림 / 세션 1', report: '! 보고 올림 / 세션 1' } };
  lay.brief = lay.mine = { code: '', rest: '', ask: lay.full.ask, report: '! 세션 1' };
  lay.none = { code: '', rest: '', ask: '', report: '' };
  const whole = { code: '코딩 중 · cats.js / 세션 1', rest: '쉬는 중 · 5분째 / 세션 1', ask: '! 답 기다림 · 합칠까요? / 세션 1', report: '! 보고 올림 · 5분 전 / 세션 1' };
  for (const [level, forms] of Object.entries(lay)) {
    say_(level);
    for (const [what, form] of Object.entries(forms)) {
      heard.cats({ payload: pair({ ...states[what], mins: 5, detail: what === 'ask' ? '합칠까요?' : what === 'code' ? 'cats.js' : '' }) });
      const kit = cats.get('k');
      advance(20, check);
      if (what === 'ask' && form && level !== 'full') assert.equal(reads(kit), whole.ask, 'it has just become your turn');
      if (what === 'report') assert.equal(reads(kit), form, 'it was your turn already');
      advance(12_000, check);
      assert.ok(/kit$/.test(kit.coat));
      assert.equal(reads(kit), form, `${level}: a kitten at ${what}`);
      if (form) assert.equal(kit.tag.offsetWidth, 92);
      hover(kit);
      assert.equal(reads(kit), level === 'none' ? '' : whole[what], `${level}: the pointer is on a kitten at ${what}`);
      if (level !== 'none') assert.equal(kit.tag.offsetWidth, 216);
      leave();
      assert.equal(reads(kit), form);
    }
  }
  heard.cats({ payload: [] });
  advance(60_000, check);
  [window.innerWidth, tagWide] = [2400, 120];
  reseat();
  heard.seats();
  say_('full');
}

{ // There are two towers to choose from. The cats on one come down and go up the other, and the choice is kept.
  const run = (code) => vm.runInContext(code, context);
  const luck = run('seed');
  window.innerWidth = 3000;
  run('reseat()');
  heard.seats();
  if (pieces.has('wheel')) heard.thing({ payload: 'wheel' });
  if (pieces.has('tower')) heard.thing({ payload: 'tower' });
  heard.cats({ payload: [0, 1, 2, 3].map((i) => session('rest', i)) });
  heard.thing({ payload: 'tower' });
  advance(90_000, check);
  const up = () => [...cats.values()].filter((cat) => cat.on?.thing.kind === 'tower');
  const kept = () => JSON.parse(context.localStorage.getItem('things')).tower;
  const news = () => calls.things.at(-1);
  const big = pieces.get('tower');
  const { x } = big;
  assert.ok(big.w === window.PROPS['prop-tower'].w && up().length >= 2 && news().old === false, `${up().length} on the big one`);
  const mine = up()[0];
  mine.perched = mine.on; // put there by hand
  const were = up();
  heard.thing({ payload: 'tower-old' });
  const small = pieces.get('tower');
  const { w, perches } = window.PROPS['prop-tower-old'];
  assert.ok(small !== big && small.w === w && !stage.children.includes(big.el) && stage.children.includes(small.el), 'the other one stands there');
  assert.deepEqual(small.places.map((place) => place.up), perches.map(([, high]) => Math.round(high) - 4));
  assert.ok(!small.pom && small.places.every((place) => !place.front && !place.lies));
  assert.deepEqual([kept().old, kept().up, news().old, news().tower], [true, true, true, true]);
  assert.equal(mine.perched.thing, small);
  const landed = new Set();
  advance(8_000, () => { check(); for (const cat of were) if (!cat.on && !cat.up && !cat.arc) landed.add(cat); });
  assert.equal(landed.size, were.length, 'they come down first');
  advance(90_000, check);
  assert.ok(up().length >= 2 && up().every((cat) => cat.on.thing === small) && mine.on === mine.perched, `${up().length} on the first one`);
  heard.thing({ payload: 'tower-old' });
  assert.equal(pieces.get('tower'), small, 'nothing happens when it is that one already');
  // Chosen while it is away it is only kept, and is the one that is put up next.
  heard.thing({ payload: 'tower' });
  heard.thing({ payload: 'tower-new' });
  assert.ok(!pieces.has('tower') && kept().old === false && kept().up === false && news().old === false && !news().tower);
  heard.thing({ payload: 'tower-up' });
  assert.deepEqual([pieces.get('tower').w, kept().up, news().tower], [big.w, true, true]);
  // The settings ask for it to be there, and may do so once more before they have heard that it is.
  const same = pieces.get('tower');
  heard.thing({ payload: 'tower-up' });
  assert.deepEqual([pieces.get('tower'), kept().up, news().tower], [same, true, true]);
  advance(60_000, check);
  // One that was dragged somewhere: the other one stands there too.
  const there = pieces.get('tower');
  run('(thing, x) => { shiftThing(thing, x); put.tower.at = width() - x; }')(there, x + 120);
  heard.thing({ payload: 'tower-old' });
  assert.equal(pieces.get('tower').x, x + 120);
  heard.thing({ payload: 'tower-new' });
  assert.equal(pieces.get('tower').x, x + 120);
  delete run('put').tower.at;
  heard.thing({ payload: 'tower' });
  heard.cats({ payload: [0, 1, 2, 3].map((i) => session('work', i)) });
  advance(20_000, check);
  window.innerWidth = 1600;
  run('reseat()');
  heard.seats();
  send('work', 'wait');
  advance(15_000, check);
  run(`seed = ${luck}`);
}

// The right button on a piece of furniture: what else it can look like, and putting it away.
{
  const run = (code) => vm.runInContext(code, context);
  const luck = run('seed');
  for (const kind of ['wheel', 'tower']) if (!pieces.has(kind)) heard.thing({ payload: kind });
  advance(30_000, check);
  const kept = (kind) => JSON.parse(context.localStorage.getItem('things'))[kind];
  const up = () => stage.children.filter((kid) => kid.classList.contains('menu'));
  const thingAt = run('thingAt');
  const open = (kind) => {
    const thing = pieces.get(kind);
    for (let high = thing.h - 6; high > 4; high -= 9) for (let x = thing.x - thing.w / 2 + 4; x < thing.x + thing.w / 2; x += 9) {
      if (thingAt(x, floor - high) !== thing || catAt(x, floor - high, now)) continue;
      heard.point({ payload: { x, y: floor - high } });
      stage.heard.pointerdown(right(x, floor - high));
      assert.equal(up().length, 1, `the menu of the ${kind}`);
      return rows(up()[0]);
    }
    assert.fail(`nothing of the ${kind} to press`);
  };
  const choose = (kind, i) => {
    const [l, t, w, h] = placed(open(kind)[i]);
    const { style } = up()[0];
    const at = [parseFloat(style.left) + l + w / 2, parseFloat(style.top) + t + h / 2];
    heard.point({ payload: { x: at[0], y: at[1] } });
    assert.ok(rows(up()[0])[i].classList.contains('on'));
    stage.heard.pointerdown(press(...at));
    assert.equal(up().length, 0, 'and it is put away');
    advance(12_000, check);
  };
  const named = (kids) => kids.map((kid) => kid.ariaLabel);
  const marked = (kids) => named(kids.filter((kid) => kid.classList.contains('now')));
  const all = open('wheel');
  assert.deepEqual([named(all), marked(all)], [['펠트와 삼줄', '고양이 귀', '밧줄 감은 것', '기본형', '치우기'], ['펠트와 삼줄']]);
  stage.heard.pointerdown(press(4, 4));
  assert.equal(up().length, 0, 'a press elsewhere puts it away');
  const { x } = pieces.get('wheel');
  const ring = () => pieces.get('wheel').ring.style.backgroundImage;
  for (const [i, look, deep] of [[1, '-ears', true], [2, '-rope', true], [3, '-old', false], [0, '', true]]) {
    const was = pieces.get('wheel');
    choose('wheel', i);
    assert.ok(pieces.get('wheel') !== was && !stage.children.includes(was.el), 'another one stands there');
    assert.deepEqual([ring(), Boolean(pieces.get('wheel').floor), pieces.get('wheel').x], [`url(sprites/prop-wheel-ring${look}.webp)`, deep, x]);
    assert.equal(kept('wheel').look, look.slice(1) || 'new');
  }
  assert.deepEqual([named(open('tower')), marked(rows(up()[0]))], [['해먹과 숨숨집', '나무 3층', '치우기'], ['해먹과 숨숨집']]);
  stage.heard.pointerdown(press(4, 4));
  choose('tower', 1);
  assert.deepEqual([kept('tower').old, pieces.get('tower').w], [true, window.PROPS['prop-tower-old'].w]);
  choose('tower', 0);
  assert.deepEqual([kept('tower').old, pieces.get('tower').w], [false, window.PROPS['prop-tower'].w]);
  for (const [kind, i] of [['wheel', 4], ['tower', 2]]) {
    choose(kind, i);
    assert.ok(!pieces.has(kind) && kept(kind).up === false, `the ${kind} is away`);
  }
  heard.point({ payload: null });
  heard.thing({ payload: 'wheel' });
  advance(15_000, check);
  run(`seed = ${luck}`);
}

// A film in two strips that goes back the way it came: there in both, back in the second and back in the first, which is
// kept meanwhile and not read again.
{
  const [TAKES, through, discard, seen, kept, warmed] = ['TAKES', 'through', 'discard', 'seen', 'kept', 'warmed'].map((name) => vm.runInContext(name, context));
  for (const [name, { after }] of Object.entries(MOVES)) if (after) assert.equal(LEFT.has(name), LEFT.has(after), `${name} faces the way ${after} does`);
  const both = ['tabby-code-flow', 'tabby-code-flow-end'];
  const had = [...both.map((name) => MOVES[name]), TAKES['tabby-code']];
  const there = [30, 24].map((n) => Array.from({ length: n }, (_, i) => i));
  const strip = (order, n, more) => ({ w: 160, h: 126, n, cols: 12, px: 1.25, tall: Array(n).fill(120), order, per: 0.041667, loop: false, ...more });
  send('work');
  advance(15_000);
  MOVES[both[0]] = strip(there[0], 30, { then: both[1] });
  MOVES[both[1]] = strip([...there[1], ...there[1].slice(0, -1).reverse()], 24, { after: both[0], stay: 23 });
  TAKES['tabby-code'] = [both[0]];
  const steps = [...through('tabby-code', 2, [], { flip: false })];
  assert.deepEqual(
    steps.map((each) => [each.move, each.seq[0], each.seq.at(-1), each.seq.length, Boolean(each.breathes), each.ahead]),
    [[both[0], 0, 29, 30, false, both[1]], [both[1], 0, 23, 24, false, both[0]], [both[1], 23, 23, 48, true, both[0]], [both[1], 22, 0, 23, false, both[0]], [both[0], 29, 0, 30, false, undefined]],
    'there, a while in the frame that is named, and back',
  );
  assert.ok(steps.every((each) => each.flip === false), 'it faces the same way there and back');
  const [one] = cats.values();
  both.forEach((name) => discard(name));
  one.script = (function* () { yield* through('tabby-code', 2, []); while (true) yield { move: 'tabby-code', seq: [0], ms: 5000 }; })();
  [one.step, one.queued] = [null, null];
  one.next(now);
  const showed = [];
  let stood = 0;
  for (let i = 0; i < 1500 && one.move !== 'tabby-code'; i++) {
    if (one.pic.film && showed.at(-1) !== `${one.move} ${one.frame}`) showed.push(`${one.move} ${one.frame}`);
    if (one.move === both[1]) assert.ok(seen.has(both[0]) && kept().has(both[0]), 'the first is wanted again and stays');
    if (one.move === both[1] && one.frame === 23) stood += 10;
    if (one.move === both[0] && showed.length > 54) assert.ok(!warmed.has(both[1]), 'on the way back the second is let go of');
    advance(10);
  }
  const way = there.flatMap((order, i) => order.map((frame) => `${both[i]} ${frame}`));
  const all = [...way, ...way.slice(0, -1).reverse()];
  assert.deepEqual(showed, all.slice(all.length - showed.length), 'every frame of both in its turn, there and back');
  assert.ok(showed.length >= all.length - 1 && stood >= 2000 && stood <= 2100, `it stays for ${stood} ms where it turns`);
  [MOVES[both[0]], MOVES[both[1]], TAKES['tabby-code']] = had;
  if (!had[1]) delete MOVES[both[1]];
  if (!had[2]) delete TAKES['tabby-code'];
  send();
  advance(15_000);
}

{ // Every language has every word that another one has, and all that the pages ask for by name. Chosen anew, it is spoken at
  // once: over the cats and in their menus.
  const all = Object.fromEntries(fs.readdirSync(new URL('words/', here)).map((name) => [name.replace('.json', ''), JSON.parse(read(`words/${name}`))]));
  const places = (words, at = '') => Object.entries(words).flatMap(([key, value]) => (typeof value === 'string' ? [`${at}${key}`] : places(value, `${at}${key}.`)));
  assert.deepEqual(Object.keys(all).sort(), ['en', 'ja', 'ko', 'zh-Hans']);
  for (const [lang, words] of Object.entries(all)) assert.deepEqual(places(words), places(all.en), `${lang} has the words English has, in the same order`);
  const there = new Set(places(all.en));
  const asked = ['settings.html', 'help.html', 'first.html', 'first.js']
    .flatMap((name) => [...read(name).matchAll(/(?:data-say|data-name)="([^"]+)"|'((?:first|samples|help)\.[\w-]+)'/g)].map(([, a, b]) => [name, a || b]));
  for (const [name, at] of asked) assert.ok(there.has(at), `${name} says ${at}`);
  const { strip, menu } = all.en;
  const run = (code) => vm.runInContext(code, context);
  for (const kind of ['pet', 'rod', 'laser', 'ball', 'spray', 'nip', 'go', 'tabby', 'calico', 'cheese', 'tuxedo', ...run('Object.values(GROUPS).flat()').filter((each) => each !== 'age'), ...['wheel', 'tower'].flatMap((kind) => run('looks')(kind).map((look) => `${kind}-${look}`))]) assert.ok(menu[kind], `a menu says ${kind}`);
  for (const doing of ['code', 'run', 'read', 'talk', 'plan', 'browse', 'think', 'retry', 'ask', 'permit', 'report', 'stuck', 'failed', 'limit', 'rest']) assert.ok(strip[doing], `a tag says ${doing}`);

  heard.cats({ payload: [session('wait', 0, { mins: 3 }), session('work', 1), session('rest', 2, { mins: 5 })] });
  advance(20_000);
  const says = () => ['s0', 's1', 's2'].map((id) => cats.get(id).said);
  assert.deepEqual(says(), ['보고 올림 · 3분 전', '코딩 중 · cats.js', '쉬는 중 · 5분째']);
  assert.deepEqual([['wait', 'limit', 3], ['work', 'retry', 0], ['wait', 'failed', 0]].map(([state, doing, mins]) => run('saying')({ state, doing, detail: '', mins })), ['사용 한도에 걸림 · 3분째', '다시 연결하는 중', '오류로 멈춤 · 방금'], 'what stopped it, or holds it up');
  const cat = cats.get('s0');
  const hopped = cat.hopped;
  heard.words({ payload: said('ja') });
  assert.deepEqual(says(), ['報告あり · 3分前', 'コーディング中 · cats.js', '休憩中 · 5分']);
  heard.words({ payload: said('zh-Hans') });
  assert.deepEqual([says(), cat.what.textContent, cat.hopped, root.lang], [['已汇报 · 3分钟前', '正在写代码 · cats.js', '休息中 · 5分钟'], '已汇报 · 3分钟前', hopped, 'zh-Hans'], 'nobody hops for that');
  const x = cat.where(now);
  heard.point({ payload: { x, y: floor - 30 } });
  stage.heard.pointerdown(right(x, floor - 30));
  assert.equal(rows(menus()[0])[0].ariaLabel, '抚摸');
  heard.words({ payload: said('ko') });
  assert.equal(menus().length, 0, 'a menu that is up in the other language goes');
  assert.equal(says()[0], '보고 올림 · 3분 전');
  heard.point({ payload: null });
}

{ // A cat is taken up, or goes after a toy, while the picture of what it was to do next is still being read. That comes
  // then, and changes nothing: what is in hand stays in hand until it is let go, and somebody can be picked up after it.
  const run = (code) => vm.runInContext(code, context);
  const luck = run('seed');
  assert.equal(run('calm'), false);
  const slow = (cat) => {
    for (const name of Object.keys(MOVES)) {
      if (!name.startsWith(`${cat.coat}-`) || name === cat.move || /-(hang|fall|flip)/.test(name)) continue;
      unread_(name);
      unread.add(`sprites/${name}.webp`);
    }
  };
  const arrive = () => {
    unread.clear();
    for (const go of awaited.values()) go();
    awaited.clear();
  };
  const taken = (cat) => stage.heard.pointerdown(press(cat.where(now), floor - 8 - cat.up - 20));
  const letGo = (cat, what) => {
    stage.heard.pointermove({ ...hand(cat.where(now) + 60, 70), buttons: 1 });
    advance(300, check);
    stage.heard.pointerup({ type: 'pointerup' });
    assert.equal(run('carried'), null, `${what}: the hand is empty`);
    advance(3_000, check);
    assert.ok(!cat.held && !cat.hung && !cat.grasp, `${what}: it is down`);
  };
  awaited.clear();
  send('work', 'work', 'work', 'work');
  advance(20_000, check);
  let late = 0;
  for (const [i, cat] of [...cats.values()].entries()) {
    for (let n = 0; n < 400 && (cat.step?.to != null || run('under')(cat.where(now), floor - 8 - cat.up - 20, now) !== cat); n++) advance(250, check); // while it walks past somebody, that one is in front of it
    slow(cat);
    for (let n = 0; n < 40 && !cat.queued; n++) { // until it is to do something it was not shown in yet
      send(...['work', 'work', 'work', 'work'].map((state, nth) => (nth === i ? ['wait', 'rest'][(n >> 2) % 2] : state)));
      advance(100, check);
    }
    if (cat.queued) late++;
    taken(cat);
    assert.equal(run('carried'), cat);
    advance(200, check);
    arrive();
    advance(200, check);
    assert.ok(cat.hung && cat.held && cat.grasp && cat.move.includes('-hang'), `${cat.coat}: it still hangs there: ${cat.move}`);
    letGo(cat, cat.coat);
    taken(cat); // and again: it, or the one that sits in front of it now
    assert.ok(run('carried'), `${cat.coat}: somebody can be picked up again`);
    letGo(run('carried'), cat.coat);
    send('work', 'work', 'work', 'work');
    advance(20_000, check);
  }
  assert.equal(late, 4, 'all of them were waiting for a picture');

  // Something goes wrong with it in hand: the hand is empty all the same.
  taken([...cats.values()][0]);
  const odd = run('carried');
  const next = [...cats.values()].find((cat) => cat !== odd);
  const { drop } = odd;
  odd.drop = () => { throw new Error('made up'); };
  assert.throws(() => stage.heard.pointerup({ type: 'pointerup' }), /made up/);
  assert.equal(run('carried'), null);
  odd.drop = drop;
  odd.drop(now);
  advance(3_000, check);
  taken(next);
  assert.ok(run('carried'), 'and the next one can be picked up');
  letGo(run('carried'), 'the next one');

  // After a toy: it does not get up to walk to its seat, or to work, in the middle of the game.
  const plays = [...cats.values()].find((cat) => !cat.on && !cat.arc);
  slow(plays);
  for (let n = 0; n < 40 && !plays.queued; n++) {
    send(...[...cats.values()].map((cat) => (cat === plays ? ['wait', 'rest'][(n >> 2) % 2] : 'work')));
    advance(100, check);
  }
  assert.ok(plays.queued, 'it waits for a picture');
  plays.join(now, 0.1);
  assert.equal(plays.queued, null);
  arrive();
  assert.equal(plays.wake, Infinity, 'and that is not what it gets up for');
  run('retire')(plays, now);
  send();
  advance(120_000);
  assert.equal(cats.size, 0);
  run(`seed = ${luck}`);
}

{ // The page as it is in the app, with every film there is, the wheel and the tower. Whatever the cats do and whatever is
  // done to them, what was filmed is never shown as it was drawn before; and nobody goes anywhere in the air.
  timers.clear();
  for (const each of Object.keys(heard)) delete heard[each];
  Object.assign(kept, { seats: '{}', things: JSON.stringify({ wheel: { up: true }, tower: { up: true } }) });
  [stage.children, tagWide, system.matches] = [[], 120, false];
  const real = { ...window };
  const world = vm.createContext(page(real));
  world.chance = vm.runInContext('Math.random', context);
  vm.runInContext('Math.random = chance', world);
  for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js'].filter((name) => fs.existsSync(new URL(name, here)))) loads(name, world);
  for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
  const [all, TAKES_, things] = ['cats', 'TAKES', 'things'].map((name) => vm.runInContext(name, world));
  assert.ok(!vm.runInContext('calm', world) && things.has('tower') && things.has('wheel') && Object.keys(TAKES_).length > 60, 'it is all there');
  const { MOVES } = real;
  for (const move of Object.keys(TAKES_)) for (const name of TAKES_[move]) assert.ok(MOVES[name].cols, name);
  const old = (move) => !MOVES[move].cols && Boolean(TAKES_[move.replace(/-fine$/, '')]);
  const [films, worst, files] = [new Set(), new Map(), new Set(fs.readdirSync(new URL('sprites/', here)))];
  let [drawn, frames] = [0, 0];
  const rest = new Set();
  const places = new Map();
  const look = () => {
    for (const cat of all.values()) {
      if (!cat.move) continue;
      frames++;
      assert.ok(files.has(`${cat.move}.webp`), `there is a strip of ${cat.move}`);
      if (MOVES[cat.move].cols) films.add(cat.move);
      else {
        drawn++;
        rest.add(cat.move);
        if (old(cat.move)) worst.set(cat.move, (worst.get(cat.move) || 0) + 1);
      }
      assert.ok(cat.frame >= 0 && cat.frame < (MOVES[cat.move].n || 8), `${cat.move} has no frame ${cat.frame}`);
      if (cat.step?.to != null && cat.up && !cat.arc && !cat.held && !cat.hung && !cat.sport && cat.dur > 0) assert.ok(Math.abs(cat.step.to - cat.x) <= 3, `${cat.coat} goes ${Math.round(cat.step.to - cat.x)} points in the air in ${cat.move}`);
    }
  };
  const chance = () => world.chance();
  const pick_ = (list) => list[Math.floor(chance() * list.length)];
  const at = (cat) => [cat.where(now), floor - cat.up - 30];
  const crew = Array.from({ length: 8 }, (_, i) => ({ ...session('rest', i), id: `w${i}`, kin: i > 5 ? 'local_a' : i === 0 ? 'local_a' : '', child: i > 5 }));
  const tell = () => heard.cats({ payload: crew.map((each) => ({ ...each })) });
  tell();
  advance(20_000, look);
  const while_ = (rounds) => { for (let i = 0; i < rounds; i++) {
    const one = pick_(crew);
    const state = pick_(['work', 'work', 'wait', 'rest']);
    Object.assign(one, { state, doing: state === 'work' ? pick_(['code', 'run', 'read', 'think']) : KIND[state] });
    tell();
    advance(2_000 + chance() * 16_000, look);
    const cat = pick_([...all.values()]);
    const [x, y] = at(cat);
    const what = i % 9;
    if (what === 1 || what === 4 || what === 7) { // taken up, held a while, and let go low, high up or in a throw
      heard.point({ payload: { x, y } });
      advance(200, look);
      stage.heard.pointerdown(press(x, y));
      const high = pick_([40, 160, 330]);
      for (let t = 1; t <= 20; t++) { stage.heard.pointermove(press(x + Math.sin(t) * 60, y - (high * t) / 20)); advance(30, look); }
      advance(pick_([100, 3_500]), look);
      if (what === 7) for (let t = 1; t <= 5; t++) { stage.heard.pointermove(press(x + Math.sin(20) * 60 + (x > 800 ? -50 : 50) * t, y - high)); advance(16, look); }
      stage.heard.pointerup({ type: 'pointerup' });
      heard.point({ payload: null });
    } else if (what === 2) cat.busy || cat.held || cat.arc || cat.treat('pet', now);
    else if (what === 3 || what === 5 || what === 6) { // a toy, or catnip
      Object.assign(world, { cat, now_: now, kind: what === 3 ? pick_(['rod', 'ball', 'spray']) : 'nip' });
      heard.point({ payload: { x, y } });
      vm.runInContext("last = { x: Math.min(1400, Math.max(200, cat.where(now_))), y: 380 }; kind === 'nip' ? strew(cat, now_) : bait(cat, now_, kind)", world);
      const wet = world.kind === 'spray'; // the button is held, and it goes from cat to cat
      if (wet) stage.heard.pointerdown({ ...press(800, floor - 150), buttons: 1 });
      for (let t = 0; t < 40; t++) {
        const over = wet && [...all.values()][(t >> 3) % all.size];
        const [px, py] = over ? [over.where(now) + 70 * Math.cos(t), at(over)[1]] : [800 + Math.sin(t / 4) * 500, floor - 60 - 120 * Math.abs(Math.cos(t / 3))];
        heard.point({ payload: { x: px, y: py } });
        if (wet) stage.heard.pointermove({ ...press(px, py), buttons: 1 });
        advance(200, look);
      }
      if (wet) stage.heard.pointerup({ type: 'pointerup' });
      vm.runInContext("if (rod) quit('escape', now_)", Object.assign(world, { now_: now }));
      heard.point({ payload: null });
    }
    advance(3_000, look);
  } };
  while_(90);
  console.log(`with every film: ${films.size} of them shown, ${((100 * drawn) / frames).toFixed(1)} % of the pictures drawn, ${[...worst].length ? `and filmed since: ${[...worst].sort((a, b) => b[1] - a[1]).map(([move, n]) => `${move} ${((100 * n) / frames).toFixed(1)} %`).join(', ')}` : `none that was filmed since: ${[...rest].join(', ')}`}`);
  assert.deepEqual([...worst.keys()], [], 'what was filmed is not shown as it was drawn before');
  assert.ok(films.size > 60, `${films.size} films came up`);
  heard.calm({ payload: true }); // with less movement some are shown as they were drawn, and there is a strip of each
  while_(60);
  heard.calm({ payload: false });

  // With the tower full and one in the wheel, no tag of theirs is under another. Down by the edge of the screen there is
  // room for the last one only under its cat.
  tagWide = 180;
  crew.length = 6;
  for (const each of crew) Object.assign(each, { kin: '', child: false });
  tell();
  advance(60_000);
  let [together_, beside_] = [0, 0];
  const hides_ = [0, 0]; // one line, and all of it
  for (let i = 0; i < 240; i++) {
    if (i % 3 === 0) { const state = pick_(['work', 'wait', 'wait', 'rest', 'rest']); Object.assign(pick_(crew), { state, doing: state === 'work' ? pick_(['code', 'run']) : KIND[state] }); tell(); }
    advance(5_000, look);
    const up = [...all.values()].filter((c) => c.on && c.berth && !c.arc && !c.busy && !c.queued && c.step?.to == null);
    together_ = Math.max(together_, up.length);
    for (const a of up) {
      if (a.berth.under) {
        assert.ok(a.tag.classList.contains('under') && a.berth.box.low >= 0 && Math.abs(a.berth.box.high - a.up) <= 2, 'right under its cat, and on the screen');
      }
      const wheel_ = up.find((c) => c !== a && c.on.thing.ring)?.on.thing;
      if (wheel_) { // nor does it lie over the wheel somebody is in, or only one line of it if there is no other room
        const { left, right, low, high } = a.berth.box;
        const wide = Math.max(0, Math.min(right, wheel_.x + wheel_.w / 2 - 10) - Math.max(left, wheel_.x - wheel_.w / 2 + 10));
        const share = (wide * Math.max(0, Math.min(high, wheel_.h - 10) - low)) / ((right - left) * (high - low));
        beside_++;
        if (share > 0.2) hides_[a.berth.terse ? 0 : 1]++;
      }
      for (const b of up) {
        if (a.id >= b.id) continue;
        const [p, q] = [a.berth.box, b.berth.box];
        const over = Math.max(0, Math.min(p.right, q.right) - Math.max(p.left, q.left)) * Math.max(0, Math.min(p.high, q.high) - Math.max(p.low, q.low));
        assert.ok(over < 0.3 * Math.min((p.right - p.left) * (p.high - p.low), (q.right - q.left) * (q.high - q.low)), `${a.on.sort} ${a.on.up} ${a.tagged} is over ${b.on.sort} ${b.on.up} ${b.tagged}`);
      }
    }
  }
  assert.ok(together_ >= 4, `${together_} on the furniture at a time`);
  assert.ok(hides_[0] <= 0.2 * beside_ && hides_[1] <= 0.03 * beside_, `of ${beside_} tags beside the wheel ${hides_} hide it`);
  for (let i = 0; i < 2_000 && ![...all.values()].some((c) => c.on && !c.on.thing.ring && !c.on.thing.glass && !c.arc); i++) advance(500, look);
  world.cat = [...all.values()].find((c) => c.on && !c.on.thing.ring && !c.on.thing.glass && !c.arc);
  vm.runInContext('berth(cat, spots(cat, [180, 26]).at(-1), 0)', world);
  assert.ok(world.cat.berth.box.high === world.cat.up + 1 && world.cat.berth.box.low === world.cat.up - 25 && world.cat.tag.classList.contains('under') && world.cat.tag.style.translate.endsWith(' 25px'), 'the last there is to choose from is right under the cat');
  timers.clear();
}

{ // What the hand, the toys and the furniture did to each other when they came at the same time. Each of these happened.
  timers.clear();
  for (const each of Object.keys(heard)) delete heard[each];
  delete kept.family;
  Object.assign(kept, { seats: '{}', coats: '{}', things: JSON.stringify({ wheel: { up: true }, tower: { up: false }, bowl: { up: false }, basin: { up: false } }) });
  [stage.children, tagWide, system.matches] = [[], 120, false];
  const real = { ...window };
  const world = vm.createContext(page(real));
  world.chance = vm.runInContext('Math.random', context);
  vm.runInContext('Math.random = chance', world);
  for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
  for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
  const run = (code, more = {}) => vm.runInContext(code, Object.assign(world, { now_: now }, more));
  const all = run('cats');
  const crew = ['wait', 'work', 'work', 'rest'].map((state, i) => ({ ...session(state, i), id: `h${i}` }));
  const tell = () => heard.cats({ payload: crew.map((each) => ({ ...each })) });
  const over = (cat) => press(cat.where(now), floor - 8 - cat.up - 20);
  const down = (cat) => { heard.point({ payload: { x: over(cat).clientX, y: over(cat).clientY } }); stage.heard.pointerdown(over(cat)); };
  const raise = () => stage.heard.pointermove({ ...press(700, floor - 200), buttons: 1 });
  const up = () => { stage.heard.pointerup({ type: 'pointerup' }); heard.point({ payload: null }); };
  const clear = (what) => {
    assert.ok(run('!carried && !hauled && !pressed') && !stage.classList.contains('carry'), `${what}: the hand is empty`);
    advance(8_000);
    for (const cat of all.values()) assert.ok(!cat.held && !cat.hung && !cat.grasp && !cat.sport && cat.busy !== 'play' && cat.busy !== 'home', `${what}: ${cat.coat} is at its own again, and not ${cat.busy}`);
  };
  tell();
  advance(20_000);

  // The ball is gone while one that was after it is in hand.
  const first = [...all.values()][0];
  run("bait(cat, now_, 'ball')", { cat: first });
  heard.point({ payload: { x: 700, y: 200 } });
  for (let i = 0; i < 100 && !first.sport; i++) advance(50);
  assert.ok(first.sport, 'it is after the ball');
  for (let i = 0; i < 200 && run('carried') !== first; i++) { // on the ground, and nobody before it
    up();
    advance(100);
    if (first.sport && !run('rod')) break;
    down(first);
    raise();
    if (run('carried') && run('carried') !== first) up();
  }
  assert.equal(run('carried'), first);
  for (let i = 0; i < 2_000 && run('rod'); i++) advance(100);
  assert.ok(!run('rod') && first.held && first.hung, 'the ball is gone, and it is still in hand');
  up();
  clear('the ball');

  // The game does not take one back in that the button is down on; and if it has it, the hand is stronger.
  for (const late of [false, true]) {
    run("bait(cat, now_, 'ball')", { cat: first });
    heard.point({ payload: { x: 700, y: 200 } });
    advance(300);
    for (const cat of all.values()) if (cat.sport) run('retire(cat, now_)', { cat });
    for (let i = 0; i < 400 && ![...all.values()].some((cat) => cat.sport); i++) advance(20); // until they are back in it
    const one = [...all.values()].find((cat) => cat.sport);
    assert.ok(run('rod') && one, 'the ball is out, and one goes after it');
    run('retire(cat, now_)', { cat: one });
    down(one);
    const who = run('pressed.cat');
    if (who.sport) run('retire(cat, now_)', { cat: who });
    run('rod.bx = cat.where(now_); enlist(rod, now_)', { cat: who });
    assert.ok(!who.sport, 'not while the button is down on it');
    if (late) who.join(now, 0);
    advance(250);
    assert.ok(run('carried') === who && who.held && !who.sport, 'then it is in hand, and in no game');
    advance(2_000);
    assert.ok(who.held && !who.sport && who.busy !== 'play', 'and stays there');
    up();
    run("if (rod) quit('escape', now_)");
    clear('the press');
  }

  // The strip is taken away under the hand, or the app says that the button came up long ago.
  for (const [what, tells] of [['hidden', () => { heard.curtain({ payload: false }); advance(500); heard.curtain({ payload: true }); }], ['lost', () => heard.lost({ payload: null })]]) {
    const cat = [...all.values()].find((each) => !each.arc && !each.hung && !each.busy);
    down(cat);
    raise();
    assert.ok(run('carried'), what);
    advance(500);
    tells();
    clear(what);
    const wheel = run("things.get('wheel')");
    run('hold(thing, thing.x)', { thing: wheel });
    assert.ok(run('hauled'), what);
    tells();
    clear(`the wheel, ${what}`);
  }

  // Two are to be in the wheel, and it has room for one: the other one does something else, and does not think about it for ever.
  const [runs, wants] = [...all.values()].filter((cat) => cat.state === 'work');
  Object.assign(crew.find(({ id }) => id === runs.id), { doing: 'run' });
  Object.assign(crew.find(({ id }) => id === wants.id), { doing: 'think' });
  tell();
  const wheel = run("things.get('wheel')");
  for (let i = 0; i < 200 && wheel.places[0].cat !== runs; i++) advance(200);
  assert.equal(wheel.places[0].cat, runs);
  wants.whirls = now + 30_000;
  assert.notEqual(run('calls(cat, now_)', { cat: wants }), 'wheel');
  advance(20_000);
  assert.ok(wants.step && wheel.places[0].cat !== wants);

  // Whatever it had sat down at, it is called away twice, and there is one of it.
  Object.assign(crew.find(({ id }) => id === runs.id), { doing: 'code' });
  tell();
  let parted = 0;
  for (let i = 0; i < 400 && parted < 2; i++) {
    advance(500);
    const sits = [...all.values()].find((cat) => !cat.busy && !cat.arc && !cat.hung && cat.sitsAt());
    if (!sits) continue;
    const beside = sits.sitsAt();
    sits.part(beside);
    const before = stage.children.length;
    sits.part(beside);
    assert.equal(stage.children.length, before, 'there is one of it');
    sits.prop.remove();
    sits.prop = null;
    parted++;
  }
  assert.equal(parted, 2);
  // A piece that is taken away under the hand is not in it any more.
  run('hold(thing, thing.x)', { thing: wheel });
  heard.thing({ payload: 'wheel' });
  assert.ok(!run('hauled') && !stage.classList.contains('hauls'), 'and nor does the pointer look like it');
  up();

  // One that jumps down in the middle of something, while furniture is put up, does not leave off with it for that.
  const jumps = [...all.values()].find((cat) => !cat.arc && !cat.hung && !cat.busy);
  jumps.busy = 'nip';
  [jumps.arc, jumps.late] = [{ place: null, to: jumps.x, high: 0 }, true];
  const { script } = jumps;
  const { next } = jumps;
  jumps.next = () => {};
  run('arrive(cat, now_, null, cat.x, 0)', { cat: jumps });
  assert.ok(jumps.script === script && !jumps.late, 'it goes on with it when it has landed');
  delete jumps.next;
  assert.equal(jumps.next, next);
  jumps.busy = null;
  run('again(cat, now_)', { cat: jumps });

  // Nobody goes after the ball any more: it rolls on all the same, and its time runs. With less movement as well.
  crew.length = 1;
  Object.assign(crew[0], { state: 'work', doing: 'code' });
  tell();
  advance(60_000);
  const only = all.get('h0');
  assert.equal(all.size, 1);
  for (const less of [false, true]) {
    heard.calm({ payload: less });
    advance(3_000);
    run("bait(cat, now_, 'ball')", { cat: only });
    advance(300);
    for (let i = 0; i < 100 && only.sport?.air; i++) advance(20);
    down(only);
    raise();
    if (run('carried') !== only) { up(); continue; }
    const from = run('rod.bx');
    advance(200);
    if (!less) assert.notEqual(run('rod.bx'), from, 'it rolls');
    advance(1_000);
    up();
    heard.point({ payload: null });
    advance(100_000);
    assert.ok(!run('rod'), `less movement ${less}: it is gone`);
    assert.ok(!only.busy && !only.el.classList.contains('playing'), 'and the tag of the cat is there again');
  }
  heard.calm({ payload: false });

  // The bell for the next step fails for one of them. The next one is there a moment later.
  only.tick = () => { throw new Error('made up'); };
  only.wake = now;
  run('poke()');
  assert.throws(() => advance(100), /made up/);
  delete only.tick;
  const { t0 } = only;
  advance(60_000);
  assert.ok(only.t0 > t0, 'it goes on');

  crew.length = 0;
  tell();
  advance(120_000);
  assert.equal(all.size, 0);
  timers.clear();
}

{ // Out of the bowl it is on the ground, and so is its tag: whoever comes next finds room for theirs.
  timers.clear();
  for (const each of Object.keys(heard)) delete heard[each];
  delete kept.family;
  Object.assign(kept, { seats: '{}', coats: JSON.stringify({ g0: 'cheese' }), things: JSON.stringify({ wheel: { up: false }, tower: { up: false }, bowl: { up: true }, basin: { up: true } }) });
  [stage.children, tagWide, system.matches] = [[], 120, false];
  const real = { ...window, innerWidth: 1920 };
  const world = vm.createContext(page(real));
  world.chance = vm.runInContext('Math.random', context);
  vm.runInContext('Math.random = chance', world);
  for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
  for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
  const all = vm.runInContext('cats', world);
  const tell = (state) => heard.cats({ payload: [{ ...session(state, 0), id: 'g0' }] });
  tell('rest');
  advance(20_000);
  const cat = all.get('g0');
  let baths = 0;
  for (let i = 0; i < 4; i++) {
    const [bowl] = vm.runInContext('[...things.values()].filter((thing) => thing.glass && glassOf(cat.coat) === thing)', Object.assign(world, { cat }));
    assert.ok(bowl, 'there is a bowl for it');
    vm.runInContext('settles(cat, bowl.places[0], now_); again(cat, now_)', Object.assign(world, { cat, bowl, now_: now }));
    for (let n = 0; n < 400 && cat.on?.thing !== bowl; n++) advance(100);
    if (cat.on?.thing !== bowl) continue;
    advance(5_000);
    cat.perched = null;
    cat.soaks = 0;
    tell(i % 2 ? 'rest' : 'wait');
    vm.runInContext('again(cat, now_)', Object.assign(world, { now_: now }));
    for (let n = 0; n < 400 && (cat.on || cat.arc || cat.pours); n++) advance(100);
    advance(500);
    assert.ok(!cat.on && !cat.up && !cat.berth && !cat.el.classList.contains('onto'), `it is on the ground: ${cat.up} ${JSON.stringify(cat.berth)}`);
    baths++;
    advance(20_000);
  }
  assert.ok(baths >= 2, `${baths} baths`);
  timers.clear();
}

{ // Claws: a cat that rests goes to a post of the tower now and then, one at a time, and scratches the rope of it.
  timers.clear();
  for (const each of Object.keys(heard)) delete heard[each];
  Object.assign(kept, { seats: '{}', things: JSON.stringify({ wheel: { up: false }, tower: { up: true }, bowl: { up: false } }) });
  [stage.children, tagWide, system.matches] = [[], 120, false];
  const real = { ...window, innerWidth: 3008 };
  const world = vm.createContext(page(real));
  world.chance = vm.runInContext('Math.random', context);
  vm.runInContext('Math.random = chance', world);
  for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
  for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
  const { MOVES, PROPS } = real;
  const [all, things, clawing, scratchAt] = ['cats', 'things', 'clawing', 'scratchAt'].map((name) => vm.runInContext(name, world));
  const can = ['tabby', 'cheese', 'tuxedo', 'calico'].filter((coat) => MOVES[`${coat}-scratch-flow`]);
  assert.ok(can.length);
  for (const film of Object.keys(MOVES).filter((name) => /-scratch-flow$/.test(name))) {
    const m = MOVES[film];
    const bat = MOVES[film.replace('scratch', 'bat')];
    if (film.includes('kit-')) {
      if (m.post) assert.ok(m.order.includes(m.phases.stuck[0]) && m.order.at(-1) === m.stay && bat.order[0] === 0 && bat.order.includes(3), film);
      continue;
    }
    assert.ok(m.phases.scratch.includes(m.enter) && m.phases.scratch.includes(m.leave) && m.phases.lower.at(-1) === m.phases.reach[0] && m.gets[0] < m.gets[1] && m.gets[1] < bat.n, film);
    for (const [, foot, top] of ['prop-tower', 'prop-tower-old'].flatMap((each) => PROPS[each].post)) assert.ok(Math.max(...m.tall) <= top + 1 && Math.min(...m.tall) > foot + 15, `${film} stays on the rope: up to ${Math.max(...m.tall)} of ${top}`);
  }
  let [tower, name] = [things.get('tower'), 'prop-tower'];
  const at = (coat, i = 0) => { const [rope, , , side = 1] = PROPS[name].post[i]; return tower.x - tower.w / 2 + rope - side * MOVES[`${coat}-scratch-flow`].post; };
  const used = new Set(); // the ropes that were scratched
  const done = new Map(); // coat -> the frames of each time it was at it
  let [swung, last] = [0, null];
  const look = () => {
    const now_ = [...all.values()].filter((cat) => cat.move?.includes('-scratch'));
    assert.ok(now_.length <= 1, 'one at a time');
    const [cat] = now_;
    if (cat) {
      assert.ok(cat === clawing() && cat.state === 'rest' && !cat.up, `${cat.coat} rests and stands on the ground`);
      const i = PROPS[name].post.findIndex((_, i) => Math.abs(cat.where(now) - at(cat.coat, i)) < 0.01);
      assert.ok(i >= 0, `${cat.coat} is as far from a post as in its film`);
      assert.equal(cat.flip, PROPS[name].post[i][3] === -1, `${cat.coat} looks at the post`);
      used.add(i);
      if (last !== cat) done.set(cat.coat, [...(done.get(cat.coat) || []), []]);
      const list = done.get(cat.coat).at(-1);
      if (list.at(-1) !== cat.frame) list.push(cat.frame);
      swung = tower.pom?.swings.length ?? swung;
    }
    last = cat;
  };
  const tell = (...states) => heard.cats({ payload: states.map((state, i) => session(state, i)) });
  tell('rest', 'rest', 'rest', 'rest');
  const coats = () => [...all.values()].map((cat) => cat.coat);
  // It is four in ten each time, so one cat may pass it up ten times over; it stops as soon as each has gone twice.
  for (let i = 0; i < 300 && !can.every((coat) => (done.get(coat) || []).length > 1); i++) advance(120_000, look);
  assert.ok(can.every((coat) => coats().includes(coat)));
  for (const coat of can) {
    assert.ok((done.get(coat) || []).length > 1, `${coat} does it now and then: ${(done.get(coat) || []).length}`);
    const { phases } = MOVES[`${coat}-scratch-flow`];
    for (const list of done.get(coat).slice(0, -1)) {
      const part = (name) => list.filter((frame) => phases[name].includes(frame)).length;
      assert.ok(list[0] === phases.reach[0] && list.at(-1) === phases.reach[0] && list.includes(phases.lower[0]), `${coat} stretches first, and comes down again`);
      assert.ok(part('scratch') >= 2 * phases.scratch.length && part('rest') >= 2 * phases.rest.length, `${coat} scratches, and stops in between`);
    }
  }
  assert.ok(swung > 2, 'the tower feels it');
  assert.deepEqual([...used], [0], 'with nothing in the way it is always the first');
  // At work nobody does it, and one that is at it stops when its session goes on.
  const wait_ = () => { for (let i = 0; i < 400_000 && !last; i++) advance(50, look); assert.ok(last, 'somebody is at it'); return last; };
  let cat = wait_();
  tell('work', 'work', 'work', 'work');
  advance(1_000);
  assert.ok(!cat.move.includes('-scratch') && !clawing());
  advance(600_000, () => assert.ok(![...all.values()].some((each) => each.move?.includes('-scratch'))));
  // The tower is pulled away from under its paws, or put away.
  tell('rest', 'rest', 'rest', 'rest');
  cat = wait_();
  world.x = tower.x - 300;
  vm.runInContext("shiftThing(things.get('tower'), x)", world);
  assert.ok(!clawing(), 'it lets go');
  advance(1_000, look);
  assert.ok(!cat.move.includes('-scratch'));
  advance(60_000, look);
  // Something stands there: then it goes to another rope from the other side, unless somebody lies right behind that. With
  // the wheel in front of them all there is nowhere to do it.
  heard.thing({ payload: 'wheel' });
  const those = [...all.values()].filter((each) => can.includes(each.coat));
  const wheel = (x) => vm.runInContext("shiftThing(things.get('wheel'), x)", Object.assign(world, { x }));
  const at_ = (each, i) => { const spot = scratchAt(each); assert.ok(i == null ? !spot : spot && spot.side === (PROPS[name].post[i][3] ?? 1) && Math.abs(spot.x - at(each.coat, i)) < 0.01, `${each.coat} ${i}: ${JSON.stringify(spot)}`); };
  const [round, house] = ['round', 'house'].map((sort) => tower.places.find((place) => place.sort === sort && place.up < 100));
  const were = [round, house].map((place) => place.cat);
  [round.cat, house.cat] = [null, null];
  const free = tower.x - (tower.w + things.get('wheel').w) / 2;
  for (const each of those) {
    wheel(free);
    at_(each, 1);
    round.cat = {};
    at_(each, 2);
    house.cat = {};
    at_(each, null);
    house.cat = null;
    wheel(tower.x - 195); // as it stands with the two at the edge of the screen: over the left post
    at_(each, 2);
    round.cat = null;
    at_(each, 2);
    wheel(tower.x - 87);
    at_(each, null);
  }
  [round.cat, house.cat] = were;
  wheel(tower.x - 195);
  used.clear();
  wait_();
  assert.deepEqual([...used], [2]);
  for (let j = 0; j < 4_000 && last; j++) advance(50, look);
  heard.thing({ payload: 'wheel' });
  for (const each of those) assert.ok(Math.abs(scratchAt(each).x - at(each.coat)) < 0.01);
  cat = wait_();
  heard.thing({ payload: 'tower' });
  advance(1_000);
  assert.ok(!cat.move.includes('-scratch') && !clawing(), 'nothing is left to scratch');
  // The other tower has its post on the right: they stand on that side and look to the left. By the edge of the screen,
  // with the wheel close on the left, there is room for a cat with a small tag, but not for one with a whole one.
  heard.thing({ payload: 'tower-old' });
  heard.thing({ payload: 'tower' });
  [tower, name, last] = [things.get('tower'), 'prop-tower-old', null];
  heard.thing({ payload: 'wheel' });
  Object.assign(world, { x: 3008 - 179, y: 3008 - 384 });
  vm.runInContext("for (const [kind, to] of [['tower', x], ['wheel', y]]) { hauled = { thing: things.get(kind), by: 0 }; haulThing(to); setDown(); }", world);
  for (const wide of [216, 120]) {
    tagWide = wide;
    for (const each of those) {
      each.sized = null; // or the width it had would still count
      assert.equal(Boolean(scratchAt(each)), wide === 120, 'its tag would be cut off');
    }
  }
  for (let i = 0; i < 3; i++) {
    cat = wait_();
    assert.ok(cat.where(now) > tower.x && cat.flip);
    for (let j = 0; j < 4_000 && last; j++) advance(50, look);
    advance(1_000, look);
  }
  // A kitten walks there, if it is not too far, and does it in its own way: once up and down, and it sits there for a while.
  const small = ['tabbykit', 'cheesekit', 'tuxedokit', 'calicokit'].filter((coat) => MOVES[`${coat}-scratch-flow`]?.post);
  if (small.length) {
    tell();
    advance(60_000);
    last = null;
    done.clear();
    heard.cats({ payload: Array.from({ length: 5 }, (_, i) => ({ ...session('rest', i), id: `k${i}`, kin: 'local_a', child: i > 0 })) });
    const kits = () => [...all.values()].filter((each) => each.coat.includes('kit') && small.includes(each.coat));
    for (let i = 0; i < 300 && !(kits().length && kits().every((each) => done.get(each.coat)?.length > 1)); i++) advance(120_000, look);
    assert.ok(kits().length && kits().every((each) => done.get(each.coat)?.length > 1), `each kitten does it now and then: ${[...done].map(([coat, list]) => `${coat} ${list.length}`)}`);
    for (const { coat } of kits()) for (const list of done.get(coat).slice(0, -1)) {
      const { phases, order, stay } = MOVES[`${coat}-scratch-flow`];
      assert.deepEqual(list, [...order].filter((frame, i) => frame !== order[i - 1]), `${coat} does all of it, and in order`);
      assert.ok(list[0] === phases.reach[0] && list.at(-1) === stay);
    }
    console.log(`kittens at the post: ${[...done].map(([coat, list]) => `${coat} ${list.length}`).join(', ')}`);
  }
  timers.clear();
}

{ // The mug: five minutes without an answer and there is one beside the cat. It is shoved to the edge as the minutes go by,
  // goes over after ten, and is gone as soon as there is an answer.
  const open = async (put, baby) => {
    timers.clear();
    for (const each of Object.keys(heard)) delete heard[each];
    const born = Object.fromEntries(['tabby', 'tuxedo', 'cheese', 'calico'].map((coat, i) => [`m${i}`, coat]));
    delete kept.family;
    Object.assign(kept, { seats: '{}', coats: JSON.stringify(baby ? born : {}), ages: JSON.stringify(baby ? Object.fromEntries(Object.keys(born).map((id) => [id, true])) : {}), things: JSON.stringify({ wheel: { up: false }, tower: { up: put }, bowl: { up: false } }) });
    [stage.children, tagWide, system.matches] = [[], 120, false];
    const world = vm.createContext(page({ ...window, innerWidth: 3008 }));
    world.chance = vm.runInContext('Math.random', context);
    vm.runInContext('Math.random = chance', world);
    for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
    for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
    const [all, mugs, things] = ['cats', 'mugs', 'things'].map((name) => vm.runInContext(name, world));
    let list = [];
    const since = new Map();
    const tell = (...states) => {
      list = states;
      for (const each of list) if (each.state === 'wait') since.set(each.id, since.get(each.id) ?? now - each.mins * 60_000); else since.delete(each.id);
      heard.cats({ payload: list.map((each) => ({ ...each, mins: since.has(each.id) ? Math.floor((now - since.get(each.id)) / 60_000) : 0 })) });
    };
    const wait_ = (minutes, look = () => {}) => { for (let i = 0; i < minutes * 6; i++) { advance(10_000, look); tell(...list); } };
    return { world, all, mugs, things, tell, wait_, shown: () => stage.children.filter((each) => each.classList.contains('mug')) };
  };
  const asks = (i, more) => session('wait', i, { doing: 'ask', detail: '배포해도 될까요?', ...more });
  const { NUDGES, SHOVE } = Object.fromEntries(['NUDGES', 'SHOVE'].map((name) => [name, vm.runInContext(name, context)]));
  const coats = new Set(); // that had one on the ground, or up on the tower
  for (const [put, baby] of [[false, false], [true, false], [false, true], [true, true]]) {
    const { world, all, mugs, things, tell, wait_, shown } = await open(put, baby);
    for (let i = 0; i < 4; i++) { // each of the coats, one after the other
      const id = `m${i}`;
      const mine = (state, more) => (state === 'wait' ? asks(i, { id, ...more }) : session(state, i, { id }));
      const others = [0, 1, 2, 3].filter((n) => n !== i).map((n) => session('work', n, { id: `m${n}`, born: n }));
      tell(...others, mine('work'));
      advance(15_000);
      tell(...others, mine('wait'));
      const cat = all.get(id);
      assert.equal(cat.coat.endsWith('kit'), baby);
      if (put && baby) { // by itself a kitten does not go up there: a hand puts it on a cushion
        world.cat = cat;
        vm.runInContext("{ const place = things.get('tower').places.find((each) => !each.cat && RIMS[each.sort] && !each.lies); [place.cat, cat.place] = [cat, place]; settles(cat, place, performance.now()); cat.grasp = { stir: 99 }; cat.land(performance.now()); }", world);
        advance(6_000);
        assert.ok(cat.on && cat.up > 0, `${cat.coat} sits up there`);
      }
      wait_(4.6);
      assert.equal(mugs.size, 0, `${cat.coat} has not waited for long`);
      wait_(1.2);
      for (let i = 0; i < 9 && !mugs.size; i++) wait_(1 / 6); // what it was in the middle of takes a while to end
      const upTo = (minutes, look) => wait_(minutes - (now - cat.begged) / 60_000, look);
      if (!put && !mugs.size) { tell(...others, mine('work')); advance(5_000); continue; } // somebody sits too close to it
      const mug = mugs.get(cat);
      assert.ok(mug && mugs.size === 1 && shown().length === 1, `${cat.coat} has a mug ${put ? 'up on the tower' : 'on the ground'}`);
      assert.ok(put ? cat.up > 0 && mug.high >= 0 : cat.up === 0 && mug.high === 0);
      coats.add(`${cat.coat} ${put}`);
      const steps = new Set([mug.place.from, ...(mug.shoved ? [] : [mug.left])]);
      let before = mug.left;
      let high = Infinity;
      const leans = new Set();
      const look = () => {
        assert.ok(mug.falls != null || mug.left >= before, 'it is never taken back');
        if (mug.falls == null) {
          assert.ok(mug.left <= mug.place.over && mug.left - before <= SHOVE, `${mug.left - before} points at once`);
          if (!mug.shoved) steps.add(mug.left);
        } else if (mug.lies == null) {
          assert.ok(mug.up + mug.high <= high + 0.01 && mug.up + mug.high >= 0, 'it falls down');
          high = mug.up + mug.high;
        }
        before = mug.left;
        if (!baby) return;
        leans.add(cat.move.replace(/^[a-z]+-/, '').replace(/-flow.*/, ''));
        const heaves = MOVES[`${cat.coat}-cup-flow`];
        if (mug.shoved && cat.move === `${cat.coat}-cup-flow` && heaves.phases.push.includes(cat.frame)) {
          const paw = cat.off + heaves.tips[cat.frame] - vm.runInContext('HOOKS', world);
          assert.ok(paw - mug.left < 8 && mug.left - paw < 8, `its paws are at the mug: ${paw} and ${mug.left}`);
        }
      };
      upTo(7.8, look);
      assert.ok(mug.done >= 2 && mug.done <= 3 && mug.falls == null, `${mug.done} shoves by then`);
      upTo(9.8, look);
      assert.ok(mug.done === NUDGES - 1 && mug.falls == null && steps.size === NUDGES, `nine and a half minutes: ${[...steps]}`);
      for (let t = 0; t < 700 && mug.lies == null; t++) { advance(100, look); if (t % 100 === 0) tell(...others, mine('wait')); }
      assert.ok(mug.lies != null && mug.up + mug.high < 10 && cat.spilt, 'after ten it is down');
      if (baby) assert.ok(leans.has('cup') && leans.has('poke') && leans.has('spook'), `it pokes it, leans on it, and has a fright when it falls: ${[...leans]}`);
      assert.ok(mug.at + mug.left + 34 <= 3008, 'on the screen');
      wait_(1);
      assert.ok(!mugs.size && !shown().length, 'and it is taken away after a while');
      wait_(8);
      assert.ok(!mugs.size, 'there is one only once');
      tell(...others, mine('work'));
      advance(5_000);
      assert.ok(cat.begged == null && !cat.spilt);

      tell(...others, mine('wait')); // answered in the middle of it
      wait_(6.5);
      if (put) { // the cat and its mug go along with the tower
        const mug_ = mugs.get(cat);
        const was = [mug_.at, cat.x];
        Object.assign(world, { to: things.get('tower').x + (things.get('tower').x > 1500 ? -300 : 300) });
        vm.runInContext("hauled = { thing: things.get('tower'), by: 0 }; haulThing(to); setDown();", world);
        advance(1_200);
        assert.ok(mugs.get(cat) === mug_ && Math.abs(cat.x - was[1]) > 100 && Math.abs((mug_.at - was[0]) - (cat.x - was[1])) < 0.01, 'the mug goes with the tower');
      }
      assert.equal(mugs.size, 1);
      tell(...others, mine('work'));
      advance(2_500);
      assert.ok(!mugs.size && !shown().length && cat.state === 'work', 'an answer, and it is gone');
      tell(...others, mine('wait'));
      wait_(4);
      assert.ok(!mugs.size, 'and the time counts from the beginning');
      tell(...others, mine('work'));
      advance(5_000);
    }
  }
  for (const [put, least] of [[true, 8], [false, 5]]) assert.ok([...coats].filter((each) => each.endsWith(put)).length >= least, `all of them do it: ${[...coats]}`);

  { // None for a report, for one that had been waiting for long before, or while it is held in the air.
    const { world, all, mugs, tell, wait_ } = await open(false);
    tell(session('wait', 0, { id: 'r' }));
    wait_(11);
    assert.ok(all.get('r').begged == null && !mugs.size, 'a report can wait');
    tell(session('wait', 0, { id: 'r', doing: 'limit' }));
    wait_(11);
    assert.ok(all.get('r').begged == null && !mugs.size, 'nor does an answer help a limit that is used up');
    tell(asks(0, { id: 'long', mins: 40 }));
    wait_(5);
    assert.ok(!mugs.size, 'it had been waiting before the app was there');
    vm.runInContext("family.who.late = guest('tuxedo', false)", world);
    tell(asks(0, { id: 'late', mins: 7 }));
    wait_(1.4);
    const mug = mugs.get(all.get('late'));
    assert.ok(mug && mug.done >= 2, 'one that comes later has its mug as near to the edge as it should be');
    const cat = all.get('late');
    const [x, y] = [cat.where(now), floor - 30];
    heard.point({ payload: { x, y } });
    advance(200);
    stage.heard.pointerdown(press(x, y));
    for (let t = 1; t <= 12; t++) { stage.heard.pointermove(press(x - 4 * t, y - 12 * t)); advance(30); }
    advance(1_200);
    assert.ok(cat.held && !mugs.size, 'it is taken away from it');
    stage.heard.pointerup({ type: 'pointerup' });
    heard.point({ payload: null });
    wait_(1.2);
    assert.ok(mugs.get(cat)?.done >= 2, 'and has it again where it sits down');
    heard.calm({ payload: true }); // with less movement it only stands nearer every time
    wait_(0.5);
    let turned = 0;
    wait_(1.5, () => { for (const each of mugs.values()) if (each.turn && each.falls == null) turned++; });
    assert.ok(cat.spilt && !turned, 'and it is down after ten minutes all the same');
    heard.calm({ payload: false });
  }

  for (const baby of [false, true]) { // Whatever happens to the cat: never two mugs of one cat, and none that is left behind.
    const { world, all, mugs, tell, wait_, shown } = await open(false, baby);
    const served = () => {
      tell(session('work', 0, { id: 'm0' }));
      advance(5_000);
      tell(asks(0, { id: 'm0' }));
      wait_(6.5);
      for (let i = 0; i < 9 && !mugs.size; i++) wait_(1 / 6);
      assert.deepEqual([mugs.size, shown().length], [1, 1]);
      return (world.cat = all.get('m0'));
    };
    const cat = served();
    for (const change of ["swap(cat, young(cat.coat) ? 'cheesekit' : 'cheese', performance.now())", 'swap(cat, grown(cat.coat), performance.now(), !young(cat.coat))', 'swap(cat, grown(cat.coat), performance.now(), !young(cat.coat))']) {
      vm.runInContext(change, world);
      advance(6_000);
      assert.ok(mugs.size <= 1 && shown().length === mugs.size, `${shown().length} mugs of one cat that is ${cat.coat} now`);
    }
    served();
    const [mug, was] = [mugs.get(cat), cat.x];
    heard.spread({ payload: 'left' });
    for (let t = 0; t < 40 && cat.step?.to == null; t++) advance(100);
    advance(1_500); // it fades away
    assert.ok(cat.home !== was && mug.gone && !shown().includes(mug.el), 'it goes elsewhere, and the mug does not stay where it was');
    heard.spread({ payload: 'right' });
    wait_(1);

    served();
    tell(asks(0, { id: 'm0' }), session('work', 1, { id: 'm1' }));
    heard.cats({ payload: [asks(0, { id: 'm0', mins: 0 })] }); // the next question, with nothing in between
    advance(1_000);
    assert.ok(!mugs.size && !shown().length && (now - cat.begged) < 2_000, 'the time of a new question counts from its beginning');

    served();
    heard.calm({ payload: true });
    advance(4_000);
    let [turned, last] = [0, null];
    for (let t = 0; t < 600; t++) { advance(100); turned += last != null && last !== `${cat.move} ${cat.frame}`; last = `${cat.move} ${cat.frame}`; }
    assert.ok(turned <= 6 && mugs.size <= 1, `less movement holds from the moment it is chosen, not ${turned} pictures in a minute`);
    heard.calm({ payload: false });
    tell(session('work', 0, { id: 'm0' }));
    wait_(0.5);
    assert.ok(!mugs.size && !shown().length);
  }
  timers.clear();
}

{ // A session of yours made a kitten in its menu, and one that another one started made a grown one, and both back again:
  // each does all there is to do at its other age, in pictures of its own, and its seat goes by whose session it is.
  timers.clear();
  for (const each of Object.keys(heard)) delete heard[each];
  for (const each of ['seats', 'coats', 'ages', 'fond', 'family']) delete kept[each];
  Object.assign(kept, { things: JSON.stringify({ wheel: { up: true }, tower: { up: true }, bowl: { up: true, asked: true } }) });
  [stage.children, tagWide, system.matches] = [[], 120, false];
  const opened = async () => { // the page comes up, as it does when the app starts again
    timers.clear();
    stage.children = [];
    const own = { ...window, innerWidth: 3000 };
    const world = vm.createContext(page(own));
    world.chance = vm.runInContext('Math.random', context);
    vm.runInContext('Math.random = chance', world);
    for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
    for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
    return { own, run: (code, more) => vm.runInContext(code, Object.assign(world, more)), all: vm.runInContext('cats', world) };
  };
  settles(Object.fromEntries(Object.entries({ a: 'tabby', b: 'tabbykit', c: 'calicokit', d: 'cheese', e: 'tuxedo', f: 'tuxedokit', x: 'cheese', y: 'calico', z: 'calicokit' }).map(([id, coat]) => [id, { coat: coat.replace('kit', ''), kit: coat.endsWith('kit') }]))); // each has its own cat
  let { own, run, all } = await opened();
  const crew = [['a', 'a'], ['b', 'a', true], ['c', 'a', true], ['d', ''], ['e', 'e'], ['f', 'e', true], ['x', ''], ['y', 'y'], ['z', 'y', true]].map(([id, kin, child = false]) => ({ ...session('rest', 0), id, kin: kin && `local_${kin}`, child, title: id }));
  const crowd = (...ids) => heard.cats({ payload: crew.filter(({ id }) => ids.includes(id)).map((each) => ({ ...each })) });
  const young = new Map(crew.map(({ id, child }) => [id, child])); // who is to be a kitten
  const did = {}; // whose it is and how old it looks -> what it was shown in at what
  const look = (at) => {
    for (const cat of all.values()) {
      if (!cat.move) continue;
      const kit = young.get(cat.id);
      assert.equal(cat.coat.endsWith('kit'), kit, `${cat.id} is ${kit ? 'a kitten' : 'grown'}`);
      assert.equal(cat.el.classList.contains('kit'), kit);
      assert.ok(cat.move.startsWith(`${cat.coat}-`), `${cat.coat} only shows its own pictures, not ${cat.move}`);
      assert.ok(cat.frame >= 0 && cat.frame < (own.MOVES[cat.move].n || 8), `${cat.move} has no frame ${cat.frame}`);
      if (kit) assert.ok(!/-(chase|zoom|trot)/.test(cat.move) && !cat.on?.thing.ring, `a kitten never runs: ${cat.move}`);
      assert.equal(cat.slot >= 100, kit && cat.child, 'a seat at its parent\'s side is for the kitten of a session, and for nobody else');
      assert.ok(!cat.tag.classList.contains('small') || (kit && cat.child), 'and so is the small tag');
      if (at) ((did[`${cat.child ? 'child' : 'own'} ${kit ? 'kitten' : 'grown'}`] ||= {})[at] ||= new Set()).add(cat.move.replace(/^[a-z]+-/, '').replace(/-(flow|fine).*/, ''));
      if (!cat.child || !kit) for (const other of all.values()) if (other !== cat && other.state !== 'gone' && cat.state !== 'gone' && !cat.byHand && !other.byHand && !(other.child && young.get(other.id))) assert.ok(Math.abs(cat.home - other.home) >= 120, `${cat.id} and ${other.id} are not in one place: ${cat.home} ${other.home}`);
    }
  };
  const steady = () => look();
  // The menu of a cat, wherever something of it can be seen, and a press on one of the choices.
  const asks = (cat, kind) => {
    for (let tries = 0; tries < 120; tries++) { // two kittens may toddle home side by side, the whole width of the strip
      const spots = [24, 40, 12, 60].flatMap((up) => [0, 14, -14, 30, -30].map((dx) => [cat.where(now) + dx, floor - 8 - cat.up - up]));
      const at = spots.find(([x, y]) => run('under')(x, y, now) === cat);
      if (at ? run("rod && rod.kind !== 'ball'") : tries === 20 && run('rod')) run("quit('escape', now_)", { now_: now }); // the press would only put the toy away
      else if (at) {
        heard.point({ payload: { x: at[0], y: at[1] } });
        stage.heard.pointerdown(right(...at));
        stage.heard.pointerup({});
        const [menu] = menus();
        const i = rows(menu).findIndex((el) => el.classList.contains(`as-${kind}`));
        const faces = rows(menu).slice(7, -6).map((el) => el.children.map((each) => each.className));
        const spot = rowAt(i);
        heard.point({ payload: { x: spot[0], y: spot[1] } });
        if (kind === 'age') young.set(cat.id, !young.get(cat.id));
        stage.heard.pointerdown(press(...spot));
        stage.heard.pointerup({});
        heard.point({ payload: null });
        assert.equal(menus().length, 0);
        return { faces, name: rows(menu)[i].ariaLabel };
      }
      advance(500, steady); // it is behind another one, or in the air
    }
    assert.fail(`nothing of ${cat.id} can be seen: ${cat.coat} at ${Math.round(cat.where(now))} of ${Math.round(cat.home)}, ${cat.up} up, in ${cat.move}, ${cat.busy}, ${Boolean(cat.sport)}, ${[...all.values()].map((each) => `${each.id} ${each.coat} ${Math.round(each.where(now))}`)}`);
  };
  const turns = (id) => {
    const [cat, was] = [all.get(id), young.get(id)];
    const [coat, state, slot] = [cat.coat.replace(/kit$/, ''), cat.state, cat.slot];
    const { faces, name } = asks(cat, 'age');
    assert.equal(name, was ? '어른으로 키우기' : '아기로 되돌리기');
    const coats = ['tabby', 'calico', 'cheese', 'tuxedo'];
    assert.deepEqual(faces, [...coats.map((each) => [was ? `icon ${each} baby` : `icon ${each}`]), was ? [`icon ${coat} baby`, 'turns', `icon ${coat}`] : [`icon ${coat}`, 'turns', `icon ${coat} baby`]], 'the faces are as old as it is, and the last choice shows what it turns into');
    assert.equal(cat.coat, was ? coat : `${coat}kit`, 'of the same coat');
    assert.equal(cat.state, state, 'it goes on with what its session does');
    if (!cat.child) assert.equal(cat.slot, slot, 'where it was');
    assert.equal(household()[id].kit, !was, 'and that is kept');
    look();
  };
  const settle = (cat, ms = 30_000) => { for (let t = 0; t < ms && (cat.busy || cat.arc || cat.sport || cat.held || cat.hung); t += 250) advance(250, steady); };
  const does = (id, state, doing) => { Object.assign(crew.find((each) => each.id === id), { state, doing }); };

  // One by one: at its other age, and then as it was. Whatever its session does meanwhile, and whatever is done to it.
  const through = (ids, one) => {
    const cat = all.get(one);
    const at = (what, ms) => { for (let t = 0; t < ms; t += 250) advance(250, () => look()), all.has(one) && note_(what); };
    const note_ = (what) => {
      const kit = young.get(one);
      ((did[`${cat.child ? 'child' : 'own'} ${kit ? 'kitten' : 'grown'}`] ||= {})[what] ||= new Set()).add(cat.move.replace(/^[a-z]+-/, '').replace(/-(flow|fine).*/, ''));
    };
    for (const [state, doing] of [['work', 'code'], ['wait', 'ask'], ['work', 'run'], ['rest', 'rest']]) {
      does(one, state, doing);
      crowd(...ids);
      advance(12_000, steady);
      at(doing, 40_000);
      assert.equal(cat.tagged, state);
    }
    settle(cat);
    const [, love] = [asks(cat, 'pet'), cat.busy];
    assert.equal(love, 'pet');
    for (let t = 0; t < 40_000 && cat.busy; t += 250) at('petted', 250);
    assert.ok(!cat.busy, 'it had enough');
    for (const toy of ['rod', 'laser', 'ball']) {
      settle(cat);
      asks(cat, toy);
      const from = cat.where(now);
      for (let t = 0; t < 60; t++) {
        heard.point({ payload: { x: Math.min(2800, Math.max(200, from + 140 * Math.sin(t / 7))), y: floor - 20 - 50 * Math.abs(Math.sin(t / 5)) } });
        at('at play', 250);
      }
      run("if (rod) quit('escape', now_)", { now_: now });
      heard.point({ payload: null });
      settle(cat, 60_000);
      assert.ok(!cat.busy && !cat.sport, 'it is back from the game');
    }
    settle(cat);
    asks(cat, 'nip');
    for (let t = 0; t < 60_000 && cat.busy; t += 250) at('at the catnip', 250);
    settle(cat, 60_000);
    // Carried, let go in the air, and put on the tower and into the water.
    for (const where of ['air', 'tower', 'bowl']) {
      settle(cat);
      const thing = where === 'air' ? null : run('things').get(where === 'bowl' && young.get(one) ? 'basin' : where);
      assert.ok(where === 'air' || thing, `there is ${where} for it`);
      const place = thing?.places.filter((each) => !each.cat && each.sort !== 'house').sort((a, b) => a.up - b.up)[0];
      if (thing && !place) continue;
      const px = cat.where(now);
      const up = cat.up + 30;
      cat.pick(now, px, up);
      run('carried = cat_', { cat_: cat });
      advance(200, steady);
      const h = cat.hung;
      const to = place ? [thing.x + place.dx + h.neck[0] - h.by, place.up + h.tall - h.over] : [px + 200 > 2800 ? px - 200 : px + 200, 330];
      for (let i = 1; i <= 12; i++) {
        stage.heard.pointermove({ clientX: px + ((to[0] - px) * i) / 12, clientY: floor - 8 - up - ((to[1] - up) * i) / 12, buttons: 1 });
        advance(40, steady);
        note_('carried');
      }
      advance(500, steady);
      const taken = place?.cat && place.cat !== cat; // somebody else got in while it was on the way there
      stage.heard.pointerup({});
      heard.point({ payload: null });
      advance(4_000, steady);
      if (taken) continue;
      if (place) assert.ok(cat.place?.thing === thing || cat.on?.thing === thing, `${cat.coat} is on the ${where}`);
      if (place) { at(`on the ${where}`, 8_000); turnsUpThere(one, cat, where); }
    }
  };
  // Up on something it turns into the other one too, and that one gets down, or stays, but is not left in the air.
  const turnsUpThere = (one, cat, where) => {
    if (cat.arc || cat.busy) return;
    turns(one);
    advance(20_000, steady);
    assert.ok(!cat.up || cat.on || cat.arc, `not in the air over the ${where}: ${cat.up}`);
    turns(one);
    advance(20_000, steady);
    assert.ok(!cat.up || cat.on || cat.arc);
  };
  const trios = [[['a', 'b', 'c'], 'a'], [['a', 'b', 'c'], 'b'], [['d', 'e', 'f'], 'd'], [['d', 'e', 'f'], 'f'], [['x', 'y', 'z'], 'y'], [['x', 'y', 'z'], 'z'], [['x', 'y', 'z'], 'x']];
  for (const [ids, one] of trios) {
    crowd(...ids);
    advance(20_000, steady);
    turns(one);
    advance(15_000, steady);
    through(ids, one);
    settle(all.get(one));
    turns(one);
    advance(15_000, steady);
    settle(all.get(one));
    assert.equal(young.get(one), crew.find(({ id }) => id === one).child, 'as it was');
    turns(one); // and it stays the other age from here on
    advance(8_000, steady);
    crowd();
    advance(60_000, steady);
    assert.equal(all.size, 0, 'everybody has left');
  }

  // The menu is up already when a cat begins something, and then a choice is made in it.
  const chosen = (cat, kind) => {
    if (kind === 'age') young.set(cat.id, !young.get(cat.id));
    heard.point({ payload: { x: cat.where(now), y: 20 } });
    run("menu = { cat: cat_, rows: [], el: document.createElement('div') }; choose(kind_, now_)", { cat_: cat, kind_: kind, now_: now });
    look();
  };
  const [as, puts] = [new Map(young), () => { run("if (rod) quit('escape', now_); if (nip) sweep('press', now_)", { now_: now }); }];

  // On its way up the tower in more than one jump it is there at once, and does not do the next jump in the coat it had.
  let between = 0;
  for (let n = 0; n < 12 && between < 3; n++) {
    crowd(...crew.map(({ id }) => id).filter((id) => !young.get(id)));
    for (let t = 0; t < 400_000 && between < 3; t += 48) {
      advance(48, steady);
      const cat = [...all.values()].find((each) => each.arc?.place && each.arc.place !== each.place && !young.get(each.id) && each.state !== 'gone');
      if (!cat) continue;
      chosen(cat, 'age');
      assert.ok(!cat.arc || cat.arc.move.startsWith(`${cat.coat}-`));
      between++;
      advance(20_000, steady);
      chosen(cat, 'age');
      heard.point({ payload: null });
      advance(20_000, steady);
    }
    crowd();
    advance(60_000, steady);
  }
  assert.ok(between, 'somebody went up in more than one jump');

  // In the middle of a game, where it would take its run into the wheel: what is asked of it is done, and it does not jump first.
  does('e', 'work', 'run');
  crowd('e');
  advance(30_000, steady);
  const [runner, wheel_] = [all.get('e'), run("things.get('wheel')")];
  assert.equal(runner.on?.thing, wheel_);
  for (const kind of ['calico', 'age', 'spray', 'nip', 'age', 'pet', 'nip', 'rod', 'laser', 'spray', 'tuxedo']) { // for a while it is a kitten
    settle(runner);
    run("bait(cat_, now_, 'ball')", { cat_: runner, now_: now });
    advance(3_000, steady);
    for (let t = 0; t < 20_000 && (runner.arc || !runner.sport || runner.sport.air); t += 48) advance(48, steady);
    const by = run('within')(wheel_.x + 150);
    Object.assign(runner.sport, { x: by, mode: 'sit' });
    chosen(runner, kind);
    assert.ok(Math.abs(runner.where(now) - by) < 1, `${kind}: it is where it stood`);
    const at = { pet: 'pet', nip: 'nip', rod: 'play', laser: 'play' }[kind];
    assert.ok(runner.arc ? !at && kind !== 'spray' && runner.arc.move.startsWith(`${runner.coat}-`) : !at || runner.busy === at, `${kind}: only with another look it goes on with what it does, and then it jumps in that`);
    assert.equal(Boolean(runner.sport), at === 'play' || (kind === 'spray' && runner.busy === 'play'));
    assert.equal(runner.el.classList.contains('playing'), Boolean(runner.sport), 'and has its tag again');
    advance(150, steady);
    if (at) assert.ok(!runner.arc && runner.busy === at, `${kind}: and it is still at it`);
    puts();
    heard.point({ payload: null });
    advance(30_000, steady);
    assert.ok(!runner.el.classList.contains('playing') && !runner.busy, `${kind}: it is done with that`);
  }

  // It is pressed just when it is about to jump: it comes along in the hand, and is not off first.
  settle(runner);
  does('e', 'rest', 'rest');
  crowd('e');
  for (let i = 0; i < 3; i++) {
    let spot;
    for (let t = 0; t < 60_000 && !(spot = !runner.arc && !runner.busy && runner.step?.to == null && [24, 40, 12, 60].map((up) => [runner.where(now), floor - 8 - runner.up - up]).find(([x, y]) => run('under')(x, y, now) === runner)); t += 250) advance(250, steady);
    heard.point({ payload: { x: spot[0], y: spot[1] } });
    stage.heard.pointerdown(press(...spot));
    run('cat_.script = (function* () { yield hop(cat_, { x: within(cat_.x - 150), up: 0 }); yield* does(cat_); })(); cat_.next(now_)', { cat_: runner, now_: now });
    assert.ok(runner.arc, 'it gathers itself');
    advance(100, steady);
    assert.ok(runner.arc && !runner.held);
    advance(100, steady);
    assert.ok(!runner.arc && runner.held && runner.hung, 'it is in hand');
    for (let k = 1; k <= 8; k++) {
      stage.heard.pointermove({ clientX: spot[0] + 10 * k, clientY: spot[1] - 10 * k, buttons: 1 });
      advance(100, steady);
      assert.match(runner.move, /^tuxedo-hang/);
      assert.ok(Math.abs(runner.x - spot[0] - 10 * k) < 60, 'and it comes along');
    }
    stage.heard.pointerup({});
    heard.point({ payload: null });
    advance(10_000, steady);
    assert.ok(!runner.held && !runner.hung && !runner.el.classList.contains('leaping'));
  }
  crowd();
  advance(60_000, steady);
  assert.deepEqual([...young], [...as]);

  // Started again, everybody is as old as it was made, and nobody else is.
  const kits_ = each_('kit');
  assert.deepEqual(['a', 'b', 'd', 'f', 'y', 'z', 'x'].map((id) => kits_[id]), [true, false, true, false, true, false, true]);
  const coats = each_('coat');
  ({ own, run, all } = await opened());
  crowd(...crew.map(({ id }) => id).slice(0, 6));
  advance(30_000, steady);
  for (const [id, cat] of all) assert.equal(cat.coat, `${coats[id]}${young.get(id) ? 'kit' : ''}`, `${id} is the one it was`);

  // All of it at once and at any moment, for a while.
  const chance = run('Math.random');
  const pick_ = (list) => list[Math.floor(chance() * list.length)];
  for (let i = 0; i < 120; i++) {
    const { id } = pick_(crew.slice(0, 6));
    does(id, ...pick_([['work', 'code'], ['work', 'run'], ['wait', 'report'], ['wait', 'ask'], ['rest', 'rest']]));
    crowd('a', 'b', 'c', 'd', 'e', 'f');
    advance(300 + chance() * 9_000, steady);
    const cat = all.get(pick_(crew.slice(0, 6)).id);
    const kind = pick_(['age', 'age', 'age', 'tabby', 'calico', 'cheese', 'tuxedo', 'pet', 'rod', 'ball', 'nip', 'spray']);
    if (cat.arc || cat.held || cat.hung || cat.sport?.air) continue;
    if (kind === 'age') turns(cat.id);
    else asks(cat, kind);
    if (['rod', 'ball', 'spray'].includes(kind)) {
      for (let t = 0; t < 16; t++) {
        heard.point({ payload: { x: 1500 + 1200 * Math.sin(t / 5 + i), y: floor - 40 - 60 * Math.abs(Math.sin(t)) } });
        advance(250, steady);
      }
      if (chance() < 0.5) run("if (rod) quit('escape', now_)", { now_: now });
    }
    heard.point({ payload: null });
    if (chance() < 0.4) run("if (rod) quit('escape', now_)", { now_: now });
  }
  run("if (rod) quit('escape', now_)", { now_: now });
  advance(60_000, steady);

  // What each was shown in: nothing of it is left out at either age.
  for (const [who, what] of Object.entries(did)) {
    assert.deepEqual(Object.keys(what).sort(), ['ask', 'at play', 'at the catnip', 'carried', 'code', 'on the bowl', 'on the tower', 'petted', 'rest', 'run'], who);
  }
  crowd();
  advance(60_000);
  timers.clear();
}

{ // House cats: they live here while there is no session, with every film there is, as in the app.
  timers.clear();
  for (const each of Object.keys(heard)) delete heard[each];
  for (const each of ['seats', 'coats', 'ages', 'fond', 'family']) delete kept[each];
  Object.assign(kept, { things: JSON.stringify({ wheel: { up: true }, tower: { up: true }, bowl: { up: true, asked: true } }) });
  [stage.children, tagWide, system.matches] = [[], 120, false];
  const opened = async () => {
    timers.clear();
    stage.children = [];
    const own = { ...window, innerWidth: 3000 };
    const world = vm.createContext(page(own));
    world.chance = vm.runInContext('Math.random', context);
    vm.runInContext('Math.random = chance', world);
    for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
    for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
    let points = 0; // how much is drawn: the size of every frame that comes up
    world.drew = (move) => { const { w, h } = own.MOVES[move]; points += w * h; };
    vm.runInContext('{ const { show } = Cat.prototype; Cat.prototype.show = function (move, frame, ...more) { if (move !== this.move || frame !== this.frame) drew(move); show.call(this, move, frame, ...more); }; }', world);
    const draws = (ms, each) => { const was = points; advance(ms, each); return (points - was) / ms; }; // thousands of points a second
    return { own, draws, run: (code, more) => vm.runInContext(code, Object.assign(world, more)), all: vm.runInContext('cats', world) };
  };
  let { own, draws, run, all } = await opened();
  const at_home = (n) => heard.cats({ payload: Array.from({ length: n }, (_, i) => ({ ...session('rest', i), id: `house:${i + 1}`, title: '', born: i + 1 })) });
  const work = (...states) => heard.cats({ payload: states.map((state, i) => session(state, i)) });
  const [MINUTE, WAITS] = [60_000, 12 * 60_000];
  const steady = () => {
    for (const cat of all.values()) {
      if (!cat.move) continue;
      assert.ok(own.MOVES[cat.move] && cat.move.startsWith(`${cat.coat}-`) && cat.frame < (own.MOVES[cat.move].n || 8), `${cat.id} is shown in ${cat.move} ${cat.frame}`);
      if (!cat.id.startsWith('house:')) continue;
      assert.ok(cat.tag.classList.contains('none') && !cat.what.textContent && !cat.who.textContent && !cat.tagBox(), 'it has nothing to say');
      assert.ok(!cat.up || cat.on || cat.arc || cat.stood || cat.held || cat.hung || cat.sport, `${cat.id} is not in the air`);
      if (cat.state !== 'gone') for (const other of all.values()) if (other !== cat && other.state !== 'gone') assert.ok(other.slot !== cat.slot && (other.byHand || cat.byHand || Math.abs(other.home - cat.home) >= 119), `${cat.id} and ${other.id} have a seat each`);
    }
  };
  const later = (ms) => advance(ms, steady);
  const until = (what, ms, is) => { for (let t = 0; t < ms && !is(); t += 100) later(100); assert.ok(is(), what); };
  const free = (cat) => !(cat.busy || cat.arc || cat.sport || cat.held || cat.hung || cat.pours) && run('under')(cat.where(now), floor - 8 - cat.up - 24, now) === cat;
  const spot = (cat) => [cat.where(now), floor - 8 - cat.up - 24];
  const moveTo = (cat, x, up) => { // carried there and let go
    until('it can be taken up', 3 * MINUTE, () => free(cat));
    const from = [cat.where(now), cat.up + 30];
    cat.pick(now, ...from);
    run('carried = cat_', { cat_: cat });
    later(200);
    const h = cat.hung;
    const to = [x + h.neck[0] - h.by, up + h.tall - h.over];
    for (let i = 1; i <= 12; i++) {
      stage.heard.pointermove({ clientX: from[0] + ((to[0] - from[0]) * i) / 12, clientY: floor - 8 - from[1] - ((to[1] - from[1]) * i) / 12, buttons: 1 });
      later(40);
    }
    later(500);
    stage.heard.pointerup({});
    heard.point({ payload: null });
    later(4_000);
  };

  // They go about by themselves for as long as nobody comes: on the furniture and off it, every one of them.
  work('rest', 'rest', 'rest', 'rest');
  advance(MINUTE);
  const four = draws(60 * MINUTE);
  work();
  advance(MINUTE);
  at_home(2);
  later(MINUTE);
  const [one, two] = all.values();
  assert.ok(one.coat !== two.coat);
  const where = (cat) => cat.on?.thing.kind || (cat.arc || cat.up || cat.pours ? null : cat.step?.to != null ? 'way' : 'floor');
  const [been, still, homes] = [new Map(), new Map([one, two].map((cat) => [cat, [now, 0, '']])), new Set()];
  const sees = () => {
    steady();
    for (const cat of [one, two]) {
      const at = where(cat);
      if (at) been.set(at, (been.get(at) || new Set()).add(cat));
      if (at === 'floor' && !cat.place) homes.add(Math.round(cat.home));
      const s = still.get(cat);
      if (at && at !== s[2]) [s[0], s[2]] = [now, at];
      s[1] = Math.max(s[1], now - s[0]);
    }
  };
  const both = draws(180 * MINUTE, sees);
  const all_ = ['floor', 'way', 'wheel', 'tower', 'bowl'];
  for (let i = 0; i < 180 && all_.some((kind) => been.get(kind)?.size !== 2); i++) advance(MINUTE, sees); // one that does not care for the wheel gets into it four times in that time, or for once not at all
  for (const kind of all_) assert.equal(been.get(kind)?.size, 2, `both of them were there: ${kind}`);
  assert.ok(homes.size > 2, 'they do not always lie down in the same place');
  for (const [cat, [, most]] of still) assert.ok(most < 25 * MINUTE, `${cat.id} did not move for ${Math.round(most / MINUTE)} minutes`);
  at_home(3);
  later(MINUTE);
  const three = draws(60 * MINUTE, steady);
  console.log(`thousands of points drawn a second: 4 resting ${four.toFixed(0)}, 2 at home ${both.toFixed(0)}, 3 at home ${three.toFixed(0)}`);
  assert.ok(both < 0.75 * four && three < 1.1 * four, 'they are no more work than four cats at rest');
  at_home(2);
  later(MINUTE);
  assert.deepEqual([...all.values()], [one, two], 'one of them was sent away');

  // Whatever the tags are to say, it has none, and none comes up under the pointer. A click pets it, and nobody looks for a
  // window; its menu has everything but that.
  for (const how of ['full', 'mine', 'none', 'brief']) {
    heard.tags({ payload: how });
    until('it can be seen', 3 * MINUTE, () => free(one));
    heard.point({ payload: { x: spot(one)[0], y: spot(one)[1] } });
    later(500);
    assert.ok(!one.peeks);
    heard.point({ payload: null });
  }
  until('it can be seen', 3 * MINUTE, () => free(one));
  const [went, gave] = [calls.go.length, calls.back.length];
  heard.point({ payload: { x: spot(one)[0], y: spot(one)[1] } });
  stage.heard.pointerdown(press(...spot(one)));
  later(90);
  stage.heard.pointerup({ type: 'pointerup' });
  assert.deepEqual([one.busy, calls.go.length, calls.back.length], ['pet', went, gave + 1]);
  until('it had enough', MINUTE, () => !one.busy);
  assert.equal(household()[one.id].fond, 1, 'and it is fonder of you');
  until('it can be seen', 3 * MINUTE, () => free(one));
  stage.heard.pointerdown(right(...spot(one)));
  assert.deepEqual(rows(menus()[0]).map((el) => el.tagClasses[1]), ['as-pet', 'as-rod', 'as-laser', 'as-ball', 'as-spray', 'as-nip', 'as-tabby', 'as-calico', 'as-cheese', 'as-tuxedo', 'as-age', ...run('Object.keys(NATURES)').map((kind) => `as-${kind}`)]);
  const [x, y] = rowAt(rows(menus()[0]).findIndex((el) => el.classList.contains('as-tuxedo')));
  heard.point({ payload: { x, y } });
  stage.heard.pointerdown(press(x, y));
  heard.point({ payload: null });
  assert.equal(one.coat, 'tuxedo');
  later(20_000);

  // Put somewhere by hand it stays, but not for ever.
  const tower = run('things').get('tower');
  const top = tower.places.at(-1);
  if (top.cat) moveTo(top.cat, 2500, 0);
  moveTo(one, tower.x + top.dx, top.up);
  assert.equal(one.perched, top);
  later(4 * MINUTE);
  assert.equal(one.on, top);
  until('it has had enough of that', 20 * MINUTE, () => one.on !== top);
  moveTo(one, 1900, 0);
  const put = Math.round(one.home);
  assert.ok(Math.abs(put - 1900) < 150 && one.byHand);
  for (let t = 0; t < 4 * MINUTE; t += 1000) later(1000), assert.ok(!one.place, 'it is not to be on the furniture now');
  until('it goes up again', 60 * MINUTE, () => one.on);
  until('and comes back to where it was put', 60 * MINUTE, () => !one.place && !one.up && Math.abs(one.where(now) - put) <= 1);

  // Somebody begins a session: they go, its cat has the first seat and what it says, and so has the next one. When all of
  // that is over they are back, the same as they were.
  work('work');
  assert.ok([one, two].every((cat) => cat.state === 'gone'));
  const first = all.get('s0');
  assert.deepEqual([first.slot, first.home, first.what.textContent], [0, run('seatX')(0), '코딩 중 · cats.js']);
  until('they have left', MINUTE, () => all.size === 1);
  work('work', 'wait');
  assert.equal(all.get('s1').slot, 1);
  later(MINUTE);
  work();
  later(MINUTE);
  assert.equal(all.size, 0);
  assert.equal(calls.curtain.at(-1).on, false);
  at_home(2);
  const again = [...all.values()];
  assert.deepEqual(again.map((cat) => cat.coat), [one.coat, two.coat]);
  assert.equal(again[0].home, put, 'also where it was put');
  // One is called back on its way out.
  later(30_000);
  work('work');
  later(1_000);
  at_home(2);
  later(MINUTE);
  assert.deepEqual([[...all.values()], again[0].home, again[1].slot != null], [again, put, true]);

  // Nobody is taken away in the middle of a game: it goes when the toy is put away.
  until('they can play', 5 * MINUTE, () => again.every(free));
  run('bait')(again[1], now, 'rod');
  const swings = (n) => { for (let i = 0; i < n; i++) heard.point({ payload: { x: 1900 + 200 * Math.sin(i / 4), y: floor - 40 - 40 * Math.abs(Math.sin(i / 3)) } }), later(250); };
  swings(20);
  work('work');
  swings(20);
  assert.ok(run('rod') && again[1].sport && all.has(again[1].id), 'it still plays');
  run("quit('escape', now_)", { now_: now });
  heard.point({ payload: null });
  until('and then it leaves', 2 * MINUTE, () => all.size === 1);
  work();
  later(MINUTE);

  // With less movement they are there and hold still.
  heard.calm({ payload: true });
  at_home(2);
  later(5_000);
  const spots = [...all.values()].map((cat) => cat.where(now));
  for (let i = 0; i < 40; i++) later(MINUTE), assert.deepEqual([...all.values()].map((cat) => cat.where(now)), spots);
  heard.calm({ payload: false });
  until('and then they go on', 20 * MINUTE, () => [...all.values()].some((cat) => cat.step?.to != null));

  // A kitten that lives here has the floor and its own bowl.
  const leaps = all.get('house:2');
  if (leaps.arc) run('arrive')(leaps, now, leaps.arc.place, leaps.arc.to, leaps.arc.high); // it lands first, as it does when that is chosen in its menu
  run('swap')(leaps, two.coat, now, true);
  const small = all.get('house:2');
  const bathed = new Set();
  advance(180 * MINUTE, () => { steady(); if (small.on) bathed.add(small.on.thing.kind); });
  assert.deepEqual([small.coat, [...bathed]], [`${two.coat}kit`, ['basin']]);

  // Started again after many sessions and more than a week they are as they were, however long ago that is.
  const coats = Object.fromEntries(Object.entries(each_('coat')).filter(([id]) => id.startsWith('house:')));
  assert.deepEqual(Object.keys(coats).sort(), ['house:1', 'house:2', 'house:3']);
  kept.ages = JSON.stringify(each_('kit'));
  delete kept.family;
  kept.coats = JSON.stringify({ ...coats, ...Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`t${i}`, 'tabby'])) });
  kept.seats = JSON.stringify({ ...JSON.parse(kept.seats), 'house:1': [3000 - put, Date.now() - 5 * WEEK] });
  ({ own, draws, run, all } = await opened());
  work('work');
  later(MINUTE);
  work();
  later(MINUTE);
  ({ own, draws, run, all } = await opened());
  assert.ok(Object.keys(household()).length <= 303);
  at_home(2);
  later(30_000);
  const old = [...all.values()];
  assert.deepEqual(old.map((cat) => cat.coat), [one.coat, `${two.coat}kit`]);
  assert.equal(old[0].home, put);

  // Everything that can be done to them, at any moment, while sessions come and go.
  const chance = run('Math.random');
  const pick_ = (list) => list[Math.floor(chance() * list.length)];
  for (let i = 0; i < 90; i++) {
    pick_([() => at_home(1 + Math.floor(chance() * 3)), () => at_home(2), () => at_home(2), () => work('work', 'rest'), () => work()])();
    advance(300 + chance() * 25_000, steady);
    const cat = pick_([...all.values()]);
    if (!cat || cat.state === 'gone' || cat.arc || cat.held || cat.hung || cat.sport?.air || !free(cat)) continue;
    const kind = pick_(['pet', 'rod', 'ball', 'nip', 'spray', 'age', 'carry', 'tuxedo', 'cheese']);
    if (kind === 'carry') { moveTo(cat, 300 + chance() * 2400, chance() * 250); continue; }
    if (kind === 'pet') run('fuss')(cat, now);
    else if (kind === 'nip') run('strew')(cat, now);
    else if (kind === 'age') run('swap')(cat, run('grown')(cat.coat), now, !run('young')(cat.coat));
    else if (['tuxedo', 'cheese'].includes(kind)) run('swap')(cat, kind, now);
    else {
      run('bait')(cat, now, kind);
      swings(16);
      if (chance() < 0.5) pick_([() => work('work'), () => at_home(2)])();
      swings(8);
      if (run('rod')) run("quit('escape', now_)", { now_: now });
      heard.point({ payload: null });
    }
    run('poke')();
  }
  work();
  later(2 * MINUTE);
  assert.equal(all.size, 0, 'everybody has left');

  // Two that are on their way out are called back, and a third one comes with them: it does not sit down where they do.
  delete kept.seats;
  ({ own, draws, run, all } = await opened());
  at_home(2);
  later(MINUTE);
  const pair = [...all.values()];
  work('work', 'rest');
  later(50);
  assert.ok(pair.every((cat) => cat.state === 'gone'));
  const s1 = all.get('s1'); // was put down there by hand
  run('moved')[s1.slot] = 1200;
  [s1.home, s1.byHand] = [run('seatX')(s1.slot), true];
  at_home(3);
  steady();
  assert.ok(pair.every((cat) => all.get(cat.id) === cat && cat.state === 'rest'));
  timers.clear();
}

{ // Natures. Every cat has one of six, whatever its coat, and keeps it. It shows in what a cat does more often than others, and
  // in a few things only its kind does, for which there are made-up films here. At work and while it waits for you it shows nowhere.
  const HOUR = 3_600_000;
  const own_ = { tease: ['rump', 'huff'], lovebug: ['greet', 'beg'], lookout: ['meer', 'hide'], rascal: ['crab'], lounger: ['splat'], neatnik: ['leg', 'sock'] };
  const smalls = { tease: 'rump', lovebug: 'snug', lookout: 'meer', rascal: 'crab', lounger: 'nod', neatnik: 'wash' };
  const KINDS = Object.keys(own_);
  const AIR = new RegExp(`-(${[...new Set([...Object.values(own_).flat(), ...Object.values(smalls)])].join('|')})-flow(-end)?$`);
  const all36 = Array.from({ length: 36 }, (_, i) => i);
  const goes = new Set(['greet', 'crab']); // two steps
  const made = (move) => ({ w: 130, h: 80, n: 36, cols: 12, px: 1.5, per: 0.041667, loop: false, tall: all36.map(() => 60), order: all36, holds: all36.map(() => 1), ...(goes.has(move) ? { phases: { up: all36.slice(0, 31), walk: all36.slice(10, 30) }, paces: { walk: 40 } } : { stay: 24 }) }); // the steps are part of a longer one
  const forgets = () => { for (const each of ['seats', 'coats', 'ages', 'fond', 'family']) delete kept[each]; };
  const filmed = (own, name) => { // a hop is in two strips, and so is lying flat, which goes round and round in the second
    own.MOVES[name] = made(name.split('-')[1]);
    const more = { crab: [{ marks: all36.map((i) => i / 3) }, { marks: all36.map((i) => i / 3) }], splat: [{}, { phases: { loop: all36.slice(0, 24) }, stay: 0 }] }[name.split('-')[1]];
    if (!more) return;
    const { phases, paces, stay, ...plain } = own.MOVES[name];
    [own.MOVES[name], own.MOVES[`${name}-end`]] = [{ ...plain, ...more[0], then: `${name}-end` }, { ...plain, ...more[1], after: name }];
  };
  const opened = async ({ films = true, up = false } = {}) => {
    timers.clear();
    for (const each of Object.keys(heard)) delete heard[each];
    [stage.children, tagWide, system.matches] = [[], 120, false];
    kept.things = JSON.stringify({ wheel: { up }, tower: { up }, bowl: { up, asked: true } });
    const own = { ...window, innerWidth: 3000 };
    const world = vm.createContext(page(own));
    world.chance = vm.runInContext('Math.random', context);
    vm.runInContext('Math.random = chance', world);
    for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) {
      loads(name, world);
      if (name !== 'sprites/moves.js') continue;
      if (films === 'real') continue;
      for (const move of Object.keys(own.MOVES)) if (AIR.test(move)) delete own.MOVES[move]; // the real ones look like these, only that they are not all there
      if (films) for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) {
        for (const move of Object.values(own_).flat()) filmed(own, `${coat}-${move}-flow`);
        for (const move of Object.values(smalls)) filmed(own, `${coat}kit-${move}-flow`);
      }
    }
    for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
    return { own, run: (code, more) => vm.runInContext(code, Object.assign(world, more)), all: vm.runInContext('cats', world) };
  };
  const send = (...list) => heard.cats({ payload: list.map(([id, state, more], i) => ({ ...session(state, i), id, title: id.startsWith('house') ? '' : id, ...more })) });
  const natureOf = (all) => [...all.values()].map((cat) => cat.nature);
  const air = (cat) => AIR.exec(cat.move)?.[1];

  // Six cats have six natures, and the next one that is there least. They keep them when the app starts again, in another
  // coat and at another age, and are not told by their coat.
  forgets();
  let { run, all } = await opened();
  assert.deepEqual([...run('Object.keys(NATURES)')], KINDS);
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => [id, 'work']);
  send(...six);
  assert.deepEqual(natureOf(all).sort(), [...KINDS].sort());
  const had = Object.fromEntries([...all].map(([id, cat]) => [id, cat.nature]));
  assert.deepEqual(each_('nature'), had);
  advance(20_000);
  run("swap(cats.get('a'), 'cheese', performance.now()); swap(cats.get('b'), grown(cats.get('b').coat), performance.now(), true)");
  assert.deepEqual([all.get('a').nature, all.get('b').nature, all.get('b').coat.endsWith('kit')], [had.a, had.b, true]);
  send(...six.filter(([id]) => id !== 'c'));
  advance(30_000);
  send(...six.filter(([id]) => id !== 'c'), ['g', 'rest']);
  assert.equal(all.get('g').nature, had.c, 'the one that is not there');
  assert.deepEqual(household().g, household().c, 'and it is that one');
  ({ run, all } = await opened());
  send(...[...six].reverse());
  assert.deepEqual(Object.fromEntries([...all].map(([id, cat]) => [id, cat.nature])), had, 'the same as yesterday');
  const by = new Map();
  for (let i = 0; i < 40; i++) {
    forgets();
    ({ run, all } = await opened());
    send(['x', 'work'], ['y', 'work', { kin: 'x', child: true }]);
    const { nature } = all.get('x');
    by.set(nature, (by.get(nature) || 0) + 1);
    assert.notEqual(all.get('y').nature, nature, 'nor is a kitten like its parent');
  }
  assert.ok(by.size >= 5, `the first cat is always a tabby, and not always the same: ${[...by.keys()]}`);

  // Whoever was here before there were natures has the one that is most like what its coat did then.
  forgets();
  const before = { a: 'tabby', b: 'calico', c: 'cheese', d: 'tuxedo', e: 'cheese' };
  delete kept.family;
  Object.assign(kept, { coats: JSON.stringify(before), ages: JSON.stringify({ e: true }) });
  ({ run, all } = await opened());
  send(...Object.keys(before).map((id) => [id, 'rest']));
  assert.deepEqual(natureOf(all), ['lookout', 'lounger', 'rascal', 'tease', 'rascal']);
  assert.ok(run('Object.values(KINDRED)').every((kind) => KINDS.includes(kind)));
  assert.deepEqual([...run('Object.keys(KINDRED)')].sort(), ['black', 'calico', 'cheese', 'gray', 'tabby', 'tuxedo', 'white']);
  // What is written about each is all there, and of things that exist.
  const known = new Set([...run('Object.keys(WHIMS)'), ...run('ANTICS'), 'groom', 'sleep', 'loaf', 'walk', 'flop', 'belly', 'scratch', 'pompom', ...run('ALIKE'), ...run('Object.keys(ROMPS)')]);
  for (const kind of KINDS) {
    const { plays, highs, claws, wheel, wet, shy, likes, minds, airs, kit } = run('NATURES')[kind];
    for (const each of [...likes, ...minds]) assert.ok(known.has(each), `${kind}: ${each}`);
    assert.ok(!likes.some((each) => minds.includes(each)) && wet >= 0 && wet <= 1 && Number.isFinite(shy));
    assert.ok(plays.looks && plays.crouch && plays.rests && highs.waits && highs.sniffs && highs.dazed && claws.bouts && wheel.walk && wheel.trot && wheel.dash);
    for (const each of [...airs, ...kit]) assert.ok(run('AIRS')[each], each);
    assert.deepEqual([[...airs], [...kit]], [own_[kind], [smalls[kind]]]);
  }

  const alone = async (nature, { coat = 'calico', id = 'x', state = 'rest', baby = false, ...more } = {}) => {
    forgets();
    settles({ [id]: { coat, nature, kit: baby } });
    ({ run, all } = await opened(more));
    send([id, state]);
    return all.get(id);
  };

  // The same calico that lives here, for the same time, with one nature after the other. How often did it do what?
  const counted = {};
  const hours = Number(process.env.NATURES) || 9; // in six it is the other way round by chance once in some hundred times
  for (const kind of KINDS) {
    const cat = await alone(kind, { id: 'house:1', up: true });
    const n = (counted[kind] = Object.fromEntries(['groom', 'sleep', 'walk', 'flop', 'scratch', 'tower', 'wheel', 'bowl', 'airs'].map((each) => [each, 0])));
    let [was, whim] = [null, null];
    advance(hours * HOUR, () => {
      if (cat.whim !== whim) {
        whim = cat.whim;
        if (whim && whim.kind in n) n[whim.kind]++;
      }
      const part = cat.move.replace(/^[a-z]+-/, '').replace(/-flow.*/, '');
      if (part === was) return;
      was = part;
      if (air(cat)) n.airs++;
      else if (part in n && (part === 'scratch' || cat.did === `calico-${part}`)) n[part]++; // it washes a little on its walks too
    });
  }
  if (process.env.NATURES) console.table(counted);
  const less = (what, one, another) => assert.ok(counted[one][what] < counted[another][what], `${one} ${counted[one][what]}, ${another} ${counted[another][what]}: ${what}`);
  less('sleep', 'rascal', 'lounger');
  less('groom', 'lounger', 'neatnik');
  less('groom', 'rascal', 'neatnik');
  less('walk', 'lounger', 'rascal');
  less('wheel', 'lovebug', 'rascal');
  less('bowl', 'neatnik', 'lookout');

  // What only its kind does: while its session rests, one of them at a time, the same thing not twice in ninety seconds.
  forgets();
  settles(Object.fromEntries(KINDS.map((kind) => [kind, { nature: kind }])));
  ({ run, all } = await opened());
  send(...KINDS.map((kind) => [kind, 'rest']));
  advance(60_000);
  const when = Object.fromEntries(KINDS.map((kind) => [kind, []]));
  let awake = 0;
  let shows = new Map();
  const blinks = { last: null, n: 0 }; // what every cat does, and that is one of the things of which there is one at a time
  advance(6 * HOUR, () => {
    const at = [...all.values()].filter((cat) => air(cat) || /-(blink|phone)-flow$/.test(cat.move));
    const { blink } = run('aired');
    if (blink !== undefined && blink !== blinks.last) {
      assert.ok(blinks.last === null || blink - blinks.last >= 90_000);
      [blinks.last, blinks.n] = [blink, blinks.n + 1];
    }
    assert.ok(at.length < 2, `one at a time: ${at.map((cat) => cat.move)}`);
    for (const cat of all.values()) {
      const move = air(cat);
      if (move && move !== shows.get(cat)) {
        assert.ok(own_[cat.nature].includes(move) && !run('AIRS')[move].only, `${cat.nature} does not ${move} for nothing`);
        const last_ = when[cat.nature].filter(([each]) => each === move).at(-1);
        assert.ok(!last_ || now - last_[1] >= 90_000, `${move} again after ${now - last_?.[1]}`);
        when[cat.nature].push([move, now]);
      }
      shows.set(cat, move);
      if (!move && cat.step?.to == null) assert.ok(Math.abs(cat.x - cat.home) <= 3 || cat.did.endsWith('-walk'), `${cat.nature} is back where it was`);
    }
  });
  awake = KINDS.map((kind) => when[kind].length / 6);
  if (process.env.NATURES) console.log('airs an hour, of six that rest:', KINDS.map((kind, i) => `${kind} ${awake[i].toFixed(1)}`).join(', '));
  assert.ok(awake.every((each) => each >= 5 && each <= 31), `now and then: ${awake.map((each) => each.toFixed(1))} an hour`);
  for (const kind of KINDS) assert.deepEqual([...new Set(when[kind].map(([move]) => move))].sort(), own_[kind].filter((move) => !run('AIRS')[move].only).sort());

  assert.ok(blinks.n >= 30 && blinks.n <= 240, `a slow blink now and then: ${blinks.n / 6} an hour`);

  // Never at work and never while it waits for you, and there everybody is alike: nobody asks what it would like.
  run('asked_ = 0; inclined_ = inclined; inclined = (...all) => (asked_++, inclined_(...all))');
  send(...KINDS.map((kind, i) => [kind, i % 2 ? 'work' : 'wait']));
  advance(30_000);
  const airs_ = () => [...all.values()].some((cat) => air(cat) || /-(blink|phone)-flow$/.test(cat.move));
  advance(HOUR, () => assert.ok(!airs_()));
  send(...KINDS.map((kind, i) => [kind, i % 2 ? 'wait' : 'work']));
  advance(HOUR, () => assert.ok(!airs_()));
  assert.equal(run('asked_'), 0);
  assert.equal(run('asked_'), 0);
  assert.equal(run('asked_'), 0);
  for (const cat of all.values()) cat.treat('pet', now);
  advance(60_000, () => assert.ok(!airs_(), 'nor when it was petted: it goes back to that at once'));

  // Two that are alike do not do it one after the other, and to change its mind and back does not make one do it again.
  forgets();
  settles({ a: { nature: 'rascal' }, b: { nature: 'rascal', coat: 'tabby' } });
  ({ run, all } = await opened());
  send(['a', 'rest'], ['b', 'rest']);
  const done = [];
  advance(2 * HOUR, () => {
    const at = run('aired').crab;
    if (at !== undefined && at !== done.at(-1)) done.push(at);
  });
  assert.ok(done.length > 10 && done.every((at, i) => !i || at - done[i - 1] >= 90_000), `ninety seconds between them: ${done.map((at, i) => at - (done[i - 1] ?? 0))}`);

  // Kittens have theirs, which they do most. What is for all of them they do too, and now and then what others like, but
  // some things only one kind does. Without pictures nobody does anything.
  const romps = Object.keys(run('ROMPS'));
  for (const kind of KINDS) {
    forgets();
    settles({ p: { coat: 'tabby', nature: 'lounger' }, k: { coat: 'tabby', nature: kind, kit: true } });
    ({ run, all } = await opened({ films: 'real' }));
    send(['p', 'work', { kin: 'p' }], ['k', 'rest', { kin: 'p', child: true }]);
    const kit = all.get('k');
    assert.deepEqual([kit.nature, kit.coat], [kind, 'tabbykit']);
    const did = Object.fromEntries(romps.map((each) => [each, 0]));
    let was = '';
    advance(12 * HOUR, () => {
      if (kit.move !== was) for (const each of romps) if (kit.move === `tabbykit-${each}-flow`) did[each]++;
      was = kit.move;
      if (!was.startsWith('tabbykit-box')) return;
      const off = (all.get('p').where(now) - kit.x) * (kit.flip ? -1 : 1);
      assert.ok(off < 0 || off >= MOVES['tabbykit-box-flow'].w / 2, `the box is not where its parent is: ${off}`);
    });
    if (process.env.NATURES) console.log(kind, JSON.stringify(did));
    const own = smalls[kind];
    for (const each of Object.values(smalls)) if (each !== own) assert.ok(did[own] > did[each], `${kind}: ${JSON.stringify(did)}`);
    for (const each of romps) assert.ok(['meer', 'rump'].includes(each) && each !== own ? did[each] === 0 : did[each] > 0, `${kind}: ${each} ${did[each]}`);
  }
  const plain = await alone('tease', { films: false });
  for (let i = 0; i < 30; i++) {
    advance(60_000, () => assert.ok(!air(plain)));
    if (!plain.busy && !plain.arc && !plain.pours) plain.treat('pet', now);
  }

  /* When it was petted this one turns its back. More often than not, and whatever comes ends it. */
  const petted = (cat) => {
    advance(100_000);
    for (let t = 0; t < HOUR && (cat.step?.to != null || air(cat)); t += 100) advance(100);
    cat.treat('pet', now);
    for (let t = 0; t < 30_000 && cat.busy; t += 40) advance(40);
    return air(cat);
  };
  const tease = await alone('tease');
  advance(20_000);
  let turned = 0;
  for (let i = 0; i < 60; i++) if (petted(tease) === 'rump') turned++;
  assert.ok(turned >= 33 && turned <= 57, `${turned} of 60 times`);
  const until_ = (cat) => { for (let i = 0; i < 60 && !petted(cat); i++); assert.ok(air(cat)); };
  const ends = {
    'its session goes to work': (cat) => send(['x', 'work']),
    'a click': (cat) => { stage.heard.pointerdown(press(cat.where(now), floor - 30)); stage.heard.pointerup({}); },
    'its menu': (cat) => { run('ask')(cat.where(now), floor - 30, now); assert.ok(run('menu')); },
    'the hand': (cat) => { stage.heard.pointerdown(press(cat.where(now), floor - 30)); advance(400); },
    'less movement': () => heard.calm({ payload: true }),
    'the curtain': () => { heard.curtain({ payload: false }); heard.curtain({ payload: true }); },
    'a toy': (cat) => run('bait')(cat, now, 'rod'),
    'petting': (cat) => cat.treat('pet', now),
    'the end of its session': () => send(),
  };
  for (const [what, does] of Object.entries(ends)) {
    const cat = await alone('tease');
    advance(20_000);
    until_(cat);
    advance(300);
    assert.ok(air(cat), 'it is at it');
    does(cat);
    advance(60);
    assert.ok(!air(cat), `${what} ends it: ${cat.move}`);
    assert.equal(run('airing()'), null);
  }

  // Another nature, chosen in its menu: it is marked there, is kept, and one that rests shows it at once.
  const cat = await alone('lounger');
  advance(20_000);
  for (const kind of ['rascal', 'neatnik', 'lookout', 'tease', 'lovebug', 'lounger']) {
    run('for (const each of Object.keys(aired)) delete aired[each]'); // nobody did that a moment ago
    for (let t = 0; t < HOUR && (cat.step?.to != null || air(cat) || cat.busy || cat.move.includes('-sleep')); t += 200) advance(200);
    run('ask')(cat.where(now), floor - 30, now);
    const marked = [...run('menu').rows].filter(({ el }) => el.classList.contains('now')).map((row) => row.kind);
    assert.deepEqual(marked, [run('grown')(cat.coat), cat.nature]);
    run('choose')(kind, now);
    assert.deepEqual([cat.nature, household().x.nature, run('menu')], [kind, kind, null]);
    advance(200);
    assert.ok(own_[kind].includes(air(cat)), `${kind} shows ${cat.move}`);
  }
  send(['x', 'work']);
  advance(20_000);
  const at_ = cat.script;
  run('tempers')(cat, 'tease', now);
  assert.equal(cat.script, at_, 'one that works goes on with that');

  // In a game it goes by it too, from then on.
  run('bait')(cat, now, 'rod');
  assert.equal(cat.sport.ways.aloof, true);
  run('tempers')(cat, 'rascal', now);
  assert.equal(cat.sport.ways, run('NATURES').rascal.plays);
  run("quit('done', performance.now())");

  // The real films. One that hops along sideways is in every frame as far as is written there, in both strips, and goes back.
  const enacts = (one, move) => { // calls look after every ten ms of it
    run('it_.script = (function* () { yield* enacts(it_, does_); yield* does(it_); })(); it_.step = it_.queued = null; it_.next(performance.now())', { it_: one, does_: move });
    return (look) => { for (let t = 0; t < 90_000 && run('airing()') === one; t += 10) { look(one); advance(10); } };
  };
  for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) {
    for (const near of [0, 110]) {
      const one = await alone('rascal', { coat, films: 'real' });
      advance(20_000);
      const { home } = one;
      if (near) run('leeway = () => 110'); // twenty points are free of what it needs
      const [names, far] = [new Map(), []];
      enacts(one, 'crab')(() => {
        const { marks, order } = run('MOVES')[one.move];
        if (!/-crab-/.test(one.move)) return;
        if (!names.has(one.move)) names.set(one.move, new Set());
        names.get(one.move).add(one.frame);
        const share = near ? 20 / 32 : 1;
        const side = one.flip ? -1 : 1;
        const base = /-end$/.test(one.move) ? 16 : 0;
        const gone = ((one.where(now) - home) * side) / share;
        const at = order.flatMap((frame, i) => (frame === one.frame ? [base + (marks[i - 2] || 0), base + (marks[i + 1] ?? marks.at(-1))] : []));
        assert.ok(gone >= Math.min(...at) - 1.5 && gone <= Math.max(...at) + 1.5, `${one.move} ${one.frame}: ${gone} of ${at}`);
        far.push(gone * share);
      });
      assert.deepEqual([...names.keys()], [`${coat}-crab-flow`, `${coat}-crab-flow-end`]);
      for (const [name, frames] of names) assert.ok(new Set(run('MOVES')[name].order).size - frames.size <= 3, `${name}: ${frames.size}`);
      assert.ok(Math.abs(Math.max(...far) - (near ? 20 : 32)) < 1, `${coat}: ${Math.max(...far)}`);
      assert.ok(Math.abs(one.x - home) <= 3 && !one.flip);
    }
  }
  // One that is glad to see you comes nearer: as far as its paws say, and then it goes back to its seat.
  for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) {
    const one = await alone('lovebug', { coat, films: 'real' });
    advance(20_000);
    const { home } = one;
    const { phases, paces } = run('MOVES')[`${coat}-greet-flow`];
    const [spots, ends] = [new Map(), []];
    enacts(one, 'greet')(() => {
      if (one.move !== `${coat}-greet-flow`) return;
      const gone = Math.abs(one.where(now) - home);
      if (phases.steps.includes(one.frame)) spots.set(one.frame, gone);
      ends.push(gone);
    });
    const ways = [...spots.values()];
    assert.ok(ways.length >= 18 && ways.every((gone, i) => !i || gone - ways[i - 1] > 0), `${coat}: it gets on with every frame`);
    const far = Math.max(...ends);
    assert.ok(far > 55 && far < 85 && Math.abs(far - (phases.steps.length * paces.steps) / 24) < 8, `${coat}: ${far}`);
    assert.ok(Math.abs(one.x - home) <= 3);
  }
  // Whatever goes somewhere in a film has the frames for that.
  for (const [name, film] of Object.entries(run('MOVES'))) for (const part of Object.keys(film.paces || {})) {
    assert.ok(film.phases[part].length && film.phases[part].every((frame) => run('goesAt')(film, frame) === film.paces[part]), `${name}: ${part}`);
  }
  // One that lies flat does so for a while, breathing, and gets up into a loaf. It wants room on both sides for that.
  for (const [move, name, part, least, most] of [['splat', 'splat-flow-end', 'loop', 13, 42], ['phone', 'phone-flow', 'listen', 2, 13], ['leg', 'leg-flow', 'stare', 1.9, 6]]) {
    for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) {
      const one = await alone('lounger', { coat, films: 'real' });
      advance(20_000);
      const { phases, order } = run('MOVES')[`${coat}-${name}`];
      let [lay, last] = [0, null];
      enacts(one, move)(() => {
        if (one.move !== `${coat}-${name}`) return;
        if (phases[part].includes(one.frame)) lay += 0.01;
        last = one.frame;
      });
      assert.ok(lay >= least && lay <= most, `${coat} ${move}: ${lay} s`);
      assert.equal(last, order.at(-1));
      assert.equal(run('airs')(one, move), true);
      run('leeway = (cat, side) => (side < 0 ? 140 : 400)');
      assert.equal(run('airs')(one, move), move !== 'splat');
    }
  }
  // Every part that goes round is written there as a whole, once.
  for (const [name, { order, phases = {} }] of Object.entries(run('MOVES'))) {
    const round = phases.loop || phases.muse || phases.listen;
    if (!round) continue;
    const { into, out } = run('lasts')(name, order);
    assert.deepEqual([...into, ...round, ...out], [...order], name);
  }

  // Whatever it is like, a grown cat at its work thinks where it works while its session does, and only then.
  for (const [i, coat] of ['tabby', 'calico', 'cheese', 'tuxedo'].entries()) {
    const one = await alone(KINDS[i], { coat, state: 'work', films: 'real' });
    const thinks = (long) => { let n = 0; let was = false; advance(long, () => { const is = one.move === `${coat}-think-flow`; if (is && !was) n++; if (is) assert.ok(Math.abs(one.x - one.home) <= 3 && !one.flip); was = is; }); return n; };
    send(['x', 'work', { doing: 'code' }]);
    assert.equal(thinks(HOUR / 4), 0);
    send(['x', 'work', { doing: 'think' }]);
    const n = thinks(HOUR);
    assert.ok(n >= 12 && n <= 90, `${coat} thinks ${n} times an hour`);
    heard.calm({ payload: true });
    advance(20_000);
    assert.equal(thinks(HOUR / 4), 0, 'with less movement it does not');
    heard.calm({ payload: false });
  }

  // Its work over, it shuts its laptop and stretches, once, where it works. What it sat at goes down into the ground then.
  for (const [i, coat] of ['tabby', 'calico', 'cheese', 'tuxedo'].entries()) {
    const one = await alone(KINDS[i], { coat, state: 'work', films: 'real' });
    const last = coat === 'tuxedo' ? 'tuxedo-done-flow-end' : `${coat}-done-flow`;
    const shuts = (long) => {
      const seen = { n: 0, sinks: 0, after: [], still: 0 };
      let [was, sunk, at] = ['', null, now];
      advance(long, () => {
        if (one.move === `${coat}-done-flow` && !was.includes('-done-')) seen.n++;
        if (one.move.includes('-done-')) assert.ok(Math.abs(one.x - one.home) <= 3 && !one.flip);
        else if (seen.n) seen.after.push(one.move);
        if (one.move === last && one.frame === run('MOVES')[last].stay) seen.still += (now - at) / 1000;
        if (one.sunk && one.sunk !== sunk) seen.sinks++;
        [was, sunk, at] = [one.move, one.sunk, now];
      });
      return seen;
    };
    send(['x', 'work', { doing: 'code' }]);
    advance(60_000);
    send(['x', 'wait', { doing: 'report' }]);
    const { n, sinks, after, still } = shuts(HOUR / 4);
    assert.deepEqual([n, sinks, one.sunk], [1, 1, null], coat);
    assert.ok(still >= 1.4 && still <= 6, `${coat} sits there for ${still} s`);
    assert.ok(!after.some((move) => /-(watch|code|think)/.test(move)), `${coat} does not open it again: ${[...new Set(after)]}`);
    // Back at work before it is through with that, it has its laptop open again, and none goes down. Called to rest, one does.
    for (const [state, doing, goes] of [['work', 'think', null], ['rest', 'rest', 1]]) {
      send(['x', 'work', { doing: 'code' }]);
      advance(60_000);
      send(['x', 'wait', { doing: 'report' }]);
      for (let t = 0; t < 1_000 && !one.move.includes('-done-'); t++) advance(20);
      assert.ok(one.move.includes('-done-'), coat);
      advance(1_000);
      send(['x', state, { doing }]);
      for (let t = 0; t < 1_000 && one.move.includes('-done-'); t++) advance(20);
      assert.equal(Boolean(one.sunk), goes ? true : !/-(code|think|watch)/.test(one.move), `${coat} ${state} ${one.move}`);
      advance(20_000);
      assert.equal(one.sunk, null);
    }
    // To ask you something is not to be done, and with less movement nothing is shut.
    send(['x', 'work', { doing: 'code' }]);
    advance(60_000);
    send(['x', 'wait', { doing: 'ask' }]);
    assert.equal(shuts(HOUR / 12).n, 0, coat);
    send(['x', 'work', { doing: 'code' }]);
    heard.calm({ payload: true });
    advance(60_000);
    send(['x', 'wait', { doing: 'report' }]);
    assert.equal(shuts(HOUR / 12).n, 0, coat);
    heard.calm({ payload: false });
  }

  // Resting on the ground, a grown cat sleeps on its back now and then, and those that like that do so more often.
  const bellies = {};
  for (const kind of ['lounger', 'neatnik']) {
    bellies[kind] = 0;
    for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo']) {
      const one = await alone(kind, { coat, films: 'real' });
      const { order, stay } = run('MOVES')[`${coat}-belly-flow`];
      let [was, frames] = ['', []];
      advance(6 * HOUR, () => {
        const is = one.move.endsWith('-belly-flow');
        if (is && was !== one.move) [bellies[kind], frames] = [bellies[kind] + 1, []];
        if (is && frames.at(-1) !== one.frame) frames.push(one.frame);
        if (!is && was.endsWith('-belly-flow')) assert.ok(frames.includes(stay) && frames.at(-1) === order.at(-1), `${coat} gets up again: ${frames.slice(-5)}`);
        was = one.move;
      });
    }
  }
  assert.ok(bellies.neatnik >= 12 && bellies.lounger >= 12, JSON.stringify(bellies));
  // In 120 hours each it was 491 against 428 times, which a day does not tell apart: so it is asked what they would rather do.
  const [lazy, clean] = ['lounger', 'neatnik'].map((nature) => run('taste')({ nature }, 'belly'));
  assert.ok(lazy > clean, `${lazy}, ${clean}`);

  // Every kitten looks at you with its head on one side, and falls on its bottom and looks at its toes, now and then while it rests, and none of the grown ones.
  for (const [i, kind] of KINDS.entries()) {
    const kit = await alone(kind, { baby: i !== 5, coat: ['tabby', 'calico', 'cheese', 'tuxedo'][i % 4], films: 'real' });
    const did = { tilt: 0, teddy: 0 };
    let was = '';
    advance(6 * HOUR, () => { const [, , each] = /^(\w+)-(\w+)-flow$/.exec(kit.move) || []; if (kit.move !== was && each in did) did[each]++; was = kit.move; }); // two an hour or so
    for (const [each, n] of Object.entries(did)) assert.ok(i === 5 ? n === 0 : n >= 1 && n <= 90, `${kind} ${kit.coat}: ${each} ${n}`);
  }
  timers.clear();
  forgets();
}

{ // Where the demo page has fewer than 0.8 pixels of the screen for a point of its strip, less of a film is let through, or a bit of the frames around it would show.
  const [css, demo] = ['site.css', 'demo.js'].map((name) => fs.readFileSync(new URL(`../../site/${name}`, here), 'utf8'));
  const [, queries, top, side, foot] = /@media ([^{]+) \{\s*#stage \.reel \{\s*clip-path: inset\(([\d.]+)px ([\d.]+)px ([\d.]+)px\);/.exec(css) ?? assert.fail('nothing makes the window on a film smaller there');
  assert.ok(top >= 1.2 && side >= 0.4 && side < 1 && foot > 0 && foot < 1, 'the paws stand on the lower edge, and a lying cat ends close to the sides');
  const smaller = (width, height, resolution) => queries.split(/,\s+/).some((each) => [...each.matchAll(/max-(\w+): ([\d.]+)/g)].every(([, what, most]) => ({ width, height, resolution })[what] <= most));
  const [wide, high, smallest] = [...demo.match(/ROOMY = \[(\d+), (\d+)\]/).slice(1), demo.match(/SMALLEST = ([\d.]+)/)[1]].map(Number);
  for (const ratio of [0.5, 0.67, 0.75, 1, 1.1, 1.2, 1.25, 1.5, 2]) for (let w = 320; w < 2000; w += 16) for (let h = 400; h < 1300; h += 9) {
    const pixels = ratio * Math.min(1, Math.max(smallest, Math.min(w / wide, h / high))); // as demo.js has it
    if (pixels < 0.799) for (const bar of [0, 15, 17]) assert.ok(smaller(w + bar, h, ratio), `a window of ${w} by ${h} at ${ratio}: ${pixels} pixels a point`);
    if (pixels >= 1) assert.ok(!smaller(w + 17, h, ratio), `a window of ${w} by ${h} at ${ratio} has enough of them`);
  }
}

{ // The icons are in rows, and each stylesheet says how many there are in one: as many as its picture is wide.
  const size = (name) => {
    const data = fs.readFileSync(new URL(name, here));
    const kind = data.toString('latin1', 12, 16);
    if (kind === 'VP8X') return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
    if (kind === 'VP8L') return [(data.readUInt32LE(21) & 0x3fff) + 1, ((data.readUInt32LE(21) >> 14) & 0x3fff) + 1];
    return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
  };
  let seen = 0;
  for (const file of ['cats.css', '../../site/site.css']) {
    for (const [, name, many] of fs.readFileSync(new URL(file, here), 'utf8').matchAll(/url\((menu[\w-]*\.webp)\)[^;]*\/ calc\((\d+) \* var\(--size\)\)/g)) {
      const [w, h] = size(name);
      assert.equal(Number(many), w / h, `${file}: ${name}`);
      seen++;
    }
  }
  assert.equal(seen, 5);
  // So are the cats in the windows: each coat, grown and as a kitten, sits, sleeps and lies there once, within the picture and in no other's way.
  const own = {};
  new Function('window', fs.readFileSync(new URL('stills/cats.js', here), 'utf8'))(own);
  const { sheet, cut, ...places } = own.STILLS;
  assert.deepEqual(size('stills/cats.webp'), sheet.map((each) => 2 * each));
  const names = Object.keys(cut).flatMap((pose) => ['tabby', 'calico', 'cheese', 'tuxedo', 'black', 'gray', 'white'].flatMap((coat) => [`${pose}-${coat}`, `${pose}-${coat}kit`]));
  assert.deepEqual(Object.keys(places).sort(), names.sort());
  const all = Object.values(places);
  for (const [i, [left, top, w, h]] of all.entries()) {
    assert.ok(left >= 0 && top >= 0 && left + w <= sheet[0] && top + h <= sheet[1], names[i]);
    assert.ok(all.every(([x, y, wide, tall], nth) => nth === i || x >= left + w || left >= x + wide || y >= top + h || top >= y + tall), `${Object.keys(places)[i]} is alone there`);
  }
}

{ // The cats that live here: a session does not bring a cat of its own, one of these takes it on, and stays the cat of that session.
  const told = [];
  const asked = [];
  const forgets = () => { for (const each of ['seats', 'coats', 'ages', 'fond', 'family']) delete kept[each]; };
  let run, all;
  const opens_ = async (lang = 'ko', more = {}) => {
    timers.clear();
    for (const each of Object.keys(heard)) delete heard[each];
    [stage.children, tagWide, system.matches] = [[], 120, false];
    kept.things = JSON.stringify({ wheel: { up: false }, tower: { up: false }, bowl: { up: false, asked: true } });
    const invoke = async (name, args) => (name === 'hello' ? { log: false, tags: 'brief', profiles: true, ...said(lang), ...more } : name === 'cats' ? [] : void (name === 'family' ? told.push(JSON.parse(JSON.stringify(args.news))) : name === 'profile' ? asked.push(args.id) : 0));
    const own = { ...window, innerWidth: 3000, __TAURI__: { ...window.__TAURI__, core: { invoke } } };
    const world = vm.createContext(page(own));
    world.chance = vm.runInContext('Math.random', context);
    vm.runInContext('Math.random = chance', world);
    for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
    for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
    run = (code, more_) => vm.runInContext(code, Object.assign(world, more_));
    all = vm.runInContext('cats', world);
  };
  const send = (...ids) => {
    heard.cats({ payload: ids.map((each, i) => {
      const [id, state = 'work', more] = [each].flat();
      return { ...session(state, i), id, title: id.startsWith('house') ? '' : `title of ${id}`, ...more };
    }) });
    advance(1_000);
  };
  const names = () => Object.fromEntries([...all].map(([id, cat]) => [id, cat.self.id]));
  const lives = () => [...run('family').cats];
  const news = () => told.at(-1);
  const amend = (id, what, to = '') => { heard.amend({ payload: { id, what, to } }); advance(1_000); };
  const LONG = 60_000;

  // The first ones move in as sessions come. They have names, no two the same. One that is free takes on the next session.
  forgets();
  await opens_();
  assert.deepEqual(news(), { cats: [], full: false });
  send('a', 'b');
  assert.deepEqual([lives().length, new Set(lives().map(({ name }) => name)).size], [2, 2]);
  const had = names();
  const called = (language) => said(language).words.strip.names.split(', ').map((each) => each.split(':')[0]);
  assert.ok(called('ko').includes(all.get('a').self.name));
  assert.deepEqual(news().cats.map(({ id, at, days, hearts, fond }) => [id, at, days, hearts, fond]), [[had.a, 'work', 1, 0, false], [had.b, 'work', 1, 0, false]]);
  assert.ok(!JSON.stringify(told).includes('title of'), 'what it works on is said to nobody');
  send('b');
  advance(LONG);
  assert.deepEqual(news().cats.map(({ at }) => at), ['', 'work']);
  send('b', 'c');
  assert.deepEqual([names().c, lives().length], [had.a, 2], 'nobody moves in while there is one at home');
  send('c');
  advance(LONG);
  send('b', 'c');
  assert.deepEqual(names(), { b: had.b, c: had.a }, 'the same session has the same cat');
  // Started again, and whoever is named first: a session that is there gets its own, not one that is new.
  await opens_('en');
  send('new', 'c', 'b');
  assert.deepEqual([names().c, names().b, lives().length], [had.a, had.b, 3]);
  assert.ok(called('en').includes(all.get('new').self.name), 'whoever moves in now has a name of this language');
  assert.ok(called('ko').includes(all.get('b').self.name), 'and the others keep theirs');
  // Nobody is called what a coat is called, and a name that says a colour is only for cats of that coat. What somebody
  // else has written there stays, whatever it says.
  const [lived, words_] = [run('family').cats, run('WORDS').names];
  const coats_ = ['tabby', 'calico', 'cheese', 'tuxedo', 'black', 'gray', 'white'];
  for (const language of ['en', 'ko', 'ja', 'zh-Hans']) {
    const { menu: labels, strip } = said(language).words;
    run('WORDS').names = strip.names;
    const only = new Map(strip.names.split(', ').map((each) => each.split(':')));
    assert.ok([...only.values()].every((coat) => !coat || coats_.includes(coat)) && ['black', 'white'].every((coat) => [...only.values()].includes(coat)), language);
    for (const coat of coats_) {
      const cats = (run('family').cats = []);
      while (!/ 2$/.test(cats.at(-1)?.name)) cats.push({ coat, name: run('christened')(coat) });
      const given = cats.slice(0, -1).map(({ name }) => name);
      assert.ok(given.length >= 20 && new Set(given).size === given.length && given.every((name) => !name.includes(':')), `${language} ${coat}`);
      assert.deepEqual(given.filter((name) => coats_.some((each) => labels[each] === name)), [], `${language}: the name of a coat`);
      assert.deepEqual([...given].sort(), [...only].filter(([, its]) => !its || its === coat).map(([name]) => name).sort(), `${language} ${coat}`);
    }
  }
  run('family').cats = [{ coat: 'tuxedo', name: '치즈' }, { coat: 'tabby', name: '' }];
  run('christens()');
  assert.deepEqual([...run('family').cats].map(({ name }) => name), ['치즈', '']);
  [run('family').cats, run('WORDS').names] = [lived, words_];
  // Its session's cat is out for another one: then it has somebody else, and keeps that one.
  send('b');
  advance(LONG);
  send('b', 'x', 'y');
  const [other] = ['x', 'y'].filter((id) => names()[id] === had.a);
  assert.ok(other);
  send('b', 'x', 'y', 'c');
  assert.notEqual(names().c, had.a);
  const { c } = names();
  send('b', 'x', 'y');
  advance(LONG);
  send('b', 'x', 'y', 'c');
  assert.equal(names().c, c);

  // Sessions of their own have kittens too, as many as grown ones. Whoever had a cat has the same one again, what another
  // one started is always a kitten, and who comes to its kittens is grown.
  mixed = true;
  const ages = () => Object.fromEntries([...all].map(([id, cat]) => [id, cat.self.kit]));
  const alone_ = new Set();
  for (let round = 0; round < 12; round++) {
    forgets();
    await opens_();
    for (let n = 1; n <= 6; n++) {
      send(...Array.from({ length: n }, (_, i) => `s${i}`));
      const kits = Object.values(ages()).filter(Boolean).length;
      assert.ok(Math.abs(kits * 2 - n) <= 1, `${kits} kittens of ${n}`);
      if (n === 1) alone_.add(ages().s0);
      for (const cat of all.values()) assert.equal(cat.coat.endsWith('kit'), cat.self.kit);
    }
    const before = ages();
    await opens_();
    send('s5', 's4', 's3', 's2', 's1', 's0');
    assert.deepEqual(Object.entries(ages()).sort(), Object.entries(before).sort(), 'as old as it was');
  }
  assert.equal(alone_.size, 2, 'the only one there is may be either');
  forgets();
  await opens_();
  const chips = [['k0', 'work', { kin: 'p', child: true }], ['k1', 'work', { kin: 'p', child: true }]];
  send(...chips);
  send(...chips, ['p', 'work', { kin: 'p' }]);
  assert.deepEqual(ages(), { k0: true, k1: true, p: false });
  mixed = false;

  // Seven grown ones and seven kittens move in by themselves. After that whoever comes is a guest, and the same one again.
  forgets();
  await opens_();
  const many = (n, more) => Array.from({ length: n }, (_, i) => [`${more ? 'k' : 'g'}${i}`, 'work', more]);
  send(...many(9));
  assert.deepEqual([lives().length, new Set(lives().map(({ coat }) => coat)).size, [...all.values()].filter((cat) => !cat.self.id).length], [7, 4, 2]);
  const guest = all.get('g8');
  assert.deepEqual([guest.self.name, news().cats.length], ['', 7]);
  guest.treat('pet', now);
  advance(30_000);
  assert.equal(guest.self.fond, 1);
  const { coat: worn, nature: like } = guest.self;
  send(...many(9), ...many(9, { child: true, kin: 'g0' }));
  assert.deepEqual([lives().length, lives().filter(({ kit }) => kit).length], [14, 7]);
  await opens_();
  send(...many(9));
  assert.deepEqual([all.get('g8').self.id, all.get('g8').self.coat, all.get('g8').self.nature, all.get('g8').self.fond], [undefined, worn, like, 1]);
  // The cats of the house are some of them too.
  forgets();
  await opens_();
  send(['house:1', 'rest'], ['house:2', 'rest']);
  assert.equal(lives().length, 2);
  assert.deepEqual(news().cats.map(({ at }) => at), ['out', 'out']);

  // From before anybody lived here: how fond a coat was is what the first of that coat is now, and who is on the strip looks as
  // it did and sits where it was.
  forgets();
  Object.assign(kept, {
    coats: JSON.stringify({ a: 'cheese', b: 'cheese', c: 'tabby', d: 'calico', 'house:1': 'tuxedo' }), ages: JSON.stringify({ c: true }), fond: JSON.stringify({ cheese: 30, calico: 4, white: 0 }),
    seats: JSON.stringify({ a: [700, Date.now()] }),
  });
  await opens_();
  assert.deepEqual(lives().map(({ coat, fond, kit }) => [coat, fond, kit]), [['calico', 4, false], ['cheese', 30, false]]);
  assert.ok(news().cats.every(({ name }) => name));
  send(['a', 'rest'], 'b', 'c', 'd');
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => all.get(id).coat), ['cheese', 'cheese', 'tabbykit', 'calico']);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => all.get(id).self.fond), [30, 0, 0, 4]);
  assert.equal(all.get('a').home, 2300);
  assert.deepEqual([lives().length, new Set(Object.values(names())).size], [4, 4]);
  const before = names();
  await opens_();
  send('d', 'c', 'b', 'a');
  assert.deepEqual(names(), { d: before.d, c: before.c, b: before.b, a: before.a });
  // All of a coat were kittens: then its hearts are those of a kitten.
  forgets();
  Object.assign(kept, { coats: JSON.stringify({ a: 'tabby' }), ages: JSON.stringify({ a: true }), fond: JSON.stringify({ tabby: 42 }) });
  await opens_();
  send('a');
  assert.deepEqual([all.get('a').coat, all.get('a').self.fond, lives().length], ['tabbykit', 42, 1]);
  // What cannot be read is begun again, and what is wrong in it is left out.
  for (const broken of ['{', '[]', '7', '{"cats":7}', '{"cats":[null,7,{"id":"c1"},{"id":"c2","coat":"plaid"}],"who":{"a":"c1","b":null,"c":{"coat":"plaid"}}}', '{"cats":[],"who":[1,2]}']) {
    forgets();
    kept.family = broken;
    await opens_();
    send('a');
    assert.ok(lives().length === 1 && all.get('a').self.id && household().a.id, broken);
  }
  forgets();
  kept.family = JSON.stringify({ cats: [{ id: 'c3', coat: 'cheese', fond: -2, nature: 'grumpy', name: `  much${' '.repeat(5)}too long a name for a cat ` }, { id: 'c3', coat: 'tabby' }], who: { a: 'c3', b: 'c9' } });
  await opens_();
  send('a', 'b');
  assert.deepEqual([all.get('a').coat, all.get('a').self.fond, all.get('a').nature, all.get('a').self.name, names().b], ['cheese', 0, 'rascal', 'much too long a', 'c4']);

  // Changed in the window: the cat on the strip changes at once, and so does one that is not there. What makes no sense changes
  // nothing, and the window hears again how it is.
  const [one, two] = lives();
  const cat = all.get('a');
  amend(one.id, 'name', '  Bean  Bag ');
  assert.deepEqual([one.name, news().cats[0].name, household().a.name], ['Bean Bag', 'Bean Bag', 'Bean Bag']);
  amend(one.id, 'coat', 'calico');
  assert.deepEqual([cat.coat, one.coat, news().cats[0].coat], ['calico', 'calico', 'calico']);
  amend(one.id, 'nature', 'lounger');
  assert.deepEqual([cat.nature, news().cats[0].nature], ['lounger', 'lounger']);
  amend(one.id, 'age', 'kitten');
  assert.deepEqual([cat.coat, one.kit, news().cats[0].kit], ['calicokit', true, true]);
  amend(one.id, 'age', 'grown');
  assert.equal(cat.coat, 'calico');
  let heard_ = told.length;
  for (const [id, what, to] of [[one.id, 'coat', 'plaid'], [one.id, 'nature', 'toString'], [one.id, 'coat', 'constructor'], ['c77', 'name', 'x'], [one.id, 'fly', '']]) amend(id, what, to);
  assert.deepEqual([one.coat, one.nature, one.name, told.length - heard_], ['calico', 'lounger', 'Bean Bag', 5]);
  // It is changed in its menu: the window hears of that too.
  run('tempers')(cat, 'rascal', now);
  run('swap')(cat, 'tuxedo', now);
  assert.deepEqual([news().cats[0].nature, news().cats[0].coat], ['rascal', 'tuxedo']);
  send('b');
  advance(LONG);
  amend(one.id, 'coat', 'tabby');
  amend(one.id, 'age', 'kitten');
  assert.deepEqual([all.size, one.coat, one.kit], [1, 'tabby', true], 'one that is not on the strip');
  amend(one.id, 'age', 'grown');

  // Its name is in its tag while the pointer is on it, and in its menu, with the way to its profile. A guest has neither.
  send(['a', 'rest'], ['b', 'rest']);
  advance(LONG);
  const shown = all.get('a');
  const over_ = (x) => { heard.point({ payload: x && { x, y: floor - 30 } }); advance(300); };
  const there = () => all.get('a').where(now);
  assert.equal(shown.who.textContent, 'title of a');
  over_(there());
  assert.equal(shown.who.textContent, 'Bean Bag · title of a');
  over_(null);
  assert.equal(shown.who.textContent, 'title of a');
  run('ask')(there(), floor - 30, now);
  const group = [...run('menu').el.children].at(-1);
  assert.deepEqual([group.className, [...group.children].map((el) => el.children[0]?.textContent || el.textContent)], ['group names', ['Bean Bag', said('ko').words.menu.profile]]);
  // What comes of its nature is said in a line, and of another one while the pointer is on that.
  const line_ = () => [...run('menu').el.children].find((el) => el.className === 'does').textContent;
  const { words: { menu: tells_ } } = said('ko');
  assert.equal(line_(), tells_[`${shown.nature}-does`]);
  run('menu').on = run('menu').rows.findIndex(({ kind }) => kind === 'neatnik');
  run('tells')();
  assert.equal(line_(), tells_['neatnik-does']);
  run('menu').on = -1;
  run('tells')();
  assert.equal(line_(), tells_[`${shown.nature}-does`]);
  Object.assign(run('menu'), { mute: [200, 224], w: 400, h: 400 });
  assert.equal(run('row')(run('menu').left + 40, run('menu').top + 210), -1, 'a press on the line chooses nothing');
  run('menu').mute = null;
  run('choose')('profile', now);
  assert.deepEqual([asked, run('menu')], [[one.id], null]);
  shown.self = { ...shown.self, id: undefined };
  run('ask')(there(), floor - 30, now);
  assert.ok(run('menu').rows.every(({ kind }) => kind !== 'profile'));
  run('shut')('test');
  shown.self = one;

  // One leaves while it is at work: somebody who is free takes that on, or else a guest, and nobody moves in for it. Its
  // session keeps whoever that is.
  send('a', 'b');
  const seat_ = all.get('a').home;
  amend(one.id, 'leave');
  assert.ok(!lives().includes(one) && lives().length === 1 && all.get('a').self.id === undefined && all.get('a').state === 'work');
  assert.deepEqual([all.get('a').home, news().cats.map(({ id }) => id)], [seat_, [two.id]]);
  amend('', 'add');
  assert.equal(lives().length, 2);
  const { id: third } = lives()[1];
  assert.ok(lives()[1].name && news().cats[1].at === '');
  amend(two.id, 'leave');
  assert.equal(names().b, third);
  await opens_();
  send('a', 'b');
  assert.deepEqual(names(), { a: undefined, b: third });
  amend(third, 'leave');
  send();
  advance(LONG);
  send('z');
  assert.ok(lives().length === 1 && names().z !== third, 'with nobody left the next one moves in');
  // One in the hand, or in the air, changes when it is down.
  advance(LONG);
  const held = all.get('z');
  held.pick(now, held.where(now), 30);
  run('carried = cat_', { cat_: held });
  const { coat: was } = held;
  const to = was === 'calico' ? 'tabby' : 'calico';
  amend(held.self.id, 'coat', to);
  assert.equal(held.coat, was);
  stage.heard.pointerup({});
  advance(10_000);
  assert.equal(held.coat, to);
  // Sent away while its session was away: when that comes back somebody else has it, and is in the list.
  send();
  advance(LONG);
  const [gone_] = lives();
  amend(gone_.id, 'leave');
  assert.equal(household().z, undefined);
  send('z');
  assert.ok(names().z && names().z !== gone_.id && news().cats.some(({ id }) => id === names().z));
  // It is a cat of the house by now, and its session comes back: that has the same cat still.
  const mine = names().z;
  send();
  advance(LONG);
  send(['house:1', 'rest']);
  assert.equal(names()['house:1'], mine);
  advance(LONG);
  send('z');
  assert.equal(names().z, mine);
  // As one of the house it is on its way out just then, so there are two of it. What is changed in the window is changed on the
  // one that stays, and on the other if that comes back.
  const twice = () => ['z', 'house:1'].map((id) => run('grown')(all.get(id).coat));
  assert.deepEqual([names()['house:1'], all.get('house:1').state], [mine, 'gone']);
  const [had_] = twice();
  const other_ = had_ === 'calico' ? 'tabby' : 'calico';
  amend(mine, 'coat', other_);
  assert.deepEqual([...twice(), news().cats.find(({ id }) => id === mine).coat], [other_, had_, other_]);
  send('z', ['house:1', 'rest']);
  assert.deepEqual(twice(), [other_, other_]);
  send('z');
  // Changed on its way out, and back before it had left: it looks as the window says.
  advance(LONG);
  send();
  assert.equal(all.get('z').state, 'gone');
  heard.amend({ payload: { id: mine, what: 'age', to: 'kitten' } });
  send('z');
  advance(5_000);
  assert.ok(all.get('z').coat.endsWith('kit') && news().cats.find(({ id }) => id === mine).kit);
  // The kitten of an agent grew up while that was away. The next agent by this name has a small one again.
  const boss = ['z', 'work', { kin: 'z' }];
  const helper = { kin: 'z', child: true, aide: true };
  amend(mine, 'age', 'grown');
  send(boss, ['z:1', 'work', helper]);
  const small_ = names()['z:1'];
  assert.ok(lives().find(({ id }) => id === small_).kit);
  send(boss);
  advance(LONG);
  amend(small_, 'age', 'grown');
  send(boss, ['z:1', 'work', helper]);
  assert.ok(names()['z:1'] !== small_ && all.get('z:1').coat.endsWith('kit'));
  // There is a place for one only later, with no news of any session: it is written down and the window hears of it.
  const lodges_ = run('lodges');
  run('lodges = (s) => s.id !== "z:2" && lodges_(s)', { lodges_ });
  send(boss, ['z:1', 'work', helper], ['z:2', 'work', helper]);
  assert.ok(!all.has('z:2'));
  run('lodges = () => true');
  advance(10_000);
  assert.ok(household()['z:2'] && news().cats.some(({ id }) => id === names()['z:2']));
  // And when there is no room for it any more the window hears that it has gone.
  const lodger = names()['z:2'];
  const at_ = () => news().cats.find(({ id }) => id === lodger).at;
  assert.equal(at_(), 'work');
  run('lodges = (s) => s.id !== "z:2"');
  advance(4_000);
  assert.deepEqual([all.get('z:2')?.state ?? 'gone', at_()], ['gone', '']);
  run('lodges = () => true');
  advance(10_000);
  assert.equal(at_(), 'work');
  run('lodges = (s) => s.id !== "z:2"');
  run('seatAll')();
  assert.equal(at_(), '', 'at once when everybody is seated anew');
  run('lodges = lodges_');
  // Sent away on its way out, and its session is back before it had left: somebody else has that now, and is written down for it.
  send('z');
  advance(LONG);
  send();
  assert.equal(all.get('z').state, 'gone');
  const off_ = names().z;
  heard.amend({ payload: { id: off_, what: 'leave', to: '' } });
  send('z');
  advance(5_000);
  assert.ok(off_ && all.get('z').state === 'work' && names().z !== off_ && all.get('z').coat.startsWith(all.get('z').self.coat));
  assert.ok(names().z ? lives().some(({ id }) => id === names().z) && household().z.id === names().z : household().z.coat === all.get('z').self.coat);

  // As many as can live here, and no more.
  for (let i = 0; i < 30; i++) amend('', 'add');
  assert.deepEqual([lives().length, news().full, new Set(lives().map(({ name }) => name)).size, new Set(lives().map(({ id }) => id)).size], [20, true, 20, 20]);
  // Nowhere to keep anything: they live here until the app closes.
  timers.clear();
  forgets();
}

{ // The dyed coats: cats like the others, in pictures that are made here and let go of again. Where nothing can be dyed there are none.
  const SCRIPTS_ = ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js'];
  const forgets = () => { for (const each of ['seats', 'coats', 'ages', 'fond', 'family']) delete kept[each]; };
  const FURNISHED = { wheel: { up: true }, tower: { up: true }, bowl: { up: true, asked: true } };
  const live = new Set(); // the pictures that were made and are still held
  const dyer = { takes: 60, fails: false, made: 0 }; // ms
  const opened = async (can = true, wide = 3000) => {
    timers.clear();
    live.clear();
    for (const each of Object.keys(heard)) delete heard[each];
    [stage.children, tagWide, system.matches] = [[], 120, false];
    const own = { ...window, innerWidth: wide };
    const world = vm.createContext({ ...page(own), URL: { revokeObjectURL: (at) => assert.ok(live.delete(at) || !/^blob:/.test(at || ''), `${at} is let go of once`) }, ...(can && { OffscreenCanvas: function () {} }) });
    world.chance = vm.runInContext('Math.random', context);
    vm.runInContext('Math.random = chance', world);
    world.soon = (coat, name) => ({ then: (ok, no) => void clock.setTimeout(() => {
      if (dyer.fails) return no(new Error('cannot'));
      const at = `blob:${coat}/${name}/${++dyer.made}`;
      live.add(at);
      ok(at);
    }, dyer.takes) });
    for (const name of SCRIPTS_) {
      loads(name, world);
      if (name === 'dye.js') vm.runInContext('dyed = soon', world);
    }
    for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
    return { own, run: (code, more) => vm.runInContext(code, Object.assign(world, more)), all: vm.runInContext('cats', world) };
  };
  forgets();
  kept.things = JSON.stringify(FURNISHED);
  let { own, run, all } = await opened();
  const NEW = ['black', 'gray', 'white'];
  assert.deepEqual([...run('DYED')], NEW);

  // Every film of the tuxedo is there for each, and everything that goes by a coat or by the name of a film has a line for it.
  const its = run('its');
  for (const [name, m] of Object.entries(own.MOVES).filter(([name]) => name.startsWith('tuxedo'))) {
    for (const coat of NEW) {
      const dyed = own.MOVES[its(coat, name)];
      assert.deepEqual([dyed.order, dyed.phases, dyed.w, [...dyed.dye]], [m.order, m.phases, m.w, [coat, name]], name);
      for (const next of ['then', 'after']) assert.equal(dyed[next], m[next] && its(coat, m[next]));
    }
  }
  const strips = Object.keys(own.MOVES).filter((name) => /^tuxedo(kit)?-/.test(name) && fs.existsSync(new URL(`sprites/${name}.webp`, here)));
  const bare_ = strips.filter((name) => !fs.existsSync(new URL(`keeps/${name}.webp`, here)));
  assert.ok(strips.length > 80 && !bare_.length, `without it a dyed cat would be a tuxedo there, tools/keeps.py makes it: ${bare_}`);
  const own_ = new Set(['DYES', 'MOVES']);
  let tables = 0;
  for (const name of SCRIPTS_.slice(1).flatMap((name) => [...read(name).matchAll(/^const (\w+) = /gm)].map(([, each]) => each))) {
    const table = run(name);
    if (own_.has(name) || !table || typeof table !== 'object') continue;
    const keys = table[Symbol.iterator] ? [...table].map((each) => (Array.isArray(each) ? each[0] : each)) : Object.keys(table);
    const known = keys.filter((key) => typeof key === 'string' && /^tuxedo/.test(key));
    if (known.length) tables++;
    for (const coat of NEW) for (const key of known) assert.ok(keys.includes(its(coat, key)), `${name} has nothing for ${its(coat, key)}`);
  }
  assert.ok(tables >= 18, `${tables} tables looked at`);
  for (const coat of NEW) assert.ok(!JSON.stringify([run('BESIDE')[coat], run('LITTER')[coat], run('UNTIL')[coat]]).includes('tuxedo'), 'and it is its own film that is named there');

  /* What everybody is shown in is a picture that is there. Only for as long as one is being dyed it may be missing. */
  const seen_ = new Set();
  let [blank, looks] = [0, 0];
  const shows = (el, move, who) => {
    const at = el.film ? el.film.src : /url\((.+)\)/.exec(el.style.backgroundImage)?.[1];
    if (!own.MOVES[move].dye) return assert.equal(at, `sprites/${move}.webp`, who);
    const [coat, name] = own.MOVES[move].dye;
    looks++;
    if (!at) return void (assert.ok(run('bare').get(el) === move && !run('seen').has(move), `${who}: ${move} is on its way`), blank++);
    assert.ok(live.has(at) && at.startsWith(`blob:${coat}/${name}/`), `${who} is shown ${move} in ${at}`);
  };
  const steady = () => {
    for (const cat of all.values()) {
      if (!cat.move) continue;
      seen_.add(cat.move);
      shows(cat.pic, cat.move, cat.id);
      for (const { pic } of cat.hung?.bands || []) shows(pic, cat.hung.hangs, `${cat.id}, hanging`);
      if (cat.prop?.shows) shows(cat.prop.children[0] || cat.prop, cat.prop.shows, `what ${cat.id} sat at`);
      if (!cat.arc && !cat.held && !cat.hung && cat.state !== 'gone') assert.ok(!cat.up || cat.on || cat.busy || cat.sport || cat.place || cat.queued, `${cat.id} is not in the air`); // one that is queued waits up there for the picture of its jump
    }
    const held = [...run('warmed')].filter(([name]) => own.MOVES[name]?.dye && run('seen').has(name)).length;
    assert.equal(live.size, held, 'as many pictures are held as are known');
  };
  const send = (...list) => heard.cats({ payload: list.map(([id, state, more], i) => ({ ...session(state, i), id, title: id.startsWith('house') ? '' : id, ...more })) });
  const coatOf = () => Object.fromEntries([...all].map(([id, cat]) => [id, cat.coat]));

  // Without any session before them the first four are those they always were. The dyed ones come after them.
  send(['a', 'work'], ['b', 'work'], ['c', 'work'], ['d', 'work'], ['e', 'work'], ['f', 'rest']);
  assert.deepEqual(Object.values(coatOf()), ['tabby', 'tuxedo', 'cheese', 'calico', 'black', 'gray']);
  send(['a', 'work'], ['b', 'work'], ['c', 'work'], ['d', 'work'], ['e', 'work'], ['g', 'rest']);
  advance(30_000, steady);
  assert.equal(all.get('g').coat, 'white');

  // Those who were here before the update stay who they were, at home and at work, and whoever is new is one of the new.
  forgets();
  const before = { 'house:1': 'calico', 'house:2': 'cheese', a: 'tuxedo', b: 'tabby', c: 'tuxedo', d: 'cheese' };
  delete kept.family;
  Object.assign(kept, { coats: JSON.stringify(before), ages: JSON.stringify({ b: true }) });
  ({ own, run, all } = await opened());
  send(['house:1', 'rest'], ['house:2', 'rest']);
  advance(20_000, steady);
  assert.deepEqual(coatOf(), { 'house:1': 'calico', 'house:2': 'cheese' });
  send(['d', 'work'], ['c', 'wait'], ['b', 'rest'], ['a', 'work'], ['n', 'work']);
  advance(60_000, steady);
  assert.deepEqual(coatOf(), { d: 'cheese', c: 'tuxedo', b: 'tabbykit', a: 'tuxedo', n: 'black' });
  assert.deepEqual(each_('coat'), { ...before, n: 'black' });

  // In a menu there are seven faces, four in a row. With one of them the cat becomes that one, at the age it is, and stays it.
  const menuOf = (cat) => {
    for (let t = 0; t < 60_000; t += 500) {
      const x = cat.where(now);
      const y = floor - 8 - cat.up - 24;
      if (!cat.arc && !cat.sport && !cat.busy && run('under')(x, y, now) === cat) {
        run('ask')(x, y, now);
        return run('menu').rows;
      }
      advance(500, steady);
    }
    assert.fail(`${cat.id} cannot be seen`);
  };
  for (const id of ['d', 'b']) {
    for (const coat of [...NEW, 'tabby', 'white']) {
      const cat = all.get(id);
      const kit = cat.coat.endsWith('kit');
      const list = [...menuOf(cat)];
      assert.deepEqual(list.map(({ kind }) => kind).slice(-14, -6), ['tabby', 'calico', 'cheese', 'tuxedo', ...NEW, 'age']);
      const { el } = list.find(({ kind }) => kind === coat);
      assert.deepEqual([el.children[0].className, el.ariaLabel], [`icon ${coat}${kit ? ' baby' : ''}`, said('ko').words.menu[coat]]);
      run('choose')(coat, now);
      assert.equal(cat.coat, `${coat}${kit ? 'kit' : ''}`);
      assert.equal(household()[id].coat, coat);
      advance(10_000, steady);
      assert.ok(cat.move.startsWith(`${cat.coat}-`), `${cat.coat} is shown in ${cat.move}`);
    }
  }

  // Each of them at everything there is, grown up and as a kitten.
  forgets();
  kept.things = JSON.stringify(FURNISHED);
  delete kept.family;
  Object.assign(kept, { coats: JSON.stringify({ a: 'black', b: 'gray', c: 'white', d: 'black', e: 'gray', f: 'white' }), ages: JSON.stringify({ d: true, e: true, f: true }) });
  ({ own, run, all } = await opened());
  const crew = { a: 'rest', b: 'work', c: 'wait', d: 'work', e: 'wait', f: 'rest' };
  const tell = () => send(...Object.entries(crew).map(([id, state]) => [id, state]));
  tell();
  advance(30_000, steady);
  assert.deepEqual(Object.values(coatOf()), ['black', 'gray', 'white', 'blackkit', 'graykit', 'whitekit']);
  const settled = (cat, ms = 60_000) => { for (let t = 0; t < ms && (cat.busy || cat.arc || cat.sport || cat.held || cat.hung); t += 250) advance(250, steady); };
  const swings = (n) => { for (let i = 0; i < n; i++) { heard.point({ payload: { x: 1500 + 1200 * Math.sin(i / 5), y: floor - 40 - 60 * Math.abs(Math.sin(i / 3)) } }); advance(250, steady); } };
  for (const [id, cat] of all) {
    for (const each of Object.keys(crew)) crew[each] = 'work'; // whoever works leaves the furniture to the others
    for (const state of ['work', 'wait', 'rest']) { crew[id] = state; tell(); advance(40_000, steady); }
    for (const kind of ['wheel', 'tower', 'bowl', 'basin']) {
      if (kind === (cat.coat.endsWith('kit') ? 'bowl' : 'basin')) continue; // that is for the others
      const free_ = () => run('things').get(kind).places.find((each) => (!each.cat || each.cat === cat) && each.sort !== 'house');
      for (let t = 0; t < 300_000 && !free_(); t += 1000) advance(1000, steady); // somebody is there
      settled(cat);
      const place = free_();
      assert.ok(place, `${cat.coat} finds room at the ${kind}`);
      if (cat.on === place) continue;
      run('settles(cat_, place_, now_); again(cat_, now_)', { cat_: cat, place_: place, now_: now });
      for (let t = 0; t < 60_000 && cat.on?.thing.kind !== kind; t += 250) advance(250, steady); // it may have got into the bowl by itself, and has to pour itself out first
      assert.equal(cat.on?.thing.kind, kind, `${cat.coat} gets to the ${kind}`);
      advance(15_000, steady);
      [cat.perched, cat.whirls, cat.ashore] = [null, 0, true]; // and leaves it to the next one
      run('vacate(cat_); again(cat_, now_)', { cat_: cat, now_: now });
      advance(10_000, steady);
    }
    settled(cat);
    run('fuss')(cat, now);
    advance(4_000, steady);
    settled(cat);
    for (const toy of ['rod', 'laser', 'ball', 'spray']) {
      run('bait')(cat, now, toy);
      swings(24);
      if (run('rod')) run("quit('escape', now_)", { now_: now });
      heard.point({ payload: null });
      settled(cat);
    }
    run('strew')(cat, now);
    advance(40_000, steady);
    settled(cat, 90_000);
  }
  for (const coat of NEW) {
    for (const [who, what] of [[coat, ['watch', 'pet', 'bowl', 'pour', 'roll', 'trot']], [`${coat}kit`, ['watch-2', 'pet', 'roll', 'walk', 'pour']]]) {
      const did = [...seen_].filter((name) => name.startsWith(`${who}-`)).map((name) => name.slice(who.length + 1));
      for (const each of what) assert.ok(did.some((name) => name.startsWith(each)), `${who} is never shown in ${each}: ${did}`);
    }
  }

  // The mark in a menu goes with the hand where the web view hears of that, and does not wait for the other side to say it.
  {
    const cat = all.get('a');
    settled(cat);
    const rows_ = menuOf(cat);
    const { left, top } = run('menu');
    for (const kind of ['laser', 'gray', 'pet']) {
      const [x, y, w, h] = rows_.find((one) => one.kind === kind).box;
      stage.heard.pointermove({ clientX: left + x + w / 2, clientY: top + y + h / 2, buttons: 0 });
      assert.equal(run('menu').rows[run('menu').on].kind, kind);
    }
    assert.ok(run('warmed').has(run('take')(`${cat.coat}-pet`) || run('finest')(`${cat.coat}-pet`)), 'to pet it is one click from here');
    run('shut')('press');
  }

  // Another coat whose picture is not here yet: the old one fades from the click on, and the cat comes back with the new one.
  {
    const cat = all.get('b');
    let waited = 0;
    for (const coat of ['white', 'gray', 'black', 'gray', 'white', 'gray']) {
      advance(8_000, steady);
      settled(cat);
      for (const name of [...run('seen')]) if (name.startsWith(`${coat}-`) && !run('kept')().has(name)) run('discard')(name);
      const was = cat.move;
      dyer.takes = 700;
      run('swap')(cat, coat, now);
      run('poke')();
      const waits = Boolean(cat.queued);
      assert.deepEqual([cat.move === was, cat.body.classList.contains('out')], [waits, waits], `${coat}: the click is answered at once`);
      for (let t = 0; t < 3_000 && cat.move === was; t += 20) advance(20);
      assert.ok(cat.move.startsWith(`${coat}-`) && !cat.body.classList.contains('out'), `${coat}: it is back`);
      dyer.takes = 60;
      waited += waits;
    }
    assert.ok(waited > 1, `${waited} times it had to wait`);

    // And the coat it had is given back to it before the other one is here: it is to be seen, also where it goes on in the same
    // picture. With less movement so does one on the tower, which it gets back onto without a leap.
    for (const less of [false, true]) {
      heard.calm({ payload: less });
      let [same, high] = [0, 0];
      for (let i = 0; i < 3; i++) {
        for (const each of all.values()) {
          advance(3_000, steady);
          settled(each);
          const [coat, was, up] = [run('grown')(each.coat), each.move, each.up];
          const other = coat === 'white' ? 'black' : 'white';
          for (const name of [...run('seen')]) if ((name.startsWith(other) || (less && name.includes('-leap'))) && !run('kept')().has(name)) run('discard')(name);
          dyer.takes = 700;
          run('swap')(each, other, now);
          const waits = Boolean(each.queued);
          advance(100);
          run('swap')(each, coat, now);
          run('poke')();
          for (let t = 0; t < 3_000 && (each.queued || !each.step); t += 20) advance(20);
          same += waits && each.move === was;
          high += waits && each.move === was && up > 0;
          assert.ok(run('grown')(each.coat) === coat && each.move.startsWith(each.coat) && !each.body.classList.contains('out'), `${each.coat}, and ${other} for a moment${less ? ', with less movement' : ''}: it is to be seen`);
          dyer.takes = 60;
        }
      }
      assert.ok(same > 1 && (!less || high), `${same} times it went on in the same picture, ${high} of them up there`);
    }
    heard.calm({ payload: false });
  }

  // To open a menu is no reason to read what the games are drawn in. That is read when the pointer comes to a toy, only for the cat
  // that is asked, and for each of the others when it joins in.
  for (const id of ['c', 'f']) {
    const cat = all.get(id);
    advance(20_000, steady);
    settled(cat);
    const rows_ = menuOf(cat);
    for (const each of all.values()) for (const name of run('kit')(each.coat)) if (run('seen').has(name) && !run('kept')().has(name)) run('discard')(name);
    const before = new Set(run('warmed').keys());
    const fresh = () => [...run('warmed').keys()].filter((name) => !before.has(name));
    const over = (kind) => {
      const { left, top } = run('menu');
      const [x, y, w, h] = rows_.find((one) => one.kind === kind).box;
      run('browse')({ x: left + x + w / 2, y: top + y + h / 2 }, now);
    };
    over('pet');
    assert.deepEqual(fresh(), [], 'nothing on the way there');
    over('laser');
    const own_ = run('kit')(cat.coat);
    assert.ok(fresh().length > 3 && fresh().every((name) => own_.includes(name)) && own_.every((name) => run('warmed').has(name)), `${cat.coat} alone: ${fresh()}`);
    run('choose')('laser', now);
    advance(3_000, steady);
    for (const each of run('pack')) for (const name of run('kit')(each.coat)) assert.ok(run('warmed').has(name), `${each.coat} joined in, and ${name} is read`);
    run("quit('escape', now_)", { now_: now });
    settled(cat);
  }

  // A ball may be out for long while the others go on with what they do. There is more room then, but not for everything: what it
  // takes to play stays, and of the rest the oldest goes.
  {
    const cat = all.get('c');
    advance(20_000, steady);
    settled(cat);
    run('bait')(cat, now, 'ball');
    advance(1_000, steady);
    const [warmed, seen, MOVES_] = ['warmed', 'seen', 'MOVES'].map((name) => run(name));
    for (const name of Object.keys(MOVES_).filter((each) => /^(tabby|calico|cheese|tuxedo)-(work|loaf|sleep|groom)/.test(each))) {
      run('warm')(name);
      now += 1;
    }
    advance(500, steady);
    run('room')(0);
    const plays = new Set([run('rod').cat, ...run('pack')].flatMap(({ coat }) => run('kit')(coat)));
    const sum = run('total')(warmed.keys());
    const spare = [...warmed.keys()].filter((name) => seen.has(name) && !run('kept')().has(name) && !plays.has(name));
    assert.ok(sum > run('CAP') && (sum <= run('LOOSE') || !spare.length), `${sum} MB with a ball out, ${spare.length} of them for nobody`);
    assert.ok([...plays].every((name) => warmed.has(name)), 'all it takes to play is here');
    run("quit('escape', now_)", { now_: now });
    settled(cat);
  }

  // Taken up before its picture is here, it hangs there as soon as it is.
  for (const id of ['a', 'd']) {
    const cat = all.get(id);
    advance(20_000, steady);
    settled(cat);
    for (const name of run('grips')(cat.coat)) if (run('warmed').has(name)) run('discard')(name);
    dyer.takes = 400;
    const [px, up] = [cat.where(now), cat.up + 30];
    cat.pick(now, px, up);
    run('carried = cat_', { cat_: cat });
    advance(100, steady);
    assert.ok(cat.hung.bands.length && cat.hung.bands.every(({ pic }) => run('bare').has(pic)));
    advance(1_000, steady);
    assert.ok(cat.hung.bands.every(({ pic }) => /url\(blob:/.test(pic.style.backgroundImage)));
    stage.heard.pointerup({});
    heard.point({ payload: null });
    dyer.takes = 60;
    advance(10_000, steady);
  }

  // A toy is taken out before anything it takes is dyed. Whoever goes after it stays in the picture it has until the next is here.
  settled(all.get('a'));
  advance(20_000, steady);
  for (const [id, cat] of all) for (const name of run('kit')(cat.coat)) if (name !== cat.move && run('seen').has(name) && !run('kept')().has(name)) run('discard')(name);
  dyer.takes = 700;
  run('bait')(all.get('a'), now, 'laser');
  const dressed = new Set();
  const joined = new Set([all.get('a')]);
  let waits = 0;
  for (let i = 0; i < 160; i++) {
    heard.point({ payload: { x: 1500 + 1200 * Math.sin(i / 20), y: floor - 40 } });
    advance(50, steady);
    for (const cat of all.values()) {
      if (!cat.sport) continue;
      if (!joined.has(cat)) assert.ok([run('best')(`${cat.coat}-leap`), run('acts')(cat.coat, 'look').move].some((name) => run('ready')(name)), `${cat.coat} leaves what it does for the game, and there is no picture of it yet`);
      joined.add(cat);
      if (cat.pic.film?.src) dressed.add(cat);
      assert.ok(cat.pic.film?.src || !dressed.has(cat), `${cat.coat} is gone from its game, ${cat.move} is not there`);
      if (run('warmed').size > run('seen').size) waits++;
    }
  }
  assert.ok(dressed.size > 1 && waits > 10, `${dressed.size} played, ${waits} looks at one that waited`);
  run("quit('escape', now_)", { now_: now });
  heard.point({ payload: null });
  dyer.takes = 60;
  for (const cat of all.values()) settled(cat);

  // Nobody needs it any more by the time it is dyed: it is let go of, and dyed again when somebody does.
  const spare = 'white-daze-flow';
  if (run('warmed').has(spare)) run('discard')(spare);
  run('warm')(spare);
  run('discard')(spare);
  run('warm')(spare);
  for (let t = 0; t < 200 && !run('seen').has(spare); t += 10) advance(10, steady); // no longer: there may be no room for it
  assert.ok(run('seen').has(spare) && [...live].filter((at) => at.includes('white/tuxedo-daze-flow/')).length === 1);

  // All of it at any moment, for a while.
  const chance = run('Math.random');
  const pick_ = (list) => list[Math.floor(chance() * list.length)];
  for (let i = 0; i < 90; i++) {
    crew[pick_(Object.keys(crew))] = pick_(['work', 'wait', 'rest']);
    tell();
    advance(300 + chance() * 9_000, steady);
    const cat = pick_([...all.values()]);
    if (cat.arc || cat.held || cat.hung || cat.sport || cat.busy || cat.state === 'gone') continue;
    const kind = pick_(['pet', 'rod', 'ball', 'nip', 'age', 'tabby', ...NEW]);
    if (kind === 'pet') run('fuss')(cat, now);
    else if (kind === 'nip') run('strew')(cat, now);
    else if (kind === 'age') run('swap')(cat, run('grown')(cat.coat), now, !run('young')(cat.coat));
    else if (kind === 'rod' || kind === 'ball') {
      run('bait')(cat, now, kind);
      swings(12);
      if (run('rod')) run("quit('escape', now_)", { now_: now });
      heard.point({ payload: null });
    } else run('swap')(cat, kind, now);
    run('poke')();
  }
  advance(60_000, steady);
  assert.ok(blank < looks / 100, `in ${blank} of ${looks} looks a picture was on its way`);
  assert.ok(run('bare').size < 40);
  console.log(`in the dyed coats: ${[...seen_].filter((name) => own.MOVES[name]?.dye).length} films shown, ${dyer.made} times one was dyed, ${live.size} are held`);
  heard.cats({ payload: [] });
  advance(60_000);
  assert.equal(all.size, 0, 'everybody has left');

  // With less movement one gets onto the tower without a leap. On some screens the seat of one that has just come is at the foot
  // of it: then it is up there before there is any picture of it.
  dyer.takes = 700;
  let without = 0;
  for (const wide of [1430, 1440, 1450]) {
    forgets();
    delete kept.family;
    kept.coats = JSON.stringify({ a: 'black' });
    ({ own, run, all } = await opened(true, wide));
    heard.calm({ payload: true });
    heard.spread({ payload: 'wide' });
    send(['b', 'work']);
    advance(5_000, steady);
    send(['b', 'work'], ['a', 'work']);
    const cat = all.get('a');
    for (let t = 0; t < 4_000; t += 50) {
      advance(50, steady);
      if (cat.on && !cat.move) without++;
    }
    assert.ok(cat.on && cat.move && cat.lifted != null && !cat.body.classList.contains('out'), `on ${wide} points: ${cat.coat} in ${cat.move}, on ${cat.on?.thing.kind}, up ${cat.up}`);
  }
  assert.ok(without, 'none was up there before there was a picture of it');
  dyer.takes = 60;

  // It cannot be dyed after all: then it is shown as the tuxedo it is made of, and nothing stops.
  forgets();
  delete kept.family;
  kept.coats = JSON.stringify({ a: 'black' });
  dyer.fails = true;
  ({ own, run, all } = await opened());
  send(['a', 'work']);
  advance(30_000);
  const [{ pic, move }] = all.values();
  assert.equal(pic.film.src, `sprites/${move.replace('black', 'tuxedo')}.webp`);
  assert.equal(live.size, 0);
  dyer.fails = false;

  // Or it is dyed, and cannot be read: the same, and it is let go of.
  delete kept.family;
  kept.coats = JSON.stringify({ a: 'black' });
  spoilt = /^blob:/;
  ({ own, run, all } = await opened());
  send(['a', 'work']);
  advance(30_000);
  const [other] = all.values();
  assert.equal(other.pic.film.src, `sprites/${other.move.replace('black', 'tuxedo')}.webp`);
  assert.equal(live.size, 0);
  spoilt = null;

  // The line is gone for a while, as it may be in the demo. What could not be read then is asked for again, less and less often, and
  // once the line is back everybody is in a picture that is there, and those who are asked to play run as ever.
  forgets();
  delete kept.family;
  kept.coats = JSON.stringify({ a: 'tabby', b: 'cheese', c: 'black' });
  ({ own, run, all } = await opened());
  send(['a', 'work'], ['b', 'rest'], ['c', 'wait']);
  advance(20_000, steady);
  {
    const [asks, given] = [new Map(), new Set()]; // how often each was asked for in vain, and those that somebody waited for in one that was not there
    run('clothes = (name) => { if ([...bare.values()].includes(name)) given_.add(name); clothes_(name); }', { given_: given, clothes_: run('clothes') });
    for (const name of [...run('seen')]) if (!run('kept')().has(name)) run('discard')(name);
    spoilt = { test: (src) => Boolean(src) && asks.set(src, (asks.get(src) || 0) + 1) };
    const runner = all.get('a');
    const plays = (ms) => {
      const shown = new Set();
      for (let t = 0; t < ms; t += 50) {
        heard.point({ payload: { x: runner.where(now) + 260 * Math.sin(t / 900), y: floor - 30 - 40 * Math.abs(Math.sin(t / 700)) } });
        advance(50);
        if (runner.sport) shown.add(runner.move.split('-')[1]);
      }
      return shown;
    };
    for (let t = 0; t < 60_000 && (runner.up || runner.arc || runner.busy); t += 250) advance(250);
    const from = runner.where(now);
    run('bait')(runner, now, 'rod');
    const went = plays(12_000);
    assert.ok(runner.up || (went.size === 1 && Math.abs(runner.sport.x - from) < 1), `it looks at the toy for as long as it cannot be shown running: ${[...went]} ${runner.sport?.mode}`);
    run("quit('escape', now_)", { now_: now });
    heard.point({ payload: null });
    send(['a', 'rest'], ['b', 'work'], ['c', 'work']);
    advance(18_000);
    const without = new Map([...all.values()].filter(({ move }) => !run('seen').has(move)).map((cat) => [cat, cat.move]));
    assert.ok(without.size, 'somebody is in one that is not there');
    const most = Math.max(...asks.values());
    assert.ok(asks.size > 8 && most > 3 && most < 8, `${asks.size} were asked for in vain, one of them ${most} times in half a minute`);
    spoilt = null;
    for (let t = 0; t < 9_000; t += 100) {
      advance(100);
      for (const [cat, move] of without) {
        if (cat.move === move && !run('seen').has(move)) continue;
        assert.ok(cat.move !== move || given.has(move), `${cat.coat} is still in ${move}, and is given it now that it is here`);
        without.delete(cat);
      }
    }
    for (const cat of all.values()) assert.ok(run('seen').has(cat.move), `${cat.coat}: ${cat.move} is here`);
    advance(9_000, steady);
    run('bait')(runner, now, 'rod');
    const shown = plays(15_000);
    assert.ok(shown.has('chase') || shown.has('trot'), `${runner.coat} runs: ${[...shown]}`);
    run("quit('escape', now_)", { now_: now });
    heard.point({ payload: null });
    advance(30_000, steady);
    assert.deepEqual([...run('missed').keys()].filter((name) => run('seen').has(name)), [], 'and it is forgotten how often it was in vain');
  }

  // Nothing here can dye: there are the four, and who was a black one is one of them.
  forgets();
  delete kept.family;
  Object.assign(kept, { coats: JSON.stringify({ a: 'black', b: 'white', c: 'cheese' }), ages: JSON.stringify({ b: true }) });
  ({ own, run, all } = await opened(false));
  send(['a', 'work'], ['b', 'rest'], ['c', 'wait']);
  advance(60_000);
  assert.deepEqual([...run('DYED')], []);
  const there = Object.values(coatOf());
  assert.ok(there.every((coat) => ['tabby', 'calico', 'cheese', 'tuxedo'].includes(coat.replace(/kit$/, ''))) && there[1].endsWith('kit') && there[2] === 'cheese', there.join());
  assert.deepEqual(each_('coat'), { a: 'black', b: 'white', c: 'cheese' }, 'and is a black one again where it can be dyed');
  run('swap')(all.get('a'), 'calico', now);
  assert.equal(household().a.coat, 'calico', 'unless somebody chose another');
  heard.cats({ payload: [] });
  advance(60_000);
  forgets();
  timers.clear();

  // One is dyed at a time, in the order they were asked for. One that somebody is to be shown in at once is the next, and one that fails stops nobody.
  const [asked, ways] = [[], []];
  const small = vm.createContext({ window: { MOVES: {} }, OffscreenCanvas: function () {}, begins: (name) => new Promise((...each) => (asked.push(name), ways.push(each))) });
  vm.runInContext(`${read('dye.js')}\ntints = (coat, name) => begins(name);`, small);
  const turns = () => new Promise((done) => setImmediate(done));
  const made = ['a', 'b', 'c', 'd'].map((each) => vm.runInContext(`dyed('black', 'tuxedo-${each}')`, small));
  assert.deepEqual(asked, ['tuxedo-a']);
  vm.runInContext("hurries('black-d'); hurries('black-a'); hurries('white-c')", small);
  ways[0][0]('blob:a');
  await turns();
  assert.deepEqual(asked, ['tuxedo-a', 'tuxedo-d']);
  ways[1][1](new Error('cannot'));
  await assert.rejects(made[3]);
  await turns();
  ways[2][0]('blob:b');
  await turns();
  ways[3][0]('blob:c');
  assert.deepEqual(await Promise.all(made.slice(0, 3)), ['blob:a', 'blob:b', 'blob:c']);
  assert.deepEqual(asked, ['tuxedo-a', 'tuxedo-d', 'tuxedo-b', 'tuxedo-c']);

  // Those that were dyed last are kept as files. Asked for again they are there at once, under an address of their own. When there
  // are too many the one that was asked for longest ago goes, and when nobody asks for a while all do.
  const rests = [];
  let addresses = 0;
  const later = vm.createContext({ window: { MOVES: {} }, OffscreenCanvas: function () {}, URL: { createObjectURL: ({ of }) => `blob:${of}/${++addresses}` }, setTimeout: (does) => rests.push(does), clearTimeout: (nth) => void (rests[nth - 1] = null) });
  vm.runInContext(`${read('dye.js')}\ntints = () => new Promise(() => {});`, later);
  const kept_ = () => [...vm.runInContext('vat', later).keys()];
  const came = (name, size) => vm.runInContext('vatted', later)(name, { of: name, size });
  assert.deepEqual([came('black-a', 3e6), came('black-b', 3e6)], ['blob:black-a/1', 'blob:black-b/2']);
  assert.equal(await vm.runInContext("dyed('black', 'tuxedo-a')", later), 'blob:black-a/3');
  assert.equal(vm.runInContext('dyeings.length', later), 0);
  came('black-c', 3e6);
  assert.deepEqual(kept_(), ['black-a', 'black-c']);
  assert.equal(came('black-d', 9e6), 'blob:black-d/5', 'one that is too large is shown all the same');
  assert.deepEqual(kept_(), []);
  came('black-e', 1e6);
  for (const does of rests) does?.();
  assert.deepEqual(kept_(), []);
}

{ // A photo: the page draws the cats and the furniture once more, and nothing else. The other side keeps it.
  timers.clear();
  for (const each of Object.keys(heard)) delete heard[each];
  for (const each of ['seats', 'coats', 'ages', 'fond', 'family']) delete kept[each];
  Object.assign(kept, { things: JSON.stringify({ wheel: { up: true }, tower: { up: true }, bowl: { up: true, asked: true } }) });
  [stage.children, tagWide, system.matches] = [[], 120, false];
  const [drawn, written, photos, canvases] = [[], [], [], []];
  const SECRET = 'nobody else is to read this';
  let keeps = async () => true; // what comes of it on the other side
  const own = { ...window, __TAURI__: { ...window.__TAURI__, core: { invoke: async (name, args, more) => {
    if (name === 'hello') return { log: true, tags: 'full', photo: true, ...said('en') };
    if (name === 'photo') return photos.push([args, more]), keeps();
    return window.__TAURI__.core.invoke(name, args);
  } } } };
  const canvas = () => {
    const nothing = () => {};
    const el = { width: 0, height: 0, toBlob: (then) => then({ size: 3, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }) };
    canvases.push(el);
    el.getContext = () => ({
      ...Object.fromEntries(['save', 'restore', 'translate', 'scale', 'transform', 'setTransform', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'clip', 'clearRect', 'fillRect'].map((name) => [name, nothing])),
      createRadialGradient: () => ({ addColorStop: nothing }),
      getImageData: (x, y, w) => ({ data: new Proxy({}, { get: (_, i) => (((i - 3) / 4) % w < 200 ? 255 : 0) }) }),
      drawImage: (what) => void drawn.push(what.src),
      fillText: (text) => void written.push(text),
    });
    return el;
  };
  const world = vm.createContext(page(own));
  world.document.createElement = (tag) => (tag === 'canvas' ? canvas() : element(tag));
  world.getComputedStyle = (el) => ({ display: 'block', visibility: 'visible', opacity: '1', left: '0px', top: '0px', width: '96px', height: '96px', transform: 'none', transformOrigin: '48px 96px', translate: 'none', scale: 'none', clipPath: 'none', overflow: 'visible', backgroundSize: '96px 96px', backgroundPositionX: '0px', backgroundPositionY: '0px', zIndex: 'auto', backgroundImage: el.style?.backgroundImage || 'none', getPropertyValue: () => 'sans-serif' });
  for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
  const soon = async () => { for (let i = 0; i < 30; i++) await new Promise((done) => setImmediate(done)); };
  await soon();
  const run = (code, more) => vm.runInContext(code, Object.assign(world, more));
  const all = run('cats');
  const notes = () => stage.children.filter((el) => el.classList.contains('note')).map((el) => el.children.map((line) => line.textContent));

  heard.cats({ payload: [session('work', 0, { title: SECRET, detail: SECRET }), session('wait', 1, { title: SECRET, detail: SECRET }), session('rest', 2, { title: SECRET })] });
  advance(60_000);
  assert.deepEqual([written.length, photos.length], [0, 0], 'nothing of it is done before it is asked for');

  // Asked for in a cat's menu, beside the session's window. The cat goes on with what it is at.
  const cat = all.get('s0');
  const [x, y] = [cat.where(now), floor - 8 - cat.up - 24];
  heard.point({ payload: { x, y } });
  stage.heard.pointerdown(right(x, y));
  const opens = menus()[0].children.find((group) => group.classList.contains('opens'));
  assert.deepEqual(opens.children.map((el) => [el.tagClasses[1], el.ariaLabel]), [['as-go', 'Open the session'], ['as-photo', 'Take a photo']]);
  const was = [cat.busy, cat.step, cat.move, cat.state];
  const [px, py] = rowAt(rows(menus()[0]).findIndex((el) => el.classList.contains('as-photo')));
  heard.point({ payload: { x: px, y: py } });
  drawn.length = canvases.length = 0; // the app draws a cat by itself too, to know where it is to be touched
  stage.heard.pointerdown(press(px, py));
  heard.point({ payload: null });
  assert.deepEqual([menus().length, cat.busy, cat.step, cat.move, cat.state], [0, ...was]);
  heard.photo({}); // once more while that is being made
  await soon();
  assert.equal(photos.length, 1);
  const [bytes, { headers }] = photos[0];
  assert.deepEqual([...bytes], [1, 2, 3]);
  assert.match(headers.taken, /^\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d$/);
  assert.ok(canvases.every((el) => !el.width && !el.height), 'and nothing is held afterwards');

  // What is on it: pictures of the app, and its name. Not a word of any session.
  const pictures = new Set(drawn);
  assert.ok(pictures.size > 5 && [...pictures].every((src) => /^sprites\/[\w-]+\.webp$/.test(src)), [...pictures].join(' '));
  for (const part of ['prop-tower', 'prop-wheel', 'prop-bowl']) assert.ok([...pictures].some((src) => src.includes(part)), `${part} is on it`);
  for (const each of all.values()) assert.ok([...pictures].some((src) => src.startsWith(`sprites/${each.coat}-`)), `${each.coat} is on it`);
  assert.deepEqual(written, ['Purrlord']);
  const names = run('`${POSES}, ${PARTS}`').split(', ');
  for (const never of ['.tag', '.what', '.who', '.menu', '.note', '*']) assert.ok(!names.includes(never), `${never} is never on a photo`);
  const tagged = element();
  tagged.className = 'tag work';
  assert.ok(!tagged.matches(run('POSES')) && !tagged.matches(run('PARTS')));

  // That there is one is said for a moment, over the cats, and also where the tags say nothing.
  const timed = timers.size;
  assert.deepEqual(notes(), [['Photo saved', 'In your Pictures folder, under Purrlord, and ready to paste']]);
  advance(3_900);
  assert.equal(notes().length, 1);
  advance(200);
  assert.deepEqual([notes().length, run('noted'), timers.size <= timed], [0, null, true]);

  // Asked for in the menu bar. Not on the clipboard, or not kept at all: it says so, and the next one can be taken.
  for (const [comes, words] of [[async () => false, ['Photo saved', 'In your Pictures folder, under Purrlord']], [async () => { throw new Error('the disk is full'); }, ['The photo could not be saved']], [async () => true, ['Photo saved', 'In your Pictures folder, under Purrlord, and ready to paste']]]) {
    keeps = comes;
    heard.photo({});
    await soon();
    assert.deepEqual(notes(), [words], 'only the last one is up');
  }
  assert.equal(photos.length, 4);

  // One that lives here has no session, but it can be on a photo.
  heard.cats({ payload: [{ ...session('rest', 0), id: 'house:1', title: '' }] });
  advance(60_000);
  const menu = element();
  run('offered')(all.get('house:1'), menu);
  assert.deepEqual(menu.children.map((group) => [group.tagClasses[1], group.children.length]), [['pets', 1], ['games', 5], ['opens', 1], ['being', 5], ['natures', 6], [undefined, 0]]);
  assert.ok(menu.children[2].children[0].classList.contains('as-photo'));

  // Nobody there: there is nothing to take a photo of.
  heard.cats({ payload: [] });
  advance(60_000);
  assert.equal(all.size, 0);
  heard.photo({});
  await soon();
  assert.deepEqual([photos.length, notes()], [4, [['No cats to take a photo of']]]);
  timers.clear();
}

{ // The agents that sessions have sent off: kittens beside the cat of their session, as long as there is room there.
  const open = async (wide, up, had = {}) => {
    timers.clear();
    stage.children = [];
    for (const each of [...Object.keys(heard)]) delete heard[each];
    for (const each of ['seats', 'coats', 'ages', 'fond', 'family']) delete kept[each];
    for (const [name, all] of Object.entries(had)) kept[name] = JSON.stringify(all);
    kept.things = JSON.stringify(Object.fromEntries(['wheel', 'tower', 'bowl'].map((kind) => [kind, { up, asked: true }])));
    const own = { ...window, innerWidth: wide };
    const world = vm.createContext(page(own));
    world.chance = vm.runInContext('Math.random', context);
    vm.runInContext('Math.random = chance', world);
    for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
    for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
    return { own, run: (code, more) => vm.runInContext(code, Object.assign(world, more)), all: vm.runInContext('cats', world) };
  };
  const mum = (i, state = 'work') => ({ ...session(state, i), id: `m${i}`, kin: `m${i}`, child: false, aide: false });
  const aide = (i, n) => ({ ...session('work', i), id: `m${i}:${n}`, kin: `m${i}`, child: true, aide: true });
  const tell = (...list) => heard.cats({ payload: list });
  const here = (all) => [...all.values()].filter((cat) => cat.state !== 'gone');
  let lodged = 0;
  for (const wide of [1280, 1440, 1920, 2560]) for (const up of [false, true]) {
    const homes = [];
    for (const n of [0, 2]) { // the sessions come one after the other, with no agent at work and with two each
      const { all, run } = await open(wide, up);
      const list = [];
      for (let i = 0; i < 6; i++) {
        list.push(mum(i, i % 2 ? 'rest' : 'work'), ...Array.from({ length: n }, (_, k) => aide(i, k + 1)));
        tell(...list);
        advance(3_000);
        run('gathered = -Infinity; gathers(performance.now())'); // somebody may have gone up the tower a moment ago
        const grown = here(all).filter((cat) => !cat.aide);
        assert.equal(grown.length, i + 1, 'every session has a cat');
        for (const kit of here(all).filter((cat) => cat.aide)) {
          assert.ok(kit.coat.endsWith('kit') && kit.slot >= 100, 'a kitten, in nobody else\'s seat');
          const { place } = all.get(kit.kin);
          const far = (cat) => Math.abs((cat === all.get(kit.kin) && place ? place.thing.x : cat.home) - kit.home);
          assert.ok(far(all.get(kit.kin)) <= (place ? 330 : 180), `${kit.id} is beside ${kit.kin}: ${far(all.get(kit.kin))}`);
          for (const other of grown) assert.ok(other.id === kit.kin || far(other) > far(all.get(kit.kin)), `and not beside ${other.id}`);
          lodged++;
        }
      }
      homes.push(here(all).filter((cat) => !cat.aide).map((cat) => cat.home));
      if (!n) continue;
      // They are done, and go.
      tell(...list.filter((each) => !each.aide));
      advance(60_000);
      assert.equal(all.size, 6);
      assert.equal(run('seats.size'), 6);
    }
    assert.deepEqual(homes[1], homes[0], `on ${wide} every session has the seat it would have without them`);
  }
  assert.ok(lodged > 60, `there is room for many of them: ${lodged}`);

  { // Nobody sits on anybody, however little room there is, nor on a session of the same litter that comes later.
    const apart = (all) => { for (const a of here(all)) for (const b of here(all)) if (a !== b && a.aide) assert.ok(Math.abs(a.home - b.home) > 25, `${a.id} and ${b.id}: ${a.home} ${b.home}`); };
    for (const wide of [1024, 1152, 1280]) {
      const { all } = await open(wide, true);
      tell(mum(0), aide(0, 1), aide(0, 2));
      advance(8_000);
      apart(all);
    }
    const chip = { ...mum(3), id: 'chip', kin: 'm0', child: true };
    const { all } = await open(1920, false);
    tell(mum(0), aide(0, 1));
    advance(8_000);
    tell(mum(0), aide(0, 1), chip);
    advance(8_000);
    apart(all);
    // One that is a kitten no more has the same seat with and without them.
    const seats = [];
    for (const n of [0, 1, 2]) {
      const { all } = await open(1920, false, { ages: { chip: false }, coats: { chip: 'calico' } });
      tell(mum(0), ...[1, 2].slice(0, n).map((k) => aide(0, k)));
      advance(8_000);
      tell(mum(0), ...[1, 2].slice(0, n).map((k) => aide(0, k)), chip);
      advance(8_000);
      assert.equal(all.get('chip').coat, 'calico');
      seats.push(all.get('chip').home);
    }
    assert.equal(new Set(seats).size, 1, `its seat: ${seats}`);
  }

  { // A kitten that was put somewhere by hand stays there. On a narrower screen somebody else who was put down comes back beside it, not on it.
    const { all, run, own } = await open(2560, false);
    tell(mum(0), aide(0, 1), mum(1));
    advance(20_000);
    for (const [id, x] of [['m1', 500], ['m0', 1320], ['m0:1', 1552]]) {
      run("{ const cat = cats.get(id_); cat.byHand = cat.ashore = true; moved[cat.slot] = width() - x_; cat.home = cat.x = x_; cat.put(x_); if (!cat.aide) lairs[cat.id] = [moved[cat.slot], Date.now()]; }", { id_: id, x_: x });
    }
    tell(mum(0), aide(0, 1));
    advance(60_000);
    assert.ok(!all.has('m1'));
    own.innerWidth = 1440;
    run('reseat()');
    tell(mum(0), aide(0, 1), mum(1));
    advance(1_000);
    assert.ok(Math.abs(all.get('m1').home - all.get('m0:1').home) >= 60, `${all.get('m1').home} and ${all.get('m0:1').home}`);
  }

  const { all, run } = await open(1920, false);
  tell(mum(0), aide(0, 1), aide(0, 2));
  advance(20_000);
  assert.deepEqual([...all.keys()], ['m0', 'm0:1', 'm0:2'], 'both, while there is nobody else');
  const second = all.get('m0:2').home;
  tell(mum(0), aide(0, 1), aide(0, 2), mum(1));
  assert.ok(all.get('m1') && Math.abs(all.get('m1').home - second) < 80, 'somebody comes who sits where the second one is');
  assert.ok(all.get('m0:2').state === 'gone' || Math.abs(all.get('m0:2').home - all.get('m1').home) >= 80, 'and that one makes room');
  advance(20_000);
  assert.deepEqual([...all.keys()], ['m0', 'm0:1', 'm1']);
  all.get('m1').home -= 600;
  advance(5_000);
  assert.deepEqual([...all.keys()], ['m0', 'm0:1', 'm1', 'm0:2'], 'there is room once that one sits elsewhere, and it is back though nothing is new');
  tell(mum(0), aide(0, 1), aide(0, 2), mum(1), mum(2));
  tell(mum(0), aide(0, 1), aide(0, 2));
  advance(20_000);
  assert.deepEqual([...all.keys()], ['m0', 'm0:1', 'm0:2'], 'and when somebody leaves');
  tell(mum(0), aide(0, 1), mum(1));
  advance(20_000);
  const menu = element();
  run('offered')(all.get('m0:1'), menu);
  assert.deepEqual(menu.children.map((group) => [group.tagClasses[1], group.children.length]), [['pets', 1], ['games', 5], ['opens', run('snaps') ? 2 : 1], ['being', 4], ['natures', 6], [undefined, 0]], 'it does not grow up: it would need a seat of its own');

  // Put somewhere by hand it stays there, but the next agent that has this kitten does not begin there.
  tell(mum(0), aide(0, 1));
  advance(60_000);
  const kit = all.get('m0:1');
  const hugs = (off) => run(`hugs(cats.get('m0:1'), cats.get('m0').home - ${off})`);
  assert.deepEqual([60, 107, 178, 200].map(hugs), [false, true, true, false], 'beside it is no nearer and no farther than that');
  run("cats.set('other', { coat: 'tabby', state: 'rest', home: cats.get('m0').home - 300 })");
  assert.deepEqual([107, 178].map(hugs), [true, false], 'nor where somebody else is nearer');
  all.delete('other');
  kit.pick(now, kit.where(now), 30);
  run('carried = cat_', { cat_: kit });
  advance(200);
  for (let i = 1; i <= 12; i++) stage.heard.pointermove(hand(all.get('m0').home - 80 * i, 60)), advance(40);
  advance(500);
  stage.heard.pointerup({});
  heard.point({ payload: null });
  advance(4_000);
  assert.ok(kit.byHand && all.get('m0').home - kit.home > 600, `it is put down far off: ${kit.home}`);
  tell(mum(0));
  advance(60_000);
  assert.ok(!all.has('m0:1'));
  tell(mum(0), aide(0, 1));
  advance(1_000);
  assert.ok(Math.abs(all.get('m0').home - all.get('m0:1').home) <= 180, 'beside its parent');
  timers.clear();
}

{ // A picture does not come: in the demo the line may be gone for a moment. What the furniture and the page show by their style is asked for
  // again, less and less often, and is there as soon as it can be had. Where all come, as in the app, each is asked for once, and nothing goes on.
  const asks = new Map(); // what was asked for: name -> its addresses, and when each was first asked for
  let back = 0; // until then it is all refused
  let refused = 0; // so often
  const counts = { test(at) {
    const [name] = /(prop-|menu|patch|toy)[\w-]*/.exec(at) || [];
    if (!name) return false;
    if (now < back) refused++;
    if (!asks.has(name)) asks.set(name, new Map());
    if (!asks.get(name).has(at)) asks.get(name).set(at, now);
    return now < back;
  } };
  const opened = async () => {
    timers.clear();
    asks.clear();
    spoilt = counts;
    for (const each of Object.keys(heard)) delete heard[each];
    for (const each of ['seats', 'coats', 'ages', 'fond', 'family']) delete kept[each];
    kept.things = JSON.stringify(Object.fromEntries(['wheel', 'tower', 'bowl', 'basin'].map((kind) => [kind, { up: true, asked: true }])));
    [stage.children, tagWide, system.matches] = [[], 120, false];
    const world = vm.createContext(page(window));
    world.chance = vm.runInContext('Math.random', context);
    vm.runInContext('Math.random = chance', world);
    for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
    for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
    advance(500); // it has counted how many frames there are in a second
    return (code, more) => vm.runInContext(code, Object.assign(world, more));
  };
  const PIECES = ['prop-bowl', 'prop-bowl-label', 'prop-bowl-small', 'prop-tower', 'prop-tower-pom', 'prop-wheel-floor', 'prop-wheel-ring', 'prop-wheel-stand'];
  const worn = (run) => [...new Set(run('[...things.values()].flatMap(({ els, floor }) => [...els, ...(floor ? [floor] : [])])').map((el) => /^url\(sprites\/(.*)\)$/.exec(el.style.backgroundImage)[1].replace('.webp', '')))].sort(); // the names, and what is behind them in the address
  const unknown = (run) => run('[...things.values()].flatMap(({ parts }) => parts)').filter(({ drawn }) => drawn.has(drawn.w - 1, 1)).length; // of which it is not known yet what is drawn: then all of the box can be taken hold of
  const after = (name, from) => [...asks.get(name).values()].map((at) => (at - from) / 1000);

  // All is well.
  let from = now;
  let run = await opened();
  assert.deepEqual([...asks.keys()].sort(), PIECES);
  assert.deepEqual(worn(run), PIECES);
  assert.deepEqual([unknown(run), timers.size], [0, 0]);
  advance(600_000);
  for (const name of PIECES) assert.deepEqual(after(name, from), [0], `${name} is asked for when it is put up, and never again`);

  // Nobody has any of them for five seconds.
  from = now;
  back = now + 5_000;
  run = await opened();
  assert.equal(unknown(run), 3, 'the tower, and the ring and the stand of the wheel');
  advance(6_400);
  assert.equal(unknown(run), 3);
  advance(200);
  for (const name of PIECES) assert.deepEqual(after(name, from), [0, 1, 3, 7], `${name} is asked for again, less and less often`);
  assert.deepEqual(worn(run), PIECES.map((name) => `${name}?3`).sort(), 'under another address each time, as a browser stays with what has become of the last one');
  assert.deepEqual([unknown(run), timers.size], [0, 0], 'and it is known what can be taken hold of');

  // It is put up and away again and again meanwhile, and is still asked for once at a time for all of them.
  back = now + 600_000;
  run = await opened();
  advance(60_000);
  const often = () => {
    refused = 0;
    advance(80_000);
    return refused;
  };
  const once = often();
  assert.ok(once >= PIECES.length * 9 && once <= PIECES.length * 11, `each of ${PIECES.length} every eight seconds: ${once}`);
  run('for (let i = 0; i < 20; i++) for (const kind of [...things.keys()]) { clear(kind); raise(kind); }');
  assert.equal(often(), once);
  advance(400_000);
  assert.ok(worn(run).every((name) => /\?\d+$/.test(name)), 'and those that are there now have it when it comes');
  assert.deepEqual([worn(run).length, unknown(run), timers.size], [PIECES.length, 0, 0]);

  // Nobody answers for one of them. It is asked for once more, and what comes first is shown: that, or the first one after all.
  for (const first of [false, true]) {
    from = now;
    unread.add('sprites/prop-tower.webp');
    if (first) unread.add('sprites/prop-tower.webp?1');
    run = await opened();
    assert.equal(unknown(run), 1);
    advance(59_400);
    assert.deepEqual(after('prop-tower', from), [0], 'on a slow line it may just take its time');
    advance(200);
    assert.deepEqual(after('prop-tower', from), [0, 60]);
    assert.deepEqual([unknown(run), timers.size > 0], first ? [1, true] : [0, false]);
    unread.clear();
    awaited.get('sprites/prop-tower.webp')();
    assert.deepEqual(worn(run), PIECES.map((name) => `${name}${name === 'prop-tower' && !first ? '?1' : ''}`).sort());
    assert.deepEqual([unknown(run), timers.size], [0, 0]);
    awaited.get('sprites/prop-tower.webp?1')?.();
    advance(600_000);
    assert.deepEqual(after('prop-tower', from), [0, 60], 'one of them is enough');
    awaited.clear();
  }

  // What is put on a cat, or beside it, while it is there: the front of the tower, the tag of the bowl it is in, its mug.
  run = await opened();
  heard.cats({ payload: [session('work', 0)] });
  advance(20_000);
  heard.cats({ payload: [session('wait', 0, { mins: 6 })] });
  const [cat] = run('cats').values();
  run('for (const each of [...mugs.values()]) wipes(each)');
  Object.assign(cat, { up: 0, begged: now - 6 * 60_000, spilt: false });
  back = now + 500;
  run("tuck(cat_, things.get('tower').places.find(({ front }) => front))", { cat_: cat });
  run('labels(cat_, true)');
  run('serves(cat_, performance.now())');
  const put = [cat.veil, cat.sticker, run('mugs.get(cat_)').pic];
  for (const behind of ['', '?1']) {
    assert.deepEqual(put.map((el) => el.style.backgroundImage), ['prop-tower-front', 'prop-bowl-label', 'prop-cup'].map((name) => `url(sprites/${name}.webp${behind})`));
    advance(1_000);
  }

  // And what is in hand: the feather at the end of the string, and the bottle.
  for (const [kind, name] of [['rod', 'toy'], ['spray', 'prop-spray']]) {
    back = now + 500;
    run('bait(cat_, performance.now(), kind_)', { cat_: cat, kind_: kind });
    const { toy } = run('rod');
    for (const behind of ['', '?1']) {
      assert.equal(toy.style.backgroundImage, `url(sprites/${name}.webp${behind})`);
      advance(1_000);
    }
  }
  run("quit('done', performance.now())");

  // The demo does the same for what the rules of its style sheets show, and for the o in its name. The rule is given the address once more, with a
  // # behind it: a browser that had it in vain takes it for another one, and does not ask for it.
  const demo = fs.readFileSync(new URL('../../site/demo.js', here), 'utf8');
  assert.match(demo, /setTimeout\(mends, \d+\)/);
  const rules = (file) => [...fs.readFileSync(new URL(file, here), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g)].map(([, names, text]) => ({ cssText: text.replace(/url\((.*?)\)/g, 'url("$1")'), style: {}, ...(names.trim().startsWith('@') ? {} : { selectorText: names.trim() }) }));
  for (const came of [true, false]) {
    run = await opened();
    asks.clear();
    from = now;
    back = came ? 0 : now + 2_500;
    const sheets = ['cats.css', '../../site/site.css'].map((file) => ({ sheet: { cssRules: rules(file) } }));
    const o = { src: 'art/patch.webp', naturalWidth: came ? 128 : 0, getAttribute: () => 'art/patch.webp' };
    run(`{ const all = () => [{ get sheet() { return { get cssRules() { throw new Error('opened from the disk'); } }; } }, ...sheets_]; const the = () => o_; ${/function mends\(\) \{[\s\S]*?\n {2}\}/.exec(demo)[0]} mends(); }`, { sheets_: sheets, o_: o });
    advance(3_100);
    const shown = sheets.flatMap(({ sheet }) => sheet.cssRules).filter(({ cssText }) => cssText.includes('.webp"'));
    assert.ok(shown.length > 11, `${shown.length} rules show a picture`);
    for (const { selectorText, cssText, style } of shown) assert.equal(style.backgroundImage, `url(${/url\("(.*?)"/.exec(cssText)[1]}${came ? '' : '?2'}#)`, selectorText);
    assert.equal(o.src, came ? 'art/patch.webp' : 'art/patch.webp?2#');
    assert.deepEqual([after('menu', from), after('patch', from), timers.size], [came ? [0] : [0, 1, 3], came ? [0] : [0, 1, 3], 0]);
    assert.ok(![...asks.values()].some((all) => [...all.keys()].some((at) => at.includes('#'))));
  }
  [spoilt, back] = [null, 0];
}

{ // The introduction: the real strip in a window of its own, see try.js. The words under it keep to the middle of that window,
  // however large it is made, and so do its two cats.
  const open = async (wide) => {
    timers.clear();
    [stage.children, tagWide, system.matches] = [[], 120, false];
    const [scripts, resized] = [[], []];
    const both = ['a', 'b'].map((id, i) => session('work', i, { id }));
    const world = vm.createContext({
      ...page(window), innerWidth: wide, innerHeight: 288,
      document: { ...page(window).document, documentElement: { addEventListener() {} }, body: { append: ({ src }) => scripts.push(src) } },
      parent: { introduces: { hello: () => ({ log: true, tags: 'full', ...said('en') }), sessions: () => both, tried() {}, shut() {} } },
      addEventListener: (name, fn) => name === 'resize' && resized.push(fn),
    });
    world.window = world;
    world.chance = vm.runInContext('Math.random', context);
    vm.runInContext('Math.random = chance', world);
    vm.runInContext(read('try.js'), world);
    for (const name of scripts) loads(name, world);
    for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
    const run = (code) => vm.runInContext(code, world);
    return {
      run,
      grows: (to) => { world.innerWidth = to; for (const does of resized) does(); },
      where: () => [...run('cats').values()].map((cat) => cat.where(now) - world.innerWidth / 2),
    };
  };
  const SITS = [-100, 132]; // points from the middle, as in the window as it opens
  const coming = (where) => where().every((x, i) => x > SITS[i] + 20);

  let { run, grows, where } = await open(520);
  advance(1_000);
  assert.ok(coming(where), `they come in from the edge of the window: ${where()}`);
  for (const wide of [3008, 1441, 1920, 520]) {
    grows(wide);
    assert.deepEqual(where(), SITS, `at ${wide} they are there at once, and do not run across the screen`);
    advance(5_000);
    assert.deepEqual(where(), SITS, 'and that is where they stay');
  }

  // Who was put somewhere else is as far from the middle as before, and who goes about while it works is back at its seat.
  run("{ const cat = cats.get('b'); [moved[cat.slot], cat.home, cat.x] = [width() - 330, 330, 330]; cat.put(330); lairs.b = [moved[cat.slot], Date.now()]; }");
  run("swap(cats.get('a'), 'calico', performance.now())");
  for (let i = 0; i < 200 && Math.abs(where()[0] - SITS[0]) < 40; i++) advance(500);
  assert.ok(Math.abs(where()[0] - SITS[0]) >= 40, 'the calico goes about');
  grows(1920);
  assert.deepEqual(where(), [-100, 70]);

  ({ where } = await open(1920));
  advance(1);
  assert.deepEqual(where(), SITS, 'nor do they come from the edge of a window that is that large from the first');
  ({ where } = await open(521));
  advance(1_000);
  assert.ok(coming(where), 'a point more is not that: sizes are rounded on Windows');
  timers.clear();
}

// The page died while the strip was hidden, and was loaded again: it waits for the curtain. That may go up at any time,
// also before the page has read the answer that says it is down.
for (const early of [false, true]) {
  timers.clear();
  for (const each of Object.keys(heard)) delete heard[each];
  stage.children = [];
  const own = { ...window, __TAURI__: { ...window.__TAURI__, core: { invoke: async (name, args) => (name === 'hello' ? (early && heard.curtain({ payload: true }), { log: false, away: true, tags: 'full', ...said('en') }) : name === 'cats' ? [session('work', 0)] : window.__TAURI__.core.invoke(name, args)) } } };
  const world = vm.createContext(page(own));
  for (const name of ['sprites/moves.js', 'dye.js', 'sight.js', 'things.js', 'ball.js', 'nip.js', 'kits.js', 'romps.js', 'natures.js', 'family.js', 'water.js', 'love.js', 'cup.js', 'home.js', 'photo.js', 'cats.js']) loads(name, world);
  for (let i = 0; i < 30; i++) await new Promise((done) => setImmediate(done));
  assert.equal(vm.runInContext('cats.size', world), 1);
  let fires = 0;
  advance(10_000, () => fires++);
  if (!early) {
    assert.equal(fires, 0, 'nothing moves where nobody sees it');
    heard.curtain({ payload: true });
    advance(10_000, () => fires++);
  }
  assert.ok(fires > 10, 'and then it does');
  timers.clear();
}

console.log(`timer fires a second: 4 working ${busy.toFixed(1)}, 4 waiting ${waiting.toFixed(2)}, 4 resting ${resting.toFixed(3)}, hidden ${hidden.toFixed(1)}`);
assert.ok(busy < 17, 'four working cats change frames together: some 16 timer fires a second, which is one a beat');
assert.ok(waiting < 5, 'waiting cats are still between one thing and the next');
assert.ok(resting < 7, 'resting cats only breathe and stir');
assert.equal(hidden, 0);
console.log('ok');
