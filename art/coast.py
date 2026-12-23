"""Models the front page: the name as boardwalk signs, a lighthouse on a sandstone point, the Santa Cruz Boardwalk, a sloop and a gull.

Writes one gzipped mesh for the WebGL scene: blender -b --factory-startup -P art/coast.py
"""
import gzip
import json
import math
import os
import random
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from kit import GLOSS, HERE, WINDOW, airy, box, join, lathe, letters, mesh_object, nearest, paint, rgb, rod, smooth, solid, sway, winding

RISE = .023  # tangent on screen for each degree the mountains rise
LEDGE = 1.5  # height of the ground at the lighthouse


def fractal(x, y=0., z=0., octaves=4):
    return noise.fractal(Vector((x, y, z)), 1, 2, octaves)


def mix(a, b, t):
    return a + (b - a) * np.clip(t, 0, 1)[..., None]


def place(x, y, z, turn=0.):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z')


# The point ---------------------------------------------------------------------

def resample(points, step):
    """A closed smooth curve through some points, cut into even steps."""
    p = np.array(points, float)
    before, after, later = np.roll(p, 1, 0), np.roll(p, -1, 0), np.roll(p, -2, 0)
    t = np.linspace(0, 1, 24, endpoint=False)[:, None, None]
    curve = .5 * (2 * p + (after - before) * t + (2 * before - 5 * p + 4 * after - later) * t ** 2 + (3 * p - before - 3 * after + later) * t ** 3)
    curve = curve.transpose(1, 0, 2).reshape(-1, 2)
    along = np.concatenate(([0], np.cumsum(np.hypot(*np.diff(np.vstack((curve, curve[:1])), axis=0).T))))
    at = np.linspace(0, along[-1], round(along[-1] / step), endpoint=False)
    return np.column_stack([np.interp(at, along, np.append(curve[:, k], curve[0, k])) for k in (0, 1)])


def outward(ring):
    e = np.roll(ring, -1, 0) - np.roll(ring, 1, 0)
    return np.column_stack((e[:, 1], -e[:, 0])) / np.hypot(*e.T)[:, None]


def grid(name, rows, colours):
    """A closed band of quads between rings of points, painted per point."""
    n = len(rows[0])
    faces = [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for j in range(len(rows) - 1) for i in range(n)]
    tints = np.concatenate(colours)
    return paint(solid(name, np.concatenate(rows), faces), lambda co, normal: tints)


CLIFF = [rgb(c) for c in ('#f1dcb8', '#dfbf92', '#ecd3a8', '#cda27a', '#e8caa0', '#d9b389')]
GRASS, STRAW, SHADE = rgb('#a8bd84'), rgb('#d3d6a4'), rgb('#84a073')


def strata(x, y, z, seed):
    """A sandstone's bands at a spot: how far they stand out, and their colour."""
    band = z * 1.75 + .07 * x + .42 * fractal(x * .3, y * .3, seed + z * .35)
    wave = math.sin(band * 2 * math.pi)
    layer = band * 2 - .25
    a, b = CLIFF[math.floor(layer) % len(CLIFF)], CLIFF[(math.floor(layer) + 1) % len(CLIFF)]
    t = layer % 1
    return math.copysign(abs(wave) ** .6, wave), a + (b - a) * max(0, min(1, (t - .32) / .36))


def weather(tint, z, rough):
    """Wet stone near the water, and weed at its edge."""
    tint = mix(tint, rgb('#9a8369'), np.clip((.3 + .14 * rough - z) / .2, 0, 1) * .85)
    return mix(tint, rgb('#6d7a5f'), np.clip((.08 + .07 * rough - z) / .08, 0, 1) * .85)


def bluff(ring, height, seed, lean=.5, step=.2):
    """A cliff around a closed outline: soft soil on hard, banded sandstone, with turf hanging over the edge."""
    ring = resample(ring, step)
    ring = ring + outward(ring) * np.array([fractal(*(p * .7), seed) * .42 + fractal(*(p * 2.2), seed + 9) * .1 for p in ring])[:, None]
    n = outward(ring)
    top = np.array([height(*p) for p in ring])
    gully = np.array([max(0, fractal(*(p * .8), seed + 3) + .05) for p in ring])
    cave = np.array([max(0, fractal(*(p * .55), seed + 6) - .12) for p in ring])
    rows, colours = [], []
    for t in np.linspace(1, 0, 15).tolist() + [-.25]:
        z = top * t if t > 0 else np.full(len(ring), t)
        hard, tint = zip(*(strata(*p, z_, seed) for p, z_ in zip(ring, z)))
        rough = np.array([fractal(*(p * 2.7), z_ * 3 + seed) for p, z_ in zip(ring, z)])
        soil = np.clip((z - top + .5 + .2 * rough) / .22, 0, 1)
        out = lean * (1 - max(t, 0)) ** 1.4 + .075 * np.array(hard) * (1 - soil) + .07 * rough - .1 * soil
        out -= gully * .6 * math.sin(math.pi * min(1, max(0, t) * .75 + .2)) + cave * 1.5 * math.exp(-((max(t, 0) - .16) / .2) ** 2)
        rows.append(np.column_stack((ring + n * out[:, None], z)))
        tint = np.array(tint) * (1 + .1 * rough[:, None]) * (1 - .25 * np.clip(gully, 0, 1)[:, None])
        colours.append(weather(mix(tint, rgb('#c69d74') * (1 + .12 * rough[:, None]), soil * .85), z, rough))
    parts = [smooth(grid('cliff', rows, colours), 58)]
    # Turf rounds over the edge, and hangs lower where ice plant has taken hold.
    mat = np.clip(np.array([fractal(*(p * .55), seed + 20) for p in ring]) * 2.4 - .1, 0, 1)
    fringe = np.array([abs(fractal(*(p * 4), seed + 30)) for p in ring])
    drop = .06 + .12 * fringe + .42 * mat * (.6 + fringe)
    rows, colours = [], []
    rng = random.Random(seed)
    for out, down in ((-.42, 0), (-.14, -.05), (.06, -.01), (.11, .3), (.09, .75), (0, 1.05)):
        lift = np.array([.03 * fractal(*(p * 5), down + seed) for p in ring])
        z = top + .02 - (drop * down if down > 0 else down) + lift
        rows.append(np.column_stack((ring + n * (out + .05 * mat * (down > 0) + lift - gully * .12)[:, None], z)))
        patch = np.array([fractal(*(p * 1.7), seed + 40) for p in ring])
        tint = mix(mix(np.tile(GRASS, (len(ring), 1)), STRAW, patch * 1.4 + .3), SHADE, np.full(len(ring), max(0, down) * .55))
        bloom = np.array([rng.random() < .42 for _ in ring]) * mat * (down > 0)
        colours.append(mix(mix(tint, rgb('#94a878'), mat * .6), rgb('#e59aa4'), bloom * .85))
    parts.append(smooth(grid('lip', rows, colours), 60))
    # The ground inside
    inner = rows[0][:, :2]
    a, b = inner, np.roll(inner, -1, 0)
    low, high = inner.min(0), inner.max(0)
    spots = [np.array((x + rng.uniform(-.15, .15), y + rng.uniform(-.15, .15))) for x in np.arange(low[0], high[0], .55) for y in np.arange(low[1], high[1], .55)]
    spots = np.array(spots)
    spots = spots[(winding(spots, a, b) != 0)]
    spots = spots[nearest(spots, a, b)[0] > .25]
    co, _, faces, source, *_ = delaunay_2d_cdt([Vector(p) for p in np.vstack((inner, spots))], [(i, (i + 1) % len(inner)) for i in range(len(inner))], [], 1, 1e-5)
    co = np.array([v[:] for v in co])
    edge = [next((i for i in some if i < len(inner)), None) for some in source]
    z = [rows[0][i][2] if i is not None else height(*p) + .03 + .05 * fractal(*(p * 1.3), seed) for i, p in zip(edge, co)]
    tints = mix(np.tile(GRASS, (len(co), 1)), STRAW, np.array([fractal(*(p * 1.7), seed + 40) * 1.4 + .3 for p in co]))
    parts.append(smooth(paint(solid('turf', np.column_stack((co, z)), faces), lambda co, normal: tints), 60))
    return parts, rows[0], n


def stone(rng, size, at):
    """A sea-worn boulder: a ball flattened by a few breaks, then roughened."""
    bm = bmesh.new()
    big = max(size)
    bmesh.ops.create_icosphere(bm, subdivisions=3 if big > .6 else 2 if big > .17 else 1, radius=1)
    worn = rng.uniform(.8, 1)  # how sharp its breaks still are
    cuts = [(Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized(), rng.uniform(.42, .86)) for _ in range(rng.randint(5, 11))]
    seed = rng.uniform(0, 99)
    spin = Matrix.Rotation(rng.uniform(0, 6.28), 3, 'Z') @ Matrix.Rotation(rng.uniform(-.6, .6), 3, 'X') @ Matrix.Rotation(rng.uniform(-.6, .6), 3, 'Y')
    for v in bm.verts:
        p = v.co.copy()
        for normal, depth in cuts:
            over = p.dot(normal) - depth
            if over > 0:
                p -= normal * over * worn
        p *= 1 + .12 * fractal(*(p * 1.6 + Vector((seed, 0, 0)))) + .04 * fractal(*(p * 6 + Vector((0, seed, 0))))
        v.co = Vector(at) + spin @ Vector((p.x * size[0], p.y * size[1], p.z * size[2]))
    base = mix(rgb('#cdb795')[None], rgb(rng.choice(('#a4978a', '#b79d7f', '#dcc6a1', '#958c80', '#c0a58a'))), np.array([rng.random()]))[0]

    def tint(co, normal):
        rough = np.array([fractal(*(p * 3.3), seed) for p in co])
        return weather(base * (1 + .16 * rough[:, None] + .1 * normal[:, 2:3]), co[:, 2] + .04, rough)

    return paint(smooth(mesh_object('boulder', bm), 26), tint)


def arch(x, y):
    """A sea arch, like the one at Natural Bridges."""
    along, around = 30, 14
    rows, colours = [], []
    for j in range(along + 1):
        t = j / along
        a = math.pi * (1.06 - 1.12 * t)
        middle = Vector((x + .98 * math.cos(a) + .1 * math.sin(a * 2), y + .16 * math.cos(a), .92 * max(-.4, math.sin(a)) ** .8 if math.sin(a) > 0 else math.sin(a) * 1.2))
        away = Vector((math.cos(a), 0, math.sin(a)))
        thick = .30 + .30 * abs(math.cos(a)) ** 2 + .1 * fractal(t * 3, 4)
        ring, tint = [], []
        for i in range(around):
            b = 2 * math.pi * i / around
            p = middle + away * math.cos(b) * thick * (.82 if math.sin(a) > .6 else 1) + Vector((0, math.sin(b) * (.42 + .12 * abs(math.cos(a))), 0))
            hard, colour = strata(p.x, p.y, p.z, 50)
            rough = fractal(*(p * 2.4), 7)
            p += (p - middle).normalized() * (.05 * hard + .11 * rough)
            p.z = min(p.z, 1.3 + .05 * rough + .05 * (p.x - x))
            ring.append(p[:])
            top = max(0, min(1, (p.z - 1.14) / .1))
            tint.append(weather((colour * (1 + .1 * rough))[None], np.array([p.z]), np.array([rough]))[0] * (1 - top) + rgb('#efe5d0') * top)
        rows.append(np.array(ring))
        colours.append(np.array(tint))
    return smooth(grid('arch', rows, colours), 40)


def stack(rng, x, y, wide, tall):
    """What the sea leaves when an arch falls: a pillar notched at the waterline and worn along its bands."""
    seed, high = rng.uniform(0, 99), rng.uniform(0, 6.28)
    rows, colours = [], []
    for t, shrink in [(t, 1) for t in np.linspace(-.3, 1, 18)] + [(1.03, .86), (1.05, .5), (1.06, .01)]:
        ring, tint = [], []
        for a in np.arange(24) * math.pi / 12:
            side = math.cos(a), math.sin(a)
            z = tall * t * (1 + .2 * max(t, 0) * math.cos(a - high) * min(1, shrink * 1.2))
            hard, colour = strata(x + side[0] * wide, y + side[1] * wide, z, 50)
            rough = fractal(side[0] * 1.4, side[1] * 1.4, seed + z)
            r = 1.12 - .38 * max(t, 0) ** 1.6 - .2 * math.exp(-((z - .13) / .09) ** 2) + .3 * fractal(*side, seed) + .2 * rough
            r = (r * wide + .045 * hard) * shrink
            ring.append((x + side[0] * r * 1.25, y + side[1] * r, z))
            stained = weather((colour * (1 + .12 * rough))[None], np.array([z]), np.array([rough]))[0]
            tint.append(stained if t < 1 else mix(stained, rgb('#efe5d0'), .45))
        rows.append(np.array(ring))
        colours.append(np.array(tint))
    return smooth(grid('stack', rows[::-1], colours[::-1]), 40)


def tuft(rng, at, blades, tall):
    verts, faces = [], []
    for _ in range(blades):
        turn, lean = rng.uniform(0, 6.28), rng.uniform(.1, .5)
        h = tall * rng.uniform(.6, 1.15)
        side = Vector((math.cos(turn), math.sin(turn), 0)) * .016
        tip = Vector((rng.uniform(-.3, 1) * lean * h, rng.uniform(-.5, .5) * lean * h, h))
        foot = Vector(at) + Vector((rng.uniform(-.06, .06), rng.uniform(-.06, .06), -.03))
        n = len(verts)
        verts += [foot - side, foot + side, foot + tip * .55 + side * .7, foot + tip * .55 - side * .7, foot + tip]
        faces += [(n, n + 1, n + 2, n + 3), (n + 3, n + 2, n + 4)]
    foot = at[2]
    light = rgb(rng.choice(('#c9cf97', '#b5c48c', '#dcd6a8', '#9fb57f')))
    o = paint(solid('tuft', verts, faces), lambda co, normal: mix(np.tile(SHADE, (len(co), 1)), light, (co[:, 2] - foot) / tall))
    return sway(o, lambda p: .7 * (p.z - foot) / tall)


def cypress(rng, at, tall):
    """A Monterey cypress, combed by the wind off the bay."""
    parts, spine = [], []
    for i in range(7):
        t = i / 6
        spine.append(Vector(at) + Vector((.55 * t ** 1.8 * tall * .5, .06 * math.sin(t * 5), t * .74 * tall)))
    for i, (a, b) in enumerate(zip(spine, spine[1:])):
        parts.append(rod('trunk', a - (b - a) * .1, b, .085 * tall / 2.4 * (1 - i * .13), '#a08a74', 7, .085 * tall / 2.4 * (1 - (i + 1) * .13)))
    pads = [(.42, -.5), (.5, .55), (.6, -.25), (.68, .85), (.78, .15), (.86, .75), (.97, .4)]
    for t, out in pads:
        middle = spine[min(6, round(t * 6))] + Vector((out * .33 * tall, rng.uniform(-.12, .12) * tall, (t - .72) * .2 * tall))
        reach = rng.uniform(.2, .27) * tall
        for _ in range(9):
            a, r = rng.uniform(0, 6.28), rng.uniform(0, 1) ** .6 * reach
            spot = middle + Vector((r * math.cos(a) * 1.25, r * math.sin(a) * .8, rng.uniform(-.02, .035) * tall - .12 * r))
            size = tall * rng.uniform(.055, .1) * (1.2 - .5 * r / reach)
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=2 if size > .2 else 1, radius=1)
            seed = rng.uniform(0, 99)
            for v in bm.verts:
                p = v.co * (1 + .3 * fractal(*(v.co * 2.6 + Vector((seed, 0, 0)))))
                v.co = spot + Vector((p.x * size * 1.35, p.y * size * 1.1, p.z * size * (.85 if p.z > 0 else .5)))
            light = rng.random()

            def tint(co, normal, seed=seed, light=light):
                rough = np.array([fractal(*(p * 6), seed) for p in co])
                return mix(mix(np.tile(rgb('#86a48a'), (len(co), 1)), rgb('#a9c196'), normal[:, 2] * .8 + .2 + light * .3 + rough * .5), rgb('#d5dcae'), normal[:, 2] * 1.5 - 1.1 + light * .5 + rough * .5)

            parts.append(paint(smooth(mesh_object('leaves', bm), 80), tint))
    o = join('cypress', parts)
    return sway(o, lambda p: max(0, (p.z - at[2]) / tall - .25) * .32)


def ground(x, y):
    """How high the point stands above the bay."""
    z = LEDGE - .05 + .055 * max(0, x - 2) + .1 * fractal(x * .35, y * .35, 5)
    near = math.hypot(x, y)
    z += (LEDGE - z) * max(0, min(1, 2.6 - near))  # level under the lighthouse
    return z - .5 * max(0, min(1, (-1.7 - x) / 2.2)) ** 1.4 - .9 * max(0, min(1, (x - 18.5) / 3.5)) ** 1.6


def rockfalls(rng, feet, falls, stones):
    """A few big stones with rubble banked against them, and bare cliff in between."""
    falls = [(rng.choice(feet), rng.uniform(.5, 1.1)) for _ in range(falls)]
    laid, parts = [], []
    for size in sorted([.09 + .72 * rng.random() ** 3.6 for _ in range(stones)], reverse=True):
        for _ in range(14):
            (p, normal), spread = rng.choice(falls)
            if size < .3 and rng.random() < .22:
                p, normal = rng.choice(feet)  # a stray
            along = Vector((-normal[1], normal[0]))
            x = p[0] + along.x * rng.gauss(0, spread) + normal[0] * (rng.uniform(-.35, 1.0) - size * .2)
            y = p[1] + along.y * rng.gauss(0, spread) + normal[1] * (rng.uniform(-.35, 1.0) - size * .2)
            under = [(math.hypot(x - a, y - b) / c, z, tall) for a, b, c, z, tall in laid if math.hypot(x - a, y - b) < c * .8]
            if any(math.hypot(x - a, y - b) < (size + c) * .62 for a, b, c, *_ in laid) and not (under and size < .3 and rng.random() < .3):
                continue
            tall = size * rng.uniform(.5, .95)
            z = max(z + tall * .62 * math.sqrt(1 - d * d) for d, z, tall in under) + tall * .2 if under else size * rng.uniform(-.25, .25)
            laid.append((x, y, size, z, tall))
            parts.append(stone(rng, (size * rng.uniform(.8, 1.5), size * rng.uniform(.75, 1.15), tall), (x, y, z)))
            break
    return parts


def point():
    rng = random.Random(11)
    outline = [(-3.9, .2), (-3.3, -1.1), (-1.9, -1.75), (-.2, -2.15), (1.5, -1.95), (3.1, -2.5), (5, -3.4), (7.2, -3.05), (9.6, -3.9), (13, -4.7), (17, -4.5), (20, -4.8), (22, -2), (22, 3), (18, 5), (13, 4.2), (8, 3.5), (3, 2.7), (-.5, 2.2), (-2.8, 1.5)]
    parts, edge, n = bluff(outline, ground, 4)
    front = [i for i in range(len(edge)) if n[i][1] < .25 and edge[i][0] < 19]
    for i in front:
        for _ in range(2):
            if rng.random() < .55:
                back = rng.uniform(-.3, .34)
                x, y = edge[i][:2] + n[i] * back
                parts.append(tuft(rng, (x, y, edge[i][2] + .04), rng.randint(3, 5), rng.uniform(.12, .3)))
    # Low shrubs
    for i in rng.sample(front, 13):
        x, y = edge[i][:2] - n[i] * rng.uniform(0, .9)
        if math.hypot(x, y) > 1.9:
            parts.append(shrub(rng, (x, y, ground(x, y)), rng.uniform(.2, .42)))
    parts += rockfalls(rng, [(edge[i][:2] + n[i] * .85, n[i]) for i in front], 9, 230)
    end = [i for i in range(len(edge)) if n[i][1] < .4 and edge[i][0] >= 19]  # only very wide windows show it
    parts += rockfalls(random.Random(3), [(edge[i][:2] + n[i] * .7, n[i]) for i in end], 3, 46)
    parts.append(arch(-6.3, -.2))
    parts += [stack(rng, -8.75, .3, .44, 1.02), stack(rng, -9.95, .9, .3, .46)]
    for x, y in ((-7.3, -.9), (-5.2, -1.1), (-7.5, -.2), (-8.9, -.5), (-5.0, .3), (-4.5, -.5)):
        for _ in range(3):
            size = rng.uniform(.08, .27)
            parts.append(stone(rng, (size * rng.uniform(.9, 1.4), size, size * rng.uniform(.5, .8)), (x + rng.gauss(0, .3), y + rng.gauss(0, .25), size * rng.uniform(-.3, .1))))
    # Fence along the edge, on the lighthouse's side of the turf
    posts = [edge[i] - np.array((*n[i], 0)) * .28 for i in front if edge[i][0] > -2.9][::4]
    tops = []
    for x, y, _ in posts:
        z = ground(x, y)
        tilt = rng.uniform(-.03, .03)
        parts.append(box('post', (.07, .07, .52), place(x, y, z + .2) @ Matrix.Rotation(tilt, 4, 'Y'), '#f4ecdc', .012))
        tops.append(Vector((x, y, z)))
    for a, b in zip(tops, tops[1:]):
        for z in (.18, .36):
            parts.append(rod('rail', a + Vector((0, -.03, z)), b + Vector((0, -.03, z)), .022, '#f4ecdc', 5))
    for x, y, tall in ((8.2, .7, 2.5), (10.4, 1.7, 3.1), (12.3, -.4, 2.7), (14.6, .9, 3.2)):
        parts.append(cypress(rng, (x, y, ground(x, y) - .05), tall))
    parts += cottage(4.5, .35)
    return parts


def shrub(rng, at, size):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    seed = rng.uniform(0, 99)
    for v in bm.verts:
        p = v.co * (1 + .3 * fractal(*(v.co * 2.2 + Vector((seed, 0, 0)))) + .12 * fractal(*(v.co * 7 + Vector((seed, 0, 0)))))
        v.co = Vector(at) + Vector((p.x * size * 1.4, p.y * size, max(-.05, p.z * size * .8)))
    bright = rgb(rng.choice(('#a9c08d', '#b9c795', '#97b08a')))
    flower = rgb(rng.choice(('#f0cf8c', '#e9a9a8', '#a9c08d')))

    def tint(co, normal):
        rough = np.array([fractal(*(p * 7), seed) for p in co])
        out = mix(np.tile(rgb('#7f9a74'), (len(co), 1)), bright, normal[:, 2] * .6 + .4 + rough * .6)
        return mix(out, flower, (rough > .32) * (normal[:, 2] > .1) * .9)

    return sway(paint(smooth(mesh_object('shrub', bm), 70), tint), lambda p: max(0, p.z - at[2]) * .3)


def cottage(x, y):
    """The keeper's house."""
    z = ground(x, y) - .06
    at = place(x, y, z, -16)
    w, d, h, peak = 1.9, 1.25, .82, .62
    parts = [box('base', (w + .1, d + .1, .16), at @ Matrix.Translation((0, 0, .04)), '#cdbba3', .02),
             box('walls', (w, d, h), at @ Matrix.Translation((0, 0, h / 2 + .08)), '#f8ecd6', .015, cuts=5)]
    # Gable ends, then two slabs of roof
    for end in (-1, 1):
        a = [at @ Vector((end * (w / 2 - .01), side * d / 2, h + .06)) for side in (-1, 1)] + [at @ Vector((end * (w / 2 - .01), 0, h + peak))]
        parts.append(airy(paint(solid('gable', a, [(0, 1, 2) if end > 0 else (1, 0, 2)]), '#f8ecd6')))
    slope = math.atan2(peak, d / 2)
    length = math.hypot(peak, d / 2) + .22
    for side in (-1, 1):
        lay = Matrix.Translation((0, side * (d / 4 + .045), h + .08 + peak / 2 - .02)) @ Matrix.Rotation(-side * slope, 4, 'X')
        parts.append(box('roof', (w + .28, length, .07), at @ lay, '#d08c74', .015, cuts=3))
        for k in range(5):  # courses of shingles
            parts.append(box('course', (w + .29, .022, .03), at @ lay @ Matrix.Translation((0, side * (-length / 2 + length * (k + .5) / 5), .04)), '#bd7862', .006))
    parts.append(box('chimney', (.24, .24, .6), at @ Matrix.Translation((.5, .1, h + peak + .06)), '#c99b84', .015))
    parts.append(box('cap', (.31, .31, .07), at @ Matrix.Translation((.5, .1, h + peak + .37)), '#f4ecdc', .012))
    front = at @ Matrix.Translation((0, -d / 2, .08))
    parts.append(box('door', (.3, .05, .6), front @ Matrix.Translation((-.1, 0, .3)), '#7fa5a3', .012, GLOSS))
    parts.append(box('lintel', (.42, .09, .05), front @ Matrix.Translation((-.1, -.01, .63)), '#f4ecdc', .01))
    for x in (-.62, .5):
        parts.append(box('frame', (.38, .06, .4), front @ Matrix.Translation((x, 0, .46)), '#f4ecdc', .012))
        parts += [box('pane', (.14, .02, .15), front @ Matrix.Translation((x + a, -.028, .46 + b)), '#8fb0b8', 0, WINDOW) for a in (-.08, .08) for b in (-.085, .085)]
    side = at @ Matrix.Translation((-w / 2, 0, .08)) @ Matrix.Rotation(math.radians(-90), 4, 'Z')
    parts.append(box('frame', (.34, .06, .4), side @ Matrix.Translation((0, 0, .46)), '#f4ecdc', .012))
    parts += [box('pane', (.12, .02, .15), side @ Matrix.Translation((a, -.028, .46 + b)), '#8fb0b8', 0, WINDOW) for a in (-.07, .07) for b in (-.085, .085)]
    return parts


# Lighthouse --------------------------------------------------------------------

CREAM, CORAL, SLATE = '#fbf3e4', '#e39a82', '#5d7279'


def radius(z):
    t = max(0, min(1, (z - .5) / 3.3))
    return 1.0 - .37 * t ** .85


def lighthouse():
    # Its footing goes into the ground, so nothing can float.
    parts = [
        lathe('footing', [(0, -.7), (1.62, -.7), (1.62, .02), (1.58, .07), (1.34, .09), (1.34, .26), (1.3, .31), (1.16, .33), (1.16, .4), (1.1, .45), (0, .45)], '#d9c7ab', 56, angle=40),
        lathe('gallery', [(0, 3.8), (.63, 3.8), (.65, 3.9), (.72, 4.0), (.83, 4.08), (.96, 4.12), (1.0, 4.14), (1.0, 4.22), (.98, 4.24), (0, 4.24)], CREAM, 64),
        lathe('sill', [(0, 4.24), (.53, 4.24), (.53, 4.5), (.5, 4.53), (0, 4.53)], CREAM, 40),
        lathe('glass', [(.45, 4.53), (.45, 5.2)], '#cfe3e2', 40, WINDOW),
    ]
    for low, high, colour in ((.44, 1.45, CREAM), (1.45, 2.35, CORAL), (2.35, 3.8, CREAM)):
        parts.append(lathe('tower', [(radius(z), z) for z in np.linspace(low, high, 9)], colour, 64, angle=30))
    for i in range(12):  # brackets under the gallery
        t = 2 * math.pi * (i + .5) / 12
        parts.append(box('bracket', (.26, .05, .16), Matrix.Rotation(t, 4, 'Z') @ Matrix.Translation((.76, 0, 3.97)) @ Matrix.Rotation(-.5, 4, 'Y'), '#ecdcc2', .012))
    for i in range(18):
        t = 2 * math.pi * i / 18
        x, y = .94 * math.cos(t), .94 * math.sin(t)
        parts.append(rod('post', (x, y, 4.22), (x, y, 4.62), .015, SLATE, 6))
    for z, r in ((4.42, .014), (4.62, .022)):
        bpy.ops.mesh.primitive_torus_add(major_radius=.94, minor_radius=r, major_segments=64, minor_segments=6, location=(0, 0, z))
        parts.append(paint(smooth(bpy.context.object, 60), SLATE))
    for i in range(10):
        t = 2 * math.pi * i / 10
        x, y = .465 * math.cos(t), .465 * math.sin(t)
        parts.append(rod('mullion', (x, y, 4.52), (x, y, 5.21), .017, SLATE, 6))
    roof = [(0, 5.19), (.62, 5.19), (.66, 5.22), (.62, 5.27)]
    roof += [(.61 * math.cos(t) ** .92, 5.27 + .5 * math.sin(t) ** 1.1) for t in (math.pi / 2 * i / 12 for i in range(1, 12))]
    roof += [(.08, 5.8), (.08, 5.86), (.13, 5.92), (.14, 5.98), (.1, 6.05), (.03, 6.09), (.02, 6.15), (.012, 6.6), (0, 6.61)]
    parts.append(lathe('roof', roof, '#cd8068', 56, GLOSS))
    parts.append(rod('arm', (-.2, 0, 6.36), (.24, 0, 6.36), .013, SLATE, 5))  # weather vane
    parts.append(paint(solid('fin', [(-.2, 0, 6.36), (-.34, 0, 6.45), (-.34, 0, 6.27), (.24, 0, 6.31), (.24, 0, 6.41), (.34, 0, 6.36)], [(0, 1, 2), (2, 1, 0), (3, 5, 4), (4, 5, 3)]), SLATE))

    openings = []
    for angle, z, w, h in ((-60, 1.95, .2, .32), (-128, 2.75, .2, .32), (-80, 3.32, .17, .27), (-24, 1.2, .2, .32)):
        lean = math.atan2(radius(z - .2) - radius(z + .2), .4)
        wall = Matrix.Rotation(math.radians(angle), 4, 'Z') @ Matrix.Translation((radius(z), 0, z)) @ Matrix.Rotation(-lean, 4, 'Y')
        openings.append(box('frame', (.1, w + .11, h + .11), wall, '#ecdcc2', .014))
        openings.append(box('shelf', (.15, w + .16, .04), wall @ Matrix.Translation((.02, 0, -h / 2 - .06)), '#ecdcc2', .01))
        openings += [box('pane', (.05, w / 2 - .015, h / 2 - .015), wall @ Matrix.Translation((.036, a * w / 4, b * h / 4)), '#8fb0b8', 0, WINDOW) for a in (-1, 1) for b in (-1, 1)]
    # Door, its little roof and two steps
    turn = Matrix.Rotation(math.radians(-104), 4, 'Z')
    wall = turn @ Matrix.Translation((radius(.8), 0, .45))
    openings.append(box('frame', (.14, .56, .94), wall @ Matrix.Translation((.0, 0, .42)), '#ecdcc2', .016))
    openings.append(box('door', (.08, .42, .82), wall @ Matrix.Translation((.045, 0, .38)), '#7fa5a3', .012, GLOSS))
    openings.append(box('pane', (.05, .16, .18), wall @ Matrix.Translation((.066, 0, .58)), '#8fb0b8', 0, WINDOW))
    for side in (-1, 1):
        openings.append(box('porch', (.42, .4, .05), wall @ Matrix.Translation((.16, side * .17, .97)) @ Matrix.Rotation(side * -.5, 4, 'X'), '#cd8068', .012))
    for i, (out, z) in enumerate(((1.5, .3), (1.68, .16))):
        parts.append(box('step', (.5, .9 - .1 * i, .16), turn @ Matrix.Translation((out, 0, z - .06)), '#e4d5bc', .02))
    return parts, openings


# The Boardwalk -------------------------------------------------------------------

def track(x):
    """Height of the coaster's rails."""
    knots = [(0, .9), (1.4, 1.0), (5.2, 4.3), (6.1, 4.25), (8.0, 1.15), (9.7, 3.1), (11.4, 1.25), (12.8, 2.35), (14.2, 1.1), (15.3, 1.65), (16.6, .9)]
    for (a, p), (b, q) in zip(knots, knots[1:]):
        if x <= b:
            t = (x - a) / (b - a)
            return p + (q - p) * (t * t * (3 - 2 * t))
    return knots[-1][1]


def boardwalk():
    """The Giant Dipper and the arcades behind the beach. Seen from far off, so nothing is thinner than a pixel."""
    parts, lights = [], []
    # Beach and seawall
    sand = [(-9, -.12, -2.6), (-6, .1, -2.0), (0, .16, -1.9), (12, .16, -2.0), (22, .14, -2.1), (30, -.12, -2.4)]
    verts = [(x, y, z) for x, z_, y in sand for y, z in ((y, -.15), (y + .7, z_), (1.4, z_ + .16), (1.4, -.2))]
    faces = [(4 * i + j, 4 * i + 4 + j, 4 * i + 5 + j, 4 * i + 1 + j) for i in range(len(sand) - 1) for j in range(3)]
    parts.append(paint(smooth(solid('beach', verts, faces), 60), '#f3e2c0'))
    parts.append(box('deck', (31, 2.2, .5), place(8.4, .9, .3), '#ecdcbf', .03))
    # The coaster, near and far sides of its loop
    white, red = '#fdf4e6', '#dd8871'
    step = .55
    for y, lift, flip in ((.2, 0, False), (1.5, .55, True)):
        def rail(x):
            return track(16.6 - x if flip else x) + lift
        xs = np.arange(0, 16.61, step)
        for a, b in zip(xs, xs[1:]):
            za, zb = rail(a), rail(b)
            parts.append(rod('bent', (a, y, .4), (a, y, za), .04, white, 4))
            for z in np.arange(1.1, za - .25, .75):
                parts.append(rod('tie', (a, y, z), (b, y, min(z, zb)), .028, white, 4))
            if (round(a / step) % 2) == 0:
                parts.append(rod('brace', (a, y, .45), (b, y, max(.6, zb - .1)), .028, white, 4))
            fine = np.linspace(a, b, 4)
            for c, d in zip(fine, fine[1:]):
                parts.append(rod('track', (c, y - .05, rail(c)), (d, y - .05, rail(d)), .055, red, 5))
        if not flip:
            lights += [(x, y - .12, rail(x) + .1, .05) for x in np.arange(0, 16.6, .42)]
    # Arcades and stalls
    rng = random.Random(8)
    x = -6.6
    walls = ('#f2c9b4', '#f6e3bd', '#bcd6d3', '#f3d3c8', '#dfe0c0', '#c9cfe2')
    while x < 22:
        w, h = rng.uniform(1.0, 2.1), rng.uniform(.7, 1.35)
        front = -.35
        wall = rng.choice(walls)
        parts.append(box('stall', (w, 1.2, h), place(x + w / 2, front + .6, .5 + h / 2), wall, .02, cuts=3, least=.8))
        if rng.random() < .4:
            parts.append(lathe('dome', [(w * .3, 0), (w * .28, .12), (w * .18, .3), (.05, .42), (.02, .8), (0, .8)], rng.choice(('#dd8871', '#8fb7b5', '#f0cf8c')), 12))
            parts[-1].data.transform(place(x + w / 2, front + .5, .5 + h))
        else:
            parts.append(box('roof', (w + .14, 1.34, .1), place(x + w / 2, front + .6, .53 + h), '#fbf3e4', .015))
        stripes = max(3, round(w / .2))
        for i in range(stripes):  # a striped awning
            slot = w / stripes
            tone = '#fbf3e4' if i % 2 else rng.choice(('#dd8871', '#7fa9a8')) if i == 0 else tone_
            if i % 2 == 0:
                tone_ = tone
            parts.append(box('awning', (slot, .34, .05), place(x + slot * (i + .5), front - .12, .98) @ Matrix.Rotation(.5, 4, 'X'), tone, 0))
        lights += [(x + a, front - .3, .5 + h + .04, .045) for a in np.arange(.12, w, .34)]
        x += w + rng.uniform(.05, .4)
    # Palms
    for x in (-8.0, -5.2, 18.7, 21.4, 24.2):
        tall = rng.uniform(1.8, 2.5)
        top = Vector((x + rng.uniform(-.1, .25), -.7, tall))
        parts.append(rod('palm', (x, -.7, .2), top, .06, '#b59b80', 5, .04))
        for i in range(9):
            t = 2 * math.pi * i / 9
            out = Vector((math.cos(t), math.sin(t), 0)) * rng.uniform(.55, .75)
            side = Vector((-math.sin(t), math.cos(t), 0)) * .09
            verts = [top, top + out * .5 + side + Vector((0, 0, .16)), top + out * .5 - side + Vector((0, 0, .16)), top + out + Vector((0, 0, -.16))]
            parts.append(sway(paint(solid('frond', verts, [(0, 2, 1), (1, 2, 3), (0, 1, 2), (1, 3, 2)]), '#8fae88'), lambda p: .4 * (p - top).length))
    return parts, lights


WHEEL = 2.5


def wheel():
    parts, lights = [], []
    for y in (-.22, .22):
        for r in (WHEEL, WHEEL * .82):
            spots = [Vector((r * math.cos(t), y, r * math.sin(t))) for t in np.linspace(0, 2 * math.pi, 37)]
            parts += [rod('rim', a, b, .04, '#fdf4e6', 4) for a, b in zip(spots, spots[1:])]
        for i in range(12):
            t = 2 * math.pi * i / 12
            parts.append(rod('spoke', (0, y, 0), (WHEEL * math.cos(t), y, WHEEL * math.sin(t)), .032, '#f3e2cd', 4))
    parts.append(lathe('hub', [(0, -.3), (.24, -.3), (.24, .3), (0, .3)], '#dd8871', 14))
    parts[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
    for i in range(36):
        t = 2 * math.pi * i / 36
        lights.append((WHEEL * math.cos(t), -.3, WHEEL * math.sin(t), .055))
    for i in range(12):
        t = 2 * math.pi * i / 12
        lights += [(r * WHEEL * math.cos(t), -.3, r * WHEEL * math.sin(t), .04) for r in (.3, .55)]
    return join('wheel', parts), lights


def gondola():
    parts = [box('seat', (.44, .34, .22), place(0, 0, -.36), '#ffffff', .03, GLOSS), box('canopy', (.5, .4, .05), place(0, 0, -.02), '#ffffff', .01, GLOSS)]
    parts += [rod('strut', (x, 0, -.36), (x, 0, 0), .022, '#fdf4e6', 4) for x in (-.18, .18)]
    return join('gondola', parts)


def legs():
    """What the wheel turns on."""
    parts = []
    for y in (-.42, .42):
        for x in (-1.25, 1.25):
            parts.append(rod('leg', (x, y, .4), (0, y, 3.1), .06, '#8fb7b5', 5))
        parts.append(rod('cross', (-.62, y, 1.75), (.62, y, 1.75), .045, '#8fb7b5', 5))
    return parts


# Sloop -------------------------------------------------------------------------

def sheet(o, thickness, angle):
    """Gives a sheet two sides."""
    o.modifiers.new('sheet', 'SOLIDIFY').thickness = thickness
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='sheet')
    return smooth(o, angle)


def sail(name, luff, clew, head, belly, colour, rows=12, cols=7):
    """A triangle of cloth between three corners, filled by the wind along +Y."""
    bm = bmesh.new()
    luff, clew, head = map(Vector, (luff, clew, head))
    cloth = []
    for i in range(rows + 1):
        t = i / rows
        a, b = luff.lerp(head, t), clew.lerp(head, t)
        roach = .10 * math.sin(math.pi * t) * (clew - luff).normalized()
        cloth.append([bm.verts.new(a.lerp(b + roach, j / cols) + Vector((0, belly * math.sin(math.pi * (j / cols) ** .8) * (1 - t) ** .6, 0))) for j in range(cols + 1)])
    for i in range(rows):
        for j in range(cols):
            bm.faces.new((cloth[i][j], cloth[i][j + 1], cloth[i + 1][j + 1], cloth[i + 1][j]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    return paint(sheet(mesh_object(name, bm), .012, 50), colour)


def sloop():
    parts = []
    bm = bmesh.new()
    rows, stations = 7, 18
    hull = []
    for i in range(stations + 1):
        t = i / stations
        x = -1.15 + 2.5 * t
        beam = .42 * (math.sin(math.pi * min(1, .16 + .84 * t)) ** .62 if t < 1 else 0)
        sheer = .36 + .14 * t ** 2 + .03 * (1 - t) ** 2
        ring = []
        for j in range(rows + 1):
            a = math.pi * (j / rows - .5)
            y = beam * math.copysign(abs(math.sin(a)) ** .75, a)
            z = sheer - (sheer + .22 * (1 - t ** 3)) * math.cos(a) ** .8
            ring.append(bm.verts.new((x + .16 * t * (z / .5), y, z)))
        hull.append(ring)
    for a, b in zip(hull, hull[1:]):
        for j in range(rows):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
        bm.faces.new((a[rows], b[rows], b[0], a[0]))
    bm.faces.new(hull[0])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-3)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    parts.append(paint(smooth(mesh_object('hull', bm), 42), lambda co, normal: mix(np.tile(rgb('#6f9aa0'), (len(co), 1)), rgb('#fbf3e4'), (co[:, 2] - .2) / .03), GLOSS))
    parts.append(box('cabin', (.75, .4, .17), Matrix.Translation((.1, 0, .45)), '#e8cfa8', .05))
    parts += [box('port', (.1, .42, .05), Matrix.Translation((x, 0, .47)), '#5d7279', .01) for x in (-.1, .12, .34)]
    parts.append(rod('mast', (.22, 0, .3), (.22, 0, 3.75), .024, '#c9a883', 8))
    parts.append(rod('boom', (.22, 0, .74), (-1.12, .1, .7), .018, '#c9a883', 6))

    def stripes(co, normal):
        band = (np.abs(co[:, 2] - 1.75) < .13) | (np.abs(co[:, 2] - 1.35) < .07)
        return mix(np.tile(rgb('#fdf6e8'), (len(co), 1)), rgb('#e39a82'), band.astype(float))

    parts.append(sail('main', (.18, 0, .8), (-1.08, .1, .76), (.2, 0, 3.66), .17, stripes, 26))
    parts.append(sail('jib', (1.42, 0, .62), (.05, .16, .74), (.26, 0, 3.2), .15, '#fdf6e8'))
    flag = solid('pennant', [(.22, 0, 3.75), (.22, 0, 3.6), (-.2, .02, 3.68)], [(0, 1, 2), (2, 1, 0)])
    parts.append(sway(paint(flag, '#e39a82'), lambda p: max(0, .22 - p.x)))
    return join('sloop', parts)


# Gull --------------------------------------------------------------------------

def gull():
    """A gull on the glide, two units across. The shader beats its wings."""
    body = [(0, -.5), (.05, -.46), (.075, -.3), (.115, -.05), (.12, .1), (.09, .24), (.075, .3), (.08, .36), (.06, .43), (.022, .46), (.012, .54), (0, .55)]
    ball = lathe('body', body, '#fdf8ee', 14, angle=180)
    ball.data.transform(Matrix.Rotation(math.radians(90), 4, 'Y'))
    paint(ball, lambda co, normal: mix(np.tile(rgb('#fdf8ee'), (len(co), 1)), rgb('#e9a86a'), (co[:, 0] - .43) / .02))
    parts = [ball]
    # Distance from the body, leading edge, trailing edge, height
    span = ((0, .17, -.17, .05), (.25, .23, -.13, .12), (.48, .25, -.07, .16), (.7, .15, -.09, .14), (.82, .07, -.12, .12), (1, -.13, -.17, .07))
    for side in (-1, 1):
        for name, some, colour in (('wing', span[:5], '#c3cdd3'), ('tip', span[4:], '#5d7279')):
            bm = bmesh.new()
            rows = [[bm.verts.new((x, side * y, z + lift)) for x, lift in ((front, 0), ((front + back) / 2, .025), (back, -.01))] for y, front, back, z in some]
            for a, b in zip(rows, rows[1:]):
                for i in range(2):
                    bm.faces.new((a[i], a[i + 1], b[i + 1], b[i])[::side])
            parts.append(paint(sheet(mesh_object(name, bm), .02, 60), colour))
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(p) for p in ((-.38, -.05, .01), (-.38, .05, .01), (-.62, .12, .01), (-.65, 0, .01), (-.62, -.12, .01))][::-1])
    parts.append(paint(sheet(mesh_object('tail', bm), .015, 60), '#fdf8ee'))
    return join('gull', parts)


# Export ------------------------------------------------------------------------

def bake(objects, openings):
    """Ambient occlusion per vertex. The door and windows leave no smudges on the wall."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    bpy.ops.preferences.addon_enable(module='cycles')
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'METAL'
    scene.cycles.device = 'GPU'
    scene.cycles.samples = 256
    scene.world = bpy.data.worlds.new('world')
    scene.world.light_settings.distance = 2.2
    for o in objects:
        openings.hide_render = o is not openings
        o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
        o.data.color_attributes.active_color = o.data.color_attributes['ao']
        o.data.materials.clear()
        o.data.materials.append(bpy.data.materials.new('bake'))
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')


def cull(o, cameras):
    """Drops faces that no camera can see, above the water or mirrored in it."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    tree = BVHTree.FromBMesh(bm)

    def seen(face):
        if max(v.co.z for v in face.verts) < -.25:
            return False
        spots = [face.calc_center_median()] + [v.co.lerp(face.calc_center_median(), .1) for v in face.verts]
        for x, y, z in cameras:
            for camera in (Vector((x, y, z)), Vector((x, y, -z))):
                if face.normal.dot(camera - spots[0]) > -.02 * (camera - spots[0]).length:
                    if any(tree.ray_cast(p + (camera - p).normalized() * .004 + face.normal * .004, camera - p)[0] is None for p in spots):
                        return True
        return False

    keep = {f.index for f in bm.faces if seen(f)}
    bm.free()
    normals = [n.vector[:] for n in o.data.corner_normals]
    # Triangles in the same order as bmesh made them.
    bm = bmesh.new()
    bm.from_mesh(o.data)
    layer = bm.loops.layers.float_vector.new('normal')
    i = 0
    for f in bm.faces:
        for loop in f.loops:
            loop[layer] = normals[i]
            i += 1
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep], context='FACES')
    kept = [loop[layer][:] for f in bm.faces for loop in f.loops]
    bm.to_mesh(o.data)
    bm.free()
    o.data.normals_split_custom_set(kept)
    return o


def split(values):
    """One byte plane at a time. Gzip likes that far better."""
    return np.ascontiguousarray(values).view(np.uint8).reshape(len(values), -1).T.tobytes()


def planes(values):
    """The same, with each value as the difference from the one before."""
    return split(np.diff(values, axis=0, prepend=np.zeros((1, *values.shape[1:]), values.dtype)).astype(values.dtype))


def freshness(indices):
    """Each index as its distance from the newest vertex so far. New vertices are zeros, and the rest are small."""
    newest = np.maximum.accumulate(np.concatenate(([-1], indices[:-1]))) + 1
    return (newest - indices).astype('<u2')


def octahedral(n):
    """A direction as two numbers: its spot on an unfolded octahedron."""
    n = n / np.abs(n).sum(1, keepdims=True)
    folded = (1 - np.abs(n[:, [1, 0]])) * np.where(n[:, :2] < 0, -1, 1)
    return np.where(n[:, 2:] < 0, folded, n[:, :2])


def pack(o, scale, steps):
    """Vertices (int16: three of position, one of sway; then bytes: normal, ao, material, colour) and triangle indices."""
    mesh = o.data
    mesh.calc_loop_triangles()
    n = len(mesh.loops)
    vert = np.empty(n, np.int32)
    mesh.loops.foreach_get('vertex_index', vert)
    co = np.empty(len(mesh.vertices) * 3, np.float32)
    mesh.vertices.foreach_get('co', co)
    normal = np.empty(n * 3, np.float32)
    mesh.corner_normals.foreach_get('vector', normal)
    ao = np.ones(len(mesh.vertices), np.float32)
    if 'ao' in mesh.color_attributes:
        c = np.empty(len(mesh.vertices) * 4, np.float32)
        mesh.color_attributes['ao'].data.foreach_get('color', c)
        ao = c.reshape(-1, 4)[:, 0]
    if 'least' in mesh.attributes:
        least = np.empty(len(mesh.vertices), np.float32)
        mesh.attributes['least'].data.foreach_get('value', least)
        ao = np.maximum(ao, least)
    wind = np.zeros(len(mesh.vertices), np.float32)
    if 'sway' in mesh.attributes:
        mesh.attributes['sway'].data.foreach_get('value', wind)
    tint = np.empty(n * 4, np.float32)
    mesh.color_attributes['tint'].data.foreach_get('color', tint)
    tint = tint.reshape(-1, 4)
    # Blender is Z up and faces -Y. The page is Y up and faces +Z.
    p = co.reshape(-1, 3)[vert][:, [0, 2, 1]] * (1, 1, -1)
    q = normal.reshape(-1, 3)[:, [0, 2, 1]] * (1, 1, -1)
    row = np.zeros((n, 16), np.uint8)
    row[:, 0:6] = np.ascontiguousarray(np.round(p / scale * steps) * (32768 // (steps + 1)), '<i2').view(np.uint8).reshape(n, 6)
    row[:, 6:8] = np.ascontiguousarray(np.round(wind[vert] * 127) * 256, '<i2').view(np.uint8).reshape(n, 2)
    row[:, 8:10] = np.ascontiguousarray(np.round(octahedral(q) * 63) * 2, np.int8).view(np.uint8)
    row[:, 10] = np.round(np.clip(ao[vert], 0, 1) * 31).astype(np.uint8) * 8
    row[:, 11] = np.round(tint[:, 3] * 255).astype(np.uint8)
    row[:, 12:15] = np.round(np.clip(tint[:, :3], 0, 1) * 63).astype(np.uint8) * 4
    tri = np.empty(len(mesh.loop_triangles) * 3, np.int32)
    mesh.loop_triangles.foreach_get('loops', tri)
    row, corner = np.unique(row[tri], axis=0, return_inverse=True)
    tri = stroll(corner.reshape(-1, 3).tolist())
    _, first, corner = np.unique(tri.ravel(), return_index=True, return_inverse=True)
    rank = np.empty(len(first), int)
    rank[np.argsort(first)] = np.arange(len(first))
    return row[tri.ravel()[np.sort(first)]], rank[corner.reshape(-1)]


def stroll(tri):
    """Triangles in an order where each one shares corners with the last few. The indices then repeat, and pack small."""
    around = {}
    for i, corners in enumerate(tri):
        for v in corners:
            around.setdefault(v, set()).add(i)
    left, recent, out = dict.fromkeys(range(len(tri))), [], []
    while left:
        near = {i for v in recent for i in around[v]}
        i = max(near, key=lambda i: (sum(recent.index(v) + 9 for v in tri[i] if v in recent), -i)) if near else next(iter(left))
        del left[i]
        known = [v in recent for v in tri[i]]
        turn = known.index(False) + 1 if False in known else tri[i].index(min(tri[i], key=recent.index))
        corners = [tri[i][(turn + k) % 3] for k in range(3)]
        for v in corners:
            around[v].discard(i)
            if v in recent:
                recent.remove(v)
            recent.append(v)
        del recent[:-12]
        out.append(corners)
    return np.array(out)


SHORE = {'low': (-13, -7), 'size': (36, 12), 'cells': (180, 60), 'far': 2.5}


def shoreline(o):
    """How far each spot of water around the point is from the nearest stone, for the foam."""
    mesh = o.data
    mesh.calc_loop_triangles()
    co = np.array([v.co[:] for v in mesh.vertices])
    tri = co[np.array([t.vertices[:] for t in mesh.loop_triangles])]
    cut = []
    for t in tri[(tri[:, :, 2].min(1) < .02) & (tri[:, :, 2].max(1) > .02)]:
        spots = [a + (b - a) * ((.02 - a[2]) / (b[2] - a[2])) for a, b in zip(t, np.roll(t, -1, 0)) if (a[2] - .02) * (b[2] - .02) < 0]
        if len(spots) == 2:
            cut += [spots[0][:2], spots[1][:2], (spots[0][:2] + spots[1][:2]) / 2]
    cut = np.array(cut)
    (w, h), (nx, ny) = SHORE['size'], SHORE['cells']
    # Rows run away from the viewer in Blender, and towards the viewer on the page.
    x = SHORE['low'][0] + (np.arange(nx) + .5) / nx * w
    y = -SHORE['low'][1] - h + (np.arange(ny) + .5) / ny * h
    spots = np.stack(np.meshgrid(x, y[::-1]), -1).reshape(-1, 2)
    d = np.concatenate([np.sqrt(((part[:, None] - cut) ** 2).sum(2)).min(1) for part in np.array_split(spots, 24)])
    return np.round(np.clip(d / SHORE['far'], 0, 1) * 255).astype(np.uint8)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    glyphs, bulbs, rows = letters('JOSHUABUGARIN', ('JOSHUA BUGARIN', 'JOSHUA', 'BUGARIN'))
    tower, openings = lighthouse()
    openings = join('openings', openings)
    tower = join('lighthouse', tower)
    for o in (tower, openings):
        o.data.transform(Matrix.Translation((0, 0, LEDGE)))
    land = join('land', point())
    boat, bird = sloop(), gull()
    fair, fair_lights = boardwalk()
    ring, ring_lights = wheel()
    pier = legs()
    for o in pier:
        o.data.transform(place(-3.4, .2, 0))
    fair = join('boardwalk', fair + pier)
    seat = gondola()
    for i, o in enumerate((boat, bird, fair, ring, seat)):
        o.location.y = 60 * (i + 1)
    bake([land, tower, openings, boat, bird, fair, seat], openings)
    coast = join_baked([land, tower, openings])
    foam = shoreline(coast)
    cull(coast, [(-11, -40, 2.7), (-10, -40, 2.7), (-12, -44, 5), (-4, -38, 5)])
    cull(fair, [(20, -95, 3), (0, -95, 5), (10, -100, 4)])
    models = {**{c: (o, 2, 1023) for c, o in glyphs.items()}, 'coast': (coast, 28, 4095), 'boardwalk': (fair, 32, 2047), 'wheel': (ring, 4, 511), 'gondola': (seat, 2, 255), 'sloop': (boat, 4, 1023), 'gull': (bird, 2, 511)}
    vertices, indices, parts, base, first = [], [], {}, 0, 0
    for name, (o, scale, steps) in models.items():
        v, i = pack(o, scale, steps)
        parts[name] = {'first': first, 'count': len(i), 'scale': scale}
        vertices.append(v)
        indices.append(i + base)
        base += len(v)
        first += len(i)
    print('COAST', {k: p['count'] // 3 for k, p in parts.items()})
    assert base < 65536, base
    # Bulbs: x, y, z and size in thousandths, on the page's axes
    lights, spots = {}, []
    shown = {c: [(x, -.07, z, .032) for x, z in bulbs[c]] for c in glyphs}
    shown |= {'coast': [(0, 0, LEDGE + 4.86, .2)], 'boardwalk': fair_lights, 'wheel': ring_lights}
    for name, some in shown.items():
        lights[name] = {'first': len(spots), 'count': len(some)}
        spots += [(x, z, -y, size) for x, y, z, size in some]
    spots = np.round(np.array(spots) * 1000).astype('<i2')
    v = np.concatenate(vertices)
    v = planes(np.ascontiguousarray(v[:, :8]).view('<i2')) + planes(v[:, 8:])
    i = split(freshness(np.concatenate(indices)))
    with open(os.path.join(HERE, 'data/ridge.json')) as f:
        ridge = np.array(list(json.load(f).values()))  # degrees above the horizon, far to near
    skyline = np.round(np.clip(ridge, 0, None).T * RISE * 65535).astype('<u2')
    blob = gzip.compress(struct.pack('<IIII', base, first, len(spots), len(skyline)) + v + i + planes(spots) + planes(skyline) + planes(foam[:, None]), 9, mtime=0)
    with open(os.path.join(HERE, '../src/assets/coast.bin'), 'wb') as f:
        f.write(blob)
    layout = {row.replace(' ', '').lower(): [{'char': c, 'x': round(x, 3), 'half': round(w, 3)} for c, x, w in places] for row, places in rows.items()}
    rails = [round(track(x), 3) for x in np.arange(0, 16.61, .2)]
    with open(os.path.join(HERE, '../src/data/coast.json'), 'w') as f:
        json.dump({'parts': parts, 'lights': lights, 'rows': layout, 'shore': SHORE, 'rails': rails, 'wheel': WHEEL}, f, separators=(',', ':'))
        f.write('\n')
    os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'out/coast.blend'))
    print('COAST', base, 'vertices', first // 3, 'triangles', len(blob) // 1024, 'KB')


def join_baked(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    return bpy.context.object


if __name__ == '__main__':
    main()
