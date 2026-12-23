"""자율주행차 전용 주차장을 블렌더로 만든다.  python build.py <출력 폴더> <글꼴.otf|ttf> <외벽 그림 폴더>
좌표: 배치(js/lot.js)의 (x 동쪽, y 남쪽)을 블렌더 (x, -y, z 위)로 옮긴다. 치수는 모두 미터."""
import bpy, bmesh, sys, os, math, json, random
from mathutils import Vector, Matrix
from mathutils.geometry import tessellate_polygon
pi = math.pi
W, H, TOP, SU, STRIP, YC, YL = 60, 40, 4.8, 2.5, .6, 51.9, 55.1
XW, XM, XE, YT, YB, BAYS = 2.5, 27.5, 57.5, 2.3, 37.8, [44, 29.5, 15]
FH = 4
rowY = lambda r: TOP + SU * (r + .5) + STRIP * (r // 4)
COLS = [(x, TOP + k * SU + STRIP * (k / 4 - .5)) for k in (4, 8) for x in (9, 20, 34.5, 43, 51.5)]
NAVY, BLUE = (.012, .02, .045), (.05, .28, 1)

def new():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    C.clear(); M.clear()
def group(name):
    if name not in C: C[name] = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(C[name])
    return C[name]
M, C = {}, {}
def mat(name, col=(.8, .8, .8), rough=.5, metal=0, emit=0, **k):
    if name in M: return M[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; c = (*col[:3], 1)
    b.inputs['Base Color'].default_value = c; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = c; b.inputs['Emission Strength'].default_value = emit
    for q, v in k.items(): b.inputs[q].default_value = v
    M[name] = m; return m
def obj(name, verts, faces, m, g, smooth=False, uvs=None):
    d = bpy.data.meshes.new(name); d.from_pydata([(x, -y, z) for x, y, z in verts], [], [f[::-1] for f in faces]); o = bpy.data.objects.new(name, d); group(g).objects.link(o)
    d.materials.append(m)
    if uvs:
        u = d.uv_layers.new(name='UVMap')
        for p in d.polygons:
            for i in p.loop_indices: u.data[i].uv = uvs[d.loops[i].vertex_index]
    if smooth: d.shade_smooth(); d.set_sharp_from_angle(angle=math.radians(38))
    return o
def box(name, x0, y0, z0, x1, y1, z1, m, g, bevel=0, seg=2):
    v = [(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    o = obj(name, v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, g); fix(o)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=.7)
    return o
def fix(o):
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(o.data); b.free()
def arc(cx, cy, r, a0, a1, n=14): return [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
def rrect(x0, y0, x1, y1, r, n=12):
    r = r if isinstance(r, (list, tuple)) else [r] * 4 # 북서, 북동, 남동, 남서
    return arc(x0 + r[0], y0 + r[0], r[0], pi, 1.5 * pi, n) + arc(x1 - r[1], y0 + r[1], r[1], 1.5 * pi, 2 * pi, n) + arc(x1 - r[2], y1 - r[2], r[2], 0, pi / 2, n) + arc(x0 + r[3], y1 - r[3], r[3], pi / 2, pi, n)
def dense(P, step, closed=False):
    o = []; Q = P + ([P[0]] if closed else [])
    for a, b in zip(Q, Q[1:]):
        n = max(1, math.ceil(math.dist(a, b) / step)); o += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    return o if closed else o + [P[-1]]
def offset(P, d, closed=False): # d > 0: 진행 방향의 왼쪽(지도에서 바깥쪽)
    o = []; n = len(P)
    for i in range(n):
        a, b = (P[i - 1] if i or closed else P[i]), (P[(i + 1) % n] if i < n - 1 or closed else P[i]); p = P[i]
        u = [(p[0] - a[0], p[1] - a[1]), (b[0] - p[0], b[1] - p[1])]; u = [(x / math.hypot(x, y), y / math.hypot(x, y)) for x, y in u if math.hypot(x, y) > 1e-9]
        nx = sum(y for x, y in u) / len(u); ny = -sum(x for x, y in u) / len(u); l = nx * nx + ny * ny; o.append((p[0] + nx / l * d, p[1] + ny / l * d))
    return o
def sweep(name, P, prof, m, g, closed=False, loop=True, smooth=True, cap=True): # 단면 prof [(바깥쪽, 높이)]을 길 P를 따라 밀어낸다
    R = [offset(P, d, closed) for d, z in prof]; n, k = len(P), len(prof); v = [(*R[j][i], prof[j][1]) for i in range(n) for j in range(k)]; f = []
    for i in range(n if closed else n - 1):
        for j in range(k if loop else k - 1): a, b = i * k + j, i * k + (j + 1) % k; c, d = ((i + 1) % n) * k + (j + 1) % k, ((i + 1) % n) * k + j; f.append((a, b, c, d))
    if loop and cap and not closed: f += [tuple(range(k)), tuple(range((n - 1) * k, n * k))[::-1]]
    o = obj(name, v, f, m, g, smooth); fix(o) if loop else None
    if smooth: o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(35))
    return o
def fill(name, P, z, m, g, up=True, holes=()):
    L = [[Vector((x, y, 0)) for x, y in Q] for Q in [P, *holes]]; pts = [p for Q in L for p in Q]; t = tessellate_polygon(L); f = []
    for a, b, c in t:
        s = (pts[b] - pts[a]).cross(pts[c] - pts[a]).z; f.append((a, b, c) if (s > 0) == (not up) else (a, c, b))
    return obj(name, [(p.x, p.y, z) for p in pts], [q[::-1] for q in f] if False else f, m, g)
def slab(name, P, z0, z1, m, g, edge=.06): # 모서리를 둥글린 판
    e = edge; o = sweep(name, P, [(-e, z0), (-.3 * e, z0 + .3 * e), (0, z0 + e), (0, z1 - e), (-.3 * e, z1 - .3 * e), (-e, z1)], m, g, True, False)
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1])) < 0: pass
    a = fill(name + 'T', offset(P, -e, True), z1, m, g); b = fill(name + 'B', offset(P, -e, True), z0, m, g, False); return [o, a, b]
def cyl(name, x, y, prof, m, g, n=40): # prof [(반지름, 높이)]을 돌린다
    v = [(x + r * math.cos(2 * pi * i / n), y + r * math.sin(2 * pi * i / n), z) for r, z in prof for i in range(n)]; f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(prof) - 1) for i in range(n)]
    o = obj(name, v, f, m, g, True); fix(o); return o
def ease(a, b, c, d, n=8): return [tuple(sum(w * p[k] for w, p in zip(((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3), (a, b, c, d))) for k in (0, 1)) for t in [i / n for i in range(n + 1)]]
def text(name, s, x, y, z, size, m, g, face='S', depth=.02, align='CENTER'):
    c = bpy.data.curves.new(name, 'FONT'); c.body = s; c.font = FONT; c.size = size; c.extrude = depth; c.align_x = align; c.align_y = 'CENTER'; c.resolution_u = 5; o = bpy.data.objects.new(name, c); group(g).objects.link(o); c.materials.append(m)
    o.location = (x, -y, z); o.rotation_euler = {'S': (pi / 2, 0, 0), 'N': (pi / 2, 0, pi), 'UP': (0, 0, 0), 'UPW': (0, 0, pi / 2), 'UPE': (0, 0, -pi / 2), 'W': (pi / 2, 0, -pi / 2), 'E': (pi / 2, 0, pi / 2)}[face]; return o

def materials():
    mat('white', (.80, .81, .83), .38); mat('soft', (.74, .75, .78), .62); mat('floor', (.052, .056, .064), .3); mat('asphalt', (.038, .04, .045), .6); mat('ramp', (.085, .09, .10), .5); mat('paver', (.42, .43, .45), .55); mat('line', (.86, .87, .88), .45); mat('mute', (.30, .33, .38), .5)
    mat('navy', NAVY, .28); mat('steel', (.10, .115, .14), .32, .85); mat('soil', (.028, .02, .014), .95); mat('grass', (.045, .085, .022), .95); mat('wood', (.36, .19, .09), .45); mat('cloth', (.17, .21, .30), .85); mat('curb', (.5, .51, .53), .7); mat('ground', (.075, .08, .085), .9)
    mat('led', BLUE, .4, 0, 26); mat('lamp', (1, .965, .91), .5, 0, 17); mat('cove', (.80, .88, 1), .5, 0, 9); mat('warm', (1, .74, .46), .5, 0, 13); mat('glow', (.9, .95, 1), .5, 0, 1.9); mat('screen', (.03, .10, .30), .25, 0, .8); mat('pane', (1, .80, .56), .3, 0, .55); mat('pv', (.012, .018, .05), .12, .4)
    mat('glass', (.86, .93, .96), .0, 0, 0, **{'Transmission Weight': 1, 'IOR': 1.02, 'Alpha': .22})
    mat('leaf', (.055, .14, .025), .55, 0, 0, **{'Subsurface Weight': 0}); mat('leaf2', (.10, .19, .035), .55); mat('bark', (.09, .06, .04), .9)

def grain(): # 바닥이 한 장의 판처럼 보이지 않도록 거칠기를 얼룩지게 한다
    for k, a, b, sc in (('asphalt', .32, .85, .35), ('ramp', .35, .6, .5), ('floor', .2, .42, .5), ('paver', .4, .65, 1.2)):
        n, l = M[k].node_tree.nodes, M[k].node_tree.links; g = n.new('ShaderNodeNewGeometry'); t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = sc; t.inputs['Detail'].default_value = 7; t.inputs['Roughness'].default_value = .62; r = n.new('ShaderNodeMapRange'); r.inputs[1].default_value = .36; r.inputs[2].default_value = .64; r.inputs[3].default_value = a; r.inputs[4].default_value = b; l.new(g.outputs['Position'], t.inputs['Vector']); l.new(t.outputs[0], r.inputs[0]); l.new(r.outputs[0], n['Principled BSDF'].inputs['Roughness'])
        if k == 'asphalt': u = n.new('ShaderNodeTexNoise'); u.inputs['Scale'].default_value = 90; u.inputs['Detail'].default_value = 3; h = n.new('ShaderNodeBump'); h.inputs['Strength'].default_value = .22; h.inputs['Distance'].default_value = .02; l.new(g.outputs['Position'], u.inputs['Vector']); l.new(u.outputs[0], h.inputs['Height']); l.new(h.outputs[0], n['Principled BSDF'].inputs['Normal'])
def shell():
    P = [(0, 47)] + dense([(0, 40), (0, 6)], 5) + arc(6, 6, 6, pi, 1.5 * pi, 18)[1:-1] + dense([(6, 0), (54, 0)], 5) + arc(54, 6, 6, 1.5 * pi, 2 * pi, 18)[1:-1] + dense([(60, 6), (60, 40)], 5) + [(60, 47)]
    sweep('sill', P, [(0, 0), (0, .9), (.05, .96), (.28, .96), (.33, .9), (.33, 0)], M['white'], 'shell'); sweep('skirt', P, [(-.012, 0), (-.012, .26), (.01, .26), (.01, 0)], M['navy'], 'shell'); sweep('ledIn', P, [(-.02, .3), (-.02, .335), (.01, .335), (.01, .3)], M['led'], 'light')
    curve = ease((.12, 2.72), (.62, 2.70), (.80, 2.95), (.80, 3.35)) + ease((.80, 3.35), (.80, 3.72), (.70, 3.96), (.36, 3.98))[1:]
    sweep('fascia', P, [(-.08, 2.72)] + curve + [(-.02, 3.98), (-.08, 3.92)], M['white'], 'shell'); sweep('ledOut', P, [(.655, 2.80), (.70, 2.845), (.735, 2.83), (.69, 2.78)], M['led'], 'light')
    D = dense(P, 2.5); G = offset(D, .16)
    sweep('glassP', P, [(.15, .96), (.15, 2.74)], M['glass'], 'glass', loop=False)
    v, f = [], []
    for i in range(0, len(D)):
        a, b = D[max(0, i - 1)], D[min(len(D) - 1, i + 1)]; u = Vector((b[0] - a[0], b[1] - a[1])).normalized(); n = Vector((u.y, -u.x)); c = Vector(G[i]); 
        if i and math.dist(D[i], last) < 1.4: continue
        last = D[i]; k = len(v)
        for z in (.94, 2.76):
            for s, t in ((-.028, -.09), (.028, -.09), (.028, .09), (-.028, .09)): q = c + u * s + n * t; v.append((q.x, q.y, z))
        f += [(k, k + 1, k + 5, k + 4), (k + 1, k + 2, k + 6, k + 5), (k + 2, k + 3, k + 7, k + 6), (k + 3, k, k + 4, k + 7)]
    fix(obj('mullion', v, f, M['steel'], 'shell'))
    # 화단: 벽 바깥을 띠처럼 두르고 양 끝은 둥글다
    a, b = offset(P, .5), offset(P, 2.9); L = b + arc(61.7, 47, 1.2, 0, pi, 12)[1:-1] + a[::-1] + arc(-1.7, 47, 1.2, 0, pi, 12)[1:-1]
    sweep('planter', L, [(0, 0), (.03, .1), (.03, .60), (.0, .70), (-.05, .73), (-.12, .73), (-.16, .69), (-.16, .4)], M['white'], 'shell', True, False); sweep('ledPl', L, [(.035, .13), (.035, .165), (.0, .165), (.0, .13)], M['led'], 'light', True); fill('soil', offset(L, -.1, True), .58, M['soil'], 'shell')
    return P, L
def roof(z0=0, g='roof', gl='lamps'):
    P = [(-.3, 40.2)] + dense([(-.3, 39), (-.3, 6)], 6) + arc(6, 6, 6.3, pi, 1.5 * pi, 18)[1:-1] + dense([(6, -.3), (54, -.3)], 6) + arc(54, 6, 6.3, 1.5 * pi, 2 * pi, 18)[1:-1] + dense([(60.3, 6), (60.3, 40.2)], 6)
    fill('ceiling', P, z0 + 3.5, M['soft'], g, False)
    for i in range(1, 12): x = 5 * i; box('beam', x - .11, .2, z0 + 3.27, x + .11, 40, z0 + 3.5, M['white'], g, .03) if x not in (30,) else None
    def strip(x0, y0, x1, y1): box('lamp', x0, y0, z0 + 3.2, x1, y1, z0 + 3.235, M['lamp'], gl); box('up', x0 + .01, y0 + .01, z0 + 3.302, x1 - .01, y1 - .01, z0 + 3.31, M['cove'], gl); box('tray', x0 - .03, y0 - .03, z0 + 3.236, x1 + .03, y1 + .03, z0 + 3.3, M['steel'], g)
    for x in (XW, XM, XE):
        for e in (-1.15, 1.15): strip(x + e - .05, 5, x + e + .05, 36)
    for y in (YT, YB): strip(5, y - .05, 55, y + .05)
    for y in (TOP + 2.5, TOP + 7.5, TOP + 13.1, TOP + 18.1, TOP + 23.7, TOP + 28.7): strip(6.2, y - .04, 23.8, y + .04); strip(31.2, y - .04, 53.8, y + .04)
def top(z0=FH): # 옥상: 태양광과 초지
    P = rrect(-.3, -.3, 60.3, 40.3, [6.3, 6.3, 1.3, 1.3]); fill('deck', P, z0 + 3.9, M['soft'], 'top'); sweep('roofEdge', P, [(0, z0 + 3.5), (0, z0 + 3.9)], M['soft'], 'top', True, False)
    for i in range(9): # 옥상: 태양광과 초지
        for j in range(4): x, y = 6 + i * 5.6, 5 + j * 8.4; o = box('pv', x, y, z0 + 4.05, x + 4.6, y + 5, z0 + 4.09, M['pv'], 'top')
    fill('sedum', offset(P, -.9, True), z0 + 3.93, M['grass'], 'top')
def columns(z0=0, g='shell', gl='light'):
    for i, (x, y) in enumerate(COLS):
        cyl('col', x, y, [(r, z0 + z) for r, z in [(.30, 0), (.30, .1), (.27, .14), (.25, .16), (.25, 2.75), (.27, 2.95), (.36, 3.2), (.55, 3.42), (.7, 3.5)]], M['white'], g, 48)
        for z in (.95, 2.45): cyl('colLed', x, y, [(.25, z0 + z), (.262, z0 + z + .005), (.262, z0 + z + .055), (.25, z0 + z + .06)], M['led'], gl, 48)
def floor(z0=0, g='floor'):
    if z0: fill('floor', rrect(0, 0, 60, 40, [6, 6, 1, 1]), z0, M['floor'], g)
    else: fill('floor', dense([(0, 47), (0, 6)], 9) + arc(6, 6, 6, pi, 1.5 * pi, 16)[1:-1] + [(6, 0), (54, 0)] + arc(54, 6, 6, 1.5 * pi, 2 * pi, 16)[1:-1] + [(60, 6), (60, 47), (52.5, 47), (52.5, 40), (5.5, 40), (5.5, 47)], 0, M['floor'], 'floor')
    v, f, z = [], [], z0 + .004
    def q(x0, y0, x1, y1, w=.1):
        l = math.hypot(x1 - x0, y1 - y0); nx, ny = (y1 - y0) / l * w / 2, -(x1 - x0) / l * w / 2; k = len(v); Z = z + (.0012 if abs(x1 - x0) < abs(y1 - y0) else 0); v.extend([(x0 + nx, y0 + ny, Z), (x1 + nx, y1 + ny, Z), (x1 - nx, y1 - ny, Z), (x0 - nx, y0 - ny, Z)]); f.append((k, k + 1, k + 2, k + 3))
    def rows(x0, x1, r0): # 줄 사이 선은 5 m 칸 단위로 이어진다
        for g in range(3):
            a, b = max(r0, g * 4), g * 4 + 4
            for r in range(a, b): q(x0, rowY(r) - SU / 2, x1, rowY(r) - SU / 2)
            q(x0, rowY(b - 1) + SU / 2, x1, rowY(b - 1) + SU / 2)
            for x in range(int(x0), int(x1) + 1, 5): q(x, rowY(a) - SU / 2 - .05, x, rowY(b - 1) + SU / 2 + .05)
    rows(5, 15, 2); rows(15, 25, 0); rows(30, 40, 0); rows(40, 55, 2)
    for x0, n in ((5, 4), (40, 6)):
        for i in range(n + 1): q(x0 + i * SU, TOP, x0 + i * SU, TOP + 5)
        q(x0, TOP, x0 + n * SU, TOP)
    def dash(P, l=1.5, gap=1.9, w=.09):
        D = dense(P, .1); k = 0
        while k < len(D) - 2: 
            e = min(len(D) - 1, k + int(l * 10)); step = 3
            for j in range(k, e, step): q(*D[j], *D[min(e, j + step)], w)
            k = e + int(gap * 10)
    def ring(x0, x1): a, b = min(x0, x1), max(x0, x1); r = 5.6; return arc(a + r, YB - r, r, pi / 2, pi, 14) + arc(a + r, YT + r, r, pi, 1.5 * pi, 14) + arc(b - r, YT + r, r, 1.5 * pi, 2 * pi, 14) + arc(b - r, YB - r, r, 0, pi / 2, 14)
    R1, R2 = ring(XW, XM), ring(XM, XE); dash(R1 + R1[:1]); dash(R2 + R2[:1]); dash([(XW, 47), (XW, 34)] if not z0 else [(XE, 14), (XE, 9)])
    def arrow(x, y, a, s=1):
        c, n = math.cos(a), math.sin(a); k = len(v); T = [(-1.1, -.09), (.25, -.09), (.25, -.36), (1.1, 0), (.25, .36), (.25, .09), (-1.1, .09)]; v.extend([(x + (c * p - n * r) * s, y + (n * p + c * r) * s, z + .001) for p, r in T]); f.append(tuple(range(k, k + 7)))
    for y in (13, 25): arrow(XW + 1.1, y, -pi / 2); arrow(XE - 1.1, y, -pi / 2); arrow(XM + 1.0, y + 2, pi / 2)
    for x in (12, 20): arrow(x, YT + 1.1, 0); arrow(x, YB - .95, pi)
    for x in (47, 37): arrow(x, YT + 1.1, pi); arrow(x, YB - .95, 0)
    (arrow(XW, 44, -pi / 2, 1.3), arrow(56.4, 44, pi / 2, 1.3)) if not z0 else None
    o = obj('lines', v, f, M['line'], g); fixup(o)
    v, f = [], [] # 바닥 인식표: 칸마다 하나씩. 차가 제자리를 확인하는 무늬
    rnd = random.Random(4); z = z0 + .004
    def tag(x, y, s=.075):
        for i in range(7):
            for j in range(7):
                if i in (0, 6) or j in (0, 6) or rnd.random() < .45: k = len(v); X, Y = x + (i - 3.5) * s, y + (j - 3.5) * s; v.extend([(X, Y, z), (X + s, Y, z), (X + s, Y + s, z), (X, Y + s, z)]); f.append((k, k + 1, k + 2, k + 3))
    for r in range(12):
        for m0, s, d, r0 in ((5, 1, 2, 2), (25, -1, 2, 0), (30, 1, 2, 0), (55, -1, 3, 2)):
            if r >= r0:
                for i in range(d): tag(m0 + s * (5 * i + 4.3), rowY(r))
    fixup(obj('tags', v, f, M['mute'], g))
def fixup(o):
    b = bmesh.new(); b.from_mesh(o.data)
    for q in b.faces:
        if q.normal.z < 0: q.normal_flip()
    b.to_mesh(o.data); b.free()
def upper(): # 2층 외벽: 창턱과 유리는 경사로가 드나드는 곳만 비우고, 위쪽 띠는 한 바퀴 돈다
    z = FH; w0 = [p for p in arc(6, 6, 6, 1.5 * pi, pi, 24) if p[1] > 4.25]; A = dense([(60, 9.1), (60, 39)], 5) + arc(59, 39, 1, 0, pi / 2, 8)[1:-1] + dense([(59, 40), (1, 40)], 5) + arc(1, 39, 1, pi / 2, pi, 8)[1:-1] + dense([(0, 39), (0, 6)], 5)[:-1] + w0[::-1]
    B = [p for p in arc(6, 6, 6, pi, 1.5 * pi, 24) if p[0] > 3.85][:-1] + dense([(6, 0), (54, 0)], 5) + [p for p in arc(54, 6, 6, 1.5 * pi, 2 * pi, 24)[1:] if p[1] < 4.05]; up = lambda q: [(d, h + z) for d, h in q]
    w = arc(6, 6, 6, pi, 1.5 * pi, 24); A = A[:-len(w0)] + [p for p in w if p[1] > 4.25]
    curve = ease((.12, 2.72), (.62, 2.70), (.80, 2.95), (.80, 3.35)) + ease((.80, 3.35), (.80, 3.72), (.70, 3.96), (.36, 3.98))[1:]
    for P in (A, B):
        sweep('sill', P, up([(0, 0), (0, .9), (.05, .96), (.28, .96), (.33, .9), (.33, 0)]), M['white'], 'shell2'); sweep('skirt', P, up([(-.012, 0), (-.012, .26), (.01, .26), (.01, 0)]), M['navy'], 'shell2'); sweep('ledIn', P, up([(-.02, .3), (-.02, .335), (.01, .335), (.01, .3)]), M['led'], 'light2'); sweep('glassP', P, up([(.15, .96), (.15, 2.74)]), M['glass'], 'glass2', loop=False)
        D = dense(P, 2.5); G = offset(D, .16); v, f = [], []; last = (99, 99)
        for i in range(len(D)):
            if 0 < i < len(D) - 1 and math.dist(D[i], last) < 1.4: continue
            a, b = D[max(0, i - 1)], D[min(len(D) - 1, i + 1)]; u = Vector((b[0] - a[0], b[1] - a[1])).normalized(); n = Vector((u.y, -u.x)); c = Vector(G[i]); last = D[i]; k = len(v)
            for h in (.94, 2.76):
                for s, t in ((-.028, -.09), (.028, -.09), (.028, .09), (-.028, .09)): q = c + u * s + n * t; v.append((q.x, q.y, h + z))
            f += [(k, k + 1, k + 5, k + 4), (k + 1, k + 2, k + 6, k + 5), (k + 2, k + 3, k + 7, k + 6), (k + 3, k, k + 4, k + 7)]
        fix(obj('mullion', v, f, M['steel'], 'shell2'))
    L = dense(rrect(0, 0, 60, 40, [6, 6, 1, 1], 16), 6, True); sweep('fascia', L, up([(-.08, 2.72)] + curve + [(-.02, 3.98), (-.08, 3.92)]), M['white'], 'shell2', True); sweep('ledOut', L, up([(.655, 2.80), (.70, 2.845), (.735, 2.83), (.69, 2.78)]), M['led'], 'light2', True)
def rise(y): # js/lot.js의 climb과 같은 곡선
    u = max(0, min(1, (46 - y) / 34)); e = .09; k = 1 / (1 - e); return FH * (k * u * u / 2 / e if u < e else 1 - k * (1 - u) ** 2 / 2 / e if u > 1 - e else k * (u - e / 2))
def sweep3(name, P, prof, m, g, loop=True): # 높낮이가 있는 길 [(x, y, z)]
    R = [offset([p[:2] for p in P], d) for d, h in prof]; n, k = len(P), len(prof); v = [(*R[j][i], P[i][2] + prof[j][1]) for i in range(n) for j in range(k)]; f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k if loop else k - 1)]
    if loop: f += [tuple(range(k)), tuple(range((n - 1) * k, n * k))[::-1]]
    o = obj(name, v, f, m, g); fix(o); o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(35)); return o
def ramps(): # 서쪽으로 올라가 북서쪽 모퉁이로 들어가고, 동쪽으로 돌아 나와 내려온다
    W0 = dense([(-7.5, 46), (-7.5, 8.2)], 1) + arc(-1.6, 8.2, 5.9, pi, 1.5 * pi, 14)[1:] + [(.4, 2.3), (2.4, 2.3), (4.1, 2.3)]
    E0 = [p for p in arc(62.5, 11, 5, pi, 2 * pi, 28)] + dense([(67.5, 11), (67.5, 46)], 1)[1:]
    for k, P in enumerate((W0, E0)):
        P = [(x, y, rise(y) if (x < -4.5 or x > 64.5) else FH) for x, y in P]; S = [q for q in P if (q[0] < 2.5 if not k else q[0] > 58.6)]
        sweep3('rampTop', S, [(2.4, -.004), (-1.8, -.004)], M['ramp'], 'ramp', False)
        D = [q for q in P if (q[0] < 0 if not k else q[0] > 60.4) and q[2] > .45]; sweep3('rampSlab', D, [(2.56, -.02), (2.56, -.3), (2.1, -.42), (-1.5, -.42), (-1.96, -.3), (-1.96, -.02)], M['white'], 'ramp', False)
        for a, b, lim in ((2.4, 2.58, 3.7), (-1.98, -1.8, -.15)):
            Q = [q for q in P if (q[0] <= lim if not k else q[0] > 60.35)]; sweep3('para', Q, [(a, -.3), (a, .86), (a + .04, .9), (b - .04, .9), (b, .86), (b, -.3)], M['white'], 'ramp'); i = a if a > 0 else b; s = -1 if a > 0 else 1; sweep3('ledR', Q, [(i, .30), (i + s * .02, .30), (i + s * .02, .335), (i, .335)], M['led'], 'lightR')
            o = b if a > 0 else a; sweep3('ledR', Q, [(o, .02), (o - s * .02, .02), (o - s * .02, .05), (o, .05)], M['led'], 'lightR')
        for y in (14, 21, 28): x = -7.8 if not k else 67.8; h = rise(y) - .4; cyl('pier', x, y, [(.42, 0), (.42, .1), (.34, .16), (.34, h - .5), (.5, h - .2), (.95, h)], M['white'], 'ramp', 36)
        v, f = [], []; c = [q for q in P if (q[0] < -4 if not k else q[0] > 66)] # 올라가고 내려가는 화살표
        for i in range(4, len(c) - 4, 9):
            (x, y, h), s = c[i], 1; n = len(v); T = [(-1.1, -.09), (.25, -.09), (.25, -.36), (1.1, 0), (.25, .36), (.25, .09), (-1.1, .09)]; d = -1 if not k else 1
            if abs(x - (-7.5 if not k else 67.5)) < .1: v += [(x + r, y + d * p, rise(y + d * p) + .012) for p, r in T]; f.append(tuple(range(n, n + 7)))
        fixup(obj('rampLines', v, f, M['line'], 'ramp'))
    for x, t in ((-7.5, '2층 입구'), (67.5, '2층 출구')): # 문틀
        for d in (-2.75, 2.45): box('gate', x + (d if x < 0 else -d) - .11, 46.6, 0, x + (d if x < 0 else -d) + .11, 46.9, 3.9, M['white'], 'ramp', .05)
        c = x - .15 if x < 0 else x + .15; box('gate', c - 2.75, 46.55, 3.1, c + 2.75, 46.95, 3.95, M['white'], 'ramp', .1, 3); box('gateS', c - 1.6, 46.92, 3.2, c + 1.6, 46.99, 3.85, M['navy'], 'ramp', .03); text('gateT', t, c, 47.0, 3.52, .42, M['glow'], 'lightR'); box('gateL', c - 2.6, 46.7, 3.075, c + 2.6, 46.76, 3.098, M['led'], 'lightR')
def lounge():
    P = [(5.75, 40.3), (5.75, 44.2)] + arc(8.75, 44.2, 3, pi, pi / 2, 14)[1:] + dense([(8.75, 47.2), (49.25, 47.2)], 4)[1:] + arc(49.25, 44.2, 3, pi / 2, 0, 14)[1:] + [(52.25, 40.3)]
    Q = P[::-1] # 바깥쪽이 왼쪽이 되도록
    box('back', 5.4, 40, 0, 52.6, 40.3, .9, M['white'], 'shell', .03); box('backTop', 5.4, 40, 2.72, 52.6, 40.3, 3.98, M['white'], 'shell', .03); box('backGlass', 5.4, 40.13, .9, 52.6, 40.17, 2.72, M['glass'], 'glass'); box('ledBack', 5.5, 39.985, .3, 52.5, 40.0, .335, M['led'], 'light')
    for i in range(20): x = 5.45 + i * 2.478; box('mb', x - .03, 40.05, .9, x + .03, 40.25, 2.72, M['steel'], 'shell')
    F = P + [(52.25, 40.3)]; fill('loungeFloor', P, .13, M['paver'], 'shell')
    sweep('base', Q, [(0, 0), (0, .3), (-.12, .3), (-.12, 0)], M['white'], 'shell'); sweep('glassL', Q, [(-.05, .3), (-.05, 3.3)], M['glass'], 'glass', loop=False)
    D = dense(Q, 2.05)
    v, f = [], []; last = (99, 99)
    for i, d in enumerate(D):
        if math.dist(d, last) < 1.5 and i: continue
        a, b = D[max(0, i - 1)], D[min(len(D) - 1, i + 1)]; u = Vector((b[0] - a[0], b[1] - a[1])).normalized(); n = Vector((u.y, -u.x)); last = d; k = len(v)
        for z in (.28, 3.32):
            for s, t in ((-.025, -.14), (.025, -.14), (.025, .02), (-.025, .02)): q = Vector(d) + u * s + n * t; v.append((q.x, q.y, z))
        f += [(k, k + 1, k + 5, k + 4), (k + 1, k + 2, k + 6, k + 5), (k + 2, k + 3, k + 7, k + 6), (k + 3, k, k + 4, k + 7)]
    fix(obj('mullionL', v, f, M['steel'], 'shell'))
    # 지붕: 승하차 자리까지 덮는 얇은 캐노피
    K = [(5.0, 40.1), (5.0, 46.2)] + arc(9.2, 46.2, 4.2, pi, pi / 2, 18)[1:] + dense([(9.2, 50.4), (48.8, 50.4)], 4)[1:] + arc(48.8, 46.2, 4.2, pi / 2, 0, 18)[1:] + [(53.0, 40.1)]; K = K[::-1]
    e = ease((-.5, 3.32), (-.08, 3.32), (.0, 3.42), (0, 3.62), 6) + ease((0, 3.62), (0, 3.86), (-.12, 3.98), (-.5, 4.0), 6)[1:]
    sweep('canopyEdge', K, e, M['white'], 'shell', loop=False); fill('canopyU', offset(K, -.5), 3.32, M['soft'], 'shell', False); fill('canopyT', offset(K, -.5), 4.0, M['soft'], 'shell'); sweep('ledCan', K, [(-.30, 3.305), (-.255, 3.305), (-.255, 3.33), (-.30, 3.33)], M['led'], 'light')
    for i in range(19): x = 8.5 + i * 2.28; cyl('down', x, 48.7, [(0, 3.312), (.09, 3.312), (.09, 3.32)], M['lamp'], 'light', 16); cyl('downW', x, 44, [(0, 3.305), (.13, 3.305), (.13, 3.32)], M['warm'], 'light', 16)
    for i in range(6): x = 9.2 + i * 7.1; slab('sky', rrect(x, 42.0, x + 5.2, 46.4, 1.1, 6), 3.98, 4.10, M['white'], 'shell', .03); fill('skyG', rrect(x + .18, 42.18, x + 5.02, 46.22, .95, 6), 4.104, M['pane'], 'light')
    box('sign', 20.5, 50.12, 3.62, 38.5, 50.46, 4.86, M['navy'], 'shell', .05); text('signT', '승하차 구역', 29.5, 50.475, 4.24, .78, M['glow'], 'light')
    for x, s in ((2.7, '진입'), (56.3, '출구')):
        x0, x1 = (-.05, 5.45) if x < 9 else (52.55, 60.05); box('portal', x0, 46.55, 2.72, x1, 47.05, 3.98, M['white'], 'shell', .12, 4); box('portalS', x - 1.5, 47.02, 3.0, x + 1.5, 47.09, 3.7, M['navy'], 'shell', .03); text('portalT', s, x, 47.1, 3.35, .46, M['glow'], 'light'); box('portalL', x0 + .1, 46.7, 2.70, x1 - .1, 46.76, 2.722, M['led'], 'light')
    box('pw', 5.45, 40.3, 0, 5.72, 47.05, .9, M['white'], 'shell', .04); box('pe', 52.28, 40.3, 0, 52.55, 47.05, .9, M['white'], 'shell', .04)
    for x in (8.2, 22.2, 36.8, 49.8):
        cyl('colF', x, 49.15, [(.42, .13), (.42, .22), (.36, .27), (.34, .3), (.34, 2.6), (.37, 2.85), (.5, 3.1), (.78, 3.32)], M['white'], 'shell', 56)
        for z in (.95, 2.4): cyl('colLedF', x, 49.15, [(.34, z), (.353, z + .005), (.353, z + .06), (.34, z + .065)], M['led'], 'light', 56)
    # 라운지 안: 긴 의자, 안내대, 원형 조명, 화면
    for x in (13, 18.5, 34, 39.5): box('seat', x - 1.5, 43.2, .42, x + 1.5, 44.0, .56, M['cloth'], 'shell', .06, 3); box('seatB', x - 1.5, 43.1, .56, x + 1.5, 43.24, 1.0, M['cloth'], 'shell', .05, 3); box('seatF', x - 1.4, 43.3, .13, x + 1.4, 43.9, .42, M['wood'], 'shell', .02)
    box('desk', 23.4, 42.2, .13, 28.2, 43.1, 1.12, M['wood'], 'shell', .12, 4); box('deskT', 23.25, 42.1, 1.12, 28.35, 43.2, 1.18, M['white'], 'shell', .02); box('ledDesk', 23.6, 43.11, .22, 28.0, 43.13, .25, M['warm'], 'light')
    for x in (46.2,): box('kiosk', x - .5, 42.4, .13, x + .5, 42.7, 2.1, M['navy'], 'shell', .06, 3); box('kioskS', x - .42, 42.705, .9, x + .42, 42.715, 1.95, M['screen'], 'light')
    box('board', 30.2, 40.34, 1.0, 34.6, 40.4, 2.5, M['navy'], 'shell', .03); box('boardS', 30.3, 40.405, 1.08, 34.5, 40.41, 2.42, M['screen'], 'light')
    text('b1', '승차 자리', 30.6, 40.43, 2.18, .2, M['glow'], 'light', depth=.004, align='LEFT')
    for i, t in enumerate(('1  곧 도착', '2  비어 있음', '3  2분 뒤')): text('b2', t, 30.6, 40.43, 1.84 - i * .27, .17, M['glow'], 'light', depth=.004, align='LEFT')
    text('k1', '차 부르기', 46.2, 42.73, 1.66, .15, M['glow'], 'light', depth=.004); box('k2', 45.95, 42.716, 1.12, 46.45, 42.726, 1.42, M['led'], 'light')
    for x, r in ((15.8, 1.2), (36.7, 1.2), (25.8, 1.5)): sweep('ringL', arc(x, 43.7, r, 2 * pi, 0, 40)[:-1], [(-.03, 2.75), (.03, 2.75), (.03, 2.82), (-.03, 2.82)], M['warm'], 'light', True)
def outside(): # 승하차 자리의 보도와 화단. 길과 동네는 town.py
    plaza = [(6, 47.15), (6, 48.2)] + arc(7.75, 48.2, 1.75, pi, pi / 2, 10)[1:] + [(50.25, 49.95)] + arc(50.25, 48.2, 1.75, pi / 2, 0, 10)[1:] + [(52, 47.15)]
    fill('plaza', offset(plaza[::-1], -.14), .13, M['paver'], 'ground'); sweep('curbP', plaza[::-1], [(0, 0), (0, .1), (-.03, .13), (-.15, .13)], M['curb'], 'ground', loop=False)
    for b in BAYS: box('bayLed', b - 2.6, 49.952, .05, b + 2.6, 49.962, .08, M['led'], 'light')
    for i in range(15): x = 9.5 + i * 2.8; cyl('bollard', x, 49.72, [(.05, .13), (.05, .75), (.03, .78), (0, .78)], M['steel'], 'shell', 14) if not any(abs(x - b) < 2.7 for b in BAYS) else None
# ---------- 식물 ----------
def leaves(name, n, shape, size, seed, m): # 잎 한 장은 가운데가 접힌 면 두 쌍
    r = random.Random(seed); v, f, c = [], [], []
    for i in range(n):
        p, nrm = shape(r); p = Vector(p); q = Vector(nrm).normalized(); t = q.orthogonal().normalized(); t.rotate(__import__('mathutils').Quaternion(q, r.random() * 6.28)); t = (t + q * (.2 + r.random() * .7)).normalized(); s = t.cross(q).normalized(); l = size * (.7 + r.random() * .6); w = l * .3; k = len(v)
        v += [p, p + t * l * .45 + s * w + q * l * .06, p + t * l, p + t * l * .45 - s * w + q * l * .06]; f += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    d = bpy.data.meshes.new(name); d.from_pydata(v, [], f); d.materials.append(m); o = bpy.data.objects.new(name, d); d.shade_smooth(); return o
def plants(L):
    def dome(rx, h):
        def s(r):
            a = r.random() * 2 * pi; u = r.random() ** .6; z = math.sqrt(max(0, 1 - u * u)); k = .72 + r.random() * .3; return (math.cos(a) * u * rx * k, math.sin(a) * u * rx * k, z * h * k), (math.cos(a) * u, math.sin(a) * u, z + .25)
        return s
    kinds = [leaves('shrubA', 420, dome(.52, .62), .15, 1, M['leaf']), leaves('shrubB', 330, dome(.44, .42), .13, 2, M['leaf2']), leaves('grassC', 170, lambda r: ((r.gauss(0, .16), r.gauss(0, .16), 0), (r.gauss(0, .45), r.gauss(0, .45), 1)), .62, 3, M['leaf2'])]
    for q in kinds[2].data.vertices: pass
    def tree(seed): # 가지를 갈라 가며 뻗고 끝에 잎을 단다
        r = random.Random(seed); v, f, tips = [], [], []
        def limb(p, d, l, w, n):
            q = p + d * l; s = d.orthogonal().normalized(); t = d.cross(s); k = len(v); m = 7
            for c, z in ((p, w), (q, w * .66)): v.extend([c + (s * math.cos(2 * pi * i / m) + t * math.sin(2 * pi * i / m)) * z for i in range(m)])
            f.extend([(k + i, k + (i + 1) % m, k + m + (i + 1) % m, k + m + i) for i in range(m)])
            if n == 0: tips.append(q); return
            if n < 3: tips.append(p + d * l * .7)
            for j in range(3 if n > 1 else 2): e = (d + Vector((r.gauss(0, .5), r.gauss(0, .5), r.gauss(.08, .25)))).normalized(); limb(q, e, l * (.66 + r.random() * .16), w * .62, n - 1)
        limb(Vector((0, 0, 0)), Vector((.03, 0, 1)), 2.1, .11, 4)
        d = bpy.data.meshes.new('trunk'); d.from_pydata(v, [], f); d.materials.append(M['bark']); d.shade_smooth(); T = bpy.data.objects.new('trunk%d' % seed, d)
        def s(r): p = r.choice(tips); o = Vector((r.gauss(0, .3), r.gauss(0, .3), r.gauss(0, .24))); return p + o, o + Vector((0, 0, .3))
        return T, leaves('crown%d' % seed, 2900, s, .27, seed, M['leaf'])
    T = [tree(11), tree(12)]; r = random.Random(5); put = []; lib = group('plants')
    mid = offset(L, -1.2, True); D = dense(L, .62, True)
    for e, n in ((-.5, 1), (-1.15, 1), (-1.8, 1)):
        for i, (x, y) in enumerate(offset(D, e, True)):
            if r.random() < .13: continue
            put.append((r.choices([0, 1, 2], [5, 4, 2 if e > -1.5 else 0])[0], x + r.gauss(0, .08), y + r.gauss(0, .08), .55, r.random() * 6.28, .8 + r.random() * .45))
    import town; trees = town.trees(r)
    for i, (x, y) in enumerate(trees): put.append((3 + i % 2, x, y, 0, r.random() * 6.28, .9 + r.random() * .3))
    for i, (k, x, y, z, a, s) in enumerate(put):
        for src in ([kinds[k]] if k < 3 else T[k - 3]): o = bpy.data.objects.new(src.name + '.i', src.data); o.matrix_world = Matrix.Translation((x, -y, z)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Scale(s, 4); lib.objects.link(o)
    return kinds, T, put
def world(el=1.6, rot=285, k=.34):
    w = bpy.data.worlds.new('dusk'); bpy.context.scene.world = w; w.use_nodes = True; n = w.node_tree.nodes; s = n.new('ShaderNodeTexSky')
    try: s.sky_type = 'MULTIPLE_SCATTERING'
    except Exception as e: print('sky', e)
    s.sun_elevation = math.radians(el); s.sun_rotation = math.radians(rot); s.sun_disc = False; w.node_tree.links.new(s.outputs[0], n['Background'].inputs[0]); n['Background'].inputs[1].default_value = k
def build(font, tex):
    global FONT; new(); FONT = bpy.data.fonts.load(font); materials(); grain(); P, L = shell(); roof(); columns(); floor(); upper(); roof(FH, 'roof2', 'lamps2'); top(); columns(FH, 'shell2', 'light2'); floor(FH, 'floor2'); ramps(); lounge(); outside(); import town; town.mats(tex); town.ground(); town.lines(); town.furniture(); town.neighbours(); pl = plants(L); world(); return pl
if __name__ == '__main__':
    sys.modules['build'] = sys.modules['__main__']; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); out, font, tex = [os.path.abspath(p) for p in sys.argv[-3:]]; os.makedirs(out, exist_ok=True); build(font, tex); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, 'hub.blend'), compress=True)
    print('objects', len(bpy.data.objects), 'tris', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'))
