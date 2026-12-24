"""netconvert 결과 + Overture 건물·학교·물 → 페이지가 읽는 지도 파일.  python3 build-map.py <원자료 폴더> <작업 폴더> <구역> <출력 폴더>
좌표는 m, x는 동쪽, y는 남쪽. 신호 순서와 시간, 건물 높이(자료에 없는 것), 학교 앞 구간, 방지턱은 여기서 정한 추정값이다."""
import sys, os, json, math, hashlib, xml.etree.ElementTree as ET, collections
from shapely.geometry import Polygon, LineString, Point, MultiPolygon, shape, box
from shapely.ops import unary_union, substring
from shapely.strtree import STRtree
src, wk, A, out = sys.argv[1:5]; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from areas import AREAS
meta = json.load(open(f'{wk}/{A}.meta.json')); LON0, LAT0 = meta['lon'], meta['lat']; KX, KY = 111320 * math.cos(math.radians(LAT0)), 110950; b = AREAS[A]['box']; HX, HY = (b[2] - b[0]) / 2 * KX, (b[3] - b[1]) / 2 * KY
xy = lambda p: ((p[0] - LON0) * KX, -(p[1] - LAT0) * KY); load = lambda y: json.load(open(f'{src}/{A}-{y}.json')); r1 = lambda v: round(v, 2)
sh = lambda s: [(float(q.split(',')[0]), -float(q.split(',')[1])) for q in s.split()]
flat = lambda P: [r1(v) for p in P for v in p]
root = ET.parse(f'{wk}/{A}.net.xml').getroot(); E, LN, INT, WA, CR = [], {}, {}, {}, {}
info = {e.get('id'): e for e in ET.parse(f'{wk}/{A}.edg.xml').getroot()}
for e in root.iter('edge'):
    f = e.get('function'); ls = e.findall('lane')
    if f == 'internal':
        for l in ls: INT[l.get('id')] = sh(l.get('shape'))
    elif f == 'crossing': CR[e.get('id')] = dict(P=sh(ls[0].get('shape')), w=float(ls[0].get('width')), over=e.get('crossingEdges').split())
    elif f == 'walkingarea': WA[e.get('id')] = sh(ls[0].get('shape'))
    elif not f:
        L = []
        for l in ls:
            ped = l.get('allow') == 'pedestrian'; k = 'walk' if ped else 'bus' if l.get('allow') == 'bus' else 'car'; L.append(dict(id=l.get('id'), k=k, P=sh(l.get('shape')), w=float(l.get('width', 3.2)), v=float(l.get('speed'))))
        E.append(dict(id=e.get('id'), a=e.get('from'), b=e.get('to'), name=e.get('name') or '', cls=e.get('type') or '', L=L))
J = {j.get('id'): j for j in root.iter('junction') if j.get('type') != 'internal'}
# ---------- 차로와 연결 ----------
lanes, li = [], {}
for i, e in enumerate(E):
    for l in e['L']:
        if l['k'] == 'walk': continue
        li[l['id']] = len(lanes); lanes.append(dict(e=i, k=l['k'], P=l['P'], w=l['w'], v=l['v']))
ei = {e['id']: i for i, e in enumerate(E)}; busy = {i for i, e in enumerate(E) if any(l['k'] == 'bus' for l in e['L'])}
links = []; reqs = {}
for j, n in J.items(): reqs[j] = {int(q.get('index')): q.get('response')[::-1] for q in n.findall('request')}
via2 = {c.get('from') + '_' + c.get('fromLane'): c.get('via') for c in root.iter('connection') if c.get('from', '').startswith(':') and c.get('via')}
for c in root.iter('connection'):
    f, t, v = c.get('from'), c.get('to'), c.get('via')
    if not v or f.startswith(':') or t.startswith(':'): continue
    a, z = f'{f}_{c.get("fromLane")}', f'{t}_{c.get("toLane")}'
    if a not in li or z not in li: continue
    d = c.get('dir').lower(); P = list(INT[v]); w = v
    while w in via2: w = via2[w]; P += INT[w][1:]
    if d == 't': continue
    d = {'L': 'l', 'R': 'r'}.get(c.get('dir'), c.get('dir')) if c.get('dir') in 'LR' else d
    ka, kz = lanes[li[a]]['k'], lanes[li[z]]['k']
    if ka == 'bus' and d != 's' or kz == 'bus' and ka != 'bus' and d != 's': continue # 버스전용차로는 곧장 이어질 때만
    if ka == 'car' and kz == 'bus' : continue
    if ei[f] in busy and d == 'l': continue # 중앙버스전용차로가 있는 길의 좌회전은 막는다(가정)
    j = E[ei[f]]['b']; m = v.split('_'); links.append(dict(a=li[a], b=li[z], d=d, P=P, j=j, ix=int(m[-2]) + int(m[-1])))
for l in links: # 급하게 꺾인 점을 부드럽게: 양끝 차로 방향에 맞춘 곡선으로 다시 그린다
    p, q = lanes[l['a']]['P'], lanes[l['b']]['P']; p0, p1 = p[-1], q[0]; u = (p0[0] - p[-2][0], p0[1] - p[-2][1]); v = (q[1][0] - p1[0], q[1][1] - p1[1]); nu, nv = math.hypot(*u) or 1, math.hypot(*v) or 1; u = (u[0] / nu, u[1] / nu); v = (v[0] / nv, v[1] / nv); D = math.dist(p0, p1); turn = abs(math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]))
    k = D * (.36 if turn < .5 else .39 if turn < 1.2 else .42 if turn < 2 else .6); a = (p0[0] + u[0] * k, p0[1] + u[1] * k); c = (p1[0] - v[0] * k, p1[1] - v[1] * k); n = max(2, int(D / 1.2)); l['P'] = [tuple((1 - s)**3 * p0[i] + 3 * (1 - s)**2 * s * a[i] + 3 * (1 - s) * s * s * c[i] + s**3 * p1[i] for i in (0, 1)) for s in (h / n for h in range(n + 1))]; l['turn'] = turn; l['len'] = LineString(l['P']).length
by = collections.defaultdict(list)
for i, l in enumerate(links): by[l['j']].append(i)
# 횡단보도 양끝을 차가 지나는 자리 밖으로 늘인다. 사람이 기다리는 곳이 차로 안이 되지 않게
cars = unary_union([LineString(l['P']).buffer(1.95, cap_style=2) for l in lanes] + [LineString(l['P']).buffer(1.95, cap_style=2) for l in links])
for c in CR.values():
    P = c['P']; c['e'] = [0, 0]
    for k, (p, q) in enumerate(((P[0], P[1]), (P[-1], P[-2]))):
        d = math.dist(p, q); u = ((p[0] - q[0]) / d, (p[1] - q[1]) / d); best = (1e9, 0)
        for i in range(25):
            t = i * .25; m = sum(cars.contains(Point(p[0] + u[0] * t - u[1] * o, p[1] + u[1] * t + u[0] * o)) for o in (-.8, -.4, 0, .4, .8))
            if m < best[0]: best = (m, t)
            if m == 0: break
        c['bad'] = c.get('bad') or best[0] > 0; t = best[1]; c['e'][k] = t; r = (p[0] + u[0] * t, p[1] + u[1] * t); P = ([r] + P[1:]) if k == 0 else (P[:-1] + [r])
    c['P'] = P
crs = list(CR); ci = {c: i for i, c in enumerate(crs)}; cj = collections.defaultdict(list)
for c in crs: cj[c[1:c.rindex('_c')]].append(ci[c])
def span(line, area): # 선이 영역에 들어 있는 구간 [처음, 끝]
    g = line.intersection(area)
    if g.is_empty: return None
    s = [line.project(Point(p)) for h in (g.geoms if hasattr(g, 'geoms') else [g]) for p in h.coords]; return [r1(min(s)), r1(max(s))]
# 차체(4.6 x 2.1 m)를 길을 따라 굴려 실제로 쓸고 가는 자리를 구하고, 그 자리가 겹치는 구간을 엇갈림으로 적는다
def bodies(i):
    l = links[i]; pre = lanes[l['a']]['P']; post = lanes[l['b']]['P']; A = LineString(pre); Z = LineString(post); T = LineString(l['P']); o = []; n = T.length
    def at(s): return A.interpolate(A.length + s) if s < 0 else T.interpolate(s) if s <= n else Z.interpolate(s - n)
    s = 0.0
    while s < n + 4.6:
        f, q = at(s - .9), at(s - 3.55); d = math.hypot(f.x - q.x, f.y - q.y) or 1; c, z = (f.x - q.x) / d, (f.y - q.y) / d; k = lambda u, v: (q.x + c * u - z * v, q.y + z * u + c * v); o.append((s, Polygon([k(-1.05, -1.05), k(3.55, -1.05), k(3.55, 1.05), k(-1.05, 1.05)]))); s += .8
    return o
inn = collections.defaultdict(list)
for i, l in enumerate(lanes): l['hold'] = 2; inn[E[l['e']]['b']].append(i)
for j, ix in by.items():
    G = {i: LineString(links[i]['P']) for i in ix}; B = {i: bodies(i) for i in ix}; U = {i: unary_union([p for _, p in B[i]]) for i in ix}
    for a in inn[j]: # 정지선: 도는 차의 차체가 닿지 않는 데까지 물린다
        g = LineString(lanes[a]['P']); un = unary_union([U[i] for i in ix if links[i]['a'] != a])
        for h in range(2, 13):
            z = g.length - h
            if z < 6: break
            f, q = g.interpolate(z - .1), g.interpolate(z - 4); d = math.hypot(f.x - q.x, f.y - q.y) or 1; c, w = (f.x - q.x) / d, (f.y - q.y) / d; lanes[a]['hold'] = h
            if Polygon([(q.x + c * u - w * v, q.y + w * u + c * v) for u, v in ((-.6, -1.05), (5.1, -1.05), (5.1, 1.05), (-.6, 1.05))]).intersection(un).area < .05: break
    for i in ix:
        l = links[i]; l['foe'] = []; l['cross'] = []; rp = reqs[j].get(l['ix'], '')
        for o in ix:
            if o == i or links[o]['a'] == l['a'] or not U[i].intersects(U[o]): continue
            mine = [s for s, p in B[i] if p.intersects(U[o])]; his = [s for s, p in B[o] if p.intersects(U[i])]
            if mine and his: k = links[o]['ix']; l['foe'].append([o, r1(min(mine)), r1(max(mine)), r1(min(his)), r1(max(his)), 1 if k < len(rp) and rp[k] == '1' else 0])
        l['sib'] = [[o, max([a for (a, p), (_, q) in zip(B[i], B[o]) if p.intersects(q)] or [0])] for o in ix if o != i and links[o]['a'] == l['a']]
        ends = {E[lanes[l['a']]['e']]['id'], E[lanes[l['b']]['e']]['id']}
        for c in cj[j]:
            if not ends & set(CR[crs[c]]['over']): continue
            s = span(G[i], LineString(CR[crs[c]]['P']).buffer(CR[crs[c]]['w'] / 2, cap_style=2))
            if s and s[1] - s[0] > .4: l['cross'].append([c, *s])
# ---------- 신호: 마주 보는 두 방향이 직진 → 보호 좌회전 → 교차 방향 직진 → 보호 좌회전 ----------
sig = []
for j, ix in by.items():
    if J[j].get('type') != 'traffic_light': continue
    ang = {}
    for i in ix:
        e = lanes[links[i]['a']]['e']; P = lanes[links[i]['a']]['P']; ang[e] = math.atan2(P[-1][1] - P[-2][1], P[-1][0] - P[-2][0])
    es, pairs = sorted(ang, key=lambda e: (-len(E[e]['L']), e)), []
    if len(es) < 2 : 
        if not cj[j]: continue
    while es:
        e = es.pop(0); o = next((q for q in es if abs(abs((ang[q] - ang[e] + math.pi) % (2 * math.pi) - math.pi) - math.pi) < .75), None)
        if o is not None: es.remove(o)
        pairs.append([e] + ([o] if o is not None else []))
    ph = []; done = set(); clash = lambda a, z: any(f[0] == z for f in links[a]['foe']) and links[a]['b'] != links[z]['b'] or links[a]['b'] == links[z]['b'] and links[a]['a'] != links[z]['a']
    for pr in pairs:
        mine = [i for i in ix if lanes[links[i]['a']]['e'] in pr]; left = [i for i in mine if links[i]['d'] == 'l']; oth = [i for i in mine if links[i]['d'] != 'l']
        solo = not any(clash(a, z) for a in left for z in oth if links[z]['d'] != 'r')
        for g in ([mine] if solo else [oth, left]):
            if g: ph.append(g)
    lone = [c for c in cj[j]]; res = []
    for g in ph:
        main = [i for i in g if links[i]['d'] != 'r']; walk = [c for c in lone if not any(c == q[0] for i in main for q in links[i]['cross'])]; need = max([LineString(CR[crs[c]]['P']).length / 1.0 + 7 for c in walk] or [0]) # 보행 1.0 m/s + 진입 7초
        big = max(len(E[lanes[links[i]['a']]['e']]['L']) for i in g); lf = all(links[i]['d'] == 'l' for i in g); t = 14 if lf else max(18 + 3 * min(big, 6), need); 
        if lf: walk = [c for c in walk if LineString(CR[crs[c]]['P']).length + 7 <= t]
        res.append(dict(g=g, w=walk, t=round(t))); done |= set(walk)
    miss = [c for c in lone if c not in done]
    if miss: res.append(dict(g=[], w=miss, t=round(max(LineString(CR[crs[c]]['P']).length for c in miss) + 7)))
    sig.append(dict(j=j, ph=res))
# 신호가 있는 갈림길의 우회전은 어느 신호에서나 할 수 있다(적색이면 정지 후). 실행 중 규칙이 처리한다
# ---------- 보행 연결망 ----------
walks, wi = [], {}
for i, e in enumerate(E):
    for l in e['L']:
        if l['k'] == 'walk': wi[l['id']] = len(walks); walks.append(dict(P=l['P'], w=l['w'], c=-1))
for c in crs: wi[c + '_0'] = len(walks); walks.append(dict(P=CR[c]['P'], w=CR[c]['w'], c=ci[c]))
hub = collections.defaultdict(list)
for c in root.iter('connection'):
    f, t = f"{c.get('from')}_{c.get('fromLane')}", f"{c.get('to')}_{c.get('toLane')}"
    for x, y in ((f, t), (t, f)):
        if x in wi and y.rsplit('_', 1)[0] in WA and wi[x] not in hub[y.rsplit('_', 1)[0]]: hub[y.rsplit('_', 1)[0]].append(wi[x])
hubs = []; core = cars.buffer(-.75)
for h, l in hub.items():
    g = Polygon(WA[h]).buffer(.6); c = Polygon(WA[h]).centroid; m = [[w, 0 if g.distance(Point(walks[w]['P'][0])) < g.distance(Point(walks[w]['P'][-1])) else 1] for w in l]
    for a, p in enumerate(m): # 차도를 가로지르지 않고 걸어갈 수 있는 짝만 잇는다
        for q in m[a + 1:]:
            x, y = walks[p[0]]['P'][-p[1]], walks[q[0]]['P'][-q[1]]
            if any(walks[z[0]]['c'] >= 0 and CR[crs[walks[z[0]]['c']]]['bad'] for z in (p, q)): continue # 기다릴 자리가 차도 안인 횡단보도는 아무도 건너지 않는다
            if math.dist(x, y) < 25 and LineString([x, y] if x != y else [x, (x[0] + .01, x[1])]).intersection(core).length < .3: hubs.append([*p, *q])
# ---------- 바닥 ----------
pg = lambda P: Polygon(P).buffer(0) if len(P) > 2 else Polygon()
strip = lambda l, x=0: LineString(l['P']).buffer(l['w'] / 2 + x, cap_style=2, join_style=2)
road = unary_union([strip(l, .15) for l in lanes]); swept = unary_union([LineString(l['P']).buffer(1.7, cap_style=2) for l in links]); wa = unary_union([pg(p) for p in WA.values()]).difference(swept.buffer(.2)); cpoly = unary_union([substring(LineString(c['P']), c['e'][0], LineString(c['P']).length - c['e'][1]).buffer(c['w'] / 2, cap_style=2) for c in CR.values()])
jn = unary_union([pg(sh(j.get('shape'))) for j in J.values() if j.get('shape') and len(j.get('shape').split()) > 2])
asphalt = unary_union([road, jn.difference(wa), swept, cpoly]).buffer(.4, join_style=2).buffer(-.4, join_style=2).simplify(.06)
walkway = unary_union([unary_union([LineString(w['P']).buffer(w['w'] / 2 + .25, cap_style=2) for w in walks if w['c'] < 0]), wa]).buffer(.5, join_style=2).buffer(-.5, join_style=2).difference(asphalt).simplify(.06)
polys = lambda g, m=1: [[flat(p.exterior.coords[:-1])] + [flat(h.coords[:-1]) for h in p.interiors if Polygon(h).area > .6] for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon' and p.area > m]
solid = asphalt.union(walkway).buffer(.35)
# ---------- 건물 ----------
big = unary_union([strip(l, 30) for l in lanes if E[l['e']]['cls'] in ('primary',)] or [Polygon()]); mid = unary_union([strip(l, 22) for l in lanes if E[l['e']]['cls'] in ('secondary',)] or [Polygon()]); frame = box(-HX - 40, -HY - 40, HX + 40, HY + 40); B = []; stat = collections.Counter()
for o in load('building'):
    if o.get('is_underground') or '지하' in ((o.get('names') or {}).get('primary') or ''): continue
    g = shape(o['geometry'])
    for p in (g.geoms if hasattr(g, 'geoms') else [g]):
        q = Polygon([xy(c) for c in p.exterior.coords]).buffer(0)
        if q.is_empty or not frame.contains(q.centroid): continue
        a0 = q.area; q = q.difference(solid)
        if hasattr(q, 'geoms'): q = max(q.geoms, key=lambda x: x.area, default=Polygon())
        if q.is_empty or q.area < 14 or q.area < a0 * .5: stat['버림'] += 1; continue
        q = q.buffer(-.4, join_style=2).buffer(.4, join_style=2).simplify(.35)
        if q.is_empty or q.geom_type != 'Polygon' or len(q.exterior.coords) < 4: continue
        seed = int(hashlib.md5(str(o['id']).encode()).hexdigest()[:8], 16) / 2**32; h, est = o.get('height'), 0
        if h: stat['높이'] += 1
        elif o.get('num_floors'): h = o['num_floors'] * 3.6 + 1.5; stat['층수'] += 1; est = 1
        else: fl = (4 + 12 * seed**1.5 if a0 > 220 else 3 + 5 * seed) if big.intersects(q) else (3 + 7 * seed if a0 > 200 else 3 + 3 * seed) if mid.intersects(q) else (2 + 4 * seed if a0 < 700 else 4 + 5 * seed); h = int(fl) * 3.5 + 1; est = 2; stat['추정'] += 1
        n = (o.get('names') or {}).get('primary') or ''; B.append([flat(q.exterior.coords[:-1]), round(h, 1), est, n if h > 40 or est < 1 else ''])
# ---------- 공원, 물, 학교, 정류장, 방지턱 ----------
def area(y, want):
    o = []
    for s in load(y):
        if want(s) and s['geometry']['type'] in ('Polygon', 'MultiPolygon'):
            g = shape(s['geometry'])
            for p in (g.geoms if hasattr(g, 'geoms') else [g]): o.append((Polygon([xy(c) for c in p.exterior.coords], [[xy(c) for c in h.coords] for h in p.interiors]).buffer(0).intersection(frame.buffer(500 if y == 'water' else 0)), (s.get('names') or {}).get('primary') or ''))
    return [q for q in o if not q[0].is_empty]
park = unary_union([p for p, _ in area('land_use', lambda s: s.get('class') in ('park', 'garden', 'grass', 'recreation_ground'))] + [p for p, _ in area('land', lambda s: s.get('subtype') in ('forest', 'grass', 'shrub') or s.get('class') in ('wood', 'forest', 'grass', 'scrub'))]).difference(solid).simplify(.4)
water = unary_union([p for p, _ in area('water', lambda s: True)]).difference(solid).simplify(.4); sand = unary_union([p for p, _ in area('land', lambda s: s.get('class') in ('beach', 'sand'))] or [Polygon()]).difference(solid).simplify(.4)
schools = area('land_use', lambda s: s.get('class') in ('school', 'kindergarten')); zone = unary_union([p.buffer(45) for p, n in schools if '초등' in n or '유치' in n] or [Polygon()])
hump, sch = [], set()
for i, e in enumerate(E):
    c = [l for l in e['L'] if l['k'] != 'walk']; P = LineString(c[0]['P'])
    if e['cls'] in ('residential', 'tertiary', 'living_street', 'unclassified', 'secondary') and P.intersection(zone).length > P.length * .3: sch.add(i)
    if len(c) == 1 and P.length > 80 and (i in sch or int(e['id']) % 3 == 0): hump.append([i, r1(P.length / 2)])
stops = []; tree = STRtree([LineString(l['P']) for l in lanes])
for s in load('infrastructure'):
    if s.get('class') != 'bus_stop' or s['geometry']['type'] != 'Point': continue
    p = Point(xy(s['geometry']['coordinates'])); best = None
    for k in tree.query(p.buffer(22)):
        l = lanes[k]; e = E[l['e']]; g = LineString(l['P'])
        if e['cls'] not in ('primary', 'secondary', 'tertiary'): continue
        d = g.distance(p); u = g.project(p)
        if u < 18 or u > g.length - 8: u = min(max(u, 18), g.length - 8)
        if g.length > 30 and (best is None or d < best[0]): best = (d, int(k), u)
    if best:
        e = lanes[best[1]]['e']; mine = [k for k, l in enumerate(lanes) if l['e'] == e]; bus = [k for k in mine if lanes[k]['k'] == 'bus']; k = bus[0] if bus else mine[0]
        if not any(q[0] == k and abs(q[1] - best[2]) < 45 for q in stops): stops.append([k, r1(best[2]), (s.get('names') or {}).get('primary') or ''])
# ---------- 저장 ----------
D = dict(id=A, title=AREAS[A]['title'], size=[r1(HX), r1(HY)], edges=[dict(n=e['name'], c=e['cls'], a=list(J).index(e['a']), b=list(J).index(e['b']), **({'s': 1} if i in sch else {})) for i, e in enumerate(E)],
    lanes=[[l['e'], 1 if l['k'] == 'bus' else 0, l['w'], round((30 / 3.6 if l['e'] in sch else l['v']), 2), flat(l['P']), l.get('hold', 2)] for l in lanes],
    links=[[l['a'], l['b'], l['d'], list(J).index(l['j']), flat(l['P']), l.get('foe', []), l.get('cross', []), [[o, r1(s)] for o, s in l.get('sib', [])]] for l in links], cross=[[flat(CR[c]['P']), CR[c]['w'], [ei[x] for x in CR[c]['over'] if x in ei], CR[c]['e']] for c in crs],
    sig=[dict(j=list(J).index(s['j']), ph=s['ph']) for s in sig], walks=[[flat(w['P']), w['w'], w['c']] for w in walks], hubs=hubs, asphalt=polys(asphalt), walk=polys(walkway), bld=B, park=polys(park, 8), water=polys(water, 8), sand=polys(sand, 8), stops=stops, hump=hump)
os.makedirs(out, exist_ok=True); t = json.dumps(D, ensure_ascii=False, separators=(',', ':')); open(f'{out}/map-{A}.js', 'w').write(f'(self.MAPS=self.MAPS||{{}}).{A}={t};\n')
print('못 건너는 횡단보도', sum(1 for c in CR.values() if c.get('bad')), end=' '); print(A, len(t) // 1024, 'KB', '차로', len(lanes), '연결', len(links), '신호', len(sig), '횡단보도', len(crs), '건물', len(B), dict(stat), '정류장', len(stops), '방지턱', len(hump), '학교 앞', len(sch), '학교', [n for _, n in schools])
if A == 'gangnam': print([[(len(p['g']), len(p['w']), p['t']) for p in s['ph']] for s in sig])
