"""구운 결과를 브라우저가 읽을 파일로 묶는다: python pack.py <bake 출력 폴더> <hub/assets> <외벽 그림 폴더>"""
import sys, json, base64, io, os
from PIL import Image
src, out, tex = sys.argv[1:4]; Image.MAX_IMAGE_PIXELS = None; b = lambda p: base64.b64encode(open(os.path.join(src, p), 'rb').read()).decode()
def islands(node, w, h): # GLB에서 빛 UV 조각을 찾아 번호를 매긴 그림으로 만든다
    import struct, numpy as np; from PIL import ImageDraw
    r = open(os.path.join(src, 'hub.glb'), 'rb').read(); n = struct.unpack('<I', r[12:16])[0]; g = json.loads(r[20:20 + n]); B = r[28 + n:]
    def acc(i): a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; t = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]; return np.frombuffer(B, t, a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)
    m = g['meshes'][next(q['mesh'] for q in g['nodes'] if q['name'] == node)]; U, F, k = [], [], 0
    for p in m['primitives']: t = sorted(x for x in p['attributes'] if x.startswith('TEXCOORD'))[-1]; u = acc(p['attributes'][t]); U.append(u); F.append(acc(p['indices']).reshape(-1, 3).astype('i8') + k); k += len(u)
    U = np.concatenate(U); F = np.concatenate(F); _, inv = np.unique(np.round(U * 65536).astype('i8'), axis=0, return_inverse=True); inv = inv.ravel(); G = inv[F]; par = np.arange(inv.max() + 1)
    def find(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    for a, b, c in G: x, y, z = find(a), find(b), find(c); par[y] = x; par[find(z)] = x
    lab = Image.new('I', (w, h), 0); d = ImageDraw.Draw(lab); ids = {}
    for f, t in zip(F, G): i = ids.setdefault(find(t[0]), len(ids) + 1); d.polygon([tuple(q) for q in (U[f] * [w, h])], fill=i, outline=i)
    return np.asarray(lab).astype('i4'), len(ids)
def smooth(im, node):
    import numpy as np; from scipy import ndimage as nd
    a = np.asarray(im).astype('f4') / 255; a = a * a; h, w = a.shape[:2]; lab, n = islands(node, w, h); out = a.copy(); done = np.zeros((h, w), bool)
    for i, sl in enumerate(nd.find_objects(lab), 1):
        if sl is None: continue
        y, x = sl; m = lab[sl] == i; H, W = m.shape
        if m.sum() < 6: continue
        q = m.astype('f4'); long = max(H, W); ax = 0 if H > W else 1; k = [0, 0]; k[ax] = min(70, long / 5); k[1 - ax] = 1.0 if long > 2.2 * min(H, W) else min(9, min(H, W) / 6); wt = nd.gaussian_filter(q, k, mode='constant') + 1e-6; c = a[sl]
        b = np.stack([nd.gaussian_filter(c[..., j] * q, k, mode='constant') / wt for j in range(3)], -1); o = out[sl]; o[m] = b[m]; done[sl] |= m
    near = nd.distance_transform_edt(~done, return_distances=False, return_indices=True); out = np.where(done[..., None], out, out[near[0], near[1]]); print(node, '조각', n); return Image.fromarray((np.sqrt(np.clip(out, 0, 1)) * 255).round().astype('u1'))
def img(n, q): f = io.BytesIO(); im = Image.open(os.path.join(src, n + '.png')).convert('RGB'); im = smooth(im, n[3:]) if n[3:] in ('shell', 'shell2', 'ramp', 'roof') else im; im.save(f, 'WEBP', quality=q, method=5); print(n, f.tell() // 1024, 'KB'); return dict(src='data:image/webp;base64,' + base64.b64encode(f.getvalue()).decode(), top=json.load(open(os.path.join(src, n + '.json'))))
def fac(n): f = io.BytesIO(); Image.open(os.path.join(tex, n + '.png')).convert('RGB').save(f, 'WEBP', quality=84, method=5); return 'data:image/webp;base64,' + base64.b64encode(f.getvalue()).decode()
d = dict(glb=b('hub.glb'), plants=b('plants.glb'), place=json.load(open(os.path.join(src, 'plants.json'))), env={k: b('env-%s.bin' % k) for k in ('in', 'out')}, lm={k: img('lm-' + k, 88) for k in ('floor', 'floor2', 'ground', 'shell', 'shell2', 'ramp', 'roof')}, fac={'f' + k: fac('f' + k) for k in 'ABCD'}, pano=img('pano', 86))
open(os.path.join(out, 'place.js'), 'w').write('self.ASSETS=self.ASSETS||{};ASSETS.place=' + json.dumps(d, separators=(',', ':')) + ';\n'); print(os.path.getsize(os.path.join(out, 'place.js')) // 1024, 'KB')
