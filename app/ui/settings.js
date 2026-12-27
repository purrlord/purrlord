/* The settings: one part of them at a time, and furniture that is chosen by pictures of it. All else is in pages.js. */
for (const each of all('[name="part"]')) each.addEventListener('change', () => {
  for (const part of all('main section')) part.hidden = part.id !== each.value;
});

const ROOMS = { wheel: [64, 72], tower: [120, 96], bowl: [64, 50], basin: [40, 32], 'tower-old': [68, 96] }; // how large the pictures are, in points
for (const el of all('[data-sight]')) {
  const [kind, look] = el.dataset.sight.split('-');
  el.append(sight(kind, look, ROOMS[el.dataset.sight] ?? ROOMS[kind]));
}

/* Whether a piece is there and what it looks like are one choice here. The strip keeps them apart: it takes note of a look
   also while the piece is away, and that is asked for in its own right. */
const up = {}; // piece -> what it looks like, or nothing while it is away
for (const each of all('[data-piece]')) each.addEventListener('change', () => {
  const { piece } = each.dataset;
  if (each.value) pick(`${piece}-${each.value}`);
  if (Boolean(each.value) !== Boolean(up[piece])) pick(piece);
});
shown = (now) => {
  Object.assign(up, { wheel: now.wheel ? now.ring : '', tower: now.tower ? now.shape : '' });
  for (const each of all('[data-piece]')) each.checked = each.value === up[each.dataset.piece];
};
