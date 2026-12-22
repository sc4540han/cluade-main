"""보행자 모델 만들기: python3 tools/build-person.py <MakeHuman data 폴더> <출력 person.js>
MakeHuman 기본 몸(CC0)에 옷 본(helper-tights)을 부풀려 후드티, 바지, 운동화를 입히고, 뼈 163개를 18개로 합친다."""
import base64, json, struct, sys
import numpy as np
D, OUT = sys.argv[1], sys.argv[2]
V, G, g = [], {}, None
for l in open(D + '/base.obj'):
    p = l.split()
    if not p: continue
    if p[0] == 'v': V.append([float(x) for x in p[1:4]])
    elif p[0] == 'g': g = p[1]
    elif p[0] == 'f': G.setdefault(g, []).append([int(x.split('/')[0]) - 1 for x in p[1:]])
V = np.array(V)
for t in ['asian-male-young', 'universal-male-young-averagemuscle-averageweight']:
    for l in open(f'{D}/{t}.target'):
        p = l.split()
        if len(p) == 4 and p[0][0] != '#': V[int(p[0])] += [float(x) for x in p[1:]]
sk = json.load(open(D + '/default.mhskel')); W0 = json.load(open(D + '/default_weights.mhw'))['weights']
J = lambda b: V[sk['joints'][sk['bones'][b]['head']]].mean(0)
SRC = dict(pel='spine05', ch='spine02', nk='neck01', hd='head', sL='upperarm01.L', eL='lowerarm01.L', wL='wrist.L', sR='upperarm01.R', eR='lowerarm01.R', wR='wrist.R', hL='upperleg01.L', kL='lowerleg01.L', aL='foot.L', tL='toe1-1.L', hR='upperleg01.R', kR='lowerleg01.R', aR='foot.R', tR='toe1-1.R')
PAR = dict(ch='pel', nk='ch', hd='nk', sL='ch', eL='sL', wL='eL', sR='ch', eR='sR', wR='eR', hL='pel', kL='hL', aL='kL', tL='aL', hR='pel', kR='hR', aR='kR', tR='aR')
K = list(SRC); P = np.array([J(SRC[k]) for k in K])
def to(b):  # 원래 뼈 → 합친 뼈
    inv = {v: k for k, v in SRC.items()}; inv.update({'spine03': 'pel', 'pelvis.L': 'pel', 'pelvis.R': 'pel', 'root': 'pel'}); q = b
    while q and q not in inv: q = sk['bones'][q]['parent']
    return K.index(inv.get(q, 'pel'))
W = np.zeros((len(V), len(K)))
for b, l in W0.items():
    j = to(b)
    for i, w in l: W[i, j] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
# 벌린 팔을 자연스럽게 내린다
for s, sg in (('L', 1), ('R', -1)):
    a = -np.radians(27) * sg; R = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]); c = P[K.index('s' + s)].copy(); ids = [K.index(x + s) for x in 'sew']; w = W[:, ids].sum(1, keepdims=True)
    V = V + w * ((V - c) @ R.T + c - V); P[ids] = (P[ids] - c) @ R.T + c
for s, sg in (('L', 1), ('R', -1)):  # 다리도 어깨너비로 모은다
    a = -np.radians(5) * sg; R = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]); c = P[K.index('h' + s)].copy(); ids = [K.index(x + s) for x in 'hkat']; w = W[:, ids].sum(1, keepdims=True)
    V = V + w * ((V - c) @ R.T + c - V); P[ids] = (P[ids] - c) @ R.T + c
class Part:
    def __init__(s, faces, name):
        ids = sorted({i for f in faces for i in f}); m = {i: k for k, i in enumerate(ids)}; s.ids = np.array(ids); s.F = [[m[i] for i in f] for f in faces]; s.v = V[ids].copy(); s.w = W[ids].copy(); s.c = np.zeros((len(ids), 3)); s.name = name
        s.nb = [set() for _ in ids]; cnt = {}
        for f in s.F:
            for a, b in zip(f, f[1:] + f[:1]): s.nb[a].add(b); s.nb[b].add(a); e = (min(a, b), max(a, b)); cnt[e] = cnt.get(e, 0) + 1
        s.edge = np.zeros(len(ids), bool)
        for (a, b), n in cnt.items():
            if n == 1: s.edge[[a, b]] = True
    def n(s):
        N = np.zeros_like(s.v)
        for f in s.F:
            q = s.v[f]; k = np.cross(q[2] - q[0], q[-1] - q[1]) if len(f) == 4 else np.cross(q[1] - q[0], q[2] - q[0])
            for i in f: N[i] += k
        return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    def smooth(s, k, m=.5, mask=None):
        for _ in range(k):
            a = np.array([s.v[list(n)].mean(0) if n else s.v[i] for i, n in enumerate(s.nb)]); f = np.where(s.edge, 0, m)[:, None]; f = f * (mask[:, None] if mask is not None else 1); s.v += (a - s.v) * f
    def grow(s, d): s.v += s.n() * np.reshape(d, (-1, 1))
    def dist(s):  # 가장자리에서 몇 칸 안쪽인가
        d = np.where(s.edge, 0, 99)
        for _ in range(8): d = np.array([min([d[i]] + [d[j] + 1 for j in n]) for i, n in enumerate(s.nb)])
        return d
def rgb(h): c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
C = lambda f: V[f].mean(0)
body, tight = G['body'], G['helper-tights']; wr = P[K.index('wL')]; ar = lambda f: W[f][:, [K.index('wL'), K.index('wR')]].sum(1).mean(); PARTS = []
SKIN, HOOD, RIB, JEAN, SHOE, SOLE, HAIR = map(rgb, ['#d3a184', '#c4502a', '#8f3517', '#2b3850', '#eceae3', '#8d9090', '#17130f'])
top = [f for f in tight if C(f)[1] > -.35 and ar(f) < .62]; hoodie = Part(top, 'hoodie'); torso = 1 - hoodie.w[:, [K.index(k) for k in ('sL', 'eL', 'wL', 'sR', 'eR', 'wR')]].sum(1)
hoodie.smooth(5); y = hoodie.v[:, 1]; hoodie.grow(.17 + .1 * torso * np.clip((2.6 - y) / 2.4, 0, 1) + .14 * np.clip((y - 4.7) / .8, 0, 1) * (hoodie.v[:, 2] < .35) * torso); hoodie.smooth(2); low = (hoodie.v[:, 1] < .12) & (torso > .5); hoodie.v[low, 1] = .02 + .04 * hoodie.v[low, 1]
dd = hoodie.dist(); hoodie.c[:] = np.where((dd < 1)[:, None], RIB, HOOD); PARTS.append(hoodie)
jean = Part([f for f in tight if -7.75 < C(f)[1] < .9 and ar(f) < .5 and W[f][:, [K.index('sL'), K.index('sR')]].sum() < .1], 'jean'); jean.smooth(4); jean.grow(.1 + .13 * np.clip((-1 - jean.v[:, 1]) / 6, 0, 1)); low = jean.v[:, 1] < -7.35; jean.v[low, 1] = np.maximum(jean.v[low, 1], -7.62); jean.v[jean.edge & low, 1] = -7.62; jean.c[:] = JEAN * np.clip(1 + .25 * np.sin(jean.v[:, 1:2] * 1.1), .8, 1.25); PARTS.append(jean)
shoe = Part([f for f in tight if C(f)[1] < -7.25], 'shoe'); shoe.smooth(3); shoe.grow(.16); lo = shoe.v[:, 1].min(); low = shoe.v[:, 1] < lo + .34; shoe.v[:, 1] = np.where(shoe.v[:, 1] < lo + .16, lo + .02, shoe.v[:, 1]); shoe.c[:] = np.where(low[:, None], SOLE, SHOE); PARTS.append(shoe)
head = Part([f for f in body if C(f)[1] > 5.35 and abs(C(f)[0]) < 1.05], 'head'); q = head.v; head.c[:] = SKIN; x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
top_y = y.max(); eye = V[[i for f in G['helper-l-eye'] for i in f]].mean(0); mouth = V[[i for f in G['helper-upper-teeth'] for i in f]]; my = mouth[:, 1].min() + .02
def paint(m, c, a): head.c[m] = head.c[m] * (1 - a) + c * a
paint((np.abs(y - (eye[1] + .27 - .12 * np.clip(x - eye[0], 0, 1))) < .055) & (x > .1) & (x < eye[0] + .27) & (z > eye[2]), HAIR, .85); paint((np.abs(y - my) < .1) & (x < .24) & (z > mouth[:, 2].max() - .02), rgb('#b0655a'), .7)
head.c *= (1 - .35 * np.clip((6.2 - y) / .8, 0, 1))[:, None]; PARTS.append(head)
hands = Part([f for f in body if ar(f) > .5 and abs(C(f)[0]) > 1.5], 'hands'); hands.c[:] = SKIN; PARTS.append(hands)
for s in ('l', 'r'):
    e = Part(G[f'helper-{s}-eye'], 'eye'); c = e.v.mean(0); d = (e.v - c) / np.linalg.norm(e.v - c, axis=1, keepdims=True); e.c[:] = np.where(d[:, 2:3] > .8, rgb('#120c08'), rgb('#dcd8d0')); PARTS.append(e)
ec = eye; ear = lambda c: abs(c[0]) > .69 and c[1] < ec[1] + .3
def scalp(c): return c[1] > ec[1] + .74 - .16 * min(1, abs(c[0]) / .6) if c[2] > ec[2] - .55 else (c[1] > ec[1] + .12 if c[2] > .35 else c[1] > ec[1] - .62) and not ear(c)
hair = Part([f for f in body if C(f)[1] > 6.3 and abs(C(f)[0]) < 1.1 and scalp(C(f))], 'hair'); hd = np.clip(hair.dist() / 3, 0, 1); r = np.random.default_rng(3); hair.grow(.02 + .07 * hd + .2 * hd * np.clip((hair.v[:, 1] - ec[1] - .5) / .6, 0, 1)); hair.v += r.normal(0, .012, hair.v.shape) * hd[:, None]; hair.c[:] = HAIR; PARTS.append(hair)
floor = shoe.v[:, 1].min(); pos, nor, col, jo, we, idx, at = [], [], [], [], [], [], 0
for s in PARTS:
    n = s.n(); o = np.argsort(-s.w, axis=1)[:, :4]; w = np.take_along_axis(s.w, o, 1); w /= w.sum(1, keepdims=True); pos.append((s.v - [0, floor, 0]) / 10); nor.append(n); col.append(s.c); jo.append(o); we.append(w)
    for f in s.F:
        for k in range(1, len(f) - 1): idx += [at + f[0], at + f[k], at + f[k + 1]]
    print(s.name, len(s.v), len(s.F)); at += len(s.v)
pos, nor, col, jo, we = map(np.concatenate, (pos, nor, col, jo, we)); P = (P - [0, floor, 0]) / 10; u16 = lambda a: np.clip(np.round(a * 65535), 0, 65535).astype('<u2')
n8 = np.zeros((len(nor), 4), 'i1'); n8[:, :3] = np.round(nor * 127); wq = np.round(we * 255).astype(int); wq[:, 0] += 255 - wq.sum(1); c4 = np.zeros((len(col), 4), '<u2'); c4[:, :3] = u16(col); c4[:, 3] = 65535; ibm = np.tile(np.eye(4), (len(K), 1, 1)); ibm[:, 3, :3] = -P
bufs = [(pos.astype('<f4'), 5126, 'VEC3'), (n8, 5120, 'VEC3'), (c4, 5123, 'VEC4'), (jo.astype('u1'), 5121, 'VEC4'), (wq.astype('u1'), 5121, 'VEC4'), (np.array(idx, '<u2'), 5123, 'SCALAR'), (ibm.astype('<f4'), 5126, 'MAT4')]
blob, bv, ac = b'', [], []
for i, (a, t, k) in enumerate(bufs):
    b = a.tobytes(); v = dict(buffer=0, byteOffset=len(blob), byteLength=len(b)); 
    if i == 1: v['byteStride'] = 4
    bv.append(v); blob += b + b'\0' * (-len(b) % 4); d = dict(bufferView=i, componentType=t, count=len(K) if k == 'MAT4' else len(a), type=k)
    if i in (1, 2, 4): d['normalized'] = True
    if i == 0: d.update(min=pos.min(0).tolist(), max=pos.max(0).tolist())
    ac.append(d)
nodes = [dict(name=k, translation=(P[i] - (P[K.index(PAR[k])] if k in PAR else 0)).round(5).tolist(), **({'children': [K.index(c) for c in K if PAR.get(c) == k]} if k in PAR.values() else {})) for i, k in enumerate(K)] + [dict(name='person', mesh=0, skin=0)]
js = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=[0, len(K)])], nodes=nodes, meshes=[dict(primitives=[dict(attributes=dict(POSITION=0, NORMAL=1, COLOR_0=2, JOINTS_0=3, WEIGHTS_0=4), indices=5)])], skins=[dict(joints=list(range(len(K))), inverseBindMatrices=6, skeleton=0)], accessors=ac, bufferViews=bv, buffers=[dict(byteLength=len(blob))])
j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); glb = struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + blob
open(OUT, 'w').write('self.ASSETS=self.ASSETS||{};ASSETS.person="' + base64.b64encode(glb).decode() + '";\n'); print('정점', len(pos), '삼각형', len(idx) // 3, 'glb', len(glb), '키', pos[:, 1].max())
