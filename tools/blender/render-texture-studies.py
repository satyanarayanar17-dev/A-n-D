"""Render editable, raking-light Texture studies from the approved garment masters."""
import argparse
import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument('--ids', nargs='*')
options = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
catalog = json.loads((ROOT / 'packages/catalog/catalog.json').read_text())
source = ROOT / 'assets/3d/texture-studies'
source.mkdir(parents=True, exist_ok=True)
bpy.context.preferences.filepaths.save_version = 0

for item in catalog:
    ident = item['id']
    if options.ids and ident not in options.ids:
        continue
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'assets/3d/masters' / f'{ident}.blend'))
    scene = bpy.context.scene
    scene.frame_set(1)
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    preferences = bpy.context.preferences.addons['cycles'].preferences
    preferences.compute_device_type = 'OPTIX'
    preferences.get_devices()
    for device in preferences.devices:
        device.use = device.type == 'OPTIX'
    scene.cycles.device = 'GPU' if any(device.type == 'OPTIX' for device in preferences.devices) else 'CPU'
    scene.render.resolution_x = scene.render.resolution_y = 1920
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    # A modest oblique angle exposes folds while keeping the approved print legible.
    camera = scene.camera
    camera.location = (.65, -5, .25)
    target = Vector((.04, -.10, .10))
    camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera.data.ortho_scale = 1.12
    for light in [obj for obj in scene.objects if obj.type == 'LIGHT']:
        if light.name == 'Large warm atelier key':
            light.location = (-3.4, -1.7, 2.6)
            light.data.energy = 580
            light.data.size = 2.2
        elif light.name == 'Soft front fill':
            light.data.energy = 220
        elif light.name == 'Back print softbox':
            light.data.energy = 300
    scene['texture_study'] = 'Raking-light design visualization from the approved original garment; no change to artwork or production-fabric claims.'
    scene.render.filepath = str(source / f'{ident}.png')
    bpy.ops.wm.save_as_mainfile(filepath=str(source / f'{ident}.blend'), compress=True)
    bpy.ops.render.render(write_still=True)
    print('TEXTURE_STUDY_DONE', ident, flush=True)
