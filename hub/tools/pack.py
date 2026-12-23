"""구운 결과를 브라우저가 읽을 파일로 묶는다: python pack.py <bake 출력 폴더> <hub/assets>"""
import sys, json, base64, io, os
from PIL import Image
src, out = sys.argv[1:3]; Image.MAX_IMAGE_PIXELS = None; b = lambda p: base64.b64encode(open(os.path.join(src, p), 'rb').read()).decode()
def img(n, q): f = io.BytesIO(); Image.open(os.path.join(src, n + '.png')).convert('RGB').save(f, 'WEBP', quality=q, method=5); print(n, f.tell() // 1024, 'KB'); return dict(src='data:image/webp;base64,' + base64.b64encode(f.getvalue()).decode(), top=json.load(open(os.path.join(src, n + '.json'))))
d = dict(glb=b('hub.glb'), plants=b('plants.glb'), place=json.load(open(os.path.join(src, 'plants.json'))), env={k: b('env-%s.bin' % k) for k in ('in', 'out')}, lm={k: img('lm-' + k, 88) for k in ('floor', 'ground', 'shell', 'roof')}, pano=img('pano', 86))
open(os.path.join(out, 'place.js'), 'w').write('self.ASSETS=self.ASSETS||{};ASSETS.place=' + json.dumps(d, separators=(',', ':')) + ';\n'); print(os.path.getsize(os.path.join(out, 'place.js')) // 1024, 'KB')
