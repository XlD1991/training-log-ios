#!/usr/bin/env python3
"""Fine-line wave-of-progress icon previews.
Same white background + original blue, thinner refined strokes."""
import os, math
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "build", "icon-preview-fine-wave")
os.makedirs(OUT, exist_ok=True)

BLUE = (26, 92, 208)
WHITE = (255, 255, 255)
SS = 5
S = 1024 * SS


def new():
    im = Image.new("RGB", (S, S), WHITE)
    return im, ImageDraw.Draw(im)


def save(im, name):
    im.resize((1024, 1024), Image.LANCZOS).save(os.path.join(OUT, name + ".png"), "PNG")
    print("  ", name)


def dot(d, x, y, r, fill=BLUE):
    d.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], fill=fill)


def stroke(d, pts, w, fill=BLUE, w_end=None):
    """smooth continuous stroke via densely overlapping discs.
    w_end != None -> radius tapers linearly from w to w_end (progress feel)."""
    segs = []
    total = 0.0
    for i in range(len(pts) - 1):
        x1, y1 = pts[i]; x2, y2 = pts[i + 1]
        dist = math.hypot(x2 - x1, y2 - y1)
        segs.append((x1, y1, x2, y2, dist, total))
        total += dist
    r0 = w / 2.0
    r1 = (w_end if w_end is not None else w) / 2.0
    for x1, y1, x2, y2, dist, acc in segs:
        n = max(1, int(dist / (min(r0, r1) * 0.4)))
        for j in range(n):
            t = j / n
            x = x1 + (x2 - x1) * t
            y = y1 + (y2 - y1) * t
            g = (acc + dist * t) / total if total else 0
            r = r0 + (r1 - r0) * g
            dot(d, x, y, r, fill)
    dot(d, *pts[-1], r1, fill)


def arrow(d, tip, tail, length, half_w, fill=BLUE, outline=False):
    """solid or hollow arrowhead aligned to the stroke direction."""
    dx, dy = tip[0] - tail[0], tip[1] - tail[1]
    L = math.hypot(dx, dy); ux, uy = dx / L, dy / L
    bx, by = tip[0] - ux * length, tip[1] - uy * length
    px, py = -uy, ux
    w1 = (bx + px * half_w, by + py * half_w)
    w2 = (bx - px * half_w, by - py * half_w)
    poly = [(tip[0] * SS, tip[1] * SS), (w1[0] * SS, w1[1] * SS), (w2[0] * SS, w2[1] * SS)]
    if outline:
        d.polygon(poly, outline=fill, width=int(3.2 * SS))
    else:
        d.polygon(poly, fill=fill)


def ring(d, x, y, ro, ri, fill=BLUE):
    dot(d, x, y, ro, fill)
    dot(d, x, y, ri, WHITE)


def catmull(pts, per=48):
    out = []
    P = [pts[0]] + pts + [pts[-1]]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(per):
            t = k / per; t2 = t * t; t3 = t2 * t
            x = 0.5 * ((2*p1[0]) + (-p0[0]+p2[0])*t + (2*p0[0]-5*p1[0]+4*p2[0]-p3[0])*t2 + (-p0[0]+3*p1[0]-3*p2[0]+p3[0])*t3)
            y = 0.5 * ((2*p1[1]) + (-p0[1]+p2[1])*t + (2*p0[1]-5*p1[1]+4*p2[1]-p3[1])*t2 + (-p0[1]+3*p1[1]-3*p2[1]+p3[1])*t3)
            out.append((x, y))
    out.append(pts[-1])
    return out


# --- control curves ---
# two clean rises, last segment pulled upright so arrow points up
W2 = [(140, 850), (310, 680), (470, 820), (640, 560), (770, 690), (862, 380), (872, 300)]
# three smaller waves (reference-meme rhythm)
W3 = [(140, 850), (270, 700), (380, 800), (490, 650), (600, 770), (720, 540), (815, 640), (892, 320)]
# stair-wave hybrid: flat landings linked by smooth climbs
HY = [(150, 850), (300, 850), (345, 825), (390, 705), (435, 680), (530, 680),
      (575, 655), (620, 530), (665, 505), (775, 505), (815, 478), (855, 350), (882, 320)]

# FW1 fine two-wave + refined solid arrow (main candidate)
im, d = new()
stroke(d, catmull(W2), 26)
ring(d, W2[0][0], W2[0][1], 15, 7)
arrow(d, (874, 262), W2[-2], 66, 30)
save(im, "FW1-fine-two-wave")

# FW2 taper stroke: thin at start -> thicker at arrow (momentum of progress)
im, d = new()
stroke(d, catmull(W2), 16, w_end=30)
ring(d, W2[0][0], W2[0][1], 13, 6)
arrow(d, (874, 262), W2[-2], 66, 30)
save(im, "FW2-taper-wave")

# FW3 fine three-wave + milestone rings + solid arrow
im, d = new()
stroke(d, catmull(W3), 22)
ring(d, W3[0][0], W3[0][1], 13, 6)
for (x, y) in [W3[2], W3[4], W3[6]]:
    ring(d, x, y, 17, 8)
arrow(d, (898, 282), W3[-2], 60, 27)
save(im, "FW3-fine-milestones")

# FW4 finest stair-wave + hollow outlined arrow (lightest, most delicate)
im, d = new()
stroke(d, catmull(HY, per=20), 22)
ring(d, HY[0][0], HY[0][1], 13, 6)
arrow(d, (888, 282), HY[-2], 62, 28, outline=True)
save(im, "FW4-fine-stair-hollow")

print("previews ->", OUT)
