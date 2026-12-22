// 학습 결과(tools/brain.json)와 도로 시험 결과(tools/bench.json)를 페이지가 읽는 assets/brain.js로 묶는다
const fs = require('fs'), p = require('path'), D = __dirname, b = JSON.parse(fs.readFileSync(p.join(D, 'brain.json'))), f = p.join(D, 'bench.json'); if (fs.existsSync(f)) b.bench = JSON.parse(fs.readFileSync(f)); fs.writeFileSync(p.join(D, '../assets/brain.js'), 'self.BRAIN=' + JSON.stringify(b) + ';\n');
