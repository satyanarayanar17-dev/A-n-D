"""Blender: ambient occlusion at every vertex, outside and inside. blender -b -P ao.py -- in.npz out.npz"""
import bpy, sys, numpy as np
a = sys.argv[sys.argv.index('--') + 1:]
d = np.load(a[0]); P = d['p']; T = d['tris']
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
for dev in pr.devices: dev.use = dev.type == 'OPTIX'
sc.cycles.device = 'GPU'; sc.cycles.samples = 256
w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = .5
out = {}
for name, tris in (('outer', T), ('inner', T[:, ::-1])):
    me = bpy.data.meshes.new(name); me.from_pydata(np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1).tolist(), [], tris.tolist()); me.shade_smooth()
    me.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color_index = 0; me.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    m = bpy.data.materials.new('m'); m.use_nodes = True; me.materials.append(m)
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    c = np.empty(len(P) * 4, np.float32); me.color_attributes['ao'].data.foreach_get('color', c); out[name] = c.reshape(-1, 4)[:, 0]
    print(name, 'ao', out[name].min(), out[name].mean(), out[name].max()); bpy.data.objects.remove(ob)
np.savez_compressed(a[1], **out)
