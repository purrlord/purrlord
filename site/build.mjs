// node site/build.mjs           puts the demo page into site/out, ready to be served from any folder
// node site/build.mjs --serve   and shows it at http://localhost:8080, or the next port that is free
//
// The demo is the strip of the app itself, app/ui, with cats of made-up sessions. This gathers what the page needs of it.
// Pictures are looked for in sprites/ beside the page, so everything lies flat in one folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const site = path.dirname(fileURLToPath(import.meta.url));
const ui = path.join(site, '../app/ui');
const out = path.join(site, 'out');
const read = (...at) => fs.readFileSync(path.join(...at), 'utf8');
const copy = (from, name) => fs.cpSync(path.join(from, name), path.join(out, name), { recursive: true });

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

/* The scripts of the strip, in the order the app reads them. */
const scripts = [...read(ui, 'index.html').matchAll(/<script src="([^"]+)"/g)].map(([, src]) => src);
for (const name of ['cats.css', 'menu.webp', 'menu-kit.webp', 'menu-dyed.webp', 'keeps', 'sprites', ...scripts.filter((src) => !src.startsWith('sprites/'))]) copy(ui, name);
for (const name of ['site.css', 'demo.js', 'art', 'fonts']) copy(site, name);
fs.rmSync(path.join(out, 'fonts/subset.py'));

/* The buttons of the page do what a cat's menu does, by these names in the scripts of the app. If one of them is called
   something else now, better no page than one with dead buttons. */
const strip = scripts.map((src) => read(ui, src)).join('\n');
const [, uses] = /global (.+?) \*\//s.exec(read(site, 'demo.js'));
const missing = uses.split(/[\s,]+/).filter((name) => !new RegExp(`^(?:(?:async )?function\\*? |const |let )${name}\\b`, 'm').test(strip));
if (missing.length) throw new Error(`site/demo.js uses what app/ui does not have any more: ${missing.join(', ')}`);

/* The words: those of the page, and of the app's own the ones that are seen here. */
const said = {};
for (const lang of ['en', 'ko', 'ja', 'zh-Hans']) {
  const [own, app] = [read(site, 'text', `${lang}.json`), read(ui, 'words', `${lang}.json`)].map((text) => JSON.parse(text));
  said[lang] = { ...own, language: app.language, strip: { ...app.strip, lost: own.lost, 'photo-done': own.snapped, 'photo-at': '' }, menu: app.menu, samples: { ...app.samples, tests: own.tests } };
  for (const key of Object.keys(said.en)) if (!said[lang][key]) throw new Error(`site/text/${lang}.json lacks "${key}"`);
}
fs.writeFileSync(path.join(out, 'said.js'), `window.SAID = ${JSON.stringify(said)};\n`);

/* The page itself is in English until its script has run. {{lead}} is a word from site/text/en.json, {{menu.rod}} one of the app's. */
const escaped = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const page = read(site, 'index.html')
  .replace('<!-- the strip -->', scripts.map((src) => `<script src="${src}" defer></script>`).join('\n  '))
  .replace(/\{\{([\w.-]+)\}\}/g, (_, at) => {
    const word = at.split('.').reduce((from, key) => from?.[key], said.en);
    if (typeof word !== 'string') throw new Error(`site/index.html asks for {{${at}}}, and there is no such word`);
    return escaped(word);
  });
fs.writeFileSync(path.join(out, 'index.html'), page);
console.log(`site/out is ready: ${fs.readdirSync(path.join(out, 'sprites')).length} pictures, ${scripts.length} scripts of the app`);

if (process.argv.includes('--serve')) {
  const { createServer } = await import('node:http');
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
  let port = Number(process.env.PORT) || 8080;
  const server = createServer((request, answer) => {
    const asked = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = path.join(out, asked.endsWith('/') ? `${asked}index.html` : asked);
    if (!file.startsWith(out + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return void answer.writeHead(404).end();
    answer.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(answer);
  });
  server.on('listening', () => console.log(`http://localhost:${port}`));
  server.on('error', (error) => {
    if (error.code !== 'EADDRINUSE' || process.env.PORT) throw error; // the one that was asked for, or none
    server.listen(++port, '127.0.0.1');
  });
  server.listen(port, '127.0.0.1');
}
