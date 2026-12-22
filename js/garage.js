/* 지하주차장 맵. 구역(통로)마다 색이 하나씩 있고, 벽·기둥·바닥·안내판이 같은 색을 쓴다.
   참고: World Square 주차장의 벽 그래픽, E11의 구역 색과 조명 패널, Johan Cruijff ArenA의 밝은 보행로 */
(() => {
  const T = THREE, ZONE = ['#d9a321', '#3f62b8', '#a64a66', '#7a6a9c', '#b8693a', '#4f7f93'], FONT = '"Pretendard Variable","Noto Sans KR",sans-serif', CELL = 128;
  self.ZONE = ZONE;
  self.buildGarage = (V, L, { boxG, planeXZ, merge, worldUV, canvasTex, LOOK, WALL, OVER, LOW, BACK, K, place }) => {
    const IN = place === 'under', SQ = L.angle === 90, spot = Core.spot;
    const { m, site: S, under: U, lid: D } = V, { W, H, lane, rows, aisles } = L, H9 = H + 9, n = L.n, add = (g, mat, p = S, cast = false) => V.mesh(g, mat, cast, p);
    const zc = k => new T.Color(ZONE[k % ZONE.length]), letter = i => String.fromCharCode(65 + i);
    const tint = (g, c) => { const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i); g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; };
    const own = (g, mat, p = S, layer) => { const o = new T.Mesh(g, mat); o.userData.own = true; o.receiveShadow = true; if (layer != null) o.layers.set(layer); p.add(o); return o; };
    const ex = n ? Math.max(...[-1, 1].flatMap(a => [-1, 1].map(b => Math.abs(spot(L.stalls[0], a * L.stalls[0].su / 2, b * L.stalls[0].sv / 2)[0] - L.stalls[0].x)))) : 0, x0 = n ? L.stalls[0].x - ex : lane, x1 = n ? L.stalls[n - 1].x + ex : W - lane;
    const inS = (g, q, u, v, y = 0) => { const [x, z] = spot(q, u, v); return g.rotateY(Math.PI / 2 - q.out).translate(x, y, z); }; // 칸 안의 좌표로 놓기
    const uv1 = (g, f) => { const p = g.attributes.position, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) u.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 2); g.setAttribute('uv1', new T.BufferAttribute(u, 2)); return g; }, site1 = g => uv1(g, (x, y, z) => [x / W, z / H9]);

    if (!IN) for (const q of [m.floor, m.bay, m.zoneF, m.wall, m.dado, m.column, m.zoneW]) { q.lightMap = null; q.needsUpdate = true; }
    // ── 조명: 통로를 따라 끊기지 않는 LED 두 줄, 양 끝 차로에 한 줄 ──
    const strips = []; for (const y of aisles) for (const e of [-1, 1]) strips.push([lane * .5 + .6, y + e * L.aisle * .27, W - lane * .5 - .6, y + e * L.aisle * .27]); for (const x of [lane * .42, W - lane * .42]) strips.push([x, .9, x, H9 - .4]);
    const k = 1024 / Math.max(W, H9), lw = Math.round(W * k), lh = Math.round(H9 * k);
    for (const t of V.maps || []) t.dispose();
    const lamps = L.pillars.filter(p => p.row < 0), lm = IN || K.pool ? canvasTex(lw, lh, g => {
      if (!IN) { g.fillStyle = '#17181d'; g.fillRect(0, 0, lw, lh); g.globalCompositeOperation = 'lighter'; const at = [...lamps.map(p => [p.x, p.y]), [lane * .5, H - 2], [W - lane * .5, H - 2], [lane * .4, 3], [W - lane * .4, 3], [W / 2, 1]]; for (const [x, y] of at) { const q = g.createRadialGradient(x * k, y * k, 0, x * k, y * k, 10 * k); q.addColorStop(0, 'rgba(255,196,128,.62)'); q.addColorStop(.35, 'rgba(255,180,110,.3)'); q.addColorStop(1, 'rgba(255,170,100,0)'); g.fillStyle = q; g.fillRect(0, 0, lw, lh); } return; }
      g.fillStyle = '#3a3a39'; g.fillRect(0, 0, lw, lh); g.lineCap = 'round'; g.globalCompositeOperation = 'lighter';
      for (const [w, a] of [[7, .1], [4.6, .13], [2.6, .15], [1.2, .12]]) { g.strokeStyle = `rgba(255,250,240,${a})`; g.lineWidth = w * k; g.filter = `blur(${w * k * .22}px)`; for (const s of strips) { g.beginPath(); g.moveTo(s[0] * k, s[1] * k); g.lineTo(s[2] * k, s[3] * k); g.stroke(); } }
      g.filter = 'none'; aisles.forEach((y, i) => { for (const x of [0, W]) { const q = g.createRadialGradient(x * k, y * k, 0, x * k, y * k, 5.5 * k), c = zc(i), f = a => `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},${a})`; q.addColorStop(0, f(.75)); q.addColorStop(1, f(0)); g.fillStyle = q; g.fillRect((x ? W - 6 : 0) * k, (y - 6) * k, 6 * k, 12 * k); } }); // 벽 색이 바닥에 번진다
      g.globalCompositeOperation = 'multiply'; g.filter = `blur(${.3 * k}px)`; g.strokeStyle = 'rgba(0,0,0,.62)'; g.lineWidth = .7 * k; g.strokeRect(0, 0, lw, H * k); g.fillStyle = 'rgba(0,0,0,.6)'; for (const p of L.pillars) g.fillRect((p.x - p.hl - .22) * k, (p.y - p.hw - .22) * k, (p.hl * 2 + .44) * k, (p.hw * 2 + .44) * k); g.filter = 'none';
    }) : null;
    const wash = canvasTex(4, 256, g => { const q = g.createLinearGradient(0, 0, 0, 256); for (const [t, c] of [[0, '#8f8f8b'], [.1, '#fffdf6'], [.34, '#d4d2cc'], [.7, '#8b8a86'], [1, '#55544f']]) q.addColorStop(t, c); g.fillStyle = q; g.fillRect(0, 0, 4, 256); });
    wash.channel = 1; if (lm) { lm.flipY = false; lm.channel = 1; for (const q of [m.floor, m.bay, m.zoneF]) { q.lightMap = lm; q.needsUpdate = true; } } if (IN) for (const q of [m.wall, m.dado, m.column, m.zoneW]) { q.lightMap = wash; q.needsUpdate = true; } const wall1 = g => uv1(g, (x, y) => [.5, y / WALL]); V.maps = [lm, wash].filter(Boolean);

    // ── 바닥 ──
    add(site1(worldUV(merge([planeXZ(W, H, W / 2, 0, H / 2), planeXZ(lane, 9, lane / 2, 0, H + 4.5), planeXZ(lane, 9, W - lane / 2, 0, H + 4.5)]), .22)), m.floor, U);
    const P = [], line = (a, b, c, d, w = .1) => P.push(new T.PlaneGeometry(Math.hypot(c - a, d - b), w).rotateX(-Math.PI / 2).rotateY(-Math.atan2(d - b, c - a)).translate((a + c) / 2, .014, (b + d) / 2)), Z = [], block = [], reflect = [];
    if (n) {
      add(site1(worldUV(merge(rows.map(r => planeXZ(x1 - x0, r.depth, W / 2, .006, r.y + r.depth / 2))), .22)), m.bay, U);
      if (IN && SQ) rows.forEach(r => { const f = r.side > 0 ? r.y + r.depth : r.y; Z.push(tint(planeXZ(x1 - x0 + .1, .85, W / 2, .009, f + r.side * .475), zc(r.aisle))); }); // 칸 번호가 놓이는 색 띠
      for (const q of L.stalls) {
        const a = q.su / 2, b = q.sv / 2, l = (u0, v0, u1, v1) => line(...spot(q, u0, v0), ...spot(q, u1, v1)), last = q.col === n - 1, e = q.side > 0 ? 1 : -1; l(a * e, -b, a * e, b); if (last || !SQ && !L.par) l(-a * e, -b, -a * e, b); if (!SQ) l(-a, L.par ? b : -b, a, L.par ? b : -b);
        if (L.par) continue; const z = -b + .52; block.push(inS(boxG(1.55, .1, .15, 0, .05, 0), q, 0, z)); for (const f of [-.62, 0, .62]) reflect.push(inS(boxG(.16, .055, .154, f, .055, 0), q, 0, z));
      }
      if (SQ) for (const r of rows) line(x0, r.side > 0 ? r.y + r.depth : r.y, x1, r.side > 0 ? r.y + r.depth : r.y, .1);
      const N = L.stalls.length, C = 10, R = Math.ceil(N / C), at = canvasTex(C * 100, R * 50, g => { g.fillStyle = '#fff'; g.font = `700 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; L.stalls.forEach((s, i) => g.fillText(letter(s.row) + (s.col + 1), (i % C + .5) * 100, (Math.floor(i / C) + .5) * 50 + 2)); });
      const q = L.stalls.map((s, i) => { const g = planeXZ(1.4, .7, 0, 0, 0), u = g.attributes.uv; for (let j = 0; j < 4; j++) u.setXY(j, (i % C + u.getX(j)) / C, 1 - (Math.floor(i / C) + 1 - u.getY(j)) / R); return inS(g, s, 0, SQ || L.par ? s.sv / 2 + .48 : s.sv / 2 - .4, .018); });
      own(merge(q), new T.MeshStandardMaterial({ map: at, transparent: true, roughness: .5, depthWrite: false, envMapIntensity: LOOK.env }), U).renderOrder = 2;
    }
    // 보행로: 줄 끝을 따라 이어지고, 통로 입구에서는 횡단보도가 된다
    const walk = []; for (const [a, s] of [[lane - .78, -1], [W - lane + .78, 1]]) { for (const r of rows) walk.push(tint(planeXZ(1.15, r.depth, a, .008, r.y + r.depth / 2), new T.Color(IN ? '#c9cbc3' : place === 'roof' ? '#8fa596' : '#8d9092'))); for (const y of aisles) for (let z = y - L.aisle / 2 + .32; z < y + L.aisle / 2 - .1; z += .62) P.push(planeXZ(1.15, .34, a, .014, z)); }
    if (Z.length || walk.length) add(site1(worldUV(merge([...Z, ...walk]), .22)), m.zoneF, U);
    const man = canvasTex(128, 256, g => { g.fillStyle = g.strokeStyle = '#30363a'; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.arc(66, 40, 17, 0, 7); g.fill(); g.lineWidth = 21; const l = (...p) => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }; l([64, 80], [60, 136]); g.lineWidth = 14; l([60, 140], [82, 176], [88, 222]); l([58, 140], [50, 180], [30, 218]); g.lineWidth = 11; l([66, 78], [90, 104], [104, 126]); l([60, 78], [38, 104], [34, 134]); });
    if (rows.length) own(merge(rows.flatMap(r => [lane - .78, W - lane + .78].map(x => planeXZ(.62, 1.24, x, .016, r.y + r.depth / 2)))), new T.MeshStandardMaterial({ map: man, transparent: true, roughness: .6, depthWrite: false, envMapIntensity: LOOK.env }), U).renderOrder = 2;
    const sh = new T.Shape(); [[1.5, 0], [.5, .42], [.5, .1], [-1.5, .1], [-1.5, -.1], [.5, -.1], [.5, -.42]].forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y)); const arrow = (x, z, a) => P.push(new T.ShapeGeometry(sh).rotateX(-Math.PI / 2).rotateY(-a).translate(x, .014, z));
    for (const y of aisles) for (let x = lane + 7; x < W - lane - 2; x += 11) arrow(x, y, 0); arrow(lane * .42, H - 1, -Math.PI / 2); arrow(W - lane * .42, H - 1, Math.PI / 2);
    add(worldUV(merge(P), .4), m.line, U); if (block.length) { add(merge(block), m.rubber, S, true); add(merge(reflect), m.amber); } 
    V.text('입구', lane / 2, .02, H + 6.4, 1.6, { lit: true, weight: 700 }); V.text('출구', W - lane / 2, .02, H + 6.4, 1.6, { lit: true, weight: 700 });
    // 신축 줄눈과 타이어 자국: 새것 같은 바닥에 사용감을 준다
    const wear = canvasTex(lw, lh, g => {
      let sd = 7; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647; g.lineCap = 'round'; g.strokeStyle = 'rgba(10,12,13,.5)'; g.lineWidth = Math.max(1, .022 * k); for (let x = lane; x < W; x += 7.4) { g.beginPath(); g.moveTo(x * k, 0); g.lineTo(x * k, H * k); g.stroke(); } for (const y of rows.map(q => q.y)) { g.beginPath(); g.moveTo(0, y * k); g.lineTo(lw, y * k); g.stroke(); }
      g.filter = `blur(${.035 * k}px)`; const mark = (f, a) => { g.strokeStyle = `rgba(8,9,10,${a})`; g.lineWidth = .17 * k; for (const e of [-.72, .72]) { g.beginPath(); f(e); g.stroke(); } };
      for (const y of aisles) { for (let i = 0; i < 5; i++) { const d = (r() - .5) * .7; mark(e => { g.moveTo((lane * .5 + e + d) * k, (y + 9) * k); g.lineTo((lane * .5 + e + d) * k, (y + 3.6) * k); g.quadraticCurveTo((lane * .5 + e + d) * k, (y + e + d) * k, (lane + 3.4) * k, (y + e + d) * k); g.lineTo((lane + 12) * k, (y + e + d * .5) * k); }, .035 + r() * .05); mark(e => { g.moveTo((W - lane - 9) * k, (y + e + d * .5) * k); g.lineTo((W - lane - 1) * k, (y + e + d) * k); g.quadraticCurveTo((W - lane * .5 - e + d) * k, (y + e + d) * k, (W - lane * .5 - e + d) * k, (y + 5) * k); g.lineTo((W - lane * .5 - e + d) * k, (y + 10) * k); }, .035 + r() * .05); } }
      if (SQ) for (const s of L.stalls) if (r() < .55) { const d = (r() - .5) * .25; mark(e => { g.moveTo((s.x + e + d) * k, (s.y - s.side * 1.6) * k); g.quadraticCurveTo((s.x + e + d) * k, (s.y + s.side * 3) * k, (s.x + e + d + (r() < .5 ? -1 : 1) * 2.2) * k, (s.y + s.side * 4.4) * k); }, .04 + r() * .05); }
    });
    own(planeXZ(W, H9, W / 2, .019, H9 / 2), new T.MeshStandardMaterial({ map: wear, transparent: true, roughness: .8, depthWrite: false, envMapIntensity: .2 }), U).renderOrder = 1;
    V.signs = []; V.led = null;
    const flow = () => {
    // 통로 양 끝을 따라 흐르는 유도 입자
    const fp = [], ft = [], fc = [], ca = new T.Color('#ff9a5a'), cb = new T.Color(BACK); let sd = 1; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647;
    for (const y of aisles) for (const [a, sx, c] of [[lane / 2, 1, ca], [W - lane / 2, -1, cb]]) for (let i = 0; i < 420; i++) { const t = i / 420, l = t * 15; let x, z; if (l < 5) { x = a; z = y + 9.5 - l; } else if (l < 12) { const q = (l - 5) / 7 * Math.PI / 2; x = a + sx * 4.5 * (1 - Math.cos(q)); z = y + 4.5 * (1 - Math.sin(q)); } else { x = a + sx * (l - 7.5); z = y; } if (z < H + 6) { fp.push(x + (rnd() - .5) * .06, .05, z + (rnd() - .5) * .06); ft.push(sx > 0 ? t : 1 - t); fc.push(c.r, c.g, c.b); } }
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute(fp, 3)); fg.setAttribute('t', new T.Float32BufferAttribute(ft, 1)); fg.setAttribute('color', new T.Float32BufferAttribute(fc, 3)); const fo = new T.Points(fg, V.flowM); fo.frustumCulled = false; fo.layers.set(OVER); fo.renderOrder = 3; V.marks.add(fo);
    };

    if (!IN) { buildOutdoor(V, L, { boxG, planeXZ, merge, worldUV, canvasTex, LOOK, OVER, LOW, K, place, add, own, tint, uv1, letter, ZONE, FONT }); flow(); return; }

    // ── 벽: 안쪽 면만 그려 바깥에서는 단면 모형처럼 속이 보인다 ──
    const face = (w, y0, y1, x, z, ry) => new T.PlaneGeometry(w, y1 - y0).rotateY(ry).translate(x, (y0 + y1) / 2, z), WE = Math.PI / 2;
    const lob = rows.length > 2 ? { z: rows[2].y, w: 4.6, h: 2.45 } : null, za = lob ? lob.z - lob.w / 2 : 0, zb = lob ? lob.z + lob.w / 2 : 0;
    const run = (y0, y1, e = 0) => { const g = [face(W, y0, y1, W / 2, e, 0), face(H9, y0, y1, W - e, H9 / 2, -WE), face(W - 2 * lane, y0, y1, W / 2, H - e, Math.PI), face(9, y0, y1, lane - e, H + 4.5, -WE), face(9, y0, y1, W - lane + e, H + 4.5, WE)]; if (!lob) g.push(face(H9, y0, y1, e, H9 / 2, WE)); else { g.push(face(za, y0, y1, e, za / 2, WE), face(H9 - zb, y0, y1, e, (H9 + zb) / 2, WE)); if (y1 > lob.h) g.push(face(lob.w, lob.h, y1, e, lob.z, WE)); } return wall1(worldUV(merge(g), .3)); };
    add(run(0, WALL), m.wall); add(run(0, .95, .012), m.dado);
    // 통로 끝 벽의 초대형 그래픽: 운전자가 정면으로 보는 자리
    const LED = []; aisles.forEach((y, i) => {
      const a = rows.findIndex(r => r.aisle === i && r.side > 0), b = rows.findIndex(r => r.aisle === i && r.side < 0), w = Math.min(L.aisle + 4, (y - .3) * 2, (H - y - .1) * 2), PX = 170, pw = Math.round(w * PX), ph = Math.round(WALL * PX), c = ZONE[i % ZONE.length];
      for (const east of [true, false]) {
        const t = canvasTex(pw, ph, g => {
          g.fillStyle = c; g.fillRect(0, 0, pw, ph); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; const big = ph * 1.02, two = b >= 0; g.font = `800 ${big}px ${FONT}`; g.globalAlpha = .96;
          const l = letter(east || !two ? a : b), q = two ? letter(east ? b : a) : null; g.textAlign = 'left'; g.fillText(l, pw * .03, ph * .9); if (q) { g.textAlign = 'right'; g.fillText(q, pw * .97, ph * .9); }
          const cx = two ? pw / 2 : pw * .72; g.textAlign = 'center'; g.font = `700 ${ph * .15}px ${FONT}`; g.fillText(east ? '출구' : `${i + 1}구역`, cx, ph * .42);
          g.lineWidth = ph * .045; g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; if (east) { const s = ph * .2, v = ph * .6; g.beginPath(); g.moveTo(cx - s, v); g.lineTo(cx + s, v); g.moveTo(cx + s * .45, v - s * .5); g.lineTo(cx + s, v); g.lineTo(cx + s * .45, v + s * .5); g.stroke(); } else { g.font = `600 ${ph * .085}px ${FONT}`; g.fillText(two ? `${letter(a)}열 · ${letter(b)}열` : `${letter(a)}열`, cx, ph * .57); }
        });
        const g = wall1(face(w, 0, WALL, east ? W - .02 : .02, y, east ? -WE : WE)); own(g, new T.MeshStandardMaterial({ map: t, normalMap: m.wall.normalMap, normalScale: new T.Vector2(.25, .25), roughness: .55, lightMap: wash, lightMapIntensity: 2.4, envMapIntensity: LOOK.env * 1.3 }));
        const X = east ? W - .05 : .05; for (const e of [-1, 1]) LED.push(boxG(.03, WALL - .1, .03, X, WALL / 2, y + e * w / 2));
      }
    }); if (LED.length) add(merge(LED), m.tube);
    // 두꺼운 벽 단면과 바닥판
    const cw = .4, caps = [boxG(W + 2 * cw, .06, cw, W / 2, WALL, -cw / 2), boxG(cw, .06, H9, W + cw / 2, WALL, H9 / 2)]; if (lob) caps.push(boxG(cw, .06, za, -cw / 2, WALL, za / 2), boxG(cw, .06, H9 - zb, -cw / 2, WALL, (H9 + zb) / 2)); else caps.push(boxG(cw, .06, H9, -cw / 2, WALL, H9 / 2)); caps.push(boxG(W - 2 * lane, .14, .3, W / 2, .07, H + .15), boxG(.3, .14, 8.7, lane + .15, .07, H + 4.65), boxG(.3, .14, 8.7, W - lane - .15, .07, H + 4.65)); add(merge(caps), m.cut);
    const slab = [boxG(W + 2 * cw, .7, H + cw, W / 2, -.36, H / 2 - cw / 2), boxG(lane + cw + .3, .7, 9, lane / 2 - cw / 2 + .15, -.36, H + 4.5), boxG(lane + cw + .3, .7, 9, W - lane / 2 + cw / 2 - .15, -.36, H + 4.5)]; if (lob) slab.push(boxG(3, .7, lob.w + .6, -1.6, -.362, lob.z)); add(worldUV(merge(slab), .3), m.slab, U);
    own(planeXZ(170, 170, W / 2, -.74, H / 2), new T.MeshBasicMaterial({ toneMapped: false, map: canvasTex(512, 512, g => { const q = g.createRadialGradient(256, 256, 40, 256, 256, 256); q.addColorStop(0, '#34393b'); q.addColorStop(.45, '#1e2224'); q.addColorStop(1, LOOK.bg); g.fillStyle = q; g.fillRect(0, 0, 512, 512); g.filter = 'blur(9px)'; g.fillStyle = 'rgba(0,0,0,.55)'; const s = 512 / 170; g.fillRect(256 - (W / 2 + 1) * s, 256 - (H / 2 + 1) * s, (W + 4) * s, (H + 5) * s); }) }), U, OVER).receiveShadow = false;

    // ── 승강기 로비: 벽을 뚫고 들어간 따뜻한 빛의 유리 공간 ──
    if (lob) {
      const d = 2.4, h = lob.h, w = lob.w, z = lob.z; add(merge([face(w, 0, h, -d, z, WE), face(d, 0, h, -d / 2, za, 0), face(d, 0, h, -d / 2, zb, Math.PI)]), m.lobby); add(planeXZ(d, w, -d / 2, .01, z), m.lobbyF, U); add(new T.PlaneGeometry(d, w).rotateX(Math.PI / 2).translate(-d / 2, h, z), m.lobbyC, D);
      const door = [], fr = [], sl = []; for (const e of [-1.05, 1.05]) { for (const f of [-.29, .29]) door.push(boxG(.03, 2.05, .56, -d + .03, 1.03, z + e + f)); for (const f of [-.64, .64]) fr.push(boxG(.09, 2.2, .1, -d + .05, 1.1, z + e + f)); fr.push(boxG(.09, .1, 1.38, -d + .05, 2.13, z + e)); sl.push(boxG(.02, .05, .3, -d + .1, 2.13, z + e)); }
      for (const e of [-w / 2, -w / 4 - .3, w / 4 + .3, w / 2]) fr.push(boxG(.08, h, .06, .02, h / 2, z + e)); fr.push(boxG(.1, .1, w, .02, h - .05, z), boxG(.1, .05, w, .02, .025, z)); add(merge(door), m.chrome); add(merge(fr), m.frame); add(merge(sl), m.tube);
      const gl = own(face(w, .05, h - .1, .03, z, WE), new T.MeshPhysicalMaterial({ color: '#dfe9ea', transparent: true, opacity: .1, roughness: 0, clearcoat: 1, depthWrite: false, envMapIntensity: 1.4 })); gl.renderOrder = 5;
      const t = canvasTex(1024, 128, g => { g.fillStyle = '#15191b'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#fff'; g.font = `700 66px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('승강기 · 1층 로비', 512, 68); }); own(face(3.2, h + .06, h + .46, .06, z, WE), new T.MeshBasicMaterial({ map: t }));
    }
    // 소화전함과 비상구 표시: 동쪽 벽
    const box = []; for (let i = 2; i < rows.length; i += 2) { const z = rows[i].y; box.push(boxG(.16, 1.25, .8, W - .08, .92, z)); const t = canvasTex(256, 400, g => { g.fillStyle = '#c01f16'; g.fillRect(0, 0, 256, 400); g.strokeStyle = '#7e110b'; g.lineWidth = 5; g.strokeRect(14, 14, 228, 372); g.fillStyle = '#fff'; g.font = `700 54px ${FONT}`; g.textAlign = 'center'; g.fillText('소화전', 128, 120); g.fillStyle = '#e9e9e4'; g.fillRect(200, 210, 16, 60); }); own(wall1(face(.8, .295, 1.545, W - .165, z, -WE)), new T.MeshStandardMaterial({ map: t, roughness: .3, envMapIntensity: 1 })); } if (box.length) add(merge(box), m.fire);
    { const t = canvasTex(512, 160, g => { g.fillStyle = '#0b8a4b'; g.fillRect(0, 0, 512, 160); g.fillStyle = '#fff'; g.font = `800 82px ${FONT}`; g.textBaseline = 'middle'; g.fillText('비상구', 36, 84); g.lineWidth = 15; g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(330, 80); g.lineTo(460, 80); g.moveTo(415, 40); g.lineTo(460, 80); g.lineTo(415, 120); g.stroke(); }); own(face(1.15, 2.42, 2.78, W - .04, H - 2.2, -WE), new T.MeshBasicMaterial({ map: t, color: new T.Color(1.6, 1.6, 1.6) })); }

    // ── 기둥: 노출 콘크리트 몸통, 눈높이 위쪽에 구역 색과 줄 이름 하나만 ──
    const col = [], band = [], guard = [], gly = [], B0 = 1.42, B1 = 2.62, gp = (w, i, x, z, ry) => { const s = Math.min(w * .92, .62), g = new T.PlaneGeometry(s, s).rotateY(ry).translate(x, (B0 + B1) / 2 + .02, z), u = g.attributes.uv; for (let j = 0; j < 4; j++) u.setX(j, (i + u.getX(j)) / Math.max(1, rows.length)); gly.push(g); };
    for (const p of L.pillars) {
      const w = p.hl * 2, d = p.hw * 2, e = .008; col.push(boxG(w, WALL, d, p.x, WALL / 2, p.y)); for (const a of [-1, 1]) for (const b of [-1, 1]) guard.push(boxG(.07, .95, .07, p.x + a * (p.hl - .026), .5, p.y + b * (p.hw - .026)));
      if (p.row >= 0) { band.push(tint(boxG(w + e * 2, B1 - B0, d + e * 2, p.x, (B0 + B1) / 2, p.y), zc(rows[p.row].aisle))); for (const s of [-1, 1]) gp(d, p.row, p.x + s * (p.hl + e + .004), p.y, s * WE); gp(w, p.row, p.x, p.y + p.hw + e + .004, 0); gp(w, p.row, p.x, p.y - p.hw - e - .004, Math.PI); }
      else { const i = rows.findIndex(r => Math.abs(r.y - p.y) < .01); for (const [r, s] of [[i - 1, -1], [i, 1]]) { band.push(tint(boxG(w + e * 2, B1 - B0, p.hw + e, p.x, (B0 + B1) / 2, p.y + s * (p.hw + e) / 2), zc(rows[r].aisle))); gp(w, r, p.x, p.y + s * (p.hw + e + .004), s > 0 ? 0 : Math.PI); } }
    }
    if (col.length) { add(wall1(worldUV(merge(col), .5)), m.column, S, true); add(wall1(worldUV(merge(band), .5)), m.zoneW); add(merge(guard), m.yellow); const t = canvasTex(CELL * rows.length, CELL, g => { g.fillStyle = '#fff'; g.font = `800 118px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; rows.forEach((r, i) => g.fillText(letter(i), (i + .5) * CELL, CELL * .54)); }); own(merge(gly), new T.MeshStandardMaterial({ map: t, transparent: true, roughness: .5, depthWrite: false, envMapIntensity: 1.6, emissive: '#fff', emissiveMap: t, emissiveIntensity: .25 })).renderOrder = 2; }

    // ── 천장과 설비: 실내 시점에서만 보인다 ──
    const tube = [], tray = [], duct = [], pipe = [], red = [], beam = [], head = [], up = (w, d, x, z) => new T.PlaneGeometry(w, d).rotateX(Math.PI / 2).translate(x, WALL, z);
    add(worldUV(merge([up(W, H, W / 2, H / 2), up(lane, 9, lane / 2, H + 4.5), up(lane, 9, W - lane / 2, H + 4.5)]), .25), m.ceil, D);
    for (const [a, b, c, d] of strips) { const h = b === d, l = h ? c - a : d - b, x = (a + c) / 2, z = (b + d) / 2, y = WALL - .26; tube.push(h ? boxG(l, .045, .12, x, y - .05, z) : boxG(.12, .045, l, x, y - .05, z)); tray.push(h ? boxG(l, .07, .1, x, y, z) : boxG(.1, .07, l, x, y, z)); for (let q = 1.5; q < l; q += 3) tray.push(boxG(.012, .24, .012, h ? a + q : x, WALL - .12, h ? z : b + q)); }
    const cyl = (r, l, x, y, z) => new T.CylinderGeometry(r, r, l, 14).rotateZ(Math.PI / 2).translate(x, y, z), len = W - 2 * lane;
    for (const r of rows) { const z = r.y + r.depth / 2; duct.push(boxG(len, .3, .62, W / 2, WALL - .2, z - r.side * .7)); for (let x = lane + 1; x < W - lane; x += 2.4) duct.push(boxG(.03, .34, .66, x, WALL - .2, z - r.side * .7)); red.push(cyl(.04, len, W / 2, WALL - .17, z + r.side * .6)); for (let x = lane + 1.6; x < W - lane; x += 3.2) { red.push(boxG(.025, .025, 1.2, x, WALL - .17, z + r.side * 1.2)); head.push(new T.CylinderGeometry(.035, .02, .09, 10).translate(x, WALL - .24, z + r.side * 1.8)); } }
    for (const y of aisles) { pipe.push(cyl(.055, len, W / 2, WALL - .14, y - .12), cyl(.035, len, W / 2, WALL - .13, y + .06)); }
    for (let i = 0; i <= 5; i++) beam.push(boxG(.4, .13, H, lane + len * i / 5, WALL - .065, H / 2));
    add(merge(tube), m.tube, D); add(merge(tray), m.frame, D); if (duct.length) { add(merge(duct), m.duct, D); add(merge(red), m.red, D); add(merge(head), m.chrome, D); } if (pipe.length) add(merge(pipe), m.pipe, D); add(worldUV(merge(beam), .3), m.ceil, D);
    // 경사로 끝에서 들어오는 바깥 빛
    const sky = canvasTex(8, 128, g => { const q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, '#f3f7fa'); q.addColorStop(.7, '#c6d2da'); q.addColorStop(1, '#8f999d'); g.fillStyle = q; g.fillRect(0, 0, 8, 128); }); for (const x of [lane / 2, W - lane / 2]) own(face(lane, 0, WALL, x, H9 - .02, Math.PI), new T.MeshBasicMaterial({ map: sky, color: new T.Color(1.9, 1.9, 1.9) }), D);

    // 실시간 빈칸 안내판과 칸마다 달린 표시등
    V.signs = []; aisles.forEach((y, i) => {
      const c = document.createElement('canvas'); c.width = 768; c.height = 144; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const ls = rows.map((r, j) => r.aisle === i ? letter(j) : '').join(''), at = [], M = new T.MeshBasicMaterial({ map: t, color: new T.Color(1.25, 1.25, 1.25) });
      for (const x of [lane + 3.4, lane + 3.4 + len * .52]) { const f = [], bx = []; for (const s of [-1, 1]) f.push(face(2.4, 2.17, 2.62, x + s * .046, y, s * WE)); bx.push(boxG(.08, .49, 2.44, x, 2.395, y)); for (const e of [-.9, .9]) bx.push(boxG(.02, .36, .02, x, 2.82, y + e)); at.push({ x, y, o: [own(merge(f), M, D), add(merge(bx), m.frame, D)] }); }
      V.signs.push({ i, ls, c, t, at, n: -1 });
    });
    V.led = null; if (n) { const o = V.led = new T.InstancedMesh(new T.SphereGeometry(.032, 12, 8), new T.MeshBasicMaterial({ toneMapped: false }), L.stalls.length), q = new T.Matrix4(); o.userData.own = true; L.stalls.forEach((s, i) => { { const [x, z] = spot(s, 0, s.sv / 2 - .75); o.setMatrixAt(i, q.makeTranslation(x, WALL - .36, z)); } o.setColorAt(i, new T.Color(1, 1, 1)); }); o.frustumCulled = false; D.add(o); const st = L.stalls.map(s => { const [x, z] = spot(s, 0, s.sv / 2 - .75); return boxG(.02, .34, .02, x, WALL - .17, z); }); add(merge(st), m.frame, D); }

    // 소화기와 CCTV (Poly Haven 모델)
    V.props = V.props || {}; const prop = (kind, list) => { const g = V.props[kind]; if (g) for (const [x, y, z, ry, s] of list) { const o = g.clone(); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); o.userData.keep = true; (kind === 'cctv' ? D : S).add(o); } };
    V.placeProps = () => { prop('ext', rows.filter((r, i) => i > 1 && i % 2 === 0).map(r => [W - .2, 0, r.y + .75, -WE, 1])); prop('cctv', aisles.flatMap(y => [[W - lane - 1, WALL - .3, y - .35, WE * 1.6, 1], [lane + 1, WALL - .3, y + .35, -WE * .6, 1]])); }; V.placeProps();

    flow();
  };
  // 빈칸 수가 바뀔 때만 안내판과 표시등을 다시 그린다
  self.updateGarage = (V, sim) => {
    const L = V.L, free = new Array(L.aisles.length).fill(0), g = new T.Color('#2ee68a'), r = new T.Color('#ff3b2a'); L.stalls.forEach((s, i) => { const v = !sim.cars.has(s.id) && !(sim.carts.get(s.id) || {}).seen; if (v) free[s.aisle]++; if (V.led) V.led.setColorAt(i, v ? g : r); }); if (V.led && V.led.instanceColor) V.led.instanceColor.needsUpdate = true;
    for (const s of V.signs) { if (s.n === free[s.i]) continue; s.n = free[s.i]; const c = s.c.getContext('2d'), w = 768, h = 144; c.fillStyle = '#121617'; c.fillRect(0, 0, w, h); c.fillStyle = ZONE[s.i % ZONE.length]; c.fillRect(0, 0, 196, h); c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = `800 92px ${FONT}`; c.fillText(s.ls, 98, 78); c.textAlign = 'left'; c.font = `600 58px ${FONT}`; c.fillText(s.n ? '빈칸' : '만차', 236, 76); if (s.n) { c.fillStyle = '#4fe39a'; c.font = `800 92px ${FONT}`; c.fillText(s.n, 372, 78); } c.strokeStyle = '#fff'; c.lineWidth = 13; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(640, 112); c.lineTo(640, 34); c.moveTo(604, 70); c.lineTo(640, 34); c.lineTo(676, 70); c.stroke(); s.t.needsUpdate = true; }
  };
})();
