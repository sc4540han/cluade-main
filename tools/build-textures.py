"""재질·조명·소품을 assets/ 의 스크립트로 묶는다. 실행: python3 build-textures.py <원본 폴더> <출력 폴더>"""
import sys, io, base64, json, os, numpy as np
from PIL import Image
S, O = sys.argv[1:]
b64 = lambda b: base64.b64encode(b).decode()
def jpg(p, size, q=82, f=None):
    im = Image.open(os.path.join(S, p)).convert('RGB').resize((size, size), Image.LANCZOS)
    if f: im = f(im)
    b = io.BytesIO(); im.save(b, 'JPEG', quality=q); return 'data:image/jpeg;base64,' + b64(b.getvalue())
def gray(im):  # 색은 코드에서 입히므로 명암만 남기고 평균을 맞춘다
    a = np.asarray(im).astype(float).mean(2); a = (a / a.mean() - 1) * 1.25 + 1
    return Image.fromarray(np.uint8(np.clip(a * 200, 0, 255))).convert('RGB')
cov = 'cand/covered_car/1k/textures/covered_car_'; box = 'cand/cardboard_box_01/1k/textures/cardboard_box_01_'
t = dict(floorC=jpg('tex/concrete_floor_worn_001_diff.jpg', 1024, 84, gray), floorN=jpg('tex/concrete_floor_worn_001_nor_gl.jpg', 1024, 84), floorR=jpg('tex/concrete_floor_worn_001_arm.jpg', 512),
         wallC=jpg('tex/concrete_wall_008_diff.jpg', 1024, 84, gray), wallN=jpg('tex/concrete_wall_008_nor_gl.jpg', 512, 88), coverC=jpg(cov + 'diff_1k.jpg', 1024, 80), coverN=jpg(cov + 'nor_gl_1k.jpg', 512, 86))
a = np.load(os.path.join(S, 'sky.npy')); a = a.reshape(256, 2, 512, 2, 3).mean((1, 3))  # 512x256
m = a.max(2); e = np.ceil(np.log2(np.maximum(m, 1e-9))); r = np.dstack([np.clip(a / np.exp2(e)[..., None] * 255, 0, 255), e + 128]).astype(np.uint8)
open(os.path.join(O, 'textures.js'), 'w').write('(self.ASSETS=self.ASSETS||{}).tex=' + json.dumps(t) + ';\nself.ASSETS.env={w:512,h:256,data:"' + b64(r.tobytes()) + '"};\n')
open(os.path.join(O, 'person.js'), 'w').write('(self.ASSETS=self.ASSETS||{}).person="' + b64(open(os.path.join(S, 'cand/man.glb'), 'rb').read()) + '";\n')
