"""Models the front page: the name as boardwalk signs, Walton Lighthouse on its jetty of concrete jacks, the Santa Cruz Beach Boardwalk, a sloop and a gull.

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

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from kit import GLOSS, HERE, LENS, MATTE, WINDOW, airy, box, join, lathe, letters, mesh_object, paint, rgb, rod, smooth, solid, sway

RISE = .023  # tangent on screen for each degree the mountains rise
LEDGE = 1.4  # height of the jetty's walk, and so of the lighthouse's foot
TEAL = '#6fbfae'  # the lighthouse's band, a shade paler than the real one, and the Boardwalk's supports


def fractal(x, y=0., z=0., octaves=4):
    return noise.fractal(Vector((x, y, z)), 1, 2, octaves)


def mix(a, b, t):
    return a + (b - a) * np.clip(t, 0, 1)[..., None]


def place(x, y, z, turn=0.):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z')


def bundle(name, rods, colour, steps=4, material=MATTE, least=.85):
    """Thin rods that share a colour, as one object. A rod is two ends and a radius."""
    bm = bmesh.new()
    for a, b, radius in rods:
        a, b = Vector(a), Vector(b)
        if (b - a).length > 1e-5:
            bmesh.ops.create_cone(bm, cap_ends=True, segments=steps, radius1=radius, radius2=radius, depth=(b - a).length, matrix=Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4())
    return airy(paint(smooth(mesh_object(name, bm), 50), colour, material), least)


def blocks(name, items, colour, material=MATTE, least=.85):
    """Boxes that share a colour, as one object. A box is a size and a matrix."""
    bm = bmesh.new()
    for size, matrix in items:
        bmesh.ops.create_cube(bm, size=1, matrix=matrix @ Matrix.Diagonal((*size, 1)))
    return airy(paint(smooth(mesh_object(name, bm), 50), colour, material), least)


def gable(name, x, width, y, depth, z, peak, colour, over=.08):
    """A pitched roof with its ridge along x."""
    a, b = x - over, x + width + over
    ys = (y - over, y + depth / 2, y + depth + over)
    verts = [(a, ys[0], z), (b, ys[0], z), (b, ys[1], z + peak), (a, ys[1], z + peak), (a, ys[2], z), (b, ys[2], z)]
    faces = [(0, 1, 2, 3), (3, 2, 5, 4), (0, 3, 4), (1, 5, 2), (0, 4, 5, 1)]
    return airy(paint(smooth(solid(name, verts, faces), 50), colour), .8)


# The jetty ----------------------------------------------------------------------

START, FINISH = Vector((-1.7, -.1615)), Vector((40, 3.8))  # the sea end and the beach end; the lighthouse stands on this line
SPAN = FINISH - START
RUN = SPAN.length
ALONG = SPAN / RUN
FRONT = Vector((ALONG.y, -ALONG.x))  # towards the viewer
FRONT_SLOPE, BACK_SLOPE = .78, .72
DOORWAY = (-1.35, .75)  # no jack's leg may reach in front of the door
FAR = 25  # only the widest screens show the jetty past here, so its stones are fewer and plainer
CONCRETE, CORE = rgb('#cdd2ce'), rgb('#56625f')
DAMP, WEED = rgb('#7a8c8a'), rgb('#6c9082')
STONES = [rgb(c) for c in ('#9aa6a3', '#a5afab', '#8f9b98', '#a3aca6', '#adb4ae', '#9da59d', '#aaa89d', '#a09f95')]
LEGS = [Vector(v).normalized() for v in ((1, 1, 1), (1, -1, -1), (-1, 1, -1), (-1, -1, 1))]
UP = LEGS[0].rotation_difference(Vector((0, 0, 1))).to_matrix()


def weather(tint, z, rough):
    """Wet concrete and stone in the spray, and weed at the water's edge."""
    tint = mix(tint, DAMP, np.clip((.7 + .25 * rough - z) / .5, 0, 1) * .75)
    return mix(tint, WEED, np.clip((.16 + .1 * rough - z) / .16, 0, 1) * .7)


def frame(x, y):
    """Where a spot lies against the jetty: how far along it, how far out towards the viewer, and how far from the middle line."""
    p = Vector((x, y)) - START
    s, q = p.dot(ALONG), p.dot(FRONT)
    return s, q, math.hypot(min(0, s) + max(0, s - RUN), q)


def walk(s):
    """Half the width of the concrete walk: broad round the lighthouse and the sea end, narrower along the rest."""
    return 1.45 + .9 * min(1, max(0, 1 - (s - 3.4) / 4.6)) ** 2


def mound(x, y):
    """Height of the rubble core, and how far the spot lies beyond the edge of the walk."""
    s, q, d = frame(x, y)
    slope = max(0, d - walk(s))
    k = FRONT_SLOPE if q > 0 or s < 0 else BACK_SLOPE
    return LEDGE - slope * k + .15 * min(1, slope / .5) * fractal(x * 1.1, y * 1.1, 7), slope


def limbs(rng, size, tumbled):
    """The four legs of a jack as a direction, a length, an end radius and a turn. It rests on three legs, or it has tumbled."""
    if tumbled:
        spin = Matrix.Rotation(rng.uniform(0, 6.28), 3, Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()) @ UP
    else:
        lean = rng.uniform(0, 6.28)
        spin = Matrix.Rotation(rng.uniform(0, 6.28), 3, 'Z') @ Matrix.Rotation(abs(rng.gauss(0, .38)), 3, Vector((math.cos(lean), math.sin(lean), 0))) @ UP
    legs = []
    for leg in LEGS:
        length = size * rng.uniform(.93, 1.07)
        legs.append((spin @ leg, length, .36 * length * rng.uniform(.94, 1.06), rng.uniform(0, 6.28)))
    return legs


def rim(legs):
    """Spots along the underside of each leg, from its middle to its tip: where it could touch what lies below."""
    spots = []
    for i, (d, length, end, _) in enumerate(legs):
        flat = math.sqrt(max(0, 1 - d.z * d.z))
        low = Vector((d.x * d.z, d.y * d.z, d.z * d.z - 1)) * (end / flat) if flat > .02 else Vector()
        for s in (.4, .7, 1):
            spots.append((i, s, d * (s * length) + low))
    return spots


class Rubble:
    """The jetty's core, its quarry stone and its jacks in one mesh, so that each jack can be dropped onto the pieces already there."""

    def __init__(self):
        self.bm = bmesh.new()
        self.base, self.seed, self.jack = [], [], []  # one colour, noise offset and jack flag per vertex
        self.tree = None
        self.hubs = []
        self.centres, self.radii = np.empty((0, 3)), np.empty(0)

    def keep(self, first, base, seed, jack):
        count = len(self.bm.verts) - first
        self.base += [base] * count
        self.seed += [seed] * count
        self.jack += [jack] * count

    def settle(self):
        self.tree = BVHTree.FromBMesh(self.bm)

    def under(self, x, y):
        hit = self.tree.ray_cast(Vector((x, y, 12)), Vector((0, 0, -1)), 30)[0]
        return hit.z if hit else -3

    def core(self):
        bm = self.bm
        xs = np.concatenate([np.arange(-8, 22, .25), np.arange(22, 44.01, .5)])
        ys = np.concatenate([np.arange(-7, -5, .5), np.arange(-5, 2.01, .25), np.arange(2.5, 5.01, .5)])
        first = len(bm.verts)
        for x in xs:
            for y in ys:
                z, slope = mound(x, y)
                bm.verts.new((x, y, z))
                rough = fractal(x * 1.9, y * 1.9, 3)
                lip = np.array([np.clip((slope - .3) / .3, 0, 1)])
                tint = mix(CONCRETE[None] * (1 + .04 * rough), CORE[None] * (1 + .1 * rough), lip)[0]
                self.base.append(tint)
                self.seed.append(3)
                self.jack.append(False)
        bm.verts.ensure_lookup_table()
        ny = len(ys)
        for i in range(len(xs) - 1):
            for j in range(ny - 1):
                bm.faces.new([bm.verts[first + k] for k in (i * ny + j, (i + 1) * ny + j, (i + 1) * ny + j + 1, i * ny + j + 1)])

    def stone(self, rng, size, at, up, base):
        """A quarry boulder: a ball flattened by a few breaks, then roughened, with its thin side along `up`."""
        bm = self.bm
        first = len(bm.verts)
        made = bmesh.ops.create_icosphere(bm, subdivisions=2 if max(size) > .4 and at.x < FAR else 1, radius=1)['verts']
        worn = rng.uniform(.9, 1)
        cuts = [(Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized(), rng.uniform(.45, .85)) for _ in range(rng.randint(7, 13) + (5 if max(size) > .45 else 0))]
        seed = rng.uniform(0, 99)
        spin = Vector((0, 0, 1)).rotation_difference(up).to_matrix() @ Matrix.Rotation(rng.uniform(0, 6.28), 3, 'Z')
        for v in made:
            p = v.co.copy()
            for _ in range(2):
                for normal, depth in cuts:
                    over = p.dot(normal) - depth
                    if over > 0:
                        p -= normal * over * worn
            p *= 1 + .08 * fractal(*(p * 1.6 + Vector((seed, 0, 0)))) + .03 * fractal(*(p * 6 + Vector((0, seed, 0))))
            v.co = at + spin @ Vector((p.x * size[0], p.y * size[1], p.z * size[2]))
        self.keep(first, base * rng.uniform(.93, 1.06), seed, False)

    def riprap(self, rng, wide, deep, finish, share=1.):
        """Quarry stone packed over the faces the viewer sees: a row along the crest, then the big stones, then smaller ones in the gaps."""
        # Smallest and largest stone, tries, and how far from the walk's edge the stones may lie
        for low, high, tries, band in ((.28, .4, 1800, (-.15, .3)), (.52, .64, 420, (.8, 2.3)), (.34, .5, 2600, (-.2, 2.5)), (.24, .32, 3600, (-.2, 2.5)), (.17, .23, 3600, (-.2, 2.5))):
            for _ in range(round(tries * share)):
                x, y = rng.uniform(*wide), rng.uniform(*deep)
                s, q, d = frame(x, y)
                out = Vector((x, y)) - START if s < 0 else FRONT
                reach = d - walk(s)
                if q < -.3 or not band[0] < reach < band[1] or s > finish or out.length < 1e-6 or (x > FAR and high < .33):
                    continue
                out = out.normalized()
                z = mound(x, y)[0]
                r = rng.uniform(low, high)
                size = (r * rng.uniform(1, 1.3), r * rng.uniform(.8, 1), r * rng.uniform(.5, .72)) if rng.random() > .14 else (r * 1.5, r, r * .42)
                lean = Vector((out.x * FRONT_SLOPE, out.y * FRONT_SLOPE, 1)).normalized() if reach > 0 else Vector((0, 0, 1))
                at = Vector((x, y, z)) + lean * size[2] * rng.uniform(.1, .4)
                limit = LEDGE + (-.12 if -1.6 < x < .9 else rng.uniform(.05, .3))
                if at.z + .8 * max(size) > limit or at.z + .8 * max(size) < .1:
                    continue
                if (np.linalg.norm(self.centres - np.array(at), axis=1) < .66 * (self.radii + r)).any():
                    continue
                self.centres, self.radii = np.vstack([self.centres, np.array(at)]), np.append(self.radii, r)
                self.stone(rng, size, at, (lean + Vector((rng.gauss(0, .45), rng.gauss(0, .45), rng.gauss(0, .45)))).normalized(), rng.choice(STONES))

    def jack_at(self, rng, at, legs, tone):
        """A concrete jack, the kind piled round a jetty: four stubby legs from one middle, each cut flat at its end."""
        bm, sides = self.bm, 7
        first = len(bm.verts)
        for d, length, end, phase in legs:
            side = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized()
            other = d.cross(side)
            rings = []
            for s, r in ((.04, .82 * end), (.9, end), (1, .9 * end)):
                rings.append([bm.verts.new(at + d * (s * length) + (side * math.cos(phase + 2 * math.pi * i / sides) + other * math.sin(phase + 2 * math.pi * i / sides)) * r) for i in range(sides)])
            tip = bm.verts.new(at + d * length)
            for a, b in zip(rings, rings[1:]):
                for i in range(sides):
                    bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]))
            for i in range(sides):
                bm.faces.new((rings[2][i], rings[2][(i + 1) % sides], tip))
        seed = rng.uniform(0, 99)
        for v in list(bm.verts)[first:]:
            v.co = at + (v.co - at) * (1 + .05 * fractal(*(v.co * 2.1 + Vector((seed, 0, 0)))))
        self.keep(first, CONCRETE * tone, seed, True)

    def lay(self, rng, x, y, size, tumbled=.3, sink=.08, tone=1., wedge=True, roam=.3, ceiling=9.):
        """Drops a jack at x, y until it rests on what is below. Of several tries, the one with the fewest legs hanging in the air that stays below `ceiling` wins, and any gap left under a leg gets a stone."""
        best = None
        for k in range(36):
            px, py = x + rng.gauss(0, roam) * min(1, k / 8), y + rng.gauss(0, roam) * min(1, k / 8)
            legs = limbs(rng, size, rng.random() < tumbled)
            spots = rim(legs)
            z = max(self.under(px + o.x, py + o.y) - o.z for _, _, o in spots) - sink
            hang = 0
            for i, (d, _, _, _) in enumerate(legs):
                if d.z < .25:
                    tip = [o for j, s, o in spots if j == i and s == 1][0]
                    hang = max(hang, z + tip.z - self.under(px + tip.x, py + tip.y))
            crowd = max([0] + [.9 * size - (Vector((px, py, z)) - h).length for h in self.hubs])
            top = z + max(d.z * length + end * math.sqrt(1 - d.z * d.z) for d, length, end, _ in legs)
            clear = any(DOORWAY[0] < px + o.x < DOORWAY[1] and py + o.y < -.3 for _, _, o in spots)
            score = hang + 3 * crowd + 3 * max(0, top - ceiling) + 5 * clear
            if best is None or score < best[0]:
                best = score, legs, spots, Vector((px, py, z))
            if score < .12:
                break
        _, legs, spots, at = best
        if wedge:
            for i, (d, _, _, _) in enumerate(legs):
                if d.z > .25:
                    continue
                tip = at + [o for j, s, o in spots if j == i and s == 1][0]
                below = self.under(tip.x, tip.y)
                if .09 < tip.z - below < .35:
                    height = tip.z - below + .12
                    top = height / 2 / .85
                    wide = max(.18, 1.2 * top)
                    lean = Vector((rng.gauss(0, .2), rng.gauss(0, .2), 1)).normalized()
                    self.stone(rng, (wide, wide * .9, top), Vector((tip.x, tip.y, below - .12 + height / 2)), lean, rng.choice(STONES))
        self.jack_at(rng, at, legs, tone * rng.uniform(.94, 1.04))
        self.hubs.append(at)
        self.settle()
        return at

    def finish(self):
        base, seed, jack = np.array(self.base), np.array(self.seed), np.array(self.jack)[:, None]

        def tint(co, normal):
            rough = np.array([fractal(*(p * 2.8 + Vector((s, 0, 0)))) for p, s in zip(co, seed)])[:, None]
            lit = np.where(jack, 1 + .12 * rough - .1 * np.clip(-normal[:, 2:3], 0, 1), 1 + .16 * rough + .08 * normal[:, 2:3])
            return weather(base * lit, co[:, 2], rough[:, 0])

        return paint(smooth(mesh_object('land', self.bm), 32), tint)


def jetty():
    rng = random.Random(11)
    pile = Rubble()
    pile.core()
    pile.riprap(rng, (-6.8, 17.5), (-5.4, 1.4), 19.5)
    pile.riprap(random.Random(12), (17.5, 40), (-2.6, 2.5), RUN, .65)  # a wide, low window shows these
    pile.settle()
    # A few jacks on the face the viewer sees, wedged among the stone
    for s, off, size in ((4.6, 1.15, .42), (8.2, 1.4, .44), (11.4, 1.1, .4), (15, 1.3, .42)):
        p = START + ALONG * s + FRONT * (walk(s) + off)
        pile.lay(rng, p.x, p.y, size, tumbled=.3, sink=.09, tone=.97)
    # A heap round the end of the ledge that runs down into the sea: how far round from the end, towards the viewer, how far out, and how far it may rise over the walk
    for angle, off, size, over in ((-30, .45, .42, .3), (8, .4, .44, .4), (42, .45, .42, .34), (-12, 1.05, .43, 0), (24, 1.0, .42, -.05), (56, 1.05, .4, -.1), (6, 1.6, .4, -.45)):
        a, d = math.radians(angle), walk(0) + off
        pile.lay(rng, START.x - d * math.cos(a), START.y - d * math.sin(a), size, tumbled=.6, roam=.25, ceiling=LEDGE + over)
    # And a few down the far side, whose tips just show over the crest as they do in the photographs
    for s, off, over in ((5.2, .6, .34), (7.4, .75, .22), (10.3, .55, .36), (12.6, .8, .2), (15.4, .6, .32), (18.3, .7, .26)):
        p = START + ALONG * s - FRONT * (walk(s) + off)
        pile.lay(rng, p.x, p.y, .48, tumbled=.5, sink=.05, wedge=False, ceiling=LEDGE + over)
    print('JETTY', len(pile.bm.verts), 'vertices')
    return pile.finish()


# Lighthouse --------------------------------------------------------------------

WHITE_TOWER, SLATE, BRONZE = '#fcf8ef', '#76868d', '#7a675d'
R0, TOP = .98, .70  # radius at the foot, and how much of it is left at the top
BASE, BODY = .17, 4.3
BAND = BASE + BODY  # the teal band runs from here to GALLERY
GALLERY = BAND + .27
DOOR = -112  # the door faces the viewer, a little to the left


def radius(z):
    t = max(0, min(1, (z - BASE) / BODY))
    return R0 * (1 - (1 - TOP) * t)


def lighthouse():
    """Walton Lighthouse: a white concrete cone, a pale teal band under the gallery, a small lantern with a green lens, and a bronze cap."""
    parts = [
        lathe('plinth', [(0, 0), (1.08, 0), (1.08, .09), (1.03, .15), (R0, BASE), (0, BASE)], '#6f7d84', 40),
        lathe('body', [(radius(z), z) for z in np.linspace(BASE, BAND, 6)], WHITE_TOWER, 40, angle=30),
        lathe('band', [(radius(BAND) * 1.03, BAND), (.735, BAND + .01), (.745, GALLERY - .03), (.8, GALLERY - .02), (.8, GALLERY + .03), (0, GALLERY + .03)], TEAL, 40, angle=50),
        lathe('lantern', [(0, GALLERY + .03), (.42, GALLERY + .03), (.42, GALLERY + .12), (.38, GALLERY + .15), (0, GALLERY + .15)], '#f3ede0', 32),
        lathe('lens', [(.34, GALLERY + .15), (.34, GALLERY + .66)], '#bfe3d6', 32, LENS),
        lathe('crown', [(0, GALLERY + .66), (.4, GALLERY + .66), (.4, GALLERY + .74), (0, GALLERY + .74)], '#f3ede0', 32),
    ]
    top = GALLERY + .74
    cap = [(0, top), (.5, top), (.56, top + .03), (.55, top + .07), (.45, top + .15), (.33, top + .27), (.2, top + .4), (.1, top + .5), (.07, top + .54), (.1, top + .58), (.1, top + .64), (.07, top + .69), (0, top + .7)]
    parts.append(lathe('cap', cap, BRONZE, 32, GLOSS))
    parts.append(rod('lightning', (0, 0, top + .66), (0, 0, top + 1.1), .008, '#6b5a50', 4))
    rails = [((.745 * math.cos(t), .745 * math.sin(t), GALLERY + .03), (.745 * math.cos(t), .745 * math.sin(t), GALLERY + .52), .011) for t in (2 * math.pi * i / 30 for i in range(30))]
    parts.append(bundle('balusters', rails, SLATE, 4))
    for z, r in ((GALLERY + .52, .02), (GALLERY + .28, .012), (GALLERY + .07, .014)):
        bpy.ops.mesh.primitive_torus_add(major_radius=.745, minor_radius=r, major_segments=48, minor_segments=5, location=(0, 0, z))
        parts.append(paint(smooth(bpy.context.object, 60), SLATE))
    mullions = [((.35 * math.cos(t), .35 * math.sin(t), GALLERY + .15), (.35 * math.cos(t), .35 * math.sin(t), GALLERY + .67), .013) for t in (2 * math.pi * i / 8 for i in range(8))]
    parts.append(bundle('mullions', mullions, '#5f6f76', 4))

    openings = []
    for angle, z in ((-62, 1.95), (-118, 2.95), (-80, 3.95)):
        lean = math.atan2(radius(z - .2) - radius(z + .2), .4)
        wall = Matrix.Rotation(math.radians(angle), 4, 'Z') @ Matrix.Translation((radius(z), 0, z)) @ Matrix.Rotation(-lean, 4, 'Y')
        openings.append(box('frame', (.1, .19, .46), wall, '#fdf9f0', .012))
        openings.append(box('pane', (.05, .1, .34), wall @ Matrix.Translation((.03, 0, 0)), '#5d6f78', 0, GLOSS))
        openings.append(box('shelf', (.14, .25, .035), wall @ Matrix.Translation((.02, 0, -.25)), '#f3ede0', .008))
    # A narrow arched door with a small hood, and a teal panel to its right
    z0 = BASE + .03
    lean = math.atan2(radius(z0) - radius(z0 + 1.2), 1.2)
    wall = Matrix.Rotation(math.radians(DOOR), 4, 'Z') @ Matrix.Translation((radius(z0 + .5), 0, z0)) @ Matrix.Rotation(-lean, 4, 'Y')
    openings.append(box('frame', (.14, .62, 1.06), wall @ Matrix.Translation((0, 0, .53)), '#fdf9f0', .014))
    openings.append(box('door', (.09, .46, .62), wall @ Matrix.Translation((.05, 0, .36)), '#a9c0c9', .01, GLOSS))
    arch = bmesh.new()
    bmesh.ops.create_cone(arch, cap_ends=True, segments=16, radius1=.23, radius2=.23, depth=.09, matrix=wall @ Matrix.Translation((.05, 0, .67)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
    openings.append(paint(smooth(mesh_object('arch', arch), 50), '#a9c0c9', GLOSS))
    openings.append(box('hood', (.34, .7, .04), wall @ Matrix.Translation((.17, 0, 1.12)) @ Matrix.Rotation(.3, 4, 'Y'), '#8a9aa1', .01))
    openings.append(box('panel', (.07, .24, .92), wall @ Matrix.Translation((.04, .55, .5)), TEAL, .012))
    openings.append(box('step', (.46, .9, .12), wall @ Matrix.Translation((.3, 0, .02)), '#e0d8c8', .015))
    return parts, openings


# The Boardwalk -------------------------------------------------------------------

MIDDLE = 19.8  # the Boardwalk is laid out from its west end, then centred
DECK = .6
DIPPER, LENGTH = 21.3, 9.6  # where the Giant Dipper starts, and how long it is
NEAR = .4  # the near rail's distance behind the seawall
CREAM, BUTTER, MAROON = '#f6ebd2', '#f1daa3', '#a95f58'
HUB = (37.2, 1.0, 2.15)  # the Ferris wheel's middle, on the Boardwalk's axes
WHEEL = 1.4


def track(x):
    """Height of the Giant Dipper's rails: the lift hill, the first drop and the lower hill after it."""
    knots = [(0, .7), (.9, .78), (2.2, 1.5), (3.6, 2.5), (4.6, 3.15), (5.2, 3.35), (5.8, 3.3), (7.1, 1.0), (8.0, 2.1), (8.9, 1.0), (9.6, .7)]
    for (a, p), (b, q) in zip(knots, knots[1:]):
        if x <= b:
            t = (x - a) / (b - a)
            return p + (q - p) * (t * t * (3 - 2 * t))
    return knots[-1][1]


def sand_and_wall(parts, low, high):
    profile = [(-2.7, -.2), (-1.9, .1), (-.42, .17), (3.4, .17)]
    verts = [(x, y, z - drop) for x, drop in ((low - 3, .4), (low, 0), (high, 0), (high + 3, .4)) for y, z in profile]
    parts.append(paint(smooth(solid('beach', verts, [(k, k + 4, k + 5, k + 1) for k in range(11) if k % 4 < 3]), 60), '#f3e3c3'))
    parts.append(box('wall', (high - low, .5, DECK - .12), place((low + high) / 2, -.17, (DECK + .12) / 2), '#7f9fa0', .02))
    parts.append(box('deck', (high - low, 3.8, .1), place((low + high) / 2, 1.5, DECK - .05), '#ece0c6', .02))
    posts = [((x, -.38, DECK), (x, -.38, DECK + .36), .022) for x in np.arange(low + .2, high, .55)]
    posts += [((low, -.38, z), (high, -.38, z), .018) for z in (DECK + .36, DECK + .2)]
    parts.append(bundle('fence', posts, TEAL))


def casino(parts, lights):
    """The Casino and Cocoanut Grove: a long arcade the colour of butter, a maroon roof, and the dome with its flagpole."""
    depth = 1.7
    for x, w, h, colour in ((0, 1.9, 1.0, '#f4e6c0'), (1.9, 2.2, 1.65, BUTTER), (4.1, 2.4, 1.2, '#f3dfa8'), (5.5, 1.0, 1.75, '#f3dfa8')):
        parts.append(box('casino', (w, depth, h), place(x + w / 2, depth / 2, DECK + h / 2), colour, .02, cuts=3, least=.8))
    for x, w, h in ((0, 1.9, 1.0), (4.1, 1.4, 1.2), (5.5, 1.0, 1.75)):
        parts.append(gable('roof', x, w, 0, depth, DECK + h, .42 if h > 1.5 else .3, MAROON))
    cx = 3.0
    dome = lathe('dome', [(.98, 0), (.98, .26), (1.0, .3), (.9, .36), (.84, .5), (.7, .82), (.5, 1.08), (.28, 1.28), (.12, 1.4), (.14, 1.42), (.14, 1.62), (0, 1.64)], '#9d5a55', 32, angle=40)
    dome.data.transform(Matrix.Translation((cx, depth / 2, DECK + 1.65)))
    parts.append(dome)
    parts.append(bundle('flagpole', [((cx, depth / 2, DECK + 3.28), (cx, depth / 2, DECK + 4.9), .022)], '#e9dfcb'))
    flag = solid('flag', [(cx, depth / 2, DECK + 4.9), (cx, depth / 2, DECK + 4.6), (cx + .34, depth / 2, DECK + 4.75)], [(0, 1, 2), (2, 1, 0)])
    parts.append(sway(paint(flag, '#e0867c'), lambda p: max(0, p.x - cx) * 2))
    arches = [((.2, .05, .38), place(x, -.015, DECK + .26)) for x in np.arange(.5, 6.4, .44) if not 2.4 < x < 3.7]
    parts.append(blocks('arches', arches, '#7c8c91', WINDOW))
    windows = [((.16, .05, .26), place(x, -.015, DECK + .78)) for x in np.arange(.5, 6.4, .44) if x < 1.8 or x > 4.2]
    parts.append(blocks('upper', windows, '#8aa0a5', WINDOW))
    tall = [((.3, .05, .7), place(x, -.015, DECK + .72)) for x in (2.3, 3.0, 3.7)]
    parts.append(blocks('dome windows', tall, '#7c8c91', WINDOW))
    lights += [(cx + .98 * math.cos(t), depth / 2 - .98 * math.sin(t) - .03, DECK + 1.95, .04) for t in np.linspace(.12, math.pi - .12, 9)]
    lights += [(x, -.08, DECK + 1.04, .04) for x in np.arange(.4, 1.8, .45)] + [(x, -.08, DECK + 1.24, .04) for x in np.arange(4.3, 6.4, .45)]


def aframe(parts, x):
    """The white A-frame ride beside the Casino."""
    rods = [((x + dx, .55, DECK), (x, .55, 2.35), .055) for dx in (-.62, .62)]
    rods += [((x + dx, 1.1, DECK), (x, 1.1, 2.35), .055) for dx in (-.62, .62)]
    rods += [((x, .55, 2.35), (x, 1.1, 2.35), .05), ((x - .36, .55, 1.0), (x + .36, .55, 1.0), .035), ((x - .36, 1.1, 1.0), (x + .36, 1.1, 1.0), .035)]
    parts.append(bundle('aframe', rods, WHITE_BW))
    parts.append(box('pod', (.34, .5, .2), place(x, .83, 1.45), '#dd8871', .03))


WHITE_BW = '#fdf6ea'


def double_shot(parts, lights, x):
    """The tall drop tower: teal posts, white bracing and a red-and-white cap."""
    top = 5.5
    posts = [((x + a, .7 + b, DECK), (x + a, .7 + b, top), .04) for a in (-.2, .2) for b in (-.2, .2)]
    ties, braces = [], []
    for k, z in enumerate(np.arange(DECK + .1, top, .42)):
        ties += [((x - .2, .5, z), (x + .2, .5, z), .022), ((x - .2, .9, z), (x + .2, .9, z), .022), ((x - .2, .5, z), (x - .2, .9, z), .02), ((x + .2, .5, z), (x + .2, .9, z), .02)]
        sign = 1 if k % 2 else -1
        braces += [((x - .2 * sign, .5, z), (x + .2 * sign, .5, z + .42), .02), ((x - .2 * sign, .9, z), (x + .2 * sign, .9, z + .42), .02)]
    parts.append(bundle('tower posts', posts, TEAL))
    parts.append(bundle('tower braces', ties + braces, WHITE_BW))
    parts.append(box('cap', (.6, .6, .3), place(x, .7, top + .05), '#e3857a', .03))
    parts.append(box('cap band', (.62, .62, .08), place(x, .7, top + .1), '#fdf6ea', .01))
    parts.append(bundle('antenna', [((x, .7, top + .2), (x, .7, top + .75), .014)], '#e9dfcb'))
    parts.append(box('carriage', (.62, .62, .16), place(x, .7, 3.4), '#e3857a', .03))
    lights += [(x + a, .38, z, .035) for a in (-.2, .2) for z in np.arange(1.0, top, .62)]


def looper(parts, lights, x0):
    """The teal looping coaster with its yellow track."""
    yellow, rods, track_rods = '#f2cf79', [], []

    def height(x):
        return 1.5 + 1.1 * math.sin((x - x0) * 1.5) ** 2 + .5 * math.sin((x - x0) * 3.1)

    xs = np.arange(x0, x0 + 3.61, .3)
    for a, b in zip(xs, xs[1:]):
        track_rods.append(((a, .9, height(a)), (b, .9, height(b)), .05))
        track_rods.append(((a, 1.15, height(a)), (b, 1.15, height(b)), .04))
    for x in xs[::2]:
        rods.append(((x, .9, DECK), (x, .9, height(x) - .04), .05))
        rods.append(((x, 1.15, DECK), (x, 1.15, height(x) - .04), .04))
        rods.append(((x, .9, DECK + .5), (x + .3, 1.15, height(x) - .1), .03))
    turn = [((x0 + 1.7 + .72 * math.sin(t), 1.02, 1.78 - .72 * math.cos(t)), (x0 + 1.7 + .72 * math.sin(t + .22), 1.02, 1.78 - .72 * math.cos(t + .22)), .05) for t in np.linspace(0, 2 * math.pi, 29)[:-1]]
    parts.append(bundle('looper supports', rods + [((x0 + 1.7, .9, DECK), (x0 + 1.7 - .4, 1.02, 1.1), .04), ((x0 + 1.7, 1.15, DECK), (x0 + 1.7 + .4, 1.02, 1.1), .04)], TEAL))
    parts.append(bundle('looper track', track_rods + turn, yellow, 5))
    parts.append(box('station', (1.4, 1.1, .8), place(x0 + .7, 2.3, DECK + .4), '#f3f0e6', .02))
    parts.append(blocks('station stripes', [((1.42, 1.12, .12), place(x0 + .7, 2.3, DECK + .22 + .3 * k)) for k in range(2)], TEAL))
    lights += [(a, .8, height(a) + .06, .035) for a in xs[::2]]


def dome_hall(parts, x, y):
    """The pale green geodesic dome."""
    dome = lathe('geodesic', [(1.0, 0), (1.0, .08), (.97, .3), (.84, .6), (.6, .84), (.3, .98), (0, 1.03)], '#cfe9dc', 12, WINDOW, angle=8)
    dome.data.transform(Matrix.Translation((x, y, DECK)))
    parts.append(dome)
    parts.append(box('dome base', (2.2, 2.2, .14), place(x, y, DECK + .07), '#f1ead8', .02))


def strip(parts, lights, x0):
    """The low arcade between the dome and the turret: a zigzag frieze, a pink kiosk, awnings."""
    rng = random.Random(5)
    walls = ('#f2c3b6', '#f6e2b5', '#bcdad4')
    x = x0
    while x < x0 + 3.0:
        w = rng.uniform(.9, 1.3)
        parts.append(box('shop', (w, 1.2, .78), place(x + w / 2, .75, DECK + .39), rng.choice(walls), .02, cuts=2, least=.8))
        x += w + .06
    zig = [((.22, 1.22, .22), place(x0 + .14 + .3 * k, .75, DECK + .86) @ Matrix.Rotation(math.radians(45), 4, 'Y')) for k in range(10)]
    parts.append(blocks('zig orange', zig[::2], '#f0a46a'))
    parts.append(blocks('zig blue', zig[1::2], '#6eaed0'))
    parts.append(box('kiosk', (.7, .6, .6), place(x0 + 2.2, -.05, DECK + .3), '#f2b8c0', .02))
    lights += [(a, .1, DECK + .95, .04) for a in np.arange(x0 + .2, x0 + 3, .34)]


def turret_house(parts, x):
    """The cream building with the conical turret."""
    parts.append(box('hall', (2.2, 1.3, 1.1), place(x + 1.1, .9, DECK + .55), '#f2e1bb', .02, cuts=3, least=.8))
    parts.append(gable('hall roof', x + .5, 1.7, .25, 1.3, DECK + 1.1, .4, '#b0675e'))
    roof = lathe('turret roof', [(.58, 1.12), (.57, 1.18), (.42, 1.34), (.24, 1.7), (.08, 2.0), (.02, 2.12), (0, 2.12)], '#8e6b5a', 14, angle=50)
    wall = lathe('turret wall', [(.46, 0), (.46, 1.12), (.58, 1.12), (0, 1.12)], '#f0dcb0', 14)
    for o in (roof, wall):
        o.data.transform(Matrix.Translation((x + .6, .55, DECK + .02)))
        parts.append(o)
    parts.append(blocks('turret windows', [((.14, .05, .3), place(x + .6 + .2 * k, .06, DECK + .7)) for k in (-1, 0, 1)] + [((.2, .05, .34), place(x + 1.5 + .45 * k, .22, DECK + .5)) for k in range(3)], '#7c8c91', WINDOW))


def giant_dipper(parts, lights):
    """The white wooden Giant Dipper, with its flag on the first peak."""
    white, red = WHITE_BW, '#cf7a6c'
    step = .5
    bents, ties, braces, rails = [], [], [], []
    for y, lift, flip in ((NEAR, 0, False), (NEAR + 1.3, .45, True)):
        def rail(x):
            return track(LENGTH - x if flip else x) + lift + DECK - .2

        xs = np.arange(0, LENGTH + .01, step)
        for a, b in zip(xs, xs[1:]):
            za, zb = rail(a), rail(b)
            bents.append(((DIPPER + a, y, DECK), (DIPPER + a, y, za), .045))
            for z in np.arange(DECK + .7, za - .2, .7):
                ties.append(((DIPPER + a, y, z), (DIPPER + b, y, min(z, zb)), .028))
            if round(a / step) % 2 == 0:
                braces.append(((DIPPER + a, y, DECK + .05), (DIPPER + b, y, max(DECK + .3, zb - .1)), .026))
            fine = np.linspace(a, b, 3)
            for c, d in zip(fine, fine[1:]):
                rails.append(((DIPPER + c, y - .04, rail(c)), (DIPPER + d, y - .04, rail(d)), .06))
    rails += [((DIPPER + a, NEAR - .04, track(a) + DECK - .2), (DIPPER + a, NEAR + 1.3, track(LENGTH - a) + .45 + DECK - .2), .02) for a in np.arange(0, LENGTH, 1.2)]
    parts.append(bundle('trestle', bents + ties + braces, white))
    parts.append(bundle('dipper track', rails, red, 5))
    peak = DIPPER + 5.4
    parts.append(bundle('flagpole', [((peak, NEAR, DECK + 3.15), (peak, NEAR, DECK + 3.9), .02)], '#e9dfcb'))
    flag = solid('dipper flag', [(peak, NEAR, DECK + 3.9), (peak, NEAR, DECK + 3.62), (peak + .4, NEAR, DECK + 3.76)], [(0, 1, 2), (2, 1, 0)])
    parts.append(sway(paint(flag, '#e0867c'), lambda p: max(0, p.x - peak) * 2))
    lights += [(DIPPER + x, NEAR - .13, track(x) + DECK - .1, .045) for x in np.arange(0, LENGTH, .45)]


def carousel_canopy(parts, x):
    """The striped canopy of the swing ride."""
    cone = lathe('canopy', [(.55, 0), (.5, .05), (.3, .22), (.1, .38), (.02, .55), (0, .55)], lambda co, normal: mix(np.tile(rgb('#7bb3c8'), (len(co), 1)), rgb('#fdf6ea')[None], np.floor(np.arctan2(co[:, 1], co[:, 0]) / math.pi * 6) % 2), 12, angle=20)
    cone.data.transform(Matrix.Translation((x, 1.0, DECK + 1.0)))
    parts.append(cone)
    parts.append(bundle('canopy post', [((x, 1.0, DECK), (x, 1.0, DECK + 1.0), .05)], '#fdf6ea'))
    parts.append(box('canopy base', (1.0, 1.0, .35), place(x, 1.0, DECK + .18), '#f6ebd2', .02))


def logger(parts, x0):
    """Logger's Revenge: a green steel truss carrying the flume."""
    green, rods, beams = '#7fbf9a', [], []
    for k, x in enumerate(np.arange(x0, x0 + 3.41, .5)):
        for y in (.7, 1.5):
            rods.append(((x, y, DECK), (x, y, 1.9), .045))
        rods.append(((x, .7, 1.9), (x, 1.5, 1.9), .04))
        if k:
            rods.append(((x - .5, .7, 1.0 if k % 2 else 1.9), (x, .7, 1.9 if k % 2 else 1.0), .03))
    rods += [((x0 + 3.4, 1.1, 1.9), (x0 + 3.4, 1.1, 2.55), .06), ((x0 + 3.4, 1.1, 2.55), (x0 + 3.8, 1.1, 2.55), .06)]
    parts.append(bundle('truss', rods, green))
    parts.append(box('flume', (3.5, .6, .28), place(x0 + 1.7, 1.1, 1.98), '#4f9d90', .03))
    parts.append(box('lift', (.3, .5, 1.0), place(x0 - .35, 1.1, 1.0), '#f1cf8a', .03))
    parts.append(bundle('slope', [((x0 - .2, 1.1, 1.9), (x0 + .2, 1.1, DECK), .05)], green))


def rise(x, y):
    """How high the wooded ground behind the Boardwalk stands. At both ends it runs down into the water."""
    end = min(1, (x + 2) / 6, (42 - x) / 6)
    return -.1 + (.55 + (y - 3) * .42 + .35 * fractal(x * .22, y * .22, 5) * min(1, (y - 3) / 2)) * end * end * (3 - 2 * end)


def hill(low, high):
    """The rise of trees behind the rides."""
    xs, ys = np.arange(low, high + .01, .6), np.arange(3, 10.01, .6)
    verts, tints = [], []
    for x in xs:
        for y in ys:
            verts.append((x, y, rise(x, y)))
            rough = fractal(x * .5, y * .5, 9)
            tints.append(mix(rgb('#6f8e7d')[None], rgb('#92ae90')[None], np.array([rough * 1.2 + .4]))[0])
    ny = len(ys)
    faces = [(i * ny + j, (i + 1) * ny + j, (i + 1) * ny + j + 1, i * ny + j + 1) for i in range(len(xs) - 1) for j in range(ny - 1)]
    tints = np.array(tints)
    return smooth(paint(solid('hill', verts, faces), lambda co, normal: tints), 60)


def crown(rng, at, size):
    """A eucalyptus: a round crown in soft sage, made of clumps of leaves."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
    seed = rng.uniform(0, 99)
    for v in bm.verts:
        clump = abs(noise.noise(v.co * 2.6 + Vector((0, seed, 0))))
        p = v.co * (.9 + .17 * fractal(*(v.co * 1.8 + Vector((seed, 0, 0)))) + .42 * clump)
        v.co = Vector(at) + Vector((p.x * size * 1.25, p.y * size, p.z * size * (.85 if p.z > 0 else .55)))
    tone = rng.random()

    def tint(co, normal):
        rough = np.array([fractal(*(p * 3.2), seed) for p in co])
        low = mix(np.tile(rgb('#6c8f7d'), (len(co), 1)), rgb('#96b494')[None], normal[:, 2] * .9 + .1 + tone * .25 + rough * .4)
        return mix(low, rgb('#b6cda0')[None], normal[:, 2] * 1.4 - 1.1 + rough * .3)

    return sway(paint(smooth(mesh_object('crown', bm), 70), tint), lambda p: max(0, p.z - at[2] + size * .5) * .12)


def palm(rng, x, y, tall):
    top = Vector((x + rng.uniform(-.1, .25), y, tall))
    parts = [rod('palm', (x, y, DECK), top, .055, '#b59b80', 5, .035)]
    for i in range(9):
        t = 2 * math.pi * i / 9
        out = Vector((math.cos(t), math.sin(t), 0)) * rng.uniform(.5, .7)
        side = Vector((-math.sin(t), math.cos(t), 0)) * .09
        verts = [top, top + out * .5 + side + Vector((0, 0, .16)), top + out * .5 - side + Vector((0, 0, .16)), top + out + Vector((0, 0, -.16))]
        parts.append(sway(paint(solid('frond', verts, [(0, 2, 1), (1, 2, 3), (0, 1, 2), (1, 3, 2)]), '#8fae88'), lambda p: .4 * (p - top).length))
    return parts


def boardwalk():
    """The Santa Cruz Beach Boardwalk from the water, west to east. Seen from far off, so nothing is thinner than a pixel."""
    parts, lights = [], []
    rng = random.Random(8)
    sand_and_wall(parts, -1.6, 41.4)
    parts.append(hill(-2, 42))
    for x in np.arange(0, 41, 2.0):
        for _ in range(2):
            size = rng.uniform(.9, 1.5)
            at = (min(x + rng.uniform(-.9, .9), 41.4 - size * 1.25), rng.uniform(3.6, 7.5))
            parts.append(crown(rng, (*at, rise(*at) + size * .45), size))
    casino(parts, lights)
    aframe(parts, 7.55)
    double_shot(parts, lights, 8.9)
    looper(parts, lights, 9.5)
    dome_hall(parts, 14.4, .9)
    strip(parts, lights, 15.7)
    turret_house(parts, 18.8)
    giant_dipper(parts, lights)
    carousel_canopy(parts, 31.5)
    logger(parts, 32.4)
    for x, tall in ((6.9, 2.3), (13.0, 2.0), (15.4, 2.5), (18.6, 2.2), (22.5, 2.4), (31.0, 2.0), (36.1, 2.3), (39.0, 2.1)):
        parts += palm(rng, x, -.15, DECK + tall)
    for x in (12.6, 26.0):  # lifeguard towers on the sand
        parts.append(box('guard', (.5, .5, .5), place(x, -1.3, .95), '#f6f3ea', .02))
        parts.append(blocks('guard stripe', [((.52, .52, .14), place(x, -1.3, .95))], TEAL))
        parts.append(bundle('guard legs', [((x + a, -1.3 + b, .2), (x + a, -1.3 + b, .7), .025) for a in (-.22, .22) for b in (-.22, .22)], '#dad2c0'))
    for o in parts:
        o.data.transform(Matrix.Translation((-MIDDLE, 0, 0)))
    lights = [(x - MIDDLE, y, z, size) for x, y, z, size in lights]
    heights = [round(track(x) + DECK - .2, 3) for x in np.arange(0, LENGTH + .01, .2)]
    return parts, lights, heights


def wheel():
    """The Ferris wheel, in its own model so that it can turn."""
    rims, spokes, lights = [], [], []
    for y in (-.16, .16):
        for r in (WHEEL, WHEEL * .8):
            spots = [Vector((r * math.cos(t), y, r * math.sin(t))) for t in np.linspace(0, 2 * math.pi, 33)]
            rims += [(a, b, .03) for a, b in zip(spots, spots[1:])]
        spokes += [((0, y, 0), (WHEEL * math.cos(t), y, WHEEL * math.sin(t)), .022) for t in (2 * math.pi * i / 12 for i in range(12))]
    spokes += [((WHEEL * math.cos(t), -.16, WHEEL * math.sin(t)), (WHEEL * math.cos(t), .16, WHEEL * math.sin(t)), .02) for t in (2 * math.pi * i / 12 for i in range(12))]
    hub = lathe('hub', [(0, -.2), (.16, -.2), (.16, .2), (0, .2)], '#dd8871', 14)
    hub.data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
    parts = [bundle('rim', rims, '#fdf4e6'), bundle('spoke', spokes, '#f3e2cd'), hub]
    lights += [(WHEEL * math.cos(t), -.24, WHEEL * math.sin(t), .045) for t in (2 * math.pi * i / 30 for i in range(30))]
    for i in range(12):
        t = 2 * math.pi * i / 12
        lights += [(r * WHEEL * math.cos(t), -.24, r * WHEEL * math.sin(t), .035) for r in (.3, .55)]
    return join('wheel', parts), lights


def gondola():
    parts = [box('seat', (.27, .22, .14), place(0, 0, -.22), '#ffffff', .02, GLOSS), box('canopy', (.31, .25, .03), place(0, 0, -.01), '#ffffff', .01, GLOSS)]
    parts += [rod('strut', (x, 0, -.22), (x, 0, 0), .014, '#fdf4e6', 4) for x in (-.11, .11)]
    return join('gondola', parts)


def legs():
    """What the wheel turns on."""
    x, y, z = HUB
    rods = []
    for dy in (-.4, .4):
        rods += [((x + a, y + dy, DECK), (x, y + dy, z), .055) for a in (-1.2, 1.2)]
        rods.append(((x - .6, y + dy, 1.35), (x + .6, y + dy, 1.35), .04))
    rods.append(((x, y - .4, z), (x, y + .4, z), .05))
    o = bundle('legs', rods, '#8fc3b8', 5)
    o.data.transform(Matrix.Translation((-MIDDLE, 0, 0)))
    return o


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
        row = co[:, 2] - (co[:, 0] - .18) * .04 / 1.26  # the same all along a row of the cloth
        band = (np.abs(row - 1.75) < .13) | (np.abs(row - 1.35) < .07)
        return mix(np.tile(rgb('#fdf6e8'), (len(co), 1)), rgb('#e39a82'), band.astype(float))

    parts.append(sail('main', (.18, 0, .8), (-1.08, .1, .76), (.2, 0, 3.66), .17, stripes, 64))
    parts.append(sail('jib', (1.42, 0, .62), (.2, .16, .74), (.26, 0, 3.2), .15, '#fdf6e8'))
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


SHORE = {'low': (-10, -4), 'size': (54, 10.5), 'cells': (270, 52), 'far': 2.5}


def shoreline(o):
    """How far each spot of water around the jetty is from the nearest stone, for the foam."""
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
    d = np.concatenate([np.sqrt(((part[:, None] - cut) ** 2).sum(2)).min(1) for part in np.array_split(spots, 48)])
    return np.round(np.clip(d / SHORE['far'], 0, 1) * 255).astype(np.uint8)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    glyphs, bulbs, rows = letters('JOSHUABUGARIN', ('JOSHUA BUGARIN', 'JOSHUA', 'BUGARIN'))
    tower, openings = lighthouse()
    openings = join('openings', openings)
    tower = join('lighthouse', tower)
    for o in (tower, openings):
        o.data.transform(Matrix.Translation((0, 0, LEDGE - .03)))
    land = jetty()
    boat, bird = sloop(), gull()
    fair_parts, fair_lights, heights = boardwalk()
    fair = join('boardwalk', fair_parts + [legs()])
    ring, ring_lights = wheel()
    seat = gondola()
    for i, o in enumerate((boat, bird, fair, ring, seat)):
        o.location.y = 60 * (i + 1)
    bake([land, tower, openings, boat, bird, fair, seat], openings)
    coast = join_baked([land, tower, openings])
    foam = shoreline(coast)
    cull(coast, [(-9.2, -40, 2.5), (-9.2, -40, 2.9), (-12, -40, 3.1), (-9.2, -44, 4.5), (-4.4, -38, 4.4), (-4.4, -42, 6), (0, -38, 4.4), (-6, -40, 2.7)])
    cull(fair, [(10, -65, 1.4), (10.6, -65, 1.6), (10, -67, 2.4), (11.8, -75, 2.8), (11.6, -75, 3), (11.8, -78, 4)])
    models = {**{c: (o, 2, 1023) for c, o in glyphs.items()}, 'coast': (coast, 48, 4095), 'boardwalk': (fair, 32, 2047), 'wheel': (ring, 4, 511), 'gondola': (seat, 2, 255), 'sloop': (boat, 4, 1023), 'gull': (bird, 2, 511)}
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
    lamp = LEDGE - .03 + GALLERY + .4
    lights, spots = {}, []
    shown = {c: [(x, -.07, z, .032) for x, z in bulbs[c]] for c in glyphs}
    shown |= {'coast': [(0, 0, lamp, .16)], 'boardwalk': fair_lights, 'wheel': ring_lights}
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
    hub = [round(HUB[0] - MIDDLE, 3), HUB[2], -HUB[1]]
    train = {'x': round(DIPPER - MIDDLE, 3), 'z': -NEAR, 'step': .2, 'length': LENGTH, 'heights': heights}
    with open(os.path.join(HERE, '../src/data/coast.json'), 'w') as f:
        json.dump({'parts': parts, 'lights': lights, 'rows': layout, 'shore': SHORE, 'train': train, 'wheel': {'radius': WHEEL, 'hub': hub}, 'lamp': round(lamp, 3)}, f, separators=(',', ':'))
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
