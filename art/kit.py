"""Modelling helpers shared by the coast and the project cards: smooth solids, and letters as rounded buoys."""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt, interpolate_bezier

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, '../node_modules/@fontsource/sn-pro/files/sn-pro-latin-700-normal.woff2')
WHITE, DARK, GLASS, STONE = 0, 1, 2, 3


def link(name, data):
    o = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(o)
    return o


def mesh_object(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    return link(name, mesh)


def shade(o, angle=40, material=WHITE):
    """Smooth normals up to `angle`, and one material id for the whole object."""
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    o['material'] = material
    return o


def lathe(name, profile, steps=64, material=WHITE, angle=35):
    """Spins (radius, height) pairs around the vertical axis."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(t), r * math.sin(t), z)) for t in (2 * math.pi * i / steps for i in range(steps))])
    for a, b in zip(rings, rings[1:]):
        for i in range(steps):
            j = (i + 1) % steps
            face = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            bm.faces.new(list(dict.fromkeys(face)))
    return shade(mesh_object(name, bm), angle, material)


def crisp(o):
    """Keeps big faces flat, so only the narrow bevels between them catch the light."""
    o.modifiers.new('flat', 'WEIGHTED_NORMAL').weight = 100
    bpy.ops.object.modifier_apply(modifier='flat')
    return o


def box(name, size, matrix, bevel=.02, material=WHITE):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect='EDGES', profile=.5)
    bm.transform(matrix)
    return crisp(shade(mesh_object(name, bm), 50, material))


def rod(name, a, b, radius, steps=10, material=DARK):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=steps, radius1=radius, radius2=radius, depth=(b - a).length)
    bm.transform(Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4())
    return shade(mesh_object(name, bm), 50, material)


# Letters ---------------------------------------------------------------------

ROUND = .088  # how far in from the outline the front face stops curving
CURVE = 2.6  # 2 is a plain quarter circle. More eases into the flat face without a visible line.
BACK = .1


def outline(text, font):
    """The closed loops around some text, each with its solid side on the left."""
    curve = bpy.data.curves.new(text, 'FONT')
    curve.body, curve.font = text, font
    o = link(text, curve)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='CURVE')
    points, edges = [], []
    for spline in bpy.context.object.data.splines:
        knots = spline.bezier_points
        loop = [v.xy for p, q in zip(knots, [*knots[1:], knots[0]]) for v in interpolate_bezier(p.co, p.handle_right, q.handle_left, q.co, 5)[:-1]]
        n = len(points)
        edges += [(n + i, n + (i + 1) % len(loop)) for i in range(len(loop))]
        points += loop
    bpy.data.objects.remove(bpy.context.object)
    a, b = (np.array([points[e[k]][:] for e in edges]) for k in (0, 1))
    # The strokes of a letter overlap in the font file. Keep the edges between solid and empty.
    co, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-5)
    co = np.array([v[:] for v in co])
    solid = winding(co[np.array(faces)].mean(1), a, b) != 0
    sides = {(f[i], f[(i + 1) % 3]) for f, ok in zip(faces, solid) if ok for i in range(3)}
    after = {i: j for i, j in sides if (j, i) not in sides}
    loops = []
    while after:
        start, point = after.popitem()
        loops.append([start])
        while point != start:
            loops[-1].append(point)
            point = after.pop(point)
    return [co[loop] for loop in loops]


def thin(loop, tolerance=4e-4):
    """Drops points that sit on a straight run."""
    keep = []
    for i, p in enumerate(loop):
        a, b = loop[i - 1], loop[(i + 1) % len(loop)]
        d = b - a
        if abs(d[0] * (p - a)[1] - d[1] * (p - a)[0]) > tolerance * np.hypot(*d) * np.hypot(*(p - a)) ** .5:
            keep.append(p)
    return np.array(keep)


def nearest(points, a, b):
    """Distance from each point to the outline segments a-b, and the closest spot on them."""
    ab = b - a
    t = np.clip(np.einsum('ijk,jk->ij', points[:, None] - a, ab) / np.maximum(1e-12, (ab ** 2).sum(1)), 0, 1)
    spot = a + t[..., None] * ab
    d = np.hypot(*np.moveaxis(points[:, None] - spot, 2, 0))
    i = d.argmin(1)
    pick = np.arange(len(points))
    return d[pick, i], spot[pick, i]


def winding(points, a, b):
    y = points[:, 1, None]
    crosses = (a[:, 1] > y) != (b[:, 1] > y)
    with np.errstate(divide='ignore', invalid='ignore'):
        x = a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1])
    return np.where(crosses & (points[:, 0, None] < x), np.where(b[:, 1] > a[:, 1], 1, -1), 0).sum(1)


def puff(char, loops):
    """A glyph with fully rounded edges. Rings of points step in from the outline, and Delaunay joins them."""
    a = np.concatenate(loops)
    b = np.concatenate([np.roll(loop, -1, 0) for loop in loops])
    points, edges, normals = [], [], {}
    for k, turn in enumerate(np.linspace(0, math.pi / 2, 7)):
        depth = ROUND * (1 - math.cos(turn))
        for loop in loops:
            ring = []
            for i, p in enumerate(loop):
                before, after = p - loop[i - 1], loop[(i + 1) % len(loop)] - p
                n1, n2 = (np.array((-e[1], e[0])) / np.hypot(*e) for e in (before, after))
                bend = math.atan2(n1[0] * n2[1] - n1[1] * n2[0], n1 @ n2)
                middle = (n1 + n2) / np.hypot(*(n1 + n2))
                if k == 0:
                    normals[len(points) + len(ring)] = -middle
                    ring.append(p)
                elif bend < -.3:  # an inner corner: walk around it
                    steps = max(2, round(-bend / .22))
                    start = math.atan2(n1[1], n1[0])
                    ring += [p + depth * np.array((math.cos(start + bend * s / steps), math.sin(start + bend * s / steps))) for s in range(steps + 1)]
                else:
                    ring.append(p + middle * depth / max(.3, math.cos(bend / 2)))
            ring = np.array(ring)
            good = nearest(ring, a, b)[0] > depth - 1e-3 if k else np.ones(len(ring), bool)
            index = np.where(good, np.cumsum(good) - 1 + len(points), -1)
            edges += [(int(i), int(j)) for i, j in zip(index, np.roll(index, -1)) if i >= 0 and j >= 0 and i != j]
            points += list(ring[good])
    co, _, faces, origin, _, _ = delaunay_2d_cdt([Vector(p) for p in points], edges, [], 0, 1e-5)
    co = np.array([v[:] for v in co])
    distance, spot = nearest(co, a, b)
    lean = np.clip(1 - distance / ROUND, 0, 1)
    out = (spot - co) / np.maximum(distance, 1e-9)[:, None]
    for i, source in enumerate(origin):
        for j in source:
            if j in normals:
                out[i], lean[i] = normals[j], 1
    front = (1 - lean ** CURVE) ** (1 / CURVE)
    solid = winding(co[np.array(faces)].mean(1), a, b) != 0
    # Blender faces -Y, so the front of the letter points that way.
    verts = np.column_stack((co[:, 0], -ROUND * front, co[:, 1]))
    normal = np.column_stack((out[:, 0] * lean ** (CURVE - 1), -front ** (CURVE - 1), out[:, 1] * lean ** (CURVE - 1)))
    normal /= np.linalg.norm(normal, axis=1)[:, None]
    rim = len(verts)
    side_v, side_n, side_f, at = [], [], [], 0
    for loop in loops:
        for i, p in enumerate(loop):
            e = loop[(i + 1) % len(loop)] - loop[i - 1]
            n = (e[1], 0, -e[0]) / np.hypot(*e)
            side_v += [(p[0], 0, p[1]), (p[0], BACK, p[1])]
            side_n += [n, n]
            j = (i + 1) % len(loop)
            side_f += [(rim + at + 2 * i, rim + at + 2 * i + 1, rim + at + 2 * j + 1, rim + at + 2 * j)]
        at += 2 * len(loop)
    mesh = bpy.data.meshes.new(char)
    mesh.from_pydata([*map(tuple, verts), *side_v], [], [f for f, ok in zip(faces, solid) if ok] + side_f)
    mesh.normals_split_custom_set_from_vertices([*map(tuple, normal), *map(tuple, side_n)])
    return link(char, mesh)


def letters(text, rows=()):
    """Each letter's mesh, one unit tall and centred on its own middle, and where it stands in each row."""
    font = bpy.data.fonts.load(FONT)
    cap = max(p[:, 1].max() for p in outline('H', font))
    glyphs, middles = {}, {}
    for char in dict.fromkeys(text):
        loops = [thin(loop / cap) for loop in outline(char, font)]
        x = np.concatenate(loops)[:, 0]
        middles[char] = (x.min() + x.max()) / 2
        glyphs[char] = puff(char, [loop - (middles[char], 0) for loop in loops])

    def pen(before):
        return (max(p[:, 0].max() for p in outline(before + 'I', font)) - max(p[:, 0].max() for p in outline('I', font))) / cap

    return glyphs, {row: [(c, pen(row[:i]) + middles[c]) for i, c in enumerate(row) if c != ' '] for row in rows}
