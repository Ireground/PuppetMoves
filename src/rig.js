// PuppetMoves - the puppet: a mesh over the picture, bent as rigidly as possible by pins and zones.
// Everything here is plain maths in picture pixels, so the preview, the export and the tests share it.
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./vendor/delaunator.min.js')); else root.Rig = make(root.Delaunator); })(typeof self !== 'undefined' ? self : this, function (Delaunator) {
  'use strict';
  Delaunator = Delaunator.default || Delaunator;
  const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const inPoly = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  const segDist = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };
  const polyDist = (p, x, y) => { let d = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) d = Math.min(d, segDist(x, y, p[j], p[i])); return d; };
  const area = p => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(a / 2); };
  const centre = p => { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; };

  // ---------- rigid moves: p' = R p + t ----------
  const ID = { c: 1, s: 0, x: 0, y: 0 };
  const apply = (T, x, y) => [T.c * x - T.s * y + T.x, T.s * x + T.c * y + T.y];
  const undo = (T, x, y) => { x -= T.x; y -= T.y; return [T.c * x + T.s * y, -T.s * x + T.c * y]; };
  const local = (v, px, py) => { const c = Math.cos(v.r || 0), s = Math.sin(v.r || 0); return { c, s, x: px - c * px + s * py + (v.x || 0), y: py - s * px - c * py + (v.y || 0) }; };
  const mul = (A, B) => { const [x, y] = apply(A, B.x, B.y); return { c: A.c * B.c - A.s * B.s, s: A.s * B.c + A.c * B.s, x, y }; };

  // ---------- the mesh ----------
  /** alpha: Uint8 map of aw x ah for a picture of W x H. cuts: [[x,y],...] lines where the picture comes apart. */
  function mesh(alpha, aw, ah, W, H, cuts = []) {
    const TH = 10, kx = aw / W, ky = ah / H; let n = 0; for (let i = 0; i < alpha.length; i++) if (alpha[i] > TH) n++;
    const s = Math.max(Math.max(W, H) / 60, Math.sqrt(n / (kx * ky) / 1700 / 0.866)), pts = [];
    const sum = new Uint32Array((aw + 1) * (ah + 1)); for (let y = 0; y < ah; y++) for (let x = 0, r = 0; x < aw; x++) { r += alpha[y * aw + x] > TH; sum[(y + 1) * (aw + 1) + x + 1] = sum[y * (aw + 1) + x + 1] + r; }
    const any = (x0, y0, x1, y1) => { x0 = Math.max(0, Math.floor(x0 * kx)); y0 = Math.max(0, Math.floor(y0 * ky)); x1 = Math.min(aw, Math.ceil(x1 * kx)); y1 = Math.min(ah, Math.ceil(y1 * ky)); return x1 > x0 && y1 > y0 && sum[y1 * (aw + 1) + x1] - sum[y0 * (aw + 1) + x1] - sum[y1 * (aw + 1) + x0] + sum[y0 * (aw + 1) + x0] > 0; };
    const lines = [], cp = [];
    for (const c of cuts) {
      if (c.length < 2) continue; let len = 0; for (let i = 1; i < c.length; i++) len += Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]);
      const m = Math.max(2, Math.round(len / (s * 0.5))), ids = []; let i = 1, at = 0;
      for (let k = 0; k <= m; k++) { const want = len * k / m; let L; while (i < c.length && at + (L = Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1])) < want - 1e-6) { at += L; i++; } const q = Math.min(i, c.length - 1); L = Math.hypot(c[q][0] - c[q - 1][0], c[q][1] - c[q - 1][1]) || 1; const t = Math.min(1, (want - at) / L), x = c[q - 1][0] + (c[q][0] - c[q - 1][0]) * t, y = c[q - 1][1] + (c[q][1] - c[q - 1][1]) * t;
        let e = cp.findIndex(p => Math.hypot(p[0] - x, p[1] - y) < s * 0.22); if (e < 0) { e = cp.length; cp.push([x, y]); } if (ids[ids.length - 1] !== e) ids.push(e); }
      lines.push(ids);
    }
    for (const p of cp) pts.push(p);
    const row = s * 0.866; for (let j = -1, y = -row; y <= H + row; j++, y = j * row) for (let x = (j & 1 ? s / 2 : 0) - s; x <= W + s; x += s) if (any(x - s, y - s, x + s, y + s) && !cp.some(p => Math.hypot(p[0] - x, p[1] - y) < s * 0.45)) pts.push([x, y]);
    if (pts.length < 3) return null;
    const dt = Delaunator.from(pts).triangles, tri = [], cross = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    for (let i = 0; i < dt.length; i += 3) {
      const a = pts[dt[i]], b = pts[dt[i + 1]], c = pts[dt[i + 2]], o = cross(a, b, c[0], c[1]); if (Math.abs(o) < s * s * 0.004) continue; let hit = false;
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) * kx)), x1 = Math.min(aw - 1, Math.ceil(Math.max(a[0], b[0], c[0]) * kx)), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) * ky)), y1 = Math.min(ah - 1, Math.ceil(Math.max(a[1], b[1], c[1]) * ky)), g = Math.sign(o), tol = -s * 1.2 / Math.min(kx, ky);
      for (let y = y0; y <= y1 && !hit; y++) for (let x = x0; x <= x1; x++) if (alpha[y * aw + x] > TH) { const X = (x + 0.5) / kx, Y = (y + 0.5) / ky; if (cross(a, b, X, Y) * g >= tol && cross(b, c, X, Y) * g >= tol && cross(c, a, X, Y) * g >= tol) { hit = true; break; } }
      if (hit) tri.push(dt[i], dt[i + 1], dt[i + 2]);
    }
    if (!tri.length) return null;
    // cut: a point on a cut line gets one copy per side
    const N0 = pts.length, key = (a, b) => a < b ? a * N0 + b : b * N0 + a, cut = new Set(); for (const l of lines) for (let i = 1; i < l.length; i++) cut.add(key(l[i - 1], l[i]));
    if (cut.size) {
      const at = new Map(), orig = tri.slice(); for (let i = 0; i < tri.length; i++) if (tri[i] < cp.length) { if (!at.has(tri[i])) at.set(tri[i], []); at.get(tri[i]).push(i); }
      for (const [v, cs] of at) { const seen = new Set(); let first = true;
        for (const c0 of cs) { if (seen.has(c0)) continue; const comp = [c0]; seen.add(c0);
          for (let q = 0; q < comp.length; q++) { const t = comp[q] - comp[q] % 3; for (const d of cs) { if (seen.has(d)) continue; const u = d - d % 3; let share = false; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const p = orig[t + a]; if (p !== v && p === orig[u + b] && !cut.has(key(p, v))) share = true; } if (share) { seen.add(d); comp.push(d); } } }
          if (first) first = false; else { const id = pts.length; pts.push(pts[v].slice()); for (const c of comp) tri[c] = id; } } }
    }
    const map = new Int32Array(pts.length).fill(-1), X = [], T = new Uint32Array(tri.length); for (let i = 0; i < tri.length; i++) { let v = map[tri[i]]; if (v < 0) { v = map[tri[i]] = X.length / 2; X.push(pts[tri[i]][0], pts[tri[i]][1]); } T[i] = v; }
    const V = X.length / 2, nb = Array.from({ length: V }, () => new Map());
    for (let i = 0; i < T.length; i += 3) for (let k = 0; k < 3; k++) { const a = T[i + k], b = T[i + (k + 1) % 3], c = T[i + (k + 2) % 3], ux = X[2 * a] - X[2 * c], uy = X[2 * a + 1] - X[2 * c + 1], vx = X[2 * b] - X[2 * c], vy = X[2 * b + 1] - X[2 * c + 1], w = Math.max(0.05, Math.min(3, (ux * vx + uy * vy) / Math.abs(ux * vy - uy * vx))) / 2; nb[a].set(b, (nb[a].get(b) || 0) + w); nb[b].set(a, (nb[b].get(a) || 0) + w); }
    const off = new Uint32Array(V + 1), to = [], wt = []; for (let i = 0; i < V; i++) { for (const [j, w] of nb[i]) { to.push(j); wt.push(w); } off[i + 1] = to.length; }
    // where the picture really is
    let bx0 = aw, by0 = ah, bx1 = 0, by1 = 0; for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) if (alpha[y * aw + x] > 60) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    return { X: Float64Array.from(X), T, V, off, to: Uint32Array.from(to), wt: Float64Array.from(wt), s, W, H, size: Math.max(W, H), box: bx1 >= bx0 ? [bx0 / kx, by0 / ky, (bx1 + 1) / kx, (by1 + 1) / ky] : [0, 0, W, H] };
  }

  /** walking distance over the mesh, so a paw next to the belly is still far away from it */
  function walk(m, from) {
    const d = new Float64Array(m.V).fill(Infinity), heap = [], push = (k, v) => { let i = heap.length; heap.push([k, v]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[i][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
    for (const [v, k] of from) { d[v] = k; push(k, v); }
    while (heap.length) { const [k, v] = pop(); if (k > d[v]) continue; for (let e = m.off[v]; e < m.off[v + 1]; e++) { const j = m.to[e], q = k + Math.hypot(m.X[2 * v] - m.X[2 * j], m.X[2 * v + 1] - m.X[2 * j + 1]); if (q < d[j]) { d[j] = q; push(q, j); } } }
    if (from.length) for (let i = 0; i < m.V; i++) if (d[i] === Infinity) { let b = Infinity; for (const [v, k] of from) b = Math.min(b, k + Math.hypot(m.X[2 * v] - m.X[2 * i], m.X[2 * v + 1] - m.X[2 * i + 1])); d[i] = b; } // loose hairs
    return d;
  }

  // ---------- who rides on whom ----------
  function parents(parts) {
    const zones = parts.filter(p => p.poly), A = new Map(zones.map(z => [z.id, area(z.poly)])), out = new Map();
    for (const p of parts) {
      if (p.ride === 0) { out.set(p.id, null); continue; } const [x, y] = p.poly ? centre(p.poly) : [p.x, p.y]; let best = null;
      const fixed = p.ride && zones.find(z => z.id === p.ride && z !== p); if (fixed) best = fixed; else for (const z of zones) if (z !== p && (!p.poly || A.get(z.id) > A.get(p.id) * 1.02) && inPoly(z.poly, x, y) && (!best || A.get(z.id) < A.get(best.id))) best = z;
      out.set(p.id, best ? best.id : null);
    }
    for (const p of parts) { const seen = new Set([p.id]); let q = p.id; while ((q = out.get(q)) != null) { if (seen.has(q)) { out.set(p.id, null); break; } seen.add(q); } } // never in circles
    return out;
  }
  /** where every part is: Map id -> rigid move. v(id) gives {x, y, r} */
  function place(parts, par, v) {
    const out = new Map(), by = new Map(parts.map(p => [p.id, p]));
    const get = id => { if (id == null) return ID; if (out.has(id)) return out.get(id); const p = by.get(id), P = get(par.get(id)), T = p.type === 'still' ? P : mul(P, p.poly ? local(v(id), p.px, p.py) : local({ x: v(id).x, y: v(id).y }, p.x, p.y)); out.set(id, T); return T; };
    for (const p of parts) get(p.id); return out;
  }

  // ---------- binding: everything that only changes when you move pins or zones around ----------
  const PIN = 400, ZONE = 6, STILL = 60, GLUE = 0.03, EPS = 2e-4;
  function bind(m, parts) {
    const { V, X, off, to, wt } = m, par = parents(parts), zones = parts.filter(p => p.poly).map(p => ({ p, a: area(p.poly) })).sort((a, b) => a.a - b.a), dist = new Map(), S = m.size;
    const owner = new Array(V).fill(null), inner = new Float64Array(V);
    for (let i = 0; i < V; i++) for (const z of zones) if (inPoly(z.p.poly, X[2 * i], X[2 * i + 1])) { owner[i] = z.p; inner[i] = polyDist(z.p.poly, X[2 * i], X[2 * i + 1]); break; }
    const pins = [];
    for (const p of parts) {
      if (p.poly) { const f = []; for (let i = 0; i < V; i++) if (inPoly(p.poly, X[2 * i], X[2 * i + 1])) f.push([i, 0]); dist.set(p.id, walk(m, f)); continue; }
      let best = 0, bd = Infinity; for (let t = 0; t < m.T.length; t += 3) { const a = m.T[t], b = m.T[t + 1], c = m.T[t + 2], q = [[X[2 * a], X[2 * a + 1]], [X[2 * b], X[2 * b + 1]], [X[2 * c], X[2 * c + 1]]], d = inPoly(q, p.x, p.y) ? 0 : polyDist(q, p.x, p.y); if (d < bd) { bd = d; best = t; if (!d) break; } }
      const w = new Map(), core = [m.T[best], m.T[best + 1], m.T[best + 2]]; for (const v of core) { w.set(v, (w.get(v) || 0) + 2); for (let e = off[v]; e < off[v + 1]; e++) w.set(to[e], (w.get(to[e]) || 0) + 0.5); }
      let sum = 0, cx = 0, cy = 0; for (const x of w.values()) sum += x; const a = [...w].map(([v, x]) => { x /= sum; cx += x * X[2 * v]; cy += x * X[2 * v + 1]; return [v, x]; });
      pins.push({ p, a, cx, cy }); dist.set(p.id, walk(m, core.map(v => [v, Math.hypot(X[2 * v] - p.x, X[2 * v + 1] - p.y)])));
    }
    const reach = p => Math.max(m.s * 2, p.reach * S), hold = new Float64Array(V), movers = parts.filter(p => p.type !== 'still');
    for (let i = 0; i < V; i++) {
      const o = owner[i], still = o && o.type === 'still'; let k = 1;
      for (const p of movers) if (p !== o) { if (o && par.get(p.id) !== o.id) continue; k = Math.min(k, smooth((dist.get(p.id)[i] / reach(p) - 0.45) / 0.75)); }
      hold[i] = (o ? (still ? STILL : ZONE) * smooth((inner[i] + m.s * 0.3) / (still ? m.s * 1.2 : Math.min(reach(o) * 0.4, Math.sqrt(area(o.poly)) * 0.25))) : GLUE) * k;
    }
    // first guess for every point: a mix of the parts around it
    const M = parts.length + 1, mix = new Float32Array(V * M); for (let i = 0; i < V; i++) { let sum = 0; for (let j = 0; j < M; j++) { let w; if (j === M - 1) w = 0.12; else { const p = parts[j]; w = owner[i] === p && p.poly ? 1000 : 1 / Math.pow(dist.get(p.id)[i] / (p.type === 'still' ? S * 0.25 : reach(p)) + 0.12, 3); if (owner[i] && owner[i] !== p && p.poly && par.get(owner[i].id) === p.id) w = 0.001; } mix[i * M + j] = w; sum += w; } for (let j = 0; j < M; j++) mix[i * M + j] /= sum; }
    // factor the system once (Cuthill-McKee order, envelope Cholesky)
    const adj = Array.from({ length: V }, (_, i) => new Set(to.subarray(off[i], off[i + 1]))); for (const q of pins) for (const [a] of q.a) for (const [b] of q.a) if (a !== b) adj[a].add(b);
    const ord = [], seen = new Uint8Array(V), sweep = s0 => { const q = [s0], mark = new Set(q); for (let k = 0; k < q.length; k++) for (const j of [...adj[q[k]]].sort((a, b) => adj[a].size - adj[b].size)) if (!mark.has(j) && !seen[j]) { mark.add(j); q.push(j); } return q; };
    for (let i = 0; i < V; i++) if (!seen[i]) { let q = sweep(i); q = sweep(q[q.length - 1]); q = sweep(q[q.length - 1]); for (const j of q) { seen[j] = 1; ord.push(j); } } ord.reverse();
    const pos = new Uint32Array(V); ord.forEach((v, i) => { pos[v] = i; }); const lo = new Uint32Array(V), ptr = new Uint32Array(V + 1); for (let i = 0; i < V; i++) { let l = i; for (const j of adj[ord[i]]) l = Math.min(l, pos[j]); lo[i] = l; ptr[i + 1] = ptr[i] + i - l + 1; }
    const A = new Float64Array(ptr[V]), add = (a, b, w) => { let i = pos[a], j = pos[b]; if (j > i) return; A[ptr[i] + j - lo[i]] += w; };
    for (let i = 0; i < V; i++) { let d = hold[i] + EPS; for (let e = off[i]; e < off[i + 1]; e++) { d += wt[e]; add(i, to[e], -wt[e]); } add(i, i, d); } for (const q of pins) for (const [a, x] of q.a) for (const [b, y] of q.a) add(a, b, PIN * x * y);
    for (let i = 0; i < V; i++) { const li = lo[i], pi = ptr[i] - li; for (let j = li; j < i; j++) { const lj = lo[j], pj = ptr[j] - lj; let s = A[pi + j]; for (let k = Math.max(li, lj); k < j; k++) s -= A[pi + k] * A[pj + k]; A[pi + j] = s / A[pj + j]; } let s = A[pi + i]; for (let k = li; k < i; k++) s -= A[pi + k] * A[pi + k]; A[pi + i] = Math.sqrt(Math.max(1e-12, s)); }
    // front and behind
    const depth = new Float64Array(V); for (const p of movers) if (p.front) { const d = dist.get(p.id), r = reach(p) * 1.3; for (let i = 0; i < V; i++) { const k = p.front * Math.max(0, 1.05 - d[i] / r); if (Math.abs(k) > Math.abs(depth[i])) depth[i] = k; } }
    const n = m.T.length / 3, td = new Float64Array(n), o = [...Array(n).keys()]; for (let t = 0; t < n; t++) td[t] = depth[m.T[3 * t]] + depth[m.T[3 * t + 1]] + depth[m.T[3 * t + 2]]; o.sort((a, b) => td[a] - td[b] || a - b); const order = new Uint32Array(m.T.length); o.forEach((t, i) => { order[3 * i] = m.T[3 * t]; order[3 * i + 1] = m.T[3 * t + 1]; order[3 * i + 2] = m.T[3 * t + 2]; });
    return { m, parts, par, pins, owner, hold, mix, ord, pos, lo, ptr, A, order, dist, reach, buf: { P: new Float64Array(2 * V), C: new Float64Array(V), S: new Float64Array(V), B: new Float64Array(2 * V), Y: new Float64Array(2 * V) } };
  }

  /** the picture bent by the parts. Always starts from scratch, so a frame never depends on the one before it. */
  function solve(R, v, rounds = 14) {
    const { m, parts, par, pins, owner, hold, mix, ord, lo, ptr, A } = R, { V, X, off, to, wt } = m, { P, C, S, B, Y } = R.buf, T = place(parts, par, v), Ts = [...parts.map(p => T.get(p.id)), ID], M = Ts.length, G = new Float64Array(2 * V), F = new Float64Array(2 * V);
    if (parts.every(p => { const q = T.get(p.id); return Math.abs(q.x) + Math.abs(q.y) < 1e-6 && Math.abs(q.s) < 1e-9; })) { P.set(X); return P; }
    for (let i = 0; i < V; i++) {
      const x = X[2 * i], y = X[2 * i + 1]; let gx = 0, gy = 0; for (let j = 0; j < M; j++) { const w = mix[i * M + j], t = Ts[j]; if (w < 1e-6) continue; gx += w * (t.c * x - t.s * y + t.x); gy += w * (t.s * x + t.c * y + t.y); }
      P[2 * i] = gx; P[2 * i + 1] = gy; const o = owner[i], t = o ? T.get(o.id) : ID, h = hold[i]; F[2 * i] = h * (t.c * x - t.s * y + t.x) + EPS * gx; F[2 * i + 1] = h * (t.s * x + t.c * y + t.y) + EPS * gy;
    }
    for (const q of pins) { const t = T.get(q.p.id), [x, y] = apply(t, q.cx, q.cy); for (const [a, w] of q.a) { F[2 * a] += PIN * w * x; F[2 * a + 1] += PIN * w * y; } }
    for (let it = 0; it < rounds; it++) {
      for (let i = 0; i < V; i++) { let c = 0, s = 0; const xi = X[2 * i], yi = X[2 * i + 1], pi = P[2 * i], qi = P[2 * i + 1]; for (let e = off[i]; e < off[i + 1]; e++) { const j = to[e], w = wt[e], ex = xi - X[2 * j], ey = yi - X[2 * j + 1], fx = pi - P[2 * j], fy = qi - P[2 * j + 1]; c += w * (ex * fx + ey * fy); s += w * (ex * fy - ey * fx); } const l = Math.hypot(c, s) || 1; C[i] = l > 1e-12 ? c / l : 1; S[i] = s / l; }
      for (let i = 0; i < V; i++) { let bx = F[2 * i], by = F[2 * i + 1]; for (let e = off[i]; e < off[i + 1]; e++) { const j = to[e], w = wt[e] * 0.5, ex = X[2 * i] - X[2 * j], ey = X[2 * i + 1] - X[2 * j + 1], c = C[i] + C[j], s = S[i] + S[j]; bx += w * (c * ex - s * ey); by += w * (s * ex + c * ey); } B[2 * i] = bx; B[2 * i + 1] = by; }
      for (let i = 0; i < V; i++) { const o = ord[i], l = lo[i], p = ptr[i] - l; let x = B[2 * o], y = B[2 * o + 1]; for (let k = l; k < i; k++) { const a = A[p + k]; x -= a * Y[2 * k]; y -= a * Y[2 * k + 1]; } const d = A[p + i]; Y[2 * i] = x / d; Y[2 * i + 1] = y / d; }
      for (let i = V - 1; i >= 0; i--) { const l = lo[i], p = ptr[i] - l, d = A[p + i], x = Y[2 * i] /= d, y = Y[2 * i + 1] /= d; for (let k = l; k < i; k++) { const a = A[p + k]; Y[2 * k] -= a * x; Y[2 * k + 1] -= a * y; } const o = ord[i]; P[2 * o] = x; P[2 * o + 1] = y; }
    }
    return P;
  }
  return { mesh, bind, solve, parents, place, apply, undo, local, mul, inPoly, polyDist, segDist, area, centre, smooth, walk, ID };
});
