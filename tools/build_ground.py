"""Ground heights and an aerial photo around the track, for the race viewers.

python3 tools/build_ground.py <kerbline geojson> tracks/spa.json viewer/kit/ground.js      (needs numpy and pillow)
"""
import base64, io, json, math, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

src, track, out = sys.argv[1:4]
def at(a, row, col):          # bilinear
    i, j = np.floor(row).astype(int), np.floor(col).astype(int); u, v = row - i, col - j
    return (a[i, j] * (1 - v) + a[i, j + 1] * v) * (1 - u) + (a[i + 1, j] * (1 - v) + a[i + 1, j + 1] * v) * u
STEP, MARGIN, ZOOM, PHOTO = 12.0, 500, 14, 1.0
R = 6378137.0
f = {x["properties"]["role"]: x for x in json.load(open(src))["features"]}
lo0, la0 = f["midline"]["geometry"]["coordinates"][0][:2]
kx, ky = 111320 * math.cos(math.radians(la0)), 111250          # the same local metres as build_track.py
t = json.load(open(track))
edge = np.array([((x - lo0) * kx, (y - la0) * ky) for x, y, *_ in f["edge_left"]["geometry"]["coordinates"]])
tx = np.c_[t["lx"], t["ly"]]
far = max(np.hypot(*(edge - p).T).min() for p in tx[::20]); assert far < 6, f"track and survey do not line up: {far:.1f} m"
x0, y0 = min(t["x"]) - MARGIN, min(t["y"]) - MARGIN
nx, ny = math.ceil((max(t["x"]) + MARGIN - x0) / STEP) + 1, math.ceil((max(t["y"]) + MARGIN - y0) / STEP) + 1
x1, y1 = x0 + (nx - 1) * STEP, y0 + (ny - 1) * STEP
merc = lambda x, y: (R * np.radians(lo0 + x / kx), R * np.log(np.tan(np.pi / 4 + np.radians(la0 + y / ky) / 2)))
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (compatible; track-builder)"}), timeout=90).read()

# heights: terrain tiles with the height packed into the colours
size, half = 512, math.pi * R
px = 2 * half / 2 ** ZOOM / size
gx, gy = merc(x0 + np.arange(nx) * STEP, np.full(nx, y0))[0], merc(np.full(ny, x0), y0 + np.arange(ny) * STEP)[1]
cx, cy = (gx + half) / px, (half - gy) / px
a, b, c, d = int(cx.min() // size), int(cx.max() // size), int(cy.min() // size), int(cy.max() // size)
big = np.zeros(((d - c + 1) * size, (b - a + 1) * size))
def tile(q):
    i, j = q; im = np.asarray(Image.open(io.BytesIO(get(f"https://tiles.mapterhorn.com/{ZOOM}/{i}/{j}.webp"))).convert("RGB"), float)
    big[(j - c) * size:(j - c + 1) * size, (i - a) * size:(i - a + 1) * size] = im @ [256, 1, 1 / 256] - 32768
with ThreadPoolExecutor(3) as ex: list(ex.map(tile, [(i, j) for i in range(a, b + 1) for j in range(c, d + 1)]))
for ax in (0, 1): big = (np.roll(big, 1, ax) + 2 * big + np.roll(big, -1, ax)) / 4
Y, X = np.meshgrid(cy - c * size - .5, cx - a * size - .5, indexing="ij")
h = at(big, Y, X)
z = np.array(t["z"]); g = at(h, (np.array(t["y"]) - y0) / STEP, (np.array(t["x"]) - x0) / STEP)
print("road above ground, m: mean %.2f, middle %.2f, worst %.2f" % ((z - g).mean(), np.median(z - g), np.abs(z - g).max()))

# photo, north up, covering exactly the same rectangle
w_, h_ = round((x1 - x0) / PHOTO), round((y1 - y0) / PHOTO)
(mx0, my0), (mx1, my1) = merc(x0, y0), merc(x1, y1)
q = dict(bbox=f"{mx0},{my0},{mx1},{my1}", bboxSR=3857, imageSR=3857, size=f"{w_},{h_}", format="jpg", f="image")
photo = Image.open(io.BytesIO(get("https://geoservices.wallonie.be/arcgis/rest/services/IMAGERIE/ORTHO_LAST/MapServer/export?" + urllib.parse.urlencode(q)))).convert("RGB")
assert photo.size == (w_, h_), photo.size
buf = io.BytesIO(); photo.save(buf, "JPEG", quality=80, optimize=True, progressive=False)
if len(sys.argv) > 4: photo.save(sys.argv[4], quality=85)
low = float(h.min()); H = np.round((h - low) * 100).astype("<u2")
b64 = lambda x: base64.b64encode(x).decode()
open(out, "w").write("window.PIT_GROUND=" + json.dumps(dict(x0=round(x0, 2), y0=round(y0, 2), step=STEP, nx=nx, ny=ny, low=round(low, 2), h=b64(H.tobytes()), photo="data:image/jpeg;base64," + b64(buf.getvalue()))) + """;
// heights: metres above sea level, row by row from the south-west corner, nx to the east and ny to the north
(g => { const b = atob(g.h), u = Uint8Array.from(b, c => c.charCodeAt(0)), v = new Uint16Array(u.buffer); g.heights = Float32Array.from(v, x => g.low + x / 100); delete g.h; })(window.PIT_GROUND);
""")
print(nx, ny, "photo", photo.size, round(len(buf.getvalue()) / 1e6, 2), "MB")
