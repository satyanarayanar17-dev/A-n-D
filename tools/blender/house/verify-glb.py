# Checks an exported room the way the site will use it: imports room.glb, shades every mesh as
# albedo x lightmap (no lights at all) from manifest.json and renders the plan cameras.
#   blender --background --factory-startup --python verify-glb.py -- <angels|demons> [size]
import bpy, sys, os, json, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
THEME = argv[0]; SIZE = argv[1] if len(argv) > 1 else '2048'
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
PUB = os.path.join(ROOT, 'apps/storefront/public')
D = os.path.join(PUB, 'media/house', THEME)
man = json.load(open(os.path.join(D, 'manifest.json')))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(D, 'room.glb'))
scene = bpy.context.scene
lmimg = {k: bpy.data.images.load(os.path.join(D, v['files'][SIZE])) for k, v in man['lightmaps'].items()}
missing = [o.name for o in scene.objects if o.type == 'MESH' and o.name not in man['meshes']]
print('meshes in glb but not in manifest:', missing)
for ob in scene.objects:
    if ob.type != 'MESH' or ob.name not in man['meshes']:
        continue
    info = man['meshes'][ob.name]
    uvs = [u.name for u in ob.data.uv_layers]
    assert len(uvs) >= 2, (ob.name, uvs)
    m = bpy.data.materials.new('v_' + ob.name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], out.inputs[0])
    mat = info['material']
    if mat in man['emissive']:
        e = man['emissive'][mat]
        em.inputs['Color'].default_value = (*e['color'], 1); em.inputs['Strength'].default_value = e['intensity']
    else:
        spec = man['materials'][mat]
        uvl = nt.nodes.new('ShaderNodeUVMap'); uvl.uv_map = uvs[1]
        lt = nt.nodes.new('ShaderNodeTexImage'); lt.image = lmimg[info['lightmap']]
        nt.links.new(uvl.outputs[0], lt.inputs[0])
        mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'
        nt.links.new(lt.outputs[0], mul.inputs[0])
        tint = spec['tint']
        metal = spec.get('metalness', 0)
        if 'textures' in spec:
            uvt = nt.nodes.new('ShaderNodeUVMap'); uvt.uv_map = uvs[0]
            mp = nt.nodes.new('ShaderNodeMapping'); s = 1 / spec['metresPerRepeat']; mp.inputs['Scale'].default_value = (s, s, s)
            ct = nt.nodes.new('ShaderNodeTexImage'); ct.image = bpy.data.images.load(PUB + spec['textures']['color'], check_existing=True)
            nt.links.new(uvt.outputs[0], mp.inputs[0]); nt.links.new(mp.outputs[0], ct.inputs[0])
            m2 = nt.nodes.new('ShaderNodeVectorMath'); m2.operation = 'MULTIPLY'
            nt.links.new(ct.outputs[0], m2.inputs[0]); m2.inputs[1].default_value = tint
            nt.links.new(m2.outputs[0], mul.inputs[1])
        else:
            mul.inputs[1].default_value = tint
        nt.links.new(mul.outputs[0], em.inputs['Color'])
        em.inputs['Strength'].default_value = info['range'] * (0.6 if metal else 1.0)
    ob.data.materials.clear(); ob.data.materials.append(m)
scene.render.engine = 'CYCLES'; scene.cycles.samples = 8; scene.cycles.use_denoising = False
try:
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
    for d in p.devices: d.use = d.type == 'OPTIX'
    scene.cycles.device = 'GPU'
except Exception as e: print(e)
scene.view_settings.view_transform = 'AgX'
try: scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass
scene.view_settings.exposure = 0.0
w = bpy.data.worlds.new('w'); scene.world = w; w.color = (0, 0, 0)
scene.render.resolution_x = 1120; scene.render.resolution_y = 630
scene.render.image_settings.file_format = 'JPEG'
cams = {'arrival': ((0, -6.2, 1.55), (0, 1.2, 1.75), 36), 'wardrobe': ((0, 5.6, 1.5), (0, 9.0, 1.62), 52), 'alcove': ((1.5, 4.2, 1.45), (4.35, 4.2, 1.52), 58)}
for n, (loc, tgt, fov) in cams.items():
    c = bpy.data.cameras.new(n); c.sensor_fit = 'VERTICAL'; c.angle_y = math.radians(fov)
    o = bpy.data.objects.new(n, c); scene.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = o
    scene.render.filepath = os.path.join(ROOT, 'assets/3d/house/review', f'{THEME}-lightmapped-{n}.jpg')
    bpy.ops.render.render(write_still=True)
print('VERIFIED', THEME)
