/* The strip of the introduction: the real one, with cats of made-up sessions. The other side of it is the page around this
   one and not the app, and what it keeps is kept here and forgotten, not where the strip on the desktop keeps its own. */
(() => {
  const SEATS = { a: [360, Date.now()], b: [128, Date.now()] }; // points from the right edge
  const kept = {
    family: JSON.stringify({ cats: [{ id: 'c1', coat: 'tabby', nature: 'lovebug' }, { id: 'c2', coat: 'tuxedo', nature: 'tease' }], who: { a: 'c1', b: 'c2' } }),
    seats: JSON.stringify(SEATS),
    things: JSON.stringify({ wheel: { up: false }, tower: { up: false }, bowl: { up: false } }),
  };
  const own = { getItem: (key) => kept[key] ?? null, setItem: (key, value) => void (kept[key] = value) };
  Object.defineProperty(window, 'localStorage', { value: own, configurable: true });
  if (window.localStorage !== own) return; // better no cats here than others on the desktop

  const { hello, sessions, tried, shut: leaves } = parent.introduces;
  const heard = {};
  // For the page around this one, and kept there: here the scripts of the strip share all names, and one of them could take it.
  const tells = (parent.introduces.tells = (name, payload) => heard[name]?.({ payload }));
  const does = {
    hello,
    cats: sessions,
    go() {
      tried('click');
      return ''; // there is no window to open, and that is nothing to say here
    },
    grab: ({ carrying }) => carrying && tried('drag'),
    note: ({ text }) => JSON.parse(text).ask && JSON.parse(text).on && tried('right'),
  };
  window.PURRLORD = {
    core: { invoke: async (name, args) => does[name]?.(args) },
    event: { listen: async (name, hears) => void (heard[name] = hears) },
  };
  // In the app the other side says where the pointer is.
  addEventListener('pointermove', ({ clientX: x, clientY: y }) => tells('point', { x, y }));
  document.documentElement.addEventListener('pointerleave', () => tells('point', null)); // WebKit does not say it to the document
  // Who pressed on a cat has the keyboard in here. Escape is for what is open here first, and then for the window around it.
  addEventListener('keydown', ({ key }) => key === 'Escape' && !menu && !rod && leaves());

  for (const name of ['sprites/moves', 'dye', 'sight', 'things', 'ball', 'nip', 'kits', 'romps', 'natures', 'family', 'water', 'love', 'cup', 'home', 'photo', 'cats']) {
    document.body.append(Object.assign(document.createElement('script'), { src: `${name}.js`, async: false })); // one after the other
  }
})();
