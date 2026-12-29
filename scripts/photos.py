"""Turn the original portraits in public/player-images into the small ones the site uses.

    python scripts/photos.py

For each photo it writes public/players/<name>.webp (the full cut-out) and public/players/face/<name>.webp
(head and shoulders for lists). A player gets a photo when their name matches a file name. Needs Pillow.
"""
import re, sys, unicodedata
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent / 'public'
source, out = root / 'player-images', root / 'players'
# Files spelled differently from the player pool.
ALIAS = {'vaibhav-sooryavanshi': 'vaibhav-suryavanshi', 'mahendra-singh-dhoni': 'ms-dhoni', 'mitch-marsh': 'mitchell-marsh', 'mitch-santner': 'mitchell-santner', 'mohammad-shami': 'mohammed-shami', 'thangarasu-natarajan': 't-natarajan', 'rasikh-dar': 'rasikh-salam-dar', 'digvesh-singh-rathi': 'digvesh-rathi'}

def slug(name):
    plain = unicodedata.normalize('NFD', name).encode('ascii', 'ignore').decode().lower()
    name = re.sub(r'[^a-z0-9]+', '-', plain).strip('-')
    return ALIAS.get(name, name)

(out / 'face').mkdir(parents=True, exist_ok=True)
files = sorted(source.glob('*.png'))
if not files: sys.exit(f'No photos in {source}')
for f in files:
    im = Image.open(f).convert('RGBA')
    left, top, right, bottom = im.getbbox()
    # Trim the empty space above and beside the player, keeping them centred.
    middle, half = im.width / 2, max(im.width / 2 - left, right - im.width / 2)
    full = im.crop((int(middle - half), top, int(middle + half), im.height))
    full.save(out / f'{slug(f.stem)}.webp', quality=78, alpha_quality=85, method=6)
    # The head is centred on the widest solid row near the top, not on the shoulders.
    band = im.getchannel('A').crop((0, top + 40, im.width, top + 150)).point(lambda a: 255 if a > 128 else 0).getbbox()
    cx, size = (band[0] + band[2]) / 2 if band else middle, 300
    face = im.crop((int(cx - size / 2), top - 24, int(cx + size / 2), top - 24 + size)).resize((176, 176), Image.LANCZOS)
    face.save(out / 'face' / f'{slug(f.stem)}.webp', quality=82, method=6)
print(len(files), 'photos ready')
