"""빛을 굽는다: python bake.py <hub.blend> <출력 폴더> <floor|ground|shell|roof|env|pano|mesh> [샘플]"""
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
blend, out, what = sys.argv[1:4]; spp = int(sys.argv[4]) if len(sys.argv) > 4 else 64; os.makedirs(out, exist_ok=True); bpy.ops.wm.open_mainfile(filepath=blend); S = bpy.context.scene; col = bpy.data.collections; S.render.engine = 'CYCLES'; S.cycles.samples = spp
FL, GR = (-1, -1, 61, 48), (-70, -60, 130, 100)
def one(names, coll, by=None):
    obs = [o for o in list(col[coll].objects) if names is None or o.name.split('.')[0] in names]; bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.convert(target='MESH'); obs = [o for o in bpy.context.selected_objects]
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join() if len(obs) > 1 else None; o = bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(); return o
def planar(o, r):
    d = o.data; u = d.uv_layers.get('LM') or d.uv_layers.new(name='LM')
    for l in d.loops: c = d.vertices[l.vertex_index].co; u.data[l.index].uv = ((c.x - r[0]) / (r[2] - r[0]), 1 - (-c.y - r[1]) / (r[3] - r[1]))
    d.uv_layers.active = u; u.active_render = True
def atlas(o, margin):
    d = o.data; u = d.uv_layers.new(name='LM'); d.uv_layers.active = u; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=margin, area_weight=.0, correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
SHELL = lambda: one(None, 'shell'); ROOF = lambda: one({'ceiling', 'beam', 'tray'}, 'roof')
def outward(obs): # 굽기는 면의 앞쪽 빛만 담는다. 광선을 쏘아 트인 쪽을 앞으로 삼는다
    import bmesh; from mathutils.bvhtree import BVHTree
    V, F = [], []
    for o in obs: k = len(V); V += [v.co.copy() for v in o.data.vertices]; F += [[i + k for i in p.vertices] for p in o.data.polygons]
    for o in col['top'].objects: # 지붕 윗면과 땅도 막는 면으로 친다
        if o.name.split('.')[0] in ('deck', 'pv') and o.type == 'MESH': k = len(V); V += [o.matrix_world @ v.co for v in o.data.vertices]; F += [[i + k for i in p.vertices] for p in o.data.polygons]
    k = len(V); V += [Vector(q) for q in ((-300, -300, -.05), (400, -300, -.05), (400, 300, -.05), (-300, 300, -.05))]; F.append([k, k + 1, k + 2, k + 3]); T = BVHTree.FromPolygons(V, F); tot = 0
    def room(c, n):
        t = n.orthogonal().normalized(); b = n.cross(t); r = 0
        for d in (n, n + t * .8, n - t * .8, n + b * .8, n - b * .8): h = T.ray_cast(c + n * .004, d.normalized(), 4); r += h[3] if h[0] else 4
        return r
    for o in obs:
        m = bmesh.new(); m.from_mesh(o.data); m.normal_update()
        bad = [f for f in m.faces if (f.normal.z < 0 if abs(f.normal.z) > .3 else False)] if o.name in ('floor', 'floor2', 'ground') else [f for f in m.faces if room(f.calc_center_median(), -f.normal) > room(f.calc_center_median(), f.normal) * 1.05]; bmesh.ops.reverse_faces(m, faces=bad); tot += len(bad); m.to_mesh(o.data); m.free(); print('flip', o.name, len(bad), len(o.data.polygons))
def layout(): # 굽기와 내보내기가 같은 UV를 쓰도록 순서를 고정한다
    f = one({'floor', 'lines', 'tags'}, 'floor'); f.name = 'floor'; planar(f, FL); g = one(None, 'ground'); g.name = 'ground'; planar(g, GR); s = SHELL(); s.name = 'shell'; r = ROOF(); r.name = 'roof'; f2 = one({'floor', 'lines', 'tags'}, 'floor2'); f2.name = 'floor2'; planar(f2, FL); s2 = one(None, 'shell2'); s2.name = 'shell2'; rp = one(None, 'ramp'); rp.name = 'ramp'; outward([f, g, s, r, f2, s2, rp]); atlas(s, .002); atlas(r, .002); atlas(s2, .002); atlas(rp, .003); return dict(floor=f, ground=g, shell=s, roof=r, floor2=f2, shell2=s2, ramp=rp)
def save(px, w, h, name, top=None): # 제곱근으로 눌러 담은 8비트. 화면에서 제곱해 펼친다
    a = px.reshape(h, w, 4)[..., :3]; m = top or float(np.percentile(a.max(-1)[a.max(-1) > 0], 99.6)); a = np.sqrt(np.clip(a / m, 0, 1)); im = bpy.data.images.new(name, w, h); im.colorspace_settings.name = 'Non-Color'; q = np.ones((h, w, 4), 'f'); q[..., :3] = a; im.pixels.foreach_set(q.ravel()); im.filepath_raw = os.path.join(out, name + '.png'); im.file_format = 'PNG'; im.save(); json.dump(m, open(os.path.join(out, name + '.json'), 'w')); print('saved', name, m)
def denoise(im, w, h): # 평면에 붙여 1번 찍으면서 OIDN으로 잡음을 지운다
    s = bpy.data.scenes.new('dn'); c = bpy.data.cameras.new('dn'); c.type = 'ORTHO'; c.ortho_scale = max(w, h) / 1000; o = bpy.data.objects.new('dn', c); o.location = (0, 0, 5); s.collection.objects.link(o); s.camera = o; d = bpy.data.meshes.new('dn'); x, y = w / 2000, h / 2000; d.from_pydata([(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0)], [], [(0, 1, 2, 3)]); u = d.uv_layers.new(); [setattr(u.data[i], 'uv', q) for i, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1)))]
    m = bpy.data.materials.new('dn'); m.use_nodes = True; n = m.node_tree.nodes; n.clear(); t = n.new('ShaderNodeTexImage'); t.image = im; e = n.new('ShaderNodeEmission'); k = n.new('ShaderNodeOutputMaterial'); m.node_tree.links.new(t.outputs[0], e.inputs[0]); m.node_tree.links.new(e.outputs[0], k.inputs[0]); d.materials.append(m); s.collection.objects.link(bpy.data.objects.new('dn', d))
    s.render.engine = 'CYCLES'; s.cycles.samples = 1; s.cycles.use_denoising = True; s.cycles.denoising_input_passes = 'RGB'; s.cycles.pixel_filter_type = 'BOX'; s.cycles.filter_width = .01; s.render.resolution_x = w; s.render.resolution_y = h; s.view_settings.view_transform = 'Raw'; f = os.path.join(out, what + '.exr'); s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_depth = '32'; s.render.filepath = f; bpy.ops.render.render(write_still=True, scene='dn'); r = bpy.data.images.load(f); p = np.empty(w * h * 4, 'f'); r.pixels.foreach_get(p); os.remove(f); return p
if what in ('floor', 'floor2', 'ground', 'shell', 'shell2', 'ramp', 'roof'):
    B = layout(); w, h = dict(floor=(1280, 1012), floor2=(1280, 1012), shell2=(2048, 2048), ramp=(1024, 1024), ground=(2048, 1638), shell=(2048, 2048), roof=(1024, 1024))[what]; o = B[what]
    if what in ('floor', 'floor2', 'ground'): # 선은 바닥과 같은 자리라 빼고 굽는다
        import bmesh; m = bmesh.new(); m.from_mesh(o.data); no = {i for i, q in enumerate(o.data.materials) if q.name in ('line', 'mute')}; bmesh.ops.delete(m, geom=[f for f in m.faces if f.material_index in no], context='FACES'); m.to_mesh(o.data); m.free()
    for n in ('glass', 'glass2', 'plants', 'city'): col[n].hide_render = True
    im = bpy.data.images.new('bake', w, h, float_buffer=True); im.colorspace_settings.name = 'Non-Color'
    for s in o.material_slots: n = s.material.node_tree.nodes; t = n.new('ShaderNodeTexImage'); t.image = im; n.active = t
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; S.cycles.max_bounces = 5; S.cycles.sample_clamp_indirect = 6; S.render.bake.use_pass_direct = True; S.render.bake.use_pass_indirect = True; S.render.bake.use_pass_color = False; S.render.bake.margin = 6; S.render.bake.margin_type = 'EXTEND'
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}); save(denoise(im, w, h), w, h, 'lm-' + what, 5 if what not in ('floor', 'floor2', 'ground') else None) # 등 바로 옆의 아주 밝은 점은 잘라 낸다
elif what == 'plaza': # 승하차 보도는 밑에 깔린 차도와 자리가 겹쳐, 따로 구워 거리 빛 위에 덮는다
    import bmesh; o = layout()['ground']; w, h = 2048, 1638; [setattr(col[n], 'hide_render', True) for n in ('glass', 'glass2', 'plants', 'city')]; m = bmesh.new(); m.from_mesh(o.data); ok = {i for i, q in enumerate(o.data.materials) if q.name in ('paver', 'curb')}; bmesh.ops.delete(m, geom=[f for f in m.faces if f.material_index not in ok], context='FACES'); m.to_mesh(o.data); m.free()
    im = bpy.data.images.new('bake', w, h, float_buffer=True); im.colorspace_settings.name = 'Non-Color'
    for s in o.material_slots: n = s.material.node_tree.nodes; t = n.new('ShaderNodeTexImage'); t.image = im; n.active = t
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; S.cycles.max_bounces = 5; S.render.bake.use_pass_color = False; S.render.bake.margin = 6; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}); a = np.empty(w * h * 4, 'f'); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)
    f = os.path.join(out, 'lm-ground.png'); top = json.load(open(os.path.join(out, 'lm-ground.json'))); b = bpy.data.images.load(f); b.colorspace_settings.name = 'Non-Color'; q = np.empty(w * h * 4, 'f'); b.pixels.foreach_get(q); q = q.reshape(h, w, 4); px = lambda x, y: (int((x - GR[0]) / (GR[2] - GR[0]) * w), int((1 - (y - GR[1]) / (GR[3] - GR[1])) * h)); (x0, y1), (x1, y0) = px(5.9, 47.1), px(52.1, 50.02); c = a[y0:y1, x0:x1, :3]; k = c.max(-1) > 1e-4
    for _ in range(3): d = np.pad(c, ((1, 1), (1, 1), (0, 0)), 'edge'); c = np.where(k[..., None], (d[1:-1, 1:-1] * 2 + d[:-2, 1:-1] + d[2:, 1:-1] + d[1:-1, :-2] + d[1:-1, 2:]) / 6, c)
    z = q[y0:y1, x0:x1, :3]; z[k] = np.sqrt(np.clip(c[k] / top, 0, 1)); b.pixels.foreach_set(q.ravel()); b.filepath_raw = f; b.file_format = 'PNG'; b.save(); print('saved plaza', c[k].mean())
elif what in ('env', 'pano'):
    c = bpy.data.cameras.new('e'); o = bpy.data.objects.new('e', c); S.collection.objects.link(o); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; S.camera = o; S.cycles.use_denoising = True; S.view_settings.view_transform = 'Raw'; S.render.image_settings.file_format = 'OPEN_EXR'; S.render.image_settings.color_depth = '32'
    def shot(name, p, w, h):
        o.location = (p[0], -p[1], p[2]); o.rotation_euler = (math.pi / 2, 0, 0); S.render.resolution_x = w; S.render.resolution_y = h; f = os.path.join(out, name + '.exr'); S.render.filepath = f; bpy.ops.render.render(write_still=True); r = bpy.data.images.load(f); q = np.empty(w * h * 4, 'f'); r.pixels.foreach_get(q); os.remove(f); return q
    if what == 'env':
        for name, p in (('in', (27.5, 20, 1.4)), ('out', (29, 57, 1.5))): # 차에 비치는 주변: RGBE로 저장
            q = shot('env-' + name, p, 512, 256).reshape(256, 512, 4)[::-1, :, :3]; m = np.maximum(q.max(-1), 1e-9); e = np.ceil(np.log2(m)); v = np.clip(q / np.exp2(e)[..., None] * 255, 0, 255); np.concatenate([v, np.clip(e + 128, 0, 255)[..., None]], -1).astype('u1').tofile(os.path.join(out, 'env-' + name + '.bin'))
    else:
        for n in ('shell', 'roof', 'lamps', 'light', 'glass', 'plants', 'floor', 'shell2', 'roof2', 'top', 'lamps2', 'light2', 'lightR', 'glass2', 'floor2', 'ramp', 'town', 'lightT'): col[n].hide_render = True
        q = shot('pano', (30, 25, 6), 4096, 2048); save(q.reshape(2048, 4096, 4)[940:].ravel(), 4096, 1108, 'pano', 2.2)
else:
    B = layout(); T = {'white': 'white'}
    lt = one(None, 'light'); lt.name = 'light'; lp = one({'lamp'}, 'lamps'); lp.name = 'lamps'; gl = one(None, 'glass'); gl.name = 'glass'; dk = one({'deck', 'roofEdge', 'pv', 'sedum'}, 'top'); dk.name = 'deck'; l2 = one(None, 'light2'); l2.name = 'light2'; lr = one(None, 'lightR'); lr.name = 'lightR'; g2 = one(None, 'glass2'); g2.name = 'glass2'; tw = one(None, 'town'); tw.name = 'town'; lt2 = one(None, 'lightT'); lt2.name = 'lightT'
    keep = [*B.values(), lt, lp, gl, dk, l2, lr, g2, tw, lt2]; bpy.ops.object.select_all(action='DESELECT')
    for o in keep: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'hub.glb'), use_selection=True, export_apply=True, export_yup=True, export_texcoords=True, export_normals=True, export_animations=False, export_lights=False, export_cameras=False, export_image_format='NONE')
    P = {}; bpy.ops.object.select_all(action='DESELECT')
    for o in col['plants'].objects: P.setdefault(o.data.name, []).append([round(v, 3) for v in (o.location.x, o.location.z, -o.location.y, o.rotation_euler.z, o.scale.x)])
    bpy.context.view_layer.update(); P = {}
    for o in col['plants'].objects: m = o.matrix_world; P.setdefault(o.data.name, []).append([round(v, 3) for v in (m.translation.x, m.translation.z, -m.translation.y, m.to_euler().z, m.to_scale().x)])
    json.dump(P, open(os.path.join(out, 'plants.json'), 'w')); sel = []
    for k in P: o = bpy.data.objects.new(k, bpy.data.meshes[k]); S.collection.objects.link(o); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'plants.glb'), use_selection=True, export_yup=True, export_animations=False); print({k: (len(v), len(bpy.data.meshes[k].polygons)) for k, v in P.items()})
