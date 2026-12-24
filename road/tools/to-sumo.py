"""Overture 원자료 → SUMO 평면 도로망(nod/edg) → netconvert로 차로 단위 도로망.  python3 to-sumo.py <원자료 폴더> <작업 폴더> <구역>
차로 수와 폭은 자료에 없어 도로 등급으로 추정한다(LANES). 신호등 위치는 자료의 신호 표시와 신호 횡단보도를 쓴다."""
import json, math, sys, subprocess, collections, os
src, out, A = sys.argv[1:4]; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from areas import AREAS, LANES, NAMED
b = AREAS[A]['box']; LON0, LAT0 = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2; KX, KY = 111320 * math.cos(math.radians(LAT0)), 110950
xy = lambda p: ((p[0] - LON0) * KX, (p[1] - LAT0) * KY)
load = lambda y: json.load(open(f'{src}/{A}-{y}.json'))
con = {c['id']: xy(c['geometry']['coordinates']) for c in load('connector')}
inside = lambda p, m=0: abs(p[0]) < (b[2] - b[0]) / 2 * KX + m and abs(p[1]) < (b[3] - b[1]) / 2 * KY + m
KEEP = {'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street'}
nodes, edges, seen = {}, [], collections.Counter()
def cut(pts, cum, a, z): # 전체 길이 비율 a~z 구간의 꺾은선
    L = cum[-1]; a *= L; z *= L; o = []
    def at(s):
        for i in range(1, len(pts)):
            if cum[i] >= s - 1e-9: t = 0 if cum[i] == cum[i-1] else (s - cum[i-1]) / (cum[i] - cum[i-1]); return (pts[i-1][0] + t * (pts[i][0] - pts[i-1][0]), pts[i-1][1] + t * (pts[i][1] - pts[i-1][1]))
        return pts[-1]
    return [at(a)] + [p for p, c in zip(pts, cum) if a + .3 < c < z - .3] + [at(z)]
for s in load('segment'):
    if s['subtype'] != 'road' or s['class'] not in KEEP: continue
    fl = [v for f in s.get('road_flags', []) for v in f['values']]
    if 'is_tunnel' in fl or 'is_indoor' in fl: continue
    if 'is_link' in fl: continue # 우회전 연결로는 빼고 교차로 안에서 돈다
    if any((l.get('value') or 0) != 0 for l in s.get('level_rules', [])) and 'is_bridge' not in fl: continue
    name = (s.get('names') or {}).get('primary') or ''; back = fwd = True
    for r in s.get('access_restrictions', []):
        w = r.get('when') or {}
        if r['access_type'] == 'denied' and not w.get('mode') and not w.get('during') and not w.get('vehicle') and not w.get('using') and not w.get('recognized'):
            if w.get('heading') == 'backward': back = False
            elif w.get('heading') == 'forward': fwd = False
            else: back = fwd = False
    if not (back or fwd): continue
    pts = [xy(p) for p in s['geometry']['coordinates']]; cum = [0]
    for i in range(1, len(pts)): cum.append(cum[-1] + math.dist(pts[i], pts[i-1]))
    cs = sorted(s['connectors'], key=lambda c: c['at']); link = 'is_link' in fl; one = not (back and fwd)
    for c, d in zip(cs, cs[1:]):
        P = cut(pts, cum, c['at'], d['at']); 
        if not (inside(P[0]) and inside(P[-1])) or c['connector_id'] == d['connector_id']: continue
        ln, v, w = LANES[s['class']]; key = name if name in NAMED[A] and s['class'] in ('primary', 'secondary', 'tertiary') else None; bus = 0
        if key: ln, v, w, bus = NAMED[A][key]
        n = 1 if link else ((max(2, ln // 2) if s['class'] in ('primary', 'secondary') else 1) if one else max(1, ln // 2) if key or s['class'] in ('primary', 'secondary') else 1)
        if key and one: n = max(1, ln // 2) # 분리 도로: 한 방향 몫
        if link: v, bus, w = 30, 0, 3.2
        mid = (P[0][0] + P[-1][0]) / 2, (P[0][1] + P[-1][1]) / 2
        nodes[c['connector_id']] = con.get(c['connector_id'], P[0]); nodes[d['connector_id']] = con.get(d['connector_id'], P[-1])
        for f, t, Q, ok in ((c, d, P, fwd), (d, c, P[::-1], back)):
            if ok: k = f"{len(edges)}"; edges.append(dict(id=k, a=f['connector_id'], b=t['connector_id'], P=Q, n=n, v=v, w=w, bus=bus and n > 2, name=name, cls=s['class'], one=one))
# 끊긴 조각은 버리고 가장 큰 연결 덩어리만 남긴다
par = {}
def root(x):
    while par.setdefault(x, x) != x: par[x] = par[par[x]]; x = par[x]
    return x
for e in edges: par[root(e['a'])] = root(e['b'])
top = collections.Counter(root(e['a']) for e in edges).most_common(1)[0][0]; edges = [e for e in edges if root(e['a']) == top]
use = {x for e in edges for x in (e['a'], e['b'])}
# 신호: 신호등 점이나 신호 횡단보도에서 가까운, 큰길이 낀 교차점
sig, cross = [], []
for s in load('infrastructure'):
    if s['class'] not in ('traffic_signals', 'crossing'): continue
    t = dict(s.get('source_tags') or []); g = s['geometry']; c = g['coordinates']
    while isinstance(c[0], list): c = c[len(c) // 2]
    p = xy(c); on = s['class'] == 'traffic_signals' or t.get('crossing') == 'traffic_signals' or t.get('crossing:signals') == 'yes'
    if on: sig.append(p)
    if s['class'] == 'crossing' and inside(p): cross.append((p, on))
deg = collections.defaultdict(set); rank = collections.defaultdict(set)
for e in edges:
    deg[e['a']].add(e['b']); deg[e['b']].add(e['a'])
    for x in (e['a'], e['b']): rank[x].add((e['name'], e['cls']))
tls = set()
for x in use:
    big = {n for n, c in rank[x] if c in ('primary', 'secondary', 'tertiary')}
    if len(deg[x]) > 2 and len(big) >= 2: tls.add(x)
    elif len(deg[x]) > 2 and big and any(math.dist(nodes[x], p) < 16 for p in sig): tls.add(x)
os.makedirs(out, exist_ok=True); f = open(f'{out}/{A}.nod.xml', 'w'); f.write('<nodes>\n')
ids = {x: f'n{i}' for i, x in enumerate(sorted(use))}
for x in use: f.write(f'<node id="{ids[x]}" x="{nodes[x][0]:.2f}" y="{nodes[x][1]:.2f}" type="{"traffic_light" if x in tls else "priority"}"/>\n')
f.write('</nodes>\n'); f.close(); f = open(f'{out}/{A}.edg.xml', 'w'); f.write('<edges>\n')
PR = {'primary': 9, 'secondary': 7, 'tertiary': 5, 'residential': 3, 'unclassified': 3, 'living_street': 2}
for e in edges:
    sh = ' '.join(f'{x:.2f},{y:.2f}' for x, y in e['P']); bus = ''.join(f'<lane index="{e["n"] - 1}" allow="bus"/>' if e['bus'] else '')
    walk = 0 if e['cls'] in ('living_street',) else 3.5 if e['cls'] in ('primary', 'secondary') else 2 if e['cls'] == 'tertiary' else 1.2
    f.write(f'<edge id="{e["id"]}" from="{ids[e["a"]]}" to="{ids[e["b"]]}" numLanes="{e["n"]}" speed="{e["v"] / 3.6:.3f}" width="{e["w"]}" priority="{PR[e["cls"]]}" {f"name={chr(34)}{e['name']}{chr(34)}" if e["name"] else ""} type="{e["cls"]}" spreadType="{"center" if e["one"] else "right"}" shape="{sh}" {f"sidewalkWidth={chr(34)}{walk}{chr(34)}" if walk else ""} disallow="pedestrian tram rail">{bus}</edge>\n')
f.write('</edges>\n'); f.close(); json.dump(dict(cross=cross, sig=sig, lon=LON0, lat=LAT0), open(f'{out}/{A}.meta.json', 'w'))
r = subprocess.run(['netconvert', '-n', f'{out}/{A}.nod.xml', '-e', f'{out}/{A}.edg.xml', '-o', f'{out}/{A}.net.xml', '--no-turnarounds', 'true', '--no-turnarounds.except-deadend', 'true', '--junctions.join', 'true', '--junctions.join-dist', str(AREAS[A].get('join', 22)), '--junctions.corner-detail', '6', '--junctions.internal-link-detail', '12', '--geometry.remove', 'true', '--geometry.max-segment-length', '0', '--tls.default-type', 'static', '--tls.cycle.time', '120', '--tls.yellow.time', '3', '--tls.allred.time', '2', '--tls.left-green.time', '14', '--tls.layout', 'opposites', '--tls.join', 'true', '--crossings.guess', 'true', '--crossings.guess.speed-threshold', '20', '--walkingareas', 'true', '--default.crossing-width', '6', '--default.junctions.radius', '5', '--rectangular-lane-cut', 'false', '--offset.disable-normalization', 'true', '--roundabouts.guess', 'false', '--keep-edges.components', '1', '--no-warnings', 'false', '--precision', '2'], capture_output=True, text=True)
print(A, len(edges), 'edges', len(use), 'nodes', len(tls), 'tls'); print((r.stderr or '')[-1500:])
