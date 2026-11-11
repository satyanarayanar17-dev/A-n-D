"""Original bronze realm sculptures, editable sources and small glTF exports."""
import math
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'apps/storefront/public/media/realm'
SOURCE = ROOT / 'assets/3d/realm-icons'
OUT.mkdir(parents=True, exist_ok=True)
SOURCE.mkdir(parents=True, exist_ok=True)
bpy.context.preferences.filepaths.save_version = 0

def bronze(name, color, roughness=.25):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Metallic'].default_value = .88
    bsdf.inputs['Roughness'].default_value = roughness
    return material

def tube(name, points, radii, material, sides=16):
    vertices, faces = [], []
    for i, point in enumerate(points):
        p = Vector(point)
        tangent = Vector(points[min(i+1,len(points)-1)]) - Vector(points[max(0,i-1)])
        tangent.normalize()
        side = tangent.cross(Vector((0,1,0))).normalized()
        other = tangent.cross(side).normalized()
        for j in range(sides):
            angle = j * math.tau / sides
            vertices.append(p + radii[i] * (side*math.cos(angle) + other*math.sin(angle)))
    for i in range(len(points)-1):
        for j in range(sides):
            a=i*sides+j;b=i*sides+(j+1)%sides
            faces.append((a,b,b+sides,a+sides))
    faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(points)-1)*sides+j for j in range(sides))])
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(vertices,[],faces);mesh.update()
    obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    for p in mesh.polygons:p.use_smooth=True
    return obj

def aim(obj, point):
    obj.rotation_euler=(Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()

for realm in ['angels','demons']:
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    metal=bronze('Warm satin bronze' if realm=='angels' else 'Burnished dark bronze',(.48,.29,.12) if realm=='angels' else (.25,.13,.07))
    bright=bronze('Polished edge',(.65,.43,.19),.19)
    meshes=[]
    if realm=='angels':
        points=[]
        for i in range(81):
            a=i*math.tau/80
            points.append((.88*math.cos(a),.32*math.sin(a),.58+.23*math.sin(a)))
        meshes.append(tube('Tilted halo',points,[.055]*81,bright))
        # A tapered feather, solid enough to read at icon size, with an arched quill.
        points=[(-.44+.78*t,-.12-.10*math.sin(t*math.pi),-.72+1.31*t) for t in [i/28 for i in range(29)]]
        meshes.append(tube('Feather quill',points,[.014+.018*math.sin(i/28*math.pi) for i in range(29)],bright,12))
        vertices=[];faces=[]
        for row in range(33):
            t=row/32;cx=-.44+.78*t;cz=-.72+1.31*t
            width=.215*math.sin(t*math.pi)**.7+.002
            for col in range(9):
                u=(col/8-.5)*2
                vertices.append((cx+u*width,-.10-.10*math.sin(t*math.pi)-.025*(1-u*u),cz-u*width*.48))
        for row in range(32):
            for col in range(8):
                a=row*9+col;faces.append((a,a+1,a+10,a+9))
        blade_mesh=bpy.data.meshes.new('Folded feather surface');blade_mesh.from_pydata(vertices,[],faces);blade_mesh.update()
        blade=bpy.data.objects.new('Folded bronze feather',blade_mesh);bpy.context.collection.objects.link(blade)
        blade.data.materials.append(metal)
        for p in blade_mesh.polygons:p.use_smooth=True
        solid=blade.modifiers.new('Feather thickness','SOLIDIFY');solid.thickness=.025
        bpy.context.view_layer.objects.active=blade;bpy.ops.object.modifier_apply(modifier=solid.name)
        meshes.append(blade)
        for side in [-1,1]:
            for i in range(12):
                t=.10+i*.062
                root=Vector((-.44+.78*t,-.12-.10*math.sin(t*math.pi),-.72+1.31*t))
                width=.19*math.sin(t*math.pi)**.65
                end=root+Vector((side*width,-.025,.035+width*.55))
                mid=(root+end)*.5+Vector((0,-.045,.04))
                meshes.append(tube('Feather vane', [root,mid,end], [.008,.009,.002], bright,8))
    else:
        for side in [-1,1]:
            points=[];radii=[]
            for i in range(49):
                t=i/48
                # Joined root, broad sweep, narrow inward-turning tip.
                x=side*(.075+.70*math.sin(t*math.pi*.81))
                z=-.69+1.55*t
                points.append((x,.05-.13*math.sin(t*math.pi),z))
                radii.append(.19*(1-t)**1.08+.004)
            meshes.append(tube('Left horn' if side<0 else 'Right horn',points,radii,metal,20))
            # A fine highlight ridge gives the horn a restrained forged detail.
            ridge=[(p[0],p[1]-r*.88,p[2]) for p,r in zip(points,radii)]
            meshes.append(tube('Horn ridge',ridge,[max(.002,r*.085) for r in radii],bright,8))
    bpy.ops.object.select_all(action='DESELECT')
    for obj in meshes:obj.select_set(True)
    bpy.context.view_layer.objects.active=meshes[0]
    bpy.ops.export_scene.gltf(filepath=str(OUT/f'{realm}.glb'),export_format='GLB',use_selection=True,export_animations=False)
    scene=bpy.context.scene
    scene.render.engine='CYCLES';scene.cycles.samples=48
    scene.render.resolution_x=384;scene.render.resolution_y=384;scene.render.resolution_percentage=100
    scene.render.film_transparent=True
    scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
    scene.view_settings.view_transform='AgX'
    scene.world.color=(.32,.32,.32)
    bpy.ops.object.camera_add(location=(0,-5.5,2.1));camera=bpy.context.object;aim(camera,(0,0,.08));camera.data.type='ORTHO';camera.data.ortho_scale=2.35;scene.camera=camera
    for name,location,power,size in [('Softbox',(-2,-3,4),650,3),('Edge',(3,0,3),950,2),('Fill',(0,2,1),800,3)]:
        bpy.ops.object.light_add(type='AREA',location=location)
        lamp=bpy.context.object;lamp.name=name;lamp.data.energy=power;lamp.data.shape='DISK';lamp.data.size=size;aim(lamp,(0,0,0))
    scene.render.filepath=str(OUT/f'{realm}.png')
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/f'{realm}.blend'))
    bpy.ops.render.render(write_still=True)
print('Realm sculptures exported to',OUT)
