#!/usr/bin/env python3
"""Wave-of-progress icon previews inspired by the reference image.
Keeps white background + original blue. Line-art style."""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "build", "icon-preview-wave")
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


def dot(d, x, y, r, fill=BLUE):
    d.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], fill=fill)


def pline(d, pts, w, fill=BLUE):
    """draw a smooth thick stroke as overlapping filled discs (no seams).
    fill also short straight runs with quads so straight parts stay crisp."""
    r = w / 2.0
    for (x, y) in pts:
        dot(d, x, y, r, fill)


def arrowhead(d, tip, wing1, wing2, w, fill=BLUE):
    """solid triangle arrow head (plain corners, no bumps)."""
    d.polygon([(x * SS, y * SS) for x, y in [tip, wing1, wing2]], fill=fill)


def catmull(pts, per=26):
    """smooth curve through points via Catmull-Rom interpolation."""
    out = []
    P = [pts[0]] + pts + [pts[-1]]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
                       (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
                       (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
            y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
                       (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
                       (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
            out.append((x, y))
    out.append(pts[-1])
    return out


# control points: rise-fall-rise, net upward, like the reference meme
WAVE = [(150, 830), (280, 690), (390, 800), (500, 630),
        (610, 770), (730, 500), (820, 620), (900, 300)]

# W1: smooth wave + solid arrow at the end
im, d = new()
pline(d, catmull(WAVE), 54)
arrowhead(d, (912, 258), (838, 336), (972, 344), 54)
save(im, "W1-wave-arrow")

# W2: wave + milestone dots at each turning point + arrow
im, d = new()
pline(d, catmull(WAVE), 50)
for (x, y) in [WAVE[1], WAVE[2], WAVE[3], WAVE[4], WAVE[5], WAVE[6]]:
    dot(d, x, y, 20, WHITE)
    dot(d, x, y, 11, BLUE)
arrowhead(d, (912, 258), (838, 336), (972, 344), 50)
save(im, "W2-wave-milestones")

# W3: simpler 2-wave version, thicker stroke, arrow
WAVE2 = [(160, 830), (330, 660), (480, 800), (650, 540), (780, 660), (880, 300)]
im, d = new()
pline(d, catmull(WAVE2), 62)
arrowhead(d, (892, 258), (818, 336), (952, 344), 62)
save(im, "W3-two-wave-bold")

# W4: step-and-wave hybrid - flat landings connected by smooth rises
HYBRID = [(160, 830), (300, 830), (340, 810), (380, 700), (420, 680),
          (520, 680), (560, 660), (600, 540), (640, 520), (760, 520),
          (800, 490), (840, 360), (890, 340)]
im, d = new()
pline(d, catmull(HYBRID, per=16), 52)
arrowhead(d, (902, 300), (832, 378), (962, 386), 52)
save(im, "W4-step-wave-hybrid")

print("previews ->", OUT)
