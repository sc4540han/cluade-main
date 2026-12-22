/* 자율주차 시뮬레이터의 js/scene.js에서 가져온 공용 도구: 차체 풀기, 하늘, 옷차림 */
(function (root) {
  'use strict';
  const T = THREE;
  const bytes = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  const boxG = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);
  const planeXZ = (w, d, x, y, z) => new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z);
  const merge = l => T.mergeGeometries(l.map(g => g.index ? g.toNonIndexed() : g));
  // 월드 좌표를 그대로 텍스처 좌표로 써서 콘크리트 결이 끊기지 않게 한다
  function worldUV(g, k) { const p = g.attributes.position, n = g.attributes.normal, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ny = Math.abs(n.getY(i)), nx = Math.abs(n.getX(i)); u[i * 2] = (ny > .5 ? x : nx > .5 ? z : x) * k; u[i * 2 + 1] = (ny > .5 ? z : y) * k; } g.setAttribute('uv', new T.BufferAttribute(u, 2)); return g; }
  function carGeometry() {
    const { meta, data } = ASSETS.cars, buf = bytes(data).buffer, out = {};
    const at = (g, n, a, k) => g.setAttribute(n, new T.BufferAttribute(a, k));
    const geo = q => {
      const g = new T.BufferGeometry(), n8 = Float32Array.from(new Int8Array(buf, q.n, q.v * 3), x => x / 127); at(g, 'normal', n8, 3);
      if (q.s) { const k = q.s / 32767; at(g, 'position', Float32Array.from(new Int16Array(buf, q.p, q.v * 3), x => x * k), 3); at(g, 'uv', new Float32Array(buf, q.uv, q.v * 2), 2); g.setIndex(new T.BufferAttribute(q.w === 2 ? new Uint16Array(buf, q.i, q.c) : new Uint32Array(buf, q.i, q.c), 1)); return g; }
      at(g, 'position', Float32Array.from(new Uint16Array(buf, q.p, q.v * 3), (x, i) => q.lo[i % 3] + x / 65535 * q.sc[i % 3]), 3); if (q.t != null) at(g, 'uv', Float32Array.from(new Uint16Array(buf, q.t, q.v * 2), (x, i) => q.ta[i % 2] + x / 65535 * q.tb[i % 2]), 2);
      g.setIndex(new T.BufferAttribute(q.w ? new Uint32Array(buf, q.x, q.i) : new Uint16Array(buf, q.x, q.i), 1)); return g;
    };
    for (const n in meta) if (meta[n] && typeof meta[n] === 'object' && !Array.isArray(meta[n])) { out[n] = {}; for (const k in meta[n]) out[n][k] = geo(meta[n][k]); }
    out.r = meta.r; out.axles = meta.axles; return out;
  }
  function envMap(r) {
    const { w, h, data } = ASSETS.env, s = bytes(data), a = new Uint16Array(w * h * 4), H = T.DataUtils.toHalfFloat;
    for (let i = 0; i < w * h; i++) { const e = Math.pow(2, s[i * 4 + 3] - 128) / 255; for (let j = 0; j < 3; j++) a[i * 4 + j] = H(Math.min(60000, s[i * 4 + j] * e)); a[i * 4 + 3] = H(1); }
    const t = new T.DataTexture(a, w, h, T.RGBAFormat, T.HalfFloatType); t.mapping = T.EquirectangularReflectionMapping; t.flipY = true; t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true;
    const p = new T.PMREMGenerator(r), o = p.fromEquirectangular(t).texture; t.dispose(); p.dispose(); return o;
  }
  // 하늘: 그림 파일 없이 색 띠, 해, 구름 무늬로 그린다
  function skyMesh(k, dir) {
    const c = x => { const q = new T.Color(x); return new T.Vector3(q.r, q.g, q.b); };
    const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, toneMapped: true, uniforms: { top: { value: c(k.top) }, low: { value: c(k.low) }, sc: { value: c(k.sun) }, sd: { value: dir.clone().normalize() }, cl: { value: k.cloud }, nt: { value: k.night } }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `
      varying vec3 d; uniform vec3 top, low, sc, sd; uniform float cl, nt;
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      float fb(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * ns(p); p = p * 2.03 + vec2(17.1, 9.2); a *= .5; } return s; }
      void main(){ vec3 v = normalize(d); float y = max(v.y, 0.), s = max(dot(v, sd), 0.); vec3 c = mix(low, top, pow(smoothstep(0., .62, y), .62)); c += sc * (pow(s, 6.) * .22 + pow(s, 48.) * .4) * (1. - nt * .7);
        if (nt < .5) c += sc * smoothstep(.9993, .9997, s) * 12.;
        if (v.y > .015) { vec2 p = v.xz / (v.y + .16) * 1.25; float n = fb(p + fb(p * 1.7) * .6), e = fb(p * 1.05 + sd.xz * .22 + fb(p * 1.7) * .6), k = smoothstep(.78 - cl * .42, .98 - cl * .3, n) * smoothstep(.015, .16, v.y); vec3 lit = mix(low * .62 + top * .2, vec3(1.02) * mix(vec3(1.), sc, .45), clamp(.62 + (n - e) * 3.2, 0., 1.)); c = mix(c, mix(lit, lit * .16, nt), k * .82); }
        if (nt > .5 && v.y > .08) { vec2 q = v.xz / (v.y + .3) * 90.; float r = h2(floor(q)); c += step(.9965, r) * smoothstep(.4, .0, length(fract(q) - .5)) * .8 * smoothstep(.08, .3, v.y); }
        gl_FragColor = vec4(c, 1.); #include <tonemapping_fragment>
        #include <colorspace_fragment> }`.replace('gl_FragColor = vec4(c, 1.); #include', 'gl_FragColor = vec4(c, 1.);\n#include') });
    const o = new T.Mesh(new T.SphereGeometry(380, 48, 24), m); o.renderOrder = -10; o.frustumCulled = false; return o;
  }
  function skyEnv(r, k, dir) { const s = new T.Scene(), o = skyMesh(k, dir); o.scale.setScalar(.2); s.add(o); const g = new T.Mesh(new T.CircleGeometry(70, 24).rotateX(-Math.PI / 2).translate(0, -4, 0), new T.MeshBasicMaterial({ color: k.night ? '#15161a' : '#6d6c68' })); s.add(g); const p = new T.PMREMGenerator(r), t = p.fromScene(s, .02, .1, 200).texture; p.dispose(); return t; }
  // 뼈대 있는 모델 복제
  function cloneRig(o) { const c = o.clone(), a = [], b = []; o.traverse(x => a.push(x)); c.traverse(x => b.push(x)); const at = x => b[a.indexOf(x)]; a.forEach((x, i) => { if (x.isSkinnedMesh) b[i].bind(new T.Skeleton(x.skeleton.bones.map(at), x.skeleton.boneInverses), x.bindMatrix); }); return c; }
  const canvasTex = (w, h, f, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
  function wardrobe(mesh) {
      const g = mesh.geometry, c = g.attributes.color, J = g.attributes.skinIndex, W = g.attributes.skinWeight, names = mesh.skeleton.bones.map(b => b.name), n = c.count, hex = h => new T.Color(h), part = new Uint8Array(n), bone = [];
      const REF = [['#d3a184', 1], ['#c4502a', 2], ['#8f3517', 3], ['#2b3850', 4], ['#eceae3', 5], ['#17130f', 6]].map(([h, k]) => [hex(h), k]);
      for (let i = 0; i < n; i++) { let bd = .012, k = 0; for (const [q, p] of REF) { const d = (c.getX(i) - q.r) ** 2 + (c.getY(i) - q.g) ** 2 + (c.getZ(i) - q.b) ** 2; if (d < bd) { bd = d; k = p; } } part[i] = k; let bw = 0, bi = 0; for (let e = 0; e < 4; e++) { const w = W.getComponent(i, e); if (w > bw) { bw = w; bi = J.getComponent(i, e); } } bone.push(names[bi]); }
      const SET = [['#d3a184', '#c4502a', '#2b3850', '#eceae3', '#17130f', 0], ['#c98f6d', '#2f4a43', '#3b3a38', '#20211f', '#2a1d14', 0], ['#e0b494', '#e6e2d8', '#6f7f95', '#c7442e', '#3a2618', 1], ['#a9714f', '#28324a', '#8a7a62', '#efece4', '#0f0d0c', 0], ['#dcae90', '#d9a93a', '#24262b', '#24262b', '#4a3323', 1], ['#c08a68', '#7a8a6a', '#1f2f4c', '#e4e0d6', '#6b6660', 2], ['#8a5a3e', '#b6465a', '#4a4d52', '#f0eee8', '#0d0b0a', 0], ['#e3bb9f', '#4a6f94', '#c9bda6', '#7a5238', '#1b1613', 3]];
      return SET.map(([skin, top, leg, shoe, hair, cut]) => { const h = g.clone(), a = new Float32Array(n * 3), C = [null, hex(skin), hex(top), hex(top).multiplyScalar(.62), hex(leg), hex(shoe), hex(hair)]; for (let i = 0; i < n; i++) { let k = part[i], q = k ? C[k] : null; if (cut & 1 && (k === 2 || k === 3) && /^[ew][LR]$/.test(bone[i])) q = C[1]; if (cut & 2 && k === 4 && /^[ka][LR]$/.test(bone[i])) q = C[1]; a.set(q ? [q.r, q.g, q.b] : [c.getX(i), c.getY(i), c.getZ(i)], i * 3); } h.setAttribute('color', new T.BufferAttribute(a, 3)); return h; });
    }
  // 나무 (js/outdoor.js의 풀기 방식)
  let kit = null; const trees = () => kit || (kit = ASSETS.trees.list.map(l => l.map(q => { const B = s => bytes(s).buffer, g = new T.BufferGeometry(), p = new Uint16Array(B(q.p)), n = new Int8Array(B(q.n)), u = new Uint8Array(B(q.u)); g.setAttribute('position', new T.BufferAttribute(Float32Array.from(p, (x, i) => q.lo[i % 3] + x / 65535 * (q.hi[i % 3] - q.lo[i % 3])), 3)); g.setAttribute('normal', new T.BufferAttribute(Float32Array.from(n, x => x / 127), 3)); g.setAttribute('uv', new T.BufferAttribute(Float32Array.from(u, x => x / 255), 2)); g.setIndex(new T.BufferAttribute(new Uint16Array(B(q.i)), 1)); g.userData.h = q.hi[1]; return g; })));
  root.Kit = { bytes, boxG, planeXZ, merge, worldUV, carGeometry, envMap, skyMesh, skyEnv, cloneRig, canvasTex, wardrobe, trees };
})(self);
