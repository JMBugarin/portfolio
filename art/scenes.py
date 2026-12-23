"""Every paper scene on the site.

    blender -b --factory-startup -P art/scenes.py -- [percent] pacer kelp wide-day ...
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paper import *  # noqa: E402,F403

INK, RED, SUN, WHITE = '#14163a', '#ff4d2a', '#ffc02e', '#fffaf0'
SEA = ['#46c6ee', '#2a80f2', '#1e4cd8', '#142c98']


def data(name):
    with open(os.path.join(HERE, 'data', f'{name}.json')) as f:
        return json.load(f)


def frame(width, height, view, center=(0, 0)):
    reset(width, height, view, center)
    daylight((view, view * height / width))


def crest(x, height, length):
    return height * (1 - abs(math.sin(math.pi * x / length)) ** .85)


# Project windows -----------------------------------------------------------

def pacer():
    """Block hit ratio on the chat trace at 2% cache size. One brick is one point."""
    frame(2000, 940, 16.4)
    r = random.Random(5)
    bars = [
        (24.36, ['#2f43dd', '#4459ee', '#6377f7']),
        (27.97, ['#0c8f8a', '#17aca2', '#43c4b5']),
        (30.19, ['#ff4d2a', '#ff7426', '#ffa826']),
        (55.16, ['#c2adff', '#d6c7ff', '#ab93f5']),
    ]
    width, gap, point, base, holes = 3.3, .6, 6.7 / 55.16, -3.5, []
    row, col = 4 * point, (width - .3) / 4
    for i, (value, colors) in enumerate(bars):
        x = -(4 * width + 3 * gap) / 2 + i * (width + gap)
        holes.append(snip([(x, base), (x + width, base), (x + width, base + value * point), (x, base + value * point)], .01, .035, i + 3))
        for n in range(math.ceil(value)):
            a, b = x + .15 + n % 4 * col, base + n // 4 * row
            sheet(snip(rect(a + .04, b + .04, a + col - .04, b + row - .03, .05), .004, .012, n), r.choice(colors), .5 + r.uniform(0, .45), .16, .012)
    window(holes, ['#ffffff'], [.075], [.2])
    wall(INK, 1.7)


def tilelens():
    """TILE and PLAY on the board, TOY suggested through the lens."""
    frame(1500, 1180, 10.9, (.1, .22))
    x0, z0, r, pitch, tilt = -.95, .85, 2.62, .97, math.radians(-45)
    lens, rim, inner = (snip(circle(r + d, 60, x0, z0), .012, .008, i) for i, d in enumerate((0, .82, .27)))
    handle = [(x0 + math.cos(tilt) * d - math.sin(tilt) * w, z0 + math.sin(tilt) * d + math.cos(tilt) * w) for d, w in ((r + 1.05, .42), (r + 1.05, -.42), (r + 3.2, -.55), (r + 3.42, -.3), (r + 3.42, .3), (r + 3.2, .55))]
    window([lens, rim, snip(handle, .01, .02, 5)], [SUN], [.07], [.2], islands=[inner])
    sheet([[(-FAR, -FAR), (FAR, -FAR), (FAR, FAR), (-FAR, FAR)], circle(r + .15, 60, x0, z0)], RED, .5)
    wall('#0b144a', 1)
    played = {(-1.5, .5): 'T', (-.5, .5): 'I', (.5, .5): 'L', (1.5, .5): 'E', (.5, 1.5): 'P', (.5, -.5): 'A', (.5, -1.5): 'Y'}
    suggested = {(-1.5, -1.5): 'T', (-.5, -1.5): 'O'}
    for i in range(-3, 4):
        for j in range(-3, 4):
            cell = i + .5, j + .5
            x, z = x0 + cell[0] * pitch, z0 + cell[1] * pitch
            if math.hypot(*cell) * pitch > r + .75:
                continue
            tile = lambda s: snip(rect(x - s, z - s, x + s, z + s), .006, .012, i * 9 + j)
            sheet(tile(.44), ['#2338a8', '#1b2f98', '#2c47c8'][(i * 2 + j) % 3], .86, .04)
            if cell in played:
                sheet(tile(.455), '#fff7e8', .6, .16, .02)
                sheet(letter(played[cell], .58, x, z), INK, .5)
            if cell in suggested:
                sheet(tile(.43), '#5fe0ff', .7, emit=.12)
                sheet(letter(suggested[cell], .58, x, z), '#0b144a', .65, .03)


def classmap():
    """Campus elevation as terraces, with a real walking route from Stevenson College to Baskin Engineering."""
    frame(1500, 1180, 10.3, (0, -.1))
    d = data('campus')
    grid, cell, w, h, k = d['elev'], d['step'], d['w'], d['h'], 7.9 / d['w']
    at = lambda x, y: (x * k - .15, y * k - .55)
    window([snip(arc(0, .85, 2.95, -38, 218, 70) + [(0, -4)], .012, .01, 3)], ['#ffffff', SUN], [.07, .15], [.14, .28])
    ramp = ['#043836', '#06504a', '#0a6a59', '#11866b', '#26a27b', '#4dbd8b', '#82d59c', '#bbe8af', '#e8f7c8']
    levels = [150, 163, 176, 189, 202, 215, 228, 242]
    depth = lambda i: .5 + .13 * (len(levels) - i)
    wall(ramp[0], depth(0))
    for i, level in enumerate(levels, 1):
        loops = [[at(x * cell - w / 2, y * cell - h / 2) for x, y in c] for c in contours(grid, level)]
        sheet([snip(l, .018, .005, i) for l in loops if abs(area(l)) > .025], ramp[i], depth(i), .06)
    route = [at(*p) for p in d['route']]
    strip(simplify(route, .02), .15, RED, .34)
    for x, z in (route[0], route[-1]):
        sheet(circle(.2, 16, x, z), '#ffffff', .3, .08)
        sheet(circle(.11, 14, x, z), RED, .25)
    placed = []
    for i, (x, y) in enumerate(d['buildings']):
        if any(math.hypot(x - a, y - b) < 75 for a, b in placed):
            continue
        placed.append((x, y))
        ground = grid[min(len(grid) - 1, max(0, round((y + h / 2) / cell)))][min(len(grid[0]) - 1, max(0, round((x + w / 2) / cell)))]
        sheet(snip(moved(rect(-.15, -.1, .15, .1, .01, 1), *at(x, y), 1, i * 37 % 60 - 30), .001, .006, i), '#ffffff', depth(sum(ground >= l for l in levels)) - .1, .12)


def transit():
    """The five METRO routes that serve campus, inside a bus."""
    frame(1500, 1000, 10, (.02, -.35))
    wheel = lambda x: arc(x, -1.72, .95, 180, 360, 20)
    body = [(4.4, 1.5), (4.15, 2.05), (3.6, 2.2), (-3.75, 2.2), (-4.25, 2.02), (-4.45, 1.5), (-4.45, -1.35), (-4.25, -1.72), *wheel(-2.6), *wheel(2.45), (4.3, -1.72), (4.52, -1.4), (4.52, .1)]
    window([snip(body, .01, .012, 2)], ['#ffffff', SUN], [.07, .14], [.16, .32], islands=[snip(circle(.4, 26, x, -1.72), .01, .006, 7) for x in (-2.6, 2.45)])
    wall('#1637c4', 1.25)
    k = 9.4 / 4000
    for i, (color, line) in enumerate(zip([RED, '#5fe0ff', '#2fd49b', SUN, '#ff8fc0'], data('routes')['routes'].values())):
        pts = simplify([((x - 1500) * k, (y + 2480) * k) for x, y in line], .06)
        strip([(x + (i - 2) * .17, z + (2 - i) * .17) for x, z in pts if -6 < x < 6 and -4 < z < 5], .19, color, .62 + .1 * i)
    for i in range(5):
        x = -4 + 1.58 * i
        sheet(snip(rect(x, .5, x + (1.36 if i < 4 else 1.72), 1.72, .16), .008, .012, i), '#eef6ff', .42, .04, emit=.3)
    sheet(snip(rect(4.02, -1.2, 4.42, -.72, .1), .005, .01, 3), '#ffe27a', .42, .04, emit=.5)


def parity():
    """A reply that carries on across a break."""
    frame(1500, 1180, 10, (0, -.2))
    r = random.Random(3)
    crack, gap = [(.35, 3.2), (-.35, 1.55), (.42, .95), (-.42, -.35), (.3, -.95), (-.3, -2.6)], .17

    def at(z):
        return next(a + (b - a) * (z - p) / (q - p) for (a, p), (b, q) in zip(crack, crack[1:]) if q <= z <= p)

    inside = crack[1:5]
    left = [(-3.7, 2.75), (-4.25, 2.2), (-4.25, -1.35), (-3.7, -1.9), (-2.9, -1.9), (-3.15, -3.2), (-1.55, -1.9), (at(-1.9) - gap, -1.9), *[(x - gap, z) for x, z in inside[::-1]], (at(2.75) - gap, 2.75)]
    right = [(at(-1.9) + gap, -1.9), (3.7, -1.9), (4.25, -1.35), (4.25, 2.2), (3.7, 2.75), (at(2.75) + gap, 2.75), *[(x + gap, z) for x, z in inside]]
    window([snip(left, .005, .02, 1), snip(right, .005, .02, 2)], ['#ffffff'], [.07], [.2])
    sheet([(-9, -9), (0, -9), (crack[-1][0], -5), *crack[::-1], (crack[0][0], 6), (0, 9), (-9, 9)], '#4b24d6', 1.2)
    wall(RED, 1.3)
    for row in range(5):
        z = 2 - row * .82
        edge = [at(z + s) for s in (-.27, -.13, 0, .13, .27)]
        for x0, x1, colors in ((-3.82, min(edge) - .27, ['#c9b6ff', '#b49cf5', '#e9e0ff']), (max(edge) + .27, 3.86 if row < 4 else 1.9, ['#ffd9a0', SUN, '#fff0d6'])):
            sizes = []
            while sum(sizes) + .13 * len(sizes) < x1 - x0:
                sizes.append(r.choice([.45, .65, .9, 1.15, 1.4]))
            k = (x1 - x0 - .13 * (len(sizes) - 1)) / sum(sizes)
            for i, w in enumerate(sizes):
                sheet(snip(rect(x0, z - .26, x0 + w * k, z + .26), .004, .012, row * 9 + i), r.choice(colors), .66 + r.uniform(0, .28), .1, .012)
                x0 += w * k + .13


def radar():
    """A lighthouse picking boats out of the bay."""
    frame(1500, 1180, 10.2, (.35, 0))
    t, edge = -2.75, -1.73
    tower = [(t - .95, -3.4), (t + .95, -3.4), (t + .62, .95), (t + .88, .95), (t + .88, 1.25), (t + .55, 1.25), (t + .55, 2.15), (t + .78, 2.15), (t, 3.1), (t - .78, 2.15), (t - .55, 2.15), (t - .55, 1.25), (t - .88, 1.25), (t - .88, .95), (t - .62, .95)]
    beam = [(t + 1, 1.95), (4.75, 3.35), (4.95, 3.1), (4.95, -3.1), (4.7, -3.35), (4.25, -3.3), (t + 1, 1.5)]
    window([snip(tower, .002, .012, 2), snip(beam, .002, .015, 4)], [SUN], [.07], [.18])
    sheet([(-9, -9), (edge, -9), (edge, 9), (-9, 9)], WHITE, .62)
    for z in (-2.75, -1.1, .3):
        sheet([(-6, z - .45), (edge, z - .32), (edge, z + .45), (-6, z + .32)], RED, .5)
    sheet([(-6, 1.25), (edge, 1.25), (edge, 2.12), (-6, 2.12)], '#ffd84a', .46, emit=.5)
    sheet([(-6, 2.12), (edge, 2.12), (edge, 4), (-6, 4)], INK, .42)
    wall('#141f74', 2.1)
    sheet([(-2.2, 1.9), (9, 6), (9, -1.6), (-2.2, 1.6)], '#ffd66b', 1.9, emit=.3)
    sheet([(-2.03, 1.72), (9, 3.3), (9, .1)], '#ffefb0', 1.75, emit=.4)
    for i, color in enumerate(SEA):
        sheet([(x / 6, -.55 - .68 * i + crest(x / 6 + i * .6, .32, 1.5 + .2 * i)) for x in range(-12, 42)] + [(7, -6), (-2, -6)], color, 1.35 - .22 * i)
    for x, z, y, size, color in ((1.75, -.42, 1.45, 1, RED), (3.75, -.34, 1.47, 1.3, '#ffffff'), (2.95, -1.12, 1.22, 1, SUN), (3.95, -1.85, 1, 1.05, '#ff7fb0')):
        sheet(moved([(-.55, .1), (.55, .1), (.33, -.28), (-.33, -.28)], x, z, size), color, y, .04)
        sheet(moved([(-.42, .12), (0, .9), (.42, .12)], x, z, size), WHITE, y + .05, .04)


def portrait():
    frame(1100, 1100, 7.4, (0, .1))
    parts, k = data('portrait'), .052
    window([snip(circle(2.95, 60, 0, -.25), .012, .01, 2)], ['#ffffff', SUN], [.07, .15], [.16, .32])
    wall(SEA[2], 1.7)
    sheet(circle(1.75, 50, 1, .9), RED, 1.45)
    sheet([(-9, -1.5), (-2.2, -.9), (-1.2, -1.35), (.4, -.75), (1.6, -1.2), (3, -.8), (9, -1.4), (9, -9), (-9, -9)], '#0d7d6e', 1.2)
    sheet(snip(spline([(-2.5, -3.6), (-2.25, -2.3), (-1.2, -1.75), (0, -1.65), (1.2, -1.75), (2.25, -2.3), (2.5, -3.6), (0, -4.2)])), INK, .7)
    sheet(rect(-.42, -2.2, .42, -1.2), '#e6bd9c', .62)
    shape = lambda i: [(x * k, z * k + .35) for x, z in parts[i]['pts']]
    skin, hair, blush = '#f6cfae', '#2b1d2e', '#f4a29a'
    for i, y, color, t in ((0, .32, hair, .07), (1, .26, skin, .03), (2, .26, skin, .03), (3, .12, skin, .07), (15, .06, blush, .03), (16, .06, blush, .03), (4, .05, INK, .03), (5, .05, INK, .03), (6, 0, '#ffffff', .03), (7, 0, '#ffffff', .03), (18, -.2, '#33233a', .06), (19, -.27, hair, .06)):
        sheet(snip(shape(i), .006, 0), color, y, t, .004)
    for i, y in ((17, .04), (8, -.04), (9, -.04), (10, -.04), (13, -.02), (14, -.02), (11, -.09), (12, -.09)):
        strip(simplify(shape(i), .012), parts[i]['sw'] * k, '#9aa3b5' if 8 <= i <= 10 else INK, y, .035)


# Contact section -----------------------------------------------------------

def swell(z, height, length, shift, seed):
    xs = [-13 + .16 * i for i in range(163)]
    return [(x, z - height * abs(math.sin(math.pi * (x + shift) / length)) ** .8 + .12 * math.sin(x * .55 + seed)) for x in xs]


SHORE = swell(2, .42, 1.7, .3, 0)


def sea():
    """The page's lower edge, hanging over the bay."""
    frame(2400, 660, 20)
    window([SHORE + [(13, -FAR), (-13, -FAR)]], [RED, SUN], [.09, .18], [.18, .36])
    for i, color in enumerate(('#5fd6f5', '#2f93f5', '#2160e6', '#1a3fc0')):
        sheet(swell(1 - .7 * i - .05 * i * i, .42 + .03 * i, 1.8 + .22 * i, i * .8, i * 1.7 + 1) + [(13, 14), (-13, 14)], color, .55 + .16 * i)
    wall('#10246f', 1.25).is_shadow_catcher = True


def kelp():
    frame(2400, 660, 20)
    r = random.Random(8)
    for layer, (color, y) in enumerate((('#1f56d8', 1.5), ('#1742b8', 1.2), ('#0f8f8a', .9), ('#0b6a70', .6))):
        for i in range(9):
            x = -10 + 20 * (i + r.random()) / 9
            height, lean = (.9 + 4.4 * (abs(x) / 10) ** 1.5) * r.uniform(.75, 1.15) * (1 - .1 * layer), r.uniform(-.5, .5)
            stem = lambda t: x + .2 * math.sin(t * 5 + i) + lean * t * t
            n = max(4, int(height / .24))
            strip([(stem(j / n), -3.2 + height * j / n) for j in range(n + 1)], .07, color, y, .03)
            for j in range(1, n + 1):
                side, long = 1 if j % 2 else -1, r.uniform(.5, .75) * (1.1 - .5 * j / n)
                blade = [(0, 0), (.25, .13), (.62, .16), (1, .04), (.6, -.05), (.25, -.06)]
                sheet(moved([(side * a, b) for a, b in blade], stem(j / n), -3.2 + height * j / n, long, side * r.uniform(28, 52)), color, y - .03, .03, .003)
        ground = [(-13 + q, -2.62 - .15 * layer + .16 * math.sin(q * .7 + layer * 2)) for q in range(27)]
        sheet(ground + [(13, -9), (-13, -9)], color, y - .06)
    for x, z, size, color in ((-4.2, .3, .5, SUN), (-3.2, -.2, .42, RED), (-2.5, .45, .36, SUN), (3.4, -.9, .5, '#ff7fb0'), (4.3, -.4, .4, RED)):
        sheet(moved(spline([(-.9, .02), (-.35, .34), (.35, .36), (.95, 0), (.35, -.34), (-.35, -.32)], 5), x, z, size), color, .4)
        sheet(moved([(-.78, 0), (-1.35, .38), (-1.2, 0), (-1.35, -.38)], x, z, size), color, .45)
        sheet(circle(.11 * size, 8, x + .5 * size, z + .08 * size), INK, .35, .02)
    wall('#10246f', 1.9).is_shadow_catcher = True


# The name ------------------------------------------------------------------

LAYOUTS = {
    'wide': dict(rows=['JOSHUA', 'BUGARIN'], height=2.72, gap=.26, view=(16, 6.3), px=2560, k=1),
    'tall': dict(rows=['JOS', 'HUA', 'BUG', 'ARIN'], height=4.35, gap=.42, view=(16, 19.6), px=1170, k=1.75),
}


def name(layout):
    """Scissor-cut letters as (outer outline, inner outlines) in reading order."""
    o, out = LAYOUTS[layout], []
    total, spacing = 14.6, .05 * o['height']
    top = (len(o['rows']) * (o['height'] + o['gap']) - o['gap']) / 2
    for row, text in enumerate(o['rows']):
        r = random.Random(3 + 8 * row)
        glyphs = [glyph(c, seed=r.randrange(999)) for c in text]
        k = (total - spacing * (len(text) - 1)) / sum(w for _, w in glyphs)
        x, z = -total / 2, top - o['height'] / 2 - row * (o['height'] + o['gap'])
        for loops, w in glyphs:
            loops = [moved([((a - w / 2) * k, (b - .5) * o['height']) for a, b in l], x + w * k / 2, z, 1, r.uniform(-1.2, 1.2)) if i == 0 else l for i, l in enumerate(loops)]
            loops[1:] = [[((a - w / 2) * k + x + w * k / 2, (b - .5) * o['height'] + z) for a, b in l] for l in loops[1:]]
            out.append((loops[0], loops[1:]))
            x += w * k + spacing
    return out


def tree(height, width, tiers, seed):
    r, right, left = random.Random(seed), [], []
    for i in range(tiers):
        z, top = (height * (.06 + .94 * (i + d) / tiers) for d in (0, 1))
        reach = width / 2 * (1 - i / tiers) ** .8
        for side, edge in ((1, right), (-1, left)):
            w = side * reach * r.uniform(.8, 1.15)
            edge += [(w, z - height * .025 * r.uniform(.4, 1.5)), (w * .72, z + (top - z) * .45), (side * reach * .36, top - height * .008)]
    trunk = width * .07
    return [(trunk, -height * 2), (trunk, height * .06), *right, (0, height), *left[::-1], (-trunk, height * .06), (-trunk, -height * 2)]


def ridge(f, seed, step=.55, jitter=.04):
    r, xs = random.Random(seed), [-12]
    while xs[-1] < 12:
        xs.append(xs[-1] + step * r.uniform(.5, 1.5))
    return [(x, f(x) + r.uniform(-jitter, jitter)) for x in xs] + [(12, -FAR), (-12, -FAR)]


def hero(layout, lit):
    """Santa Cruz behind the name, by day or as a lantern. Returns the objects of each parallax layer."""
    o, letters = LAYOUTS[layout], name(layout)
    (vw, vh), k = o['view'], o['k']
    reset(o['px'], round(o['px'] * vh / vw), vw)
    level = lambda f: vh * (f - .5)
    box = [(min(x for x, _ in l), max(x for x, _ in l), min(z for _, z in l), max(z for _, z in l)) for l, _ in letters]
    layers, mark = {}, set(bpy.data.objects)

    def close(layer):
        nonlocal mark
        layers.setdefault(layer, []).extend(set(bpy.data.objects) - mark)
        mark = set(bpy.data.objects)

    def at(letter, fx, fz):
        x0, x1, z0, z1 = box[letter]
        return x0 + (x1 - x0) * fx, z0 + (z1 - z0) * fz, (z1 - z0) / 2.72

    window([l for l, _ in letters], [RED, SUN], [.055 * k ** .5, .11 * k ** .5], [.2, .4], islands=[i for _, inner in letters for i in inner], emit=.55 if lit else 0)
    close('rim')

    own = .42 if lit else 0  # by lantern, the things you can click carry some light of their own
    sx, sz, r = at(1, .5, .5)
    r *= 1.38
    if lit:
        world('#1b2660', .05)
        glow((0, .5, 0), (0, 5, 0), (vw, vh), .75 * vw * vh, '#b9c8ff')
        glow((0, .5, level(.12)), (0, 5, level(.12)), (vw, vh * .34), .5 * vw * vh, '#7fc4ff')
        glow((sx, 1.88, level(.66)), (sx, 5, level(.66)), (3 * k, 2 * k), 16 * k * k, '#ffb066')
        wall('#ffffff', 4.6, material=gradient([(0, '#ffb45a'), (.5, '#ff9a45'), (.64, '#ff6350'), (.8, '#b8318f'), (1, '#3a1f96')], level(0), level(1), .78))
        pin = random.Random(2)
        for _ in range(int(46 * k)):
            x, z = pin.uniform(-7.6, 7.6), level(pin.uniform(.72, .99))
            if math.hypot(x - sx, z - sz) > r * 1.6:
                sheet(circle(pin.uniform(.018, .042) * k ** .5, 7, x, z), '#fff6d8', 4.5, .02, 0, emit=7)
    else:
        daylight((vw, vh), 1.75)
        glow((0, 1.85, level(.7)), (0, 5, level(.7)), (vw, vh * .6), .9 * vw * vh, '#fff1dc')
        wall('#ffffff', 4.6, material=gradient([(.45, '#ffefc2'), (.72, '#ffd796'), (1, '#ffb98a')], level(0), level(1), .32))
    sheet(circle(r * 1.47, 40, sx, sz), '#ffb35c' if lit else '#ffa84a', 4.3, emit=.8 if lit else .12)
    sheet(circle(r, 40, sx, sz), '#ffe08a' if lit else '#ff3d1f', 4, .06, emit=1.3 if lit else .22)
    for i, (z, rise, color) in enumerate(((.67, .85, '#ffb8a8'), (.585, .6, '#ff8199'), (.5, .45, '#cf4fae'), (.43, .3, '#5a39c4'))):
        p = [random.Random(i * 9 + j).uniform(0, 6) for j in range(3)]
        sheet(ridge(lambda x: level(z) + k * rise * (.62 * math.sin(x * .5 + p[0]) + .28 * math.sin(x * 1.2 + p[1]) + .1 * math.sin(x * 2.9 + p[2])), i), color, 3.6 - .55 * i)
    close('back')
    if not lit:
        shade(layers['back'])  # or the row above throws letter-shaped patches of sun on the hills

    wood = random.Random(12)
    for i, (count, z, sizes, color) in enumerate(((15, .335, (1.3, 2.75), '#23a98a'), (13, .295, (1.1, 2.1), '#0d7d6e'), (11, .26, (.7, 1.4), '#07484f'))):
        for j in range(count):
            h = wood.uniform(*sizes) * k
            pts = tree(h, h * wood.uniform(.3, .37), 6, j + i * 40)
            sheet(moved(pts, -7.8 + 15.6 * (j + wood.uniform(.1, .9)) / count, level(z)), color, 1.7 - .2 * i, .045)
    for i, color in enumerate(SEA):
        sheet(ridge(lambda x: level(.265 - .068 * i) + crest(x + i * .7, .27 * k ** .8, (1.25 + .18 * i) * k ** .7), i, .13, 0), color, 1.02 - .13 * i)
    for i in range(16):
        f, w = i / 15, (.16 + .5 * wood.random()) * k * (.7 + .04 * i)
        glint = [(-w, 0), (-w * .3, .045 * k), (w * .4, .05 * k), (w, 0), (w * .3, -.045 * k), (-w * .5, -.04 * k)]
        sheet(moved(glint, sx + wood.uniform(-.55, .55) * k * (.5 + f), level(.262 - .25 * f)), '#ffe08a' if lit else '#ffd23f', .6, .03, emit=1.5 if lit else .1)

    # S: the bus on the campus road
    x, z, q = at(2, .48, .145)
    x0, x1, *_ = box[2]
    sheet([(x0 - .3, z - .5 * q), (x1 + .3, z - .5 * q), (x1 + .3, z - .2 * q), (x0 - .3, z - .2 * q)], '#2b2f63', 1.12)
    sheet(moved(rect(-.62, -.12, .62, .42, .09), x, z, q), '#ffffff', .95, .08)
    sheet(moved(rect(-.62, -.12, .62, .07, .05), x, z, q), '#2a6bf2', .9, .06)
    for i in range(4):
        sheet(moved(rect(-.53 + .28 * i, .15, -.3 + .28 * i, .35, .03), x, z, q), '#ffd66b' if lit else '#1b2a86', .89, .03, emit=2.2 if lit else 0)
    for dx in (-.36, .36):
        sheet(circle(.125 * q, 16, x + dx * q, z - .12 * q), INK, .86)

    # H: a pin on the hill
    x, z, q = at(3, .8, .3)
    q *= 1.35
    sheet([moved(arc(0, .62, .3, -32, 212, 18) + [(0, 0)], x, z, q), circle(.115 * q, 14, x, z + .62 * q)], '#ffffff', 1.05, .1, emit=own)
    sheet(circle(.16 * q, 16, x, z + .62 * q), '#2a6bf2', 1.12, .03, emit=.8 if lit else 0)

    # U: a chain that changes colour half way and never breaks
    x0, x1, z0, z1 = box[4]
    q, mid, w = (z1 - z0) / 2.72, (x0 + x1) / 2, (x1 - x0) * .315
    path = [(mid - w, z1 + .2 * q)] + [(mid + w * math.cos(math.radians(a)), z0 + .19 * (z1 - z0) + w * (.72 + .92 * math.sin(math.radians(a)))) for a in range(180, 361, 9)] + [(mid + w, z1 + .2 * q)]
    run = [0]
    for a, b in zip(path, path[1:]):
        run.append(run[-1] + math.dist(a, b))
    size = run[-1] / 17
    for i in range(17):
        t = (i + .5) * size
        j = next(j for j in range(len(path) - 1) if run[j + 1] >= t)
        (ax, az), (bx, bz), f = path[j], path[j + 1], (t - run[j]) / (run[j + 1] - run[j])
        place = ax + (bx - ax) * f, az + (bz - az) * f, 1, math.degrees(math.atan2(bz - az, bx - ax))
        color = '#ffffff' if i < 8 else '#5a39f0'
        if i % 2:
            sheet(moved(rect(-size * .66, -.055 * q, size * .66, .055 * q, .04 * q, 3), *place), color, .98, .09, emit=own)
        else:
            sheet([moved(rect(-size * .72, -.17 * q, size * .72, .17 * q, .16 * q, 5), *place), moved(rect(-size * .5, -.075 * q, size * .5, .075 * q, .07 * q, 5), *place)], color, 1.04, .06, emit=own)

    # B: cache blocks, one on its way out
    x0, x1, z0, z1 = box[6]
    q, w, shuffle = (z1 - z0) / 2.72, .27 * (x1 - x0), random.Random(4)
    for i, color in enumerate((RED, '#ff7a2e', SUN, '#ffd86b', '#ff9a3c', RED, SUN, '#ff7a2e')):
        out = i == 3
        place = x0 + .235 * (x1 - x0) + (.42 * w if out else shuffle.uniform(-.03, .03) * q), z0 + (.2 + .3 * i) * q, 1, shuffle.uniform(-1.5, 1.5)
        sheet(moved(rect(-w / 2, -.135 * q, w / 2, .135 * q, .05 * q), *place), color, .62 if out else .7, .12, .015, own)

    # G: letter tiles under a lens
    x, z, q = at(8, .24, .5)
    for i, char in enumerate('ELIT'):
        zz = z + (i - 1.5) * .47 * q
        sheet(moved(rect(-.2, -.2, .2, .2, .04), x, zz, q, shuffle.uniform(-4, 4)), '#fff7e8', .74, .09, .012, own)
        sheet(letter(char, .27 * q, x, zz), INK, .67, .03, .002)
    x, z = x + .12 * q, z + .24 * q
    sheet([circle(.52 * q, 30, x, z), circle(.4 * q, 30, x, z)], RED, .5, .07, emit=own)
    sheet(moved([(.5, .08), (1.15, .1), (1.15, -.1), (.5, -.08)], x, z, q, -48), RED, .5, .07, emit=own)

    # A: a lighthouse
    x, z, q = at(9, .76, .13 if layout == 'wide' else .3)
    for pts, color, y, e in (
        ([(-.24, 0), (.24, 0), (.15, 1.05), (-.15, 1.05)], '#ffffff', .55, 0),
        ([(-.215, .3), (.215, .3), (.19, .58), (-.19, .58)], RED, .52, 0),
        ([(-.21, 1.03), (.21, 1.03), (.21, 1.1), (-.21, 1.1)], INK, .5, 0),
        ([(-.12, 1.1), (.12, 1.1), (.12, 1.3), (-.12, 1.3)], '#ffd84a', .53, 9 if lit else .3),
        ([(-.19, 1.3), (.19, 1.3), (0, 1.52)], RED, .5, 0),
        ([(-.1, 1.22), (-2.2, 1.75), (-2.2, 1)], '#ffe27a', 1.24, 1.6 if lit else .3),
        ([(-.4, 0), (-.27, .1), (.3, .08), (.45, -.04), (.36, -.22), (-.3, -.2)], '#2b2f63', .5, 0),
    ):
        sheet(moved(pts, x, z, q), color, y, .06, emit=e)
    close('mid')
    return layers


def outlines():
    """Letter and shore outlines in image units, for the page cover and the letter links."""
    def scaled(loop, view, unit=1000):
        return [[round((x / view[0] + .5) * unit, 1), round((.5 - z / view[1]) * unit * view[1] / view[0], 1)] for x, z in loop]
    shapes = {l: {'height': round(1000 * o['view'][1] / o['view'][0], 1), 'letters': [{'char': c, 'cut': scaled(outer, o['view']), 'islands': [scaled(i, o['view']) for i in inner]} for c, (outer, inner) in zip('JOSHUABUGARIN', name(l))]} for l, o in LAYOUTS.items()}
    shapes['shore'] = scaled(simplify(SHORE, .01), (20, 5.5))
    with open(os.path.join(HERE, '../src/data/outlines.json'), 'w') as f:
        json.dump(shapes, f, separators=(',', ':'))


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    percent = int(args.pop(0)) if args[0].isdigit() else 100
    for scene in args:
        if scene.startswith(('wide-', 'tall-')):
            layout, light = scene.split('-')
            layers = hero(layout, light == 'lit')
            for layer in ('flat', *layers) if layout == 'wide' else ('flat',):
                for key, objects in layers.items():
                    for o in objects:
                        o.visible_camera = o.type != 'LIGHT' and layer in ('flat', key)
                render(f'{scene}-{layer}', percent)
        else:
            globals()[scene]()
            if scene != 'outlines':
                render(scene, percent)
