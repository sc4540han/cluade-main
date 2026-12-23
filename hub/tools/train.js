// 이 주차장의 길로 신경망을 이어서 학습한다: node hub/tools/train.js <초> <seed> <출력> [이어받을 파일]
const fs=require('fs'),C=require('../../js/core.js'),B=require('../../js/brain.js'),L=require('../js/lot.js').make(C);global.self=global;require('../../assets/brain.js');
const [secs,seed,out,from]=process.argv.slice(2),base=from?JSON.parse(fs.readFileSync(from)):ASSETS.brain,D=70;
const mv=q=>({...q,x:q.x+D,y:q.y+D}),fix=[...L.walls,...L.colBox].map(mv);
function route(r){const S=L.slots,s=S[Math.floor(r()*S.length)],t=S[Math.floor(r()*S.length)],b=Math.floor(r()*3),u=r();if(s.q===t.q)return null;
 const P=(u<.4?L.paths.store(b,s):u<.65?L.paths.call(s,b):u<.8?L.paths.move(s,t):u<.9?L.paths.arrive(b):L.paths.leave(b)).map(mv),skip=u<.65?[s]:u<.8?[s,t]:[];
 const obs=fix.concat(S.filter(x=>!skip.some(k=>x.q===k.q&&x.d<=k.d)&&r()<.9).map(x=>C.box(mv({...x.pose,x:x.pose.x+(r()-.5)*.08,y:x.pose.y+(r()-.5)*.08,th:x.th+(r()-.5)*.014})))),R={L:{W:1e6,H:1e6,lane:0,aisle:5},P,obs,ends:[],near:[]};
 P.forEach((q,i)=>q.end&&R.ends.push(i));for(let i=0;i<P.length;i+=10){const q=P[i];R.near.push(obs.filter(o=>Math.hypot(o.x-q.x,o.y-q.y)<7.5+Math.max(0,o.hl-2.5)))}return R}
const pool=(r,n)=>{const o=[];while(o.length<n){const R=route(r);if(R)o.push(R)}return o};
// 옆에서 차례를 기다리는 차: 길에 걸치지 않으면 멈추지 말고 지나가야 한다
function side(t,r){const{P}=t.R,pk=P.map((q,i)=>i).filter(i=>i>=t.a&&i<t.b&&P[i].tag==='park');for(let n=0;n<12;n++){const j=pk.length&&r()<.75?pk[Math.floor(r()*pk.length)]:t.a+Math.floor(r()*(t.b-t.a)),q=P[j],a=r()*6.283,d=2+r()*4.5,c={x:q.x+Math.cos(a)*d,y:q.y+Math.sin(a)*d,th:Math.round(r()*4)*Math.PI/2+(r()-.5)*.2},z=C.box(c);let ok=true;for(let i=t.a;i<t.b&&ok;i+=2)if(C.overlap(z,C.box(P[i],.24)))ok=false;if(ok){t.side={z,see:{car:true,vx:0,vy:0,...c}};return}}}
const r0=C.rng(77),exam=pool(r0,90).map((R,i)=>{const t=B.task(R,r0,true,i%3?.6:0);t.a=0;t.b=R.P.length;if(i%3===0){t.peds=[];side(t,r0)}return t}),show=g=>`${g.ok}/${g.n} 접촉${g.crash} 사람${g.person} 이탈${g.lost} 느림${g.slow} 평균${g.T.toFixed(0)}초`;
const k=g=>(g.ok-2*g.person-g.crash)/g.n-g.T/2000;let g=B.grade(base.w,exam),best=k(g);console.log('시작',base.gen,show(g));
const t=new B.Trainer({W:48,H:39,stallW:2.5,aisle:5},base.w,+seed);t.gen=base.gen;t.total.runs=base.runs;t.total.km=base.km;t.sigma=.06;t.lr=.012;t.each=20;t.strict=1;t.pool=pool(t.r,60);const pick=t.pick.bind(t);t.pick=()=>{const q=pick();if(t.r()<.45){q.cars=[];side(q,t.r);if(t.r()<.4)q.v=0;if(t.r()<.6)q.peds=[]}return q};const t0=Date.now();
while((Date.now()-t0)/1000<+secs){t.step();if(t.gen%10===0){t.pool.splice(0,8);t.pool.push(...pool(t.r,8))}if(t.gen%20===0){g=B.grade(t.avg,exam);if(k(g)>best){best=k(g);fs.writeFileSync(out,JSON.stringify({gen:t.gen,runs:t.total.runs,km:Math.round(t.total.km),exam:g,w:[...t.avg].map(x=>+x.toFixed(4))}))}console.log(t.gen,show(g),((Date.now()-t0)/1000|0)+'s')}}
