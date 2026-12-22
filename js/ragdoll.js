/* 차에 부딪친 사람의 몸: 관절 18개를 막대로 이은 래그돌(베를레 적분).
   부딪친 속도와 방향으로 튕겨 나가 차, 기둥, 바닥에 부딪히고, 잠시 뒤 스스로 일어난다. */
(() => {
  const T = THREE, N = ['pel', 'ch', 'nk', 'hd', 'sL', 'eL', 'wL', 'sR', 'eR', 'wR', 'hL', 'kL', 'aL', 'tL', 'hR', 'kR', 'aR', 'tR'];
  const LIMB = { hd: ['nk', 'hd'], nk: ['nk', 'hd'], sL: ['sL', 'eL'], eL: ['eL', 'wL'], wL: ['eL', 'wL'], sR: ['sR', 'eR'], eR: ['eR', 'wR'], wR: ['eR', 'wR'], hL: ['hL', 'kL'], kL: ['kL', 'aL'], aL: ['aL', 'tL'], tL: ['aL', 'tL'], hR: ['hR', 'kR'], kR: ['kR', 'aR'], aR: ['aR', 'tR'], tR: ['aR', 'tR'] };
  const RAD = { hd: .11, pel: .13, ch: .13, nk: .09 }, H = 1 / 120, UP = 3.4, RISE = 1.5;
  self.Ragdoll = class {
    constructor(model) { this.model = model; this.bones = []; model.traverse(b => { if (b.isBone) this.bones.push(b); }); this.by = {}; for (const k of N) this.by[k] = this.bones.find(b => b.name === k); this.base = this.by.pel && this.by.pel.position.y; this.ph = 0; this.ok = Object.values(this.by).every(Boolean); this.on = false; }
    walk(d) { // 걸은 거리만큼 다리와 팔을 움직인다
      const b = this.by, p = this.ph += d * 4.7, r = (k, x, z = 0) => b[k].rotation.set(x, 0, z);
      for (const [s, q] of [['L', p], ['R', p + Math.PI]]) { const h = -.05 - .42 * Math.sin(q), k = .14 + .85 * Math.max(0, Math.cos(q + .25)) ** 1.6; r('h' + s, h); r('k' + s, k); r('a' + s, -(h + k) * .75); r('t' + s, Math.max(0, -Math.sin(q)) * -.25); r('s' + s, .38 * Math.sin(q) + .05); r('e' + s, -.12 - .22 * Math.max(0, -Math.sin(q))); }
      b.pel.rotation.set(.03, .07 * Math.sin(p), 0); b.ch.rotation.set(.03, -.13 * Math.sin(p), 0); b.nk.rotation.set(-.02, .05 * Math.sin(p), 0); b.pel.position.y = this.base - .035 + .02 * Math.cos(2 * p);
    }
    start(f) {
      this.model.updateWorldMatrix(true, true); this.t = 0; this.acc = 0; this.on = true; this.p = {}; this.o = {}; this.landed = 0;
      this.rest = this.bones.map(b => ({ b, p: b.position.clone(), q: b.quaternion.clone(), w: b.getWorldQuaternion(new T.Quaternion()) }));
      for (const k of N) this.p[k] = this.by[k].getWorldPosition(new T.Vector3()); const p = this.p; p.hd.addScaledVector(new T.Vector3(0, 1, 0), .1); // 머리 가운데
      this.home = p.pel.y; this.M0 = this.frame(); this.dir0 = {}; for (const k in LIMB) this.dir0[k] = p[LIMB[k][1]].clone().sub(p[LIMB[k][0]]).normalize();
      const L = this.links = [], core = ['pel', 'ch', 'nk', 'sL', 'sR', 'hL', 'hR'], add = (a, b, s = 1) => L.push([a, b, p[a].distanceTo(p[b]), s]);
      core.forEach((a, i) => core.slice(i + 1).forEach(b => add(a, b))); add('nk', 'hd'); add('ch', 'hd', .5); for (const s of ['L', 'R']) { add('s' + s, 'e' + s); add('e' + s, 'w' + s); add('h' + s, 'k' + s); add('k' + s, 'a' + s); add('a' + s, 't' + s); add('k' + s, 't' + s, .4); }
      this.min = [['kL', 'kR', .14], ['aL', 'aR', .12], ['hd', 'pel', .5], ['wL', 'pel', .2], ['wR', 'pel', .2]]; for (const s of ['L', 'R']) this.min.push(['h' + s, 'a' + s, (p['h' + s].distanceTo(p['k' + s]) + p['k' + s].distanceTo(p['a' + s])) * .55], ['s' + s, 'w' + s, .22]);
      // 다리가 먼저 차이고 상체는 늦게 따라가 몸이 돈다. 실제보다 조금 크게 튕긴다
      const v = Math.hypot(f.vx, f.vy), dx = f.vx / (v || 1), dz = f.vy / (v || 1), g = Math.max(.4, v), side = f.n % 2 ? 1 : -1; this.speed = v;
      for (const k in p) { const h = Math.min(1, p[k].y / 1.7), s = g * (2.35 - 1.7 * h), u = 1.5 + g * (1.35 - .5 * h), y = side * (p[k].x * dz - p[k].z * dx - (p.pel.x * dz - p.pel.z * dx)) * 2; this.o[k] = p[k].clone().sub(new T.Vector3((dx * (s + y) + f.nx * f.sp * .6) * H, u * H, (dz * (s + y) + f.ny * f.sp * .6) * H)); }
    }
    frame() { const p = this.p, u = p.nk.clone().sub(p.pel).normalize(), s = p.sL.clone().sub(p.sR), f = s.clone().cross(u).normalize(); s.copy(u).cross(f).normalize(); this.fwd = f; return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(s, u, f)); }
    sub(boxes, W, D) {
      const p = this.p, o = this.o, d = new T.Vector3();
      for (const k in p) { const a = p[k], b = o[k], x = a.x, y = a.y, z = a.z; a.x += (a.x - b.x) * .9995; a.y += (a.y - b.y) * .9995 - 9.8 * H * H; a.z += (a.z - b.z) * .9995; b.set(x, y, z); }
      for (let n = 0; n < 8; n++) {
        for (const [a, b, r, s] of this.links) { d.copy(p[b]).sub(p[a]); const l = d.length() || 1e-6; d.multiplyScalar((l - r) / l * .5 * s); p[a].add(d); p[b].sub(d); }
        for (const [a, b, r] of this.min) { d.copy(p[b]).sub(p[a]); const l = d.length() || 1e-6; if (l < r) { d.multiplyScalar((l - r) / l * .5); p[a].add(d); p[b].sub(d); } }
        for (const k in p) {
          const a = p[k], b = o[k], r = RAD[k] || .06;
          for (const c of boxes) { // 차, 기둥: 가장 가까운 면으로 밀어낸다
            const X = a.x - c.x, Z = a.z - c.y, cs = Math.cos(c.th), sn = Math.sin(c.th), u = X * cs + Z * sn, v = -X * sn + Z * cs, pu = c.hl + r - Math.abs(u), pv = c.hw + r - Math.abs(v); if (pu <= 0 || pv <= 0) continue; const py = c.h(u) + r - a.y; if (py <= 0) continue;
            if (py < pu && py < pv) { a.y += py; b.x += (a.x - b.x) * .05; b.z += (a.z - b.z) * .05; } else if (pu < pv) { const s = Math.sign(u) * pu; a.x += cs * s; a.z += sn * s; } else { const s = Math.sign(v) * pv; a.x -= sn * s; a.z += cs * s; }
          }
          if (a.y < r) { const vy = a.y - b.y; a.y = r; if (n === 7) { if (vy < -.012) { this.landed = this.landed || this.t; b.y = a.y + vy * .28; } else b.y = a.y; b.x += (a.x - b.x) * .09; b.z += (a.z - b.z) * .09; } }
          if (a.y > 2.62) a.y = 2.62; a.x = Math.max(.12, Math.min(W - .12, a.x)); if (a.z < .12) a.z = .12;
        }
      }
      const f = this.fwd; if (f) for (const s of ['L', 'R']) { const h = p['h' + s], k = p['k' + s], a = p['a' + s], m = d.copy(h).add(a).multiplyScalar(.5).sub(k).dot(f); if (m > .02) { k.addScaledVector(f, m * .25); a.addScaledVector(f, -m * .12); } } // 무릎은 앞으로만 굽는다
    }
    pose() {
      const Mr = this.frame().multiply(this.M0.clone().invert()), want = new Map(), q = new T.Quaternion(), c = new T.Vector3(), root = this.by.pel, key = new Map(Object.entries(this.by).map(([k, b]) => [b, k]));
      root.position.copy(root.parent.worldToLocal(this.p.pel.clone()));
      for (const { b, w } of this.rest) { const k = key.get(b), g = Mr.clone().multiply(w); if (LIMB[k]) { const [i, j] = LIMB[k], d0 = this.dir0[k].clone().applyQuaternion(Mr); c.copy(this.p[j]).sub(this.p[i]).normalize(); q.setFromUnitVectors(d0, c); g.premultiply(q); } want.set(b, g); const P = want.get(b.parent) || b.parent.getWorldQuaternion(new T.Quaternion()); b.quaternion.copy(P.clone().invert().multiply(g)); }
    }
    step(dt, boxes, W, D) {
      if (!this.on) return; this.t += dt; const lift = this.t - UP;
      if (lift < 0) { this.acc = Math.min(.1, this.acc + dt); while (this.acc >= H) { this.acc -= H; this.sub(boxes, W, D); } this.pose(); return; }
      if (!this.from) { this.from = this.rest.map(({ b }) => ({ p: b.position.clone(), q: b.quaternion.clone() })); const t = this.p.pel.clone(); t.y = this.home; this.to = this.by.pel.parent.worldToLocal(t); }
      const k = Math.min(1, lift / RISE), e = k * k * (3 - 2 * k), late = Math.min(1, Math.max(0, k * 1.5 - .5)), l = late * late * (3 - 2 * late); // 다리를 모은 뒤 상체를 세운다
      this.rest.forEach(({ b, q }, i) => { const a = this.from[i], s = b === this.by.pel ? e : l; b.quaternion.copy(a.q).slerp(q, Math.max(s, e * .7)); if (b === this.by.pel) { b.position.copy(a.p).lerp(this.to, e); } });
    }
    stop() { if (!this.on) return; this.on = false; this.from = null; for (const { b, p, q } of this.rest) { b.position.copy(p); b.quaternion.copy(q); } }
  };
})();
