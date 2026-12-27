/* The cats that live here. The strip keeps them (family.js): it says who there is and how they are, and what is changed in
   here is asked of it. Nothing is taken for changed before it says so. */
const [list, add] = ['#cats', '#add'].map((which) => document.querySelector(which));
const COATS = ['tabby', 'calico', 'cheese', 'tuxedo', 'black', 'gray', 'white'];
const NATURES = ['tease', 'lovebug', 'lookout', 'rascal', 'lounger', 'neatnik'];
const CHOICES = { coat: COATS.map((each) => [each, `menu.${each}`]), nature: NATURES.map((each) => [each, `menu.${each}`]), age: [['grown', 'profiles.adult'], ['kitten', 'profiles.kitten']] };
const rows = new Map(); // id -> its row, and what is in it
let news = null; // what the strip said last
let about = null; // the one that is to be shown as soon as it is there
let added = false; // one was asked for: its name is to be chosen first

const amend = (id, what, to = '') => invoke('amend', { change: { id, what, to } });
const make = (tag, className, more = {}) => Object.assign(document.createElement(tag), { className }, more);
const button = (className, does) => {
  const el = make('button', className, { type: 'button' });
  el.addEventListener('click', does);
  return el;
};

/* A name is told a moment after the last letter, and not only when somebody leaves the field: the window may be closed before
   that. Escape takes it back. */
const TYPED = 200; // ms
let typed = 0; // the timer of that
let unsaid = null; // how to tell what is not told yet
function tellsName() {
  clearTimeout(typed);
  unsaid?.();
  unsaid = null;
}
addEventListener('blur', tellsName);

function row(id) {
  const el = make('li', 'cat');
  const face = make('i', 'face');
  const name = make('input', 'called', { type: 'text', maxLength: 16, autocomplete: 'off', spellcheck: false });
  let [had, told] = ['', false]; // its name before somebody wrote here, and whether another one was told since
  const tells = () => {
    told = true;
    amend(id, 'name', name.value);
  };
  name.addEventListener('focus', () => ([had, told] = [rows.get(id).cat.name, false]));
  name.addEventListener('input', () => {
    clearTimeout(typed);
    unsaid = name.value.trim() ? tells : null; // with nothing in the field it keeps the one it has until somebody leaves that
    if (unsaid) typed = setTimeout(tellsName, TYPED);
  });
  name.addEventListener('change', () => {
    unsaid = tells;
    tellsName();
  });
  name.addEventListener('keydown', ({ key, isComposing }) => {
    if (isComposing) return; // Enter ends a syllable first
    if (key === 'Escape') {
      [name.value, unsaid] = [had, told ? tells : null];
      tellsName();
    }
    if (key === 'Enter' || key === 'Escape') name.blur();
  });
  const at = make('span', 'at');
  const picks = Object.fromEntries(Object.entries(CHOICES).map(([what, all]) => {
    const one = document.createElement('select');
    for (const [value] of all) one.append(new Option('', value));
    one.addEventListener('change', () => amend(id, what, one.value));
    return [what, one];
  }));
  const does = make('span', 'does', { id: `does-${id}` });
  picks.nature.setAttribute('aria-describedby', does.id);
  const hearts = make('span', 'hearts', { role: 'img' });
  hearts.append(...Array.from({ length: 5 }, () => document.createElement('i')));
  const since = make('span', 'since');
  const leave = button('quiet leave', () => (rows.get(id).cat.fond ? asks(id, true) : goes(id)));
  const [sure, yes, no] = [make('span', 'sure', { id: `sure-${id}` }), button('', () => goes(id)), button('quiet', () => asks(id, false))];
  yes.setAttribute('aria-describedby', sure.id);
  const [who, how, last, asked] = [make('div', 'line'), make('div', 'line'), make('div', 'line'), make('div', 'line', { hidden: true })];
  who.append(name, at);
  for (const one of Object.values(picks)) {
    const box = make('span', 'one');
    box.append(one);
    how.append(box);
  }
  last.append(hearts, since, leave);
  asked.append(sure, yes, no);
  asked.addEventListener('keydown', ({ key }) => key === 'Escape' && asks(id, false));
  el.append(face, who, how, does, last, asked);
  return { el, face, name, at, picks, does, hearts, since, leave, sure, yes, no, last, asked, cat: null };
}

/* One that is fond of somebody is not sent away with one click. */
function asks(id, on) {
  const { last, asked, no, leave } = rows.get(id);
  [last.hidden, asked.hidden] = [on, !on];
  (on ? no : leave).focus();
}

function goes(id) {
  const all = [...rows.keys()];
  const next = rows.get(all[all.indexOf(id) + 1] ?? all[all.indexOf(id) - 1]);
  (next?.name ?? add).focus(); // or the keyboard would be nowhere
  amend(id, 'leave');
}

function fills(each, cat) {
  const { face, name, at, picks, does, hearts, since, leave, sure, yes, no } = each;
  each.cat = cat;
  face.className = `face ${cat.coat}${cat.kit ? ' kitten' : ''}`;
  if (document.activeElement !== name) name.value = cat.name; // somebody is just writing there
  name.ariaLabel = say('profiles.name');
  at.textContent = cat.at && say(`profiles.${cat.at}`);
  const is = { coat: cat.coat, nature: cat.nature, age: cat.kit ? 'kitten' : 'grown' };
  for (const [what, one] of Object.entries(picks)) {
    CHOICES[what].forEach(([, word], i) => { // a list is left alone while it says the same: somebody may have it open
      if (one.options[i].textContent !== say(word)) one.options[i].textContent = say(word);
    });
    if (one.value !== is[what]) one.value = is[what];
    one.ariaLabel = `${cat.name} ${say(`profiles.${what}`)}`.trim();
  }
  does.textContent = say(`menu.${cat.nature}-does`);
  picks.age.disabled = cat.aide; // whose session is an agent of another one is always small
  hearts.ariaLabel = say('profiles.hearts').replace('{n}', cat.hearts);
  [...hearts.children].forEach((one, i) => (one.className = i < cat.hearts ? 'full' : ''));
  since.textContent = say('profiles.days').replace('{n}', cat.days);
  [leave.textContent, yes.textContent, no.textContent, sure.textContent] = ['leave', 'leave', 'stay', 'sure'].map((word) => say(`profiles.${word}`));
  leave.ariaLabel = `${cat.name} ${leave.textContent}`.trim();
}

function draws() {
  if (!news?.cats) return; // the strip has not said anything yet
  const here = new Set(news.cats.map(({ id }) => id));
  for (const [id, { el }] of rows) if (!here.has(id)) [el.remove(), rows.delete(id)];
  let fresh = null;
  for (const cat of news.cats) {
    if (!rows.has(cat.id)) {
      rows.set(cat.id, row(cat.id));
      list.append(rows.get(cat.id).el);
      fresh = cat.id;
    }
    fills(rows.get(cat.id), cat);
  }
  list.hidden = !rows.size;
  document.querySelector('#none').hidden = rows.size > 0;
  document.querySelector('#full').hidden = !news.full;
  add.disabled = news.full;
  if (added && fresh) [about, added] = [fresh, false];
  if (rows.has(about)) {
    const { el, name } = rows.get(about);
    about = null;
    el.scrollIntoView({ block: 'center' });
    name.focus();
    name.select();
  }
}

add.addEventListener('click', () => {
  added = true;
  amend('', 'add');
});
spoken = draws;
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
