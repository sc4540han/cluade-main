// node에서 전국 조각을 읽는다(시험, 훈련용)
const fs = require('fs'), path = require('path'), z = require('zlib'), D = path.join(__dirname, '../assets/kr/'); module.exports = { text: async f => fs.readFileSync(D + f, 'latin1'), inflate: async s => new Uint8Array(z.inflateRawSync(Buffer.from(s, 'base64'))) };
