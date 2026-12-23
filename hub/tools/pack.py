"""구운 결과를 브라우저가 읽을 파일로 묶는다: python pack.py <bake 출력 폴더> <hub/assets> <외벽 그림 폴더>"""
import sys, json, base64, io, os
from PIL import Image
src, out, tex = sys.argv[1:4]; Image.MAX_IMAGE_PIXELS = None; b = lambda p: base64.b64encode(open(os.path.join(src, p), 'rb').read()).decode()
def img(n, q): f = io.BytesIO(); Image.open(os.path.join(src, n + '.png')).convert('RGB').save(f, 'WEBP', quality=q, method=5); print(n, f.tell() // 1024, 'KB'); return dict(src='data:image/webp;base64,' + base64.b64encode(f.getvalue()).decode(), top=json.load(open(os.path.join(src, n + '.json'))))
def fac(n): f = io.BytesIO(); Image.open(os.path.join(tex, n + '.png')).convert('RGB').save(f, 'WEBP', quality=84, method=5); return 'data:image/webp;base64,' + base64.b64encode(f.getvalue()).decode()
d = dict(glb=b('hub.glb'), plants=b('plants.glb'), place=json.load(open(os.path.join(src, 'plants.json'))), env={k: b('env-%s.bin' % k) for k in ('in', 'out')}, lm={k: img('lm-' + k, 88) for k in ('floor', 'floor2', 'ground', 'shell', 'shell2', 'ramp', 'roof')}, fac={'f' + k: fac('f' + k) for k in 'ABCD'}, pano=img('pano', 86))
open(os.path.join(out, 'place.js'), 'w').write('self.ASSETS=self.ASSETS||{};ASSETS.place=' + json.dumps(d, separators=(',', ':')) + ';\n'); print(os.path.getsize(os.path.join(out, 'place.js')) // 1024, 'KB')
