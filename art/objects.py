"""Renders one small object for each project card, all with the same camera, light and materials.

    blender -b --factory-startup -P art/objects.py -- [name ...]
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from kit import DARK, GLASS, HERE, WHITE, box, lathe, letters, link, mesh_object, rod, shade

WIDTH, HEIGHT = 960, 540
FILL = .72


def move(o, matrix):
    o.matrix_world = matrix @ o.matrix_world
    return o


def at(x, y, z):
    return Matrix.Translation((x, y, z))


def turn(axis, degrees):
    return Matrix.Rotation(math.radians(degrees), 4, axis)


def slab(name, points, depth, bevel, material, matrix):
    """A flat outline in XZ, given some depth and rounded edges."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x, -depth / 2, z)) for x, z in points])
    side = bmesh.ops.extrude_face_region(bm, geom=[face])['geom']
    bmesh.ops.translate(bm, vec=(0, depth, 0), verts=[v for v in side if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    rim = [e for e in bm.edges if len({round(v.co.y, 4) for v in e.verts}) == 1]
    bmesh.ops.bevel(bm, geom=rim, offset=bevel, segments=5, affect='EDGES', profile=.5, clamp_overlap=True)
    return move(shade(mesh_object(name, bm), 40, material), matrix)


def arc(x, z, r, start, stop, steps=10):
    return [(x + r * math.cos(math.radians(start + (stop - start) * i / steps)), z + r * math.sin(math.radians(start + (stop - start) * i / steps))) for i in range(steps + 1)]


# The objects, about two units wide and standing on z = 0 ----------------------

def pacer():
    """A full cache of blocks, and the one that has to go."""
    size, gap = .56, .61
    for i in range(3):
        for j in range(3):
            for k in range(3):
                out = (i, j, k) == (2, 0, 2)
                spot = at((i - 1) * gap, (j - 1) * gap, size / 2 + k * gap)
                if out:
                    spot = at(gap + .34, -gap - .1, size / 2 + 2 * gap + .5) @ turn('Y', 14) @ turn('X', 10)
                box('block', (size, size, size), spot, .07, DARK if out else WHITE)


def tilelens():
    """TOY on a board, with a lens over it."""
    glyphs, _ = letters('TOY')
    for i, char in enumerate('TOY'):
        place = turn('Z', 0) @ at((i - 1) * .76, 0, .12)
        box('tile', (.7, .7, .24), place, .07)
        o = glyphs[char]
        o['material'] = DARK
        move(o, place @ at(0, -.17, .115) @ turn('X', -90) @ Matrix.Diagonal((.36, .22, .36, 1)))
    hold = at(-.31, -.51, .62) @ turn('Z', -32) @ turn('X', 52)
    bpy.ops.mesh.primitive_torus_add(major_radius=.47, minor_radius=.06, major_segments=96, minor_segments=20)
    move(shade(bpy.context.object, 180, DARK), hold)
    move(lathe('lens', [(0, .04), (.25, .034), (.44, .01), (.44, -.01), (.25, -.034), (0, -.04)], 64, GLASS, 180), hold)
    handle = [(0, .49), (.045, .49), (.045, .58), (.075, .62), (.085, .69), (.085, 1.12), (.07, 1.18), (.045, 1.21), (0, 1.22)]
    move(lathe('handle', handle, 32, DARK, 60), hold @ turn('Z', -40) @ turn('Y', 90))


def classmap():
    """The ground under campus, and a pin where the class is."""
    with open(os.path.join(HERE, 'data/campus.json')) as f:
        ground = np.array(json.load(f))
    blur = np.exp(-np.linspace(-1.5, 1.5, 7) ** 2)
    for _ in range(2):
        ground = np.pad(ground, 3, 'edge')
        ground = np.apply_along_axis(np.convolve, 0, np.apply_along_axis(np.convolve, 1, ground, blur, 'valid'), blur, 'valid') / blur.sum() ** 2
    n, side = 420, 2.1
    fine = np.linspace(0, len(ground) - 1, n)
    ground = np.array([np.interp(fine, range(len(ground)), column) for column in ground.T]).T
    ground = np.array([np.interp(fine, range(ground.shape[1]), row) for row in ground])
    layer = (ground - ground.min()) / np.ptp(ground) * 6.999
    edge = np.clip((layer % 1 - .9) / .1, 0, 1)
    level = .1 + .095 * (np.floor(layer) + edge * edge * (3 - 2 * edge))

    def height(i, j):
        return float(level[j, i])

    bm = bmesh.new()
    top = [[bm.verts.new(((i / (n - 1) - .5) * side, (j / (n - 1) - .5) * side, height(i, j))) for i in range(n)] for j in range(n)]
    for j in range(n - 1):
        for i in range(n - 1):
            bm.faces.new((top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]))
    for v in bmesh.ops.extrude_edge_only(bm, edges=[e for e in bm.edges if e.is_boundary])['geom']:
        if isinstance(v, bmesh.types.BMVert):
            v.co.z = 0
    shade(mesh_object('ground', bm), 35)
    i, j = round(n * .47), round(n * .56)
    pin = [(0, 0), (.012, .01), (.05, .12), (.12, .3), (.235, .5), (.3, .66), (.315, .78), (.29, .92), (.21, 1.03), (.1, 1.085), (0, 1.095)]
    foot = at((i / (n - 1) - .5) * side, (j / (n - 1) - .5) * side, height(i, j) - .02)
    smooth = []
    for (r0, z0), (r1, z1) in zip(pin, pin[1:]):
        smooth += [(r0 + (r1 - r0) * t / 4, z0 + (z1 - z0) * t / 4) for t in range(4)]
    o = move(lathe('pin', smooth + [pin[-1]], 64, DARK, 180), foot)
    m = o.modifiers.new('round', 'SUBSURF')
    m.render_levels = 2
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=.125)
    move(shade(bpy.context.object, 180), foot @ at(0, 0, .77) @ turn('Z', -30) @ at(0, -.225, 0))


def transit():
    """The bus."""
    length, width, tall = 2.3, .84, .86
    box('body', (length, width, tall), at(0, 0, .2 + tall / 2), .13)
    box('side', (length - .5, width + .012, .34), at(.1, 0, .2 + tall * .66), .05, DARK)
    box('front', (.05, width - .16, .42), at(-length / 2 + .012, 0, .2 + tall * .6), .05, DARK)
    box('roof', (.9, width - .3, .1), at(.35, 0, .2 + tall + .03), .04)
    for i in range(3):
        box('pillar', (.05, width + .02, .36), at(-.38 + i * .48, 0, .2 + tall * .66), .01)
    for x in (-.68, .68):
        for y in (-1, 1):
            spin = at(x, y * (width / 2 - .1), .2) @ turn('X', 90)
            move(lathe('tyre', [(0, -.12), (.17, -.12), (.2, -.09), (.2, .09), (.17, .12), (0, .12)], 48, DARK, 40), spin)
            move(lathe('hub', [(0, -.135), (.08, -.135), (.09, -.12), (.09, .12), (.08, .135), (0, .135)], 32), spin)
    for y in (-.27, .27):
        box('lamp', (.04, .13, .08), at(-length / 2 + .005, y, .36), .02, DARK)


def radar():
    """A dish that never stops listening."""
    lathe('foot', [(0, 0), (.62, 0), (.64, .03), (.62, .08), (.3, .16), (.17, .24), (.13, .4), (.12, .74), (.15, .8), (.12, .88), (0, .9)], 72)
    aim = at(0, 0, .95) @ turn('Z', 28) @ turn('X', 50)
    radius, deep = .92, .3
    inside = [(radius * t, deep * t * t + .05) for t in (i / 20 for i in range(21))]
    outside = [(radius * t, deep * t * t - .015) for t in (i / 20 for i in range(20, -1, -1))]
    move(lathe('dish', inside + [(radius + .02, deep + .02)] + outside, 112, angle=60), aim)
    move(lathe('back', [(0, -.18), (.12, -.18), (.16, -.1), (.2, .0), (0, .02)], 48, DARK), aim)
    tip = Vector((0, 0, .72))
    for i in range(3):
        t = math.radians(90 + 120 * i)
        move(rod('arm', (.72 * math.cos(t), .72 * math.sin(t), .24), tip, .02, 12), aim)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=.1)
    move(shade(bpy.context.object, 180, DARK), aim @ at(*tip))


def parity():
    """One reply, finished by a second server."""
    w, h, r, gap, slant = 1.12, .62, .3, .055, .16
    left = [(-gap - slant, h * 2), *arc(-w + r, h * 2 - r, r, 90, 180), *arc(-w + r, r, r, 180, 270), (-w + .36, 0), (-w + .26, -.4), (-w + .88, 0), (-gap + slant, 0)]
    right = [(gap + slant, 0), *arc(w - r, r, r, -90, 0), *arc(w - r, h * 2 - r, r, 0, 90), (gap - slant, h * 2)]
    lift = at(0, 0, .46)
    slab('left', left, .42, .06, WHITE, lift)
    slab('right', right, .42, .06, DARK, lift)
    for x, material in ((-.66, DARK), (-.28, DARK), (.28, WHITE), (.66, WHITE)):
        move(lathe('token', [(0, -.05), (.08, -.045), (.11, -.02), (.115, .1), (0, .1)], 40, material, 60), lift @ at(x, -.2, h) @ turn('X', -90))


# Named after the project files in src/content/projects.
OBJECTS = {'pacer': pacer, 'tilelens': tilelens, 'classmap': classmap, 'classmap-transit': transit, 'internship-radar': radar, 'parity': parity}


# Stage ------------------------------------------------------------------------

def material(kind, night):
    m = bpy.data.materials.new(str(kind))
    m.use_nodes = True
    s = m.node_tree.nodes['Principled BSDF'].inputs
    tone, rough, coat = {WHITE: (.80, .5, .1), DARK: (.006, .3, .25), GLASS: (.9, .1, 0)}[kind]
    if night:
        tone = {WHITE: .62, DARK: .006, GLASS: .8}[kind]
    s['Base Color'].default_value = (tone, tone, tone, 1)
    s['Roughness'].default_value = rough
    s['Coat Weight'].default_value = coat
    s['Coat Roughness'].default_value = .12
    if kind == DARK:
        s['Specular IOR Level'].default_value = .25
    if kind == GLASS:
        s['Alpha'].default_value = .07
    return m


def light(name, location, size, power):
    data = bpy.data.lights.new(name, 'AREA')
    data.size, data.energy = size, power
    o = link(name, data)
    o.location = location
    o.rotation_euler = (Vector((0, 0, .6)) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()


def stage(name, night):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    OBJECTS[name]()
    skins = {kind: material(kind, night) for kind in (WHITE, DARK, GLASS)}
    parts = list(bpy.data.objects)
    for o in parts:
        o.data.materials.clear()
        o.data.materials.append(skins[o['material']])

    scene = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=40)
    bpy.context.object.is_shadow_catcher = True
    scene.world = bpy.data.worlds.new('world')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .10 if night else .62
    light('key', (-4, -3.5, 6), 3.5, 150 if night else 260)
    light('rim', (4.5, 4, 4), 3, 260 if night else 60)

    camera = bpy.data.cameras.new('camera')
    camera.lens = 100
    o = link('camera', camera)
    tilt, spin, far = math.radians(28), math.radians(-32), 10.5
    target = Vector((0, 0, .72))
    o.location = target + far * Vector((math.sin(spin) * math.cos(tilt), -math.cos(spin) * math.cos(tilt), math.sin(tilt)))
    o.rotation_euler = (target - o.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = o
    # Every object fills the same share of its picture.
    camera.sensor_width *= FILL
    bpy.context.view_layer.update()
    spots = [c for part in parts for v in part.data.vertices for c in part.matrix_world @ v.co]
    o.location, _ = o.camera_fit_coords(bpy.context.evaluated_depsgraph_get(), spots)
    camera.sensor_width /= FILL

    scene.render.engine = 'CYCLES'
    bpy.ops.preferences.addon_enable(module='cycles')
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'METAL'
    scene.cycles.device = 'GPU'
    scene.cycles.samples = 256
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    scene.view_settings.view_transform = 'Standard'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.filepath = os.path.join(HERE, f"out/{name}-{'night' if night else 'day'}.png")
    bpy.ops.render.render(write_still=True)


names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for name in names or OBJECTS:
    for night in (False, True):
        stage(name, night)
