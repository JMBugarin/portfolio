"""Cut-paper building blocks for Blender: sheets, scissor-cut outlines, light and page windows.

Everything is drawn on the XZ plane and seen from the front. y=0 is the page; larger y is deeper.
"""
import math
import os
import random

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, '../node_modules/@fontsource/gasoek-one/files/gasoek-one-latin-400-normal.woff2')
FAR = 20
MATERIALS = {}


def srgb(color):
    v = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in v] + [1]


def link(name, data):
    o = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(o)
    return o


# Scene ---------------------------------------------------------------------

def reset(width, height, view, center=(0, 0), samples=160):
    """Empty scene with an orthographic camera `view` units across."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module='cycles')
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'METAL'
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'GPU'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 6
    s.render.resolution_x, s.render.resolution_y = width, height
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    MATERIALS.clear()
    cam = bpy.data.cameras.new('camera')
    cam.type = 'ORTHO'
    cam.ortho_scale = max(view, view * height / width)
    o = link('camera', cam)
    o.location = (center[0], -30, center[1])
    o.rotation_euler = (math.pi / 2, 0, 0)
    s.camera = o


def world(color, strength):
    w = bpy.context.scene.world = bpy.data.worlds.new('world')
    w.use_nodes = True
    b = w.node_tree.nodes['Background']
    b.inputs[0].default_value = srgb(color)
    b.inputs[1].default_value = strength


def sun(strength):
    l = bpy.data.lights.new('sun', 'SUN')
    l.energy, l.angle, l.color = strength, math.radians(4), srgb('#fff4e4')[:3]
    link('sun', l).rotation_euler = Vector((.42, .8, -.85)).to_track_quat('-Z', 'Y').to_euler()


def shade(objects):
    """Keep direct sun off these objects."""
    c = bpy.data.collections.new('shade')
    for o in objects:
        c.objects.link(o)
    for o in c.collection_objects:
        o.light_linking.link_state = 'EXCLUDE'
    bpy.data.objects['sun'].light_linking.receiver_collection = c


def glow(loc, target, size, watts, color='#fff6ea'):
    """Lamp inside the box, hidden from the camera."""
    l = bpy.data.lights.new('glow', 'AREA')
    l.shape, l.size, l.size_y = 'RECTANGLE', size[0], size[1]
    l.energy, l.color = watts, srgb(color)[:3]
    o = link('glow', l)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False


def daylight(size, fill=1.3):
    world('#dfe7ff', .5)
    sun(2.1)
    glow((0, .5, 0), (0, 5, 0), size, fill * size[0] * size[1])


def render(name, percent=100):
    r = bpy.context.scene.render
    r.resolution_percentage = percent
    r.filepath = os.path.join(HERE, 'out', f'{name}.png')
    bpy.ops.render.render(write_still=True)


# Paper ---------------------------------------------------------------------

def paper(color, emit=0):
    if (color, emit) in MATERIALS:
        return MATERIALS[color, emit]
    m = MATERIALS[color, emit] = bpy.data.materials.new(color)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    bsdf = n['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = .9
    bsdf.inputs['Specular IOR Level'].default_value = .15
    coord = n.new('ShaderNodeTexCoord')
    normal = None
    for scale, detail, strength, distance in ((.9, 1, .35, .1), (38, 8, .1, .02)):
        noise, bump = n.new('ShaderNodeTexNoise'), n.new('ShaderNodeBump')
        noise.inputs['Scale'].default_value = scale
        noise.inputs['Detail'].default_value = detail
        bump.inputs['Strength'].default_value = strength
        bump.inputs['Distance'].default_value = distance
        l.new(coord.outputs['Object'], noise.inputs['Vector'])
        l.new(noise.outputs['Fac'], bump.inputs['Height'])
        if normal:
            l.new(normal, bump.inputs['Normal'])
        normal = bump.outputs['Normal']
    l.new(normal, bsdf.inputs['Normal'])
    fibre, tint = n.new('ShaderNodeMapRange'), n.new('ShaderNodeHueSaturation')
    for k, v in (('From Min', .3), ('From Max', .7), ('To Min', .94), ('To Max', 1.05)):
        fibre.inputs[k].default_value = v
    tint.inputs['Color'].default_value = srgb(color)
    l.new(noise.outputs['Fac'], fibre.inputs['Value'])
    l.new(fibre.outputs['Result'], tint.inputs['Value'])
    l.new(tint.outputs['Color'], bsdf.inputs['Base Color'])
    if emit:
        bsdf.inputs['Emission Color'].default_value = srgb(color)
        bsdf.inputs['Emission Strength'].default_value = emit
    return m


def gradient(stops, low, high, emit):
    m = bpy.data.materials.new('gradient')
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    bsdf = n['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = .9
    bsdf.inputs['Emission Strength'].default_value = emit
    coord, split, span, ramp = (n.new(f'ShaderNode{t}') for t in ('TexCoord', 'SeparateXYZ', 'MapRange', 'ValToRGB'))
    span.inputs['From Min'].default_value, span.inputs['From Max'].default_value = low, high
    e = ramp.color_ramp.elements
    e[0].position, e[1].position = stops[0][0], stops[-1][0]
    e[0].color, e[1].color = srgb(stops[0][1]), srgb(stops[-1][1])
    for at, color in stops[1:-1]:
        e.new(at).color = srgb(color)
    l.new(coord.outputs['Object'], split.inputs[0])
    l.new(split.outputs['Y'], span.inputs['Value'])
    l.new(span.outputs['Result'], ramp.inputs['Fac'])
    for socket in ('Base Color', 'Emission Color'):
        l.new(ramp.outputs['Color'], bsdf.inputs[socket])
    return m


def sheet(loops, color, y, t=.05, bevel=.006, emit=0, material=None):
    """Extruded sheet at depth y. Inner loops become holes."""
    if isinstance(loops[0][0], (int, float)):
        loops = [loops]
    c = bpy.data.curves.new('sheet', 'CURVE')
    c.dimensions, c.fill_mode = '2D', 'BOTH'
    c.extrude, c.bevel_depth, c.bevel_resolution, c.offset = t / 2, bevel, 1, -bevel
    for pts in loops:
        s = c.splines.new('POLY')
        s.points.add(len(pts) - 1)
        s.use_cyclic_u = True
        for p, (x, z) in zip(s.points, pts):
            p.co = (x, z, 0, 1)
    c.materials.append(material or paper(color, emit))
    o = link('sheet', c)
    o.location, o.rotation_euler = (0, y, 0), (math.pi / 2, 0, 0)
    return o


def strip(pts, width, color, y, t=.05):
    """Constant-width strip along a line that may cross itself: one sheet per segment and joint."""
    step = lambda i: y - .002 * (i % 7)  # coplanar overlaps render as dark bands
    for i, ((x0, z0), (x1, z1)) in enumerate(zip(pts, pts[1:])):
        d = math.hypot(x1 - x0, z1 - z0) or 1
        nx, nz = (z0 - z1) / d * width / 2, (x1 - x0) / d * width / 2
        sheet([(x0 + nx, z0 + nz), (x1 + nx, z1 + nz), (x1 - nx, z1 - nz), (x0 - nx, z0 - nz)], color, step(i), t, bevel=0)
    for i, (x, z) in enumerate(pts):
        sheet(circle(width / 2, 12, x, z), color, step(i) - .001, t, bevel=0)


def wall(color, y, emit=0, material=None):
    return sheet([(-FAR, -FAR), (FAR, -FAR), (FAR, FAR), (-FAR, FAR)], color, y, emit=emit, material=material)


def window(holes, rims, insets, depths, islands=(), emit=0):
    """Page with holes. The page only casts shadows, so the site's own background shows through."""
    def layer(inset, color, y, t, e=0):
        frame = [(-FAR, -FAR), (FAR, -FAR), (FAR, FAR), (-FAR, FAR)]
        return sheet([frame] + [grow(h, -inset) for h in holes] + [grow(i, inset) for i in islands], color, y, t, emit=e)
    layer(0, '#f7f8fc', 0, .08).is_shadow_catcher = True
    for color, inset, y in zip(rims, insets, depths):
        layer(inset, color, y, .07, emit)


# Outlines ------------------------------------------------------------------

def circle(r, n=48, x=0, z=0):
    return [(x + r * math.cos(2 * math.pi * i / n), z + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def arc(x, z, r, a0, a1, n=40):
    return [(x + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), z + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def rect(x0, z0, x1, z1, r=.1, n=4):
    corners = ((x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180), (x1 - r, z0 + r, 270))
    return [p for x, z, a in corners for p in arc(x, z, r, a, a + 90, n)]


def moved(loop, x, z, scale=1, angle=0):
    c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    return [(x + scale * (a * c - b * s), z + scale * (a * s + b * c)) for a, b in loop]


def spline(ctrl, n=8):
    """Closed Catmull-Rom curve."""
    out = []
    for i in range(len(ctrl)):
        p0, p1, p2, p3 = (ctrl[(i + k) % len(ctrl)] for k in (-1, 0, 1, 2))
        for t in (j / n for j in range(n)):
            out.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(p0, p1, p2, p3)))
    return out


def area(loop):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(loop, loop[1:] + loop[:1])) / 2


def grow(loop, d):
    """Offset a closed outline outward by d, or inward when d is negative."""
    side, out = 1 if area(loop) > 0 else -1, []
    for a, b, c in zip(loop[-1:] + loop[:-1], loop, loop[1:] + loop[:1]):
        n1, n2 = Vector((b[1] - a[1], a[0] - b[0])).normalized(), Vector((c[1] - b[1], b[0] - c[0])).normalized()
        m = (n1 + n2).normalized() if (n1 + n2).length > 1e-6 else n1
        k = side * d / max(.5, m.dot(n1))
        out.append((b[0] + m.x * k, b[1] + m.y * k))
    return out


def simplify(line, eps):
    """Ramer-Douglas-Peucker."""
    if len(line) < 3:
        return line
    (x1, y1), (x2, y2) = line[0], line[-1]
    dx, dy = x2 - x1, y2 - y1
    span = math.hypot(dx, dy)
    dist = [abs(dy * x - dx * y + x2 * y1 - y2 * x1) / span if span > 1e-6 else math.hypot(x - x1, y - y1) for x, y in line]
    i = max(range(len(line)), key=dist.__getitem__)
    return simplify(line[:i + 1], eps)[:-1] + simplify(line[i:], eps) if dist[i] > eps else [line[0], line[-1]]


def snip(loop, eps=.012, wobble=.01, seed=1):
    """Closed outline as scissors would leave it: fewer, straighter cuts that are slightly off."""
    r, half = random.Random(seed), len(loop) // 2
    pts = simplify(loop[:half + 1], eps)[:-1] + simplify(loop[half:] + loop[:1], eps)[:-1]
    return [(x + r.uniform(-wobble, wobble), z + r.uniform(-wobble, wobble)) for x, z in pts]


def glyph(char, eps=.007, wobble=.003, seed=1):
    """Scissor-cut letter one unit tall as (outlines, width), outer outline first."""
    c = bpy.data.curves.new('glyph', 'FONT')
    c.body, c.font = char, bpy.data.fonts.load(FONT, check_existing=True)
    o = link('glyph', c)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target='CURVE')
    loops = []
    for s in o.data.splines:
        pts = []
        for p, q in zip(s.bezier_points, [*s.bezier_points[1:], s.bezier_points[0]]):
            for t in (j / 8 for j in range(8)):
                v = p.co * (1 - t) ** 3 + p.handle_right * 3 * (1 - t) ** 2 * t + q.handle_left * 3 * (1 - t) * t * t + q.co * t ** 3
                pts.append((v.x, v.y))
        loops.append(pts)
    bpy.data.objects.remove(o)
    xs, top = [x for l in loops for x, _ in l], max(z for l in loops for _, z in l)
    loops = [snip([((x - min(xs)) / top, z / top) for x, z in l], eps / top, wobble / top, seed + i) for i, l in enumerate(loops)]
    return sorted(loops, key=lambda l: -abs(area(l))), (max(xs) - min(xs)) / top


def letter(char, height, x, z):
    """Glyph centred on (x, z)."""
    loops, w = glyph(char, .008, .003, ord(char))
    return [[(x + (a - w / 2) * height, z + (b - .5) * height) for a, b in l] for l in loops]


def contours(grid, level):
    """Closed outlines of the region at or above level, in grid cells (marching squares)."""
    low = -1e6
    g = [[low] * (len(grid[0]) + 2)] + [[low, *row, low] for row in grid] + [[low] * (len(grid[0]) + 2)]

    def cross(a, b):
        va, vb = g[a[1]][a[0]], g[b[1]][b[0]]
        t = .5 if min(va, vb) == low else (level - va) / (vb - va)
        return round(a[0] + (b[0] - a[0]) * t - 1, 4), round(a[1] + (b[1] - a[1]) * t - 1, 4)

    step = {}
    for j in range(len(g) - 1):
        for i in range(len(g[0]) - 1):
            c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            up = [g[y][x] >= level for x, y in c]
            leave = [cross(c[k], c[(k + 1) % 4]) for k in range(4) if up[k] and not up[(k + 1) % 4]]
            enter = [cross(c[k], c[(k + 1) % 4]) for k in range(4) if not up[k] and up[(k + 1) % 4]]
            for a, b in zip(leave, enter if len(enter) == 1 else enter[1:] + enter[:1]):
                step.setdefault(a, []).append(b)
    loops = []
    while step:
        start = at = next(iter(step))
        loop = [start]
        while at in step:
            nxt = step[at].pop()
            if not step[at]:
                del step[at]
            if nxt == start:
                break
            loop.append(nxt)
            at = nxt
        if len(loop) > 5:
            loops.append(loop)
    return loops
