/* 주차장의 다른 움직임: 사람이 모는 차와 걸어 다니는 보행자.
   차끼리는 앞으로 지나갈 자리를 미리 예약한다. 겹치면 먼저 예약한 차가 가고, 칸에 넣고 빼는 동작은 통째로 예약돼야 시작한다. */
(function (root) {
  'use strict';
  const make = C => {
    const { CAR, DS, box, overlap, distBox, clamp, wrap, parkedBox, spot, entryPose } = C, G = 4, LOOK = 70;
    const pathOf = a => a.path || a.plan.path, off = (o, m) => ({ ...o, hl: o.hl + m, hw: o.hw + m });
    // 경로 G칸마다의 차 자리. 달릴 때는 앞뒤로 여유를 더 둔다
    function at(a, j) { const P = pathOf(a), q = P[Math.min(P.length - 1, j * G)]; let b = a.B[j]; if (!b) { b = a.B[j] = box(q); if (q.tag === 'park') { b.hl += .1; b.hw += .05; } else { b.hl += .8; b.hw += .12; } } return b; }

    class World {
      constructor(sim) { this.s = sim; this.cars = []; this.peds = []; this.n = 0; this.next = 1.5; this.tick = 0; this.ready = []; this.jam = 0; this.door = this.doors(); for (let i = 0; i < sim.p.people; i++) this.addPed(true); }
      get agents() { const e = this.s.ego; return e ? [e, ...this.cars] : this.cars; }
      // ---------- 자리 예약 ----------
      claims(a) { const o = [], e = Math.ceil(a.c / G); for (let j = Math.floor(a.i / G); j <= e; j++) o.push(at(a, j)); o.push(a.b || box(a)); return o; }
      hits(b, others) { for (const l of others) for (const o of l) if (overlap(b, o)) return true; return false; }
      reserve(a, others) {
        const P = pathOf(a), last = P.length - 1; a.c = Math.max(a.c, a.i);
        if (a.zone && a.i >= a.zone.end) a.zone = null;
        while (a.c < last && a.c < a.i + LOOK) {
          let zone = false, to = Math.min(last, a.c + G), k = a.c; while (k < to && P[k].tag !== 'park') k++;
          if (P[k].tag === 'park') { to = k; while (to < last && P[to + 1].tag === 'park') to++; to = Math.min(last, to + 14); zone = true; } // 주차 동작은 끝까지 한 번에
          let ok = true; for (let j = Math.floor(a.c / G) + 1; j <= Math.ceil(to / G) && ok; j++) if (this.hits(at(a, j), others)) ok = false;
          if (zone) { // 그 자리에 사람이 없을 때만 시작한다. 기다리는 동안 새로 들어오는 사람은 밖에서 멈춘다
            const l = []; for (let j = Math.floor(a.c / G) + 1; j <= Math.ceil(to / G); j++) l.push(at(a, j)); a.zone = { end: to, l };
            if (this.peds.some(m => l.some(b => distBox(m.x, m.y, b) < .42))) ok = false;
          }
          if (!ok) break; a.c = to;
        }
        a.gate = a.c >= last ? Infinity : a.c;
      }
      clear(p) { const l = this.agents.map(a => this.claims(a)); for (let d = 0; d < 7; d += 1) if (this.hits(off(box({ x: p.x + Math.cos(p.th) * d, y: p.y + Math.sin(p.th) * d, th: p.th }), .5), l)) return false; return true; }
      reserved(me) { const s = this.s; return this.agents.filter(a => a !== me && a.mode === 'in').map(a => box(parkedBox(a.stall, s.p.rearIn))); }
      // 다른 차가 이 칸을 쓰기로 했거나, 아직 지나갈 길에 걸쳐 있으면 고르지 않는다
      busy(st, me) { const b = box(parkedBox(st, this.s.p.rearIn), .05); for (const a of this.agents) { if (a === me) continue; if (a.stall === st && a.mode === 'in') return true; for (let j = Math.floor(a.i / G), n = pathOf(a).length / G; j < n; j++) if (overlap(b, at(a, j))) return true; } return false; }

      // ---------- 다른 차 ----------
      spawn() {
        const s = this.s, L = s.L, r = s.r, N = L.stalls.length; if (!N) return; const occ = s.cars.size / N, f = s.p.fill, enter = r() < (occ < f - .04 ? .85 : occ > f + .06 ? .12 : .5), o = { margin: .07, maxNodes: 5000, rearIn: s.p.rearIn };
        if (enter) {
          const p = entryPose(L); if (!this.clear(p)) return; const list = L.stalls.filter(t => !s.cars.has(t.id) && !s.carts.has(t.id) && s.want !== t.id); if (list.length < 2) return;
          for (let k = 0; k < 2; k++) { const t = list[Math.floor(r() * list.length)]; if (this.busy(t, null)) continue; const plan = C.planIn(L, s.plannable(null), t, o); if (plan) return this.add(plan, 'in', t, { hue: Math.floor(r() * 6), look: Math.floor(r() * 1e4) }); }
          return;
        }
        const ids = this.ready.filter(id => s.cars.has(id)); this.ready = ids; const all = [...s.cars.keys()], id = ids.length ? ids[0] : all[Math.floor(r() * all.length)]; if (id == null) return;
        const t = L.stalls[id], c = s.cars.get(id), l = this.agents.map(a => this.claims(a)), [mx, my] = spot(t, 0, t.sv / 2 + 1.5); if (this.hits({ x: mx, y: my, th: 0, hl: 5, hw: 1.6 }, l)) return; s.cars.delete(id);
        const plan = C.planOut(L, s.plannable(null), t, c.pose, o); if (plan) { const a = this.add(plan, 'out', t, c); this.reserve(a, l); if (a.c) { this.ready.shift(); return; } this.cars.pop(); } s.cars.set(id, c); this.ready.shift(); // 지금 나가면 막히므로 다음에
      }
      add(plan, mode, stall, c) { const P = C.profile(plan.path, 3.1), q = P[0], a = { id: ++this.n, path: P, s: 0, i: 0, c: 0, B: [], gate: 0, v: 0, mode, stall, hue: c.hue, look: c.look, x: q.x, y: q.y, th: q.th, vx: 0, vy: 0, dir: q.dir, steer: 0, spin: 0, stop: 0, pause: mode === 'out' ? 1.2 : 0, idle: 0 }; a.b = box(a); a.b.who = a; a.o = a.b; this.cars.push(a); return a; }
      drive(a, dt) {
        const s = this.s, P = a.path, i = a.i, q = P[i], e = s.ego; let v = Math.max(q.v, .15); a.pause -= dt; a.held = false;
        if (a.gate < Infinity) { const d = (a.gate - a.s) * DS; v = Math.min(v, Math.sqrt(2 * Math.max(0, d - .1))); if (d < .5) a.held = true; }
        if (a.pause > 0) v = 0;
        // 눈앞 확인: 멈출 수 있는 거리 안에 사람이나 다른 차가 있으면 선다
        const look = a.v * a.v / 5 + 1.1; let stop = false;
        for (let k = i; k < Math.min(P.length, i + look / DS) && !stop; k += 3) {
          const b = box(P[k]), w = box(P[k], .12); for (const m of this.peds) if (Math.abs(m.x - b.x) < 5 && Math.abs(m.y - b.y) < 5) { for (const t of [0, .6, 1.2]) if (distBox(m.x + m.vx * t, m.y + m.vy * t, b) < (Math.hypot(m.vx, m.vy) < .2 ? .32 : .45)) { stop = true; break; } if (stop) break; }
          if (!stop && e && overlap(w, box(e))) stop = true; if (!stop && s.fallen && distBox(s.fallen.x, s.fallen.y, b) < 2.2) stop = true;
          if (!stop) for (const o of this.cars) if (o !== a && overlap(w, o.b)) { stop = true; break; } if (P[k].end) break;
        }
        a.brake = stop; if (stop) v = 0; const lim = (v < a.v ? stop ? 5 : 2.2 : 1.1) * dt; a.v += clamp(v - a.v, -lim, lim);
        a.idle = a.v < .05 ? a.idle + dt : 0;
        const was = a.s; a.s = Math.min(P.length - 1, a.s + a.v * dt / DS); let n = Math.floor(a.s); for (let k = i; k < n; k++) if (P[k].end) { n = k; a.s = k; break; } a.i = n;
        if (P[n].end && a.s >= n) { if (n === P.length - 1) { a.done = true; } else if (a.v < .2 || a.s === was) { a.v = 0; a.pause = .45; a.i = n + 1; a.s = n + 1; } }
        const p = P[a.i], z = P[a.i + 1], f = a.s - a.i; a.dir = p.dir; const x = z && !p.end ? p.x + (z.x - p.x) * f : p.x, y = z && !p.end ? p.y + (z.y - p.y) * f : p.y, th = z && !p.end ? p.th + wrap(z.th - p.th) * f : p.th;
        a.vx = a.v * p.dir * Math.cos(th); a.vy = a.v * p.dir * Math.sin(th); a.x = x; a.y = y; a.th = wrap(th); a.steer += clamp(Math.atan(p.k * CAR.wb) - a.steer, -1.6 * dt, 1.6 * dt); Object.assign(a.b, box(a)); a.tag = p.tag;
      }
      finish(a) {
        const s = this.s; if (a.mode !== 'in') return; s.cars.set(a.stall.id, { pose: { x: a.x, y: a.y, th: a.th }, hue: a.hue, look: a.look }); s.full = false;
        if (this.peds.length < s.p.people + 3 && s.p.people) this.addPed(false, a.stall); // 운전자가 내려 걸어 나간다
      }

      // ---------- 보행자 ----------
      doors() { const L = this.s.L, r = L.rows, o = [[L.lane - .7, L.H + 6.5], [L.W - L.lane + .7, L.H + 6.5]]; if (r.length > 2) o.push([-.5, r[2].y, 1], [-.5, r[2].y, 1], [-.5, r[2].y, 1]); return o; }
      route(st, out) { // 출입문 ↔ 보행로 ↔ 통로 가장자리 ↔ 차 문
        const L = this.s.L, r = this.s.r, d = this.door[Math.floor(r() * this.door.length)], right = d[0] > L.W / 2, w = (right ? L.W - L.lane + .7 : L.lane - .7) + (r() - .5) * .4, ay = L.aisles[st.aisle], edge = st.side * (L.aisle / 2 - .18 - r() * .14);
        const u = r() < .5 ? 1 : -1, near = spot(st, u * (st.su / 2), st.sv / 2 + .25), door = spot(st, u * (st.su / 2), st.par ? st.sv / 2 : .5), P = [[...d]]; if (d[2]) P.push([w, d[1]]); P.push([w, ay - edge], [near[0], ay - edge], [...near], [...door, 1]);
        if (r() < .25) P.splice(P.length - 3, 1, [near[0] + (right ? 1 : -1) * Math.min(7, Math.abs(near[0] - w)), ay + edge]); // 맞은편 가장자리로 가다가 통로를 비스듬히 건넌다
        return out ? P.reverse() : P;
      }
      addPed(warm, from) {
        const s = this.s, L = s.L, r = s.r, S = L.stalls; if (!S.length) return; const out = from ? true : r() < .5; let st = from, id = null;
        if (!st) { const ids = [...s.cars.keys()]; id = ids.length ? ids[Math.floor(r() * ids.length)] : null; st = id == null ? S[Math.floor(r() * S.length)] : S[id]; }
        const P = this.route(st, out), kid = r() < .12, m = this.body({ pts: P, k: 1, x: P[0][0], y: P[0][1], sp: (kid ? 1 : 1.05) + r() * .5, careless: r() < .2, size: kid ? .74 + r() * .1 : .93 + r() * .13, car: out ? null : id });
        if (warm) { let g = r() * .92, len = 0; const seg = P.slice(1).map((p, i) => { const l = Math.hypot(p[0] - P[i][0], p[1] - P[i][1]); len += l; return l; }); g *= len; let i = 0; while (i < seg.length - 1 && g > seg[i]) g -= seg[i++]; m.k = i + 1; const f = Math.min(1, g / (seg[i] || 1)); m.x = P[i][0] + (P[i + 1][0] - P[i][0]) * f; m.y = P[i][1] + (P[i + 1][1] - P[i][1]) * f; }
        return m;
      }
      body(o) { const r = this.s.r, m = { id: ++this.n, nx: 0, ny: 1, vx: 0, vy: 0, wait: 0, stuck: 0, look: Math.floor(r() * 1e4), size: 1, ...o }; m.o = { x: m.x, y: m.y, th: 0, hl: .25, hw: .25, who: m }; this.peds.push(m); return m; }
      cross(x, y, nx, ny, w, sp) { return this.body({ x, y, nx, ny, sp, left: w, w2: w, cross: true, careless: true, k: 0, pts: [] }); }
      pedBoxes() { return this.peds.map(m => m.o); }
      resume(f) { const m = f.who, d = this.door[0], p = f.end || [f.x, f.y], L = this.s.L; if (m.cross && !this.s.p.people) return; Object.assign(m, { x: p[0], y: p[1], cross: false, careless: false, wait: 0, stuck: 0, k: 0 }); let ay = L.aisles[0]; for (const a of L.aisles) if (Math.abs(a - p[1]) < Math.abs(ay - p[1])) ay = a; m.pts = p[1] > L.H ? [[...d]] : [[p[0], ay + L.aisle / 2 - .35], [L.lane - .78, ay + L.aisle / 2 - .35], [...d]]; this.peds.push(m); }
      walk(m, dt) {
        const s = this.s, L = s.L, f = s.fallen, V = this.near; let dx, dy, d;
        if (m.cross) { dx = m.nx; dy = m.ny; d = m.left; if (d <= 0) return true; }
        else { const p = m.pts[m.k]; if (!p) return true; dx = p[0] - m.x; dy = p[1] - m.y; d = Math.hypot(dx, dy); if (d < (p[2] ? .15 : .45)) { m.k++; m.far = null; return m.k >= m.pts.length; } dx /= d; dy /= d;
          if (m.far == null || d < m.far - .3) { m.far = d; m.slow = 0; } else if ((m.slow += dt) > 14) { m.slow = 0; m.far = null; const q = m.pts.slice(0, m.k).reverse().map(p => [p[0], p[1]]); if (!q.length) q.push(...this.route(s.L.stalls[0], true).slice(-1).map(p => [p[0], p[1]])); m.pts = q; m.k = 0; m.car = null; } } // 오래 나아가지 못하면 왔던 길로 돌아간다
        const still = () => { m.vx = m.vy = 0; m.o.x = m.x; m.o.y = m.y; return false; };
        if (f && !m.cross && Math.hypot(f.x - m.x, f.y - m.y) < 9) { const a = Math.hypot(f.x - m.x, f.y - m.y) || 1; m.nx += ((f.x - m.x) / a - m.nx) * .1; m.ny += ((f.y - m.y) / a - m.ny) * .1; return still(); } // 사고가 나면 멈춰 서서 바라본다
        // 조심하는 사람은 곧 차가 지나갈 자리에 들어서지 않는다
        let hurry = 1; if (!m.careless) for (const v of V) if (Math.abs(v.x - m.x) < 13 && Math.abs(v.y - m.y) < 13) {
          let now = false, soon = false; for (const b of v.ahead) { if (distBox(m.x, m.y, b) < .48) now = true; if (distBox(m.x + dx * .6, m.y + dy * .6, b) < .6) soon = true; }
          if (now) hurry = 1.5; else if (soon && !(m.bold > 0)) { m.wait += dt; if (m.wait > (v.park ? 40 : 10)) { m.bold = 5; m.wait = 0; } return still(); }
        } m.bold = Math.max(0, (m.bold || 0) - dt);
        // 차가 오래 기다리면 옆으로 비켜선다
        for (const v of V) if (v.honk && !m.cross) for (const b of v.honk) if (distBox(m.x, m.y, b) < .6) { const nx = -Math.sin(b.th), ny = Math.cos(b.th), g = Math.sign((m.x - b.x) * nx + (m.y - b.y) * ny) || 1; dx = nx * g; dy = ny * g; hurry = 1.2; break; }
        const last = !m.cross && (m.pts[m.k][2] || (m.pts[m.k - 1] || [])[2]), rest = m.near || [], sp = m.sp * hurry;
        const free = (x, y) => { for (const v of V) if ((!m.careless || Math.abs(v.v) < .3) && distBox(x, y, v.b) < .35) return false; if (!last) for (const o of rest) if (distBox(x, y, o) < .1) return false; return true; };
        // 막히면 한쪽을 정해 끝까지 돌아간다. 좌우를 번갈아 고르면 제자리에서 맴돈다
        if ((m.keep = (m.keep || 0) - dt) <= 0) m.side = 0; const S = m.side || 1;
        let go = null; for (const a of m.side ? [0, .5, 1, 1.6, 2.2, -.5, -1, -1.6, -2.4].map(q => q * S) : [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) { const c = Math.cos(a), n = Math.sin(a), gx = dx * c - dy * n, gy = dx * n + dy * c; if (free(m.x + gx * .3, m.y + gy * .3)) { go = [gx, gy]; if (a && !m.cross) { if (!m.side) { const o = V.reduce((q, v) => { const l = distBox(m.x, m.y, v.b); return l < q[0] ? [l, v.b] : q; }, [1.2, null])[1]; m.side = o ? (dx * (o.y - m.y) - dy * (o.x - m.x) > 0 ? -1 : 1) : Math.sign(a); if (m.side !== Math.sign(a)) { m.keep = 1.5; return still(); } } m.keep = 1.5; } break; } if (m.cross) break; }
        if (!go) { if ((m.stuck += dt) > 1.5) { m.stuck = 0; if (m.cross) { m.nx = -m.nx; m.ny = -m.ny; m.left = m.w2 - m.left; } else if ((m.back = (m.back || 0) + 1) > 2) { m.back = 0; m.pts = m.pts.slice(0, m.k).reverse().map(p => [p[0], p[1]]); m.k = 0; m.car = null; } else if (m.k > 1) m.k--; } if (m.k >= m.pts.length && !m.cross) return true; return still(); } m.stuck = 0;
        let px = 0, py = 0; if (!m.cross) for (const o of this.peds) if (o !== m) { const ax = m.x - o.x, ay = m.y - o.y, q = ax * ax + ay * ay; if (q < .5 && q > 1e-4) { const k = .25 / q; px += ax * k; py += ay * k; } }
        const vx = go[0] * sp + clamp(px, -.5, .5), vy = go[1] * sp + clamp(py, -.5, .5), k = m.cross ? 1 : Math.min(1, dt * 7); m.vx += (vx - m.vx) * k; m.vy += (vy - m.vy) * k; m.x += m.vx * dt; m.y += m.vy * dt; if (m.cross) m.left -= sp * dt; else { const w = Math.hypot(m.vx, m.vy) || 1; m.nx = m.vx / w; m.ny = m.vy / w; } m.o.x = m.x; m.o.y = m.y; return false;
      }

      step(dt) {
        const s = this.s, e = s.ego; this.tick++;
        if (this.tick % 2 === 1 && (this.cars.length || e)) { // 예약은 1초에 열 번, 앞서 있던 차부터
          const A = this.agents, l = new Map(A.map(a => [a, this.claims(a)])); for (const a of A) { if (a === e && e.stage !== 'drive' && e.stage !== 'park') continue; this.reserve(a, A.filter(b => b !== a).map(b => l.get(b))); l.set(a, this.claims(a)); }
        }
        if (this.cars.length < s.p.traffic && (this.next -= dt) <= 0) { this.next = 1.5 + s.r() * 3; this.spawn(); }
        for (const a of this.cars) this.drive(a, dt); let gone = false;
        for (const a of this.cars) { if (a.done) { this.finish(a); gone = true; } else if (a.idle > 60) { a.done = gone = true; this.jam++; s.say('판단', '길이 막힌 차를 관리자가 옮겼습니다'); } } if (gone) this.cars = this.cars.filter(a => !a.done);
        if (!this.peds.length && !s.p.people) return;
        this.near = this.agents.map(a => { const P = pathOf(a), v = Math.abs(a.v), ahead = []; if (v > .25) for (let d = 0; d <= Math.max(1.2, v * 2.2); d += .6) { const q = P[Math.min(P.length - 1, a.i + Math.round(d / DS))]; ahead.push(box(q, .1)); } const park = !!a.zone; if (park) ahead.push(...a.zone.l); a.blk = v < .1 && !(a.pause > 0) && (a.gate - a.i) * DS > 1 && a.stage !== 'hit' && a.stage !== 'done' ? (a.blk || 0) + dt : 0; const honk = a.blk > 4 ? [6, 12, 18, 24, 30].map(k => box(P[Math.min(P.length - 1, a.i + k)])) : null; return { x: a.x, y: a.y, v: a.v, b: a.b || box(a), ahead, park, honk }; });
        if (this.tick % 10 === 1) { const all = s.L.pillars.concat([...s.cars.values()].map(c => c.b || (c.b = box(c.pose)))); for (const m of this.peds) m.near = all.filter(o => Math.abs(o.x - m.x) < 4.5 && Math.abs(o.y - m.y) < 4.5); }
        const end = this.peds.filter(m => this.walk(m, dt)); if (end.length) { for (const m of end) if (m.car != null && s.cars.has(m.car) && this.ready.length < 3) this.ready.push(m.car); this.peds = this.peds.filter(m => !end.includes(m)); }
        if (this.peds.filter(m => !m.cross).length < s.p.people && this.tick % 14 === 0) this.addPed(false);
      }
    }
    return World;
  };
  if (typeof module !== 'undefined' && module.exports) { const C = require('./core.js'); module.exports = C.World = make(C); } else root.Core.World = make(root.Core);
})(typeof self !== 'undefined' ? self : this);
