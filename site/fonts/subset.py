"""Cuts SUITE down to the letters the demo page shows in it. Run it again after a change to the words in site/text:

    python3 site/fonts/subset.py folder-with-SUITE-Heavy.ttf-and-SUITE-Bold.ttf

It takes fonttools and brotli. The whole fonts are at http://sunn.us/suite. Japanese and Chinese are not in them: there
the page is in the font of the system."""
import json
import sys
from pathlib import Path

from fontTools import subset

BUTTONS = ['get', 'send', 'm', 'intel', 'setup', 'share', 'save']  # .main and .other in site.css
here = Path(__file__).parent
words = [json.loads(file.read_text('utf8')) for file in (here.parent / 'text').glob('*.json')]
ascii_ = ''.join(map(chr, range(0x20, 0x7F))) + '’–·…'
shown = {
    'Heavy': ''.join(''.join(each['slogan']) for each in words),
    'Bold': ''.join(each[key] for each in words for key in BUTTONS),
}
for weight, text in shown.items():
    options = subset.Options(flavor='woff2', layout_features=['kern', 'liga', 'ccmp', 'locl'], name_IDs=[0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17])
    font = subset.load_font(str(Path(sys.argv[1]) / f'SUITE-{weight}.ttf'), options)
    cutter = subset.Subsetter(options)
    cutter.populate(text=ascii_ + text)
    cutter.subset(font)
    out = here / f'SUITE-{weight}.woff2'
    subset.save_font(font, str(out), options)
    print(out.name, out.stat().st_size, 'bytes')
