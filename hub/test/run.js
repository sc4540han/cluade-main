// 운행 시험: node hub/test/run.js [시간(분)] [seed] [가중치 파일]
const C=require('../../js/core.js'),B=require('../../js/brain.js'),L=require('../js/lot.js').make(C),F=require('../js/fleet.js').make(C,B,L),fs=require('fs');
const [min=30,seed=1,file='']=process.argv.slice(2);let w;if(file)w=JSON.parse(fs.readFileSync(file)).w;else{global.self=global;require('../assets/brain.js');w=ASSETS.brain.w}
const f=new F({seed:+seed});f.w=Float64Array.from(w);let jam=0;const t0=Date.now();let mx=0;
for(let i=0;i<min*1200;i++){f.step(.05);mx=Math.max(mx,f.moving.length);if(f.moving.length&&f.moving.every(c=>Math.abs(c.v)<.03)&&!f.people.length)jam++;else jam=0;if(jam>1200){console.log('막힘',f.t|0,f.moving.map(c=>[c.id,c.state,c.x.toFixed(1),c.y.toFixed(1),c.i,c.gate,c.plan.path.length].join(' ')));break}}
const s=f.stats;console.log(`${(f.t/60).toFixed(0)}분 입고 ${s.in} 출고 ${s.out} 비켜주기 ${s.moves} 접촉 ${s.contact} 개입 ${s.help} ${s.km.toFixed(1)}km 호출대기 평균 ${(s.wait/(s.out||1)).toFixed(0)}초 최대 ${s.late.toFixed(0)}초 주차 ${(s.park/(s.parkN||1)).toFixed(0)}초 오차 ${(s.err/(s.errN||1)*100).toFixed(1)}cm 최대동시 ${mx} 대기열 ${f.wants.length} 계산 ${((Date.now()-t0)/1000).toFixed(1)}초`);if(f.bad)console.log(f.bad.slice(0,14).map(b=>b.join(' ')).join('\n'));
process.exit(s.contact||s.help||jam>1200?1:0);
