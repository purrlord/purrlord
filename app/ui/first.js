/* The introduction: four steps under one strip with two cats, on which everything can be tried. It opens by itself the first
   time the app runs, and from the help. */
const [strip, back, next, skip] = ['strip', 'back', 'next', 'skip'].map((id) => document.getElementById(id));
const steps = [...all('main section')];
const paws = [...all('.steps svg')];
let step = 0;

/* What the two sessions do: both work, until the step that says what yellow means. */
const sessions = () => {
  const one = (id, more) => ({ id, kin: '', child: false, mins: 0, born: 0, ...more });
  const asks = { state: 'wait', doing: 'ask', detail: say('samples.ask'), title: say('samples.ask-name') };
  return [one('a', step < 2 ? { state: 'work', doing: 'code', detail: '', title: say('samples.ask-name') } : asks), one('b', { state: 'work', doing: 'think', detail: '', title: say('samples.work-name') })];
};

/* The other side of that strip, for the page it is on. */
let hello = null;
window.introduces = {
  hello: () => ({ ...hello, words, lang: document.documentElement.lang }),
  sessions,
  shut: () => shut(),
  tried(what) { // the last step has a list of that
    if (step === steps.length - 1) document.querySelector(`[data-try="${what}"]`).classList.add('done');
  },
};
const tells = (name, payload) => window.introduces.tells?.(name, payload); // once it is there

function goes(to) {
  step = to;
  steps.forEach((each, i) => (each.hidden = i !== step));
  paws.forEach((paw, i) => paw.classList.toggle('gone', i <= step));
  document.querySelector('.steps').ariaLabel = `${step + 1} / ${steps.length}`;
  const last = step === steps.length - 1;
  back.disabled = step === 0;
  skip.disabled = last;
  next.textContent = say(last ? 'first.done' : 'first.next');
  tells('cats', sessions());
}

const shut = () => invoke('shut');
back.addEventListener('click', () => goes(step - 1));
next.addEventListener('click', () => (step === steps.length - 1 ? shut() : goes(step + 1)));
for (const button of [back, next]) button.addEventListener('click', () => steps[step].querySelector('h1').focus({ preventScroll: true }));
skip.addEventListener('click', shut);
addEventListener('keydown', ({ key }) => key === 'Escape' && shut());

spoken = (said) => {
  goes(step);
  tells('words', said);
};
shown = (now) => {
  document.getElementById('tools-why').textContent = say(now.found.length ? 'first.tools-why' : 'first.tools-none');
  if (hello) return void tells('calm', now.calm);
  hello = { log: true, tags: 'full', spread: 'right', calm: now.calm || null };
  strip.src = 'try.html';
};
