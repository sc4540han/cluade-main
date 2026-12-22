/* 3D 장면: 엔진(core.js)의 상태를 실사 재질의 지하주차장 단면으로 그린다.
   엔진 좌표 (x, y, th) → three.js 좌표 (x, 높이, y), 회전 -th. 차량·재질 출처는 assets/CREDITS.md */
(function (root) {
  'use strict';
  const T = THREE, C = Core, WALL = 3;
  const LOOK = { bg: '#0d0f10', floor: '#62696b', bay: '#4b5356', sun: .9, hemi: .3, env: .62, pool: .75, lamp: 26 };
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
  const canvasTex = (w, h, f, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };

  class View {
    constructor(host) {
      this.host = host; const r = this.r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); this.small = host.clientWidth < 700 || matchMedia('(pointer:coarse)').matches;
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.AgXToneMapping; host.prepend(r.domElement);
      this.s = new T.Scene(); this.s.background = new T.Color(LOOK.bg); this.sensor = true; this.time = 0; r.setScissorTest(true); r.shadowMap.autoUpdate = false;
      // 네 화면: DOM의 .pane 요소가 자리와 크기를 정하고, 캔버스 하나에 나눠 그린다
      this.panes = [...host.querySelectorAll('.pane')].map(el => { const c = new T.PerspectiveCamera(32, 1, .1, 400), id = el.dataset.v, low = id === 'drive' || id === 'back'; c.layers.enable(low ? LOW : OVER); return { id, el, cam: c, low, eye: null, look: new T.Vector3(), orbit: { az: .5, el: .74, d: 1, tx: 0, tz: 0 } }; });
      this.hemi = new T.HemisphereLight('#ffffff', '#6d7270', 1); const s = this.sun = new T.DirectionalLight('#fff4e4', 2); s.castShadow = true; s.shadow.mapSize.setScalar(this.small ? 2048 : 4096); s.shadow.bias = -.0003; s.shadow.normalBias = .025; s.shadow.radius = 6; this.s.add(this.hemi, s, s.target);
      this.s.environment = envMap(r); this.buildMaterials(); this.parts = carGeometry();
      this.site = new T.Group(); this.under = new T.Group(); this.lid = new T.Group(); this.fleet = new T.Group(); this.fx = new T.Group(); this.marks = new T.Group(); this.s.add(this.marks); this.s.add(this.site, this.under, this.lid, this.fleet, this.fx);
      this.buildEgo(); this.buildFx(); this.buildMirror(); this.bind(); this.theme();
      this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    }
    buildMaterials() {
      const L = new T.TextureLoader(), A = ASSETS.tex, tx = (k, srgb) => { const t = L.load(A[k]); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; };
      const std = o => new T.MeshStandardMaterial(o), phy = o => new T.MeshPhysicalMaterial(o), fc = tx('floorC', 1), fn = tx('floorN'), fr = tx('floorR'), wc = tx('wallC', 1), wn = tx('wallN'), cc = tx('coverC', 1), cn = tx('coverN'); cc.flipY = cn.flipY = false;
      const n2 = v => new T.Vector2(v, v);
      this.blob = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.filter = 'blur(12px)'; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(30, 26, w - 60, h - 52, 14); g.fill(); g.fill(); }, false);
      this.m = {
        floor: std({ map: fc, normalMap: fn, normalScale: n2(.35), roughnessMap: fr, roughness: .62 }), bay: std({ map: fc, normalMap: fn, normalScale: n2(.3), roughnessMap: fr, roughness: .55 }),
        line: std({ map: fc, normalMap: fn, normalScale: n2(.3), color: '#f2f3ef', roughness: .6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
        wall: std({ map: wc, normalMap: wn, normalScale: n2(.8), color: '#eceeea', roughness: .92 }), dado: std({ map: wc, normalMap: wn, color: '#5d6567', roughness: .7 }), column: std({ map: wc, normalMap: wn, color: '#f0f1ee', roughness: .85 }), hot: std({ map: wc, color: HOT, roughness: .5 }), cut: std({ color: '#3a4040', roughness: 1, envMapIntensity: .3 }), slab: std({ map: wc, normalMap: wn, color: '#8f9490', roughness: .95 }),
        ceil: std({ map: wc, normalMap: wn, color: '#8e9390', roughness: 1 }), pipe: std({ color: '#a9afae', roughness: .38, metalness: .85 }), red: std({ color: '#8b9192', roughness: .5 }), tube: new T.MeshBasicMaterial({ color: new T.Color(3.2, 3.3, 3.3) }), rubber: std({ color: '#1a1c1c', roughness: .9 }), yellow: std({ map: canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#e0a818'; g.fillRect(0, 0, w, h); g.fillStyle = '#15181a'; for (let y = -64; y < h + 64; y += 64) { g.beginPath(); g.moveTo(0, y + 64); g.lineTo(w, y); g.lineTo(w, y + 32); g.lineTo(0, y + 96); g.fill(); } }), roughness: .6 }),
        paint: phy({ metalness: .45, roughness: .36, clearcoat: 1, clearcoatRoughness: .04 }), trim: std({ color: '#0e1011', roughness: .42, metalness: .3 }), glass: phy({ color: '#090c0e', roughness: .03, clearcoat: 1, clearcoatRoughness: 0 }), dark: std({ color: '#0c0d0e', roughness: .8 }), chrome: std({ color: '#c6cbcc', roughness: .18, metalness: 1 }), tyre: std({ color: '#131414', roughness: .88 }), rim: std({ color: '#aeb4b6', roughness: .26, metalness: .95 }), rimdark: std({ color: '#17191a', roughness: .5, metalness: .5 }), brake: std({ color: '#a51a0c', roughness: .4 }), plate: std({ color: '#e8e8e2', roughness: .6 }),
        head: std({ color: '#dfe6ea', roughness: .1, metalness: .4, emissive: '#fff', emissiveIntensity: .1 }), tail: std({ color: '#5d0a05', roughness: .2, emissive: '#ff1505', emissiveIntensity: .15 }), signal: std({ color: '#6b3a08', roughness: .3 }), cover: std({ map: cc, normalMap: cn, roughness: .95 }),
        person: std({ color: '#26323d', roughness: .85 }), egoPaint: phy({ color: '#f4f4f0', metalness: .15, roughness: .28, clearcoat: 1, clearcoatRoughness: .02 }), egoGlass: phy({ color: '#0d1417', roughness: 0, transparent: true, opacity: .42, clearcoat: 1, clearcoatRoughness: 0, side: T.DoubleSide, depthWrite: false }), cabin: std({ color: '#1c1f20', roughness: .7 }), seat: std({ color: '#5b615f', roughness: .75 }), dash: std({ color: '#0a0c0d', emissive: '#4fa3d8', emissiveIntensity: .5 }),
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
      for (const m of [this.m.floor, this.m.bay, this.m.line]) m.onBeforeCompile = s => {
        Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mRefl; varying vec4 vRefl;').replace('#include <project_vertex>', '#include <project_vertex>\nvRefl = mRefl * modelMatrix * vec4(transformed, 1.);');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tRefl; uniform float kRefl; varying vec4 vRefl;').replace('#include <opaque_fragment>', `
          if (kRefl > 0.) { vec3 V = normalize(vViewPosition); float f = pow(1. - clamp(dot(normal, V), 0., 1.), 3.); vec2 q = vRefl.xy / vRefl.w + (normal.xy - normalize(vNormal).xy) * .05;
            float r = roughnessFactor; vec3 c = textureLod(tRefl, q, 1. + r * 4.).rgb * .6 + textureLod(tRefl, q, 3. + r * 4.).rgb * .4; outgoingLight = mix(outgoingLight, c, clamp((.10 + .62 * f) * kRefl * (1.15 - r * .7), 0., .8)); }
          #include <opaque_fragment>`);
      };
    }
    renderMirror(p) {
      const M = this.mirror, c = p.cam, v = M.cam, on = !this.small && p.low; M.rt.viewport.set(0, 0, M.rt.width, M.rt.height); M.u.kRefl.value = on ? 1 : 0; if (!on) return;
      v.position.set(c.position.x, -c.position.y, c.position.z); v.up.set(0, -1, 0); const l = p.look; v.lookAt(l.x, -l.y, l.z); v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert(); v.projectionMatrix.copy(c.projectionMatrix); v.projectionMatrixInverse.copy(c.projectionMatrixInverse);
      M.u.mRefl.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
      const hide = [this.under, this.fx, this.marks].map(o => [o, o.visible]); for (const [o] of hide) o.visible = false;
      this.r.setRenderTarget(M.rt); this.r.clear(); this.r.render(this.s, v); this.r.setRenderTarget(null); for (const [o, w] of hide) o.visible = w;
    }
    theme() {
      const c = LOOK, m = this.m; m.floor.color.set(c.floor); m.bay.color.set(c.bay); this.hemi.intensity = c.hemi; this.sun.intensity = c.sun;
      for (const k in m) if (m[k].isMeshStandardMaterial) m[k].envMapIntensity = c.env * ({ paint: 1.7, egoPaint: 1.7, glass: .9, egoGlass: 1.2, floor: .8, bay: .8, cut: .8, wall: 3.6, dado: 2.4, column: 3, ceil: 1.7, yellow: 2.4, slab: 1.4, cover: 1.6, person: 2 }[k] || 1);
      m.floor.lightMapIntensity = m.bay.lightMapIntensity = c.pool; this.lamp.intensity = c.lamp;
    }
    mesh(g, m, cast = true, p = this.site) { const o = new T.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; p.add(o); return o; }
    clear(g) { g.traverse(o => { if (o === g || !o.geometry) return; o.geometry.dispose(); if (o.userData.own) { o.material.map && o.material.map.dispose(); o.material.dispose(); } }); g.clear(); }
    text(text, x, y, z, h, { color = '#f2f3ef', rot = 0, weight = 600, op = 1, lit = false, p = this.under } = {}) {
      const f = `${weight} 96px "Pretendard Variable","Noto Sans KR",sans-serif`, q = document.createElement('canvas').getContext('2d'); q.font = f; const w = Math.ceil(q.measureText(text).width) + 16;
      const t = canvasTex(w, 128, g => { g.font = f; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 8, 66); });
      const M = lit ? new T.MeshStandardMaterial({ map: t, transparent: true, opacity: op, roughness: .6, depthWrite: false, envMapIntensity: LOOK.env }) : new T.MeshBasicMaterial({ map: t, transparent: true, opacity: op, depthWrite: false, toneMapped: false });
      const o = new T.Mesh(planeXZ(h * w / 128, h, 0, 0, 0), M); o.userData.own = true; o.receiveShadow = lit; o.position.set(x, y, z); o.rotation.y = rot; o.renderOrder = 2; p.add(o); return o;
    }
    setLayout(L) {
      this.L = L; for (const g of [this.site, this.under, this.lid, this.marks]) this.clear(g); this.vacKey = null; this.fleetKey = null; const m = this.m, W = L.W, H = L.H, U = this.under;
      const site1 = g => { const p = g.attributes.position, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { u[i * 2] = p.getX(i) / W; u[i * 2 + 1] = p.getZ(i) / (H + 9); } g.setAttribute('uv1', new T.BufferAttribute(u, 2)); return g; };
      // 천장 등이 바닥에 만드는 밝은 자리
      const lights = []; for (const y of L.aisles) for (let x = 4; x < W - 2; x += 5.5) lights.push([x, y]); for (const x of [L.lane / 2, W - L.lane / 2]) for (let y = 3; y < H; y += 7) lights.push([x, y]);
      if (this.lm) this.lm.dispose(); const k = 256 / W, lm = this.lm = canvasTex(256, Math.max(64, Math.round((H + 9) * k)), (g, w, h) => { g.fillStyle = '#1c1c1b'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'lighter'; for (const [x, y] of lights) { const q = g.createRadialGradient(x * k, y * k, 0, x * k, y * k, 5.2 * k); q.addColorStop(0, 'rgba(255,250,238,.55)'); q.addColorStop(.45, 'rgba(255,250,238,.2)'); q.addColorStop(1, 'rgba(255,250,238,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); } });
      lm.flipY = false; lm.channel = 1; m.floor.lightMap = m.bay.lightMap = lm; m.floor.needsUpdate = m.bay.needsUpdate = true;
      // 바닥과 도색
      const F = [planeXZ(W, H, W / 2, 0, H / 2), planeXZ(L.lane, 9, L.lane / 2, 0, H + 4.5), planeXZ(L.lane, 9, W - L.lane / 2, 0, H + 4.5)]; this.mesh(site1(worldUV(merge(F), .22)), m.floor, false, U);
      if (L.n) this.mesh(site1(worldUV(merge(L.rows.map(r => planeXZ(L.n * L.stallW, 5, W / 2, .006, r.y + 2.5))), .22)), m.bay, false, U);
      const S = [], line = (a, b, c, d, w = .1) => S.push(new T.PlaneGeometry(Math.hypot(c - a, d - b), w).rotateX(-Math.PI / 2).rotateY(-Math.atan2(d - b, c - a)).translate((a + c) / 2, .012, (b + d) / 2)), stop = [];
      for (const s of L.stalls) { const o = s.y + 2.5 * s.side, b = s.y - 2.5 * s.side; line(s.x - s.w / 2, b, s.x - s.w / 2, o); if (s.col === L.n - 1) line(s.x + s.w / 2, b, s.x + s.w / 2, o); for (const e of [-.5, .5]) stop.push(boxG(.5, .1, .14, s.x + e, .05, b + .52 * s.side)); }
      for (const r of L.rows) if (L.n) { const a = L.stalls[0].x - L.stallW / 2, b = L.stalls[L.n - 1].x + L.stallW / 2, z = r.side > 0 ? r.y : r.y + 5; if (z > 0 && z < H) line(a, z, b, z); }
      const sh = new T.Shape(); [[1.3, 0], [.35, .4], [.35, .09], [-1.3, .09], [-1.3, -.09], [.35, -.09], [.35, -.4]].forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y)); const arrow = (x, z, a) => S.push(new T.ShapeGeometry(sh).rotateX(-Math.PI / 2).rotateY(-a).translate(x, .012, z));
      for (const y of L.aisles) for (let x = L.lane + 9; x < W - L.lane; x += 12) arrow(x, y, 0); arrow(L.lane / 2, H - .5, -Math.PI / 2); arrow(W - L.lane / 2, H - .5, Math.PI / 2);
      for (const y of L.aisles) for (let x = L.lane + 1.5; x < W - L.lane - 2; x += 4) line(x, y - .62, x + 1.6, y - .62, .08); // 중앙 점선
      if (L.n) { // 칸 번호를 한 장의 텍스처에 모아 바닥에 칠한다
        const N = L.stalls.length, cols = 10, rows = Math.ceil(N / cols), at = canvasTex(cols * 100, rows * 50, g => { g.fillStyle = '#f2f3ef'; g.font = '600 38px "Pretendard Variable","Noto Sans KR",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; L.stalls.forEach((s, i) => g.fillText(String.fromCharCode(65 + s.row) + (s.col + 1), (i % cols + .5) * 100, (Math.floor(i / cols) + .5) * 50 + 2)); });
        const q = L.stalls.map((s, i) => { const g = planeXZ(1.5, .75, 0, 0, 0), u = g.attributes.uv; for (let j = 0; j < 4; j++) u.setXY(j, (i % cols + u.getX(j)) / cols, 1 - (Math.floor(i / cols) + 1 - u.getY(j)) / rows); if (s.side < 0) g.rotateY(Math.PI); return g.translate(s.x, .02, s.y + s.side * 2.95); });
        const o = new T.Mesh(merge(q), new T.MeshStandardMaterial({ map: at, transparent: true, opacity: .85, roughness: .6, depthWrite: false, envMapIntensity: LOOK.env })); o.userData.own = true; o.receiveShadow = true; o.renderOrder = 2; U.add(o);
      }
      this.mesh(worldUV(merge(S), .4), m.line, false, U); if (stop.length) this.mesh(merge(stop), m.rubber);
      this.text('입구', L.lane / 2, .02, H + 6.6, 1.5, { lit: true }); this.text('출구', W - L.lane / 2, .02, H + 6.6, 1.5, { lit: true });
      // 벽: 안쪽 면만 그려 바깥에서는 속이 보이는 단면 모형이 된다
      const wall = (w, y0, y1, x, z, ry) => new T.PlaneGeometry(w, y1 - y0).rotateY(ry).translate(x, (y0 + y1) / 2, z), run = (y0, y1, e = 0) => merge([wall(W, y0, y1, W / 2, e, 0), wall(H, y0, y1, e, H / 2, Math.PI / 2), wall(H, y0, y1, W - e, H / 2, -Math.PI / 2), wall(W - 2 * L.lane, y0, y1, W / 2, H - e, Math.PI)]);
      this.mesh(worldUV(run(0, WALL), .3), m.wall, false); this.mesh(worldUV(run(0, 1.15, .01), .3), m.dado, false);
      const curb = .28, caps = [boxG(W + 2 * curb, .05, curb, W / 2, WALL, -curb / 2), boxG(curb, .05, H, -curb / 2, WALL, H / 2), boxG(curb, .05, H, W + curb / 2, WALL, H / 2)]; this.mesh(merge(caps), m.cut, false);
      this.mesh(merge([boxG(W - 2 * L.lane, .16, .25, W / 2, .08, H + .125)]), m.cut, false);
      this.mesh(worldUV(merge([boxG(W + .56, .7, H + .28, W / 2, -.36, H / 2 - .14), boxG(L.lane + .28, .7, 9, L.lane / 2 - .14, -.36, H + 4.5), boxG(L.lane + .28, .7, 9, W - L.lane / 2 + .14, -.36, H + 4.5)]), .3), m.slab, false, U);
      const gl = []; for (let i = -60; i <= 110; i += 3) gl.push(i, -.75, -60, i, -.75, 110, -60, -.75, i, 110, -.75, i); const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(gl, 3)); const grid = new T.LineSegments(gg, new T.LineBasicMaterial({ color: '#1a2529' })); grid.userData.own = true; grid.layers.set(OVER); U.add(grid);
      // 기둥
      const col = [], foot = [], guard = []; for (const p of L.pillars) { const w = p.hl * 2, d = p.hw * 2; col.push(boxG(w, WALL, d, p.x, WALL / 2, p.y)); foot.push(boxG(w + .012, 1.0, d + .012, p.x, .5, p.y)); for (const a of [-1, 1]) for (const b of [-1, 1]) guard.push(boxG(.09, .95, .09, p.x + a * (p.hl - .035), .56, p.y + b * (p.hw - .035))); }
      if (col.length) { this.mesh(worldUV(merge(col), .5), m.column); this.mesh(worldUV(merge(foot), .5), m.dado, false); this.mesh(merge(guard), m.yellow, false); }
      L.rows.forEach((r, i) => { const t = String.fromCharCode(65 + i); this.text(t, L.lane - 1.1, .02, r.y + 2.5, 1.2, { lit: true }); for (const [x, s] of [[L.lane + .014, -1], [W - L.lane - .014, 1]]) { const o = this.text(t, 0, 0, 0, .5, { p: this.site, color: '#23292c' }); o.geometry.rotateX(Math.PI / 2); o.rotation.y = s * Math.PI / 2; o.position.set(x, 1.85, r.y + 2.5); } });
      // 천장: 차량 시점에서만 보인다
      const D = this.lid, tube = [], tray = [], pipe = [], red = [], beam = []; this.mesh(worldUV(new T.PlaneGeometry(W, H).rotateX(Math.PI / 2).translate(W / 2, WALL, H / 2), .25), m.ceil, false, D);
      for (const [x, y] of lights) { tube.push(boxG(1.3, .035, .05, x, WALL - .31, y - .07), boxG(1.3, .035, .05, x, WALL - .31, y + .07)); tray.push(boxG(1.4, .05, .3, x, WALL - .27, y), boxG(.02, .25, .02, x - .5, WALL - .13, y), boxG(.02, .25, .02, x + .5, WALL - .13, y)); }
      for (const y of L.aisles) { const q = (r, z, h) => new T.CylinderGeometry(r, r, W, 12).rotateZ(Math.PI / 2).translate(W / 2, h, z); pipe.push(q(.09, y - L.aisle / 2 + .3, WALL - .2), q(.05, y - L.aisle / 2 + .55, WALL - .16)); red.push(q(.045, y + L.aisle / 2 - .3, WALL - .16)); }
      for (let x = L.lane; x <= W - L.lane + .1; x += (W - 2 * L.lane) / 5) beam.push(boxG(.35, .16, H, x, WALL - .08, H / 2)); this.mesh(merge(tube), m.tube, false, D); this.mesh(merge(tray), m.pipe, false, D); this.mesh(merge(pipe), m.pipe, false, D); this.mesh(merge(red), m.red, false, D); this.mesh(worldUV(merge(beam), .3), m.ceil, false, D);
      // 통로 양 끝을 따라 흐르는 유도 입자
      const fp = [], ft = [], fc = [], ca = new T.Color('#ff9a5a'), cb = new T.Color(BACK); let sd = 1; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647, spray = (x, z, t, c, w) => { fp.push(x + (rnd() - .5) * w, .05, z + (rnd() - .5) * w); ft.push(t); fc.push(c.r, c.g, c.b); };
      for (const y of L.aisles) for (const [x0, sx, c] of [[L.lane / 2, 1, ca], [W - L.lane / 2, -1, cb]]) for (let i = 0; i < 420; i++) { const t = i / 420, l = t * 15, w = .06 + (i % 5 === 0 ? .9 : 0) * rnd(); let x, z; if (l < 5) { x = x0; z = y + 9.5 - l; } else if (l < 12) { const a = (l - 5) / 7 * Math.PI / 2; x = x0 + sx * 4.5 * (1 - Math.cos(a)); z = y + 4.5 * (1 - Math.sin(a)); } else { x = x0 + sx * (4.5 + l - 12); z = y; } if (z < H + 6) spray(x, z, sx > 0 ? t : 1 - t, c, w); }
      const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute(fp, 3)); fg.setAttribute('t', new T.Float32BufferAttribute(ft, 1)); fg.setAttribute('color', new T.Float32BufferAttribute(fc, 3));
      const flow = new T.Points(fg, this.flowM); flow.frustumCulled = false; flow.layers.set(OVER); flow.renderOrder = 3; this.marks.add(flow);
      const s = this.sun, R = Math.max(W, H) * .66 + 5; s.position.set(W / 2 - 17, 46, H / 2 - 13); s.target.position.set(W / 2, 0, H / 2); Object.assign(s.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 5, far: 100 }); s.shadow.camera.updateProjectionMatrix();
    }
    // 같은 칸은 늘 같은 차종으로 보이도록 칸 번호에서 정한다
    kind(id, c) { if (c.hue === 6) return 'x5'; const k = (id * 7919 + c.hue * 131) % 20; return k < 6 ? 'x5' : k < 10 ? 'sedan' : k < 13 ? 'hatch' : k < 15 ? 'compact' : k < 17 ? 'van' : k < 19 ? 'suv' : 'covered'; }
    syncFleet(sim) {
      let key = ''; for (const [k, c] of sim.cars) key += k + ':' + c.hue + ','; if (key === this.fleetKey) return; this.fleetKey = key; for (const o of this.fleet.children) o.dispose(); this.fleet.clear();
      const G = { x5: [], sedan: [], hatch: [], compact: [], van: [], suv: [], covered: [] }, o = new T.Object3D(), col = new T.Color(); for (const [k, c] of sim.cars) G[this.kind(k, c)].push(c);
      const put = (g, m, list, cast, paint, y = 0) => { const im = new T.InstancedMesh(g, m, list.length); im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false; list.forEach((c, i) => { o.position.set(c.pose.x, y, c.pose.y); o.rotation.y = -c.pose.th; o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (paint) im.setColorAt(i, col.set(PAINT[c.hue])); }); this.fleet.add(im); return im; };
      for (const k in G) if (G[k].length) for (const p in this.parts[k]) put(this.parts[k][p], this.m[k + '.' + p] || this.m[p], G[k], /paint|trim|glass|tyre|cover|body|wheel/.test(p), p === 'paint' || p === 'body');
      if (sim.cars.size) put(this.blobG, this.blobM, [...sim.cars.values()], false, false, .016).renderOrder = 1;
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
      const G = new T.GLTFLoader(); this.carts = new T.Group(); this.s.add(this.carts); this.ped = new T.Group(); this.ped.visible = false; this.s.add(this.ped);
      G.parse(bytes(ASSETS.person).buffer, '', d => { const o = d.scene; o.traverse(x => { if (x.isMesh) { x.castShadow = true; x.frustumCulled = false; x.material = this.m.person; } }); o.updateMatrixWorld(true); const b = new T.Box3().setFromObject(o, true); o.scale.multiplyScalar(1.72 / (b.max.y - b.min.y)); o.rotation.y = 0; this.ped.add(o); this.walk = new T.AnimationMixer(o); this.walkClip = d.animations[0]; if (this.walkClip) this.walk.clipAction(this.walkClip).play(); }, e => console.warn(e));
      G.parse(bytes(ASSETS.box).buffer, '', d => { const o = d.scene; o.traverse(x => { if (x.isMesh) x.castShadow = x.receiveShadow = true; }); const b = new T.Box3().setFromObject(o), s = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3()); const w = new T.Group(), i = new T.Group(); i.add(o); o.position.set(-c.x, -b.min.y, -c.z); const turn = s.z > s.x; i.rotation.y = turn ? Math.PI / 2 : 0; w.add(i); const X = turn ? s.z : s.x, Z = turn ? s.x : s.z; w.scale.set(1 / X, .62 / s.y, .64 / Z); this.boxModel = w; }, e => console.warn(e));
    }
    setPath(P) {
      const n = P.length, pos = new Float32Array(n * 6), col = new Float32Array(n * 6), ix = [], a = new T.Color('#ff9a55'), b = new T.Color('#4fc4f0'), uv = new Float32Array(n * 4);
      P.forEach((q, i) => { const s = Math.sin(q.th) * .42, c = Math.cos(q.th) * .42, k = q.dir > 0 ? a : b; pos.set([q.x - s, .03, q.y + c, q.x + s, .03, q.y - c], i * 6); col.set([k.r, k.g, k.b, k.r, k.g, k.b], i * 6); uv.set([0, 0, 0, 1], i * 4); const j = i * 2; if (i < n - 1) P[i + 1].dir === q.dir ? ix.push(j, j + 1, j + 2, j + 2, j + 1, j + 3) : ix.push(j, j, j, j, j, j); });
      this.path.geometry.dispose(); const h = new T.BufferGeometry(); h.setAttribute('position', new T.BufferAttribute(pos, 3)); h.setAttribute('color', new T.BufferAttribute(col, 3)); h.setAttribute('uv', new T.BufferAttribute(uv, 2)); h.setIndex(ix); this.path.geometry = h; this.pathOf = P;
    }
    fill(o, list) { const a = o.geometry.attributes.position, n = Math.min(list.length, a.count); for (let i = 0; i < n; i++) a.setXYZ(i, ...list[i]); a.needsUpdate = true; o.geometry.setDrawRange(0, n); o.visible = n > 0; }
    onStall(o, s) { o.visible = !!s; if (s) { o.position.set(s.x, .022, s.y); o.scale.set(s.w - .1, 1, 4.95); } }
    setTarget(s) {
      this.target.visible = !!s; if (!s || this.tgt === s) return; this.tgt = s; const w = s.w - .12, d = 4.9, x = w / 2, z = d / 2; this.target.position.set(s.x, .026, s.y); this.floorGlow.scale.set(w, 1, d);
      [[0, -z, w, 0], [0, z, w, 0], [-x, 0, d, 1], [x, 0, d, 1]].forEach(([a, b, l, t], i) => { for (const o of [this.edges[i], this.curtain[i]]) { o.position.set(a, .01, b); o.rotation.y = t ? Math.PI / 2 : 0; o.scale.x = l; } }); [[-x, -z], [x, -z], [-x, z], [x, z]].forEach(([a, b], i) => this.posts[i].position.set(a, 0, b));
    }
    // 빈칸은 초록, 막힌 칸은 빨강으로 (위에서 보는 화면)
    setVacant(sim) {
      const L = sim.L; let key = ''; const free = [], bad = []; for (const s of L.stalls) if (!sim.cars.has(s.id)) { const c = sim.carts.get(s.id); (c && c.seen ? bad : free).push(s); key += s.id + (c && c.seen ? 'x' : ','); } if (key === this.vacKey) return; this.vacKey = key;
      for (const k of ['vac', 'bad']) { if (this[k]) { this[k].geometry.dispose(); this[k].material.dispose(); this.marks.remove(this[k]); this[k] = null; } } const mk = (l, c, o) => { if (!l.length) return null; const m = new T.Mesh(merge(l.map(s => planeXZ(s.w - .16, 4.84, s.x, .016, s.y))), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, toneMapped: false })); m.layers.set(OVER); m.renderOrder = 1; this.marks.add(m); return m; };
      this.vac = mk(free, '#2f9a62', .34); this.bad = mk(bad, '#e0452a', .55);
    }
    update(sim) {
      const e = sim.ego, L = sim.L, dt = Math.max(0, sim.t - (this.pt || sim.t)); this.pt = sim.t; if (L !== this.L) this.setLayout(L); this.syncFleet(sim); this.setVacant(sim); this.ego.visible = this.path.visible = this.radar.visible = this.halo.visible = !!e; const now = performance.now() / 1000; this.clock.value = this.still ? 1 : now % 1000;
      this.setTarget(e && e.mode === 'in' ? e.stall : null); this.onStall(this.want, sim.want != null ? L.stalls[sim.want] : null);
      const sen = this.sensor && !!e; for (const o of [this.fan, this.pts, this.odd, this.rays, this.nodes, this.est]) o.visible = sen;
      if (e) {
        this.ego.position.set(e.x, 0, e.y); this.ego.rotation.y = -e.th; this.spin = (this.spin || 0) - e.v * dt / this.parts.r; for (const [a, b, f] of this.wheels) { if (f) a.rotation.y = -e.steer; b.rotation.z = this.spin; } this.lidar.rotation.y = -sim.t * 9;
        this.m.egoTail.emissiveIntensity = (e.brake || Math.abs(e.v) < .1 ? 6 : 1) * .22; if (this.pathOf !== e.plan.path) this.setPath(e.plan.path); this.path.geometry.setDrawRange(e.i * 6, Infinity);
        const P = e.plan.path, bk = e.dir < 0; this.halo.position.set(e.x, .02, e.y); this.halo.rotation.y = -e.th; this.radar.rotation.y = -e.th + (bk ? Math.PI : 0); { const o = bk ? .1 : 2.6; this.radar.position.set(e.x + Math.cos(e.th) * o, .045, e.y + Math.sin(e.th) * o); } this.radar.visible = sen && e.stage !== 'done';
        this.chevs.forEach((o, i) => { const k = e.i + 38 + Math.round((i * 22 + (this.still ? 0 : now * 14 % 22))), q = P[k]; o.visible = !!q; if (q) { o.position.set(q.x, .05, q.y); o.rotation.y = -q.th + (q.dir < 0 ? Math.PI : 0); o.material.opacity = (1 - i / 5) * .8; } });
        this.tag.visible = e.mode === 'in' && e.stage !== 'done'; if (this.tag.visible) { const s = e.stall, t = `${String.fromCharCode(65 + s.row)}${s.col + 1}  |  ${((P.length - e.i) * .1).toFixed(1)}m`; this.tag.position.set(s.x, 1.05, s.y + s.side * 2.2); if (t !== this.tagS && now - (this.tagAt || 0) > .15) { this.tagS = t; this.tagAt = now; const g = this.tagC.getContext('2d'); g.clearRect(0, 0, 512, 112); g.font = '600 58px "Pretendard Variable","Noto Sans KR",sans-serif'; const w = g.measureText(t).width + 48; g.fillStyle = 'rgba(38,20,14,.78)'; g.beginPath(); g.roundRect((512 - w) / 2, 8, w, 96, 14); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 256, 58); this.tagT.needsUpdate = true; } }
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
      const p = sim.ped; this.ped.visible = !!p; if (p) { const was = this.pedAt; this.ped.position.set(p.x, 0, p.y); this.ped.rotation.y = Math.atan2(p.nx, p.ny); if (this.walk && was && (was[0] !== p.x || was[1] !== p.y)) this.walk.update(dt * 1.2); this.pedAt = [p.x, p.y]; }
      this.adapt(); this.r.shadowMap.needsUpdate = true;
      const list = this.panes.filter(p => p.w > 0), n = list.length <= 1 ? 1 : Math.max(1, (this.small ? 2 : 4) - (this.tier || 0)); // 느리면 화면을 번갈아 그린다
      for (const p of list) this.camera(p, e); for (let i = 0; i < Math.min(n, list.length); i++) this.draw(list[(this.turn = ((this.turn || 0) + 1)) % list.length]);
    }
    // 느린 기기에서는 해상도 → 반사 → 그림자 순으로 품질을 낮춘다
    adapt() {
      const n = performance.now(), d = n - (this.last || n); this.last = n; if (d > 400 || d <= 0) return; this.avg = (this.avg || d) * .96 + d * .04; this.cnt = (this.cnt || 0) + 1;
      if (this.cnt > 60 && this.avg > 40 && (this.tier || 0) < 3) { this.tier = (this.tier || 0) + 1; this.cnt = 0; if (this.tier === 1) this.resize(); else this.small = true; }
    }
    draw(p) {
      const r = this.r, H = this.host.clientHeight; this.lid.visible = p.low; r.toneMappingExposure = p.low ? 1.6 : 1.25; this.flowM.uniforms.px.value = r.getPixelRatio(); this.site.visible = true; const k = Math.min(1, p.cam.position.distanceTo(this.tag.position) * .062); this.tag.scale.set(2.5 * k, .547 * k, 1); this.renderMirror(p);
      r.setViewport(p.x, H - p.y - p.h, p.w, p.h); r.setScissor(p.x, H - p.y - p.h, p.w, p.h); r.render(this.s, p.cam);
    }
    camera(p, e) {
      const L = this.L, o = p.orbit, W = L.W, H = L.H, cx = W / 2 + o.tx, cz = H / 2 + 1 + o.tz, asp = p.w / p.h, half = Math.tan(16 * Math.PI / 180); let eye, look, k = .06, fov = 32;
      const ex = e ? e.x : L.lane / 2, ez = e ? e.y : H + 1, th = e ? e.th : -Math.PI / 2, clampX = x => Math.max(.7, Math.min(W - .7, x));
      if (p.id === 'top') { const d = Math.max((H + 11) / 2 / half, (W + 8) / 2 / half / asp) * o.d; eye = [cx, d, cz + .01]; look = [cx, 0, cz]; }
      else if (p.id === 'iso') { const d = Math.max((H * .66 + W * .24) / 2 / half * 1.12, (W * .8 + H * .45) / 2 / half / asp) * 1.06 * o.d, c = Math.cos(o.el) * d; eye = [cx + Math.sin(o.az) * c, Math.sin(o.el) * d, cz + Math.cos(o.az) * c]; look = [cx, 0, cz]; }
      else {
        // 통로 안에서는 차 대신 통로 방향을 기준으로 잡아, 후진할 때도 화면이 휘둘리지 않는다
        const s = e && e.stall, ay = s ? L.aisles[s.aisle] : 0, inA = s && Math.abs(ez - ay) < L.aisle / 2 + 3 && ex > L.lane * .9 && ex < W - L.lane * .7, h = inA ? 0 : th, dx = Math.cos(h), dz = Math.sin(h); fov = 50;
        if (p.id === 'drive') { const b = 5.9 * o.d + .4; fov = 46; eye = [clampX(ex - dx * b), 2.05, inA ? ay - s.side * 1.5 : ez - dz * b]; look = [ex + dx * 3.4, .72, inA ? ay + s.side * .5 : ez + dz * 4]; }
        else { const b = 9 * o.d, tx = inA && e.mode === 'in' ? (ex + s.x) / 2 : ex + dx; eye = [clampX((inA ? Math.max(ex, e.mode === 'in' ? s.x : ex) : ex) + dx * b + (inA ? 0 : 0)), 2.55, inA ? ay + s.side * (L.aisle / 2 - .25) : ez + dz * b]; look = [tx, .5, inA ? ay - s.side * 1.4 : ez]; }
        if (inA && s) { const jump = p.lane !== s.aisle; p.lane = s.aisle; if (jump) p.eye = null; } else if (!inA) p.lane = -1;
      }
      const c = p.cam; if (!p.eye || this.still || p.eye.distanceTo(new T.Vector3(...eye)) > 26 && p.low) { p.eye = new T.Vector3(...eye); p.look.set(...look); } else { const f = this.drag === p ? .5 : k; p.eye.lerp(new T.Vector3(...eye), f); p.look.lerp(new T.Vector3(...look), f); }
      c.fov = fov; c.aspect = asp; c.near = p.low ? .15 : 1; c.position.copy(p.eye); c.lookAt(p.look); c.updateProjectionMatrix(); c.updateMatrixWorld();
    }
    resize() {
      const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; const d = Math.min(this.tier ? 1 : this.small ? 1.5 : 2, devicePixelRatio || 1); this.r.setPixelRatio(d); this.r.setSize(w, h); this.r.setScissor(0, 0, w, h); this.r.setClearColor('#101213', 1); this.r.clear();
      const b = this.host.getBoundingClientRect(); let m = 1, n = 1; for (const p of this.panes) { const q = p.el.getBoundingClientRect(); Object.assign(p, { x: Math.ceil(q.left - b.left), y: Math.ceil(q.top - b.top), w: Math.max(0, Math.floor(q.width) - 1), h: Math.max(0, Math.floor(q.height) - 1) }); m = Math.max(m, q.width); n = Math.max(n, q.height); } this.mirror.rt.setSize(Math.round(m * d * .5), Math.round(n * d * .5));
    }
    paneAt(ev) { const b = this.host.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top; return this.panes.find(p => p.w > 0 && x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h); }
    pick(ev) {
      const p = this.paneAt(ev); if (!p || !this.L) return; const b = this.host.getBoundingClientRect(), v = new T.Vector2((ev.clientX - b.left - p.x) / p.w * 2 - 1, 1 - (ev.clientY - b.top - p.y) / p.h * 2), rc = new T.Raycaster(); rc.setFromCamera(v, p.cam);
      const q = rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3()); return q && this.L.stalls.find(s => Math.abs(s.x - q.x) < s.w / 2 && Math.abs(s.y - q.z) < 2.5);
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
