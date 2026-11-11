"""Repeatable original-artwork garment visualization production, Blender 5.2.

blender --background --factory-startup --python tools/blender/build-wardrobe.py -- --ids angels-heaven demons-fire
The source outline is a pattern reference. New front/back cloth panels have separate
necklines, curved volume, open sleeves/neck/hem, solidified fabric and authored motion.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

ROOT = Path(__file__).resolve().parents[2]
bpy.context.preferences.filepaths.save_version = 0
SOURCE = ROOT / 'assets/3d'
OUTPUT = ROOT / 'apps/storefront/public/media/wardrobe'
args = argparse.ArgumentParser()
args.add_argument('--ids', nargs='*')
args.add_argument('--samples', type=int, default=32)
args.add_argument('--resolution', type=int, default=960)
args.add_argument('--no-renders', action='store_true')
args.add_argument('--render-only', action='store_true', help='Rerender existing packed Blender masters without changing GLBs.')
opts = args.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
catalog = json.loads((ROOT / 'packages/catalog/catalog.json').read_text())
if opts.ids:
    catalog = [p for p in catalog if p['id'] in opts.ids]


def smooth(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def inside(x, y, polygon):
    yes = False
    for (a, b), (c, d) in zip(polygon, polygon[1:] + polygon[:1]):
        if (b > y) != (d > y) and x < (c - a) * (y - b) / (d - b) + a:
            yes = not yes
    return yes


def open_edge(a, b):
    u, v = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    collar = .365 < u < .635 and v < .235
    hem = v > .855
    cuff = (u < .28 or u > .72) and .43 < v < .62 and abs(a[1] - b[1]) < abs(a[0] - b[0]) * 1.5
    return collar or hem or cuff


def distance_to_segments(u, v, segments):
    result = 1
    for a, b in segments:
        dx, dy = b[0] - a[0], b[1] - a[1]
        length2 = dx * dx + dy * dy
        t = max(0, min(1, ((u - a[0]) * dx + (v - a[1]) * dy) / max(length2, 1e-12)))
        distance2 = (u - a[0] - dx * t) ** 2 + (v - a[1] - dy * t) ** 2
        result = min(result, distance2)
    return math.sqrt(result)


def cloth_material(name, image_path, fabric):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = .87
    bsdf.inputs['IOR'].default_value = 1.45
    bsdf.inputs['Sheen Weight'].default_value = 0
    bsdf.inputs['Sheen Roughness'].default_value = .85
    bsdf.inputs['Specular IOR Level'].default_value = .2
    if image_path:
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(str(image_path), check_existing=True)
        tex.image.pack()
        links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = tuple((c / 255) ** 2.2 for c in fabric) + (1,)
    # Fine weave is present in Blender renders; GLB has portable PBR + approved maps.
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 260
    noise.inputs['Detail'].default_value = 2
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .12
    bump.inputs['Distance'].default_value = .012
    links.new(noise.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_panels(item, shape):
    # Resample the measured silhouette and construct independent cloth surfaces.
    outline = shape['outline'][::3]
    scale = 2 / (max(v for u, v in outline) - min(v for u, v in outline))
    midpoint = (max(v for u, v in outline) + min(v for u, v in outline)) / 2
    vertices, faces, uv_faces, slots = [], [], [], []
    neckline = []
    for side in [1, -1]:
        boundary = []
        for u, v in outline:
            # A real opening, with a lower front neckline and raised back neckline.
            if .378 < u < .622 and v < .19:
                q = max(0, 1 - ((u - .5) / .122) ** 2) ** .5
                v = max(v, .111 + (.094 if side == 1 else .031) * q)
            boundary.append((u, v))
        points = list(boundary)
        for row in range(6, 58):
            v = row / 64
            for col in range(2, 63):
                u = (col + (.5 if row % 2 else 0)) / 64
                if inside(u, v, boundary):
                    points.append((u, v))
        edges = [(i, (i + 1) % len(boundary)) for i in range(len(boundary))]
        sewn_edges = [(a, b) for a, b in zip(boundary, boundary[1:] + boundary[:1]) if not open_edge(a, b)]
        result = delaunay_2d_cdt([Vector(p) for p in points], edges, [list(range(len(boundary)))], 1, 1e-6, False)
        planar, _, triangles = result[:3]
        offset = len(vertices)
        for u, v in planar:
            x = (u - .5) * scale * (768 / 896)
            z = (midpoint - v) * scale
            # Rounded torso, independent sleeve volume and gravity-inspired creases.
            torso = max(0, 1 - ((u - .5) / .305) ** 2) ** .55
            body_depth = .205 * torso * (.92 + .08 * math.cos((v - .4) * 5))
            sleeve = smooth(.64, .82, abs(u - .5) + .5) * (1 - smooth(.49, .59, v))
            sleeve_center = .29 + (abs(u - .5) - .28) * .6
            sleeve_depth = .10 * max(0, 1 - ((v - sleeve_center) / .17) ** 2) ** .5
            depth = (body_depth * (1 - sleeve) + sleeve_depth * sleeve) * (.66 + .34 * smooth(.18, .36, v))
            # The neckline is a genuine open oval, rather than painted black geometry.
            neck = (1 - smooth(.20, .25, v)) * max(0, 1 - ((u - .5) / .15) ** 2)
            depth = depth * (1 - neck) + (.145 if side == 1 else .105) * neck
            # One continuous oval sleeve mouth; the open edge must not pinch into
            # two apparent holes where sleeve volume meets the underarm.
            cuff_t = max(0, min(1, (abs(u - .5) - .267) / .20))
            cuff_depth = .085 * math.sin(math.pi * cuff_t)
            cuff_weight = smooth(.37, .48, v) * (1 - smooth(.57, .64, v)) * smooth(.25, .28, abs(u - .5))
            depth = depth * (1 - cuff_weight) + cuff_depth * cuff_weight
            # The front/back cloth meet at sewn boundaries. Volume belongs within
            # the draped panels, preventing a flat extrusion wall at the shoulders.
            q = min(1, distance_to_segments(u, v, sewn_edges) / .065)
            seam_rounding = math.sqrt(q * (2 - q))
            depth *= seam_rounding
            fold = (.010 * math.sin(u * 57 + v * 5) + .005 * math.sin(u * 91 - v * 13))
            fold *= smooth(.2, .35, v) * (1 - smooth(.82, .91, v)) * torso * seam_rounding
            # A slight asymmetric drape distinguishes cloth from a rigid extrusion.
            z += .012 * math.sin(u * 17) * smooth(.55, .89, v)
            vertices.append((x, -side * max(.004, depth + fold), z))
        for tri in triangles:
            if len(tri) != 3:
                continue
            coords = [planar[i] for i in tri]
            area = sum(coords[i].x * coords[(i + 1) % 3].y - coords[(i + 1) % 3].x * coords[i].y for i in range(3))
            # u increases x, v decreases z; choose outward-facing normals.
            order = list(tri)
            if (area > 0) != (side == 1):
                order.reverse()
            faces.append(tuple(offset + i for i in order))
            uv_faces.append([(float(planar[i].x) if side == 1 else 1 - float(planar[i].x), 1 - float(planar[i].y)) for i in order])
            slots.append(0 if side == 1 else 1)
    mesh = bpy.data.meshes.new('Tailored open garment cloth')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new('Garment', mesh)
    bpy.context.collection.objects.link(obj)
    uv = mesh.uv_layers.new(name='Approved artwork UV')
    for face, face_uv, slot in zip(mesh.polygons, uv_faces, slots):
        face.material_index = slot
        face.use_smooth = True
        for loop, point in zip(face.loop_indices, face_uv):
            uv.data[loop].uv = point
    obj.data.materials.append(cloth_material('Approved front print', SOURCE / 'textures' / f"{item['id']}-front.png", shape['fabric']))
    obj.data.materials.append(cloth_material('Approved back print', SOURCE / 'textures' / f"{item['id']}-back.png", shape['fabric']))
    obj.data.materials.append(cloth_material('Unprinted seam fabric', None, shape['fabric']))
    obj.data.materials.append(cloth_material('Interior cotton', None, [round(c * .62) for c in shape['fabric']]))
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    # Connect matching side/shoulder panel boundaries with a rounded fabric seam.
    # Neck, cuffs and hem remain open; solidify adds their visible interior rims.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    boundary_edges = [e for e in bm.edges if e.is_boundary]
    front_edges = [e for e in boundary_edges if all(v.co.y < 0 for v in e.verts)]
    back_edges = [e for e in boundary_edges if all(v.co.y > 0 for v in e.verts)]
    back_index = {}
    for edge in back_edges:
        key = tuple(sorted((round(v.co.x, 4), round(v.co.z, 4)) for v in edge.verts))
        back_index[key] = edge
    seam_vertices = {}
    for edge in front_edges:
        a, b = edge.verts
        u = ((a.co.x + b.co.x) / 2) / (scale * (768 / 896)) + .5
        v = midpoint - ((a.co.z + b.co.z) / 2) / scale
        collar = .365 < u < .635 and v < .235
        hem = v > .855
        tangent = b.co - a.co
        cuff = (u < .28 or u > .72) and .43 < v < .62 and abs(tangent.z) < abs(tangent.x) * 1.5
        if collar or hem or cuff:
            continue
        key = tuple(sorted((round(w.co.x, 4), round(w.co.z, 4)) for w in edge.verts))
        other = back_index.get(key)
        if other:
            c = min(other.verts, key=lambda w: (w.co.x - a.co.x) ** 2 + (w.co.z - a.co.z) ** 2)
            d = next(w for w in other.verts if w != c)
            outward = Vector((tangent.z, 0, -tangent.x)).normalized()
            trial = (a.co + b.co) / 2 + outward * .01
            if inside(trial.x / (scale * (768 / 896)) + .5, midpoint - trial.z / scale, outline):
                outward.negate()
            chain_a, chain_b = [a], [b]
            for segment in range(1, 9):
                t = segment / 9
                for start, end, chain in [(a, c, chain_a), (b, d, chain_b)]:
                    cache_key = (start, segment)
                    if cache_key not in seam_vertices:
                        bend = abs(start.co.y - end.co.y) * .08 * math.sin(math.pi * t)
                        seam_vertices[cache_key] = bm.verts.new(start.co.lerp(end.co, t) + outward * bend)
                    chain.append(seam_vertices[cache_key])
            chain_a.append(c)
            chain_b.append(d)
            for segment in range(9):
                try:
                    face = bm.faces.new((chain_b[segment], chain_a[segment], chain_a[segment + 1], chain_b[segment + 1]))
                    face.material_index = 2
                    face.smooth = True
                except ValueError:
                    pass
    # Weld adjacent curved seam strips into a continuous surface.
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.0002)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    # An open garment has no closed-volume rule for automatic normal orientation.
    # Anchor its exterior to the front (-Y) panel before adding an interior shell.
    front_orientation = sum(face.normal.y * face.calc_area() for face in bm.faces if face.material_index == 0)
    if front_orientation > 0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
        bm.normal_update()
    assert sum(face.normal.y * face.calc_area() for face in bm.faces if face.material_index == 0) < 0, 'Front print must face outward'
    bm.to_mesh(mesh)
    bm.free()
    solid = obj.modifiers.new('Fabric thickness and open sewn rims', 'SOLIDIFY')
    solid.thickness = .006
    solid.offset = -1
    solid.material_offset = 3
    solid.material_offset_rim = 3
    bpy.ops.object.modifier_apply(modifier=solid.name)
    # Topology is triangulated for stable browser rendering and predictable budgets.
    tri = obj.modifiers.new('Portable triangulation', 'TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier=tri.name)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj['visualization'] = 'Original artwork on an authored cloth visualization; fit and fabric are not production measurements.'
    obj['artwork_source'] = item['frontCutout'] + ' / ' + item['backCutout']
    return obj


def aim(obj, point=(0, 0, 0)):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def enable_optix():
    pref = bpy.context.preferences.addons['cycles'].preferences
    pref.compute_device_type = 'OPTIX'
    pref.get_devices()
    for device in pref.devices:
        device.use = device.type == 'OPTIX'
    bpy.context.scene.cycles.device = 'GPU'


def studio(realm):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = opts.samples
    scene.cycles.use_denoising = True
    enable_optix()
    scene.render.film_transparent = True
    scene.render.resolution_x = opts.resolution
    scene.render.resolution_y = opts.resolution
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.world.color = (.18, .18, .18)
    scene.view_settings.view_transform = 'AgX'
    def light(name, loc, energy, size, color):
        data = bpy.data.lights.new(name, 'AREA')
        data.energy, data.shape, data.size, data.color = energy, 'DISK', size, color
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = loc
        aim(obj)
    light('Large warm atelier key', (-3, -4, 5), 600, 4, (1, .94, .85))
    light('Soft front fill', (3, -4, 1), 400, 3, (.86, .91, 1))
    light('Shoulder rim', (1.8, 2, 3), 850, 3, (1, .73, .66) if realm == 'demons' else (1, .94, .82))
    light('Back print softbox', (-3, 4, 2), 650, 4, (1, .95, .9))
    camera = bpy.data.objects.new('Studio camera', bpy.data.cameras.new('Studio camera'))
    scene.collection.objects.link(camera)
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 2.65
    scene.camera = camera
    return camera


def animate(obj):
    obj.rotation_mode = 'XYZ'
    for frame, angle in [(1, 0), (49, .014), (97, 0), (145, -.014), (193, 0)]:
        obj.rotation_euler = (angle * .3, angle * .45, angle)
        obj.keyframe_insert(data_path='rotation_euler', frame=frame, group='Gentle cloth sway')
    if obj.animation_data and obj.animation_data.action:
        obj.animation_data.action.name = 'Quiet hanging sway'
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = 193
    bpy.context.scene.render.fps = 24
    bpy.context.scene.frame_set(1)


OUTPUT.mkdir(parents=True, exist_ok=True)
(SOURCE / 'masters').mkdir(parents=True, exist_ok=True)
manifest_path = OUTPUT / 'manifest.json'
manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {'version': 1, 'orientation': '+Y up, front +Z, centered origin, approximately 2 units tall', 'products': {}}
for item in catalog:
    ident = item['id']
    print('BUILD_START', ident, flush=True)
    if opts.render_only:
        bpy.ops.wm.open_mainfile(filepath=str(SOURCE / 'masters' / f'{ident}.blend'))
        garment = bpy.data.objects['Garment']
        camera = bpy.context.scene.camera
        bpy.context.scene.render.resolution_x = opts.resolution
        bpy.context.scene.render.resolution_y = opts.resolution
        bpy.context.scene.cycles.samples = opts.samples
        enable_optix()
    else:
        bpy.ops.object.select_all(action='SELECT')
        bpy.ops.object.delete(use_global=False)
        # Remove previous packed images/materials from memory between independent exports.
        for collection in [bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.actions]:
            for block in list(collection):
                if block.users == 0:
                    collection.remove(block)
        shape = json.loads((ROOT / 'dist/assets/garment-shapes' / f'{ident}-front.json').read_text())
        garment = make_panels(item, shape)
        animate(garment)
        camera = studio(item['realm'])
    folder = OUTPUT / ident
    folder.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    garment.select_set(True)
    bpy.context.view_layer.objects.active = garment
    if not opts.render_only:
        bpy.ops.export_scene.gltf(filepath=str(folder / 'garment.glb'), export_format='GLB', use_selection=True, export_yup=True, export_animations=True, export_frame_range=True, export_image_format='JPEG', export_jpeg_quality=93, export_extras=True)
    camera.location = (0, -5, .06)
    aim(camera)
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / 'masters' / f'{ident}.blend'), compress=True)
    views = {'front': ((0, -5, .06), (0, 0, 0), 2.65), 'back': ((0, 5, .06), (0, 0, 0), 2.65), 'side': ((5, -.35, .1), (0, 0, 0), 2.65), 'three-quarter': ((2.8, -5, .65), (0, 0, 0), 2.65), 'detail': ((.2, -5, .17), (0, -.10, .10), 1.22)}
    if not opts.no_renders:
        for name, (location, target, zoom) in views.items():
            camera.location = location
            camera.data.ortho_scale = zoom
            aim(camera, target)
            bpy.context.scene.render.filepath = str(folder / f'{name}.png')
            bpy.ops.render.render(write_still=True)
            print('RENDER_DONE', ident, name, flush=True)
    triangles = len(garment.data.polygons)
    bounds = [list(v.co) for v in garment.data.vertices]
    base = f'/media/wardrobe/{ident}'
    manifest['products'][ident] = {'id': ident, 'title': item['title'], 'realm': item['realm'], 'model': base + '/garment.glb', 'renders': {name: base + '/' + name + '.webp' for name in views}, 'triangles': triangles, 'modelBytes': (folder / 'garment.glb').stat().st_size, 'animation': 'Quiet hanging sway', 'textureMaxDimension': 896, 'source': f'assets/3d/masters/{ident}.blend', 'artworkSources': [f"dist/{item['frontCutout']}", f"dist/{item['backCutout']}"], 'visualizationOnly': True}
    manifest_path.write_text(json.dumps(manifest, indent=2))
    print('BUILD_DONE', ident, 'triangles', triangles, flush=True)
