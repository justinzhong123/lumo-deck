import bpy, mathutils, math, os
U="/mnt/user-data/uploads/"
def find(n): return [U+f for f in os.listdir(U) if f.endswith(n)][0]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
def imp(path, name):
    before=set(sc.objects)
    bpy.ops.wm.usd_import(filepath=path)
    new=[o for o in sc.objects if o not in before]
    root=bpy.data.objects.new(name,None); sc.collection.objects.link(root)
    for o in new:
        if o.parent is None: o.parent=root
    for o in new:
        if o.type=='MESH':
            me=o.data
            if me.has_custom_normals:
                bpy.context.view_layer.objects.active=o
                with bpy.context.temp_override(object=o, active_object=o):
                    bpy.ops.mesh.customdata_custom_splitnormals_clear()
    return root,[o for o in new if o.type=='MESH']
def wbbox(objs):
    bpy.context.view_layer.update()
    mn=mathutils.Vector((1e9,)*3); mx=-mn
    for o in objs:
        for c in o.bound_box:
            w=o.matrix_world@mathutils.Vector(c); mn=mathutils.Vector(map(min,mn,w)); mx=mathutils.Vector(map(max,mx,w))
    return mn,mx
def place(root, objs, scale, anchor_src, anchor_dst, rotz=0):
    # scale about origin, then move so anchor_src (in scaled world coords) lands at anchor_dst
    root.scale=(scale,)*3; root.rotation_euler=(0,0,rotz); root.location=(0,0,0)
    bpy.context.view_layer.update()
    mn,mx=wbbox(objs)
    src=anchor_src(mn,mx)
    root.location=mathutils.Vector(anchor_dst)-src
    bpy.context.view_layer.update()
    return wbbox(objs)

# --- desk: top at z=0, centered at (0.1, 0); height 0.745
desk,dobjs=imp(find("Computer_Desk.usdz"),"Set_Desk")
mn,mx=wbbox(dobjs); s=0.745/(mx.z-mn.z)
print("desk", place(desk,dobjs,s,lambda a,b:mathutils.Vector(((a.x+b.x)/2,(a.y+b.y)/2,b.z)),(0.1,0,0)))
# --- notebook: open, on desk at three (0.30, 0, 0.17) -> blender (0.30, -0.17, 0)
nb,nobjs=imp(find("Notebook.usdz"),"Set_Notebook")
for o in list(nobjs):
    if o.name.startswith("Page_M_Paper"): nobjs.remove(o); bpy.data.objects.remove(o)
mn,mx=wbbox(nobjs); s=0.30/(mx.x-mn.x)
print("nb", place(nb,nobjs,s,lambda a,b:mathutils.Vector(((a.x+b.x)/2,(a.y+b.y)/2,a.z)),(0.30,-0.17,0.0),rotz=0.12))
# --- pen: lying on notebook right page
pen,pobjs=imp(find("Pen.usdz"),"Set_Pen")
mn,mx=wbbox(pobjs); s=0.14/(mx.x-mn.x)
print("pen", place(pen,pobjs,s,lambda a,b:mathutils.Vector(((a.x+b.x)/2,(a.y+b.y)/2,a.z)),(0.36,-0.15,0.012),rotz=0.55))
# --- room: open side toward the viewer, desk in its front area
room,robjs=imp(find("workroomstudyroom.usdz"),"Set_Room")
# drop the outer concrete shell; split interior walls / ceiling into single faces so the deck can hide the ones facing the camera
for o in list(robjs):
    if o.name in ("Material2.066",):
        robjs.remove(o); bpy.data.objects.remove(o)
for o in list(robjs):
    if o.name in ("Material2.022", "Material2.067"):
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
        before=set(sc.objects)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.edge_split(type='EDGE'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
        robjs += [n for n in sc.objects if n not in before and n.type=='MESH']
print("room objs", len(robjs))
# floor top = highest top among big thin meshes
cands=[]
for o in robjs:
    a,b=wbbox([o]); d=b-a
    if d.z<6 and d.x*d.y>40000: cands.append((b.z,o.name,d.x,d.y))
print("floor cands", sorted(cands)[-5:])
floorz=min(c[0] for c in cands) if cands else 14
print("room", place(room,robjs,0.01,lambda a,b:mathutils.Vector((1.25,0.40,floorz*0.01)),(0.1,0.0,-0.745)))
for o in robjs: o.name="Room_"+o.name
# decimate heavy room meshes
tot=0
for o in robjs:
    n=sum(len(p.vertices)-2 for p in o.data.polygons)
    if n>8000:
        m=o.modifiers.new("dec","DECIMATE"); m.ratio=max(0.15, 6000/n)
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier="dec")
    tot+=sum(len(p.vertices)-2 for p in o.data.polygons)
print("room tris", tot)
for o in nobjs:
    if o.name.startswith("Rings"):
        m=o.modifiers.new("dec","DECIMATE"); m.ratio=0.25
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier="dec")
# downscale big textures
for im in bpy.data.images:
    if im.size[0]>512: im.scale(512, max(1,int(im.size[1]*512/im.size[0])))
bpy.ops.export_scene.gltf(filepath="/tmp/deck/assets/set.glb", export_format='GLB', export_yup=True, export_apply=False, export_image_format='JPEG', export_jpeg_quality=82)
print("size", os.path.getsize("/tmp/deck/assets/set.glb"))
