/* 3D 장면: 엔진(core.js)의 상태를 실사 재질의 지하주차장 단면으로 그린다.
   엔진 좌표 (x, y, th) → three.js 좌표 (x, 높이, y), 회전 -th. 차량·재질 출처는 assets/CREDITS.md */
(function (root) {
  'use strict';
  const T = THREE, C = Core, WALL = 3;
  const DAY = { bg: '#cfd2ce', ink: '#171b1b', floor: '#7b817f', bay: '#525b5a', sun: 2.2, hemi: .5, env: .62, pool: .45, lamp: 0, shade: .3, expo: 1.0 };
  const NIGHT = { bg: '#101313', ink: '#eef1ef', floor: '#6d7371', bay: '#4a5251', sun: .55, hemi: .08, env: .3, pool: 1.5, lamp: 55, shade: .5, expo: 1.05 };
  const HOT = '#d63412', BACK = '#2a78d6', PAINT = ['#e6e8e6', '#a3a9aa', '#4b5154', '#e0dfd8', '#77746c', '#1f3d63', '#d8300d'];

  const bytes = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  const boxG = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);
  const planeXZ = (w, d, x, y, z) => new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z);
  const merge = l => T.mergeGeometries(l.map(g => g.index ? g.toNonIndexed() : g));
  // 월드 좌표를 그대로 텍스처 좌표로 써서 콘크리트 결이 끊기지 않게 한다
  function worldUV(g, k) { const p = g.attributes.position, n = g.attributes.normal, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ny = Math.abs(n.getY(i)), nx = Math.abs(n.getX(i)); u[i * 2] = (ny > .5 ? x : nx > .5 ? z : x) * k; u[i * 2 + 1] = (ny > .5 ? z : y) * k; } g.setAttribute('uv', new T.BufferAttribute(u, 2)); return g; }
  function carGeometry() {
    const { meta, data } = ASSETS.cars, buf = bytes(data).buffer, out = {};
    const geo = q => { const g = new T.BufferGeometry(), a = new Int16Array(buf, q.p, q.v * 3), b = new Int8Array(buf, q.n, q.v * 3), k = q.s / 32767; g.setAttribute('position', new T.BufferAttribute(Float32Array.from(a, x => x * k), 3)); g.setAttribute('normal', new T.BufferAttribute(Float32Array.from(b, x => x / 127), 3)); if (q.uv != null) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(buf, q.uv, q.v * 2), 2)); g.setIndex(new T.BufferAttribute(q.w === 2 ? new Uint16Array(buf, q.i, q.c) : new Uint32Array(buf, q.i, q.c), 1)); return g; };
    for (const n in meta) if (meta[n] && typeof meta[n] === 'object' && !Array.isArray(meta[n])) { out[n] = {}; for (const k in meta[n]) out[n][k] = geo(meta[n][k]); }
    out.r = meta.WheelRearL_r; return out;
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
      this.host = host; const r = this.r = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); this.small = host.clientWidth < 700 || matchMedia('(pointer:coarse)').matches;
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; host.prepend(r.domElement);
      this.s = new T.Scene(); this.cam = new T.PerspectiveCamera(32, 1, .08, 400); this.orbit = { az: .62, el: .7, d: 1, tx: 0, tz: 0 }; this.mode = 'orbit'; this.eye = null; this.sensor = true; this.look = new T.Vector3();
      this.hemi = new T.HemisphereLight('#ffffff', '#6d7270', 1); const s = this.sun = new T.DirectionalLight('#fff4e4', 2); s.castShadow = true; s.shadow.mapSize.setScalar(this.small ? 2048 : 4096); s.shadow.bias = -.0003; s.shadow.normalBias = .025; s.shadow.radius = 6; this.s.add(this.hemi, s, s.target);
      this.s.environment = envMap(r); this.buildMaterials(); this.parts = carGeometry();
      this.site = new T.Group(); this.under = new T.Group(); this.lid = new T.Group(); this.fleet = new T.Group(); this.fx = new T.Group(); this.s.add(this.site, this.under, this.lid, this.fleet, this.fx);
      this.buildEgo(); this.buildFx(); this.buildMirror(); this.bind(); this.theme(false);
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
        wall: std({ map: wc, normalMap: wn, normalScale: n2(.8), color: '#eceeea', roughness: .92 }), dado: std({ map: wc, normalMap: wn, color: '#7c8684', roughness: .6 }), column: std({ map: wc, normalMap: wn, color: '#dcded9', roughness: .85 }), hot: std({ map: wc, color: HOT, roughness: .5 }), cut: std({ color: '#3a4040', roughness: 1, envMapIntensity: .3 }), slab: std({ map: wc, normalMap: wn, color: '#8f9490', roughness: .95 }),
        ceil: std({ map: wc, normalMap: wn, color: '#8e9390', roughness: 1 }), pipe: std({ color: '#a9afae', roughness: .38, metalness: .85 }), red: std({ color: '#8e1c10', roughness: .45 }), tube: new T.MeshBasicMaterial({ color: new T.Color(3.2, 3.3, 3.3) }), rubber: std({ color: '#1a1c1c', roughness: .9 }), yellow: std({ color: '#d9a514', roughness: .6 }),
        paint: phy({ metalness: .45, roughness: .36, clearcoat: 1, clearcoatRoughness: .04 }), trim: std({ color: '#0e1011', roughness: .42, metalness: .3 }), glass: phy({ color: '#090c0e', roughness: .03, clearcoat: 1, clearcoatRoughness: 0 }), dark: std({ color: '#0c0d0e', roughness: .8 }), chrome: std({ color: '#c6cbcc', roughness: .18, metalness: 1 }), tyre: std({ color: '#131414', roughness: .88 }), rim: std({ color: '#aeb4b6', roughness: .26, metalness: .95 }), rimdark: std({ color: '#17191a', roughness: .5, metalness: .5 }), brake: std({ color: '#a51a0c', roughness: .4 }), plate: std({ color: '#e8e8e2', roughness: .6 }),
        head: std({ color: '#dfe6ea', roughness: .1, metalness: .4, emissive: '#fff', emissiveIntensity: .1 }), tail: std({ color: '#5d0a05', roughness: .2, emissive: '#ff1505', emissiveIntensity: .15 }), signal: std({ color: '#6b3a08', roughness: .3 }), cover: std({ map: cc, normalMap: cn, roughness: .95 }),
        person: std({ color: '#26323d', roughness: .85 }), egoPaint: phy({ color: '#d8300d', metalness: .5, roughness: .3, clearcoat: 1, clearcoatRoughness: .02 }), egoGlass: phy({ color: '#0d1417', roughness: 0, transparent: true, opacity: .42, clearcoat: 1, clearcoatRoughness: 0, side: T.DoubleSide, depthWrite: false }), cabin: std({ color: '#1c1f20', roughness: .7 }), seat: std({ color: '#5b615f', roughness: .75 }), dash: std({ color: '#0a0c0d', emissive: '#4fa3d8', emissiveIntensity: .5 }),
        egoHead: std({ color: '#fff', emissive: '#fff3d8', emissiveIntensity: 5 }), egoTail: std({ color: '#5d0a05', emissive: '#ff1505', emissiveIntensity: 1 })
      };
      this.ground = new T.ShadowMaterial({ opacity: .3 });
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
    renderMirror() {
      const M = this.mirror, c = this.cam, v = M.cam, on = !this.small && this.eye.y > .2; M.u.kRefl.value = on ? 1 : 0; if (!on) return;
      v.position.set(c.position.x, -c.position.y, c.position.z); v.up.set(0, -1, 0); const l = this.look; v.lookAt(l.x, -l.y, l.z); v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert(); v.projectionMatrix.copy(c.projectionMatrix); v.projectionMatrixInverse.copy(c.projectionMatrixInverse);
      M.u.mRefl.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
      const hide = [this.under, this.fx].map(o => [o, o.visible]); for (const [o] of hide) o.visible = false; const sh = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = false;
      this.r.setRenderTarget(M.rt); this.r.clear(); this.r.render(this.s, v); this.r.setRenderTarget(null); this.r.shadowMap.autoUpdate = sh; for (const [o, w] of hide) o.visible = w;
    }
    theme(night) {
      const c = this.c = night ? NIGHT : DAY, m = this.m; this.s.background = new T.Color(c.bg); this.r.toneMappingExposure = c.expo; m.floor.color.set(c.floor); m.bay.color.set(c.bay); this.ground.opacity = c.shade;
      this.hemi.intensity = c.hemi; this.sun.intensity = c.sun; for (const k in m) if (m[k].isMeshStandardMaterial) m[k].envMapIntensity = c.env * ({ paint: 1.5, egoPaint: 1.6, glass: .75, egoGlass: 1.2, floor: .75, bay: .75, cut: .5, wall: 3.4, dado: 3, column: 2.4, ceil: 3.2, hot: 2.4, yellow: 2, slab: 2, cover: 1.6, person: 2 }[k] || 1);
      m.floor.lightMapIntensity = m.bay.lightMapIntensity = c.pool; this.lamp.intensity = c.lamp; if (this.L) this.setLayout(this.L);
    }
    mesh(g, m, cast = true, p = this.site) { const o = new T.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; p.add(o); return o; }
    clear(g) { g.traverse(o => { if (o === g || !o.geometry) return; o.geometry.dispose(); if (o.userData.own) { o.material.map && o.material.map.dispose(); o.material.dispose(); } }); g.clear(); }
    text(text, x, y, z, h, { color = '#f2f3ef', rot = 0, weight = 600, op = 1, lit = false, p = this.under } = {}) {
      const f = `${weight} 96px "IBM Plex Sans KR","Noto Sans KR",sans-serif`, q = document.createElement('canvas').getContext('2d'); q.font = f; const w = Math.ceil(q.measureText(text).width) + 16;
      const t = canvasTex(w, 128, g => { g.font = f; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 8, 66); });
      const M = lit ? new T.MeshStandardMaterial({ map: t, transparent: true, opacity: op, roughness: .6, depthWrite: false, envMapIntensity: this.c.env }) : new T.MeshBasicMaterial({ map: t, transparent: true, opacity: op, depthWrite: false, toneMapped: false });
      const o = new T.Mesh(planeXZ(h * w / 128, h, 0, 0, 0), M); o.userData.own = true; o.receiveShadow = lit; o.position.set(x, y, z); o.rotation.y = rot; o.renderOrder = 2; p.add(o); return o;
    }
    setLayout(L) {
      this.L = L; for (const g of [this.site, this.under, this.lid]) this.clear(g); this.fleetKey = null; const m = this.m, W = L.W, H = L.H, U = this.under;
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
      if (L.n) { const y = L.aisles[L.aisles.length - 1], x = L.lane + 4.2, a = y - L.aisle / 2 + .1, b = y + L.aisle / 2 - .1; line(x, a, x, b, .06); line(x - .3, a, x + .3, a, .06); line(x - .3, b, x + .3, b, .06); this.text(`${L.aisle.toFixed(1)} m`, x + 1.5, .02, y, 1.05, { lit: true }); }
      this.mesh(worldUV(merge(S), .4), m.line, false, U); if (stop.length) this.mesh(merge(stop), m.rubber);
      this.text('입구', L.lane / 2, .02, H + 6.6, 1.5, { lit: true }); this.text('출구', W - L.lane / 2, .02, H + 6.6, 1.5, { lit: true });
      // 벽: 안쪽 면만 그려 바깥에서는 속이 보이는 단면 모형이 된다
      const wall = (w, y0, y1, x, z, ry) => new T.PlaneGeometry(w, y1 - y0).rotateY(ry).translate(x, (y0 + y1) / 2, z), run = (y0, y1, e = 0) => merge([wall(W, y0, y1, W / 2, e, 0), wall(H, y0, y1, e, H / 2, Math.PI / 2), wall(H, y0, y1, W - e, H / 2, -Math.PI / 2), wall(W - 2 * L.lane, y0, y1, W / 2, H - e, Math.PI)]);
      this.mesh(worldUV(run(0, WALL), .3), m.wall, false); this.mesh(worldUV(run(0, 1.05, .01), .3), m.dado, false); this.mesh(worldUV(run(1.05, 1.13, .012), .3), m.hot, false);
      const curb = .28, caps = [boxG(W + 2 * curb, .05, curb, W / 2, WALL, -curb / 2), boxG(curb, .05, H, -curb / 2, WALL, H / 2), boxG(curb, .05, H, W + curb / 2, WALL, H / 2)]; this.mesh(merge(caps), m.cut, false);
      this.mesh(merge([boxG(W - 2 * L.lane, .16, .25, W / 2, .08, H + .125)]), m.cut, false);
      this.mesh(worldUV(merge([boxG(W + .56, .7, H + .28, W / 2, -.36, H / 2 - .14), boxG(L.lane + .28, .7, 9, L.lane / 2 - .14, -.36, H + 4.5), boxG(L.lane + .28, .7, 9, W - L.lane / 2 + .14, -.36, H + 4.5)]), .3), m.slab, false, U);
      const gp = this.mesh(planeXZ(400, 400, W / 2, -.72, H / 2), this.ground, false, U); gp.receiveShadow = true;
      // 기둥
      const col = [], band = [], guard = []; for (const p of L.pillars) { col.push(boxG(.3, WALL, .6, p.x, WALL / 2, p.y)); band.push(boxG(.31, .5, .61, p.x, 1.75, p.y)); for (const a of [-1, 1]) for (const b of [-1, 1]) guard.push(boxG(.04, .9, .04, p.x + a * .148, .5, p.y + b * .298)); }
      if (col.length) { this.mesh(worldUV(merge(col), .5), m.column); this.mesh(worldUV(merge(band), .5), m.hot, false); this.mesh(merge(guard), m.yellow, false); }
      L.rows.forEach((r, i) => { const t = String.fromCharCode(65 + i); this.text(t, L.lane - 1.1, .02, r.y + 2.5, 1.2, { lit: true }); for (const [x, s] of [[L.lane + .044, -1], [W - L.lane - .044, 1]]) { const o = this.text(t, 0, 0, 0, .46, { lit: true, p: this.site }); o.geometry.rotateX(Math.PI / 2); o.rotation.y = s * Math.PI / 2; o.position.set(x, 1.75, r.y + 2.5); } });
      // 천장: 차량 시점에서만 보인다
      const D = this.lid, tube = [], tray = [], pipe = [], red = [], beam = []; this.mesh(worldUV(new T.PlaneGeometry(W, H).rotateX(Math.PI / 2).translate(W / 2, WALL, H / 2), .25), m.ceil, false, D);
      for (const [x, y] of lights) { tube.push(boxG(1.3, .035, .05, x, WALL - .31, y - .07), boxG(1.3, .035, .05, x, WALL - .31, y + .07)); tray.push(boxG(1.4, .05, .3, x, WALL - .27, y), boxG(.02, .25, .02, x - .5, WALL - .13, y), boxG(.02, .25, .02, x + .5, WALL - .13, y)); }
      for (const y of L.aisles) { const q = (r, z, h) => new T.CylinderGeometry(r, r, W, 12).rotateZ(Math.PI / 2).translate(W / 2, h, z); pipe.push(q(.09, y - L.aisle / 2 + .3, WALL - .2), q(.05, y - L.aisle / 2 + .55, WALL - .16)); red.push(q(.045, y + L.aisle / 2 - .3, WALL - .16)); }
      for (let x = L.lane; x <= W - L.lane + .1; x += (W - 2 * L.lane) / 5) beam.push(boxG(.35, .16, H, x, WALL - .08, H / 2)); this.mesh(merge(tube), m.tube, false, D); this.mesh(merge(tray), m.pipe, false, D); this.mesh(merge(pipe), m.pipe, false, D); this.mesh(merge(red), m.red, false, D); this.mesh(worldUV(merge(beam), .3), m.ceil, false, D);
      // 도면 치수선
      const ink = this.c.ink, Q = [], seg = (a, b, c, d) => Q.push(new T.PlaneGeometry(Math.hypot(c - a, d - b), .07).rotateX(-Math.PI / 2).rotateY(-Math.atan2(d - b, c - a)).translate((a + c) / 2, -.68, (b + d) / 2)), dl = (a, b, c, d) => { seg(a, b, c, d); for (const [x, z] of [[a, b], [c, d]]) seg(x - .45, z + .45, x + .45, z - .45); };
      dl(0, -2.6, W, -2.6); dl(W + 2.8, 0, W + 2.8, H); const dm = new T.Mesh(merge(Q), new T.MeshBasicMaterial({ color: ink, toneMapped: false })); dm.userData.own = true; U.add(dm);
      this.text(`${W} m`, W / 2, -.68, -4, 1.7, { color: ink, weight: 400 }); this.text(`${H} m`, W + 4.2, -.68, H / 2, 1.7, { color: ink, weight: 400, rot: -Math.PI / 2 });
      const s = this.sun, R = Math.max(W, H) * .66 + 5; s.position.set(W / 2 - 17, 46, H / 2 - 13); s.target.position.set(W / 2, 0, H / 2); Object.assign(s.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 5, far: 100 }); s.shadow.camera.updateProjectionMatrix();
    }
    // 같은 칸은 늘 같은 차종으로 보이도록 칸 번호에서 정한다
    kind(id, c) { return c.hue === 6 ? 'sedan' : (id * 7919 + c.hue) % 17 === 0 ? 'covered' : (id * 31 + c.hue * 3) % 5 < 2 ? 'hatch' : 'sedan'; }
    syncFleet(sim) {
      let key = ''; for (const [k, c] of sim.cars) key += k + ':' + c.hue + ','; if (key === this.fleetKey) return; this.fleetKey = key; for (const o of this.fleet.children) o.dispose(); this.fleet.clear();
      const G = { sedan: [], hatch: [], covered: [] }, o = new T.Object3D(), col = new T.Color(); for (const [k, c] of sim.cars) G[this.kind(k, c)].push(c);
      const put = (g, m, list, cast, paint, y = 0) => { const im = new T.InstancedMesh(g, m, list.length); im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false; list.forEach((c, i) => { o.position.set(c.pose.x, y, c.pose.y); o.rotation.y = -c.pose.th; o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (paint) im.setColorAt(i, col.set(PAINT[c.hue])); }); this.fleet.add(im); return im; };
      for (const k in G) if (G[k].length) for (const p in this.parts[k]) put(this.parts[k][p], this.m[p], G[k], /paint|trim|glass|tyre|cover/.test(p), p === 'paint');
      if (sim.cars.size) put(this.blobG, this.blobM, [...sim.cars.values()], false, false, .016).renderOrder = 1;
    }
    buildEgo() {
      const g = this.ego = new T.Group(), P = this.parts, m = this.m, as = { paint: m.egoPaint, glass: m.egoGlass, head: m.egoHead, tail: m.egoTail, roof: m.trim }; this.s.add(g);
      for (const k in P.ego) { const o = this.mesh(P.ego[k], as[k] || m[k], k !== 'glass', g); if (k === 'glass') o.renderOrder = 5; }
      this.wheels = [[0, -.79], [0, .79], [2.6, -.735], [2.6, .735]].map(([x, z]) => { const a = new T.Group(), b = new T.Group(), f = x > 1, S = f ? P.wheelF : P.wheelR; a.position.set(x, P.r, z); a.add(b); const side = new T.Group(); if (z > 0) side.rotation.y = Math.PI; b.add(side); for (const k in S) if (k !== 'brake') this.mesh(S[k], m[k] || m.dark, k === 'tyre', side); if (S.brake) { const s2 = new T.Group(); if (z > 0) s2.rotation.y = Math.PI; a.add(s2); this.mesh(S.brake, m.brake, false, s2); } g.add(a); return [a, b, f]; });
      const lidar = this.lidar = new T.Group(); lidar.position.set(1.0, 1.40, 0); g.add(lidar); this.mesh(new T.CylinderGeometry(.085, .11, .05, 40), m.trim, true, lidar); this.mesh(new T.CylinderGeometry(.075, .075, .075, 40).translate(0, .06, 0), m.glass, true, lidar); this.mesh(new T.CylinderGeometry(.078, .078, .015, 40).translate(0, .105, 0), m.chrome, true, lidar);
      this.lamp = new T.SpotLight('#fff1d6', 0, 24, .5, .7, 1.5); this.lamp.position.set(3.3, .68, 0); this.lamp.target.position.set(12, -.4, 0); g.add(this.lamp, this.lamp.target);
      this.blobG = planeXZ(5.0, 2.5, 1.3, 0, 0); this.blobM = new T.MeshBasicMaterial({ color: '#000', alphaMap: this.blob, transparent: true, opacity: .72, depthWrite: false }); const b = new T.Mesh(this.blobG, this.blobM); b.position.y = .017; b.renderOrder = 1; g.add(b); g.visible = false;
    }
    buildFx() {
      const f = this.fx, flat = (c, o) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: T.DoubleSide, toneMapped: false });
      const dyn = (n, m, K = T.Mesh) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); const o = new K(g, m); o.frustumCulled = false; o.renderOrder = 3; f.add(o); return o; };
      const dot = canvasTex(32, 32, g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(16, 16, 14, 0, 7); g.fill(); }), pts = (size, color, o = 1) => new T.PointsMaterial({ size, color, map: dot, alphaTest: .4, transparent: true, opacity: o, toneMapped: false });
      this.fan = dyn(181, flat('#dff3ff', .1)); const ix = []; for (let i = 0; i < 180; i++) ix.push(0, 1 + i, 1 + (i + 1) % 180); this.fan.geometry.setIndex(ix);
      this.pts = dyn(900, pts(.05, '#7fe3ff'), T.Points); this.odd = dyn(900, pts(.1, '#ff3c1a'), T.Points); this.rays = dyn(24, new T.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: .28 }), T.LineSegments); this.nodes = dyn(1500, pts(.09, '#ffffff', .6), T.Points); this.est = dyn(8, new T.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: .8, toneMapped: false }), T.LineSegments);
      const pl = (c, o) => { const p = new T.Mesh(planeXZ(1, 1, 0, 0, 0), flat(c, o)); p.renderOrder = 2; p.visible = false; f.add(p); return p; }; this.target = pl(HOT, .42); this.hover = pl('#ffffff', .22); this.want = pl(BACK, .4);
      this.path = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: T.DoubleSide, transparent: true, opacity: .95 })); this.path.frustumCulled = false; this.path.renderOrder = 3; f.add(this.path);
      const G = new T.GLTFLoader(); this.carts = new T.Group(); this.s.add(this.carts); this.ped = new T.Group(); this.ped.visible = false; this.s.add(this.ped);
      G.parse(bytes(ASSETS.person).buffer, '', d => { const o = d.scene; o.traverse(x => { if (x.isMesh) { x.castShadow = true; x.frustumCulled = false; x.material = this.m.person; } }); o.updateMatrixWorld(true); const b = new T.Box3().setFromObject(o, true); o.scale.multiplyScalar(1.72 / (b.max.y - b.min.y)); o.rotation.y = 0; this.ped.add(o); this.walk = new T.AnimationMixer(o); this.walkClip = d.animations[0]; if (this.walkClip) this.walk.clipAction(this.walkClip).play(); }, e => console.warn(e));
      G.parse(bytes(ASSETS.box).buffer, '', d => { const o = d.scene; o.traverse(x => { if (x.isMesh) x.castShadow = x.receiveShadow = true; }); const b = new T.Box3().setFromObject(o), s = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3()); const w = new T.Group(), i = new T.Group(); i.add(o); o.position.set(-c.x, -b.min.y, -c.z); const turn = s.z > s.x; i.rotation.y = turn ? Math.PI / 2 : 0; w.add(i); const X = turn ? s.z : s.x, Z = turn ? s.x : s.z; w.scale.set(1 / X, .62 / s.y, .64 / Z); this.boxModel = w; }, e => console.warn(e));
    }
    setPath(P) {
      const n = P.length, pos = new Float32Array(n * 6), col = new Float32Array(n * 6), ix = [], a = new T.Color('#ff5a30'), b = new T.Color(BACK);
      P.forEach((q, i) => { const s = Math.sin(q.th) * .07, c = Math.cos(q.th) * .07, k = q.dir > 0 ? a : b; pos.set([q.x - s, .03, q.y + c, q.x + s, .03, q.y - c], i * 6); col.set([k.r, k.g, k.b, k.r, k.g, k.b], i * 6); const j = i * 2; if (i < n - 1) P[i + 1].dir === q.dir ? ix.push(j, j + 1, j + 2, j + 2, j + 1, j + 3) : ix.push(j, j, j, j, j, j); });
      this.path.geometry.dispose(); const h = new T.BufferGeometry(); h.setAttribute('position', new T.BufferAttribute(pos, 3)); h.setAttribute('color', new T.BufferAttribute(col, 3)); h.setIndex(ix); this.path.geometry = h; this.pathOf = P;
    }
    fill(o, list) { const a = o.geometry.attributes.position, n = Math.min(list.length, a.count); for (let i = 0; i < n; i++) a.setXYZ(i, ...list[i]); a.needsUpdate = true; o.geometry.setDrawRange(0, n); o.visible = n > 0; }
    onStall(o, s) { o.visible = !!s; if (s) { o.position.set(s.x, .022, s.y); o.scale.set(s.w - .1, 1, 4.95); } }
    update(sim) {
      const e = sim.ego, L = sim.L, dt = Math.max(0, sim.t - (this.pt || sim.t)); this.pt = sim.t; if (L !== this.L) this.setLayout(L); this.syncFleet(sim); this.ego.visible = this.path.visible = !!e;
      this.onStall(this.target, e && e.mode === 'in' ? e.stall : null); this.onStall(this.want, sim.want != null ? L.stalls[sim.want] : null);
      const sen = this.sensor && !!e; for (const o of [this.fan, this.pts, this.odd, this.rays, this.nodes, this.est]) o.visible = sen;
      if (e) {
        this.ego.position.set(e.x, 0, e.y); this.ego.rotation.y = -e.th; this.spin = (this.spin || 0) - e.v * dt / this.parts.r; for (const [a, b, f] of this.wheels) { if (f) a.rotation.y = -e.steer; b.rotation.z = this.spin; } this.lidar.rotation.y = -sim.t * 9;
        this.m.egoTail.emissiveIntensity = e.brake || Math.abs(e.v) < .1 ? 6 : 1; if (this.pathOf !== e.plan.path) this.setPath(e.plan.path); this.path.geometry.setDrawRange(e.i * 6, Infinity);
        if (sen) {
          if (e.hits.length) { const a = this.fan.geometry.attributes.position; a.setXYZ(0, e.x + Math.cos(e.th) * 1.3, .028, e.y + Math.sin(e.th) * 1.3); e.hits.forEach((h, i) => a.setXYZ(i + 1, h[0], .028, h[1])); a.needsUpdate = true; } else this.fan.visible = false;
          const at = (k, H) => e.hits.filter(h => h[2] === k).flatMap(h => H.map(y => [h[0], y, h[1]])); this.fill(this.pts, at(1, [.3, .5, .7, .9, 1.1])); this.fill(this.odd, at(2, [.3, .6, .9, 1.2]));
          this.fill(this.rays, (e.used || []).flatMap(m => [[e.x + Math.cos(e.th), 1.46, e.y + Math.sin(e.th)], [m[0], 1.75, m[1]]])); this.fill(this.nodes, sim.t - e.t0 < 5 ? e.plan.explored.map(p => [p[0], .05, p[1]]) : []);
          const c = C.corners(C.box(e.est, .05)); this.fill(this.est, c.flatMap((p, i) => { const q = c[(i + 1) % 4]; return [[p[0], .05, p[1]], [q[0], .05, q[1]]]; }));
        }
      }
      if (this.boxModel) { while (this.carts.children.length > sim.carts.size) this.carts.remove(this.carts.children[0]); while (this.carts.children.length < sim.carts.size) this.carts.add(this.boxModel.clone()); }
      let i = 0; for (const c of sim.carts.values()) { const o = this.carts.children[i++]; if (o) { o.position.set(c.b.x, .01, c.b.y); o.rotation.y = -c.b.th; } }
      const p = sim.ped; this.ped.visible = !!p; if (p) { const was = this.pedAt; this.ped.position.set(p.x, 0, p.y); this.ped.rotation.y = Math.atan2(p.nx, p.ny); if (this.walk && was && (was[0] !== p.x || was[1] !== p.y)) this.walk.update(dt * 1.2); this.pedAt = [p.x, p.y]; }
      this.adapt(); this.camera(e); this.renderMirror(); this.r.render(this.s, this.cam);
    }
    // 느린 기기에서는 해상도 → 반사 → 그림자 순으로 품질을 낮춘다
    adapt() {
      const n = performance.now(), d = n - (this.last || n); this.last = n; if (d > 400 || d <= 0) return; this.avg = (this.avg || d) * .96 + d * .04; this.cnt = (this.cnt || 0) + 1;
      if (this.cnt > 70 && this.avg > 36 && (this.tier || 0) < 3) { this.tier = (this.tier || 0) + 1; this.cnt = 0; if (this.tier === 1) this.resize(); else if (this.tier === 2) this.small = true; else { const s = this.sun.shadow; s.mapSize.setScalar(1024); if (s.map) { s.map.dispose(); s.map = null; } } }
    }
    camera(e) {
      const L = this.L, o = this.orbit, cx = L.W / 2 + o.tx, cz = L.H / 2 + 1.5 + o.tz, asp = this.cam.aspect; let eye, look, k = .09;
      const half = Math.tan(16 * Math.PI / 180), mode = e ? this.mode : this.mode === 'top' ? 'top' : 'orbit', at = (x, z) => [e.x + Math.cos(e.th) * x - Math.sin(e.th) * z, e.y + Math.sin(e.th) * x + Math.cos(e.th) * z];
      if (mode === 'chase') { const b = e.dir < 0 && e.stage === 'park', p = at(b ? 8.2 : -5.8, b ? 1.6 : -.9), q = at(b ? .6 : 3, 0); eye = [p[0], b ? 2.35 : 2.2, p[1]]; look = [q[0], .65, q[1]]; k = .05; }
      else if (mode === 'car') { const b = e.dir < 0, p = b ? at(-.78, 0) : at(1.02, -.29), q = b ? at(-7, 0) : at(9, -.29); eye = [p[0], b ? .98 : 1.13, p[1]]; look = [q[0], b ? -.5 : .75, q[1]]; k = this.wasBack === b ? .5 : 1; this.wasBack = b; }
      else if (mode === 'top') { const d = Math.max((L.H + 21) / 2 / half, (L.W + 14) / 2 / half / asp) * o.d; eye = [cx, d, cz + .01]; look = [cx, 0, cz]; }
      else { const d = Math.max((L.H * .72 + L.W * .3) / 2 / half * 1.2, (L.W * .86 + L.H * .5) / 2 / half / asp * 1.08) * o.d, c = Math.cos(o.el) * d; eye = [cx + Math.sin(o.az) * c, Math.sin(o.el) * d, cz + Math.cos(o.az) * c]; look = [cx, 0, cz]; }
      const fov = mode === 'car' ? 66 : mode === 'chase' ? 46 : 32; this.cam.fov += (fov - this.cam.fov) * .12;
      if (!this.eye || this.still) { this.eye = new T.Vector3(...eye); this.look.set(...look); this.cam.fov = fov; } else { const f = this.drag ? .5 : k; this.eye.lerp(new T.Vector3(...eye), f); this.look.lerp(new T.Vector3(...look), f); }
      const low = this.eye.y < WALL - .2, c = this.cam; this.lid.visible = low; const over = low || (mode !== 'top' && o.d < .62) || (mode === 'top' && o.d < .8); if (over !== this.wasOver) { this.wasOver = over; this.host.classList.toggle('in', over); } c.near = mode === 'car' ? .05 : low ? .15 : 1; c.position.copy(this.eye); c.lookAt(this.look);
      const w = this.host.clientWidth, h = this.host.clientHeight, on = w > 700 && !low ? 1 : 0; this.shift = this.shift == null || this.still ? on : this.shift + (on - this.shift) * .1; c.setViewOffset(w, h, -w * .065 * this.shift, -h * .02 * this.shift, w, h); c.updateProjectionMatrix(); c.updateMatrixWorld();
    }
    resize() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; const d = Math.min(this.tier ? 1 : this.small ? 1.75 : 2, devicePixelRatio || 1); this.r.setPixelRatio(d); this.r.setSize(w, h); this.mirror.rt.setSize(Math.round(w * d * .5), Math.round(h * d * .5)); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
    pick(ev) {
      const b = this.r.domElement.getBoundingClientRect(), v = new T.Vector2((ev.clientX - b.left) / b.width * 2 - 1, 1 - (ev.clientY - b.top) / b.height * 2), rc = new T.Raycaster(); rc.setFromCamera(v, this.cam);
      const p = rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3()); return p && this.L.stalls.find(s => Math.abs(s.x - p.x) < s.w / 2 && Math.abs(s.y - p.z) < 2.5);
    }
    zoom(f) { this.orbit.d = Math.max(.2, Math.min(1.6, this.orbit.d * f)); }
    bind() {
      const el = this.r.domElement, P = new Map(); let moved = 0, pinch = 0; el.style.touchAction = 'pan-y';
      const gap = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
      el.addEventListener('pointerdown', e => { P.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { el.setPointerCapture(e.pointerId); } catch (_) { } if (P.size === 1) moved = 0; else pinch = gap(); this.drag = true; });
      el.addEventListener('pointermove', e => {
        const p = P.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') { const s = this.pick(e); this.onStall(this.hover, s); el.style.cursor = s ? 'pointer' : 'grab'; if (this.onHover) this.onHover(s, e); } return; }
        const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy); const o = this.orbit;
        if (P.size === 2) { const g = gap(); if (pinch) this.zoom(pinch / g); pinch = g; return; }
        if (moved < 6) return;
        if (e.shiftKey || e.buttons === 2 || this.mode === 'top') { const s = this.eye.y / 900 * 1.1, a = this.mode === 'top' ? 0 : o.az; o.tx -= (dx * Math.cos(a) + dy * Math.sin(a)) * s; o.tz -= (-dx * Math.sin(a) + dy * Math.cos(a)) * s; }
        else { o.az -= dx * .006; o.el = Math.max(.2, Math.min(1.45, o.el + dy * .005)); }
      });
      const up = e => { const had = P.delete(e.pointerId); if (!P.size) this.drag = false; if (had && e.type === 'pointerup' && moved < 6 && !P.size && this.onPick) { const s = this.pick(e); if (s) this.onPick(s); } };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', e => e.preventDefault());
      el.addEventListener('pointerleave', () => { this.hover.visible = false; if (this.onHover) this.onHover(null); });
      el.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * .001)); }, { passive: false });
    }
  }
  root.View3D = View;
})(self);
