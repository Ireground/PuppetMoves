// PuppetMoves - drawing: the bent picture (WebGL, same picture for preview and export) and the background.
'use strict';
const W = 1920, H = 1080;
const Puppet = (() => {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; let gl, prog, u, vb, tb, ib, tex, img = null, count = 0, geo = null, order = null;
  function init() {
    gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true }); if (!gl) return false; const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p,t;uniform vec3 a,b;varying vec2 v;void main(){v=t;vec3 q=vec3(p,1.);gl_Position=vec4(dot(a,q)/960.-1.,1.-dot(b,q)/540.,0.,1.);}')); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying highp vec2 v;uniform sampler2D s;void main(){if(v.x<0.||v.y<0.||v.x>1.||v.y>1.)discard;gl_FragColor=texture2D(s,v);}'));
    gl.bindAttribLocation(prog, 0, 'p'); gl.bindAttribLocation(prog, 1, 't'); gl.linkProgram(prog); gl.useProgram(prog); u = { a: gl.getUniformLocation(prog, 'a'), b: gl.getUniformLocation(prog, 'b') }; vb = gl.createBuffer(); tb = gl.createBuffer(); ib = gl.createBuffer(); tex = null;
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.getExtension('OES_element_index_uint'); gl.viewport(0, 0, W, H); if (img) picture(img); if (geo) mesh(geo); if (order) setOrder(order); return true;
  }
  cv.addEventListener('webglcontextlost', e => e.preventDefault()); cv.addEventListener('webglcontextrestored', init);
  function picture(bm) { // sides that are powers of two, so small sizes stay smooth
    img = bm; if (!bm) return; const p2 = n => Math.min(4096, 2 ** Math.ceil(Math.log2(n))), c = document.createElement('canvas'); c.width = p2(bm.width); c.height = p2(bm.height); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bm, 0, 0, c.width, c.height);
    if (tex) gl.deleteTexture(tex); tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const af = gl.getExtension('EXT_texture_filter_anisotropic'); if (af) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  function mesh(m) { geo = m; const t = new Float32Array(m.X.length); for (let i = 0; i < m.V; i++) { t[2 * i] = m.X[2 * i] / m.W; t[2 * i + 1] = m.X[2 * i + 1] / m.H; } gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, t, gl.STATIC_DRAW); setOrder(m.T); }
  function setOrder(o) { order = o; count = o.length; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, o, gl.STATIC_DRAW); }
  /** A = [a, b, c, d, e, f]: x' = a x + b y + c, y' = d x + e y + f */
  function draw(P, A) {
    if (!gl || gl.isContextLost()) return; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (!tex || !geo || !P) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P), gl.DYNAMIC_DRAW); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.uniform3f(u.a, A[0], A[1], A[2]); gl.uniform3f(u.b, A[3], A[4], A[5]); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
  }
  return { cv, init, picture, mesh, setOrder, draw };
})();
const Back = (() => {
  let back = { img: null, frames: null, cache: new Map(), last: null }, onReady = () => {}; const clamp = Motion.clamp;
  function set(o) { for (const x of back.cache.values()) if (x.close) x.close(); back = { img: null, frames: null, cache: new Map(), last: null, ...o }; }
  async function grab(b, i) {
    if (b.cache.has(i)) return; b.cache.set(i, {}); let im = null; try { im = await createImageBitmap(await (await fetch(b.frames[i])).blob()); } catch (_) {}
    if (b !== back || !im) { if (im) im.close(); return; } b.cache.set(i, im); if (b.cache.size > 60) for (const [k, x] of b.cache) { if (b.cache.size <= 50) break; if (x.close && (k < b.want - 6 || k > b.want + 20)) { if (b.last === x) b.last = null; x.close(); b.cache.delete(k); } } if (i === b.want) onReady();
  }
  function ahead(f, n = 14) { const b = back; if (!b.frames) return; b.want = clamp(f, 0, b.frames.length - 1); for (let i = b.want; i <= Math.min(b.frames.length - 1, b.want + n); i++) grab(b, i); }
  function draw(c, f) { let im = back.img; if (back.frames) { ahead(f); const x = back.cache.get(back.want); if (x && x.close) back.last = x; im = back.last; } if (!im) return; const k = Math.min(W / im.width, H / im.height); c.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k); }
  return { set, draw, ahead, ready: f => { onReady = f; } };
})();
