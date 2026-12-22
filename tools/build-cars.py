# Blender(bpy)로 차량 자산을 만든다.  python build-cars.py <digital-car-3d/G05> <car-pack.glb(압축 해제본)> <기존 cars.js> <출력 폴더>
import bpy, sys, os, json, base64, glob, re, io
import numpy as np
from mathutils import Matrix, Vector
G05, PACK, OLD, OUT = [os.path.abspath(p) for p in sys.argv[-4:]]
meta, chunks, off = {}, [], 0
def push(a):
    global off
    b = a.tobytes(); b += b'\0' * (-len(b) % 4); at = off; chunks.append(b); off += len(b); return at
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
def bake(o):  # 월드 좌표로 굳힌다
    bpy.context.view_layer.update(); m = o.matrix_world.copy(); o.data = o.data.copy(); o.parent = None; o.matrix_world = Matrix(); o.data.transform(m)
    if m.determinant() < 0: o.data.flip_normals()
def join(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    return obs[0]
def islands(o, size):  # 멀리서 안 보이는 작은 조각을 지운다
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); seen = set(); kill = []
    for v in b.verts:
        if v in seen: continue
        st, g = [v], []; seen.add(v)
        while st:
            q = st.pop(); g.append(q)
            for e in q.link_edges:
                w = e.other_vert(q)
                if w not in seen: seen.add(w); st.append(w)
        d = [max(q.co[i] for q in g) - min(q.co[i] for q in g) for i in range(3)]
        if max(d) < size: kill += g
    bmesh.ops.delete(b, geom=kill, context='VERTS'); b.to_mesh(o.data); b.free()
def reduce(o, faces, small=0):
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n <= faces: return
    # 법선 때문에 갈라진 정점을 먼저 붙여야 면을 줄여도 표면이 찢어지지 않는다
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=.25 if small else .06); b.to_mesh(o.data); b.free()
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    if o.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
    if small: islands(o, small)
    n = max(1, sum(len(p.vertices) - 2 for p in o.data.polygons))
    if n <= faces: faces = n
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = faces / n; m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d'); o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=.61)
def cull(B, through):  # 바깥에서 어느 방향으로도 보이지 않는 면을 지운다. through: 빛이 지나가는 재질
    import bmesh
    from mathutils.bvhtree import BVHTree
    V, F = [], []
    for k, o in B.items():
        if k in through: continue
        at = len(V); V += [v.co[:] for v in o.data.vertices]; F += [[at + i for i in p.vertices] for p in o.data.polygons]
    T = BVHTree.FromPolygons(V, F); D = []
    for i in range(40):
        z = 1 - 1.35 * (i + .5) / 40; a = i * 2.39996; q = (1 - z * z) ** .5; D.append(Vector((q * np.cos(a), q * np.sin(a), z)))
    for k, o in B.items():
        b = bmesh.new(); b.from_mesh(o.data); kill = []; n = len(b.faces)
        for f in b.faces:
            c = f.calc_center_median(); d0 = sorted(D, key=lambda d: -abs(d.dot(f.normal)))[:26]
            if all(T.ray_cast(c + d * .08, d)[0] is not None for d in d0): kill.append(f)
        bmesh.ops.delete(b, geom=kill, context='FACES'); b.to_mesh(o.data); b.free(); print('# cull', k, n, '->', n - len(kill))
def grab(o, uv=False):
    me = o.data; me.calc_loop_triangles(); L = len(me.loops)
    co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    vi = np.empty(L, 'i4'); me.loops.foreach_get('vertex_index', vi); nr = np.empty(L * 3, 'f4'); me.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3)
    tri = np.empty(len(me.loop_triangles) * 3, 'i4'); me.loop_triangles.foreach_get('loops', tri)
    p, q = co[vi][tri], nr[tri]; q = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-6)
    t = None
    if uv: t = np.empty(L * 2, 'f4'); me.uv_layers.active.data.foreach_get('uv', t); t = t.reshape(-1, 2)[tri]
    return p, q, t
def emit(name, part, p, n, t=None):  # Blender(Z 위) → 엔진(x 앞, y 위, z 오른쪽)
    p = np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1); n = np.stack([n[:, 0], n[:, 2], -n[:, 1]], 1)
    lo, hi = p.min(0), p.max(0); sc = np.maximum(hi - lo, 1e-6); qp = np.round((p - lo) / sc * 65535).astype('u2'); qn = np.round(n * 127).astype('i1')
    key = np.concatenate([qp, qn.astype('i4')] + ([np.round(t * 4096).astype('i4')] if t is not None else []), 1).astype('i8')
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); f = inv.reshape(-1, 3); f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    m = dict(v=len(first), i=f.size, lo=[round(float(x), 5) for x in lo], sc=[round(float(x), 5) for x in sc], p=push(qp[first]), n=push(qn[first]), x=push(f.astype('u4' if len(first) > 65535 else 'u2').reshape(-1)), w=int(len(first) > 65535))
    if t is not None: u = t[first]; a, b = u.min(0), np.maximum(np.ptp(u, 0), 1e-6); m['t'] = push(np.round((u - a) / b * 65535).astype('u2')); m['ta'] = [float(x) for x in a]; m['tb'] = [float(x) for x in b]
    meta.setdefault(name, {})[part] = m; print('#', name, part, f.shape[0])

# 1. BMW X5 (G05): 재질을 엔진의 재질 묶음으로 정리한다
def bucket(file, obj, mat):
    if 'Emblem' in file or 'none' in mat or 'void' in obj or re.search('Emblem|Logo', obj): return None
    if '_I_' in mat: return None if re.search('Door_B_int|Door_F_int|Tailgate|Hood', obj) else 'cabin'
    if 'Paint' in mat and 'Rim' not in mat: return 'paint'
    if 'LicensePlate' in mat: return 'plate'
    if 'Headlight' in obj or 'Indicators_F' in obj: return 'head' if 'lighteffect' in obj and not 'Fog' in obj else 'lens' if re.search('Lens|glass|body', obj) else 'trim' if 'plastic' in obj else 'chrome'
    if 'light' in obj.lower() and ('Tail' in obj or '_B_' in obj): return 'tail' if re.search('lens_red|glass_red|lighteffect', obj) and not re.search('Revers|Fog|Indic', obj) else 'chrome' if 'Chrome' in obj else 'dark'
    if re.search('LightEffect|Emission', mat): return None
    if 'Glass_Print' in mat: return 'dark'
    if 'Glass' in mat or 'Lens' in mat: return 'glass'
    if re.search('Chrome|Aluminum_light', mat): return 'chrome'
    if 'glossy' in mat: return 'gloss'
    return 'trim'
def x5():
    reset(); B = {}
    for f in sorted(glob.glob(G05 + '/meshes/**/*.gltf', recursive=True)):
        if 'Wheels' in f or 'Emblem' in f: continue
        a = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f); new = [o for o in bpy.data.objects if o not in a]
        for o in new:
            if o.type != 'MESH': continue
            k = bucket(os.path.basename(f), o.name, o.data.materials[0].name if o.data.materials and o.data.materials[0] else 'none')
            if not k: continue
            bake(o); q = np.empty(len(o.data.vertices) * 3, 'f4'); o.data.vertices.foreach_get('co', q); q = q.reshape(-1, 3)
            # 한쪽만 들어 있는 부품(문, 사이드미러, 보닛)은 좌우 대칭으로 복제한다
            if re.search('Door_|SideMirror|Hood_paint', o.name) and (q[:, 1].max() < 5 or q[:, 1].min() > -5):
                d = o.copy(); d.data = o.data.copy(); bpy.context.collection.objects.link(d); d.data.transform(Matrix.Scale(-1, 4, (0, 1, 0))); d.data.flip_normals(); B.setdefault(k, []).append(d)
            B.setdefault(k, []).append(o)
    return {k: join(v) for k, v in B.items()}
S = 4.4 / 4.935 * .01  # 원본은 cm. 전장 4.4 m로 줄인다
LOD0 = dict(paint=46000, trim=17000, gloss=9000, chrome=12000, cabin=15000, glass=4000, dark=3000, lens=4000, head=2500, tail=5000)
LOD1 = dict(paint=13000, trim=7000, gloss=4500, chrome=5500, glass=700, dark=500, lens=900, head=260, tail=700, plate=80)
def wheels():
    a = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=G05 + '/meshes/Wheels/O_G05_Wheels.gltf'); W = {}
    for o in [o for o in bpy.data.objects if o not in a and o.type == 'MESH']:
        bake(o); k = 'tyre' if 'Tire' in o.name else 'rim' if re.search('Rim', o.name) else 'brake' if 'Caliper' in o.name else 'chrome' if re.search('Disk|Connect', o.name) else 'dark'; W.setdefault(k, []).append(o)
    return {k: join(v) for k, v in W.items()}
AX = None
for name, lod in (('ego', LOD0), ('x5', LOD1)):
    B = x5(); W = wheels()
    cull({k: o for k, o in B.items() if k in lod}, ('lens',) if name == 'x5' else ('lens', 'glass'))
    allp = np.concatenate([grab(o)[0] for o in B.values()]); lo, hi = allp.min(0), allp.max(0); R = grab(W['tyre'])[0]; r = float((R[:, 2].max() - R[:, 2].min()) / 2)
    print('# box', lo, hi, 'r', r)
    fx = float(lo[0]) + 87.0; WB = 297.5; rx = fx + WB  # G05 제원: 앞 오버행 87 cm, 축간거리 297.5 cm
    dx = float(1.3 - (rx - (lo[0] + hi[0]) / 2) * S); T = lambda p: np.stack([(rx - p[:, 0]) * S + dx, -p[:, 1] * S, (p[:, 2] + r) * S], 1); N = lambda n: np.stack([-n[:, 0], -n[:, 1], n[:, 2]], 1)
    if name == 'ego': meta['r'] = r * S; meta['axles'] = [dx, dx + WB * S]
    for k, o in B.items():
        if k in lod or name == 'ego':
            reduce(o, lod.get(k, 1e9), 9 if name == 'x5' and k in ('trim', 'gloss', 'chrome') else 0); p, n, _ = grab(o); emit(name, k, T(p), N(n))
    for k, o in W.items():
        if name == 'x5': 
            if k not in ('tyre', 'rim'): continue
            reduce(o, 420 if k == 'tyre' else 640)
        p, n, _ = grab(o); c = R.min(0) / 2 + R.max(0) / 2; p = p - np.array([c[0], c[1], c[2]])
        if name == 'ego': emit('wheel', k, np.stack([-p[:, 0], -p[:, 1], p[:, 2]], 1) * S, N(n)); continue
        P, Q = [], []
        for x in meta['axles']:
            for s in (-1, 1): P.append(np.stack([x + s * p[:, 0] * S, s * p[:, 1] * S + s * -.74, (p[:, 2] + r) * S], 1)); Q.append(np.stack([s * n[:, 0], s * n[:, 1], n[:, 2]], 1))
        emit('x5', k, np.concatenate(P), np.concatenate(Q))

# 2. 일반 승용차 팩: 차체를 바로 세우고, 도장면을 마스크(알파)로 분리한다
reset(); bpy.ops.import_scene.gltf(filepath=PACK); bpy.context.view_layer.update()
BODIES = dict(compact='Compact Body', hatch='Hatchback Body', sedan='Sedan Body', van='minivan body', suv='SUV Body')
tex = {}
def image(mat):
    for n in mat.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED' and n.inputs['Base Color'].is_linked:
            q = n.inputs['Base Color'].links[0].from_node
            while q.type != 'TEX_IMAGE': q = [i for i in q.inputs if i.is_linked][0].links[0].from_node
            return q.image
def pixels(im): a = np.empty(im.size[0] * im.size[1] * 4, 'f4'); im.pixels.foreach_get(a); return a.reshape(im.size[1], im.size[0], 4)
def save(a, w=512):
    h = a.shape[0]; im = bpy.data.images.new('o', a.shape[1], h, alpha=True); im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(a.astype('f4').reshape(-1)); im.file_format = 'PNG'; p = '/tmp/_car.png'; im.filepath_raw = p; im.save(); return 'data:image/png;base64,' + base64.b64encode(open(p, 'rb').read()).decode()
mesh = [o for o in bpy.data.objects if o.type == 'MESH' and 'Cylinder' not in o.name]
wheelsAll = [o for o in mesh if o.name.startswith('Wheel') and '_Body_' not in o.name]
for name, base in BODIES.items():
    parts = {k: next(o for o in mesh if o.name.startswith(f'{base}_{k}')) for k in ('Body', 'Glass', 'Optics')}
    b = parts['Body']; M = b.matrix_world; c = M @ (sum((Vector(v) for v in b.bound_box), Vector()) / 8)
    mine = sorted(wheelsAll, key=lambda o: ((o.matrix_world @ (sum((Vector(v) for v in o.bound_box), Vector()) / 8)) - c).length)[:4]
    ctr = [o.matrix_world @ (sum((Vector(v) for v in o.bound_box), Vector()) / 8) for o in mine]
    # 바퀴 네 개로 진행 방향을 구한다 (긴 쪽이 축간거리)
    d = sorted([(ctr[0] - q, q) for q in ctr[1:]], key=lambda t: t[0].length); fw = d[1][0].normalized(); fw.z = 0; fw.normalize()
    lamp = np.array([list(parts['Glass'].matrix_world @ v.co) for v in parts['Glass'].data.vertices]).mean(0)
    pts = np.array([list(M @ v.co) for v in b.data.vertices]); F = np.array(fw); sd = np.array([-F[1], F[0], 0]); a = pts @ F
    # 보닛 쪽이 낮다: 양 끝 25%의 최고 높이를 비교
    L0, L1 = a.min(), a.max(); front = pts[a > L1 - .25 * (L1 - L0)][:, 2].max(); back = pts[a < L0 + .25 * (L1 - L0)][:, 2].max()
    if front > back: F, sd = -F, -sd
    a = pts @ F; ax = [np.array(q) @ F for q in ctr]; rear = (sorted(ax)[0] + sorted(ax)[1]) / 2; mid = np.mean([np.array(q) @ sd for q in ctr]); k = min(4.4 / (a.max() - a.min()), 1.08); shift = 1.3 - ((a.max() + a.min()) / 2 - rear) * k
    z0 = min((o.matrix_world @ v.co).z for o in mine for v in o.data.vertices)
    print('#', name, 'len', round(float(a.max() - a.min()), 2), 'scale', round(float(k), 3), 'front/back', round(float(front), 2), round(float(back), 2))
    def xf(o, uv):
        p, n, t = grab(o, uv); W = np.array(o.matrix_world); p = p @ W[:3, :3].T + W[:3, 3]; nn = n @ np.linalg.inv(W[:3, :3]); nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-6)
        if np.linalg.det(W[:3, :3]) < 0: p = p.reshape(-1, 3, 3)[:, ::-1].reshape(-1, 3); nn = nn.reshape(-1, 3, 3)[:, ::-1].reshape(-1, 3); t = None if t is None else t.reshape(-1, 3, 2)[:, ::-1].reshape(-1, 2)
        return np.stack([(p @ F - rear) * k + shift, (p @ sd - mid) * k, (p[:, 2] - z0) * k], 1), np.stack([nn @ F, nn @ sd, nn[:, 2]], 1), t
    body = xf(b, True); emit(name, 'body', *body); g = xf(parts['Glass'], False); emit(name, 'glass', g[0], g[1]); emit(name, 'optics', *xf(parts['Optics'], True))
    w = [xf(o, True) for o in mine]; emit(name, 'wheel', *[np.concatenate([q[i] for q in w]) for i in range(3)])
    px = pixels(image(b.data.materials[0])).copy(); rgb = px[..., :3]; mx, mn = rgb.max(-1), rgb.min(-1); sat = (mx - mn) / np.maximum(mx, 1e-4); mask = np.clip((sat - .45) / .3, 0, 1) * np.clip(mx / .04, 0, 1)
    if name == 'suv': mask = mask * 0
    ref = np.percentile(mx[mask > .9], 85) if (mask > .9).any() else 1; g = np.clip(mx / ref, 0, 1) ** .8; out = np.where(mask[..., None] > .02, g[..., None], rgb); px = np.concatenate([np.clip(out, 0, 1), np.clip(mask, .004, 1)[..., None]], -1)
    tex[name] = save(px); tex[name + 'W'] = save(np.concatenate([pixels(image(mine[0].data.materials[0]))[::2, ::2, :3], np.ones((256, 256, 1))], -1))
    if 'optics' not in tex: tex['optics'] = save(np.concatenate([pixels(image(parts['Optics'].data.materials[0]))[..., :3], np.ones((512, 512, 1))], -1))

# 3. 덮개를 씌운 차는 이전 자산을 그대로 옮긴다
old = open(OLD).read(); m = json.loads(re.search(r'meta:(\{.*?\}),(?:tex:.*?,)?data:', old, re.S).group(1)); d = base64.b64decode(re.search(r'data:"([^"]+)"\};', old).group(1))
C = m['covered']['cover']; n = dict(C)
for k, size in dict(p=C['v'] * 6, n=C['v'] * 3, i=C['c'] * C['w'], uv=C['v'] * 8).items(): n[k] = push(np.frombuffer(d[C[k]:C[k] + size], 'u1'))
meta['covered'] = {'cover': n}
raw = b''.join(chunks); open(os.path.join(OUT, 'cars.js'), 'w').write('(self.ASSETS=self.ASSETS||{}).cars={meta:' + json.dumps(meta) + ',tex:' + json.dumps(tex) + ',data:"' + base64.b64encode(raw).decode() + '"};\n'); print('# bytes', len(raw), sum(map(len, tex.values())), {k: v for k, v in meta.items() if not isinstance(v, dict)})
