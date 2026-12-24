"""장면 사진: python still.py <hub.blend> <frames 폴더> <이름> <출력.png> [배율] [샘플]"""
import bpy, sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build, cars
from mathutils import Vector
blend, fr, name, out = sys.argv[1:5]; k = float(sys.argv[5]) if len(sys.argv) > 5 else 1; spp = int(sys.argv[6]) if len(sys.argv) > 6 else 96
SHOT = { # 카메라, 보는 곳, 렌즈, 지붕, 크기, 초점 거리에 둘 곳, 조리개
    'front': ((57.5, 62.2, 1.55), (30, 47.5, 2.9), 27, 1, (1920, 960), (42.7, 51.9, 1), 1.8),
    'aisle': ((2.0, 25.6, 1.25), (4.6, 15.5, .95), 27, 1, (1280, 720), (4.5, 19, .9), 2.0),
    'above': ((74, 101, 66), (29.5, 24.5, 2), 35, 0, (1920, 1080), None, 0),
    'ramp': ((-17.5, 41.5, 5.4), (-3.5, 24, 3.2), 25, 1, (1280, 720), (-7.5, 29, 3), 2.8)}
e, t, lens, roof, (w, h), foc, fs = SHOT[name]; bpy.ops.wm.open_mainfile(filepath=blend); S = bpy.context.scene
for m in bpy.data.materials: build.M[m.name] = m
for q in bpy.data.collections: build.C[q.name] = q
def surface():
    for k_ in ('pave', 'paver', 'lawn'): # 보도블록 줄눈과 잔디 결
        n, l = build.M[k_].node_tree.nodes, build.M[k_].node_tree.links; b = n['Principled BSDF']; c = b.inputs['Base Color'].default_value[:]; g = n.new('ShaderNodeNewGeometry')
        if k_ == 'lawn':
            t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 14; t.inputs['Detail'].default_value = 8; t.inputs['Roughness'].default_value = .75; r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .35; r.color_ramp.elements[1].position = .68; r.color_ramp.elements[0].color = (.022, .055, .010, 1); r.color_ramp.elements[1].color = (.16, .25, .07, 1); l.new(g.outputs['Position'], t.inputs['Vector']); l.new(t.outputs[0], r.inputs[0]); l.new(r.outputs[0], b.inputs['Base Color']); u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = .8; u.inputs['Distance'].default_value = .06; l.new(t.outputs[0], u.inputs['Height']); l.new(u.outputs[0], b.inputs['Normal'])
        else:
            t = n.new('ShaderNodeTexBrick'); t.inputs['Scale'].default_value = 1; t.inputs['Brick Width'].default_value = .9; t.inputs['Row Height'].default_value = .45; t.inputs['Mortar Size'].default_value = .012; t.inputs['Color1'].default_value = [q * 1.08 for q in c[:3]] + [1]; t.inputs['Color2'].default_value = [q * .86 for q in c[:3]] + [1]; t.inputs['Mortar'].default_value = [q * .4 for q in c[:3]] + [1]; l.new(g.outputs['Position'], t.inputs['Vector']); l.new(t.outputs['Color'], b.inputs['Base Color'])
surface()
D = json.load(open(os.path.join(fr, name + '.json'))); K = cars.kit(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/cars.js'))
for kind, x, y, th, col, on, steer, z, pitch in D['cars']:
    if name == 'above' and z < 1 and 0 < x < 60 and y < 40: continue
    o, ws = cars.put(K, kind, x, y, th, col, on=on); o.location.z = z; o.rotation_euler = (0, -pitch, -th)
    for q, axle, side in ws: q.rotation_euler.z += -steer if axle else 0
P = json.load(open(os.path.join(fr, 'people.json'))); pm = build.mat('person', rough=.8); n = pm.node_tree.nodes; a = n.new('ShaderNodeVertexColor'); a.layer_name = 'c'; pm.node_tree.links.new(a.outputs[0], n['Principled BSDF'].inputs['Base Color'])
for look, x, y, th in D['people']:
    q = P[look]; d = bpy.data.meshes.new('person'); d.from_pydata([(vx, -vz, vy) for vx, vy, vz in q['P']], [], [q['I'][i:i + 3] for i in range(0, len(q['I']), 3)]); c = d.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(q['C']): c.data[i].color = (*v, 1)
    d.shade_smooth(); d.materials.append(pm); o = bpy.data.objects.new('person', d); S.collection.objects.link(o); o.location = (x, -y, .15 if y < 49.9 else .02); o.rotation_euler = (0, 0, math.pi / 2 - th)
V = lambda p: Vector((p[0], -p[1], p[2])); c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); S.collection.objects.link(o); o.location = V(e); o.rotation_euler = (V(t) - V(e)).to_track_quat('-Z', 'Y').to_euler(); c.lens = lens; c.clip_end = 900; S.camera = o
if foc: c.dof.use_dof = True; c.dof.focus_distance = (V(foc) - V(e)).length; c.dof.aperture_fstop = fs
if not roof:
    for q in ('roof2', 'top'): bpy.data.collections[q].hide_render = True
    for q in bpy.data.collections['lamps2'].objects: q.visible_camera = False; q.visible_glossy = False
S.render.engine = 'CYCLES'; S.cycles.samples = spp; S.cycles.use_adaptive_sampling = True; S.cycles.adaptive_threshold = .02; S.cycles.use_denoising = True; S.cycles.max_bounces = 8; S.cycles.sample_clamp_indirect = 8; S.render.resolution_x = int(w * k); S.render.resolution_y = int(h * k)
S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = {'front': .55, 'aisle': .25, 'above': 1.0, 'ramp': .6}[name]
S.render.compositor_device = 'CPU'
try: # 밝은 등이 번지는 렌즈 느낌
    g = bpy.data.node_groups.new('post', 'CompositorNodeTree'); S.compositing_node_group = g; g.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor'); r = g.nodes.new('CompositorNodeRLayers'); b = g.nodes.new('CompositorNodeGlare'); z = g.nodes.new('NodeGroupOutput'); b.inputs['Type'].default_value = 'Bloom'; b.inputs['Threshold'].default_value = 1.6; b.inputs['Strength'].default_value = .35; b.inputs['Size'].default_value = .5; g.links.new(r.outputs[0], b.inputs[0]); g.links.new(b.outputs[0], z.inputs[0])
except Exception as x: print('post', x)
S.render.filepath = out; bpy.ops.render.render(write_still=True)
