// 停車場平面資料：3D 模型與尋車地圖共用。單位約等於公尺，全部為展示用示意座標。
// 座標：x 向右是惠中路，向左是文心路；z 向上（負）是市政北三路與市議會，z 向下（正）是市政北五路與市政府。
const Plan = (() => {
  const rnd = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const W = 60, D = 36, SW = 2.6, SD = 5.4;
  const AISLE = [-26.1, -8.7, 8.7, 26.1], CROSS = [-54, -16, 16, 54];
  const ROWS = [[-32.1, -26.1], [-20.1, -26.1], [-14.7, -8.7], [-2.7, -8.7], [2.7, 8.7], [14.7, 8.7], [20.1, 26.1], [32.1, 26.1]];
  const BLOCKS = [[-49, 11], [-11.7, 9], [20.4, 11]];
  // 梯廳：c = 中心，a = 通往車道的出口
  const CORES = {
    A: { x: -46.5, z: -16, w: 5, d: 8, a: [-46.5, -8.7], lift: 1 }, B: { x: -16, z: -33, w: 6, d: 5, a: [-16, -26.1] },
    C: { x: 16, z: -33, w: 6, d: 5, a: [16, -26.1] }, D: { x: 46.5, z: -16, w: 5, d: 8, a: [46.5, -8.7], lift: 1 },
    E: { x: 46.5, z: 16, w: 5, d: 8, a: [46.5, 8.7] }, F: { x: 16, z: 33, w: 6, d: 5, a: [16, 26.1], lift: 1 },
    G: { x: -16, z: 33, w: 6, d: 5, a: [-16, 26.1], lift: 1 }, H: { x: -46.5, z: 16, w: 5, d: 8, a: [-46.5, 8.7] }
  };
  const ZC = { A: '#e2574c', B: '#e98a2b', C: '#d9a70e', D: '#0b6fd6', E: '#7a55c7', F: '#d2558f', G: '#1f9d6b', H: '#12939c' };
  const ROOMS = [ // B1 坡道旁的房間
    { x: -32.1, z: 20.2, w: 23, d: 4.8, n: '廁所' }, { x: 32.1, z: -20.2, w: 23, d: 4.8, n: '服務中心' },
    { x: 32.1, z: 20.2, w: 23, d: 4.8, n: '機房' }, { x: -32.1, z: -20.2, w: 23, d: 4.8, n: '機房' }];
  const FAC = {
    廁所: [{ l: 1, x: -23, z: 20.2, a: [-16, 20.2] }],
    服務中心: [{ l: 1, x: 23, z: -20.2, a: [16, -20.2] }],
    繳費機: [{ l: 1, x: 42.6, z: -12.6, a: [42.6, -8.7] }, { l: 1, x: -11.6, z: 30.4, a: [-11.6, 26.1] }, { l: 2, x: 42.6, z: -12.6, a: [42.6, -8.7] }, { l: 2, x: -11.6, z: 30.4, a: [-11.6, 26.1] }],
    電梯: [1, 2].flatMap(l => Object.entries(CORES).filter(c => c[1].lift).map(([, c]) => ({ l, x: c.x, z: c.z, a: c.a }))),
    電動車充電區: [{ l: 1, x: 0, z: -31, a: [0, -26.1] }]
  };
  const zone = (b, x, z) => b === 0 ? (z < 0 ? 'A' : 'H') : b === 2 ? (z < 0 ? 'D' : 'E') : z < 0 ? (x < 0 ? 'B' : 'C') : (x < 0 ? 'G' : 'F');
  const hasRamp = (l, x, z) => l === 1 ? true : x * z > 0; // 該角落是否被坡道占用
  const COL = ['#f4f6f8', '#e9ebee', '#c3c9d1', '#8e97a3', '#3b434f', '#1f252e', '#a3222a', '#23456f', '#5b7f9b', '#7d6a56', '#dfe6e4', '#4c6b5a'];
  const levels = [1, 2].map(l => {
    const r = rnd(l * 991 + 7), n = {}, out = [];
    for (const [z, a] of ROWS) BLOCKS.forEach(([x0, k], b) => {
      if (b === 1 && Math.abs(z) < 3) return;
      if (b !== 1 && Math.abs(z) > 20 && hasRamp(l, x0 + 5, z)) return;
      for (let i = 0; i < k; i++) {
        const x = x0 + SW * (i + .5);
        if (Math.abs(x) > 43.8 && Math.abs(z) > 12) continue;
        const zn = zone(b, x, z), no = n[zn] = (n[zn] || 0) + 1;
        const id = zn + '-' + String(no).padStart(3, '0'), ev = l === 1 && z === -32.1;
        out.push({ l, x, z, a, dir: Math.sign(a - z), zone: zn, id, ev, full: r() < (ev ? .5 : .74), col: COL[Math.floor(r() * COL.length)], kind: r() < .42 ? 1 : 0, back: r() < .6, j: (r() - .5) * .3 });
      }
    });
    return out;
  });
  const DEMO = { 'DEMO-001': [1, 'D-018'], 'DEMO-002': [1, 'A-006'], 'DEMO-003': [2, 'G-005'] };
  const stall = (l, id) => levels[l - 1].find(s => s.id === id);
  for (const [l, id] of Object.values(DEMO)) { const s = stall(l, id); s.full = true; s.demo = true; s.col = '#ffc72c'; s.kind = 0; s.back = true; }

  // 車道路網上的最短路徑
  function route(l, from, to) {
    const N = [], key = (x, z) => { let i = N.findIndex(p => Math.abs(p[0] - x) < .01 && Math.abs(p[1] - z) < .01); if (i < 0) i = N.push([x, z]) - 1; return i; };
    const segs = [];
    for (const z of AISLE) for (let i = 0; i < 3; i++) {
      if (i === 1 && Math.abs(z) < 10) continue;
      if (i !== 1 && Math.abs(z) > 20 && hasRamp(l, CROSS[i] + 5, z)) { // 坡道外只留短段
        const x = i === 0 ? CROSS[1] : CROSS[2]; segs.push([[Math.sign(x) * 26, z], [x, z]]); continue; }
      segs.push([[CROSS[i], z], [CROSS[i + 1], z]]);
    }
    for (const x of CROSS) for (let i = 0; i < 3; i++) segs.push([[x, AISLE[i]], [x, AISLE[i + 1]]]);
    const E = [], link = (a, b) => { const i = key(...a), j = key(...b), d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (i !== j) { E.push([i, j, d], [j, i, d]); } };
    const on = (s, p) => { const [a, b] = s; return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) < .5 && p[0] >= Math.min(a[0], b[0]) - .01 && p[0] <= Math.max(a[0], b[0]) + .01 && p[1] >= Math.min(a[1], b[1]) - .01 && p[1] <= Math.max(a[1], b[1]) + .01; };
    for (const s of segs) {
      const pts = [s[0], ...[from, to].filter(p => on(s, p)), s[1]].sort((p, q) => (p[0] - q[0]) + (p[1] - q[1]));
      for (let i = 1; i < pts.length; i++) link(pts[i - 1], pts[i]);
    }
    const S = key(...from), T = key(...to), dist = N.map(() => 1e9), prev = [], done = []; dist[S] = 0;
    for (;;) {
      let u = -1; dist.forEach((d, i) => { if (!done[i] && d < 1e9 && (u < 0 || d < dist[u])) u = i; });
      if (u < 0 || u === T) break; done[u] = 1;
      for (const [i, j, d] of E) if (i === u && dist[u] + d + .5 < dist[j]) { dist[j] = dist[u] + d + .5; prev[j] = u; }
    }
    const out = []; for (let i = T; i !== undefined; i = prev[i]) out.unshift(N[i]);
    return out.filter((p, i) => !i || i === out.length - 1 || Math.abs((p[0] - out[i - 1][0]) * (out[i + 1][1] - p[1]) - (p[1] - out[i - 1][1]) * (out[i + 1][0] - p[0])) > .1);
  }
  const walk = (l, core, s) => [[CORES[core].x, CORES[core].z], ...route(l, CORES[core].a, [s.x, s.a]), [s.x, s.z + s.dir * 2.2]];

  // 尋車系統給的車格文字 → 模型車格。寫法還沒拿到規格，所以盡量寬鬆：B1-D018、D018、地下二樓 G區 5 號都可以。
  function locate(text, floor) {
    let s = String(text || '').normalize('NFKC').toUpperCase().replace(/停放車格|[:：]/g, ' ').trim(), l = floor || 0;
    const m = s.match(/(?:地下|B)\s*([12一二])(?:\s*(?:樓|層)|F(?=[\s\-_/]*[A-H]))|^B\s*([12])(?=[\s\-_/]*[A-H])|^B\s*([12])(?=[\s\-_/]+\d)|^B([12])$/);
    if (m) { l = +({ 一: 1, 二: 2 }[m[1]] || m[1] || m[2] || m[3] || m[4]); s = s.replace(m[0], ' '); }
    const q = s.match(/([A-H])\s*區?[\s\-_]*0*(\d{1,4})/), n = q ? 0 : (s.match(/\d{1,4}/) || [])[0];
    if (!q) return { l, err: n ? 'zone' : 'empty' };
    if (!l) return { l, err: 'floor' };
    const no = Math.max(1, +q[2]), list = levels[l - 1].filter(o => o.zone === q[1]), hit = list[Math.min(no, list.length) - 1];
    return { l, s: hit, name: q[1] + '-' + String(no).padStart(3, '0'), near: no > list.length };
  }
  const len = p => p.reduce((s, q, i) => i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0);
  // 車格到每座梯廳、每個設備的距離。d = 沿車道步行，b = 直線。別層的設備先走到最順的梯廳再換層。
  function devices(l, s) {
    const end = [s.x, s.z + s.dir * 2.2], line = (x, z) => Math.hypot(x - end[0], z - end[1]);
    const halls = Object.entries(CORES).map(([k, c]) => { const p = walk(l, k, s); return { t: 'hall', k, n: k + ' 梯廳', lift: !!c.lift, l, x: c.x, z: c.z, p, d: len(p), b: line(c.x, c.z) }; }).sort((a, b) => a.d - b.d);
    const others = [];
    for (const [n, L] of Object.entries(FAC)) {
      if (n === '電梯') continue;
      const same = L.filter(q => q.l === l), use = same.length ? same : L;
      for (const q of use) {
        if (q.l === l) { const p = [[q.x, q.z], ...route(l, q.a, [s.x, s.a]), end]; others.push({ t: 'fac', n, l, x: q.x, z: q.z, p, d: len(p), b: line(q.x, q.z) }); }
        else { const best = halls.map(h => ({ h, d: h.d + len([[h.x, h.z], ...route(q.l, CORES[h.k].a, q.a), [q.x, q.z]]) })).sort((a, b) => a.d - b.d)[0]; others.push({ t: 'fac', n, l: q.l, x: q.x, z: q.z, via: best.h.k, d: best.d, b: line(q.x, q.z) }); }
      }
    }
    others.sort((a, b) => a.d - b.d); return { halls, others };
  }

  // 地坪彩繪：環氧地坪、車格線、編號、箭頭、斑馬線。地圖與 3D 貼圖都用它。
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function arrow(c, x, z, rot, k = 1) {
    c.save(); c.translate(x, z); c.rotate(rot); c.scale(k, k); c.fillStyle = '#f7f8f6'; c.beginPath();
    [[-2.1, -.16], [.5, -.16], [.5, -.62], [2.1, 0], [.5, .62], [.5, .16], [-2.1, .16]].forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.fill(); c.restore();
  }
  function paint(c, l, map) {
    const T = l === 1 ? { lane: '#5d86ad', deep: '#4d7499', st: '#ccd3d6' } : { lane: '#5e9c86', deep: '#4c8873', st: '#d3d6cf' }, r = rnd(5 + l);
    c.fillStyle = '#b4bcc0'; c.fillRect(-W, -D - 3, W * 2, D * 2 + 6);
    c.fillStyle = T.lane; c.fillRect(-59.4, -35.4, 118.8, 70.8);
    // 車道中央燈光反射
    for (const z of AISLE) for (let x = -56; x < 58; x += 8) { const g = c.createRadialGradient(x, z, .2, x, z, 4); g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(x - 4, z - 3, 8, 6); }
    for (const s of levels[l - 1]) {
      c.fillStyle = s.ev ? '#8fcfa8' : T.st; c.fillRect(s.x - SW / 2, s.z - SD / 2, SW, SD);
      c.fillStyle = 'rgba(40,50,60,.05)'; c.fillRect(s.x - .75, s.z - 2.3, .3, 4.6); c.fillRect(s.x + .45, s.z - 2.3, .3, 4.6);
      c.strokeStyle = '#fff'; c.lineWidth = .13; c.strokeRect(s.x - SW / 2, s.z - SD / 2, SW, SD);
      c.fillStyle = ZC[s.zone]; c.fillRect(s.x - SW / 2 + .07, s.z + s.dir * (SD / 2 - .28) - .28, SW - .14, .56);
      c.save(); c.translate(s.x, s.z + s.dir * (SD / 2 - .27)); if (s.dir < 0) c.rotate(Math.PI); c.fillStyle = '#fff'; c.font = '700 .52px Overpass,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s.id, 0, .03); c.restore();
      if (s.ev) { c.save(); c.translate(s.x, s.z + 1); c.fillStyle = '#1d7a4b'; c.beginPath(); c.moveTo(.2, -1); c.lineTo(-.6, .2); c.lineTo(-.05, .2); c.lineTo(-.25, 1); c.lineTo(.6, -.25); c.lineTo(.05, -.25); c.closePath(); c.fill(); c.restore(); }
      c.fillStyle = '#e7b922'; c.fillRect(s.x - .95, s.z - s.dir * 2.25 - .08, .75, .16); c.fillRect(s.x + .2, s.z - s.dir * 2.25 - .08, .75, .16);
    }
    // 機車格（B1 坡道外側）
    if (l === 1) for (const [a, b, z] of [[-49, -21, 32.4], [21, 49, 32.4], [-49, -21, -32.4], [21, 49, -32.4]]) { c.fillStyle = '#c3c0d2'; c.fillRect(a, z - 2.4, b - a, 4.8); c.strokeStyle = '#fff'; c.lineWidth = .08; for (let x = a; x < b; x += .95) { c.strokeRect(x, z - 2.4, .95, 2.1); c.strokeRect(x, z + .3, .95, 2.1); } }
    // 車道邊線與箭頭
    c.strokeStyle = 'rgba(255,214,74,.95)'; c.lineWidth = .12; c.setLineDash([1.4, 1]);
    for (const z of AISLE) { c.beginPath(); c.moveTo(-50, z); c.lineTo(50, z); c.stroke(); }
    for (const x of CROSS) { c.beginPath(); c.moveTo(x, -23); c.lineTo(x, 23); c.stroke(); }
    c.setLineDash([]);
    for (const z of AISLE) for (const x of [-42, -30, 0, 30, 42]) { if (Math.abs(z) < 10 && !x) continue; if (Math.abs(z) > 20 && x && hasRamp(l, x, z)) continue; arrow(c, x, z + 1.5, 0); arrow(c, x + 3, z - 1.5, Math.PI); }
    for (const x of CROSS) for (const z of [-16, 16]) { arrow(c, x + 1.4, z, -Math.PI / 2); arrow(c, x - 1.4, z + 2, Math.PI / 2); }
    // 大分區字
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const [k, p] of Object.entries(CORES)) { const x = Math.abs(p.x) > 40 ? p.x - Math.sign(p.x) * 11 : p.x - Math.sign(p.x) * 6.5, z = p.a[1]; c.fillStyle = ZC[k]; c.beginPath(); c.arc(x, z, 2.1, 0, 7); c.fill(); c.lineWidth = .16; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = '#fff'; c.font = '900 2.9px Overpass,sans-serif'; c.fillText(k, x, z + .22); }
    // 梯廳前斑馬線
    for (const p of Object.values(CORES)) { const s = Math.sign(p.z), ed = p.z - s * p.d / 2; c.fillStyle = '#f7f8f6'; for (let i = -2; i <= 2; i++) c.fillRect(p.x + i * 1.05 - .3, Math.min(ed, ed - s * 6.4), .6, 6.4); c.fillStyle = '#e8ebee'; c.fillRect(p.x - p.w / 2, p.z - p.d / 2, p.w, p.d); }
    // 中央圓環
    c.fillStyle = '#d8d3c6'; c.beginPath(); c.arc(0, 0, 12, 0, 7); c.fill(); c.strokeStyle = 'rgba(120,110,90,.35)'; c.lineWidth = .06;
    for (let i = 0; i < 48; i++) { const a = i / 48 * 6.2832; c.beginPath(); c.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); c.lineTo(Math.cos(a) * 12, Math.sin(a) * 12); c.stroke(); } c.beginPath(); c.arc(0, 0, 10, 0, 7); c.stroke();
    c.fillStyle = '#7fae5c'; c.beginPath(); c.arc(0, 0, 4.4, 0, 7); c.fill();
    // 坡道口斜紋
    for (const [x0, x1, z] of [[-58, -26, 26.1], [26, 58, -26.1], [26, 58, 26.1], [-58, -26, -26.1]]) { if (!hasRamp(l, x0 + 5, z)) continue; c.fillStyle = '#6b7682'; c.fillRect(x0, z - 3.3, x1 - x0, 6.6); if (map) { c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = .16; for (let x = x0 + 2; x < x1; x += 2) { c.beginPath(); c.moveTo(x, z - 2.6); c.lineTo(x + 1.2, z); c.lineTo(x, z + 2.6); c.stroke(); } } }
    if (l === 1) for (const q of ROOMS) { c.fillStyle = '#e6e2d8'; c.fillRect(q.x - q.w / 2, q.z - q.d / 2, q.w, q.d); }
    // 地坪細微顆粒與胎痕
    for (let i = 0; i < 2600; i++) { c.fillStyle = r() < .5 ? 'rgba(255,255,255,.07)' : 'rgba(10,25,40,.07)'; c.fillRect((r() - .5) * 119, (r() - .5) * 71, .1 + r() * .35, .1 + r() * .2); }
    c.strokeStyle = 'rgba(25,35,50,.07)'; c.lineWidth = .24; for (const x of CROSS) for (const z of AISLE) for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * 5, z + 5, 4.4, s < 0 ? -1.57 : 3.14, s < 0 ? 0 : 4.71); c.stroke(); c.beginPath(); c.arc(x + s * 5, z + 5, 5.8, s < 0 ? -1.57 : 3.14, s < 0 ? 0 : 4.71); c.stroke(); }
    if (map) mapTop(c, l);
  }
  // 地圖專用：俯視車輛、牆、梯廳
  function mapTop(c, l) {
    for (const s of levels[l - 1]) if (s.full) {
      c.save(); c.translate(s.x + s.j, s.z); if ((s.dir > 0) !== s.back) c.rotate(Math.PI);
      c.fillStyle = 'rgba(15,25,40,.25)'; rr(c, -.82, -2.05, 1.9, 4.5, .5); c.fill(); c.fillStyle = s.col; rr(c, -.9, -2.2, 1.8, 4.4, .5); c.fill();
      c.fillStyle = '#1b2735'; rr(c, -.72, -1.05, 1.44, 2.6, .35); c.fill(); c.fillStyle = s.col; rr(c, -.66, -.45, 1.32, 1.35, .22); c.fill(); c.restore();
    }
    if (l === 1) for (const q of ROOMS) { c.strokeStyle = '#11233f'; c.lineWidth = .4; c.strokeRect(q.x - q.w / 2, q.z - q.d / 2, q.w, q.d); c.fillStyle = '#11233f'; c.font = '800 2.3px "Chiron GoRound TC","Noto Sans TC",sans-serif'; c.fillText(q.n, q.x, q.z + .15); }
    for (const [k, p] of Object.entries(CORES)) { c.fillStyle = ZC[k]; c.fillRect(p.x - p.w / 2, p.z - p.d / 2, p.w, p.d); c.fillStyle = '#fff'; c.font = '900 4px Overpass,sans-serif'; c.fillText(k, p.x, p.z + .3); }
    c.strokeStyle = '#11233f'; c.lineWidth = .9; c.strokeRect(-59.4, -35.6, 118.8, 71.2);
  }
  return { W, D, SW, SD, AISLE, CROSS, CORES, ZC, ROOMS, FAC, levels, DEMO, stall, route, walk, locate, devices, paint, rnd, hasRamp };
})();
