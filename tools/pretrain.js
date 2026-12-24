/* 미리 학습한 신경망 만들기: node tools/pretrain.js <초> <씨앗> <출력.json> [이어서 배울 가중치.json]
   여러 크기·주차 각도·칸 폭을 섞어 0에서 학습하고, 시험 점수가 가장 좋았던 가중치를 남긴다 */
const B = require('../js/brain.js'), fs = require('fs'), [, , secs, seed, out, from] = process.argv, old = from && JSON.parse(fs.readFileSync(from)), base = { W: 48, H: 39, stallW: 2.1, aisle: 4.6 };
const t = new B.Trainer({ ...base, mix: true }, old && old.w, +seed), exam = [base, { ...base, W: 72, H: 52, stallW: 2.4, angle: 60, rearIn: false }, { ...base, W: 40, H: 20, stallW: 2.2, aisle: 4.4, angle: 0 }, { ...base, W: 36, H: 27, stallW: 2.3, aisle: 4, angle: 45 }, { ...base, W: 44, H: 36, stallW: 2.3, aisle: 5.2 }, { ...base, stallW: 2.4, aisle: 6.5, rearIn: false }].map(p => { const q = new B.Trainer(p, null, 5); q.test(40); return q.exam; });
const t0 = Date.now(), sec = () => (Date.now() - t0) / 1000; let best = -1; t.want = 60; if (old) { t.gen = old.gen; t.total.runs = old.runs; t.total.km = old.km; t.sigma = .08; t.lr = .02; t.each = 24; t.want = 90; } t.feed(300);
while (sec() < +secs) {
  if (t.gen === 400) { t.each = 24; t.want = 90; } t.step(); if (t.gen % 60 === 0) { t.pool.splice(0, 15); t.feed(40); }
  if (t.gen % 25 === 0) { const g = exam.map(e => B.grade(t.avg, e)), k = g.reduce((a, b) => a + b.ok / b.n - 2 * b.person / b.n, 0) / g.length; if (k >= best) { best = k; fs.writeFileSync(out, JSON.stringify({ gen: t.gen, runs: t.total.runs, km: Math.round(t.total.km), score: +k.toFixed(4), exam: g, w: [...t.avg].map(x => +x.toFixed(4)) })); } if (t.gen % 100 === 0) console.log(sec().toFixed(0) + 's', t.gen, k.toFixed(3), g.map(x => `${x.ok}/${x.n} 사람${x.person}`).join(' ')); }
}
