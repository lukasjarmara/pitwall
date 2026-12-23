"""Turn a kerbline track survey into a track file for the simulator.

python3 tools/build_track.py <kerbline data folder> <id> [id ...]

Writes tracks/<id>.json for the circuits described in tools/circuits.json. All places there are in metres along the survey.
For a circuit with no corners listed yet it prints the corners it finds on the racing line.
"""
import json, math, sys
import numpy as np
from scipy.sparse import diags, vstack, csr_matrix, identity
from scipy.sparse.linalg import splu

DS = 5.0
CAR_HALF = 1.15       # half a car plus a little room

def build(ID):
    T = CIRCUITS[ID]
    START = T["start"]          # finish line
    g = json.load(open(f"{folder}/{T['survey']}.geojson"))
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
    kerb = np.max([np.interp(q, [0, a - 40, a, b, b + 45, 99999], [0, 0, x, x, 0, 0]) for a, b, x in T.get("kerbs", [])] + [np.zeros(n)], 0)   # driven over the kerbs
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
    if not T.get("corners"):
        on, i = abs(k) > 1 / 450, 0
        while i < n:
            j = i + 1
            if on[i]:
                while j < n and on[j] and k[j] * k[i] > 0: j += 1
                a, turn = i + abs(k[i:j]).argmax(), math.degrees(k[i:j].sum() * total / n)
                if abs(turn) > 7: print(f'{[round(float((x * total / n + START) % total)) for x in (i, a, j)]}  lap {a * total / n:6.0f} m  radius {1 / abs(k[a]):4.0f} m  turns {turn:5.0f}')
            i = j
        return
    corners = [dict(name=a, start=rel(b_), apex=rel(c), end=rel(e)) for a, b_, c, e in T["corners"]]
    corners.sort(key=lambda c: c["apex"])
    rnd = lambda a, p: [round(float(x), p) for x in a]
    json.dump(dict(
        id=ID, name=T["name"], length=round(float(step.sum()), 1), surveyed=round(float(total), 1), n=n,
        ds=round(float(step.sum()) / n, 5), k=rnd(k, 6), grade=rnd(grade, 4), kz=rnd(kz, 6), bank=rnd(bk, 2), width=rnd(wid, 1), z=rnd(z, 1),
        x=rnd(line[:, 0], 1), y=rnd(line[:, 1], 1), lx=rnd(l[:, 0], 1), ly=rnd(l[:, 1], 1), rx=rnd(r[:, 0], 1), ry=rnd(r[:, 1], 1),
        corners=corners, pit={a: rel(v) for a, v in T["pit"].items()},
        **({"lap": T["lap"]} if "lap" in T else {}), credit=T["credit"]),
        open(f"tracks/{ID}.json", "w"), ensure_ascii=False, separators=(",", ":"))
    for c in corners:
        i = np.arange(c["start"], c["end"] + 1); j = i[np.argmax(abs(k[i % n]))] % n
        print(f"{c['name']:18} apex {c['apex']*DS:6.0f} m  tightest radius {1/abs(k[j]):5.0f} m  {'left' if k[j]>0 else 'right'}  width {wid[j]:.1f}")
    print("line length", step.sum(), "climb", z.max() - z.min(), "kz max", kz.max(), kz.argmax() * DS)

CIRCUITS = json.load(open(__file__.replace("build_track.py", "circuits.json")))
folder, *ids = sys.argv[1:]
for ID in ids: print("##", ID); build(ID)
