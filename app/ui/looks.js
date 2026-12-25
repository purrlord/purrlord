/* The settings: what the furniture can look like is chosen by pictures of it. All else is in pages.js. */
for (const el of document.querySelectorAll('[data-sight]')) {
  const [kind, look] = el.dataset.sight.split('-');
  el.append(sight(kind, look, kind === 'wheel' ? [72, 80] : [120, 96]));
}
