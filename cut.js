// Jigsaw cutter. Pure geometry, no rendering. One unit = the side of an average piece.
(function (root) {
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Pick columns and rows close to the target count with near-square pieces.
  function layout(aspect, target) {
    let best = null;
    for (let c = 6; c <= 80; c++) for (let r = 6; r <= 80; r++) {
      const off = Math.abs(c * r - target) / target;
      if (off > 0.04) continue;
      const q = (aspect * r) / c;
      const score = Math.abs(Math.log(q)) * 3 + off * 4;
      if (!best || score < best.score) best = { cols: c, rows: r, q, score };
    }
    const q = Math.min(1.15, Math.max(0.87, best.q));
    return { cols: best.cols, rows: best.rows, q, aspect: (q * best.cols) / best.rows };
  }

  const STYLES = {
    ribbon: { t: 0.1, tv: 0.01, b: 0.035, c: 0.02, d: 0.02, ae: 0.035 },
    random: { t: 0.108, tv: 0.02, b: 0.09, c: 0.035, d: 0.035, ae: 0.075 },
    wave: { t: 0.1, tv: 0.014, b: 0.05, c: 0.025, d: 0.025, ae: 0.05 }
  };

  function bez(out, p0, p1, p2, p3, n) {
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
    }
  }

  // Points of one cut from A to B.
  function trace(e) {
    const { A, B } = e, dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz);
    if (e.border) return [A, B];
    const S = Math.min(len, 1.05) * e.size, k = S / len, f = e.flip;
    const P = (l, w) => [A[0] + dx * l - (dz / len) * w * S, A[1] + dz * l + (dx / len) * w * S];
    const out = [A];
    if (!e.knob) { bez(out, A, P(0.33, e.a), P(0.66, e.e), B, 6); return out; }
    const { t, b, c, d } = e, m = 0.5 + b;
    const p3 = P(m - t * k, f * (t + c)), p6 = P(m + t * k, f * (t + c));
    bez(out, A, P(0.2, e.a), P(m + d * k, f * (-t + c)), p3, 8);
    bez(out, p3, P(m + (-2 * t - d) * k, f * (3 * t + c)), P(m + (2 * t - d) * k, f * (3 * t + c)), p6, 14);
    bez(out, p6, P(m + d * k, f * (-t + c)), P(0.8, e.e), B, 8);
    out[out.length - 1] = B;
    return out;
  }

  function cut({ cols: C, rows: R, q, style, seed }) {
    const rnd = rng(seed), j = (a) => (rnd() * 2 - 1) * a, st = STYLES[style];
    const cw = Math.sqrt(q), ch = 1 / cw, W = C * cw, H = R * ch;
    const lines = [], top = [], bot = [];

    if (style === 'random') {
      // Every row gets its own column widths, so corners rarely line up.
      const spread = (n, size, lo, hi) => {
        const w = Array.from({ length: n }, () => lo + rnd() * (hi - lo)), s = w.reduce((a, b) => a + b);
        const o = [0]; for (const v of w) o.push(o[o.length - 1] + (v / s) * size); o[n] = size; return o;
      };
      const zs = spread(R, H, 0.9, 1.12);
      const xs = Array.from({ length: R }, () => spread(C, W, 0.8, 1.22));
      const nudge = (a) => a.map((x, c) => (c === 0 || c === C ? x : x + j(0.07)));
      const up = xs.map(nudge), dn = xs.map(nudge);
      for (let r = 0; r <= R; r++) {
        const vs = [], put = (x, side, c) => {
          let v = side === 'b' && vs.find((u) => u.b === undefined && Math.abs(u.x - x) < 0.3);
          if (v) { if (c > 0 && c < C) v.x = (v.x + x) / 2; } else vs.push((v = { x }));
          v[side] = c;
        };
        if (r > 0) dn[r - 1].forEach((x, c) => put(x, 'a', c));
        if (r < R) up[r].forEach((x, c) => put(x, 'b', c));
        vs.sort((a, b) => a.x - b.x);
        if (r > 0) { bot[r - 1] = []; vs.forEach((v, i) => { if (v.a !== undefined) bot[r - 1][v.a] = i; }); }
        if (r < R) { top[r] = []; vs.forEach((v, i) => { if (v.b !== undefined) top[r][v.b] = i; }); }
        lines.push(vs.map((v) => [v.x, zs[r] + (r === 0 || r === R ? 0 : j(0.05))]));
      }
    } else {
      const p = [rnd() * 6, rnd() * 6, rnd() * 6, rnd() * 6], fade = (d) => Math.min(1, d / 1.6);
      for (let r = 0; r <= R; r++) {
        const row = [];
        for (let c = 0; c <= C; c++) {
          let x = c * cw, z = r * ch;
          const fx = fade(Math.min(x, W - x)), fz = fade(Math.min(z, H - z));
          if (style === 'wave') {
            const ox = 0.5 * Math.sin(z * 0.85 + p[0]) + 0.2 * Math.sin(x * 0.7 + z * 0.4 + p[1]);
            const oz = 0.5 * Math.sin(x * 0.75 + p[2]) + 0.2 * Math.sin(z * 0.6 - x * 0.5 + p[3]);
            x += ox * fx; z += oz * fz;
          }
          if (c > 0 && c < C) x += j(0.045);
          if (r > 0 && r < R) z += j(0.045);
          row.push([x, z]);
        }
        lines.push(row);
        const id = row.map((_, i) => i);
        if (r < R) top[r] = id;
        if (r > 0) bot[r - 1] = id;
      }
    }

    const mk = (A, B, border, prev) => {
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      // Carry the slope through the corner so a ribbon reads as one continuous cut.
      const a = prev && !prev.border ? -prev.e : j(st.ae);
      return { A, B, border, knob: len > 0.5, flip: rnd() < 0.5 ? 1 : -1, size: 1, t: st.t + j(st.tv), b: j(st.b), c: j(st.c), d: j(st.d), a, e: j(st.ae) };
    };
    const hs = lines.map((v, r) => { let p; return v.slice(1).map((_, i) => (p = mk(v[i], v[i + 1], r === 0 || r === R, p))); });
    const vs = [];
    for (let r = 0; r < R; r++) {
      vs.push([]);
      for (let c = 0; c <= C; c++) vs[r].push(mk(lines[r][top[r][c]], lines[r + 1][bot[r][c]], c === 0 || c === C, style !== 'random' && r > 0 ? vs[r - 1][c] : null));
    }

    const own = new Map(), pcs = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const id = pcs.length, es = [];
      for (let i = top[r][c]; i < top[r][c + 1]; i++) es.push([hs[r][i], 0]);
      es.push([vs[r][c + 1], 0]);
      for (let i = bot[r][c + 1] - 1; i >= bot[r][c]; i--) es.push([hs[r + 1][i], 1]);
      es.push([vs[r][c], 1]);
      for (const [e] of es) own.has(e) ? own.get(e).push(id) : own.set(e, [id]);
      pcs.push({ es });
    }
    const outline = (p) => {
      const pts = [], tag = [];
      p.es.forEach(([e, rev], k) => {
        const q = e.pts || (e.pts = trace(e));
        for (let i = 0; i < q.length - 1; i++) { pts.push(rev ? q[q.length - 1 - i] : q[i]); tag.push(k); }
      });
      return { pts, tag };
    };
    // Shrink any two knobs that come too close inside one piece.
    for (let pass = 0; pass < 8; pass++) {
      const bad = new Set();
      for (const p of pcs) {
        const { pts, tag } = outline(p), n = pts.length;
        for (let a = 0; a < n; a++) for (let b = a + 11; b < n; b++) {
          if (tag[a] === tag[b] || a + n - b < 11) continue;
          const x = pts[a][0] - pts[b][0]; if (x > 0.085 || x < -0.085) continue;
          const z = pts[a][1] - pts[b][1];
          if (x * x + z * z < 0.0072) { bad.add(p.es[tag[a]][0]); bad.add(p.es[tag[b]][0]); }
        }
      }
      if (!bad.size) break;
      for (const e of bad) if (!e.border) { e.size *= 0.9; e.pts = null; }
    }

    const pieces = pcs.map((p, id) => {
      const { pts } = outline(p);
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, nb = new Set();
      for (const [e] of p.es) for (const o of own.get(e)) if (o !== id) nb.add(o);
      return {
        hx: cx - W / 2, hz: cz - H / 2, w: (x1 - x0) / 2, h: (z1 - z0) / 2, nb: [...nb],
        edge: p.es.some(([e]) => e.border), poly: pts.map(([x, z]) => [x - cx, z - cz])
      };
    });
    return { W, H, pieces, lines: [...hs.flat(), ...vs.flat()].map((e) => e.pts || trace(e)) };
  }
  root.Jigsaw = { layout, cut, rng };
})(typeof window === 'undefined' ? globalThis : window);
