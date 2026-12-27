/* One of the cats on a floor of its own, a little larger than on the strip and with the films of the strip: it does what is in
   its nature, stays where that has taken it for a moment, and does it again after a while. Only what is shown is kept: the
   films of the one before go as soon as those of the next are there, so the floor is never empty. */
const SHOWS = { tease: ['rump', 'rump'], lovebug: ['greet', 'snug'], lookout: ['meer', 'meer'], rascal: ['crab', 'crab'], lounger: ['splat', 'nod'], neatnik: ['leg', 'wash'] }; // nature -> what a grown one does and what a kitten does
const LARGE = { grown: 1.2, kitten: 1.35 }; // 1 is as on the strip
const CALM = { greet: 28, crab: 30, wash: 64 }; // the frame in which it is what it is, of a film that does not stay in one
const BEAT = 1000 / 24; // ms: a frame of a film
const STAYS = 2000; // ms: in the frame in which it is what it is
const PAUSES = 3500; // ms: before it does that again
const [FIRST, NEXT] = [700, 120]; // ms: before it does it for the first time, and after something about it was changed

/* What it does step by step: which film, which frame of it, for how long, and how far it has gone by then. */
function acts(name) {
  const steps = [];
  let far = 0;
  for (const film of [name, window.MOVES[name].then].filter(Boolean)) {
    const { order, phases = {}, paces = {}, marks, stay } = window.MOVES[film];
    const from = far;
    order.forEach((frame, i) => {
      far = marks ? from + marks[i] : far + ((paces[Object.keys(paces).find((each) => phases[each].includes(frame))] || 0) * BEAT) / 1000;
      steps.push({ film, frame, ms: BEAT, far });
    });
    const at = stay == null ? -1 : steps.findLastIndex((each) => each.film === film && each.frame === stay);
    if (at >= 0) steps[at].ms = STAYS;
  }
  return steps;
}

/* A stage in `box`. `shows` puts a cat on it: { coat, kit, nature }. */
function stage(box) {
  let [is, on, timer] = ['', null, 0]; // what is asked for, what is there, and when it goes on
  const lets = (all) => all?.forEach(({ img }) => img.src.startsWith('blob:') && URL.revokeObjectURL(img.src));

  async function reads(film, by) {
    const { dye, cols, n } = window.MOVES[film];
    const [w, h] = ['w', 'h'].map((side) => Math.round(window.MOVES[film][side] * by)); // in whole points, or the frames do not end where they should
    const img = Object.assign(new Image(), { alt: '' });
    img.src = dye ? await dyed(...dye) : `sprites/${film}.webp`;
    await img.decode();
    Object.assign(img.style, { width: `${cols * w}px`, height: `${Math.ceil(n / cols) * h}px` });
    const el = document.createElement('i');
    el.className = 'pic';
    Object.assign(el.style, { width: `${w}px`, height: `${h}px`, marginLeft: `${-w / 2}px` });
    el.append(img);
    return { film, el, img, w, h };
  }

  function draws({ film, frame, far }) {
    const { cols, mid } = window.MOVES[film];
    for (const { film: name, el, img, w, h } of on.pics) {
      el.hidden = name !== film;
      if (name === film) img.style.transform = `translate(${-(frame % cols) * w}px, ${-Math.floor(frame / cols) * h}px)`;
    }
    const side = on.back ? -1 : 1;
    on.actor.style.transform = `translateX(${((far - on.all / 2) * on.by * side).toFixed(1)}px) scaleX(${side})`;
    on.shade.style.transform = `translateX(${((mid?.[frame]?.[0] ?? 0) * on.by).toFixed(1)}px)`;
  }

  /* One step after the other, by the clock and not by how many were drawn. */
  function goes(i, due) {
    clearTimeout(timer);
    const { steps } = on;
    draws(steps[i]);
    if (still || SYSTEM.matches || document.hidden) return;
    const next = due + steps[i].ms + (i === steps.length - 1 ? PAUSES : 0);
    timer = setTimeout(() => {
      if (i < steps.length - 1) return goes(i + 1, Math.max(next, performance.now() - BEAT));
      on.back = on.all > 0 && !on.back; // it is over there now: it comes back
      goes(0, performance.now());
    }, next - performance.now());
  }

  /* From the beginning, or, when nothing is to move, as it is in the middle of it. */
  function starts(event, after = FIRST) {
    clearTimeout(timer);
    if (!on) return;
    const { steps } = on;
    if (still || SYSTEM.matches) {
      const calm = steps.find(({ ms }) => ms > BEAT) ?? steps.find(({ frame }) => frame === CALM[is.split('-')[1]]) ?? steps[0];
      return draws({ ...calm, far: on.all / 2 });
    }
    draws(steps[0]);
    if (!document.hidden) timer = setTimeout(() => goes(0, performance.now()), after);
  }

  document.addEventListener('visibilitychange', starts);
  SYSTEM.addEventListener?.('change', starts);
  return {
    starts,
    clears() { // nobody is here any more
      clearTimeout(timer);
      lets(on?.pics);
      [is, on] = ['', null];
      box.replaceChildren();
    },
    async shows({ coat, kit, nature }) {
      const film = (of) => `${of}${kit ? 'kit' : ''}-${SHOWS[nature][Number(kit)]}-flow`;
      const name = film(window.MOVES[film(coat)] ? coat : DYES[coat].from); // an old web view cannot dye
      if (name === is) return;
      is = name;
      const steps = acts(name);
      const by = LARGE[kit ? 'kitten' : 'grown'];
      const pics = await Promise.all([...new Set(steps.map(({ film }) => film))].map((film) => reads(film, by)));
      if (name !== is) return lets(pics); // somebody was quicker
      const [actor, shade] = ['actor', 'shade'].map((className) => Object.assign(document.createElement('div'), { className }));
      actor.append(shade, ...pics.map(({ el }) => el));
      const had = on;
      on = { steps, pics, actor, shade, by, all: steps.at(-1).far, back: false };
      box.classList.toggle('kit', kit);
      starts(null, had ? NEXT : FIRST);
      box.replaceChildren(actor);
      lets(had?.pics);
    },
  };
}
