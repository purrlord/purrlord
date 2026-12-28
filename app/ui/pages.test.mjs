// Runs with test.mjs, or alone: node app/ui/pages.test.mjs
// The app's own windows, each read into a made-up page: what its controls ask for and show, in every language, and the
// introduction from its first step to its last.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const said = (lang) => ({ lang, words: JSON.parse(read(`words/${lang}.json`)) });
const LANGUAGES = ['ko', 'en', 'ja', 'zh-Hans'];

/* As much of a page as the scripts of the windows ask for: elements with attributes, and a few kinds of selectors. */
class El {
  constructor(tag, attrs = {}, up = null) {
    Object.assign(this, { tag, attrs, up, kids: [], heard: {}, style: { setProperty: (name, value) => (this.style[name] = value) }, text: '', hidden: 'hidden' in attrs, disabled: 'disabled' in attrs, on: 'checked' in attrs });
    this.classes = new Set((attrs.class || '').split(' ').filter(Boolean));
    this.classList = { add: (name) => this.classes.add(name), remove: (name) => this.classes.delete(name), toggle: (name, on) => (on ? this.classes.add(name) : this.classes.delete(name)), contains: (name) => this.classes.has(name) };
    this.dataset = Object.fromEntries(Object.entries(attrs).filter(([key]) => key.startsWith('data-')).map(([key, value]) => [key.slice(5), value]));
    this.value = attrs.value ?? '';
  }
  get textContent() { return this.text + this.kids.map((kid) => kid.textContent).join(''); }
  set textContent(text) { [this.text, this.kids] = [text, []]; }
  get options() { return this.kids; }
  get children() { return this.kids; }
  append(...kids) { for (const kid of kids) this.kids.push(Object.assign(kid, { up: this })); }
  replaceChildren(...kids) { this.kids = []; this.append(...kids); }
  remove() { this.up.kids = this.up.kids.filter((kid) => kid !== this); }
  get className() { return [...this.classes].join(' '); }
  set className(names) { this.classes = new Set(names.split(' ').filter(Boolean)); }
  get id() { return this.attrs.id ?? ''; }
  get type() { return this.attrs.type; }
  set type(type) { this.attrs.type = type; }
  get name() { return this.attrs.name; }
  set name(name) { this.attrs.name = name; }
  get top() { return this.up ? this.up.top : this; }
  // Of the radio buttons of one name one is on.
  get checked() { return this.on; }
  set checked(on) {
    if (on && this.type === 'radio') for (const each of this.top.all) if (each.type === 'radio' && each.name === this.name) each.on = false;
    this.on = on;
  }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  select() { El.selected = this; }
  get all() { return this.kids.flatMap((kid) => [kid, ...kid.all]); }
  fits(one) {
    const [, tag, id, name, attr, value] = one.match(/^(\w+)?(?:#([\w-]+))?(?:\.([\w-]+))?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/);
    return (!tag || this.tag === tag) && (!id || this.attrs.id === id) && (!name || this.classes.has(name)) && (!attr || (attr in this.attrs && (value === undefined || this.attrs[attr] === value)));
  }
  matches(which) {
    const parts = which.split(' ');
    if (!this.fits(parts.pop())) return false;
    let el = this.up;
    for (const part of parts.reverse()) {
      while (el && !el.fits(part)) el = el.up;
      if (!el) return false;
      el = el.up;
    }
    return true;
  }
  querySelectorAll(which) { return this.all.filter((el) => el.matches(which)); }
  querySelector(which) { return this.querySelectorAll(which)[0] ?? null; }
  addEventListener(type, does) { (this.heard[type] ||= []).push(does); }
  fire(type, event = {}) { for (const does of this.heard[type] || []) does(event); }
  click(detail = 1) { if (!this.disabled) this.fire('click', { detail }); } // the second of a double click has a 2
  focus() { if (El.focused !== this) El.focused?.blur(); El.focused = this; this.was = this.value; this.fire('focus'); }
  // A field that was written in says so when it is left.
  blur() {
    if (El.focused !== this) return;
    El.focused = null;
    if (this.was !== this.value) this.fire('change');
  }
  /* What somebody does with it: writes in it, or takes it out of a few. */
  writes(value) { this.value = value; this.fire('input'); }
  takes() { assert.ok(!this.disabled); this.checked = true; this.fire('change'); }
}

function parse(html) {
  const root = new El('html');
  let up = root;
  for (const [, close, tag, attrs, own, text] of html.replace(/<!.*?>/g, '').matchAll(/<(\/)?(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*(\/)?>|([^<]+)/g)) {
    if (text !== undefined) up.text += text.trim();
    else if (close) {
      assert.equal(up.tag, tag, 'what was opened last is closed first');
      up = up.up;
    } else {
      const el = new El(tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, key, value]) => [key, value ?? ''])), up);
      up.kids.push(el);
      if (!own && !['meta', 'link', 'input', 'br', 'img'].includes(tag)) up = el;
    }
  }
  assert.equal(up, root, 'every element is closed');
  return root;
}

const settle = () => new Promise((done) => setImmediate(done));

/* Opens a window. `now` is what it hears of the choices; what it asks for is in `asked`. Time goes by with `passes`. `less`:
   the whole computer is set to less movement. `fine`: the screen has two pixels to the point, until `sight` says otherwise. */
async function opens(name, lang, more = {}, lives = null, { dyes = true, less = false, fine = false } = {}) {
  const root = parse(read(`${name}.html`));
  const now = {
    shown: true, tags: 'mine', calm: false, wheel: true, tower: false, bowl: true, basin: false, ring: 'rope', shape: 'old', spread: 'wide', size: 'large', screen: 'main', screens: null, away: false, house: '3', claude: true, codex: false, opencode: true, gemini: false,
    found: ['claude', 'opencode'], wsl: false, linux: false, language: 'system', languages: LANGUAGES.map((each) => [each, said(each).words.language]), version: '9.9.9', login: false, keys: null, listens: false, refused: null, news: false, newer: null, ...more,
  };
  const [heard, asked, own, page, ticks, shown, strip, let_go] = [{}, [], Object.assign(new El('window'), { lives }), new El('document'), [], [], [], []];
  const clock = { at: 0, timers: new Map(), nth: 0 };
  const sight = { fine, changes: [] };
  /* Lets `ms` go by, and everything is done that is due in them. */
  const passes = async (ms) => {
    for (const end = clock.at + ms; ;) {
      const [next] = [...clock.timers].filter(([, { due }]) => due <= end).sort(([, a], [, b]) => a.due - b.due);
      if (!next) {
        clock.at = end;
        return settle();
      }
      clock.timers.delete(next[0]);
      clock.at = Math.max(clock.at, next[1].due);
      next[1].does();
      await settle();
    }
  };
  const doc = {
    documentElement: root, body: root.querySelector('body'), hidden: false, querySelector: (which) => root.querySelector(which), querySelectorAll: (which) => root.querySelectorAll(which), createElement: (tag) => new El(tag), get activeElement() { return El.focused; }, getElementById: (id) => root.querySelector(`#${id}`),
    addEventListener: (...args) => page.addEventListener(...args),
  };
  const context = vm.createContext({
    document: doc,
    __TAURI__: {
      core: { invoke: async (what, args) => (what === 'words' ? said(lang) : what === 'settings' ? now : what === 'household' ? own.lives?.() : what === 'ready' ? void shown.push(root.textContent) : void asked.push(args?.change ? { ...args.change } : args?.what ?? what)) },
      event: { listen: async (what, hears) => void (heard[what] = (payload) => hears({ payload })) },
    },
    addEventListener: (...args) => own.addEventListener(...args),
    matchMedia: (asks) => (asks.includes('resolution') ? { get matches() { return sight.fine; }, addEventListener: (_, does) => sight.changes.push(does) } : { matches: less }),
    IntersectionObserver: class { constructor(sees) { this.sees = sees; } observe(target) { this.sees([{ target, isIntersecting: true }]); } },
    ...(dyes && { OffscreenCanvas: class {} }),
    Option: function (text, value) { return Object.assign(new El('option', { value }), { text }); },
    Image: function () { return Object.assign(new El('img'), { src: '', decode() { return own.reads?.(this.src) ?? Promise.resolve(); } }); },
    URL: { revokeObjectURL: (at) => void let_go.push(at) },
    performance: { now: () => clock.at },
    setInterval: (does) => ticks.push(does),
    setTimeout: (does, ms = 0) => void clock.timers.set(++clock.nth, { does, due: clock.at + ms }) ?? clock.nth,
    clearTimeout: (nth) => void clock.timers.delete(nth),
  });
  context.window = context;
  for (const el of root.querySelectorAll('script')) vm.runInContext(read(el.attrs.src), context, { filename: el.attrs.src });
  if ('dyed' in context) context.dyed = async (coat, from, folder = 'sprites') => `blob:${coat} ${folder === 'sprites' ? '' : `${folder}/`}${from}`; // which takes a real page
  if (context.introduces) context.introduces.tells = (what, payload) => strip.push([what, payload]); // as try.js puts it there
  own.fire('DOMContentLoaded');
  await settle();
  await settle();
  assert.ok(shown.length === 1 && shown[0].length > 40, 'it is shown once, with all its words');
  return { root, heard, asked, now, context, strip, own, ticks, passes, shown, let_go, page, doc, sight, $: (which) => root.querySelector(which), $$: (which) => root.querySelectorAll(which) };
}

/* Which cat out of stills/cats.webp an element shows, as `sit-tabby` or `sleep-whitekit`. */
function drawn(el, { STILLS: { sheet, cut, ...places } }) {
  const [at, all] = [el.style.backgroundPosition, el.style.backgroundSize].map((each) => each.split(' ').map(parseFloat));
  const [left, top] = at.map((each, i) => (-each / all[i]) * sheet[i]);
  return Object.keys(places).find((name) => Math.abs(places[name][0] - left) < 0.6 && Math.abs(places[name][1] - top) < 0.6);
}

const FIRST = { id: 'c1', name: 'Mochi', coat: 'tabby', kit: false, nature: 'tease', hearts: 2, fond: true, days: 12, at: 'work', aide: false };
const SECOND = { id: 'c4', name: 'Snowy', coat: 'white', kit: true, nature: 'neatnik', hearts: 0, fond: false, days: 1, at: '', aide: false };
const HOME = (about = null) => () => ({ news: { cats: [FIRST, SECOND], full: false }, about });

for (const lang of LANGUAGES) for (const name of ['settings', 'help', 'first', 'profiles']) {
  // Nothing in a window is without words, and nothing that can be used is without a name.
  const page = await opens(name, lang, {}, HOME());
  assert.equal(page.root.lang, lang);
  for (const el of page.$$('[data-say]')) assert.ok(el.textContent, `${name} in ${lang}: ${el.dataset.say}`);
  for (const el of [...page.$$('button'), ...page.$$('input'), ...page.$$('select')]) {
    const [label, own] = [page.root.all.find((each) => each.tag === 'label' && each.all.includes(el)), el.tag === 'button' ? el.textContent : ''];
    assert.ok(label?.textContent || el.ariaLabel || own, `${name} in ${lang}: ${JSON.stringify(el.attrs)} has a name`);
  }
  for (const el of page.$$('.word')) assert.equal(el.dataset.word, el.textContent, `${name} in ${lang}: ${el.textContent} has room to be bold`);
  for (const el of [...page.$$('[role="radiogroup"]'), ...page.$$('[role="tablist"]'), ...page.$$('[aria-labelledby]')]) {
    const [by] = [el.attrs['aria-labelledby']];
    assert.ok(by ? page.$(`#${by}`).textContent : el.ariaLabel, `${name} in ${lang}: ${JSON.stringify(el.attrs)} says what it is about`);
  }
  for (const { attrs, src } of page.$$('img')) assert.ok(fs.existsSync(new URL(attrs.src ?? src, import.meta.url)), `${name}: ${attrs.src ?? src}`);
  for (const el of page.$$('[aria-describedby]')) for (const id of el.attrs['aria-describedby'].split(' ')) assert.ok(page.$(`#${id}`), `${name}: ${id}`);
}

{ // The scripts of a page share all their names, and a second function of one name silently takes the place of the first.
  const names = (code) => [...code.matchAll(/^(?:async )?(?:function\*?|class) (\w+)|^(?:const|let|var) (?:(\w+)|[[{](.+?)[\]}] =)/gm)].flatMap(([, of, one, some]) => of ?? one ?? some.split(/[,:{}\s]+/).filter(Boolean));
  const scripts = (name) => [...read(`${name}.html`).matchAll(/src="([\w/]+)\.js"/g)].map(([, each]) => each).filter((each) => !each.startsWith('sprites/'));
  for (const name of ['index', 'settings', 'help', 'first', 'profiles']) {
    const taken = new Map();
    for (const script of scripts(name)) for (const each of names(read(`${script}.js`))) {
      assert.ok(!taken.has(each) || (name === 'index' && taken.get(each) === script), `${name}: ${each} is in ${taken.get(each)}.js and in ${script}.js`);
      taken.set(each, script);
    }
    assert.ok(taken.size > 5);
  }
}

{ // The settings show what is so, ask for what they are made to, and speak another language as soon as it is chosen.
  const { $, $$, asked, heard, now, own, root, context } = await opens('settings', 'en');
  const on = () => $$('[data-is]').filter((box) => box.checked).map((box) => box.dataset.is);
  const chosen = (of = 'data-one') => $$(`input[${of}]`).filter((one) => one.checked).map((one) => `${one.attrs[of]} ${one.value}`.trim());
  const there = () => $$('[data-when]').filter((el) => !el.hidden).map((el) => el.dataset.when);
  assert.deepEqual(on(), ['shown', 'bowl', 'wheel', 'claude', 'opencode']);
  assert.deepEqual($$('select').map((one) => one.value), ['main', 'system']);
  assert.deepEqual(chosen(), ['size large', 'house 3', 'tags mine', 'spread wide']);
  assert.deepEqual(chosen('data-piece'), ['wheel rope'], 'the wheel is one of rope, and there is no tree');
  assert.deepEqual(there(), []);
  heard.settings({ ...now, linux: true });
  assert.deepEqual(there(), ['linux'], 'there is a WSL');
  assert.deepEqual($$('[data-unless]').filter((el) => !el.hidden).map((el) => el.dataset.unless), ['codex', 'gemini'], 'whose records were not found');
  assert.equal($('[data-version]').textContent, '9.9.9');
  assert.ok($$('[data-sight]').length === 8 && $$('[data-sight]').every((el) => /url\(sprites\/prop-/.test(el.kids[0].style.backgroundImage)), 'there is a picture of each piece');
  assert.deepEqual([...new Set($$('.guest').map(({ src }) => src))], ['tower-new', 'tower-old', 'bowl', 'basin', 'wheel'].map((each) => `stills/in-${each}.webp`), 'and one of a cat in it');
  const scales = $$('[data-sight]').map((el) => parseFloat(el.kids[0].style.width) / vm.runInContext(`(([kind, look]) => PROPS[titled(DRAWN[kind], look)].w)('${el.dataset.sight}'.split('-'))`, context));
  assert.ok(scales.every((by) => Math.abs(by - scales[0]) < 0.01), `they are of one scale beside each other, or the cat in one is larger than the cat in the next: ${scales}`);
  assert.deepEqual($$('.sits').map((el) => el.querySelectorAll('i').map((cat) => drawn(cat, context))), Array(4).fill(['sit-cheese', 'sit-tabbykit', 'loaf-calico']), 'the same three wherever they sit');
  const languages = $('[data-one="language"]');
  assert.deepEqual(languages.options.map((each) => [each.value, each.textContent]), [['system', 'Same as system'], ['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh-Hans', '简体中文']]);

  // One part of them at a time.
  const tabs = $$('[role="tab"]');
  const parts = () => $$('main section').filter((part) => !part.hidden).map((part) => part.attrs.id);
  const at = () => tabs.filter((tab) => tab.attrs['aria-selected'] === 'true' && tab.tabIndex === 0).map((tab) => tab.attrs['aria-controls']);
  assert.deepEqual([parts(), tabs.map((tab) => tab.attrs['aria-controls'])], [['cats'], $$('main section').map((part) => part.attrs.id)], 'each of them can be gone to');
  for (const tab of tabs) {
    tab.click();
    assert.deepEqual([parts(), at()], [[tab.attrs['aria-controls']], [tab.attrs['aria-controls']]]);
  }
  tabs[4].focus();
  for (const [key, to] of [['ArrowRight', 0], ['ArrowLeft', 4], ['Home', 0], ['ArrowRight', 1], ['End', 4], ['a', 4]]) {
    El.focused.fire('keydown', { key });
    assert.deepEqual([parts(), El.focused], [[tabs[to].attrs['aria-controls']], tabs[to]], key);
  }

  for (const el of $$('[data-pick]')) el.fire(el.tag === 'button' ? 'click' : 'change');
  assert.deepEqual(asked.splice(0).sort(), ['toggle', 'profiles', 'motion', 'tower', 'wheel', 'bowl', 'basin', 'seats', 'tool-claude', 'tool-codex', 'tool-opencode', 'tool-gemini', 'wsl', 'login', 'keys-off', 'keys-wait', 'news', 'newer', 'help'].sort());
  languages.value = 'ja';
  for (const one of $$('[data-one]')) one.fire('change');
  assert.deepEqual(asked.splice(0).sort(), ['size-small', 'size-medium', 'size-large', 'tags-full', 'tags-brief', 'tags-mine', 'tags-none', 'house-none', 'house-1', 'house-2', 'house-3', 'spread-left', 'spread-center', 'spread-right', 'spread-wide', 'screen-main', 'language-ja'].sort());

  // A piece of furniture comes with the look that is chosen for it, and these are two things for the other side.
  const piece = (kind, look) => $$(`[data-piece="${kind}"]`).find((each) => each.value === look);
  piece('wheel', 'new').takes();
  assert.deepEqual(asked.splice(0), ['wheel-new'], 'it is there and gets another look');
  piece('tower', 'old').takes();
  piece('tower', 'new').takes();
  assert.deepEqual(asked.splice(0), ['tower-old', 'tower-up', 'tower-new', 'tower-up'], 'it is away: first its look, then that it is to be there, and so twice before there is an answer');
  heard.settings({ ...now, wheel: true, tower: true, shape: 'new' });
  assert.deepEqual(chosen('data-piece'), ['tower new', 'wheel rope']);
  piece('tower', 'old').takes();
  assert.deepEqual(asked.splice(0), ['tower-old'], 'it is there already');
  heard.settings({ ...now, wheel: false, ring: 'ears' });
  assert.deepEqual([chosen('data-piece'), on().includes('wheel')], [[], false], 'what is away looks like nothing');

  heard.words(said('ja'));
  heard.settings({ ...now, language: 'ja', calm: true });
  assert.deepEqual([root.lang, languages.value, languages.options.length, tabs[0].textContent, $('#house').textContent], ['ja', 'ja', 5, said('ja').words.settings.cats, said('ja').words.settings.house]);
  assert.ok(on().includes('calm'));

  heard.settings({ ...now, news: true, newer: '10.0.1' });
  assert.ok(on().includes('news') && there().includes('newer'), 'there is a newer version');
  assert.equal($('[data-newer]').textContent, said('ja').words.settings.newer.replace('{n}', '10.0.1'));
  heard.settings(now);
  assert.ok(!on().includes('news') && !there().includes('newer'));

  now.login = true;
  assert.ok(!on().includes('login'), 'it was turned on in the settings of the system');
  own.fire('focus');
  await settle();
  assert.ok(on().includes('login'), 'which shows when somebody comes back');

  // Where the keyboard is shows as long as that is what is used.
  own.fire('keydown', { key: 'ArrowRight' });
  assert.ok(root.classes.has('keys'));
  own.fire('pointerdown');
  assert.ok(!root.classes.has('keys'));
}

{ // Who lives here: all of them along the wall, and one of them in front. What is changed about it is asked of the strip, which says who there is and how they are.
  const { $, $$, asked, heard, own, page, context, doc } = await opens('profiles', 'en');
  const words = said('en').words;
  const names = () => $$('#cats label').map((el) => el.textContent);
  const faces = () => $$('#cats i').map((el) => drawn(el, context));
  const chosen = () => ['cat', 'coat', 'age', 'nature'].map((what) => $$(`input[name="${what}"]`).find((each) => each.checked)?.value);
  const pick = (what, value) => $$(`input[name="${what}"]`).find((each) => each.value === value);
  assert.ok($('#one').hidden && $('#none').hidden && names().length === 0, 'nothing is said before the strip has said something');
  heard.family({ cats: [], full: false });
  assert.ok(!$('#none').hidden && $('#one').hidden, 'nobody lives here yet');
  heard.family({ cats: [FIRST, SECOND], full: false });
  assert.ok($('#none').hidden && !$('#one').hidden);
  assert.deepEqual([names(), faces()], [['Mochi', 'Snowy'], ['sit-tabby', 'sleep-whitekit']], 'who is not out sleeps');
  assert.deepEqual($$('#cats input').map((el) => el.ariaLabel), ['Mochi, Working', 'Snowy']);
  assert.deepEqual(chosen(), ['c1', 'tabby', 'grown', 'tease']);
  const looks = () => [$('#called').value, $('#at').textContent, $('#since').textContent, $('#hearts').ariaLabel, $$('#hearts .full').length, $('#does').textContent];
  assert.deepEqual(looks(), ['Mochi', 'Working', 'Days together: 12', 'Hearts: 2', 2, words.menu['tease-does']]);
  const coats = (kit) => ['tabby', 'calico', 'cheese', 'tuxedo', 'black', 'gray', 'white'].map((coat) => `loaf-${coat}${kit}`);
  assert.deepEqual($$('#coats i').map((el) => drawn(el, context)), coats(''));
  assert.deepEqual($$('#coats label').map((el) => el.textContent), ['tabby', 'calico', 'cheese', 'tuxedo', 'black', 'gray', 'white'].map((coat) => words.menu[coat]));
  // Each coat was drawn on its own, but among those that lie the same way none is smaller than the rest: the calico was, by a tenth.
  for (const alike of [coats(''), coats('kit'), ['sleep-calico', 'sleep-cheese']]) {
    const wide = alike.map((name) => context.STILLS[name][2]);
    assert.ok(Math.max(...wide) < 1.08 * Math.min(...wide), `${alike}: ${wide}`);
  }

  // Another one.
  pick('cat', 'c4').takes();
  assert.deepEqual([looks(), chosen()], [['Snowy', '', 'Days together: 1', 'Hearts: 0', 0, words.menu['neatnik-kit-does']], ['c4', 'white', 'kitten', 'neatnik']]);
  assert.deepEqual($$('#coats i').map((el) => drawn(el, context)), coats('kit'), 'the coats are those of kittens');
  pick('coat', 'gray').takes();
  pick('nature', 'rascal').takes();
  pick('age', 'grown').takes();
  assert.deepEqual(asked.splice(0), [['coat', 'gray'], ['nature', 'rascal'], ['age', 'grown']].map(([what, to]) => ({ id: 'c4', what, to })));
  heard.family({ cats: [FIRST, { ...SECOND, coat: 'gray', nature: 'rascal', kit: false, at: 'out' }], full: false });
  assert.deepEqual([chosen(), looks()[1], faces()[1]], [['c4', 'gray', 'grown', 'rascal'], 'On screen', 'sit-gray']);
  heard.family({ cats: [FIRST, SECOND], full: false });
  heard.family({ cats: [FIRST, { ...SECOND, aide: true }], full: false });
  assert.ok($$('#ages input').every((el) => el.disabled) && $$('#coats input').every((el) => !el.disabled), 'an agent of another one is always small');
  heard.family({ cats: [FIRST, SECOND], full: false });
  pick('cat', 'c1').takes();

  // A name. What the strip says is what is shown, but for a name somebody is just writing.
  const called = $('#called');
  const told = () => asked.splice(0).map(({ id, what, to }) => `${id} ${what} ${to}`);
  const key = (name, more) => called.fire('keydown', { key: name, ...more });
  called.focus();
  called.writes('Be');
  called.writes('Bean');
  assert.deepEqual(told(), ['c1 name Be', 'c1 name Bean'], 'with every letter: the window may be closed before anybody leaves the field');
  heard.family({ cats: [{ ...FIRST, name: 'Bean', hearts: 3 }, SECOND], full: false });
  assert.deepEqual([called.value, names()[0], $('#hearts').ariaLabel], ['Bean', 'Bean', 'Hearts: 3']);
  called.writes('Bea');
  heard.family({ cats: [{ ...FIRST, name: 'Bean' }, SECOND], full: false });
  assert.equal(called.value, 'Bea', 'it is not taken out of the hand of who writes');
  key('Enter', { isComposing: true });
  assert.equal(El.focused, called, 'that was the end of a syllable');
  key('Escape');
  assert.deepEqual([called.value, El.focused, told().at(-1)], ['Mochi', null, 'c1 name Mochi'], 'the one it had before');
  heard.family({ cats: [FIRST, SECOND], full: false });
  called.focus();
  key('Escape');
  assert.deepEqual([called.value, told()], ['Mochi', []], 'nothing was written');
  called.focus();
  called.writes('');
  assert.deepEqual(told(), [], 'with nothing in it it is about to get another one');
  called.blur();
  assert.deepEqual(told(), ['c1 name '], 'it is left so, and the strip finds one');
  heard.family({ cats: [{ ...FIRST, name: 'Bo' }, SECOND], full: false });
  assert.equal(called.value, 'Bo');
  called.focus();
  called.writes('Boo');
  pick('cat', 'c4').takes();
  assert.deepEqual([told().every((each) => each === 'c1 name Boo'), called.value], [true, 'Snowy'], 'somebody goes to another one, and it is told of the one it was written for');
  // A name that was written in and put back by hand did not change, and the one before is not given to the next cat.
  heard.family({ cats: [FIRST, SECOND], full: false });
  pick('cat', 'c1').takes();
  called.focus();
  called.writes('Mochii');
  called.writes('Mochi');
  pick('cat', 'c4').takes();
  called.focus();
  called.writes('Snowyy');
  told();
  key('Escape');
  assert.deepEqual([called.value, told().every((each) => each === 'c4 name Snowy')], ['Snowy', true]);
  heard.family({ cats: [{ ...FIRST, name: '' }, SECOND], full: false });
  assert.deepEqual([$$('#cats input')[0].ariaLabel, names()[0]], ['Tabby, Working', 'Tabby'], 'one without a name is called by its coat');
  pick('cat', 'c1').takes();
  called.focus();
  called.writes('T');
  called.writes('');
  assert.deepEqual(told(), ['c1 name T', 'c1 name '], 'it had none, and that is told too');
  key('Escape');
  assert.deepEqual([called.value, told()], ['', ['c1 name ']]);
  heard.family({ cats: [FIRST, SECOND], full: false });

  // An Enter that ends a syllable, or a choice of characters, is not yet for the field.
  called.focus();
  key('Enter', { isComposing: true });
  key('Enter', { keyCode: 229 });
  assert.equal(El.focused, called);
  key('Enter', { keyCode: 13 });
  assert.equal(El.focused, null);

  // One that is fond of you leaves only when that is said twice, any other at once. The keyboard goes to the next one.
  const [ends, sure] = [$('#rest'), $('#asked')];
  $('#leave').click();
  assert.ok(ends.hidden && !sure.hidden && El.focused === $('#no') && asked.length === 0 && sure.textContent.includes('hearts will be gone'));
  $('#no').click();
  assert.ok(!ends.hidden && sure.hidden && El.focused === $('#leave'));
  $('#leave').click();
  sure.fire('keydown', { key: 'Escape' });
  assert.ok(sure.hidden && asked.length === 0);
  $('#leave').click();
  pick('cat', 'c4').takes();
  assert.ok(sure.hidden && !ends.hidden, 'that was about the other one');
  pick('cat', 'c1').takes();
  $('#leave').click();
  $('#yes').click(2);
  assert.deepEqual([asked.length, sure.hidden], [0, false], 'a double click on the one does not say yes to the question that comes there');
  $('#yes').click();
  $('#leave').click(2);
  assert.deepEqual([asked.splice(0), chosen()[0], sure.hidden, ends.hidden], [[{ id: 'c1', what: 'leave', to: '' }], 'c4', true, false], 'and the next one stays');
  assert.equal(El.focused, called, 'the wall is about to go, and the keyboard is not to go with it');
  El.focused = null;
  heard.family({ cats: [SECOND], full: false });
  assert.deepEqual([names(), called.value, $('#cats').hidden, doc.body.className], [['Snowy'], 'Snowy', true, 'alone'], 'one that is alone does not sit along the wall as well');
  $('#leave').click();
  assert.deepEqual(asked.splice(0), [{ id: 'c4', what: 'leave', to: '' }]);
  assert.equal(El.focused, $('#add'));
  heard.family({ cats: [], full: false });
  heard.family({ cats: [FIRST, SECOND, { ...SECOND, id: 'c6', name: 'Pip' }], full: false });
  pick('cat', 'c4').takes();
  $('#leave').click();
  assert.deepEqual([asked.splice(0)[0].id, El.focused === pick('cat', 'c6')], ['c4', true], 'of three, two are still along the wall');
  heard.family({ cats: [], full: false });
  assert.ok($('#one').hidden && !$('#none').hidden && $('#stage').kids.length === 0, 'and nobody is left');

  // There is room for all of them: up to ten side by side, and more than that in two rows.
  const wide = () => $$('#cats i').reduce((all, el) => all + parseFloat(el.style.width) + 28, 0);
  for (const many of [1, 2, 7, 10, 11, 19, 20]) {
    heard.family({ cats: Array.from({ length: many }, (_, i) => ({ ...FIRST, id: `m${i}`, name: `No ${i}`, coat: i % 2 ? 'cheese' : 'black', kit: i % 3 === 0, at: i % 4 ? '' : 'out' })), full: many === 20 });
    assert.equal(doc.body.className, many === 1 ? 'alone' : many > 10 ? 'two' : '');
    assert.ok(many > 10 ? Number($('#cats').style['--half']) === Math.ceil(many / 2) : wide() <= 673, `${many} of them take ${wide()} points`);
  }
  heard.family({ cats: [], full: false });

  // One more: it is named first. With as many as can live here there is no asking.
  $('#add').click();
  $('#add').click(2);
  assert.deepEqual(asked.splice(0), [{ id: '', what: 'add', to: '' }]);
  heard.family({ cats: [SECOND, { ...FIRST, id: 'c5' }], full: true });
  assert.ok(El.focused === called && El.selected === called && called.value === 'Mochi' && chosen()[0] === 'c5' && $('#add').disabled && !$('#full').hidden);

  // Asked for in a cat's menu while the window is there: it shows that one, once.
  own.lives = HOME('c4');
  heard.about();
  await settle();
  assert.deepEqual([chosen()[0], El.focused], ['c4', called]);
  El.focused = null;
  own.lives = HOME();
  heard.words(said('ko'));
  assert.equal(El.focused, null);
  assert.deepEqual([$('#since').textContent, $('#natures').kids[0].textContent, $('#coats').kids[0].textContent], ['함께한 지 1일', '요망이', '고등어']);
  assert.ok(page.heard.visibilitychange, 'nothing moves in a window that cannot be seen');
}

{ // Asked for in a cat's menu while the window is not there: it opens with that one, and all there is to say about it.
  const early = await opens('profiles', 'en', {}, HOME('c4'));
  assert.ok(early.shown[0].includes('Days together: 1') && early.$('#called').value === 'Snowy' && El.focused === early.$('#called'), 'it is there before the window is');
  assert.ok(early.shown[0].includes(said('en').words.menu['neatnik-kit-does']));
  El.focused = null;
}

{ // The one that is looked at does what is in its nature, and only its films are kept.
  const { $, heard, now, passes, let_go, context, own, page, doc } = await opens('profiles', 'en', {}, HOME());
  const box = $('#stage');
  const pics = () => box.querySelectorAll('img').map((img) => img.src);
  const [actor, frame] = [() => box.kids[0].style.transform, () => box.querySelectorAll('.pic').find((el) => !el.hidden).kids[0].style.transform];
  const cat = (more) => heard.family({ cats: [{ ...FIRST, ...more }, SECOND], full: false });
  assert.deepEqual(pics(), ['sprites/tabby-rump-flow.webp']);
  assert.ok(!box.classes.has('kit'));
  const first = frame();
  await passes(500);
  assert.equal(frame(), first, 'it sits there for a moment');
  const seen = new Set();
  for (let t = 0; t < 4000; t += 50) {
    await passes(50);
    seen.add(frame());
  }
  assert.ok(seen.size > 40, `${seen.size} pictures of it were shown`);

  // Another nature, another film. It comes only with its picture, and the one before stays until then.
  const waits = [];
  own.reads = () => new Promise((done) => waits.push(done));
  const arrive = async () => {
    for (const done of waits.splice(0).reverse()) {
      done();
      await settle();
    }
  };
  cat({ nature: 'rascal' });
  await settle();
  assert.deepEqual(pics(), ['sprites/tabby-rump-flow.webp'], 'it is not read yet');
  await arrive();
  assert.equal(pics()[0], 'sprites/tabby-crab-flow.webp');
  // Whoever goes through them quickly sees the last one.
  cat({ nature: 'lookout' });
  cat({ nature: 'neatnik' });
  await settle();
  await arrive();
  assert.equal(pics()[0], 'sprites/tabby-leg-flow.webp');
  own.reads = null;

  // It hops to the side, and turns round before it comes back.
  cat({ nature: 'rascal' });
  await settle();
  const sides = new Set();
  let far = 0;
  for (let t = 0; t < 20_000; t += 50) {
    await passes(50);
    const [, x, side] = /translateX\((-?[\d.]+)px\) scaleX\((-?1)\)/.exec(actor());
    sides.add(side);
    far = Math.max(far, Math.abs(x));
  }
  assert.ok(sides.size === 2 && far > 10 && far < 60, `both ways, and ${far} points from the middle at most`);

  // A dyed one: what was made for it is let go of when somebody else is there.
  cat({ coat: 'black', nature: 'rascal' });
  await settle();
  assert.deepEqual([pics()[0], let_go], ['blob:black tuxedo-crab-flow', []]);
  const black = pics();
  cat({ coat: 'gray', nature: 'rascal' });
  await settle();
  assert.deepEqual([pics()[0], let_go], ['blob:gray tuxedo-crab-flow', black]);
  cat({ kit: true, nature: 'tease' });
  await settle();
  assert.ok(box.classes.has('kit') && pics()[0] === 'sprites/tabbykit-rump-flow.webp' && let_go.length === 2 * black.length);

  // Every nature has a film for every coat and age.
  for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo', 'black', 'gray', 'white']) for (const kit of [false, true]) for (const nature of ['tease', 'lovebug', 'lookout', 'rascal', 'lounger', 'neatnik']) {
    cat({ coat, kit, nature });
    await settle();
    const [{ src }] = box.querySelectorAll('img');
    assert.ok(src.startsWith('blob:') || fs.existsSync(new URL(src, import.meta.url)), `${coat} ${kit} ${nature}: ${src}`);
    await passes(3000);
    assert.ok(box.querySelectorAll('.pic').filter((el) => !el.hidden).length === 1);
  }

  // Less movement: it holds still in the frame that says what it is like. So it does while nobody can see the window.
  cat({ nature: 'tease' });
  await settle();
  heard.settings({ ...now, calm: true });
  const held = frame();
  await passes(10_000);
  assert.ok(frame() === held && held !== first, 'as it looks round');
  // What a nature is like shows in that frame too: none of them is only a cat that is about to begin.
  for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo', 'gray']) for (const kit of [false, true]) for (const nature of ['tease', 'lovebug', 'lookout', 'rascal', 'lounger', 'neatnik']) {
    cat({ coat, kit, nature });
    await settle();
    const begins = !box.querySelectorAll('.pic')[0].hidden && /translate\(-?0px, -?0px\)/.test(frame());
    assert.ok(!begins && /translateX\(-?0\.0px\)/.test(actor()), `${coat} ${kit} ${nature}: ${frame()} ${actor()}`);
  }
  cat({ nature: 'tease' });
  await settle();
  heard.settings(now);
  await passes(1500);
  assert.notEqual(frame(), held);
  const midst = frame();
  heard.settings({ ...now });
  assert.ok(frame() === midst && midst !== first, 'somebody turned to the window, and it goes on with what it does');
  doc.hidden = true;
  page.fire('visibilitychange');
  const left = frame();
  await passes(10_000);
  assert.equal(frame(), left);
  doc.hidden = false;
  page.fire('visibilitychange');
  await passes(1500);
  assert.notEqual(frame(), left, 'and goes on');
  assert.ok(context.acts('cheese-greet-flow').at(-1).far > 0, 'one that is fond of you comes nearer');
}

{ // On a screen with more pixels to the point it stands there in films that have more of them, and all else is as moves.js says of those of the strip.
  const { $, heard, context, let_go, own, sight } = await opens('profiles', 'en', {}, HOME(), { fine: true });
  const pics = () => $('#stage').querySelectorAll('img').map((img) => img.src);
  const cat = async (more) => {
    heard.family({ cats: [{ ...FIRST, ...more }, SECOND], full: false });
    await settle();
  };
  const goes = async (fine) => {
    sight.fine = fine;
    for (const does of sight.changes) does();
    await settle();
  };
  assert.deepEqual(pics(), ['large/tabby-rump-flow.webp']);
  const films = new Set();
  for (const coat of ['tabby', 'calico', 'cheese', 'tuxedo', 'black', 'gray', 'white']) for (const kit of [false, true]) for (const nature of ['tease', 'lovebug', 'lookout', 'rascal', 'lounger', 'neatnik']) {
    await cat({ coat, kit, nature });
    for (const src of pics()) {
      const [, dye, film] = /^(?:blob:(\w+) large\/|large\/(?=.+\.webp$))([\w-]+)(?:\.webp)?$/.exec(src);
      assert.ok(dye ? dye === coat && film.startsWith('tuxedo') : film.startsWith(`${coat}${kit ? 'kit' : ''}-`), `${coat} ${kit} ${nature}: ${src}`);
      films.add(film);
    }
  }
  assert.ok(films.size > 50 && [...films].some((film) => film.endsWith('-end')), 'and what follows on a film too');
  for (const film of films) {
    const data = fs.readFileSync(new URL(`large/${film}.webp`, import.meta.url)); // made by tools/large.py
    const { w, h, cols, n } = context.MOVES[film];
    assert.deepEqual([data.toString('latin1', 12, 16), data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1], ['VP8X', 2 * w * cols, 2 * h * Math.ceil(n / cols)], film);
  }
  assert.deepEqual(fs.readdirSync(new URL('large', import.meta.url)).filter((name) => name.endsWith('.webp')).sort(), [...films].map((film) => `${film}.webp`).sort(), 'and no other is carried along');

  // One that cannot be read: the one of the strip stands there, and nothing is held for the other.
  own.reads = (src) => (src.includes('large/') ? Promise.reject(new Error('not there')) : Promise.resolve());
  await cat({ nature: 'rascal' });
  assert.deepEqual(pics(), ['sprites/tabby-crab-flow.webp', 'sprites/tabby-crab-flow-end.webp']);
  let_go.length = 0;
  await cat({ coat: 'black', nature: 'tease' });
  assert.deepEqual([pics(), let_go], [['blob:black tuxedo-rump-flow'], ['blob:black large/tuxedo-rump-flow']]);
  own.reads = null;

  // Whoever is chosen is dyed next, and not after all those that were only gone past.
  const next = [];
  context.hurries = (film) => next.push(film);
  await cat({ coat: 'gray', nature: 'rascal' });
  assert.deepEqual(next, ['gray-crab-flow', 'gray-crab-flow-end']);

  // The window goes to another screen and back.
  await cat({ nature: 'tease' });
  await goes(false);
  assert.deepEqual(pics(), ['sprites/tabby-rump-flow.webp']);
  await goes(true);
  assert.deepEqual(pics(), ['large/tabby-rump-flow.webp']);
  heard.family({ cats: [], full: false });
  await goes(false);
  assert.deepEqual(pics(), [], 'nobody is here');
}

{ // A strip with more pixels is dyed as the one of the strip is: what is counted in pixels there is counted in more of them. A whisker in dark fur is
  // no patch of pale fur in the one or the other, and the line round a white cat is a pixel wide, with a softer one inside of it.
  const { context } = await opens('profiles', 'en', {}, HOME());
  const [w, h] = [64, 48];
  const inDye = (coat, by) => {
    const data = new Uint8ClampedArray(4 * w * h * by ** 2);
    const spots = data.length / 4;
    for (let n = 0; n < spots; n++) {
      const [x, y] = [n % (w * by), Math.floor(n / (w * by))].map((each) => Math.floor(each / by));
      if (x < 8 || x >= 56 || y < 8 || y >= 40) continue; // nothing is drawn there
      data.set([...(x >= 40 ? [236, 229, 220] : y === 16 && x >= 12 ? [214, 208, 200] : [40, 38, 36]), 255], 4 * n);
    }
    context.dyes(data, w * by, h * by, vm.runInContext(`DYES.${coat}`, context), new Uint8Array(spots), by);
    return (x, y) => data[4 * (Math.floor(y * by) * w * by + Math.floor(x * by))]; // how red it is, which here goes by how light
  };
  for (const coat of ['black', 'gray', 'white']) {
    const [small, large] = [inDye(coat, 1), inDye(coat, 2)];
    for (const [what, x, y] of [['the whisker', 20, 16], ['dark fur', 20, 30], ['pale fur', 50, 24]]) {
      assert.ok(Math.abs(small(x, y) - large(x, y)) <= 4, `${what} of a ${coat} one: ${small(x, y)} and ${large(x, y)}`);
    }
  }
  const line = inDye('white', 2);
  assert.ok(line(8, 30) < line(8.5, 30) - 40 && line(8.5, 30) < line(12, 30), `${[8, 8.5, 9, 9.5, 10, 12].map((x) => line(x, 30))}`);

  // It is another picture than the small one, and kept under a name of its own.
  const asked = [];
  const strips = { window: { MOVES: {} }, OffscreenCanvas: class {}, URL: { createObjectURL: ({ of }) => `blob:${of}` }, setTimeout: () => 0, clearTimeout() {} };
  const later = vm.createContext({ ...strips, tells: (...one) => (asked.push(one), { of: `${one[2]}/${one[1]}`, size: 1 }) });
  vm.runInContext(`${read('dye.js')}\ntints = async (...one) => vatted(filed(...one), tells(...one));`, later);
  for (const how of ["'black', 'tuxedo-a'", "'black', 'tuxedo-a', 'large'", "'black', 'tuxedo-a'", "'black', 'tuxedo-a', 'large'"]) {
    assert.equal(await vm.runInContext(`dyed(${how})`, later), how.includes('large') ? 'blob:large/tuxedo-a' : 'blob:sprites/tuxedo-a');
  }
  assert.deepEqual(asked, [['black', 'tuxedo-a', 'sprites'], ['black', 'tuxedo-a', 'large']], 'each is dyed once');
}

{ // An old web view cannot dye: the one that the coat is dyed from stands there, as on the strip.
  const { $, heard } = await opens('profiles', 'en', {}, HOME(), { dyes: false });
  for (const [coat, kit, src] of [['black', false, 'tuxedo-rump-flow'], ['white', true, 'tuxedokit-rump-flow'], ['calico', false, 'calico-rump-flow']]) {
    heard.family({ cats: [{ ...FIRST, coat, kit }, SECOND], full: false });
    await settle();
    assert.equal($('#stage').querySelectorAll('img')[0].src, `sprites/${src}.webp`);
  }
  assert.deepEqual($('#coats').kids.map((each) => each.kids[0].value), ['tabby', 'calico', 'cheese', 'tuxedo'], 'and none is offered that it cannot make');
}

{ // The web view's own menu comes up only where somebody writes.
  const { $, own } = await opens('profiles', 'en', {}, HOME());
  const stopped = (target) => {
    let stops = false;
    own.fire('contextmenu', { target, preventDefault: () => (stops = true) });
    return stops;
  };
  assert.deepEqual([$('#called'), $('#leave'), $('#stage'), $('#cats input')].map(stopped), [false, true, true, true]);
}

{ // Which screen: nothing is asked with one, and with more there are those that are there, whenever one comes or goes.
  const { $, asked, heard, now } = await opens('settings', 'en');
  const [row, one] = [$('[data-when="screens"]'), $('[data-one="screen"]')];
  const there = () => one.options.map((each) => [each.value, each.textContent]);
  const main = ['main', said('en').words.settings['screen-main']];
  assert.deepEqual([row.hidden, there()], [true, [main]]);
  heard.settings({ ...now, screens: [['a1', 'Built in'], ['b2', 'Wide']], screen: 'b2' });
  assert.deepEqual([row.hidden, one.value, there()], [false, 'b2', [main, ['a1', 'Built in'], ['b2', 'Wide']]]);
  const kids = [...one.options];
  heard.settings({ ...now, screens: [['a1', 'Built in'], ['b2', 'Wide']], screen: 'b2', calm: true });
  assert.ok(one.options.every((each, i) => each === kids[i]), 'the list is left alone while it says the same');
  assert.ok($('[data-when="away"]').hidden);
  heard.settings({ ...now, screens: [['a1', 'Built in'], ['b2', 'Wide']], screen: 'b2', away: true });
  assert.ok(one.value === 'b2' && !$('[data-when="away"]').hidden, 'it was unplugged');
  heard.settings({ ...now, screens: [['c3', 'Tall'], ['b2', 'Wide']], screen: 'b2' });
  assert.deepEqual([one.value, there()], ['b2', [main, ['c3', 'Tall'], ['b2', 'Wide']]], 'another one is there');
  one.value = 'c3';
  one.fire('change');
  assert.deepEqual(asked, ['screen-c3']);
  heard.settings(now);
  assert.deepEqual([row.hidden, one.value, there()], [true, 'main', [main]]);
}

{ // The keys that lead to who waits: none at first, then those that are pressed while the other side waits for some.
  const { $, $$, asked, heard, now, own } = await opens('settings', 'en');
  const { settings } = said('en').words;
  const [set, off, why] = [$('[data-keys]'), $('[data-pick="keys-off"]'), $('[data-keys-why]')];
  const press = (code, more = {}) => {
    let kept = true;
    own.fire('keydown', { code, key: code.replace('Key', '').toLowerCase(), keyCode: code.charCodeAt(3), repeat: false, preventDefault: () => (kept = false), ...more });
    return [kept, ...asked.splice(0)];
  };
  assert.deepEqual([set.textContent, off.hidden, why.textContent], [settings['keys-set'], true, settings['keys-why']]);
  assert.deepEqual(press('KeyJ', { ctrlKey: true, altKey: true }), [true], 'nobody waits for keys');

  heard.settings({ ...now, listens: true });
  assert.deepEqual([set.textContent, off.hidden, why.textContent], [settings['keys-press'], true, settings['keys-hint']]);
  assert.deepEqual(press('ControlLeft', { key: 'Control', ctrlKey: true }), [false], 'there is more to come');
  assert.deepEqual(press('KeyJ', { ctrlKey: true, altKey: true }), [false, 'keys-ctrl+alt+KeyJ+74']);
  assert.deepEqual(press('KeyJ', { ctrlKey: true, altKey: true, repeat: true }), [false], 'they are still down');
  assert.deepEqual(press('F5', { shiftKey: true, metaKey: true, keyCode: 116 }), [false, 'keys-shift+meta+F5+116']);
  assert.deepEqual(press('Tab', { keyCode: 9 }), [false, 'keys-Tab+9'], 'the other side says what is wrong with it');
  assert.deepEqual(press('Escape', { ctrlKey: true, keyCode: 27 }), [false, 'keys-ctrl+Escape+27']);
  assert.deepEqual(press('Escape', { keyCode: 27 }), [false, 'keys-back']);
  $$('[role="tab"]')[4].click();
  assert.deepEqual(asked.splice(0), ['keys-back'], 'what is said about the keys is out of sight then');
  $$('[role="tab"]')[1].click();
  asked.splice(0);

  heard.settings({ ...now, listens: true, refused: 'taken' });
  assert.deepEqual([set.textContent, why.textContent], [settings['keys-press'], settings['keys-taken']], 'and others are waited for');
  heard.settings({ ...now, keys: '⌃⌥J' });
  assert.deepEqual([set.textContent, off.hidden, why.textContent], ['⌃⌥J', false, settings['keys-why']]);
  assert.deepEqual(press('KeyK', { metaKey: true }), [true]);
  heard.settings({ ...now, keys: '⌃⌥J', refused: 'taken' });
  assert.deepEqual([set.textContent, off.hidden, why.textContent], ['⌃⌥J', false, settings['keys-taken']], 'another app was there first this time');
}

// Whether a cat in a window moves goes by what was chosen in the app, as on the strip. The computer is asked only before the
// strip has said it.
for (const [calm, moves] of [[false, true], [true, false], [null, false]]) {
  const help = await opens('help', 'en', { calm }, null, { less: true });
  const at = () => help.$$('[data-film]').map((el) => el.style.backgroundPosition).join();
  const first = at();
  for (let i = 0; i < 30; i++) help.ticks[0]();
  assert.equal(at() !== first, moves, `in the help, with ${calm}`);
  const cats = await opens('profiles', 'en', { calm }, HOME(), { less: true });
  await cats.passes(1500);
  const frame = () => cats.$('#stage').querySelectorAll('img')[0].style.transform;
  const begins = frame();
  await cats.passes(1500);
  assert.equal(frame() !== begins, moves, `in front in the window of the cats, with ${calm}`);
  const hello = (await opens('first', 'en', { calm }, null, { less: true })).context.introduces.hello();
  assert.equal(hello.calm, !moves, `in the introduction, with ${calm}`);
}

{ // The cats of the help move until they are to hold still.
  const { $$, heard, now, ticks } = await opens('help', 'ko');
  const at = () => $$('[data-film]').map((el) => el.style.backgroundPosition);
  const first = at();
  assert.equal(first.length, 6);
  for (let i = 0; i < 30; i++) ticks[0]();
  const moved = at();
  assert.ok(moved.filter((each, i) => each !== first[i]).length >= 5);
  heard.settings({ ...now, calm: true });
  for (let i = 0; i < 30; i++) ticks[0]();
  assert.deepEqual(at(), moved);
}

{ // The introduction, from one step to the next and back; what is tried in the last one is ticked off.
  const { $, $$, asked, heard, strip, context, now } = await opens('first', 'ko');
  const step = () => $$('main section').findIndex((each) => !each.hidden);
  const paws = () => $$('.steps svg').filter((paw) => paw.classList.contains('gone')).length;
  const states = (all = context.introduces.sessions()) => Array.from(all, (each) => each.state);
  assert.deepEqual([step(), paws(), $('#back').disabled, $('#skip').disabled, states()], [0, 1, true, false, ['work', 'work']]);
  assert.equal($('iframe').src, 'try.html');
  context.introduces.tried('click');
  for (const [what, why] of [['login', 'it does not open by itself'], ['news', 'nobody is asked for news']]) {
    assert.equal($(`[data-is="${what}"]`).checked, false, `${why} before that is wanted`);
    $(`[data-is="${what}"]`).fire('change');
    assert.deepEqual(asked.splice(0), [what]);
  }
  $('#next').click();
  assert.equal($('#tools-why').textContent, said('ko').words.first['tools-why']);
  assert.deepEqual($$('main input').filter((box) => box.checked).map((box) => box.dataset.is), ['claude', 'opencode'], 'the ones that were found');
  heard.settings({ ...now, found: [], calm: true });
  assert.deepEqual(strip.at(-1), ['calm', true], 'the cats in it hold still from then on');
  assert.equal($('#tools-why').textContent, said('ko').words.first['tools-none']);
  $('#next').click();
  assert.deepEqual([step(), paws(), strip.at(-1)[0], states(strip.at(-1)[1])], [2, 3, 'cats', ['wait', 'work']], 'one of the two asks now');
  assert.equal(El.focused.dataset.say, 'help.yellow', 'which is read out');
  heard.words(said('en'));
  assert.deepEqual([strip.at(-1)[0], strip.at(-1)[1].lang, step()], ['words', 'en', 2], 'the cats speak the other language too');
  $('#back').click();
  assert.deepEqual([step(), states()], [1, ['work', 'work']]);
  $('#next').click();
  $('#next').click();
  const done = () => $$('[data-try]').filter((each) => each.classList.contains('done')).map((each) => each.dataset.try);
  assert.deepEqual([step(), done(), $('#skip').disabled, $('#next').textContent], [3, [], true, 'Start'], 'what was done before does not count');
  for (const what of ['drag', 'click', 'right']) context.introduces.tried(what);
  assert.deepEqual(done(), ['click', 'drag', 'right']);
  assert.deepEqual(asked, []);
  $('#next').click();
  assert.deepEqual(asked, ['shut']);
}

{ // It can be left at any time.
  for (const leaves of [({ $ }) => $('#skip').click(), ({ own }) => own.fire('keydown', { key: 'Escape' })]) {
    const page = await opens('first', 'en');
    leaves(page);
    assert.deepEqual(page.asked, ['shut']);
  }
}

{ // However large a window is made, what belongs together in it keeps together in the middle, as wide as the window opens.
  const main = (name) => read(`${name}.css`).match(/^main \{([^}]*)\}/m)[1];
  for (const [name, wide] of [['settings', 680], ['help', 680], ['profiles', 720]]) assert.match(main(name), new RegExp(`max-width: ${wide}px;\\s*margin: 0 auto;`), name);
  // In the introduction that is what is beside the words and the buttons, for the words scroll and the strip over them is as wide as the window.
  const css = read('first.css');
  const [least, off] = (css.match(/--side: max\((\d+)px, 50% - (\d+)px\);/) ?? []).slice(1).map(Number);
  assert.deepEqual([400, 520, 3008].map((wide) => Math.max(least, wide / 2 - off)), [24, 24, 24 + (3008 - 520) / 2]);
  for (const part of ['main', 'footer']) assert.match(css, new RegExp(`^${part} \\{[^}]*padding: \\d+px var\\(--side\\) `, 'm'), part);
}

{ // Its strip runs all that the strip of the app runs, keeps nothing where that keeps its own, and never asks the app.
  const scripts = [...read('index.html').matchAll(/src="([\w/]+)\.js"/g)].map(([, name]) => name);
  const added = [];
  const theirs = { getItem: () => assert.fail('that is what the strip on the desktop kept'), setItem: () => assert.fail('that is what the strip on the desktop keeps') };
  const tried = [];
  const [own, root] = [new El('window'), new El('html')];
  const introduces = { hello: () => 'hello', sessions: () => [], tried: (what) => tried.push(what), shut: () => tried.push('shut') };
  const context = vm.createContext({
    document: { body: { append: (el) => added.push(el) }, createElement: () => ({}), documentElement: root },
    parent: { introduces },
    menu: null,
    rod: null,
    addEventListener: (...args) => own.addEventListener(...args),
    localStorage: theirs,
  });
  context.window = context;
  const before = Object.keys(context);
  vm.runInContext(read('try.js'), context);
  assert.deepEqual(added.map((el) => el.src), scripts.map((name) => `${name}.js`), 'the same scripts in the same order as in index.html');
  assert.ok(added.every((el) => el.async === false));
  assert.deepEqual(Object.keys(context).filter((name) => !before.includes(name)), ['PURRLORD'], 'any other name here could be one of the strip, which would take its place');
  const kept = context.window.localStorage;
  assert.deepEqual(JSON.parse(kept.getItem('family')).who, { a: 'c1', b: 'c2' });
  kept.setItem('fond', '{}');
  assert.equal(kept.getItem('fond'), '{}');
  const { invoke } = context.PURRLORD.core;
  assert.equal(await invoke('hello'), 'hello');
  assert.equal(await invoke('go', { id: 'a' }), '');
  await invoke('grab', { on: true, carrying: false });
  await invoke('note', { text: JSON.stringify({ put: 'a' }) });
  assert.deepEqual(tried, ['click']);
  await invoke('grab', { on: true, carrying: true });
  await invoke('note', { text: JSON.stringify({ ask: 'a', on: true }) });
  assert.deepEqual(tried, ['click', 'drag', 'right']);
  const [points, cats] = [[], []];
  introduces.tells('cats', ['too early']);
  await context.PURRLORD.event.listen('point', ({ payload }) => points.push(payload));
  await context.PURRLORD.event.listen('cats', ({ payload }) => cats.push(payload));
  introduces.tells('cats', ['a', 'b']);
  assert.deepEqual(cats, [['a', 'b']], 'the page around it says what the sessions do, and the strip hears it');
  own.fire('pointermove', { clientX: 3, clientY: 4 });
  root.fire('pointerleave', {});
  assert.deepEqual(points.map((at) => at && [at.x, at.y]), [[3, 4], null], 'the pointer went out');
  context.menu = {};
  own.fire('keydown', { key: 'Escape' });
  assert.equal(tried.length, 3, 'that is for the menu');
  context.menu = null;
  own.fire('keydown', { key: 'Escape' });
  assert.equal(tried.at(-1), 'shut', 'and the next is for the window');
}
