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
   with a line round it, or it is lost on a light window. Round black fur there is none that could be seen. */
const DYES = {
  black: {
    from: 'tuxedo',
    dark: [[0, [9, 8, 8]], [30, [19, 17, 17]], [55, [36, 33, 31]], [90, [64, 59, 56]], [130, [88, 82, 78]], [255, [150, 144, 139]]],
    rim: [[0, [9, 8, 8]], [30, [19, 17, 17]], [55, [36, 33, 31]], [100, [36, 33, 31]], [190, [34, 31, 29]], [230, [41, 38, 36]], [255, [55, 51, 48]]],
    pale: [[0, [9, 8, 8]], [60, [15, 13, 13]], [130, [21, 19, 18]], [190, [30, 27, 26]], [230, [41, 38, 36]], [255, [57, 53, 50]]],
    eyes: [[0, [8, 8, 7]], [50, [24, 24, 15]], [90, [88, 91, 42]], [140, [152, 156, 72]], [190, [194, 196, 108]], [220, [226, 227, 178]], [255, [255, 255, 250]]],
    pink: [[0, [14, 11, 11]], [70, [38, 29, 28]], [120, [68, 51, 49]], [150, [62, 47, 45]], [255, [70, 56, 53]]],
  },
  gray: {
    from: 'tuxedo',
    dark: [[0, [22, 23, 26]], [14, [44, 46, 51]], [28, [70, 73, 81]], [50, [97, 101, 111]], [90, [122, 127, 138]], [130, [142, 148, 159]], [255, [208, 212, 219]]],
    rim: [[0, [22, 23, 26]], [14, [44, 46, 51]], [28, [70, 73, 81]], [50, [97, 101, 111]], [70, [107, 112, 122]], [190, [108, 113, 123]], [230, [117, 122, 132]], [255, [132, 137, 148]]],
    pale: [[0, [22, 23, 26]], [60, [54, 57, 63]], [130, [78, 82, 90]], [190, [101, 105, 115]], [230, [117, 122, 132]], [255, [135, 140, 151]]],
    eyes: [[0, [8, 8, 8]], [50, [22, 26, 18]], [90, [78, 92, 48]], [140, [140, 158, 86]], [190, [186, 200, 124]], [220, [222, 230, 190]], [255, [255, 255, 252]]],
    pink: [[0, [24, 22, 24]], [70, [70, 64, 68]], [120, [124, 106, 109]], [150, [100, 92, 98]], [255, [120, 112, 118]]],
  },
  white: {
    from: 'tuxedo',
    dark: [[0, [92, 82, 74]], [12, [134, 123, 114]], [26, [196, 188, 179]], [40, [224, 218, 210]], [60, [238, 233, 226]], [90, [245, 241, 235]], [130, [248, 246, 241]], [255, [252, 250, 247]]],
    rim: [[0, [92, 82, 74]], [12, [134, 123, 114]], [26, [196, 188, 179]], [40, [224, 218, 210]], [60, [238, 233, 226]], [200, [241, 237, 231]], [255, [252, 250, 247]]],
    pale: [[0, [92, 82, 74]], [60, [128, 116, 106]], [130, [176, 165, 155]], [190, [217, 209, 200]], [225, [241, 237, 230]], [255, [252, 250, 247]]],
    eyes: [[0, [12, 13, 17]], [45, [30, 40, 54]], [80, [74, 110, 142]], [130, [118, 164, 198]], [190, [170, 204, 226]], [220, [216, 231, 240]], [255, [255, 255, 255]]],
    line: [138, 124, 113],
    pink: [[0, [70, 54, 52]], [70, [168, 122, 118]], [120, [222, 176, 170]], [150, [226, 172, 166]], [200, [240, 204, 198]], [255, [250, 232, 228]]],
  },
};
/* A kitten has the scales of its coat, but for these. Its fur is lighter to begin with, and the sheen on it stronger. */
const KITS = {
  black: {
    dark: [[0, [9, 8, 8]], [30, [19, 17, 17]], [55, [33, 30, 29]], [80, [46, 42, 40]], [120, [65, 60, 57]], [255, [126, 120, 115]]],
    rim: [[0, [9, 8, 8]], [30, [19, 17, 17]], [55, [32, 29, 28]], [80, [39, 36, 34]], [190, [37, 34, 32]], [230, [42, 39, 37]], [255, [54, 50, 47]]],
    pale: [[0, [9, 8, 8]], [60, [18, 16, 16]], [130, [25, 23, 22]], [190, [34, 31, 29]], [230, [42, 39, 37]], [255, [54, 50, 47]]],
  },
  gray: {
    dark: [[0, [22, 23, 26]], [14, [44, 46, 51]], [28, [70, 73, 81]], [50, [92, 96, 106]], [80, [110, 115, 125]], [120, [128, 133, 144]], [255, [204, 208, 215]]],
  },
  white: {
    dark: [[0, [92, 82, 74]], [12, [134, 123, 114]], [28, [196, 188, 179]], [45, [222, 215, 207]], [70, [236, 231, 224]], [100, [244, 240, 234]], [130, [248, 245, 240]], [255, [252, 250, 247]]],
  },
};
const PALE = [105, 150]; // how light fur is that is not dark any more, and how light it is when it is surely pale
const PATCH = [0.1, 0.3]; // so much of what is round about is pale fur, and it is no whisker but the beginning of a patch
const DEEP = [0.6, 0.9]; // so much of the fur round about is pale, and it is the middle of a patch: what is darker there is a line, and not the fur beside it
const PINK = [21, 33]; // more red than green by so much is the beginning of pink. A bare belly and the shine of a bowl stay below it
const ROSE = [48, 88]; // and so light it is for that: what is darker is brown fur
const [EYE, THING] = [40, 128]; // what the numbers of a keep mean: from the first on it is an eye, from the second on a thing, or glass
const LINED = [0.8, 0.3]; // so much of its colour the line has in the outermost pixel, and in the one beside it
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
function patches(data, w, h) {
  const across = Math.ceil(w / BLOCK) + 1;
  const down = Math.ceil(h / BLOCK) + 1;
  const share = Float32Array.from({ length: 256 }, (_, v) => ramp(v, PALE) / BLOCK ** 2);
  let pale = new Float32Array(across * down);
  let any = new Float32Array(across * down);
  for (let y = 0, i = 0; y < h; y++) {
    const row = across * Math.floor(y / BLOCK);
    for (let x = 0; x < w; x++, i += 4) {
      if (data[i + 3] < 128) continue;
      const at = row + Math.floor(x / BLOCK);
      pale[at] += share[(77 * data[i] + 150 * data[i + 1] + 29 * data[i + 2]) >> 8];
      any[at] += 1 / BLOCK ** 2;
    }
  }
  const softly = (some, step) => some.map((v, i) => (v * 2 + (some[i - step] || 0) + (some[i + step] || 0)) / 4); // a block and its two neighbours
  for (const step of [1, across]) [pale, any] = [softly(pale, step), softly(any, step)];
  return { pale, any, across };
}

/* Dyes the pixels of a strip, four numbers each, `w` in a row. `keep` has a number for each pixel, see tools/keeps.py: an
   EYE, or from THING on how much is left as it is, and 0 is fur. */
function dyes(data, w, h, scales, keep) {
  const [dark, rim, pale, pink, eyes] = [scales.dark, scales.rim, scales.pale, scales.pink, scales.eyes].map(scale);
  const round = patches(data, w, h);
  const { across } = round;
  const { line } = scales;
  const bare = (i, step) => 255 - Math.min(data[i - step + 3] ?? 255, data[i + step + 3] ?? 255, data[i - step * w + 3] ?? 255, data[i + step * w + 3] ?? 255); // how much nothing there is beside a pixel
  const eye = new Uint8Array(w * h); // how many of a pixel and the eight round it are in an eye: its edge is soft
  for (let n = 0; n < keep.length; n++) {
    if (keep[n] < EYE || keep[n] >= THING) continue;
    for (let row = n - w; row <= n + w; row += w) for (let at = row - 1; at <= row + 1; at++) eye[at]++;
  }
  const [palely, anything] = [new Float32Array(across), new Float32Array(across)]; // of the blocks above and below, as much as there is of each in a row
  const offs = Float32Array.from({ length: w }, (_, x) => Math.max(0, (x + 0.5) / BLOCK - 0.5));
  for (let y = 0, i = 0, n = 0; y < h; y++) {
    const off = Math.max(0, (y + 0.5) / BLOCK - 0.5);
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
      const edge = line && !left ? Math.max((LINED[0] * bare(i, 4)) / 255, (LINED[1] * bare(i, 8)) / 255) : 0;
      for (let c = 0; c < 3; c++) {
        let is = dark[light + c];
        if (patch) is = is * (1 - patch) + (rim[light + c] * (1 - deep) + pale[light + c] * deep) * patch;
        if (rosy) is = is * (1 - rosy) + pink[light + c] * rosy;
        if (edge && is > line[c]) is += (line[c] - is) * edge;
        if (eye[n]) is += ((eyes[light + c] - is) * eye[n]) / 9;
        data[i + c] = left ? is * (1 - left) + data[i + c] * left : is;
      }
    }
  }
  return data;
}

/* In the page: a strip of the cat a coat is dyed from, in that coat, as a picture with an address of its own. The dyeing is
   done beside the page, by a worker that runs this same file, so that no cat stops for it, and the worker is let go of when
   it has had nothing to do for a while. Whoever asked for a strip lets go of its address with URL.revokeObjectURL. */
const dyeing = new Map(); // the number of what was asked for -> what to do when it is here; null until the worker has it
const DYER_REST = 3000; // ms
let dyer = null;
let dyeings = 0;
let dyerRests = 0;

async function dyed(coat, name) {
  const read = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const picture = await createImageBitmap(img);
    img.src = ''; // or the web view would keep it
    return picture;
  };
  const id = ++dyeings;
  dyeing.set(id, null);
  clearTimeout(dyerRests);
  try {
    const both = await Promise.all([read(`sprites/${name}.webp`), read(`keeps/${name}.webp`)]);
    if (!dyer) {
      dyer = new Worker('dye.js');
      dyer.onmessage = ({ data }) => dyeing.get(data.id)?.[data.blob ? 0 : 1](data);
      dyer.onerror = () => { // it could not even be read: nobody waits for it any longer, and the next one who asks gets a new one
        dyer = null;
        for (const ways of dyeing.values()) ways?.[1](new Error('nothing can be dyed'));
      };
    }
    const { from, ...scales } = DYES[coat];
    const here = new Promise((...ways) => dyeing.set(id, ways));
    dyer.postMessage({ id, scales: { ...scales, ...(name.startsWith(`${from}kit-`) && KITS[coat]) }, both }, both);
    return URL.createObjectURL((await here).blob);
  } finally {
    dyeing.delete(id);
    if (!dyeing.size) {
      clearTimeout(dyerRests);
      dyerRests = setTimeout(() => {
        dyer?.terminate();
        dyer = null;
      }, DYER_REST);
    }
  }
}

/* In the worker. */
async function soaked({ data: { id, scales, both } }) {
  try {
    const { width, height } = both[0];
    const canvas = new OffscreenCanvas(width, height);
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    const [keep, strip] = both.reverse().map((picture) => {
      pen.clearRect(0, 0, width, height);
      pen.drawImage(picture, 0, 0);
      picture.close();
      return pen.getImageData(0, 0, width, height);
    });
    const first = new Uint8Array(width * height); // a keep is gray: one of its three colours is enough
    for (let n = 0; n < first.length; n++) first[n] = keep.data[4 * n];
    dyes(strip.data, width, height, scales, first);
    pen.putImageData(strip, 0, 0);
    const blob = await canvas.convertToBlob();
    canvas.width = canvas.height = 0; // or the web view would keep it for a while
    postMessage({ id, blob });
  } catch (error) {
    postMessage({ id, error: String(error) });
  }
}
if (typeof WorkerGlobalScope !== 'undefined') onmessage = soaked;
