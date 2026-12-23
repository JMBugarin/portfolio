"""Models the front page: the name as buoys, Walton Lighthouse on its jetty, a sloop, and a gull.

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
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from kit import DARK, GLASS, HERE, STONE, WHITE, box, crisp, lathe, letters, mesh_object, rod, shade

RISE = .023  # tangent on screen for each degree the mountains rise


# Lighthouse --------------------------------------------------------------------

def lighthouse():
    parts = []
    # Tower: a wide foot, a long taper, and a flare under the gallery.
    tower = [(0, 0), (1.32, 0), (1.32, .22), (1.27, .27), (1.12, .3), (1.08, .34)]
    tower += [(1.06 - .40 * (t ** .8), .34 + 3.3 * t) for t in (i / 24 for i in range(25))]
    tower += [(.665, 3.68), (.69, 3.74), (.76, 3.82), (.86, 3.89), (.95, 3.93), (.98, 3.95), (.98, 4.03), (.96, 4.05), (0, 4.05)]
    parts.append(lathe('tower', tower, 80))

    def radius(z):
        t = (z - .34) / 3.3
        return 1.06 - .40 * t ** .8

    # Door and windows, climbing around the side that faces the water.
    openings = []
    for angle, z, w, h in ((-98, .8, .36, .74), (-66, 1.75, .17, .3), (-122, 2.3, .17, .3), (-84, 2.98, .15, .26), (-20, 1.3, .17, .3)):
        lean = math.atan2(radius(z - .2) - radius(z + .2), .4)
        wall = Matrix.Rotation(math.radians(angle), 4, 'Z') @ Matrix.Translation((radius(z), 0, z)) @ Matrix.Rotation(-lean, 4, 'Y')
        openings.append(box('frame', (.09, w + .1, h + .1), wall, .012))
        openings.append(box('pane', (.05, w, h), wall @ Matrix.Translation((.029, 0, 0)), .006, DARK))
    # Gallery rail
    posts = 20
    for i in range(posts):
        t = 2 * math.pi * i / posts
        x, y = .92 * math.cos(t), .92 * math.sin(t)
        parts.append(rod('post', (x, y, 4.04), (x, y, 4.42), .012, 6))
    for z in (4.23, 4.42):
        bpy.ops.mesh.primitive_torus_add(major_radius=.92, minor_radius=.014 if z < 4.3 else .02, major_segments=72, minor_segments=6, location=(0, 0, z))
        parts.append(shade(bpy.context.object, 60, DARK))
    # Lantern room
    parts.append(lathe('sill', [(0, 4.05), (.52, 4.05), (.52, 4.32), (.5, 4.34), (0, 4.34)], 48))
    parts.append(lathe('glass', [(.46, 4.34), (.46, 5.0)], 48, GLASS))
    for i in range(10):
        t = 2 * math.pi * i / 10
        x, y = .475 * math.cos(t), .475 * math.sin(t)
        parts.append(rod('mullion', (x, y, 4.33), (x, y, 5.01), .016, 6))
    roof = [(0, 4.99), (.6, 4.99), (.63, 5.02), (.6, 5.06)]
    roof += [(.6 * math.cos(t) ** .9, 5.06 + .52 * math.sin(t) ** 1.15) for t in (math.pi / 2 * i / 14 for i in range(1, 14))]
    roof += [(.07, 5.6), (.07, 5.66), (.12, 5.72), (.13, 5.78), (.1, 5.85), (.03, 5.89), (.02, 5.95), (.012, 6.35), (0, 6.36)]
    parts.append(lathe('roof', roof, 64, DARK))
    return join('lighthouse', parts), join('openings', openings)


def rock(rng, size):
    """A quarried stone: the hull of a few scattered points, with its edges worn down."""
    bm = bmesh.new()
    count = 16
    for i in range(count):
        z = 1 - 2 * (i + .5) / count
        around = i * 2.39996 + rng.uniform(-.5, .5)
        p = Vector((math.sqrt(1 - z * z) * math.cos(around), math.sqrt(1 - z * z) * math.sin(around), z))
        block = sum(abs(c) ** 5 for c in p) ** -.2  # pushes the ball towards a cube
        bm.verts.new(p * block * rng.uniform(.84, 1) * Vector(size))
    bmesh.ops.convex_hull(bm, input=bm.verts[:])
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(18), verts=bm.verts[:], edges=bm.edges[:])
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.045, segments=2, affect='EDGES', profile=.5, clamp_overlap=True)
    return bm


def jetty():
    """A breakwater of big stones that carries the lighthouse and runs off to the right."""
    rng = random.Random(4)
    # Solid ground inside the pile, so no light shows between the stones.
    parts = [box('core', (17, 2.6, 1), Matrix.Translation((6.6, 0, .2)), 0, STONE), box('bed', (3.1, 2.8, .5), Matrix.Translation((0, 0, .7)), 0, STONE)]
    for i in range(15):
        x = -2.1 + i * 1.12
        for k, (y, z, s) in enumerate(((-1.75, -.1, .86), (-.95, .42, .82), (0, .62, .84), (.95, .42, .8), (1.75, -.12, .84))):
            if i == 0 and k in (0, 4):
                continue
            s *= rng.uniform(.86, 1.12)
            bm = rock(rng, (s * rng.uniform(.95, 1.25), s * rng.uniform(.85, 1.1), s * rng.uniform(.62, .8)))
            spin = Matrix.Rotation(rng.uniform(0, 6.28), 4, 'Z') @ Matrix.Rotation(rng.uniform(-.35, .35), 4, 'X') @ Matrix.Rotation(rng.uniform(-.35, .35), 4, 'Y')
            bm.transform(Matrix.Translation((x + rng.uniform(-.25, .25), y + rng.uniform(-.2, .2), z - .18)) @ spin)
            parts.append(crisp(shade(mesh_object('rock', bm), 50, STONE)))
    for x in (-1.35, -.5, .4, 1.3):  # a few more to pack the front edge of the slab
        bm = rock(rng, (.62, .5, .44))
        bm.transform(Matrix.Translation((x, -1.15, .5)) @ Matrix.Rotation(rng.uniform(0, 6.28), 4, 'Z'))
        parts.append(crisp(shade(mesh_object('rock', bm), 50, STONE)))
    parts.append(box('slab', (3.3, 3.0, .34), Matrix.Translation((0, 0, .98)), .05))
    return join('jetty', parts)


# Sloop -------------------------------------------------------------------------

def solid(o, thickness, angle, material):
    """Gives a sheet two sides."""
    o.modifiers.new('sheet', 'SOLIDIFY').thickness = thickness
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='sheet')
    return shade(o, angle, material)


def sail(name, luff, clew, head, belly, material=WHITE, rows=18, cols=10):
    """A triangle of cloth between three corners, filled by the wind along +Y."""
    bm = bmesh.new()
    luff, clew, head = map(Vector, (luff, clew, head))
    grid = []
    for i in range(rows + 1):
        t = i / rows
        a, b = luff.lerp(head, t), clew.lerp(head, t)
        roach = .10 * math.sin(math.pi * t) * (clew - luff).normalized()
        grid.append([bm.verts.new(a.lerp(b + roach, j / cols) + Vector((0, belly * math.sin(math.pi * (j / cols) ** .8) * (1 - t) ** .6, 0))) for j in range(cols + 1)])
    for i in range(rows):
        for j in range(cols):
            bm.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    return solid(mesh_object(name, bm), .012, 50, material)


def sloop():
    parts = []
    bm = bmesh.new()
    rows, stations = 9, 26
    grid = []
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
        grid.append(ring)
    for a, b in zip(grid, grid[1:]):
        for j in range(rows):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
        bm.faces.new((a[rows], b[rows], b[0], a[0]))
    bm.faces.new(grid[0])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-3)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    parts.append(shade(mesh_object('hull', bm), 42))
    parts.append(box('cabin', (.75, .4, .17), Matrix.Translation((.1, 0, .45)), .05))
    parts.append(rod('mast', (.22, 0, .3), (.22, 0, 3.75), .024, 10))
    parts.append(rod('boom', (.22, 0, .74), (-1.12, .1, .7), .018, 8))
    parts.append(sail('main', (.18, 0, .8), (-1.08, .1, .76), (.2, 0, 3.66), .17))
    parts.append(sail('jib', (1.42, 0, .62), (.05, .16, .74), (.26, 0, 3.2), .15))
    return join('sloop', parts)


# Gull --------------------------------------------------------------------------

def gull():
    """A gull on the glide, two units across. The shader beats its wings."""
    body = [(0, -.5), (.05, -.46), (.075, -.3), (.115, -.05), (.12, .1), (.09, .24), (.075, .3), (.08, .36), (.06, .43), (.022, .46), (.012, .54), (0, .55)]
    ball = lathe('body', body, 14, angle=180)
    ball.data.transform(Matrix.Rotation(math.radians(90), 4, 'Y'))
    parts = [ball]
    # Distance from the body, leading edge, trailing edge, height
    span = ((0, .17, -.17, .05), (.25, .23, -.13, .12), (.48, .25, -.07, .16), (.7, .15, -.09, .14), (.82, .07, -.12, .12), (1, -.13, -.17, .07))
    for side in (-1, 1):
        for name, some, material in (('wing', span[:5], STONE), ('tip', span[4:], DARK)):
            bm = bmesh.new()
            rows = [[bm.verts.new((x, side * y, z + lift)) for x, lift in ((front, 0), ((front + back) / 2, .025), (back, -.01))] for y, front, back, z in some]
            for a, b in zip(rows, rows[1:]):
                for i in range(2):
                    bm.faces.new((a[i], a[i + 1], b[i + 1], b[i])[::side])
            o = mesh_object(name, bm)
            parts.append(solid(o, .02, 60, material))
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(p) for p in ((-.38, -.05, .01), (-.38, .05, .01), (-.62, .12, .01), (-.65, 0, .01), (-.62, -.12, .01))][::-1])
    parts.append(solid(mesh_object('tail', bm), .015, 60, WHITE))
    return join('gull', parts)


# Export ------------------------------------------------------------------------

def join(name, parts):
    """One object whose faces remember which material they came with."""
    for o in parts:
        attribute = o.data.attributes.new('part_material', 'INT', 'FACE')
        attribute.data.foreach_set('value', [o['material']] * len(o.data.polygons))
        o.data.materials.clear()
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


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


def planes(values):
    """Differences between neighbours, one byte plane at a time. Gzip likes these far better."""
    change = np.diff(values, axis=0, prepend=np.zeros((1, *values.shape[1:]), values.dtype))
    return np.ascontiguousarray(change, values.dtype).view(np.uint8).reshape(len(values), -1).T.tobytes()


def pack(o, scale):
    """Vertices (three int16 of position, one of normal x and y, one of normal z and ao, a material) and triangle indices."""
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
    material = np.zeros(n, np.int32)
    if 'part_material' in mesh.attributes:
        per_face = np.empty(len(mesh.polygons), np.int32)
        mesh.attributes['part_material'].data.foreach_get('value', per_face)
        start = np.empty(len(mesh.polygons), np.int32)
        total = np.empty(len(mesh.polygons), np.int32)
        mesh.polygons.foreach_get('loop_start', start)
        mesh.polygons.foreach_get('loop_total', total)
        for s, t, m in zip(start, total, per_face):
            material[s:s + t] = m
    # Blender is Z up and faces -Y. The page is Y up and faces +Z.
    p = co.reshape(-1, 3)[vert][:, [0, 2, 1]] * (1, 1, -1)
    q = normal.reshape(-1, 3)[:, [0, 2, 1]] * (1, 1, -1)
    row = np.zeros((n, 12), np.uint8)
    row[:, 0:6] = np.ascontiguousarray(np.round(p / scale * 4095) * 8, '<i2').view(np.uint8).reshape(n, 6)
    row[:, 6] = material
    row[:, 8:11] = np.ascontiguousarray(np.round(q * 127), np.int8).view(np.uint8)
    row[:, 11] = np.round(np.clip(ao[vert], 0, 1) * 255).astype(np.uint8)
    tri = np.empty(len(mesh.loop_triangles) * 3, np.int32)
    mesh.loop_triangles.foreach_get('loops', tri)
    _, first, inverse = np.unique(row[tri], axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first)
    rank = np.empty_like(order)
    rank[order] = np.arange(len(order))
    return row[tri][first[order]], rank[inverse.reshape(-1)]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    glyphs, rows = letters('JOSHUABUGARIN', ('JOSHUA BUGARIN', 'JOSHUA', 'BUGARIN'))
    house, openings = lighthouse()
    for o in (house, openings):
        o.data.transform(Matrix.Translation((0, 0, 1.12)))
    stones, boat, bird = jetty(), sloop(), gull()
    boat.location.y = 40
    bird.location.y = 80
    bake([house, stones, openings, boat, bird], openings)
    coast = join_baked([house, stones, openings])
    cull(coast, [(-11, -40, 2.1), (-4, -38, 5)])
    models = {**{c: (o, 2) for c, o in glyphs.items()}, 'coast': (coast, 16), 'sloop': (boat, 4), 'gull': (bird, 2)}
    vertices, indices, parts, base, first = [], [], {}, 0, 0
    for name, (o, scale) in models.items():
        v, i = pack(o, scale)
        parts[name] = {'first': first, 'count': len(i), 'scale': scale}
        vertices.append(v)
        indices.append(i + base)
        base += len(v)
        first += len(i)
    assert base < 65536, base
    v = np.concatenate(vertices)
    v = planes(np.ascontiguousarray(v[:, :8]).view('<i2')) + planes(v[:, 8:])
    i = planes(np.concatenate(indices).astype('<u2'))
    with open(os.path.join(HERE, 'data/ridge.json')) as f:
        ridge = np.array(list(json.load(f).values()))  # degrees above the horizon, far to near
    skyline = np.round(np.clip(ridge, 0, None).T * RISE * 65535).astype('<u2')
    blob = gzip.compress(struct.pack('<II', base, first) + v + i + planes(skyline), 9, mtime=0)
    with open(os.path.join(HERE, '../src/assets/coast.bin'), 'wb') as f:
        f.write(blob)
    layout = {row.replace(' ', '').lower(): [[c, round(x, 4)] for c, x in places] for row, places in rows.items()}
    with open(os.path.join(HERE, '../src/data/coast.json'), 'w') as f:
        json.dump({'parts': parts, 'rows': layout}, f, separators=(',', ':'))
        f.write('\n')
    os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'out/coast.blend'))
    print('COAST', base, 'vertices', first // 3, 'triangles', len(blob) // 1024, 'KB')
    print('COAST', {k: p['count'] // 3 for k, p in parts.items()})


def join_baked(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    return bpy.context.object


main()
