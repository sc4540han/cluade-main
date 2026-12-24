/* 전국 주행 한 번: 길 위의 거리 S를 재고, 앞쪽 도로망을 미리 받아 달리는 중에 갈아 끼우고, 고속도로와 시내를 이어 준다 */
(function (root) {
  'use strict';
  const make = function (C, World) {
    class Trip {
      constructor(api, plan, o = {}) { this.api = api; this.plan = plan; this.o = o; this.S = 0; this.at = -1e9; this.busy = false; this.stat = null; this.swaps = 0; this.fail = 0; this.log = []; this.tw = []; }
      run(S, m = 0) { return this.plan.runs.find(u => S >= u.a + m && S < u.b - 5); }
      goalOf(M) { const g = M.goal; if (!g) return null; const all = g.l.map(q => q[0]), q = g.l[0]; return M.end ? { seg: q[0], s: Math.max(Math.min(24, q[2] - 3), Math.min(q[2] - 3, q[1])), n: this.plan.to, frac: q[2] } : { seg: q[0], s: q[2], via: 1, all, n: this.plan.to }; }
      async load(S, old) { const t = Date.now(), M = await this.api.window(S, this.org, !old); if (!M) return null; const t1 = Date.now(), net = new C.Net(M, old); net.home = net.seg.filter(g => g.lane && g.len > 25); this.tw.push([t1 - t, Date.now() - t1]); return { M, net, goal: this.goalOf(M) }; }
      async begin(S, v = 0) { // 길 위 S에서 시내 주행을 시작한다
        S = Math.max(0, Math.min(this.plan.len - 30, S)); this.org = this.around(S); let W = null; for (let k = 0; k < 8 && !W; k++, S += 60) { const w = await this.load(S, null); if (!w || !w.goal || !w.M.start.length) continue; const H = w.net.field(w.goal.seg, w.goal.all && new Set(w.goal.all)), l = w.M.start.map(q => ({ seg: q[0], s: q[1] * w.net.seg[q[0]].len / q[2], h: H[q[0]] })).filter(q => isFinite(q.h)).sort((a, b) => a.h - b.h)[0]; if (!l) continue; const g = w.net.seg[l.seg]; if (l.s > g.len - 5) l.s = Math.max(0, g.len - 5); W = w; this.st = l; }
        if (!W) return null; this.fix(W); const w = new World(W.net, { ...this.o, nav: this, start: this.st, goal: W.goal }); if (!w.ego || !w.ego.dst) return null; w.ego.v = Math.min(v, w.net.seg[this.st.seg].v); if (this.stat) w.stat = this.stat; this.stat = w.stat; if (this.drv) w.driver.w = this.drv; this.w = w; this.cur = W; this.at = S; this.S = S; this.lastS = S; this.next = null; this.over = false; if (this.on) this.on('net', W); return w;
      }
      around(S) { const L = this.plan.line; let a = L[0]; for (const p of L) { if (p[2] > S + 400) break; a = p; } return [Math.round(a[0] / 1000) * 1000, Math.round(a[1] / 1000) * 1000]; }
      fix(W) { const g = W.goal; if (g && !g.via) g.s = g.s * W.net.seg[g.seg].len / g.frac; }
      where() { // 지금 자리의 길 거리. 교차로 안에서는 바로 앞 값을 쓴다
        const w = this.w, e = w.ego, P = e.path.p, p = P[Math.min(P.length - 1, e.i)], g = w.net.seg[p.seg]; if (!g || !g.lane) return this.S; const l = this.cur.M.on[g.e]; if (!l) return this.S; let b = null; for (const [a, z, S0, S1, L] of l) { const t = p.s / g.len * L, u = z > a ? Math.max(0, Math.min(1, (t - a) / (z - a))) : 0, d = t < a ? a - t : t > z ? t - z : 0; if (!b || d < b[0]) b = [d, S0 + u * (S1 - S0)]; } return b ? b[1] : this.S;
      }
      tick() { // 매 걸음 뒤에 부른다
        const w = this.w; if (!w || this.over) return; const e = w.ego; if (w.tick % 10 === 0) { this.S = this.where(); }
        if (this.next) { const n = this.next; this.next = null; if (e.stage === 'go') { const a = this.cur.M.org, b = n.M.org; if (a && b && (a[0] !== b[0] || a[1] !== b[1])) w.shiftBy(a[0] - b[0], a[1] - b[1]); if (w.swap(n.net)) { this.cur = n; w.aim(n.goal); this.at = n.M.S; this.swaps++; if (this.on) this.on('net', n); } else this.place(); } else this.next = n; }
        if (!this.busy && !this.next && !this.cur.M.end && this.S > this.at + 160) this.fetch(this.S);
        const hw = this.cur.M.hw && this.run(this.S, 14); if (hw && e.stage === 'go') { this.over = true; if (this.on) this.on('high', hw); return; } if (e.stage === 'done') { this.over = true; if (this.on) this.on('end'); }
      }
      fetch(S) { this.busy = true; const e = this.w.ego, far = this.org && Math.hypot(e.x, e.y) > 5000; /* 원점에서 멀어지면 원점을 옮긴 도로망을 통째로 다시 받는다 */ if (far) { this.from = this.org; this.org = [Math.round((e.x + this.org[0]) / 1000) * 1000, Math.round((e.y + this.org[1]) / 1000) * 1000]; } return this.pend = this.load(S, far ? null : this.cur.net).then(n => { this.busy = false; if (n && n.goal && !this.over) { this.fix(n); this.next = n; } else this.fail++; if (n && !n.goal) this.at = S; }, e => { this.busy = false; this.fail++; this.err = e; this.at = S - 80; }); }
      again() { const w = this.w, h = w.lastHit, k = w.net.M.key; if (h && k && !h.key) { h.key = [k.seg[h.ego.seg], k.seg[h.car.seg]]; h.org = this.cur.M.org; } this.log.push({ S: Math.round(this.S), t: Math.round(w.t), stuck: w.lastStuck, hit: w.lastHit, x: Math.round(w.ego.x), y: Math.round(w.ego.y) }); this.w.ego.stage = 'wait'; this.w.ego.v = 0; this.place(); }
      place() { if (this.held) return; const n = this.lastP !== undefined && this.S < this.lastP + 60 ? this.nP = (this.nP || 0) + 1 : this.nP = 0, S = this.S; if (!n) this.lastP = S; /* 같은 자리에서 또 막히면 조금씩 더 앞에서 */ this.held = true; const old = this.w; this.pend = this.begin(S + 12 + 30 * n, 0).then(w => { this.held = false; if (!w) { this.over = true; if (this.on) this.on('lost'); return; } w.log = old.log; w.t = old.t; w.tick = old.tick; w.onHard = old.onHard; if (this.on) this.on('world', w); }); }
    }
    return Trip;
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = make(require('./core.js'), require('./sim.js')); else root.Trip = make(root.RC, root.World);
})(typeof self !== 'undefined' ? self : this);
