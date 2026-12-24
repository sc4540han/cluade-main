"""한 장 미리보기: python look.py <hub.blend> <출력.png> <카메라 x,y,z> <보는 곳 x,y,z> <렌즈mm> <지붕 0|1> [너비 높이 샘플]"""
import bpy, sys, math
from mathutils import Vector
a = sys.argv[1:]; bpy.ops.wm.open_mainfile(filepath=a[0]); s = bpy.context.scene; e, t = [Vector((float(q[0]), -float(q[1]), float(q[2]))) for q in (a[2].split(','), a[3].split(','))]
c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); s.collection.objects.link(o); o.location = e; o.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler(); c.lens = float(a[4]); c.clip_end = 900; s.camera = o
if a[5] == '0':
    for q in ('roof2', 'top'): bpy.data.collections[q].hide_render = True
    for q in bpy.data.collections['lamps2'].objects: q.visible_camera = False; q.visible_glossy = False
if len(a) > 9: # 배치 파일(차 위치)
    import json, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import build, cars
    for m in bpy.data.materials: build.M[m.name] = m
    for q in bpy.data.collections: build.C[q.name] = q
    K = cars.kit(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/cars.js'))
    for q in json.load(open(a[9])): cars.put(K, *q)
s.render.engine = 'CYCLES'; s.cycles.samples = int(a[8]) if len(a) > 8 else 24; s.cycles.use_denoising = True; s.cycles.max_bounces = 6; s.render.resolution_x = int(a[6]) if len(a) > 6 else 960; s.render.resolution_y = int(a[7]) if len(a) > 7 else 540; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; s.render.filepath = a[1]; bpy.ops.render.render(write_still=True)
