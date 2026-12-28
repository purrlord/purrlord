'use strict';
/* A coat there are no pictures of: the pictures of another one are dyed when they are read.

   A coat in pictures weighs some fourteen megabytes. One that is dyed weighs what `keeps/` holds for it: for every strip of
   its cat a small one that says where the eyes are, and the things that are drawn with the cat. Nothing there is touched.

   All else is fur, and what colour it gets goes by how light it is, so that every stroke of the brush stays where it was.
   How light alone does not tell the sheen on black fur from a line drawn in white fur: both are a middle gray. So it also
   counts what is round about: a patch of pale fur is dyed by one scale, dark fur by the other, and a pale line all alone
   in the dark is a whisker and stays one. What is pink, the nose, the ears and the pads of the paws, has a scale of its own.

   It is done once for a strip, and nothing of it runs while a cat moves. */

/* For each coat: the one it is dyed from, and its scales. A scale is a list of [how light it was, the colour it gets], in
   between which the colour goes over from the one into the next; how light goes from 0 to 255. `line`: a white cat is drawn
   with a line round it, or it is lost on a light window. `sheen`: on the edge of a black one there is light, or it is lost on a dark one. */
const DYES = {
  black: {
    from: 'tuxedo',
    dark: [[0, [12, 10, 9]], [30, [25, 21, 19]], [55, [44, 38, 34]], [90, [80, 71, 65]], [130, [114, 104, 96]], [255, [176, 168, 160]]],
    rim: [[0, [12, 10, 9]], [30, [25, 21, 19]], [55, [44, 38, 34]], [100, [44, 38, 34]], [190, [42, 36, 32]], [230, [48, 42, 38]], [255, [61, 54, 49]]],
    pale: [[0, [12, 10, 9]], [60, [19, 16, 14]], [130, [27, 23, 21]], [190, [37, 32, 29]], [230, [48, 42, 38]], [255, [63, 56, 51]]],
    eyes: [[0, [8, 8, 7]], [50, [26, 24, 16]], [90, [92, 88, 48]], [140, [158, 151, 82]], [190, [196, 189, 120]], [220, [225, 221, 180]], [255, [255, 255, 250]]],
    sheen: [104, 95, 88],
    pink: [[0, [16, 12, 11]], [70, [50, 38, 35]], [120, [94, 71, 65]], [150, [84, 63, 58]], [255, [94, 74, 68]]],
  },
  gray: {
    from: 'tuxedo',
    dark: [[0, [20, 20, 22]], [14, [40, 40, 44]], [28, [66, 66, 71]], [50, [95, 97, 103]], [90, [123, 125, 131]], [130, [144, 146, 152]], [255, [209, 211, 216]]],
    rim: [[0, [20, 20, 22]], [14, [40, 40, 44]], [28, [66, 66, 71]], [50, [95, 97, 103]], [70, [105, 107, 113]], [190, [105, 107, 113]], [230, [109, 111, 117]], [255, [123, 125, 131]]],
    pale: [[0, [20, 20, 22]], [60, [50, 50, 55]], [130, [75, 76, 82]], [190, [97, 99, 105]], [230, [109, 111, 117]], [255, [125, 127, 133]]],
    eyes: [[0, [8, 8, 8]], [50, [22, 25, 18]], [90, [80, 90, 56]], [140, [138, 151, 98]], [190, [184, 195, 138]], [220, [221, 228, 194]], [255, [255, 255, 252]]],
    pink: [[0, [24, 22, 23]], [70, [78, 66, 68]], [120, [139, 116, 116]], [150, [115, 101, 103]], [255, [127, 115, 117]]],
  },
  white: {
    from: 'tuxedo',
    dark: [[0, [92, 80, 70]], [12, [134, 121, 110]], [26, [200, 189, 178]], [40, [228, 219, 210]], [60, [238, 231, 222]], [90, [244, 238, 230]], [130, [247, 243, 236]], [255, [252, 249, 245]]],
    rim: [[0, [92, 80, 70]], [12, [134, 121, 110]], [26, [200, 189, 178]], [40, [228, 219, 210]], [60, [238, 231, 222]], [200, [241, 235, 227]], [255, [250, 247, 242]]],
    pale: [[0, [92, 80, 70]], [60, [130, 115, 103]], [130, [178, 164, 152]], [190, [217, 206, 195]], [225, [240, 233, 225]], [255, [250, 247, 242]]],
    eyes: [[0, [12, 13, 17]], [45, [28, 36, 48]], [80, [66, 96, 123]], [130, [106, 146, 176]], [190, [160, 192, 212]], [220, [213, 227, 236]], [255, [255, 255, 255]]],
    line: [122, 105, 92],
    pink: [[0, [70, 54, 52]], [70, [168, 122, 116]], [120, [222, 176, 168]], [150, [226, 172, 164]], [200, [240, 204, 196]], [255, [250, 232, 226]]],
  },
};
/* A kitten has the scales of its coat, but for these. Its fur is lighter to begin with, and the sheen on it stronger. */
const KITS = {
  black: {
    dark: [[0, [12, 10, 9]], [30, [25, 21, 19]], [55, [40, 35, 31]], [80, [57, 50, 45]], [120, [84, 75, 69]], [255, [146, 137, 129]]],
    rim: [[0, [12, 10, 9]], [30, [25, 21, 19]], [55, [39, 34, 30]], [80, [46, 40, 36]], [190, [44, 38, 34]], [230, [49, 43, 39]], [255, [61, 54, 49]]],
    pale: [[0, [12, 10, 9]], [60, [22, 19, 17]], [130, [31, 27, 24]], [190, [41, 36, 32]], [230, [49, 43, 39]], [255, [61, 54, 49]]],
  },
  gray: {
    dark: [[0, [20, 20, 22]], [14, [44, 44, 48]], [28, [71, 71, 76]], [50, [92, 94, 100]], [80, [109, 111, 117]], [120, [126, 128, 134]], [255, [205, 207, 212]]],
  },
  white: {
    dark: [[0, [92, 80, 70]], [12, [134, 121, 110]], [28, [204, 193, 183]], [45, [229, 221, 212]], [70, [239, 232, 224]], [100, [244, 238, 231]], [130, [247, 243, 236]], [255, [252, 249, 245]]],
  },
};
const PALE = [105, 150]; // how light fur is that is not dark any more, and how light it is when it is surely pale
const PATCH = [0.1, 0.3]; // so much of what is round about is pale fur, and it is no whisker but the beginning of a patch
const DEEP = [0.6, 0.9]; // so much of the fur round about is pale, and it is the middle of a patch: what is darker there is a line, and not the fur beside it
const PINK = [21, 33]; // more red than green by so much is the beginning of pink. A bare belly and the shine of a bowl stay below it
const ROSE = [48, 88]; // and so light it is for that: what is darker is brown fur
const [EYE, THING] = [40, 128]; // what the numbers of a keep mean: from the first on it is an eye, from the second on a thing, or glass
const LINED = [0.8, 0.3]; // so much of its colour the line has in the outermost pixel, and in the one beside it, or the two in a large strip
const SHEEN = [0.6, 0.35]; // and the light on black fur
const BLOCK = 4; // what is round about is counted in blocks of so many pixels each way

const ramp = (v, [none, full]) => Math.min(1, Math.max(0, (v - none) / (full - none)));

/* A scale as a table: three numbers for each of the 256. */
function scale(steps) {
  const table = new Float32Array(768);
  for (let v = 0, i = 0; v < 256; v++) {
    while (steps[i + 1][0] < v) i++;
    const [[from, a], [to, b]] = [steps[i], steps[i + 1]];
    for (let c = 0; c < 3; c++) table[3 * v + c] = a[c] + ((b[c] - a[c]) * (v - from)) / (to - from);
  }
  return table;
}

/* How much of what is round about is pale fur, and how much is anything at all, from 0 to 1, in blocks, `across` of them in
   a row. */
function patches(data, w, h, block) {
  const across = Math.ceil(w / block) + 1;
  const down = Math.ceil(h / block) + 1;
  const share = Float32Array.from({ length: 256 }, (_, v) => ramp(v, PALE) / block ** 2);
  let pale = new Float32Array(across * down);
  let any = new Float32Array(across * down);
  for (let y = 0, i = 0; y < h; y++) {
    const row = across * Math.floor(y / block);
    for (let x = 0; x < w; x++, i += 4) {
      if (data[i + 3] < 128) continue;
      const at = row + Math.floor(x / block);
      pale[at] += share[(77 * data[i] + 150 * data[i + 1] + 29 * data[i + 2]) >> 8];
      any[at] += 1 / block ** 2;
    }
  }
  const softly = (some, step) => some.map((v, i) => (v * 2 + (some[i - step] || 0) + (some[i + step] || 0)) / 4); // a block and its two neighbours
  for (const step of [1, across]) [pale, any] = [softly(pale, step), softly(any, step)];
  return { pale, any, across };
}

/* The line round a white cat, or the light on the edge of a black one. It is no part of dyes, which gets slow when there is
   more in it: a web view makes only what is short enough fast. */
function edges(data, w, keep, eye, colour, much, lighter, deep) {
  const there = (n) => (n < 0 || n >= keep.length ? 255 : data[4 * n + 3]);
  const round = (n, step) => Math.min(there(n - step), there(n + step), there(n - step * w), there(n + step * w));
  for (let n = 0; n < keep.length; n++) {
    if (!data[4 * n + 3] || eye[n] || keep[n] > THING) continue;
    const far = round(n, deep);
    const near = round(n, 1);
    if (far + near === 510) continue; // there is fur on all sides
    const edge = Math.max(much[0] * (255 - near), much[1] * (255 - far)) / 255;
    for (let c = 0; c < 3; c++) {
      const is = data[4 * n + c];
      if (lighter ? is < colour[c] : is > colour[c]) data[4 * n + c] = is + (colour[c] - is) * edge;
    }
  }
}

/* Dyes the pixels of a strip, four numbers each, `w` in a row. `keep` has a number for each pixel, see tools/keeps.py: an
   EYE, or from THING on how much is left as it is, and 0 is fur. `by`: with so many times the pixels each way of the strip
   in `sprites/`, all that is counted in pixels here is counted in more of them. */
function dyes(data, w, h, scales, keep, by = 1) {
  const block = Math.round(BLOCK * by);
  const [dark, rim, pale, pink, eyes] = [scales.dark, scales.rim, scales.pale, scales.pink, scales.eyes].map(scale);
  const round = patches(data, w, h, block);
  const { across } = round;
  const eye = new Uint8Array(w * h); // how many of a pixel and the eight round it are in an eye: its edge is soft
  for (let n = 0; n < keep.length; n++) {
    if (keep[n] < EYE || keep[n] >= THING) continue;
    for (let row = n - w; row <= n + w; row += w) for (let at = row - 1; at <= row + 1; at++) eye[at]++;
  }
  const [palely, anything] = [new Float32Array(across), new Float32Array(across)]; // of the blocks above and below, as much as there is of each in a row
  const offs = Float32Array.from({ length: w }, (_, x) => Math.max(0, (x + 0.5) / block - 0.5));
  for (let y = 0, i = 0, n = 0; y < h; y++) {
    const off = Math.max(0, (y + 0.5) / block - 0.5);
    const above = Math.floor(off) * across;
    const lower = off - Math.floor(off);
    for (let k = 0; k < across; k++) {
      palely[k] = round.pale[above + k] * (1 - lower) + round.pale[above + across + k] * lower;
      anything[k] = round.any[above + k] * (1 - lower) + round.any[above + across + k] * lower;
    }
    for (let x = 0; x < w; x++, i += 4, n++) {
      const is = keep[n];
      if (!data[i + 3] || is === 255) continue;
      const r = data[i];
      const g = data[i + 1];
      const light = 3 * ((77 * r + 150 * g + 29 * data[i + 2]) >> 8);
      if (eye[n] === 9) {
        for (let c = 0; c < 3; c++) data[i + c] = eyes[light + c];
        continue;
      }
      const left = is < THING ? 0 : (is - THING) / (255 - THING);
      const k = Math.floor(offs[x]);
      const right = offs[x] - k;
      const much = palely[k] * (1 - right) + palely[k + 1] * right;
      const patch = much > PATCH[0] ? Math.min(1, (much - PATCH[0]) / (PATCH[1] - PATCH[0])) : 0;
      const deep = patch ? Math.min(1, Math.max(0, (much / (anything[k] * (1 - right) + anything[k + 1] * right) - DEEP[0]) / (DEEP[1] - DEEP[0]))) : 0;
      const rosy = r - g > PINK[0] ? ramp(r - g, PINK) * ramp(light / 3, ROSE) : 0;
      for (let c = 0; c < 3; c++) {
        let is = dark[light + c];
        if (patch) is = is * (1 - patch) + (rim[light + c] * (1 - deep) + pale[light + c] * deep) * patch;
        if (rosy) is = is * (1 - rosy) + pink[light + c] * rosy;
        if (eye[n]) is += ((eyes[light + c] - is) * eye[n]) / 9;
        data[i + c] = left ? is * (1 - left) + data[i + c] * left : is;
      }
    }
  }
  const { line, sheen } = scales;
  const deep = Math.round(2 * by); // the outermost pixel is one in a large strip too: two of them are a hard line
  if (line) edges(data, w, keep, eye, line, LINED, false, deep);
  if (sheen) edges(data, w, keep, eye, sheen, SHEEN, true, deep);
  return data;
}

/* In the page a dyed coat is a coat like any other. Its films are those of the cat it is dyed from, under names of its own:
   `black-walk-flow` is `tuxedo-walk-flow`, and `dye` says so. An old web view cannot dye, and has the other coats only. */
const DYED = typeof window === 'undefined' || typeof OffscreenCanvas === 'undefined' ? [] : Object.keys(DYES);
/* The name something of the cat it is dyed from has for this coat, and all that is said about that, with such names in it. */
const its = (coat, name) => (name.startsWith(DYES[coat].from) ? coat + name.slice(DYES[coat].from.length) : name);
function renamed(coat, what) {
  if (typeof what === 'string') return its(coat, what);
  if (Array.isArray(what)) return what.map((each) => renamed(coat, each));
  if (!what || typeof what !== 'object') return what;
  return Object.fromEntries(Object.entries(what).map(([key, each]) => [its(coat, key), renamed(coat, each)]));
}
for (const coat of DYED) {
  for (const [name, { then, after, ...m }] of Object.entries(window.MOVES)) {
    if (its(coat, name) !== name) window.MOVES[its(coat, name)] = { ...m, ...(then && { then: its(coat, then) }), ...(after && { after: its(coat, after) }), dye: [coat, name] };
  }
}

/* And what goes by a coat or by the name of a film goes for the dyed one too, unless it has something of its own there. Called
   when all of that is there. */
function inherits() {
  for (const coat of DYED) {
    for (const table of [UNTIL, ARM, BESIDE, TREADS, SHUT, PACED, JOINTS, STANDS, STARTS, DRIFTS, LITTER]) {
      for (const key of Object.keys(table)) if (its(coat, key) !== key) table[its(coat, key)] ??= renamed(coat, table[key]);
    }
    for (const move of SEATED) SEATED.add(its(coat, move));
  }
}

/* What was dyed last is kept as the worker gave it, which is a fraction of what the picture takes once it is read: a cat goes
   from the one film to the other and back again. For `VAT_RESTS` without anybody asking for one, and then it goes too. */
const VAT = 8e6; // bytes
const VAT_RESTS = 600_000; // ms
const vat = new Map(); // name -> the strip, as a file. The one that was asked for longest ago is the first
let vatRests = 0;
const filed = (coat, name, folder) => (folder === 'sprites' ? '' : `${folder}/`) + its(coat, name); // the name it has there

/* Keeps one, and gives it an address. */
function vatted(name, blob) {
  vat.delete(name);
  vat.set(name, blob);
  let all = [...vat.values()].reduce((sum, { size }) => sum + size, 0);
  for (const [old, { size }] of vat) {
    if (all <= VAT) break;
    vat.delete(old);
    all -= size;
  }
  clearTimeout(vatRests);
  vatRests = setTimeout(() => vat.clear(), VAT_RESTS);
  return URL.createObjectURL(blob);
}

/* A strip of the cat a coat is dyed from, in that coat, as a picture with an address of its own. The dyeing is
   done beside the page, by a worker that runs this same file, so that no cat stops for it, and the worker is let go of when
   it has had nothing to do for a while. A strip is large while it is dyed: so they are dyed one after the other. Whoever
   asked for one lets go of its address with URL.revokeObjectURL. `folder`: where its picture is, see stage.js. */
const DYER_REST = 1000; // ms
let dyer = null;
let dyerRests = 0;
let dyeing = null; // what to do when the strip the worker has is done, and when it cannot be
const dyeings = []; // those that were asked for, the one that is being dyed at the head

function dyed(coat, name, folder = 'sprites') {
  const as = filed(coat, name, folder);
  const had = vat.get(as);
  if (had) return Promise.resolve(vatted(as, had));
  const made = new Promise((...ways) => dyeings.push({ coat, name, folder, ways }));
  if (dyeings.length === 1) dyesOn();
  return made;
}

async function dyesOn() {
  while (dyeings.length) {
    const [{ coat, name, folder, ways }] = dyeings;
    await tints(coat, name, folder).then(...ways);
    dyeings.shift();
  }
}

/* Somebody is to be shown in this one already, and the others were only asked for in time: it is the next. */
function hurries(move) {
  const i = dyeings.findIndex(({ coat, name }) => its(coat, name) === move);
  if (i > 1) dyeings.splice(1, 0, ...dyeings.splice(i, 1));
}

async function tints(coat, name, folder) {
  const read = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const picture = await createImageBitmap(img);
    img.src = ''; // or the web view would keep it
    return picture;
  };
  clearTimeout(dyerRests);
  try {
    const both = await Promise.all([read(`${folder}/${name}.webp`), read(`keeps/${name}.webp`)]);
    if (!dyer) {
      dyer = new Worker('dye.js');
      dyer.onmessage = ({ data }) => dyeing?.[data.blob ? 0 : 1](data);
      dyer.onerror = () => { // it could not even be read: the next one who asks gets a new one
        dyer = null;
        dyeing?.[1](new Error('nothing can be dyed'));
      };
    }
    const { from, ...scales } = DYES[coat];
    const here = new Promise((...ways) => (dyeing = ways));
    dyer.postMessage({ scales: { ...scales, ...(name.startsWith(`${from}kit-`) && KITS[coat]) }, both }, both);
    return vatted(filed(coat, name, folder), (await here).blob);
  } finally {
    dyeing = null;
    clearTimeout(dyerRests);
    dyerRests = setTimeout(() => {
      dyer?.terminate();
      dyer = null;
    }, DYER_REST);
  }
}

/* In the worker. The pixels of a strip are some megabytes, and nobody comes for them for a long while: so they are given back
   at once, where that can be done. */
const wrung = (pixels) => void pixels.data.buffer.transfer?.(0);
async function soaked({ data: { scales, both } }) {
  try {
    const { width, height } = both[0];
    const by = width / both[1].width; // there is one keep for a strip, as large as that in sprites/ is
    const canvas = new OffscreenCanvas(width, height);
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    pen.imageSmoothingEnabled = false; // halfway from a thing to the fur beside it is the number of an eye
    const [keep, strip] = both.reverse().map((picture) => {
      pen.clearRect(0, 0, width, height);
      pen.drawImage(picture, 0, 0, width, height);
      picture.close();
      return pen.getImageData(0, 0, width, height);
    });
    const first = new Uint8Array(width * height); // a keep is gray: one of its three colours is enough
    for (let n = 0; n < first.length; n++) first[n] = keep.data[4 * n];
    wrung(keep);
    dyes(strip.data, width, height, scales, first, by);
    pen.putImageData(strip, 0, 0);
    wrung(strip);
    const blob = await canvas.convertToBlob();
    canvas.width = canvas.height = 0; // or the web view would keep it for a while
    postMessage({ blob });
  } catch (error) {
    postMessage({ error: String(error) });
  }
}
if (typeof WorkerGlobalScope !== 'undefined') onmessage = soaked;
