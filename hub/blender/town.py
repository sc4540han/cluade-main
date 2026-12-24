"""주차장이 놓인 동네: 네 길로 둘러싸인 블록, 보도와 잔디, 횡단보도, 가로등, 의자, 이웃 건물."""
import bpy, math, random, os
from build import M, mat, box, fill, obj, sweep, cyl, offset, arc, rrect, dense, fixup, fix, group, BAYS, YC, YL, C
pi = math.pi
RX = [(-62, -48), (108, 122)]; RY = [(-62, -48), (50, 66)] # 세로길, 가로길 (차도)
XS, YS = [(-232, -65), (-45, 105), (125, 292)], [(-222, -65), (-45, 47), (69, 236)] # 블록 (보도 바깥선 안쪽)
FAC = {}
def mats(tex):
    mat('pave', (.36, .355, .34), .6); mat('pave2', (.235, .235, .235), .6); mat('lawn', (.075, .145, .034), .95); mat('hedge', (.03, .07, .015), .95); mat('roofT', (.12, .12, .125), .8); mat('para', (.33, .32, .30), .7); mat('unit', (.36, .37, .37), .5, .4); mat('bench', (.30, .16, .08), .5); mat('pole', (.05, .055, .065), .4, .8); mat('street', (1, .72, .42), .5, 0, 150)
    for k in 'ABCD':
        m = mat('f' + k, (0, 0, 0), .35); n, l = m.node_tree.nodes, m.node_tree.links; t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(tex, 'f%s.png' % k)); t.image.pack(); b = n['Principled BSDF']; l.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1; b.inputs['Specular IOR Level'].default_value = .3
        FAC[k] = m
def lines():
    v, f, z = [], [], .004
    def q(x0, y0, x1, y1): k = len(v); v.extend([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]); f.append((k, k + 1, k + 2, k + 3))
    def along(a, b, c, d, axis, cuts): # 끊긴 구간을 뺀 선
        p = a
        for u, w in cuts + [(b, b)]:
            while p < u - .1:
                e = min(u, p + d[0]); q(p, c - .06, e, c + .06) if axis == 'x' else q(c - .06, p, c + .06, e); p = e + d[1]
            p = max(p, w)
    cx, cy = [(a - 7, b + 7) for a, b in RX], [(a - 7, b + 7) for a, b in RY]
    along(-260, 320, 57.6, (900, 0), 'x', cx); along(-260, 320, 57.9, (900, 0), 'x', cx); along(-260, 320, 61.9, (3, 5), 'x', cx)
    for a, b in RX: m = (a + b) / 2; along(-250, 260, m - .15, (900, 0), 'y', cy); along(-250, 260, m + .15, (900, 0), 'y', cy); [along(-250, 260, m + s * 3.5, (3, 5), 'y', cy) for s in (-1, 1)]
    a, b = RY[0]; m = (a + b) / 2; along(-260, 320, m - .15, (900, 0), 'x', cx); along(-260, 320, m + .15, (900, 0), 'x', cx); [along(-260, 320, m + s * 3.5, (3, 5), 'x', cx) for s in (-1, 1)]
    for a, b in RX: # 횡단보도와 정지선
        for c, d in RY:
            for y in (c - 5.2, d + 1.4): [q(a + .6 + i * .95, y, a + 1.08 + i * .95, y + 3.8) for i in range(int((b - a) / .95))]
            for x in (a - 5.2, b + 1.4): [q(x, c + .5 + i * .95, x + 3.8, c + .98 + i * .95) for i in range(int((d - c) / .95))]
            q(a - 6.6, (c + d) / 2 + .4, a - 6.2, d - .3); q(b + 6.2, c + .3, b + 6.6, (c + d) / 2 - .4); q(a + .3, c - 6.6, (a + b) / 2 - .4, c - 6.2); q((a + b) / 2 + .4, d + 6.2, b - .3, d + 6.6)
    for b in BAYS:
        for sx in (-1, 1):
            for sy in (-1, 1): X, Y = b + sx * 3.1, YC + sy * 1.25; q(min(X, X - sx * .9), Y - .05, max(X, X - sx * .9), Y + .05); q(X - .05, min(Y, Y - sy * .6), X + .05, max(Y, Y - sy * .6))
    for x in (95, 78, -14, -34):
        k = len(v); v.extend([(x - 1.6, YL, z), (x - .3, YL - .45, z), (x - .3, YL - .1, z), (x + 1.4, YL - .1, z), (x + 1.4, YL + .1, z), (x - .3, YL + .1, z), (x - .3, YL + .45, z)]); f.append(tuple(range(k, k + 7)))
    fixup(obj('roadLines', v, f, M['line'], 'ground'))
def raised(name, P, z, m, curb=False): # 살짝 솟은 판
    P = P if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1])) > 0 else P[::-1]; fill(name, offset(P, -.14, True) if curb else P, z, M[m], 'ground')
    if curb: sweep('curbT', P, [(0, -.02), (0, z - .03), (-.03, z), (-.15, z)], M['curb'], 'ground', True, False)
def ground():
    fill('roadT', [(-260, -250), (320, -250), (320, 264), (-260, 264)], -.004, M['asphalt'], 'ground')
    for i, (x0, x1) in enumerate(XS):
        for j, (y0, y1) in enumerate(YS):
            if (i, j) != (1, 1): raised('blk', rrect(x0 - 3, y0 - 3, x1 + 3, y1 + 3, 5, 5), .13, 'pave', True)
    # 우리 블록: 앞쪽은 드나드는 길을 비운다
    S = 50; ring = [(-48, -43)] + arc(-43, -43, 5, pi, 1.5 * pi, 6)[1:] + arc(103, -43, 5, 1.5 * pi, 2 * pi, 6) + arc(103, S - 5, 5, 0, pi / 2, 6) + [(71.6, S)] + arc(71.6, S - 1.5, 1.5, pi / 2, pi, 5)[1:] + [(70.1, 46.2), (70.1, 45.5), (64.8, 45.5), (64.8, 48.2)] + [(63.2, 48.4), (63.2, -3.2), (-3.2, -3.2), (-3.2, 48.4), (-4.8, 48.2), (-4.8, 45.5), (-10.1, 45.5), (-10.1, 48.5)] + arc(-11.6, S - 1.5, 1.5, 0, pi / 2, 5)[1:] + arc(-43, S - 5, 5, pi / 2, pi, 6)
    raised('blk', ring, .13, 'pave', True)
    lawn = lambda x0, y0, x1, y1, r=2.5: raised('lawnT', rrect(x0, y0, x1, y1, r, 6), .165, 'lawn')
    for a in ((-42, -40, -17, -12), (-42, -8, -17, 14), (-42, 18, -17, 43), (-13, -40, 14, -9), (18, -40, 42, -9), (46, -40, 73, -9), (77, -40, 100, -12), (77, -8, 100, 14), (77, 18, 100, 43)): lawn(*a)
    for x0, x1 in ((-13, -10.6), (70.6, 73)): lawn(x0, -4, x1, 43, 1)
    for a in ((-14.9, -40, -15.1, 44), (75.1, -40, 74.9, 44)): pass
    for x0, y0, x1, y1 in ((-41.5, 43.4, -17.5, 44.4), (77.5, 43.4, 99.5, 44.4)): box('hedgeT', x0, y0, .1, x1, y1, .95, M['hedge'], 'ground', .18, 3) # 길가 산울타리
def furniture():
    for x in list(range(-40, -16, 12)) + list(range(80, 104, 12)): bench(x, 45.6, 0)
    for x in (16, 44): [bench(x, y, 1) for y in (-34, -18)]
    P = [(x, 48.9) for x in (-40, -20, 77, 97)] + [(x, 67.2) for x in range(-40, 106, 20)] + [(-46.8, y) for y in (-30, -6, 18, 40)] + [(106.8, y) for y in (-30, -6, 18, 40)] + [(x, -46.8) for x in range(-30, 100, 26)]
    for x, y in P: # 가로등: 기둥과 길 쪽으로 뻗은 팔
        dx, dy = (0, 1) if 40 < y < 60 else (0, -1) if y > 60 or y < -40 else (-1, 0) if x < 0 else (1, 0); cyl('lampP', x, y, [(.11, .13), (.11, .5), (.07, .6), (.05, 6.2), (0, 6.22)], M['pole'], 'town', 10); a, b = x + dx * 1.7, y + dy * 1.7
        box('arm', min(x, a) - .04, min(y, b) - .04, 6.1, max(x, a) + .04, max(y, b) + .04, 6.18, M['pole'], 'town'); box('headT', a - .22, b - .22, 6.02, a + .22, b + .22, 6.1, M['pole'], 'town'); box('glowT', a - .17, b - .17, 5.99, a + .17, b + .17, 6.02, M['street'], 'lightT')
    for x, y in [(-15.2, y) for y in range(-34, 44, 9)] + [(75.2, y) for y in range(-34, 44, 9)] + [(x, -6.2) for x in range(-8, 72, 9)]: cyl('bol', x, y, [(.07, .13), (.07, .8), (0, .81)], M['pole'], 'town', 10); cyl('glowT', x, y, [(.075, .62), (.082, .64), (.082, .74), (.075, .76)], M['street'], 'lightT', 10)
def bench(x, y, turn):
    f = (lambda a, b, c, d: (x + a, y + b, x + c, y + d)) if not turn else (lambda a, b, c, d: (x + b, y + a, x + d, y + c))
    for i in range(3): a = f(-.9, -.22 + i * .16, .9, -.09 + i * .16); box('ben', a[0], a[1], .55, a[2], a[3], .6, M['bench'], 'town')
    for s in (-.7, .64): a = f(s, -.2, s + .06, .22); box('benL', a[0], a[1], .13, a[2], a[3], .55, M['pole'], 'town')
def tower(r, x, y, w, l, floors, k, shop, g='town'): # 창 무늬 한 장이 24×24 m
    z = .13; V, F, U, I = [], [], [], []; h0 = 4.5 if shop else 0; H = floors * 3
    for (p, q) in (((x, y), (x + w, y)), ((x + w, y), (x + w, y + l)), ((x + w, y + l), (x, y + l)), ((x, y + l), (x, y))): # 북, 동, 남, 서
        L = math.dist(p, q); u0, v0 = r.randrange(8) / 8, r.randrange(8) / 8
        for a, b, kk in ([(z, z + h0, 'D')] if shop else []) + [(z + h0, z + h0 + H, k)]:
            n = len(V); V += [(*p, a), (*q, a), (*q, b), (*p, b)]; u, t0, t1 = (r.randrange(4) / 4, 0, 1) if kk == 'D' else (u0, v0, v0 + H / 24); U += [(u + L / 24, t0), (u, t0), (u, t1), (u + L / 24, t1)]; F.append((n, n + 1, n + 2, n + 3)); I.append(kk)
    top = z + h0 + H; d = bpy.data.meshes.new('bld'); d.from_pydata([(a, -b, c) for a, b, c in V], [], F); K = sorted(set(I)); [d.materials.append(FAC[q]) for q in K]; uv = d.uv_layers.new(name='UVMap')
    for p, q in zip(d.polygons, I): p.material_index = K.index(q); [setattr(uv.data[i], 'uv', U[d.loops[i].vertex_index]) for i in p.loop_indices]
    o = bpy.data.objects.new('bld', d); group(g).objects.link(o); fix(o)
    P = [(x, y), (x + w, y), (x + w, y + l), (x, y + l)]; sweep('par', [(a, b) for a, b in P], [(0, top - .25), (.12, top - .2), (.12, top + .85), (-.2, top + .85), (-.2, top)], M['para'], g, True, False, False); fill('rf', P, top + .02, M['roofT'], g)
    if g == 'town':
        a, b = x + w * (.25 + r.random() * .3), y + l * (.25 + r.random() * .3); box('core', a, b, top, a + 4.5, b + 4.5, top + 2.8, M['para'], g); [box('unit', (c := x + 1.5 + r.random() * (w - 4)), (e := y + 1.5 + r.random() * (l - 4)), top, c + 1.6, e + 1.1, top + 1.3, M['unit'], g) for _ in range(4)]
def neighbours():
    fill('earthT', [(-1500, -1500), (1560, -1500), (1560, 1560), (-1500, 1560)], -.3, M['roofT'], 'city')
    r = random.Random(21)
    for i, (x0, x1) in enumerate(XS):
        for j, (y0, y1) in enumerate(YS):
            if (i, j) == (1, 1): continue
            # 블록 가장자리를 따라 건물을 세운다. 우리 쪽 면은 상점가
            for side in range(1 if (i, j) == (1, 2) else 2):
                y = (y0 + 1 if not side else y1 - 1); x = x0 + 1
                while x < x1 - 14:
                    w = min(r.choice([15, 18, 21, 24, 27]), (x1 - 1 - x) // 3 * 3); l = r.choice([15, 18]); near = (j == 2 and side == 0) or (j == 0 and side == 1); fl = r.choice([1, 1, 2, 2, 3]) if (i, j) == (1, 2) else r.choice([3, 4, 5, 5, 6, 7]) if near or r.random() < .6 else r.choice([9, 12, 15, 18]); tower(r, x, y if not side else y - l, w, l, fl, r.choice('ABCAC'), True); x += w + r.choice([1.5, 2, 3.5, 7])
            for side in range(0 if (i, j) == (1, 2) else 2):
                x = x0 + 1 if not side else x1 - 1; y = y0 + 24
                while y < y1 - 38: l = r.choice([18, 21, 24]); w = 15; near = (i == 0 and side == 1) or (i == 2 and side == 0); tower(r, x if not side else x - w, y, w, l, r.choice([4, 5, 6, 8]) if near else r.choice([6, 10, 14]), r.choice('ABCB'), True); y += l + r.choice([2, 4, 8])
            if (i, j) != (1, 2) and r.random() < .8: tower(r, (x0 + x1) / 2 - 12, (y0 + y1) / 2 - 12, 24, 24, r.choice([14, 18, 22, 26]), r.choice('AB'), False)
    for n in range(230): # 멀리 있는 건물은 하늘 그림에만 담는다
        a = r.random() * 2 * pi; d = 300 + r.random() * 560; x, y = 30 + math.cos(a) * d, 5 + math.sin(a) * d; w, l = r.choice([18, 24, 30, 36]), r.choice([18, 24, 30])
        if -262 < x + w and x < 322 and -252 < y + l and y < 266 or 44 < y < 72 or 44 < y + l < 72: continue
        tower(r, x, y, w, l, int(r.choice([6, 8, 12, 15, 20, 26, 34]) * min(1.25, d / 420)) + 2, r.choice('ABCB'), False, 'city')
def trees(r):
    T = [(x, 48.6) for x in (-32, -26, -14.5, 74.5, 86, 91)] + [(x, 68.4) for x in range(-34, 106, 10)] + [(-46.6, y) for y in (-38, -18, 6, 28)] + [(106.6, y) for y in (-38, -18, 6, 28)] + [(x, -46.6) for x in range(-42, 104, 13)]
    for x0, y0, x1, y1, n in ((-41, -39, -18, -13, 4), (-41, -7, -18, 13, 3), (-41, 19, -18, 42, 4), (-12, -39, 13, -12, 4), (19, -39, 41, -12, 4), (47, -39, 72, -12, 4), (78, -39, 99, -13, 4), (78, -7, 99, 13, 3), (78, 19, 99, 42, 4)): T += [(x0 + r.random() * (x1 - x0), y0 + r.random() * (y1 - y0)) for _ in range(n)]
    return T
