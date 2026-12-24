import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import sharp from 'sharp';import {getBounds} from '@gltf-transform/core';import fs from 'fs';
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),d=await io.read(process.argv[2]);
for(const t of d.getRoot().listTextures()){t.setImage(new Uint8Array(await sharp(t.getImage()).resize(512,512).jpeg({quality:82}).toBuffer())).setMimeType('image/jpeg')}
const b=await io.writeBinary(d);fs.writeFileSync(process.argv[3],'(self.ASSETS=self.ASSETS||{}).box="'+Buffer.from(b).toString('base64')+'";\n');console.log(b.length)
