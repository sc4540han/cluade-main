// 모든 길을 따라 차체가 벽, 기둥, 꽉 찬 옆 칸과 얼마나 떨어지는지 잰다
const C=require('../../js/core.js'),L=require('../js/lot.js').make(C);
const gap=(b,o)=>C.overlap(b,o)?-1:Math.min(...C.corners(b).map(([x,y])=>C.distBox(x,y,o)),...C.corners(o).map(([x,y])=>C.distBox(x,y,b)));
const fix=[...L.walls.map(o=>['벽',o]),...L.colBox.map(o=>['기둥',o])];
function check(P,skip){let g=9,at='';for(let i=0;i<P.length;i+=2){const b=C.box(P[i]);for(const [n,o] of fix){if(Math.hypot(o.x-b.x,o.y-b.y)>o.hl+o.hw+4)continue;const d=gap(b,o);if(d<g){g=d;at=n+' '+P[i].x.toFixed(1)+','+P[i].y.toFixed(1)}}for(const s of L.slots){if(skip(s))continue;if(Math.abs(s.x-b.x)>6||Math.abs(s.y-b.y)>6)continue;const d=gap(b,L.parked(s));if(d<g){g=d;at='칸'+s.id+' '+P[i].x.toFixed(1)+','+P[i].y.toFixed(1)}}}
 for(let i=1;i<P.length;i++){const d=Math.hypot(P[i].x-P[i-1].x,P[i].y-P[i-1].y),t=Math.abs(C.wrap(P[i].th-P[i-1].th));if(d>.13||t>.05){return [-9,'끊김 '+i+' '+P[i].x.toFixed(1)+','+P[i].y.toFixed(1)+' '+d.toFixed(2)+' '+t.toFixed(2)]}}return[g,at]}
let w={};const put=(k,r,id)=>{if(!w[k]||r[0]<w[k][0])w[k]=[+r[0].toFixed(3),r[1],id]};
for(const b of [0,1,2]){put('도착',check(L.paths.arrive(b),()=>0),b);put('떠남',check(L.paths.leave(b),()=>0),b);for(const s of L.slots){const f=t=>t.q===s.q&&t.d<=s.d;put('주차',check(L.paths.store(b,s),f),s.id);put('호출',check(L.paths.call(s,b),f),s.id)}}
for(let i=0;i<400;i++){const s=L.slots[Math.random()*108|0],t=L.slots[Math.random()*108|0];if(s.q===t.q)continue;put('옮김',check(L.paths.move(s,t),u=>u.q===s.q&&u.d<=s.d||u.q===t.q&&u.d<=t.d),s.id+'>'+t.id)}
console.log(L.slots.length+'대',w);
const area=L.slots.flatMap((s,i)=>L.slots.slice(i+1).filter(t=>C.overlap(L.parked(s),L.parked(t))));if(area.length)console.log('겹친 칸',area.length);
const bad=Object.values(w).some(v=>v[0]<.15);console.log(bad?'실패':'통과');process.exit(bad?1:0);
