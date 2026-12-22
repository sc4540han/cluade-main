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
  // 0에서 시작해 180세대 동안 배운 신경망이 처음보다 확실히 나아져야 한다
  learn() { const B = require('../js/brain.js'), t = new B.Trainer({ W: 48, H: 39, stallW: 2.1, aisle: 4.6 }, null, 4), a = t.test(), _ = t.feed(200); while (t.gen < 180) t.step(); const b = t.test(); console.log('  세대', t.gen, '성공', a.ok, '→', b.ok, '/', b.n, '사람 사고', a.person, '→', b.person, '/', b.peds); assert.equal(a.ok, 0); assert(b.ok >= b.n * .75); assert(b.person <= 2); },
  // 함께 싣는 학습본을 실제 시뮬레이션(라이다, 위치 추정 오차, 보행자)에서 운전시킨다
  neural() { const B = require('../js/brain.js'), S = {}; new Function('self', require('fs').readFileSync(__dirname + '/../assets/brain.js', 'utf8').replace(/ASSETS\.brain/g, 'self.ASSETS.brain'))(S); const T = { parked: 0, left: 0, people: 0, hit: 0, off: 0 }; for (const seed of [1, 2, 3, 4]) { const s = new C.Sim({ seed, crowd: true, fill: .6 }); s.driver = new B.Driver(Float64Array.from(S.ASSETS.brain.w)); while (s.t < 700) { s.step(.05); if (!s.ego && s.cars.size > 60) s.depart([...s.cars.keys()][Math.floor(s.r() * s.cars.size)]); } for (const k in T) T[k] += s.stats[k]; } T.hit -= T.people; console.log('  ', JSON.stringify(T)); const n = T.parked + T.left + T.people + T.hit + T.off; assert(T.people <= n * .02); assert(T.parked + T.left >= n * .9); },
  // 사람을 치면 사고로 기록되고, 충돌 속도와 방향이 물리 계산으로 넘어가며, 정리된 뒤 다시 달린다
  flight() { const s = new C.Sim({ safety: false, seed: 3 }); let f = null; run(s, s => { if (s.ego && !s.ped && s.ego.i > 60) s.sendPed(); if (s.ped && s.ego && s.ped.left < s.ped.w2 * .6) s.ped.sp = 0; return s.fallen; }, 900); f = s.fallen; assert(f && Math.hypot(f.vx, f.vy) > .5); assert.equal(s.stats.people, 1); assert(!s.ped); run(s, s => !s.fallen, s.t + 20); assert(!s.fallen); run(s, s => s.ego, s.t + 20); assert(s.ego); },
  optimize() { const f = C.candidates({ W: 48, H: 39 }, 2.1).find(p => C.feasible(p, {}).ok); console.log('  최적', f); assert(f.n > 56); }
};
let bad = 0;
for (const k of process.argv[2] ? [process.argv[2]] : Object.keys(T)) { const t = Date.now(); try { T[k](); console.log('통과', k, Date.now() - t + 'ms'); } catch (e) { bad = 1; console.log('실패', k, e.message); } }
process.exit(bad);
