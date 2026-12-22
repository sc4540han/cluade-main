// 원본 CarConcept.gltf → 시뮬레이터용 차량 메시. 실행: node build-cars.mjs <CarConcept.gltf> <covered_car.gltf> <출력 폴더>
// 필요 패키지: @gltf-transform/core, @gltf-transform/extensions, meshoptimizer
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptSimplifier as S } from 'meshoptimizer'; import fs from 'fs';
const [, , src, cov, out] = process.argv; await S.ready; S.useExperimentalFeatures = true;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src);
const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// 원본 (x 폭, y 높이, z 길이) → 엔진 (x 전방, y 높이, z 폭), 뒤차축 원점. 넓은 콘셉트카를 승용차 비율로 조정
const Zr = -1.314, Zf = 1.487, KX = 2.6 / (Zf - Zr);
const shape = kind => ([x, y, z]) => {
  let Y = y * 1.03 + (y > .72 ? (kind === 'hatch' ? 1.02 : .66) * (y - .72) * ss(.72, .92, y) : 0);
  if (kind === 'hatch') { const line = 1.14 - .22 * ss(-.43, -1.65, z), w = ss(.62, .95, y) * ss(-.2, -.7, z); Y += (1.13 - line) * 1.35 * w; }
  const X = z < Zr ? (z - Zr) * 1.2 : z > Zf ? 2.6 + (z - Zf) * .94 : (z - Zr) * KX;
  return [X, Y, -x * .8];
};
const BUCKET = { 'Paint 1 Carmine': 'paint', 'Paint 2 Carmine': 'trim', Glass: 'glass', Brakelight: 'tail', Signallight: 'signal', Headlight: 'head', Mirror: 'chrome', Hardware: 'chrome', 'Interior 3 Carmine': 'seat', Rim1: 'rimdark', Rim2: 'rim', Disc: 'rim', Brake: 'brake', Tireside: 'tyre', Tiretread: 'tyre', License: 'plate', Dashboard: 'dash' };
const wheels = {}, body = {}; const add = (o, k, P, N, I) => { const b = o[k] ||= { p: [], n: [], i: [] }, at = b.p.length / 3; b.p.push(...P); b.n.push(...N); for (const i of I) b.i.push(at + i); };
const vis = (n, wheel) => {
  const nm = n.getName(); if (/Wiper|Pedal|Emblem|Engine/.test(nm)) return;
  if (/^Wheel(Front|Rear)[LR]$/.test(nm)) { wheel = nm; if (/Front/.test(nm)) n.setRotation([0, 0, 0, 1]); if (!/L$/.test(nm)) return; }
  const m = n.getMesh(), W = n.getWorldMatrix();
  if (m) for (const p of m.listPrimitives()) {
    const a = p.getAttribute('POSITION').getArray(), b = p.getAttribute('NORMAL').getArray(), P = [], N = [], ix = p.getIndices().getArray();
    const k = nm === 'BodyRoofPanel' ? 'roof' : nm === 'BodyHoodTopgrill' ? 'paint' : BUCKET[p.getMaterial()?.getName()] || (/Interior/.test(nm) ? 'cabin' : 'dark');
    for (let i = 0; i < a.length; i += 3) { P.push(...[0, 1, 2].map(r => W[r] * a[i] + W[4 + r] * a[i + 1] + W[8 + r] * a[i + 2] + W[12 + r])); N.push(...[0, 1, 2].map(r => W[r] * b[i] + W[4 + r] * b[i + 1] + W[8 + r] * b[i + 2])); }
    add(wheel ? (wheels[wheel] ||= {}) : body, k, P, N, ix);
  }
  n.listChildren().forEach(c => vis(c, wheel));
};
doc.getRoot().listScenes()[0].listChildren().forEach(n => vis(n));
function deform(g, f) { // 위치는 변형하고 법선은 접평면으로 다시 계산
  const p = new Float32Array(g.p.length), n = new Float32Array(p.length), e = 1e-3;
  for (let i = 0; i < p.length; i += 3) {
    const v = [g.p[i], g.p[i + 1], g.p[i + 2]], N = [g.n[i], g.n[i + 1], g.n[i + 2]], q = f(v); p.set(q, i);
    const t = Math.abs(N[0]) < .8 ? [1, 0, 0] : [0, 1, 0], c = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nz = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
    const T = nz(c(N, t)), B = c(N, T), d = u => { const r = f(v.map((x, j) => x + u[j] * e)); return r.map((x, j) => x - q[j]); };
    n.set(nz(c(d(T), d(B))), i);
  }
  return { p, n, i: new Uint32Array(g.i) };
}
function simp(g, target, err = .02) {
  const w = new Float32Array(g.p.length); w.set(g.n); const tc = Math.max(12, Math.floor(target) * 3); let idx = g.i;
  // 위치가 같은 정점을 묶어 틈이 벌어지지 않게 한 뒤 단순화
  if (idx.length > tc) idx = S.simplifyWithAttributes(g.i, g.p, 3, w, 3, [.25, .25, .25], null, tc, err, [])[0];
  if (idx.length > tc * 1.6) idx = S.simplify(idx, g.p, 3, Math.min(tc, idx.length), err * 3, [])[0];
  const [re, cnt] = S.compactMesh(idx = new Uint32Array(idx)), p = new Float32Array(cnt * 3), n = new Float32Array(cnt * 3);
  for (let i = 0; i < re.length; i++) if (re[i] !== 0xffffffff) for (let j = 0; j < 3; j++) { p[re[i] * 3 + j] = g.p[i * 3 + j]; n[re[i] * 3 + j] = g.n[i * 3 + j]; }
  return { p, n, i: idx };
}
// 간단한 이진 형식: 위치 int16 정규화, 법선 int8, 인덱스 uint16/32
const chunks = []; let off = 0; const push = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - b.length % 4) % 4, at = off; chunks.push(b, Buffer.alloc(pad)); off += b.length + pad; return at; };
const pack = g => { let m = 0; for (const x of g.p) m = Math.max(m, Math.abs(x)); const P = Int16Array.from(g.p, x => Math.round(x / m * 32767)), N = Int8Array.from(g.n, x => Math.round(x * 127)), nv = g.p.length / 3, I = nv < 65536 ? Uint16Array.from(g.i) : Uint32Array.from(g.i); const r = { s: m, v: nv, c: g.i.length, w: nv < 65536 ? 2 : 4, p: push(P), n: push(N), i: push(I) }; if (g.uv) r.uv = push(Float32Array.from(g.uv)); return r; };
const meta = {}; let log = '';
const emit = (name, groups) => { meta[name] = {}; let t = 0; for (const k in groups) { meta[name][k] = pack(groups[k]); t += groups[k].i.length / 3; } log += `${name} ${t | 0}면  ` + Object.entries(groups).map(([k, g]) => k + ':' + g.i.length / 3).join(' ') + '\n'; };
const map = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v, k)]).filter(e => e[1]));
const sedan = map(body, g => deform(g, shape('sedan'))), hatch = map(body, g => deform(g, shape('hatch')));
emit('ego', map(sedan, (g, k) => simp(g, { paint: 34000, trim: 20000, dark: 9000, cabin: 12000, glass: 9000 }[k] || 1e9, .003)));
const lod = { paint: 9000, trim: 3000, roof: 300, glass: 1900, dark: 900, tail: 120, head: 120, signal: 60, chrome: 200, plate: 34 };
const wheelAt = (nm, big) => { // 바퀴는 찌그러지지 않게 균일 축소, 중심을 원점으로
  const w = wheels[nm], b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < w.tyre.p.length; i++) { b[i % 3] = Math.min(b[i % 3], w.tyre.p[i]); b[3 + i % 3] = Math.max(b[3 + i % 3], w.tyre.p[i]); }
  const c = [0, 1, 2].map(i => (b[i] + b[i + 3]) / 2), k = .92, r = (b[4] - b[1]) / 2 * k; meta[nm + '_r'] = r; log += nm + ' r=' + r.toFixed(3) + ' w=' + ((b[3] - b[0]) * .8).toFixed(2) + '\n';
  return map(w, g => deform(g, ([x, y, z]) => [(z - c[2]) * k, (y - c[1]) * k, -(x - c[0]) * .8]));
};
const wf = wheelAt('WheelFrontL'), wr = wheelAt('WheelRearL');
emit('wheelF', map(wf, (g, k) => simp(g, { rim: 5000, rimdark: 3000, brake: 500 }[k] || 1e9, .01))); emit('wheelR', map(wr, (g, k) => simp(g, { rim: 5000, rimdark: 3000, brake: 500 }[k] || 1e9, .01)));
const lowWheel = map({ tyre: wr.tyre, rim: wr.rim }, (g, k) => simp(g, { tyre: 260, rim: 420, rimdark: 160 }[k], .06));
const R = meta.WheelRearL_r; meta.track = [.79, .79];
for (const [nm, g] of [['sedan', sedan], ['hatch', hatch]]) {
  const o = map(g, (x, k) => lod[k] && simp(x, lod[k], .02));
  for (const k in lowWheel) { const a = { p: [], n: [], i: [] }; for (const [x, z] of [[0, -.77], [0, .77], [2.6, -.77], [2.6, .77]]) { const at = a.p.length / 3, s = z > 0 ? -1 : 1, w = lowWheel[k]; for (let i = 0; i < w.p.length; i += 3) { a.p.push(s * w.p[i] + x, w.p[i + 1] + R, s * w.p[i + 2] + z); a.n.push(s * w.n[i], w.n[i + 1], s * w.n[i + 2]); } for (const i of w.i) a.i.push(at + i); } o[k] = a; }
  // 해치백은 지붕까지 차체색, 세단은 검은 지붕
  const k = nm === 'hatch' ? 'paint' : 'trim', q = o[k], z = o.roof, at = q.p.length / 3; o[k] = { p: [...q.p, ...z.p], n: [...q.n, ...z.n], i: [...q.i, ...[...z.i].map(i => at + i)] }; delete o.roof; emit(nm, o);
}
{ // 덮개를 씌운 차 (Poly Haven, 텍스처 좌표 포함)
  const d = await io.read(cov), g = { p: [], n: [], i: [], uv: [] };
  const go = n => { const W = n.getWorldMatrix(), m = n.getMesh(); if (m) for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION').getArray(), b = p.getAttribute('NORMAL').getArray(), at = g.p.length / 3; for (let i = 0; i < a.length; i += 3) { g.p.push(...[0, 1, 2].map(r => W[r] * a[i] + W[4 + r] * a[i + 1] + W[8 + r] * a[i + 2] + W[12 + r])); g.n.push(...[0, 1, 2].map(r => W[r] * b[i] + W[4 + r] * b[i + 1] + W[8 + r] * b[i + 2])); } g.uv.push(...p.getAttribute('TEXCOORD_0').getArray()); for (const i of p.getIndices().getArray()) g.i.push(at + i); } n.listChildren().forEach(go); };
  d.getRoot().listScenes()[0].listChildren().forEach(go); const f = ([x, y, z]) => [z + 1.3, y, -x], q = deform(g, f); q.uv = g.uv; emit('covered', { cover: q });
}
fs.writeFileSync(out + '/cars.js', `(self.ASSETS=self.ASSETS||{}).cars={meta:${JSON.stringify(meta)},data:"${Buffer.concat(chunks).toString('base64')}"};\n`); console.log(log, 'bytes', off);
