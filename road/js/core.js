/* 도로망과 기하. 좌표는 m, x는 동쪽, y는 남쪽(three.js의 z), th는 x축에서 y축 쪽으로 잰 각도.
   seg: 차로(0 ~ L-1)와 교차로 안 연결 경로(L ~)를 같은 방식으로 다룬다. 화면, 학습기, 테스트가 함께 쓴다. */
(function (root) {
  'use strict';
  const make = function make(cfg = {}) { // cfg.hw: 고속도로용(점 간격 1 m, 멀리 본다)
    const CAR = { wb: 2.65, front: 3.5, rear: .9, w: 1.86, maxSteer: .58 }, DS = cfg.hw ? 1 : .5; // 뒷바퀴 축이 기준점
    const clamp = (x, a, b) => x < a ? a : x > b ? b : x, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
    const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const gauss = r => Math.sqrt(-2 * Math.log(1 - r() || 1e-12)) * Math.cos(6.283185 * r());
    const kmax = v => Math.min(.2, 3.4 / (v * v + .01)); // 이 속도에서 낼 수 있는 가장 급한 굽이(옆으로 3.4 m/s²)
    const box = (p, m = 0) => { const c = Math.cos(p.th), s = Math.sin(p.th), o = (CAR.front - CAR.rear) / 2; return { x: p.x + c * o, y: p.y + s * o, c, s, hl: (CAR.front + CAR.rear) / 2 + m, hw: CAR.w / 2 + m }; };
    const distBox = (x, y, b) => { const dx = x - b.x, dy = y - b.y, u = Math.max(0, Math.abs(dx * b.c + dy * b.s) - b.hl), v = Math.max(0, Math.abs(-dx * b.s + dy * b.c) - b.hw); return Math.hypot(u, v); };
    function overlap(a, b) {
      const dx = b.x - a.x, dy = b.y - a.y; if (dx * dx + dy * dy > (a.hl + b.hl + 3) ** 2) return false;
      for (const [p, q] of [[a, b], [b, a]]) for (const [ux, uy, h] of [[p.c, p.s, p.hl], [-p.s, p.c, p.hw]]) if (Math.abs(dx * ux + dy * uy) > h + Math.abs(q.c * ux + q.s * uy) * q.hl + Math.abs(-q.s * ux + q.c * uy) * q.hw) return false;
      return true;
    }
    // 꺾은선을 1 m 간격으로 다시 찍고 모서리를 둥글린다
    function smooth(a, w) {
      const n0 = a.length / 2, cum = [0]; for (let i = 1; i < n0; i++) cum.push(cum[i - 1] + Math.hypot(a[2 * i] - a[2 * i - 2], a[2 * i + 1] - a[2 * i - 1])); const L = cum[n0 - 1], n = Math.max(2, Math.round(L) + 1); let X = [], Y = [], j = 1;
      for (let i = 0; i < n; i++) { const s = L * i / (n - 1); while (j < n0 - 1 && cum[j] < s) j++; const t = cum[j] > cum[j - 1] ? (s - cum[j - 1]) / (cum[j] - cum[j - 1]) : 0; X.push(a[2 * j - 2] + t * (a[2 * j] - a[2 * j - 2])); Y.push(a[2 * j - 1] + t * (a[2 * j + 1] - a[2 * j - 1])); }
      for (let q = 0; q < w; q++) { const x = X.slice(), y = Y.slice(); for (let i = 2; i < n - 2; i++) { X[i] = (x[i - 1] + x[i] * 2 + x[i + 1]) / 4; Y[i] = (y[i - 1] + y[i] * 2 + y[i + 1]) / 4; } }
      const S = new Float64Array(n), T = new Float64Array(n); for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]); for (let i = 0; i < n; i++) { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1); T[i] = Math.atan2(Y[q] - Y[p], X[q] - X[p]); }
      return { X: Float64Array.from(X), Y: Float64Array.from(Y), S, T, n, len: S[n - 1] };
    }
    class Net {
      constructor(M, old) { const was = new Map(); if (old && old.M.key) old.M.key.seg.forEach((k, i) => was.set(k, old.seg[i])); const K = M.key && M.key.seg, prev = i => K && was.get(K[i]), copy = o => ({ X: o.X, Y: o.Y, S: o.S, T: o.T, n: o.n, len: o.len, U: o.U, sharp: o.sharp, v0: o.v0 }); /* 이어 달릴 때는 앞 창에서 다듬은 선을 그대로 쓴다 */ this.M = M; this.L = M.lanes.length; this.seg = []; const first = M.edges.map(() => -1), cnt = M.edges.map(() => 0);
        M.lanes.forEach((l, i) => { const pr = prev(i), g = pr ? copy(pr) : smooth(l[4], K ? 2 : 14); if (g.v0 !== l[3]) g.U = undefined; g.v0 = l[3]; Object.assign(g, { z: M.z && M.z[i], id: i, lane: true, e: l[0], bus: l[1], w: l[2], v: l[3], hold: K ? l[5] : l[5] || 2, out: [], in: [], cars: [], j: M.edges[l[0]].b }); if (first[l[0]] < 0) first[l[0]] = i; g.n0 = cnt[l[0]]++; this.seg.push(g); });
        this.seg.forEach((g, i) => { g.nl = cnt[g.e]; g.right = g.n0 > 0 ? i - 1 : -1; g.left = g.n0 < g.nl - 1 ? i + 1 : -1; });
        M.links.forEach((l, i) => { const id = this.L + i, pr = prev(id), g = pr ? copy(pr) : smooth(l[4], 0); let turn = 0; for (let k = 1; k < g.n; k++) turn += wrap(g.T[k] - g.T[k - 1]); const R = Math.abs(turn) > .25 ? g.len / Math.abs(turn) * .72 : 200; Object.assign(g, { id, lane: false, from: l[0], to: l[1], d: l[2], j: l[3], w: 3, v: Math.min(this.seg[l[0]].v, Math.sqrt(2.1 * R)), foe: l[5].map(f => [f[0] + this.L, f[1], f[2], f[3], f[4], f[5]]), cross: l[6], sib: (l[7] || []).map(f => [f[0] + this.L, f[1]]), out: [l[1]], cars: [], grant: new Map() }); let pk = 0; for (let k = 0; k < g.n - 3; k++) pk = Math.max(pk, Math.abs(wrap(g.T[k + 3] - g.T[k])) / (g.S[k + 3] - g.S[k] || 1)); g.sharp = pk; this.seg.push(g); });
        for (let k = this.L; k < this.seg.length; k++) { const g = this.seg[k]; if (!K && g.sharp > .36 && this.seg.some(x => !x.lane && x.from === g.from && x.sharp <= .36)) continue; this.seg[g.from].out.push(k); this.seg[g.to].in.push(k); } // 차가 돌 수 없게 급한 연결은 쓰지 않는다
        this.cross = M.cross.map(c => ({ ...smooth(c[0], 0), w: c[1], e: c[3], sig: null, peds: 0, on: [], want: 0, since: 0, links: [] }));
        for (let k = this.L; k < this.seg.length; k++) for (const c of this.seg[k].cross) { const g = this.seg[k], z = this.cross[c[0]], m = this.at(g, (c[1] + c[2]) / 2, {}); let b = 1e9, u = 0; for (let i = 0; i < z.n; i++) { const d = (z.X[i] - m.x) ** 2 + (z.Y[i] - m.y) ** 2; if (d < b) { b = d; u = z.S[i]; } } c[3] = u; z.links.push([k, c[1], c[2], u]); }
        this.sigOf = {}; M.sig.forEach((s, i) => { const ph = s.ph.map(p => ({ g: new Set(p.g.map(k => k + this.L)), w: new Set(p.w), t: p.t })); const o = { i, j: s.j, ph, cycle: ph.reduce((a, p) => a + p.t + 5, 0), off: s.off === undefined ? i * 17 % 60 : s.off }; this.sigOf[s.j] = o; for (const p of ph) for (const c of p.w) this.cross[c].sig = o; });
        // 신호 교차로 가까이서 아무 신호에도 걸리지 않은 횡단보도는 신호 없는 횡단보도로 둔다
        this.stopAt = {}; for (const s of M.stops) (this.stopAt[s[0]] = this.stopAt[s[0]] || []).push(s[1]);
        for (let k = this.L; k < this.seg.length; k++) { const g = this.seg[k], a = this.seg[g.from].z, b = this.seg[g.to].z; if (a || b) g.z = [a ? a[a.length - 1] : 0, b ? b[0] : 0]; } this.main = M.light ? { has: () => true } : this.component(); this.home = this.seg.filter(g => g.lane && !g.bus && this.main.has(g.id) && g.len > 45);
      }
      at(g, s, o) { const n = g.n, f = clamp(s, 0, g.len) / g.len * (n - 1), i = Math.min(n - 2, f | 0), t = f - i, ex = s < 0 ? s : s > g.len ? s - g.len : 0; o.th = g.T[i] + wrap(g.T[i + 1] - g.T[i]) * t; o.x = g.X[i] + (g.X[i + 1] - g.X[i]) * t + Math.cos(o.th) * ex; o.y = g.Y[i] + (g.Y[i + 1] - g.Y[i]) * t + Math.sin(o.th) * ex; return o; }
      zAt(k, s) { const g = this.seg[k], z = g.z; if (!z) return 0; const f = clamp(s / (g.len || 1), 0, 1) * (z.length - 1), i = Math.min(z.length - 2, f | 0); return z.length < 2 ? z[0] : z[i] + (z[i + 1] - z[i]) * (f - i); }
      component() { // 서로 오갈 수 있는 가장 큰 차로 묶음
        const N = this.L, F = i => { const g = this.seg[i], o = g.out.map(k => this.seg[k].to); for (const x of [g.left, g.right]) if (x >= 0 && !this.seg[x].bus) o.push(x); return o; }, G = Array.from({ length: N }, (_, i) => this.seg[i].bus ? [] : F(i).filter(x => !this.seg[x].bus)), R = G.map(() => []); G.forEach((l, i) => l.forEach(x => R[x].push(i)));
        const go = (s, H) => { const v = new Set([s]), q = [s]; while (q.length) for (const x of H[q.pop()]) if (!v.has(x)) { v.add(x); q.push(x); } return v; }; let best = new Set(); const seen = new Set(); for (let i = 0; i < N; i++) if (!seen.has(i)) { const a = go(i, G), b = go(i, R), c = new Set([...a].filter(x => b.has(x))); c.forEach(x => seen.add(x)); if (c.size > best.size) best = c; } return best;
      }
      // 목적지까지 남은 시간(초)을 모든 차로에 대해 구한다(거꾸로 푸는 다익스트라). 차로 변경도 비용으로 넣는다
      field(dst, all) {
        const K = this.M.key, H = new Float64Array(this.L).fill(Infinity), done = new Uint8Array(this.L), Q = []; const push = (c, i) => { if (c < H[i]) { H[i] = c; Q.push([c, i]); Q.sort((a, b) => b[0] - a[0]); } }; push(0, dst); if (all) for (const k of all) push(0, k);
        while (Q.length) { const [c, i] = Q.pop(); if (done[i]) continue; done[i] = 1; const g = this.seg[i]; if (g.len > (K ? 26 : 45)) for (const x of [g.left, g.right]) if (x >= 0 && !this.seg[x].bus) push(c + 7 + 260 / g.len, x); if (i === dst || all && all.has(i) || g.out.length) for (const k of g.in) { const l = this.seg[k], a = this.seg[l.from]; if (!a.bus) push(c + a.len / a.v + l.len / l.v + (l.d === 'l' ? 9 : l.d === 'r' ? 4 : 1) + (this.sigOf[l.j] ? 12 : 2) + (K && l.sharp > .36 ? 40 : 0), l.from); } } return H;
      }
      nearest(x, y, ok = () => true) { let b = Infinity, r = null; for (let i = 0; i < this.L; i++) { const g = this.seg[i]; if (g.bus || !ok(g)) continue; for (let k = 0; k < g.n; k += 3) { const d = (g.X[k] - x) ** 2 + (g.Y[k] - y) ** 2; if (d < b) { b = d; r = { seg: i, s: g.S[k], d: 0 }; } } } if (r) r.d = Math.sqrt(b); return r; }
    }
    // ---------- 신경망 차가 따라갈 길: 0.5 m 간격 점(x, y, th, 굽이 k, 제한속도 v, seg, s) ----------
    class Path {
      constructor() { this.p = []; }
      add(x, y, v, seg, s) { this.p.push({ x, y, th: 0, k: 0, v, seg, s }); }
      lane(net, seg, a, b) { const g = net.seg[seg], o = {}; for (let s = a; s < b; s += DS) { net.at(g, s, o); this.add(o.x, o.y, g.v, seg, s); } }
      shift(net, A, a, B, L) { const g = net.seg[A], h = net.seg[B], o = {}, q = {}; let s = a; for (; s < Math.min(a + L, g.len - .2); s += DS) { const u = Math.min(1, (s - a) / L), w = u * u * u * (10 - 15 * u + 6 * u * u); net.at(g, s, o); net.at(h, s / g.len * h.len, q); this.add(o.x + (q.x - o.x) * w, o.y + (q.y - o.y) * w, g.v, u < .5 ? A : B, u < .5 ? s : s / g.len * h.len); this.p[this.p.length - 1].lc = 1; } return s / g.len * h.len; }
      finish(from = 0) {
        const P = this.p, n = P.length; // 차가 돌 수 없게 급한 모서리는 조금씩 펴 준다
        for (let q = 0, a = Math.max(3, from - 18); q < 160; q++) { let any = false; for (let i = a; i < n - 3; i++) { const u = P[i - 3], m = P[i], w = P[i + 3], t = Math.abs(wrap(Math.atan2(w.y - m.y, w.x - m.x) - Math.atan2(m.y - u.y, m.x - u.x))); if (t > .155 * 3 * DS) { any = true; for (let j = Math.max(a, i - 5); j < Math.min(n - 1, i + 6); j++) { P[j].x += (P[j - 1].x + P[j + 1].x - 2 * P[j].x) * .25; P[j].y += (P[j - 1].y + P[j + 1].y - 2 * P[j].y) * .25; } } } if (!any) break; }
        for (let i = Math.max(0, from - 24); i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; P[i].th = Math.atan2(b.y - a.y, b.x - a.x); }
        for (let i = Math.max(0, from - 28); i < n; i++) { const a = P[Math.max(0, i - 3)], b = P[Math.min(n - 1, i + 3)], d = Math.hypot(b.x - a.x, b.y - a.y); P[i].k = d > .1 ? wrap(b.th - a.th) / d : 0; }
        for (let i = Math.max(0, from - 110); i < n; i++) P[i].u = Math.min(P[i].v, Math.sqrt(1.9 / (Math.abs(P[i].k) + (cfg.hw ? 1e-5 : 1e-4)))); // 굽은 곳에서는 옆으로 1.9 m/s²까지
        for (let i = n - 2; i >= Math.max(0, from - (cfg.hw ? 420 : 200)); i--) P[i].u = Math.min(P[i].u, Math.sqrt(P[i + 1].u ** 2 + 2 * (cfg.hw ? 1.1 : 1.4) * DS)); return this;
      }
    }
    return { hw: !!cfg.hw, make, CAR, DS, clamp, wrap, rng, gauss, kmax, box, distBox, overlap, smooth, Net, Path };
  };
  const C = make(); C.src = make; if (typeof module !== 'undefined' && module.exports) module.exports = C; else root.RC = C;
})(typeof self !== 'undefined' ? self : this);
