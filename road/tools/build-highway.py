"""전국 고속도로 자료에서 두 점 사이 노선을 찾아 페이지용으로 굽는다.  python3 build-highway.py <korea-hw.json> <타일 저장 폴더> <출력 폴더>
노선 선형, 제한속도, 터널, 다리, 표지 문구는 Overture 자료. 지형은 Terrain Tiles(공개 S3)의 고도. 차로 수는 자료에 없어 LANES에 추정해 적었다."""
import re, json, math, heapq, sys, os, io, base64, collections as C, urllib.request, concurrent.futures as cf
import numpy as np
from PIL import Image
from pyproj import Transformer
src, tiles, out = sys.argv[1:4]; os.makedirs(tiles, exist_ok=True); L = json.load(open(src)); G = C.defaultdict(list); IN = C.defaultdict(list); co = {}
TM = Transformer.from_crs('EPSG:4326', '+proj=tmerc +lat_0=36.3 +lon_0=128 +k=1 +ellps=WGS84', always_xy=True); INV = Transformer.from_crs('+proj=tmerc +lat_0=36.3 +lon_0=128 +k=1 +ellps=WGS84', 'EPSG:4326', always_xy=True)
hav = lambda a, b: math.hypot((b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2)) * 111320, (b[1] - a[1]) * 110950)
name = lambda s: next((r['value'] for r in ((s.get('names') or {}).get('common') or []) if r and False), None) or ((s.get('names') or {}).get('primary') or '')
RENAME = {'천안논산고속도로': '논산천안고속도로', '東海高速道路': '동해고속도로', '부산포항고속도로': '동해고속도로'}; MAIN = '경부고속도로'
flags = lambda s: [v for r in s.get('road_flags', []) for v in r['values']]
for k, s in enumerate(L):
    fl = flags(s)
    if 'is_under_construction' in fl or 'is_abandoned' in fl: continue
    P = s['P']; cum = [0]
    for a, b in zip(P, P[1:]): cum.append(cum[-1] + hav(a, b))
    back = fwd = True
    for r in s.get('access_restrictions', []):
        w = r.get('when') or {}
        if r['access_type'] == 'denied' and not any(w.get(q) for q in ('mode', 'during', 'vehicle', 'using', 'recognized')):
            if w.get('heading') == 'backward': back = False
            elif w.get('heading') == 'forward': fwd = False
            else: back = fwd = False
    s['cum'] = cum; cs = sorted(s['connectors'], key=lambda c: c['at'])
    def pt(t):
        t *= cum[-1]
        for i in range(1, len(P)):
            if cum[i] >= t - 1e-6: u = (t - cum[i-1]) / max(1e-9, cum[i] - cum[i-1]); return [P[i-1][0] + u * (P[i][0] - P[i-1][0]), P[i-1][1] + u * (P[i][1] - P[i-1][1])]
        return P[-1]
    s['pt'] = pt
    for c in cs: co[c['connector_id']] = pt(c['at'])
    v = next((x for x in ((q.get('max_speed') or {}).get('value') for q in s.get('speed_limits', [])) if x), 60 if 'is_link' in fl else 80 if s['class'] == 'trunk' else 100); s['vmax'] = v
    for a, b in zip(cs, cs[1:]):
        d = (b['at'] - a['at']) * cum[-1]; w = d / v * (1 if s['class'] == 'motorway' else 1.25) * (.72 if name(s) == MAIN else 1)
        for ok, x, y in ((fwd, a, b), (back, b, a)):
            if ok: G[x['connector_id']].append((y['connector_id'], w, k, x['at'], y['at'])); IN[y['connector_id']].append((x['connector_id'], k))
def dijkstra(a, avoid=()):
    D, pr, Q = {a: 0}, {}, [(0, a)]
    while Q:
        d, x = heapq.heappop(Q)
        if d > D[x]: continue
        for y, w, k, u, v in G[x]:
            if avoid and RENAME.get(name(L[k]), name(L[k])) in avoid: continue
            if d + w < D.get(y, 1e18): D[y] = d + w; pr[y] = (x, k, u, v); heapq.heappush(Q, (d + w, y))
    return D, pr
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from areas import AREAS; AC = {k: ((v['box'][0] + v['box'][2]) / 2, (v['box'][1] + v['box'][3]) / 2) for k, v in AREAS.items()}
GN = dict(a=(127.0215, 37.4860), aroad=MAIN, frm='gangnam')
# 목적지: 도시 지도 가운데에 가장 가까운 자동차전용도로 끝까지. stops는 진행 막대의 도시(나들목 문구로 찾는다)
ROUTES = {
    'seoul-busan': dict(GN, title='부산', b=(129.1620, 35.1615), to='haeundae', stops=[['천안', '^천안$'], ['대전', '대전 대전역'], ['구미', '구미'], ['대구', '대구', 260], ['경주', '경주']]),
    'seoul-daejeon': dict(GN, title='대전', b=(127.3825, 36.3515), to='daejeon', avoid=['논산천안고속도로', '호남고속도로지선', '세종로', '북유성대로', '행복대로', '정안세종로', '서산영덕고속도로'], stops=[['수원', '수원 신갈'], ['천안', '^천안$'], ['청주', '남청주']]),
    'seoul-daegu': dict(GN, title='대구', b=(128.5945, 35.8665), to='daegu', stops=[['천안', '^천안$'], ['대전', '대전 대전역'], ['구미', '구미']]),
    'seoul-gwangju': dict(GN, title='광주', b=(126.8510, 35.1505), to='gwangju', stops=[['천안', '^천안$'], ['논산', '논산', 100], ['전주', '전주', 150], ['정읍', '정읍']]),
    'seoul-incheon': dict(GN, title='인천', b=(126.7040, 37.4495), to='incheon', far=.35, stops=[['안산', '안산', 40], ['시흥', '시흥|서창|월곶', 50]]),
    'seoul-gangneung': dict(GN, title='강릉', b=(128.8970, 37.7550), to='gangneung', stops=[['이천', '이천'], ['원주', '원주', 60], ['평창', '평창|장평|진부|속사|면온|둔내|횡성', 110]])}
# 한 방향 차로 수(추정). (도로 이름, 시작 km, 차로 수)
LANES = {MAIN: [(0, 5), (60, 4), (150, 4), (285, 3)], '부산외곽순환고속도로': [(0, 2)], '동해고속도로': [(0, 3)], '장산로': [(0, 3)], '영동고속도로': [(0, 4), (75, 3), (110, 2)], '논산천안고속도로': [(0, 2)], '호남고속도로': [(0, 2)], '중앙고속도로': [(0, 2)]}
WANT = os.environ.get('ROUTES', ' '.join(ROUTES)).split()
def tile(z, x, y):
    f = f'{tiles}/{z}-{x}-{y}.png'
    if not os.path.exists(f): open(f, 'wb').write(urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png', timeout=60).read())
    a = np.asarray(Image.open(f).convert('RGB')).astype(np.float32); return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
def elev(lon, lat, z=12):
    lon, lat = np.asarray(lon), np.asarray(lat); n = 2 ** z; X = (lon + 180) / 360 * n; r = np.radians(lat); Y = (1 - np.log(np.tan(r) + 1 / np.cos(r)) / np.pi) / 2 * n; key = set(zip(X.astype(int).ravel().tolist(), Y.astype(int).ravel().tolist()))
    with cf.ThreadPoolExecutor(12) as ex: T = dict(zip(key, ex.map(lambda k: tile(z, *k), key)))
    o = np.zeros(X.shape, np.float32)
    for (tx, ty), t in T.items():
        m = (X.astype(int) == tx) & (Y.astype(int) == ty); px = np.clip(((X[m] - tx) * 256).astype(int), 0, 255); py = np.clip(((Y[m] - ty) * 256).astype(int), 0, 255); o[m] = t[py, px]
    return o
for rid, R in ROUTES.items():
    if rid not in WANT: continue
    A = min(((hav(R['a'], co[c['connector_id']]), c['connector_id']) for s in L if name(s) == R['aroad'] and 'cum' in s for c in s['connectors'] if G.get(c['connector_id'])))[1]; D, pr = dijkstra(A, R.get('avoid', ())); B = min((hav(co[x], R['b']) + R.get('far', 0) * D[x] * 100, x) for x in D)[1]; path = []; x = B
    while x != A: p = pr[x]; path.append((p[0], x, *p[1:])); x = p[0]
    path = path[::-1]; onroute = {k for _, _, k, _, _ in path}
    pts, attr, marks = [], [], []
    for a, b, k, u, v in path:
        s = L[k]; cum, P = s['cum'], s['P']; nm = name(s); nm = RENAME.get(nm, nm)
        if nm and (not re.search('[가-힣]', nm) or re.search('터널$|교$', nm)): nm = attr[-1][0] if attr else '' # 터널·다리 이름이나 외국어 이름 대신 달리던 길 이름
        marks.append((len(pts), a, b, k, u, v)); T = cum[-1]
        # 터널·다리·제한속도는 토막의 일부에만 걸릴 수 있다(between). 경계마다 점을 넣어 나눈다
        cut = {0., 1.}
        for r in s.get('road_flags', []) + s.get('speed_limits', []): cut |= set(r.get('between') or [])
        lo, hi = min(u, v), max(u, v); ts = sorted({u, v} | {c / T for c in cum if lo < c / T < hi} | {c for c in cut if lo < c < hi}, reverse=v < u)
        for i, t in enumerate(ts):
            m = (ts[i - 1] + t) / 2 if i else (t + ts[1]) / 2 if len(ts) > 1 else t; on = lambda r: not r.get('between') or r['between'][0] <= m <= r['between'][1]
            fl = [w for r in s.get('road_flags', []) if on(r) for w in r['values']]; vm = next((x for x in ((r.get('max_speed') or {}).get('value') for r in s.get('speed_limits', []) if on(r)) if x), s['vmax'])
            if i or not pts: pts.append(s['pt'](t)); attr.append((nm, vm, 'is_link' in fl, 'is_tunnel' in fl, 'is_bridge' in fl))
    X, Y = TM.transform([p[0] for p in pts], [p[1] for p in pts]); X, Y = np.array(X), -np.array(Y); seg = np.hypot(np.diff(X), np.diff(Y)); S = np.concatenate([[0], np.cumsum(seg)]); total = S[-1]; keep = np.concatenate([[True], seg > .3]); STEP = 20; n = int(total / STEP) + 1; gs = np.arange(n) * STEP
    gx, gy = np.interp(gs, S[keep], X[keep]), np.interp(gs, S[keep], Y[keep])
    for _ in range(6): gx[1:-1] = (gx[:-2] + 2 * gx[1:-1] + gx[2:]) / 4; gy[1:-1] = (gy[:-2] + 2 * gy[1:-1] + gy[2:]) / 4 # 점이 성긴 선형의 꺾임을 편다
    lk = np.array([attr[i][2] for i in np.clip(np.searchsorted(S, gs), 0, len(attr) - 1)])
    for _ in range(400): # 실제 도로일 수 없게 꺾인 점(본선 반지름 110 m, 연결로 35 m 미만)은 둘레를 펴 준다
        th = np.unwrap(np.arctan2(np.diff(gy), np.diff(gx))); k = np.abs(np.diff(th)) / STEP; badk = np.where(k > np.where(lk[1:-1], .028, .009))[0] + 1
        if not len(badk): break
        m = np.zeros(n, bool)
        for q in badk: m[max(1, q - 5):min(n - 1, q + 6)] = True
        ax, ay = gx.copy(), gy.copy(); w = np.where(m[1:-1])[0] + 1; gx[w] = (ax[w - 1] + 2 * ax[w] + ax[w + 1]) / 4; gy[w] = (ay[w - 1] + 2 * ay[w] + ay[w + 1]) / 4
    idx = np.clip(np.searchsorted(S, gs, side='left'), 0, len(attr) - 1); at = [attr[i] for i in idx]
    def runs(f): # 값이 바뀌는 곳만 [시작 m, 값]
        o = []
        for i, a in enumerate(at):
            v = f(a)
            if not o or o[-1][1] != v: o.append([int(i * STEP), v])
        return o
    nm = runs(lambda a: a[0]); fill = ''
    kmain = {}; lanes = []
    for i, a in enumerate(at):
        if a[2]: ln = 2
        else:
            t = LANES.get(a[0]) or LANES.get(fill) or [(0, 3)]; ln = [w for q, w in t if q * 1000 <= i * STEP][-1]
        if a[0]: fill = a[0]
        if not lanes or lanes[-1][1] != ln: lanes.append([i * STEP, ln])
    # 짧게 바뀌었다 돌아오는 차로 수는 지운다
    l2 = []; i_ = lambda v: int(v / STEP) + 3
    for i, (s0, w) in enumerate(lanes):
        e = lanes[i+1][0] if i + 1 < len(lanes) else total
        if l2 and e - s0 < (400 if at[min(n - 1, i_(s0))][2] or l2[-1][0] == 0 else 1500): continue
        if not l2 or l2[-1][1] != w: l2.append([s0, w])
    back_ = np.abs(np.unwrap(np.arctan2(np.diff(gy), np.diff(gx)))[25:] - np.unwrap(np.arctan2(np.diff(gy), np.diff(gx)))[:-25]); assert back_.max() < 2.9 or lk.any() and back_[~lk[:len(back_)]].max() < 2.4, f'{rid}: 되돌아가는 길'
    # 나들목: 노선 위 연결점에서 갈라지거나 들어오는 연결로
    ex, en = [], []; nodes = {}; 
    for i, a, b, k, u, v in marks: nodes[a] = S[i] if i < len(S) else total
    rset = {(a, b) for a, b, *_ in path}
    for nd, sm in nodes.items():
        for y, w, k, u, v in G[nd]:
            if (nd, y) in rset or 'is_link' not in flags(L[k]): continue
            lab = []
            for _, _, kk, _, _ in [p for p in path if p[1] == nd] + [(0, 0, k, 0, 0)]:
                for d in L[kk].get('destinations', []):
                    if d.get('to_segment_id') == L[k]['id']: lab += [q['value'] for q in d['labels'] if q['type'] != 'route_ref' and not q['value'].isdigit() and re.search('[가-힣]', q['value'])]
            ex.append([round(float(sm)), ' '.join(dict.fromkeys(lab))][:2])
        for y, k in IN[nd]:
            if (y, nd) in rset or 'is_link' not in flags(L[k]): continue
            en.append(round(float(sm)))
    ex.sort(); en.sort(); e2 = []
    for s0, t in ex:
        if e2 and s0 - e2[-1][0] < 250: e2[-1][1] = e2[-1][1] or t
        else: e2.append([s0, t])
    en = [s for i, s in enumerate(en) if i == 0 or s - en[i-1] > 250]
    thru = [] # 본선 표지: 어디로 가는 길인가
    for i, a, b, k, u, v in marks:
        for d in L[k].get('destinations', []):
            if any(L[kk]['id'] == d.get('to_segment_id') for _, _, kk, _, _ in path): 
                t = [q['value'] for q in d['labels'] if q['type'] != 'route_ref' and not q['value'].isdigit()]
                if t: thru.append([round(float(S[min(i, len(S)-1)])), ' '.join(t[:3])])
    # 지형 단면: 100 m마다, 길에서 옆으로 떨어진 곳의 높이(도로 기준)
    OFF = [-2400, -1500, -950, -600, -380, -230, -130, -70, 70, 130, 230, 380, 600, 950, 1500, 2400]; j = np.arange(0, n, 5); tx, ty = np.gradient(gx)[j], np.gradient(gy)[j]; m = np.hypot(tx, ty); nx, ny = -ty / m, tx / m; O = np.array(OFF)[None]; lon, lat = INV.transform((gx[j][:, None] + nx[:, None] * O).ravel(), -(gy[j][:, None] + ny[:, None] * O).ravel()); H = elev(lon, lat).reshape(len(j), -1); lo, la = INV.transform(gx[j], -gy[j]); c = elev(lo, la); c = np.minimum(c, np.median(H[:, 6:10], 1) + 25); ker = np.hanning(31); ker /= ker.sum(); prof = np.convolve(np.pad(c, 15, 'edge'), ker, 'valid'); rel = np.clip(np.round((H - prof[:, None]) / 3), -127, 127).astype(np.int8); sea = (H <= .5); rel[sea] = -128
    q = np.round(np.stack([gx, gy], 1) * 10).astype(np.int64); d = np.diff(q, axis=0); dd = np.concatenate([d[:1], np.diff(d, axis=0)]).astype(np.int16)
    D0 = dict(id=rid, title=R['title'], frm=R['frm'], to=R['to'], stops=[[q[0], next((e[0] for e in e2 if re.search(q[1], e[1]) and e[0] > (q[2] if len(q) > 2 else 0) * 1000), None)] for q in R['stops']], gap=round(hav(co[B], R['b'])), end=[round((co[B][0] - AC[R['to']][0]) * math.cos(math.radians(AC[R['to']][1])) * 111320), round(-(co[B][1] - AC[R['to']][1]) * 110950)], len=round(float(total)), step=STEP, o=[int(v) for v in q[0]], xy=base64.b64encode(dd.tobytes()).decode(), name=nm, lim=runs(lambda a: a[1]), link=runs(lambda a: int(a[2])), tun=runs(lambda a: int(a[3])), bri=runs(lambda a: int(a[4])), lanes=l2, exit=e2, enter=en, sign=thru, off=OFF, ter=base64.b64encode(rel.tobytes()).decode(), prof=[int(round(v)) for v in prof[::5]])
    t = json.dumps(D0, ensure_ascii=False, separators=(',', ':')); open(f'{out}/hw-{rid}.js', 'w').write(f'(self.HWS=self.HWS||{{}})["{rid}"]={t};\n')
    km = lambda r: sum((r[i+1][0] if i + 1 < len(r) else total) - r[i][0] for i in range(len(r)) if r[i][1]) / 1000
    print(rid, round(total / 1000, 1), 'km', len(t) // 1024, 'KB 터널', len([1 for r in D0['tun'] if r[1]]), round(km(D0['tun']), 1), 'km 다리', round(km(D0['bri']), 1), 'km 나들목 출구', len(e2), '표지 있는 출구', len([1 for e in e2 if e[1]]), '진입', len(en)); print(D0['lim'][:12], l2, nm[:12]); print([e for e in e2 if e[1]][:25]); print(thru[:12]); print('고도', min(D0['prof']), max(D0['prof']))
# 전국 지도: 고도 음영을 어두운 색으로
W, Hh = 620, 900; lonr, latr = np.linspace(125.6, 129.9, W), np.linspace(38.75, 33.05, Hh); LO, LA = np.meshgrid(lonr, latr); e = elev(LO, LA, 8); gy_, gx_ = np.gradient(np.where(e > 0, e, 0)); sh = np.clip(.5 + (gx_ * .7 + gy_ * .7) / 160, 0, 1); im = np.zeros((Hh, W, 3)); land = e > 0
im[land] = np.array([38, 46, 49]) + (sh[land][:, None] - .5) * np.array([78, 84, 84]) + np.clip(e[land] / 1500, 0, 1)[:, None] * np.array([26, 28, 24]); im[~land] = np.array([15, 21, 25]); b = io.BytesIO(); Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(b, 'JPEG', quality=80); open(f'{out}/korea.js', 'w').write('self.KOREA=' + json.dumps(dict(w=W, h=Hh, box=[125.6, 33.05, 129.9, 38.75], tm=[128, 36.3], img='data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode())) + ';\n'); print('전국 지도', len(b.getvalue()) // 1024, 'KB')
