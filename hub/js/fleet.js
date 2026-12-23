/* 전용 주차장의 운행. 움직이는 차는 모두 같은 신경망(js/brain.js)이 핸들과 페달을 맡는다.
   관제는 길을 정하고 앞자리를 예약해 줄 뿐, 차를 직접 움직이지 않는다. 안쪽(y < 40)에는 사람이 없다. */
(function (root) {
  'use strict';
  const make = function (C, B, Lot) {
    const { CAR, DS, box, overlap, distBox, clamp, wrap, rng } = C, L = Lot, G = 4, LOOK = 75, MERGE = [[19, 0, 36.5, 9.5], [0, 30.5, 9.5, 46.5, 0], [47.5, 47, 76, 58, 0], [-3, 0, 9, 7, 1]];
    const lap = (a, b) => Math.abs((a.z || 0) - (b.z || 0)) < 2.2 && overlap(a, b), at3 = c => Object.assign(box(c, .1), { z: c.z || 0 }), hits = (b, z, w) => (w.f === undefined || w.f === (z > 2 ? 1 : 0)) && overlap(b, w); // 층이 다르면 닿지 않는다
    const pad = q => { const b = box(q); b.z = q.z || 0; if (q.tag === 'park') { b.hl += .35; b.hw += .28; } else { b.hl += .75; b.hw += .15; } return b; };
    class Fleet {
      constructor(o = {}) { this.o = { seed: 3, fill: .78, rate: 70, stay: 9000, max: 7, noise: 1, w: null, auto: true, ...o }; this.r = rng(this.o.seed); this.t = 0; this.n = 0; this.cars = new Map(); this.moving = []; this.people = []; this.wants = []; this.log = []; this.bays = L.BAYS.map(() => null); this.next = 2; this.hold = L.slots.map(() => null); // hold: 칸마다 맡아 둔 차
        this.stats = { in: 0, out: 0, moves: 0, contact: 0, help: 0, km: 0, wait: 0, park: 0, parkN: 0, late: 0, err: 0, errN: 0 }; this.fillUp(); }
      say(text) { this.log.unshift({ t: this.t, text }); if (this.log.length > 30) this.log.pop(); }
      fillUp() { // 처음부터 떠날 시각이 빠른 차가 앞쪽에 오도록 세운다
        const n = Math.round(L.slots.length * this.o.fill), qs = L.queues.slice(); for (let i = qs.length - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); [qs[i], qs[j]] = [qs[j], qs[i]]; }
        let k = 0; const put = d => { for (const q of qs) if (k < n && q.slots[d]) { const c = this.car(); c.due = this.t + this.o.stay * (.05 + d * .35 + this.r() * .45); c.slot = q.slots[d]; Object.assign(c, c.slot.pose); this.hold[c.slot.id] = c; k++; } };
        const deep = qs.filter(q => q.slots.length > 1), one = qs.filter(q => q.slots.length < 2); qs.length = 0; qs.push(...deep); for (const q of qs) for (let d = q.slots.length - 1; d >= 0; d--) if (k < n && (d > 0 || this.r() < .55)) { const c = this.car(); c.due = this.t + this.o.stay * (.05 + d * .4 + this.r() * .4); c.slot = q.slots[d]; Object.assign(c, c.slot.pose); this.hold[c.slot.id] = c; k++; } qs.length = 0; qs.push(...one, ...deep.filter(q => !this.hold[q.slots[0].id])); put(0);
      }
      car() { const c = { id: ++this.n, look: Math.floor(this.r() * 1e6), slot: null, v: 0, steer: 0, dir: 1, state: 'parked', due: 0, x: 0, y: 0, th: 0, z: 0, pitch: 0 }; this.cars.set(c.id, c); return c; }
      go(c, path, state, end) { Object.assign(c, { fl: state === 'call' ? c.from.f : c.slot ? c.slot.f : 0, state, end, plan: { path }, i: 0, c: 0, B: [], gate: 0, v: 0, tick: 0, oo: null, est: { x: c.x, y: c.y, th: c.th }, idle: 0, zone: this.zones(path), t0: this.t, trail: [], nx: 0, ny: 0, nt: 0, lat: 0, he: 0, past: 0 }); this.moving.push(c); }
      // 한꺼번에 비어 있어야 시작하는 구간: 칸에서 나오는 동작, 칸을 지나쳤다가 후진하는 동작
      zones(P) {
        const z = [], N = P.length - 1; let j = 0; if (P[0].tag === 'park') { while (P[j + 1] && P[j + 1].tag === 'park') j++; z.push([0, Math.min(N, j + 14)]); }
        const n = P.findIndex(q => q.end && q !== P[N]); if (n >= 0) z.push([Math.max(0, n - 125), N]);
        for (const [x0, y0, x1, y1, f] of MERGE) { let a = -1; for (let i = 0; i <= N + 1; i++) { const q = P[i], on = q && q.x > x0 && q.x < x1 && q.y > y0 && q.y < y1 && (f === undefined || f === ((q.z || 0) > 2 ? 1 : 0)); if (on && a < 0) a = i; if (!on && a >= 0) { z.push([a, Math.min(N, i)]); a = -1; } } } // 두 길이 만나는 곳
        for (let i = 1, a = -1; i <= N; i++) { const on = P[i].y > L.YC + .05 && P[i].y < L.YL - .05 && Math.abs(Math.cos(P[i].th)) > .8; if (on && a < 0) a = i; if (a >= 0 && (!on || i === N)) { z.push([Math.max(0, P[0].y > 50 && a < 80 && P[0].y < 53 ? 0 : a - 30), Math.min(N, i + 10)]); a = -1; } } // 정차 자리로 드나드는 S자
        z.sort((a, b) => a[0] - b[0]); const o = []; for (const q of z) { const l = o[o.length - 1]; if (l && q[0] <= l[1] + 8) l[1] = Math.max(l[1], q[1]); else o.push(q); } return o;
      }
      at(c, j) { return c.B[j] || (c.B[j] = pad(c.plan.path[Math.min(c.plan.path.length - 1, j * G)])); }
      claims(c) { if (c.from && c.c < 3) return []; /* 아직 칸에 서 있는 차는 세워 둔 차와 같다 */ const o = [Object.assign(box(c, .12), { z: c.z || 0 })]; for (let j = Math.floor(c.i / G), e = Math.ceil(c.c / G); j <= e; j++) o.push(this.at(c, j)); return o; }
      reserve(c, others) {
        const P = c.plan.path, last = P.length - 1, hit = b => others.some(l => l.some(o => lap(b, o))); c.c = Math.max(c.c, c.i);
        while (c.c < last && c.c < c.i + LOOK) { let to = Math.min(last, c.c + G); for (const [a, b] of c.zone) if (to > a && c.c < b) to = b; let ok = true; for (let j = Math.floor(c.c / G) + 1; j <= Math.ceil(to / G) && ok; j++) if (hit(this.at(c, j))) ok = false; if (!ok) break; c.c = to; }
        c.gate = c.c >= last ? Infinity : c.c;
      }
      // ---------- 관제: 어느 칸에 세울까 ----------
      free(due, not, f) { // 먼저 나갈 차가 안쪽에 갇히지 않는 칸을 고른다
        let best = null, bc = Infinity; for (const q of L.queues) { if (q === not || f && !f.includes(q.f)) continue; const held = q.slots.map(s => this.hold[s.id]); if (held.some(c => c && c.state !== 'parked') || held.some(c => c && c.called)) continue;
          let d = q.slots.length - 1; while (d >= 0 && held[d]) d--; if (d < 0 || held.slice(0, d).some(Boolean)) continue; const deeper = held.slice(d + 1), jam = deeper.filter(c => c.due < due).length, slack = deeper.length ? Math.min(...deeper.map(c => Math.abs(c.due - due))) : 0, left = due - this.t;
          const cost = jam * 5000 + slack * .3 + (deeper.length ? 0 : d ? Math.max(0, this.o.stay * .7 - left) : Math.max(0, left - this.o.stay * .3)) * .4 + this.r() * 60; if (cost < bc) { bc = cost; best = q.slots[d]; } }
        return best;
      }
      bay() { const l = this.bays.map((c, i) => c ? -1 : i).filter(i => i >= 0); return l.length ? l[0] : -1; }
      arrive() { // 손님이 탄 차가 앞길로 들어온다
        let b = this.bay(); if (b >= 0 && this.turn && this.wants.some(c => c.slot.q.slots.slice(0, c.slot.d).every(s => !this.hold[s.id]) && this.inside(c.slot.f) < this.o.max)) b = -1; if (b < 0) this.wish = this.t; // 나갈 차와 들어올 차가 번갈아 자리를 쓴다
        if (b < 0 || this.moving.some(c => c.x > 72) || this.count() >= L.slots.length - 4) return null; const c = this.car(); Object.assign(c, L.START, { due: this.t + this.o.stay * (.25 + this.r() * 1.5), bay: b }); this.wish = 0; this.turn = 1; this.bays[b] = c; this.go(c, L.paths.arrive(b), 'arrive'); this.say('차가 도착합니다'); return c;
      }
      count() { let n = 0; for (const c of this.cars.values()) if (c.state !== 'leave' && c.state !== 'pickup' && c.state !== 'call') n++; return n; }
      ask(c) { if (!c || c.called || c.state !== 'parked') return false; c.called = this.t; this.wants.push(c); this.say(`${this.name(c.slot)} 칸의 차를 부릅니다`); return true; } // 손님이 부른다
      name(s) { return `${s.f + 1}층 ${s.id % 108 + 1}번`; }
      inside(f) { return this.moving.filter(c => c.fl === f && (c.state === 'store' || c.state === 'move' || c.state === 'call')).length; }
      serve() { // 부른 차가 안쪽에 있으면 앞차를 먼저 다른 칸으로 옮긴다
        for (const c of this.wants.slice()) { if (this.inside(c.slot.f) >= this.o.max) continue; const q = c.slot.q, front = q.slots.slice(0, c.slot.d).map(s => this.hold[s.id]).filter(Boolean), b = front.find(x => x.state === 'parked' && !x.called);
          if (front.length) { if (b === front[0]) { const s = this.free(b.due, q, [q.f]); if (s) { const was = b.slot; b.from = was; b.slot = s; this.hold[s.id] = b; this.stats.moves++; this.go(b, L.paths.move(was, s), 'move'); this.say(`${this.name(was)} 칸의 차가 길을 비켜 ${this.name(s)} 칸으로 갑니다`); } } continue; }
          const y = this.bay(); if (y < 0 || this.wish && this.t - this.wish < 30 && !this.turn) continue;
          c.bay = y; this.bays[y] = c; this.turn = 0; c.from = c.slot; this.wants.splice(this.wants.indexOf(c), 1); this.go(c, L.paths.call(c.slot, y), 'call'); }
      }
      person(c, out) { const n = 1 + (this.r() < .35 ? 1 : 0); for (let k = 0; k < n; k++) { const x = c.x - 1.2 - k * 1.1, a = [x, L.YC - 1.55], b = [L.BAYS[c.bay] - 1.4 + k * .7, 47.2]; this.people.push({ id: ++this.n, look: Math.floor(this.r() * 1e6), P: out ? [a, [x - .2, 49.2], b] : [b, [x - .2, 49.2], a], i: 0, x: out ? a[0] : b[0], y: out ? a[1] : b[1], th: 0, sp: 1.15 + this.r() * .3, wait: k * .9 + .4, car: c, out }); } }
      walk(dt) { for (const m of this.people) { if ((m.wait -= dt) > 0) continue; const q = m.P[m.i + 1]; if (!q) { m.done = true; continue; } const dx = q[0] - m.x, dy = q[1] - m.y, d = Math.hypot(dx, dy), s = m.sp * dt; if (d <= s) { m.x = q[0]; m.y = q[1]; m.i++; } else { m.x += dx / d * s; m.y += dy / d * s; m.th += wrap(Math.atan2(dy, dx) - m.th) * Math.min(1, dt * 8); } } this.people = this.people.filter(m => !m.done); }
      arrived(c) { // 길 끝에 섰을 때
        const S = this.stats, st = c.state; this.moving.splice(this.moving.indexOf(c), 1);
        if (st === 'arrive') { c.state = 'drop'; c.until = this.t + 7; this.person(c, true); }
        else if (st === 'store' || st === 'move') { const p = c.slot.pose, e = Math.abs(c.y - p.y) * Math.abs(Math.cos(p.th)) + Math.abs(c.x - p.x) * Math.abs(Math.sin(p.th)); S.err += e; S.errN++; c.state = 'parked'; c.steer = 0; if (st === 'store') { S.in++; S.park += this.t - c.t0; S.parkN++; } }
        else if (st === 'call') { c.state = 'pickup'; c.until = this.t + 9; this.person(c, false); S.out++; S.wait += this.t - c.called; S.late = Math.max(S.late, this.t - c.called); }
        else if (st === 'leave') this.cars.delete(c.id);
      }
      dwell() { for (const c of this.cars.values()) if ((c.state === 'drop' || c.state === 'pickup') && this.t > c.until && !this.people.some(m => m.car === c && (!m.out || m.i < 1))) {
        if (c.state === 'drop') { const fs = [0, 1].filter(f => this.inside(f) < this.o.max); if (!fs.length) continue; const s = this.free(c.due, null, fs); if (!s) continue; c.slot = s; this.hold[s.id] = c; this.go(c, L.paths.store(c.bay, s), 'store'); this.say(`빈 차가 ${this.name(s)} 칸으로 혼자 들어갑니다`); } else { this.go(c, L.paths.leave(c.bay), 'leave'); this.say('손님을 태우고 떠납니다'); } } }
      things(c) { const o = []; for (const m of this.cars.values()) { if (m === c || Math.abs((m.z || 0) - (c.z || 0)) > 2.2 || m.state === 'parked' || m.from && m.i < 3) continue; if (Math.abs(m.x - c.x) > 14 || Math.abs(m.y - c.y) > 14) continue; const v = m.v || 0; o.push({ x: m.x, y: m.y, th: m.th, vx: v * Math.cos(m.th), vy: v * Math.sin(m.th), car: true }); } if (!(c.z > 1)) for (const m of this.people) if (Math.abs(m.x - c.x) < 12 && Math.abs(m.y - c.y) < 12) { const mv = m.wait > 0 ? 0 : m.sp; o.push({ x: m.x, y: m.y, vx: Math.cos(m.th) * mv, vy: Math.sin(m.th) * mv }); } return o; }
      step(dt) {
        this.t += dt; const o = this.o, r = this.r, all = this.moving.slice();
        if (o.auto && (this.next -= dt) <= 0) { const n = this.count(), want = L.slots.length * o.fill, p = clamp(.5 + (want - n) / 16, .08, .92); if (r() < p) this.arrive(); else { let c = null; for (const x of this.cars.values()) if (x.state === 'parked' && !x.called && (!c || x.due < c.due)) c = x; this.ask(c); } this.next = 3600 / o.rate / 2 * (.5 + r()); }
        this.serve(); this.dwell(); this.walk(dt);
        const still = [...this.cars.values()].filter(c => c.state === 'drop' || c.state === 'pickup').map(c => [at3(c)]);
        for (const c of all) { // 예약: 먼저 움직이기 시작한 차가 앞선다
          if (c.tick % 2 === 0 || !c.c) this.reserve(c, [...all.filter(x => x !== c).map(x => this.claims(x)), ...still, ...(c.from ? [[]] : [])]);
        }
        for (const c of all) {
          c.tick++; const n = o.noise; c.nx += (-c.nx * .1 + (r() - .5) * .006) * n; c.ny += (-c.ny * .1 + (r() - .5) * .006) * n; c.nt += (-c.nt * .1 + (r() - .5) * .0016) * n; c.est.x = c.x + c.nx; c.est.y = c.y + c.ny; c.est.th = c.th + c.nt;
          const gate = c.gate; if (c.idle > 2) c.gate = Math.min(gate, c.i + 15 + (c.tick >> 4) % 6 * 12); // 빈 길에서 머뭇거리면 목표를 가까이 잡아 다시 떠나게 한다. 맡은 자리보다 멀리 주지는 않는다
          const end = this.net.drive(c, dt, c.tick % 2 === 1 || !c.oo ? this.things(c) : []); c.gate = gate; if (end) { this.arrived(c); continue; }
          const w = c.v * Math.tan(c.steer) / CAR.wb, th = c.th + w * dt / 2; c.x += c.v * dt * Math.cos(th); c.y += c.v * dt * Math.sin(th); c.th = wrap(c.th + w * dt); { const P = c.plan.path, z = i => P[clamp(i, 0, P.length - 1)].z || 0, d = c.dir < 0 ? -1 : 1, zr = z(c.i), k = Math.min(1, dt * 12); if (zr || c.z || c.pitch) { c.z += (zr - c.z) * k; c.pitch += (Math.atan((z(c.i + 26 * d) - zr) / 2.6) - c.pitch) * k; } } this.stats.km += Math.abs(c.v) * dt / 1000;
          if (c.from && c.plan.path[c.i].tag !== 'park' && c.i > 60) { this.hold[c.from.id] = null; if (c.state === 'call') c.slot = null; c.from = null; }
          if (c.bay != null && (c.state === 'store' || c.state === 'leave') && c.i > 70) { this.bays[c.bay] = null; c.bay = null; }
          c.idle = Math.abs(c.v) < .03 && (c.gate - c.i) * DS > 1.2 ? c.idle + dt : 0;
          if (Math.abs(c.lat) > .8 || Math.abs(c.he) > .7 || c.past > .8 || c.idle > 12 && (c.idle > 40 || !this.queue(c))) { const q = c.plan.path[c.i]; this.stats.help++; (this.bad = this.bad || []).push([this.t | 0, c.state, c.i, c.plan.path.length, +c.lat.toFixed(2), +c.he.toFixed(2), +c.past.toFixed(2), +c.idle.toFixed(1), c.x.toFixed(1), c.y.toFixed(1)]); Object.assign(c, { x: q.x, y: q.y, th: q.th, v: 0, idle: 0, past: 0, oo: null }); if (q.end && c.i < c.plan.path.length - 1) c.i++; }
          if (c.tick % 4 === 0) this.touch(c);
        }
      }
      queue(c) { return this.things(c).some(m => { const x = m.x - c.x, y = m.y - c.y, u = x * Math.cos(c.th) + y * Math.sin(c.th); return u > 0 && Math.abs(-x * Math.sin(c.th) + y * Math.cos(c.th)) < 6; }); } // 앞에 선 차를 기다리는 중인가
      touch(c) { // 실제로 닿았는지는 관제와 따로 센다
        const b = box(c); let bad = L.walls.some(o => hits(b, c.z, o)) || L.colBox.some(o => overlap(b, o)); if (!bad) for (const m of this.cars.values()) if (m !== c && Math.abs(m.x - c.x) < 6 && Math.abs(m.y - c.y) < 6 && Math.abs((m.z || 0) - (c.z || 0)) < 2.2 && overlap(b, box(m))) { bad = true; break; }
        if (bad && !c.hit) { this.stats.contact++; (this.bad = this.bad || []).push([this.t | 0, '접촉', c.state, c.x.toFixed(1), c.y.toFixed(1), +c.lat.toFixed(2)]); } c.hit = bad;
      }
      set w(w) { this.net = new B.Driver(w); }
    }
    return Fleet;
  };
  const api = { make }; if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FleetKit = api;
})(typeof self !== 'undefined' ? self : this);
