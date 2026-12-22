// 실행: node test/run.js [이름]   (이름 생략 시 전부)
const assert = require('assert'), C = require('../js/core.js');
const run = (s, until, max = 3000) => { while (s.t < max && !until(s)) s.step(.05); };
const T = {
  human() { const s = new C.Sim({ stallW: 2.5, aisle: 6 }); run(s, s => s.full); assert.equal(s.cars.size, 56); assert.equal(s.stats.hit, 0); },
  dense() { const s = new C.Sim({}); run(s, s => s.full); assert.equal(s.cars.size, 85); assert.equal(s.stats.hit, 0); assert(s.stats.err / s.stats.parked < .04); },
  seeds() { for (const seed of [11, 12, 13]) { const s = new C.Sim({ seed, fill: .85, stallW: 2.1, aisle: 4.4 }); run(s, s => s.full); assert.equal(s.stats.hit, 0); assert.equal(s.cars.size, 85); } },
  noseIn() { const s = new C.Sim({ rearIn: false, stallW: 2.5, aisle: 6 }); run(s, s => s.full); assert.equal(s.stats.hit, 0); assert.equal(s.cars.size, 56); },
  noseTight() { const s = new C.Sim({ rearIn: false }); run(s, s => s.full, 900); assert.equal(s.stats.hit, 0); console.log('  전면주차 85칸 중', s.cars.size); },
  driftHits() { const s = new C.Sim({ localize: false }); run(s, s => s.stats.hit > 2, 900); assert(s.stats.hit > 2); },
  depart() { for (const seed of [1, 2, 3]) { const s = new C.Sim({ auto: false, fill: 1, seed }); let k = 0; for (let id = seed; id < 85; id += 7) { assert(s.depart(id), 'no exit ' + id); run(s, s => !s.ego, s.t + 200); assert.equal(s.stats.left, ++k, seed + ':' + id); } assert.equal(s.stats.hit, 0); } },
  pedestrian() { for (const safety of [true, false]) { const s = new C.Sim({ safety }); let n = 0; while (n < 8 && s.t < 900) { s.step(.05); if (s.ego && s.ego.i > 60 && !s.ego.p_ && s.sendPed()) { s.ego.p_ = 1; n++; } } run(s, s => !s.ped, s.t + 60); console.log('  안전감시', safety, '정지', s.stats.stops, '접촉', s.stats.hit); if (safety) { assert(s.stats.stops > 0); assert.equal(s.stats.hit, 0); } else assert(s.stats.hit > 0); } },
  cart() { let re = 0; for (const seed of [1, 2, 3, 4, 5, 6]) { const s = new C.Sim({ seed }); run(s, s => s.ego); const st = s.ego.stall; s.toggleCart(st.id); run(s, s => !s.ego, 200); assert.equal(s.stats.hit, 0); assert(!s.cars.has(st.id)); assert(s.carts.get(st.id).seen); re += s.stats.parked; } console.log('  재계획 후 주차', re, '/ 6'); },
  optimize() { const f = C.candidates({ W: 48, H: 39 }, 2.1).find(p => C.feasible(p, {}).ok); console.log('  최적', f); assert(f.n > 56); }
};
let bad = 0;
for (const k of process.argv[2] ? [process.argv[2]] : Object.keys(T)) { const t = Date.now(); try { T[k](); console.log('통과', k, Date.now() - t + 'ms'); } catch (e) { bad = 1; console.log('실패', k, e.message); } }
process.exit(bad);
