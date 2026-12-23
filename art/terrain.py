"""Takes the mountains behind the name, and the ground under the Classmap card, from public elevation tiles.

    blender -b --factory-startup -P art/terrain.py
"""
import json
import math
import os
import tempfile
import urllib.request

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{}/{}/{}.png'
BAY = 36.930, -122.000  # out on the water, three kilometres south of Walton Lighthouse
CAMPUS = 36.9915, -122.0590
EARTH = 6371000


def pixel(lat, lon, zoom):
    """Web Mercator, in pixels."""
    size = 256 * 2 ** zoom
    return (lon + 180) / 360 * size, (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * size


def tile(zoom, x, y):
    with tempfile.NamedTemporaryFile(suffix='.png') as f:
        with urllib.request.urlopen(TILES.format(zoom, x, y)) as response:
            f.write(response.read())
        f.flush()
        image = bpy.data.images.load(f.name)
        image.colorspace_settings.name = 'Non-Color'
        rgb = np.empty(len(image.pixels), np.float32)
        image.pixels.foreach_get(rgb)
    rgb = np.round(rgb.reshape(256, 256, -1)[::-1] * 255)
    return rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768


def elevation(lat, lon, zoom, tiles={}):
    """Metres above the sea at each point, blended between the four nearest samples."""
    x, y = (axis - .5 for axis in pixel(lat, lon, zoom))
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)

    def at(i, j):
        out = np.empty(i.shape)
        for key in set(zip((i // 256).ravel(), (j // 256).ravel())):
            if (zoom, *key) not in tiles:
                tiles[zoom, *key] = tile(zoom, *key)
            here = (i // 256 == key[0]) & (j // 256 == key[1])
            out[here] = tiles[zoom, *key][j[here] % 256, i[here] % 256]
        return out

    u, v = x - i, y - j
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v


def offset(origin, east, north):
    return origin[0] + np.degrees(north / EARTH), origin[1] + np.degrees(east / EARTH / math.cos(math.radians(origin[0])))


def save(name, value):
    with open(os.path.join(HERE, f'data/{name}.json'), 'w') as f:
        json.dump(value, f, separators=(',', ':'))
        f.write('\n')


bearing, distance = np.meshgrid(np.radians(np.linspace(-82, 78, 1024)), np.arange(2500, 46000, 40), indexing='ij')
height = elevation(*offset(BAY, distance * np.sin(bearing), distance * np.cos(bearing)), 11)
drop = distance ** 2 / (2 * EARTH * 7 / 6)  # the curve of the earth, less what the air bends back
angle = np.degrees(np.arctan2(height - drop, distance))
bands = {'far': (14500, 46000), 'middle': (8000, 14500), 'near': (2500, 8000)}
save('ridge', {name: [round(float(a), 3) for a in angle[:, (distance[0] >= a) & (distance[0] < b)].max(1)] for name, (a, b) in bands.items()})

east, north = np.meshgrid(np.linspace(-1300, 1300, 53), np.linspace(-1300, 1300, 53))
save('campus', [[round(float(h), 1) for h in row] for row in elevation(*offset(CAMPUS, east, north), 13)])
