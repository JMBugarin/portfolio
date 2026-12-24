"""Modelling helpers for the coast: painted solids, and letters built like boardwalk signs."""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt, interpolate_bezier

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, '../node_modules/@fontsource/caprasimo/files/caprasimo-latin-400-normal.woff2')
MATTE, GLOSS, WINDOW, FACE, LENS = 0, 1, 2, 3, 4  # a window glows at night, a letter's face takes its colour from the shader, and the lighthouse lens glows green


def rgb(code):
    return np.array([int(code[i:i + 2], 16) / 255 for i in (1, 3, 5)])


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


def solid(name, verts, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    return link(name, mesh)


def paint(o, colour, material=MATTE):
    """One colour for the whole object, one per face from its middle, or one per vertex from its spot and normal."""
    mesh = o.data
    n = len(mesh.loops)
    out = np.empty((n, 4), np.float32)
    if callable(colour):
        vert = np.empty(n, np.int32)
        mesh.loops.foreach_get('vertex_index', vert)
        co, normal = (np.empty(len(mesh.vertices) * 3, np.float32) for _ in range(2))
        mesh.vertices.foreach_get('co', co)
        mesh.vertices.foreach_get('normal', normal)
        out[:, :3] = colour(co.reshape(-1, 3), normal.reshape(-1, 3))[vert]
    else:
        out[:, :3] = rgb(colour)
    out[:, 3] = material / 255
    layer = mesh.color_attributes.get('tint') or mesh.color_attributes.new('tint', 'FLOAT_COLOR', 'CORNER')
    layer.data.foreach_set('color', out.ravel())
    return o


def smooth(o, angle=40):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    return o


def sway(o, weight):
    """How far the wind moves each vertex, from 0 to 1."""
    layer = o.data.attributes.new('sway', 'FLOAT', 'POINT')
    layer.data.foreach_set('value', [max(0, min(1, weight(v.co))) for v in o.data.vertices])
    return o


def airy(o, least=.85):
    """Thin parts have no vertices along their length to hold a shadow, so they keep at least this much light."""
    layer = o.data.attributes.new('least', 'FLOAT', 'POINT')
    layer.data.foreach_set('value', [least] * len(o.data.vertices))
    return o


def join(name, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def lathe(name, profile, colour, steps=48, material=MATTE, angle=35):
    """Spins (radius, height) pairs around the vertical axis. Several colours go with several stretches of the profile."""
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
    return paint(smooth(mesh_object(name, bm), angle), colour, material)


def crisp(o):
    """Keeps big faces flat, so only the narrow bevels between them catch the light."""
    bpy.context.view_layer.objects.active = o
    o.modifiers.new('flat', 'WEIGHTED_NORMAL').weight = 100
    bpy.ops.object.modifier_apply(modifier='flat')
    return o


def box(name, size, matrix, colour, bevel=.02, material=MATTE, cuts=0, least=None):
    """With cuts, big faces get enough vertices to hold their shadows."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect='EDGES', profile=.5)
    if cuts:
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > max(size) / (cuts + 1)], cuts=cuts, use_grid_fill=True)
    bm.transform(matrix)
    o = paint(crisp(smooth(mesh_object(name, bm), 50)), colour, material)
    return airy(o, least or (.5 if cuts else .85))


def rod(name, a, b, radius, colour, steps=8, end=None, material=MATTE):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=steps, radius1=radius, radius2=radius if end is None else end, depth=(b - a).length)
    bm.transform(Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4())
    return airy(paint(smooth(mesh_object(name, bm), 50), colour, material))


# Letters ---------------------------------------------------------------------

EDGE = .035  # how far in from the outline the front stops curving
RIM = .066  # where the raised rim ends
WELL = .078  # where the sunken face starts
SINK = .06
DEEP = .26  # front to back
BULB = .155  # from one bulb to the next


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
    # The strokes of a letter may overlap in the font file. Keep the edges between solid and empty.
    co, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-5)
    co = np.array([v[:] for v in co])
    inside = winding(co[np.array(faces)].mean(1), a, b) != 0
    sides = {(f[i], f[(i + 1) % 3]) for f, ok in zip(faces, inside) if ok for i in range(3)}
    after = {i: j for i, j in sides if (j, i) not in sides}
    loops = []
    while after:
        start, point = after.popitem()
        loops.append([start])
        while point != start:
            loops[-1].append(point)
            point = after.pop(point)
    return [co[loop] for loop in loops]


def thin(loop, tolerance=2.2e-3):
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


def segments(loops):
    return np.concatenate(loops), np.concatenate([np.roll(loop, -1, 0) for loop in loops])


def sign(char, loops):
    """A glyph as a sign: a rounded, raised rim around a sunken face. Rings of points step in from the outline, and Delaunay joins them."""
    a, b = segments(loops)
    points, edges, border = [], [], {}
    steps = [EDGE * (1 - math.cos(t)) for t in np.linspace(0, math.pi / 2, 4)] + [RIM, WELL]
    for k, depth in enumerate(steps):
        for loop in loops:
            ring = []
            for i, p in enumerate(loop):
                before, after = p - loop[i - 1], loop[(i + 1) % len(loop)] - p
                n1, n2 = (np.array((-e[1], e[0])) / np.hypot(*e) for e in (before, after))
                bend = math.atan2(n1[0] * n2[1] - n1[1] * n2[0], n1 @ n2)
                middle = (n1 + n2) / np.hypot(*(n1 + n2))
                if k == 0:
                    border[len(points) + len(ring)] = -middle
                    ring.append(p)
                elif bend < -.3:  # an inner corner: walk around it
                    turns = max(2, round(-bend / .3))
                    start = math.atan2(n1[1], n1[0])
                    ring += [p + depth * np.array((math.cos(start + bend * s / turns), math.sin(start + bend * s / turns))) for s in range(turns + 1)]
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
    lean = np.clip(1 - distance / EDGE, 0, 1)
    out = (spot - co) / np.maximum(distance, 1e-9)[:, None]
    for i, source in enumerate(origin):
        for j in source:
            if j in border:
                out[i], lean[i], distance[i] = border[j], 1, 0
    front = np.sqrt(1 - lean ** 2) * EDGE - np.clip((distance - RIM) / (WELL - RIM), 0, 1) * SINK
    faces = np.array(faces)
    faces = faces[winding(co[faces].mean(1), a, b) != 0]
    # Blender faces -Y, so the front of the letter points that way.
    verts = np.column_stack((co[:, 0], -DEEP / 2 + EDGE - front, co[:, 1]))
    curved = np.column_stack((out[:, 0] * lean, -np.sqrt(1 - lean ** 2), out[:, 1] * lean))
    middle = distance[faces].mean(1)
    zone = np.where(distance[faces].max(1) <= RIM + 1e-3, 0, np.where(distance[faces].min(1) >= WELL - 1e-3, 2, 1))
    zone[(zone == 1) & (middle < RIM)] = 0
    normal = np.empty((*faces.shape, 3))
    normal[zone == 0] = curved[faces[zone == 0]]
    normal[zone == 2] = (0, -1, 0)
    wall = faces[zone == 1]
    normal[zone == 1] = np.dstack((-out[wall][..., 0], np.full(wall.shape, -.25), -out[wall][..., 1]))
    normal /= np.linalg.norm(normal, axis=2)[..., None]
    paints = np.array([[*rgb('#fbf1df'), GLOSS / 255], [*rgb('#cf7a62'), MATTE], [*rgb('#ffffff'), FACE / 255]])[zone]
    side_v, side_n, side_f, at = [], [], [], 0
    for loop in loops:
        for i, p in enumerate(loop):
            e = loop[(i + 1) % len(loop)] - loop[i - 1]
            n = (e[1], 0, -e[0]) / np.hypot(*e)
            side_v += [(p[0], -DEEP / 2 + EDGE, p[1]), (p[0], DEEP / 2, p[1])]
            side_n += [n, n]
            j = (i + 1) % len(loop)
            side_f += [(at + 2 * i, at + 2 * i + 1, at + 2 * j + 1), (at + 2 * i, at + 2 * j + 1, at + 2 * j)]
        at += 2 * len(loop)
    side_f, side_n = np.array(side_f), np.array(side_n)
    o = solid(char, np.concatenate((verts, side_v)), np.concatenate((faces, side_f + len(verts))))
    o.data.normals_split_custom_set(np.concatenate((normal.reshape(-1, 3), side_n[side_f].reshape(-1, 3))).tolist())
    side = np.tile([*rgb('#c96f57'), GLOSS / 255], (len(side_f) * 3, 1))
    layer = o.data.color_attributes.new('tint', 'FLOAT_COLOR', 'CORNER')
    layer.data.foreach_set('color', np.concatenate((np.repeat(paints, 3, 0), side)).astype(np.float32).ravel())
    return o


def skeleton(mask):
    """Zhang and Suen's thinning: peels a shape down to lines one pixel wide."""
    mask = mask.copy()
    while True:
        before = mask.sum()
        for first in (True, False):
            p = [np.roll(mask, shift, (0, 1)) for shift in ((1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1))]
            count = sum(q.astype(int) for q in p)
            turns = sum((~p[i] & p[(i + 1) % 8]).astype(int) for i in range(8))
            a = ~(p[0] & p[2] & p[4]) & ~(p[2] & p[4] & p[6]) if first else ~(p[0] & p[2] & p[6]) & ~(p[0] & p[4] & p[6])
            mask &= ~((count >= 2) & (count <= 6) & (turns == 1) & a)
        if mask.sum() == before:
            return mask


def bulbs(loops):
    """Evenly spaced spots along the middle of a letter's sunken face."""
    a, b = segments(loops)
    fine = 90
    low, high = a.min(0) - .05, a.max(0) + .05
    size = np.ceil((high - low) * fine).astype(int)
    grid = low + (np.stack(np.meshgrid(np.arange(size[0]), np.arange(size[1]), indexing='ij'), -1).reshape(-1, 2) + .5) / fine
    inside = winding(grid, a, b) != 0
    deep = np.zeros(len(grid))
    deep[inside] = nearest(grid[inside], a, b)[0]
    line = skeleton((deep > WELL + .034).reshape(size))  # room for a whole bulb
    cells = {tuple(c) for c in np.argwhere(line)}

    def beside(c):
        close = [(c[0] + i, c[1] + j) for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)) if (c[0] + i, c[1] + j) in cells]
        for i, j in ((1, 1), (1, -1), (-1, 1), (-1, -1)):  # a diagonal step only counts where there is no way around
            if (c[0] + i, c[1] + j) in cells and (c[0] + i, c[1]) not in cells and (c[0], c[1] + j) not in cells:
                close.append((c[0] + i, c[1] + j))
        return close

    nodes = {c for c in cells if len(beside(c)) != 2}
    paths, walked = [], set()
    for start in sorted(nodes):
        for step in beside(start):
            if (start, step) in walked:
                continue
            path = [start, step]
            while path[-1] not in nodes:
                path.append(next(c for c in beside(path[-1]) if c != path[-2]))
            walked |= {(path[0], path[1]), (path[-1], path[-2])}
            paths.append(path)
    left = cells - nodes - {c for path in paths for c in path}
    while left:  # a ring has no ends
        start = min(left)
        path = [start, beside(start)[0]]
        while path[-1] != start:
            path.append(next(c for c in beside(path[-1]) if c != path[-2]))
        left -= set(path)
        paths.append(path)
    spots = []
    for path in paths:
        line = low + (np.array(path) + .5) / fine
        along = np.concatenate(([0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))))
        ends = [len(beside(path[k])) for k in (0, -1)]
        if along[-1] < .1 and 1 in ends:  # a spur into a corner
            continue
        count = max(1, round(along[-1] / BULB))
        spots += [np.array([np.interp(s, along, line[:, k]) for k in (0, 1)]) for s in np.linspace(0, along[-1], count + 1)]
    kept = []
    for spot in spots:
        if all(np.hypot(*(spot - other)) > BULB * .62 for other in kept):
            kept.append(spot)
    return kept


def letters(text, rows=()):
    """Each letter's mesh, one unit tall and centred on its own middle, its bulbs, and where it stands in each row."""
    font = bpy.data.fonts.load(FONT)
    cap = max(p[:, 1].max() for p in outline('H', font))
    glyphs, lights, middles, wide = {}, {}, {}, {}
    for char in dict.fromkeys(text):
        loops = [thin(loop / cap) for loop in outline(char, font)]
        x = np.concatenate(loops)[:, 0]
        middles[char], wide[char] = (x.min() + x.max()) / 2, (x.max() - x.min()) / 2
        loops = [loop - (middles[char], 0) for loop in loops]
        glyphs[char], lights[char] = sign(char, loops), bulbs(loops)

    def pen(before):
        return (max(p[:, 0].max() for p in outline(before + 'I', font)) - max(p[:, 0].max() for p in outline('I', font))) / cap

    # The font sets its capitals tight. Loose letters need room to swing.
    track = .07
    return glyphs, lights, {row: [(c, pen(row[:i]) + i * track + middles[c], wide[c]) for i, c in enumerate(row) if c != ' '] for row in rows}
