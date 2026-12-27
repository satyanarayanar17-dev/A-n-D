"""Build the A&D emblem sculpture: emblem.blend, emblem.glb and review renders.

    blender --background --factory-startup --python tools/blender/house/build-emblem.py -- [--geometry] [--export] [--mask] [--render front,gilt,lacquer,threequarter,feathers] [--samples 160]

--geometry re-runs emblem_geometry.py first (needs a Python with numpy, scipy, opencv, scikit-image:
set EMBLEM_PYTHON to it, default is the `python` on the PATH).
"""
import bpy, sys, os, json, math, subprocess
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
SRC = os.path.join(REPO, "assets", "3d", "house", "emblem")
REVIEW = os.path.join(REPO, "assets", "3d", "house", "review")
PUBLIC = os.path.join(REPO, "apps", "storefront", "public", "media", "house", "emblem")
PY = os.environ.get("EMBLEM_PYTHON", "python")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def opt(name, default=None):
    if name in argv:
        i = argv.index(name)
        return argv[i + 1] if i + 1 < len(argv) and not argv[i + 1].startswith("--") else True
    return default

if opt("--geometry") or not os.path.exists(os.path.join(SRC, "emblem-geometry.npz")):
    subprocess.check_call([PY, os.path.join(HERE, "emblem_geometry.py"), SRC])

data = np.load(os.path.join(SRC, "emblem-geometry.npz"), allow_pickle=True)
objs, empties = list(data["objs"]), data["empties"].item()
info = json.load(open(os.path.join(SRC, "emblem-geometry.json")))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

def g2b(p):               # glTF frame (x right, y up, z to viewer) -> Blender
    return Vector((p[0], -p[2], p[1]))

# ------------------------------------------------------------------ materials
LOOKS = {
    "ivory":    dict(color=(0.80, 0.765, 0.70), rough=0.62, metal=0.0, nstr=0.7),
    "gilt":     dict(color=(1.00, 0.72, 0.30), rough=0.30, metal=1.0, nstr=0.45),
    "lacquer":  dict(color=(0.38, 0.008, 0.022), rough=0.16, metal=0.0, nstr=0.25, coat=1.0),
    "membrane": dict(color=(0.20, 0.016, 0.028), rough=0.46, metal=0.0, nstr=0.9, coat=0.25),
}
_img = {}
def image(tex, kind):
    key = (tex, kind)
    if key not in _img:
        im = bpy.data.images.load(os.path.join(SRC, "textures", "emblem-%s-%s.png" % (tex, kind)))
        im.colorspace_settings.name = "Non-Color"
        _img[key] = im
    return _img[key]

def make_mat(name, look, tex):
    L = LOOKS[look]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*L["color"], 1)
    b.inputs["Metallic"].default_value = L["metal"]
    b.inputs["Roughness"].default_value = L["rough"]
    if L.get("coat"):
        b.inputs["Coat Weight"].default_value = L["coat"]
        b.inputs["Coat Roughness"].default_value = 0.04
    # ORM: occlusion (R, glTF only), roughness (G), metalness (B)
    orm = nt.nodes.new("ShaderNodeTexImage"); orm.image = image(tex, "orm")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(orm.outputs["Color"], sep.inputs["Color"])
    mr = nt.nodes.new("ShaderNodeMath"); mr.operation = "MULTIPLY"; mr.inputs[1].default_value = L["rough"]
    nt.links.new(sep.outputs["Green"], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs["Roughness"])
    mm = nt.nodes.new("ShaderNodeMath"); mm.operation = "MULTIPLY"; mm.inputs[1].default_value = L["metal"]
    nt.links.new(sep.outputs["Blue"], mm.inputs[0]); nt.links.new(mm.outputs[0], b.inputs["Metallic"])
    nimg = nt.nodes.new("ShaderNodeTexImage"); nimg.image = image(tex, "normal")
    nm = nt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = L["nstr"] * float(os.environ.get("EMBLEM_NSTR", 1))
    nt.links.new(nimg.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    # glTF occlusion: the exporter picks up a group called "glTF Material Output"
    grp = bpy.data.node_groups.get("glTF Material Output")
    if grp is None:
        grp = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        grp.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gn = nt.nodes.new("ShaderNodeGroup"); gn.node_tree = grp
    nt.links.new(sep.outputs["Red"], gn.inputs["Occlusion"])
    return m

_mats = {}
def mat(look, tex, exportname=False):
    key = (look, tex)
    if key not in _mats:
        _mats[key] = make_mat(look if exportname else "%s_%s" % (look, tex), look, tex)
    return _mats[key]

# ------------------------------------------------------------------ objects
nodes = {}
for name, e in empties.items():
    o = bpy.data.objects.new(name, None); o.empty_display_size = 0.1
    col.objects.link(o); nodes[name] = o
for name, e in empties.items():
    o = nodes[name]
    if e["parent"]:
        o.parent = nodes[e["parent"]]
    o.matrix_world = Matrix.Translation(g2b(e["origin"]))
bpy.context.view_layer.update()

DEFAULT = {}          # object -> exported material
tris_total = 0
for d in objs:
    V = np.asarray(d["verts"], float)
    Vb = np.c_[V[:, 0], -V[:, 2], V[:, 1]]
    origin = g2b(d["origin"])
    if d["ydir"] is not None:
        dx, dy, _ = d["ydir"]
        zax = Vector((dx, 0, dy)).normalized(); yax = Vector((0, 1, 0)); xax = yax.cross(zax)
        R = Matrix((xax, yax, zax)).transposed()
    else:
        R = Matrix.Identity(3)
    Rn = np.array(R)
    local = (Vb - np.array(origin)) @ Rn          # R^T (v - o)
    me = bpy.data.meshes.new(d["name"])
    F = np.asarray(d["faces"])
    me.from_pydata(local.tolist(), [], F.tolist())
    me.update()
    uv = me.uv_layers.new(name="UVMap")
    li = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", li)
    uv.data.foreach_set("uv", np.asarray(d["uv"], float)[li].reshape(-1))
    if d["flex"] is not None:
        fl = np.clip(np.asarray(d["flex"], float), 0, 1)
        ca = me.color_attributes.new("Flex", "FLOAT_COLOR", "POINT")
        ca.data.foreach_set("color", np.c_[fl, fl, fl, np.ones(len(fl))].reshape(-1))
        fa = me.attributes.new("_FLEX", "FLOAT", "POINT"); fa.data.foreach_set("value", fl)
        me.color_attributes.active_color = me.color_attributes["Flex"]
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(62))
    o = bpy.data.objects.new(d["name"], me)
    col.objects.link(o)
    o.parent = nodes[d["parent"]]
    M = R.to_4x4(); M.translation = origin
    o.matrix_world = M
    m = mat(d["mat"], d["tex"], exportname=True)
    me.materials.append(m)
    DEFAULT[o] = (d["mat"], d["tex"])
    nodes[d["name"]] = o
    tris_total += sum(len(p.vertices) - 2 for p in me.polygons)
bpy.context.view_layer.update()
print("EMBLEM triangles", tris_total)

def set_look(fn):
    for o, (look, tex) in DEFAULT.items():
        l = fn(o, look, tex)
        o.data.materials[0] = mat(l, tex, exportname=(l == look))

# ------------------------------------------------------------------ save + export
os.makedirs(PUBLIC, exist_ok=True); os.makedirs(REVIEW, exist_ok=True)
if opt("--export"):
    for im in bpy.data.images:
        im.pack()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SRC, "emblem.blend"), compress=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(PUBLIC, "emblem.glb"), export_format="GLB",
        export_image_format="WEBP", export_image_quality=90,
        export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
        export_apply=False, export_yup=True, export_texcoords=True, export_normals=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
        export_attributes=True, export_animations=False, export_cameras=False, export_lights=False)
    print("EXPORTED", os.path.getsize(os.path.join(PUBLIC, "emblem.glb")))

# ------------------------------------------------------------------ rendering
def cycles(samples, w, h, transparent=False):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"; prefs.get_devices()
    for dv in prefs.devices: dv.use = dv.type == "OPTIX"
    scene.cycles.device = "GPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = samples > 4
    scene.cycles.denoiser = "OPTIX"
    scene.cycles.use_adaptive_sampling = True
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX" if samples > 4 else "Standard"
    scene.view_settings.look = "AgX - Medium High Contrast" if samples > 4 else "None"

def camera(name, loc, target, lens=None, ortho=None):
    cd = bpy.data.cameras.new(name); o = bpy.data.objects.new(name, cd); col.objects.link(o)
    o.location = loc
    d = Vector(target) - Vector(loc)
    o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    if ortho: cd.type = "ORTHO"; cd.ortho_scale = ortho
    if lens: cd.lens = lens
    cd.clip_start = 0.05; cd.clip_end = 100
    scene.camera = o
    return o

if opt("--mask"):
    # orthographic front silhouettes, one per logo piece, in the SVG frame (594 x 430 at 4 px per unit)
    gx, gy = info["guard"]; U = info["unit"]
    cx, cz = (297 - gx) * U, -(215 - gy) * U
    camera("mask_cam", (cx, -6, cz), (cx, 0, cz), ortho=594 * U)
    cycles(1, 594 * 4, 430 * 4, transparent=True)
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.pixel_filter_type = "BOX"
    em = bpy.data.materials.new("mask_white"); em.use_nodes = True
    nt = em.node_tree; nt.nodes.clear()
    e = nt.nodes.new("ShaderNodeEmission"); out = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(e.outputs[0], out.inputs[0])
    world = bpy.data.worlds.new("w"); scene.world = world
    groups = {"dagger": [nodes["dagger"]],
              "angel-wing": [o for o in DEFAULT if o.parent == nodes["angel_wing"]],
              "demon-wing": [o for o in DEFAULT if o.parent == nodes["demon_wing"]]}
    for o in DEFAULT: o.data.materials[0] = em
    for piece, members in groups.items():
        for o in DEFAULT: o.hide_render = o not in members
        scene.render.filepath = os.path.join(SRC, "mask-render-%s.png" % piece)
        bpy.ops.render.render(write_still=True)
    for o in DEFAULT: o.hide_render = False
    set_look(lambda o, look, tex: look)

renders = opt("--render")
if renders:
    samples = int(opt("--samples", 160))
    world = bpy.data.worlds.new("black"); world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.004, 0.004, 0.005, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    scene.world = world
    def area(name, loc, target, size, power, color=(1, 1, 1), sizey=None):
        ld = bpy.data.lights.new(name, "AREA"); ld.energy = power; ld.color = color
        ld.shape = "RECTANGLE"; ld.size = size; ld.size_y = sizey or size
        o = bpy.data.objects.new(name, ld); col.objects.link(o); o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        return o
    area("key", (-3.2, -3.4, 3.6), (0, 0, 0.1), 2.6, 420, (1.0, 0.96, 0.90))
    area("rim", (3.6, 1.6, 1.4), (0.3, 0, 0), 1.6, 260, (0.85, 0.92, 1.0), 3.0)
    area("fill", (2.5, -4.5, -1.5), (0, 0, 0), 4.0, 30, (0.9, 0.93, 1.0))
    area("graze", (0.0, -0.9, 3.4), (0, 0.1, 0), 1.2, 90, (1.0, 0.97, 0.92), 3.2)
    gx, gy = info["guard"]; U = info["unit"]
    cx, cz = (297 - gx) * U, -(215 - gy) * U
    shots = {
        "front":        dict(cam=((cx, -9.0, cz), (cx, 0, cz), 85), size=(1600, 1200), look=lambda o, l, t: "ivory"),
        "gilt":         dict(cam=((cx, -9.0, cz), (cx, 0, cz), 85), size=(1600, 1200),
                             look=lambda o, l, t: "gilt" if l in ("ivory", "gilt") else l),
        "lacquer":      dict(cam=((cx, -9.0, cz), (cx, 0, cz), 85), size=(1600, 1200),
                             look=lambda o, l, t: {"ivory": "ivory", "gilt": "gilt"}.get(l, l)),
        "threequarter": dict(cam=((-3.6, -5.2, cz + 0.9), (cx - 0.1, 0, cz - 0.05), 60), size=(1600, 1200), look=lambda o, l, t: "ivory"),
        "feathers":     dict(cam=((-1.9, -2.3, 0.75), (-0.75, 0.05, 0.22), 70), size=(1600, 1100), look=lambda o, l, t: "ivory"),
        "left40":       dict(cam=((cx - 9.0 * 0.643, -9.0 * 0.766, cz), (cx, 0, cz), 85), size=(1400, 1050), look=lambda o, l, t: "gilt" if l in ("ivory", "gilt") else l),
        "right40":      dict(cam=((cx + 9.0 * 0.643, -9.0 * 0.766, cz), (cx, 0, cz), 85), size=(1400, 1050), look=lambda o, l, t: "gilt" if l in ("ivory", "gilt") else l),
        "barbs":        dict(cam=((-1.05, -1.6, 0.5), (-1.05, 0.1, 0.5), 80), size=(1400, 1000), look=lambda o, l, t: "gilt"),
        "membrane":     dict(cam=((1.9, -2.3, 0.75), (0.8, 0.05, 0.25), 70), size=(1600, 1100), look=lambda o, l, t: l),
    }
    for r in str(renders).split(","):
        s = shots[r]
        set_look(s["look"])
        camera("cam_" + r, s["cam"][0], s["cam"][1], lens=s["cam"][2])
        cycles(samples, *s["size"])
        scene.render.filepath = os.path.join(REVIEW, "emblem-%s.png" % r)
        bpy.ops.render.render(write_still=True)
        print("RENDERED", r)
    set_look(lambda o, look, tex: look)
