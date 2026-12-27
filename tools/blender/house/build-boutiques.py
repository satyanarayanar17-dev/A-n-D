# Builds the ANGELS and DEMONS boutiques (one parametric plan, two themes).
#
#   blender --background --factory-startup --python build-boutiques.py -- <angels|demons> <steps> [quick|final]
#
# steps (comma separated): render, bake, export, save
#   render : Cycles review renders into assets/3d/house/review/
#   bake   : lightmap UVs + Cycles DIFFUSE bake (light only) -> raw .npy in the scratch folder
#   export : room.glb (meshopt, two UV layers, no textures) + manifest-meshes.json in the scratch folder
#   save   : assets/3d/house/<theme>/room.blend
# Lightmap encoding and manifest.json are finished by encode-lightmaps.py (plain Python).
#
# Axes: three.js (x, y, z) = Blender (X, Z, -Y).  Everything below is in Blender coordinates, metres.
import bpy, bmesh, sys, os, json, math, random, time
T0 = time.time()


def stamp(msg):
    print(f'STAMP {time.time() - T0:7.1f}s {msg}', flush=True)

import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
THEME = argv[0]
STEPS = argv[1].split(',')
QUALITY = argv[2] if len(argv) > 2 else 'quick'
A = THEME == 'angels'
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
SCRATCH = os.environ.get('BOUTIQUE_SCRATCH', os.path.join(ROOT, '.local/house/boutiques'))
TEXDIR = os.path.join(ROOT, 'apps/storefront/public/media/house/textures')
OUTDIR = os.environ.get('BOUTIQUE_OUT') or os.path.join(ROOT, 'apps/storefront/public/media/house', THEME)
SRCDIR = os.path.join(ROOT, 'assets/3d/house', THEME)
REVIEW = os.path.join(ROOT, 'assets/3d/house/review')
for d in (OUTDIR, SRCDIR, REVIEW, SCRATCH):
    os.makedirs(d, exist_ok=True)
random.seed(7 if A else 11)

# ----------------------------------------------------------------------------- plan
XW = 4.2            # half width
YB = -7.5           # back wall (three z = +7.5)
YF = 9.0            # wardrobe face (three z = -9.0)
HC = 4.6            # ceiling crown
HS = 4.0 if A else 4.6   # wall height (Angels: vault springing)
BAYS = [-3.48 + 1.16 * i for i in range(7)]
BAY_W, BAY_Z0, BAY_SPRING, BAY_APEX = 1.0, 0.70, 2.15, 2.65
WD = 0.62           # wardrobe depth
RAIL_Z, RAIL_Y = 2.08, 9.28
WIN_Y = [-4.6, -2.4, -0.2]
PORTAL_Y, PORTAL_W, PORTAL_H, PORTAL_D = 4.2, 1.7, 3.1, 1.2
ALC_Y, ALC_R = 4.2, 1.6
ALC_X = XW + 0.1    # centre of the half-round recess
SLOT_W, SLOT_Y0, SLOT_Y1 = 0.8, -5.0, 7.0

# ----------------------------------------------------------------------------- materials
# tex: tile set in media/house/textures/<tex>-{color,normal,rough}.webp ; mpr: metres per repeat
if A:
    MATS = {
        'plaster':          dict(tex='room-plaster', mpr=2.4, tint=(0.97, 0.955, 0.93), rough=0.92),
        'limestone_honed':  dict(tex='room-limestone', mpr=3.0, tint=(0.97, 0.985, 1.0), rough=0.2),
        'travertine':       dict(tex='room-travertine', mpr=2.4, tint=(1.0, 0.98, 0.95), rough=0.5),
        'oak':              dict(tex='room-oak', mpr=1.3, tint=(1.0, 0.97, 0.92), rough=0.55),
        'brass':            dict(tex='room-metal', mpr=0.4, tint=(0.86, 0.66, 0.34), rough=0.32, metal=1.0),
        'linen':            dict(tex='room-linen', mpr=0.45, tint=(0.90, 0.86, 0.78), rough=0.95),
        'linen_sheer':      dict(tex='room-linen', mpr=0.45, tint=(0.97, 0.95, 0.90), rough=0.95, opacity=0.5),
        'cloth_a':          dict(tex='room-linen', mpr=0.35, tint=(0.95, 0.93, 0.88), rough=0.95),
        'cloth_b':          dict(tex='room-linen', mpr=0.35, tint=(0.80, 0.72, 0.60), rough=0.95),
        'cloth_c':          dict(tex='room-linen', mpr=0.35, tint=(0.70, 0.74, 0.70), rough=0.95),
        'ceramic':          dict(tex='room-plaster', mpr=0.9, tint=(0.78, 0.70, 0.60), rough=0.6),
        'branch':           dict(tint=(0.30, 0.21, 0.13), rough=0.8),
        'paper':            dict(tint=(0.88, 0.84, 0.76), rough=0.75),
        'shadow':           dict(tint=(0.05, 0.045, 0.04), rough=0.9),
        'grout':            dict(tint=(0.42, 0.38, 0.32), rough=0.85),
        'emit_daylight':    dict(emit=(0.97, 0.98, 1.0), intensity=5.0, noshadow=True),
        'emit_skylight':    dict(emit=(0.92, 0.96, 1.0), intensity=3.5),
        'emit_led':         dict(emit=(1.0, 0.76, 0.53), intensity=5.5),
        'mirror':           dict(tint=(0.92, 0.92, 0.92), rough=0.03, metal=1.0),
        'standin':          dict(tint=(0.45, 0.45, 0.45), rough=0.8),
        'emit_alcove':      dict(emit=(1.0, 0.80, 0.60), intensity=3.0),
        'emit_portal':      dict(emit=(0.72, 0.035, 0.05), intensity=2.0),
    }
    ROLE = dict(wall='plaster', wall2='plaster', flute='plaster', ceil='plaster', floor='limestone_honed',
                stone='travertine', wood='oak', back='linen', bayback='linen', wallend='plaster', metal='brass', drape='linen', seat='linen',
                sky='emit_daylight', slot='emit_skylight')
else:
    MATS = {
        'oak_charred':      dict(tex='room-oak-charred', mpr=1.3, tint=(0.44, 0.44, 0.45), rough=0.55),
        'plaster_bronze':   dict(tex='room-plaster', mpr=1.6, tint=(0.36, 0.285, 0.27), rough=0.8),
        'suede':            dict(tex='room-linen', mpr=0.45, tint=(0.40, 0.375, 0.355), rough=0.95),
        'basalt':           dict(tex='room-basalt', mpr=1.6, tint=(0.27, 0.265, 0.27), rough=0.6),
        'marble_black_honed': dict(tex='room-marble-black', mpr=3.6, tint=(1.0, 1.0, 1.0), rough=0.07),
        'marble_black':     dict(tex='room-marble-black', mpr=1.6, tint=(1.0, 1.0, 1.0), rough=0.3),
        'ceiling_black':    dict(tex='room-plaster', mpr=2.4, tint=(0.06, 0.055, 0.055), rough=0.9),
        'gunmetal':         dict(tex='room-metal', mpr=0.4, tint=(0.30, 0.29, 0.30), rough=0.38, metal=1.0),
        'velvet':           dict(tex='room-velvet', mpr=0.5, tint=(0.24, 0.016, 0.032), rough=0.9, sheen=1.0),
        'leather':          dict(tex='room-leather', mpr=0.6, tint=(0.20, 0.022, 0.03), rough=0.42),
        'cloth_a':          dict(tex='room-linen', mpr=0.35, tint=(0.05, 0.05, 0.055), rough=0.95),
        'cloth_b':          dict(tex='room-linen', mpr=0.35, tint=(0.16, 0.15, 0.15), rough=0.95),
        'cloth_c':          dict(tex='room-linen', mpr=0.35, tint=(0.36, 0.04, 0.06), rough=0.95),
        'ceramic':          dict(tex='room-plaster', mpr=0.9, tint=(0.05, 0.05, 0.05), rough=0.35),
        'paper':            dict(tint=(0.04, 0.04, 0.04), rough=0.7),
        'shadow':           dict(tint=(0.01, 0.01, 0.01), rough=0.9),
        'grout':            dict(tint=(0.012, 0.012, 0.012), rough=0.6),
        'emit_crimson':     dict(emit=(0.85, 0.012, 0.035), intensity=6.0),
        'emit_ember':       dict(emit=(1.0, 0.30, 0.07), intensity=30.0),
        'emit_led':         dict(emit=(1.0, 0.95, 0.88), intensity=8.0),
        'mirror':           dict(tint=(0.92, 0.92, 0.92), rough=0.03, metal=1.0),
        'standin':          dict(tint=(0.45, 0.45, 0.45), rough=0.8),
        'emit_alcove':      dict(emit=(1.0, 0.80, 0.60), intensity=12.0),
        'emit_spot':        dict(emit=(1.0, 0.88, 0.72), intensity=60.0),
        'emit_portal':      dict(emit=(1.0, 0.86, 0.64), intensity=4.0),
    }
    ROLE = dict(wall='basalt', wallend='oak_charred', wall2='basalt', flute='basalt', ceil='ceiling_black', floor='marble_black_honed',
                stone='marble_black', wood='oak_charred', back='suede', bayback='plaster_bronze', metal='gunmetal', drape='velvet',
                seat='leather', sky='emit_crimson', slot='emit_ember')
R = ROLE
_matcache = {}


def get_mat(name):
    if name in _matcache:
        return _matcache[name]
    base = name.split('@')[0]
    spec = MATS[base]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    out = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]
    if 'emit' in spec:
        bsdf.inputs['Base Color'].default_value = (0, 0, 0, 1)
        bsdf.inputs['Emission Color'].default_value = (*spec['emit'], 1)
        bsdf.inputs['Emission Strength'].default_value = spec['intensity']
        m.diffuse_color = (*spec['emit'], 1)
        if spec.get('noshadow'):
            lp = nt.nodes.new('ShaderNodeLightPath'); tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mix = nt.nodes.new('ShaderNodeMixShader')
            nt.links.new(lp.outputs['Is Shadow Ray'], mix.inputs[0])
            nt.links.new(bsdf.outputs[0], mix.inputs[1]); nt.links.new(tr.outputs[0], mix.inputs[2])
            nt.links.new(mix.outputs[0], out.inputs['Surface'])
    else:
        tint = spec.get('tint', (1, 1, 1))
        bsdf.inputs['Base Color'].default_value = (*tint, 1)
        bsdf.inputs['Roughness'].default_value = spec.get('rough', 0.6)
        bsdf.inputs['Metallic'].default_value = spec.get('metal', 0.0)
        if spec.get('sheen'):
            bsdf.inputs['Sheen Weight'].default_value = spec['sheen']
            bsdf.inputs['Sheen Tint'].default_value = (*tint, 1)
        m.diffuse_color = (*tint, 1)
        m.roughness = spec.get('rough', 0.6)
        m.metallic = spec.get('metal', 0.0)
        tex = spec.get('tex')
        cpath = os.path.join(TEXDIR, f'{tex}-color.webp') if tex else None
        if tex and os.path.exists(cpath):
            uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'Tile'
            mp = nt.nodes.new('ShaderNodeMapping')
            s = 1.0 / spec['mpr']
            mp.inputs['Scale'].default_value = (s, s, s)
            nt.links.new(uv.outputs['UV'], mp.inputs['Vector'])

            def img(kind, colorspace):
                n = nt.nodes.new('ShaderNodeTexImage')
                n.image = bpy.data.images.load(os.path.join(TEXDIR, f'{tex}-{kind}.webp'), check_existing=True)
                n.image.colorspace_settings.name = colorspace
                nt.links.new(mp.outputs['Vector'], n.inputs['Vector'])
                return n
            c = img('color', 'sRGB')
            mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'
            nt.links.new(c.outputs['Color'], mul.inputs[0])
            mul.inputs[1].default_value = tint
            nt.links.new(mul.outputs['Vector'], bsdf.inputs['Base Color'])
            if 'rough' in spec and spec.get('rough_tex', True):
                r = img('rough', 'Non-Color')
                # texture roughness re-centred on the specified value
                mr = nt.nodes.new('ShaderNodeMapRange')
                mr.inputs['To Min'].default_value = max(0.02, spec['rough'] - 0.12)
                mr.inputs['To Max'].default_value = min(1.0, spec['rough'] + 0.12)
                nt.links.new(r.outputs['Color'], mr.inputs['Value'])
                nt.links.new(mr.outputs['Result'], bsdf.inputs['Roughness'])
            nn = img('normal', 'Non-Color')
            nm = nt.nodes.new('ShaderNodeNormalMap'); nm.uv_map = 'Tile'
            nm.inputs['Strength'].default_value = spec.get('nstr', 0.7)
            nt.links.new(nn.outputs['Color'], nm.inputs['Color'])
            nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
        if 'opacity' in spec:
            tr = nt.nodes.new('ShaderNodeBsdfTransparent')
            mix = nt.nodes.new('ShaderNodeMixShader')
            mix.inputs[0].default_value = spec['opacity']
            nt.links.new(tr.outputs[0], mix.inputs[1])
            nt.links.new(bsdf.outputs[0], mix.inputs[2])
            nt.links.new(mix.outputs[0], out.inputs['Surface'])
    _matcache[name] = m
    return m


# ----------------------------------------------------------------------------- geometry helpers
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COL = scene.collection
OBJS = []


def new_obj(name, verts, faces, mat, lm, keep=None, lmscale=1.0, recalc=True, toward=None, away=None, unroll=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    me.uv_layers.new(name='Tile'); me.uv_layers.new(name='Light'); me.uv_layers.new(name='Unroll')
    if unroll is not None:
        ul = me.uv_layers['Unroll'].data
        for l in me.loops:
            ul[l.index].uv = unroll[l.vertex_index]
    ob = bpy.data.objects.new(name, me)
    COL.objects.link(ob)
    matname = mat if not keep else f'{mat}@{keep}'
    me.materials.append(get_mat(matname))
    ob['mat'] = mat; ob['lm'] = lm or ''; ob['keep'] = keep or ''; ob['lmscale'] = lmscale; ob['unr'] = 0 if unroll is None else 1
    bm = bmesh.new(); bm.from_mesh(me)
    if recalc:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if toward is not None or away is not None:
        p = Vector(toward if toward is not None else away)
        sgn = 1 if toward is not None else -1
        for f in bm.faces:
            if (p - f.calc_center_median()).dot(f.normal) * sgn < 0:
                f.normal_flip()
    bm.to_mesh(me); bm.free()
    OBJS.append(ob)
    return ob


def toward_fn(ob, fn):
    """flip faces so that normal . fn(center) > 0"""
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for f in bm.faces:
        if fn(f.calc_center_median()).dot(f.normal) < 0:
            f.normal_flip()
    bm.to_mesh(ob.data); bm.free()


def bevel(ob, w=0.004, segs=2, angle=35):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    lim = math.radians(angle)
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > lim]
    if edges:
        bmesh.ops.bevel(bm, geom=edges, offset=w, segments=segs, profile=0.5, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(ob.data); bm.free()
    return ob


def smooth(ob, angle=35):
    for pp in ob.data.polygons:
        pp.use_smooth = True
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(angle))
    except Exception as e:
        print('sharp', e)
    return ob


def cull(ob, fn):
    """delete faces for which fn(center, normal) is true"""
    bm = bmesh.new(); bm.from_mesh(ob.data)
    dead = [f for f in bm.faces if fn(f.calc_center_median(), f.normal)]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(ob.data); bm.free()
    return ob


def box(name, x0, x1, y0, y1, z0, z1, mat, lm, bev=0.004, segs=2, **kw):
    x0, x1 = min(x0, x1), max(x0, x1); y0, y1 = min(y0, y1), max(y0, y1); z0, z1 = min(z0, z1), max(z0, z1)
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = new_obj(name, v, f, mat, lm, **kw)
    if bev:
        bevel(ob, min(bev, 0.45 * min(x1 - x0, y1 - y0, z1 - z0)), segs)
    return ob


def P3(axis, a, p):
    if axis == 'Y':
        return (p[0], a, p[1])
    if axis == 'X':
        return (a, p[0], p[1])
    return (p[0], p[1], a)


def prism(name, pts, axis, a0, a1, mat, lm, caps=True, bev=0.0, **kw):
    n = len(pts)
    v = [P3(axis, a0, p) for p in pts] + [P3(axis, a1, p) for p in pts]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    if caps:
        f += [tuple(range(n)), tuple(range(n, 2 * n))]
    ob = new_obj(name, v, f, mat, lm, recalc=caps, **kw)
    if bev:
        bevel(ob, bev)
    return ob


def plane(name, corners, mat, lm, normal, **kw):
    ob = new_obj(name, corners, [tuple(range(len(corners)))], mat, lm, recalc=False, **kw)
    toward_fn(ob, lambda c: Vector(normal))
    return ob


def lathe(name, prof, cx, cy, mat, lm, segs=48, a0=0.0, a1=2 * math.pi, **kw):
    full = abs(a1 - a0 - 2 * math.pi) < 1e-6
    ns = segs if full else segs + 1
    v = []
    for (r, z) in prof:
        for i in range(ns):
            a = a0 + (a1 - a0) * i / segs
            v.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
    f = []
    for j in range(len(prof) - 1):
        for i in range(segs):
            i2 = (i + 1) % ns
            f.append((j * ns + i, j * ns + i2, (j + 1) * ns + i2, (j + 1) * ns + i))
    return new_obj(name, v, f, mat, lm, **kw)


def opening(style, w, z0, zs, zt, cx=0.0, n=20, cham=None):
    h = w / 2
    pts = [(cx - h, z0), (cx + h, z0), (cx + h, zs)]
    if style == 'round':
        for i in range(1, n):
            a = math.pi * i / n
            pts.append((cx + h * math.cos(a), zs + (zt - zs) * math.sin(a)))
    elif style == 'cham':
        c = cham if cham is not None else (zt - zs) * 0.56
        pts += [(cx + h - c, zt), (cx - h + c, zt)]
    else:
        pts[-1] = (cx + h, zt)
        pts.append((cx - h, zt))
        return pts
    pts.append((cx - h, zs))
    return pts


def boolean_cut(ob, cutters):
    bpy.context.view_layer.objects.active = ob
    for c in cutters:
        m = ob.modifiers.new('cut', 'BOOLEAN')
        m.operation = 'DIFFERENCE'; m.object = c; m.solver = 'EXACT'
        bpy.ops.object.modifier_apply(modifier=m.name)
    for c in cutters:
        OBJS.remove(c)
        bpy.data.objects.remove(c)


def flute_profile(length, pitch=0.09, depth=0.022, fillet=0.012, segs=6):
    n = max(1, round(length / pitch))
    p = length / n
    pts = []
    for i in range(n):
        s0 = i * p
        pts.append((s0, 0.0))
        pts.append((s0 + fillet / 2, 0.0))
        w = p - fillet
        for k in range(1, segs):
            t = k / segs
            pts.append((s0 + fillet / 2 + w * t, depth * math.sin(math.pi * t)))
        pts.append((s0 + p - fillet / 2, 0.0))
    pts.append((length, 0.0))
    return pts


def strip(name, line, z0, z1, mat, lm, **kw):
    """vertical surface extruded from a 2D polyline [(x, y)]"""
    n = len(line)
    v = [(x, y, z0) for x, y in line] + [(x, y, z1) for x, y in line]
    f = [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)]
    d = [0.0]
    for i in range(1, n):
        d.append(d[-1] + math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
    unroll = [(dd, z0) for dd in d] + [(dd, z1) for dd in d]     # one continuous island: arc length x height
    return new_obj(name, v, f, mat, lm, recalc=False, unroll=unroll, **kw)


def fluted_wall(name, x, sign, y0, y1, z0, z1, mat, lm, proud=0.03, **kw):
    """fluted panel on a wall at X = x whose room side is in direction sign (-1: room is at smaller x)"""
    prof = flute_profile(y1 - y0)
    xf = x + sign * proud
    line = [(x, y0)] + [(xf - sign * d, y0 + s) for s, d in prof] + [(x, y1)]
    ob = strip(name, line, z0, z1, mat, lm, **kw)
    toward_fn(ob, lambda c: Vector((sign, 0, 0)) if abs(c.y - y0) > 1e-4 and abs(c.y - y1) > 1e-4 else Vector((0, -1 if c.y < (y0 + y1) / 2 else 1, 0)))
    return ob


def curtain(name, p0, p1, z0, z1, mat, lm, amp=0.045, wl=0.12, rows=6, facing=(1, 0, 0), **kw):
    p0 = Vector(p0); p1 = Vector(p1)
    L = (p1 - p0).length
    d = (p1 - p0) / L
    nrm = Vector((-d.y, d.x))
    n = max(8, int(L / wl * 8))
    ph = random.random() * 6
    v = []
    for j in range(rows + 1):
        t = j / rows
        z = z0 + (z1 - z0) * t
        for i in range(n + 1):
            s = i / n
            a = amp * (1.0 - 0.35 * t) * (0.8 + 0.2 * math.sin(s * 9 + ph))
            off = a * math.sin(2 * math.pi * s * L / wl + ph + 0.25 * math.sin(t * 3 + s * 20))
            flare = 1.0 + 0.04 * (1 - t)
            q = p0 + d * (L * (0.5 + (s - 0.5) * flare)) + nrm * off
            v.append((q.x, q.y, z))
    f = []
    for j in range(rows):
        for i in range(n):
            a = j * (n + 1) + i
            f.append((a, a + 1, a + n + 2, a + n + 1))
    ob = new_obj(name, v, f, mat, lm, recalc=False, **kw)
    toward_fn(ob, lambda c: Vector((*facing,)))
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def cloth_hang(name, cx, cy, ztop, w, h, mat, lm, thick=0.022, axis='X', rot=0.0):
    """a hanging garment seen side-on: wavy solid panel, its width along `axis`"""
    nx, nz = 10, 8
    ph = random.random() * 6
    front, back = [], []
    for j in range(nz + 1):
        t = j / nz                       # 0 top .. 1 hem
        for i in range(nx + 1):
            s = i / nx - 0.5
            wid = w * (1.0 + 0.28 * max(0.0, 1 - t / 0.33)) if t < 0.33 else w * (1.0 + 0.03 * math.sin(t * 5 + ph))
            u = s * wid
            z = ztop - h * t - (abs(s) * 0.16 if j == 0 else 0) - (0.10 * max(0, abs(s) - 0.38) / 0.12 * max(0.0, 1 - t / 0.33) if t < 0.33 else 0)
            wave = 0.010 * t * math.sin(s * 15 + ph) + 0.004 * math.sin(s * 31 + ph * 2)
            edge = 1.0 - 0.6 * (abs(s) * 2) ** 6
            front.append((u, wave + thick / 2 * edge, z)); back.append((u, wave - thick / 2 * edge, z))
    cr, sr = math.cos(rot), math.sin(rot)

    def place(p):
        u, o, z = p
        if axis == 'X':
            lx, ly = u, o
        else:
            lx, ly = o, u
        return (cx + lx * cr - ly * sr, cy + lx * sr + ly * cr, z)
    v = [place(p) for p in front] + [place(p) for p in back]
    N = (nx + 1) * (nz + 1)
    f = []
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            f.append((a, a + 1, a + nx + 2, a + nx + 1))
            f.append((N + a, N + a + nx + 1, N + a + nx + 2, N + a + 1))
    for i in range(nx):
        f.append((i, i + 1, N + i + 1, N + i))
        a = nz * (nx + 1) + i
        f.append((a, a + 1, N + a + 1, N + a))
    for j in range(nz):
        a = j * (nx + 1); b = a + nx
        f.append((a, a + nx + 1, N + a + nx + 1, N + a))
        f.append((b, b + nx + 1, N + b + nx + 1, N + b))
    ob = new_obj(name, v, f, mat, lm)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def tube(name, pts, r0, r1, mat, lm, sides=5):
    v = []; f = []
    n = len(pts)
    for k, p in enumerate(pts):
        p = Vector(p)
        d = (Vector(pts[min(k + 1, n - 1)]) - Vector(pts[max(k - 1, 0)])).normalized()
        a = d.cross(Vector((0.3, 0.9, 0.1))).normalized(); b = d.cross(a)
        r = r0 + (r1 - r0) * k / (n - 1)
        for i in range(sides):
            t = 2 * math.pi * i / sides
            v.append(tuple(p + a * (r * math.cos(t)) + b * (r * math.sin(t))))
    for k in range(n - 1):
        for i in range(sides):
            i2 = (i + 1) % sides
            f.append((k * sides + i, k * sides + i2, (k + 1) * sides + i2, (k + 1) * sides + i))
    ob = new_obj(name, v, f, mat, lm, lmscale=0.5)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


LIGHTS = []   # for the manifest


def to3(v):
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


def area(name, loc, direction, sx, sy, energy, color, spread=math.pi, record=True):
    L = bpy.data.lights.new(name, 'AREA')
    L.shape = 'RECTANGLE'; L.size = sx; L.size_y = sy; L.energy = energy; L.color = color
    try:
        L.spread = spread
    except Exception:
        pass
    ob = bpy.data.objects.new(name, L); COL.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = Vector(direction).to_track_quat('-Z', 'Y').to_euler()
    if record:
        LIGHTS.append(dict(name=name, type='area', position=to3(loc), direction=to3(Vector(direction).normalized()),
                           size=[sx, sy], color=list(color), watts=energy))
    return ob


def spot(name, loc, target, energy, color, size=math.radians(60), blend=0.6, radius=0.04):
    L = bpy.data.lights.new(name, 'SPOT')
    L.energy = energy; L.color = color; L.spot_size = size; L.spot_blend = blend; L.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, L); COL.objects.link(ob)
    ob.location = loc
    d = Vector(target) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    LIGHTS.append(dict(name=name, type='spot', position=to3(loc), direction=to3(d.normalized()), target=to3(target),
                       angleDeg=round(math.degrees(size), 1), color=list(color), watts=energy))
    return ob


GARM = {}


def garment(key, ratio=None):
    """cloth from assets/3d/house/garment/hang-<key>.npz in Blender axes; origin = high point of the shoulder"""
    k = (key, ratio)
    if k in GARM:
        return GARM[k]
    d = np.load(os.path.join(ROOT, 'assets/3d/house/garment', f'hang-{key}.npz'))
    p = d['p'].astype(np.float64); t = d['tris'].astype(np.int64)
    v = np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=1)
    me = bpy.data.meshes.new(f'garment_{key}')
    me.from_pydata(v.tolist(), [], t.tolist()); me.update()
    if ratio:
        ob = bpy.data.objects.new('tmp_g', me); COL.objects.link(ob)
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = ratio
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me2 = bpy.data.meshes.new_from_object(ev)
        bpy.data.objects.remove(ob)
        v = np.array([x.co[:] for x in me2.vertices]); t = np.array([pp.vertices[:] for pp in me2.polygons])
        me = me2
    GARM[k] = (me, v, t)
    return GARM[k]


# ============================================================================= BUILD
ARCH, FIX, ALC = 'architecture', 'fixtures', 'alcove'
style = 'round' if A else 'cham'

# ---- floor
plane('floor_mirror', [(-XW, YB, 0), (XW, YB, 0), (XW, YF, 0), (-XW, YF, 0)], R['floor'], ARCH, (0, 0, 1), keep='floor_mirror')

# stone joints: slabs 1.4 x 2.75 m
JZ = 0.0015
for xj in (-3.5, -2.1, -0.7, 0.7, 2.1, 3.5):
    plane('joint', [(xj - 0.0015, YB, JZ), (xj + 0.0015, YB, JZ), (xj + 0.0015, YF, JZ), (xj - 0.0015, YF, JZ)], 'grout' if A else 'shadow', ARCH, (0, 0, 1), lmscale=0.35)
for k in range(1, 6):
    yj = YB + 2.75 * k
    plane('joint', [(-XW, yj - 0.0015, JZ), (XW, yj - 0.0015, JZ), (XW, yj + 0.0015, JZ), (-XW, yj + 0.0015, JZ)], 'grout' if A else 'shadow', ARCH, (0, 0, 1), lmscale=0.35)

# ---- left wall (x = -4.2), 0.5 thick, with the three openings and the doorway
WT = 0.5
lw = box('wall_left', -XW - WT, -XW, YB, YF, 0, HS, R['wall'], ARCH, bev=0)
cut = []
for i, wy in enumerate(WIN_Y):
    if A:
        pr = opening('round', 1.3, 0.4, 3.05, 3.7, cx=wy, n=64)
    else:
        pr = opening('rect', 0.28, 0.5, 0, 4.1, cx=wy)
    cut.append(prism(f'cut_w{i}', pr, 'X', -XW - WT - 0.1, -XW + 0.1, 'shadow', None))
if A:
    ppr = opening('round', PORTAL_W, -0.05, PORTAL_H - PORTAL_W / 2, PORTAL_H, cx=PORTAL_Y, n=64)
else:
    ppr = opening('cham', PORTAL_W, -0.05, PORTAL_H - 0.22, PORTAL_H, cx=PORTAL_Y, cham=0.22)
cut.append(prism('cut_portal', ppr, 'X', -XW - WT - 0.1, -XW + 0.1, 'shadow', None))
boolean_cut(lw, cut)
cull(lw, lambda c, n: c.x < -XW - WT + 1e-3 or c.z < 1e-3 or c.z > HS - 1e-3 or c.y < YB + 1e-3 or c.y > YF - 1e-3)
bevel(lw, 0.006, 2, 50)
smooth(lw)

# doorway: stepped reveal, a short passage, and light coming round the corner from a side pocket.
# portal_glow is the lit plane that closes that pocket (it faces +Y, out of direct sight from the room).
STEP = 0.12
X1, X2, X3 = -XW - WT, -XW - WT - 0.28, -XW - PORTAL_D
if A:
    ppi = opening('round', PORTAL_W - 2 * STEP, 0.0, PORTAL_H - PORTAL_W / 2, PORTAL_H - STEP, cx=PORTAL_Y, n=64)
    PZH = PORTAL_H - PORTAL_W / 2
else:
    ppi = opening('cham', PORTAL_W - 2 * STEP, 0.0, PORTAL_H - 0.22 - STEP * 0.4, PORTAL_H - STEP, cx=PORTAL_Y, cham=0.19)
    PZH = PORTAL_H - 0.22 - STEP * 0.4
ppr2 = [(y, max(z, 0.0)) for y, z in ppr]
npp = len(ppr2)
sv = [(X1, y, z) for y, z in ppr2] + [(X1, y, z) for y, z in ppi]
sf = [(k, k + 1, npp + k + 1, npp + k) for k in range(1, npp - 1)] + [(npp - 1, 0, npp, 2 * npp - 1)]
stp = new_obj('portal_step', sv, sf, R['wall'], ARCH, recalc=False)
toward_fn(stp, lambda c: Vector((1, 0, 0)))
YJ = PORTAL_Y - (PORTAL_W - 2 * STEP) / 2
for (xa, xb, side_open) in ((X1 + 0.001, X2, False), (X2, X3, True)):
    tun = prism('portal_passage', ppi, 'X', xb, xa, R['wall'], ARCH, caps=False)
    toward_fn(tun, lambda c: Vector((0, PORTAL_Y - c.y, 1.4 - c.z)))
    cull(tun, lambda c, n, so=side_open: c.z < 1e-3 or (so and c.y < YJ + 1e-3 and abs(n.y) > 0.9))
    smooth(tun)
pe = new_obj('portal_end', [(X3, y, z) for y, z in ppi], [tuple(range(npp))], R['wall'], ARCH, recalc=False)
toward_fn(pe, lambda c: Vector((1, 0, 0)))
YP = YJ - 0.75
plane('pocket_top', [(X3, YJ, PZH), (X2, YJ, PZH), (X2, YP, PZH), (X3, YP, PZH)], R['wall'], ARCH, (0, 0, -1))
plane('pocket_far', [(X3, YJ, 0), (X3, YP, 0), (X3, YP, PZH), (X3, YJ, PZH)], R['wall'], ARCH, (1, 0, 0))
plane('pocket_near', [(X2, YJ, 0), (X2, YP, 0), (X2, YP, PZH), (X2, YJ, PZH)], R['wall'], ARCH, (-1, 0, 0))
plane('portal_floor', [(X3, PORTAL_Y - PORTAL_W / 2, 0), (-XW, PORTAL_Y - PORTAL_W / 2, 0),
                       (-XW, PORTAL_Y + PORTAL_W / 2, 0), (X3, PORTAL_Y + PORTAL_W / 2, 0)], R['stone'], ARCH, (0, 0, 1))
plane('pocket_floor', [(X3, YP, 0), (X2, YP, 0), (X2, PORTAL_Y - PORTAL_W / 2, 0), (X3, PORTAL_Y - PORTAL_W / 2, 0)], R['stone'], ARCH, (0, 0, 1))
plane('portal_glow', [(X3, YP, 0), (X2, YP, 0), (X2, YP, PZH), (X3, YP, PZH)], 'emit_portal', ARCH, (0, 1, 0), keep='portal_glow', lmscale=0.3)
area('L_portal', ((X2 + X3) / 2, YP + 0.04, PZH * 0.5), (0, 1, 0), abs(X3 - X2) - 0.06, PZH * 0.85, 13 if A else 45, MATS['emit_portal']['emit'])

# window dressing
for i, wy in enumerate(WIN_Y):
    if A:
        sk = new_obj(f'sky{i}', [(-XW - WT + 0.02, y, z) for y, z in opening('round', 1.5, 0.3, 3.05, 3.8, cx=wy, n=16)],
                     [tuple(range(19))], 'emit_daylight', ARCH, recalc=False, lmscale=0.3)
        toward_fn(sk, lambda c: Vector((1, 0, 0)))
        sk.visible_shadow = False
        # slim bronze frame: mullion + transoms
        xf = -XW - WT + 0.12
        box(f'win_mull{i}', xf - 0.02, xf + 0.02, wy - 0.014, wy + 0.014, 0.4, 3.7, 'brass', ARCH, bev=0.002, segs=1, lmscale=0.5)
        for zt in (1.45, 2.5):
            box(f'win_tr{i}', xf - 0.02, xf + 0.02, wy - 0.65, wy + 0.65, zt - 0.014, zt + 0.014, 'brass', ARCH, bev=0.002, segs=1, lmscale=0.5)
        box(f'win_sill{i}', -XW - WT, -XW + 0.03, wy - 0.69, wy + 0.69, 0.37, 0.404, R['stone'], ARCH, bev=0.004)
    else:
        plane(f'slotlight{i}', [(-XW - 0.22, wy - 0.15, 0.48), (-XW - 0.22, wy + 0.15, 0.48), (-XW - 0.22, wy + 0.15, 4.12), (-XW - 0.22, wy - 0.15, 4.12)],
              'emit_crimson', ARCH, (1, 0, 0), lmscale=0.3)

# ---- right wall (x = +4.2) with the alcove opening
rw = box('wall_right', XW, XW + 0.1, YB, YF, 0, HS, R['wall2'], ARCH, bev=0)
if A:
    apr = opening('round', 2 * ALC_R, -0.05, 1.7, 3.3, cx=ALC_Y, n=64)
else:
    apr = opening('cham', 2 * ALC_R, -0.05, 2.65, 3.3, cx=ALC_Y, cham=0.65)
boolean_cut(rw, [prism('cut_alc', apr, 'X', XW - 0.1, XW + 0.2, 'shadow', None)])
cull(rw, lambda c, n: c.x > XW + 0.1 - 1e-3 or c.z < 1e-3 or c.z > HS - 1e-3 or c.y < YB + 1e-3 or c.y > YF - 1e-3)
bevel(rw, 0.006, 2, 50)
smooth(rw)

# fitting alcove: fluted half-round recess, a little wider than its opening so the wall forms a lip
# that hides the light; Angels closes it with a half dome, Demons runs it up out of sight.
RA = ALC_R + 0.08
ZS = 1.7 if A else 4.5
arc_len = math.pi * RA
fl = flute_profile(arc_len, pitch=0.105, depth=0.026, fillet=0.014, segs=6)
line = []
for s_, d in fl:
    a = -math.pi / 2 + s_ / RA
    r = RA + d
    line.append((ALC_X + r * math.cos(a), ALC_Y + r * math.sin(a)))
alc = strip('alcove_wall', line, 0, ZS, R['flute'], ALC, keep='alcove_wall', lmscale=1.0 if A else 1.5)
toward_fn(alc, lambda c: Vector((ALC_X - c.x, ALC_Y - c.y, 0)))
def half(rad, n=32, rev=False):
    pts = [(ALC_X + rad * math.cos(-math.pi / 2 + math.pi * i / n), ALC_Y + rad * math.sin(-math.pi / 2 + math.pi * i / n)) for i in range(n + 1)]
    return pts[::-1] if rev else pts
new_obj('alcove_floor', [(x, y, 0) for x, y in half(RA + 0.03)], [tuple(range(33))], R['stone'], ALC, recalc=False, away=(ALC_X, ALC_Y, -5), lmscale=1.0 if A else 0.6)
if A:
    nphi, na = 20, 64
    dv = []
    for j in range(nphi + 1):
        ph = math.radians(89.8) * j / nphi
        for i in range(na + 1):
            a = -math.pi / 2 + math.pi * i / na
            dv.append((ALC_X + (RA - 0.004) * math.cos(ph) * math.cos(a), ALC_Y + (RA - 0.004) * math.cos(ph) * math.sin(a), ZS + (RA - 0.004) * math.sin(ph)))
    df = [(j * (na + 1) + i, j * (na + 1) + i + 1, (j + 1) * (na + 1) + i + 1, (j + 1) * (na + 1) + i) for j in range(nphi) for i in range(na)]
    dome = new_obj('alcove_dome', dv, df, 'plaster', ALC, recalc=False)
    toward_fn(dome, lambda c: Vector((ALC_X - c.x, ALC_Y - c.y, ZS - c.z)))
    for pp in dome.data.polygons:
        pp.use_smooth = True
    rg = [(x, y, ZS) for x, y in half(RA - 0.012)] + [(x, y, ZS) for x, y in half(RA + 0.03, rev=True)]
    new_obj('alcove_ledge', rg, [tuple(range(66))], 'plaster', ALC, recalc=False, away=(ALC_X, ALC_Y, 9), lmscale=0.5)
    lo = opening('round', 2 * RA, 0.0, 1.7, 1.7 + RA, cx=ALC_Y, n=64)
    li = opening('round', 2 * ALC_R, 0.0, 1.7, 3.3, cx=ALC_Y, n=64)
else:
    new_obj('alcove_top', [(x, y, ZS) for x, y in half(RA + 0.03)], [tuple(range(33))], 'shadow', ALC, recalc=False, away=(ALC_X, ALC_Y, 9), lmscale=0.3)
    lo = opening('cham', 2 * RA, 0.0, 2.65, 3.3 + 0.08, cx=ALC_Y, cham=0.65)
    li = opening('cham', 2 * ALC_R, 0.0, 2.65, 3.3, cx=ALC_Y, cham=0.65)
    plane('alcove_lintel_back', [(ALC_X, ALC_Y - RA, 3.38), (ALC_X, ALC_Y + RA, 3.38), (ALC_X, ALC_Y + RA, ZS), (ALC_X, ALC_Y - RA, ZS)], 'shadow', ALC, (1, 0, 0), lmscale=0.3)
    for sy in (-1, 1):
        plane('alcove_corner_back', [(ALC_X, ALC_Y + sy * RA, 2.65), (ALC_X, ALC_Y + sy * RA, 3.38), (ALC_X, ALC_Y + sy * (RA - 0.65), 3.38)], 'shadow', ALC, (1, 0, 0), lmscale=0.3)
# back of the lip: the hidden light
nl_ = len(lo)
lv = [(ALC_X + 0.001, y, z) for y, z in lo] + [(ALC_X + 0.001, y, z) for y, z in li]
lf = [(k, k + 1, nl_ + k + 1, nl_ + k) for k in range(1, nl_ - 1)] + [(nl_ - 1, 0, nl_, 2 * nl_ - 1)]
lipb = new_obj('alcove_lip_light', lv, lf, 'emit_alcove', ALC, recalc=False, lmscale=0.3)
toward_fn(lipb, lambda c: Vector((1, 0, 0)))
lathe('alcove_step', [(0.0, 0.10), (0.82, 0.10), (0.845, 0.094), (0.85, 0.085), (0.85, 0.012), (0.83, 0.012), (0.83, 0.0)], XW + 0.15, ALC_Y, R['stone'], ALC, segs=64)
if A:
    for k in range(7):
        th = math.radians(18 + 24 * k)
        loc = (ALC_X + 0.12, ALC_Y + (ALC_R - 0.16) * math.cos(th), 1.7 + (ALC_R - 0.16) * math.sin(th))
        area(f'L_alcove{k}', loc, (ALC_X + 1.3 - loc[0], ALC_Y - loc[1], 1.5 - loc[2]), 0.45, 0.05, 7, MATS['emit_alcove']['emit'], record=(k == 3))
    for sy in (-1, 1):
        area(f'L_alcove_j{sy}', (ALC_X + 0.03, ALC_Y + sy * (ALC_R + 0.04), 0.9), (1, -sy * 0.6, 0), 0.05, 1.5, 4.5, MATS['emit_alcove']['emit'], record=False)
else:
    for k, yy in enumerate((-1.0, 0.0, 1.0)):
        area(f'L_alcove{k}', (ALC_X + 0.04, ALC_Y + yy, 3.65), (1, 0, -0.75), 0.7, 0.07, 17, MATS['emit_alcove']['emit'], record=(k == 1))
    for sy in (-1, 1):
        area(f'L_alcove_j{sy}', (ALC_X + 0.03, ALC_Y + sy * (ALC_R + 0.04), 1.3), (1, -sy * 0.6, 0), 0.05, 2.3, 5, MATS['emit_alcove']['emit'], record=False)

# ---- back wall, end wall over the wardrobe, ceiling
def lunette(z0):
    if not A:
        return [(-XW, z0), (XW, z0), (XW, HC), (-XW, HC)]
    Rv = (XW * XW + (HC - HS) ** 2) / (2 * (HC - HS))
    pts = [(-XW, z0), (XW, z0)]
    for i in range(33):
        x = XW - 2 * XW * i / 32
        pts.append((x, HC - Rv + math.sqrt(Rv * Rv - x * x)))
    return pts


bw = prism('wall_back', lunette(0), 'Y', YB - 0.1, YB, R['wallend'], ARCH, lmscale=0.6)
cull(bw, lambda c, n: n.y < 0.5)
ew = prism('wall_end', lunette(3.07), 'Y', YF, YF + 0.1, R['wallend'], ARCH)
cull(ew, lambda c, n: n.y > -0.5)

if A:
    Rv = (XW * XW + (HC - HS) ** 2) / (2 * (HC - HS))
    xs = sorted(set([-XW + 2 * XW * i / 36 for i in range(37)] + [-SLOT_W / 2, SLOT_W / 2]))
    ys = [YB, SLOT_Y0, SLOT_Y1, YF]
    v = [(x, y, HC - Rv + math.sqrt(Rv * Rv - x * x)) for y in ys for x in xs]
    f = []
    nx = len(xs)
    for j in range(3):
        for i in range(nx - 1):
            xm = (xs[i] + xs[i + 1]) / 2
            if j == 1 and abs(xm) < SLOT_W / 2:
                continue
            f.append((j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i))
    ce = new_obj('ceiling', v, f, R['ceil'], ARCH, recalc=False, lmscale=0.7)
    toward_fn(ce, lambda c: Vector((0, 0, -1)))
    for p in ce.data.polygons:
        p.use_smooth = True
    zt = 5.25
    zb = HC - Rv + math.sqrt(Rv * Rv - 0.16) - 0.002
    sl = [(-SLOT_W / 2, SLOT_Y0), (SLOT_W / 2, SLOT_Y0), (SLOT_W / 2, SLOT_Y1), (-SLOT_W / 2, SLOT_Y1)]
    sr = prism('slot_reveal', sl, 'Z', zb, zt, R['ceil'], ARCH, caps=False)
    toward_fn(sr, lambda c: Vector((-c.x, (SLOT_Y0 + SLOT_Y1) / 2 - c.y, 0)) if abs(c.x) > 0.39 else Vector((0, (SLOT_Y0 + SLOT_Y1) / 2 - c.y, 0)))
    plane('slot_sky', [(x, y, zt) for x, y in sl], 'emit_skylight', ARCH, (0, 0, -1), lmscale=0.3)
    # transverse plaster ribs
    def zv(x):
        return HC - Rv + math.sqrt(Rv * Rv - x * x)
    for yc in (-5.7, -3.5, -1.3, 0.9, 3.1, 5.3, 7.5):
        for (xa, xb) in ((-XW + 0.05, -SLOT_W / 2), (SLOT_W / 2, XW - 0.05)):
            n = 14; hw = 0.11; dp = 0.055
            v = []; f = []
            for k in range(n + 1):
                x = xa + (xb - xa) * k / n
                v += [(x, yc - hw, zv(x) + 0.01), (x, yc - hw, zv(x) - dp), (x, yc + hw, zv(x) - dp), (x, yc + hw, zv(x) + 0.01)]
            for k in range(n):
                a = 4 * k
                f += [(a, a + 4, a + 5, a + 1), (a + 1, a + 5, a + 6, a + 2), (a + 2, a + 6, a + 7, a + 3)]
            f += [(0, 1, 2, 3), (4 * n, 4 * n + 1, 4 * n + 2, 4 * n + 3)]
            rb = new_obj('rib', v, f, R['ceil'], ARCH, recalc=False, lmscale=1.6)
            toward_fn(rb, lambda c, yc=yc, xa=xa, xb=xb: Vector((0, 0, -1)) if abs(c.y - yc) < hw - 0.01 and xa + 0.01 < c.x < xb - 0.01 else (Vector((0, c.y - yc, 0)) if abs(c.y - yc) > hw - 0.01 else Vector((c.x - (xa + xb) / 2, 0, 0))))
    # plaster cornice at the springing
    for sx in (-1, 1):
        box(f'cornice{sx}', sx * XW, sx * (XW - 0.05), YB, YF, HS - 0.09, HS - 0.03, R['wall'], ARCH, bev=0, lmscale=1.6)
else:
    plane('ceiling', [(-XW, YB, HC), (XW, YB, HC), (XW, YF, HC), (-XW, YF, HC)], 'ceiling_black', ARCH, (0, 0, -1), lmscale=0.5)
    y = YB + 0.09
    k = 0
    while y < YF - 0.05:
        inslot = SLOT_Y0 < y < SLOT_Y1
        spans = [(-XW, -SLOT_W / 2 - 0.04), (SLOT_W / 2 + 0.04, XW)] if inslot else [(-XW, XW)]
        for (xa, xb) in spans:
            box(f'slat{k}', xa, xb, y - 0.025, y + 0.025, 4.26, 4.40, 'oak_charred', ARCH, bev=0, lmscale=0.3)
            k += 1
        y += 0.15
    for sx in (-1, 1):
        box(f'slot_fascia{sx}', sx * (SLOT_W / 2), sx * (SLOT_W / 2 + 0.04), SLOT_Y0, SLOT_Y1, 4.22, HC, 'gunmetal', ARCH, bev=0.003, segs=1, lmscale=0.5)
    for yy in (SLOT_Y0, SLOT_Y1):
        box(f'slot_end{yy}', -SLOT_W / 2 - 0.04, SLOT_W / 2 + 0.04, yy - 0.02, yy + 0.02, 4.22, HC, 'gunmetal', ARCH, bev=0, lmscale=0.5)
    box('ember_line', -0.035, 0.035, SLOT_Y0 + 0.1, SLOT_Y1 - 0.1, HC - 0.03, HC - 0.005, 'emit_ember', ARCH, bev=0, lmscale=0.3)

# ---- skirting
SK = R['stone']
for (ya, yb) in ((YB, PORTAL_Y - PORTAL_W / 2), (PORTAL_Y + PORTAL_W / 2, YF)):
    box('skirt_l', -XW, -XW + 0.014, ya, yb, 0, 0.10, SK, ARCH, bev=0.003, segs=1, lmscale=0.7)
for (ya, yb) in ((YB, ALC_Y - ALC_R), (ALC_Y + ALC_R, YF)):
    box('skirt_r', XW, XW - 0.014, ya, yb, 0, 0.10, SK, ARCH, bev=0.003, segs=1, lmscale=0.7)
box('skirt_b', -XW, XW, YB, YB + 0.014, 0, 0.10, SK, ARCH, bev=0.003, segs=1, lmscale=0.7)

# ---- fluted stone on the right wall (Demons) / plain plaster piers (Angels)
SH_Y0, SH_Y1 = -6.0, -2.2      # shelves
RL_Y0, RL_Y1 = -1.8, 1.8       # long rail
if not A:
    for (ya, yb, za, zb) in ((YB, SH_Y0 - 0.06, 0.10, HS), (SH_Y0 - 0.06, RL_Y1 + 0.06, 2.80, HS), (RL_Y1 + 0.06, ALC_Y - ALC_R - 0.02, 0.10, HS),
                             (ALC_Y + ALC_R + 0.02, YF, 0.10, HS)):
        fluted_wall('flutes', XW, -1, ya, yb, za, zb, 'basalt', ARCH)
    # fluted stone piers between the light slots on the left wall
    for (ya, yb) in ((YB, WIN_Y[0] - 0.45), (WIN_Y[0] + 0.45, WIN_Y[1] - 0.45), (WIN_Y[1] + 0.45, WIN_Y[2] - 0.45)):
        fluted_wall('flutes_l', -XW, 1, ya, yb, 0.10, HS, 'basalt', ARCH)

# ============================================================================= WARDROBE
WOOD, MET = R['wood'], R['metal']
ZTOP = 3.0
ff = box('wr_face', -XW, XW, YF, YF + 0.04, BAY_Z0, ZTOP, WOOD, FIX, bev=0)
cut = []
for i, bx in enumerate(BAYS):
    pr = opening(style, BAY_W, BAY_Z0 - 0.05, BAY_SPRING, BAY_APEX, cx=bx, n=48)
    cut.append(prism(f'cut_bay{i}', pr, 'Y', YF - 0.1, YF + 0.2, 'shadow', None))
boolean_cut(ff, cut)
cull(ff, lambda c, n: c.y > YF + 0.04 - 1e-4 or c.z > ZTOP - 1e-4 or c.z < BAY_Z0 + 1e-4 or abs(c.x) > XW - 1e-4)
smooth(ff)      # no chamfer here: the metal lip below covers the arris (two overlapping strips z-fought)
YBK = YF + WD - 0.04
for i, bx in enumerate(BAYS):
    pr = opening(style, BAY_W + 0.05, BAY_Z0, BAY_SPRING, BAY_APEX + 0.025, cx=bx, n=48)
    inn = prism(f'bay_in{i}', pr, 'Y', YF + 0.04, YBK, WOOD, FIX, caps=False, lmscale=1.5)
    toward_fn(inn, lambda c, bx=bx: Vector((bx - c.x, 0, 1.6 - c.z)) if c.z > BAY_Z0 + 0.01 else Vector((0, 0, 1)))
    smooth(inn)
    bk = new_obj(f'bay_back_{i + 1}', [(x, YBK, z) for x, z in pr], [tuple(range(len(pr)))], R['bayback'], FIX, keep=f'bay_back_{i + 1}', recalc=False, lmscale=2.0)
    toward_fn(bk, lambda c: Vector((0, -1, 0)))
    # metal inlay lining the opening
    po = opening(style, BAY_W + 0.036, BAY_Z0, BAY_SPRING, BAY_APEX + 0.018, cx=bx, n=48)
    pi_ = opening(style, BAY_W - 0.002, BAY_Z0, BAY_SPRING, BAY_APEX - 0.001, cx=bx, n=48)
    npo = len(po)
    TP = 0.003
    tv = [(x, YF - TP, z) for x, z in po] + [(x, YF - TP, z) for x, z in pi_] + [(x, YF + 0.0005, z) for x, z in po] + [(x, YF + 0.0005, z) for x, z in pi_]
    segs_ = [(k, k + 1) for k in range(1, npo - 1)] + [(npo - 1, 0)]
    tf = []
    for (a_, b_) in segs_:
        tf += [(a_, b_, npo + b_, npo + a_), (a_, b_, 2 * npo + b_, 2 * npo + a_), (npo + a_, npo + b_, 3 * npo + b_, 3 * npo + a_)]
    tr_ = new_obj(f'bay_trim{i}', tv, tf, MET, FIX, recalc=True, lmscale=2.0)
    bm_ = bmesh.new(); bm_.from_mesh(tr_.data)
    if sum(f_.normal.y for f_ in bm_.faces if abs(f_.normal.y) > 0.9) > 0:
        for f_ in bm_.faces:
            f_.normal_flip()
    bm_.to_mesh(tr_.data); bm_.free()
    smooth(tr_)
    # rail with two rosettes
    rail = lathe(f'rail{i}', [(0.012, -0.525), (0.012, 0.525)], 0, 0, MET, FIX, segs=12, lmscale=0.6)
    for vv in rail.data.vertices:
        x, y, z = vv.co
        vv.co = (bx + z, RAIL_Y + x, RAIL_Z + y)
    for p in rail.data.polygons:
        p.use_smooth = True
    for sx in (-1, 1):
        box(f'rosette{i}', bx + sx * 0.525, bx + sx * 0.512, RAIL_Y - 0.024, RAIL_Y + 0.024, RAIL_Z - 0.024, RAIL_Z + 0.024, MET, FIX, bev=0.004, segs=1, lmscale=0.6)
        # concealed LED strips behind the face-frame lip
        xs_ = bx + sx * (BAY_W / 2 + 0.021)
        plane(f'led{i}', [(xs_, YF + 0.045, BAY_Z0 + 0.03), (xs_, YF + 0.057, BAY_Z0 + 0.03), (xs_, YF + 0.057, BAY_SPRING), (xs_, YF + 0.045, BAY_SPRING)],
              'emit_led' if A else 'emit_crimson', FIX, (-sx, 0, 0), lmscale=0.3)
        area(f'L_bay{i}_{sx}', (bx + sx * (BAY_W / 2 + 0.005), YF + 0.07, (BAY_Z0 + BAY_SPRING) / 2), (-sx, 0.9, 0), 0.03, 1.35,
             (3.6 if A else 0.3), MATS['emit_led']['emit'] if A else (1.0, 0.04, 0.07), record=False)
    if A:
        area(f'L_bay{i}_top', (bx, YF + 0.09, BAY_APEX - 0.04), (0, 0.55, -1), 0.55, 0.03, 4.8, MATS['emit_led']['emit'], record=(i == 3))
    else:
        # a soft pool on the back panel, from a small source hidden behind the shirt
        area(f'L_bay{i + 1}_pool', (bx, YBK - 0.22, 1.65), (0, 1, 0), 0.26, 0.42, float(os.environ.get('BAY_POOL', '1.7')) * (0.35 if i == 2 else 1.0), (1.0, 0.84, 0.68))
    plane(f'ledtop{i}', [(bx - 0.28, YF + 0.045, BAY_APEX + 0.02), (bx + 0.28, YF + 0.045, BAY_APEX + 0.02), (bx + 0.28, YF + 0.06, BAY_APEX + 0.02), (bx - 0.28, YF + 0.06, BAY_APEX + 0.02)],
          'emit_led' if A else 'emit_crimson', FIX, (0, 0, -1), lmscale=0.3)
    # the real garment as shadow caster (bake only, never exported)
    if A or i != 2:
        gme = garment('abc'[i % 3])[0]
        go = bpy.data.objects.new(f'standin_garment{i}', gme); COL.objects.link(go)
        go.location = (bx, RAIL_Y, 1.9925)
        if not gme.materials:
            gme.materials.append(get_mat('standin'))
        for pp in gme.polygons:
            pp.use_smooth = True
        box(f'standin_hook{i}', bx - 0.004, bx + 0.004, RAIL_Y - 0.004, RAIL_Y + 0.004, 1.985, RAIL_Z, MET, None, bev=0)

# board joints of the face frame between the bays
for k in range(8):
    xj = -4.06 + 1.16 * k
    if 0 < k < 7:
        plane('wr_joint', [(xj - 0.0015, YF - 0.003, BAY_APEX + 0.10), (xj + 0.0015, YF - 0.003, BAY_APEX + 0.10), (xj + 0.0015, YF - 0.003, ZTOP), (xj - 0.0015, YF - 0.003, ZTOP)], 'shadow', FIX, (0, -1, 0), lmscale=0.3)
plane('wr_joint', [(-XW, YF - 0.003, BAY_APEX + 0.0985), (XW, YF - 0.003, BAY_APEX + 0.0985), (XW, YF - 0.003, BAY_APEX + 0.1015), (-XW, YF - 0.003, BAY_APEX + 0.1015)], 'shadow', FIX, (0, -1, 0), lmscale=0.3)
area('L_drawers', (0, YF - 0.02, BAY_Z0 - 0.04), (0, 0.15, -1), 2 * XW - 0.2, 0.012, (6 if A else 22), MATS['emit_led']['emit'], record=False)
# cornice, shadow gap over, sill, drawers, toe-kick
box('wr_cornice', -XW, XW, YF - 0.03, YF + 0.06, ZTOP, ZTOP + 0.045, WOOD, FIX, bev=0.004)
box('wr_gap', -XW, XW, YF + 0.03, YF + 0.1, ZTOP + 0.045, 3.075, 'shadow', FIX, bev=0, lmscale=0.3)
box('wr_sill', -XW, XW, YF - 0.028, YF + 0.045, BAY_Z0 - 0.032, BAY_Z0, R['stone'], FIX, bev=0.005)
box('wr_carcass', -XW, XW, YF + 0.022, YF + 0.1, 0.09, BAY_Z0 - 0.032, 'shadow', FIX, bev=0, lmscale=0.3)
box('wr_kick', -XW, XW, YF + 0.07, YF + 0.1, 0, 0.09, MET if not A else WOOD, FIX, bev=0, lmscale=0.5)
for sx in (-1, 1):
    box('wr_stile', sx * XW, sx * (XW - 0.128), YF, YF + 0.03, 0.10, BAY_Z0 - 0.032, WOOD, FIX, bev=0.003, segs=1)
for i, bx in enumerate(BAYS):
    for (za, zb) in ((0.104, 0.380), (0.388, BAY_Z0 - 0.038)):
        box(f'drawer{i}', bx - 0.574, bx + 0.574, YF - 0.002, YF + 0.022, za, zb, WOOD, FIX, bev=0.003, segs=2)
        zc = zb - 0.045
        box(f'pull{i}', bx - 0.045, bx + 0.045, YF - 0.020, YF - 0.002, zc - 0.006, zc + 0.006, MET, FIX, bev=0.002, segs=1, lmscale=0.6)

# ============================================================================= PLINTH + emblem stand-in
lathe('plinth', [(0.0, 0.38), (1.035, 0.38), (1.047, 0.376), (1.05, 0.366), (1.05, 0.03), (1.02, 0.03), (1.02, 0.0)], 0, 1.2, R['stone'], FIX, segs=96)
for sx in (-1, 1):
    wing = [(sx * x_, z_) for x_, z_ in ((0.05, 0.40), (0.30, 0.62), (0.75, 1.05), (1.20, 1.55), (1.55, 2.10), (1.70, 2.70), (1.62, 2.88), (1.35, 2.72), (1.05, 2.48), (0.80, 2.32), (0.55, 2.26), (0.35, 2.36), (0.20, 2.60), (0.09, 2.2), (0.05, 1.4))]
    ob = prism(f'standin_emblem{sx}', wing, 'Y', 1.17, 1.23, 'standin', None)

# ============================================================================= RIGHT WALL: shelves + long rail
SX0, SX1 = XW - 0.40, XW
box('sh_back', XW - 0.02, XW, SH_Y0, SH_Y1, 0.12, 2.72, R['back'], FIX, bev=0)
ncol = 4
cw = (SH_Y1 - SH_Y0) / ncol
for k in range(ncol + 1):
    yy = SH_Y0 + k * cw
    box('sh_div', SX0, XW - 0.02, yy - 0.02, yy + 0.02, 0.12, 2.72, WOOD, FIX, bev=0.003)
levels = [0.12, 0.62, 1.12, 1.62, 2.12, 2.69]
for z in levels:
    for k in range(ncol):
        box('sh_shelf', SX0 + 0.004, XW - 0.02, SH_Y0 + k * cw + 0.02, SH_Y0 + (k + 1) * cw - 0.02, z, z + 0.03, WOOD, FIX, bev=0.003)
box('sh_kick', SX0 + 0.04, XW, SH_Y0 + 0.02, SH_Y1 - 0.02, 0, 0.12, 'shadow', FIX, bev=0, lmscale=0.4)
cl = ['cloth_a', 'cloth_b', 'cloth_c']
for k in range(ncol):
    yc0 = SH_Y0 + k * cw
    for li, z in enumerate(levels[:-1]):
        zb = z + 0.03
        r = random.random()
        slot_light = (k + li) % 2 == 0
        if li == 4 and k in (1, 2):   # a quiet cell with a prop
            if k == 1:
                for b in range(4):
                    w = 0.24 - 0.02 * b
                    box('book', XW - 0.07 - 0.20, XW - 0.07, yc0 + cw / 2 - w / 2, yc0 + cw / 2 + w / 2, zb + b * 0.032, zb + b * 0.032 + 0.03, 'paper', FIX, bev=0.002, segs=1)
            else:
                lathe('bowl', [(0.0, zb + 0.012), (0.07, zb), (0.11, zb + 0.03), (0.15, zb + 0.10), (0.155, zb + 0.105), (0.135, zb + 0.10), (0.10, zb + 0.04), (0.0, zb + 0.03)], SX0 + 0.2, yc0 + cw / 2, 'ceramic', FIX, segs=32)
            continue
        nst = 2
        for s in range(nst):
            ys_ = yc0 + cw * (s + 0.5) / nst
            cnt = random.choice([3, 4, 5, 6]) if li < 4 else random.choice([2, 3])
            mat = cl[(k + li + s) % 3] if random.random() < 0.8 else random.choice(cl)
            for t in range(cnt):
                jx = random.uniform(-0.006, 0.006); jy = random.uniform(-0.008, 0.008)
                box('tee_fold', SX0 + 0.06 + jx, SX0 + 0.33 + jx, ys_ - 0.15 + jy, ys_ + 0.15 + jy, zb + t * 0.026, zb + t * 0.026 + 0.0255, mat, FIX, bev=0.011, segs=3, lmscale=0.8)
        area(f'L_shelf{k}_{li}', (SX0 + 0.05, yc0 + cw / 2, levels[li + 1] - 0.012), (0.5, 0, -1), 0.02, cw - 0.12, (1.0 if A else 0.9), MATS['emit_led']['emit'], record=False)
        plane('sh_led', [(SX0 + 0.03, yc0 + 0.04, levels[li + 1] - 0.003), (SX0 + 0.042, yc0 + 0.04, levels[li + 1] - 0.003), (SX0 + 0.042, yc0 + cw - 0.04, levels[li + 1] - 0.003), (SX0 + 0.03, yc0 + cw - 0.04, levels[li + 1] - 0.003)],
              'emit_led', FIX, (0, 0, -1), lmscale=0.3)

# long rail: shelf above, brass rail on brackets, a dozen garments side-on
RZ = 1.74
RXc = XW - 0.42
box('rl_shelf', XW - 0.46, XW, RL_Y0, RL_Y1, 1.93, 1.965, WOOD, FIX, bev=0.004)
box('rl_backboard', XW - 0.02, XW, RL_Y0, RL_Y1, 0.10, 1.93, R['back'], FIX, bev=0)
rail = lathe('rl_rail', [(0.014, RL_Y0 + 0.1), (0.014, RL_Y1 - 0.1)], 0, 0, MET, FIX, segs=12, lmscale=0.6)
for vv in rail.data.vertices:
    x, y, z = vv.co
    vv.co = (RXc + x, z, RZ + y)
for p in rail.data.polygons:
    p.use_smooth = True
for yy in (RL_Y0 + 0.25, 0.0, RL_Y1 - 0.25):
    box('rl_bracket', RXc - 0.006, RXc + 0.006, yy - 0.006, yy + 0.006, RZ, 1.93, MET, FIX, bev=0.002, segs=1, lmscale=0.6)
yy = RL_Y0 + 0.42
gi = 0
for grp in (5, 4, 5):
    for g in range(grp):
        _, gv, gt = garment('abc'[gi % 3], 0.097)
        rz_ = random.uniform(-0.12, 0.12); cr_, sr_ = math.cos(rz_), math.sin(rz_)
        gx = gv[:, 0]; gy = gv[:, 1] * 0.42
        gw = np.stack([RXc + gx * cr_ - gy * sr_, yy + gx * sr_ + gy * cr_, RZ - 0.0875 + gv[:, 2]], axis=1)
        go = new_obj(f'hang{gi}', gw.tolist(), gt.tolist(), cl[(gi + (gi // 3)) % 3], FIX, lmscale=0.75)
        for pp in go.data.polygons:
            pp.use_smooth = True
        box('hang_hook', RXc - 0.003, RXc + 0.003, yy - 0.003, yy + 0.003, RZ - 0.095, RZ + 0.012, MET, FIX, bev=0, lmscale=0.4)
        yy += random.uniform(0.085, 0.12); gi += 1
    yy += 0.50
area('L_rail', (XW - 0.42, 0, 1.925), (-0.1, 0, -1), 0.03, RL_Y1 - RL_Y0 - 0.2, (7 if A else 8), MATS['emit_led']['emit'], record=False)
plane('rl_led', [(XW - 0.43, RL_Y0 + 0.05, 1.927), (XW - 0.415, RL_Y0 + 0.05, 1.927), (XW - 0.415, RL_Y1 - 0.05, 1.927), (XW - 0.43, RL_Y1 - 0.05, 1.927)], 'emit_led', FIX, (0, 0, -1), lmscale=0.3)
# things on the shelf over the rail
for b in range(3):
    box('book', XW - 0.30, XW - 0.08, -1.2 - 0.14 + 0.01 * b, -1.2 + 0.14 - 0.01 * b, 1.965 + b * 0.034, 1.965 + b * 0.034 + 0.032, 'paper', FIX, bev=0.002, segs=1)
for t in range(4):
    box('tee_fold', XW - 0.33, XW - 0.06, 0.9 - 0.15, 0.9 + 0.15, 1.965 + t * 0.026, 1.965 + t * 0.026 + 0.0255, cl[t % 2], FIX, bev=0.011, segs=3)

# ============================================================================= PROPS
# bench against the left wall, between the last window and the doorway
BX0, BX1, BY0, BY1 = -3.75, -3.20, 0.75, 2.55
for yy in (BY0 + 0.25, BY1 - 0.25):
    box('bench_leg', BX0 + 0.04, BX1 - 0.04, yy - 0.09, yy + 0.09, 0, 0.33, R['stone'], FIX, bev=0.006)
box('bench_base', BX0, BX1, BY0, BY1, 0.33, 0.365, WOOD, FIX, bev=0.004)
box('bench_seat', BX0 + 0.01, BX1 - 0.01, BY0 + 0.01, BY1 - 0.01, 0.365, 0.47, R['seat'], FIX, bev=0.028, segs=4)
# shopping bags beside the bench
for (bx_, by_, rot) in ((-3.55, 2.95, 0.0), (-3.25, 3.05, 0.0)):
    box('bag', bx_ - 0.06, bx_ + 0.06, by_ - 0.17, by_ + 0.17, 0, 0.42, 'paper', FIX, bev=0.003, segs=1)
    for sy in (-1, 1):
        tube('bag_handle', [(bx_ + sy * 0.03, by_ - 0.07, 0.42), (bx_ + sy * 0.03, by_ - 0.06, 0.50), (bx_ + sy * 0.03, by_, 0.53), (bx_ + sy * 0.03, by_ + 0.06, 0.50), (bx_ + sy * 0.03, by_ + 0.07, 0.42)], 0.004, 0.004, R['metal'] if not A else 'linen', FIX, sides=4)
# large ceramic vessel between the doorway and the wardrobe
VX, VY = -3.45, 6.75
lathe('vessel', [(0.0, 0.0), (0.14, 0.0), (0.17, 0.02), (0.27, 0.22), (0.30, 0.40), (0.27, 0.58), (0.17, 0.72), (0.12, 0.78), (0.125, 0.84), (0.14, 0.86), (0.12, 0.855), (0.10, 0.80), (0.0, 0.80)], VX, VY, 'ceramic', FIX, segs=48)
for p in OBJS[-1].data.polygons:
    p.use_smooth = True
if A:
    for b in range(9):
        ang = random.uniform(0, 6.28); lean = random.uniform(0.12, 0.42); hgt = random.uniform(1.1, 1.75)
        pts = []
        for k in range(7):
            t = k / 6
            rr = lean * t ** 1.5
            pts.append((VX + rr * math.cos(ang) + 0.04 * math.sin(t * 5 + b), VY + rr * math.sin(ang) + 0.04 * math.cos(t * 4 + b), 0.6 + hgt * t))
        tube('branch', pts, 0.007, 0.002, 'branch', FIX)
        for tw in range(3):
            k = 2 + tw
            base = Vector(pts[k]); a2 = ang + random.uniform(-1.2, 1.2)
            tube('twig', [tuple(base), tuple(base + Vector((0.10 * math.cos(a2), 0.10 * math.sin(a2), 0.12))), tuple(base + Vector((0.2 * math.cos(a2), 0.2 * math.sin(a2), 0.30)))], 0.004, 0.0015, 'branch', FIX, sides=4)

# mirror on the right wall between the alcove and the wardrobe, and a stool
MY0, MY1 = 7.05, 7.95
xm = XW - (0.0 if A else 0.032)
box('mirror_frame', xm - 0.035, xm, MY0, MY1, 0.20, 2.40, MET, FIX, bev=0.004)
plane('mirror_glass', [(xm - 0.038, MY0 + 0.018, 0.218), (xm - 0.038, MY1 - 0.018, 0.218), (xm - 0.038, MY1 - 0.018, 2.382), (xm - 0.038, MY0 + 0.018, 2.382)],
      'mirror', FIX, (-1, 0, 0), keep='mirror_glass', lmscale=0.3)
lathe('stool', [(0.0, 0.0), (0.15, 0.0), (0.17, 0.012), (0.17, 0.37), (0.16, 0.385), (0.0, 0.385)], 3.05, 6.55, R['stone'], FIX, segs=40)
st_ = lathe('stool_seat', [(0.0, 0.385), (0.175, 0.385), (0.19, 0.40), (0.195, 0.425), (0.185, 0.455), (0.15, 0.468), (0.0, 0.472)], 3.05, 6.55, R['seat'], FIX, segs=40)
for pp in st_.data.polygons:
    pp.use_smooth = True

# ============================================================================= CURTAINS
DR = R['drape']
if A:
    for i, wy in enumerate(WIN_Y):
        curtain(f'sheer{i}', (-XW + 0.10, wy - 0.86), (-XW + 0.10, wy - 0.05), 0.03, 3.86, 'linen_sheer', FIX, amp=0.035, wl=0.10, keep='curtains_sheer', lmscale=0.7)
        rod = box(f'rod{i}', -XW + 0.09, -XW + 0.11, wy - 0.95, wy + 0.95, 3.86, 3.88, 'brass', FIX, bev=0.004, segs=1, lmscale=0.5)
        for sy in (-0.9, 0.9):
            box(f'rodarm{i}', -XW, -XW + 0.11, wy + sy - 0.008, wy + sy + 0.008, 3.862, 3.878, 'brass', FIX, bev=0, lmscale=0.5)
# fitting-room curtain drawn open beside the alcove, on a rod across the opening
curtain('curtain_alcove', (XW - 0.12, ALC_Y + ALC_R - 0.05), (XW - 0.12, ALC_Y + ALC_R + 0.75), 0.02, 3.44, DR, FIX, amp=0.07, wl=0.16, keep='curtains', facing=(-1, 0, 0), lmscale=1.5)
box('rod_alc', XW - 0.132, XW - 0.108, ALC_Y - ALC_R - 0.3, ALC_Y + ALC_R + 0.85, 3.44, 3.464, MET, FIX, bev=0.005, segs=1, lmscale=0.5)
for yy in (ALC_Y - ALC_R - 0.25, ALC_Y + ALC_R + 0.8):
    box('rodarm_alc', XW - 0.12, XW, yy - 0.008, yy + 0.008, 3.444, 3.46, MET, FIX, bev=0, lmscale=0.5)
# drapes on the back wall, either side of where you came in
for sx in (-1, 1):
    curtain(f'drape_back{sx}', (sx * 1.15, YB + 0.10), (sx * 2.5, YB + 0.10), 0.02, 3.9, DR, FIX, amp=0.06, wl=0.17, keep='curtains', facing=(0, 1, 0), lmscale=0.7)
box('rod_back', -2.7, 2.7, YB + 0.088, YB + 0.112, 3.9, 3.924, MET, FIX, bev=0.005, segs=1, lmscale=0.5)
if not A:
    # velvet between the doorway and the wardrobe
    curtain('drape_left', (-XW + 0.10, 5.35), (-XW + 0.10, 6.25), 0.02, 3.9, DR, FIX, amp=0.06, wl=0.17, keep='curtains', facing=(1, 0, 0))
    box('rod_left', -XW + 0.088, -XW + 0.112, 5.2, 6.4, 3.9, 3.924, MET, FIX, bev=0.005, segs=1, lmscale=0.5)

# ============================================================================= LIGHT
world = bpy.data.worlds.new('world'); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes['Background']
SUN_DIR = None
if A:
    bg.inputs['Color'].default_value = (0.75, 0.85, 1.0, 1); bg.inputs['Strength'].default_value = 0.25
    el, az = math.radians(21), math.radians(24)
    SUN_DIR = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), -math.sin(el)))
    S = bpy.data.lights.new('sun', 'SUN'); S.energy = 20.0; S.color = (1.0, 0.955, 0.90); S.angle = math.radians(1.7)
    so = bpy.data.objects.new('sun', S); COL.objects.link(so)
    so.rotation_euler = SUN_DIR.to_track_quat('-Z', 'Y').to_euler()
    LIGHTS.append(dict(name='sun', type='directional', direction=to3(SUN_DIR), color=[1.0, 0.955, 0.90], irradiance=20.0, angularDiameterDeg=1.7,
                       note='enters through the three left windows, travels toward +x and -z'))
    for i, wy in enumerate(WIN_Y):
        area(f'L_window{i}', (-XW - WT + 0.06, wy, 2.05), (1, 0, -0.1), 1.25, 3.1, 85, (0.93, 0.96, 1.0), record=(i == 1))
    area('L_skylight', (0, (SLOT_Y0 + SLOT_Y1) / 2, 5.2), (0, 0, -1), SLOT_W - 0.05, SLOT_Y1 - SLOT_Y0 - 0.1, 200, (0.90, 0.95, 1.0))
    spot('L_emblem', (0.0, -1.3, 4.3), (0, 1.2, 1.9), 110, (1.0, 0.86, 0.68), size=math.radians(48))
else:
    bg.inputs['Color'].default_value = (0.035, 0.02, 0.024, 1); bg.inputs['Strength'].default_value = 0.5
    CR = (1.0, 0.03, 0.06)
    for i, wy in enumerate(WIN_Y):
        area(f'L_slot{i}', (-XW - 0.20, wy, 2.3), (1, 0, 0), 0.26, 3.6, 110, CR, record=(i == 1))
    area('L_ember', (0, (SLOT_Y0 + SLOT_Y1) / 2, HC - 0.04), (0, 0, -1), 0.07, SLOT_Y1 - SLOT_Y0 - 0.2, 150, (1.0, 0.36, 0.10), spread=math.radians(70))
    warm = (1.0, 0.80, 0.60)
    NW = (1.0, 0.96, 0.90)
    spot('L_emblem_a', (-1.1, -1.0, 4.24), (0, 1.2, 1.8), 500, NW, size=math.radians(44))
    spot('L_emblem_b', (1.1, -1.0, 4.24), (0, 1.2, 1.8), 500, NW, size=math.radians(44))
    # wall washers grazing the stone
    for k, sy_ in enumerate((-6.6, -5.2, -3.8, -2.4, -0.9, 0.9, 2.2, 6.4, 7.8)):
        spot(f'L_washR{k}', (XW - 0.55, sy_, 4.24), (XW - 0.10, sy_, 0.0), 75, (1.0, 0.88, 0.74), size=math.radians(76), blend=1.0)
    for k, sy_ in enumerate((-6.7, -5.7, -3.5, -1.3, 1.2, 2.5, 5.9, 7.4)):
        spot(f'L_washL{k}', (-XW + 0.55, sy_, 4.24), (-XW + 0.10, sy_, 0.0), 75, (1.0, 0.88, 0.74), size=math.radians(76), blend=1.0)
    for k, (sx_, sy_) in enumerate(((0.0, -4.4), (0.0, 6.4), (-2.3, 7.4), (2.3, 7.4), (-2.6, 1.65), (0.0, 3.6))):
        spot(f'L_down{k}', (sx_, sy_, 4.24), (sx_, sy_, 0), 90, (1.0, 0.88, 0.74), size=math.radians(80), blend=1.0)
    # crimson coves: along both ceiling edges and on top of the wardrobe
    for sx in (-1, 1):
        area(f'L_cove{sx}', (sx * (XW - 0.07), (YB + YF) / 2, 4.52), (-sx * 0.25, 0, -1), 0.05, YF - YB - 0.4, 160, CR, record=(sx == 1))
        plane(f'cove{sx}', [(sx * (XW - 0.10), YB + 0.1, 4.585), (sx * (XW - 0.03), YB + 0.1, 4.585), (sx * (XW - 0.03), YF - 0.1, 4.585), (sx * (XW - 0.10), YF - 0.1, 4.585)],
              'emit_crimson', ARCH, (0, 0, -1), lmscale=0.3)
    area('L_cove_wardrobe', (0, YF - 0.012, 3.10), (0, -0.2, 1), 2 * XW - 0.3, 0.03, 120, CR)
    plane('cove_wr', [(-XW + 0.05, YF - 0.026, 3.050), (XW - 0.05, YF - 0.026, 3.050), (XW - 0.05, YF + 0.0, 3.050), (-XW + 0.05, YF + 0.0, 3.050)], 'emit_crimson', ARCH, (0, 0, 1), lmscale=0.3)
    for ob in [o for o in bpy.data.objects if o.type == 'LIGHT' and o.data.type == 'SPOT' and o.location.z > 4.0]:
        l = ob.location
        lathe('spot_lens', [(0.0, 4.255), (0.035, 4.255)], l.x, l.y, 'emit_spot', ARCH, segs=12, lmscale=0.3, recalc=False)
        toward_fn(OBJS[-1], lambda c: Vector((0, 0, -1)))
        box('spot_can', l.x - 0.05, l.x + 0.05, l.y - 0.05, l.y + 0.05, 4.256, 4.42, 'gunmetal', ARCH, bev=0, lmscale=0.3)
# ============================================================================= CAMERAS
def camera(name, loc, target, fovy):
    c = bpy.data.cameras.new(name); c.sensor_fit = 'VERTICAL'; c.angle_y = math.radians(fovy); c.clip_start = 0.05
    ob = bpy.data.objects.new(name, c); COL.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return ob


CAMS = {
    'arrival': camera('cam_arrival', (0, -6.2, 1.55), (0, 1.2, 1.75), 36),
    'wardrobe': camera('cam_wardrobe', (0, 5.6, 1.5), (0, 9.0, 1.62), 52),
    'alcove': camera('cam_alcove', (1.5, 4.2, 1.45), (4.35, 4.2, 1.52), 58),
    'doorway': camera('cam_doorway', (2.6, 1.4, 1.5), (-4.2, 4.6, 1.55), 50),
    'windows': camera('cam_windows', (3.4, -6.6, 1.6), (-4.2, -1.6, 1.6), 62),
    'shelves': camera('cam_shelves', (-1.6, -5.6, 1.5), (4.2, -1.6, 1.3), 50),
}

# ============================================================================= RENDER SETUP
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'OPTIX'
    scene.cycles.device = 'GPU'
except Exception as e:
    print('GPU setup failed', e)
cy = scene.cycles
cy.caustics_reflective = False; cy.caustics_refractive = False; cy.blur_glossy = 1.0
cy.max_bounces = 8; cy.diffuse_bounces = 5; cy.glossy_bounces = 3; cy.transparent_max_bounces = 8
cy.sample_clamp_indirect = 4.0
cy.use_denoising = True
try:
    cy.denoiser = 'OPTIX'
except Exception:
    pass
try:
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception as e:
    print('view', e)
scene.view_settings.exposure = float(os.environ.get('BOUTIQUE_EXPOSURE', '0.0' if A else '0.0'))

tris = 0
for ob in OBJS:
    if ob.get('lm'):
        tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
print(f'BUILD {THEME}: {len(OBJS)} objects, {tris} triangles (exported part)')


def tile_uv(ob):
    """box-projected UVs in metres"""
    me = ob.data
    nl = len(me.loops)
    co = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    li = np.zeros(nl, dtype=np.int32); me.loops.foreach_get('vertex_index', li)
    pn = np.zeros(len(me.polygons) * 3); me.polygons.foreach_get('normal', pn); pn = pn.reshape(-1, 3)
    ls = np.zeros(len(me.polygons), dtype=np.int32); me.polygons.foreach_get('loop_start', ls)
    lt = np.zeros(len(me.polygons), dtype=np.int32); me.polygons.foreach_get('loop_total', lt)
    lp = np.repeat(np.arange(len(me.polygons)), lt)   # polygons own contiguous loops in order
    order = np.argsort(ls, kind='stable')
    lp_full = np.zeros(nl, dtype=np.int32)
    lp_full[np.concatenate([np.arange(ls[p], ls[p] + lt[p]) for p in order])] = np.repeat(order, lt[order])
    n = np.abs(pn[lp_full]); p = co[li]
    ax = np.argmax(n, axis=1)
    uv = np.zeros((nl, 2))
    m = ax == 0; uv[m, 0] = p[m, 1]; uv[m, 1] = p[m, 2]
    m = ax == 1; uv[m, 0] = p[m, 0]; uv[m, 1] = p[m, 2]
    m = ax == 2; uv[m, 0] = p[m, 0]; uv[m, 1] = p[m, 1]
    me.uv_layers[0].data.foreach_set('uv', uv.reshape(-1))


def do_render(names, w, h, samples, tag=''):
    scene.render.resolution_x = w; scene.render.resolution_y = h; scene.render.resolution_percentage = 100
    cy.samples = samples; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.02
    scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 92
    for n in names:
        scene.camera = CAMS[n]
        scene.render.filepath = os.path.join(REVIEW, f'{THEME}-{n}{tag}.jpg')
        bpy.ops.render.render(write_still=True)
        stamp('rendered ' + n)


if 'render' in STEPS:
    for _o in OBJS:
        tile_uv(_o)
    names = os.environ.get('BOUTIQUE_CAMS', 'arrival,wardrobe,alcove,doorway').split(',')
    if QUALITY == 'final':
        do_render(names, 1600, 900, 192)
    else:
        do_render(names, 1120, 630, 56)

# ============================================================================= LIGHTMAP UVs, BAKE, EXPORT
def select_only(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def join_group(lm):
    obs = [o for o in OBJS if o.get('lm') == lm]
    scales = {}
    for o in obs:
        me = o.data
        while len(me.uv_layers) < 2:
            me.uv_layers.new(name='Tile' if len(me.uv_layers) == 0 else 'Light')
        me.uv_layers[0].name = 'Tile'; me.uv_layers[1].name = 'Light'
        while len(me.uv_layers) < 3:
            me.uv_layers.new(name='Unroll')
        me.uv_layers[2].name = 'Unroll'
        a = me.attributes.new('lms', 'FLOAT', 'FACE')
        a.data.foreach_set('value', [float(o['lmscale'])] * len(me.polygons))
        a = me.attributes.new('unr', 'FLOAT', 'FACE')
        a.data.foreach_set('value', [float(o.get('unr', 0))] * len(me.polygons))
    select_only(obs)
    bpy.ops.object.join()
    j = bpy.context.view_layer.objects.active
    j.name = 'group_' + lm
    for o in obs:
        if o != j:
            OBJS.remove(o)
    return j


def light_uv(ob, res):
    me = ob.data
    me.uv_layers.active = me.uv_layers['Light']
    select_only([ob])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    # per-island scale from the 'lms' face attribute (islands never mix objects that differ)
    nl = len(me.loops)
    uv = np.zeros(nl * 2); me.uv_layers['Light'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    lms = np.zeros(len(me.polygons)); me.attributes['lms'].data.foreach_get('value', lms)
    lt = np.zeros(len(me.polygons), dtype=np.int32); me.polygons.foreach_get('loop_total', lt)
    ls = np.zeros(len(me.polygons), dtype=np.int32); me.polygons.foreach_get('loop_start', ls)
    fl = np.zeros(nl)
    for p in np.nonzero(np.abs(lms - 1.0) > 1e-3)[0]:
        fl[ls[p]:ls[p] + lt[p]] = lms[p]
    m = fl > 0
    # texel density of the smart projection (uv units per metre), measured on ordinary faces
    unr = np.zeros(len(me.polygons)); me.attributes['unr'].data.foreach_get('value', unr)
    area3 = np.zeros(len(me.polygons)); me.polygons.foreach_get('area', area3)
    sel = np.nonzero((unr < 0.5) & (np.abs(lms - 1.0) < 1e-3) & (area3 > 1e-4))[0]
    if len(sel) > 4000:
        sel = sel[:: len(sel) // 4000]
    ua = 0.0; wa = 0.0
    for p in sel:
        q = uv[ls[p]:ls[p] + lt[p]]
        ua += 0.5 * abs(float(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]))); wa += area3[p]
    dens = math.sqrt(ua / wa) if wa > 0 and ua > 0 else 1.0
    uv[m] *= fl[m][:, None]     # scaling about the origin keeps each island intact; packing separates them again
    if (unr > 0.5).any():
        un = np.zeros(nl * 2); me.uv_layers['Unroll'].data.foreach_get('uv', un); un = un.reshape(-1, 2)
        for p in np.nonzero(unr > 0.5)[0]:
            sl_ = slice(ls[p], ls[p] + lt[p])
            uv[sl_] = un[sl_] * dens * lms[p] + 3.0
    print('light uv density', dens, 'unrolled faces', int((unr > 0.5).sum()))
    me.uv_layers['Light'].data.foreach_set('uv', uv.reshape(-1))
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    margin = 12.0 / res
    try:
        bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=margin, shape_method='AABB')
    except Exception as e:
        print('pack fallback', e)
        bpy.ops.uv.pack_islands(margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')
    me.uv_layers.active = me.uv_layers['Tile']


def oidn(img, res):
    tmp = os.path.join(SCRATCH, f'{THEME}-dn-in.exr')
    img.filepath_raw = tmp; img.file_format = 'OPEN_EXR'; img.save()
    src = bpy.data.images.load(tmp)
    tree = bpy.data.node_groups.new('dn', 'CompositorNodeTree')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    ni = tree.nodes.new('CompositorNodeImage'); ni.image = src
    nd = tree.nodes.new('CompositorNodeDenoise')
    no = tree.nodes.new('NodeGroupOutput')
    tree.links.new(ni.outputs[0], nd.inputs['Image']); tree.links.new(nd.outputs[0], no.inputs[0])
    old = scene.compositing_node_group
    scene.compositing_node_group = tree
    st = scene.render.image_settings
    keep = (scene.render.resolution_x, scene.render.resolution_y, st.file_format, scene.view_settings.view_transform)
    scene.render.resolution_x = res; scene.render.resolution_y = res; scene.render.resolution_percentage = 100
    st.file_format = 'OPEN_EXR'; st.color_depth = '32'
    outp = os.path.join(SCRATCH, f'{THEME}-dn-out.exr')
    scene.render.filepath = outp
    scene.camera = None
    bpy.ops.render.render(write_still=True)
    scene.compositing_node_group = old
    scene.render.resolution_x, scene.render.resolution_y = keep[0], keep[1]; st.file_format = 'JPEG'
    res_img = bpy.data.images.load(outp)
    assert res_img.size[0] == res
    px = np.zeros(res * res * 4, dtype=np.float32)
    res_img.pixels.foreach_get(px)
    print('denoised', lm_name(img))
    return px


def lm_name(img):
    return img.name


def bake_group(ob, lm, res, samples):
    img = bpy.data.images.new('lm_' + lm, res, res, alpha=False, float_buffer=True)
    for slot in ob.material_slots:
        nt = slot.material.node_tree
        n = nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage')
        n.name = 'BAKE'; n.image = img
        nt.nodes.active = n
    ob.data.uv_layers.active = ob.data.uv_layers['Light']
    select_only([ob])
    cy.samples = samples; cy.use_adaptive_sampling = False
    try:
        cy.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    scene.render.bake.margin = 8
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=8, use_clear=True, target='IMAGE_TEXTURES')
    px = np.zeros(res * res * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    np.save(os.path.join(SCRATCH, f'{THEME}-{lm}-raw.npy'), px.reshape(res, res, 4)[::-1, :, :3].astype(np.float16))
    try:
        px = oidn(img, res)
    except Exception as e:
        print('DENOISE FAILED', e)
    px = px.reshape(res, res, 4)[::-1, :, :3]      # top row first, as an image file
    np.save(os.path.join(SCRATCH, f'{THEME}-{lm}.npy'), px.astype(np.float16))
    ob.data.uv_layers.active = ob.data.uv_layers['Tile']
    stamp('baked ' + lm)
    print('baked', lm, res, 'mean', float(px.mean()), 'p99.9', float(np.percentile(px, 99.9)))


if 'bake' in STEPS or 'export' in STEPS:
    res = 4096 if QUALITY == 'final' else 2048
    RES = {ARCH: res, FIX: res, ALC: res if QUALITY != 'final' else res // 2}
    samples = int(os.environ.get('BOUTIQUE_BAKE_SAMPLES', '192' if QUALITY == 'final' else '96'))
    groups = {}
    for lm in (ARCH, FIX, ALC):
        g = join_group(lm)
        tile_uv(g)
        light_uv(g, RES[lm])
        stamp('uv ' + lm)
        groups[lm] = g
    if 'bake' in STEPS:
        for lm, g in groups.items():
            bake_group(g, lm, RES[lm], samples * (2 if lm == ALC else 1))
    if 'save' in STEPS:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SRCDIR, 'room.blend'), compress=True)
    if 'export' in STEPS:
        meshes = []
        exp = []
        for lm, g in groups.items():
            select_only([g])
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.mesh.separate(type='MATERIAL')
            bpy.ops.object.mode_set(mode='OBJECT')
            for o in list(bpy.context.selected_objects):
                mname = o.material_slots[o.data.polygons[0].material_index].material.name if len(o.material_slots) else ''
                # after separation each part keeps only its own slot
                mats = [s.material for s in o.material_slots if s.material]
                used = mats[0] if len(mats) == 1 else bpy.data.materials[mname]
                base, _, keep = used.name.partition('@')
                o.data.materials.clear(); o.data.materials.append(get_mat(base))
                short = {ARCH: 'arch', FIX: 'fix', ALC: 'alc'}[lm]
                nm = keep if keep else f'{short}_{base}'
                for coll in (bpy.data.objects, bpy.data.meshes):
                    if nm in coll and coll[nm] != o and coll[nm] != o.data:
                        coll[nm].name = nm + '_old'
                o.name = nm
                o.data.name = nm
                for an in ('lms', 'unr'):
                    if an in o.data.attributes:
                        o.data.attributes.remove(o.data.attributes[an])
                if 'Unroll' in o.data.uv_layers:
                    o.data.uv_layers.remove(o.data.uv_layers['Unroll'])
                for p in o.data.polygons:
                    pass
                nt = sum(len(p.vertices) - 2 for p in o.data.polygons)
                meshes.append(dict(name=o.name, material=base, lightmap=lm, triangles=nt))
                exp.append(o)
        # strip texture nodes so nothing is embedded
        for m in bpy.data.materials:
            if m.node_tree:
                for n in list(m.node_tree.nodes):
                    if n.type == 'TEX_IMAGE':
                        m.node_tree.nodes.remove(n)
        select_only(exp)
        kw = dict(filepath=os.path.join(OUTDIR, 'room.glb'), export_format='GLB', use_selection=True, export_apply=True,
                  export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
                  export_image_format='NONE', export_cameras=False, export_lights=False, export_yup=True,
                  export_animations=False, export_extras=False)
        try:
            bpy.ops.export_scene.gltf(export_meshopt_compression_enable=True, **kw)
        except TypeError as e:
            print('meshopt flag refused', e)
            bpy.ops.export_scene.gltf(**kw)
        json.dump(dict(theme=THEME, meshes=meshes, materials=MATS, lights=LIGHTS, quality=QUALITY, lightmapResolution=res),
                  open(os.path.join(SCRATCH, f'{THEME}-build.json'), 'w'), indent=1)
        print('EXPORT', len(meshes), 'meshes', sum(m['triangles'] for m in meshes), 'triangles')
elif 'save' in STEPS:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SRCDIR, 'room.blend'), compress=True)
print('DONE', THEME, STEPS)
