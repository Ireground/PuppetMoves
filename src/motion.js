// PuppetMoves - the dance: In and stops on the beat, keyframes, recorded moves, and finding the beat of a song.
// Time is counted in beats, and everything goes round in a loop.
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Motion = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mod = (a, b) => ((a % b) + b) % b, Z = { x: 0, y: 0, r: 0 }, NB = 24; // recorded points per beat
  const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, r: a.r + (b.r - a.r) * t }), plus = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, r: a.r + b.r });
  const swing = t => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
  /** 0..1 on its way to a landing that is exactly on the beat */
  function ease(t, kind) {
    t = clamp(t, 0, 1); if (kind === 'snappy') return swing((t - 0.5) / 0.5);
    if (kind === 'springy') { const u = clamp((t - 0.15) / 0.85, 0, 1), c = 2.2, w = u - 1; return swing(u / 0.55) * (1 + (c + 1) * w * w * w + c * w * w); }
    return swing(t);
  }
  /** the round: In, Stop 1, (In,) Stop 2, ... and back to In. [{pose, at}], the last one is In again */
  function steps(poses, back) {
    const o = [{ pose: 0, at: 0, k: 'in' }]; let t = 0; for (let i = 1; i < poses.length; i++) { t += poses[i].to; o.push({ pose: i, at: t, k: 'to' }); if (back || i === poses.length - 1) { t += poses[i].ret; o.push({ pose: 0, at: t, k: 'ret', of: i }); } }
    return o;
  }
  const roundLen = st => { const s = steps(st.poses, st.back); return s.length > 1 ? s[s.length - 1].at : 4; };
  const dancing = st => st.poses.length > 1;
  /** how many beats until everything is back where it started */
  function loopLen(st) { const e = dancing(st) ? Math.max(1, ...st.parts.filter(p => p.type !== 'still' && p.on !== false).map(p => p.every || 1)) : 1; return roundLen(st) * e * (st.rounds || 1); }
  const poseOf = (st, i, id) => (st.poses[i].v && st.poses[i].v[id]) || Z;
  function beatValue(st, p, b) {
    if (!dancing(st) || p.on === false) return poseOf(st, 0, p.id);
    const s = steps(st.poses, st.back), C = s[s.length - 1].at, u = mod((b - (p.lag || 0)) / (p.every || 1), C); let i = 1; while (i < s.length - 1 && u >= s[i].at) i++;
    const a = s[i - 1], c = s[i], base = poseOf(st, 0, p.id), v = lerp(poseOf(st, a.pose, p.id), poseOf(st, c.pose, p.id), ease((u - a.at) / (c.at - a.at || 1), p.ease)), k = (p.amt == null ? 100 : p.amt) / 100;
    return { x: base.x + (v.x - base.x) * k, y: base.y + (v.y - base.y) * k, r: base.r + (v.r - base.r) * k };
  }
  /** keyframes go round: after the last one it glides to the first one of the next loop */
  function keyValue(keys, b, L) {
    if (!keys || !keys.length) return Z; const k = keys.filter(q => q.t < L - 1e-6); if (!k.length) return Z; if (k.length === 1) return k[0]; b = mod(b, L);
    let i = k.findIndex(q => q.t > b); if (i < 0) i = k.length; const a = i ? k[i - 1] : k[k.length - 1], c = k[i % k.length], ta = i ? a.t : a.t - L, tc = i < k.length ? c.t : c.t + L; return lerp(a, c, swing((b - ta) / (tc - ta || 1)));
  }
  function setKey(p, t, v) { p.keys = p.keys || []; const o = p.keys.find(k => Math.abs(k.t - t) < 0.02), n = { x: v.x, y: v.y, r: v.r }; if (o) Object.assign(o, n); else { p.keys.push({ t, ...n }); p.keys.sort((a, b) => a.t - b.t); } }

  // ---------- recorded moves: a ring of points ----------
  const cache = new WeakMap();
  const newRec = L => ({ len: L, d: new Array(Math.round(L * NB) * 3).fill(0) });
  function smoothed(rec, ms, bpm) {
    const c = cache.get(rec), tag = ms + '|' + bpm + '|' + (rec.n || 0); if (c && c.tag === tag) return c.d; const n = rec.d.length / 3, sig = ms / 1000 * bpm / 60 * NB, out = new Float64Array(rec.d.length);
    if (sig < 0.3) out.set(rec.d); else { const R = Math.min(Math.ceil(sig * 3), n), w = []; let s = 0; for (let i = -R; i <= R; i++) { const x = Math.exp(-i * i / (2 * sig * sig)); w.push(x); s += x; } for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { let a = 0; for (let j = -R; j <= R; j++) a += w[j + R] * rec.d[mod(i + j, n) * 3 + k]; out[i * 3 + k] = a / s; } }
    cache.set(rec, { tag, d: out }); return out;
  }
  function recValue(rec, b, ms, bpm) { if (!rec) return Z; const d = smoothed(rec, ms, bpm), n = d.length / 3, u = mod(b, rec.len) / rec.len * n, i = Math.floor(u) % n, j = (i + 1) % n, f = u - Math.floor(u), q = k => d[i * 3 + k] + (d[j * 3 + k] - d[i * 3 + k]) * f; return { x: q(0), y: q(1), r: q(2) }; }
  /** write from beat a to beat b (going round), in a straight line between the two values */
  function punch(rec, a, va, b, vb) { const n = rec.d.length / 3, i0 = Math.ceil(a / rec.len * n - 1e-9), i1 = Math.floor(b / rec.len * n + 1e-9); for (let i = i0; i <= i1; i++) { const t = b > a ? clamp((i / n * rec.len - a) / (b - a), 0, 1) : 1, v = lerp(va, vb, t), k = mod(i, n) * 3; rec.d[k] = v.x; rec.d[k + 1] = v.y; rec.d[k + 2] = v.r; } rec.n = (rec.n || 0) + 1; }
  /** when the loop gets longer, the recording repeats inside it */
  function fitRec(rec, L) { if (!rec || Math.abs(rec.len - L) < 1e-6) return rec; const o = newRec(L), n = o.d.length / 3, m = rec.d.length / 3; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) o.d[i * 3 + k] = rec.d[(i % m) * 3 + k]; if (L < rec.len) for (let i = 0, f = Math.min(NB / 2, n); i < f; i++) { const t = swing((i + 1) / (f + 1)); for (let k = 0; k < 3; k++) { const j = (n - f + i) * 3 + k; o.d[j] += (o.d[k] - o.d[j]) * t; } } return o; }

  // ---------- limits, so a paw doesn't end up in another postcode ----------
  const MAXR = 0.7; // 40 degrees
  function limit(p, v, size) { const k = p.type === 'pin' ? Math.max(0.12, (p.reach || 0.3) * 0.85) * size : p.type === 'root' ? size * 0.5 : size * 0.16, d = Math.hypot(v.x, v.y), f = d > k ? k / d : 1; return { x: v.x * f, y: v.y * f, r: clamp(v.r, -MAXR, MAXR) }; }
  function value(st, p, b, L = loopLen(st)) { return plus(plus(beatValue(st, p, b), keyValue(p.keys, b, L)), recValue(p.rec, b, st.smooth == null ? 60 : st.smooth, st.bpm)); }

  // ---------- pins that move together ----------
  /** what a move of "from" means for "to". Things on the other side of the group's middle do the mirrored or the opposite move */
  function linked(link, by, from, to, d) { if (from === to || link.mode === 'same') return d; const xs = link.ids.map(i => mid(by(i))), m = xs.reduce((a, b) => a + b, 0) / xs.length, sf = mid(by(from)) >= m, sg = mid(by(to)) >= m; if (sf === sg) return d; return link.mode === 'opposite' ? { x: -d.x, y: -d.y, r: -d.r } : { x: -d.x, y: d.y, r: -d.r }; }
  const mid = p => p.type === 'pin' ? p.x : p.poly ? p.poly.reduce((a, q) => a + q[0], 0) / p.poly.length : 0;
  /** the same pose seen in a mirror: left and right swap */
  function mirrorPose(st, v, axis) {
    const out = {}, ps = st.parts.filter(p => p.type !== 'still'), size = st.pic ? Math.max(st.pic.w, st.pic.h) : 1000;
    for (const p of ps) { let q = p; if (p.type === 'pin') { let bd = size * 0.14; for (const o of ps) if (o.type === 'pin') { const d = Math.hypot(2 * axis - p.x - o.x, p.y - o.y); if (d < bd) { bd = d; q = o; } } const l = st.links.find(l => l.ids.length === 2 && l.ids.includes(p.id)); if (l) q = ps.find(o => o.id === l.ids.find(i => i !== p.id)) || q; } const s = v[q.id]; if (s) out[p.id] = { x: -s.x, y: s.y, r: -s.r }; }
    return out;
  }

  // ---------- finding the beat ----------
  /** x: mono samples. Returns {bpm, first (seconds), sure 0..1} */
  function findBeat(x, sr) {
    const hop = Math.round(sr / 200), fr = sr / hop, n = Math.floor(x.length / hop); if (n < fr * 2) return null; const a = 1 - Math.exp(-2 * Math.PI * 160 / sr), low = new Float64Array(n), all = new Float64Array(n); let y = 0, z = 0;
    for (let i = 0; i < n; i++) { let e = 0, g = 0; for (let j = i * hop, q = j + hop; j < q; j++) { y += a * (x[j] - y); z += a * (y - z); e += z * z; const h = x[j] - y; g += h * h; } low[i] = Math.pow(e / hop, 0.35); all[i] = Math.pow(g / hop, 0.35); }
    const on = new Float64Array(n); for (let i = 3; i < n; i++) on[i] = Math.max(0, low[i] - (low[i - 2] + low[i - 3]) / 2) + 0.35 * Math.max(0, all[i] - (all[i - 2] + all[i - 3]) / 2);
    const W = Math.round(fr * 0.8); let s = 0; const flat = new Float64Array(n); for (let i = 0; i < n + W; i++) { if (i < n) s += on[i]; if (i - 2 * W >= 0) s -= on[i - 2 * W]; const c = i - W; if (c >= 0 && c < n) flat[c] = Math.max(0, on[c] - s / (2 * W)); } if (!flat.some(v => v > 1e-3)) return null;
    // a comb of beats laid over the whole song: the tempo where most hits fall on its teeth
    const comb = (bpm, fine) => { const P = 60 * fr / bpm, B = fine ? 200 : 48, h = new Float64Array(B); for (let i = 0; i < n; i++) if (flat[i] > 0) h[Math.floor(i / P % 1 * B)] += flat[i]; let best = 0, at = 0; const r = fine ? 3 : 1; for (let i = 0; i < B; i++) { let v = 0; for (let k = -r; k <= r; k++) v += h[(i + k + B) % B]; if (v > best) { best = v; at = i; } } return [best, at / B * P / fr]; };
    const T = n / fr, ac = b => { const l = 60 * fr / b, i0 = Math.floor(l), f = l - i0; let v = 0; for (let i = 0; i + i0 + 1 < n; i++) v += flat[i] * (flat[i + i0] * (1 - f) + flat[i + i0 + 1] * f); return v; };
    let total = 0, pw = 0; for (const v of flat) { total += v; pw += v * v; }
    const c = []; for (let b = 70; b <= 180; b += 0.5) { let v = 0; for (const [k, w] of [[1, 1], [2, 0.35], [4, 0.2]]) v += w * Math.max(ac(b / k), ac((b + 0.25) / k)); c.push([v * Math.exp(-0.5 * (Math.log2(b / 126) / 0.75) ** 2), b]); } c.sort((p, q) => q[0] - p[0]);
    let best = [0, 0, 0]; const step = Math.min(0.05, 6 / T * 0.5), try_ = [1, 1.5, 2 / 3, 4 / 3, 0.75, 2, 0.5].map(k => c[0][1] * k).filter(b => b >= 69 && b <= 181); // 3:2 mix-ups are settled by where the hits really fall
    for (const b0 of try_) for (let b = b0 - 1.2; b <= b0 + 1.2; b += step) { const [q, f] = comb(b), v = q * Math.exp(-0.5 * (Math.log2(b / 126) / 0.9) ** 2); if (v > best[0]) best = [v, b, f]; }
    for (let b = best[1] - step * 1.5, m = best[1] + step * 1.5, q = [0]; b <= m; b += step / 12) { const r = comb(b, true); if (r[0] > q[0]) { q = r; best = [r[0], b, r[1]]; } }
    let bpm = best[1]; const r = Math.round(bpm), h = Math.round(bpm * 2) / 2, near = Math.max(0.03, 2 / T); if (Math.abs(r - bpm) < near) bpm = r; else if (Math.abs(h - bpm) < near / 2) bpm = h; let f = comb(bpm, true)[1];
    // the comb gives the rise of the hit, look for its very start in the samples
    const P = 60 / bpm; let off = [], cnt = Math.min(64, Math.floor(T / P) - 1); for (let k = 0; k < cnt; k++) { const c0 = Math.round((f + k * P) * sr), q = Math.round(0.035 * sr), i0 = Math.max(0, c0 - q), i1 = Math.min(x.length, c0 + q); let m = 0; for (let i = i0; i < i1; i++) m = Math.max(m, Math.abs(x[i])); if (m < 0.02) continue; let pre = 0; for (let i = Math.max(0, i0 - q); i < i0; i++) pre = Math.max(pre, Math.abs(x[i])); if (pre > m * 0.5) continue; for (let i = i0; i < i1; i++) if (Math.abs(x[i]) > pre + (m - pre) * 0.25) { off.push(i / sr - (f + k * P)); break; } }
    if (off.length > 3) { off.sort((p, q) => p - q); f += off[off.length >> 1]; }
    f = mod(f, P); if (P - f < 0.012) f = 0; const lvl = comb(bpm, true)[0] / (total || 1); return { bpm: Math.round(bpm * 100) / 100, first: f, sure: clamp((lvl - 0.05) / 0.5, 0, 1) };
  }
  /** ProRes keeps the colour of see-through pixels: give them their neighbour's, so edges never turn dark */
  function bleed(px, w, h) { const u = new Uint32Array(px.buffer, px.byteOffset, w * h), go = (i, d, n) => { let c = 0, has = false; for (let k = 0; k < n; k++, i += d) { const v = u[i]; if (v >>> 24) { c = v & 0xffffff; has = true; } else if (has && !(v & 0xffffff)) u[i] = c; } }; for (let y = 0; y < h; y++) { go(y * w, 1, w); go(y * w + w - 1, -1, w); } for (let x = 0; x < w; x++) { go(x, w, h); go((h - 1) * w + x, -w, h); } return px; }
  const frames = (st, times) => Math.max(1, Math.round(loopLen(st) * times * 60 / st.bpm * st.fps));
  return { clamp, mod, Z, NB, lerp, plus, swing, ease, steps, roundLen, loopLen, dancing, poseOf, beatValue, keyValue, setKey, newRec, recValue, punch, fitRec, limit, value, linked, mid, mirrorPose, findBeat, bleed, frames };
});
