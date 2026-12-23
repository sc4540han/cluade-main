"""assets/cars.js(tools/build-cars.py가 블렌더로 만든 차)를 다시 블렌더로 읽고, 지붕에 센서를 얹는다."""
import bpy, json, base64, re, os, tempfile, math
import numpy as np
from build import mat, M, cyl, box, group, fix, C
AX = None
def load(path):
    global AX
    s = open(path).read(); m, e = json.JSONDecoder().raw_decode(s[s.index('meta:') + 5:]); tex, _ = json.JSONDecoder().raw_decode(s[s.index(',tex:') + 5:]); d = base64.b64decode(re.search(r',data:"([^"]+)"', s).group(1)); AX = (m['r'], m['axles']); img = {}
    for k, u in tex.items():
        f = tempfile.NamedTemporaryFile(suffix='.' + u[11:u.index(';')].replace('jpeg', 'jpg'), delete=False); f.write(base64.b64decode(u[u.index(',') + 1:])); f.close(); img[k] = bpy.data.images.load(f.name); img[k].pack(); img[k].alpha_mode = 'CHANNEL_PACKED'
    def geo(q):
        a = lambda t, o, n: np.frombuffer(d, t, n, o); v = np.array(q['lo']) + a('<u2', q['p'], q['v'] * 3).reshape(-1, 3) / 65535 * np.array(q['sc']); f = a('<u4' if q['w'] else '<u2', q['x'], q['i']).reshape(-1, 3); uv = np.array(q['ta']) + a('<u2', q['t'], q['v'] * 2).reshape(-1, 2) / 65535 * np.array(q['tb']) if 't' in q else None; n = a('i1', q['n'], q['v'] * 3).reshape(-1, 3) / 127; return v[:, [0, 2, 1]] * [1, -1, 1], f, uv, n[:, [0, 2, 1]] * [1, -1, 1]
    return m, geo, img
def mats(img):
    mat('chrome', (.6, .61, .63), .12, 1); mat('gloss', (.006, .006, .007), .12); mat('trim', (.018, .019, .021), .5); mat('cdark', (.01, .01, .011), .6); mat('cglass', (.008, .011, .014), .02, 0, 0, **{'Coat Weight': .6}); mat('head', (.9, .95, 1), .2, 0, 7); mat('lens', (.8, .85, .9), .05, 0, 0, **{'Alpha': .16}); mat('tail', (1, .02, .01), .25, 0, 3); mat('tyre', (.013, .013, .014), .85); mat('rim', (.35, .36, .38), .25, .95); mat('brake', (.2, .2, .21), .4, .9); mat('plate', (.8, .82, .84), .5); mat('cabin', (.03, .031, .034), .7); mat('pod', (.75, .77, .8), .25); mat('podG', (.004, .005, .008), .05)
    # 도장 색은 물체마다 다르다
    p = mat('paint', (.8, .8, .8), .3, .15, 0, **{'Coat Weight': 1, 'Coat Roughness': .03}); n = p.node_tree.nodes; o = n.new('ShaderNodeObjectInfo'); p.node_tree.links.new(o.outputs['Color'], n['Principled BSDF'].inputs['Base Color'])
    for k in ('sedan', 'suv', 'hatch', 'compact', 'van'):
        q = mat('b_' + k, (.8, .8, .8), .3, .1, 0, **{'Coat Weight': .9, 'Coat Roughness': .04}); n, l = q.node_tree.nodes, q.node_tree.links; t = n.new('ShaderNodeTexImage'); t.image = img[k]; o = n.new('ShaderNodeObjectInfo'); x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; l.new(t.outputs['Alpha'], x.inputs[0]); l.new(t.outputs['Color'], x.inputs[6]); l.new(o.outputs['Color'], x.inputs[7]); l.new(x.outputs[2], n['Principled BSDF'].inputs['Base Color'])
        for s, im in (('w_', img.get(k + 'W')), ('o_', img['optics'])):
            q = mat(s + k, (.5, .5, .5), .5); n = q.node_tree.nodes; t = n.new('ShaderNodeTexImage'); t.image = im; q.node_tree.links.new(t.outputs['Color'], n['Principled BSDF'].inputs['Base Color'])
    for k in ('head', 'tail', 'led'): # 서 있는 차는 등을 끈다: 물체 색의 알파가 1이면 켜짐
        q = M[k] if k != 'led' else mat('podL', (.05, .28, 1), .4, 0, 14); n, l = q.node_tree.nodes, q.node_tree.links; b = n['Principled BSDF']; o = n.new('ShaderNodeObjectInfo'); x = n.new('ShaderNodeMath'); x.operation = 'MULTIPLY'; x.inputs[1].default_value = b.inputs['Emission Strength'].default_value; l.new(o.outputs['Alpha'], x.inputs[0]); l.new(x.outputs[0], b.inputs['Emission Strength'])
def mesh(name, parts): # parts [(v, f, uv, n, 재질)]
    V, F, U, I, N, at = [], [], [], [], [], 0
    for v, f, uv, n, m in parts: V.append(v); F.append(f.astype("i8") + at); at += len(v); U.append(uv if uv is not None else np.zeros((len(v), 2))); N.append(n); I.append(m)
    d = bpy.data.meshes.new(name); d.from_pydata(np.concatenate(V).tolist(), [], np.concatenate(F).tolist()); u = d.uv_layers.new(name='UVMap'); li = np.zeros(len(d.loops), 'i'); d.loops.foreach_get('vertex_index', li); u.data.foreach_set('uv', np.concatenate(U)[li].ravel().astype('f'))
    k = np.concatenate([np.full(len(f), i) for i, f in enumerate(F)]); [d.materials.append(M[m]) for m in I]; d.polygons.foreach_set('material_index', k.astype('i')); d.shade_smooth(); d.normals_split_custom_set_from_vertices(np.concatenate(N).tolist()); return d
def pod(h, x): # 지붕 센서: 낮은 받침과 라이다 원통
    out = []
    import bmesh
    for prof, m in (([(.30, h - .05), (.29, h + .015), (.2, h + .04), (0, h + .042)], 'pod'), ([(.095, h + .04), (.1, h + .05), (.1, h + .15), (.095, h + .16)], 'podG'), ([(.1, h + .16), (.104, h + .165), (.095, h + .19), (0, h + .195)], 'pod'), ([(.101, h + .043), (.112, h + .043), (.112, h + .055), (.101, h + .055)], 'podL')):
        n = 28; v = np.array([(x + r * math.cos(2 * math.pi * i / n) * (1.25 if r > .19 else 1), r * math.sin(2 * math.pi * i / n) * (1.25 if r > .19 else 1), z) for r, z in prof for i in range(n)]); f = np.array([t for j in range(len(prof) - 1) for i in range(n) for a, b, c, e in [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i)] for t in ((a, b, c), (a, c, e))])
        nr = np.array([(math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n), .35 if m != 'podG' else 0) for r, z in prof for i in range(n)]); nr[[len(nr) - n + i for i in range(n)]] = (0, 0, 1) if m == 'pod' else nr[-1]; out.append((v, f, None, nr / np.linalg.norm(nr, axis=1)[:, None], m))
    return out
PAINT = {'white': (.78, .79, .80, 1), 'black': (.012, .013, .016, 1), 'silver': (.36, .38, .41, 1), 'navy': (.02, .045, .12, 1), 'grey': (.09, .1, .115, 1)}
def kit(path):
    m, geo, img = load(path); mats(img); K = {}; tr = {'glass': 'cglass', 'dark': 'cdark', 'rim': 'rim'}
    wheel = [(*geo(q), tr.get(k, k)) for k, q in m['wheel'].items()]
    K['ego'] = mesh('ego', [(*geo(q), tr.get(k, k)) for k, q in m['ego'].items()] + pod(1.545, 1.05)); K['wheel'] = mesh('wheel', wheel); K['x5'] = mesh('x5', [(*geo(q), tr.get(k, k)) for k, q in m['x5'].items()] + pod(1.545, 1.05))
    for k in ('sedan', 'suv', 'hatch', 'compact'):
        g = {a: geo(q) for a, q in m[k].items()}; b = g['body'][0]; h = b[:, 2].max(); top = b[b[:, 2] > h - .02]; K[k] = mesh(k, [(*g['body'], 'b_' + k), (*g['glass'], 'cglass'), (*g['optics'], 'o_' + k), (*g['wheel'], 'w_' + k)] + pod(h, float(top[:, 0].mean())))
    return K
def put(K, kind, x, y, th, col, coll='cars', on=1):
    o = bpy.data.objects.new(kind, K[kind]); group(coll).objects.link(o); o.location = (x, -y, 0); o.rotation_euler = (0, 0, -th); o.color = (*PAINT[col][:3], on); o['w'] = []; ws = []
    if kind == 'ego':
        r, ax = AX
        for i, a in enumerate(ax):
            for s in (-1, 1): w = bpy.data.objects.new('wheel', K['wheel']); group(coll).objects.link(w); w.parent = o; w.location = (a, s * .742, r); w.rotation_mode = 'ZYX'; w.rotation_euler = (0, 0, math.pi if s < 0 else 0); ws.append((w, i, s))
    return o, ws
