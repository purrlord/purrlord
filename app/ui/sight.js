/* What the pieces of furniture look like, and a small picture of one: for the menu of a piece on the strip, and for the
   settings. */
const PROPS = window.PROPS || {}; // sprites/moves.js: name -> { w, h, hub, run, perches, post }, in screen points
const DRAWN = { wheel: 'prop-wheel-ring', tower: 'prop-tower', bowl: 'prop-bowl', basin: 'prop-bowl-small' };
/* What a piece can look like, the one that goes up by itself first. A look has its own pictures, called after it, and its
   cats sit where those say. */
const GUISES = { wheel: ['new', 'ears', 'rope', 'old'], tower: ['new', 'old'] };
const titled = (name, look) => (look === 'new' ? name : `${name}-${look}`);

/* The picture of a piece as `each`, as large as there is `room` for: [wide, high] in points. */
function sight(kind, each, room) {
  const whole = PROPS[titled(DRAWN[kind], each)];
  const stand = kind === 'wheel' && PROPS[titled('prop-wheel-stand', each)];
  const under = stand ? stand.hub[1] - whole.hub[1] : 0;
  const [w, h] = [whole.w, whole.h + under];
  const by = Math.min(room[0] / w, room[1] / h);
  const laid = [[titled(DRAWN[kind], each), 0, under]]; // the first is in front
  if (stand) laid.unshift([titled('prop-wheel-stand', each), whole.hub[0] - stand.hub[0], 0]);
  if (kind === 'wheel' && PROPS[titled('prop-wheel-floor', each)]) laid.push([titled('prop-wheel-floor', each), 0, under]);
  const el = document.createElement('i');
  el.className = 'sight';
  const px = (v) => `${v.toFixed(1)}px`;
  Object.assign(el.style, {
    width: px(room[0]), height: px(room[1]),
    backgroundImage: laid.map(([name]) => `url(sprites/${name}.webp)`).join(','),
    backgroundSize: laid.map(([name]) => `${px(PROPS[name].w * by)} ${px(PROPS[name].h * by)}`).join(','),
    backgroundPosition: laid.map(([name, left, up]) => `${px((room[0] - w * by) / 2 + left * by)} ${px(room[1] - (up + PROPS[name].h) * by)}`).join(','),
  });
  return el;
}
