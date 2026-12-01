#!/usr/bin/env python3
"""Line-art stair-step icon previews (same blue/white palette)."""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "build", "icon-preview-line")
os.makedirs(OUT, exist_ok=True)

BLUE = (26, 92, 208)
WHITE = (255, 255, 255)
SS = 4
S = 1024 * SS


def new():
    im = Image.new("RGB", (S, S), WHITE)
    return im, ImageDraw.Draw(im)


def save(im, name):
    im.resize((1024, 1024), Image.LANCZOS).save(os.path.join(OUT, name + ".png"), "PNG")
    print("  ", name)


def pline(d, pts, w, fill=BLUE):
    d.line([(x * SS, y * SS) for x, y in pts], fill=fill, width=w * SS, joint="curve")


def dot(d, x, y, r, fill=BLUE):
    d.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], fill=fill)


# LN1: rising stair polyline + solid arrow at the top-right end
im, d = new()
W = 52
# staircase + arrow shaft as one continuous stroke (no seam bump)
pline(d, [(176, 828), (404, 828), (404, 668), (632, 668), (632, 508), (852, 508), (852, 300)], W)
# arrow head
pline(d, [(772, 380), (852, 300), (932, 380)], W)
save(im, "LN1-stair-solid-arrow")

# LN2: closed hollow staircase outline + hollow arrow
im, d = new()
W = 46
pline(d, [(176, 828), (176, 708), (392, 708), (392, 568), (608, 568),
          (608, 428), (824, 428), (824, 828), (176, 828)], W)
# hollow arrow floating above
pline(d, [(744, 300), (824, 220), (904, 300)], W)
pline(d, [(824, 220), (824, 372)], W)
save(im, "LN2-hollow-step-arrow")

# LN3: 4 finer steps + solid arrow, thinner stroke
im, d = new()
W = 40
pline(d, [(166, 828), (350, 828), (350, 730), (534, 730), (534, 632),
          (718, 632), (718, 534), (878, 534), (878, 340)], W)
pline(d, [(806, 412), (878, 340), (950, 412)], W)
save(im, "LN3-four-thin-arrow")

# LN4: stair polyline + arrow following the diagonal (growth direction)
im, d = new()
W = 50
pline(d, [(176, 828), (404, 828), (404, 668), (632, 668), (632, 508), (852, 508)], W)
# diagonal arrow up-right from the last step corner
pline(d, [(700, 560), (884, 376)], W)
pline(d, [(884, 376), (804, 372)], W)
pline(d, [(884, 376), (888, 456)], W)
save(im, "LN4-stair-diagonal-arrow")

print("previews ->", OUT)
