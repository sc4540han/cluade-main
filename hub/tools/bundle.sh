# three.js r160에 후처리(블룸)를 더해 한 파일로 묶는다. three@0.160.1과 esbuild가 설치된 폴더에서:  bash bundle.sh <출력.js>
cat > entry.js <<'J'
export * from 'three'; export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'; export { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'; export { clone as cloneRig } from 'three/examples/jsm/utils/SkeletonUtils.js';
export { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'; export { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'; export { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'; export { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'; export { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
J
npx esbuild entry.js --bundle --minify --format=iife --global-name=THREE --outfile="$1"
