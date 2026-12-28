#!/usr/bin/env python3
"""Build the SlideWorks brand files from the app icon's drawing and one OFL font.

Writes, next to this folder (design/brand/):
  logo/   mark, mark-dark, mark-mono, favicon, lockup-light, lockup-dark, app-icon, adaptive-icon-foreground (SVG)
  png/    app icon (plus standard sizes), Android adaptive foreground, splash, favicons and favicon.ico, PWA icons,
          lockups, social cards
  overview.png

The drawing comes from store/assets/_shared/mark.js, the file the app store icons are exported from, so the logo and
the app icon can't drift apart. The colours come from the SPA's default theme (src/SlideWorks.Client/src/theme/tokens.css).
The wordmark is outlined, so nothing depends on a font being installed. Needs node on PATH to read mark.js.

    uv venv /tmp/brand-venv && VIRTUAL_ENV=/tmp/brand-venv uv pip install -r requirements.txt
    /tmp/brand-venv/bin/python build.py --fonts /tmp/brand-fonts

--fonts is a cache folder: the variable fonts are downloaded there once from github.com/google/fonts.
"""

import argparse
import io
import json
import re
import struct
import subprocess
import urllib.request
from pathlib import Path

import resvg_py
import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

BRAND = Path(__file__).resolve().parent.parent
REPO = BRAND.parent.parent
MARK_JS = REPO / "store/assets/_shared/mark.js"
TOKENS_CSS = REPO / "src/SlideWorks.Client/src/theme/tokens.css"
FONT_URLS = {
    "PlusJakartaSans.ttf": "https://github.com/google/fonts/raw/main/ofl/plusjakartasans/PlusJakartaSans%5Bwght%5D.ttf",
    "Inter.ttf": "https://github.com/google/fonts/raw/main/ofl/inter/Inter%5Bopsz,wght%5D.ttf",
}
# The wordmark: Plus Jakarta Sans Bold, the app's heading font. Labels on overview.png: Inter Medium.
WORDMARK = {"wght": 700}
LABEL = {"wght": 500, "opsz": 14}

# Each logo file, and the mark.js variant it is drawn from.
DRAWINGS = {
    "mark": "mark",
    "mark-dark": "mark-dark",
    "mark-mono": "mark-mono",
    "favicon": "mark",
    "app-icon": "light",
    "adaptive-icon-foreground": "foreground",
    "splash-icon": "splash-light",
    "splash-icon-dark": "splash-dark",
}
# Only drawn as PNGs: the app's splash screens don't take an SVG.
PNG_ONLY = ("splash-icon", "splash-icon-dark")


def num(n):
    return f"{n:.2f}".rstrip("0").rstrip(".")


class Face:
    """One static instance of a variable font, for shaping (HarfBuzz) and outlines (fontTools)."""

    def __init__(self, path, axes):
        font = instantiateVariableFont(TTFont(path), axes)
        data = io.BytesIO()
        font.save(data)
        self.tt = TTFont(io.BytesIO(data.getvalue()))
        self.glyphs = self.tt.getGlyphSet()
        self.order = self.tt.getGlyphOrder()
        self.hb = hb.Font(hb.Face(data.getvalue()))
        self.upem = self.tt["head"].unitsPerEm

    def _shape(self, text):
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(self.hb, buf, {"kern": True, "liga": True})
        return buf.glyph_infos, buf.glyph_positions

    def width(self, text, size, tracking=0.0):
        _, positions = self._shape(text)
        advance = sum(p.x_advance for p in positions) + tracking * self.upem * (len(positions) - 1)
        return advance * size / self.upem

    def path(self, text, size, x, y, tracking=0.0):
        """SVG path data for text set at size with its baseline starting at (x, y). tracking is in em."""
        infos, positions = self._shape(text)
        scale = size / self.upem
        pen_x, parts = 0.0, []
        for info, pos in zip(infos, positions):
            pen = SVGPathPen(self.glyphs, ntos=num)
            moved = TransformPen(pen, (scale, 0, 0, -scale, x + (pen_x + pos.x_offset) * scale, y - pos.y_offset * scale))
            self.glyphs[self.order[info.codepoint]].draw(moved)
            parts.append(pen.getCommands())
            pen_x += pos.x_advance + tracking * self.upem
        return " ".join(p for p in parts if p)

    def cap_height(self, size):
        pen = BoundsPen(self.glyphs)
        self.glyphs[self.tt.getBestCmap()[ord("H")]].draw(pen)
        return pen.bounds[3] * size / self.upem


def fetch_fonts(cache):
    cache.mkdir(parents=True, exist_ok=True)
    for name, url in FONT_URLS.items():
        if not (cache / name).exists():
            urllib.request.urlretrieve(url, cache / name)


def theme_colours():
    """The --sw-* hex colours of the SPA's default theme, by name without the prefix."""
    light = TOKENS_CSS.read_text().split("@media (prefers-color-scheme: dark)")[0]
    return dict(re.findall(r"^\s*--sw-([\w-]+):\s*(#[0-9a-f]{6});", light, re.M))


def read_drawings():
    """Run mark.js in node and return (viewBox, inner SVG) for every file in DRAWINGS."""
    script = (
        "globalThis.window = {};"
        "(0, eval)(require('node:fs').readFileSync(0, 'utf8'));"
        f"const names = {json.dumps(sorted(set(DRAWINGS.values())))};"
        "console.log(JSON.stringify(Object.fromEntries(names.map((n) => [n, window.SW.mark(n, 1024)]))));"
    )
    done = subprocess.run(["node", "-e", script], input=MARK_JS.read_text(), capture_output=True, text=True, check=True)
    drawn = json.loads(done.stdout)
    return {name: scoped(drawn[variant], name) for name, variant in DRAWINGS.items()}


def scoped(svg_text, name):
    """Split a drawing into a square viewBox around it and its body, with ids of its own so two can be inlined on one page."""
    x, y, w, h = map(float, re.search(r'viewBox="([^"]+)"', svg_text).group(1).split())
    side = max(w, h)
    view_box = " ".join(num(n) for n in (x - (side - w) / 2, y - (side - h) / 2, side, side))
    body = re.sub(r"^<svg[^>]*>|</svg>$", "", svg_text).replace("<defs></defs>", "")
    body = re.sub(r'id="(\w+)"', rf'id="sw-{name}-\1"', body)
    return view_box, re.sub(r"url\(#(\w+)\)", rf"url(#sw-{name}-\1)", body)


def svg(view_box, body, w=None, h=None, label="SlideWorks"):
    size = f' width="{w}" height="{h}"' if w else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view_box}"{size} role="img" aria-label="{label}">'
        f"<title>{label}</title>{body}</svg>\n"
    )


def inner(svg_text):
    return svg_text.split("</title>", 1)[1].rsplit("</svg>", 1)[0]


def rescope(body, suffix):
    """Give a body its own ids again, for drawing the same one several times in one picture."""
    return re.sub(r"(sw-[\w-]+)(?=[\")])", rf"\1-{suffix}", body)


def lockup(name, mark_body, ink, face):
    """The mark, 52 high, plus "SlideWorks" in Plus Jakarta Sans Bold."""
    size, gap, tracking = 47, 18, -0.03
    baseline = 26 + face.cap_height(size) / 2
    width = round(52 + gap + face.width("SlideWorks", size, tracking) + 2, 2)
    body = (
        f'<g transform="scale({52 / 1024})">{rescope(mark_body, name)}</g>'
        f'<path d="{face.path("SlideWorks", size, 52 + gap, baseline, tracking)}" fill="{ink}"/>'
    )
    return svg(f"0 0 {num(width)} 52", body), width


def png_bytes(svg_text, width, height):
    return bytes(resvg_py.svg_to_bytes(svg_string=svg_text, width=width, height=height, skip_system_fonts=True))


def png(svg_text, out, width, height):
    out.parent.mkdir(parents=True, exist_ok=True)
    data = png_bytes(svg_text, width, height)
    drawn = struct.unpack(">II", data[16:24])
    if drawn != (width, height):
        raise SystemExit(f"{out.name}: drawn {drawn[0]}x{drawn[1]}, expected {width}x{height}")
    out.write_bytes(data)


def ico(svg_text, out, sizes):
    """A .ico holding one PNG per size (Vista and later read PNG entries), for /favicon.ico requests."""
    images = [png_bytes(svg_text, s, s) for s in sizes]
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = len(header) + 16 * len(images)
    entries, blobs = b"", b""
    for size, data in zip(sizes, images):
        dim = 0 if size >= 256 else size
        entries += struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(data), offset)
        blobs += data
        offset += len(data)
    out.write_bytes(header + entries + blobs)


def social_card(ground, lockup_svg, lockup_width):
    """1200 x 630 link preview (Open Graph, X, Slack, LinkedIn): the lockup centred on the ground colour."""
    W, H = 1200, 630
    scale = min(0.7 * W / lockup_width, 2.6)
    x, y = (W - lockup_width * scale) / 2, (H - 52 * scale) / 2
    body = f'<rect width="{W}" height="{H}" fill="{ground}"/><g transform="translate({num(x)} {num(y)}) scale({num(scale)})">{inner(lockup_svg)}</g>'
    return svg(f"0 0 {W} {H}", body, W, H)


def overview(theme, label_face, marks):
    """One picture of the kit on light and dark: lockups, icons at real sizes and the brand colours."""
    W, H = 1600, 800
    sides = (
        ("light", theme["paper"], theme["ink"], theme["muted"], ("accent", "accent-dark", "accent-light", "stamp", "paper", "card", "ink", "muted")),
        ("dark", theme["night"], theme["card"], theme["night-muted"], ("accent", "accent-dark", "accent-glow", "stamp", "night", "night-line", "night-2", "night-muted")),
    )
    parts = []
    for i, (side, ground, ink, muted, names) in enumerate(sides):
        x0 = i * W / 2
        parts.append(f'<rect x="{x0}" y="0" width="{W / 2}" height="{H}" fill="{ground}"/>')

        def label(text, x, y, size=15, colour=muted):
            parts.append(f'<path d="{label_face.path(text, size, x, y)}" fill="{colour}"/>')

        def icons(name, x, y, sizes, gap, rounded=False):
            body = inner(marks[name])
            for size in sizes:
                key = f"{side}-{name}-{size}"
                drawing = rescope(body, key)
                if rounded:
                    drawing = f'<clipPath id="r-{key}"><rect width="1024" height="1024" rx="230"/></clipPath><g clip-path="url(#r-{key})">{drawing}</g>'
                parts.append(f'<svg x="{x}" y="{y}" width="{size}" height="{size}" viewBox="0 0 1024 1024">{drawing}</svg>')
                label(f"{size}", x, y + size + 22, 13)
                x += size + gap

        label(side.capitalize(), x0 + 56, 64, 18, ink)
        parts.append(f'<g transform="translate({x0 + 56} 104) scale(1.6)">{inner(marks[f"lockup-{side}"])}</g>')
        label("App icon", x0 + 56, 286)
        icons("app-icon", x0 + 56, 300, (120, 60, 32, 16), 28, rounded=True)
        label("Mark / favicon", x0 + 470, 286)
        icons("mark" if side == "light" else "mark-dark", x0 + 470, 300, (64, 32, 16), 24)
        label("Colours (--sw-*)", x0 + 56, 506)
        for k, name in enumerate(names):
            x, y = x0 + 56 + k % 4 * 172, 520 + k // 4 * 108
            parts.append(f'<rect x="{x}" y="{y}" width="156" height="56" rx="8" fill="{theme[name]}" stroke="{muted}" stroke-opacity=".4"/>')
            label(name, x, y + 76, 13, ink)
            label(theme[name], x, y + 94, 12)
    return svg(f"0 0 {W} {H}", "".join(parts), W, H, "SlideWorks brand overview")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--fonts", type=Path, required=True, help="font cache folder")
    args = parser.parse_args()
    fetch_fonts(args.fonts)

    theme = theme_colours()
    wordmark = Face(args.fonts / "PlusJakartaSans.ttf", WORDMARK)
    label_face = Face(args.fonts / "Inter.ttf", LABEL)

    drawings = read_drawings()
    marks = {name: svg(view_box, body) for name, (view_box, body) in drawings.items()}
    marks["lockup-light"], light_w = lockup("lockup-light", drawings["mark"][1], theme["ink"], wordmark)
    marks["lockup-dark"], dark_w = lockup("lockup-dark", drawings["mark-dark"][1], theme["card"], wordmark)

    logo = BRAND / "logo"
    logo.mkdir(exist_ok=True)
    for name, text in marks.items():
        if name not in PNG_ONLY:
            (logo / f"{name}.svg").write_text(text)

    out = BRAND / "png"
    png(marks["app-icon"], out / "app-icon-1024.png", 1024, 1024)
    png(marks["adaptive-icon-foreground"], out / "adaptive-icon-foreground-1024.png", 1024, 1024)
    png(marks["splash-icon"], out / "splash-icon-1024.png", 1024, 1024)
    png(marks["splash-icon-dark"], out / "splash-icon-dark-1024.png", 1024, 1024)
    png(marks["app-icon"], out / "apple-touch-icon-180.png", 180, 180)
    png(marks["app-icon"], out / "icon-192.png", 192, 192)
    png(marks["app-icon"], out / "icon-512.png", 512, 512)
    png(marks["favicon"], out / "favicon-32.png", 32, 32)
    png(marks["favicon"], out / "favicon-16.png", 16, 16)
    png(marks["lockup-light"], out / "lockup-light-104h.png", round(light_w * 2), 104)
    png(marks["lockup-dark"], out / "lockup-dark-104h.png", round(dark_w * 2), 104)
    # Standard square sizes of the app icon for third-party sites: 120 is the Google OAuth consent-screen logo,
    # 500 suits GitHub, Slack and other avatars, the rest cover extension stores and integrations.
    for size in (48, 64, 96, 120, 128, 256, 500):
        png(marks["app-icon"], out / f"app-icon-{size}.png", size, size)
    ico(marks["favicon"], out / "favicon.ico", (16, 32, 48))
    png(social_card(theme["paper"], marks["lockup-light"], light_w), out / "social-card-1200x630.png", 1200, 630)
    png(social_card(theme["night"], marks["lockup-dark"], dark_w), out / "social-card-dark-1200x630.png", 1200, 630)
    png(overview(theme, label_face, marks), BRAND / "overview.png", 1600, 800)


if __name__ == "__main__":
    main()
