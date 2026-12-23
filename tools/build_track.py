"""Turn a kerbline track survey into a track file for the simulator.

python3 tools/build_track.py <kerbline geojson> tracks/spa.json
"""
import json, math, sys
import numpy as np
from scipy.sparse import diags, vstack, csr_matrix, identity
from scipy.sparse.linalg import splu

DS = 5.0
START = 6800          # finish line, metres into the survey
CAR_HALF = 1.15       # half a car plus a little room

# name, start, apex, end in survey metres
CORNERS = [
    ("La Source", 25, 62, 100), ("Eau Rouge", 690, 728, 765), ("Raidillon", 780, 850, 985),
    ("Les Combes", 2060, 2105, 2140), ("Les Combes exit", 2140, 2180, 2220), ("Malmedy", 2285, 2335, 2385),
    ("Bruxelles", 2640, 2735, 2825), ("Speaker’s Corner", 2920, 2965, 3015), ("Pouhon", 3440, 3560, 3820),
    ("Fagnes", 4115, 4190, 4260), ("Fagnes exit", 4265, 4330, 4405), ("Campus", 4570, 4620, 4680),
    ("Paul Frère", 4770, 4850, 4910), ("Blanchimont 1", 5470, 5545, 5665), ("Blanchimont 2", 5790, 5865, 5925),
    ("Bus Stop", 6385, 6412, 6445), ("Bus Stop exit", 6445, 6475, 6510),
]
PIT = dict(entry=6360, box=6790, exit=175)

src, out = sys.argv[1:3]
g = json.load(open(src))
f = {x["properties"]["role"]: x for x in g["features"]}
la0, lo0 = f["midline"]["geometry"]["coordinates"][0][1], f["midline"]["geometry"]["coordinates"][0][0]
kx, ky = 111320 * math.cos(math.radians(la0)), 111250
arr = lambda r: np.array([((x - lo0) * kx, (y - la0) * ky, z) for x, y, z in f[r]["geometry"]["coordinates"]])[:-1]
L, R, M = arr("edge_left"), arr("edge_right"), arr("midline")
bank = np.array(f["midline"]["properties"]["bank_deg"])[:len(M)]
seg = np.hypot(*(np.roll(M, -1, 0) - M)[:, :2].T)
st = np.r_[0, np.cumsum(seg)]; total = st[-1]
n = round(total / DS); q = (np.arange(n) * total / n + START) % total
rs = lambda a: np.interp(q, st, np.r_[a, a[:1]])
sm = lambda a, w: np.convolve(np.r_[a[-w:], a, a[:w]], np.ones(2*w+1)/(2*w+1), "same")[w:-w]
r3 = lambda A: np.c_[rs(A[:, 0]), rs(A[:, 1]), rs(A[:, 2])]
l, r, m = r3(L), r3(R), r3(M)
z = sm(sm(m[:, 2], 2), 2); bk = sm(rs(bank), 2)
l[:, :2] = np.c_[sm(l[:, 0], 1), sm(l[:, 1], 1)]; r[:, :2] = np.c_[sm(r[:, 0], 1), sm(r[:, 1], 1)]
wid = np.hypot(*(l - r)[:, :2].T); u = (l - r)[:, :2] / wid[:, None]; mid = (l + r)[:, :2] / 2

# racing line: offset along the cross-section that bends least, inside the edges
D2 = diags([1., -2., 1., 1., 1.], [-1, 0, 1, n-1, 1-n], shape=(n, n)).tocsr()
D1 = diags([-1., 1., 1.], [0, 1, 1-n], shape=(n, n)).tocsr()
lim = np.clip(np.minimum(wid, 17) / 2 - CAR_HALF, .5, None)
kerb = np.interp(q, [0, 660, 700, 985, 1030, 9999], [0, 0, 1.7, 1.7, 0, 0])   # Eau Rouge and Raidillon are driven over the kerbs
lim = lim + kerb
off = np.zeros(n)
for _ in range(12):   # real bend, not second difference: weigh by how far apart the points end up, and only across the direction of travel
    p = mid + off[:, None] * u
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0); h = np.hypot(*t.T) / 2; nx, ny = -t[:, 1] / h / 2, t[:, 0] / h / 2
    W = lambda M_: diags(nx / h**2) @ M_[0] + diags(ny / h**2) @ M_[1]
    A = vstack([25 * W((D2 @ diags(u[:, 0]), D2 @ diags(u[:, 1]))), .004 * D1 @ diags(u[:, 0]), .004 * D1 @ diags(u[:, 1])]).tocsr()
    b = -np.r_[25 * W((csr_matrix(D2 @ mid[:, 0]).T, csr_matrix(D2 @ mid[:, 1]).T)).toarray().ravel(), .004 * (D1 @ mid[:, 0]), .004 * (D1 @ mid[:, 1])]
    H, q_ = (A.T @ A).tocsc(), A.T @ b
    x, dual, rho_ = off.copy(), np.zeros(n), .003          # ADMM: exact banded solve, then clip to the track
    lu = splu(H + rho_ * identity(n, format="csc"))
    for _ in range(4000):
        y = lu.solve(q_ + rho_ * (x - dual)); x = np.clip(y + dual, -lim, lim); dual += y - x
    off = .4 * off + .6 * x
line = mid + off[:, None] * u
d = np.roll(line, -1, 0) - np.roll(line, 1, 0)
dd = np.roll(line, -1, 0) - 2 * line + np.roll(line, 1, 0)
step = np.hypot(*d.T) / 2
k = sm((d[:, 0] * dd[:, 1] - d[:, 1] * dd[:, 0]) / 2 / step**3, 2)
grade = (np.roll(z, -1) - np.roll(z, 1)) / (2 * step)
kz = sm((np.roll(grade, -1) - np.roll(grade, 1)) / (2 * step), 2)
rel = lambda s: int(round(((s - START) % total) / total * n)) % n
corners = [dict(name=a, start=rel(b_), apex=rel(c), end=rel(e)) for a, b_, c, e in CORNERS]
corners.sort(key=lambda c: c["apex"])
rnd = lambda a, p: [round(float(x), p) for x in a]
json.dump(dict(
    id="spa", name="Spa-Francorchamps", length=round(float(step.sum()), 1), surveyed=round(float(total), 1), n=n,
    ds=round(float(step.sum()) / n, 5), k=rnd(k, 6), grade=rnd(grade, 4), kz=rnd(kz, 6), bank=rnd(bk, 2), width=rnd(wid, 1), z=rnd(z, 1),
    x=rnd(line[:, 0], 1), y=rnd(line[:, 1], 1), lx=rnd(l[:, 0], 1), ly=rnd(l[:, 1], 1), rx=rnd(r[:, 0], 1), ry=rnd(r[:, 1], 1),
    corners=corners, pit={a: rel(v) for a, v in PIT.items()},
    credit="Edges, height and banking measured with kerbline. Photo and height: Service public de Wallonie, CC BY 4.0. Route: © OpenStreetMap contributors, ODbL 1.0."),
    open(out, "w"), ensure_ascii=False, separators=(",", ":"))
for c in corners:
    i = np.arange(c["start"], c["end"] + 1); j = i[np.argmax(abs(k[i % n]))] % n
    print(f"{c['name']:18} apex {c['apex']*DS:6.0f} m  tightest radius {1/abs(k[j]):5.0f} m  {'left' if k[j]>0 else 'right'}  width {wid[j]:.1f}")
print("line length", step.sum(), "climb", z.max() - z.min(), "kz max", kz.max(), kz.argmax() * DS)
