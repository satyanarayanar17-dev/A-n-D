"""Blender: clay contact sheet of a drape. blender -b --factory-startup -P preview.py -- in.npz out.png [views]"""
import bpy, sys, numpy as np, math
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
d = np.load(a[0]); out = a[1]; views = (a[2] if len(a) > 2 else 'front,tq,side,back').split(',')
bpy.ops.wm.read_factory_settings(use_empty=True)
P = d['p']; verts = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)
me = bpy.data.meshes.new('tee'); me.from_pydata(verts.tolist(), [], d['tris'].tolist()); me.shade_smooth()
ob = bpy.data.objects.new('tee', me); bpy.context.collection.objects.link(ob)
mod = ob.modifiers.new('s', 'SUBSURF'); mod.levels = mod.render_levels = 1
mat = bpy.data.materials.new('clay'); mat.use_nodes = True; b = mat.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (.36, .34, .32, 1); b.inputs['Roughness'].default_value = .85
if 'Sheen Weight' in b.inputs: b.inputs['Sheen Weight'].default_value = .25
me.materials.append(mat)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
for dev in pr.devices: dev.use = dev.type == 'OPTIX'
sc.cycles.device = 'GPU'; sc.cycles.samples = 48; sc.cycles.use_denoising = True
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .52, .56, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .35
def area(loc, size, power, col=(1, 1, 1)):
    l = bpy.data.lights.new('l', 'AREA'); l.size = size; l.energy = power; l.color = col
    o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = (Vector((0, 0, -.35)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(o)
area((-2.2, -1.6, 1.4), 1.0, 90, (1, .95, .88)); area((2.4, -1.2, .2), 1.6, 18, (.85, .92, 1)); area((.6, 2.2, 1.2), 1.2, 60)
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 1.0; co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); sc.camera = co
sc.render.resolution_x = 640; sc.render.resolution_y = 640; sc.render.film_transparent = False
import os
ang = dict(front=0, tq=35, side=90, back=180, tq2=-40)
files = []
for v in views:
    t = math.radians(ang[v]); c = Vector((0, 0, -.36))
    co.location = c + Vector((math.sin(t) * 4, -math.cos(t) * 4, .25)); co.rotation_euler = (c - co.location).to_track_quat('-Z', 'Y').to_euler()
    f = f'{out}.{v}.png'; sc.render.filepath = f; bpy.ops.render.render(write_still=True); files.append(f)
