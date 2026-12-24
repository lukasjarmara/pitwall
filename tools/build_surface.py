"""Which ground lies where: reads grass, gravel, bare earth, tarmac and paint off the aerial photos and keeps only that.
The viewer draws the surfaces themselves, so no photo is shown.

node tools/track_sides.mjs <race.js> sides.json
uv run --no-project --with numpy --with pillow --with scipy python3 tools/build_surface.py sides.json viewer/kit/land.js [preview.png]
"""
import base64, io, json, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
def read(path):
    t = open(path).read(); g = json.JSONDecoder().raw_decode(t[t.index("{"):])[0]
    return g, Image.open(io.BytesIO(base64.b64decode(g.pop("photo").split(",")[1]))).convert("RGB")
G, wide = read("viewer/kit/ground.js"); S, strip = read("viewer/kit/strip.js"); side = json.load(open(sys.argv[1]))
TAR, GRASS, GRAVEL, EARTH, RED, YELLOW, TEAL, NONE = range(8)
def classes(im, soft=1.2):
    a = np.asarray(im, np.float32); a = np.stack([nd.gaussian_filter(a[..., k], soft) for k in range(3)], -1); r, g, b = a[..., 0], a[..., 1], a[..., 2]; lum = a @ [.3, .59, .11]
    c = np.full(lum.shape, TAR, np.uint8)
    c[(b - r < 9.5) & (lum < 142)] = EARTH; c[lum < 78] = EARTH                 # dry grass, bare soil, the floor of the woods
    c[(g - (r + b) / 2 > 9) & (g > b - 3) & (lum < 125)] = GRASS
    c[(lum > 188) & (r > b)] = GRAVEL
    c[(r - b > 16) & (lum > 175)] = YELLOW
    c[(r - g > 28) & (r > 130)] = RED
    c[(g - r > 32) & (lum > 105)] = TEAL
    return c, lum
def fill(c, bad):
    i = nd.distance_transform_edt(bad, return_distances=False, return_indices=True); return c[tuple(i)]
def vote(c, size, kinds):
    w = np.stack([nd.uniform_filter((c == k).astype(np.float32), size, mode="nearest") for k in kinds]); return np.array(kinds, np.uint8)[w.argmax(0)]
# ---- the strip beside the road, laid out as one long picture
sheet = np.asarray(strip); use, pad, high, rows, lines = S["use"], S["pad"], S["high"], S["rows"], S["lines"]; N = len(side["el"])
long = np.concatenate([sheet[r * high + pad:r * high + pad + rows, pad:pad + use] for r in range(lines)], 1)[:, :N]
c, lum = classes(Image.fromarray(long)); l = (S["half"] - (np.arange(rows) + .5) * S["cell"])[:, None]
el, er, bl, br = (np.array(side[k], np.float32)[None, :N] for k in ("el", "er", "bl", "br")); e = np.where(l > 0, l - el, -l - er); bar = np.where(l > 0, bl, br); past = e - bar
s = np.arange(N)[None] * S["cell"]; art = ((s > 900) & (s < 1370)) | ((s > 6400) & (s < 6760)) | ((s < 400) & (l < 0))      # the only painted run-off
c = np.where((c == YELLOW) & ~art, GRAVEL, c); c = np.where((c == RED) & ~art, NONE, c)
paint = (c >= RED) & (c <= TEAL)
c[paint & ((past > -2.0) | (e < 1.6))] = NONE                    # those are the barriers and kerbs themselves
c[(np.abs(past) < 1.3)] = NONE
c[(past > 1) & (c == GRAVEL)] = TAR
road = e < .9
for k in (GRAVEL,): m = c == k; c[m & ~nd.binary_opening(m, np.ones((7, 7)))] = NONE      # white lines are not gravel
base = c.copy(); base[paint] = TAR; base = fill(base, (base == NONE) | road)
base = vote(base, (7, 13), [TAR, GRASS, GRAVEL, EARTH])
# nothing thinner than about a metre, and small islands join what is around them
for k in (GRAVEL, GRASS, EARTH, TAR):
    lab, m = nd.label(base == k); size = np.bincount(lab.ravel()); small = size[lab] < (900 if k == GRAVEL else 700); base = fill(base, small & (base == k))
base = vote(base, (5, 9), [TAR, GRASS, GRAVEL, EARTH])
p = np.where(paint & (c != NONE), c, 0); p = np.where((base == TAR) | (nd.uniform_filter((p > 0).astype(np.float32), 5) > .6), p, 0); p[road] = 0; p = vote(p, 5, [0, RED, YELLOW, TEAL])
lab, m = nd.label(p > 0); size = np.bincount(lab.ravel()); p[size[lab] < 700] = 0
soft = lambda m, s: np.clip(nd.gaussian_filter(m.astype(np.float32), s, mode="nearest"), 0, 1)
A = np.stack([soft(base == k, 1.0) for k in (GRASS, GRAVEL, EARTH)], -1); P = np.stack([soft(p == k, .8) for k in (RED, YELLOW, TEAL)], -1)
def sheet_of(a):
    o = np.zeros((lines * high, S["wide"], 3), np.uint8)
    for r in range(lines): o[r * high:(r + 1) * high] = np.round(np.pad(a[:, np.arange(r * use - pad, r * use - pad + S["wide"]) % N], ((pad, pad), (0, 0), (0, 0)), "edge") * 15) * 17
    return o
# ---- everything further away, 1.5 m a pixel
w = wide.resize((wide.width * 2 // 3, wide.height * 2 // 3), Image.LANCZOS); c, lum = classes(w, 1.6); c[(c >= RED) | (c == GRAVEL)] = TAR
far = vote(c, 5, [TAR, GRASS, EARTH])
for k in (TAR, GRASS, EARTH):
    lab, m = nd.label(far == k); size = np.bincount(lab.ravel()); far = fill(far, (size[lab] < 160) & (far == k))
F = np.stack([soft(far == GRASS, 1.0), 0 * far, soft(far == EARTH, 1.0)], -1); F = (np.round(F * 7) * 255 / 7).astype(np.uint8)
def png(a):
    b = io.BytesIO(); Image.fromarray(a).save(b, "WEBP", lossless=True, quality=100, method=6); return "data:image/webp;base64," + base64.b64encode(b.getvalue()).decode(), len(b.getvalue())
b = io.BytesIO(); wide.resize((570, 768), Image.BILINEAR).save(b, "JPEG", quality=80)
sa, sp = sheet_of(A), sheet_of(P); (S["kind"], x), (S["paint"], y), (G["kind"], z) = png(sa), png(sp), png(F); G["woods"] = "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
print("KB: strip", x // 1000, "paint", y // 1000, "wide", z // 1000, "woods", len(b.getvalue()) // 1000)
open(sys.argv[2], "w").write("window.PIT_STRIP=" + json.dumps(S) + ";\nwindow.PIT_GROUND=" + json.dumps(G) + """;
// heights: metres above sea level, row by row from the south-west corner, nx to the east and ny to the north
(g => { const u = Uint8Array.from(atob(g.h), c => c.charCodeAt(0)), v = new Uint16Array(u.buffer); g.heights = Float32Array.from(v, x => g.low + x / 100); delete g.h; })(window.PIT_GROUND);
""")
if len(sys.argv) > 3:
    col = np.array([[90, 92, 98], [60, 120, 40], [225, 205, 170], [120, 90, 50], [220, 40, 40], [240, 210, 90], [60, 200, 170], [0, 0, 0]], np.uint8); v = np.where(p > 0, p, base); v = col[v]; v[:, :][road & True] = [50, 52, 56]; v[np.abs(past) < .25] = [255, 0, 255]
    o = np.zeros((14 * 145, 2000, 3), np.uint8); H = v.shape[1] // 12 + 1
    for i in range(12): q = np.asarray(Image.fromarray(v[:, i * H:(i + 1) * H]).resize((2000, 143), Image.BILINEAR)); o[i * 145:i * 145 + 143] = q
    Image.fromarray(o[:12 * 145]).save(sys.argv[3]); Image.fromarray(col[far]).resize((760, 1024)).save(sys.argv[3].replace(".", "-far."))
