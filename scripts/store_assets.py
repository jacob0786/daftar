"""Make the pictures the app stores ask for, from Daftar's own icon and book artwork.

Microsoft Store tiles -> desktop/build/appx/   (packed into the MSIX by electron-builder)
Play Store icon and feature graphic -> store/play/

Run: python scripts/store_assets.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONTS = Path("C:/Windows/Fonts")
BOOK = ROOT / "assets" / "images" / "splash-icon.png"  # the book on its own, transparent

PAPER = (247, 242, 230)
BAND = (234, 225, 203)
GREEN = (10, 79, 52)
INK = (30, 36, 32)
MUTED = (96, 106, 99)
GOLD = (196, 140, 30)


def font(name, size):
    return ImageFont.truetype(str(FONTS / name), size)


def book(height):
    """The book artwork, trimmed and scaled to the given height."""
    b = Image.open(BOOK).convert("RGBA")
    b = b.crop(b.getbbox())
    return b.resize((round(b.width * height / b.height), height), Image.LANCZOS)


def tile(w, h, book_share):
    """A paper-coloured tile with the book centred, filling book_share of the shorter side."""
    img = Image.new("RGBA", (w, h), PAPER + (255,))
    b = book(round(min(w, h) * book_share))
    img.alpha_composite(b, ((w - b.width) // 2, (h - b.height) // 2))
    return img


def microsoft_tiles():
    out = ROOT / "desktop" / "build" / "appx"
    out.mkdir(parents=True, exist_ok=True)
    sizes = {
        "StoreLogo.png": (50, 50),
        "Square44x44Logo.png": (44, 44),
        "SmallTile.png": (71, 71),
        "Square150x150Logo.png": (150, 150),
        "LargeTile.png": (310, 310),
        "Wide310x150Logo.png": (310, 150),
    }
    for name, (w, h) in sizes.items():
        # Draw at 4x and shrink, so small tiles stay crisp
        tile(w * 4, h * 4, 0.72 if w == h else 0.8).resize((w, h), Image.LANCZOS).save(out / name)
    print("Microsoft tiles ->", out)


def play_graphics():
    out = ROOT / "store" / "play"
    out.mkdir(parents=True, exist_ok=True)

    # 512x512 app icon on the paper colour (Play wants no transparency)
    tile(2048, 2048, 0.72).resize((512, 512), Image.LANCZOS).convert("RGB").save(out / "icon-512.png")

    # 1024x500 feature graphic: book on a paper band, name and one line
    W, H = 1024, 500
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 380, H], fill=BAND)
    b = book(330)
    img.paste(b, ((380 - b.width) // 2, (H - b.height) // 2), b)
    x = 440
    d.text((x, 120), "Daftar", font=font("segoeuib.ttf", 92), fill=INK)
    d.text((x, 245), "Private notes and checklists", font=font("segoeui.ttf", 36), fill=INK)
    for i, f in enumerate(["Locked notes, encrypted", "Calendar with Hijri dates", "Sync with your own database"]):
        y = 318 + i * 42
        d.ellipse([x, y + 11, x + 11, y + 22], fill=GOLD)
        d.text((x + 26, y), f, font=font("segoeui.ttf", 26), fill=MUTED)
    img.save(out / "feature-graphic.png")
    print("Play graphics ->", out)


if __name__ == "__main__":
    microsoft_tiles()
    play_graphics()
