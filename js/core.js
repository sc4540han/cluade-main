/* 자율주차 시뮬레이터 엔진: 화면과 무관한 순수 계산부 (단위: m, rad, s)
   좌표계: x 오른쪽, y 아래쪽. 차량 자세 (x, y, th)는 뒤차축 중심 기준. */
(function boot(root) {
  'use strict';
  const CAR = { wb: 2.6, front: 3.5, rear: 0.9, w: 1.8, maxSteer: 0.663 }; // 전장 4.4 m, 전폭 1.8 m
  const KMAX = Math.tan(CAR.maxSteer) / CAR.wb;  // 제어기가 쓸 수 있는 최대 곡률
  const KPLAN = 1 / 4.0;                         // 계획용 최대 곡률(제어 여유를 남김)
  const RDRIVE = 4.5;                            // 통로 주행용 회전반경
  const STALL_LEN = 5.0, PAR_LEN = 6.2, DS = 0.1, END = 0.4;
  const TAU = Math.PI * 2;
  const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function rng(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());

  // ---------- 주차장 배치 ----------
  // angle: 칸이 통로와 이루는 각도(90 직각, 60·45 빗각, 0 평행). 통로는 모두 왼쪽에서 오른쪽으로 가는 일방통행이다.
  // place: under(지하)만 기둥이 촘촘하고, 나머지는 가로등이 드문드문 선다
  function makeLayout({ W, H, stallW, aisle, angle = 90, rearIn = true, place = 'under' }) {
    const par = !angle, a = angle * Math.PI / 180, lane = Math.max(5, aisle), rows = [], aisles = [], stalls = [], pillars = [];
    const depth = par ? stallW : STALL_LEN * Math.sin(a) + stallW * Math.cos(a), pitch = par ? PAR_LEN : stallW / Math.sin(a), ext = par ? PAR_LEN : STALL_LEN * Math.cos(a) + stallW * Math.sin(a);
    let y = 0;
    const addRow = (yy, side, k) => rows.push({ y: yy, side, aisle: k, depth }); // side: 통로가 있는 방향
    while (H - y >= depth + aisle - 1e-9) {
      const k = aisles.length;
      addRow(y, 1, k);
      aisles.push(y + depth + aisle / 2);
      y += depth + aisle;
      if (H - y >= depth - 1e-9) { addRow(y, -1, k); y += depth; } else break;
    }
    const x0 = lane + END, usable = W - 2 * lane - 2 * END;
    const n = usable < ext ? 0 : Math.floor((usable - ext) / pitch + 1 + 1e-9), pad = (usable - (n - 1) * pitch - ext) / 2;
    rows.forEach((r, ri) => {
      // out: 칸에서 통로로 나가는 방향. 빗각은 차 앞머리가 진행 방향(+x)으로 눕도록 주차 방향에 맞춰 뒤집는다
      const out = r.side * (par ? Math.PI / 2 : rearIn ? a : Math.PI - a);
      for (let i = 0; i < n; i++) stalls.push({ id: stalls.length, x: x0 + pad + ext / 2 + i * pitch, y: r.y + depth / 2, w: stallW, su: par ? PAR_LEN : stallW, sv: par ? stallW : STALL_LEN, out, par, side: r.side, aisle: r.aisle, row: ri, col: i });
      for (const px of [lane + .2, W - lane - .2]) pillars.push({ x: px, y: r.y + depth / 2, th: 0, hl: .18, hw: Math.min(.4, depth / 2 - .3), row: ri });
    });
    // 등을 맞댄 두 줄 사이의 기둥: 차 뒤쪽 여유 안에 들어가며 실제 장애물로 계산한다
    const every = place === 'under' ? 4 : 8;
    for (let k = 1; k < rows.length; k++) if (rows[k].side > 0 && rows[k - 1].side < 0) {
      if (angle === 90) { if (n > 3) for (let i = place === 'under' ? 3 : 4; i < n; i += every) pillars.push({ x: x0 + pad + i * stallW, y: rows[k].y, th: 0, hl: .26, hw: .19, row: -1 }); continue; }
      const near = stalls.filter(t => t.row === k || t.row === k - 1).map(t => box(stallPose(t, rearIn), .12)), step = every * 2.1, x1 = W - x0;
      for (let q = x0 + step * .6; q < x1 - 1; q += step) for (let d = 0; d < 3; d += .15) { const o = [q + d, q - d].map(x => ({ x, y: rows[k].y, th: 0, hl: .2, hw: .17, row: -1 })).find(o => o.x > x0 + .5 && o.x < x1 - .5 && !near.some(b => overlap(b, o))); if (o) { pillars.push(o); break; } }
    }
    return { W, H, stallW, aisle, angle, place, par, depth, pitch, lane, rows, aisles, stalls, pillars, n, usedH: y, area: W * H };
  }
  // 칸 안의 좌표(옆으로 u, 통로 쪽으로 v)를 주차장 좌표로 바꾼다
  function spot(s, u, v) { const c = Math.cos(s.out), n = Math.sin(s.out); return [s.x + c * v - n * u, s.y + n * v + c * u]; }
  // 칸 안의 최종 자세. rearIn: 후진주차(앞이 통로 쪽)
  function stallPose(s, rearIn) {
    const mid = (CAR.front - CAR.rear) / 2; if (s.par) return { x: s.x - mid, y: s.y, th: 0 };
    const th = rearIn ? s.out : wrap(s.out + Math.PI);
    return { x: s.x - Math.cos(th) * mid, y: s.y - Math.sin(th) * mid, th };
  }

  // ---------- 충돌 검사(회전 사각형, 분리축) ----------
  function box(p, m = 0) {
    const c = (CAR.front - CAR.rear) / 2;
    return { x: p.x + Math.cos(p.th) * c, y: p.y + Math.sin(p.th) * c, th: p.th, hl: (CAR.front + CAR.rear) / 2 + m, hw: CAR.w / 2 + m };
  }
  function corners(b) {
    const c = Math.cos(b.th), s = Math.sin(b.th);
    return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [b.x + c * b.hl * i - s * b.hw * j, b.y + s * b.hl * i + c * b.hw * j]);
  }
  function overlap(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, r = a.hl + a.hw + b.hl + b.hw;
    if (dx * dx + dy * dy > r * r) return false;
    const ca = Math.cos(a.th), sa = Math.sin(a.th), cb = Math.cos(b.th), sb = Math.sin(b.th);
    const C = Math.abs(ca * cb + sa * sb), S = Math.abs(ca * sb - sa * cb);
    return Math.abs(dx * ca + dy * sa) <= a.hl + b.hl * C + b.hw * S && Math.abs(-dx * sa + dy * ca) <= a.hw + b.hl * S + b.hw * C &&
      Math.abs(dx * cb + dy * sb) <= b.hl + a.hl * C + a.hw * S && Math.abs(-dx * sb + dy * cb) <= b.hw + a.hl * S + a.hw * C;
  }
  function inside(L, b) {
    const c = Math.cos(b.th), s = Math.sin(b.th);
    for (let k = 0; k < 4; k++) {
      const i = k < 2 ? 1 : -1, j = k % 2 ? 1 : -1;
      const x = b.x + c * b.hl * i - s * b.hw * j, y = b.y + s * b.hl * i + c * b.hw * j;
      if (x < 0 || x > L.W || y < 0) return false;
      if (y > L.H && x > L.lane && x < L.W - L.lane) return false; // 아래쪽은 입구·출구만 열려 있음
    }
    return true;
  }
  function free(L, obs, p, m) {
    const b = box(p, m);
    if (!inside(L, b)) return false;
    for (const o of obs) if (overlap(b, o)) return false;
    return true;
  }

  // ---------- 경로 조각 ----------
  function move(p, k, d) { // 곡률 k로 부호 있는 거리 d만큼 이동
    const t = p.th + k * d;
    return Math.abs(k) < 1e-9 ? { x: p.x + Math.cos(p.th) * d, y: p.y + Math.sin(p.th) * d, th: p.th }
      : { x: p.x + (Math.sin(t) - Math.sin(p.th)) / k, y: p.y - (Math.cos(t) - Math.cos(p.th)) / k, th: t };
  }
  function sample(p, k, len, dir, out, tag) {
    const n = Math.max(1, Math.ceil(len / DS));
    for (let i = 1; i <= n; i++) { const q = move(p, k, dir * len * i / n); q.k = k; q.dir = dir; q.tag = tag; out.push(q); }
    return move(p, k, dir * len);
  }
  // Dubins(원호-직선-원호) 최단 전진 경로. 한 바퀴 도는 해는 버린다.
  function dubins(a, b, R) {
    let best = null;
    const mod = t => { t %= TAU; if (t < 0) t += TAU; return t > TAU - 1e-6 ? 0 : t; };
    for (const s1 of [1, -1]) for (const s2 of [1, -1]) {
      const c1x = a.x - Math.sin(a.th) * R * s1, c1y = a.y + Math.cos(a.th) * R * s1;
      const c2x = b.x - Math.sin(b.th) * R * s2, c2y = b.y + Math.cos(b.th) * R * s2;
      const dx = c2x - c1x, dy = c2y - c1y, D = Math.hypot(dx, dy);
      let th, st;
      if (s1 === s2) { st = D; th = D < 1e-9 ? a.th : Math.atan2(dy, dx); }
      else { if (D < 2 * R) continue; st = Math.sqrt(D * D - 4 * R * R); th = Math.atan2(dy, dx) + s1 * Math.atan2(2 * R, st); }
      const t1 = mod(s1 * (th - a.th)), t2 = mod(s2 * (b.th - th));
      if (t1 + t2 > Math.PI * 1.1) continue;
      const len = R * (t1 + t2) + st;
      if (!best || len < best.len) best = { len, segs: [[s1 / R, R * t1], [0, st], [s2 / R, R * t2]] };
    }
    return best;
  }
  function dubinsPath(a, b, tag) {
    const d = dubins(a, b, RDRIVE); if (!d) return null;
    const out = []; let p = a;
    for (const [k, l] of d.segs) if (l > 1e-4) p = sample(p, k, l, 1, out, tag);
    out.len = d.len; return out;
  }
  const clearPath = (L, obs, path, m) => { for (const q of path) if (!free(L, obs, q, m)) return false; return true; }; // 0.1 m마다 본다. 두 점씩 건너뛰면 그 사이에 모서리가 스칠 수 있다

  // ---------- Hybrid A*: 주차 칸에서 바깥으로 탐색 ----------
  // 차량 운동은 되돌릴 수 있으므로, 좁은 칸에서 시작하면 최종 자세가 정확히 맞는다.
  class Heap {
    constructor() { this.a = []; }
    push(n) { const a = this.a; let i = a.push(n) - 1; while (i) { const p = i - 1 >> 1; if (a[p].f <= n.f) break; a[i] = a[p]; i = p; } a[i] = n; }
    pop() { const a = this.a, t = a[0], n = a.pop(); if (a.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1].f < a[c].f) c++; if (a[c].f >= n.f) break; a[i] = a[c]; i = c; } a[i] = n; } return t; }
  }
  const LV = [0, 1, -1, .5, -.5], STEP = 0.45, XY = 0.25, TH = Math.PI / 36;
  function hybrid(L, obsAll, pose, anchors, inbound, opt) {
    const m = opt.margin, ay = opt.aisleY, obs = obsAll.filter(o => Math.hypot(o.x - pose.x, o.y - pose.y) < 17);
    if (!free(L, obs, pose, Math.min(m, .02))) return null;
    const heap = new Heap(), closed = new Set(), explored = [];
    const h = p => 1.2 * (Math.abs(wrap(p.th)) / KPLAN * .8 + Math.abs(p.y - ay) * .6);
    heap.push({ p: pose, g: 0, f: h(pose), dir: 0, lv: 0, up: null });
    let n = 0;
    while (heap.a.length && n < opt.maxNodes) {
      const c = heap.pop(), p = c.p;
      const key = (Math.round(p.x / XY) + 400) * 1e6 + (Math.round(p.y / XY) + 400) * 1e3 + (Math.round((wrap(p.th) + Math.PI) / TH) % 72) * 2 + (c.dir > 0 ? 1 : 0);
      if (closed.has(key)) continue; closed.add(key); n++;
      if (explored.length < 1500) explored.push([p.x, p.y]);
      if (Math.abs(wrap(p.th)) < 1.2) for (const a of anchors) {
        const s = inbound ? dubinsPath(a, p, 'drive') : dubinsPath(p, a, 'drive');
        if (s && clearPath(L, obsAll, s, m)) { // 칸 주변만이 아니라 전체 장애물과 비교
          const moves = []; for (let q = c; q.up; q = q.up) moves.push(q); // 바깥쪽 → 칸 순서
          const path = [];
          if (inbound) { path.push(...s); for (const q of moves) sample(q.p, q.k, STEP, -q.dir, path, 'park'); }
          else { moves.reverse(); for (const q of moves) sample(q.up.p, q.k, STEP, q.dir, path, 'park'); path.push(...s); }
          if (moves.length && !clearPath(L, obs, path.filter(q => q.tag === 'park' && Math.hypot(q.x - pose.x, q.y - pose.y) > .6), Math.min(m, .04))) continue; // 탐색은 0.23 m 간격이라 완성된 경로를 촘촘히 다시 본다
          return { path, anchor: a, nodes: n, explored };
        }
      }
      for (const dir of [1, -1]) for (const lv of LV) {
        const k = lv * KPLAN, q = move(p, k, dir * STEP);
        if (!free(L, obs, move(p, k, dir * STEP / 2), m) || !free(L, obs, q, m)) continue;
        const g = c.g + STEP * (dir > 0 ? 1 : 1.15) + (c.dir && c.dir !== dir ? 3 : 0) + Math.abs(lv - c.lv) * .12;
        heap.push({ p: q, g, f: g + h(q), dir, lv, k, up: c });
      }
    }
    return null;
  }

  // ---------- 전체 경로 ----------
  const entryPose = L => ({ x: L.lane / 2, y: L.H + 4, th: -Math.PI / 2 });
  const exitPose = L => ({ x: L.W - L.lane / 2, y: L.H + 7, th: Math.PI / 2 });
  function finish(parts, extra) {
    const path = [].concat(...parts); let len = 0, cusps = 0;
    for (let i = 1; i < path.length; i++) { len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y); if (path[i].dir !== path[i - 1].dir) cusps++; }
    return Object.assign({ path, len, cusps }, extra);
  }
  function planIn(L, obs, stall, opt, from) {
    const ay = L.aisles[stall.aisle], start = from || entryPose(L), o = { margin: .07, maxNodes: 8000, rearIn: true, ...opt, aisleY: ay };
    const inAisle = Math.abs(start.y - ay) < L.aisle / 2 && Math.abs(wrap(start.th)) < .8;
    const anchors = inAisle ? [start] : [];
    if (!inAisle) {
      if (Math.abs(wrap(start.th + Math.PI / 2)) > .5 || start.y < ay + RDRIVE - .05) return null; // 이미 지나친 통로
      const ex = L.lane / 2 + RDRIVE;
      for (const x of [stall.x - 6, stall.x - 9, ex]) if (x >= ex) anchors.push({ x, y: ay, th: 0 });
      anchors.push({ x: L.lane / 2, y: ay + RDRIVE, th: -Math.PI / 2 });
    }
    const r = hybrid(L, obs, stallPose(stall, o.rearIn), anchors, true, o);
    if (!r) return null;
    const lead = [];
    if (!inAisle) {
      const turn = { x: L.lane / 2, y: ay + RDRIVE, th: -Math.PI / 2 };
      sample(start, 0, Math.max(.01, start.y - turn.y), 1, lead, 'drive');
      if (r.anchor.th === 0) { const d = dubinsPath(turn, r.anchor, 'drive'); if (!d) return null; lead.push(...d); }
      if (!clearPath(L, obs, lead, Math.min(o.margin, .05))) return null;
    }
    return finish([lead, r.path], { nodes: r.nodes, explored: r.explored });
  }
  function exitTail(L, obs, a, ay, m) {
    const xr = L.W - L.lane / 2, down = { x: xr, y: ay + RDRIVE, th: Math.PI / 2 }, out = [];
    if (a.th === 0) { const d = dubinsPath(a, down, 'drive'); if (!d) return null; out.push(...d); }
    sample(down, 0, Math.max(.01, exitPose(L).y - down.y), 1, out, 'drive');
    return clearPath(L, obs, out, m) ? out : null;
  }
  function planOut(L, obs, stall, pose, opt) {
    const ay = L.aisles[stall.aisle], ex = L.W - L.lane / 2 - RDRIVE, o = { margin: .07, maxNodes: 8000, ...opt, aisleY: ay };
    const anchors = [stall.x + 6, stall.x + 9, ex].filter(x => x <= ex).map(x => ({ x, y: ay, th: 0 }));
    anchors.push({ x: L.W - L.lane / 2, y: ay + RDRIVE, th: Math.PI / 2 });
    const r = hybrid(L, obs, pose, anchors, false, o); if (!r) return null;
    const tail = exitTail(L, obs, r.anchor, ay, Math.min(o.margin, .05)); if (!tail) return null;
    return finish([r.path, tail], { nodes: r.nodes, explored: r.explored });
  }
  // 빈칸을 못 찾았을 때 그대로 빠져나가는 경로
  function planLeave(L, obs, pose) {
    for (let k = L.aisles.length - 1; k >= 0; k--) {
      const ay = L.aisles[k], a = { x: L.W - L.lane / 2 - RDRIVE, y: ay, th: 0 };
      const inAisle = Math.abs(pose.y - ay) < L.aisle / 2 && Math.abs(wrap(pose.th)) < .8;
      if (!inAisle && pose.y < ay + RDRIVE - .05) continue;
      const lead = [];
      let from = pose;
      if (!inAisle) { sample(pose, 0, Math.max(.01, pose.y - ay - RDRIVE), 1, lead, 'drive'); from = { x: L.lane / 2, y: ay + RDRIVE, th: -Math.PI / 2 }; }
      let s = dubinsPath(from, a, 'drive'), tail = s && exitTail(L, obs, a, ay, .04);
      if (!s || !tail) { const b = { x: L.W - L.lane / 2, y: ay + RDRIVE, th: Math.PI / 2 }; s = dubinsPath(from, b, 'drive'); tail = s && exitTail(L, obs, b, ay, .04); }
      if (s && tail && clearPath(L, obs, lead.concat(s), .03)) return finish([lead, s, tail], { nodes: 0, explored: [] });
    }
    return null;
  }

  const parkedBox = (s, rearIn, r) => { const p = stallPose(s, rearIn); if (r) { p.x += (r() - .5) * .08; p.th += (r() - .5) * .014; } return p; };
  // 최악 조건 검사: 목표 칸을 뺀 모든 칸이 꽉 찬 상태에서 양 끝·가운데 칸에 넣고 뺄 수 있는가
  function feasible(p, opt) {
    const L = makeLayout(p); if (!L.n) return { ok: false, L };
    const list = [], mid = L.n >> 1; let cusps = 0, len = 0;
    for (const c of new Set([mid, 0, L.n - 1])) for (const k of new Set([0, L.rows.length - 1])) list.push(L.stalls[k * L.n + c]);
    for (const s of list) {
      const obs = L.stalls.filter(t => t !== s && Math.abs(t.x - s.x) < 60).map(t => box(stallPose(t, L.angle === 90 || opt.rearIn !== false))).concat(L.pillars);
      const a = planIn(L, obs, s, opt); if (!a || a.cusps > (opt.maxCusps || 9)) return { ok: false, L, stall: s };
      const b = planOut(L, obs, s, stallPose(s, opt.rearIn !== false), opt); if (!b) return { ok: false, L, stall: s };
      cusps = Math.max(cusps, a.cusps); len += a.len / list.length;
    }
    return { ok: true, L, cusps, len };
  }

  // 최적 배치 탐색: 수용 대수가 많은 순, 같으면 여유가 큰 순으로 검사해 처음 통과한 배치를 고른다
  function candidates(site, minW) {
    const out = [], lo = site.angle === 90 || site.angle == null ? 36 : 30;
    for (let w = Math.round(minW * 20); w <= 52; w++) for (let a = lo; a <= 70; a += 2) { const p = { ...site, stallW: w / 20, aisle: a / 10 }; out.push({ ...p, n: makeLayout(p).stalls.length }); }
    return out.sort((x, y) => y.n - x.n || (y.stallW * 3 + y.aisle) - (x.stallW * 3 + x.aisle));
  }

  // ---------- 주행 시뮬레이션 ----------
  const RAYS = 180, RANGE = 14;
  function rayBox(ox, oy, dx, dy, b) {
    const c = Math.cos(b.th), s = Math.sin(b.th), px = ox - b.x, py = oy - b.y;
    const lx = px * c + py * s, ly = -px * s + py * c, vx = dx * c + dy * s, vy = -dx * s + dy * c;
    let t0 = -1e9, t1 = 1e9;
    for (const [o, v, h] of [[lx, vx, b.hl], [ly, vy, b.hw]]) {
      if (Math.abs(v) < 1e-9) { if (Math.abs(o) > h) return Infinity; continue; }
      let a = (-h - o) / v, e = (h - o) / v; if (a > e) [a, e] = [e, a];
      if (a > t0) t0 = a; if (e < t1) t1 = e;
    }
    return t0 <= t1 && t0 > 0 ? t0 : Infinity;
  }
  function distBox(x, y, b) {
    const c = Math.cos(b.th), s = Math.sin(b.th), px = x - b.x, py = y - b.y;
    return Math.hypot(Math.max(0, Math.abs(px * c + py * s) - b.hl), Math.max(0, Math.abs(-px * s + py * c) - b.hw));
  }

  // 속도 계획: 곡률·주차 구간 제한 후 뒤에서부터 감속 한계 적용
  function profile(P, vd = 2.8) {
    for (let i = P.length - 1; i >= 0; i--) {
      const q = P[i], n = P[i + 1]; q.v = q.tag === 'park' ? .9 : Math.abs(q.k) > .05 ? 1.7 : vd;
      const stop = !n || n.dir !== q.dir; q.end = stop;
      q.v = stop ? 0 : Math.min(q.v, Math.sqrt(n.v * n.v + 2 * .8 * DS));
    }
    return P;
  }

  class Sim {
    constructor(params) { this.p = { W: 48, H: 39, stallW: 2.1, aisle: 4.6, fill: .7, rearIn: true, margin: .07, noise: 1, localize: true, safety: true, strategy: 'near', auto: true, seed: 7, angle: 90, place: 'under', people: 0, traffic: 0, ...params }; this.reset(); }
    get ped() { return this.world.peds.find(m => m.cross) || null; }
    reset() {
      this.r = rng(this.p.seed); this.L = makeLayout(this.p); this.t = 0;
      this.cars = new Map(); this.carts = new Map(); this.fallen = null; this.falls = 0; this.ego = null; this.log = []; this.want = null; this.wait = .5; this.full = false;
      this.stats = { parked: 0, left: 0, hit: 0, people: 0, off: 0, stops: 0, time: 0, len: 0, cusps: 0, err: 0 };
      const ids = this.L.stalls.map(s => s.id);
      for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      for (const id of ids.slice(0, Math.round(ids.length * this.p.fill))) this.addCar(id);
      this.tags = this.L.pillars.map(p => [p.x, p.y]);
      for (let x = 6; x < this.L.W - 3; x += 8) this.tags.push([x, 0], [x, this.L.H]);
      for (const r of this.L.rows) for (let x = this.L.lane + 6; x < this.L.W - this.L.lane; x += 7) this.tags.push([x, r.y + r.depth / 2]);
      for (let y = 5; y < this.L.H; y += 8) this.tags.push([0, y], [this.L.W, y]);
      this.world = new api.World(this);
    }
    say(tag, text) { this.log.unshift({ t: this.t, tag, text }); if (this.log.length > 40) this.log.pop(); }
    addCar(id) { this.cars.set(id, { pose: parkedBox(this.L.stalls[id], this.p.rearIn, this.r), hue: Math.floor(this.r() * 6), look: Math.floor(this.r() * 1e4) }); }
    known() { const o = this.L.pillars.slice(); for (const c of this.cars.values()) o.push(box(c.pose)); for (const c of this.carts.values()) if (c.seen) o.push(c.b); return o; }
    actual() { const o = this.L.pillars.slice(); for (const c of this.cars.values()) o.push(box(c.pose)); for (const c of this.carts.values()) o.push(c.b); for (const a of this.world.cars) o.push(a.b); return o; }
    plannable(me) { return this.known().concat(this.world.reserved(me)); } // 다른 차가 가고 있는 칸은 이미 찬 것으로 본다
    wake() { this.full = false; if (!this.ego) this.wait = .3; }
    toggleCart(id) { this.wake(); if (this.carts.delete(id)) return; const s = this.L.stalls[id]; if (!this.cars.has(id) && !(this.ego && this.ego.stall === s && this.ego.stage === 'park')) this.carts.set(id, { b: { x: s.x, y: s.y, th: .3, hl: .5, hw: .32 }, seen: false }); }
    // 판단: 후보 칸을 비용순으로 정렬하고 실제로 경로가 나오는 첫 칸을 고른다
    choose(from) {
      const L = this.L, occ = s => this.cars.has(s.id) || (this.carts.get(s.id) || {}).seen || this.world.busy(s, this.ego), obs = this.plannable(this.ego);
      let c = L.stalls.filter(s => !occ(s));
      if (from) c = c.filter(s => s.x > from.x - 1 || Math.abs(from.y - L.aisles[s.aisle]) > L.aisle / 2);
      const nb = s => [-1, 1].reduce((n, d) => { const t = L.stalls[s.id + d]; return n + (t && t.row === s.row && this.cars.has(t.id) ? 1 : 0); }, 0);
      const drive = s => (L.H - L.aisles[s.aisle]) + s.x;
      const cost = s => this.p.strategy === 'deep' ? -drive(s) : drive(s) + 3 * nb(s);
      c.sort((a, b) => cost(a) - cost(b));
      if (this.want != null) { const w = L.stalls[this.want]; if (c.includes(w)) c = [w, ...c.filter(s => s !== w)]; }
      const t0 = Date.now();
      for (const s of c.slice(0, 6)) {
        const plan = planIn(L, obs, s, this.p, from);
        if (plan) { plan.ms = Date.now() - t0; if (this.want === s.id) this.want = null; return { stall: s, plan }; }
      }
      return null;
    }
    spawn() {
      const p = entryPose(this.L), r = this.r; if (!this.world.clear(p)) return null; const ch = this.choose(null); if (!ch) return false;
      this.ego = this.makeEgo(p, 'in', ch.stall); this.follow(ch.plan);
      this.ego.est = { x: p.x + gauss(r) * .05, y: p.y + gauss(r) * .05, th: p.th + gauss(r) * .01 };
      this.say('판단', `${this.name(ch.stall)} 선택, 경로 ${ch.plan.len.toFixed(0)} m, 탐색 노드 ${ch.plan.nodes.toLocaleString()}개`);
      return true;
    }
    name(s) { return `${String.fromCharCode(65 + s.row)}${s.col + 1}번 칸`; }
    makeEgo(p, mode, stall) { return { ...p, est: { ...p }, P: [[.0025, 0, 0], [0, .0025, 0], [0, 0, .0001]], v: 0, steer: 0, mode, stall, t0: this.t, stage: 'drive', brake: false, hold: 0, gate: Infinity, c: 0, B: [], things: [], bias: [gauss(this.r) * .01, gauss(this.r) * .01], hits: [], odd: [], maxErr: 0, trail: [], tick: 0 }; }
    depart(id) {
      if (this.ego) return false; const c = this.cars.get(id); if (!c) return false;
      const s = this.L.stalls[id]; this.cars.delete(id);
      const plan = planOut(this.L, this.plannable(null), s, c.pose, this.p);
      if (!plan) { this.cars.set(id, c); this.say('판단', `${this.name(s)}에서 나올 경로가 없습니다`); return false; }
      this.ego = this.makeEgo(c.pose, 'out', s); this.ego.hue = c.hue; this.ego.gate = 0; this.follow(plan); this.say('판단', `${this.name(s)} 출차, 경로 ${plan.len.toFixed(0)} m`); return true;
    }
    follow(plan) {
      const e = this.ego; profile(plan.path); e.plan = plan; e.i = 0; e.c = 0; e.B = []; e.atomic = false;
    }
    sendPed() { // 진로 앞을 가로질러 건너는 사람. 차를 보지 않는다
      const e = this.ego; if (!e || this.ped || this.fallen) return false;
      const P = e.plan.path, q = P[Math.min(P.length - 1, e.i + 75)];
      if (!q || P[e.i].tag !== 'drive' || q.tag !== 'drive' || q.y > this.L.H - 1) return false;
      const sg = this.driver && this.r() < .5 ? -1 : 1, nx = -Math.sin(q.th) * sg, ny = Math.cos(q.th) * sg, w = this.L.aisle / 2 - .3;
      this.world.cross(q.x - nx * w, q.y - ny * w, nx, ny, 2 * w, this.driver ? .8 + this.r() * .8 : 1.2); this.say('인지', '보행자가 통로에 들어섰습니다'); return true;
    }
    track(hits, dt) { // 라이다에 잡힌 움직이는 물체의 위치와 속도. 물체 구분은 됐다고 보고 측정 잡음만 섞는다
      const e = this.ego, r = this.r, n = this.p.noise, T = e.tracks || (e.tracks = new Map());
      for (const [o, k] of hits) { const w = o.who; let t = T.get(w); const x = w.x + (r() - .5) * .12 * n, y = w.y + (r() - .5) * .12 * n; if (!t) T.set(w, t = { x, y, vx: 0, vy: 0, car: !!w.path, w }); else { t.x += .7 * (x - t.x); t.y += .7 * (y - t.y); } t.vx += .5 * (w.vx + (r() - .5) * .25 * n - t.vx); t.vy += .5 * (w.vy + (r() - .5) * .25 * n - t.vy); t.th = w.th; t.miss = 0; t.hit = k; }
      for (const [w, t] of T) if (!hits.has(w.o)) { t.x += t.vx * dt; t.y += t.vy * dt; if (++t.miss > 4) T.delete(w); }
      e.things = [...T.values()];
    }
    sense() { // 라이다: 실제 장애물에 광선을 쏘고, 지도에 없는 점을 골라낸다
      const e = this.ego, ox = e.x + Math.cos(e.th) * 1.3, oy = e.y + Math.sin(e.th) * 1.3, obs = this.actual().concat(this.world.pedBoxes()), close = o => Math.hypot(o.x - ox, o.y - oy) < RANGE + 3, near = obs.filter(close), known = this.known().filter(close), got = new Map(); e.hits = []; e.odd = [];
      for (let i = 0; i < RAYS; i++) {
        const a = e.th + i / RAYS * TAU, dx = Math.cos(a), dy = Math.sin(a); let d = Infinity, at = null;
        for (const o of near) { const t = rayBox(ox, oy, dx, dy, o); if (t < d) { d = t; at = o; } }
        if (d > RANGE) { e.hits.push([ox + dx * RANGE, oy + dy * RANGE, 0]); continue; }
        d += gauss(this.r) * .02 * this.p.noise; const x = ox + dx * d, y = oy + dy * d, odd = known.every(k => distBox(x, y, k) > .2);
        e.hits.push([x, y, odd ? 2 : 1]); if (odd) e.odd.push([x, y]); if (at.who) got.set(at, (got.get(at) || 0) + 1);
      }
      this.track(got, .1);
      for (const [id, c] of this.carts) if (!c.seen && e.odd.filter(([x, y]) => distBox(x, y, c.b) < .15).length >= 2) {
        c.seen = true; this.say('인지', `${this.name(this.L.stalls[id])}에서 지도에 없는 물체 발견`);
        const cur = e.plan.path.slice(e.i);
        if (e.mode === 'in' && !clearPath(this.L, [c.b], cur, .05)) this.replan();
      }
    }
    replan() {
      const e = this.ego, ch = this.choose({ x: e.est.x, y: e.est.y, th: e.est.th });
      if (ch) { e.stall = ch.stall; this.follow(ch.plan); this.say('판단', `${this.name(ch.stall)}으로 경로 재계획`); return; }
      const p = planLeave(this.L, this.known(), { ...e.est });
      if (p) { e.mode = 'leave'; this.follow(p); this.say('판단', '이 통로에 대안이 없어 한 바퀴 돌아 나갑니다'); }
      else { e.stage = 'stuck'; e.done = this.t; this.say('안전', '안전한 경로가 없어 정지했습니다'); }
    }
    locate(dt) { // 확장 칼만 필터: 주행계로 예측하고 기둥·벽·천장 마커로 보정
      const e = this.ego, n = this.p.noise, r = this.r, s = e.est, P = e.P;
      const v = e.v * (1 + e.bias[0] * n) + gauss(r) * .02 * n * Math.min(1, Math.abs(e.v)), w = e.v * Math.tan(e.steer) / CAR.wb + (e.bias[1] * .6 * Math.min(1, Math.abs(e.v)) + gauss(r) * .01) * n;
      const th = s.th + w * dt / 2, ax = -v * dt * Math.sin(th), ay = v * dt * Math.cos(th);
      s.x += v * dt * Math.cos(th); s.y += v * dt * Math.sin(th); s.th = wrap(s.th + w * dt);
      const F = [[1, 0, ax], [0, 1, ay], [0, 0, 1]], mul = (A, B) => A.map(a => B[0].map((_, j) => a.reduce((q, x, k) => q + x * B[k][j], 0))), T = A => A[0].map((_, j) => A.map(a => a[j]));
      let Q = mul(mul(F, P), T(F)); Q[0][0] += 1e-5; Q[1][1] += 1e-5; Q[2][2] += 3e-6;
      if (!this.p.localize) e.used = [];
      else if (e.tick % 2 === 0) {
        e.used = [];
        const near = this.tags.map(m => [m, Math.hypot(m[0] - e.x, m[1] - e.y)]).filter(a => a[1] < 16 && a[1] > .8).sort((a, b) => a[1] - b[1]).slice(0, 6);
        for (const [m, d] of near) {
          e.used.push(m);
          const zr = d + gauss(r) * .05 * n, zb = Math.atan2(m[1] - e.y, m[0] - e.x) - e.th + gauss(r) * .008 * n;
          const dx = m[0] - s.x, dy = m[1] - s.y, q = Math.hypot(dx, dy);
          for (const [y, H, R] of [[zr - q, [-dx / q, -dy / q, 0], .0025], [null, null, .00007]]) {
            let yy = y, HH = H;
            if (!HH) { const x2 = m[0] - s.x, y2 = m[1] - s.y, q2 = x2 * x2 + y2 * y2; yy = wrap(zb - (Math.atan2(y2, x2) - s.th)); HH = [y2 / q2, -x2 / q2, -1]; }
            const PH = Q.map(a => a[0] * HH[0] + a[1] * HH[1] + a[2] * HH[2]), S = HH[0] * PH[0] + HH[1] * PH[1] + HH[2] * PH[2] + R * Math.max(.2, n * n), K = PH.map(a => a / S);
            s.x += K[0] * yy; s.y += K[1] * yy; s.th = wrap(s.th + K[2] * yy); Q = Q.map((a, i) => a.map((x, j) => x - K[i] * PH[j]));
          }
        }
      }
      e.P = Q; e.locErr = Math.hypot(s.x - e.x, s.y - e.y);
    }
    control(dt) {
      if (this.driver) { // 신경망이 핸들과 페달을 모두 맡는다
        const e = this.ego; if (this.driver.drive(e, dt, e.things || [])) { e.stage = 'done'; e.done = this.t; } else if (Math.abs(e.lat) > 1.1 || Math.abs(e.he) > 1 || e.past > .9) this.fail('off', '신경망이 경로를 벗어났습니다'); else if (Math.abs(e.v) > .03 || (e.gate - e.i) * DS < .9) e.idle = 0; else if ((e.idle = (e.idle || 0) + dt * (e.seen && e.seen.near ? .3 : 1)) > 9) this.fail('off', '신경망이 멈춰 선 채 움직이지 않습니다'); return;
      }
      const e = this.ego, P = e.plan.path, s = e.est;
      let best = e.i, bd = Infinity;
      for (let i = e.i; i < Math.min(P.length, e.i + 14); i++) { const d = Math.hypot(P[i].x - s.x, P[i].y - s.y); if (d < bd) { bd = d; best = i; } if (P[i].end) break; }
      e.i = best; let q = P[best];
      const along = ((s.x - q.x) * Math.cos(q.th) + (s.y - q.y) * Math.sin(q.th)) * q.dir;
      if (q.end && along > -.02) { // 구간 끝: 완전히 멈춘 뒤 전진·후진 전환
        if (Math.abs(e.v) > .02) { e.v -= Math.sign(e.v) * Math.min(Math.abs(e.v), 3 * dt); return; }
        e.v = 0; if (best === P.length - 1) { e.stage = 'done'; e.done = this.t; return; }
        e.i = best + 1; q = P[e.i];
      }
      e.stage = q.tag; e.dir = q.dir;
      const lat = -(s.x - q.x) * Math.sin(q.th) + (s.y - q.y) * Math.cos(q.th), he = wrap(s.th - q.th); e.lat = lat;
      let a = e.i; for (let n = 0; n < Math.round(Math.abs(e.v) * 1.5) && !P[a].end; n++) a++;
      const k = clamp(P[a].k - 1.0 * lat - 1.8 * q.dir * he, -KMAX, KMAX), want = Math.atan(k * CAR.wb), ds = want - e.steer;
      e.steer += clamp(ds, -1.2 * dt, 1.2 * dt);
      let v = Math.max(q.v, q.end ? .08 : .12); v = Math.min(v, Math.max(.12, Math.sqrt(1.6 * this.remain())));
      v *= clamp(1.25 - Math.abs(ds) / .25, 0, 1); // 조향이 따라올 때까지 감속
      if (e.gate < Infinity) v = Math.min(v, Math.sqrt(1.6 * Math.max(0, (e.gate - e.i) * DS - .15))); // 관제가 허락한 곳까지만
      if (e.brake) v = 0;
      const goal = v * q.dir, dv = goal - e.v, lim = (Math.abs(goal) < Math.abs(e.v) ? 3 : 1.2) * dt; e.v += clamp(dv, -lim, lim);
    }
    remain() { const e = this.ego, P = e.plan.path; let i = e.i; while (!P[i].end && i - e.i < 80) i++; return Math.hypot(P[i].x - e.est.x, P[i].y - e.est.y); }
    guard() { // 안전 감시: 계획과 독립적으로, 지도에 없는 점이 앞으로 지나갈 자리에 있으면 정지
      const e = this.ego, P = e.plan.path, was = e.brake; e.brake = false; if (!this.p.safety) return;
      const T = e.things || [], move = T.some(m => Math.hypot(m.vx, m.vy) > .3), look = Math.ceil((e.v * e.v / 6 + 1.6 + (move ? Math.abs(e.v) * 1.2 : 0)) / DS); e.seen = null;
      const lost = e.odd.filter(([x, y]) => !T.some(m => m.car ? distBox(x, y, m.w.b) < .3 : Math.hypot(m.x - x, m.y - y) < .7)); // 정체를 모르는 점은 넉넉히, 서 있는 사람은 조금 좁게 피한다
      out: for (let i = e.i; i < Math.min(P.length, e.i + look); i += 3) {
        const b = box(P[i], .35), a = box(P[i]); for (const [x, y] of lost) if (distBox(x, y, b) <= 0) { e.brake = true; break out; }
        for (const m of T) if (m.car) { if (overlap(m.w.b, box(P[i], .2))) { e.brake = true; break out; } } else if (Math.hypot(m.vx, m.vy) < .3) { if (distBox(m.x, m.y, a) < .36) { e.brake = true; break out; } } else for (const t of [0, .6, 1.2, 1.8]) if (distBox(m.x + m.vx * t, m.y + m.vy * t, a) < .5) { e.brake = true; break out; } // 걸어오는 사람은 1.8초 뒤 자리까지 본다
        if (P[i].end) break; }
      if (e.brake) e.seen = T.reduce((a, m) => !a || Math.hypot(m.x - e.x, m.y - e.y) < Math.hypot(a.x - e.x, a.y - e.y) ? m : a, null);
      if (e.brake && !was) { this.stats.stops++; this.say('안전', '예상 밖 물체 감지, 비상 정지'); }
      if (!e.brake && was) this.say('안전', '진로가 비어 주행 재개');
      e.hold = e.brake ? e.hold + .1 : 0;
      if (e.hold > 12) { e.hold = 0; if (!e.seen) this.replan(); }
    }
    step(dt) {
      this.t += dt;
      this.world.step(dt);
      const e = this.ego;
      if (!e) { if (this.p.auto && (this.wait -= dt) <= 0) { this.wait = 1; if (this.spawn() === false) { this.wait = this.p.traffic ? 6 : Infinity; this.full = true; this.say('판단', this.cars.size + this.carts.size >= this.L.stalls.length ? '만차입니다' : '빈칸은 있지만 들어갈 수 있는 경로가 없습니다'); } } return; }
      if (e.stage === 'done' || e.stage === 'stuck' || e.stage === 'hit') { if (e.stage === 'hit' && Math.abs(e.v) > 0) { // 부딪친 뒤 미끄러지며 선다
          const was = { x: e.x, y: e.y, th: e.th }; e.v -= Math.sign(e.v) * Math.min(Math.abs(e.v), 5 * dt); const w = e.v * Math.tan(e.steer) / CAR.wb; e.x += e.v * dt * Math.cos(e.th); e.y += e.v * dt * Math.sin(e.th); e.th = wrap(e.th + w * dt); const b = box(e); if (!inside(this.L, b) || this.actual().some(o => overlap(b, o))) { Object.assign(e, was); e.v = 0; } e.est = { x: e.x, y: e.y, th: e.th };
        }
        if (this.t - e.done > (e.stage === 'done' ? .6 : e.kind === 'person' ? 6 : this.driver ? 1.6 : 2.5)) this.settle(); return; }
      e.tick++; this.locate(dt);
      if (e.tick % 2 === 1) { this.sense(); if (e.stage === 'stuck') return; if (!this.driver) this.guard(); }
      if (this.p.crowd && this.driver && !this.ped && !this.fallen && e.mode !== 'leave') { if (e.next == null) e.next = this.r() < .75 ? Math.floor(30 + this.r() * Math.max(1, e.plan.path.length - 190)) : Infinity; if (e.i >= e.next && this.sendPed()) e.next = Infinity; }
      this.control(dt); if (e.stage === 'done' || e.stage === 'hit') return;
      const w = e.v * Math.tan(e.steer) / CAR.wb, th = e.th + w * dt / 2; e.x += e.v * dt * Math.cos(th); e.y += e.v * dt * Math.sin(th); e.th = wrap(e.th + w * dt);
      if (e.tick % 4 === 0) e.trail.push([e.x, e.y]);
      const b = box(e); if (e.tick % 10 === 0) (e.past_ = e.past_ || []).push(e.i);
      const pb = this.world.pedBoxes().find(o => overlap(b, o));
      if (pb && Math.abs(e.v) < .15) { const m = pb.who, d = Math.hypot(m.x - b.x, m.y - b.y) || 1; m.x += (m.x - b.x) / d * .1; m.y += (m.y - b.y) / d * .1; } // 서 있는 차에는 부딪치지 않고 비켜선다
      else if (pb) { const m = pb.who; this.fallen = { who: m, n: ++this.falls, t: this.t, x: m.x, y: m.y, nx: m.nx, ny: m.ny, vx: e.v * Math.cos(e.th), vy: e.v * Math.sin(e.th), sp: m.sp }; this.world.peds = this.world.peds.filter(q => q !== m); this.stats.people++; this.fail('person', `보행자를 쳤습니다. 부딪친 속도 ${(Math.abs(e.v) * 3.6).toFixed(1)} km/h`); return; }
      if (this.actual().some(o => overlap(b, o)) || !inside(this.L, b)) { e.v = 0; this.fail('crash', '접촉 발생, 차량 정지'); }
    }
    fail(kind, text) { const e = this.ego; e.stage = 'hit'; e.kind = kind; e.done = this.t; this.stats[kind === 'off' ? 'off' : 'hit']++; this.say('안전', text); const f = this.fallen, h = e.past_ || [], T = 2.5; // 사고 2.5초 전부터 다시 풀어 볼 수 있게 남긴다
      if (this.onFail) this.onFail(kind, e, kind === 'person' && f ? { x: f.x - f.nx * f.sp * T, y: f.y - f.ny * f.sp * T, nx: f.nx, ny: f.ny, w2: f.sp * T + 2, sp: f.sp, at: h[Math.max(0, h.length - 5)] || 0 } : null); }
    settle() {
      const e = this.ego, S = this.stats, f = this.fallen; this.ego = null; this.fallen = null; this.wait = .6; if (f) this.world.resume(f); this.full = false;
      if (e.stage !== 'done') { this.say('안전', '문제 차량을 견인했습니다'); return; }
      if (e.mode === 'in') {
        const g = stallPose(e.stall, this.p.rearIn), t = this.t - e.t0; const err = Math.abs(-(e.x - g.x) * Math.sin(g.th) + (e.y - g.y) * Math.cos(g.th));
        this.cars.set(e.stall.id, { pose: { x: e.x, y: e.y, th: e.th }, hue: 6, look: 0 });
        S.parked++; S.time += t; S.len += e.plan.len; S.cusps += e.plan.cusps; S.err += err; S.last = { t, err, cusps: e.plan.cusps };
        this.say('제어', `${this.name(e.stall)} 주차 완료, ${t.toFixed(0)}초, 좌우 오차 ${(err * 100).toFixed(1)} cm`);
      } else if (e.mode === 'out') { S.left++; this.say('제어', '출차 완료'); }
    }
  }
  const api = { profile, spot, planLeave, entryPose, PAR_LEN, World: null, DS, KMAX, inside, distBox, rng, gauss, clamp, parkedBox, CAR, STALL_LEN, RANGE, makeLayout, stallPose, box, corners, overlap, planIn, planOut, feasible, candidates, dubinsPath, move, Sim, wrap, src: boot.toString() };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(typeof self !== 'undefined' ? self : this);
