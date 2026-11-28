"""Generate the fictional, line-only city map used by the surveillance overlay.

Deterministic (seeded). Writes:
  assets/map/streets.svg   minor streets, river, graticule (static image)
  assets/map/map-data.json major-road paths + the pin route (pasted into the scene)

Coordinates are map-panel pixels: the panel is 480 x 264; content extends past it so
the stepped zooms never reveal an edge.
"""
import json, math, random, sys
from pathlib import Path
from shapely.geometry import LineString, Polygon, box, Point
from shapely.ops import unary_union

SEED = 1977
W, H = 480, 264
PAD = 90
rng = random.Random(SEED)
root = Path(__file__).resolve().parent.parent

def bezier(p0, p1, p2, p3, n=48):
    pts = []
    for i in range(n + 1):
        t = i / n
        a = (1 - t) ** 3; b = 3 * (1 - t) ** 2 * t; c = 3 * (1 - t) * t ** 2; d = t ** 3
        pts.append((a*p0[0]+b*p1[0]+c*p2[0]+d*p3[0], a*p0[1]+b*p1[1]+c*p2[1]+d*p3[1]))
    return LineString(pts)

world = box(-PAD, -PAD, W + PAD, H + PAD)

# --- major roads (each drawn later as a double line) -------------------------------
major = {
    "a1": bezier((-PAD, 214), (110, 196), (300, 120), (W + PAD, 92)),      # long diagonal artery
    "a2": bezier((128, -PAD), (150, 70), (205, 180), (232, H + PAD)),      # north-south artery
    "ring": bezier((330, -PAD), (300, 60), (380, 210), (W + PAD, 250)),    # inner ring segment
}
river = bezier((-PAD, 60), (60, 40), (90, -20), (190, -PAD), 60)            # river in the north-west corner
river_poly = river.buffer(9, cap_style=2)
major_buf = unary_union([g.buffer(5.5, cap_style=2) for g in major.values()])

# --- districts: split the world by the arteries ------------------------------------
cut = unary_union([g.buffer(0.01) for g in major.values()])
pieces = world.difference(cut.buffer(1.0))
districts = sorted(getattr(pieces, "geoms", [pieces]), key=lambda g: -g.area)

route_pts = [(258.0, 190.0), (283.0, 181.0), (290.0, 163.0)]   # pin route (forced street)

def lattice(poly, angle, sx, sy, jitter, drop):
    """Perturbed rotated lattice clipped to poly; returns list of LineStrings."""
    cx, cy = poly.centroid.x, poly.centroid.y
    ca, sa = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    R = 420
    nx, ny = int(2 * R / sx) + 2, int(2 * R / sy) + 2
    nodes = {}
    for i in range(nx):
        for j in range(ny):
            u = -R + i * sx + rng.uniform(-jitter, jitter)
            v = -R + j * sy + rng.uniform(-jitter, jitter)
            nodes[(i, j)] = (cx + u * ca - v * sa, cy + u * sa + v * ca)
    segs = []
    for (i, j), p in nodes.items():
        for di, dj in ((1, 0), (0, 1)):
            q = nodes.get((i + di, j + dj))
            if q is None or rng.random() < drop:
                continue
            segs.append(LineString([p, q]))
    out = []
    clip = poly.difference(major_buf).difference(river_poly.buffer(3))
    for s in segs:
        g = s.intersection(clip)
        if g.is_empty:
            continue
        for part in getattr(g, "geoms", [g]):
            if part.geom_type == "LineString" and part.length > 2.5:
                out.append(part)
    return out

minor = []
params = [(8, 30, 24, 2.5, 0.16), (-21, 26, 30, 3.0, 0.20), (33, 34, 22, 2.0, 0.14),
          (0, 24, 24, 4.5, 0.24), (-12, 28, 26, 3.0, 0.18), (17, 32, 28, 2.5, 0.2)]
for k, d in enumerate(districts):
    if d.area < 400:
        continue
    a, sx, sy, jit, drop = params[k % len(params)]
    minor += lattice(d, a, sx, sy, jit, drop)

# a few organic lanes (curved), old-town feel
for _ in range(5):
    x0, y0 = rng.uniform(-40, W + 40), rng.uniform(-30, H + 30)
    ang = rng.uniform(0, math.pi)
    L = rng.uniform(60, 140)
    p3 = (x0 + L * math.cos(ang), y0 + L * math.sin(ang))
    p1 = (x0 + rng.uniform(-30, 30), y0 + rng.uniform(-30, 30))
    p2 = (p3[0] + rng.uniform(-30, 30), p3[1] + rng.uniform(-30, 30))
    lane = bezier((x0, y0), p1, p2, p3, 24).difference(major_buf).difference(river_poly.buffer(3))
    for part in getattr(lane, "geoms", [lane]):
        if part.geom_type == "LineString" and part.length > 28:
            minor.append(part)

# clear the lattice around the pin route and then draw the route as a street
route = LineString(route_pts)
def _dir(line):
    (x0, y0), (x1, y1) = line.coords[0], line.coords[-1]
    return math.atan2(y1 - y0, x1 - x0)

def _parallel_dup(m):
    """True for a street running alongside the route (a crossing street is kept)."""
    if m.distance(route) > 7:
        return False
    a = _dir(m)
    for i in range(len(route_pts) - 1):
        seg = LineString(route_pts[i:i + 2])
        if m.distance(seg) <= 7:
            d = abs((a - _dir(seg) + math.pi / 2) % math.pi - math.pi / 2)
            if d < math.radians(35):
                return True
    return False

minor = [m for m in minor if not _parallel_dup(m)]
route_ext = LineString([(236.0, 198.0)] + route_pts + [(296.0, 147.0)])
minor.append(route_ext)

def d_of(line, prec=1):
    pts = []
    for x, y in line.coords:
        q = f"{x:.{prec}f} {y:.{prec}f}"
        if not pts or pts[-1] != q:
            pts.append(q)
    return "M" + " L".join(pts)

def offset_d(line, dist):
    o = line.offset_curve(dist)
    parts = getattr(o, "geoms", [o])
    return " ".join(d_of(p) for p in parts if not p.is_empty)

# --- graticule (faint technical grid, every 48 px) -------------------------------
grat = []
for x in range(-96, W + 97, 48):
    grat.append(f"M{x} {-PAD} L{x} {H+PAD}")
for y in range(-96, H + 97, 48):
    grat.append(f"M{-PAD} {y} L{W+PAD} {y}")

vb = f"{-PAD} {-PAD} {W + 2*PAD} {H + 2*PAD}"
svg = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{W + 2*PAD}" height="{H + 2*PAD}">',
       f'<path d="{" ".join(grat)}" fill="none" stroke="#ffffff" stroke-opacity="0.05" stroke-width="0.6"/>',
       f'<path d="{" ".join(d_of(m) for m in minor)}" fill="none" stroke="#ffffff" stroke-opacity="0.24" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round"/>',
       f'<path d="{offset_d(river, 9)} {offset_d(river, -9)}" fill="none" stroke="#ffffff" stroke-opacity="0.30" stroke-width="0.9"/>',
       f'<path d="{offset_d(river, 4)}" fill="none" stroke="#ffffff" stroke-opacity="0.10" stroke-width="0.6" stroke-dasharray="2 5"/>',
       '</svg>']
(root / "assets/map/streets.svg").write_text("\n".join(svg) + "\n")

data = {
    "seed": SEED, "panel": [W, H], "pad": PAD,
    "major": {k: [offset_d(g, 2.2), offset_d(g, -2.2)] for k, g in major.items()},
    "major_len": {k: [round(g.offset_curve(2.2).length, 1), round(g.offset_curve(-2.2).length, 1)] for k, g in major.items()},
    "route": route_pts,
}
(root / "assets/map/map-data.json").write_text(json.dumps(data, indent=1) + "\n")
print("minor segments:", len(minor), "districts:", len(districts))
print("streets.svg bytes:", (root / "assets/map/streets.svg").stat().st_size)

# --- inject the major roads into the scene (between the map:major markers) ----------
scene = root / "compositions/surveillance.html"
if scene.exists():
    html = scene.read_text()
    a, b = "<!-- map:major:start -->", "<!-- map:major:end -->"
    if a in html and b in html:
        paths = []
        for k, (d1, d2) in data["major"].items():
            l1, l2 = data["major_len"][k]
            # presentation attributes (not only CSS) so <use> clones in the glitch tears match
            attrs = 'fill="none" stroke="#ffffff" stroke-opacity="0.5" stroke-width="1.1" stroke-linecap="round"'
            paths.append(f'<path class="road" data-road="{k}" data-len="{l1}" {attrs} d="{d1}"/>')
            paths.append(f'<path class="road" data-road="{k}" data-len="{l2}" {attrs} d="{d2}"/>')
        block = a + "\n" + "\n".join(paths) + "\n" + b
        i, j = html.index(a), html.index(b) + len(b)
        html = html[:i] + block + html[j:]
        print("injected", len(paths), "road paths into", scene.name)
    a, b = "<!-- map:streets:start -->", "<!-- map:streets:end -->"
    if a in html and b in html:
        inner = "\n".join(svg[1:-1])
        i, j = html.index(a), html.index(b) + len(b)
        html = html[:i] + a + "\n" + inner + "\n" + b + html[j:]
        print("injected street layer into", scene.name)
    scene.write_text(html)
