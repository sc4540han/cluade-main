/* 전국 길 안내: 정한 길을 따라 앞쪽 도로망(창)을 미리 만들고, 고속도로 구간은 따로 떼어 노선 자료로 만든다.
   작업 스레드와 node 시험에서 같은 코드를 쓴다. */
(function (root) {
  'use strict';
  const make = function (Nation, Gen, C, Hway) {
    const { TS } = Nation, clean = s => s && /[가-힣]/.test(s) && !/(터널|교|교차로|나들목|IC|JC)$/.test(s) ? s : '';
    class Guide {
      constructor(io) { this.N = new Nation(io); this.gen = new Gen(this.N); this.sent = new Set(); }
      async open() { await this.N.open(); return this; }
      near(x, y) { return this.N.near(x, y, 900).then(q => q || this.N.near(x, y, 6000)).then(q => q || this.N.near(x, y, 16000)); /* 산꼭대기를 골라도 가장 가까운 길로 */ }
      async plan(A, B, peek) { // 길을 찾고 화면에 쓸 요약을 만든다. peek이면 달리던 길은 건드리지 않는다
        const r = await this.N.route(A, B); if (r.err) return r; if (!peek) this.r = r; const S = r.steps, runs = [], bend = S.map(() => false); if (S.some(s => s.cl === 0 && s.link)) { await Hway.open(this); for (let i = 0; i < S.length; i++) if (S[i].cl === 0 && S[i].link) { let j = i; while (j + 1 < S.length && S[j + 1].cl === 0 && S[j + 1].link) j++; if (Hway.tight(this, S.slice(i, j + 1))) bend.fill(true, i, j + 1); i = j; } } for (let i = 0; i < S.length; i++) if (S[i].cl === 0 && !bend[i]) { let j = i; while (j + 1 < S.length && S[j + 1].cl === 0 && !bend[j + 1]) j++; const j0 = j; let k = i; while (k < j && S[k].link) k++; while (j > k && S[j].link) j--; /* 들고 나는 연결로는 시내 도로망에서 달린다 */ const len = S[j].S + S[j].len - S[k].S; if (len > 3500 && !S[k].link) runs.push({ i: k, j, a: S[k].S, b: S[j].S + S[j].len }); i = j0; } r.runs = runs;
        const G = this.N.G, line = [[A.x, A.y, 0]], nm = []; for (const s of S) { if (s.g !== undefined) { const k = s.rev ? G.a[s.g] : G.b[s.g]; line.push([G.x[k], G.y[k], s.S + s.len]); } const n = clean(s.nm); if (n && s.len > 60 && (!nm.length || nm[nm.length - 1][1] !== n)) nm.push([s.S, n]); } line.push([B.x, B.y, r.len]);
        if (!peek) { const act = S.filter(s => s.e); for (const s of S) if (s.g !== undefined && s.cl === 0) { const u = runs.find(q => s.S >= q.a && s.S < q.b); if (u && s.S > u.a + 120) continue; for (const q of await this.N.expand(s) || []) if (!u || q.S < u.a + 120) act.push(q); } /* 고속도로 들머리와 짧은 고속도로 토막은 시내 도로망에도 넣는다 */ this.gen.setRoute(act); this.sent.clear(); } return { len: r.len, t: r.t, runs: runs.map(u => ({ a: u.a, b: u.b })), line, names: nm, from: A.name || CLSK[A.cls], to: B.name || CLSK[B.cls], end: [B.x, B.y] };
      }
      peek(A, B) { return this.plan(A, B, true); }
      async span(a, b) { // 길의 a~b m를 실제 구간들로 편다. 못 펴는 간선은 새로 이어 붙이지 않고 알린다
        const o = []; for (const s of this.r.steps) { if (s.S + s.len < a || s.S > b) continue; const x = await this.N.expand(s); if (!x) { this.lost = (this.lost || 0) + 1; continue; } for (const q of x) if (q.S + q.len >= a && q.S <= b) o.push(q); } if (o.some(q => q.cl === 0)) for (const q of o) if (q.cl === 0) { const k = q.e.join('|'); const u = this.r.runs.find(u => q.S >= u.a && q.S < u.b); if (!this.gen.act.has(k) && (!u || q.S < u.a + 120)) { this.gen.act.add(k); this.gen.clear(); this.sent.clear(); } } return o;
      }
      inRun(S, m = 0) { return this.r.runs.find(u => S > u.a + m && S < u.b - m); }
      place(q, S) { // 구간 q 위 길 거리 S → [도로, 방향, 도로 위 거리(A→B)]
        const f = this.N.find({ a: q.e[0], b: q.e[1], k: q.e[2] }); if (!f || !this.gen.on(...f)) return null; const r = this.gen.road(...f), e = r.es.find(z => z.key === q.e.join('|')); if (!e) return null; const s0 = this.r.steps[0], first = q === s0 && q.S === 0, last = q === this.r.steps[this.r.steps.length - 1]; let d = Math.max(0, Math.min(q.len, S - q.S)); if (first) d += (f[0].len[f[1]] - q.len); const along = q.rev ? f[0].len[f[1]] - d : d, u = e.fw ? along : e.len - along; void last; return [r, e.fw ? (q.rev ? 1 : 0) : (q.rev ? 0 : 1), Math.max(0, Math.min(r.len, (e.s + u) * r.len / (r.raw || 1)))];
      }
      async window(S, far = 1150) { // S 둘레의 도로망. 목표는 길을 따라 far 앞(끝이면 목적지)
        const R = this.r, run = this.r.runs.find(u => u.a >= S - 30), stop = run ? Math.min(R.len, run.a + 70) : R.len, S1 = Math.min(stop, S + far), at = async S => { for (const q of await this.span(S - 1, S + 1)) { const p = this.place(q, S); if (p) return [q, ...p]; } return null; };
        const es = await this.span(Math.max(0, S - 250), S1 + 5), pts = []; for (let s = Math.max(0, S - 200); s < S1 + 60; s += 60) { const q = es.find(q => s >= q.S && s <= q.S + q.len); if (!q) continue; const f = this.N.find({ a: q.e[0], b: q.e[1], k: q.e[2] }); if (!f) continue; const [T, i] = f, d = Math.max(0, Math.min(1, (s - q.S) / (q.len || 1))), u = q.rev ? 1 - d : d, L = T.len[i] * u; let c = 0, x = 0, y = 0; for (let k = T.o[i] + 1; k < T.o[i + 1]; k++) { const ax = T.P[2 * k - 2], ay = T.P[2 * k - 1], bx = T.P[2 * k] - ax, by = T.P[2 * k + 1] - ay, l = Math.hypot(bx, by); if (c + l >= L || k === T.o[i + 1] - 1) { const t = l ? Math.min(1, (L - c) / l) : 0; x = T.ox + ax + bx * t; y = T.oy + ay + by * t; break; } c += l; } pts.push([x, y, s]); }
        if (!pts.length) return null; const near = pts.reduce((a, p) => Math.abs(p[2] - S) < Math.abs(a[2] - S) ? p : a); for (const p of pts) { const t = this.N.tile(Math.floor(p[0] / TS), Math.floor(p[1] / TS)); void t; } await this.N.around(near[0], near[1], 1400); for (const p of pts) await this.N.around(p[0], p[1], 500); const rs = this.gen.inBox(near[0] - 400, near[1] - 400, near[0] + 400, near[1] + 400); for (const p of pts) for (const r of this.gen.inBox(p[0] - 90, p[1] - 90, p[0] + 90, p[1] + 90)) rs.add(r);
        const M = this.gen.window(rs); M.light = 1; const js = M.js, roads = M.roads; M.jid = js.map(j => j.id); const ls = (p, end) => { const [q, r, dir, s] = p, o = []; for (let i = 0; i < r.nl; i++) { const k = M.key.seg.indexOf(`${r.key}:${dir}${i}`); if (k >= 0) { const A = this.gen.armOf(this.gen.junction(r.A), r, 0).T, B = this.gen.armOf(this.gen.junction(r.B), r, 1).T, L = Math.max(.5, r.len - A - B), t = dir ? r.len - B - s : s - A; o.push([k, Math.max(0, Math.min(L, t)), L]); } } return o; };
        let g = null, end = S1 >= R.len - 1, hw = !end && !!run && S1 >= run.a + 69; for (let s = S1; s > S && !g; s -= 40) { const p = await at(s); if (p) { const l = ls(p); if (l.length) g = { l, S: s, r: p[1].key, dir: p[2] }; } if (g && !end) break; }
        const st = await at(S), start = st ? ls(st) : []; M.goal = g; M.end = end; M.hw = hw; M.S = S; M.start = start; M.near = near; M.on = this.table(es, M); this.roads = roads; delete M.js; delete M.roads; return M;
      }
      table(es, M) { // 차로 → 길에서의 거리: [차로 열쇠의 앞부분, 도로 위 시작 거리, 방향, 길 거리]
        const o = {}, idx = new Map(M.edges.map((e, i) => [e.r + ':' + e.dir, i])); for (const q of es) { const p = this.place(q, q.S), z = this.place(q, q.S + q.len); if (!p || !z) continue; const i = idx.get(p[0].key + ':' + p[1]); if (i === undefined) continue; const A = this.gen.armOf(this.gen.junction(p[0].A), p[0], 0).T, B = this.gen.armOf(this.gen.junction(p[0].B), p[0], 1).T, L = Math.max(.5, p[0].len - A - B), f = s => p[1] ? p[0].len - B - s : s - A; (o[i] = o[i] || []).push([f(p[2]), f(z[2]), q.S, q.S + q.len, L]); } return o;
      }
      slim(M, org) { // 바로 앞 창에 이미 보낸 좌표는 빼고, 나머지는 움직이는 원점에서 잰 값으로 바꿔 보낸다
        const [ox, oy] = org || [0, 0], sh = P => { const o = new Float32Array(P.length); for (let i = 0; i < P.length; i += 2) { o[i] = P[i] - ox; o[i + 1] = P[i + 1] - oy; } return o; }, seen = new Set(M.key.seg), n = M.lanes.length; M.lanes = M.lanes.map((l, i) => [l[0], l[1], l[2], l[3], this.sent.has(M.key.seg[i]) ? 0 : sh(l[4]), l[5]]); M.links = M.links.map((l, i) => [l[0], l[1], l[2], l[3], this.sent.has(M.key.seg[n + i]) ? 0 : sh(l[4]), l[5], l[6], l[7]]); M.cross = M.cross.map(c => [sh(c[0]), c[1], c[2], c[3]]); M.walks = M.walks.map(w => [sh(w[0]), w[1], w[2]]); M.org = [ox, oy]; this.sent = seen; return M;
      }
    }
    const CLSK = { residential: '주택가 길', service: '이름 없는 길', track: '농로', unclassified: '마을길', living_street: '생활도로' }; Guide.clean = clean; return Guide;
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = make(require('./nation.js'), require('./netgen.js'), require('./core.js'), require('./hway.js')); else root.Guide = make(root.Nation, root.Gen, root.RC, root.Hway);
})(typeof self !== 'undefined' ? self : this);
