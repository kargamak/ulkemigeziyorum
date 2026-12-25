const STATUSES = [
  { id: 'visited', label: 'Gezdim', color: 'var(--map-visited)' },
  { id: 'passed', label: 'Üstünden geçtim', color: 'var(--map-transited)' },
  { id: 'want', label: 'Gitmek istiyorum', color: 'var(--map-wishlist)' },
  { id: 'no', label: 'Gitmem', color: 'var(--map-avoid)' },
  { id: '', label: 'Gezmedim', color: 'var(--map-unvisited)' },
];
const KEY = 'ulkemi-geziyorum';
let data = {};
try { data = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
let selected = null;
let pickedInPop = false;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} };
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
const $ = id => document.getElementById(id);
const colorOf = s => (STATUSES.find(x => x.id === (s || '')) || {}).color;

const svg = $('map');
svg.setAttribute('viewBox', `0 0 ${MAP_W} ${MAP_H}`);
const paths = {};
const NS = 'http://www.w3.org/2000/svg';
const gp = document.createElementNS(NS, 'g');
const gb = document.createElementNS(NS, 'g');
const gl = document.createElementNS(NS, 'g');
gp.setAttribute('class', 'provinces');
gb.setAttribute('class', 'borders');
gl.setAttribute('class', 'labels');
svg.append(gp, gb, gl);
PROVINCES.forEach(p => {
  const el = document.createElementNS(NS, 'path');
  el.setAttribute('d', p.d);
  el.setAttribute('fill-rule', 'evenodd');
  el.onclick = e => { e.stopPropagation(); select(p.n); };
  el.onpointermove = e => {
    if (e.pointerType !== 'mouse') return;
    const t = $('tip'); t.hidden = false; t.textContent = p.n;
    t.style.left = e.clientX + 12 + 'px'; t.style.top = e.clientY + 12 + 'px';
  };
  el.onpointerleave = () => $('tip').hidden = true;
  gp.appendChild(el);
  paths[p.n] = el;

  const bd = document.createElementNS(NS, 'path');
  bd.setAttribute('d', p.d);
  bd.setAttribute('fill-rule', 'evenodd');
  gb.appendChild(bd);
});

function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  }
  return a / 2;
}
function ringCentroid(r) {
  let cx = 0, cy = 0, a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    cx += (r[j][0] + r[i][0]) * f;
    cy += (r[j][1] + r[i][1]) * f;
    a += f;
  }
  a *= 3;
  return a ? [cx / a, cy / a] : null;
}
function pointInRing(x, y, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function signedDist(x, y, r) {
  let minD2 = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j], [bx, by] = r[i];
    let dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = ax + t * dx - x, py = ay + t * dy - y;
    const d2 = px * px + py * py;
    if (d2 < minD2) minD2 = d2;
  }
  return (pointInRing(x, y, r) ? 1 : -1) * Math.sqrt(minD2);
}
function visualCenter(d) {
  let bestRing = null, maxArea = -1;
  for (const part of d.split('Z')) {
    const nums = part.match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 6) continue;
    const ring = [];
    for (let i = 0; i + 1 < nums.length; i += 2) ring.push([+nums[i], +nums[i + 1]]);
    const area = Math.abs(ringArea(ring));
    if (area > maxArea) { maxArea = area; bestRing = ring; }
  }
  if (!bestRing) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [px, py] of bestRing) {
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
  }
  let bx = (minX + maxX) / 2, by = (minY + maxY) / 2, bd = signedDist(bx, by, bestRing);
  const cent = ringCentroid(bestRing);
  if (cent) {
    const cd = signedDist(cent[0], cent[1], bestRing);
    if (cd > bd) { bx = cent[0]; by = cent[1]; bd = cd; }
  }
  const N = 12;
  let sx = (maxX - minX) / N, sy = (maxY - minY) / N;
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      const cx = minX + i * sx, cy = minY + j * sy;
      const cd = signedDist(cx, cy, bestRing);
      if (cd > bd) { bx = cx; by = cy; bd = cd; }
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const ox = bx, oy = by;
    sx /= 2; sy /= 2;
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        const cx = ox + i * sx / 2, cy = oy + j * sy / 2;
        const cd = signedDist(cx, cy, bestRing);
        if (cd > bd) { bx = cx; by = cy; bd = cd; }
      }
    }
  }
  return [bx, by];
}

const LABEL_OFFSETS = {
  'Gümüşhane': [-4, -6],
  'Bayburt': [3, 6],
  'Kocaeli': [-8, -5],
  'Sakarya': [-3, 4],
  'Düzce': [4, -3],
  'Bartın': [3, -3],
  'Zonguldak': [-6, -4],
  'Karabük': [4, 2],
  'Gaziantep': [3, -4],
  'Kilis': [0, 3],
};
const centers = [];
PROVINCES.forEach(p => {
  const b = paths[p.n].getBBox();
  const vc = visualCenter(p.d);
  const [ox, oy] = LABEL_OFFSETS[p.n] || [0, 0];
  const [bx, by] = vc || [b.x + b.width / 2, b.y + b.height / 2];
  const cx = bx + ox, cy = by + oy;
  const t = document.createElementNS(NS, 'text');
  centers.push([p.n, cx, cy]);
  t.setAttribute('x', cx);
  t.setAttribute('y', cy);
  t.setAttribute('dominant-baseline', 'central');
  t.setAttribute('class', 'lbl');
  t.textContent = p.n;
  gl.appendChild(t);
});
let showLabels = false;
try { showLabels = localStorage.getItem(KEY + '-labels') === '1'; } catch (e) {}
const applyLabels = () => {
  svg.classList.toggle('show-labels', showLabels);
  $('labels').setAttribute('aria-pressed', String(showLabels));
  try { localStorage.setItem(KEY + '-labels', showLabels ? '1' : '0'); } catch (e) {}
};
$('labels').onclick = e => { e.stopPropagation(); showLabels = !showLabels; applyLabels(); };
applyLabels();

$('close').onclick = closePop;
$('detail').onclick = e => e.stopPropagation();
$('detail').onpointerleave = e => {
  if (e.pointerType !== 'mouse') return;
  if (!pickedInPop || $('detail').hidden) return;
  if (document.activeElement === $('note')) return;
  closePop();
};
document.addEventListener('click', closePop);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('detail').hidden) closePop();
  else if (panelOpen) setPanel(false);
});
function closePop() { pickedInPop = false; $('detail').hidden = true; selected = null; refresh(); }

$('legend').innerHTML = STATUSES.map(s => `<li><i style="--c:${s.color}"></i>${s.label}</li>`).join('');
$('choices').innerHTML = STATUSES.map(s =>
  `<button data-s="${s.id}"><i style="--c:${s.color}"></i>${s.label}</button>`).join('');
$('choices').onclick = e => {
  const b = e.target.closest('button'); if (!b || !selected) return;
  const d = data[selected] ||= {};
  d.s = b.dataset.s;
  pickedInPop = true;
  persist();
};
$('note').oninput = e => {
  if (!selected) return;
  (data[selected] ||= {}).note = e.target.value;
  persist(false);
};
$('search').oninput = renderList;
$('reset').onclick = () => {
  if (confirm('Tüm işaretler ve notlar silinsin mi?')) { data = {}; persist(); }
};

function persist(full = true) {
  const d = data[selected];
  if (d && !d.s && !d.note) delete data[selected];
  save();
  if (full) refresh(); else renderList(), stats();
}

function select(name) {
  selected = name;
  pickedInPop = false;
  const pop = $('detail');
  $('pname').textContent = name;
  $('note').value = (data[name] || {}).note || '';
  refresh();
  pop.hidden = false;
  if (isMobile()) { pop.style.left = pop.style.top = ''; return; } // alt sayfa (CSS)
  const r = paths[name].getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  let x = r.left + r.width / 2 - w / 2, y = r.bottom + 8;
  if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 8);
  x = Math.min(Math.max(8, x), innerWidth - w - 8);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
}

function stats() {
  const c = id => Object.values(data).filter(d => d.s === id).length;
  $('stats').textContent =
    `${c('visited')}/81 gezildi · ${c('passed')} geçildi · ${c('want')} gidilecek`;
}

function renderList() {
  const q = $('search').value.toLocaleLowerCase('tr');
  $('list').innerHTML = '';
  PROVINCES.filter(p => p.n.toLocaleLowerCase('tr').includes(q)).forEach(p => {
    const d = data[p.n] || {};
    const li = document.createElement('li');
    li.innerHTML = `<i style="--c:${colorOf(d.s)}"></i>${p.n}${d.note ? '<small>not</small>' : ''}`;
    li.onclick = e => { e.stopPropagation(); if (isMobile()) setPanel(false); select(p.n); };
    $('list').appendChild(li);
  });
}

function refresh() {
  PROVINCES.forEach(p => {
    const el = paths[p.n], s = (data[p.n] || {}).s;
    if (s) el.dataset.s = s; else delete el.dataset.s;
    el.classList.toggle('sel', p.n === selected);
  });
  if (selected) {
    const s = (data[selected] || {}).s || '';
    document.querySelectorAll('#choices button').forEach(b => b.classList.toggle('on', b.dataset.s === s));
    if (paths[selected] !== gp.lastChild) gp.appendChild(paths[selected]);
  }
  renderList(); stats();
}
refresh();

// ---- Tema (açık / koyu) ----
let dark = false;
try { dark = localStorage.getItem(KEY + '-theme') === 'dark'; } catch (e) {}
const applyTheme = () => {
  if (dark) document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
  $('theme').setAttribute('aria-pressed', String(dark));
  $('theme').setAttribute('aria-label', dark ? 'Açık temaya geç' : 'Koyu temaya geç');
  $('theme').title = dark ? 'Açık tema' : 'Koyu tema';
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = dark ? '#111214' : '#fafaf8';
  try { localStorage.setItem(KEY + '-theme', dark ? 'dark' : 'light'); } catch (e) {}
};
$('theme').onclick = e => { e.stopPropagation(); dark = !dark; applyTheme(); };
applyTheme();

// ---- Paylaşım görseli ----
const PALETTE = {
  light: {
    bg: '#FAFAF8', ink: '#222222', muted: '#555552', borderSolid: '#222222', borderOpacity: 0.35, borderWidth: 1, legendStroke: 'rgba(34,34,34,0.35)', halo: '#FFFFFF',
    visited: '#36B37E', passed: '#5288C8', want: '#CFA044', no: '#CF5B5B', '': '#FFFFFF',
  },
  dark: {
    bg: '#111214', ink: '#EAECEF', muted: '#B8BDC7', borderSolid: '#111214', borderOpacity: 1, borderWidth: 1.2, legendStroke: 'rgba(255,255,255,0.25)', halo: '#1A1C20',
    visited: '#36B37E', passed: '#6096D4', want: '#D6A447', no: '#D65D5D', '': '#292B30',
  },
};
function buildImage() {
  const P = dark ? PALETTE.dark : PALETTE.light;
  const S = 2, W = 1200, mapW = 1100, mapH = mapW * MAP_H / MAP_W, top = 100, legendH = 130;
  const H = top + mapH + legendH;
  const c = document.createElement('canvas');
  c.width = W * S; c.height = H * S;
  const x = c.getContext('2d');
  x.scale(S, S);
  x.fillStyle = P.bg; x.fillRect(0, 0, W, H);
  const font = 'Inter, system-ui, sans-serif';
  const cnt = id => Object.values(data).filter(d => d.s === id).length;
  x.fillStyle = P.ink; x.textBaseline = 'middle'; x.textAlign = 'left';
  x.font = '500 34px ' + font;
  x.fillText('Ülkemi Geziyorum', 50, 50);
  x.font = '400 18px ' + font; x.textAlign = 'right'; x.fillStyle = P.muted;
  x.fillText(cnt('visited') + '/81 il gezildi', W - 50, 50);

  x.save();
  x.translate((W - mapW) / 2, top); x.scale(mapW / MAP_W, mapW / MAP_W);
  PROVINCES.forEach(p => {
    x.fillStyle = P[(data[p.n] || {}).s || ''];
    x.fill(new Path2D(p.d), 'evenodd');
  });
  x.restore();

  // Ortak sınırların çift çizimle parlamaması için ayrı katmanda çizip tek seferde birleştir
  const bc = document.createElement('canvas');
  bc.width = W * S; bc.height = H * S;
  const bx = bc.getContext('2d');
  bx.scale(S, S);
  bx.translate((W - mapW) / 2, top); bx.scale(mapW / MAP_W, mapW / MAP_W);
  bx.lineCap = 'round'; bx.lineJoin = 'round'; bx.lineWidth = P.borderWidth * (MAP_W / mapW); bx.strokeStyle = P.borderSolid;
  PROVINCES.forEach(p => bx.stroke(new Path2D(p.d)));
  x.save();
  x.globalAlpha = P.borderOpacity;
  x.drawImage(bc, 0, 0, W, H);
  x.restore();

  if (showLabels) {
    x.save();
    x.translate((W - mapW) / 2, top); x.scale(mapW / MAP_W, mapW / MAP_W);
    x.font = '500 10.5px ' + font; x.textAlign = 'center'; x.fillStyle = P.ink;
    x.lineWidth = 2.5; x.strokeStyle = P.halo;
    centers.forEach(([n, cx, cy]) => { x.strokeText(n, cx, cy); x.fillText(n, cx, cy); });
    x.restore();
  }

  const marked = Object.values(data).filter(d => d.s).length;
  const items = STATUSES.map(s => ({ label: s.label, id: s.id, n: s.id ? cnt(s.id) : 81 - marked }));
  const colW = (W - 100) / items.length;
  items.forEach((it, i) => {
    const lx = 50 + i * colW, ly = top + mapH + 50;
    x.beginPath(); x.arc(lx + 10, ly, 9, 0, Math.PI * 2);
    x.fillStyle = P[it.id]; x.fill();
    x.lineWidth = 1.2; x.strokeStyle = P.legendStroke; x.stroke();
    x.fillStyle = P.muted; x.textAlign = 'left'; x.font = '500 20px ' + font;
    x.fillText(it.label, lx + 28, ly - 4);
    x.fillStyle = P.muted; x.font = '400 16px ' + font;
    x.fillText(it.n + ' il', lx + 28, ly + 20);
  });
  return c;
}
$('share').onclick = e => {
  e.stopPropagation();
  buildImage().toBlob(async blob => {
    const file = new File([blob], 'ulkemi-geziyorum.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Ülkemi Geziyorum' }); return; }
      catch (err) { if (err.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
};

// ---- Sağ yan pencere (çekmece) ----
let panelOpen = false;
function setPanel(open) {
  panelOpen = open;
  $('panel').classList.toggle('open', open);
  $('panel').setAttribute('aria-hidden', String(!open));
  $('panelToggle').setAttribute('aria-expanded', String(open));
  $('panelBackdrop').hidden = !open;
}
$('panelToggle').onclick = e => { e.stopPropagation(); setPanel(!panelOpen); };
$('panelClose').onclick = () => setPanel(false);
$('panelBackdrop').onclick = () => setPanel(false);
$('panel').onclick = e => e.stopPropagation();

// ---- Mobil: parmakla yakınlaştır / kaydır ----
function isMobile() { return matchMedia('(max-width:600px)').matches; }
const vb = { x: 0, y: 0, w: MAP_W, h: MAP_H };
function setVB() {
  vb.w = Math.min(MAP_W, Math.max(MAP_W / 10, vb.w));
  vb.h = vb.w * MAP_H / MAP_W;
  vb.x = Math.min(Math.max(0, vb.x), MAP_W - vb.w);
  vb.y = Math.min(Math.max(0, vb.y), MAP_H - vb.h);
  svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  svg.style.setProperty('--k', vb.w / MAP_W); // çizgi kalınlığı sabit kalsın
  const z = vb.w < MAP_W - 0.5;
  svg.classList.toggle('zoomed', z);
  $('zoomReset').hidden = !z;
}
function zoomAt(cx, cy, k) {
  const p = new DOMPoint(cx, cy).matrixTransform(svg.getScreenCTM().inverse());
  const nw = Math.min(MAP_W, Math.max(MAP_W / 10, vb.w / k)), f = nw / vb.w;
  vb.x = p.x - (p.x - vb.x) * f;
  vb.y = p.y - (p.y - vb.y) * f;
  vb.w = nw;
  setVB();
}
function panBy(dx, dy) {
  const s = svg.getScreenCTM().a;
  vb.x -= dx / s; vb.y -= dy / s;
  setVB();
}
const zoomCenter = k => {
  const r = svg.getBoundingClientRect();
  zoomAt(r.left + r.width / 2, r.top + r.height / 2, k);
};
$('zoom').onclick = e => e.stopPropagation();
$('zoomIn').onclick = () => zoomCenter(1.6);
$('zoomOut').onclick = () => zoomCenter(1 / 1.6);
$('zoomReset').onclick = () => { vb.x = vb.y = 0; vb.w = MAP_W; setVB(); };

let touches = null, moved = false, lastGesture = 0;
const pts = e => [...e.touches].map(t => ({ x: t.clientX, y: t.clientY }));
const dist = a => Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
const mid = a => ({ x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 });
svg.addEventListener('touchstart', e => {
  touches = pts(e);
  if (e.touches.length === 1) moved = false; else moved = true;
}, { passive: true });
svg.addEventListener('touchmove', e => {
  if (!touches) return;
  const cur = pts(e);
  if (cur.length >= 2 && touches.length >= 2) {
    e.preventDefault();
    const m0 = mid(touches), m1 = mid(cur);
    panBy(m1.x - m0.x, m1.y - m0.y);
    zoomAt(m1.x, m1.y, dist(cur) / dist(touches));
    moved = true; lastGesture = Date.now();
  } else if (cur.length === 1 && touches.length === 1) {
    const dx = cur[0].x - touches[0].x, dy = cur[0].y - touches[0].y;
    if (!moved && Math.hypot(dx, dy) < 8) return; // küçük titreme = dokunma
    moved = true; lastGesture = Date.now();
    if (!svg.classList.contains('zoomed')) { touches = null; return; } // sayfa kaysın
    e.preventDefault();
    panBy(dx, dy);
  }
  touches = cur;
}, { passive: false });
svg.addEventListener('touchend', e => { touches = e.touches.length ? pts(e) : null; }, { passive: true });
// Sürükleme / yakınlaştırma sonrası yanlışlıkla il seçilmesin
svg.addEventListener('click', e => {
  if (Date.now() - lastGesture < 350) { e.stopPropagation(); e.preventDefault(); }
}, true);
// Masaüstü: trackpad ile sıkıştırma (ctrl + tekerlek)
svg.addEventListener('wheel', e => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.01));
}, { passive: false });
setVB();
