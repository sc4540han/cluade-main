"""이웃 건물 외벽을 실제 두께로 만들어 정면에서 렌더한다: python facade.py <출력 폴더> <글꼴>  → fA fB fC(24×24 m, 8층×8칸), fD(24×4.5 m 상점)"""
import bpy, sys, os, random, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import build
from build import mat, M
out, font = sys.argv[1:3]
def b(x0, x1, z0, z1, y0, y1, m, bev=0): # 정면이 y=0, 바깥이 +y(남쪽)
    return build.box('b', x0, y0, z0, x1, y1, z1, M[m], 'f', bev)
def setup():
    build.new(); build.FONT = bpy.data.fonts.load(font); mat('wallA', (.52, .49, .45), .8); mat('wallA2', (.30, .29, .28), .8); mat('wallC', (.20, .085, .055), .85); mat('stone', (.45, .42, .37), .7); mat('band', (.10, .115, .13), .35, .3); mat('frame', (.05, .055, .06), .4, .5); mat('rail', (.16, .17, .18), .35, .7); mat('ac', (.5, .51, .5), .6); mat('gl', (.018, .024, .034), .12, 0); mat('door', (.12, .07, .04), .5); mat('dark', (.02, .021, .024), .7)
    for i, (c, e) in enumerate((((1, .62, .30), 1.1), ((1, .72, .42), .75), ((1, .84, .62), .6), ((.75, .87, 1), .55), ((1, .55, .25), .35))): mat('lit%d' % i, c, .8, 0, e * .62)
    for i, c in enumerate(((.55, .10, .07), (.07, .22, .16), (.08, .14, .32), (.62, .40, .10), (.12, .12, .13), (.50, .48, .43))): mat('sign%d' % i, c, .45)
    mat('text', (1, .93, .82), .5, 0, 1.4); mat('curt', (.55, .5, .43), .9, 0, 0); mat('shelf', (.25, .14, .07), .7)
def room(r, x0, x1, z0, z1, p): # 창 뒤의 방: 불이 켜졌으면 밝은 벽과 커튼
    if r.random() < p:
        k = 'lit%d' % r.choice([0, 0, 1, 1, 1, 2, 2, 3, 4]); b(x0, x1, z0, z1, -.9, -.85, k)
        if r.random() < .6: w = (x1 - x0) * (.12 + r.random() * .25); b(x0, x0 + w, z0, z1, -.3, -.27, 'curt'); b(x1 - w * r.random(), x1, z0, z1, -.3, -.27, 'curt')
        if r.random() < .35: b(x0, x1, z1 - (z1 - z0) * (.2 + r.random() * .5), z1, -.26, -.24, 'curt')
    else: b(x0, x1, z0, z1, -.32, -.3, 'dark'); b(x0, x1, z0, z1, -.2, -.19, 'gl')
def window(r, x, z, w, h, p, wall):
    b(x - .04, x + w + .04, z - .09, z, -.12, .1, 'stone' if wall != 'wallA2' else 'frame'); room(r, x, x + w, z, z + h, p)
    for a, c, d, e in ((x, x + .05, z, z + h), (x + w - .05, x + w, z, z + h), (x, x + w, z, z + .05), (x, x + w, z + h - .05, z + h), (x + w * .5 - .025, x + w * .5 + .025, z, z + h)): b(a, c, d, e, -.17, -.1, 'frame')
def wall(holes, m): # 창 자리만 비운 벽
    xs = sorted({0, 24, *[q for h in holes for q in h[:2]]}); zs = sorted({0, 24, *[q for h in holes for q in h[2:]]})
    for i in range(len(zs) - 1):
        run = None
        for j in range(len(xs)):
            c = (xs[j] + xs[j + 1]) / 2 if j < len(xs) - 1 else None; full = c is not None and not any(h[0] < c < h[1] and h[2] < (zs[i] + zs[i + 1]) / 2 < h[3] for h in holes)
            if full and run is None: run = xs[j]
            if not full and run is not None: b(run, xs[j], zs[i], zs[i + 1], -.35, 0, m); run = None
def A(r):
    H = []
    for f in range(8):
        for c in range(8): bal = c % 4 in (1, 2); w, h, z = (2.2, 2.2, .25) if bal else (1.5, 1.45, .95); H.append((c * 3 + 1.5 - w / 2, c * 3 + 1.5 + w / 2, f * 3 + z, f * 3 + z + h)); window(r, c * 3 + 1.5 - w / 2, f * 3 + z, w, h, .42, 'wallA')
        for c in (3, 15): b(c - .02, c + 6.02, f * 3, f * 3 + .16, 0, 1.1, 'stone'); b(c, c + 6, f * 3 + 1.1, f * 3 + 1.15, 1.03, 1.08, 'rail'); [b(c + i * .15, c + i * .15 + .025, f * 3 + .16, f * 3 + 1.1, 1.04, 1.07, 'rail') for i in range(41)]; b(c + 2.9, c + 3.1, f * 3, f * 3 + 3, 0, 1.0, 'wallA2')
        for c in (0, 4, 7): 
            if r.random() < .5: b(c * 3 + .3, c * 3 + 1.0, f * 3 + .25, f * 3 + .8, 0, .3, 'ac', .02)
    wall(H, 'wallA')
def B(r):
    for f in range(8):
        b(0, 24, f * 3, f * 3 + .75, -.1, .03, 'band'); lit = r.random() < .75
        for c in range(16): room(r, c * 1.5 + .04, c * 1.5 + 1.46, f * 3 + .75, f * 3 + 3, (.62 if lit else .12)); 
    for c in range(17): b(c * 1.5 - .035, c * 1.5 + .035, 0, 24, -.1, .12, 'frame')
    for f in range(8): b(0, 24, f * 3 + .72, f * 3 + .78, -.1, .06, 'rail')
def Cc(r):
    H = []
    for f in range(8):
        for c in range(8): x, z = c * 3 + .85, f * 3 + .85; H.append((x, x + 1.3, z, z + 1.65)); window(r, x, z, 1.3, 1.65, .40, 'wallC'); b(x - .12, x + 1.42, z + 1.65, z + 1.87, 0, .05, 'stone'); (b(c * 3 + 2.35, c * 3 + 2.9, f * 3 + .3, f * 3 + .75, 0, .3, 'ac', .02) if r.random() < .3 else None)
        b(0, 24, f * 3 - .06, f * 3 + .1, 0, .06, 'stone')
    wall(H, 'wallC')
def Dd(r):
    N = ['카페', '약국', '서점', '꽃집']
    for c in range(4):
        x = c * 6; b(x, x + .3, 0, 4.5, -.4, .08, 'stone'); b(x + 5.7, x + 6, 0, 4.5, -.4, .08, 'stone'); b(x + .3, x + 5.7, 3.25, 4.5, -.4, .02, 'wallA2'); s = r.randrange(6); b(x + .5, x + 5.5, 3.45, 4.2, .02, .12, 'sign%d' % s, .03); build.text('t', N[c], x + 3, .14, 3.82, .5, M['text'], 'f')
        b(x + .3, x + 5.7, 0, 3.25, -3.0, -2.9, 'lit%d' % r.choice([1, 2, 2])); b(x + .3, x + 5.7, 0, .35, -.3, -.1, 'frame'); [b(q, q + .06, .3, 3.25, -.25, -.12, 'frame') for q in (x + .3, x + 1.9, x + 3.3, x + 4.6, x + 5.64)]; b(x + .3, x + 5.7, 2.55, 2.62, -.25, -.12, 'frame')
        for i in range(9): q = x + .5 + r.random() * 4.6; b(q, q + .3 + r.random() * .5, 0, .6 + r.random() * 1.5, -2.6, -1.4 - r.random(), r.choice(['shelf', 'dark', 'sign%d' % r.randrange(6), 'curt']))
        if c % 2: 
            for i in range(10): build.obj('aw', [(x + .4 + i * .52, .12, 3.4), (x + .92 + i * .52, .12, 3.4), (x + .92 + i * .52, 1.0, 2.95), (x + .4 + i * .52, 1.0, 2.95)], [(0, 1, 2, 3)], M['sign%d' % s if i % 2 else 'sign5'], 'f')
    b(0, 24, 4.38, 4.5, 0, .16, 'stone')
for name, fn, h in [q for q in (('fA', A, 24), ('fB', B, 24), ('fC', Cc, 24), ('fD', Dd, 4.5)) if len(sys.argv) < 4 or q[0] in sys.argv[3]]:
    setup(); r = random.Random(ord(name[1])); fn(r); s = bpy.context.scene; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.115, .145, .205, 1); su = bpy.data.lights.new('s', 'SUN'); su.energy = .22; su.color = (1, .62, .38); su.angle = .3; so = bpy.data.objects.new('s', su); s.collection.objects.link(so); so.rotation_euler = (math.radians(68), 0, math.radians(-35));  c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = 24; o = bpy.data.objects.new('c', c); s.collection.objects.link(o); o.location = (12, -40, h / 2); o.rotation_euler = (math.pi / 2, 0, 0); s.camera = o
    s.render.engine = 'CYCLES'; s.cycles.samples = 24; s.cycles.use_denoising = True; s.cycles.max_bounces = 4; s.render.resolution_x = 1024; s.render.resolution_y = int(1024 * h / 24); s.view_settings.view_transform = 'Standard'; s.render.filepath = os.path.join(out, name + '.png'); bpy.ops.render.render(write_still=True); print('rendered', name)
