#!/usr/bin/env python3
"""Refined stair-step icon previews (blue/white palette kept)."""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "build", "icon-preview-fine")
os.makedirs(OUT, exist_ok=True)

BLUE = (26, 92, 208)
BLUE_D = (20, 74, 176)      # same-family deeper blue for optional depth
BLUE_L = (92, 148, 232)     # same-family lighter blue
WHITE = (255, 255, 255)
SS = 4
S = 1024 * SS


def new():
    im = Image.new("RGB", (S, S), WHITE)
    return im, ImageDraw.Draw(im)


def save(im, name):
    im.resize((1024, 1024), Image.LANCZOS).save(os.path.join(OUT, name + ".png"), "PNG")
    print("  ", name)


def rrect(d, box, r, fill):
    d.rounded_rectangle([v * SS for v in box], radius=r * SS, fill=fill)


def steps(d, levels, r=52, colors=None):
    """levels: list of (x0, top, x1, base); draw wide->narrow so outer corners round."""
    levels = sorted(levels, key=lambda t: (t[2] - t[0]), reverse=True)
    for i, (x0, top, x1, base) in enumerate(levels):
        fill = colors[i] if colors else BLUE
        rrect(d, (x0, top, x1, base + 4), r, fill)


def arrow(d, cx, top, bot, half, head, fill=BLUE, r=18):
    """clean up-arrow: sharp triangular head + rounded-bottom shaft."""
    # head triangle (sharp tip, no bumps)
    pts = [(cx, top), (cx + head, top + head), (cx - head, top + head)]
    d.polygon([(x * SS, y * SS) for x, y in pts], fill=fill)
    # shaft with softly rounded bottom, overlapping the head base
    rrect(d, (cx - half, top + head - 10, cx + half, bot), min(r, half), fill)


# R1: 3 rounded steps + rounded floating arrow
im, d = new()
steps(d, [(168, 700, 856, 812), (400, 556, 856, 812), (632, 412, 856, 812)], r=54)
arrow(d, 744, 214, 372, 38, 84)
save(im, "R1-three-round-arrow")

# R2: 4 finer rounded steps + arrow
im, d = new()
steps(d, [(158, 712, 866, 812), (336, 632, 866, 812),
          (514, 552, 866, 812), (692, 472, 866, 812)], r=40)
arrow(d, 780, 268, 438, 34, 76)
save(im, "R2-four-round-arrow")

# R3: 3 rounded steps + white rounded arrow carved in top step
im, d = new()
steps(d, [(168, 700, 856, 812), (400, 556, 856, 812), (632, 412, 856, 812)], r=54)
arrow(d, 744, 452, 690, 34, 76, fill=WHITE)
save(im, "R3-three-round-inside")

# R4: 3 rounded steps, each a slightly deeper blue going up + arrow
im, d = new()
steps(d, [(168, 700, 856, 812), (400, 556, 856, 812), (632, 412, 856, 812)],
      r=54, colors=[BLUE_L, BLUE, BLUE_D])
arrow(d, 744, 214, 372, 38, 84, fill=BLUE_D)
save(im, "R4-three-shaded")

# R5: 3 rounded steps + arrow grown out of the top step (connected)
im, d = new()
steps(d, [(168, 700, 856, 812), (400, 556, 856, 812), (632, 412, 856, 812)], r=54)
arrow(d, 744, 196, 420, 40, 88)
rrect(d, (704, 400, 784, 440), 18, BLUE)   # bridge arrow into top step
save(im, "R5-three-connected")

print("previews ->", OUT)
