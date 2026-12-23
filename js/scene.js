/* 3D 장면: 엔진(core.js)의 상태를 실사 재질의 지하주차장 단면으로 그린다.
   엔진 좌표 (x, y, th) → three.js 좌표 (x, 높이, y), 회전 -th. 차량·재질 출처는 assets/CREDITS.md */
(function (root) {
  'use strict';
  const T = THREE, C = Core, WALL = 3;
  const LOOK = { bg: '#0d0f10', floor: '#62696b', bay: '#4b5356', sun: .9, hemi: .3, env: .62, pool: 1.5, lamp: 26 };
  // 장소별 빛과 바닥. sky: 천정·지평선·해 색, 구름 양, 밤 여부
  const PLACE = {
    under: { ...LOOK, expo: [1.6, 1.25], hemiC: ['#ffffff', '#6d7270'], sunC: '#fff4e4', at: [-17, 46, -13], mirror: 1 },
    mart: { ...LOOK, floor: '#4a4d50', bay: '#44474a', sun: 3.4, hemi: .8, env: .85, pool: 0, lamp: 0, expo: [1.25, 1.12], hemiC: ['#cfe0f2', '#6b675f'], sunC: '#fff1dc', at: [30, 42, 26], mirror: 0, sky: { top: '#1f5fae', low: '#a9c9de', sun: '#fff3d6', cloud: .55, night: 0 }, fog: ['#b4cad8', 90, 420] },
    roof: { ...LOOK, floor: '#4c7a60', bay: '#4c7a60', sun: 2.7, hemi: .5, env: .75, pool: 0, lamp: 8, expo: [1.15, 1.1], hemiC: ['#b9b6d6', '#6b5a50'], sunC: '#ffb27a', at: [-46, 17, -16], mirror: 0, sky: { top: '#34507f', low: '#f0a878', sun: '#ffb066', cloud: .7, night: 0 }, fog: ['#d9a58c', 70, 330] },
    street: { ...LOOK, floor: '#4b4f54', bay: '#4b4f54', sun: .22, hemi: .22, env: .3, pool: 1.7, lamp: 26, expo: [1.5, 1.45], hemiC: ['#6f86b8', '#2c2a2c'], sunC: '#9db4e6', at: [18, 40, 22], mirror: .55, sky: { top: '#0a1024', low: '#2c3350', sun: '#8c9cc8', cloud: .35, night: 1 }, fog: ['#171c2c', 30, 170] }
  };
  const HOT = '#ff8a4c', BACK = '#58c7ee', PAINT = ['#c9cdce', '#8d9497', '#3a4045', '#6e1d1a', '#5d6a62', '#1d3a66', '#f3f3ef'];
  const OVER = 1, LOW = 2; // 위에서 보는 화면 전용 / 실내 화면 전용 레이어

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

  class View {
    constructor(host) {
      this.host = host; const r = this.r = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); this.small = host.clientWidth < 700 || matchMedia('(pointer:coarse)').matches;
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.AgXToneMapping; host.prepend(r.domElement);
      this.s = new T.Scene(); this.s.background = new T.Color(LOOK.bg); this.sensor = true; this.time = 0; r.setScissorTest(true); r.shadowMap.autoUpdate = false;
      // 네 화면: DOM의 .pane 요소가 자리와 크기를 정하고, 캔버스 하나에 나눠 그린다
      this.panes = [...host.querySelectorAll('.pane')].map(el => { const c = new T.PerspectiveCamera(32, 1, .1, 900), id = el.dataset.v, low = id === 'drive' || id === 'back', cv = document.createElement('canvas'); el.prepend(cv); c.layers.enable(low ? LOW : OVER); return { id, el, cv, g: cv.getContext('2d', { alpha: false }), cam: c, low, eye: null, look: new T.Vector3(), orbit: { az: .5, el: .74, d: 1, tx: 0, tz: 0 } }; });
      this.hemi = new T.HemisphereLight('#ffffff', '#6d7270', 1); const s = this.sun = new T.DirectionalLight('#fff4e4', 2); s.castShadow = true; s.shadow.mapSize.setScalar(this.small ? 2048 : 4096); s.shadow.bias = -.0003; s.shadow.normalBias = .025; s.shadow.radius = 6; this.s.add(this.hemi, s, s.target);
      this.envs = { under: envMap(r) }; this.s.environment = this.envs.under; this.s.fog = new T.Fog('#000', 1e5, 2e5); this.cfg = PLACE.under; this.place = 'under'; this.buildMaterials(); this.parts = carGeometry();
      this.site = new T.Group(); this.under = new T.Group(); this.lid = new T.Group(); this.fleet = new T.Group(); this.fx = new T.Group(); this.marks = new T.Group(); this.far = new T.Group(); this.near = new T.Group(); this.movers = new Map(); this.folk = new Map(); this.idle = []; this.traffic = new T.Group(); this.s.add(this.marks, this.far, this.near, this.traffic); this.s.add(this.site, this.under, this.lid, this.fleet, this.fx);
      this.buildEgo(); this.buildFx(); this.buildMirror(); this.bind(); this.theme();
      this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    }
    buildMaterials() {
      const L = new T.TextureLoader(), A = ASSETS.tex, tx = (k, srgb) => { const t = L.load(A[k]); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; };
      const std = o => new T.MeshStandardMaterial(o), phy = o => new T.MeshPhysicalMaterial(o), fc = tx('floorC', 1), fn = tx('floorN'), fr = tx('floorR'), wc = tx('wallC', 1), wn = tx('wallN'), cc = tx('coverC', 1), cn = tx('coverN'); cc.flipY = cn.flipY = false;
      const n2 = v => new T.Vector2(v, v);
      this.blob = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.filter = 'blur(12px)'; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(30, 26, w - 60, h - 52, 14); g.fill(); g.fill(); }, false);
      this.m = {
        floor: std({ map: fc, normalMap: fn, normalScale: n2(.22), roughnessMap: fr, roughness: .46 }), bay: std({ map: fc, normalMap: fn, normalScale: n2(.3), roughnessMap: fr, roughness: .55 }),
        line: std({ map: fc, normalMap: fn, normalScale: n2(.3), color: '#f2f3ef', roughness: .6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
        wall: std({ map: wc, normalMap: wn, normalScale: n2(.8), color: '#eceeea', roughness: .92 }), dado: std({ map: wc, normalMap: wn, color: '#5d6567', roughness: .7 }), column: std({ map: wc, normalMap: wn, color: '#f0f1ee', roughness: .85 }), hot: std({ map: wc, color: HOT, roughness: .5 }), cut: std({ color: '#c4c8c4', roughness: .9 }), slab: std({ map: wc, normalMap: wn, color: '#8f9490', roughness: .95 }),
        ceil: std({ map: wc, normalMap: wn, color: '#8e9390', roughness: 1 }), pipe: std({ color: '#a9afae', roughness: .38, metalness: .85 }), red: std({ color: '#a3271c', roughness: .45 }), tube: new T.MeshBasicMaterial({ color: new T.Color(3.2, 3.3, 3.3) }), rubber: std({ color: '#1a1c1c', roughness: .9 }), yellow: std({ map: canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#e0a818'; g.fillRect(0, 0, w, h); g.fillStyle = '#15181a'; for (let y = -64; y < h + 64; y += 64) { g.beginPath(); g.moveTo(0, y + 64); g.lineTo(w, y); g.lineTo(w, y + 32); g.lineTo(0, y + 96); g.fill(); } }), roughness: .6 }),
        zoneF: std({ map: fc, normalMap: fn, normalScale: n2(.25), roughnessMap: fr, roughness: .5, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), zoneW: std({ map: wc, normalMap: wn, normalScale: n2(.4), roughness: .5, vertexColors: true }),
        lobby: std({ color: '#cdbb9f', roughness: .6, emissive: '#c98f4e', emissiveIntensity: .55 }), lobbyF: std({ color: '#b9ae9c', roughness: .2, emissive: '#a97a48', emissiveIntensity: .3 }), lobbyC: new T.MeshBasicMaterial({ color: new T.Color(2.2, 1.9, 1.5) }), frame: std({ color: '#1b1f21', roughness: .4, metalness: .6 }), duct: std({ color: '#9aa1a3', roughness: .42, metalness: .8 }), fire: std({ color: '#a91a12', roughness: .35 }), amber: std({ color: '#e5a51c', roughness: .4, emissive: '#5a3a00', emissiveIntensity: .5 }),
        paint: phy({ metalness: .45, roughness: .36, clearcoat: 1, clearcoatRoughness: .04 }), trim: std({ color: '#0e1011', roughness: .42, metalness: .3 }), glass: phy({ color: '#090c0e', roughness: .03, clearcoat: 1, clearcoatRoughness: 0 }), dark: std({ color: '#0c0d0e', roughness: .8 }), chrome: std({ color: '#c6cbcc', roughness: .18, metalness: 1 }), tyre: std({ color: '#131414', roughness: .88 }), rim: std({ color: '#aeb4b6', roughness: .26, metalness: .95 }), rimdark: std({ color: '#17191a', roughness: .5, metalness: .5 }), brake: std({ color: '#a51a0c', roughness: .4 }), plate: std({ color: '#e8e8e2', roughness: .6 }),
        head: std({ color: '#dfe6ea', roughness: .1, metalness: .4, emissive: '#fff', emissiveIntensity: .1 }), tail: std({ color: '#5d0a05', roughness: .2, emissive: '#ff1505', emissiveIntensity: .15 }), signal: std({ color: '#6b3a08', roughness: .3 }), cover: std({ map: cc, normalMap: cn, roughness: .95 }),
        person: std({ color: '#ffffff', vertexColors: true, roughness: .82 }), egoPaint: phy({ color: '#f4f4f0', metalness: .15, roughness: .28, clearcoat: 1, clearcoatRoughness: .02 }), egoGlass: phy({ color: '#0d1417', roughness: 0, transparent: true, opacity: .42, clearcoat: 1, clearcoatRoughness: 0, side: T.DoubleSide, depthWrite: false }), cabin: std({ color: '#1c1f20', roughness: .7 }), seat: std({ color: '#5b615f', roughness: .75 }), dash: std({ color: '#0a0c0d', emissive: '#4fa3d8', emissiveIntensity: .5 }),
        egoHead: std({ color: '#fff', emissive: '#fff3d8', emissiveIntensity: 5 }), egoTail: std({ color: '#a00805', roughness: .15, emissive: '#d00000', emissiveIntensity: .45 }),
        gloss: std({ color: '#060708', roughness: .1 }), lens: phy({ color: '#ffffff', roughness: 0, transparent: true, opacity: .16, clearcoat: 1, depthWrite: false })
      };
      // 일반 승용차 텍스처: 알파가 도장면이라 그 부분에만 차체 색을 입힌다
      const X = ASSETS.cars.tex, map = k => { const t = L.load(X[k]); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
      for (const k of ['compact', 'hatch', 'sedan', 'van', 'suv']) {
        const b = this.m[k + '.body'] = phy({ map: map(k), roughness: .4, metalness: .25, clearcoat: 1, clearcoatRoughness: .06 }); this.m[k + '.wheel'] = std({ map: map(k + 'W'), roughness: .5, metalness: .35 });
        b.onBeforeCompile = q => { q.fragmentShader = q.fragmentShader.replace('#include <map_fragment>', 'vec4 cm = texture2D(map, vMapUv); float cp = smoothstep(.05, .6, cm.a); diffuseColor.rgb = cm.rgb;').replace('#include <color_fragment>', '#ifdef USE_COLOR\n diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vColor, cp);\n#endif').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * cp;').replace('#include <clearcoat_pars_fragment>', '#include <clearcoat_pars_fragment>'); };
      }
      this.m.optics = std({ map: map('optics'), roughness: .12, emissive: '#fff', emissiveIntensity: .06 });
    }
    // 광택 바닥: 뒤집힌 카메라로 한 번 더 그린 뒤 거칠기에 따라 흐려서 섞는다
    buildMirror() {
      this.mirror = { rt: new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, samples: 0 }), cam: new T.PerspectiveCamera(), u: { tRefl: { value: null }, mRefl: { value: new T.Matrix4() }, kRefl: { value: 0 } } };
      const u = this.mirror.u; u.tRefl.value = this.mirror.rt.texture;
      for (const m of [this.m.floor, this.m.bay, this.m.line, this.m.zoneF]) m.onBeforeCompile = s => {
        Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mRefl; varying vec4 vRefl;').replace('#include <project_vertex>', '#include <project_vertex>\nvRefl = mRefl * modelMatrix * vec4(transformed, 1.);');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tRefl; uniform float kRefl; varying vec4 vRefl;').replace('#include <opaque_fragment>', `
          if (kRefl > 0.) { vec3 V = normalize(vViewPosition); float f = pow(1. - clamp(dot(normal, V), 0., 1.), 3.); vec2 q = vRefl.xy / vRefl.w + (normal.xy - normalize(vNormal).xy) * .05;
            float r = roughnessFactor; vec3 c = textureLod(tRefl, q, 1. + r * 4.).rgb * .6 + textureLod(tRefl, q, 3. + r * 4.).rgb * .4; outgoingLight = mix(outgoingLight, c, clamp((.10 + .62 * f) * kRefl * (1.15 - r * .7), 0., .8)); }
          #include <opaque_fragment>`);
      };
    }
    renderMirror(p) {
      const M = this.mirror, c = p.cam, v = M.cam, on = !this.small && p.low && this.cfg.mirror > 0; M.rt.viewport.set(0, 0, M.rt.width, M.rt.height); M.u.kRefl.value = on ? this.cfg.mirror : 0; if (!on) return;
      v.position.set(c.position.x, -c.position.y, c.position.z); v.up.set(0, -1, 0); const l = p.look; v.lookAt(l.x, -l.y, l.z); v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert(); v.projectionMatrix.copy(c.projectionMatrix); v.projectionMatrixInverse.copy(c.projectionMatrixInverse);
      M.u.mRefl.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
      const hide = [this.under, this.fx, this.marks].map(o => [o, o.visible]); for (const [o] of hide) o.visible = false;
      this.r.setRenderTarget(M.rt); this.r.clear(); this.r.render(this.s, v); this.r.setRenderTarget(null); for (const [o, w] of hide) o.visible = w;
    }
    theme() {
      const c = this.cfg, m = this.m; this.hemi.color.set(c.hemiC[0]); this.hemi.groundColor.set(c.hemiC[1]); this.sun.color.set(c.sunC); m.floor.color.set(c.floor); m.bay.color.set(c.bay); this.hemi.intensity = c.hemi; this.sun.intensity = c.sun;
      for (const k in m) if (m[k].isMeshStandardMaterial) m[k].envMapIntensity = c.env * ({ paint: 1.7, egoPaint: 1.7, glass: .9, egoGlass: 1.2, floor: .8, bay: .8, cut: 1, wall: 1.5, dado: 1.2, column: 1.6, zoneF: .8, zoneW: 1.4, ceil: 1.5, duct: 1.6, frame: 1.4, fire: 2, red: 1.6, yellow: 2.4, slab: 1.4, cover: 1.6, person: 2 }[k] || 1);
      m.floor.lightMapIntensity = m.bay.lightMapIntensity = c.pool; m.zoneF.lightMapIntensity = c.pool * 1.15; m.wall.lightMapIntensity = 2.3; m.dado.lightMapIntensity = 2; m.column.lightMapIntensity = 2.1; m.zoneW.lightMapIntensity = 2.4; this.lamp.intensity = c.lamp;
    }
    mesh(g, m, cast = true, p = this.site) { const o = new T.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; p.add(o); return o; }
    clear(g) { g.traverse(o => { for (let q = o; q && q !== g; q = q.parent) if (q.userData.keep) return; if (o === g || !o.geometry) return; if (o.isInstancedMesh) o.dispose(); o.geometry.dispose(); if (o.userData.own) { o.material.map && o.material.map.dispose(); o.material.dispose(); } }); g.clear(); }
    text(text, x, y, z, h, { color = '#f2f3ef', rot = 0, weight = 600, op = 1, lit = false, p = this.under } = {}) {
      const f = `${weight} 96px "Pretendard Variable","Noto Sans KR",sans-serif`, q = document.createElement('canvas').getContext('2d'); q.font = f; const w = Math.ceil(q.measureText(text).width) + 16;
      const t = canvasTex(w, 128, g => { g.font = f; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 8, 66); });
      const M = lit ? new T.MeshStandardMaterial({ map: t, transparent: true, opacity: op, roughness: .6, depthWrite: false, envMapIntensity: LOOK.env }) : new T.MeshBasicMaterial({ map: t, transparent: true, opacity: op, depthWrite: false, toneMapped: false });
      const o = new T.Mesh(planeXZ(h * w / 128, h, 0, 0, 0), M); o.userData.own = true; o.receiveShadow = lit; o.position.set(x, y, z); o.rotation.y = rot; o.renderOrder = 2; p.add(o); return o;
    }
    setLayout(L) {
      this.L = L; for (const g of [this.site, this.under, this.lid, this.marks, this.far, this.near]) this.clear(g); this.vacKey = null; this.fleetKey = null; const { W, H } = L;
      const place = L.place in PLACE ? L.place : 'under', k = this.cfg = PLACE[place]; this.place = place;
      if (k.sky && !this.envs[place]) this.envs[place] = skyEnv(this.r, k.sky, new T.Vector3(...k.at)); this.s.environment = this.envs[place];
      if (this.skyO) { this.s.remove(this.skyO); this.skyO.material.dispose(); this.skyO.geometry.dispose(); this.skyO = null; } if (k.sky) { this.skyO = skyMesh(k.sky, new T.Vector3(...k.at)); this.skyO.position.set(W / 2, 0, H / 2); this.s.add(this.skyO); }
      this.m.floor.roughness = place === 'under' ? .46 : place === 'street' ? .5 : .92; this.m.bay.roughness = place === 'under' ? .55 : this.m.floor.roughness; this.theme();
      buildGarage(this, L, { K: k, place, boxG, planeXZ, merge, worldUV, canvasTex, LOOK, WALL, OVER, LOW, BACK });
      const s = this.sun, R = Math.max(W, H) * .66 + 5; { const a = new T.Vector3(...k.at).setLength(60); s.position.set(W / 2 + a.x, a.y, H / 2 + a.z); } s.target.position.set(W / 2, 0, H / 2); Object.assign(s.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 5, far: 130 }); s.shadow.camera.updateProjectionMatrix();
    }
    // 같은 칸은 늘 같은 차종으로 보이도록 칸 번호에서 정한다
    kind(id, c) { if (c.hue === 6) return 'x5'; const k0 = ((c.look == null ? id * 7919 : c.look) + c.hue * 131) % 20, k = this.L && this.L.stalls.length > 110 && k0 < 4 ? 5 + k0 : k0; return k < 5 ? 'x5' : k < 10 ? 'sedan' : k < 13 ? 'hatch' : k < 15 ? 'compact' : k < 17 ? 'van' : k < 19 ? 'suv' : 'covered'; }
    syncFleet(sim) {
      let key = ''; for (const [k, c] of sim.cars) key += k + ':' + c.hue + '.' + c.look + ','; if (key === this.fleetKey) return; this.fleetKey = key; for (const o of this.fleet.children) o.dispose(); this.fleet.clear();
      const G = { x5: [], sedan: [], hatch: [], compact: [], van: [], suv: [], covered: [] }, o = new T.Object3D(), col = new T.Color(); for (const [k, c] of sim.cars) G[this.kind(k, c)].push(c);
      const put = (g, m, list, cast, paint, y = 0) => { const im = new T.InstancedMesh(g, m, list.length); im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false; list.forEach((c, i) => { o.position.set(c.pose.x, y, c.pose.y); o.rotation.y = -c.pose.th; o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (paint) im.setColorAt(i, col.set(PAINT[c.hue])); }); this.fleet.add(im); return im; };
      for (const k in G) if (G[k].length) for (const p in this.parts[k]) put(this.parts[k][p], this.m[k + '.' + p] || this.m[p], G[k], /paint|trim|glass|tyre|cover|body|wheel/.test(p), p === 'paint' || p === 'body');
      if (sim.cars.size) put(this.blobG, this.blobM, [...sim.cars.values()], false, false, .016).renderOrder = 1;
    }
    // 움직이는 다른 차: 바퀴 묶음을 네 개로 나눠 따로 굴리고 꺾는다
    splitWheels(kind) {
      this.cut = this.cut || {}; if (this.cut[kind]) return this.cut[kind]; const out = [], P = this.parts[kind], names = Object.keys(P).filter(k => /^(wheel|tyre|rim)$/.test(k)), box = new T.Box3(); names.forEach(n => { P[n].computeBoundingBox(); box.union(P[n].boundingBox); }); const mx = (box.min.x + box.max.x) / 2;
      for (const fx of [0, 1]) for (const fz of [0, 1]) {
        const w = { front: !!fx, at: null, parts: [] }, bb = new T.Box3(); for (const n of names) { const g = P[n].index ? P[n].toNonIndexed() : P[n].clone(), a = g.attributes, c = a.position.count, keep = []; for (let i = 0; i < c; i += 3) { const x = (a.position.getX(i) + a.position.getX(i + 1) + a.position.getX(i + 2)) / 3, z = (a.position.getZ(i) + a.position.getZ(i + 1) + a.position.getZ(i + 2)) / 3; if ((x > mx) == !!fx && (z > 0) == !!fz) keep.push(i, i + 1, i + 2); } const q = new T.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) if (a[k]) { const s = a[k].itemSize, v = new Float32Array(keep.length * s); keep.forEach((i, j) => { for (let e = 0; e < s; e++) v[j * s + e] = a[k].array[i * s + e]; }); q.setAttribute(k, new T.BufferAttribute(v, s)); } if (keep.length) { q.computeBoundingBox(); bb.union(q.boundingBox); w.parts.push([n, q]); } }
        const c = bb.getCenter(new T.Vector3()); w.at = c; for (const [, q] of w.parts) q.translate(-c.x, -c.y, -c.z); w.r = (bb.max.y - bb.min.y) / 2 || .33; if (w.parts.length) out.push(w);
      } return this.cut[kind] = out;
    }
    mover(a) {
      let kind = this.kind(a.id, a); if (kind === 'covered') kind = 'sedan'; const g = new T.Group(), P = this.parts[kind], M = n => this.m[kind + '.' + n] || this.m[n], col = new T.Color(PAINT[a.hue]), wheels = [];
      for (const n in P) if (!/^(wheel|tyre|rim)$/.test(n)) { const paint = n === 'paint' || n === 'body', im = new T.InstancedMesh(P[n], M(n), 1); im.setMatrixAt(0, new T.Matrix4()); if (paint) im.setColorAt(0, col); im.castShadow = !/lens/.test(n); im.receiveShadow = true; im.frustumCulled = false; g.add(im); }
      for (const w of this.splitWheels(kind)) { const o = new T.Group(), b = new T.Group(); o.position.copy(w.at); o.add(b); for (const [n, q] of w.parts) { const e = new T.Mesh(q, M(n)); e.castShadow = true; b.add(e); } g.add(o); wheels.push([o, b, w]); }
      const blob = new T.Mesh(this.blobG, this.blobM); blob.position.y = .016; blob.renderOrder = 1; g.add(blob);
      this.glowT = this.glowT || canvasTex(64, 64, q => { const r = q.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = r; q.fillRect(0, 0, 64, 64); });
      const lamp = (c, x, y, z, k) => { const o = new T.Sprite(new T.SpriteMaterial({ map: this.glowT, color: c, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); o.position.set(x, y, z); o.scale.setScalar(k); g.add(o); return o; };
      const L = { head: [-.62, .62].map(z => lamp('#fff2d8', 3.42, .72, z, .5)), tail: [-.66, .66].map(z => lamp('#ff2012', -.86, .86, z, .42)), back: [-.5, .5].map(z => lamp('#ffffff', -.88, .78, z, .4)), sig: [[3.3, -.78], [3.3, .78], [-.82, -.78], [-.82, .78]].map(([x, z]) => lamp('#ff9a1f', x, .76, z, .5)) };
      this.traffic.add(g); const o = { g, wheels, L, spin: 0 }; this.movers.set(a.id, o); return o;
    }
    syncTraffic(sim, dt) {
      const live = new Set(); for (const a of sim.world.cars) {
        live.add(a.id); const o = this.movers.get(a.id) || this.mover(a); o.g.position.set(a.x, 0, a.y); o.g.rotation.y = -a.th; o.spin -= a.v * a.dir * dt; for (const [s, b, w] of o.wheels) { if (w.front) s.rotation.y = -a.steer; b.rotation.z = o.spin / w.r; }
        const night = this.place !== 'mart', stop = a.brake || a.v < .12 || a.v < (o.was || 0) - .01; o.was = a.v; for (const l of o.L.head) l.material.opacity = night ? .75 : .3; for (const l of o.L.tail) { l.material.opacity = stop ? 1 : night ? .4 : .08; l.scale.setScalar(stop ? .6 : .36); } for (const l of o.L.back) l.visible = a.dir < 0; const on = (a.tag === 'park' || a.mode === 'in' && a.path.length - a.i < 260) && sim.t % .8 < .42; for (const l of o.L.sig) l.visible = on;
      } for (const [id, o] of this.movers) if (!live.has(id)) { this.traffic.remove(o.g); o.g.traverse(x => { if (x.isInstancedMesh) x.dispose(); if (x.isSprite) x.material.dispose(); }); this.movers.delete(id); }
    }
    // 보행자 옷차림: 한 모델의 꼭짓점 색을 부위별로 바꿔 여덟 벌을 만든다. 반팔·반바지는 팔다리 아래쪽을 살색으로 칠한다
    wardrobe(mesh) {
      const g = mesh.geometry, c = g.attributes.color, J = g.attributes.skinIndex, W = g.attributes.skinWeight, names = mesh.skeleton.bones.map(b => b.name), n = c.count, hex = h => new T.Color(h), part = new Uint8Array(n), bone = [];
      const REF = [['#d3a184', 1], ['#c4502a', 2], ['#8f3517', 3], ['#2b3850', 4], ['#eceae3', 5], ['#17130f', 6]].map(([h, k]) => [hex(h), k]);
      for (let i = 0; i < n; i++) { let bd = .012, k = 0; for (const [q, p] of REF) { const d = (c.getX(i) - q.r) ** 2 + (c.getY(i) - q.g) ** 2 + (c.getZ(i) - q.b) ** 2; if (d < bd) { bd = d; k = p; } } part[i] = k; let bw = 0, bi = 0; for (let e = 0; e < 4; e++) { const w = W.getComponent(i, e); if (w > bw) { bw = w; bi = J.getComponent(i, e); } } bone.push(names[bi]); }
      const SET = [['#d3a184', '#c4502a', '#2b3850', '#eceae3', '#17130f', 0], ['#c98f6d', '#2f4a43', '#3b3a38', '#20211f', '#2a1d14', 0], ['#e0b494', '#e6e2d8', '#6f7f95', '#c7442e', '#3a2618', 1], ['#a9714f', '#28324a', '#8a7a62', '#efece4', '#0f0d0c', 0], ['#dcae90', '#d9a93a', '#24262b', '#24262b', '#4a3323', 1], ['#c08a68', '#7a8a6a', '#1f2f4c', '#e4e0d6', '#6b6660', 2], ['#8a5a3e', '#b6465a', '#4a4d52', '#f0eee8', '#0d0b0a', 0], ['#e3bb9f', '#4a6f94', '#c9bda6', '#7a5238', '#1b1613', 3]];
      this.looks = SET.map(([skin, top, leg, shoe, hair, cut]) => { const h = g.clone(), a = new Float32Array(n * 3), C = [null, hex(skin), hex(top), hex(top).multiplyScalar(.62), hex(leg), hex(shoe), hex(hair)]; for (let i = 0; i < n; i++) { let k = part[i], q = k ? C[k] : null; if (cut & 1 && (k === 2 || k === 3) && /^[ew][LR]$/.test(bone[i])) q = C[1]; if (cut & 2 && k === 4 && /^[ka][LR]$/.test(bone[i])) q = C[1]; a.set(q ? [q.r, q.g, q.b] : [c.getX(i), c.getY(i), c.getZ(i)], i * 3); } h.setAttribute('color', new T.BufferAttribute(a, 3)); return h; });
    }
    person(m) {
      let o = this.idle.pop(); if (!o) { const g = new T.Group(); g.add(cloneRig(this.model)); this.s.add(g); o = { g, doll: new Ragdoll(g) }; g.traverse(x => { if (x.isSkinnedMesh) o.mesh = x; }); }
      o.mesh.geometry = this.looks[m.look % 8]; o.g.scale.setScalar(m.size); o.g.visible = true; o.at = null; o.doll.ph = m.look % 7; o.doll.walk(0); this.folk.set(m.id, o); return o;
    }
    syncFolk(sim, dt) {
      if (!this.model) return; const f = sim.fallen, live = new Set(), e = sim.ego, L = sim.L;
      for (const m of sim.world.peds) { live.add(m.id); const o = this.folk.get(m.id) || this.person(m), g = o.g; if (o.doll.on) o.doll.stop(); const was = o.at; g.position.set(m.x, 0, m.y); const a = Math.atan2(m.nx, m.ny), d = C.wrap(a - g.rotation.y); g.rotation.y = was ? g.rotation.y + d * Math.min(1, .25 + dt * 6) : a; const step = was ? Math.min(.3, Math.hypot(was[0] - m.x, was[1] - m.y)) : 0; o.doll.walk(step / m.size); o.at = [m.x, m.y]; g.visible = m.x > -.4 || this.place !== 'under' || L.rows.length > 2; }
      if (f) { // 부딪친 사람은 걷기 동작을 멈추고 래그돌로 넘어간다
        const m = f.who; live.add(m.id); const o = this.folk.get(m.id) || this.person(m), doll = o.doll; this.doll = doll;
        if (this.fallN !== f) { this.fallN = f; o.g.position.set(f.x, 0, f.y); o.g.rotation.y = Math.atan2(f.nx, f.ny); this.shake = Math.min(1, Math.hypot(f.vx, f.vy) / 3); doll.start(f); }
        if (dt > 0) { const obs = sim.actual().filter(q => Math.hypot(q.x - f.x, q.y - f.y) < 10).map(q => ({ ...q, h: q.hl < .3 ? () => 3 : q.hl < .6 ? () => .5 : () => 1.5 })); if (e) obs.push({ ...C.box(e), h: u => u > 1.25 ? .98 : u > .7 ? 1.25 : 1.68 }); doll.step(dt, obs, L.W, L.H); if (doll.p && doll.p.pel) f.end = [doll.p.pel.x, doll.p.pel.z]; }
      } else this.fallN = null;
      for (const [id, o] of this.folk) if (!live.has(id)) { if (o.doll.on) o.doll.stop(); o.g.visible = false; this.idle.push(o); this.folk.delete(id); }
    }
    buildEgo() {
      const g = this.ego = new T.Group(), P = this.parts, m = this.m, as = { paint: m.egoPaint, glass: m.egoGlass, head: m.egoHead, tail: m.egoTail }; this.s.add(g);
      for (const k in P.ego) { const o = this.mesh(P.ego[k], as[k] || m[k], !/glass|lens/.test(k), g); if (/glass|lens/.test(k)) o.renderOrder = 5; }
      // 휠 모델은 바깥면이 한쪽뿐이라 오른쪽은 180도 돌리고, 캘리퍼는 바퀴와 함께 구르지 않게 따로 붙인다
      const [ar, af] = P.axles; this.wheels = [[ar, -.74], [ar, .74], [af, -.74], [af, .74]].map(([x, z]) => { const a = new T.Group(), b = new T.Group(), f = x > 1; a.position.set(x, P.r, z); a.add(b); const side = new T.Group(), s2 = new T.Group(); if (z > 0) side.rotation.y = s2.rotation.y = Math.PI; b.add(side); a.add(s2); for (const k in P.wheel) this.mesh(P.wheel[k], m[k] || m.dark, k === 'tyre', k === 'brake' ? s2 : side); g.add(a); return [a, b, f]; });
      const lidar = this.lidar = new T.Group(); lidar.position.set(1.15, 1.545, 0); g.add(lidar); this.mesh(new T.CylinderGeometry(.085, .11, .05, 40), m.trim, true, lidar); this.mesh(new T.CylinderGeometry(.075, .075, .075, 40).translate(0, .06, 0), m.glass, true, lidar); this.mesh(new T.CylinderGeometry(.078, .078, .015, 40).translate(0, .105, 0), m.chrome, true, lidar);
      this.lamp = new T.SpotLight('#fff1d6', 0, 24, .5, .7, 1.5); this.lamp.position.set(3.4, .7, 0); this.lamp.target.position.set(12, -.4, 0); g.add(this.lamp, this.lamp.target);
      this.blobG = planeXZ(5.0, 2.5, 1.3, 0, 0); this.blobM = new T.MeshBasicMaterial({ color: '#000', alphaMap: this.blob, transparent: true, opacity: .72, depthWrite: false }); const b = new T.Mesh(this.blobG, this.blobM); b.position.y = .017; b.renderOrder = 1; g.add(b); g.visible = false;
    }
    buildFx() {
      const f = this.fx, flat = (c, o) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: T.DoubleSide, toneMapped: false });
      const dyn = (n, m, K = T.Mesh) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); const o = new K(g, m); o.frustumCulled = false; o.renderOrder = 3; f.add(o); return o; };
      const dot = canvasTex(32, 32, g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(16, 16, 14, 0, 7); g.fill(); }), pts = (size, color, o = 1) => new T.PointsMaterial({ size, color, map: dot, alphaTest: .4, transparent: true, opacity: o, toneMapped: false });
      const add = o => ({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, side: T.DoubleSide, ...o }), clock = this.clock = { value: 0 };
      this.flowM = new T.ShaderMaterial(add({ uniforms: { time: clock, px: { value: 1 } }, vertexShader: 'attribute float t; attribute vec3 color; uniform float time, px; varying vec4 c; void main(){ float a = fract(t - time * .16); c = vec4(color, .16 + .84 * pow(a, 5.)); vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = max(1.3 * px, 95. * px / -p.z); }', fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(c.rgb, c.a * (1. - d * 1.4)); }' }));
      this.fan = dyn(181, new T.ShaderMaterial(add({ uniforms: { o: { value: new T.Vector3() } }, vertexShader: 'varying vec3 w; void main(){ w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 w; uniform vec3 o; void main(){ float d = distance(w, o); gl_FragColor = vec4(.62, .78, .86, .05 + .2 * max(0., 1. - d / 11.)); }' }))); this.fan.layers.set(OVER); const ix = []; for (let i = 0; i < 180; i++) ix.push(0, 1 + i, 1 + (i + 1) % 180); this.fan.geometry.setIndex(ix);
      // 진행 방향으로 퍼지는 레이더 파동
      this.radar = new T.Mesh(planeXZ(13, 13, 0, 0, 0), new T.ShaderMaterial(add({ uniforms: { time: clock, tint: { value: new T.Color(BACK) } }, vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 p; uniform float time; uniform vec3 tint; void main(){ float r = length(p), a = abs(atan(p.y, p.x)); float m = smoothstep(.72, .45, a) * smoothstep(.5, 1.2, r) * smoothstep(5.4, 1.8, r); float w = pow(.5 + .5 * sin(r * 9. - time * 7.), 7.); gl_FragColor = vec4(tint, m * (w * .85 + .07)); }' }))); this.radar.layers.set(LOW); this.radar.renderOrder = 4; f.add(this.radar);
      this.pts = dyn(900, pts(.05, '#7fe3ff'), T.Points); this.odd = dyn(900, pts(.1, '#ff3c1a'), T.Points); this.rays = dyn(24, new T.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: .28 }), T.LineSegments); this.rays.layers.set(OVER); this.nodes = dyn(1500, pts(.09, '#ffffff', .6), T.Points); this.est = dyn(8, new T.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: .8, toneMapped: false }), T.LineSegments);
      const pl = (c, o) => { const p = new T.Mesh(planeXZ(1, 1, 0, 0, 0), flat(c, o)); p.renderOrder = 2; p.visible = false; f.add(p); return p; }; this.hover = pl('#ffffff', .16); this.want = pl(BACK, .35);
      const strip = canvasTex(8, 64, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); for (const [t, a] of [[0, 0], [.25, .14], [.38, .55], [.43, 1], [.57, 1], [.62, .55], [.75, .14], [1, 0]]) q.addColorStop(t, `rgba(255,255,255,${a})`); g.fillStyle = q; g.fillRect(0, 0, w, h); }), rise = canvasTex(8, 64, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = q; g.fillRect(0, 0, w, h); });
      this.path = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial(add({ map: strip, vertexColors: true, blending: T.NormalBlending }))); this.path.frustumCulled = false; this.path.renderOrder = 4; f.add(this.path);
      const chev = new T.Shape(); [[-.2, -.42], [.02, -.42], [.34, 0], [.02, .42], [-.2, .42], [.12, 0]].forEach(([x, y], i) => i ? chev.lineTo(x, y) : chev.moveTo(x, y)); const cg = new T.ShapeGeometry(chev).rotateX(-Math.PI / 2);
      this.chevs = Array.from({ length: 5 }, () => { const o = new T.Mesh(cg, new T.MeshBasicMaterial(add({ color: '#ffb27a' }))); o.renderOrder = 5; f.add(o); return o; });
      // 빛나는 목표 칸: 바닥 면, 네 변, 모서리 기둥, 허리 높이 테두리
      const B = this.target = new T.Group(), glow = o => new T.MeshBasicMaterial(add({ color: HOT, ...o })), put = (g, m) => { const o = new T.Mesh(g, m); o.renderOrder = 4; B.add(o); return o; }; B.visible = false; f.add(B); this.floorGlow = put(planeXZ(1, 1, 0, 0, 0), new T.MeshBasicMaterial({ color: '#ff5a2a', transparent: true, opacity: .34, depthWrite: false, toneMapped: false }));
      this.edges = [0, 1, 2, 3].map(() => put(planeXZ(1, .7, 0, .01, 0), glow({ map: strip }))); this.posts = [0, 1, 2, 3].map(() => { const g = new T.Group(); for (const a of [0, Math.PI / 2]) { const o = new T.Mesh(new T.PlaneGeometry(.09, 1.25).translate(0, .625, 0).rotateY(a), glow({ map: rise })); o.renderOrder = 4; g.add(o); } B.add(g); return g; });
      this.curtain = [0, 1, 2, 3].map(() => put(new T.PlaneGeometry(1, .55).translate(0, .275, 0), glow({ map: rise, opacity: .2 }))); B.traverse(o => o.layers.enable(LOW));
      this.tagC = document.createElement('canvas'); this.tagC.width = 512; this.tagC.height = 112; this.tagT = new T.CanvasTexture(this.tagC); this.tagT.colorSpace = T.SRGBColorSpace; this.tag = new T.Sprite(new T.SpriteMaterial({ map: this.tagT, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); this.tag.scale.set(2.5, .547, 1); this.tag.layers.set(LOW); this.tag.renderOrder = 9; f.add(this.tag);
      this.halo = new T.Mesh(planeXZ(6.4, 3.8, 1.3, 0, 0), new T.MeshBasicMaterial(add({ color: '#ff6a35', opacity: .55, alphaMap: canvasTex(128, 80, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.filter = 'blur(9px)'; g.fillStyle = '#fff'; g.fillRect(24, 22, w - 48, h - 44); }, false) }))); this.halo.layers.set(OVER); this.halo.renderOrder = 2; f.add(this.halo);
      const G = new T.GLTFLoader(); this.carts = new T.Group(); this.s.add(this.carts);
      G.parse(bytes(ASSETS.person).buffer, '', d => { const o = d.scene; o.traverse(x => { if (x.isMesh) { x.castShadow = true; x.frustumCulled = false; x.material = this.m.person; } }); o.updateMatrixWorld(true); const b = new T.Box3().setFromObject(o, true); o.scale.multiplyScalar(1.72 / (b.max.y - b.min.y)); o.rotation.y = 0; o.traverse(x => { if (x.isSkinnedMesh) this.wardrobe(x); }); this.model = o; this.doll = new Ragdoll(o); }, e => console.warn(e));
      for (const k in ASSETS.props || {}) G.parse(bytes(ASSETS.props[k]).buffer, '', d => { d.scene.traverse(x => { if (x.isMesh) { x.receiveShadow = true; x.material.envMapIntensity = 1.6; } }); (this.props = this.props || {})[k] = d.scene; if (Object.keys(this.props).length === Object.keys(ASSETS.props).length && this.placeProps) this.placeProps(); });
      G.parse(bytes(ASSETS.box).buffer, '', d => { const o = d.scene; o.traverse(x => { if (x.isMesh) x.castShadow = x.receiveShadow = true; }); const b = new T.Box3().setFromObject(o), s = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3()); const w = new T.Group(), i = new T.Group(); i.add(o); o.position.set(-c.x, -b.min.y, -c.z); const turn = s.z > s.x; i.rotation.y = turn ? Math.PI / 2 : 0; w.add(i); const X = turn ? s.z : s.x, Z = turn ? s.x : s.z; w.scale.set(1 / X, .62 / s.y, .64 / Z); this.boxModel = w; }, e => console.warn(e));
    }
    setPath(P) {
      const n = P.length, pos = new Float32Array(n * 6), col = new Float32Array(n * 6), ix = [], a = new T.Color('#ff9a55'), b = new T.Color('#4fc4f0'), uv = new Float32Array(n * 4);
      P.forEach((q, i) => { const s = Math.sin(q.th) * .42, c = Math.cos(q.th) * .42, k = q.dir > 0 ? a : b; pos.set([q.x - s, .03, q.y + c, q.x + s, .03, q.y - c], i * 6); col.set([k.r, k.g, k.b, k.r, k.g, k.b], i * 6); uv.set([0, 0, 0, 1], i * 4); const j = i * 2; if (i < n - 1) P[i + 1].dir === q.dir ? ix.push(j, j + 1, j + 2, j + 2, j + 1, j + 3) : ix.push(j, j, j, j, j, j); });
      this.path.geometry.dispose(); const h = new T.BufferGeometry(); h.setAttribute('position', new T.BufferAttribute(pos, 3)); h.setAttribute('color', new T.BufferAttribute(col, 3)); h.setAttribute('uv', new T.BufferAttribute(uv, 2)); h.setIndex(ix); this.path.geometry = h; this.pathOf = P;
    }
    fill(o, list) { const a = o.geometry.attributes.position, n = Math.min(list.length, a.count); for (let i = 0; i < n; i++) a.setXYZ(i, ...list[i]); a.needsUpdate = true; o.geometry.setDrawRange(0, n); o.visible = n > 0; }
    onStall(o, s) { o.visible = !!s; if (s) { o.position.set(s.x, .022, s.y); o.rotation.y = Math.PI / 2 - s.out; o.scale.set(s.su - .1, 1, s.sv - .05); } }
    setTarget(s) {
      this.target.visible = !!s; if (!s || this.tgt === s) return; this.tgt = s; const w = s.su - .12, d = s.sv - .1, x = w / 2, z = d / 2; this.target.position.set(s.x, .026, s.y); this.target.rotation.y = Math.PI / 2 - s.out; this.floorGlow.scale.set(w, 1, d);
      [[0, -z, w, 0], [0, z, w, 0], [-x, 0, d, 1], [x, 0, d, 1]].forEach(([a, b, l, t], i) => { for (const o of [this.edges[i], this.curtain[i]]) { o.position.set(a, .01, b); o.rotation.y = t ? Math.PI / 2 : 0; o.scale.x = l; } }); [[-x, -z], [x, -z], [-x, z], [x, z]].forEach(([a, b], i) => this.posts[i].position.set(a, 0, b));
    }
    // 빈칸은 초록, 막힌 칸은 빨강으로 (위에서 보는 화면)
    setVacant(sim) {
      const L = sim.L; let key = ''; const free = [], bad = []; for (const s of L.stalls) if (!sim.cars.has(s.id)) { const c = sim.carts.get(s.id); (c && c.seen ? bad : free).push(s); key += s.id + (c && c.seen ? 'x' : ','); } if (key === this.vacKey) return; this.vacKey = key;
      for (const k of ['vac', 'bad']) { if (this[k]) { this[k].geometry.dispose(); this[k].material.dispose(); this.marks.remove(this[k]); this[k] = null; } } const mk = (l, c, o) => { if (!l.length) return null; const m = new T.Mesh(merge(l.map(s => planeXZ(s.su - .16, s.sv - .16, 0, 0, 0).rotateY(Math.PI / 2 - s.out).translate(s.x, .016, s.y))), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, toneMapped: false })); m.layers.set(OVER); m.renderOrder = 1; this.marks.add(m); return m; };
      updateGarage(this, sim); this.vac = mk(free, '#3fbf83', .2); this.bad = mk(bad, '#e0452a', .55);
    }
    update(sim) {
      const e = sim.ego, L = sim.L, dt = Math.max(0, sim.t - (this.pt || sim.t)); this.pt = sim.t; if (L !== this.L) this.setLayout(L); this.syncFleet(sim); this.setVacant(sim); this.ego.visible = this.path.visible = this.radar.visible = this.halo.visible = !!e; const now = performance.now() / 1000; this.clock.value = this.still ? 1 : now % 1000;
      this.setTarget(e && e.mode === 'in' ? e.stall : null); this.onStall(this.want, sim.want != null ? L.stalls[sim.want] : null);
      const sen = this.sensor && !!e; for (const o of [this.fan, this.pts, this.odd, this.rays, this.nodes, this.est]) o.visible = sen;
      if (e) {
        this.ego.position.set(e.x, 0, e.y); this.ego.rotation.y = -e.th; this.spin = (this.spin || 0) - e.v * dt / this.parts.r; for (const [a, b, f] of this.wheels) { if (f) a.rotation.y = -e.steer; b.rotation.z = this.spin; } this.lidar.rotation.y = -sim.t * 9; if (dt > 0) this.lastV = e.v;
        this.m.egoTail.emissiveIntensity = (e.brake || e.stage === 'hit' || Math.abs(e.v) < Math.abs(this.lastV || 0) - .02 || Math.abs(e.v) < .1 ? 6 : 1) * .22; if (this.pathOf !== e.plan.path) this.setPath(e.plan.path); this.path.geometry.setDrawRange(e.i * 6, Infinity);
        const P = e.plan.path, bk = e.dir < 0; this.halo.position.set(e.x, .02, e.y); this.halo.rotation.y = -e.th; this.radar.rotation.y = -e.th + (bk ? Math.PI : 0); { const o = bk ? .1 : 2.6; this.radar.position.set(e.x + Math.cos(e.th) * o, .045, e.y + Math.sin(e.th) * o); } this.radar.visible = sen && e.stage !== 'done';
        this.chevs.forEach((o, i) => { const k = e.i + 38 + Math.round((i * 22 + (this.still ? 0 : now * 14 % 22))), q = P[k]; o.visible = !!q; if (q) { o.position.set(q.x, .05, q.y); o.rotation.y = -q.th + (q.dir < 0 ? Math.PI : 0); o.material.opacity = (1 - i / 5) * .8; } });
        this.tag.visible = e.mode === 'in' && e.stage !== 'done'; if (this.tag.visible) { const s = e.stall, t = `${String.fromCharCode(65 + s.row)}${s.col + 1}  |  ${((P.length - e.i) * .1).toFixed(1)}m`; { const [x, y] = C.spot(s, 0, s.sv / 2 - .3); this.tag.position.set(x, 1.05, y); } if (t !== this.tagS && now - (this.tagAt || 0) > .15) { this.tagS = t; this.tagAt = now; const g = this.tagC.getContext('2d'); g.clearRect(0, 0, 512, 112); g.font = '600 58px "Pretendard Variable","Noto Sans KR",sans-serif'; const w = g.measureText(t).width + 48; g.fillStyle = 'rgba(38,20,14,.78)'; g.beginPath(); g.roundRect((512 - w) / 2, 8, w, 96, 14); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 256, 58); this.tagT.needsUpdate = true; } }
        if (sen) {
          if (e.hits.length) { const a = this.fan.geometry.attributes.position; this.fan.material.uniforms.o.value.set(e.x + Math.cos(e.th) * 1.3, .028, e.y + Math.sin(e.th) * 1.3); a.setXYZ(0, e.x + Math.cos(e.th) * 1.3, .028, e.y + Math.sin(e.th) * 1.3); e.hits.forEach((h, i) => a.setXYZ(i + 1, h[0], .028, h[1])); a.needsUpdate = true; } else this.fan.visible = false;
          const at = (k, H) => e.hits.filter(h => h[2] === k).flatMap(h => H.map(y => [h[0], y, h[1]])); this.fill(this.pts, at(1, [.3, .5, .7, .9, 1.1])); this.fill(this.odd, at(2, [.3, .6, .9, 1.2]));
          this.fill(this.rays, (e.used || []).flatMap(m => [[e.x + Math.cos(e.th), 1.46, e.y + Math.sin(e.th)], [m[0], 1.75, m[1]]])); this.fill(this.nodes, sim.t - e.t0 < 5 ? e.plan.explored.map(p => [p[0], .05, p[1]]) : []);
          const c = C.corners(C.box(e.est, .05)); this.fill(this.est, c.flatMap((p, i) => { const q = c[(i + 1) % 4]; return [[p[0], .05, p[1]], [q[0], .05, q[1]]]; }));
        }
      }
      if (!e) { this.tag.visible = false; for (const o of this.chevs) o.visible = false; }
      if (this.boxModel) { while (this.carts.children.length > sim.carts.size) this.carts.remove(this.carts.children[0]); while (this.carts.children.length < sim.carts.size) this.carts.add(this.boxModel.clone()); }
      let i = 0; for (const c of sim.carts.values()) { const o = this.carts.children[i++]; if (o) { o.position.set(c.b.x, .01, c.b.y); o.rotation.y = -c.b.th; } }
      this.syncTraffic(sim, dt); this.syncFolk(sim, dt);
      this.adapt(); this.r.shadowMap.needsUpdate = true;
      // 큰 화면은 매번, 보조 화면은 한 프레임에 하나씩 돌아가며 그린다
      const list = this.panes.filter(p => p.w > 0), big = list.find(p => p.el.classList.contains('main')) || list[0], sub = list.filter(p => p !== big); for (const p of list) this.camera(p, e); this.turn = (this.turn || 0) + 1; this.sim = sim;
      if (this.fresh) { this.fresh = false; list.forEach(p => this.draw(p)); } else { if (big) this.draw(big); const every = this.tier > 1 ? 3 : 1; if (sub.length && this.turn % every === 0) this.draw(sub[this.turn / every % sub.length]); }
    }
    // 느린 기기에서는 해상도 → 반사 → 그림자 순으로 품질을 낮춘다
    adapt() {
      const n = performance.now(), d = n - (this.last || n); this.last = n; if (d > 400 || d <= 0) return; this.avg = (this.avg || d) * .96 + d * .04; this.cnt = (this.cnt || 0) + 1;
      if (this.cnt > 60 && this.avg > 40 && (this.tier || 0) < 3) { this.tier = (this.tier || 0) + 1; this.cnt = 0; if (this.tier === 1) this.resize(); else this.small = true; }
    }
    draw(p) {
      const r = this.r, H = this.host.clientHeight; this.lid.visible = this.near.visible = p.low; this.far.visible = !p.low; if (this.skyO) { this.skyO.visible = p.low; this.skyO.position.set(p.cam.position.x, 0, p.cam.position.z); } { const k = this.cfg, f = this.s.fog; if (p.low && k.fog) { f.color.set(k.fog[0]); f.near = k.fog[1]; f.far = k.fog[2]; } else { f.near = 1e5; f.far = 2e5; } } r.toneMappingExposure = this.cfg.expo[p.low ? 0 : 1]; this.flowM.uniforms.px.value = r.getPixelRatio(); this.site.visible = true; if (p.low) for (const s of this.signs || []) for (const a of s.at) for (const o of a.o) o.visible = Math.hypot(a.x - p.cam.position.x, a.y - p.cam.position.z) > 4.2; const k = Math.min(1, p.cam.position.distanceTo(this.tag.position) * .062); this.tag.scale.set(2.5 * k, .547 * k, 1); this.renderMirror(p);
      r.setViewport(p.x, H - p.y - p.h, p.w, p.h); r.setScissor(p.x, H - p.y - p.h, p.w, p.h); r.render(this.s, p.cam);
      if (!p.el.classList.contains('main')) { // 보조 화면은 차례로 그리므로 제 캔버스에 옮겨 둔다. 폰에서는 다음 프레임에 WebGL 버퍼가 비워져 깜박인다
        const d = r.getPixelRatio(), w = Math.round(p.w * d), h = Math.round(p.h * d); if (p.cv.width !== w || p.cv.height !== h) { p.cv.width = w; p.cv.height = h; } p.g.drawImage(r.domElement, Math.round(p.x * d), Math.round(p.y * d), w, h, 0, 0, w, h);
      }
    }
    camera(p, e) {
      const L = this.L, o = p.orbit, W = L.W, H = L.H, cx = W / 2 + o.tx, cz = H / 2 + 1 + o.tz, asp = p.w / p.h, half = Math.tan(16 * Math.PI / 180); let eye, look, k = .06, fov = 32;
      const ex = e ? e.x : L.lane / 2, ez = e ? e.y : H + 1, th = e ? e.th : -Math.PI / 2, clampX = x => Math.max(.7, Math.min(W - .7, x));
      if (p.id === 'top') { const d = Math.max((H + 11) / 2 / half, (W + 8) / 2 / half / asp) * o.d; eye = [cx, d, cz + .01]; look = [cx, 0, cz]; }
      else if (p.id === 'iso') { const d = Math.max((H * .66 + W * .24) / 2 / half * 1.12, (W * .8 + H * .45) / 2 / half / asp) * 1.14 * o.d, c = Math.cos(o.el) * d; eye = [cx + Math.sin(o.az) * c, Math.sin(o.el) * d, cz + Math.cos(o.az) * c]; look = [cx, 0, cz]; }
      else {
        // 통로 안에서는 차 대신 통로 방향을 기준으로 잡아, 후진할 때도 화면이 휘둘리지 않는다
        const s = e && e.stall, ay = s ? L.aisles[s.aisle] : 0, inA = s && Math.abs(ez - ay) < L.aisle / 2 + 3 && ex > L.lane * .9 && ex < W - L.lane * .7, h = inA ? 0 : th, dx = Math.cos(h), dz = Math.sin(h); fov = 50;
        if (p.id === 'drive') { const b = 5.9 * o.d + .4; fov = 46; eye = [clampX(ex - dx * b), 2.05, inA ? ay - s.side * 1.5 : ez - dz * b]; look = [ex + dx * 3.4, .72, inA ? ay + s.side * .5 : ez + dz * 4]; }
        else { const b = 9 * o.d, tx = inA && e.mode === 'in' ? (ex + s.x) / 2 : ex + dx; eye = [clampX((inA ? Math.max(ex, e.mode === 'in' ? s.x : ex) : ex) + dx * b + (inA ? 0 : 0)), 2.55, inA ? ay + s.side * (L.aisle / 2 - .25) : ez + dz * b]; look = [tx, .5, inA ? ay - s.side * 1.4 : ez]; }
        if (inA && s) { const jump = p.lane !== s.aisle; p.lane = s.aisle; if (jump) p.eye = null; } else if (!inA) p.lane = -1;
      }
      const cut = p.id === 'drive' && this.fallN && this.doll && this.doll.on; // 사고 순간에는 앞쪽에서 차와 사람을 함께 잡는다
      if (cut) { const f = this.fallN, v = Math.hypot(f.vx, f.vy) || 1, a = f.vx / v, b = f.vy / v, q = this.doll.p.pel, s = f.x * b - f.y * a > ex * b - ez * a ? -1 : 1, D = Math.max(6.5, (q.x - f.x) * a + (q.z - f.y) * b + 4.4); eye = [clampX(f.x + a * D + b * s * 1.5), 1.55, Math.max(.8, Math.min(H + 7, f.y + b * D - a * s * 1.5))]; look = [q.x * .75 + ex * .25, Math.max(.5, q.y * .8), q.z * .75 + ez * .25]; fov = 52; k = .12; }
      if (!!p.cut !== !!cut) { p.cut = cut; p.eye = null; }
      const c = p.cam; if (!p.eye || this.still || p.eye.distanceTo(new T.Vector3(...eye)) > 26 && p.low) { p.eye = new T.Vector3(...eye); p.look.set(...look); } else { const f = this.drag === p ? .5 : k; p.eye.lerp(new T.Vector3(...eye), f); p.look.lerp(new T.Vector3(...look), f); }
      if (this.shake > .01 && p.low && !this.still) { const a = this.shake * .07, n = performance.now(); p.look.x += Math.sin(n * .09) * a; p.look.y += Math.sin(n * .113) * a; this.shake *= .97; }
      c.fov = fov; c.aspect = asp; c.near = p.low ? .15 : 1; c.position.copy(p.eye); c.lookAt(p.look); c.updateProjectionMatrix(); c.updateMatrixWorld();
    }
    resize() {
      const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.fresh = true; const d = Math.min(this.tier ? 1 : this.small ? 1.5 : 2, devicePixelRatio || 1); const key = [w, h, d].join(); if (key !== this.size) { this.size = key; this.r.setPixelRatio(d); this.r.setSize(w, h); } this.r.setScissor(0, 0, w, h); this.r.setClearColor('#101213', 1); this.r.clear();
      const b = this.host.getBoundingClientRect(); let m = 1, n = 1; for (const p of this.panes) { const q = p.el.getBoundingClientRect(); Object.assign(p, { x: Math.ceil(q.left - b.left), y: Math.ceil(q.top - b.top), w: Math.max(0, Math.floor(q.width) - 1), h: Math.max(0, Math.floor(q.height) - 1) }); m = Math.max(m, q.width); n = Math.max(n, q.height); } this.mirror.rt.setSize(Math.round(m * d * .5), Math.round(n * d * .5));
      if (this.sim && this.L === this.sim.L) { this.fresh = false; for (const p of this.panes) if (p.w > 0) { this.camera(p, this.sim.ego); this.draw(p); } } // 지운 채로 한 프레임이 나가지 않게 바로 다시 그린다
    }
    paneAt(ev) { const b = this.host.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top; return this.panes.find(p => p.w > 0 && x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h); }
    pick(ev) {
      const p = this.paneAt(ev); if (!p || !this.L) return; const b = this.host.getBoundingClientRect(), v = new T.Vector2((ev.clientX - b.left - p.x) / p.w * 2 - 1, 1 - (ev.clientY - b.top - p.y) / p.h * 2), rc = new T.Raycaster(); rc.setFromCamera(v, p.cam);
      const q = rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3()); return q && this.L.stalls.find(s => { const c = Math.cos(s.out), n = Math.sin(s.out), a = q.x - s.x, b = q.z - s.y; return Math.abs(-a * n + b * c) < s.su / 2 && Math.abs(a * c + b * n) < s.sv / 2; });
    }
    zoom(f, p) { p.orbit.d = Math.max(p.low ? .6 : .2, Math.min(p.low ? 1.5 : 1.6, p.orbit.d * f)); }
    bind() {
      const el = this.r.domElement, P = new Map(); let moved = 0, pinch = 0; el.style.touchAction = 'pan-y';
      const gap = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
      el.addEventListener('pointerdown', e => { P.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { el.setPointerCapture(e.pointerId); } catch (_) { } if (P.size === 1) moved = 0; else pinch = gap(); this.drag = this.paneAt(e) || true; });
      el.addEventListener('pointermove', e => {
        const p = P.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') { const s = this.pick(e); this.onStall(this.hover, s); el.style.cursor = s ? 'pointer' : 'grab'; if (this.onHover) this.onHover(s, e); } return; }
        const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy); const n = this.drag; if (!n || !n.orbit) return; const o = n.orbit;
        if (P.size === 2) { const g = gap(); if (pinch) this.zoom(pinch / g, n); pinch = g; return; }
        if (moved < 6 || n.low) return;
        if (e.shiftKey || e.buttons === 2 || n.id === 'top') { const s = n.eye.y / 900 * 1.1, a = n.id === 'top' ? 0 : o.az; o.tx -= (dx * Math.cos(a) + dy * Math.sin(a)) * s; o.tz -= (-dx * Math.sin(a) + dy * Math.cos(a)) * s; }
        else { o.az -= dx * .006; o.el = Math.max(.2, Math.min(1.45, o.el + dy * .005)); }
      });
      const up = e => { const had = P.delete(e.pointerId); if (!P.size) this.drag = false; if (had && e.type === 'pointerup' && moved < 6 && !P.size && this.onPick) { const s = this.pick(e); if (s) this.onPick(s); } };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', e => e.preventDefault());
      el.addEventListener('pointerleave', () => { this.hover.visible = false; if (this.onHover) this.onHover(null); });
      el.addEventListener('wheel', e => { const p = this.paneAt(e); if (!p) return; e.preventDefault(); this.zoom(Math.exp(e.deltaY * .001), p); }, { passive: false });
    }
  }
  root.View3D = View;
})(self);
