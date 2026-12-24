// 옥외 주차장 나무 만들기: ez-tree(MIT, Daniel Greenheck)로 모양을 생성해 정수로 줄인다
// node build-trees.mjs <ez-tree.es.js 경로> <잎 그림 png> <출력 trees.js>   (three가 설치된 폴더에서 실행)
import fs from 'fs'; import { pathToFileURL } from 'url';
const [, , ez, leaf, out] = process.argv, el = () => ({ addEventListener() { }, removeEventListener() { }, style: {} }); globalThis.document = { createElementNS: el, createElement: el };
const { Tree } = await import(pathToFileURL(ez));
const pack = (g) => {
  const p = g.attributes.position.array, u = g.attributes.uv.array, n = g.attributes.normal.array, ix = g.index.array, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < p.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], p[i]); hi[k] = Math.max(hi[k], p[i]); }
  const b64 = a => Buffer.from(a.buffer).toString('base64');
  return { lo, hi, v: p.length / 3, t: ix.length / 3, p: b64(Uint16Array.from(p, (x, i) => Math.round((x - lo[i % 3]) / ((hi[i % 3] - lo[i % 3]) || 1) * 65535))), n: b64(Int8Array.from(n, x => Math.max(-127, Math.min(127, Math.round(x * 127))))), u: b64(Uint8Array.from(u, x => Math.max(0, Math.min(255, Math.round((x % 1.0001) * 255))))), i: b64(Uint16Array.from(ix)) };
};
const make = (seed, f) => { const t = new Tree(), o = t.options; o.seed = seed; o.bark.textured = false; o.leaves.billboard = 'double'; f(o); t.generate(); const m = t.children.filter(c => c.geometry); return m.map(c => pack(c.geometry)); };
const trees = [[11], [29], [47]].map(([s], i) => make(s, o => {
  o.branch.levels = 2; o.branch.length = { 0: 26 + i * 4, 1: 15, 2: 7, 3: 1 }; o.branch.radius = { 0: 1.05, 1: .55, 2: .5, 3: .4 }; o.branch.children = { 0: 9, 1: 6, 2: 0 }; o.branch.sections = { 0: 7, 1: 5, 2: 3, 3: 2 }; o.branch.segments = { 0: 7, 1: 4, 2: 3, 3: 3 }; o.branch.start = { 1: .38, 2: .15, 3: 0 }; o.branch.angle = { 1: 52, 2: 48, 3: 40 };
  o.leaves.count = 13; o.leaves.start = .05; o.leaves.size = 4.1; o.leaves.sizeVariance = .5; o.leaves.angle = 40;
}));
fs.writeFileSync(out, 'self.ASSETS=self.ASSETS||{};ASSETS.trees=' + JSON.stringify({ leaf: 'data:image/png;base64,' + fs.readFileSync(leaf).toString('base64'), list: trees }) + ';\n');
console.log(trees.map(t => t.map(g => g.v + 'v ' + g.t + 't ' + g.hi.map((h, k) => (h - g.lo[k]).toFixed(1)).join('x')).join(' | ')).join('\n'), (fs.statSync(out).size / 1024).toFixed(0) + 'KB');
