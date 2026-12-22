// 화면 조작 점검: 구역·시간·화면 전환, 목적지 고르기, 0세대 학습.  node test/ui.js
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), R = path.join(__dirname, '../..');
const srv = http.createServer((q, r) => fs.readFile(path.join(R, decodeURI(q.url.split('?')[0])), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': /html$/.test(q.url) ? 'text/html' : 'text/javascript' }); r.end(b); })).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), bad = [], out = []; const p = await b.newPage({ viewport: { width: 390, height: 700 } }); p.on('pageerror', e => bad.push(e.message)); p.on('console', m => m.type() === 'error' && bad.push(m.text())); p.on('request', q => { if (!/^(http:\/\/localhost|data:|blob:)/.test(q.url())) bad.push('외부 요청 ' + q.url()); });
  const ok = async (n, f) => { const t = Date.now(); let v; try { v = await f(); } catch (e) { v = false; bad.push(n + ': ' + e.message.slice(0, 200)); } out.push(`${v ? '통과' : '실패'} ${n} ${Date.now() - t} ms`); if (!v) bad.push(n); }, ready = () => p.waitForFunction('self.S&&document.getElementById("load").style.display==="none"', null, { timeout: 60000 });
  await p.addInitScript('self.SNAP=1;self.SEED=5'); await p.goto(`http://localhost:${srv.address().port}/road/index.html`); await ok('열기', async () => { await ready(); return true; });
  await ok('달리기', async () => { await p.waitForFunction('S.t>3', null, { timeout: 60000 }); return true; });
  await ok('가로 넘침 없음', () => p.evaluate('document.documentElement.scrollWidth<=innerWidth'));
  await ok('밤', async () => { await p.selectOption('#time', 'night'); return p.evaluate('V.time==="night"'); });
  await ok('화면 바꾸기', async () => { await p.evaluate('document.querySelector(".pane[data-v=map] button").click()'); return p.evaluate('document.querySelector(".pane.main").dataset.v==="map"'); });
  await ok('목적지 고르기', () => p.evaluate(() => { const g = S.net.home.filter(g => Math.hypot(g.X[9] - S.ego.x, g.Y[9] - S.ego.y) > 200); let n = 0; for (const h of g.slice(0, 20)) { V.onPick([h.X[9], h.Y[9], 'map']); if (Math.hypot(S.ego.dst.x - h.X[9], S.ego.dst.y - h.Y[9]) < 30) n++; } return n > 12; }));
  await ok('뛰어드는 사람', () => p.evaluate(() => { for (let i = 0; i < 3000 && S.ego.stage !== 'go'; i++) S.step(); document.getElementById('ped').click(); return S.peds.some(m => m.dash); }));
  await ok('구역 바꾸기', async () => { await p.selectOption('#area', 'haeundae'); await p.waitForFunction('S.net.M.id==="haeundae"', null, { timeout: 60000 }); await ready(); return true; });
  await ok('0세대부터 배우기', async () => { await p.evaluate('document.getElementById("more").click();document.getElementById("tzero").click();document.getElementById("tfast").click()'); await p.waitForFunction('parseInt(document.getElementById("gen").textContent)>2', null, { timeout: 60000 }); return p.evaluate('S.driver.w.some(v=>v!==0)&&S.driver.w[5]!==BRAIN.w[5]'); });
  await ok('학습본 되돌리기', async () => { await p.evaluate('document.getElementById("tpro").click()'); return p.evaluate('S.driver.w[5]===BRAIN.w[5]'); });
  console.log(out.join('\n')); if (bad.length) console.log('문제', [...new Set(bad)]); await b.close(); srv.close(); process.exit(bad.length ? 1 : 0);
});
