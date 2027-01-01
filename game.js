{
const $ = (s) => document.querySelector(s), S = Scene3($('#c')), V = S.view, canvas = $('#c');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const PICS = [
  ['irises', 'Irises', 'Vincent van Gogh, 1889'], ['starry', 'The Starry Night', 'Vincent van Gogh, 1889'],
  ['wave', 'The Great Wave off Kanagawa', 'Hokusai, about 1831'], ['planes', 'The Large Plane Trees', 'Vincent van Gogh, 1889'],
  ['dusk', 'San Giorgio Maggiore at Dusk', 'Claude Monet, 1908'], ['almond', 'Almond Blossom', 'Vincent van Gogh, 1890'],
  ['wheat', 'Wheat Field with Cypresses', 'Vincent van Gogh, 1889'], ['sierra', 'Among the Sierra Nevada', 'Albert Bierstadt, 1868']
];
const CUTS = { ribbon: ['Ribbon', 'Even grid, classic knobs'], random: ['Random', 'Irregular, no tidy rows'], wave: ['Wave', 'Rows that bend and sway'] };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('piecework-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('piecework-' + k, JSON.stringify(v)); } catch {} } };
const conf = Object.assign({ pic: 'irises', size: 250, style: 'ribbon', table: 'walnut', turn: true }, store.get('setup', {}));
if (conf.pic === 'own') conf.pic = 'irises';
let sound = store.get('sound', true), wheel = store.get('wheel', 'auto');

/* ---------- saved game: one puzzle, in this browser ---------- */
const db = new Promise((ok) => { try { const r = indexedDB.open('piecework', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
const idb = async (mode, f) => { const d = await db; if (!d) return null; return new Promise((ok) => { try { const r = f(d.transaction('s', mode).objectStore('s')); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } }); };

/* ---------- sound ---------- */
let ac, hiss;
const wakeAudio = () => { if (!sound) return; try { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); hiss = ac.createBuffer(1, ac.sampleRate * 0.3, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } if (ac.state === 'suspended') ac.resume().catch(() => {}); } catch {} };
const tap = (at, freq, q, vol, len) => { const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = hiss; f.type = 'bandpass'; f.frequency.value = freq * (0.94 + Math.random() * 0.12); f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(ac.destination); s.start(t, Math.random() * 0.1); s.stop(t + len + 0.02); };
const tone = (at, freq, vol, len) => { const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); };
const play = (k) => {
  if (!sound || !ac) return;
  if (k === 'pick') tap(0, 2600, 1.2, 0.1, 0.045);
  if (k === 'drop') { tap(0, 420, 1.2, 0.35, 0.07); tap(0, 1700, 1, 0.06, 0.03); }
  if (k === 'turn') tap(0, 1500, 2, 0.14, 0.05);
  if (k === 'snap') { tap(0, 900, 3, 0.7, 0.05); tap(0.035, 2300, 4, 0.6, 0.04); tap(0.035, 300, 1.5, 0.45, 0.08); }
  if (k === 'pour') for (let i = 0; i < 46; i++) tap(0.1 + Math.random() * 1.1, 500 + Math.random() * 1600, 1.6, 0.12, 0.05);
  if (k === 'done') [392, 494, 587, 784].forEach((f, i) => tone(i * 0.13, f, 0.11, 1.5));
};

/* ---------- puzzle state ---------- */
let puz = null, P = [], groups = [], game = null, mode = 'setup', guide = false, edgesOnly = false, selMode = false, selected = new Set(), held = null, sweep = null, serial = 1;
const rot = (r, x, z) => (r === 0 ? [x, z] : r === 1 ? [-z, x] : r === 2 ? [-x, -z] : [z, -x]);
const rest = (p) => { const [x, z] = rot(p.g.r, p.hx, p.hz); return [x + p.g.x, z + p.g.z]; };
const newGroup = (p) => { const g = { x: 0, z: 0, r: 0, ps: [p], lvl: 0, t: serial++, h: 0 }; p.g = g; return g; };
// Move a group while leaving its pieces where they look to be, so they glide to the new place.
const glide = (g, fn) => { const old = g.ps.map(rest); fn(); g.ps.forEach((p, i) => { const n = rest(p); p.ox += old[i][0] - n[0]; p.oz += old[i][1] - n[1]; }); };

let pictures = {}, ownBlob = null;
async function loadPicture(id) {
  if (pictures[id]) return pictures[id];
  const blob = id === 'own' ? ownBlob : await (await fetch(`pics/${id}.jpg`)).blob();
  const img = new Image(), url = URL.createObjectURL(blob);
  try { await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  return (pictures[id] = img);
}
function crop(img, aspect) {
  const w = img.naturalWidth, h = img.naturalHeight; let cw = w, ch = h;
  if (w / h > aspect) cw = h * aspect; else ch = w / aspect;
  const k = Math.min(3072 / Math.max(cw, ch), Math.max(1, 2560 / Math.max(cw, ch))), c = document.createElement('canvas');
  c.width = Math.round(cw * k); c.height = Math.round(ch * k); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  x.drawImage(img, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, c.width, c.height); return c;
}
function make(img, size, style, seed) {
  const lay = Jigsaw.layout(img.naturalWidth / img.naturalHeight, size);
  puz = Jigsaw.cut({ ...lay, style, seed });
  const pic = crop(img, puz.W / puz.H);
  S.build(puz, pic);
  P = puz.pieces.map((p, i) => ({ ...p, i, ox: 0, oz: 0, spin: 0, rx: 0, rz: 0, y: 0, jit: 0, jT: 0, glow: 0, hint: 0, s: 1, sT: 1, tx: 0, tz: 0, delay: 0 }));
  groups = P.map(newGroup); held = null; selected.clear(); sweep = null; S.sweep(-1); S.ghost(false); wake(); return pic;
}

/* ---------- animation loop ---------- */
let awake = 0, last = performance.now(), pourUntil = 0;
const wake = (ms = 400) => { awake = Math.max(awake, performance.now() + ms); };
const camT = { x: 0, z: 0, d: 40, tilt: 0.3, az: 0, ox: 0, oy: 0 };
const camNow = () => { Object.assign(V, camT); S.place(); };
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(1, (now - last) / 1000), dt = Math.min(0.05, real); last = now;
  if (game && mode === 'play' && !document.hidden) { game.time += real; tick(); }
  let moved = false; const kc = 1 - Math.exp(-dt * (mode === 'play' ? 11 : 5));
  for (const k in camT) { const d = camT[k] - V[k]; if (Math.abs(d) > 1e-4 * (k === 'd' || k[0] === 'o' ? 20 : 1)) { V[k] += d * (calm ? 1 : kc); moved = true; } }
  if (held && ptr.inside && mode === 'play') moved = edgePan(dt) || moved;
  if (moved) { S.place(); if (held) carry(); wake(60); }
  if (sweep !== null) { sweep += dt * 0.75; S.sweep(sweep); if (sweep > 2) { sweep = null; S.sweep(-1); } wake(100); }
  if (now < awake || held) step(dt);
  S.draw();
}
function step(dt) {
  const D = S.data, N = P.length, T = S.THICK, k = calm ? 1 : 1 - Math.exp(-dt * 15), slow = calm ? 1 : 1 - Math.exp(-dt * 5), C = S.cam.position; if (!D) return;
  const pour = performance.now() < pourUntil, kk = pour ? slow : k; let busy = false;
  for (const g of groups) { const t = g.held ? (g.ps.length > 12 ? 0.3 : 0.6) : 0; g.h += (t - g.h) * k; if (Math.abs(t - g.h) < 0.002) g.h = t; else busy = true; }
  const lean = held && held.gs.length === 1 && held.gs[0].g.ps.length < 5;
  if (held) { held.vx *= 1 - k * 0.5; held.vz *= 1 - k * 0.5; held.touch += (held.touchT - held.touch) * k; }
  for (let i = 0; i < N; i++) {
    const p = P[i], g = p.g; let [x, z] = rest(p);
    if (p.delay > 0) { p.delay -= dt; busy = true; } else { p.ox -= p.ox * kk; p.oz -= p.oz * kk; p.spin -= p.spin * kk; p.jit += (p.jT - p.jit) * kk; }
    const far = Math.hypot(p.ox, p.oz), yT = (p.hint ? 0.3 : 0) + g.lvl * T * 1.015 + (g.held ? 0 : Math.min(pour ? 1.8 : 0.5, far * 0.3));
    p.y += (yT - p.y) * k; p.s += (p.sT - p.s) * k;
    p.glow = Math.max(0, p.glow - dt * 1.6); p.hint = Math.max(0, p.hint - dt);
    const tx = lean && g.held ? Math.max(-0.3, Math.min(0.3, held.vz * 0.02)) : 0, tz = lean && g.held ? Math.max(-0.3, Math.min(0.3, -held.vx * 0.02)) : 0;
    p.tx += (tx - p.tx) * k; p.tz += (tz - p.tz) * k;
    if (far > 0.002 || Math.abs(p.spin) > 0.002 || Math.abs(yT - p.y) > 0.002 || p.glow || p.hint || Math.abs(p.sT - p.s) > 0.002 || Math.abs(p.jT - p.jit) > 0.002 || Math.abs(p.tx) > 0.002) busy = true;
    if (p.spin) { const c = Math.cos(p.spin), s = Math.sin(p.spin); x += p.rx * c - p.rz * s - p.rx; z += p.rx * s + p.rz * c - p.rz; }
    x += p.ox; z += p.oz; let y = p.y;
    if (g.h) { const h = g.h / C.y; x += (C.x - (held && g.held ? held.at.x : x)) * h; z += (C.z - (held && g.held ? held.at.z : z)) * h; y += g.h; }
    const o = i * 4, q = (N + i) * 4, lit = Math.max(p.glow, p.hint ? 0.9 + 0.6 * Math.sin(p.hint * 7) : 0, selected.has(g) ? 0.5 : 0, hover === g && !held ? 0.14 : 0);
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = g.r * Math.PI / 2 + p.spin + p.jit;
    D[q] = p.tx; D[q + 1] = p.tz; D[q + 2] = lit; D[q + 3] = p.s;
  }
  S.dirty = true; if (busy) wake(60);
}

/* ---------- finding, lifting, turning, dropping ---------- */
function pick(px, py, slack) {
  const D = S.data, a = S.ground(px, py, 0), b = S.ground(px, py, 1); let best = null, by = -1, near = null, nd = slack || 0;
  for (const p of P) {
    if (p.s < 0.5) continue;
    const o = p.i * 4, y = D[o + 1] + S.THICK, dx = a.x + (b.x - a.x) * y - D[o], dz = a.z + (b.z - a.z) * y - D[o + 2], l = Math.hypot(dx, dz);
    if (l < nd && !p.g.locked) { nd = l; near = p; }
    if (l > 1.5) continue;
    const c = Math.cos(D[o + 3]), s = Math.sin(D[o + 3]), x = dx * c + dz * s, z = -dx * s + dz * c, q = p.poly; let inside = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > z !== q[j][1] > z && x < ((q[j][0] - q[i][0]) * (z - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) inside = !inside;
    if (inside && y > by) { by = y; best = p; }
  }
  return best && !best.g.locked ? best : best ? null : near;
}
let hover = null, touchLift = 0;
function grab(p, px, py, isTouch) {
  const gs = selected.has(p.g) ? [...selected] : [p.g]; if (!selected.has(p.g)) selected.clear();
  const at = S.ground(px, py);
  held = { gs: gs.map((g) => ({ g, dx: g.x - at.x, dz: g.z - at.z, ox: g.x, oz: g.z, or: g.r })), at, vx: 0, vz: 0, sticky: false, touch: 0, touchT: isTouch && gs.length === 1 && p.g.ps.length < 6 ? 46 : 0, t: performance.now() };
  for (const g of gs) { g.held = true; g.t = serial++; for (const q of g.ps) q.jT = 0; }
  play('pick'); hover = null; wake(); cursor();
}
function carry() {
  const at = S.ground(ptr.x, ptr.y - held.touch), now = performance.now(), dt = Math.max(0.008, (now - held.t) / 1000);
  held.vx += ((at.x - held.at.x) / dt - held.vx) * 0.25; held.vz += ((at.z - held.at.z) / dt - held.vz) * 0.25; held.t = now; held.at = at;
  for (const h of held.gs) { h.g.x = at.x + h.dx; h.g.z = at.z + h.dz; }
  wake();
}
function turnGroup(g, q, c) {
  // Turn about c; spin and rx/rz describe the quarter turn still left to animate.
  const r = ((q % 4) + 4) % 4, [x, z] = rot(r, g.x - c.x, g.z - c.z); g.x = c.x + x; g.z = c.z + z; g.r = (g.r + r) % 4;
  for (const p of g.ps) { const [a, b] = rest(p); p.rx = a - c.x; p.rz = b - c.z; p.spin -= q * Math.PI / 2; p.jT = 0; }
}
function turn(q) {
  if (mode !== 'play') return;
  if (held) { for (const h of held.gs) { const g = h.g, c = held.gs.length > 1 || g.ps.length === 1 ? middle(g) : held.at; turnGroup(g, q, c); h.dx = g.x - held.at.x; h.dz = g.z - held.at.z; } }
  else { const gs = selected.size ? [...selected] : hover ? [hover] : []; if (!gs.length) return; for (const g of gs) { turnGroup(g, q, middle(g)); g.t = serial++; } for (const g of gs) if (groups.includes(g)) join(g); settle(); }
  play('turn'); wake();
}
const middle = (g) => { let x = 0, z = 0; for (const p of g.ps) { const r = rest(p); x += r[0]; z += r[1]; } return { x: x / g.ps.length, z: z / g.ps.length }; };
function place(back) {
  const h = held; held = null; if (!h) return; let hit = false;
  for (const { g, ox, oz, or } of h.gs) { g.held = false; if (back) { glide(g, () => { g.x = ox; g.z = oz; g.r = or; }); } }
  if (!back) for (const { g } of h.gs) if (groups.includes(g)) hit = join(g) || hit;
  if (!hit) play('drop');
  settle(); cursor(); hoverAt();
}
const TOL = 0.33;
function join(g) {
  let any = false;
  for (;;) {
    const near = new Set();
    for (const p of g.ps) for (const n of p.nb) { const o = P[n].g; if (o !== g && !o.held && o.r === g.r && P[n].sT && Math.hypot(o.x - g.x, o.z - g.z) < TOL) near.add(o); }
    const home = guide && !g.locked && g.r === 0 && Math.hypot(g.x, g.z) < TOL;
    if (!near.size && !home) return any;
    const all = [g, ...near], base = all.find((o) => o.locked) || all.reduce((a, b) => (b.ps.length > a.ps.length ? b : a));
    for (const p of g.ps) if (p.nb.some((n) => near.has(P[n].g))) { p.glow = 0.8; for (const n of p.nb) if (near.has(P[n].g)) P[n].glow = 0.8; }
    if (home) { if (!base.locked) glide(base, () => { base.x = base.z = 0; }); base.locked = true; if (!near.size) for (const p of g.ps) p.glow = 0.8; }
    for (const o of all) if (o !== base) {
      const old = o.ps.map(rest); o.ps.forEach((p, i) => { p.g = base; p.jT = 0; const n = rest(p); p.ox += old[i][0] - n[0]; p.oz += old[i][1] - n[1]; base.ps.push(p); });
      groups.splice(groups.indexOf(o), 1); selected.delete(o);
    }
    if (!any) play('snap'); any = true; g = base;
  }
}
// Work out which piece lies on which. Big sections stay flat on the table, loose ones rest on top.
function settle() {
  const grid = new Map(), order = [...groups].filter((g) => !g.held).sort((a, b) => (b.locked ? 1 : 0) - (a.locked ? 1 : 0) || (a.ps.length > 1 || b.ps.length > 1 ? b.ps.length - a.ps.length : 0) || a.t - b.t);
  for (const g of order) {
    let lvl = 0; const bs = [];
    for (const p of g.ps) {
      if (!p.sT) continue; const [x, z] = rest(p), w = (g.r % 2 ? p.h : p.w) - 0.02, h = (g.r % 2 ? p.w : p.h) - 0.02, b = [x - w, x + w, z - h, z + h]; bs.push(b);
      for (let i = Math.floor(b[0] / 2); i <= b[1] / 2; i++) for (let j = Math.floor(b[2] / 2); j <= b[3] / 2; j++) for (const o of grid.get(i * 4096 + j) || []) if (o.g !== g && o.g.lvl >= lvl && o.b[0] < b[1] && o.b[1] > b[0] && o.b[2] < b[3] && o.b[3] > b[2]) lvl = o.g.lvl + 1;
    }
    g.lvl = lvl;
    for (const b of bs) for (let i = Math.floor(b[0] / 2); i <= b[1] / 2; i++) for (let j = Math.floor(b[2] / 2); j <= b[3] / 2; j++) { const k = i * 4096 + j; grid.has(k) || grid.set(k, []); grid.get(k).push({ g, b }); }
  }
  wake(); tick(true); save(); if (mode === 'play' && groups.length === 1) finish();
}

/* ---------- laying pieces out ---------- */
function slots(n, pitch) {
  const out = [], W = puz.W / 2 + 1.5, H = puz.H / 2 + 1.5, ax = Math.max(0.7, Math.min(1.9, ((S.w - side() - 20) / (S.h - 150)) * 1.03)), big = [];
  for (const g of groups) if (g.ps.length > 1 || g.locked) for (const p of g.ps) big.push(rest(p));
  for (let i = -46; i <= 46; i++) for (let j = -46; j <= 46; j++) {
    const x = i * pitch, z = j * pitch; if (Math.abs(x) < W && Math.abs(z) < H) continue;
    out.push([x, z, Math.max(Math.abs(x) / ax, Math.abs(z))]);
  }
  out.sort((a, b) => a[2] - b[2]); const keep = [];
  for (const s of out) { if (keep.length >= n) break; if (!big.some((b) => Math.abs(b[0] - s[0]) < 1.25 && Math.abs(b[1] - s[1]) < 1.25)) keep.push(s); }
  return keep;
}
const side = () => (!$('#ref').hidden && S.w > 900 ? 250 : 0);
const putAt = (p, x, z) => glide(p.g, () => { const [a, b] = rot(p.g.r, p.hx, p.hz); p.g.x = x - a; p.g.z = z - b; });
function scatter(turned) {
  const sl = slots(P.length, 1.56), rnd = Math.random; for (let i = sl.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [sl[i], sl[j]] = [sl[j], sl[i]]; }
  P.forEach((p, i) => {
    const r = turned ? Math.floor(rnd() * 4) : 0; p.rx = p.rz = 0; const old = rest(p); p.g.r = r; const now = rest(p); p.g.x += old[0] - now[0]; p.g.z += old[1] - now[1]; p.spin = -r * Math.PI / 2;
    p.jT = (rnd() - 0.5) * 0.6; p.delay = calm ? 0 : Math.hypot(p.hx, p.hz) * 0.03 + rnd() * 0.35; putAt(p, sl[i][0] + (rnd() - 0.5) * 0.5, sl[i][1] + (rnd() - 0.5) * 0.5); p.g.t = rnd();
  });
  pourUntil = performance.now() + 2600; wake(2700);
}
function tidy() {
  const loose = groups.filter((g) => g.ps.length === 1 && !g.locked && !g.held && g.ps[0].sT).map((g) => g.ps[0]), sl = slots(loose.length, 1.5);
  const at = new Map(loose.map((p) => [p, rest(p)])); loose.sort((a, b) => Math.hypot(...at.get(b)) - Math.hypot(...at.get(a)));
  for (const p of loose) { const [x, z] = at.get(p); let b = 0, bd = 1e9; sl.forEach((s, i) => { const d = (s[0] - x) ** 2 + (s[1] - z) ** 2; if (d < bd) { bd = d; b = i; } }); const s = sl.splice(b, 1)[0]; p.jT = 0; putAt(p, s[0], s[1]); }
  play('drop'); settle();
}
function bounds() {
  let x0 = -puz.W / 2 - 1.2, x1 = -x0, z0 = -puz.H / 2 - 1.2, z1 = -z0;
  for (const p of P) { if (!p.sT) continue; const [x, z] = rest(p); x0 = Math.min(x0, x - 0.8); x1 = Math.max(x1, x + 0.8); z0 = Math.min(z0, z - 0.8); z1 = Math.max(z1, z + 0.8); }
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, h: z1 - z0 };
}
function fitAll() { const b = bounds(); camT.x = b.x; camT.z = b.z + 0.03 * b.h; camT.az = 0; camT.d = S.fit(b.w, b.h, S.w - 20 - side(), S.h - 150); camT.ox = side() / 2; camT.oy = 0; wake(); }
function frameSetup() {
  if (!puz) return; const narrow = S.w <= 700, pw = narrow ? 0 : 420, ph = narrow ? S.h * 0.64 : 0;
  Object.assign(camT, { x: 0, z: 0, tilt: 0.46, az: -0.34, ox: -pw / 2, oy: ph / 2, d: S.fit(puz.W + 3.5, puz.H + 4, S.w - pw - 30, S.h - ph - 20) * 1.03 });
}
const farLimit = () => { const b = bounds(); return Math.max(20, S.fit(b.w, b.h) * 1.35); };
function zoomAt(f, px = S.w / 2, py = S.h / 2, now) {
  const g = S.ground(px, py), ox = g.x - V.x, oz = g.z - V.z, d = Math.max(5, Math.min(farLimit(), camT.d * f)), gx = camT.x + ox * (camT.d / V.d), gz = camT.z + oz * (camT.d / V.d);
  camT.x = gx - ox * (d / V.d); camT.z = gz - oz * (d / V.d); camT.d = d; clampCam(); if (now) { camNow(); if (held) carry(); } wake();
}
function clampCam() { const b = bounds(); camT.x = Math.max(b.x - b.w / 2, Math.min(b.x + b.w / 2, camT.x)); camT.z = Math.max(b.z - b.h / 2, Math.min(b.z + b.h / 2, camT.z)); }
function panBy(dx, dy, now = true) { const a = S.ground(S.w / 2, S.h / 2), b = S.ground(S.w / 2 + dx, S.h / 2 + dy); camT.x += b.x - a.x; camT.z += b.z - a.z; clampCam(); if (now) { V.x = camT.x; V.z = camT.z; S.place(); if (held) carry(); } wake(); }
function edgePan(dt) {
  const m = 26, v = 620 * dt, l = ptr.x < m ? -1 : ptr.x > S.w - m ? 1 : 0, t = ptr.y < m ? -1 : ptr.y > S.h - m ? 1 : 0;
  if (!l && !t) return false; panBy(l * v, t * v); return true;
}

/* ---------- pointer: mouse, trackpad, touch ---------- */
const ptr = { x: 0, y: 0, inside: false }, pts = new Map(); let act = null, downAt = null;
const cursor = () => { canvas.style.cursor = held || act === 'pan' ? 'grabbing' : hover ? 'grab' : 'default'; };
function hoverAt() { if (held || S.touch && !ptr.mouse || mode !== 'play' || act) return; const p = ptr.inside ? pick(ptr.x, ptr.y) : null, g = p ? p.g : null; if (g !== hover) { hover = g; wake(); } cursor(); }
canvas.addEventListener('pointerdown', (e) => {
  wakeAudio(); if (mode === 'setup') return; canvas.focus({ preventScroll: true }); try { canvas.setPointerCapture(e.pointerId); } catch {}
  const t = e.pointerType === 'touch'; ptr.mouse = !t; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (t && pts.size === 2) { if (held) { turn(1); return; } act = 'pinch'; $('#rect').hidden = true; return; }
  if (pts.size > 2) return;
  ptr.x = e.clientX; ptr.y = e.clientY; ptr.inside = true; downAt = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, id: e.pointerId };
  if (held && held.sticky) { if (e.button === 2) turn(1); else if (e.button === 0) { place(); act = 'done'; } else act = 'orbit'; return; }
  if (e.button === 1 || (e.button === 0 && e.altKey)) { act = 'orbit'; return; }
  if (e.button === 2) { if (held) turn(1); else act = 'right'; return; }
  if (held) return;
  const p = pick(ptr.x, ptr.y, t ? 1 : 0);
  if (e.shiftKey || (selMode && !(p && selected.has(p.g)))) { act = 'rect'; return; }
  if (p) { grab(p, ptr.x, ptr.y, t); act = 'drag'; } else { act = 'pan'; cursor(); }
});
window.addEventListener('pointermove', (e) => {
  if (mode === 'setup') return; const was = pts.get(e.pointerId), x = e.clientX, y = e.clientY;
  if (act === 'pinch' && was) {
    const a = [...pts.values()], m0 = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }, d0 = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); was.x = x; was.y = y;
    const m1 = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }, d1 = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); panBy(m0.x - m1.x, m0.y - m1.y); zoomAt(d0 / Math.max(20, d1), m1.x, m1.y, true); return;
  }
  if (downAt && e.pointerId !== downAt.id && pts.size) return;
  const dx = x - ptr.x, dy = y - ptr.y; if (was) { was.x = x; was.y = y; } ptr.x = x; ptr.y = y; ptr.inside = e.target === canvas || !!was;
  if (downAt && was && Math.hypot(x - downAt.x, y - downAt.y) > 5) downAt.moved = true;
  if (held) { carry(); if (act !== 'orbit') return; }
  if (act === 'pan' || (act === 'right' && downAt.moved)) return panBy(-dx, -dy);
  if (act === 'orbit') { camT.az = Math.max(-0.9, Math.min(0.9, camT.az - dx * 0.005)); camT.tilt = Math.max(0.02, Math.min(0.95, camT.tilt - dy * 0.005)); wake(); return; }
  if (act === 'rect' && downAt.moved) { const r = $('#rect'); r.hidden = false; r.style.cssText = `left:${Math.min(x, downAt.x)}px;top:${Math.min(y, downAt.y)}px;width:${Math.abs(x - downAt.x)}px;height:${Math.abs(y - downAt.y)}px`; return; }
  hoverAt();
});
const up = (e) => {
  if (!pts.delete(e.pointerId) || mode === 'setup') return; if (act === 'pinch') { if (!pts.size) act = null; return; }
  if (downAt && e.pointerId !== downAt.id) return;
  const a = act, quick = downAt && !downAt.moved && performance.now() - downAt.t < 400; act = null;
  if (a === 'drag' && held) {
    if (quick && e.type === 'pointerup') {
      if (e.pointerType === 'touch') { held.touch = held.touchT = 0; if (game.turn) { carry(); turn(1); } place(); }
      else if (held.gs.length > 1 || held.gs[0].g.ps.length <= 12) held.sticky = true; else place(true);
    } else place();
  } else if (a === 'right' && quick) { hoverAt(); const p = pick(ptr.x, ptr.y); if (p) { hover = p.g; selected.clear(); turn(1); } }
  else if (a === 'rect') {
    $('#rect').hidden = true; if (!e.shiftKey || !downAt.moved) selected.clear();
    if (downAt.moved) { const [x0, x1] = [downAt.x, ptr.x].sort((m, n) => m - n), [y0, y1] = [downAt.y, ptr.y].sort((m, n) => m - n); for (const g of groups) { if (g.locked) continue; let n = 0; for (const p of g.ps) { if (p.s < 0.5) continue; const [x, z] = rest(p), s = S.screen(x, 0, z); if (s.x > x0 && s.x < x1 && s.y > y0 && s.y < y1) n++; } if (n * 2 > g.ps.length) selected.add(g); } }
    else { const p = pick(ptr.x, ptr.y, 1); if (p) selected.add(p.g); } wake();
  } else if (a === 'pan' && quick && selected.size) { selected.clear(); wake(); }
  downAt = null; cursor(); hoverAt();
};
window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
canvas.addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('gesturestart', (e) => e.preventDefault());
canvas.addEventListener('pointerleave', () => { ptr.inside = false; if (hover) { hover = null; wake(); } });
let pad = false, padAt = 0;
window.addEventListener('wheel', (e) => {
  if (e.target !== canvas && !e.ctrlKey) return; e.preventDefault(); if (mode === 'setup') return;
  if (e.ctrlKey || e.metaKey) return zoomAt(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.011), e.clientX, e.clientY, true);
  // A trackpad sends small, often two-axis steps; a mouse wheel sends big single-axis notches.
  const now = performance.now(), looks = e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40 || (!Number.isInteger(e.deltaY) && Math.abs(e.wheelDeltaY || 0) % 120 !== 0));
  if (looks) pad = true; else if (now - padAt > 400) pad = false; padAt = now;
  if (wheel === 'pan' || (wheel === 'auto' && pad)) panBy(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, e.shiftKey && !e.deltaX ? 0 : e.deltaY);
  else zoomAt(Math.exp(Math.sign(e.deltaY) * Math.min(0.22, Math.abs(e.deltaY) * (e.deltaMode ? 0.06 : 0.0022))), e.clientX, e.clientY);
}, { passive: false });

/* ---------- keyboard ---------- */
window.addEventListener('keydown', (e) => {
  if (mode === 'setup' || $('#help').open || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(), onBtn = document.activeElement?.tagName === 'BUTTON'; wakeAudio();
  const pan = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] }[k];
  if (pan) { panBy(pan[0] * 90, pan[1] * 90, false); e.preventDefault(); return; }
  if (k === 'r' || k === 'e' || (k === ' ' && !onBtn)) { if (!e.repeat) turn(1); e.preventDefault(); }
  else if (k === 'q') { if (!e.repeat) turn(-1); } else if (k === '+' || k === '=') zoomAt(0.8); else if (k === '-') zoomAt(1.25);
  else if (k === 'f') fitAll(); else if (k === 'escape') { if (held) { place(true); act = null; } selected.clear(); wake(); }
  else if (k === '?') openHelp(); else if (mode === 'play' || k === 'c') { const t = TOOLS.find((t) => t[3] === k); if (t && !e.repeat) $('#t-' + t[0]).click(); }
});

/* ---------- interface ---------- */
const TOOLS = [
  ['rot', 'Turn', 'rot', '', () => turn(1)], ['edge', 'Edges only', 'edge', 'x', () => { edgesOnly = !edgesOnly; applyEdges(); settle(); }], ['tidy', 'Tidy', 'tidy', 't', tidy],
  ['pic', 'Picture', 'pic', 'p', () => showRef($('#ref').hidden)], ['guide', 'Guide', 'guide', 'g', () => { guide = !guide; setGuide(); settle(); }],
  ['hint', 'Hint', 'hint', 'h', hint], ['sel', 'Select', 'sel', 'v', () => { selMode = !selMode; selected.clear(); wake(); tools(); tip(selMode ? 'Drag a box around pieces, then drag any one of them to move them all.' : ''); }],
  ['tilt', 'Tilt', 'tilt', 'c', () => { camT.tilt = camT.tilt > 0.1 ? 0.02 : 0.42; camT.az = 0; wake(); tools(); }]
];
const TITLES = { edge: 'Hide the loose inner pieces (X)', tidy: 'Spread loose pieces out flat (T)', pic: 'Show the finished picture (P)', guide: 'Print a faint picture on the mat; pieces lock to it (G)', hint: 'Light up two pieces that fit (H)', sel: 'Select several pieces (V, or hold Shift and drag)', tilt: 'Look from above or at an angle (C)', rot: 'Turn the selected pieces' };
$('#tools').innerHTML = TOOLS.map(([id, n, i]) => `<button id="t-${id}" title="${TITLES[id]}" aria-label="${n}"><svg class="i"><use href="#s-${i}"/></svg><span>${n}</span></button>`).join('');
TOOLS.forEach(([id, , , , f]) => $('#t-' + id).addEventListener('click', () => { wakeAudio(); f(); tools(); }));
$('#t-rot').hidden = !S.touch;
function tools() { const on = { edge: edgesOnly, pic: !$('#ref').hidden, guide, sel: selMode, tilt: camT.tilt > 0.1 }; for (const k in on) $('#t-' + k).setAttribute('aria-pressed', on[k]); if (game) Object.assign(game, { guide, edgesOnly, ref: !$('#ref').hidden }); }
function applyEdges() { for (const p of P) p.sT = edgesOnly && !p.edge && p.g.ps.length === 1 && !p.g.locked && !p.g.held ? 0 : 1; if (edgesOnly) for (const g of selected) if (!g.ps[0].sT) selected.delete(g); wake(); }
function setGuide() { S.ghost(guide); if (guide) for (const g of [...groups]) { if (groups.includes(g)) join(g); } else for (const g of groups) g.locked = false; }
const showRef = (v) => { $('#ref').hidden = !v; $('#ref').classList.remove('big'); tools(); save(); };
function hint() {
  let a, b; const ok = (n) => P[n].sT;
  if (held) { a = held.gs[0].g.ps.find((p) => p.nb.some((n) => P[n].g !== p.g && ok(n))); }
  else { const main = groups.reduce((m, g) => (g.ps.length > m.ps.length ? g : m)), list = (main.ps.length > 1 ? main.ps : P.filter((p) => p.edge && p.sT)).filter((p) => p.nb.some((n) => P[n].g !== p.g && ok(n))); a = list[Math.floor(Math.random() * list.length)]; }
  if (!a) return; b = P[a.nb.filter((n) => P[n].g !== a.g && ok(n))[0]]; a.hint = b.hint = 3.2;
  const p = rest(a), q = rest(b), s = [S.screen(p[0], 0, p[1]), S.screen(q[0], 0, q[1])];
  if (s.some((m) => m.x < 30 || m.x > S.w - 30 || m.y < 60 || m.y > S.h - 80)) { camT.x = (p[0] + q[0]) / 2; camT.z = (p[1] + q[1]) / 2; camT.d = Math.max(camT.d, S.fit(Math.abs(p[0] - q[0]) + 5, Math.abs(p[1] - q[1]) + 5, S.w, S.h - 160)); }
  wake(3300);
}
const clock = (t) => { t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
const joined = () => groups.reduce((n, g) => n + (g.ps.length > 1 || g.locked ? g.ps.length : 0), 0);
let count = 0, shown = '';
function tick(re) { if (!game) return; if (re) count = joined(); const s = `${count} of ${P.length} joined, ${clock(game.time)}`; if (s !== shown) $('#info span').textContent = shown = s; if (re && count > 5) tip(''); }
const tip = (t) => { $('#tip').textContent = t; };

let saving = 0;
function save() { if (mode !== 'play' || !game) return; clearTimeout(saving); saving = setTimeout(saveNow, 500); }
function saveNow() {
  if (mode !== 'play' || !game || groups.length === 1) return;
  const s = { v: 1, ...game, n: P.length, joined: joined(), groups: groups.map((g) => { const h = held && held.gs.find((h) => h.g === g); return { x: h ? h.ox : g.x, z: h ? h.oz : g.z, r: h ? h.or : g.r, l: !!g.locked, j: g.ps.length === 1 ? g.ps[0].jT : 0, ps: g.ps.map((p) => p.i) }; }) };
  idb('readwrite', (o) => o.put(s, 'game'));
}
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); }); window.addEventListener('pagehide', saveNow); setInterval(saveNow, 20000);

function begin(pic, meta) {
  game = meta; mode = 'play'; edgesOnly = !!meta.edgesOnly; guide = !!meta.guide; selMode = false; act = null; pts.clear();
  document.body.classList.remove('won'); document.body.classList.add('playing'); $('#setup').classList.add('away'); $('#done').hidden = true; $('#info b').textContent = meta.title; $('#ref img').src = pic.toDataURL('image/jpeg', 0.85); $('#ref').hidden = !meta.ref; $('#ref').style.cssText = '';
  try { sessionStorage.setItem('piecework-on', '1'); } catch {}
  camT.tilt = 0.24; tools(); fitAll();
}
async function start() {
  const img = pictures[conf.pic], info = PICS.find((p) => p[0] === conf.pic); wakeAudio(); play('pour');
  const meta = { pic: conf.pic, blob: conf.pic === 'own' ? ownBlob : null, title: info ? info[1] : 'Your picture', size: conf.size, style: conf.style, seed, turn: conf.turn, time: 0, ref: S.w > 700 };
  begin(now.pic, meta); scatter(conf.turn); fitAll(); settle();
  tip(S.touch ? 'Drag a piece to move it, tap it to turn it. Pinch to zoom, drag the table to look around.' : 'Click a piece to pick it up, click again to put it down. Press R to turn it.');
}
async function resume() {
  const s = await idb('readonly', (o) => o.get('game')); if (!s) return false;
  if (s.pic === 'own') { ownBlob = s.blob; delete pictures.own; }
  const img = await loadPicture(s.pic), pic = make(img, s.size, s.style, s.seed); if (P.length !== s.n) return false;
  groups = s.groups.map((a) => { const g = { x: a.x, z: a.z, r: a.r, locked: a.l, ps: a.ps.map((i) => P[i]), lvl: 0, t: serial++, h: 0 }; for (const p of g.ps) { p.g = g; p.jit = p.jT = a.j; } return g; });
  const { groups: _, n, joined: __, v, ...meta } = s; begin(pic, meta); S.ghost(guide); applyEdges(); settle(); tip(''); return true;
}
function finish() {
  mode = 'done'; document.body.classList.add('won'); const g = groups[0]; g.locked = true; selected.clear(); hover = null; edgesOnly = false; applyEdges(); idb('readwrite', (o) => o.delete('game')); try { sessionStorage.removeItem('piecework-on'); } catch {}
  if (g.r) { const q = g.r === 1 ? -1 : 4 - g.r; turnGroup(g, q, middle(g)); } glide(g, () => { g.x = g.z = 0; }); S.ghost(false); $('#ref').hidden = true; tip('');
  Object.assign(camT, { x: 0, z: 0, tilt: 0.16, az: 0, ox: 0, oy: S.h * 0.09, d: S.fit(puz.W + 3, puz.H + 3, S.w - 40, S.h - 250) }); wake(2000);
  setTimeout(() => { sweep = -0.3; play('done'); }, 700);
  const t = game.time, h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; $('#done p').textContent = `${P.length} pieces in ${h ? h + ' h ' : ''}${h || m ? m + ' min' : Math.floor(t) + ' seconds'}.`;
  setTimeout(() => { if (mode === 'done') $('#done').hidden = false; }, 1700);
}

/* setup panel */
let seed = (Math.random() * 1e9) | 0, now = {}, turnN = 0;
const press = (box, v) => box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === String(v)));
$('#pics').innerHTML = PICS.map(([id, t, a]) => `<button data-v="${id}" aria-label="${t}, ${a}" style="background-image:url(pics/${id}-s.jpg)"></button>`).join('');
$('#size').innerHTML = [250, 500].map((n) => `<button data-v="${n}"><span class="big">${n}</span><small></small></button>`).join('');
$('#style').innerHTML = Object.entries(CUTS).map(([k, [n, d]]) => { const c = Jigsaw.cut({ cols: 5, rows: 3, q: 1, style: k, seed: 12 }); return `<button data-v="${k}"><svg viewBox="-.05 -.05 ${(c.W + 0.1).toFixed(2)} ${(c.H + 0.1).toFixed(2)}"><path d="${c.lines.map((l) => 'M' + l.map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L')).join('')}"/></svg><b>${n}</b><small>${d}</small></button>`; }).join('');
$('#table').innerHTML = [['walnut', '#6b442b'], ['oak', '#cfa878'], ['slate', '#565c61']].map(([k, c]) => `<button data-v="${k}"><i style="background:${c}"></i>${k[0].toUpperCase() + k.slice(1)}</button>`).join('');
async function preview() {
  const n = ++turnN, b = $('#start'); b.disabled = true; store.set('setup', conf);
  press($('#pics'), conf.pic); press($('#size'), conf.size); press($('#style'), conf.style); press($('#table'), conf.table); $('#turn').checked = conf.turn;
  const info = PICS.find((p) => p[0] === conf.pic), cap = $('#cap'); cap.textContent = ''; const s = document.createElement('b'); s.textContent = info ? info[1] : 'Your picture'; cap.append(s, info ? ', ' + info[2] : '');
  let img; try { img = await loadPicture(conf.pic); } catch { if (n !== turnN) return; cap.textContent = 'That picture could not be opened. Try a JPEG or PNG.'; if (conf.pic === 'own') ownBlob = null; b.textContent = 'Choose another picture'; return; }
  if (n !== turnN || mode !== 'setup') return;
  if (!info && Math.max(img.naturalWidth, img.naturalHeight) < 1100) cap.append(' is small, so it will look soft up close.');
  $('#size').querySelectorAll('button').forEach((q) => { const l = Jigsaw.layout(img.naturalWidth / img.naturalHeight, +q.dataset.v); q.querySelector('small').textContent = `${l.cols} by ${l.rows}, ${l.cols * l.rows} pieces`; });
  now.pic = make(img, conf.size, conf.style, seed); frameSetup(); sweep = -0.3; b.disabled = false; b.textContent = 'Start puzzle';
}
const choose = (box, key, num) => $(box).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; conf[key] = num ? +b.dataset.v : b.dataset.v; if (key === 'table') { S.setTable(conf.table); press($(box), conf.table); store.set('setup', conf); wake(); } else preview(); });
choose('#pics', 'pic'); choose('#size', 'size', true); choose('#style', 'style'); choose('#table', 'table');
$('#turn').addEventListener('change', (e) => { conf.turn = e.target.checked; store.set('setup', conf); });
function own(f) { if (!f || mode !== 'setup') return; ownBlob = f; delete pictures.own; conf.pic = 'own'; preview(); }
$('#file').addEventListener('change', (e) => { own(e.target.files[0]); e.target.value = ''; });
window.addEventListener('dragover', (e) => e.preventDefault()); window.addEventListener('drop', (e) => { e.preventDefault(); own([...e.dataTransfer.files].find((f) => f.type.startsWith('image/'))); });
window.addEventListener('paste', (e) => own([...e.clipboardData.files].find((f) => f.type.startsWith('image/'))));
$('#start').addEventListener('click', start);
$('#resume').addEventListener('click', async () => { wakeAudio(); if (!(await resume().catch(() => false))) { $('#resume').hidden = true; preview(); } });
async function setup() {
  if (held) place(true); clearTimeout(saving); saveNow(); mode = 'setup'; game = null; hover = null; act = null; try { sessionStorage.removeItem('piecework-on'); } catch {}
  document.body.classList.remove('playing', 'won'); $('#setup').classList.remove('away'); $('#done').hidden = true; seed = (Math.random() * 1e9) | 0; if (conf.pic === 'own' && !ownBlob) conf.pic = 'irises';
  await offer(); preview();
}
let thumb; async function offer() {
  const s = await idb('readonly', (o) => o.get('game')), r = $('#resume'); r.hidden = !s; if (!s) return;
  if (thumb) URL.revokeObjectURL(thumb); thumb = s.pic === 'own' ? URL.createObjectURL(s.blob) : null; r.querySelector('img').src = thumb || `pics/${s.pic}-s.jpg`;
  r.querySelector('b').textContent = `Continue ${s.title}`; r.querySelector('small').textContent = `${s.joined} of ${s.n} joined, ${clock(s.time)}. Starting a new one replaces it.`;
}
$('#b-new').addEventListener('click', setup); $('#again').addEventListener('click', setup); $('#admire').addEventListener('click', () => { $('#done').hidden = true; });
$('#b-in').addEventListener('click', () => zoomAt(0.75)); $('#b-out').addEventListener('click', () => zoomAt(1.33)); $('#b-fit').addEventListener('click', fitAll);
const showSound = () => { $('#b-sound use').setAttribute('href', sound ? '#s-snd' : '#s-mute'); $('#b-sound').setAttribute('aria-pressed', !sound); $('#b-sound').title = sound ? 'Sound on' : 'Sound off'; };
$('#b-sound').addEventListener('click', () => { sound = !sound; store.set('sound', sound); wakeAudio(); play('snap'); showSound(); });

/* picture panel: drag to move, click to enlarge */
{ const r = $('#ref'); let d = null; r.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; const b = r.getBoundingClientRect(); d = { x: e.clientX - b.left, y: e.clientY - b.top, sx: e.clientX, sy: e.clientY, m: false }; r.setPointerCapture(e.pointerId); });
  r.addEventListener('pointermove', (e) => { if (!d) return; if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 5) d.m = true; if (d.m) { const b = r.getBoundingClientRect(); r.style.right = 'auto'; r.style.left = Math.max(8 - b.width * 0.5, Math.min(innerWidth - b.width * 0.5, e.clientX - d.x)) + 'px'; r.style.top = Math.max(8, Math.min(innerHeight - 80, e.clientY - d.y)) + 'px'; } });
  const end = () => { if (d && !d.m) { const b = r.classList.toggle('big'); if (b) { r.style.left = 'auto'; r.style.right = '16px'; r.style.top = '78px'; } } d = null; }; r.addEventListener('pointerup', end); r.addEventListener('pointercancel', () => (d = null)); r.querySelector('button').addEventListener('click', () => showRef(false)); }

/* help */
const KEYS = S.touch ? [['Drag a piece', 'Move it. Let go near its neighbour and it clicks in.'], ['Tap a piece', 'Turn it a quarter'], ['Tap with a second finger', 'Turn the piece you are dragging'], ['Drag the table', 'Look around'], ['Pinch', 'Zoom'], ['Select', 'Draw a box around pieces to move them together']]
  : [['Click a piece', 'Pick it up. Click again to put it down.'], ['Or drag it', 'Let go near its neighbour and it clicks in'], ['R, Space or right-click', 'Turn it a quarter (Q turns it back)'], ['Drag the table', 'Look around. Arrow keys work too.'], ['Pinch, or + and -', 'Zoom (F shows everything)'], ['Shift and drag', 'Draw a box around pieces to move them together'], ['Alt and drag', 'Tilt and swing the view'], ['Esc', 'Put the piece back where it was'], ['X, T, P, G, H', 'Edges, tidy, picture, guide, hint']];
$('#keys').innerHTML = KEYS.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
$('#wheel').innerHTML = [['auto', 'Automatic'], ['pan', 'Pans'], ['zoom', 'Zooms']].map(([v, n]) => `<button data-v="${v}">${n}</button>`).join(''); press($('#wheel'), wheel);
$('#wheel').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; wheel = b.dataset.v; store.set('wheel', wheel); press($('#wheel'), wheel); });
const openHelp = () => $('#help').showModal(); $('#b-help').addEventListener('click', openHelp); $('#h-ok').addEventListener('click', () => $('#help').close());

window.addEventListener('resize', () => { S.resize(); if (mode === 'setup') frameSetup(); else if (puz) { camT.d = Math.min(camT.d, farLimit()); } wake(); });
S.resize(); S.setTable(TABLES_OK(conf.table)); showSound(); requestAnimationFrame(frame);
function TABLES_OK(k) { return S.TABLES[k] ? k : 'walnut'; }
(async () => {
  let on = false; try { on = sessionStorage.getItem('piecework-on') === '1'; } catch {}
  if (on && (await resume().catch(() => false))) { Object.assign(V, camT); S.place(); return; }
  await offer(); await preview(); Object.assign(V, camT); S.place();
})();
window.piecework = { get state() { return { P, groups, held, mode, camT, game }; }, S, rest, grab, place, settle, join };
}
