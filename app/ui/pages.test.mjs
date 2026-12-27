// Runs with test.mjs, or alone: node app/ui/pages.test.mjs
// The app's own windows, each read into a made-up page: what its controls ask for and show, in every language, and the
// introduction from its first step to its last.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const said = (lang) => ({ lang, words: JSON.parse(read(`words/${lang}.json`)) });

/* As much of a page as the scripts of the windows ask for: elements with attributes, and a few kinds of selectors. */
class El {
  constructor(tag, attrs = {}, up = null) {
    Object.assign(this, { tag, attrs, up, kids: [], heard: {}, style: {}, text: '', hidden: 'hidden' in attrs, checked: false, disabled: false });
    this.classes = new Set((attrs.class || '').split(' ').filter(Boolean));
    this.classList = { add: (name) => this.classes.add(name), toggle: (name, on) => (on ? this.classes.add(name) : this.classes.delete(name)), contains: (name) => this.classes.has(name) };
    this.dataset = Object.fromEntries(Object.entries(attrs).filter(([key]) => key.startsWith('data-')).map(([key, value]) => [key.slice(5), value]));
    this.value = attrs.value ?? '';
  }
  get textContent() { return this.text + this.kids.map((kid) => kid.textContent).join(''); }
  set textContent(text) { [this.text, this.kids] = [text, []]; }
  get options() { return this.kids; }
  append(...kids) { for (const kid of kids) this.kids.push(Object.assign(kid, { up: this })); }
  get children() { return this.kids; }
  get className() { return [...this.classes].join(' '); }
  set className(names) { this.classes = new Set(names.split(' ').filter(Boolean)); }
  setAttribute(name, value) { this.attrs[name] = value; }
  scrollIntoView() { El.scrolled = this; }
  select() { El.selected = this; }
  blur() { if (El.focused === this) El.focused = null; }
  remove() { this.up.kids = this.up.kids.filter((kid) => kid !== this); }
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
  click() { if (!this.disabled) this.fire('click'); }
  focus() { El.focused = this; this.fire('focus'); }
}

function parse(html) {
  const root = new El('html');
  let up = root;
  for (const [, close, tag, attrs, own, text] of html.replace(/<!.*?>/g, '').matchAll(/<(\/)?(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*(\/)?>|([^<]+)/g)) {
    if (text !== undefined) up.text += text.trim();
    else if (close) up = up.up;
    else {
      const el = new El(tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, key, value]) => [key, value ?? ''])), up);
      up.kids.push(el);
      if (!own && !['meta', 'link', 'input', 'br', 'img'].includes(tag)) up = el;
    }
  }
  assert.equal(up, root, 'every element is closed');
  return root;
}

const settle = () => new Promise((done) => setImmediate(done));

/* Opens a window. `now` is what it hears of the choices; what it asks for is in `asked`. Time goes by with `passes`. */
async function opens(name, lang, more = {}, lives = null) {
  const root = parse(read(`${name}.html`));
  const now = {
    shown: true, tags: 'mine', calm: false, wheel: true, tower: false, bowl: true, basin: false, ring: 'rope', shape: 'old', spread: 'wide', size: 'large', screen: 'main', screens: null, away: false, house: '3', claude: true, codex: false, opencode: true, gemini: false,
    found: ['claude', 'opencode'], wsl: false, linux: false, language: 'system', languages: ['ko', 'en', 'ja', 'zh-Hans'].map((each) => [each, said(each).words.language]), version: '9.9.9', login: false, keys: null, listens: false, refused: null, news: false, newer: null, ...more,
  };
  const [heard, asked, own, ticks, timers, shown] = [{}, [], Object.assign(new El('window'), { lives }), [], [], []];
  const passes = () => {
    for (const [i, does] of timers.entries()) [timers[i] = null, does?.()];
  };
  const strip = [];
  const context = vm.createContext({
    document: { documentElement: root, hidden: false, querySelector: (which) => root.querySelector(which), querySelectorAll: (which) => root.querySelectorAll(which), createElement: (tag) => new El(tag), get activeElement() { return El.focused; }, getElementById: (id) => root.querySelector(`#${id}`), createElement: (tag) => new El(tag) },
    __TAURI__: {
      core: { invoke: async (what, args) => (what === 'words' ? said(lang) : what === 'settings' ? now : what === 'household' ? own.lives?.() : what === 'ready' ? void shown.push(root.textContent) : void asked.push(args?.change ? { ...args.change } : args?.what ?? what)) },
      event: { listen: async (what, hears) => void (heard[what] = (payload) => hears({ payload })) },
    },
    addEventListener: (...args) => own.addEventListener(...args),
    matchMedia: () => ({ matches: false }),
    IntersectionObserver: class { constructor(sees) { this.sees = sees; } observe(target) { this.sees([{ target, isIntersecting: true }]); } },
    Option: function (text, value) { return Object.assign(new El('option', { value }), { text }); },
    setInterval: (does) => ticks.push(does),
    setTimeout: (does) => timers.push(does),
    clearTimeout: (nth) => void (timers[nth - 1] = null),
  });
  context.window = context;
  for (const el of root.querySelectorAll('iframe')) el.contentWindow = { tells: (what, payload) => strip.push([what, payload]) };
  for (const el of root.querySelectorAll('script')) vm.runInContext(read(el.attrs.src), context, { filename: el.attrs.src });
  own.fire('DOMContentLoaded');
  await settle();
  assert.ok(shown.length === 1 && shown[0].length > 40, 'it is shown once, with all its words');
  return { root, heard, asked, now, context, strip, own, ticks, passes, shown, $: (which) => root.querySelector(which), $$: (which) => root.querySelectorAll(which) };
}

for (const lang of ['ko', 'en', 'ja', 'zh-Hans']) for (const name of ['settings', 'help', 'first', 'profiles']) {
  // Nothing in a window is without words, and nothing that can be used is without a name.
  const page = await opens(name, lang);
  assert.equal(page.root.lang, lang);
  for (const el of page.$$('[data-say]')) assert.ok(el.textContent, `${name} in ${lang}: ${el.dataset.say}`);
  for (const el of [...page.$$('button'), ...page.$$('input'), ...page.$$('select')]) {
    const [label, own] = [page.root.all.find((each) => each.tag === 'label' && (each.attrs.for ? each.attrs.for === el.attrs.id : each.all.includes(el))), el.tag === 'button' ? el.textContent : ''];
    assert.ok(label?.textContent || el.ariaLabel || own, `${name} in ${lang}: ${JSON.stringify(el.attrs)} has a name`);
  }
}

{ // The settings show what is so, ask for what they are made to, and speak another language as soon as it is chosen.
  const { $, $$, asked, heard, now, own, root } = await opens('settings', 'en');
  const on = () => $$('[data-is]').filter((box) => box.checked).map((box) => box.dataset.is);
  assert.deepEqual(on(), ['shown', 'wheel', 'bowl', 'claude', 'opencode']);
  assert.deepEqual($$('select').map((one) => one.value), ['system', '3', 'large', 'mine', 'main']);
  assert.deepEqual($$('input[data-one]').filter((one) => one.checked).map((one) => `${one.attrs['data-one']} ${one.value}`), ['wheel rope', 'tower old', 'spread wide']);
  assert.deepEqual($$('[data-when]').map((el) => el.hidden), [true, false, true, true, true, true, true], 'what a piece can look like is there while it is up');
  heard.settings({ ...now, linux: true });
  assert.ok(!$('[data-when="linux"]').hidden, 'there is a WSL');
  assert.deepEqual($$('[data-unless]').filter((el) => !el.hidden).map((el) => el.dataset.unless), ['codex', 'gemini'], 'whose records were not found');
  assert.equal($('[data-version]').textContent, '9.9.9');
  assert.ok($$('[data-sight]').length === 6 && $$('[data-sight]').every((el) => /url\(sprites\/prop-(wheel|tower)/.test(el.kids[0].style.backgroundImage)), 'there is a picture of each');
  const languages = $('[data-one="language"]');
  assert.deepEqual(languages.options.map((each) => [each.value, each.textContent]), [['system', 'Same as system'], ['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh-Hans', '简体中文']]);

  for (const el of $$('[data-pick]')) el.fire(el.tag === 'button' ? 'click' : 'change');
  assert.deepEqual(asked.splice(0), ['login', 'toggle', 'profiles', 'motion', 'keys-off', 'keys-wait', 'wheel', 'tower', 'bowl', 'basin', 'seats', 'tool-claude', 'tool-codex', 'tool-opencode', 'tool-gemini', 'wsl', 'news', 'newer', 'help']);
  languages.value = 'ja';
  for (const one of $$('[data-one]')) one.fire('change');
  assert.deepEqual(asked, ['language-ja', 'house-3', 'size-large', 'tags-mine', 'wheel-new', 'wheel-ears', 'wheel-rope', 'wheel-old', 'tower-new', 'tower-old', 'spread-left', 'spread-center', 'spread-right', 'spread-wide', 'screen-main']);

  heard.words(said('ja'));
  heard.settings({ ...now, language: 'ja', calm: true });
  assert.deepEqual([root.lang, languages.value, languages.options.length, $('h2').textContent], ['ja', 'ja', 5, said('ja').words.choices.things]);
  assert.ok(on().includes('calm'));

  heard.settings({ ...now, news: true, newer: '10.0.1' });
  assert.ok(on().includes('news') && !$('[data-when="newer"]').hidden, 'there is a newer version');
  assert.equal($('[data-newer]').textContent, said('ja').words.settings.newer.replace('{n}', '10.0.1'));
  heard.settings(now);
  assert.ok(!on().includes('news') && $('[data-when="newer"]').hidden);

  now.login = true;
  assert.ok(!on().includes('login'), 'it was turned on in the settings of the system');
  own.fire('focus');
  await settle();
  assert.ok(on().includes('login'), 'which shows when somebody comes back');
}

{ // Who lives here: a row for each, and what is changed in it is asked of the strip. It says who there is and how they are.
  const first = { id: 'c1', name: 'Mochi', coat: 'tabby', kit: false, nature: 'tease', hearts: 2, fond: true, days: 12, at: 'work', aide: false };
  const second = { id: 'c4', name: '', coat: 'white', kit: true, nature: 'neatnik', hearts: 0, fond: false, days: 1, at: '', aide: false };
  const { $, $$, asked, heard, own, passes } = await opens('profiles', 'en');
  assert.ok($$('.cat').length === 0 && $('#none').hidden, 'nothing is said before the strip has said something');
  heard.family({ cats: [], full: false });
  assert.ok(!$('#none').hidden && $('#cats').hidden, 'nobody lives here yet');
  heard.family({ cats: [first, second], full: false });
  assert.ok($('#none').hidden && !$('#cats').hidden);
  const texts = (which) => $$(which).map((el) => el.textContent);
  const picks = () => $$('.cat').map((el) => el.querySelectorAll('select').map((one) => one.value));
  assert.deepEqual([$$('.called').map((el) => el.value), picks()], [['Mochi', ''], [['tabby', 'tease', 'grown'], ['white', 'neatnik', 'kitten']]]);
  assert.deepEqual([texts('.at'), texts('.since'), $$('.face').map((el) => el.className)], [['Working', ''], ['Days together: 12', 'Days together: 1'], ['face tabby', 'face white kitten']]);
  assert.deepEqual($$('.hearts').map((el) => [el.ariaLabel, el.querySelectorAll('.full').length]), [['Hearts: 2', 2], ['Hearts: 0', 0]]);
  assert.deepEqual(texts('.does'), ['tease', 'neatnik'].map((nature) => said('en').words.menu[`${nature}-does`]), 'what comes of its nature');
  for (const el of [...$$('select'), ...$$('.called')]) assert.ok(el.ariaLabel, 'each has a name');

  const [name, coat, nature, age] = [$('.called'), ...$('.cat').querySelectorAll('select')];
  for (const [el, value] of [[name, 'Toast'], [coat, 'gray'], [nature, 'rascal'], [age, 'kitten']]) Object.assign(el, { value }).fire('change');
  assert.deepEqual(asked.splice(0), [['name', 'Toast'], ['coat', 'gray'], ['nature', 'rascal'], ['age', 'kitten']].map(([what, to]) => ({ id: 'c1', what, to })));
  // What the strip says is what is shown, but for a name somebody is just writing.
  name.focus();
  name.value = 'Toa';
  heard.family({ cats: [{ ...first, coat: 'gray' }, second], full: false });
  assert.deepEqual([name.value, picks()[0]], ['Toa', ['gray', 'tease', 'grown']]);
  name.fire('keydown', { key: 'Enter', isComposing: true });
  assert.equal(El.focused, name, 'that was the end of a syllable');
  name.fire('keydown', { key: 'Escape' });
  assert.deepEqual([name.value, El.focused], ['Mochi', null]);
  heard.family({ cats: [{ ...first, aide: true }, second], full: false });
  assert.deepEqual([age.disabled, coat.disabled], [true, false]);
  // It is told while it is written: the window may be closed before anybody leaves the field. Escape takes that back.
  const names = () => asked.splice(0).map(({ id, what, to }) => `${id} ${what} ${to}`);
  const writes = (value) => Object.assign(name, { value }).fire('input');
  name.focus();
  writes('Be');
  writes('Bean');
  assert.deepEqual(names(), [], 'not every letter');
  passes();
  assert.deepEqual(names(), ['c1 name Bean']);
  heard.family({ cats: [{ ...first, name: 'Bean' }, second], full: false });
  writes('');
  passes();
  assert.deepEqual(names(), [], 'with nothing in it it is about to get another one');
  writes('Bo');
  own.fire('blur');
  passes();
  assert.deepEqual(names(), ['c1 name Bo'], 'somebody went elsewhere, and it is told once');
  writes('Boo');
  name.fire('keydown', { key: 'Escape' });
  passes();
  assert.deepEqual([name.value, El.focused, names()], ['Mochi', null, ['c1 name Mochi']]);
  heard.family({ cats: [first, second], full: false });
  name.focus();
  writes('Boo');
  name.fire('keydown', { key: 'Escape' });
  passes();
  assert.deepEqual([name.value, names()], ['Mochi', []], 'nothing was told yet');

  // One that is fond of you leaves only when that is said twice, any other at once. The keyboard goes to the next one.
  const [ends, asks] = $('.cat').querySelectorAll('.line').slice(2);
  const [yes, no] = asks.querySelectorAll('button');
  $('.leave').click();
  assert.ok(ends.hidden && !asks.hidden && El.focused === no && asked.length === 0 && asks.textContent.includes('hearts will be gone'));
  no.click();
  assert.ok(!ends.hidden && asks.hidden && El.focused === $('.leave'));
  $('.leave').click();
  asks.fire('keydown', { key: 'Escape' });
  assert.ok(asks.hidden && asked.length === 0);
  $('.leave').click();
  yes.click();
  assert.deepEqual(asked.splice(0), [{ id: 'c1', what: 'leave', to: '' }]);
  assert.equal(El.focused, $$('.called')[1]);
  heard.family({ cats: [second], full: false });
  assert.equal($$('.cat').length, 1);
  $('.leave').click();
  assert.deepEqual(asked.splice(0), [{ id: 'c4', what: 'leave', to: '' }]);
  assert.equal(El.focused, $('#add'));

  // One more: it is named first. With as many as can live here there is no asking.
  $('#add').click();
  assert.deepEqual(asked.splice(0), [{ id: '', what: 'add', to: '' }]);
  heard.family({ cats: [second, { ...first, id: 'c5' }], full: true });
  assert.ok(El.focused === $$('.called')[1] && El.selected === El.focused && $('#add').disabled && !$('#full').hidden);
  // Asked for in a cat's menu while the window is there: it shows that one, once.
  own.lives = () => ({ news: { cats: [second, first], full: false }, about: 'c4' });
  const early = await opens('profiles', 'en', {}, own.lives);
  assert.ok(early.shown[0].includes('Days together: 12') && El.focused === early.$$('.called')[0], 'they are there before the window is');
  heard.about();
  await settle();
  assert.equal(El.focused, $$('.called')[0]);
  El.focused = null;
  heard.words(said('ko'));
  assert.equal(El.focused, null);
  assert.deepEqual([texts('.since').at(-1), $('select').options[0].textContent], ['함께한 지 12일', '고등어']);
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
  const { $, asked, heard, now, own } = await opens('settings', 'en');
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

  heard.settings({ ...now, listens: true, refused: 'taken' });
  assert.deepEqual([set.textContent, why.textContent], [settings['keys-press'], settings['keys-taken']], 'and others are waited for');
  heard.settings({ ...now, keys: '⌃⌥J' });
  assert.deepEqual([set.textContent, off.hidden, why.textContent], ['⌃⌥J', false, settings['keys-why']]);
  assert.deepEqual(press('KeyK', { metaKey: true }), [true]);
  heard.settings({ ...now, keys: '⌃⌥J', refused: 'taken' });
  assert.deepEqual([set.textContent, off.hidden, why.textContent], ['⌃⌥J', false, settings['keys-taken']], 'another app was there first this time');
}

{ // The cats of the help move, unless less movement was chosen, here or for the whole computer.
  const { $$, heard, now, ticks } = await opens('help', 'ko');
  const at = () => $$('[data-film]').map((el) => el.style.backgroundPosition);
  const first = at();
  assert.ok(first.length >= 6);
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

{ // Its strip runs all that the strip of the app runs, keeps nothing where that keeps its own, and never asks the app.
  const scripts = [...read('index.html').matchAll(/src="([\w/]+)\.js"/g)].map(([, name]) => name);
  const added = [];
  const theirs = { getItem: () => assert.fail('that is what the strip on the desktop kept'), setItem: () => assert.fail('that is what the strip on the desktop keeps') };
  const tried = [];
  const [own, root] = [new El('window'), new El('html')];
  const context = vm.createContext({
    document: { body: { append: (el) => added.push(el) }, createElement: () => ({}), documentElement: root },
    parent: { introduces: { hello: () => 'hello', sessions: () => [], tried: (what) => tried.push(what), shut: () => tried.push('shut') } },
    menu: null,
    rod: null,
    addEventListener: (...args) => own.addEventListener(...args),
    localStorage: theirs,
  });
  context.window = context;
  vm.runInContext(read('try.js'), context);
  assert.deepEqual(added.map((el) => el.src), scripts.map((name) => `${name}.js`), 'the same scripts in the same order as in index.html');
  assert.ok(added.every((el) => el.async === false));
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
  const points = [];
  await context.PURRLORD.event.listen('point', ({ payload }) => points.push(payload));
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
