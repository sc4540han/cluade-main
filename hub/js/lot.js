/* 자율주행차 전용 주차장의 배치, 길, 운행. 화면과 무관한 계산부 (단위: m, rad, s)
   좌표: x 동쪽, y 남쪽. 안쪽 바닥은 60 x 40 m, 남쪽(y > 40)에 승하차 구역과 도로가 있다.
   두 층이 같은 배치이고, 2층은 서쪽 경사로로 올라가 동쪽 경사로로 내려온다. 층마다 길은 8자 모양 일방통행이다. 서쪽 고리는 시계 방향, 동쪽 고리는 시계 반대 방향이고 가운데 통로를 함께 쓴다. */
(function (root) {
  'use strict';
  const make = function (C) {
    const { CAR, DS, box, overlap, distBox, clamp, wrap, rng } = C;
    const W = 60, H = 40, A = 5, SU = 2.5, SV = 5, ROWS = 12, STRIP = .6, TOP = 4.8, BOT = 4, MID = (CAR.front - CAR.rear) / 2, PI = Math.PI;
    const XW = 2.5, XM = 27.5, XE = 57.5, YT = 2.3, YB = 37.8, R = 6, RT = 4.5; // 통로 중심선, 모퉁이 반지름, 칸 앞 회전 반지름
    const YL = 55.1, YC = 51.9, BAYS = [44, 29.5, 15], XX = 56.4; // 앞길, 승하차 정차선, 정차 자리, 출구
    const rowY = r => TOP + SU * (r + .5) + STRIP * Math.floor(r / 4);
    // 칸 묶음: 통로에서 안쪽으로 깊이 2~3대. 앞머리는 모두 통로를 보고, 뒤로 들어가 앞으로 나온다
    const slots = [], queues = [], SEG = { W: ['x', XW, 'y', -1], TW: ['y', YT, 'x', 1], M: ['x', XM, 'y', 1], BW: ['y', YB, 'x', -1], BE: ['y', YB, 'x', 1], E: ['x', XE, 'y', -1], TE: ['y', YT, 'x', -1] };
    const FH = 4, RW = -7.5, RX = 67.5, R0 = 46, R1 = 12, RU = 6; // 층 높이, 경사로 중심(서쪽 오르막, 동쪽 내리막), 경사가 시작하고 끝나는 y, 내려가는 유턴의 꼭대기
    let fl = 0; const queue = (lane, mouth, th, across, deep) => { // mouth: 칸 입구의 좌표, across: 줄의 중심
      const c = Math.round(Math.cos(th)), n = Math.round(Math.sin(th)), q = { id: queues.length, f: fl, lane, mouth, th, across, slots: [] };
      for (let d = 0; d < deep; d++) { const v = mouth - (c || n) * SV * (d + .5), x = c ? v : across, y = c ? across : v, s = { id: slots.length, f: fl, q, d, x, y, th }; s.pose = { x: x - c * MID, y: y - n * MID, th, z: fl * FH }; q.slots.push(s); slots.push(s); } queues.push(q);
    };
    for (fl = 0; fl < 2; fl++) {
      for (let i = 0; i < 4; i++) queue('TW', TOP, -PI / 2, 5 + SU * (i + .5), 1); // 위쪽 끝은 위 차로에서 넣는다
      for (let i = 0; i < 6; i++) queue('TE', TOP, -PI / 2, 40 + SU * (i + .5), 1);
      for (let r = 0; r < ROWS; r++) { if (r > 1) queue('W', 5, PI, rowY(r), 2); queue('M', 25, 0, rowY(r), 2); queue('M', 30, PI, rowY(r), 2); if (r > 1) queue('E', 55, 0, rowY(r), 3); }
    }
    const columns = []; for (const k of [4, 8]) for (const x of [9, 20, 34.5, 43, 51.5]) columns.push({ x, y: TOP + k * SU + STRIP * (k / 4 - .5), r: .25 });
    const colBox = columns.map(c => ({ x: c.x, y: c.y, th: 0, hl: c.r, hw: c.r }));
    const wall = (x0, y0, x1, y1) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, th: 0, hl: Math.abs(x1 - x0) / 2, hw: Math.abs(y1 - y0) / 2 });
    const DOOR = [[-.2, 5.4], [52.6, 60.2]];
    const walls = [wall(-.6, -.6, W + .6, 0), wall(-.6, 0, 0, 47), wall(W, 0, W + .6, 47), wall(DOOR[0][1], H, DOOR[1][0], H + .4), wall(5.6, 40.4, 6, 47), wall(52, 40.4, 52.4, 47), wall(6, 49.3, 52, 49.95)];
    for (const [x, y, a, b] of [[6, 6, -1, -1], [W - 6, 6, 1, -1]]) for (let i = 0; i < 6; i++) { const t = (i + .5) / 6 * Math.PI / 2, u = 6.25; walls.push({ x: x + a * Math.cos(t) * u, y: y + b * Math.sin(t) * u, th: Math.atan2(b * Math.sin(t), a * Math.cos(t)), hl: .25, hw: .85 }); } // 둥근 모퉁이 벽

    walls.forEach(w => w.f = 0); const ring = (x, y, a, b, ok) => { for (let i = 0; i < 12; i++) { const t = (i + .5) / 12 * PI / 2, u = 6.25, px = x + a * Math.cos(t) * u, py = y + b * Math.sin(t) * u; if (ok(py)) walls.push({ x: px, y: py, th: Math.atan2(b * Math.sin(t), a * Math.cos(t)), hl: .25, hw: .43, f: 1 }); } };
    for (const w of [wall(-.6, -.6, W + .6, 0), wall(-.6, 6, 0, H), wall(W, 9.1, W + .6, H), wall(-.6, H, W + .6, H + .4)]) walls.push({ ...w, f: 1 }); ring(6, 6, -1, -1, y => y < .3 || y > 4.4); ring(W - 6, 6, 1, -1, y => y < 3.8);
    // 경사로의 가운뎃길. 난간은 바깥쪽(왼쪽) 2.4 m, 안쪽 1.8 m
    const climb = u => { u = clamp(u, 0, 1); const e = .09, k = 1 / (1 - e); return u < e ? k * u * u / 2 / e : u > 1 - e ? 1 - k * (1 - u) ** 2 / 2 / e : k * (u - e / 2); };
    const height = (x, y) => x < -4.5 ? FH * climb((R0 - y) / (R0 - R1)) : x > 64.5 ? FH * climb((R0 - y) / (R0 - R1)) : y < 40.2 ? FH : 0;
    const level = P => { for (const q of P) q.z = height(q.x, q.y); return P; }, ramps = [[], []]; smooth([[RW, R0 + 1], [RW, YT, 5.9], [4.2, YT]], ramps[0]); smooth([[XE, 14], [XE, RU, 5], [RX, RU, 5], [RX, R0 + 1]], ramps[1]); ramps.forEach(level);
    ramps.forEach((P, k) => { for (let i = 4; i < P.length; i += 8) for (const o of [-2.475, 1.875]) { const q = P[i], x = q.x - Math.sin(q.th) * o, y = q.y + Math.cos(q.th) * o; if (k ? x > W + .2 : x < (y < 1 ? 3.9 : -.2)) walls.push({ x, y, th: q.th, hl: .5, hw: .075, ramp: true }); } });

    // ---------- 길 만들기: 꺾인 선의 모서리를 원호로 둥글린다 ----------
    function arc(p, k, len, dir, out, tag) { const n = Math.max(1, Math.ceil(len / DS)); for (let i = 1; i <= n; i++) { const q = C.move(p, k, dir * len * i / n); out.push({ x: q.x, y: q.y, th: q.th, k, dir, tag }); } return C.move(p, k, dir * len); }
    function smooth(pts, out, tag = 'drive') { // pts: [x, y, 반지름]
      let p = { x: pts[0][0], y: pts[0][1], th: Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]) };
      for (let i = 1; i < pts.length; i++) {
        const b = pts[i], c = pts[i + 1], d = (b[0] - p.x) * Math.cos(p.th) + (b[1] - p.y) * Math.sin(p.th); if (d < -.05) throw new Error('꺾은점을 지나침 ' + i + ' ' + JSON.stringify(pts)); if (!c) { if (d > .02) p = arc(p, 0, d, 1, out, tag); break; }
        const h = Math.atan2(c[1] - b[1], c[0] - b[0]), t = wrap(h - p.th); if (Math.abs(t) < 1e-4) { if (d > .02) p = arc(p, 0, d, 1, out, tag); continue; }
        const u = Math.tan(Math.abs(t) / 2), r = Math.min(b[2] || R, d / u), cut = r * u; // 남은 거리가 짧으면 더 작게 돈다
        if (d - cut > .02) p = arc(p, 0, d - cut, 1, out, tag); p = arc(p, Math.sign(t) / r, r * Math.abs(t), 1, out, tag); p.th = h;
      } return p;
    }
    // 칸에서 앞으로 나와 차로에 합쳐지는 길. 들어갈 때는 이 길을 거꾸로 후진한다
    const k0Y = (a, b) => [a, b].some(k => k[0] === 'B'); // 아래쪽 모퉁이는 조금 더 작게 돈다
    const NEXT = { W: 'TW', TW: 'M', BW: 'W', BE: 'E', E: 'TE', TE: 'M' }, corner = (a, b) => [a, b].map(k => SEG[k]).reduce((o, g) => (o[g[0] === 'x' ? 0 : 1] = g[1], o), [0, 0]);
    function out(s) {
      if (s.out) return s.out; const { lane, mouth, th } = s.q, P = [], c = Math.round(Math.cos(th)), v = c ? 'x' : 'y', g = c || Math.round(Math.sin(th)); let q = { ...s.pose }, L = lane;
      const go = to => { q = arc(q, 0, Math.abs(q[v] - to), 1, P, 'park'); };
      if (lane === 'M' && s.y > 29) { // 아래쪽 세 줄: S자로 아래 차로에 합친다
        L = g > 0 ? 'BE' : 'BW'; go(mouth - g * 2); const al = Math.acos(1 - (YB - q.y) / 2 / RT); q = arc(q, g / RT, RT * al, 1, P, 'park'); q = arc(q, -g / RT, RT * al, 1, P, 'park'); q.th = th; const far = (q.x - XM) * g; if (far < 6.4) q = arc(q, 0, 6.4 - far, 1, P, 'park');
      } else { const G = SEG[lane], h = G[0] === 'x' ? G[3] * PI / 2 : G[3] > 0 ? 0 : PI, t = wrap(h - th); go(mouth - g * (RT - Math.abs(G[1] - mouth))); q = arc(q, Math.sign(t) / RT, RT * PI / 2, 1, P, 'park'); q.th = h; }
      return s.out = { P, end: q, lane: L };
    }
    const flip = P => P.map(q => ({ ...q, dir: -q.dir })).reverse();
    // 차로의 한 점에서 다른 차로의 한 점까지 고리를 따라 지나는 꺾은점
    function legs(from, p, to, q) {
      const pts = []; let l = from, at = p; for (let n = 0; n < 9; n++) { const [, , ax, d] = SEG[l]; if (l === to && (q[ax] - at[ax]) * d > 1) return pts; const m = NEXT[l] || (to === 'W' || to === 'BW' || to === 'TW' ? 'BW' : 'BE'), k = [...corner(l, m), k0Y(l, m) ? 5.4 : R]; pts.push(k); at = { x: k[0], y: k[1] }; l = m; } return pts;
    }
    function park(s, pts, o) { const a = out(s); smooth([...pts, [a.end.x, a.end.y]], o); o.push(...flip(a.P)); return o; } // 칸을 지나쳐 섰다가 후진한다
    const cleanup = P => { for (let i = 0; i < P.length; i++) { const n = P[i + 1]; P[i].end = !n || n.dir !== P[i].dir; } return P; };
    const START = { x: 86, y: YL, th: PI, z: 0 }, GATE = { x: XX, y: YB };
    const bayPts = b => [[BAYS[b] + 11.4, YL, 7], [BAYS[b] + 2.4, YC, 7], [BAYS[b] - MID, YC]];
    const leaveBay = (b, x1) => [[BAYS[b] - MID, YC], [BAYS[b] - 3.4, YC, 7], [BAYS[b] - 12.4, YL, 7], [x1, YL]];
    const paths = {
      arrive: b => cleanup((o => (smooth([[START.x, START.y], ...bayPts(b)], o), o))([])),
      store: (b, s) => s.f ? level(cleanup(park(s, [...(b === 2 ? [[BAYS[2] - MID, YC], [RW, YC, 5]] : leaveBay(b, RW)), [RW, YT, 5.9], ...legs('TW', { x: -1, y: YT }, out(s).lane, out(s).end)], []))) : cleanup(park(s, [...(b === 2 ? [[BAYS[2] - MID, YC], [XW, YC, 5]] : leaveBay(b, XW)), ...legs('W', { x: XW, y: YL }, out(s).lane, out(s).end)], [])),
      call: (s, b) => { const a = out(s), o = a.P.map(q => ({ ...q })); if (s.f) { smooth([[a.end.x, a.end.y], ...legs(a.lane, a.end, 'E', { x: XE, y: RU + 5 }), [XE, RU, 5], [RX, RU, 5], [RX, YL], ...bayPts(b)], o); return level(cleanup(o)); } smooth([[a.end.x, a.end.y], ...legs(a.lane, a.end, 'BE', GATE), [XX, YB], ...(b ? [[XX, YL], ...bayPts(b)] : [[XX, YC], [BAYS[0] - MID, YC]])], o); return cleanup(o); },
      move: (s, t) => { const a = out(s), z = out(t); const P = cleanup(park(t, [[a.end.x, a.end.y], ...legs(a.lane, a.end, z.lane, z.end)], a.P.map(q => ({ ...q })))); return s.f ? level(P) : P; },
      leave: b => cleanup((o => (smooth(leaveBay(b, -46), o), o))([]))
    };
    const parked = s => ({ ...box(s.pose), z: s.pose.z });
    return { W, H, A, SU, SV, ROWS, STRIP, TOP, XW, XM, XE, YT, YB, YL, YC, BAYS, XX, R, RT, MID, DOOR, BOT, START, slots, queues, columns, colBox, walls, rowY, paths, parked, out, FH, RW, RX, R0, R1, RU, ramps, height };
  };
  const api = { make, src: make.toString() };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Lot = api;
})(typeof self !== 'undefined' ? self : this);
