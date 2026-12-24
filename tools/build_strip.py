"""A sharp aerial photo of the road and the 42 m on each side of it, unrolled into a strip, for the race viewer.

uv run --no-project --with numpy --with pillow python3 tools/build_strip.py <kerbline geojson> <race.js> viewer/kit/strip.js [preview.jpg]
"""
import base64, io, json, math, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

src, race, out = sys.argv[1:4]
CELL, HALF, WIDE, PAD, PX, TILE = .3, 42.0, 4096, 8, .25, 2000      # metres per pixel, metres to each side, picture width, spare pixels, source
f = {x["properties"]["role"]: x for x in json.load(open(src))["features"]}
lo0, la0 = f["midline"]["geometry"]["coordinates"][0][:2]
kx, ky, R = 111320 * math.cos(math.radians(la0)), 111250, 6378137.0       # the same local metres as build_track.py
text = open(race).read(); at = text.index('"track"'); at = text.index("{", at); t = json.JSONDecoder().raw_decode(text[at:])[0]
X, Y, L = np.array(t["x"]), np.array(t["y"]), t["length"]; n = len(X)
s = np.arange(0, L, CELL); g = s / L * n
wrap = lambda a: np.interp(g, np.arange(n + 1), np.r_[a, a[0]])
x, y = wrap(X), wrap(Y); dx, dy = np.gradient(np.r_[x[-9:], x, x[:9]])[9:-9], np.gradient(np.r_[y[-9:], y, y[:9]])[9:-9]
k = np.ones(15) / 15; soft = lambda a: np.convolve(np.r_[a[-7:], a, a[:7]], k, "valid"); dx, dy = soft(dx), soft(dy); m = np.hypot(dx, dy); dx, dy = dx / m, dy / m
rows = int(round(2 * HALF / CELL)); l = HALF - (np.arange(rows) + .5) * CELL                    # row 0 is the far left
PXs, PYs = x[None] - dy[None] * l[:, None], y[None] + dx[None] * l[:, None]
x0, y1 = PXs.min() - 2, PYs.max() + 2; col, row = (PXs - x0) / PX - .5, (y1 - PYs) / PX - .5
merc = lambda a, b: (R * math.radians(lo0 + a / kx), R * math.log(math.tan(math.pi / 4 + math.radians(la0 + b / ky) / 2)))
need = sorted(set(zip((col // TILE).astype(int).ravel()[::7], (row // TILE).astype(int).ravel()[::7]))); print(len(need), "tiles")
def tile(q):
    i, j = q; a, b = merc(x0 + i * TILE * PX, y1 - (j + 1) * TILE * PX - PX), merc(x0 + (i + 1) * TILE * PX + PX, y1 - j * TILE * PX)
    q2 = dict(bbox=f"{a[0]},{a[1]},{b[0]},{b[1]}", bboxSR=3857, imageSR=3857, size=f"{TILE + 1},{TILE + 1}", format="jpg", f="image")
    u = "https://geoservices.wallonie.be/arcgis/rest/services/IMAGERIE/ORTHO_LAST/MapServer/export?" + urllib.parse.urlencode(q2)
    im = Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (compatible; track-builder)"}), timeout=90).read())).convert("RGB")
    assert im.size == (TILE + 1, TILE + 1), im.size
    return q, np.asarray(im, np.float32)
strip = np.zeros((rows, len(s), 3), np.float32)
with ThreadPoolExecutor(3) as ex:
    for (i, j), im in ex.map(tile, need):
        M = ((col // TILE) == i) & ((row // TILE) == j); u, v = col[M] - i * TILE, row[M] - j * TILE; a, b = u.astype(int), v.astype(int); fu, fv = (u - a)[:, None], (v - b)[:, None]
        strip[M] = (im[b, a] * (1 - fu) + im[b, a + 1] * fu) * (1 - fv) + (im[b + 1, a] * (1 - fu) + im[b + 1, a + 1] * fu) * fv
# cut into rows, one under the other, each with some of its neighbours around it so that nothing bleeds when it is made smaller
use = WIDE - 2 * PAD; lines = -(-len(s) // use); high = rows + 2 * PAD; sheet = np.zeros((lines * high, WIDE, 3), np.uint8)
for r in range(lines): idx = np.arange(r * use - PAD, r * use - PAD + WIDE) % len(s); sheet[r * high:(r + 1) * high] = np.clip(np.pad(strip[:, idx], ((PAD, PAD), (0, 0), (0, 0)), "edge"), 0, 255)
buf = io.BytesIO(); Image.fromarray(sheet).save(buf, "JPEG", quality=76, optimize=True)
if len(sys.argv) > 4: Image.fromarray(sheet).save(sys.argv[4], quality=88)
open(out, "w").write("window.PIT_STRIP=" + json.dumps(dict(cell=CELL, half=HALF, wide=WIDE, tall=lines * high, pad=PAD, use=use, high=high, rows=rows, lines=lines, photo="data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode())) + ";\n")
print(sheet.shape, round(len(buf.getvalue()) / 1e6, 2), "MB")
