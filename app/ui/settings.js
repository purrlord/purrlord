/* The settings: one part of them at a time, and what is chosen there by looking at it. All else is in pages.js. */
const tabs = [...all('[role="tab"]')];
function opens(tab) {
  if (listens) pick('keys-back'); // what is said about the keys is out of sight then
  for (const each of tabs) {
    each.setAttribute('aria-selected', each === tab);
    each.tabIndex = each === tab ? 0 : -1;
    document.getElementById(each.getAttribute('aria-controls')).hidden = each !== tab;
  }
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => opens(tab));
  tab.addEventListener('keydown', ({ key }) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: -1 }[key];
    if (to == null) return;
    const next = tabs.at(to % tabs.length);
    opens(next);
    next.focus();
  });
});
opens(tabs[0]);

/* The furniture, each piece with the cat that is in it while it is up: tools/stills.py makes that as large as this. Beside each
   other they are of one scale, or the cat in one would be larger than the cat in the next. */
const LARGE = 0.5; // 1 is as on the strip
for (const el of all('[data-sight]')) {
  const [kind, look] = el.dataset.sight.split('-');
  const { w, h } = PROPS[titled(DRAWN[kind], look)];
  const foot = kind === 'wheel' ? PROPS[titled('prop-wheel-stand', look)].hub[1] - PROPS[titled(DRAWN.wheel, look)].hub[1] : 0;
  const guest = Object.assign(new Image(), { className: 'guest', alt: '', src: `stills/in-${kind === 'tower' ? el.dataset.sight : kind}.webp` });
  el.append(sight(kind, look, [w * LARGE, (h + foot) * LARGE]), guest);
}

/* What a piece looks like. The strip takes note of that also while the piece is away, so whoever chooses a look then has the
   piece put up as well. */
const up = {}; // piece -> what it looks like, or nothing while it is away
for (const each of all('[data-piece]')) each.addEventListener('change', () => {
  const { piece } = each.dataset;
  pick(`${piece}-${each.value}`);
  if (!up[piece]) pick(`${piece}-up`); // and not only `piece`: with a second look chosen before the answer is here it would go away again
});
shown = (now) => {
  Object.assign(up, { wheel: now.wheel && now.ring, tower: now.tower && now.shape });
  for (const each of all('[data-piece]')) each.checked = each.value === up[each.dataset.piece];
};

/* The side: the same three cats on each. */
for (const el of all('.sits')) {
  for (const [pose, coat, kit] of [['sit', 'cheese', false], ['sit', 'tabby', true], ['loaf', 'calico', false]]) {
    const [cat, stands] = ['i', 'span'].map((tag) => document.createElement(tag));
    stands.className = 'stands';
    poses(cat, pose, coat, kit, 0.36);
    stands.append(cat);
    el.append(stands);
  }
}
