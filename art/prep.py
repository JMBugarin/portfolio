"""Derive the campus terrain, one walking route and METRO's campus routes from a Classmap checkout.

    python3 art/prep.py ../ucsc-campus-router-v2 art/data
"""
import csv
import heapq
import json
import math
import sys

root, out = sys.argv[1], sys.argv[2]
ORIGIN = 36.9945, -122.0585
WIDTH, HEIGHT, STEP = 2000, 2600, 20
ROUTES = '11', '16', '18', '19', '20'


def load(path):
    with open(f'{root}/{path}') as f:
        return json.load(f) if path.endswith('.json') else list(csv.DictReader(f))


def save(name, value):
    with open(f'{out}/{name}.json', 'w') as f:
        json.dump(value, f, separators=(',', ':'))


def metres(lat, lon):
    """Metres east and north of the middle of campus."""
    return (lon - ORIGIN[1]) * 111320 * math.cos(math.radians(ORIGIN[0])), (lat - ORIGIN[0]) * 111320


def rounded(points):
    return [[round(x, 1), round(y, 1)] for x, y in points]


nodes = {int(n['id']): (float(n['lat']), float(n['lon']), float(n['elev_m'])) for n in load('graph/ucsc/nodes.csv')}
samples = [(*metres(lat, lon), elevation) for lat, lon, elevation in nodes.values()]
shapes = load('graph/ucsc/shapes.json')['shapes']
paths = {}
for e in load('graph/ucsc/edges.csv'):
    paths.setdefault(int(e['from']), []).append((int(e['to']), float(e['length_m'])))


def elevation(x, y):
    """Gaussian blend of the 24 nearest path nodes, wider where paths are sparse."""
    nearest = sorted(((px - x) ** 2 + (py - y) ** 2, e) for px, py, e in samples)[:24]
    spread = max(35, math.sqrt(nearest[7][0]) * .8)
    weights = [math.exp(-d / (2 * spread * spread)) + 1e-9 for d, _ in nearest]
    return sum(w * e for w, (_, e) in zip(weights, nearest)) / sum(weights)


def walk(start, end):
    """Shortest path between two nodes, drawn along the real path shapes."""
    dist, prev, queue = {start: 0}, {}, [(0, start)]
    while queue:
        d, u = heapq.heappop(queue)
        if u == end:
            break
        if d > dist[u]:
            continue
        for v, length in paths.get(u, []):
            if d + length < dist.get(v, math.inf):
                dist[v], prev[v] = d + length, u
                heapq.heappush(queue, (d + length, v))
    order = [end]
    while order[-1] != start:
        order.append(prev[order[-1]])
    order.reverse()
    line = []
    for u, v in zip(order, order[1:]):
        line += shapes.get(f'{u}-{v}') or (shapes.get(f'{v}-{u}') or [])[::-1] or [nodes[u][:2], nodes[v][:2]]
    return [metres(*p) for p in line]


def center(building):
    points = [(p['lat'], p['lon']) for p in building.get('room_points', {}).values()]
    points = points or [(d['lat'], d['lon']) for d in building.get('doors', []) if 'lat' in d]
    if not points and 'lat' in building:
        points = [(building['lat'], building['lon'])]
    return tuple(sum(axis) / len(points) for axis in zip(*points)) if points else None


centers = {b['id']: center(b) for b in load('data/buildings.json')['buildings']}


def nearest_node(building):
    x, y = metres(*centers[building])
    return min(nodes, key=lambda n: math.dist((x, y), metres(*nodes[n][:2])))


save('campus', {
    'source': 'OpenStreetMap contributors (ODbL); elevation USGS 3DEP',
    'step': STEP, 'w': WIDTH, 'h': HEIGHT,
    'elev': [[round(elevation(x, y), 1) for x in range(-WIDTH // 2, WIDTH // 2 + 1, STEP)] for y in range(-HEIGHT // 2, HEIGHT // 2 + 1, STEP)],
    'route': rounded(walk(nearest_node('stevenson-academic'), nearest_node('baskin-engineering'))),
    'buildings': rounded(metres(*c) for c in centers.values() if c),
})

metro, longest = load('web/public/data/metro.json'), {}
for i, pattern in enumerate(metro['patterns']):
    if pattern['r'] in ROUTES:
        shape = metro['shapes'][pattern['g'] if isinstance(pattern.get('g'), int) else i]
        longest[pattern['r']] = max(longest.get(pattern['r'], []), shape, key=len)
save('routes', {
    'source': metro['attribution'],
    'routes': {r: rounded(metres(*s[i:i + 2]) for i in range(0, len(s), 2)) for r, s in longest.items()},
})
