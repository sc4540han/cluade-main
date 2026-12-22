/* 신경망 운전자와 학습기. 정답 주행을 보여 주지 않고, 가상 주행의 점수만으로 가중치를 고친다(진화 전략, ES).
   화면의 차와 훈련용 차가 같은 입력, 같은 조작 한계, 같은 신경망을 쓴다. 웹 워커에서도 돌도록 함수 하나로 묶었다. */
(function (root) {
  'use strict';
  const make = function (C) {
    const { CAR, DS, KMAX, clamp, wrap } = C, IN = 24, HID = 20, OUT = 2, VMAX = 4, VPARK = 1.4, N = (IN + 1) * HID + (HID + 1) * OUT;
    const NAMES = ['좌우 이탈', '각도 이탈', '속도', '핸들', '전진·후진', '지금 굽이', '0.5 m 앞', '1.2 m 앞', '2.5 m 앞', '4.5 m 앞', '정지선(가까이)', '정지선(멀리)', '주차 구간', '움직이는 것', '그까지 거리', '좌우 위치', '다가오는 속도', '부딪칠 때까지', '진로 위', '전환까지', '미세 이탈', '끝 구간', '핸들 덜 돌아감', '이탈 크기'];
    const zero = () => new Float64Array(N);
    function forward(w, x, h, o) {
      let k = 0;
      for (let j = 0; j < HID; j++) { let s = w[k++]; for (let i = 0; i < IN; i++) s += w[k++] * x[i]; h[j] = Math.tanh(s); }
      for (let j = 0; j < OUT; j++) { let s = w[k++]; for (let i = 0; i < HID; i++) s += w[k++] * h[i]; o[j] = s; }
      return o;
    }
    // 경로에서 지금 어디쯤인지 찾고, 정지선에 서면 기어(전진·후진)를 바꾼다. 끝이면 true
    function track(e, P, s) {
      let b = e.i, bd = Infinity; for (let i = e.i; i < Math.min(P.length, e.i + 14); i++) { const d = (P[i].x - s.x) ** 2 + (P[i].y - s.y) ** 2; if (d < bd) { bd = d; b = i; } if (P[i].end) break; }
      e.i = b; let q = P[b]; const along = ((s.x - q.x) * Math.cos(q.th) + (s.y - q.y) * Math.sin(q.th)) * q.dir; e.past = q.end ? along : 0;
      if (q.end && along > (b === P.length - 1 ? -.07 : -.16) && Math.abs(e.v) < .12) { if (b === P.length - 1) return true; e.i = b + 1; q = P[e.i]; }
      e.dir = q.dir; e.lat = -(s.x - q.x) * Math.sin(q.th) + (s.y - q.y) * Math.cos(q.th); e.he = wrap(s.th - q.th); return false;
    }
    // 추적한 물체(사람은 한 점, 차는 둘레의 여덟 점) 가운데 앞길에 가장 위험한 하나를 신경망에 보여 준다
    const CARP = [[1, 1], [1, 0], [1, -1], [0, 1], [0, -1], [-1, 1], [-1, 0], [-1, -1]], Q = { x: 0, y: 0, vx: 0, vy: 0 }, F = new Float64Array(6);
    // 차체가 앞으로 쓸고 지나갈 자리에 물체가 (1.8초 뒤까지) 처음 닿는 곳까지의 거리. 회전할 때 바깥으로 나가는 모서리와 차 옆면도 본다
    const REACH = 70, bx = q => q.bx || (q.bx = C.box(q));
    function touch(P, i0, m) {
      const n = Math.min(P.length, i0 + REACH), mv = Math.hypot(m.vx, m.vy) > .3, z = m.car ? C.box(m, .2) : null, x1 = m.x + m.vx * 1.8, y1 = m.y + m.vy * 1.8;
      for (let i = i0; i < n; i += 3) {
        const b = bx(P[i]); if (z) { if (Math.abs(z.x - b.x) < 5.5 && Math.abs(z.y - b.y) < 5.5 && C.overlap(z, b)) return (i - i0) * DS; }
        else if (!mv) { if (Math.abs(m.x - b.x) < 3 && Math.abs(m.y - b.y) < 3 && C.distBox(m.x, m.y, b) < .36) return (i - i0) * DS; }
        else if (b.x > Math.min(m.x, x1) - 3 && b.x < Math.max(m.x, x1) + 3 && b.y > Math.min(m.y, y1) - 3 && b.y < Math.max(m.y, y1) + 3) for (let t = 0; t < 2; t += .6) if (C.distBox(m.x + m.vx * t, m.y + m.vy * t, b) < .5) return (i - i0) * DS;
        if (P[i].end) break;
      }
      return Infinity;
    }
    function sense(e, P, s, list, x) {
      const q = P[e.i], at = d => { let j = e.i; const t = Math.min(P.length - 1, e.i + d); while (j < t && !P[j].end) j++; return P[j].k / KMAX; }; let j = e.i; while (!P[j].end && j - e.i < 90) j++;
      const gate = e.gate === undefined ? Infinity : e.gate, rem = Math.max(0, Math.min((gate - e.i) * DS - .2, (j - e.i) * DS - (P[e.i].end ? e.past : 0))), v = e.v * q.dir; // 기어를 바꿀 곳과 관제가 멈추라고 한 곳 중 가까운 쪽
      x[0] = clamp(e.lat * 5, -2, 2); x[1] = clamp(e.he * 6 * q.dir, -2, 2); x[2] = v / 2; x[3] = e.steer / CAR.maxSteer; x[4] = q.dir;
      x[5] = q.k / KMAX; x[6] = at(5); x[7] = at(12); x[8] = at(25); x[9] = at(45);
      x[10] = 1 - Math.min(1, rem / 1); x[11] = 1 - Math.min(1, rem / 5); x[12] = q.tag === 'park' ? 1 : 0;
      x[13] = x[14] = x[15] = x[16] = x[17] = x[18] = 0;
      let top = 0; e.seen = null; for (const m of list) {
        const far = Math.hypot(m.x - s.x, m.y - s.y); if (far > 14) continue; const hit = touch(P, e.i, m), way = 1 - Math.min(1, hit / 7), n = m.car ? 8 : 1, c = m.car ? Math.cos(m.th) : 0, z = m.car ? Math.sin(m.th) : 0;
        for (let k = 0; k < n; k++) {
          Q.x = m.x; Q.y = m.y; if (m.car) { const a = 1.3 + CARP[k][0] * 2.2, b = CARP[k][1] * .9; Q.x += c * a - z * b; Q.y += z * a + c * b; }
          let bd = Infinity, bi = e.i; for (let i = e.i; i < Math.min(P.length, e.i + 110); i += 3) { const d = (P[i].x - Q.x) ** 2 + (P[i].y - Q.y) ** 2; if (d < bd) { bd = d; bi = i; } if (P[i].end) break; }
          const p = P[bi], cs = Math.cos(p.th), sn = Math.sin(p.th), lat = -(Q.x - p.x) * sn + (Q.y - p.y) * cs, along = ((Q.x - p.x) * cs + (Q.y - p.y) * sn) * p.dir, lv = -m.vx * sn + m.vy * cs;
          const d = (bi - e.i) * DS + along - (q.dir > 0 ? CAR.front : CAR.rear); if (d <= (way > 0 ? -4.6 : -.3) || Math.abs(lat) >= 6) continue; // 범퍼에서 물체까지
          const sg = Math.sign(lat) || 1, side = Math.abs(lat), into = -sg * lv, near = 1 - Math.min(1, Math.max(0, d) / 9); F[0] = 1; F[1] = near; F[2] = 1 - Math.min(1, side / 3); F[3] = clamp(into, -1.5, 1.5); F[4] = way > 0 ? 1 - Math.min(1, hit / (Math.max(.3, v) * 3)) : 0; F[5] = way;
          const w = F[5] * 3 + near * .6 + F[2] * .3 + .01; if (w > top) { top = w; for (let u = 0; u < 6; u++) x[13 + u] = F[u]; e.seen = { car: !!m.car, near: F[5] > 0, d, x: Q.x, y: Q.y }; }
        }
      }
      x[19] = clamp(v - Math.sqrt(2.4 * rem), -2, 2); // 지금 속도와 정지선에 설 수 있는 속도의 차이
      x[20] = clamp(e.lat * 20, -1, 1); x[21] = P[j].end && j === P.length - 1 ? 1 : 0; x[22] = Math.min(2, Math.abs(Math.atan(q.k * CAR.wb) - e.steer) * 5); x[23] = Math.min(2, Math.abs(e.lat) * 8 + Math.abs(e.he) * 4); return x;
    }
    function act(e, o, dt, park) { // 조향 1.2 rad/s, 가속 1.2 m/s², 제동 최대 5 m/s², 주차 구간은 시속 5 km 이하
      e.steer += clamp(Math.atan(clamp(o[0], -1, 1) * KMAX * CAR.wb) - e.steer, -1.2 * dt, 1.2 * dt);
      const goal = Math.min(park ? VPARK : VMAX, VMAX * clamp(o[1] * .5 + .4, 0, 1)) * e.dir, lim = (Math.abs(goal) < Math.abs(e.v) || goal * e.v < 0 ? 5 : 1.2) * dt; e.v += clamp(goal - e.v, -lim, lim);
    }
    const roll = (e, dt) => { const w = e.v * Math.tan(e.steer) / CAR.wb, t = e.th + w * dt / 2; e.x += e.v * dt * Math.cos(t); e.y += e.v * dt * Math.sin(t); e.th = wrap(e.th + w * dt); };
    // 화면 속 시뮬레이션에서 부르는 운전자
    class Driver {
      constructor(w) { this.w = w || zero(); this.x = new Float64Array(IN); this.h = new Float64Array(HID); this.o = new Float64Array(OUT); }
      drive(e, dt, list) { const P = e.plan.path; if (track(e, P, e.est)) { if (Math.abs(e.v) > .02) { e.v *= .5; return false; } e.v = 0; return true; } e.stage = P[e.i].tag; if (e.tick % 2 === 1 || !e.oo) { sense(e, P, e.est, list, this.x); forward(this.w, this.x, this.h, this.o); e.oo = [this.o[0], this.o[1]]; } act(e, e.oo, dt, e.stage === 'park'); return false; }
    }

    // ---------- 훈련 문제 만들기 ----------
    const flag = P => { for (let i = 0; i < P.length; i++) { const n = P[i + 1]; P[i].end = !n || n.dir !== P[i].dir; } return P; };
    function route(p, r) {
      const L = C.makeLayout(p); if (!L.n) return null; const fill = .35 + r() * .6, s = L.stalls[Math.floor(r() * L.stalls.length)], obs = L.pillars.slice();
      for (const t of L.stalls) if (t !== s && r() < (Math.abs(t.id - s.id) === 1 ? .85 : fill)) obs.push(C.box(C.parkedBox(t, p.rearIn !== false, r)));
      const o = { rearIn: p.rearIn !== false, margin: .07, maxNodes: 5000 }, out = r() < .25, plan = out ? C.planOut(L, obs, s, C.stallPose(s, o.rearIn), o) : C.planIn(L, obs, s, o); if (!plan) return null;
      const P = flag(plan.path.map(q => ({ x: q.x, y: q.y, th: q.th, k: q.k, dir: q.dir, tag: q.tag }))); return prep({ L, P, obs, out });
    }
    function prep(R) { // 경로 1 m마다 가까운 장애물만 추려 둔다
      R.ends = []; R.P.forEach((q, i) => q.end && R.ends.push(i)); R.near = []; for (let i = 0; i < R.P.length; i += 10) { const q = R.P[i]; R.near.push(R.obs.filter(o => Math.hypot(o.x - q.x, o.y - q.y) < 7.5)); } return R;
    }
    function task(R, r, full, busy = 1) { // busy: 붐비는 정도. 초보일 때는 한산하게 시작한다
      // 경로의 한 토막 + 출발 오차 + 보행자
      const n = R.P.length, u = r(); let a = 0, b = n;
      if (!full && u < .6) { const z = R.ends[Math.floor(r() * R.ends.length)], k = R.ends.indexOf(z); a = Math.max(0, z - 4 - Math.floor(r() * r() * 110)); if (k) a = Math.max(a, R.ends[k - 1] + 1); b = Math.min(n, (R.ends[k + 1 + Math.floor(r() * 2)] || n - 1) + 1, z + 200); } // 정지선 근처: 멈추고 기어를 바꾸는 연습
      else if (!full) { a = Math.floor(r() * Math.max(1, n - 60)); b = Math.min(n, a + 260); }
      const t = { R, a, b, dx: (r() - .5) * .1, dy: (r() - .5) * .1, dt: (r() - .5) * .04, ex: C.gauss(r) * .012, ey: C.gauss(r) * .012, et: C.gauss(r) * .003, v: full ? 0 : r() * 2.4, ped: null, peds: [], cars: [], gates: [], seed: r() * 1e9 };
      const spot = () => { const j = a + 45 + Math.floor(r() * Math.max(1, b - a - 50)); return j < n && R.P[j].tag === 'drive' && R.P[j].y < R.L.H - 1 ? j : -1; };
      if (r() < .6) { const j = spot(); if (j > 0) t.peds.push(t.ped = person(R, j, r)); }
      for (let k = 0; k < 2; k++) if (r() < .4 * busy) t.peds.push(roam(R, a + 8 + Math.floor(r() * Math.max(1, b - a - 10)), r));
      dress(t, r, r() < .45 * busy, r() < .3 * busy, r() < .35 * busy, busy); return t;
    }
    // 배경: 길가를 걷는 사람, 앞서가는 차, 관제가 잠시 막아 둔 구간
    function dress(t, r, walkers, lead, hold, busy = 1) {
      const { R, a, b } = t, n = R.P.length;
      if (walkers) for (let k = 0; k < 1 + r() * 4; k++) { const j = Math.min(n - 1, a + Math.floor(r() * (b - a))), q = R.P[j], g = r() < .5 ? 1 : -1, o = 1.42 + r() * .8, d = r() < .5 ? 1 : -1; const sp = r() < .3 ? 0 : .8 + r() * .7, px = q.x - Math.sin(q.th) * o * g, py = q.y + Math.cos(q.th) * o * g; let ok = q.tag === 'drive'; if (!sp) for (let i = a; i < b && ok; i += 4) if (C.distBox(px, py, C.box(R.P[i])) < .5) ok = false; // 피할 수 없는 자리에 선 사람은 문제에서 뺀다
        if (ok) t.peds.push({ x: px, y: py, nx: Math.cos(q.th) * d, ny: Math.sin(q.th) * d, left: 12, w2: 12, sp, at: -1, stop: -1, hold: 0 }); }
      if (lead && R.P[a].tag === 'drive') { const g = 85 + Math.floor(r() * 40); let j = a + g; if (j + 20 < n && R.P[j].dir > 0 && R.P[j].tag === 'drive') t.cars.push({ s: j, v: 0, sp: 1.2 + r() * 1.8, stop: 1 + r() * 6, hold: r() < .6 ? 1 + r() * 5 : 0, end: j + 60 + r() * 160 }); }
      if (r() < .35 * busy) { const j = Math.min(n - 1, a + 10 + Math.floor(r() * (b - a))), q = R.P[j], g = r() < .5 ? 1 : -1, o = 2.05 + r() * .9, th = q.th + (r() < .5 ? Math.PI : 0) + (r() - .5) * .3, l = (r() - .5) * 3, c = { x: q.x - Math.sin(q.th) * o * g + Math.cos(q.th) * l, y: q.y + Math.cos(q.th) * o * g + Math.sin(q.th) * l, th }, z = C.box(c); let ok = true; for (let i = a; i < b && ok; i += 3) if (C.overlap(z, C.box(R.P[i], .2))) ok = false; if (ok) t.side = { z, see: { car: true, vx: 0, vy: 0, ...c } }; } // 옆에 비켜 선 차: 지나가도 된다
      if (hold) { const j = a + 25 + Math.floor(r() * 120); if (j < b - 5 && R.P[j].tag === 'drive') t.gates.push({ i: j, t: 2 + r() * 9 }); }
    }
    function person(R, j, r) { const q = R.P[j], sg = r() < .5 ? 1 : -1, nx = -Math.sin(q.th) * sg, ny = Math.cos(q.th) * sg, w = R.L.aisle / 2 - .3; return { x: q.x - nx * w, y: q.y - ny * w, nx, ny, left: 2 * w, w2: 2 * w, sp: .8 + r() * .9, at: j - 40 - Math.floor(r() * 55), stop: r() < .3 ? w * (.4 + r() * 1.2) : -1, hold: 1 + r() * 3 }; }

    // 차가 가까이 왔을 때 아무 방향으로나 걷기 시작하는 사람. 주차 구간에도 나온다
    function roam(R, j, r) { const q = R.P[Math.min(R.P.length - 1, j)], g = r() < .5 ? 1 : -1, o = 1.7 + r() * 1.6, l = r() * 5 - 1, u = q.th - g * Math.PI / 2 + (r() - .5) * 2.6, w = 1.5 + r() * 4; return { x: q.x - Math.sin(q.th) * o * g + Math.cos(q.th) * l, y: q.y + Math.cos(q.th) * o * g + Math.sin(q.th) * l, nx: Math.cos(u), ny: Math.sin(u), left: w, w2: w, sp: .6 + r() * .9, at: Math.max(0, j - Math.floor(r() * 60)), stop: r() < .4 ? w * r() : -1, hold: 1 + r() * 3 }; }

    // ---------- 가상 주행 한 번 ----------
    const X = new Float64Array(IN), Hh = new Float64Array(HID), O = new Float64Array(OUT), DT = .05;
    function run(w, t, strict = 1) { // strict: 정밀도 요구. 초보일 때는 낮추고 세대가 오르면 높인다
      const R = t.R, P = R.P, q0 = P[t.a], e = { x: q0.x + t.dx, y: q0.y + t.dy, th: q0.th + t.dt, v: 0, steer: Math.atan(q0.k * CAR.wb), i: t.a, dir: q0.dir, lat: 0, he: 0, past: 0, gate: Infinity, seen: null }, s = { x: 0, y: 0, th: 0 }, r = C.rng(t.seed), M = (t.peds || (t.ped ? [t.ped] : [])).map(m => ({ ...m, on: false, see: { x: 0, y: 0, vx: 0, vy: 0 } })), K = (t.cars || []).map(c => ({ ...c, see: { car: true, x: 0, y: 0, vx: 0, vy: 0, th: 0 }, b: null })), gates = t.gates || [], list = [];
      let j = t.a; while (!P[j].end && j < t.a + 60) j++; for (const g of gates) j = Math.min(j, g.i); for (const c of K) j = Math.min(j, Math.max(t.a, c.s - 60)); e.v = Math.min(t.v, Math.sqrt(Math.max(0, (j - t.a) * DS - .3) * 2), q0.tag === 'park' ? .8 : 4, Math.abs(q0.k) > .05 ? 1.8 : 4) * q0.dir;
      const len = (t.b - t.a) * DS, cap = 10 + len / .7 + gates.reduce((q, g) => q + g.t, 0) + K.reduce((q, c) => q + c.hold + 4, 0); let T = 0, res = 'slow', dev = 0, far = 0, n = 0, hitV = 0, over = 0, wait = 0, run_ = 0;
      for (; T < cap; T += 2 * DT) {
        s.x = e.x + t.ex; s.y = e.y + t.ey; s.th = e.th + t.et;
        if (track(e, P, s)) { res = 'ok'; break; } if (t.b < P.length && e.i >= t.b) { res = 'ok'; break; }
        if (Math.abs(e.lat) > .9 || Math.abs(e.he) > .8 || e.past > .8) { res = 'lost'; break; }
        list.length = 0; e.gate = Infinity; for (const g of gates) if (T < g.t) e.gate = Math.min(e.gate, g.i);
        for (const m of M) { if (!m.on && m.left > 0 && e.i >= m.at) m.on = true; if (m.on && m.left <= 0) m.on = false; if (m.on && Math.hypot(m.x - e.x, m.y - e.y) < 13) { const mv = m.stop > 0 && m.left < m.stop && m.hold > 0 ? 0 : m.sp, u = m.see; u.x = m.x + (r() - .5) * .15; u.y = m.y + (r() - .5) * .15; u.vx = m.nx * mv + (r() - .5) * .3; u.vy = m.ny * mv + (r() - .5) * .3; list.push(u); } }
        if (t.side) list.push(t.side.see);
        for (const c of K) if (c.b !== 0) { // 앞차: 가다가 섰다가 다시 간다
          const go = T < c.stop || T > c.stop + c.hold ? c.sp : 0; c.v += clamp(go - c.v, -.25, .12); c.s += c.v * 2 * DT / DS; if (c.s > c.end || c.s >= P.length - 1 || P[Math.floor(c.s)].tag === 'park' || P[Math.floor(c.s)].dir < 0) { c.b = 0; continue; }
          const q = P[Math.floor(c.s)], u = c.see; c.b = C.box(q); u.x = q.x + (r() - .5) * .1; u.y = q.y + (r() - .5) * .1; u.th = q.th; u.vx = c.v * Math.cos(q.th); u.vy = c.v * Math.sin(q.th); list.push(u); }
        sense(e, P, s, list, X); forward(w, X, Hh, O);
        for (let k = 0; k < 2; k++) {
          act(e, O, DT, P[e.i].tag === 'park'); roll(e, DT);
          for (const m of M) if (m.on && m.left > 0) { if (m.stop > 0 && m.left < m.stop && m.hold > 0) m.hold -= DT; else { const nx = m.x + m.nx * m.sp * DT, ny = m.y + m.ny * m.sp * DT; if (Math.abs(e.v) > .3 && m.at >= 0 || C.distBox(nx, ny, C.box(e)) > .6) { m.x = nx; m.y = ny; m.left -= m.sp * DT; } else if ((m.stuck = (m.stuck || 0) + DT) > 1.5) { m.stuck = 0; m.nx = -m.nx; m.ny = -m.ny; m.left = m.w2 - m.left; } } }
        }
        const b = C.box(e); if (M.some(m => m.on && m.left > 0 && C.distBox(m.x, m.y, b) < .25)) { res = 'person'; hitV = Math.abs(e.v); break; }
        if (t.side && C.overlap(b, t.side.z) || K.some(c => c.b && C.overlap(b, c.b))) { res = 'crash'; break; }
        if (e.gate < Infinity) run_ = Math.max(run_, (e.i - e.gate) * DS); // 멈추라고 한 곳을 지나친 거리
        let bad = !C.inside(R.L, b); if (!bad) for (const o of R.near[Math.min(R.near.length - 1, Math.round(e.i / 10))]) if (C.overlap(b, o)) { bad = true; break; } if (bad) { res = 'crash'; break; }
        dev += Math.min(1, Math.abs(e.lat)); far = Math.max(far, Math.max(Math.abs(e.lat), Math.abs(e.lat + 3.5 * Math.sin(e.he))) - .04); // 앞 범퍼까지 본 최대 이탈
        n++; if (P[e.i].end && Math.abs(e.v) > .3) over = Math.max(over, Math.abs(e.v)); // 정지선을 지나칠 때의 속도
        if (Math.abs(e.v) < .3 && (e.seen && e.seen.near || (e.gate - e.i) * DS < 1)) wait += 2 * DT;
      }
      const go = Math.min(1, (e.i - t.a) / Math.max(1, t.b - 1 - t.a));
      // 점수: 간 거리, 완주, 사고 벌점, 경로 이탈, 걸린 시간
      const score = go * 1.2 + (res === 'ok' ? 1.8 : 0) - (res === 'person' ? 1.6 + hitV * .25 : res === 'crash' || res === 'lost' ? .8 + Math.abs(e.v) * .3 : res === 'slow' ? .6 : 0) - over * .5 - .5 * Math.min(1.5, run_) - 1.5 * dev / Math.max(1, n) - 2 * strict * Math.min(.6, far) - .25 * (T - wait * .8) / cap;
      return { score, res, T, len: go * len, dev: dev / Math.max(1, n), end: res === 'ok' && t.b === P.length ? Math.abs(e.lat) : 0 };
    }

    // 사전 학습용: 크기와 주차 각도를 섞는다
    function mixed(p, r) { const angle = [90, 90, 90, 60, 45, 0][Math.floor(r() * 6)], rearIn = angle === 90 ? r() < .75 : !angle || r() < .35; return { ...p, angle, rearIn, W: 38 + r() * 34, H: 26 + r() * 26, stallW: 2.1 + r() * .5, aisle: (angle === 90 ? 4.6 : 4.2) + r() * 1.8 }; }

    // ---------- 진화 전략(ES) ----------
    class Trainer {
      constructor(p, w, seed = 1) { this.r = C.rng(seed); this.w = w ? Float64Array.from(w) : zero(); this.avg = this.w.slice(); this.gen = 0; this.m = zero(); this.v = zero(); this.k = 0; this.sigma = .2; this.lr = .05; this.pairs = 24; this.each = 12; this.total = { runs: 0, person: 0, crash: 0, km: 0 }; this.setLayout(p); }
      setLayout(p) { this.p = p; this.pool = []; this.hard = []; this.exam = []; this.want = 48; }
      feed(max) { for (let i = 0; i < max && this.pool.length < this.want; i++) { const R = route(this.p.mix ? mixed(this.p, this.r) : this.p, this.r); if (R) this.pool.push(R); } return this.pool.length; }
      addHard(h) { const R = prep(h.R); this.hard.push({ R, ped: h.ped, i: h.i }); if (this.hard.length > 12) this.hard.shift(); } // 화면에서 난 사고를 다시 푼다
      pick() {
        const r = this.r; if (this.hard.length && r() < .2) { const h = this.hard[Math.floor(r() * this.hard.length)], t = task(h.R, r); t.a = Math.max(0, h.i - 45 - Math.floor(r() * 50)); while (t.a > 0 && h.R.P[t.a - 1].dir !== h.R.P[t.a].dir) t.a--; t.b = Math.min(h.R.P.length, t.a + 260); t.cars = []; t.gates = []; t.side = null; t.ped = h.ped && { left: h.ped.w2, stop: -1, hold: 0, ...h.ped, sp: h.ped.sp * (.8 + r() * .4), at: h.ped.at + Math.floor((r() - .5) * 20) }; t.peds = t.ped ? [t.ped] : []; return t; }
        return task(this.pool[Math.floor(r() * this.pool.length)], r, false, Math.min(1, .15 + this.gen / 260));
      }
      step() {
        const { r, w } = this, n = this.pairs, tasks = Array.from({ length: this.each }, () => this.pick()), eps = [], sc = new Float64Array(2 * n), t = zero();
        for (let i = 0; i < n; i++) { const d = zero(); for (let k = 0; k < N; k++) d[k] = C.gauss(r); eps.push(d); for (const s of [0, 1]) { for (let k = 0; k < N; k++) t[k] = w[k] + (s ? -1 : 1) * this.sigma * d[k]; let q = 0; for (const a of tasks) { const o = run(t, a, this.strict == null ? Math.min(1, Math.max(0, (this.gen - 120) / 300)) : this.strict); q += o.score; this.count(o); } sc[2 * i + s] = q / tasks.length; } }
        const ord = [...sc.keys()].sort((a, b) => sc[a] - sc[b]), rank = new Float64Array(2 * n); ord.forEach((i, j) => rank[i] = j / (2 * n - 1) - .5); // 순위만 쓴다
        this.k++; for (let k = 0; k < N; k++) { let g = 0; for (let i = 0; i < n; i++) g += (rank[2 * i] - rank[2 * i + 1]) * eps[i][k]; g = g / (n * this.sigma) - .002 * w[k]; this.m[k] = .9 * this.m[k] + .1 * g; this.v[k] = .99 * this.v[k] + .01 * g * g; w[k] += this.lr * (this.m[k] / (1 - .9 ** this.k)) / (Math.sqrt(this.v[k] / (1 - .99 ** this.k)) + 1e-8); }
        this.gen++; const f = Math.min(.95, 1 - 1 / (1 + this.gen * .3)); for (let k = 0; k < N; k++) this.avg[k] = f * this.avg[k] + (1 - f) * w[k]; this.sigma = Math.max(.05, this.sigma * .9985); this.lr = Math.max(.01, this.lr * .998); let a = 0; for (const s of sc) a += s; return a / sc.length;
      }
      count(o) { const t = this.total; t.runs++; t.km += o.len / 1000; if (o.res === 'person') t.person++; if (o.res === 'crash') t.crash++; }
      // 시험: 훈련에 쓰지 않은 경로를 처음부터 끝까지. 문제는 고정이라 세대끼리 비교할 수 있다
      test(n = 48) { if (!this.exam.length) { const r = C.rng(9091); for (let g = 0; this.exam.length < n && g < n * 4; g++) { const R = route(this.p, r); if (!R) continue; const t = task(R, r, true); t.peds = []; t.cars = []; t.gates = []; if (this.exam.length % 2 === 0) { const c = R.P.map((q, i) => i).filter(i => i > 50 && R.P[i].tag === 'drive' && R.P[i].y < R.L.H - 1); if (c.length) t.peds.push(t.ped = person(R, c[Math.floor(r() * c.length)], r)); else t.ped = null; } else t.ped = null; if (this.exam.length % 5 === 2) t.peds.push(roam(R, 40 + Math.floor(r() * (R.P.length - 45)), r)); dress(t, r, this.exam.length % 3 === 0, this.exam.length % 4 === 1, this.exam.length % 3 === 1); this.exam.push(t); } } return grade(this.avg, this.exam); }
    }
    function grade(w, ts) { const c = { ok: 0, person: 0, crash: 0, lost: 0, slow: 0 }; let T = 0, end = 0, peds = 0; for (const t of ts) { const o = run(w, t); c[o.res]++; if (t.ped) peds++; if (o.res === 'ok') { T += o.T; end += o.end; } } return { n: ts.length, peds, ...c, T: c.ok ? T / c.ok : 0, end: c.ok ? end / c.ok : 0 }; }
    return { IN, HID, OUT, N, VMAX, NAMES, zero, forward, Driver, Trainer, route, run, grade, task, flag };
  };
  // ---------- 웹 워커: 화면을 막지 않고 뒤에서 계속 학습한다 ----------
  const worker = function () {
    const B = self.Brain; let t = null, born = 0, on = true, fast = false, extra = 0, calm = 0, last = 0, exam = 0, done = false;
    const send = (type, o) => postMessage({ type, gen: t.gen, total: t.total, ...o }), state = () => send('state', { on, done, hard: extra > 0 });
    onmessage = ev => {
      const m = ev.data;
      if (m.type === 'init') { t = new B.Trainer(m.p, m.w, m.seed); if (m.w) { t.gen = m.gen || 0; t.total = m.total || t.total; t.sigma = m.gen > 150 ? .08 : .15; t.lr = m.gen > 150 ? .015 : .04; } done = false; calm = 0; exam = 0; extra = 0; born = t.gen; state(); }
      if (!t) return;
      if (m.type === 'layout') { t.setLayout(m.p); born = t.gen; done = false; calm = 0; exam = 0; state(); }
      if (m.type === 'hard') { t.addHard(m.h); if (done) { extra = 40; done = false; } state(); }
      if (m.type === 'set') { if ('on' in m) on = m.on; if ('fast' in m) fast = m.fast; state(); }
    };
    const loop = () => {
      let rest = 60; const t0 = performance.now();
      if (t && on && !done) {
        if (t.pool.length < 16) { t.feed(2); rest = 0; }
        else if (exam === 0) { exam = 1; send('exam', { g: t.test(), w: t.avg }); }
        else {
          if (t.pool.length < t.want) t.feed(1); else if (t.gen % 60 === 0) t.pool.splice(0, 12);
          t.step(); exam++; if (extra && !--extra) calm = 3; const now = performance.now();
          if (exam > (t.gen < 60 ? 6 : 15)) { exam = 1; const g = t.test(), ok = g.ok === g.n; send('exam', { g, w: t.avg }); calm = ok ? calm + 1 : extra ? calm : 0; if (!extra && (calm >= 4 || t.gen - born > 1500 && g.ok / g.n > .9)) { done = true; state(); } }
          else if (now - last > 400) { last = now; send('tick', { w: t.avg }); }
          rest = fast ? 0 : Math.min(400, (now - t0) * 2.2);
        }
      }
      setTimeout(loop, rest);
    }; loop();
  };
  if (root.Core) root.startLearner = on => { const w = new Worker(URL.createObjectURL(new Blob([`(${root.Core.src})(self);self.Brain=(${make})(self.Core);(${worker})();`], { type: 'text/javascript' }))); w.onmessage = e => on(e.data); return w; };
  if (typeof module !== 'undefined' && module.exports) module.exports = make(require('./core.js')); else root.Brain = make(root.Core);
})(typeof self !== 'undefined' ? self : this);
