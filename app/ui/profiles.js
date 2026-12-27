/* The cats that live here: they sit along the wall, asleep if they are not out, and the one that is looked at is in front,
   doing what is in its nature. The strip keeps them (family.js): it says who there is and how they are, and what is changed
   in here is asked of it. Nothing is taken for changed before it says so. */
const the = (id) => document.getElementById(id);
const [list, add, one, called, leave, asked] = ['cats', 'add', 'one', 'called', 'leave', 'asked'].map(the);
const CHOICES = {
  coat: { box: the('coats'), from: ['tabby', 'calico', 'cheese', 'tuxedo', ...DYED].map((each) => [each, `menu.${each}`]) },
  age: { box: the('ages'), from: [['grown', 'profiles.adult'], ['kitten', 'profiles.kitten']] },
  nature: { box: the('natures'), from: ['tease', 'lovebug', 'lookout', 'rascal', 'lounger', 'neatnik'].map((each) => [each, `menu.${each}`]) },
};
const seats = new Map(); // id -> its place along the wall
const floor = stage(the('stage'));
let news = null; // what the strip said last
let cat = null; // the one that is looked at, as it was said to be
let about = null; // the one that is to be shown as soon as it is there
let added = false; // one was asked for: its name is to be chosen first

const amend = (id, what, to = '') => invoke('amend', { change: { id, what, to } });
const make = (tag, className, more = {}) => Object.assign(document.createElement(tag), { className }, more);

/* One of a few: a word, and a cat over it if one can see by it what is meant. */
function choice(name, value, does, seen) {
  const [label, input, word] = [make('label', 'pick'), make('input', '', { type: 'radio', name, value }), make('span', 'word')];
  input.addEventListener('change', () => does(value));
  label.append(input);
  const looks = seen && make('i', '');
  if (seen) {
    const stands = make('span', 'stands stroke');
    stands.append(looks);
    label.append(stands);
  }
  label.append(word);
  const reads = (text) => ([word.textContent, word.dataset.word] = [text, text]); // the second keeps the room for it in bold
  return { label, input, looks, reads };
}

for (const [what, { box, from }] of Object.entries(CHOICES)) {
  for (const each of from) {
    each.push(choice(what, each[0], (to) => amend(cat.id, what, to), what === 'coat'));
    box.append(each[2].label);
  }
}

/* A name is told with every letter, and not only when somebody leaves the field: the window may be closed before that. Escape
   takes it back. */
let had = null; // its name before somebody wrote here
const names = (to) => amend(cat.id, 'name', to);
/* It is written as large as there is room for. */
function fits() {
  called.className = '';
  for (const size of ['long', 'longer']) if (called.scrollWidth > called.clientWidth) called.className = size;
}
called.addEventListener('input', () => {
  fits();
  had ??= cat.name;
  if (called.value.trim() || !had) names(called.value); // with nothing in the field it keeps the one it has until somebody leaves that
});
called.addEventListener('change', () => {
  names(called.value);
  had = null;
});
called.addEventListener('keydown', ({ key, keyCode, isComposing }) => {
  if (isComposing || keyCode === 229) return; // Enter ends a syllable first, or a choice of characters: WebKit says that only with this number
  if (key === 'Escape' && had != null) {
    names((called.value = had));
    had = null;
  }
  if (key === 'Enter' || key === 'Escape') called.blur();
});

/* One that is fond of somebody is not sent away with one click. */
function asks(on) {
  [the('rest').hidden, asked.hidden] = [on, !on];
}
function goes() {
  const all = [...seats.keys()];
  const next = all[all.indexOf(cat.id) + 1] ?? all[all.indexOf(cat.id) - 1];
  amend(cat.id, 'leave');
  if (next) turns(next);
  (!next ? add : all.length > 2 ? seats.get(next).input : called).focus(); // or the keyboard would be nowhere: one that is alone is not on the wall
}
/* What comes under the pointer with a click is not there for the second one of a double click: that would send the next cat
   away too, or say yes to a question nobody has read. */
const once = (button, does) => button.addEventListener('click', ({ detail }) => detail > 1 || does());
once(leave, () => {
  if (!cat.fond) return goes();
  asks(true);
  the('no').focus();
});
const stays = () => {
  asks(false);
  leave.focus();
};
once(the('yes'), goes);
the('no').addEventListener('click', stays);
asked.addEventListener('keydown', ({ key }) => key === 'Escape' && stays());

/* Another one is looked at. */
function turns(id) {
  if (document.activeElement === called) called.blur(); // which ends what was written there
  had = null; // a name that was put back by hand did not change, and nothing was said about it
  asks(false);
  cat = news.cats.find((each) => each.id === id);
  fills();
}

const does = ({ at }) => (at ? say(`profiles.${at}`) : '');
function fills() {
  const { coat, kit, nature, hearts, days, name, aide } = cat;
  seats.get(cat.id).input.checked = true;
  if (document.activeElement !== called) called.value = name; // somebody is just writing there
  called.placeholder = say(`menu.${coat}`);
  fits();
  const is = { coat, nature, age: kit ? 'kitten' : 'grown' };
  for (const [what, { from }] of Object.entries(CHOICES)) for (const [value, word, { input, looks, reads }] of from) {
    if (value === is[what]) input.checked = true; // and the others go off by themselves
    reads(say(word));
    if (looks) poses(looks, 'loaf', value, kit, 0.62);
    if (what === 'age') input.disabled = aide; // whose session is an agent of another one is always small
  }
  the('does').textContent = (kit && say(`menu.${nature}-kit-does`)) || say(`menu.${nature}-does`); // kittens of some do something else
  the('hearts').ariaLabel = say('profiles.hearts').replace('{n}', hearts);
  [...the('hearts').children].forEach((each, i) => (each.className = i < hearts ? 'full' : ''));
  the('since').textContent = say('profiles.days').replace('{n}', days);
  the('at').textContent = does(cat);
  floor.shows(cat);
}

/* Along the wall they are as large as there is room for, and if they are many they sit in two rows. */
const WALL = 672; // points: from one end of it to the other
const [LARGEST, ABREAST, IN_TWO] = [0.72, 10, 0.42];
const pose = ({ at }) => (at ? 'sit' : 'sleep'); // who is not out sleeps here
function sits({ cats }) {
  const wide = cats.reduce((all, each) => all + window.STILLS[`${pose(each)}-${each.coat}${each.kit ? 'kit' : ''}`][2] / window.STILLS.cut[pose(each)], 0);
  const two = cats.length > ABREAST;
  document.body.className = two ? 'two' : cats.length > 1 ? '' : 'alone';
  list.style.setProperty('--half', Math.ceil(cats.length / 2));
  return two ? IN_TWO : Math.min(LARGEST, (WALL - 28 * cats.length) / wide);
}

function draws() {
  if (!news?.cats || !say('profiles.name')) return; // the strip has not said anything yet, or there are no words for it
  const here = new Set(news.cats.map(({ id }) => id));
  for (const [id, { label }] of seats) if (!here.has(id)) [label.remove(), seats.delete(id)];
  const by = sits(news);
  let fresh = null;
  for (const each of news.cats) {
    if (!seats.has(each.id)) {
      seats.set(each.id, choice('cat', each.id, turns, true));
      list.append(seats.get(each.id).label);
      fresh = each.id;
    }
    const { input, looks, reads } = seats.get(each.id);
    const name = each.name || say(`menu.${each.coat}`);
    poses(looks, pose(each), each.coat, each.kit, by);
    reads(name);
    input.ariaLabel = [name, does(each)].filter(Boolean).join(', ');
  }
  [one.hidden, list.hidden, the('none').hidden] = [!seats.size, seats.size < 2, seats.size > 0];
  the('full').hidden = !news.full;
  add.disabled = news.full;
  if (added && fresh) [about, added] = [fresh, false];
  const [wants, is] = [seats.has(about) && about, seats.has(cat?.id) && cat.id];
  if (wants) about = null;
  if (!seats.size) return (cat = null), floor.clears();
  if (wants || !is) turns(wants || news.cats[0].id);
  else {
    cat = news.cats.find(({ id }) => id === is);
    fills();
  }
  if (wants) {
    called.focus();
    called.select();
  }
}

once(add, () => {
  added = true;
  amend('', 'add');
});
spoken = draws;
/* This comes whenever somebody turns to the window too, and the cat is not to jump back for that. */
let calm = null; // whether nothing was to move, as it was said last
shown = (now) => {
  if (now.calm !== calm) floor.starts();
  calm = now.calm;
};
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
