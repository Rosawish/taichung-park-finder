// 3D 模型、鏡頭、48 秒導覽與光束尋車
{
  const stage = $('stage'), view = $('view'), canvas = $('gl'), phone = Math.min(innerWidth, innerHeight) < 700, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const CH = [['地面', 0], ['車道', 7], ['B1', 15], ['B2', 23], ['目的地', 29], ['尋車', 36], ['離場', 42]], END = 48;
  const DEST = [
    { n: '市議會洽公', core: 'C', pin: 'council', tx: '從 C 梯廳上到公園，沿大草坪往南走，過府會園道就是市議會。', p: [[16, -33], [16, -38], [10, -46], [6, -60], [2, -70]], s: [2, 4, -56, -26, 29, 96] },
    { n: '新光三越用餐購物', core: 'G', pin: 'shin', tx: '從 G 梯廳上到公園，沿市政北五路走到惠中路口，過馬路往臺灣大道走，新光三越就在大遠百隔壁。', p: [[-16, 33], [-16, 37.4], [56, 37.4], [61, 51.6], [79.6, 51.6], [79.6, 83], [130, 83], [131, 85]], s: [86, 15, 84, 204, 34, 190] },
    { n: '市政公園散步', core: 'G', pin: 'park', tx: '從 G 梯廳上來就在公園裡，沿著中央圓環走一圈，兩側是櫻花。', p: [[-16, 33], [-16, 20], [-13, 11], [-17, 0], [-12, -12], [0, -17], [12, -12], [17, 0], [12, 12], [0, 17]], s: [-2, 1, 4, 210, 34, 88] },
    { n: '國家歌劇院藝文活動', core: 'D', pin: 'opera', tx: '從 D 梯廳上到公園，過惠中路，穿過夏綠地公園走到底，白色曲牆的建築就是國家歌劇院。', p: [[46.5, -16], [57, -16], [57, -4], [63, 0], [159, 0], [161, 0]], s: [112, 5, 0, 212, 30, 156] },
    { n: '大遠百休閒購物', core: 'G', pin: 'top', tx: '從 G 梯廳上到公園，沿市政北五路走到惠中路口，過馬路往臺灣大道走，轉角就是大遠百。', p: [[-16, 33], [-16, 37.4], [56, 37.4], [61, 51.6], [79.6, 51.6], [79.6, 83], [92, 84]], s: [68, 12, 72, 202, 35, 158] }];
  const mem = window.claude?.hot?.data?.view;
  let t = mem?.t || 0, stopAt = END, playing = false, dest = mem?.dest ?? 0, free = false, explode = false, plan = false, finder = false, fT = 0, dirty = 40;
  const root = document.documentElement, dark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
  let night = mem?.night ?? dark();
  App.state = () => ({ t, dest, night });
  const wake = (n = 90) => { dirty = Math.max(dirty, n); };
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, ease = k => { k = clamp(k); return k * k * (3 - 2 * k); };

  // ---------- 介面 ----------
  $('chs').style.gridTemplateColumns = CH.map((c, i) => `${(CH[i + 1]?.[1] ?? END) - c[1]}fr`).join(' ');
  $('chs').innerHTML = CH.map((c, i) => `<button type="button" id="ch${i}">${c[0]}</button>`).join('');
  $('road').insertAdjacentHTML('beforeend', CH.slice(1).map(c => `<u style="left:${c[1] / END * 100}%"></u>`).join(''));
  $('dest').innerHTML = DEST.map((d, i) => `<button type="button" id="d${i}">${d.n}</button>`).join('');
  const chOf = x => CH.reduce((a, c, i) => x >= c[1] ? i : a, 0);
  let uiCh = -1;
  function ui() {
    const i = chOf(Math.min(t, END - .01)), pc = t / END * 100;
    $('prog').style.width = pc + '%'; $('thumb').style.left = `clamp(23px,${pc}%,calc(100% - 23px))`; $('seek').value = t; $('time').textContent = '00:' + String(Math.floor(t)).padStart(2, '0');
    if (i !== uiCh) { uiCh = i; [...$('chs').children].forEach((b, k) => b.setAttribute('aria-current', k === i)); }
    $('pico').setAttribute('d', playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'); $('play').setAttribute('aria-label', playing ? '暫停導覽' : '播放完整導覽');
    [...$('dest').children].forEach((b, k) => b.setAttribute('aria-pressed', k === dest)); $('dnote').textContent = DEST[dest].tx;
    $('tExplode').setAttribute('aria-pressed', explode); $('tPlan').setAttribute('aria-pressed', plan); $('tNight').setAttribute('aria-pressed', night); stage.classList.toggle('night', night || finder); stage.classList.toggle('finding', finder);
  }
  function mode(full) {
    view.classList.toggle('full', full); $('mBrowse').setAttribute('aria-pressed', !full); $('mOperate').setAttribute('aria-pressed', full);
    $('mnote').textContent = full ? '拖曳旋轉、雙指或滾輪縮放、雙指平移。' : '上下滑動看頁面，左右拖曳轉動模型。'; App.mode?.(full);
  }
  $('mBrowse').onclick = () => mode(false); $('mOperate').onclick = () => mode(true); mode(false); ui();
  const fail = m => { $('load').hidden = false; $('load').textContent = m; };

  // ---------- 3D ----------
  function build() {
    if (!window.THREE) return fail('3D 模型載入失敗，請重新整理。下方的距離地圖仍可使用。');
    let R; try { R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); } catch (e) { return fail('這個瀏覽器無法顯示 3D。下方的距離地圖仍可使用。'); }
    THREE.ColorManagement.legacyMode = false; R.outputEncoding = THREE.sRGBEncoding; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
    R.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 2 : 1.75));
    const V = (x, y, z) => new THREE.Vector3(x, y, z), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, .3, 900), rnd = Plan.rnd(4242), pick = a => a[Math.floor(rnd() * a.length)];
    { const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new THREE.RoomEnvironment(), .04).texture; pm.dispose(); }
    const sun = new THREE.DirectionalLight('#fff0d6', .8), hemi = new THREE.HemisphereLight('#eaf4ff', '#b9a98c', .62);
    sun.position.set(-40, 150, -100); sun.target.position.set(46, 0, 15); sun.castShadow = true; sun.shadow.mapSize.setScalar(phone ? 2048 : 4096); sun.shadow.bias = -.0006; sun.shadow.normalBias = .12;
    Object.assign(sun.shadow.camera, { left: -178, right: 178, top: 150, bottom: -150, near: 20, far: 420 }); scene.add(sun, sun.target, hemi);

    // 圖層：每層有自己的材質，才能整層淡出
    const LAY = {}; for (const k of ['city', 'park', 'b1', 'b2', 'ceil']) { const g = new THREE.Group(); g.mats = []; g.a = 1; scene.add(g); LAY[k] = g; } LAY.b1.add(LAY.ceil);
    const mat = (k, m) => { m.base = m.opacity; m.trans = m.transparent; LAY[k].mats.push(m); return m; };
    const setA = (g, a) => { if (Math.abs(a - g.a) < .002 && a !== 0 && a !== 1) return; if (a === g.a) return; g.a = a; g.visible = a > .015; for (const m of g.mats) { const tr = m.trans || a < 1; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } m.opacity = m.base * a; } };
    const hex = {}, col = h => hex[h] || (hex[h] = new THREE.Color(h));
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
    // 幾何合併器
    class B {
      constructor() { this.p = []; this.n = []; this.c = []; }
      add(g, c, x = 0, y = 0, z = 0, ry = 0, shade) {
        g = g.index ? g.toNonIndexed() : g; M.compose(V(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), V(1, 1, 1)); g.applyMatrix4(M);
        const P = g.attributes.position.array, N = g.attributes.normal.array, k = col(c); for (let i = 0; i < P.length; i++) { this.p.push(P[i]); this.n.push(N[i]); }
        for (let i = 0; i < P.length; i += 3) { const s = shade ? shade(P[i], P[i + 1], P[i + 2]) : 1; this.c.push(k.r * s, k.g * s, k.b * s); } return this;
      }
      box(x, y, z, w, h, d, c, ry) { return this.add(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z, ry); }
      cyl(x, y, z, r0, r1, h, c, n = 12) { return this.add(new THREE.CylinderGeometry(r1, r0, h, n), c, x, y + h / 2, z); }
      quad(a, b, c, d, k) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); return this.add(g, k); }
      geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); return g; }
      smooth(cos = .72) { // 夾角小的面共用法線，車身才會圓順
        const P = this.p, N = this.n, map = new Map(), key = i => Math.round(P[i] * 200) + '_' + Math.round(P[i + 1] * 200) + '_' + Math.round(P[i + 2] * 200);
        for (let i = 0; i < P.length; i += 3) { const k = key(i); (map.get(k) || map.set(k, []).get(k)).push(i); } const o = N.slice();
        for (const L of map.values()) for (const i of L) { let x = 0, y = 0, z = 0; for (const j of L) if (N[i] * N[j] + N[i + 1] * N[j + 1] + N[i + 2] * N[j + 2] > cos) { x += N[j]; y += N[j + 1]; z += N[j + 2]; } const l = Math.hypot(x, y, z) || 1; o[i] = x / l; o[i + 1] = y / l; o[i + 2] = z / l; } this.n = o; return this;
      }
      mesh(k, m, cast = true, recv = true) { const o = new THREE.Mesh(this.geo(), mat(k, m)); o.castShadow = cast; o.receiveShadow = recv; LAY[k].add(o); return o; }
    }
    const lam = o => new THREE.MeshLambertMaterial({ vertexColors: true, ...o }), std = o => new THREE.MeshStandardMaterial({ roughness: .5, metalness: 0, envMapIntensity: .4, ...o });
    const glassM = () => std({ vertexColors: true, roughness: .12, metalness: .55, envMapIntensity: 1.05 });
    const glows = []; const glow = (o = {}) => { const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, ...o }); m.lay = o.blending ? 'park' : 'city'; glows.push(m); return m; };
    const tex = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const T = new THREE.CanvasTexture(c); T.encoding = THREE.sRGBEncoding; T.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy()); return T; };
    const rectShape = (x0, z0, x1, z1, r = 0) => { const s = new THREE.Shape(); s.moveTo(x0 + r, -z0); s.lineTo(x1 - r, -z0); if (r) s.absarc(x1 - r, -z0 - r, r, Math.PI / 2, 0, true); s.lineTo(x1, -z1 + r); if (r) s.absarc(x1 - r, -z1 + r, r, 0, -Math.PI / 2, true); s.lineTo(x0 + r, -z1); if (r) s.absarc(x0 + r, -z1 + r, r, -Math.PI / 2, -Math.PI, true); s.lineTo(x0, -z0 - r); if (r) s.absarc(x0 + r, -z0 - r, r, Math.PI, Math.PI / 2, true); return s; };
    const circ = r => { const p = new THREE.Path(); p.absarc(0, 0, r, 0, Math.PI * 2); return p; };
    // 上表面貼圖＋下方板體
    function plate(k, shape, map, bx, bz, w, d, y, thick, side, rough) {
      const g = new THREE.ShapeGeometry(shape, 48), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - bx) / w, 1 - (-p.getY(i) - bz) / d);
      g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mat(k, std({ map, roughness: rough, envMapIntensity: rough < .6 ? .38 : .12 }))); m.position.y = y; m.receiveShadow = true; LAY[k].add(m);
      const e = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 32 }); e.rotateX(-Math.PI / 2); const b = new THREE.Mesh(e, mat(k, new THREE.MeshLambertMaterial({ color: side }))); b.position.y = y - thick - .1; b.castShadow = true; b.receiveShadow = true; LAY[k].add(b);
    }

    const parts = [
    // ---- 地下兩層 ----
    () => {
      const Y = [0, -6, -12], px = phone ? 26 : 34;
      for (const l of [1, 2]) {
        const k = 'b' + l, y = Y[l], s = rectShape(-60, -36, 60, 36);
        if (l === 1) { s.holes.push(circ(8.2)); for (const [a, b, z] of [[26, 58, 26.1], [-58, -26, -26.1]]) { const h = new THREE.Path(); h.moveTo(a, -z - 3.2); h.lineTo(b, -z - 3.2); h.lineTo(b, -z + 3.2); h.lineTo(a, -z + 3.2); s.holes.push(h); } }
        plate(k, s, tex(120 * px, 72 * px, c => { c.setTransform(px, 0, 0, px, 60 * px, 36 * px); Plan.paint(c, l); }), -60, -36, 120, 72, y, l === 1 ? .5 : 1.2, '#c9cfd2', .34);
        const b = new B(), gl = new B(), lit = new B(), band = l === 1 ? '#0b4fc2' : '#1b7a5c', H = l === 1 ? 5 : 5.45;
        // 內牆：只畫朝內的面，從外面看是剖開的
        const wall = (a, c) => { for (const [h0, h1, k2] of [[0, .28, '#2f3a4a'], [.28, 1.5, band], [1.5, 1.62, '#ffffff'], [1.62, H, '#eef0ee']]) b.quad([a[0], y + h0, a[1]], [c[0], y + h0, c[1]], [c[0], y + h1, c[1]], [a[0], y + h1, a[1]], k2); };
        wall([-59.6, -35.6], [59.6, -35.6]); wall([59.6, -35.6], [59.6, 35.6]); wall([59.6, 35.6], [-59.6, 35.6]); wall([-59.6, 35.6], [-59.6, -35.6]);
        for (let x = -52; x <= 52; x += 8) for (const s2 of [-1, 1]) if (Math.abs(Math.abs(x) - 16) > 4) b.box(x, y, s2 * 35.45, .7, H, .3, '#dfe3e3');
        // 柱：分區色帶、黑黃防撞角
        const pil = (x, z, c) => { b.box(x, y, z, .84, H, .84, '#f4f5f3'); b.box(x, y + 1.7, z, .9, 1.25, .9, c); b.box(x, y + 1.62, z, .92, .08, .92, '#fff'); b.box(x, y + 2.95, z, .92, .08, .92, '#fff'); for (let i = 0; i < 5; i++) b.box(x, y + .1 + i * .2, z, .9, .2, .9, i % 2 ? '#20262e' : '#ffc72c'); };
        const C = Plan.ZC;
        for (const x of [-49, -41.2, -33.4, -25.6, -20.4, 20.4, 25.6, 33.4, 41.2, 49]) { pil(x, 0, C[x < 0 ? 'A' : 'D']); for (const z of [-17.4, 17.4]) if (Math.abs(x) < 42) pil(x, z, C[x < 0 ? (z < 0 ? 'A' : 'H') : (z < 0 ? 'D' : 'E')]); }
        for (const x of [-11.7, -3.9, 3.9, 11.7]) for (const z of [-17.4, 17.4]) pil(x, z, C[z < 0 ? (x < 0 ? 'B' : 'C') : (x < 0 ? 'G' : 'F')]);
        // 擋輪桿、車檔
        for (const q of Plan.levels[l - 1]) { for (const dx of [-.58, .58]) b.box(q.x + dx, y, q.z - q.dir * 2.25, .72, .13, .18, '#f1c232'); if (q.ev) { b.box(q.x + 1.2, y, q.z - 2.45, .34, 1.45, .28, '#f7f9f8'); gl.box(q.x + 1.2, y + .95, q.z - 2.29, .24, .34, .04, '#2c8f62'); lit.box(q.x + 1.2, y + 1.36, q.z - 2.3, .26, .05, .05, '#6dffb0'); } }
        // 梯廳
        for (const [n, c] of Object.entries(Plan.CORES)) {
          const s2 = Math.sign(c.z), f = c.z - s2 * c.d / 2, h = l === 1 ? 4.4 : 4.6;
          b.box(c.x, y, c.z + s2 * (c.d / 2 - .12), c.w, h, .24, '#e9ebe8'); for (const e of [-1, 1]) b.box(c.x + e * (c.w / 2 - .12), y, c.z, .24, h, c.d, C[n]);
          b.box(c.x, y + h - .5, f, c.w, .5, .3, C[n]); gl.box(c.x - c.w * .27, y, f + s2 * .1, c.w * .4, h - .5, .08, '#a9cfe0'); gl.box(c.x + c.w * .27, y, f + s2 * .1, c.w * .4, h - .5, .08, '#a9cfe0');
          for (let i = 0; i < 12; i++) b.box(c.x - c.w * .22, y + i * .34, c.z - s2 * (c.d * .2 - i * .26), c.w * .42, .34, .3, '#c9ced0');
          if (c.lift) { b.box(c.x + c.w * .24, y, c.z + s2 * .6, 1.9, h, 1.9, '#8e99a5'); gl.box(c.x + c.w * .24, y + .1, c.z - s2 * .38, 1.2, 2.3, .08, '#dce5ea'); b.box(c.x + c.w * .24, y + .1, c.z - s2 * .43, .04, 2.3, .04, '#4b5561'); }
          lit.box(c.x, y + h - .62, c.z, c.w - .8, .06, c.d - 1, '#fff6df');
        }
        for (const q of Plan.FAC.繳費機) if (q.l === l) { b.box(q.x, y, q.z, 1.1, 1.9, .7, '#0b4fc2'); gl.box(q.x, y + 1.05, q.z + (q.z < 0 ? .36 : -.36), .7, .5, .04, '#bfe4ff'); b.box(q.x, y + 1.9, q.z, 1.3, .35, .8, '#ffc72c'); }
        if (l === 1) for (const q of Plan.ROOMS) {
          const c = q.n === '廁所' ? '#b9d8e6' : q.n === '服務中心' ? '#f3d48a' : '#d5d9da', w = q.w, d = q.d, h = 3.6;
          for (const e of [-1, 1]) { b.box(q.x, y, q.z + e * (d / 2 - .12), w, h, .24, c); b.box(q.x + e * (w / 2 - .12), y, q.z, .24, h, d, c); } b.box(q.x, y + .02, q.z, w - .3, .05, d - .3, '#f5f1e6');
          if (q.n === '廁所') for (let i = 0; i < 9; i++) { b.box(q.x - 10 + i * 1.7, y, q.z + .9, .08, 2.1, 2, '#7aa7ba'); b.box(q.x - 9.2 + i * 1.7, y, q.z + 1.5, .5, .5, .7, '#fff'); }
          else if (q.n === '服務中心') { b.box(q.x - 7, y, q.z, 6, 1.1, .8, '#8a5a34'); b.box(q.x - 7, y + 1.1, q.z, 6.2, .08, 1, '#fff'); for (let i = 0; i < 4; i++) b.box(q.x + i * 2, y, q.z + 1.2, 1.1, .5, .7, '#0b4fc2'); }
          else for (let i = 0; i < 6; i++) b.box(q.x - 8.5 + i * 3.4, y, q.z, 2, 1.9, 1.7, i % 2 ? '#8f9ba6' : '#6f8a7c');
        }
        // 進場／樓層間坡道
        for (const [x0, y0, x1, y1, z] of l === 1 ? [[-58, 0, -26, -6, 26.1], [58, 0, 26, -6, -26.1]] : [[58, -12, 26, -6, 26.1], [-58, -12, -26, -6, -26.1]]) {
          const lo = Math.min(y0, y1), s3 = new THREE.Shape(); const [ax, ay, bx, by] = x0 < x1 ? [x0, y0, x1, y1] : [x1, y1, x0, y0]; s3.moveTo(ax, ay); s3.lineTo(bx, by); s3.lineTo(bx, Math.max(lo, by - .5)); s3.lineTo(ax, Math.max(lo, ay - .5));
          const e = new THREE.ExtrudeGeometry(s3, { depth: 6.2, bevelEnabled: false }); b.add(e, '#5b6674', 0, 0, z - 3.1);
          if (y0 === 0) b.box(Math.sign(x0) * 59, -.4, z, 2.2, .4, 6.6, '#5b6674');
          const n = 26; for (let i = 0; i < n; i++) { const k2 = (i + .5) / n, X = mix(ax, bx, k2), Yy = mix(ay, by, k2), g = new THREE.BoxGeometry(.5, .05, 2.4); g.rotateZ(Math.atan2(by - ay, bx - ax)); b.add(g.clone(), '#7d8896', X, Yy + .02, z - 1.5); b.add(g, '#7d8896', X, Yy + .02, z + 1.5); }
          for (const e2 of [-1, 1]) { const s4 = new THREE.Shape(); s4.moveTo(ax, ay - .4); s4.lineTo(bx, by - .4); s4.lineTo(bx, by + 1); s4.lineTo(ax, ay + 1); const w4 = new THREE.ExtrudeGeometry(s4, { depth: .22, bevelEnabled: false }); b.add(w4, '#e6e9e8', 0, 0, z + e2 * 3.2 - .11);
            const s5 = new THREE.Shape(); s5.moveTo(ax, ay + .55); s5.lineTo(bx, by + .55); s5.lineTo(bx, by + .8); s5.lineTo(ax, ay + .8); b.add(new THREE.ExtrudeGeometry(s5, { depth: .26, bevelEnabled: false }), '#ffc72c', 0, 0, z + e2 * 3.2 - .13); }
          for (let i = 1; i < 12; i++) { const k2 = i / 12; b.box(mix(ax, bx, k2), mix(ay, by, k2) + .03, z, 1.2, .04, .14, '#fff'); }
        }
        // 中央圓環螺旋坡道
        { const n = 84, y0 = y, y1 = Y[l - 1] - (l === 1 ? .1 : 0), r0 = 5.7, r1 = 8; for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + 1.57, a2 = (i + 1.02) / n * 6.2832 + 1.57, ya = mix(y0, y1, i / n) + .1, yb = mix(y0, y1, (i + 1) / n) + .1, P = (r, q, h) => [Math.cos(q) * r, h, Math.sin(q) * r];
          b.quad(P(r0, a, ya), P(r0, a2, yb), P(r1, a2, yb), P(r1, a, ya), '#efe7d6'); b.quad(P(r0, a, ya - .35), P(r1, a, ya - .35), P(r1, a2, yb - .35), P(r0, a2, yb - .35), '#cfc6b4');
          b.quad(P(r0, a, ya - .35), P(r0, a2, yb - .35), P(r0, a2, yb + .1), P(r0, a, ya + .1), '#fff'); b.quad(P(r0, a2, yb - .35), P(r0, a, ya - .35), P(r0, a, ya + .1), P(r0, a2, yb + .1), '#fff'); b.quad(P(r1, a2, yb - .35), P(r1, a, ya - .35), P(r1, a, ya + .1), P(r1, a2, yb + .1), '#fff');
          if (i % 2 === 0) b.box(Math.cos(a) * r0, ya, Math.sin(a) * r0, .06, 1, .06, '#4c5866'); b.quad(P(r0, a, ya + .95), P(r0, a2, yb + .95), P(r0, a2, yb + 1.05), P(r0, a, ya + 1.05), '#4c5866'); b.quad(P(r0, a2, yb + .95), P(r0, a, ya + .95), P(r0, a, ya + 1.05), P(r0, a2, yb + 1.05), '#4c5866'); } }
        if (l === 2) { b.cyl(0, y, 0, 4.6, 4.6, .5, '#ded8ca', 40); b.cyl(0, y + .5, 0, 4.2, 4.2, .06, '#6b9a4c', 40); b.cyl(0, y + .5, 0, .28, .16, 5.6, '#6a4636', 8); trees.push([0, y + 5.2, 0, 1.15, 1, k]); for (let i = 0; i < 16; i++) { const a = i * .3927; b.add(new THREE.IcosahedronGeometry(.45, 1), i % 3 ? '#4f8a45' : '#f09ab8', Math.cos(a) * 3.4, y + .75, Math.sin(a) * 3.4); } }
        b.mesh(k, lam()); gl.mesh(k, glassM(), false); lit.mesh(k, new THREE.MeshBasicMaterial({ vertexColors: true }), false, false);
      }
      // 行車視角才出現的天花設備
      const c = new B(), li = new B(), y = -1.06;
      for (const z of Plan.AISLE) { for (const e of [-1, 1]) for (let x = -55; x < 56; x += 5) if (Math.hypot(x, z) > 12 && !(Math.abs(z) > 20 && (z > 0 ? x < -33 : x > 33))) { li.box(x, y - .5, z + e * 1.55, 3.4, .08, .16, '#fffdf2'); c.box(x, y - .42, z + e * 1.55, 3.6, .12, .34, '#b8c0c6'); } c.add(new THREE.CylinderGeometry(.11, .11, Math.abs(z) > 20 ? 64 : 116, 8).rotateZ(Math.PI / 2), '#c22b2b', 0, y - .55, z + 2.8); c.add(new THREE.CylinderGeometry(.07, .07, Math.abs(z) > 20 ? 64 : 116, 8).rotateZ(Math.PI / 2), '#8b98a5', 0, y - .5, z + 3.05); }
      for (const x of [-16, 16]) { c.box(x + 2.3, y - .75, 0, 1.1, .6, 66, '#b4bec6'); for (let z = -32; z < 33; z += 2.4) c.box(x + 2.3, y - .78, z, 1.18, .66, .1, '#8f9ba5'); for (let z = -32; z < 33; z += 5) li.box(x - .8, y - .5, z, .16, .08, 3.4, '#fffdf2'); }
      for (let x = -56; x < 58; x += 7.8) c.box(x, y - .3, 0, .5, .3, 71, '#c3c9cb');
      for (const q of Plan.levels[0]) { const f = q.full || q.id === 'D-018'; li.add(new THREE.SphereGeometry(.075, 8, 6), f ? '#ff3b30' : '#2ee67a', q.x, y - 1.05, q.z + q.dir * 2.9); c.box(q.x, y - .95, q.z + q.dir * 2.9, .05, .9, .05, '#9aa5ae'); }
      c.mesh('ceil', lam(), false); li.mesh('ceil', new THREE.MeshBasicMaterial({ vertexColors: true }), false, false);
      const sign = (x, z, ry, a, b2, bg = '#0b4fc2') => { const T = tex(512, 128, (g) => { g.fillStyle = bg; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(8, 8, 496, 112); g.fillStyle = '#fff'; g.font = '800 62px Overpass,"Chiron GoRound TC","Noto Sans TC",sans-serif'; g.textBaseline = 'middle'; g.fillText(a, 32, 68); g.textAlign = 'right'; g.fillText(b2, 480, 68); }); const m = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.1, .12), mat('ceil', new THREE.MeshBasicMaterial({ map: T }))); m.position.set(x, y - 1.35, z); m.rotation.y = ry; LAY.ceil.add(m); };
      sign(-19, 26.1, -Math.PI / 2, 'P 直行', 'F E D ↑'); sign(9, 26.1, -Math.PI / 2, 'D 區', '左轉 ←'); sign(16, 14, 0, '↑ C D 區', 'B1'); sign(16, -3, 0, 'D 區', '右轉 →'); sign(28, -8.7, -Math.PI / 2, 'D 梯廳', '↑', '#0b6fd6'); sign(16, -20, 0, '出口 惠中路', '→', '#1b7a5c');
    },
    // ---- 公園 ----
    () => {
      const px = phone ? 16 : 22, s = rectShape(-60, -36, 60, 36); s.holes.push(circ(8.2)); for (const [a, b, z] of [[-59.4, -35, 26.1], [35, 59.4, -26.1]]) { const h = new THREE.Path(); h.moveTo(a, -z - 3.3); h.lineTo(b, -z - 3.3); h.lineTo(b, -z + 3.3); h.lineTo(a, -z + 3.3); s.holes.push(h); }
      const path = (c, w, k, f) => { c.lineWidth = w; c.strokeStyle = k; c.beginPath(); f(c); c.stroke(); };
      const loops = c => { c.moveTo(-60, 0); c.lineTo(60, 0); c.moveTo(0, -36); c.lineTo(0, 36); c.moveTo(-46, -12); c.bezierCurveTo(-34, -30, -14, -8, -9, -11); c.moveTo(-46, 12); c.bezierCurveTo(-34, 24, -26, 8, -10, 11); c.moveTo(46, -12); c.bezierCurveTo(36, -26, 24, -6, 10, -11); c.moveTo(46, 12); c.bezierCurveTo(34, 32, 14, 8, 9, 11); c.moveTo(-16, -36); c.lineTo(-16, -22); c.quadraticCurveTo(-15, -14, -9, -11); c.moveTo(16, -36); c.lineTo(16, -22); c.quadraticCurveTo(15, -14, 9, -11); c.moveTo(-16, 36); c.lineTo(-16, 22); c.quadraticCurveTo(-15, 14, -9, 11); c.moveTo(16, 36); c.lineTo(16, 22); c.quadraticCurveTo(15, 14, 9, 11); for (const e of [-1, 1]) { c.moveTo(e * 57, -22); c.lineTo(e * 57, 22); c.moveTo(e * 46.5, -8); c.lineTo(e * 57, -2); c.moveTo(e * 46.5, 8); c.lineTo(e * 57, 2); } };
      plate('park', s, tex(120 * px, 72 * px, c => {
        c.setTransform(px, 0, 0, px, 60 * px, 36 * px); const r = Plan.rnd(77); c.fillStyle = '#8fbf62'; c.fillRect(-60, -36, 120, 72);
        c.save(); c.rotate(.42); for (let x = -80; x < 80; x += 5) { c.fillStyle = 'rgba(66,122,52,.2)'; c.fillRect(x, -80, 2.5, 160); } c.restore();
        for (let i = 0; i < 9000; i++) { c.fillStyle = r() < .5 ? 'rgba(45,100,40,.16)' : 'rgba(225,240,150,.14)'; c.fillRect((r() - .5) * 120, (r() - .5) * 72, .12 + r() * .3, .12 + r() * .3); }
        for (let i = 0; i < 16; i++) { const x = (r() - .5) * 104, z = (r() - .5) * 60; for (let j = 0; j < 60; j++) { const a = r() * 6.28, d = Math.sqrt(r()) * 3.4; c.fillStyle = pick(['#f7b6ca', '#fbd3de', '#fff', '#f39db8']); c.fillRect(x + Math.cos(a) * d, z + Math.sin(a) * d * .7, .22, .22); } }
        c.lineCap = 'round'; path(c, 4.6, 'rgba(60,95,45,.35)', loops); path(c, 4, '#efe6d2', loops); path(c, 3.4, '#e2d6bd', loops); path(c, 3.2, '#ebe1cc', loops);
        c.fillStyle = '#efe6d2'; c.beginPath(); c.arc(0, 0, 16, 0, 7); c.fill(); for (let q = 9; q < 16; q += 1.15) { c.strokeStyle = 'rgba(150,130,95,.4)'; c.lineWidth = .06; c.beginPath(); c.arc(0, 0, q, 0, 7); c.stroke(); const n = Math.round(q * 5); for (let i = 0; i < n; i++) { const a = (i + (Math.round(q * 9) % 2) / 2) / n * 6.2832; if (r() < .16) { c.fillStyle = pick(['rgba(200,160,120,.35)', 'rgba(255,255,255,.5)', 'rgba(150,150,140,.22)']); c.beginPath(); c.arc(0, 0, q + 1.15, a, a + 6.2832 / n); c.arc(0, 0, q, a + 6.2832 / n, a, true); c.fill(); } c.beginPath(); c.moveTo(Math.cos(a) * q, Math.sin(a) * q); c.lineTo(Math.cos(a) * (q + 1.15), Math.sin(a) * (q + 1.15)); c.stroke(); } }
        c.strokeStyle = '#c98f5a'; c.lineWidth = .5; c.beginPath(); c.arc(0, 0, 15.7, 0, 7); c.stroke();
        for (const p of Object.values(Plan.CORES)) { c.fillStyle = '#efe6d2'; c.fillRect(p.x - p.w / 2 - 2, p.z - p.d / 2 - 2, p.w + 4, p.d + 4); }
        c.strokeStyle = '#d5cbb6'; c.lineWidth = 1.2; c.strokeRect(-59.4, -35.4, 118.8, 70.8);
      }), -60, -36, 120, 72, 0, 1, '#b7bdbf', .95);
      const b = new B(), g = new B(), lt = new B();
      const seg = (r, y, h, w, c, n = 48) => { for (let i = 0; i < n; i++) { const a = (i + .5) / n * 6.2832; b.box(Math.cos(a) * r, y, Math.sin(a) * r, w, h, r * 6.2832 / n + .03, c, -a); } };
      seg(8.5, 0, .32, .6, '#fbf7ee'); for (let i = 0; i < 48; i++) { const a = (i + .5) / 48 * 6.2832; if (i > 10 && i < 14) continue; g.box(Math.cos(a) * 8.5, .32, Math.sin(a) * 8.5, .06, .95, 1.06, '#c4e4ee', -a); b.box(Math.cos(a) * 8.5, 1.27, Math.sin(a) * 8.5, .12, .07, 1.13, '#4c5866', -a); }
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832 + .39; b.box(Math.cos(a) * 12.6, 0, Math.sin(a) * 12.6, .8, .42, 3.4, '#fff8ea', -a); b.box(Math.cos(a) * 12.6, .42, Math.sin(a) * 12.6, .84, .08, 3.4, '#a86e3f', -a); }
      // 花圃與圓環外灌木
      for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832; if (Math.min(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) < .22 || Math.abs(Math.abs(Math.cos(a)) - Math.SQRT1_2) < .1) continue; b.add(new THREE.IcosahedronGeometry(.75, 1), pick(['#5a9648', '#6fa856', '#ef9ab6']), Math.cos(a) * 17.3, .35, Math.sin(a) * 17.3); }
      // 梯廳玻璃亭
      for (const [n, c] of Object.entries(Plan.CORES)) {
        const w = c.w, d = c.d, h = 3.5, s2 = Math.sign(c.z); b.box(c.x, 0, c.z, w + .8, .22, d + .8, '#f2ece0'); g.box(c.x, .22, c.z, w - .3, h - .3, d - .3, '#a7d0de'); b.box(c.x, h, c.z, w + 1.5, .34, d + 1.5, '#ffffff'); b.box(c.x, h + .34, c.z, w * .62, .22, d * .62, '#5d8f4a'); b.box(c.x, h - .5, c.z, w + .1, .5, d + .1, Plan.ZC[n]);
        for (const ex of [-1, 1]) for (const ez of [-1, 0, 1]) b.box(c.x + ex * (w / 2 - .1), .2, c.z + ez * (d / 2 - .1), .16, h - .2, .16, '#fff'); lt.box(c.x, .4, c.z - s2 * (d / 2 - .1), w * .8, 2.4, .08, '#ffe2a6'); lt.box(c.x + w / 2 - .1, .4, c.z, .08, 2.4, d * .8, '#ffe2a6'); lt.box(c.x - w / 2 + .1, .4, c.z, .08, 2.4, d * .8, '#ffe2a6');
        b.cyl(c.x + w / 2 + 1.1, 0, c.z - s2 * (d / 2 + .7), .07, .07, 2.6, '#4c5866', 6); b.box(c.x + w / 2 + 1.1, 2.3, c.z - s2 * (d / 2 + .7), 1.1, 1.1, .12, '#0b4fc2'); }
      // 坡道口女兒牆
      for (const [a, c, z] of [[-59.4, -35, 26.1], [35, 59.4, -26.1]]) { for (const e of [-1, 1]) { b.box((a + c) / 2, 0, z + e * 3.55, c - a, 1, .4, '#f6f1e6'); b.box((a + c) / 2, 1, z + e * 3.55, c - a, .1, .5, '#4c5866'); } const x = a < 0 ? c : a; b.box(x, 0, z, .5, 1.4, 7.5, '#0b4fc2'); b.box(x, 1.4, z, .6, .1, 7.6, '#fff'); }
      // 燈、長椅
      const lamp = (x, z) => { b.cyl(x, 0, z, .09, .06, 4.2, '#4c5866', 6); b.box(x, 4.15, z, 1.1, .1, .3, '#4c5866'); lt.box(x, 4.06, z, .95, .09, .24, '#ffe9b8'); lt.add(new THREE.CircleGeometry(3, 20).rotateX(-Math.PI / 2), '#b0955a', x, .05, z, 0, (a, b2, c) => Math.hypot(a - x, c - z) < .1 ? 1 : 0); };
      for (const [x, z] of [[-50, 3.2], [-38, 3.2], [-26, 3.2], [26, 3.2], [38, 3.2], [50, 3.2], [-44, -3.2], [-32, -3.2], [-20, -3.2], [20, -3.2], [32, -3.2], [44, -3.2], [3, -30], [3, -21], [-3, 30], [-3, 21]]) lamp(x, z);
      for (const x of [-47, -35, -23, 23, 35, 47]) for (const e of [-1, 1]) { b.box(x, .38, e * 3, 1.9, .1, .55, '#b0763f'); b.box(x, .5, e * 3.28, 1.9, .5, .07, '#b0763f'); b.box(x - .7, 0, e * 3, .1, .4, .5, '#4c5866'); b.box(x + .7, 0, e * 3, .1, .4, .5, '#4c5866'); }
      // 櫻花排在兩側，其餘是綠樹
      const block = (x, z) => { if (Math.hypot(x, z) < 18.6 || Math.abs(z) < 4.6 || Math.abs(x) < 3.2) return true; for (const c of Object.values(Plan.CORES)) if (Math.abs(x - c.x) < c.w / 2 + 3.2 && Math.abs(z - c.z) < c.d / 2 + 3.2) return true; if (Math.abs(Math.abs(x) - 16) < 3 && Math.abs(z) > 15) return true; return (x < -33 && Math.abs(z - 26.1) < 5.6) || (x > 33 && Math.abs(z + 26.1) < 5.6) || Math.abs(Math.abs(x) - 57) < 2.4; };
      const put = (x, z, sc, pink) => { if (block(x, z)) return; b.cyl(x, 0, z, .22 * sc, .12 * sc, 2.6 * sc, '#6a4636', 6); trees.push([x, 2.5 * sc, z, sc, pink, 'park']); };
      for (let x = -52; x <= 52; x += 5.3) for (const z of [-33, -21.5, 21.5, 33]) put(x + (rnd() - .5) * 1.2, z + (rnd() - .5) * 1.2, .95 + rnd() * .35, 1);
      for (let i = 0; i < 26; i++) put((rnd() - .5) * 96, (rnd() < .5 ? -1 : 1) * (8 + rnd() * 9), .85 + rnd() * .6, 0);
      b.mesh('park', lam()); g.mesh('park', glassM(), false); lt.mesh('park', glow({ blending: THREE.AdditiveBlending, depthWrite: false }), false, false);
    },
    // ---- 城市 ----
    () => {
      const X0 = CX0, Z0 = CZ0, W = CX1 - CX0, D = CZ1 - CZ0, px = phone ? 6.4 : 10.4, s = rectShape(X0, Z0, CX1, CZ1, 10), h = new THREE.Path(); h.moveTo(-60, 36); h.lineTo(60, 36); h.lineTo(60, -36); h.lineTo(-60, -36); s.holes.push(h);
      plate('city', s, tex(Math.round(W * px), Math.round(D * px), c => {
        c.setTransform(px, 0, 0, px, -X0 * px, -Z0 * px); const r = Plan.rnd(9); c.fillStyle = '#e4ddcf'; c.fillRect(X0, Z0, W, D);
        c.strokeStyle = 'rgba(140,125,100,.2)'; c.lineWidth = .06; for (let x = X0; x < CX1; x += 1.6) { c.beginPath(); c.moveTo(x, Z0); c.lineTo(x, CZ1); c.stroke(); } for (let z = Z0; z < CZ1; z += 1.6) { c.beginPath(); c.moveTo(X0, z); c.lineTo(CX1, z); c.stroke(); }
        const lawn = (x, z, w, d) => { c.fillStyle = '#97c069'; c.beginPath(); c.rect(x, z, w, d); c.fill(); for (let i = 0; i < w * d * .8; i++) { c.fillStyle = r() < .5 ? 'rgba(50,105,45,.18)' : 'rgba(235,245,170,.16)'; c.fillRect(x + r() * w, z + r() * d, .4, .3); } };
        const road = '#66707d'; c.fillStyle = '#cfc7b6'; for (const [x, w] of VRD) c.fillRect(x - w / 2 - .5, Z0, w + 1, D); for (const [z, w, a, e] of HRD) c.fillRect(a, z - w / 2 - .5, e - a, w + 1);
        // 府會園道與南北大草坪
        for (const e of [-1, 1]) { const y = (a, d) => e > 0 ? a : -a - d; c.fillStyle = '#cfc7b6'; c.fillRect(-28, y(38.5, 28), 56, 28); c.fillStyle = road; c.fillRect(-27.5, y(39, 27), 55, 27); c.fillStyle = '#efe6d3'; c.beginPath(); c.roundRect(-22, y(36, 24.6), 44, 24.6, 3); c.fill(); lawn(-20.4, y(37.4, 21.6), 40.8, 21.6); c.fillStyle = '#efe6d3'; c.fillRect(-1.5, y(36, 24), 3, 24); c.fillStyle = '#fff'; for (let q = -4; q < 4.4; q += 1.3) c.fillRect(q - .35, y(61, 4.6), .7, 4.6); for (const k of [-1, 1]) for (let z = 41; z < 58; z += 4) c.fillRect(k * 24.8 - .07, y(z, 2), .15, 2); }
        c.fillStyle = road; for (const [x, w] of VRD) c.fillRect(x - w / 2, Z0, w, D); for (const [z, w, a, e] of HRD) c.fillRect(a, z - w / 2, e - a, w);
        for (let i = 0; i < 11000; i++) { const v = r() < .5; c.fillStyle = r() < .5 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.07)'; if (v) { const [a, w] = pick(VRD); c.fillRect(a + (r() - .5) * w, Z0 + r() * D, .3, .8); } else { const [a, w, m, n] = pick(HRD); c.fillRect(m + r() * (n - m), a + (r() - .5) * w, .8, .3); } }
        for (const [x, w] of VRD) for (let z = Z0; z < CZ1; z += 4) { if (crossZ(x).some(q => Math.abs(z + 1 - q[0]) < q[1] / 2 + 5)) continue; c.fillStyle = '#ffd23e'; c.fillRect(x - .22, z, .14, 4); c.fillRect(x + .08, z, .14, 4); c.fillStyle = '#fff'; for (const e of [-1, 1]) c.fillRect(x + e * w / 4 - .07, z, .15, 2); }
        for (const [z, w, a, n] of HRD) for (let x = a; x < n; x += 4) { if (VRD.some(q => Math.abs(x + 1 - q[0]) < q[1] / 2 + 5)) continue; c.fillStyle = '#ffd23e'; c.fillRect(x, z - .22, 4, .14); c.fillRect(x, z + .08, 4, .14); c.fillStyle = '#fff'; for (const e of w > 11 ? [-1, 1] : []) c.fillRect(x, z + e * w / 4 - .07, 2, .15); }
        for (let x = X0; x < CX1; x += 1) { if (VRD.some(q => Math.abs(x - q[0]) < q[1] / 2 + 6)) continue; for (const e of [-1, 1]) { c.fillStyle = '#7fae5c'; c.fillRect(x, 136 + e * 4.2 - .6, 1.02, 1.2); } }
        c.fillStyle = '#fff'; for (const [x, w] of VRD) for (const [z, d] of crossZ(x)) for (const e of [-1, 1]) { for (let q = -w / 2 + .8; q < w / 2 - .4; q += 1.3) c.fillRect(x + q, z + e * (d / 2 + 2.6) - 1.4, .7, 2.8); for (let q = -d / 2 + .8; q < d / 2 - .4; q += 1.3) if (inH(x + e * (w / 2 + 3), HRD.find(k => k[0] === z && inH(x, k)))) c.fillRect(x + e * (w / 2 + 2.6) - 1.4, z + q, 2.8, .7); c.fillRect(e < 0 ? x : x - w / 2, z + e * (d / 2 + 5), w / 2, .4); }
        for (const [x, w] of VRD) for (let q = -w / 2 + .8; q < w / 2 - .4; q += 1.3) c.fillRect(x + q, -1.6, .7, 3.2);
        // 夏綠地公園
        lawn(79, -37, 66, 74); c.fillStyle = '#efe6d3'; c.fillRect(79, -2.2, 66, 4.4); c.strokeStyle = '#efe6d3'; c.lineWidth = 2.2; for (const e of [-1, 1]) { c.beginPath(); c.moveTo(79, e * 30); c.bezierCurveTo(98, e * 6, 126, e * 44, 145, e * 12); c.stroke(); } c.beginPath(); c.arc(112, 0, 7.5, 0, 7); c.fill(); c.fillStyle = '#97c069'; c.beginPath(); c.arc(112, 0, 4, 0, 7); c.fill();
        // 市政府前後廣場、市議會南側花圃
        c.fillStyle = '#d9d3c6'; c.fillRect(-24, 67, 48, 9); c.fillRect(-26, 93, 52, 32); c.strokeStyle = 'rgba(110,100,85,.35)'; c.lineWidth = .16; for (let x = -26; x <= 26; x += 5.2) { c.beginPath(); c.moveTo(x, 93); c.lineTo(x, 125); c.stroke(); } for (let z = 93; z <= 125; z += 5.3) { c.beginPath(); c.moveTo(-26, z); c.lineTo(26, z); c.stroke(); } lawn(-58, 94, 28, 29); lawn(30, 94, 28, 29); lawn(-58, 67, 30, 7); lawn(28, 67, 30, 7);
        c.fillStyle = '#d9d3c6'; c.fillRect(-28, -105, 56, 18); c.save(); c.translate(0, -96); for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); c.fillStyle = i % 2 ? '#6fa14f' : '#86b85e'; c.beginPath(); c.moveTo(1.6, 0); c.lineTo(4.4, -1.7); c.lineTo(8, 0); c.lineTo(4.4, 1.7); c.fill(); } c.fillStyle = '#e7b93f'; c.beginPath(); c.arc(0, 0, 1.3, 0, 7); c.fill(); c.restore(); lawn(-38, -104, 8, 16); lawn(30, -104, 8, 16);
        c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(255,255,255,.95)'; const w = (s2, x, z, rot, f = 4) => { c.save(); c.translate(x, z); c.rotate(rot); c.font = `800 ${f}px "Chiron GoRound TC","Noto Sans TC",sans-serif`; c.fillText(s2, 0, 0); c.restore(); }, U = Math.PI, V2 = Math.PI / 2;
        w('文心路', -73.4, -8, V2, 5); w('惠中路', 66.6, 12, V2, 5); w('惠來路', 149.3, 24, V2, 4); for (const x of [-46, 46, 112]) { w('市政北三路', x, -46.4, U); w('市政北五路', x, 46.4, U); } w('府會園道', 14, 63.5, U, 3); w('府會園道', 14, -63.5, U, 3); w('市政北七路', 108, 78.2, U, 3.6); w('市政北一路', -34, -114.8, U, 4.4); w('市政北一路', 112, -114.8, U, 4.4); w('臺灣大道', 0, 136, U, 5.4); w('臺灣大道', 110, 136, U, 5.4);
        c.fillStyle = '#66707d'; c.fillRect(-64, 22.9, 4.2, 6.4); c.fillRect(59.8, -29.3, 4.2, 6.4); c.fillStyle = '#fff'; for (const [x, z] of [[-62, 26.1], [62, -26.1]]) { c.fillRect(x - .2, z - 3, .4, 6); }
      }), X0, Z0, W, D, 0, 2.4, '#c9bfa9', .95);
      const b = new B(), g = new B(), lt = new B();
      for (const [x0, z0, x1, z1] of [[-60, -36, 60, -36], [60, -36, 60, 36], [60, 36, -60, 36], [-60, 36, -60, -36]]) { b.quad([x0, -13, z0], [x1, -13, z1], [x1, -1, z1], [x0, -1, z0], '#c4c6c2'); b.quad([x0, -1, z0], [x1, -1, z1], [x1, 0, z1], [x0, 0, z0], '#efe7d6'); }
      const WL = ['#ffdf9a', '#ffd07a', '#fff0c8', '#ffe6b0'];
      // 樓體：玻璃量體、樓板、直向飾條、夜間亮窗
      function tower(x, z, w, d, h, o = {}) {
        const y0 = o.y || 0, fh = o.fh || 3.2, slab = o.slab || '#f3eee3', gc = o.gc || '#86aebf', fin = o.fin, ov = o.ov ?? .3; g.box(x, y0, z, w, h, d, gc);
        const n = Math.max(1, Math.round(h / fh)); for (let i = 0; i <= n; i++) b.box(x, y0 + i * h / n - (i ? .5 : 0), z, w + ov * 2, o.th || .7, d + ov * 2, slab);
        const nx = Math.max(2, Math.round(w / (o.bay || 3.4))), nz = Math.max(2, Math.round(d / (o.bay || 3.4))), fw = o.fw || .4;
        if (fin !== 0) { for (let i = 0; i <= nx; i++) for (const e of [-1, 1]) b.box(x - w / 2 + i * w / nx, y0, z + e * (d / 2 + ov * .5), fw, h, ov + .2, fin || slab); for (let i = 0; i <= nz; i++) for (const e of [-1, 1]) b.box(x + e * (w / 2 + ov * .5), y0, z - d / 2 + i * d / nz, ov + .2, h, fw, fin || slab); }
        const fy = h / n; for (let f = 0; f < n; f++) { for (let i = 0; i < nx; i++) for (const e of [-1, 1]) if (rnd() < (o.on || .4)) lt.box(x - w / 2 + (i + .5) * w / nx, y0 + f * fy + .3, z + e * (d / 2 + .03), w / nx - .5, fy - 1, .05, pick(WL)); for (let i = 0; i < nz; i++) for (const e of [-1, 1]) if (rnd() < (o.on || .4)) lt.box(x + e * (w / 2 + .03), y0 + f * fy + .3, z - d / 2 + (i + .5) * d / nz, .05, fy - 1, d / nz - .5, pick(WL)); }
        const ty = y0 + h + .2; b.box(x, ty, z, w + ov * 2, .7, d + ov * 2, slab); b.box(x, ty + .72, z, w - .6, .02, d - .6, o.roof || '#cfc8b8'); b.box(x + w * .18, ty + .6, z, w * .3, 1.8, d * .4, '#dcd6c8'); for (let i = 0; i < 3; i++) b.box(x - w * .3 + i * 2, ty + .6, z + d * .2, 1.2, .9, 1.2, '#a9b0b4');
      }
      // 市政府：惠中樓與文心樓一字排開，中間以集會堂和空橋相連，屋頂是太陽能板
      for (const e of [-1, 1]) { const o = { slab: '#f7f4ec', gc: '#6f9fb6', bay: 2.4, fw: .3, fh: 3.2 }, x = e * 31; tower(x, 80, 36, 7, 25, o); tower(x, 89, 36, 7, 25, o); g.box(x, .3, 84.5, 33, 24, 3, '#8fc0d2'); b.box(x, 24.6, 84.5, 34, .5, 3, '#e6e0d3'); for (let i = 0; i < 9; i++) for (const z of [80, 84.5, 89]) b.box(x - 15 + i * 3.4, 26.6, z, 3, .16, 3.4, '#2c4766', 0); }
      tower(0, 84.5, 25, 12, 11, { slab: '#ece6d8', gc: '#7ba7ba', bay: 2.6, fh: 3.6 }); for (const z of [80, 89]) { b.box(0, 18, z, 27, .8, 6, '#f7f4ec'); g.box(0, 18.8, z, 26, 5, 5, '#9cc6d6'); lt.box(0, 19.4, z, 25.6, 3.6, 4.7, '#ffe6b0'); b.box(0, 23.8, z, 27, .9, 6, '#f7f4ec'); } b.box(0, 0, 74.4, 40, .5, 4, '#f4eee1'); b.box(0, 6.4, 74.8, 24, .6, 4.4, '#fff'); for (let i = 0; i < 7; i++) b.box(-10.5 + i * 3.5, .4, 73.2, .45, 6, .45, '#fff');
      for (const e of [-1, 1]) { b.box(e * 7, 0, 112, .3, 11, .3, '#e8ebee'); b.box(e * 7 + 1.2, 9.4, 112, 2.1, 1.4, .08, e > 0 ? '#d8232a' : '#3f8fd0'); }
      // 市議會：面向大草坪的長條量體，挑高柱廊與深屋簷，南側有花圃
      { const cz = -79; tower(0, cz, 52, 11, 13, { slab: '#f3efe4', gc: '#7fb0c4', bay: 2.6, fh: 4.4, fw: .5 }); b.box(0, 14.6, cz + 1.2, 58, 1.3, 17, '#fffaf0'); b.box(0, 15.9, cz - .5, 30, 2.4, 8, '#efe8d9'); g.box(0, 16, cz + 3.9, 28, 1.9, .3, '#9cc6d6'); for (let i = 0; i < 15; i++) b.box(-26.6 + i * 3.8, 0, cz + 8.4, .8, 14.6, .8, '#fffaf0'); b.box(0, 0, cz + 8.6, 58, .5, 6, '#e9e2d2'); b.box(0, .5, cz + 7.6, 54, .4, 4, '#f4eee1'); lt.box(0, 1, cz + 5.7, 20, 5, .1, '#ffe6b0'); for (const e of [-1, 1]) tower(e * 23, cz - 9.5, 8, 9, 8, { slab: '#efe8d9', bay: 2.6 }); }
      // 大遠百：弧角玻璃與彩光立面，正面朝公園這側
      { const X = 100, Z = 105; tower(X, Z, 21, 26, 24, { slab: '#eceff0', gc: '#5f8aa5', bay: 5, ov: .25, fh: 4 }); const cx = X - 7, cz = Z - 15.5; g.add(new THREE.CylinderGeometry(6.5, 6.5, 27, 40), '#79b3cf', cx, 13.5, cz); for (let i = 0; i <= 9; i++) b.add(new THREE.CylinderGeometry(6.7, 6.7, .3, 40), '#fff', cx, i * 3, cz); b.cyl(cx, 27, cz, 7.2, 7.2, .8, '#fff', 40); for (let i = 0; i < 7; i++) for (let j = 0; j < 6; j++) { const c = pick(['#e8437a', '#f58b3c', '#ffc72c', '#3fa9e0', '#8a5bd0', '#fff']); b.box(X + 1.2 + i * 1.36, 6 + j * 2.5, Z - 13.4, 1.2, 2.3, .3, c); lt.box(X + 1.2 + i * 1.36, 6 + j * 2.5, Z - 13.6, 1.1, 2.2, .1, c); } b.box(X + 5, 0, Z - 14.5, 10, .3, 4, '#f4eee1'); b.box(X + 5, 4.6, Z - 15, 10.4, .5, 4.4, '#fff'); lt.box(X + 5, .4, Z - 13.4, 9.4, 4, .1, '#ffe6b0'); }
      // 新光三越：石材量體、退縮頂層、直向長窗
      { const X = 131, Z = 104; tower(X, Z, 21, 28, 27, { slab: '#e7d3b1', gc: '#58788a', fin: '#e7d3b1', bay: 2.1, fw: 1.1, fh: 9, th: 1.4, on: .7 }); tower(X, Z + 1, 15, 21, 9, { y: 28, slab: '#f0e2c8', gc: '#6f93a3', fin: '#f0e2c8', bay: 2.3, fw: .7 }); b.box(X, 0, Z - 16, 21.6, .4, 4.4, '#f4eee1'); b.box(X, 5, Z - 16, 22.4, .8, 4.4, '#b23a48'); lt.box(X, .5, Z - 14.3, 20, 4.2, .1, '#ffe6b0'); for (let i = 0; i < 6; i++) b.box(X - 8 + i * 3.2, .4, Z - 17.8, .45, 4.6, .45, '#e7d3b1'); }
      // 國家歌劇院：曲面開口的白牆
      { const cx = 181, w = 34, d = 42, h = 21; g.box(cx, .4, 0, w - 1.6, h - 1, d - 1.6, '#5f8497'); lt.box(cx, .8, 0, w - 1.4, h - 1.8, d - 1.4, '#ffd894');
        const face = (len, seed) => { const r = Plan.rnd(seed), s2 = new THREE.Shape(); s2.moveTo(-len / 2, 0); s2.lineTo(len / 2, 0); s2.lineTo(len / 2, h); s2.lineTo(-len / 2, h); const rows = [[.5, 7], [7.7, 13.6], [14.3, 20.2]], n = Math.round(len / 7);
          rows.forEach(([a, c], ri) => { const st = len / n, off = ri % 2 ? .5 : 0; for (let i = 0; i < n + (off ? -1 : 0); i++) { const x = -len / 2 + (i + .5 + off) * st, flip = (i + ri) % 2, wb = st * (flip ? .46 : .24) - .22, wt = st * (flip ? .22 : .46) - .22, p = new THREE.Path(), m = (a + c) / 2 + (r() - .5); p.moveTo(x - wb, a); p.bezierCurveTo(x - wb, m, x - wt, m, x - wt, c); p.lineTo(x + wt, c); p.bezierCurveTo(x + wt, m, x + wb, m, x + wb, a); s2.holes.push(p); } if (off) for (const e of [-1, 1]) { const x = e * (len / 2 - .5), p = new THREE.Path(); p.moveTo(x, a); p.lineTo(x - e * st * .34, a); p.bezierCurveTo(x - e * st * .3, (a + c) / 2, x - e * st * .1, (a + c) / 2, x - e * st * .12, c); p.lineTo(x, c); s2.holes.push(p); } });
          return new THREE.ExtrudeGeometry(s2, { depth: .9, bevelEnabled: false, curveSegments: 10 }); };
        const wht = '#fffdf8'; b.add(face(d, 3), wht, cx - w / 2 + .9, 0, 0, -Math.PI / 2); b.add(face(d, 5), wht, cx + w / 2 - .9, 0, 0, Math.PI / 2); b.add(face(w, 7), wht, cx, 0, d / 2 - .9); b.add(face(w, 8), wht, cx, 0, -d / 2 + .9, Math.PI);
        b.box(cx, h - .6, 0, w - .3, .6, d - .3, wht); b.box(cx, h, 0, w - 2, .06, d - 2, '#a5c77c'); for (const [x, z, r] of [[-8, -10, 4], [6, -4, 5.4], [-6, 8, 4.8], [9, 12, 3.4]]) { const L = [[r, 0], [r * .72, 1.4], [r * .66, 3], [r * .9, 4.6], [r * .8, 4.7], [0, 4.5]].map(q => new THREE.Vector2(...q)); b.add(new THREE.LatheGeometry(L, 28), wht, cx + x, h, z); }
        b.box(cx, 0, 0, w + 5, .3, d + 5, '#efe8da'); g.box(cx - w / 2 - 3.6, .1, 14, 2.6, .2, 12, '#8fd0e4'); g.box(cx - w / 2 - 3.6, .1, -14, 2.6, .2, 12, '#8fd0e4'); }
      // 周邊街屋：安靜的淺色量體
      const pale = ['#efe9dc', '#e9e4d8', '#f3eee4', '#e3ddcf', '#eae1d0'], gp = { bay: 3.6, fh: 3.8, fw: .9, th: 1.3, ov: .15 };
      for (const [x, z, w, d, h] of [[-89, -90, 16, 18, 15], [-108, -88, 14, 20, 20], [-90, -62, 16, 14, 12], [-108, -61, 14, 14, 17], [-90, -10, 17, 18, 26], [-109, -12, 13, 16, 19], [-90, 16, 17, 14, 18], [-109, 16, 14, 16, 34], [-90, 61, 17, 14, 22], [-109, 61, 14, 14, 30], [-90, 91, 17, 16, 28], [-109, 94, 14, 20, 21], [-90, 115, 17, 12, 17], [-44, 57, 24, 9, 13], [44, 57, 24, 9, 15], [-45, -57, 24, 9, 11], [45, -57, 24, 9, 9], [-49, -84, 16, 16, 15], [49, -84, 16, 16, 13], [88, -61, 16, 15, 14], [108, -61, 16, 15, 19], [131, -61, 18, 15, 13], [88, -88, 16, 18, 12], [110, -89, 18, 18, 16], [134, -88, 16, 18, 14], [88, 60, 16, 12, 17], [108, 60, 16, 12, 24], [131, 60, 18, 12, 19], [172, -58, 16, 16, 16], [196, -60, 18, 16, 22], [174, -88, 18, 18, 14], [198, -90, 16, 18, 18], [172, 56, 16, 14, 22], [196, 56, 18, 14, 28], [174, 102, 20, 20, 32], [200, 104, 14, 22, 24]]) tower(x, z, w, d, h, { ...gp, slab: pick(pale), gc: '#93aeb8', on: .32 });
      // 出入口：閘門、票亭、標誌
      for (const [x, z, e] of [[-61.4, 26.1, 1], [61.4, -26.1, -1]]) { b.box(x, 0, z - e * 3.9, 1, 1.5, .8, '#0b4fc2'); b.box(x, 1.5, z - e * 3.9, 1.1, .25, .9, '#ffc72c'); b.box(x, 0, z + e * 4.4, 1.8, 2.7, 1.6, '#f6f1e6'); g.box(x, 1.1, z + e * 4.4, 1.9, 1.1, 1.7, '#8fc3d6'); b.box(x, 2.7, z + e * 4.4, 2.3, .2, 2.1, '#0b4fc2'); for (const k of [-1, 1]) b.box(x - e * .2, 0, z + k * 5.9, .4, 5.6, .4, '#4c5866'); b.box(x - e * .2, 5.2, z, .5, .3, 12.2, '#4c5866');
        const T = tex(1024, 160, c => { c.fillStyle = '#0b4fc2'; c.fillRect(0, 0, 1024, 160); c.strokeStyle = '#fff'; c.lineWidth = 6; c.strokeRect(10, 10, 1004, 140); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.font = '900 120px Overpass,sans-serif'; c.fillText('P', 50, 90); c.font = '800 78px "Chiron GoRound TC","Noto Sans TC",sans-serif'; c.fillText('市政公園地下停車場', 160, 84); c.fillStyle = '#ffc72c'; c.fillText(e > 0 ? '入' : '出', 920, 84); });
        const m = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.8, .2), mat('city', new THREE.MeshBasicMaterial({ map: T, color: '#f4f4f4' }))); m.position.set(x - e * .2, 4.2, z); m.rotation.y = -Math.PI / 2; LAY.city.add(m);
        const arm = new THREE.Group(), a = new B(); for (let i = 0; i < 6; i++) a.box(0, -.08, e * (.6 + i * 1.02), .12, .16, 1.02, i % 2 ? '#fff' : '#d8232a'); const am = a.mesh('city', lam()); LAY.city.add(arm); arm.add(am); arm.position.set(x, 1.15, z - e * 3.9); arm.e = e; gates.push(arm); }
      // 行道樹、路燈、號誌
      const st = (x, z, k = 0) => { const sc = .8 + rnd() * .3; b.cyl(x, 0, z, .2, .12, 2.4 * sc, '#6a4636', 6); trees.push([x, 2.3 * sc, z, sc, k, 'city']); };
      const free = (x, z, m = 3) => !nearRoad(x, z, m) && x > CX0 + 3 && x < CX1 - 3 && z > CZ0 + 3 && z < CZ1 - 3;
      const nz2 = (x, z) => crossZ(x).some(q => Math.abs(z - q[0]) < q[1] / 2 + 4);
      for (let z = -100; z < 124; z += 7.4) { for (const x of [-79.6, 161.2]) if (!nz2(x, z)) st(x, z); if (!nz2(79.4, z) && Math.abs(z) > 38) st(79.2, z); if (Math.abs(z) > 38) { if (!nz2(60, z)) st(60.4, z); if (!nz2(-60, z)) st(-60.4, z); } if (!nz2(142, z) && Math.abs(z) > 38) st(144, z); }
      for (let x = -112; x < 210; x += 8.2) { if (VRD.some(q => Math.abs(x - q[0]) < 11)) continue; st(x, -103.6); if (Math.abs(x) > 27 || x > 60) st(x, 124.4); }
      for (const x of [-56, -48.6, -41.2, -33.8, 33.8, 41.2, 48.6, 56]) for (const z of [-51.4, 51.2]) st(x, z);
      for (const e of [-1, 1]) for (let z = 40; z < 58; z += 5.6) for (const k of [-1, 1]) st(k * 18.6, e * z, k > 0 && e > 0 ? 1 : 0);
      for (let i = 0; i < 70; i++) { const x = 81 + rnd() * 62, z = (rnd() < .5 ? -1 : 1) * (6 + rnd() * 29); if (Math.hypot(x - 112, z) > 10 && !trees.some(q => q[5] === 'city' && Math.hypot(q[0] - x, q[2] - z) < 4.2)) st(x, z, rnd() < .22 ? 1 : 0); }
      for (const e of [-1, 1]) for (let i = 0; i < 4; i++) for (const z of [98, 107, 116]) st(e * (33 + i * 7), z);
      for (const e of [-1, 1]) for (const z of [-103, -97, -91]) st(e * 34, z);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = sx * 70 - sx * 9, z = sz * 44 - sz * 7.6; b.cyl(x, 0, z, .14, .1, 6.2, '#4c5866', 8); b.box(x + sx * 2.6, 6, z, 5.4, .14, .14, '#4c5866'); b.box(x + sx * 5, 5.6, z, 2, .7, .4, '#20262e'); lt.box(x + sx * 4.4, 5.75, z - .23, .4, .4, .05, '#ff4a3d'); lt.box(x + sx * 5.6, 5.75, z - .23, .4, .4, .05, '#39e07c'); }
      b.mesh('city', lam()); g.mesh('city', glassM()); lt.mesh('city', glow(), false, false);
    },
    // ---- 樹冠、車、人 ----
    () => {
      const canopy = seed => { const r = Plan.rnd(seed), b = new B(); for (let i = 0; i < 10; i++) { const a = i * 2.4, d = i ? .75 + r() * .85 : 0, y = i ? .1 + r() * 1.5 : 1.1, s = i ? .8 + r() * .45 : 1.35, g = new THREE.IcosahedronGeometry(s, 1), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const v = V(p.getX(j), p.getY(j), p.getZ(j)), k = 1 + .13 * Math.sin(v.x * 7 + i) * Math.cos(v.z * 6 + v.y * 5); p.setXYZ(j, v.x * k, v.y * k * .86, v.z * k); } b.add(g, '#ffffff', Math.cos(a) * d, y, Math.sin(a) * d, 0, (x, yy, z) => clamp(.6 + (yy + .6) * .19, .55, 1.06)); } return b.geo(); };
      const inst = (k, geo, m, list, f, cast = true) => { if (!list.length) return; const I = new THREE.InstancedMesh(geo, mat(k, m), list.length); (INS[k] || (INS[k] = [])).push(I); list.forEach((q, i) => { f(q, i, I); }); I.castShadow = cast; I.receiveShadow = true; I.frustumCulled = false; LAY[k].add(I); return I; };
      const at = (I, i, x, y, z, ry, s = 1, sy = s) => I.setMatrixAt(i, M.compose(V(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), V(s, sy, s)));
      const geos = [canopy(11), canopy(29)], pink = ['#f8b3c9', '#fbc6d6', '#f39fba', '#fde0e8'], green = ['#6aa64f', '#7eb65a', '#5a9550', '#93c063'];
      for (const k of ['park', 'city', 'b2']) geos.forEach((g, gi) => inst(k, g, lam(), trees.filter((q, i) => q[5] === k && i % 2 === gi), (q, i, I) => { at(I, i, q[0], q[1], q[2], rnd() * 6, q[3] * (q[4] ? 1.05 : 1), q[3]); I.setColorAt(i, col(pick(q[4] ? pink : green))); }));
      // 車：車身（可換色）＋玻璃、輪、燈
      const car = kind => {
        const body = new B(), dk = new B(), top = kind ? 1.62 : 1.42, s = new THREE.Shape(); s.moveTo(-2.12, .34); s.lineTo(-2.2, .62); s.quadraticCurveTo(-2.2, .9, -1.95, kind ? 1 : .93); s.lineTo(.95, .97); s.quadraticCurveTo(1.9, .9, 2.12, .68); s.quadraticCurveTo(2.22, .5, 2.14, .32); s.lineTo(1.78, .32); s.absarc(1.36, .34, .42, 0, Math.PI, false); s.lineTo(-.94, .3); s.absarc(-1.36, .34, .42, 0, Math.PI, false); s.lineTo(-2.12, .34);
        const ex = (sh, w, bv) => { const g = new THREE.ExtrudeGeometry(sh, { depth: w - bv * 2, bevelThickness: bv, bevelSize: bv * .6, bevelSegments: 3, curveSegments: 9 }); g.translate(0, 0, -w / 2 + bv); g.rotateY(-Math.PI / 2); return g; };
        const poly = a => { const q = new THREE.Shape(); a.forEach((p, i) => i ? q.lineTo(...p) : q.moveTo(...p)); return q; };
        body.add(ex(s, 1.8, .14), '#fff'); const gx = kind ? [[-2, .95], [-1.78, top - .1], [.3, top - .08], [1.08, .95]] : [[-1.72, .92], [-1.08, top - .08], [.18, top - .06], [1.02, .95]]; dk.add(ex(poly(gx), 1.5, .16), '#1c2836');
        const rf = kind ? [[-1.76, top - .12], [.28, top - .1], [.16, top], [-1.62, top]] : [[-1.06, top - .1], [.16, top - .08], [.04, top], [-.92, top]]; body.add(ex(poly(rf), 1.4, .12), '#fff'); for (const e of [-1, 1]) { body.box(e * .755, .95, kind ? -.55 : -.45, .05, top - 1.03, .1, '#fff'); body.box(e * .98, .92, .72, .2, .16, .12, '#fff'); dk.box(e * .905, .62, -.05, .02, .03, 1.7, '#39424d'); }
        for (const x of [-.8, .8]) for (const z of [-1.36, 1.36]) { dk.add(new THREE.CylinderGeometry(.34, .34, .22, 18).rotateZ(Math.PI / 2), '#171b21', x, .34, z); dk.add(new THREE.CylinderGeometry(.21, .21, .24, 10).rotateZ(Math.PI / 2), '#c9d0d6', x, .34, z); }
        for (const e of [-1, 1]) { dk.box(e * .6, .58, 2.12, .42, .15, .16, '#f6fbff'); dk.box(e * .6, .7, -2.2, .42, .16, .12, '#c81e26'); dk.box(e * .6, .7, -2.21, .16, .16, .12, '#ff8b7a'); dk.box(e * .4, .27, -2.2, .16, .08, .14, '#9aa3ab'); } dk.box(0, .38, 2.16, .95, .16, .1, '#222a33'); dk.box(0, .44, 2.18, .5, .13, .1, '#fff'); dk.box(0, .5, -2.22, .56, .18, .1, '#fff'); dk.box(0, .55, -2.24, .4, .07, .1, '#11233f'); dk.box(0, .24, -2.14, 1.4, .14, .16, '#2a323c'); return [body.smooth().geo(), dk.smooth().geo()];
      };
      const G = [car(0), car(1)], paintM = () => std({ vertexColors: true, roughness: .26, metalness: .12, envMapIntensity: .62 }), darkM = () => std({ vertexColors: true, roughness: .2, metalness: .2, envMapIntensity: .7 });
      const shT = tex(64, 128, c => { c.translate(32, 64); c.scale(1, 2); const g = c.createRadialGradient(0, 0, 4, 0, 0, 31); g.addColorStop(0, 'rgba(12,20,34,.75)'); g.addColorStop(.6, 'rgba(12,20,34,.45)'); g.addColorStop(1, 'rgba(12,20,34,0)'); c.fillStyle = g; c.fillRect(-32, -32, 64, 64); }), shG = new THREE.PlaneGeometry(2.7, 5.6).rotateX(-Math.PI / 2), shM = () => new THREE.MeshBasicMaterial({ map: shT, transparent: true, depthWrite: false });
      const fleet = (k, list) => { INS[k] = []; [0, 1].forEach(v => { const L = list.filter(q => q.kind === v); inst(k, G[v][0], paintM(), L, (q, i, I) => { at(I, i, q.X, q.Y, q.Z, q.R); I.setColorAt(i, col(q.col)); }); inst(k, G[v][1], darkM(), L, (q, i, I) => at(I, i, q.X, q.Y, q.Z, q.R), false); }); const S = inst(k, shG, shM(), list, (q, i, I) => at(I, i, q.X, q.Y + .035, q.Z, q.R), false); S.receiveShadow = false; if (k !== 'city') list.forEach((q, i) => { const L = list.filter(o => o.kind === q.kind), n = L.indexOf(q), v = INS[k]; slot[k + q.id] = [[v[q.kind * 2], n], [v[q.kind * 2 + 1], n], [S, i]]; }); };
      for (const l of [1, 2]) fleet('b' + l, Plan.levels[l - 1].filter(q => q.full && q.id !== (l === 1 ? 'D-018' : '')).map(q => ({ ...q, X: q.x + q.j, Y: -6 * l, Z: q.z, R: (q.dir > 0) === q.back ? 0 : Math.PI })));
      { const L = [], c = ['#f4f6f8', '#c3c9d1', '#3b434f', '#a3222a', '#5b7f9b', '#ffc72c', '#8e97a3']; for (const [x, w] of VRD) for (let i = 0; i < 13; i++) { const e = rnd() < .5 ? -1 : 1, z = CZ0 + 8 + rnd() * (CZ1 - CZ0 - 16); if (crossZ(x).some(q => Math.abs(z - q[0]) < q[1] / 2 + 7) || Math.abs(z) < 5) continue; L.push({ X: x + e * w * .37 * (rnd() < .5 ? 1 : .36), Y: 0, Z: z, R: e > 0 ? Math.PI : 0, kind: rnd() < .5 ? 1 : 0, col: pick(c) }); } for (const [z, w, a, n] of HRD) for (let i = 0; i < (n - a) / 17; i++) { const e = rnd() < .5 ? -1 : 1, x = a + 5 + rnd() * (n - a - 10); if (VRD.some(q => Math.abs(x - q[0]) < 14)) continue; L.push({ X: x, Y: 0, Z: z + e * w * (w > 15 ? .36 : .27), R: e > 0 ? Math.PI / 2 : -Math.PI / 2, kind: rnd() < .5 ? 1 : 0, col: pick(c) }); }
        fleet('city', L.filter((q, i) => !L.some((p, j) => j < i && Math.hypot(p.X - q.X, p.Z - q.Z) < 6) && !(Math.abs(q.X + 66) < 5 && Math.abs(q.Z - 30) < 24) && !(Math.abs(q.X - 66) < 5 && Math.abs(q.Z + 14) < 26))); }
      // 機車
      { const b = new B(); b.box(0, .45, 0, .32, .32, 1.1, '#fff'); b.box(0, .75, -.25, .3, .14, .75, '#222a33'); b.box(0, .5, .62, .34, .6, .12, '#fff'); b.box(0, 1.08, .62, .7, .06, .08, '#222a33'); for (const z of [-.6, .72]) b.add(new THREE.CylinderGeometry(.24, .24, .12, 12).rotateZ(Math.PI / 2), '#171b21', 0, .24, z); const L = []; for (const [a, e, z] of [[-49, -21, 32.4], [21, 49, 32.4], [-49, -21, -32.4], [21, 49, -32.4]]) for (let x = a + .5; x < e; x += .95) for (const d of [-1.35, 1.35]) if (rnd() < .72) L.push([x, z + d]); inst('b1', b.geo(), lam(), L, (q, i, I) => { at(I, i, q[0], -6, q[1], q[1] % 1 > .5 ? 0 : Math.PI); I.setColorAt(i, col(pick(['#d8232a', '#f4f6f8', '#23456f', '#3b434f', '#5fb0a5', '#ffc72c']))); }); }
      // 人
      { const mk = () => { const b = new B(); b.add(new THREE.CapsuleGeometry(.2, .62, 3, 8), '#fff', 0, 1.08, 0); b.cyl(-.1, 0, 0, .09, .1, .75, '#4a5566', 6); b.cyl(.1, 0, 0, .09, .1, .75, '#4a5566', 6); b.add(new THREE.SphereGeometry(.17, 10, 8), '#f3cfae', 0, 1.7, 0); b.add(new THREE.SphereGeometry(.18, 10, 6, 0, 6.3, 0, 1.6), '#2b2320', 0, 1.73, -.02); return b.geo(); }, g = mk(), cs = ['#e2574c', '#ffc72c', '#0b4fc2', '#ffffff', '#5fb0a5', '#f39fba', '#8a5bd0'];
        const P = []; for (let i = 0; i < 46; i++) { const r = rnd(); if (r < .45) { const a = rnd() * 6.28, d = 9.6 + rnd() * 5.6; P.push([Math.cos(a) * d, Math.sin(a) * d]); } else if (r < .8) P.push([(rnd() < .5 ? -1 : 1) * (17 + rnd() * 38), (rnd() - .5) * 2.6]); else P.push([(rnd() - .5) * 2.4, (rnd() < .5 ? -1 : 1) * (17 + rnd() * 15)]); } inst('park', g, lam(), P, (q, i, I) => { at(I, i, q[0], .02, q[1], rnd() * 6, .95 + rnd() * .15); I.setColorAt(i, col(pick(cs))); });
        const C = []; for (let i = 0; i < 84; i++) C.push(pick([[-56 + rnd() * 112, -50.6], [-56 + rnd() * 112, 50.4], [81 + rnd() * 62, (rnd() - .5) * 3.4], [81 + rnd() * 60, 82.6 + rnd() * 1.6], [-22 + rnd() * 44, 96 + rnd() * 26], [-18 + rnd() * 36, 68 + rnd() * 4], [-1 + rnd() * 2, 38 + rnd() * 20], [-1 + rnd() * 2, -38 - rnd() * 20], [-20 + rnd() * 40, -88.5 - rnd() * 2], [160 + rnd() * 2.6, -20 + rnd() * 40]])); inst('city', g, lam(), C, (q, i, I) => { at(I, i, q[0], .02, q[1], rnd() * 6); I.setColorAt(i, col(pick(cs))); });
        walker = new THREE.Mesh(g, lam({ color: '#ffc72c' })); walker.scale.setScalar(1.7); walker.castShadow = true; scene.add(walker); }
      hero = new THREE.Group(); const hb = new THREE.Mesh(G[0][0], paintM()); hb.material.color.set('#ffb800'); hb.castShadow = true; const hd = new THREE.Mesh(G[0][1], darkM()), hs = new THREE.Mesh(shG, shM()); hs.position.y = .035; hero.add(hb, hd, hs); scene.add(hero);
    }];
    // 周邊方位照 Google 地圖：x 向右是惠中路（西北），z 向下（正）是市政府與臺灣大道（東北），z 向上（負）是市議會（西南）。方位照實，距離壓縮。
    // 直向 [x, 寬]；橫向 [z, 寬, 起, 迄]。北三路與北五路在大草坪兩側中斷，由府會園道環繞。
    const CX0 = -118, CX1 = 214, CZ0 = -124, CZ1 = 154, VRD = [[-70, 14], [70, 14], [152, 11]], HRD = [[-44, 10, CX0, -27], [-44, 10, 27, 157], [44, 10, CX0, -27], [44, 10, 27, 157], [76, 9, 77, CX1], [-112, 12, CX0, CX1], [136, 20, CX0, CX1]];
    const inH = (x, [, , a, b]) => x > a - 3 && x < b + 3, crossZ = x => HRD.filter(q => inH(x, q)), nearRoad = (x, z, m = 4) => VRD.some(([a, w]) => Math.abs(x - a) < w / 2 + m) || HRD.some(q => inH(x, q) && Math.abs(z - q[0]) < q[1] / 2 + m);
    const trees = [], gates = [], INS = {}, slot = {}; let hero, walker;

    // ---------- 路線 ----------
    function track(pts, r = 5) { // 圓角折線，回傳可用距離取樣的路徑
      const P = pts.map(p => p.length > 2 ? V(...p) : V(p[0], 0, p[1])), out = [P[0]];
      for (let i = 1; i < P.length; i++) { const a = out[out.length - 1], b = P[i], c = P[i + 1]; if (!c) { fill(a, b); break; } const l1 = P[i - 1].distanceTo(b), l2 = b.distanceTo(c), q = Math.min(r, l1 * .48, l2 * .48), s = b.clone().lerp(P[i - 1], q / l1), e = b.clone().lerp(c, q / l2); fill(a, s); for (let k = 1; k <= 10; k++) { const u = k / 10; out.push(s.clone().multiplyScalar((1 - u) ** 2).addScaledVector(b, 2 * u * (1 - u)).addScaledVector(e, u * u)); } }
      function fill(a, b) { const n = Math.max(1, Math.round(a.distanceTo(b) / 1.2)); for (let k = 1; k <= n; k++) out.push(a.clone().lerp(b, k / n)); }
      const S = [0]; for (let i = 1; i < out.length; i++) S.push(S[i - 1] + out[i].distanceTo(out[i - 1]));
      return { p: out, S, len: S[S.length - 1], at(d) { d = clamp(d, 0, this.len); let i = 1; while (i < S.length - 1 && S[i] < d) i++; const k = (d - S[i - 1]) / (S[i] - S[i - 1] || 1); return { pos: out[i - 1].clone().lerp(out[i], k), dir: out[i].clone().sub(out[i - 1]).normalize() }; } };
    }
    const chev = tex(64, 64, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64); c.strokeStyle = 'rgba(17,35,63,.8)'; c.lineWidth = 9; c.lineJoin = 'round'; c.beginPath(); c.moveTo(14, 40); c.lineTo(32, 22); c.lineTo(50, 40); c.stroke(); }); chev.wrapT = THREE.RepeatWrapping;
    function ribbon(parent, tr, w, color, y = .09) {
      const pos = [], uv = [], ix = []; tr.p.forEach((p, i) => { const a = tr.p[Math.max(0, i - 1)], b = tr.p[Math.min(tr.p.length - 1, i + 1)], d = V(b.x - a.x, 0, b.z - a.z).normalize(); pos.push(p.x - d.z * -w / 2, p.y + y, p.z + d.x * -w / 2, p.x + d.z * -w / 2, p.y + y, p.z - d.x * -w / 2); uv.push(0, tr.S[i] / w / 1.5, 1, tr.S[i] / w / 1.5); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: chev, color, side: THREE.DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); m.renderOrder = 2; parent.add(m); return m;
    }
    const drop = m => { if (m) { m.parent?.remove(m); m.geometry.dispose(); m.material.dispose(); } };

    const d18 = Plan.stall(1, 'D-018'), rin = Plan.route(1, [-26, 26.1], [d18.x, d18.a]).map(p => [p[0], -6, p[1]]), rout = Plan.route(1, [d18.x, d18.a], [26, -26.1]).map(p => [p[0], -6, p[1]]);
    let inT, outT, walkT, rampS, rIn, rOut, rWalk;
    function setDest(i) { dest = i; walkT = track(DEST[i].p, 4); drop(rWalk); rWalk = ribbon(scene, walkT, 1.5, '#ffc72c', .3); }

    // ---------- 光束 ----------
    // 四種光：貼地路徑、空中弧線、立柱、地面光環。都用加色混合，燈暗下來才看得清楚。
    const clock = { value: 0 }, VS = 'varying vec2 u;varying vec3 n,v;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}', FH = 'uniform vec3 c;uniform float a,g,T,L;varying vec2 u;varying vec3 n,v;\n';
    const light = (fs, c, a, L = 1, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FH + 'void main(){' + fs + '}', uniforms: { c: { value: new THREE.Color(c) }, a: { value: a }, g: { value: 1 }, T: clock, L: { value: L } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, ...o });
    const PATH = 'float x=abs(u.x-.5)*2.,q=u.y*L;if(u.y>g)discard;float k=smoothstep(.34,.2,x),h=pow(1.-x,2.2);float w=fract((q-T*7.)/7.);float s=pow(w,5.)*k;float ar=smoothstep(.07,.03,abs(fract((q-x*1.1-T*3.)/2.2)-.5)-.09)*k;float tip=exp(-abs(u.y-g)*L*.5)*step(g,.999);gl_FragColor=vec4(mix(c,vec3(1.),clamp(s*.8+k*.12+tip,0.,1.)),(h*.42+k*.42+s*.8-ar*.3*k+tip*h)*a);';
    const ARC = 'if(u.x>g)discard;float f=pow(abs(dot(normalize(n),normalize(v))),1.5);float w=fract((u.x*L-T*11.)/16.);float s=pow(w,9.);float tip=exp(-(g-u.x)*L*.35)*step(g,.999);gl_FragColor=vec4(mix(c,vec3(1.),clamp(s*.7+tip,0.,1.)),f*(.42+s*.9+tip)*a*smoothstep(0.,.03,u.x));';
    const COL = 'float f=pow(abs(dot(normalize(n),normalize(v))),1.7),y=1.-u.y;float up=fract(u.y*2.2-T*.5);gl_FragColor=vec4(mix(c,vec3(1.),y*y*.35),f*(pow(y,1.5)*.85+pow(up,8.)*.16*y)*a*g);';
    const RING = 'float r=length(u-.5)*2.;if(r>1.)discard;float w=fract(T*.42);float e=smoothstep(.09,0.,abs(r-w))*(1.-w),e2=smoothstep(.05,0.,abs(r-fract(w+.5)))*(1.-fract(w+.5));gl_FragColor=vec4(c,(exp(-r*r*5.)*.75+e*.9+e2*.7)*(1.-r*r)*a*g);';
    const put = (par, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.renderOrder = 5; o.frustumCulled = false; par.add(o); return o; };
    const pillar = (par, x, y, z, r0, r1, h, c, a) => put(par, new THREE.CylinderGeometry(r1, r0, h, 40, 1, true).translate(0, h / 2, 0), light(COL, c, a), x, y, z);
    const halo = (par, x, y, z, r, c, a) => put(par, new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), light(RING, c, a, 1, { depthTest: false }), x, y, z);
    function lane(par, tr, w, c, a, y = .16) {
      const pos = [], uv = [], ix = [], nn = []; tr.p.forEach((p, i) => { const s = tr.p[Math.max(0, i - 1)], b = tr.p[Math.min(tr.p.length - 1, i + 1)], d = V(b.x - s.x, 0, b.z - s.z).normalize(); pos.push(p.x + d.z * w / 2, p.y + y, p.z - d.x * w / 2, p.x - d.z * w / 2, p.y + y, p.z + d.x * w / 2); nn.push(0, 1, 0, 0, 1, 0); uv.push(0, tr.S[i] / tr.len, 1, tr.S[i] / tr.len); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return put(par, g, light(PATH, c, a, tr.len));
    }
    function arc(par, a, b, r, c, al) { const d = a.distanceTo(b), m = a.clone().lerp(b, .5); m.y = Math.max(a.y, b.y) + 3 + d * .16; const q = new THREE.QuadraticBezierCurve3(a, m, b); return put(par, new THREE.TubeGeometry(q, 40, r, 8), light(ARC, c, al, q.getLength())); }
    const lamps = [0, 1].map(() => { const p = new THREE.PointLight('#ffc860', 0, 26, 1.6); scene.add(p); return p; });
    let BM = null, hid = null; const GOLD = '#ffbe2e', SKY = '#4f9dff', MINT = '#48e0b0';
    const hide = (key, off) => { for (const [I, n] of slot[key] || []) { if (off) { I.getMatrixAt(n, M); (I.keep || (I.keep = {}))[n] = M.clone(); I.setMatrixAt(n, M.makeScale(0, 0, 0)); } else if (I.keep?.[n]) I.setMatrixAt(n, I.keep[n]); I.instanceMatrix.needsUpdate = true; } };
    // o = { l, s, name, halls, others, sel, fac }。同一組結果只建一次。
    function beams(o) {
      const key = [o.l, o.s.id, o.name, o.sel, o.fac].join(); if (BM?.key === key) return BM; if (BM) for (const g of [BM.g, BM.up]) { g.parent.remove(g); g.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } }); }
      if (hid) hide(hid, 0); hid = 'b' + o.l + o.s.id; hide(hid, 1);
      const g = new THREE.Group(), up = new THREE.Group(), y = -6 * o.l, far = o.halls[o.halls.length - 1].d, sel = o.halls.find(h => h.k === o.sel) || o.halls[0]; LAY['b' + o.l].add(g); scene.add(up);
      const from = V(o.s.x, y + 2.2, o.s.z), rows = [];
      o.halls.forEach((h, i) => { const on = h === sel, k = 1 - h.d / far; const c = on ? GOLD : SKY, a = on ? 1 : .34 + k * .5; rows.push({ h, on, i, c: pillar(g, h.x, y + (o.l === 1 ? 4.6 : 4.8), h.z, on ? 2.3 : 1.7, on ? 2.9 : 2, on ? 17 : 5 + k * 7, c, on ? .95 : a), r: arc(g, from, V(h.x, y + 5.2, h.z), on ? .5 : .2 + k * .16, c, on ? 1 : a * 1.15) }); });
      if (o.fac) o.others.filter(q => q.l === o.l).forEach((h, j) => rows.push({ h, i: 3 + j, c: halo(g, h.p[0][0], y + 2.9, h.p[0][1], 3, MINT, .7), r: arc(g, from, V(h.x, y + 2.6, h.z), .2, MINT, .7) }));
      const tr = track(sel.p.map(p => [p[0], y, p[1]]), 2.5), path = lane(g, tr, 3.4, GOLD, 1);
      const car = [pillar(g, o.s.x, y + .1, o.s.z, 2.2, 4.4, 30, GOLD, .8), pillar(g, o.s.x, y + .1, o.s.z, .5, .7, 34, '#fff0c0', .9), halo(g, o.s.x, y + .22, o.s.z, 7.5, GOLD, .95)];
      const kiosk = [pillar(up, sel.x, 0, sel.z, 3.6, 4.8, 34, GOLD, .75), pillar(up, sel.x, 0, sel.z, .7, .9, 38, '#fff0c0', .9), halo(up, sel.x, .3, sel.z, 10, GOLD, 1)], drop2 = pillar(up, sel.x, y, sel.z, 2.6, 2.6, -y + 8, GOLD, .7);
      for (const r of rows) { r.a0 = r.r.material.uniforms.a.value; r.b0 = r.c.material.uniforms.a.value; } for (const m of car) m.a0 = m.material.uniforms.a.value;
      return BM = { ak: 1, key, o, g, up, rows, tr, path, car, kiosk, drop2, sel, y, l: o.l, s: o.s, walk: clamp(tr.len / 7, 3.6, 9) };
    }

    // ---------- 標籤 ----------
    let pins = [], pinKey = '';
    const LAND = { hall: ['市政府', 0, 32, 84], council: ['市議會', 0, 21, -80], top: ['大遠百', 98, 27, 90], shin: ['新光三越', 131, 38, 91], opera: ['國家歌劇院', 181, 28, 0], summer: ['夏綠地公園', 112, 5, 0], park: ['市政公園', 0, 5, 0] };
    function setPins(key, list) { if (key === pinKey) return; pinKey = key; pins = list; $('pins').innerHTML = list.map(p => `<span class="pin ${p.c || ''}"></span>`).join(''); [...$('pins').children].forEach((e, i) => { e.textContent = list[i].n; list[i].e = e; list[i].w = e.offsetWidth; }); }
    const tmp = V(0, 0, 0), north = $('north');
    // 指北針：北方在模型裡是 (0.515, 0.857)
    const compass = () => { cam.getWorldDirection(tmp); const f = Math.hypot(tmp.x, tmp.z) > .02 ? [tmp.x, tmp.z] : [cam.matrixWorld.elements[4], cam.matrixWorld.elements[6]]; north.style.transform = `rotate(${(Math.atan2(-.515 * f[1] + .857 * f[0], .515 * f[0] + .857 * f[1]) * 180 / Math.PI).toFixed(1)}deg)`; };
    function placePins(w, h) { compass(); const used = []; for (const p of pins) { tmp.set(p.p[0], p.p[1] + (p.g ? p.g.position.y : 0), p.p[2]).project(cam); let ok = tmp.z < 1, y = (1 - tmp.y) / 2 * h; const x = clamp((tmp.x + 1) / 2 * w, p.w / 2 + 6, w - p.w / 2 - (!wide() && y < 262 ? 68 : 6)); if (y < topPad + (p.c === 'lvl' ? 20 : 48) || y > h || Math.abs(tmp.x) > 1.02) ok = false; const hit = () => used.find(q => Math.abs(q[0] - x) < (q[2] + p.w) / 2 + 3 && Math.abs(q[1] - y) < (q[3] || p.c === 'on big' ? 40 : 30)); if (ok && hit()) { if (p.c === 'on') y = hit()[1] + 42; if (hit()) ok = false; } if (ok) used.push([x, y, p.w, p.c === 'on big']); p.e.style.visibility = ok ? '' : 'hidden'; p.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-${p.c === 'lvl' ? 50 : 100}%)` + (p.c === 'lvl' ? '' : ' translateY(-14px)'); } }
    const corePins = (l, pick2) => Object.entries(Plan.CORES).map(([n, c]) => ({ n, c: 'core' + (n === pick2 ? ' on' : ''), p: [c.x, -6 * l + 5, c.z], g: LAY['b' + l], k: n === pick2 ? 0 : 1 })).sort((a, b) => a.k - b.k);
    const landPins = on => { const o = Object.entries(LAND).map(([k, v]) => ({ n: v[0], c: k === on ? 'on' : '', p: v.slice(1), k: k === on ? 0 : 1 })); return o.sort((a, b) => a.k - b.k); };

    // ---------- 鏡頭 ----------
    const ctl = new THREE.OrbitControls(cam, canvas); Object.assign(ctl, { enableDamping: true, dampingFactor: .09, maxPolarAngle: 1.5, minDistance: 14, maxDistance: 420, rotateSpeed: .6, enableZoom: false, enablePan: false }); canvas.style.touchAction = '';
    App.mode = f => { ctl.enableZoom = f; ctl.enablePan = f; canvas.style.touchAction = f ? 'none' : 'pan-y'; }; App.mode(view.classList.contains('full'));
    ctl.addEventListener('start', () => { free = true; if (playing) { playing = false; ui(); } wake(240); }); ctl.addEventListener('change', () => wake(30));
    canvas.addEventListener('keydown', e => { const k = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.08], ArrowDown: [0, .08] }[e.key]; if (!k) return; e.preventDefault(); free = true; playing = false; const s = new THREE.Spherical().setFromVector3(cam.position.clone().sub(ctl.target)); s.theta += k[0]; s.phi = clamp(s.phi + k[1], .05, 1.5); cam.position.setFromSpherical(s).add(ctl.target); ui(); wake(40); });
    let W = 1, H = 1, asp = 1, topPad = 0; const wide = () => innerWidth >= 900;
    const ro = new ResizeObserver(() => { W = view.clientWidth; H = view.clientHeight; asp = W / H; R.setSize(W, H, false); cam.aspect = asp; off(); wake(10); });
    const intro = document.querySelector('.intro'), off = () => { topPad = wide() ? intro.offsetTop + (finder || !stage.classList.contains('quiet') ? (finder ? 0 : intro.offsetHeight) : 0) : 0; cam.setViewOffset(W, H, asp < 1 ? W * .06 : 0, -topPad * (finder || stage.classList.contains('quiet') ? .5 : .74), W, H); cam.updateProjectionMatrix(); };
    const fit = () => asp < 1.5 ? Math.pow(1.5 / asp, .8) : 1;
    const orb = (tx, ty, tz, az, el, d) => { const k = d * fit(), a = az * Math.PI / 180, e = el * Math.PI / 180; return { t: V(tx, ty, tz), p: V(tx + Math.sin(a) * Math.cos(e) * k, ty + Math.sin(e) * k, tz + Math.cos(a) * Math.cos(e) * k), k: 2.6 }; };
    const chase = (tr, d, back = 11, up = 3.1) => { const a = tr.at(d - back), c = tr.at(d + 7), h = tr.at(d); return { p: a.pos.clone().add(V(0, up, 0)).addScaledVector(a.dir, d < back ? d - back : 0), t: c.pos.clone().lerp(h.pos, .35).add(V(0, 1.2, 0)), k: 9 }; };
    const T = { py: 0, pa: 1, b1y: 0, b1a: 1, b2y: 0, b2a: 1, ca: 1, ins: 0, dm: 0, nt: night ? 1 : 0 }, C = { ...T }; let shot, snap = true, lastSh = '', cutCh = -1;

    function apply() {
      const q = Math.min(t, END - .001), i = chOf(q), k = (q - CH[i][1]) / ((CH[i + 1]?.[1] ?? END) - CH[i][1]);
      Object.assign(T, { py: 0, pa: 1, b1y: 0, b1a: 1, b2y: 0, b2a: 1, ca: 1, ins: 0, dm: 0, nt: night ? 1 : 0 });
      let sg = null; const vis = { rIn: 0, rOut: 0, rWalk: 0, bm: 0, up: 0, walker: 0, blink: 0 };
      hero.position.set(d18.x, -6, d18.z); hero.rotation.y = 0; let on = 'b1', gate = [0, 0];
      const drive = (tr, d) => { const h = tr.at(d), a = tr.at(d - 1.4).pos, b = tr.at(d + 1.4).pos, v = b.sub(a); hero.position.copy(h.pos); hero.rotation.set(-Math.atan2(v.y, Math.hypot(v.x, v.z)), Math.atan2(v.x, v.z), 0, 'YXZ'); };
      if (finder && App.hit) {
        const B2 = beams(App.hit), { s, l, y, sel, tr } = B2, L = LAY['b' + l], f = fT, G0 = 3.1, G1 = 5.6, G2 = 7.7, G3 = G2 + B2.walk, G4 = G3 + 2.6, AK = f < G0 || f >= G4 || calm ? 1 : f < G2 ? .3 : f < G3 ? .3 : .1; aim = AK;
        Object.assign(T, { pa: 0, py: 14, ca: 0, dm: 1 }); vis.bm = 1; hero.position.set(s.x, y, s.z); hero.rotation.y = (s.dir > 0) === s.back ? 0 : Math.PI; hero.on = 'b' + l; if (l === 2) { T.b1a = 0; T.b1y = 8; }
        const walkAt = d => { const h = tr.at(d); walker.position.copy(h.pos); walker.rotation.y = Math.atan2(h.dir.x, h.dir.z); vis.walker = 1; return h.pos; };
        for (const r of B2.rows) { const q = ease((f - .25 - r.i * .2) / .9); r.r.material.uniforms.g.value = q; r.c.material.uniforms.g.value = ease((q - .7) / .3); r.q = q; }
        B2.path.material.uniforms.g.value = f < G2 - .2 ? 0 : clamp((f - G2 + .2) / (B2.walk * .55)); const all = f >= G4 || calm;
        const whole = k2 => { const az = mix(-13, 5, k2); return orb(clamp(s.x * .12, -5, 5), y + 1, asp < 1 ? 0 : 1.5, az, asp < 1 ? 58 : 48, asp < 1 ? 128 : asp < 1.55 ? 138 : 128); };
        const pins2 = [{ n: App.hit.name, c: 'on big', p: [s.x, y + 15, s.z], g: L }, ...B2.rows.filter(r => r.q > .85 || all).sort((a, b) => a.h.d - b.h.d).map(r => ({ n: `${r.h.t === 'hall' ? r.h.k : r.h.n} ${Math.round(r.h.d)} 公尺`, c: r.on ? 'on' : r.h.t === 'hall' ? 'core' : 'fac', p: [r.h.x, y + (r.h.t === 'hall' ? 6 : 3.4), r.h.z], g: L, k: r.on ? 0 : 1 }))].sort((a, b) => (a.k || 0) - (b.k || 0));
        const pk = 'fd' + B2.key;
        if (all) { shot = whole(1); setPins(pk + 'all', pins2); vis.blink = 1; for (const r of B2.rows) { r.r.material.uniforms.g.value = r.c.material.uniforms.g.value = 1; } B2.path.material.uniforms.g.value = 1; const u = calm ? 1 : ((f - G4) % (B2.walk + 2)) / B2.walk; walkAt(tr.len * clamp(u)); }
        else if (f < G0) { shot = whole(f / G0 * .8); setPins(pk + pins2.length, pins2); vis.blink = 1; }
        else if (f < G1) { const k2 = (f - G0) / (G1 - G0); Object.assign(T, { pa: 1, py: 0, ca: 1, dm: 0, nt: 1, b1a: 1, b1y: 0 }); vis.bm = 0; vis.up = 1; const s2 = Math.sign(sel.z); const nr = sel.z > 20; shot = orb(sel.x, 3, sel.z, (sel.x > 0 ? -24 : 24) + k2 * 6, nr ? 40 : 27, nr ? 46 : 62); walker.position.set(sel.x, .2, sel.z - s2 * mix(13, 3, ease(k2))); walker.rotation.y = s2 > 0 ? 0 : Math.PI; vis.walker = 1; setPins(pk + 'gd', [{ n: sel.k + ' 梯廳', c: 'on big', p: [sel.x, 5.5, sel.z] }]); sg = ['x', `從 ${sel.k} 梯廳下去`, `${sel.lift ? '有電梯' : '走樓梯'}，到 B${l}`]; B2.path.material.uniforms.g.value = 0; }
        else if (f < G2) { const k2 = ease((f - G1) / (G2 - G1)); vis.up = 2; shot = orb(sel.x, mix(0, y, k2), sel.z, sel.x > 0 ? -18 : 18, 40, 52); walker.position.set(sel.x, mix(.2, y, k2), sel.z); vis.walker = 1; setPins(pk + 'dn', [{ n: sel.k + ' 梯廳', c: 'on big', p: [sel.x, y + 6, sel.z], g: L }]); sg = ['x', `下到 B${l}`, `出 ${sel.k} 梯廳，跟著光走`]; }
        else if (f < G3) { const k2 = clamp((f - G2) / B2.walk), d = tr.len * k2 * (2 - k2) * .5 + tr.len * k2 * .5, h = walkAt(d), h2 = tr.at(d + 7); const p = h.clone().lerp(h2.pos, .6), cr = h2.dir.clone().cross(tr.at(d + .5).dir).y, left = tr.len - d; shot = orb(p.x, y + 1, p.z, sel.x > 0 ? -14 : 14, 43, 43); setPins(pk + 'wk', [{ n: App.hit.name, c: 'on big', p: [s.x, y + 5, s.z], g: L }, { n: sel.k, c: 'core', p: [sel.x, y + 6, sel.z], g: L }]); sg = [Math.abs(cr) < .3 ? 's' : cr > 0 ? 'r' : 'l', Math.abs(cr) < .3 ? '沿著光往前走' : cr > 0 ? '前面右轉' : '前面左轉', `離車還有 ${Math.max(1, Math.round(left))} 公尺`]; vis.blink = 1; }
        else { walkAt(tr.len); shot = orb(s.x, y + 1, s.z, mix(-16, 14, (f - G3) / 2.6), 32, 30); vis.blink = 1; setPins(pk + 'ar', [{ n: App.hit.name, c: 'on big', p: [s.x, y + 5, s.z], g: L }]); sg = ['p', '車在這裡', `${App.hit.name}，在 B${l}`]; }
      } else if (i === 0) { shot = orb(mix(48, 44, k), 0, mix(12, 16, k) - (asp > 1 && asp < 1.5 ? 20 : 0), mix(192, 206, ease(k)), mix(49, 43, k), mix(408, 372, ease(k)) * (asp > 1 && asp < 1.5 ? 1.08 : 1)); setPins('land' + dest, landPins(DEST[dest].pin)); }
      else if (i === 1) { const d = mix(4, rampS, ease(k * .98)); drive(inT, d); vis.rIn = 1; shot = chase(inT, d, 13, 3.6); T.ins = d > rampS - 24 ? 1 : 0; gate[0] = clamp((d - 17) / 9); setPins('none', []); sg = d < 30 ? ['r', '右轉進入停車場', '文心路入口'] : ['s', '直行下坡到 B1', '車牌辨識後開門']; on = ''; }
      else if (i === 2) { const d = mix(rampS, inT.len, ease(k)); drive(inT, d); vis.rIn = 1; T.ins = 1; shot = chase(inT, d, 10.5, 2.7); setPins('none', []); const r = inT.len - d; sg = r > 78 ? ['l', '前方左轉', '沿藍色路線走'] : r > 40 ? ['r', '前方右轉', '往 D 區'] : r > 9 ? ['r', '車位在右側', '示範車格 D-018'] : ['p', '停進 D-018', '離你最近的是 D 梯廳']; }
      else if (i === 3) { T.pa = 0; T.py = 14; T.b1a = 0; T.b1y = 10; shot = orb(0, -12, 0, mix(-26, 12, ease(k)), 47, mix(150, 134, k)); setPins('b2', corePins(2)); }
      else if (i === 4) { const s = DEST[dest].s; shot = orb(s[0], s[1], s[2], s[3] + k * 9, s[4], s[5]); vis.rWalk = 1; vis.walker = 1; const h = walkT.at(walkT.len * ease(k * 1.05)); walker.position.copy(h.pos).add(V(0, .3, 0)); walker.rotation.y = Math.atan2(h.dir.x, h.dir.z); const c = Plan.CORES[DEST[dest].core]; setPins('go' + dest, [...landPins(DEST[dest].pin).slice(0, 1), { n: DEST[dest].core + ' 梯廳', c: 'core', p: [c.x, 5, c.z] }]); }
      else if (i === 5) { const B2 = beams(demo18), tr = B2.tr, h = tr.at(tr.len * ease(k * 1.15)); Object.assign(T, { pa: 0, py: 14, ca: 0, dm: 1 }); vis.bm = vis.walker = vis.blink = 1; aim = k < .35 ? 1 : .35; for (const r of B2.rows) { const q2 = ease((k - .02 - r.i * .035) / .16); r.r.material.uniforms.g.value = q2; r.c.material.uniforms.g.value = q2; } B2.path.material.uniforms.g.value = ease(k * 3); walker.position.copy(h.pos); walker.rotation.y = Math.atan2(h.dir.x, h.dir.z); shot = orb(mix(8, 36, ease(k)), -6, mix(0, -9, ease(k)), mix(-20, 12, ease(k)), 46, mix(128, 62, ease(k * 1.2))); setPins('seek', [{ n: 'D-018', c: 'on big', p: [d18.x, 6, d18.z], g: LAY.b1 }, ...B2.rows.map(r => ({ n: `${r.h.k} ${Math.round(r.h.d)} 公尺`, c: r.on ? 'on' : 'core', p: [r.h.x, 0, r.h.z], g: LAY.b1 }))]); }
      else { const d = mix(18, outT.len, ease(k)); drive(outT, d); vis.rOut = 1; shot = chase(outT, d, 12, 3.4); const y = hero.position.y; T.ins = y < -2.4 ? 1 : 0; gate[1] = clamp((d - outG + 14) / 9); setPins('none', []); sg = y < -5.5 ? ['r', '跟著出口指引走', '先繳費再離場'] : y < -.4 ? ['s', '直行上坡', '出口柵欄自動開啟'] : ['r', '右轉惠中路', '一路順風']; }
      if (explode && !finder) { Object.assign(T, { py: 25, pa: 1, b1y: 2, b1a: 1, b2y: -19, b2a: 1, ca: 0, ins: 0 }); shot = orb(0, -4, 0, -32, 23, asp < 1 ? 205 : 252); setPins('explode', [{ n: '地面 公園', c: 'lvl', p: [-52, 3, 34], g: LAY.park }, { n: 'B1', c: 'lvl', p: [-58, -4, 36], g: LAY.b1 }, { n: 'B2', c: 'lvl', p: [-58, -10, 36], g: LAY.b2 }]); sg = null; vis.rIn = vis.rOut = vis.rWalk = vis.walker = 0; hero.position.set(d18.x, -6, d18.z); hero.rotation.set(0, 0, 0); }
      if (plan) { const deep = !explode && (T.pa === 0 || i === 2 || i === 6); if (explode) { T.b2y = 0; T.b1y = 0; T.py = 0; T.ca = 1; } if (i === 2 || i === 6 || i === 1) { T.ins = 0; if (i !== 1) { T.pa = 0; } } const l = T.b1a === 0 ? 2 : 1; shot = orb(deep ? 0 : 48, deep ? -6 * l : 0, deep ? 0 : 15, deep ? 0 : 180, 89.6, deep ? 142 : 455); if (pinKey === 'none') setPins('plan1', corePins(1, 'D')); }
      hero.visible = true; hero.inB1 = Math.abs(hero.position.y + 6) < .01; const own = 'b1D-018'; if (hid && !vis.bm && !vis.up && hid !== own) { hide(hid, 0); hid = null; } else if (BM && (vis.bm || vis.up) && !hid) { hid = 'b' + BM.l + BM.s.id; hide(hid, 1); }
      if (rIn) { rIn.visible = !!vis.rIn; rOut.visible = !!vis.rOut; rWalk.visible = !!vis.rWalk; walker.visible = !!vis.walker; if (BM) { BM.g.visible = !!vis.bm; BM.up.visible = !!vis.up; BM.kiosk.forEach(m => m.visible = vis.up === 1); BM.drop2.visible = vis.up === 2; } glowing = vis.bm || vis.up; if (BM && glowing) { BM.ak += (aim - BM.ak) * (snap || calm ? 1 : .06); for (const r of BM.rows) { r.r.material.uniforms.a.value = r.a0 * BM.ak; r.c.material.uniforms.a.value = r.b0 * (r.on ? .5 + BM.ak * .5 : BM.ak); } BM.car.forEach(m => { m.material.uniforms.a.value = m.a0 * mix(.42, 1, BM.ak); }); } blink.forEach(b => b.visible = !!vis.blink && (calm || Math.sin(clock.value * 8) > -.1)); if (glowing) { const c = BM.sel; lamps[0].position.set(BM.s.x, BM.y + 4, BM.s.z); lamps[1].position.set(c.x, vis.up === 1 ? 6 : BM.y + 5, c.z); } }
      gates.forEach((g, n) => g.rotation.x = -g.e * gate[n] * 1.35);
      if (sg && !(plan && !finder)) { if ($('sign').hidden || $('s1').textContent !== sg[1]) { $('sign').hidden = false; $('arrow').setAttribute('d', App.ARW[sg[0]]); $('s1').textContent = sg[1]; $('s2').textContent = sg[2]; } } else $('sign').hidden = true;
      const qt = !finder && (i > 0 || explode || plan); if (stage.classList.contains('quiet') !== qt || wasF !== finder) { stage.classList.toggle('quiet', qt); wasF = finder; off(); }
      stage.classList.toggle('dim', !finder && T.dm > .5);
      if (i !== cutCh) { if ([1, 2, 6].includes(i) && !(i === 2 && cutCh === 1)) snap = snap || !explode && !plan && !finder; cutCh = i; }
    }
    let wasF = false, outG = 0, aim = 1, glowing = 0, blink = []; const demo18 = { l: 1, s: d18, name: 'D-018', ...Plan.devices(1, d18), sel: 'D', fac: 0 };
    App.redraw3d = () => wake(120);
    App.find3d = from => { finder = true; explode = plan = free = playing = false; fT = calm || from === 'end' ? 99 : from === 'hall' ? 3.1 : 0; $('sign').hidden = true; ui(); wake(200); };

    let last = 0, fr = 0, lastDm = 0;
    function frame(now, force) {
      const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
      if (playing) { t += dt; if (t >= stopAt) { t = Math.min(stopAt, END); playing = false; if (stopAt < END) t -= .02; } ui(); wake(100); }
      if (finder && !calm) { fT += dt; wake(3); } clock.value = calm ? 1.3 : (now / 1000) % 600;
      if (dirty-- < 0 && !force) return; fr++;
      apply(); const kk = snap || calm ? 1 : 1 - Math.exp(-dt * 4.2); let moving = 0;
      for (const n in T) { const d = T[n] - C[n]; if (Math.abs(d) > .004) { C[n] += d * (n === 'ins' ? Math.min(1, kk * 1.6) : kk); moving = 1; } else C[n] = T[n]; }
      LAY.park.position.y = C.py; LAY.b1.position.y = C.b1y; LAY.b2.position.y = C.b2y; setA(LAY.park, clamp(C.pa)); setA(LAY.b1, clamp(C.b1a)); setA(LAY.b2, clamp(C.b2a)); setA(LAY.city, clamp(C.ca)); LAY.ceil.visible = C.ins > .5;
      if (hero.inB1) { hero.position.y += C.b1y; hero.visible = C.b1a > .5; }
      sun.intensity = mix(mix(.82, .2, C.nt), .1, C.ins); sun.color.set(C.nt > .5 ? '#a9c0ff' : '#fff0d6'); hemi.intensity = mix(mix(.58, .34, C.nt), .76, C.ins); if (T.pa === 0) hemi.intensity = mix(hemi.intensity, .5, 1 - C.pa); hemi.color.set(C.ins > .5 ? '#ffffff' : C.nt > .5 ? '#8fa6e8' : '#eaf4ff'); hemi.groundColor.set(C.ins > .5 ? '#cdd5da' : C.nt > .5 ? '#5a4f6e' : '#c4b498'); { const d = C.dm; sun.intensity = mix(sun.intensity, .1, d); hemi.intensity = mix(hemi.intensity, .19, d); if (d > .5) { hemi.color.set('#9db9ff'); hemi.groundColor.set('#2b3c66'); sun.color.set('#9db4ff'); } if (Math.abs(d - lastDm) > .004 || d !== lastDm) { lastDm = d; for (const k of ['b1', 'b2']) for (const m of LAY[k].mats) if (m.envMapIntensity !== undefined) { m.env0 ??= m.envMapIntensity; m.envMapIntensity = m.env0 * mix(1, .22, d); } } lamps[0].intensity = glowing ? .85 * d : 0; lamps[1].intensity = glowing ? .7 * Math.max(d, C.nt * .8) : 0; } glows.forEach(m => { m.opacity = C.nt * clamp(m.lay === 'park' ? C.pa : C.ca) * (m.lay === 'park' ? .75 : 1); m.visible = m.opacity > .02; });
      if (!free) { const k = snap ? 1 : 1 - Math.exp(-dt * shot.k); const e = cam.position.distanceTo(shot.p); cam.position.lerp(shot.p, k); ctl.target.lerp(shot.t, k); cam.lookAt(ctl.target); if (e > .05) moving = 1; } else ctl.update();
      { const nr = clamp(cam.position.distanceTo(ctl.target) * .05, .3, 8); if (Math.abs(nr - cam.near) > .15) { cam.near = nr; cam.updateProjectionMatrix(); } }
      snap = false; if (moving) wake(12);
      chev.offset.y = calm ? 0 : -(now / 900) % 1; if ((glowing || rWalk.visible || rIn.visible || rOut.visible) && !calm) wake(2);
      if (playing || moving || fr < 6 || force) if (force || fr % 2 === 0 || !playing) R.shadowMap.needsUpdate = true;
      R.render(scene, cam); placePins(W, H);
    }
    // 分段建模，讓畫面先出來
    const names = ['正在鋪設 B1、B2 地坪', '正在種櫻花', '正在蓋周邊建物', '正在停車'];
    (async () => {
      try { await Promise.race([Promise.all([document.fonts.load('800 20px "Chiron GoRound TC"', '市政公園文心惠中路區梯廳入出口右左轉直行臺灣大道北三五來'), document.fonts.load('900 20px Overpass', 'D018')]), new Promise(r => setTimeout(r, 2500))]); } catch (e) { }
      for (let i = 0; i < parts.length; i++) { $('load').textContent = names[i]; await new Promise(r => setTimeout(r, 20)); parts[i](); }
      inT = track([[-66.4, 0, 52], [-66.4, 0, 26.1], [-58, 0, 26.1], [-26, -6, 26.1], ...rin.slice(1), [d18.x, -6, d18.z]], 5.2); rampS = inT.S[inT.p.reduce((b, p, i) => Math.hypot(p.x + 24, p.z - 26.1) < Math.hypot(inT.p[b].x + 24, inT.p[b].z - 26.1) ? i : b, 0)];
      outT = track([[d18.x, -6, d18.a], ...rout.slice(1), [58, 0, -26.1], [66.4, 0, -26.1], [66.4, 0, 14]], 5.2); outG = outT.S[outT.p.findIndex(p => p.x > 61 && p.y > -.1)];
      rIn = ribbon(scene, inT, 2, '#4aa3ff'); rOut = ribbon(scene, outT, 2, '#46d695');
      { const ft = tex(64, 64, c => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.25, 'rgba(255,170,40,.9)'); g.addColorStop(1, 'rgba(255,120,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }); for (const x of [-.75, .75]) for (const z of [-2.15, 2.15]) { const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: ft, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); q.scale.setScalar(1.7); q.position.set(x, .72, z); hero.add(q); blink.push(q); } }
      setDest(dest); ro.observe(view); W = view.clientWidth; H = view.clientHeight; asp = W / H; $('load').hidden = true;
      let seen = true; const io = new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) wake(6); }); io.observe(view);
      if (window.__test) { window.__shot = (T0, o = {}) => { t = T0; playing = false; explode = !!o.explode; plan = !!o.plan; finder = !!o.finder; free = false; fT = o.ft ?? 99; night = !!o.night; if (o.dest != null) setDest(o.dest); ui(); for (const n in C) C[n] = T[n]; snap = true; dirty = 9; apply(); Object.assign(C, T); snap = true; frame(performance.now(), true); snap = true; clock.value = 1.3; frame(performance.now(), true); return R.info.render; }; window.__ready = true; return; }
      R.setAnimationLoop(n => { if (seen || playing) frame(n); });
      window.claude?.hot?.dispose?.(() => R.setAnimationLoop(null));
    })().catch(e => { console.error(e); fail('3D 模型建立失敗，請重新整理。下方的距離地圖仍可使用。'); });
    App.setDest = setDest;
  }
  // ---------- 操作 ----------
  const go = (x, to, play) => { t = x; stopAt = to; playing = play && !calm; free = false; explode = plan = finder = false; ui(); wake(200); };
  [...$('chs').children].forEach((b, i) => b.onclick = () => go(calm ? CH[i][1] + 3 : CH[i][1] + .01, CH[i + 1]?.[1] ?? END, true));
  $('play').onclick = () => { if (playing) { playing = false; ui(); return; } if (calm) return go(CH[(chOf(t) + 1) % CH.length][1] + 3, END, false); go(t >= END - .1 ? 0 : t, END, true); };
  $('seek').oninput = e => go(+e.target.value, END, false);
  [...$('dest').children].forEach((b, i) => b.onclick = () => { App.setDest?.(i); dest = i; b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); go(calm ? 34 : 29.01, 36, true); });
  App.tour = () => { finder = free = explode = plan = false; t = 0; ui(); wake(200); };
  $('tExplode').onclick = () => { explode = !explode; plan = finder = free = playing = false; ui(); wake(200); };
  $('tPlan').onclick = () => { if (finder) { finder = false; t = 16; } plan = !plan; free = playing = false; ui(); wake(200); };
  $('tNight').onclick = () => { night = !night; ui(); wake(200); };
  $('tReset').onclick = () => { explode = plan = finder = free = playing = false; t = 0; ui(); wake(200); };
  build();
}
