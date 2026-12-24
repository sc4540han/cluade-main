/* 신경망 운전자와 학습기. 정답 주행을 보여 주지 않고 가상 주행의 점수만으로 가중치를 고친다(진화 전략, ES).
   화면 속 차와 훈련용 차가 같은 입력, 같은 조작 한계, 같은 신경망을 쓴다. 웹 워커에서도 돈다. */
(function (root) {
  'use strict';
  const make = function make(C) {
    const { CAR, DS, clamp, wrap, kmax } = C, IN = 26, HID = 24, OUT = 2, N = (IN + 1) * HID + (HID + 1) * OUT, F = CAR.front, HW = C.hw, GM = HW ? 180 : 140, GN = HW ? 180 : 60, LIM = HW ? 200 : 300, V0 = HW ? 30 : 14, RM = HW ? 220 : 45, ST = HW ? 4 : 3; // 고속도로에서는 더 멀리, 더 빠른 눈금으로 본다
    const NAMES = ['차로 중심에서 벗어남', '방향 어긋남', '속도', '핸들', '지금 굽이', '조금 앞 굽이', '중간 앞 굽이', '먼 앞 굽이', '제한속도와의 차이', '앞 굽이에 맞는 속도', '정지선(가까이)', '정지선(멀리)', '정지선에 설 수 있나', '앞차 있음', '앞차 간격(가까이)', '앞차 간격(멀리)', '앞차와 속도 차', '앞차 뒤에 설 수 있나', '사람 거리', '사람 좌우 위치', '다가오는 속도', '사람이 진로 위', '부딪칠 때까지', '사람 앞에 설 수 있나', '미세 이탈', '페달'];
    const zero = () => new Float64Array(N);
    function forward(w, x, h, o) { let k = 0; for (let j = 0; j < HID; j++) { let s = w[k++]; for (let i = 0; i < IN; i++) s += w[k++] * x[i]; h[j] = Math.tanh(s); } for (let j = 0; j < OUT; j++) { let s = w[k++]; for (let i = 0; i < HID; i++) s += w[k++] * h[i]; o[j] = s; } return o; }
    function track(e, P, s) { let b = e.i, bd = Infinity; const n = Math.min(P.length, e.i + 16); for (let i = Math.max(0, e.i - 2); i < n; i++) { const d = (P[i].x - s.x) ** 2 + (P[i].y - s.y) ** 2; if (d < bd) { bd = d; b = i; } } e.i = b; const q = P[b]; e.lat = -(s.x - q.x) * Math.sin(q.th) + (s.y - q.y) * Math.cos(q.th); e.he = wrap(s.th - q.th); }
    // 앞차: 내가 지나갈 폭 안에 걸치는 가장 가까운 차. 사람: 차체가 쓸고 지나갈 자리에 (2.4초 뒤까지) 들어오는 사람
    const near = (P, i0, i1, x, y, st) => { let b = -1, bd = Infinity; for (let i = i0; i < i1; i += st) { const d = (P[i].x - x) ** 2 + (P[i].y - y) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
    function sense(e, P, s, list, x) {
      const v = e.v, i = e.i, n = P.length, at = d => P[Math.min(n - 1, i + Math.round(d / DS))], q = P[i], K = kmax(v), fr = i + Math.round(CAR.wb / DS);
      x[0] = clamp(e.lat * 1.5, -2, 2); x[1] = clamp(e.he * 4, -2, 2); x[2] = v / V0; x[3] = clamp(Math.tan(e.steer) / CAR.wb / K, -2, 2);
      x[4] = clamp(q.k / K, -1.5, 1.5); x[5] = clamp(at(v * .35 + 1.5).k / K, -1.5, 1.5); x[6] = clamp(at(v * .8 + 4).k / K, -1.5, 1.5); x[7] = clamp(at(v * 1.5 + 9).k / K, -1.5, 1.5);
      x[8] = clamp((v - q.v) / 4, -2, 2); x[9] = clamp((v - at(v * .3).u) / 4, -2, 2);
      const rem = Math.max(-1.6, (Math.min(e.gate === undefined ? 1e9 : e.gate, n - 1) - i) * DS - F), soft = 1 + v * .25; x[10] = 1 - Math.min(1, rem / 8); x[11] = 1 - Math.min(1, rem / RM); x[12] = clamp((v - Math.sqrt(3.2 * Math.max(0, rem))) / soft + Math.max(0, -rem) * .5, -2, 2); // 정지선을 넘었으면 1보다 커져 더 세게 멈추게 한다
      for (let k = 13; k < 24; k++) x[k] = 0; let gap = GM, lv = 0; e.lead = null; let hit = 60, top = 0; e.seen = null;
      const lim = Math.min(n, i + LIM), c = Math.cos(s.th), z = Math.sin(s.th);
      for (const m of list) {
        const dx = m.x - s.x, dy = m.y - s.y, along = dx * c + dy * z; if (along < -3 || along > (HW ? 195 : 150) || Math.abs(-dx * z + dy * c) > 40) continue;
        if (m.car) { // 차: 둘레의 점을 길에 대어 본다
          const mc = Math.cos(m.th), ms = Math.sin(m.th); for (let k = 0; k < 6; k++) { const a = (k < 3 ? -1 : k < 5 ? 1 : 0) * m.hl, b = (k % 3 - 1) * m.hw * (k === 5 ? 0 : 1), X = m.x + mc * a - ms * b, Y = m.y + ms * a + mc * b, j = near(P, i, lim, X, Y, ST); if (j <= i || j >= lim - ST) continue; const p = P[j], lat = -(X - p.x) * Math.sin(p.th) + (Y - p.y) * Math.cos(p.th); if (Math.abs(lat) > CAR.w / 2 + .22) continue; const d = (j - i) * DS + (X - p.x) * Math.cos(p.th) + (Y - p.y) * Math.sin(p.th) - F; if (d > -1.5 && d < gap) { gap = d; lv = Math.max(0, m.vx * Math.cos(p.th) + m.vy * Math.sin(p.th)); e.lead = m; } }
        } else {
          let h = Infinity, sp = Math.hypot(m.vx, m.vy), jj = near(P, i, lim, m.x, m.y, 2); if (jj < 0) continue; const p = P[jj], sn = Math.sin(p.th), cs = Math.cos(p.th), lat = -(m.x - p.x) * sn + (m.y - p.y) * cs, lv2 = -m.vx * sn + m.vy * cs, d = (jj - i) * DS + (m.x - p.x) * cs + (m.y - p.y) * sn - F; if (d < -F - .5 || Math.abs(lat) > 8) continue;
          const into = -(Math.sign(lat) || 1) * lv2, half = CAR.w / 2 + (into > .25 ? .55 : .27); if (Math.abs(lat) < half) h = Math.max(0, d); else if (into > .25 && sp > .25) { const t = (Math.abs(lat) - half) / into; if (t < 2.4) h = Math.max(0, d); }
          const nr = 1 - Math.min(1, Math.max(0, d) / 35), sd = 1 - Math.min(1, Math.abs(lat) / 5), w = (h < 60 ? 3 + nr : 0) + nr * .6 + sd * .3 + .01; if (w > top) { top = w; hit = Math.min(60, h); x[18] = nr; x[19] = sd; x[20] = clamp(into, -1.5, 1.5) / 1.5; x[21] = h < 60 ? 1 : 0; x[22] = h < 60 ? 1 - Math.min(1, h / (Math.max(.5, v) * 3.5)) : 0; x[23] = h < 60 ? clamp((v - Math.sqrt(6 * Math.max(0, h - 1.8))) / 4, -2, 1.5) : -1; e.seen = { m, d, on: h < 60 }; }
        }
      }
      if (gap < GM) { gap = Math.max(0, gap); x[13] = 1; x[14] = 1 - Math.min(1, gap / 8); x[15] = 1 - Math.min(1, gap / GN); x[16] = clamp((v - lv) / 8, -1.5, 1.5); x[17] = clamp((v - Math.sqrt(lv * lv * .9 + 3.2 * Math.max(0, gap - 2.6))) / 4, -2, 1.5); } e.gap = gap;
      if (!top) x[23] = -1; if (gap >= GM) x[17] = -1; x[24] = clamp(e.lat * 6, -1, 1); x[25] = e.a / 4; return x;
    }
    function act(e, o, dt) { // 핸들 0.7 rad/s, 가속 2.2 m/s², 제동 최대 7 m/s². 후진은 하지 않는다
      const K = kmax(e.v), st = Math.min(CAR.maxSteer, Math.atan(clamp(o[0], -1.2, 1.2) * K * CAR.wb) * Math.sign(1)); e.steer += clamp(clamp(st, -CAR.maxSteer, CAR.maxSteer) - e.steer, -.7 * dt, .7 * dt);
      const a = o[1] > 0 ? Math.min(1, o[1]) * (HW && e.v > 15 ? 33 / e.v : 2.2) : Math.max(-1, o[1]) * 7; e.a += clamp(a - e.a, -22 * dt, 9 * dt); e.v = Math.max(0, e.v + e.a * dt); if (e.v === 0 && e.a < 0) e.a = Math.max(e.a, -1.5);
    }
    const roll = (e, dt) => { const w = e.v * Math.tan(e.steer) / CAR.wb, t = e.th + w * dt / 2; e.x += e.v * dt * Math.cos(t); e.y += e.v * dt * Math.sin(t); e.th = wrap(e.th + w * dt); };
    class Driver { constructor(w) { this.w = w || zero(); this.x = new Float64Array(IN); this.h = new Float64Array(HID); this.o = new Float64Array(OUT); }
      think(e, P, est, list) { track(e, P, est); sense(e, P, est, list, this.x); forward(this.w, this.x, this.h, this.o); } }

    // ---------- 훈련 문제: 실제 지도의 길 한 토막 + 신호, 앞차, 옆차, 사람 ----------
    function route(net, r) { // 지도에서 아무 길이나 220 m쯤 잘라 온다. 셋 중 하나는 차로를 바꾼다
      const g = net.home[Math.floor(r() * net.home.length)], P = new C.Path(); const far = g.v > 15 ? 620 : 300; let id = g.id, s = r() * Math.max(1, g.len - 40), len = 0; const stop = [];
      for (let k = 0; k < 14 && len < far; k++) { const q = net.seg[id]; if (q.lane) { const nb = [q.left, q.right].filter(x => x >= 0 && !net.seg[x].bus); if (nb.length && q.len - s > 70 && r() < .5) { const t = nb[Math.floor(r() * nb.length)], a = s + r() * 15, L = 22 + r() * 25; P.lane(net, id, s, a); s = P.shift(net, id, a, t, L); id = t; } const h = net.seg[id]; P.lane(net, id, s, h.len); len += h.len - s; if (!h.out.length) break; stop.push(P.p.length - 5); id = h.out[Math.floor(r() * h.out.length)]; s = 0; if (r() < .5) { const tr = h.out.filter(x => net.seg[x].d !== 's'); if (tr.length) id = tr[Math.floor(r() * tr.length)]; } } else { P.lane(net, id, 0, q.len); len += q.len; id = q.to; s = 0; } }
      return P.p.length < 160 ? null : { P: P.finish().p.map(({ x, y, th, k, v, u }) => ({ x, y, th, k, v, u })), stop };
    }
    function task(R, r, busy, full) {
      if (HW) return taskH(R, r, busy, full);
      const P = R.P, n = P.length, V = Math.max(1, P[Math.min(n - 1, 60)].v / 14), L = full ? n - 8 : Math.min(n - 8, Math.floor((150 + r() * 260) * V * V)), a = full ? 8 : 8 + Math.floor(r() * Math.max(1, n - L - 8)), t = { P, a, b: Math.min(n - 6, a + L), v: full || r() < .3 ? 0 : r() * Math.min(P[a].u, P[a].v), dx: (r() - .5) * .4, dt: (r() - .5) * .06, gates: [], cars: [], peds: [], seed: r() * 1e9 };
      if (!full && r() < .14) { t.dt = (r() - .5) * 1; t.v = Math.min(t.v, 1.5); t.dx = (r() - .5) * 1.2; } // 비뚤게 선 채로 출발하기
      if (!full && r() < .13) { let m = a, km = 0; for (let i = 12; i < n - 60; i++) if (Math.abs(P[i].k) > km) { km = Math.abs(P[i].k); m = i; } if (km > .1) { t.a = Math.max(4, m - 8 + Math.floor(r() * 14)); t.b = Math.min(n - 6, t.a + 90 + Math.floor(r() * 80)); t.v = r() < .6 ? 0 : r() * 2; return t; } } // 급하게 도는 자리 한가운데서 다시 출발하기
      for (const s of R.stop) if (s > a + 16 && s < t.b && r() < .55) t.gates.push({ i: s, t: r() < .3 ? 15 + r() * 25 : r() * 14, back: r() < .25 ? 1 : 0 });
      if (r() < .3) t.gates.push({ i: a + Math.floor((40 + r() * 160) * V * V), t: 1 + r() * 8 });
      if (r() < .55 * busy) { const g = 14 + r() * r() * 70 * V + (V > 1 ? r() * 40 : 0); t.cars.push({ s: a + g / DS, v: r() < .3 ? 0 : r() * P[Math.min(n - 1, a + 30)].u, hl: r() < .15 ? 5.5 : 2.3, hw: r() < .15 ? 1.25 : .92, sp: (4 + r() * 10) * V, stop: 2 + r() * 10, hold: r() < .6 ? 1 + r() * 6 : 0, hard: r() < .25, out: a + 60 + r() * 400, off: (r() - .5) * .3 }); if (r() < .2) Object.assign(t.cars[t.cars.length - 1], { hl: 1.05, hw: .38, off: .7 }); }
      if (r() < .18 * busy) { const j = a + 45 + Math.floor(r() * 90); t.cars.push({ s: j, v: 2 + r() * 6, hl: 2.3, hw: .92, sp: 5 + r() * 7, stop: 99, hold: 0, out: j + 200 + r() * 200, off: 0, late: j - 24 - Math.floor(r() * 25) }); } // 갑자기 끼어드는 차
      for (let k = 0; k < 4; k++) if (r() < .4 * busy) { const j = a + Math.floor(r() * (t.b - a)), q = P[Math.min(n - 1, j)], sg = r() < .5 ? 1 : -1; t.cars.push({ side: 1, x: q.x - Math.sin(q.th) * 3.1 * sg, y: q.y + Math.cos(q.th) * 3.1 * sg, th: q.th, hl: 2.3, hw: .92, off: 0 }); }
      t.cars = t.cars.filter(c => !c.side || ![...Array(12)].some((_, k) => { const q = P[Math.round(a + (t.b - a) * k / 11)]; return Math.hypot(q.x - c.x, q.y - c.y) < 2; }) && !near2(P, a, t.b, c));
      const cr = r() < .5; if (cr) for (let k = 0; k < 1 + r() * 1.6; k++) { const j = a + 24 + Math.floor(r() * Math.max(1, t.b - a - 30)), q = P[Math.min(n - 1, j)], sg = r() < .5 ? 1 : -1, w = 2.2 + r() * 4; t.peds.push({ x: q.x + Math.sin(q.th) * w * sg, y: q.y - Math.cos(q.th) * w * sg, nx: -Math.sin(q.th) * sg, ny: Math.cos(q.th) * sg, sp: .7 + r() * (r() < .25 ? 2.4 : .9), left: 2 * w + 1, at: j - 14 - Math.floor(r() * 75), stop: r() < .25 ? w * (.6 + r()) : -1, hold: 1 + r() * 3 }); }
      if (r() < .5 * busy) for (let k = 0; k < 1 + r() * 4; k++) { const j = a + Math.floor(r() * (t.b - a)), q = P[j], sg = r() < .5 ? 1 : -1, o = 1.42 + r() * 2.6, d = r() < .5 ? 1 : -1; t.peds.push({ x: q.x - Math.sin(q.th) * o * sg, y: q.y + Math.cos(q.th) * o * sg, nx: Math.cos(q.th) * d, ny: Math.sin(q.th) * d, sp: r() < .45 ? 0 : 1 + r() * .6, left: 9, at: -1, stop: -1, hold: 0 }); }
      if (!full && r() < .1) { const q = P[a], sg = r() < .5 ? 1 : -1, u = 3.9 + r() * 3, w = (r() - .3) * 1.6 * sg, th = q.th - sg * Math.PI / 2 + (r() - .5) * 1.6; t.v = 0; t.cars = t.cars.filter(c => c.side); t.go = { x: q.x + Math.cos(q.th) * u - Math.sin(q.th) * w, y: q.y + Math.sin(q.th) * u + Math.cos(q.th) * w, nx: Math.cos(th), ny: Math.sin(th), sp: .9 + r() * .9, left: 9, at: -1, stop: r() < .2 ? 8 : -1, hold: 1 + r() * 2 }; } // 급정거한 뒤 아직 차 앞을 지나는 사람
      t.peds = t.peds.filter(m => { if (m.at >= 0) return true; for (let i = t.a; i < t.b; i += 3) for (let u = 0; u <= (m.sp ? 9 : 0); u += 3) if (Math.abs(P[i].x - m.x) < 6 && Math.abs(P[i].y - m.y) < 6 && C.distBox(m.x + m.nx * u, m.y + m.ny * u, C.box(P[i])) < .38) return false; return true; });
      if (t.go) t.peds.push(t.go); return t;
    }
    // 고속도로 문제: 이웃 차로의 차, 느린 앞차, 끼어들기, 급제동, 정체. 사람과 신호는 없다
    function taskH(R, r, busy, full) {
      const P = R.P, n = P.length, L = full ? n - 130 : Math.min(n - 130, 260 + Math.floor(r() * 520)), a = 8 + Math.floor(r() * Math.max(1, n - L - 120)), u = P[a].u, t = { P, a, b: a + L, v: full ? u : r() < .12 ? 0 : u * (.35 + r() * .68), dx: (r() - .5) * .3, dt: (r() - .5) * .012, gates: [], cars: [], peds: [], seed: r() * 1e9 };
      if (r() < .12) t.gates.push({ i: a + 150 + Math.floor(r() * 300), t: 8 + r() * 25 }); const mk = (s, v, o) => { const big = r() < .3; return { s, v, hl: big ? 4 + r() * 4.2 : 2.3, hw: big ? 1.25 : .93, sp: v, stop: 99, hold: 0, out: 1e9, off: (r() - .5) * .3, ...o }; };
      if (r() < .75 * busy) { const jam = r() < .22, v = jam ? r() * 8 : 14 + r() * 16, need = Math.max(0, t.v - v); t.cars.push(mk(a + 14 + t.v * .6 + need * need / 5 + r() * r() * 130, v, { sp: jam ? v : 16 + r() * 14, stop: r() < .4 ? 2 + r() * 14 : 99, hold: 2 + r() * 8, hard: r() < .35, low: r() < .5 ? 0 : 5 + r() * 12, out: jam ? a + 90 + r() * 200 : r() < .3 ? a + 200 + r() * 400 : 1e9 })); }
      if (r() < .3 * busy) { const j = a + 90 + Math.floor(r() * 260), v = Math.max(8, P[j].u * (.6 + r() * .4)); t.cars.push(mk(j, v, { late: j - 28 - Math.floor(r() * 40), cut: 3.5 * (r() < .5 ? 1 : -1) })); } // 끼어드는 차: 옆 차로에서 천천히 넘어온다
      for (let k = 0; k < 5; k++) if (r() < .6 * busy) t.cars.push(mk(a - 40 + r() * 260, 18 + r() * 13, { off: (r() < .5 ? 1 : -1) * (3.5 + r() * .25), sp: 18 + r() * 13, ghost: 1 })); return t;
    }
    function near2(P, a, b, c) { for (let i = a; i < b; i += 4) if (Math.hypot(P[i].x - c.x, P[i].y - c.y) < 8 && C.overlap({ x: c.x, y: c.y, c: Math.cos(c.th), s: Math.sin(c.th), hl: 2.5, hw: 1.05 }, C.box(P[i], .2))) return true; return false; }
    // ---------- 가상 주행 한 번 ----------
    const X = new Float64Array(IN), Hh = new Float64Array(HID), O = new Float64Array(OUT), DT = .05;
    function run(w, t, strict = 1) {
      const P = t.P, q0 = P[t.a], r = C.rng(t.seed), e = { x: q0.x - Math.sin(q0.th) * t.dx, y: q0.y + Math.cos(q0.th) * t.dx, th: q0.th + t.dt, v: t.v, a: 0, steer: Math.atan(q0.k * CAR.wb), i: t.a, lat: 0, he: 0, gate: 1e9 }, s = { x: 0, y: 0, th: 0 };
      const M = t.peds.map(m => ({ ...m, on: false, see: { x: 0, y: 0, vx: 0, vy: 0 } })), K = t.cars.map(c => ({ ...c, on: !c.late, th: c.th || 0, see: { car: true, hl: c.hl, hw: c.hw, vx: 0, vy: 0, x: c.x || 0, y: c.y || 0, th: c.th || 0 } })), G = t.gates.map(g => ({ ...g })), list = [], put = c => { const q = P[clamp(Math.floor(c.s), 0, P.length - 1)], u = c.see; u.x = q.x - Math.sin(q.th) * c.off; u.y = q.y + Math.cos(q.th) * c.off; u.th = q.th; u.vx = c.v * Math.cos(q.th); u.vy = c.v * Math.sin(q.th); }; for (const c of K) if (!c.side) put(c);
      // 시작하자마자 피할 수 없는 문제는 처음 속도를 낮춘다
      if (HW && t.gates.length) e.v = Math.min(e.v, Math.sqrt(Math.max(0, (t.gates[0].i - t.a - F - 5) * 3)));
      let free = 1e9; for (const g of G) if (g.i > t.a) free = Math.min(free, (g.i - t.a) * DS - F - 1); for (const c of K) if (!c.side && !c.ghost && c.on) free = Math.min(free, (c.s - t.a) * DS - c.hl - F - 2 + c.v * c.v / 8); for (const m of M) if (m.at < t.a) free = Math.min(free, 1e9); e.v = Math.min(e.v, Math.sqrt(Math.max(0, free) * 4), q0.u);
      const len = (t.b - t.a) * DS; let ideal = 0; for (let i = t.a; i < t.b; i++) ideal += DS / Math.max(2, P[i].u); const cap = 12 + ideal * 1.7 + G.reduce((q, g) => q + g.t, 0) + K.reduce((q, c) => q + (c.hold || 0) + (c.side ? 0 : 6), HW ? 20 : 0) + M.length * 2;
      let T = 0, res = 'slow', dev = 0, far = 0, n = 0, run_ = 0, jerk = 0, over = 0, pa = 0, hitV = 0, wait = 0, tail = 0, nl = 0;
      for (; T < cap; T += 2 * DT) {
        s.x = e.x + (nl = nl * .9 + (r() - .5) * .03); s.y = e.y + nl * .7; s.th = e.th + (r() - .5) * .006; track(e, P, s); if (e.i >= t.b) { res = 'ok'; break; } if (Math.abs(e.lat) > 1.7 || Math.abs(e.he) > 1) { res = 'lost'; break; }
        e.gate = 1e9; for (const g of G) if (T < g.t || g.back && T > g.t + 4 && T < g.t + 9 && (g.i - e.i) * DS - F > e.v * e.v / 5 + 1) { if (g.i > e.i + 5 || g.near) { e.gate = Math.min(e.gate, g.i); g.near = 1; } }
        list.length = 0;
        for (const m of M) { if (!m.on && m.left > 0 && e.i >= m.at) m.on = true; if (m.left <= 0) m.on = false; if (m.on || m.left > 0) { const mv = !m.on || m.stop > 0 && m.left < m.stop && m.hold > 0 ? 0 : m.sp, u = m.see; u.x = m.x + (r() - .5) * .15; u.y = m.y + (r() - .5) * .15; u.vx = m.nx * mv + (r() - .5) * .25; u.vy = m.ny * mv + (r() - .5) * .25; list.push(u); } }
        for (const c of K) { if (c.late && !c.on && e.i >= c.late) { c.on = c.s > e.i + 18; if (HW && c.on) c.v = Math.max(5, Math.min(c.v, e.v * 1.02)); } if (c.on && !c.gone) { if (!c.side) { const go = (T < c.stop || T > c.stop + c.hold ? Math.min(c.sp, P[clamp(Math.floor(c.s), 0, P.length - 1)].u) : c.low || 0); c.v += clamp(go - c.v, c.hard ? (HW ? -.55 : -.7) : -.3, HW ? .12 : .18); if (c.cut) { c.off = c.cut; c.cut -= Math.sign(c.cut) * Math.min(Math.abs(c.cut), .11); } c.s += c.v * 2 * DT / DS; if (c.s > c.out || c.s >= P.length - 2) { c.gone = 1; continue; } put(c); } list.push(c.see); } }
        sense(e, P, s, list, X); forward(w, X, Hh, O);
        for (let k = 0; k < 2; k++) { act(e, O, DT); roll(e, DT); for (const m of M) if (m.on && m.left > 0) { if (m.stop > 0 && m.left < m.stop && m.hold > 0) m.hold -= DT; else { const nx = m.x + m.nx * m.sp * DT, ny = m.y + m.ny * m.sp * DT; if (e.v > .4 || C.distBox(nx, ny, C.box(e)) > .5) { m.x = nx; m.y = ny; m.left -= m.sp * DT; } else { m.left = 0; } } } }
        const b = C.box(e); if (M.some(m => m.on && m.left > 0 && C.distBox(m.x, m.y, b) < .25)) { res = 'person'; hitV = e.v; break; }
        if (HW) for (const c of K) if (c.s < e.i - 3 && Math.abs(c.off) < 2.2) c.gone = 1;
        if (K.some(c => c.on && !c.gone && C.overlap(b, { x: c.see.x, y: c.see.y, c: Math.cos(c.see.th), s: Math.sin(c.see.th), hl: c.hl, hw: c.hw }))) { res = 'crash'; hitV = e.v; break; }
        if (e.gate < 1e9) run_ = Math.max(run_, (e.i - e.gate) * DS + F); dev += Math.min(1, Math.abs(e.lat)); far = Math.max(far, Math.abs(e.lat) - .15); jerk += Math.abs(e.a - pa) + (HW ? Math.max(0, -e.a - 2.6) * .8 : 0); pa = e.a; over += Math.max(0, e.v - P[e.i].u - (HW ? .8 : .4)); n++; if (e.gap < GM && e.v > 2) tail += Math.max(0, (HW ? 1.5 : .9) - e.gap / e.v);
        if (e.v < .5 && ((e.gate - e.i) * DS - F < 3.5 || e.gap < 6 || e.seen && e.seen.on && e.seen.d < 7)) wait += 2 * DT;
      }
      const go = Math.min(1, (e.i - t.a) / (t.b - t.a)), score = go * 1.3 + (res === 'ok' ? 1.7 : 0) - (res === 'person' ? 1.8 + hitV * .12 : res === 'crash' ? 1.1 + hitV * .1 : res === 'lost' ? .9 : res === 'slow' ? .6 : 0) - 1.5 * Math.min(1.8, Math.max(0, run_ + .1)) - 1.1 * dev / Math.max(1, n) - 1.1 * strict * Math.min(1, far) - .35 * (T - wait * .85) / cap - .12 * strict * jerk / Math.max(1, n) - .5 * over / Math.max(1, n) - .25 * tail / Math.max(1, n);
      return { score, res, T, len: go * len, dev: dev / Math.max(1, n), run: run_, hitV };
    }
    // ---------- 진화 전략 ----------
    class Trainer {
      constructor(pool, w, seed = 1) { this.r = C.rng(seed); this.w = w ? Float64Array.from(w) : zero(); this.avg = this.w.slice(); this.gen = 0; this.m = zero(); this.v = zero(); this.k = 0; this.sigma = .2; this.lr = .05; this.pairs = 24; this.each = 12; this.pool = pool; this.hard = []; this.exam = []; this.total = { runs: 0, person: 0, crash: 0, km: 0 }; }
      addHard(h) { this.hard.push(h); if (this.hard.length > 10) this.hard.shift(); }
      pick() { const r = this.r, busy = Math.min(1, .15 + this.gen / 260); if (this.hard.length && r() < .2) { const h = this.hard[Math.floor(r() * this.hard.length)], t = task({ P: h.P, stop: [] }, r, busy); t.a = Math.max(2, h.i - 60 - Math.floor(r() * 50)); t.b = Math.min(h.P.length - 6, h.i + 70); t.v = Math.min(t.v, h.P[t.a].u); t.cars = []; t.gates = []; t.peds = h.ped ? [{ ...h.ped, sp: h.ped.sp * (.8 + r() * .4), at: h.ped.at + Math.floor((r() - .5) * 20) }] : []; if (t.b - t.a > 40) return t; } return task(this.pool[Math.floor(r() * this.pool.length)], r, busy); }
      ask() { const r = this.r; this.tasks = Array.from({ length: this.each }, () => this.pick()); this.eps = Array.from({ length: this.pairs }, () => { const d = zero(); for (let k = 0; k < N; k++) d[k] = C.gauss(r); return d; }); return this.tasks; }
      get strict() { return clamp((this.gen - 120) / 300, 0, 1); }
      eval1(i, sg, tasks) { const t = zero(), d = this.eps[i]; for (let k = 0; k < N; k++) t[k] = this.w[k] + sg * this.sigma * d[k]; let q = 0; for (const a of tasks) { const o = run(t, a, this.strict); q += o.score; this.count(o); } return q / tasks.length; }
      tell(sc) {
        const { w, eps, pairs: n } = this, ord = [...sc.keys()].sort((a, b) => sc[a] - sc[b]), rank = new Float64Array(2 * n); ord.forEach((i, j) => rank[i] = j / (2 * n - 1) - .5); this.k++; // 순위만 쓴다
        for (let k = 0; k < N; k++) { let g = 0; for (let i = 0; i < n; i++) g += (rank[2 * i] - rank[2 * i + 1]) * eps[i][k]; g = g / (n * this.sigma) - .002 * w[k]; this.m[k] = .9 * this.m[k] + .1 * g; this.v[k] = .99 * this.v[k] + .01 * g * g; w[k] += this.lr * (this.m[k] / (1 - .9 ** this.k)) / (Math.sqrt(this.v[k] / (1 - .99 ** this.k)) + 1e-8); }
        this.gen++; const f = Math.min(.95, 1 - 1 / (1 + this.gen * .3)); for (let k = 0; k < N; k++) this.avg[k] = f * this.avg[k] + (1 - f) * w[k]; this.sigma = Math.max(.05, this.sigma * .9985); this.lr = Math.max(.008, this.lr * .998);
      }
      step() { this.ask(); const sc = new Float64Array(2 * this.pairs); for (let i = 0; i < this.pairs; i++) { sc[2 * i] = this.eval1(i, 1, this.tasks); sc[2 * i + 1] = this.eval1(i, -1, this.tasks); } this.tell(sc); }
      count(o) { const t = this.total; t.runs++; t.km += o.len / 1000; if (o.res === 'person') t.person++; if (o.res === 'crash') t.crash++; }
      test(n = 48) { if (!this.exam.length) { const r = C.rng(9091), P = this.held && this.held.length ? this.held : this.pool; for (let i = 0; i < n; i++) this.exam.push(task(P[Math.floor(r() * P.length)], r, 1)); } return grade(this.avg, this.exam); }
    }
    function grade(w, ts) { const c = { ok: 0, person: 0, crash: 0, lost: 0, slow: 0, red: 0 }; let km = 0, dev = 0; for (const t of ts) { const o = run(w, t); c[o.res]++; km += o.len / 1000; dev += o.dev; if (o.run > 1.2) c.red++; } return { n: ts.length, ...c, km, dev: dev / ts.length }; }
    return { make, GM, IN, HID, OUT, N, NAMES, zero, forward, track, sense, act, roll, Driver, Trainer, route, task, run, grade };
  };
  // ---------- 웹 워커: 화면을 막지 않고 뒤에서 학습한다 ----------
  const worker = function () {
    const B = self.Brain; let t = null, on = true, fast = false, last = 0, exam = 0, best = null; const send = (type, o) => postMessage({ type, gen: t.gen, total: t.total, ...o });
    onmessage = ev => { const m = ev.data; if (m.type === 'init') { t = new B.Trainer(m.pool, m.w, m.seed); t.held = m.held; if (m.gen) { t.gen = m.gen; t.sigma = .06; t.lr = .01; } exam = 0; } if (!t) return; if (m.type === 'hard') t.addHard(m.h); if (m.type === 'set') { if ('on' in m) on = m.on; if ('fast' in m) fast = m.fast; } };
    const loop = () => { let rest = 60; const t0 = performance.now(); if (t && on) { if (exam === 0) { exam = 1; send('exam', { g: t.test(), w: t.avg }); } else { t.step(); exam++; if (exam > (t.gen < 60 ? 6 : 15)) { exam = 1; send('exam', { g: t.test(), w: t.avg }); } else if (performance.now() - last > 400) { last = performance.now(); send('tick', { w: t.avg }); } rest = fast ? 0 : Math.min(400, (performance.now() - t0) * 2.2); } } setTimeout(loop, rest); }; loop();
  };
  if (root.RC && typeof Worker !== 'undefined') root.startLearner = (on, hw) => { const w = new Worker(URL.createObjectURL(new Blob([`self.RC=(${RC.src})(${hw ? '{hw:true}' : ''});self.Brain=(${make})(self.RC);(${worker})();`], { type: 'text/javascript' }))); w.onmessage = e => on(e.data); return w; };
  if (typeof module !== 'undefined' && module.exports) module.exports = make(require('./core.js')); else root.Brain = make(root.RC);
})(typeof self !== 'undefined' ? self : this);
