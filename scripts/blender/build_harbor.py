"""Small, authored harbor fleet. Coordinates below use the runtime's Y-up, +Z bow.
Run: Blender --background --factory-startup --python scripts/blender/build_harbor.py
No downloaded assets; geometry and palette are authored here.
"""
import bpy, math
from pathlib import Path
from mathutils import Vector
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/models/harbor'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
materials = {}
def mat(hex):
    if hex not in materials:
        m = bpy.data.materials.new(hex); m.diffuse_color = (*[int(hex[i:i+2],16)/255 for i in (1,3,5)],1)
        m.use_nodes=True; bs=m.node_tree.nodes.get('Principled BSDF'); bs.inputs['Base Color'].default_value=m.diffuse_color; bs.inputs['Roughness'].default_value=.65
        materials[hex]=m
    return materials[hex]
def xyz(p): return (p[0],-p[2],p[1])
def mesh(name, verts, faces, color):
    me=bpy.data.meshes.new(name); me.from_pydata([xyz(v) for v in verts],[],faces); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); o.data.materials.append(mat(color)); return o
def box(name,p,s,c,bevel=.025):
    bpy.ops.mesh.primitive_cube_add(size=1,location=xyz(p)); o=bpy.context.object; o.name=name; o.scale=(s[0],s[2],s[1]); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(mat(c))
    if bevel:
        mod=o.modifiers.new('soft crafted edges','BEVEL');mod.width=bevel;mod.segments=2;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=mod.name)
    return o
def rod(name,a,b,r,c):
    va,vb=Vector(xyz(a)),Vector(xyz(b)); d=vb-va
    bpy.ops.mesh.primitive_cylinder_add(vertices=8,radius=r,depth=d.length,location=(va+vb)/2)
    o=bpy.context.object;o.name=name;o.rotation_euler=d.to_track_quat('Z','Y').to_euler();o.data.materials.append(mat(c));return o
outline=[(0,2.02),(.39,1.63),(.64,.95),(.69,-.65),(.58,-1.7),(-.58,-1.7),(-.69,-.65),(-.64,.95),(-.39,1.63)]
def hull(color):
    rings=[(.55,-.31),(.86,-.16),(1,.28),(1,.39)]
    verts=[(x*s,y,z*(.85+.15*s)) for s,y in rings for x,z in outline]
    n=len(outline);faces=[]
    for r in range(3):
        for i in range(n):faces.append((r*n+i,r*n+(i+1)%n,(r+1)*n+(i+1)%n,(r+1)*n+i))
    faces.append(tuple(range(n-1,-1,-1)));mesh('hand-shaped displacement hull',verts,faces,color)
    mesh('teak deck',[(x*.97,.4,z*.98) for x,z in outline],[tuple(range(n))],'#ccb48b')
    for i,(x,z) in enumerate(outline):
        x2,z2=outline[(i+1)%n]
        rod('cream rubbing strake',(x,.29,z),(x2,.29,z2),.035,'#eaddbc')
        rod('gunwale',(x,.44,z),(x2,.44,z2),.035,'#775e48')
    for x in [-.55,.55]:
        for z in [-1.35,-.65,.9,1.35]:
            rod('rail stanchion',(x,.42,z),(x,.75,z),.018,'#e6dbbc')
        rod('handrail',(x,.75,-1.35),(x,.75,1.35),.025,'#e6dbbc')
    for z in [-1.1,-.45,.55]:
        for side in [-1,1]:
            rod('hanging fender rope',(side*.71,.66,z),(side*.74,.18,z),.012,'#d1bc91')
            box('rubber fender',(side*.74,.17,z),(.12,.35,.18),'#354d52',.05)
    for z in [-1.4,1.45]:
        rod('mooring cleat',(-.13,.47,z),(.13,.47,z),.035,'#526c6c')
def cabin(color,z,length=1.0):
    box('ivory wheelhouse',(0,.85,z),(1.02,.86,length),'#e8dfc7',.08)
    for x in [-.521,.521]:
        for dz in [-.28,.28] if length>1.2 else [0]:
            box('side glazing',(x,.98,z+dz),(.025,.35,.36),'#365f6b',.025)
    for x in [-.26,.26]:
        box('bridge glazing',(x,1,z+length/2+.012),(.39,.34,.02),'#365f6b',.02)
    box('overhanging roof',(0,1.33,z),(1.2,.12,length+.2),color,.055)
    rod('aerial',(0,1.39,z), (0,1.92,z),.018,'#9d8969')
    box('navigation lamp port',(-.58,1.38,z+.35),(.08,.09,.1),'#aa5848')
    box('navigation lamp starboard',(.58,1.38,z+.35),(.08,.09,.1),'#739d81')
for kind,color in [('cargo','#98694d'),('ferry','#557f77'),('sail','#c5a55e'),('fishing','#617f99'),('tug','#ad8352')]:
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    hull(color)
    if kind=='sail':
        rod('timber mast',(0,.4,-.2),(0,3.55,-.2),.045,'#947453')
        rod('boom',(0,.9,-.2),(.08,.9,-1.5),.035,'#947453')
        mesh('curved mainsail',[(0,3.4,-.2),(.18,2.1,-.85),(.08,.98,-1.5),(0,.98,-.2)],[(0,1,3),(1,2,3)],'#eee2bb')
        mesh('jib',[(0,3.1,-.14),(.1,.83,1.5),(0,.83,.1)],[(0,1,2)],color)
        rod('forestay',(0,3.52,-.2),(0,.46,1.72),.009,'#b4aa8c')
        rod('backstay',(0,3.52,-.2),(0,.46,-1.6),.009,'#b4aa8c')
        box('cockpit',(0,.48,-.8),(.76,.18,.75),'#746b56',.1)
    else:
        cabin(color,-.92 if kind=='cargo' else .45,1.65 if kind=='ferry' else .85)
        if kind=='cargo':
            box('cargo hold coaming',(0,.43,.2),(1.06,.09,1.65),'#685a46')
        if kind in ['fishing','tug']:
            rod('exhaust',(.28,1.2,.1),(.28,1.9,.1),.09,'#544e46')
            box('aft working deck hatch',(0,.46,-.95),(.85,.1,.8),'#9b8967')
        if kind=='fishing':
            for x in [-.48,.48]:rod('net gantry',(x,.45,-1.05),(x,1.9,-1.05),.035,'#c6b18b')
            rod('gantry crossbar',(-.48,1.9,-1.05),(.48,1.9,-1.05),.035,'#c6b18b')
            for i in range(6):rod('netting',(-.42+i*.16,.6,-1.05),(-.42+i*.16,1.8,-1.05),.008,'#776f57')
            for i in range(7):rod('netting',(-.42,.65+i*.17,-1.05),(.42,.65+i*.17,-1.05),.008,'#776f57')
    # Join by material: compact meshes, no hundreds of runtime draw calls.
    for material in list(materials.values()):
        obs=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.data.materials and o.data.materials[0]==material]
        if not obs:continue
        bpy.ops.object.select_all(action='DESELECT')
        for o in obs:o.select_set(True)
        bpy.context.view_layer.objects.active=obs[0];bpy.ops.object.join()
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=str(OUT/(kind+'.glb')),export_format='GLB',use_selection=True)
    # Save cargo source for repeatable offline preview.
    if kind=='cargo':bpy.ops.wm.save_as_mainfile(filepath='/tmp/sam-harbor-cargo.blend')
print('Authored five harbor vessels:',OUT)
