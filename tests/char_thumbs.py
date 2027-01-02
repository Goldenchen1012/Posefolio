"""Crop generated character examples to 200 px WebP thumbnails (static/chars/<group>/<id>.webp)."""
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "static/chars/src"
OUT = ROOT / "static/chars"
COPIES = [("base.png", "age/22-26"), ("base.png", "hair/highPonytail"), ("base.png", "makeup/natural"),
          ("base.png", "expression/smile")]


def thumb(path, target):
    with Image.open(path) as im:
        im = im.convert("RGB")
        side = min(im.size)
        left = (im.width - side) // 2
        top = int((im.height - side) * 0.36)  # keep the face centred
        im = im.crop((left, top, left + side, top + side)).resize((200, 200), Image.Resampling.LANCZOS)
        target.parent.mkdir(parents=True, exist_ok=True)
        im.save(target, "WEBP", quality=82, method=6)
        return target.stat().st_size


if __name__ == "__main__":
    missing = []
    total = 0
    for key, value in COPIES:
        total += thumb(SRC / key, OUT / (value + ".webp"))
    for path in sorted(SRC.rglob("*.png")):
        if path.name == "base.png" and path.parent == SRC:
            continue
        rel = path.relative_to(SRC).with_suffix("")
        total += thumb(path, OUT / (str(rel).replace("\\", "/") + ".webp"))
    sys.stdout.write(f"thumbs {total / 1024:.0f} KB\n")
