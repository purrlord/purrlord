/* The cats that live here: on the left all of them, on the right the one that is looked at, doing what is in its nature.
   The strip keeps them (family.js): it says who there is and how they are, and what is changed in here is asked of it.
   Nothing is taken for changed before it says so. */
const the = (id) => document.getElementById(id);
const [list, add, one, called, leave, asked] = ['cats', 'add', 'one', 'called', 'leave', 'asked'].map(the);
const CHOICES = {
  coat: { box: the('coats'), from: ['tabby', 'calico', 'cheese', 'tuxedo', 'black', 'gray', 'white'].map((each) => [each, `menu.${each}`]) },
  age: { box: the('ages'), from: [['grown', 'profiles.adult'], ['kitten', 'profiles.kitten']] },
  nature: { box: the('natures'), from: ['tease', 'lovebug', 'lookout', 'rascal', 'lounger', 'neatnik'].map((each) => [each, `menu.${each}`]) },
};
const rows = new Map(); // id -> its row in the list
const floor = stage(the('stage'));
let news = null; // what the strip said last
let cat = null; // the one that is looked at, as it was said to be
let about = null; // the one that is to be shown as soon as it is there
let added = false; // one was asked for: its name is to be chosen first

const amend = (id, what, to = '') => invoke('amend', { change: { id, what, to } });
const make = (tag, className, more = {}) => Object.assign(document.createElement(tag), { className }, more);

/* One of a few: `shows` is what stands for it. */
function radio(name, value, does, ...shows) {
  const input = make('input', '', { type: 'radio', name, value });
  input.addEventListener('change', () => does(value));
  const label = make('label', '');
  label.append(input, ...shows);
  return { label, input };
}

for (const [what, { box, from }] of Object.entries(CHOICES)) {
  for (const each of from) {
    const shows = make(what === 'coat' ? 'i' : 'span', what === 'coat' ? `small ${each[0]}` : '');
    const { label, input } = radio(what, each[0], (to) => amend(cat.id, what, to), shows);
    each.push(input, shows);
    box.append(label);
  }
}

/* A name is told with every letter, and not only when somebody leaves the field: the window may be closed before that. Escape
   takes it back. */
let had = null; // its name before somebody wrote here
const names = (to) => amend(cat.id, 'name', to);
called.addEventListener('input', () => {
  had ??= cat.name;
  if (called.value.trim() || !had) names(called.value); // with nothing in the field it keeps the one it has until somebody leaves that
});
called.addEventListener('change', () => {
  names(called.value);
  had = null;
});
called.addEventListener('keydown', ({ key, isComposing }) => {
  if (isComposing) return; // Enter ends a syllable first
  if (key === 'Escape' && had != null) {
    names((called.value = had));
    had = null;
  }
  if (key === 'Enter' || key === 'Escape') called.blur();
});

/* One that is fond of somebody is not sent away with one click. */
function asks(on) {
  [the('ends').hidden, asked.hidden] = [on, !on];
}
function goes() {
  const all = [...rows.keys()];
  const next = all[all.indexOf(cat.id) + 1] ?? all[all.indexOf(cat.id) - 1];
  amend(cat.id, 'leave');
  if (next) turns(next);
  (next ? rows.get(next).input : add).focus(); // or the keyboard would be nowhere
}
leave.addEventListener('click', () => {
  if (!cat.fond) return goes();
  asks(true);
  the('no').focus();
});
const stays = () => {
  asks(false);
  leave.focus();
};
the('yes').addEventListener('click', goes);
the('no').addEventListener('click', stays);
asked.addEventListener('keydown', ({ key }) => key === 'Escape' && stays());

/* Another one is looked at. */
function turns(id) {
  if (document.activeElement === called) called.blur(); // which ends what was written there
  asks(false);
  cat = news.cats.find((each) => each.id === id);
  fills();
}

const does = ({ at }) => (at ? say(`profiles.${at}`) : '');
function fills() {
  const { coat, kit, nature, hearts, days, name, aide } = cat;
  rows.get(cat.id).input.checked = true;
  if (document.activeElement !== called) called.value = name; // somebody is just writing there
  const is = { coat, nature, age: kit ? 'kitten' : 'grown' };
  for (const [what, { from }] of Object.entries(CHOICES)) for (const [value, word, input, shows] of from) {
    input.checked = value === is[what];
    if (what === 'coat') shows.className = `small ${value}${kit ? ' kitten' : ''}`;
    else shows.textContent = say(word);
    if (what === 'coat') input.ariaLabel = shows.title = say(word);
    if (what === 'age') input.disabled = aide; // whose session is an agent of another one is always small
  }
  the('does').textContent = say(`menu.${nature}-does`);
  the('hearts').ariaLabel = say('profiles.hearts').replace('{n}', hearts);
  [...the('hearts').children].forEach((each, i) => (each.className = i < hearts ? 'full' : ''));
  the('since').textContent = say('profiles.days').replace('{n}', days);
  the('at').textContent = does(cat);
  floor.shows(cat);
}

function draws() {
  if (!news?.cats || !say('profiles.name')) return; // the strip has not said anything yet, or there are no words for it
  const here = new Set(news.cats.map(({ id }) => id));
  for (const [id, { label }] of rows) if (!here.has(id)) [label.remove(), rows.delete(id)];
  let fresh = null;
  for (const each of news.cats) {
    if (!rows.has(each.id)) {
      const [face, name] = [make('i', ''), make('span', '')];
      rows.set(each.id, { ...radio('cat', each.id, turns, face, name), face, name });
      list.append(rows.get(each.id).label);
      fresh = each.id;
    }
    const { input, face, name } = rows.get(each.id);
    face.className = `small ${each.coat}${each.kit ? ' kitten' : ''}${each.at ? '' : ' asleep'}`; // who is not out sleeps here
    name.textContent = each.name;
    input.ariaLabel = [each.name || say(`menu.${each.coat}`), does(each)].filter(Boolean).join(', ');
  }
  [one.hidden, list.hidden, the('none').hidden] = [!rows.size, !rows.size, rows.size > 0];
  the('full').hidden = !news.full;
  add.disabled = news.full;
  if (added && fresh) [about, added] = [fresh, false];
  const [wants, is] = [rows.has(about) && about, rows.has(cat?.id) && cat.id];
  if (wants) about = null;
  if (!rows.size) return (cat = null), floor.clears();
  if (wants || !is) turns(wants || news.cats[0].id);
  else {
    cat = news.cats.find(({ id }) => id === is);
    fills();
  }
  if (wants) {
    rows.get(wants).label.scrollIntoView({ block: 'nearest' });
    called.focus();
    called.select();
  }
}

add.addEventListener('click', () => {
  added = true;
  amend('', 'add');
});
spoken = draws;
shown = floor.starts; // whether anything is to move may be another now
async function hears() {
  const said = await invoke('household');
  [news, about] = [said?.news ?? news, said?.about ?? about];
  draws();
}
besides = async () => {
  await Promise.all([
    listen('family', ({ payload }) => {
      news = payload;
      draws();
    }),
    listen('about', hears),
  ]);
  await hears();
};
