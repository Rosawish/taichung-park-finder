// 嵌入尋車系統、設備距離、服務藍圖、剖面圖。沒有 WebGL 也能運作。
const $ = id => document.getElementById(id);
const App = { hit: null };
const saved = window.claude?.hot?.data?.find;
{
  const ARW = { s: 'M18 30V7M9 15l9-9 9 9', r: 'M9 30V18q0-5 5-5h14M20 5l8 8-8 8', l: 'M27 30V18q0-5-5-5H8M16 5l-8 8 8 8', p: 'M12 30V6h8q7 0 7 7t-7 7h-8', x: 'M18 5v25M8 20l10 10 10-10' };
  App.ARW = ARW;
  const FIND = 'https://findmycar-94258426.tidc-greenparking.com', m0 = v => Math.max(1, Math.round(v)), sec = d => Math.max(5, Math.round(d / 1.1 / 5) * 5), secs = s => s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分${s % 60 ? ` ${s % 60} 秒` : '鐘'}`;
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let pick = null, demo = true; // pick = 使用者自己選的梯廳

  // ---------- 嵌入的尋車系統 ----------
  { // 捲軸推到框外，畫面才會置中；瀏覽器擋下嵌入時改顯示連結
    const t = document.createElement('div'); t.style.cssText = 'overflow:scroll;width:60px;height:60px;position:absolute;visibility:hidden'; document.body.append(t); const w = t.offsetWidth - t.clientWidth; t.remove(); $('ff').style.width = `calc(100% + ${w}px)`;
    const off = () => { $('off').hidden = false; $('ff').style.visibility = 'hidden'; };
    document.addEventListener('securitypolicyviolation', e => { if (/frame|child/.test(e.effectiveDirective || e.violatedDirective)) off(); });
    if (window.claude || /(^|\.)claude(usercontent)?\.(ai|com)$/.test(location.hostname)) off();
  }
  // 尋車系統若在查到車格時送出 postMessage({ type: 'findmycar:location', location: 'B1 D-018' })，光束就會自動出現
  addEventListener('message', e => { if (e.origin === FIND && e.data?.type === 'findmycar:location' && typeof e.data.location === 'string') { $('code').value = e.data.location.slice(0, 20); search(); } });

  // ---------- 車格 → 距離 → 光束 ----------
  function solve(q, name) { const s = q.s, r = Plan.devices(q.l, s); return { l: q.l, s, name, near: q.near, ...r }; }
  const usable = () => App.hit.halls.filter(h => !$('onlyLift').checked || h.lift);
  function choose() { const u = usable(), h = u.find(x => x.k === pick) || u[0]; App.hit.sel = h.k; App.hit.fac = $('showFac').checked ? 1 : 0; return h; }
  function search() {
    const floor = $('lv2').checked ? 2 : 1, q = Plan.locate($('code').value, floor), msg = $('fmsg');
    if (q.l) $('lv' + q.l).checked = true;
    if (q.err) { msg.textContent = q.err === 'zone' ? '還缺分區。請連同英文字母一起填，例如 D-018。' : '請填車格編號，例如 D-018，不是車號。'; $('code').focus(); return; }
    demo = false; pick = null; App.hit = solve(q, q.name); msg.textContent = q.near ? `模型裡沒有 ${q.name}，光束先指到同區最後一格 ${q.s.id}。` : ''; render(); App.find3d?.('start');
    if (innerWidth < 1000) $('view').scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  }
  function render() {
    const o = App.hit, h = choose(), best = usable()[0], far = Math.max(...o.halls.map(x => x.d)), n = m0(h.d);
    $('gL').textContent = 'B' + o.l; $('gNo').textContent = o.name; $('gH').innerHTML = `<span>從 ${h.k} 梯廳下去，</span><span>走 ${n} 公尺</span>`;
    $('gP').textContent = `到 B${o.l} 後大約走 ${secs(sec(h.d))}${h.lift ? '，這座有電梯' : '，這座只有樓梯'}。${h === best ? '' : `最近的是 ${best.k} 梯廳，${m0(best.d)} 公尺。`}距離照展示模型計算。`;
    $('rank').innerHTML = o.halls.map(x => `<button type="button" id="r${x.k}" data-k="${x.k}" aria-pressed="${x === h}" style="--c:${Plan.ZC[x.k]};--w:${Math.max(5, x.d / far * 100)}%${$('onlyLift').checked && !x.lift ? ';display:none' : ''}" aria-label="${x.n}，${m0(x.d)} 公尺${x.lift ? '，有電梯' : ''}"><em>${x.k}</em><u></u><span>${m0(x.d)} 公尺<small>${x.lift ? '有電梯' : '樓梯'}</small></span></button>`).join('');
    // 設備距離表與平面
    $('farP').textContent = `${demo ? '目前用示範車格 ' : '目前的車格是 '}B${o.l} ${o.name}。${demo ? '在上面填入車格後，這裡會跟著重算。' : '換一格，這裡會跟著重算。'}`;
    $('tbc').textContent = `從 B${o.l} ${o.name} 出發`;
    const all = [...o.halls, ...o.others].sort((a, b) => a.d - b.d), same = {}; all.forEach(x => same[x.n] = (same[x.n] || 0) + 1);
    $('tb').innerHTML = all.map(x => `<tr${x === h ? ' class="on"' : ''}><td>${x.n}${x.t === 'fac' && same[x.n] > 1 ? `（${x.z < 0 ? (x.x < 0 ? 'A 區' : 'D 區') : (x.x < 0 ? 'G 區' : 'F 區')}）` : ''}${x.lift ? '<small>有電梯</small>' : ''}${x.via ? `<small>在 B${x.l}，經 ${x.via} 梯廳換樓層</small>` : ''}</td><td>${m0(x.d)} 公尺</td><td>${x.via ? '不同樓層' : m0(x.b) + ' 公尺'}</td></tr>`).join('');
    map(o, h); App.redraw3d?.();
  }
  const ctx = $('mapc').getContext('2d'); let shown = 0;
  function map(o, h) {
    if (shown !== o.l) { shown = o.l; ctx.setTransform(20, 0, 0, 20, 1200, 750); Plan.paint(ctx, o.l, true); }
    const s = o.s, line = p => p.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(2) + ' ' + q[1].toFixed(2)).join(''), g = ['<defs><radialGradient id="gl"><stop stop-color="#ffbe2e" stop-opacity=".9"/><stop offset="1" stop-color="#ffbe2e" stop-opacity="0"/></radialGradient></defs>'], small = $('map').clientWidth < 520 ? 1.7 : 1;
    const ray = (x, c, w) => `<path d="M${s.x} ${s.z}L${x.x} ${x.z}" stroke="${c}" stroke-width="${w * 4}" opacity=".16"/><path d="M${s.x} ${s.z}L${x.x} ${x.z}" stroke="${c}" stroke-width="${w}" opacity=".85"/><path class="ray" d="M${s.x} ${s.z}L${x.x} ${x.z}" stroke="#fff" stroke-width="${w * .8}" opacity=".7"/>`;
    const F = o.others.filter(x => x.l === o.l); g.push('<g fill="none" stroke-linecap="round" style="mix-blend-mode:screen">', ...F.map(x => ray(x, '#48e0b0', .28)), ...o.halls.filter(x => x !== h).map(x => ray(x, '#5aa6ff', .3)), '</g>');
    g.push(`<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${line(h.p)}" stroke="#ffbe2e" stroke-width="4.4" opacity=".28"/><path d="${line(h.p)}" stroke="#ffc94d" stroke-width="1.5"/><path class="ray" d="${line([...h.p])}" stroke="#fff" stroke-width=".7"/></g><circle cx="${s.x}" cy="${s.z}" r="8" fill="url(#gl)"/><rect x="${s.x - 1.1}" y="${s.z - 2.4}" width="2.2" height="4.8" rx=".6" fill="#ffc72c" stroke="#fff" stroke-width=".35"/>`);
    const tag = (x, z, t, c, f) => { const fs = 2.15 * small, w = [...t].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 1 : .58), 0) * fs + 1.6 * small, X = Math.max(-59 + w / 2, Math.min(59 - w / 2, x)), Z = Math.max(-35, Math.min(35, z)); return `<g transform="translate(${X} ${Z})"><rect x="${-w / 2}" y="${-1.75 * small}" width="${w}" height="${3.5 * small}" rx=".8" fill="${c}"/><text y="${.8 * small}" text-anchor="middle" font-size="${fs}" fill="${f}">${t}</text></g>`; };
    if (small === 1) F.forEach(x => g.push(tag(x.x, x.z + (x.n === '繳費機' ? (x.z < 0 ? 3.6 : -3.6) : 0), `${x.n === '電動車充電區' ? '充電區' : x.n} ${m0(x.d)}`, '#0c6a50', '#fff')));
    o.halls.forEach(x => g.push(tag(x.x, x.z, `${x.k} ${m0(x.d)}`, x === h ? '#ffc72c' : '#123b86', x === h ? '#11233f' : '#fff')));
    $('maps').innerHTML = g.join('');
  }
  $('f').addEventListener('submit', e => { e.preventDefault(); search(); });
  document.querySelectorAll('.tries button').forEach(b => b.onclick = () => { $('code').value = b.dataset.v; search(); $('code').value = App.hit.name; });
  $('rank').onclick = e => { const b = e.target.closest('button'); if (!b) return; pick = b.dataset.k; render(); $('r' + pick)?.focus(); App.find3d?.('hall'); };
  $('onlyLift').onchange = () => { const was = App.hit.sel; render(); if (App.hit.sel !== was) App.find3d?.('hall'); };
  $('showFac').onchange = () => { render(); App.find3d?.('end'); };
  $('again').onclick = () => App.find3d?.('start'); $('back').onclick = () => App.tour?.();
  App.hit = solve(Plan.locate('D-018', 1), 'D-018'); render();
  document.fonts?.ready.then(() => { shown = 0; render(); });
  if (saved?.code) { $('code').value = saved.code; $('lv' + (saved.lv || 1)).checked = true; }

  // 服務藍圖
  const L = ['顧客行動', '前臺接觸點', '顧客需求', '後臺支援（設計假設）', '設計驗證'];
  const B = [
    ['旅程準備', '挑選洽公、用餐或休閒的情境', '目的地選單、地標地圖', '出發前先知道入口在哪、往哪走', '維護地標與出入口資料', '核對周邊地標與方位'],
    ['抵達與進場', '照路線到入口，車牌辨識後通行', '入口標示、辨識設備、柵欄', '一眼看懂進場動線', '管理車牌辨識與閘門狀態', '比對現場入口與閘門'],
    ['停車與定位', '跟著車格與車道指標停車', '車位燈號、分區與樓層地圖', '少繞路，認得自己停在哪', '在席偵測、車格與設施位置資料', '取得 B1、B2 最新圖面'],
    ['步行到目的地', '選合適的梯廳，走到地標', '梯廳與電梯標示、步行指引', '知道搭哪座樓梯或電梯比較順', '現行樓層圖、無障礙路線資料', '現場量測梯廳到地標的距離'],
    ['返回與尋車', '掃碼或輸入車牌查車位', '車牌輸入、光束定位、路線提示', '不用記車位也找得回車', '授權查詢、路線規劃、例外協助', '正式尋車介接與授權測試'],
    ['繳費與離場', '繳完費，照出口指引離場', '繳費機、行動支付、出口柵欄', '付款過程清楚，離場順暢', '計費、付款狀態、出場核驗', '對照現行付款與出口流程']];
  $('bpt').innerHTML = B.map(b => `<article><h3>${b[0]}</h3><dl>${L.map((t, i) => `<div${i === 4 ? ' class="ck"' : ''}><dt>${t}</dt><dd>${b[i + 1]}</dd></div>`).join('')}</dl></article>`).join('');
  const step = d => $('bpt').scrollBy({ left: d * $('bpt').children[0].offsetWidth, behavior: 'smooth' });
  $('bprev').onclick = () => step(-1); $('bnext').onclick = () => step(1);

  // 剖面圖
  {
    const g = [], r = Plan.rnd(33), car = (x, y, c, f = 1) => `<g transform="translate(${x} ${y}) scale(${f} 1)"><path d="M-23 0q-2-9 5-10l6-1q5-8 13-8h5q7 0 11 8l6 2q4 1 3 9z" fill="${c}"/><path d="M-9-11q4-6 9-6v6zM3-17q6 0 9 6H3z" fill="#fff" opacity=".85"/><circle cx="-13" cy="0" r="4.5" fill="#11233f"/><circle cx="14" cy="0" r="4.5" fill="#11233f"/></g>`;
    const tree = (x, s, c, d) => `<g transform="translate(${x} 82) scale(${s})"><path d="M-2 0q2-14 0-26h4q-1 14 1 26z" fill="#6a4636"/><path d="M-19-28q-3-13 9-16 3-12 14-8 11-2 12 9 9 5 3 15-7 7-18 4-14 4-20-4z" fill="${c}"/><path d="M-19-28q9 5 20 2 12 2 18-5-3 12-18 9-15 4-20-6z" fill="${d}"/></g>`;
    g.push('<path d="M0 84h1200v216H0z" fill="#e0a800"/><path d="M110 82h980v200H110z" fill="#11233f"/>');
    g.push('<path d="M118 100h964v78H118zM118 190h964v78H118z" fill="#f4f7fa"/>');
    g.push('<path d="M118 172h964v6H118z" fill="#5d86ad"/><path d="M118 262h964v6H118z" fill="#5e9c86"/>');
    // 坡道：上方開口，路面斜接到 B1
    g.push('<path d="M60 80H214V100H114zM1140 80H986V100H1086z" fill="#ffc72c"/><path d="M52 82L332 174V178H296L60 100V82zM1148 82L868 174V178H904L1140 100V82z" fill="#2c3442"/><path d="M66 87L322 171M1134 87L878 171" stroke="#fff" stroke-width="2" stroke-dasharray="12 8"/>');
    // 中央圓環
    g.push('<path d="M520 82h160v186H520z" fill="#9fd3ee"/><path d="M520 88q80 22 160 44M680 132q-80 22-160 44M520 176q80 22 160 44M680 220q-80 22-160 44" stroke="#fff" stroke-width="9" fill="none"/><path d="M520 88q80 22 160 44M680 132q-80 22-160 44M520 176q80 22 160 44M680 220q-80 22-160 44" stroke="#11233f" stroke-width="1.6" fill="none" transform="translate(0 6)"/><path d="M512 82h8v186h-8zM680 82h8v186h-8z" fill="#11233f"/>');
    for (const [y, n] of [[178, 'B1'], [268, 'B2']]) {
      for (let x = 372; x < 850; x += 46) if ((x < 470 || x > 712) && r() < .85) g.push(car(x + 10, y - 9, ['#8e97a3', '#c3c9d1', '#a3222a', '#5b7f9b', '#3b434f'][Math.floor(r() * 5)]));
      if (n === 'B2') for (let x = 150; x < 1080; x += 46) if ((x < 340 || (x > 850 && x < 1020)) && r() < .8) g.push(car(x + 10, y - 9, ['#8e97a3', '#c3c9d1', '#23456f', '#5b7f9b'][Math.floor(r() * 4)]));
      for (let x = 352; x < 860; x += 92) if (x < 505 || x > 690) g.push(`<path d="M${x} ${y - 78}h7v72h-7z" fill="#11233f"/><path d="M${x} ${y - 40}h7v16h-7z" fill="#0b4fc2"/>`);
      g.push(`<text x="${n === 'B1' ? 380 : 130}" y="${y - 44}" font-size="30" font-weight="900" fill="#0b4fc2">${n}</text>`);
    }
    g.push(car(176, 116, '#d8232a').replace('scale(1 1)', 'rotate(18)'), car(1024, 116, '#d8232a').replace('scale(1 1)', 'rotate(-18)'));
    // 地面
    g.push('<path d="M250 74h262v10H250zM688 74h262v10H688z" fill="#4f8f4c"/>');
    [[275, .9], [325, 1.05], [378, .85], [426, 1.1], [478, .8]].forEach(([x, s], i) => { const a = i % 3 === 1; g.push(tree(x, s, a ? '#5c9a50' : '#f7b4c8', a ? '#3f7a3e' : '#e88fab'), tree(1200 - x, s, a ? '#f7b4c8' : '#5c9a50', a ? '#e88fab' : '#3f7a3e')); });
    g.push('<g font-size="19" font-weight="800" fill="#11233f"><text x="8" y="66">文心路</text><text x="1192" y="66" text-anchor="end">惠中路</text><text x="600" y="66" text-anchor="middle">中央圓環</text></g>');
    $('sec').innerHTML = g.join('');
  }
  window.claude?.hot?.snapshot?.(() => ({ find: { code: $('code').value, lv: $('lv2').checked ? 2 : 1 }, view: App.state?.() }));
}
