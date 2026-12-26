'use strict';
/* Data: each state keeps its files in its own folder, and a file is fetched when it is first wanted, so only the state you fly
   in is ever downloaded. The state-wide layer comes first. Close-ups away from the home city are unpacked only when you get
   near them, and let go again when you leave, which keeps phones from running out of memory. */
SIM.data = (() => {
  const D = { world: null, base: null, insets: [] };

  /* SIM.files (written by build.py) lists every file with its size, which gives the progress bar real numbers. */
  const kept = new Map(), coming = new Map(); let stopper = null;
  D.got = 0;   // bytes received so far, unpacked
  D.size = (name) => SIM.files[SIM.here.dir + name] || 0;
  D.has = (name) => D.size(name) > 0;
  async function pull(name, quiet) {
    const url = 'data/' + SIM.here.dir + name; let r = null, why = null;
    for (let go = 0; go < 3 && !r; go++) {
      if (go) await new Promise((f) => setTimeout(f, 700 * go));
      try { r = await fetch(url, Object.assign({ signal: stopper.signal, cache: 'no-cache' }, quiet ? { priority: 'low' } : {})); if (!r.ok) { why = new Error('a map file is missing (' + r.status + ')'); if (r.status < 500) break; r = null; } } catch (e) { if (e.name === 'AbortError') throw e; why = e; r = null; }
    }
    if (!r || !r.ok) throw why && why.message.startsWith('a map') ? why : new Error('the map data did not arrive. Check the connection and try again');
    if (!r.body || !r.body.getReader) { const u = new Uint8Array(await r.arrayBuffer()); D.got += u.length; return u; }
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; D.got += value.length; }
    if (parts.length === 1) return parts[0]; const u = new Uint8Array(n); let k = 0; for (const p of parts) { u.set(p, k); k += p.length; } return u;
  }
  /* The bytes of one file. Asking twice while it is on its way gives the same promise; keep holds on to them for another time. */
  D.file = (name, keep) => {
    if (kept.has(name)) { const b = kept.get(name); if (!keep) kept.delete(name); return Promise.resolve(b); }
    if (!coming.has(name)) coming.set(name, pull(name).finally(() => coming.delete(name)));
    return coming.get(name).then((b) => { if (keep) kept.set(name, b); return b; });
  };
  /* Fetch ahead of need. The file waits in memory, still packed. */
  D.fetchAhead = (names) => { for (const n of names) if (D.has(n) && !kept.has(n)) D.file(n, true).catch(() => { /* asked for again when it is needed */ }); };
  /* Let go of packed bytes that were fetched ahead and have been unpacked since. */
  D.forget = (names) => { for (const n of names) kept.delete(n); };
  /* Begin with a state, or change to another before anything has been built: whatever was on its way is dropped. */
  D.open = (st) => { if (stopper) stopper.abort(); stopper = new AbortController(); kept.clear(); coming.clear(); D.got = 0; SIM.here = st; };

  /* The heights are zlib data written as base64 text, because some hosts will not serve bare binary files. */
  const unpack64 = (u) => { const s = atob(new TextDecoder().decode(u)), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return b; };

  /* zlib inflate. Uses the browser's DecompressionStream when present, else a small built-in decoder. */
  async function inflate(bytes, outLen) {
    if (typeof DecompressionStream === 'function') {
      try {
        const ds = new DecompressionStream('deflate');
        const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
        return new Uint8Array(buf);
      } catch (e) { /* fall through to the built-in decoder */ }
    }
    return inflateJS(bytes, outLen);
  }

  function inflateJS(src, outLen) {
    const out = new Uint8Array(outLen);
    let ip = 2, op = 0, bb = 0, bn = 0; // skip the two-byte zlib header
    const bits = (n) => { while (bn < n) { bb |= src[ip++] << bn; bn += 8; } const v = bb & ((1 << n) - 1); bb >>>= n; bn -= n; return v; };
    const build = (lens) => {
      const cnt = new Uint16Array(16), off = new Uint16Array(16), sym = new Uint16Array(lens.length);
      for (const l of lens) cnt[l]++;
      cnt[0] = 0;
      for (let i = 1; i < 16; i++) off[i] = off[i - 1] + cnt[i - 1];
      for (let i = 0; i < lens.length; i++) if (lens[i]) sym[off[lens[i]]++] = i;
      return { cnt, sym };
    };
    const dec = (h) => {
      let code = 0, first = 0, idx = 0;
      for (let len = 1; len < 16; len++) {
        code |= bits(1);
        const c = h.cnt[len];
        if (code - c < first) return h.sym[idx + (code - first)];
        idx += c; first += c; first <<= 1; code <<= 1;
      }
      throw new Error('bad huffman code');
    };
    const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    const ORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    let fixL = null, fixD = null, last = 0;
    while (!last) {
      last = bits(1); const type = bits(2);
      if (type === 0) {
        bb = 0; bn = 0; const len = src[ip] | (src[ip + 1] << 8); ip += 4;
        out.set(src.subarray(ip, ip + len), op); op += len; ip += len; continue;
      }
      let hl, hd;
      if (type === 1) {
        if (!fixL) {
          const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288);
          fixL = build(l); fixD = build(new Uint8Array(30).fill(5));
        }
        hl = fixL; hd = fixD;
      } else {
        const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = new Uint8Array(19);
        for (let i = 0; i < nc; i++) cl[ORD[i]] = bits(3);
        const hc = build(cl), lens = new Uint8Array(nl + nd);
        for (let i = 0; i < nl + nd;) {
          const s = dec(hc);
          if (s < 16) lens[i++] = s;
          else { let rep = 0, v = 0; if (s === 16) { v = lens[i - 1]; rep = 3 + bits(2); } else if (s === 17) rep = 3 + bits(3); else rep = 11 + bits(7); while (rep--) lens[i++] = v; }
        }
        hl = build(lens.subarray(0, nl)); hd = build(lens.subarray(nl));
      }
      for (;;) {
        const s = dec(hl);
        if (s < 256) out[op++] = s;
        else if (s === 256) break;
        else {
          const k = s - 257, len = LB[k] + bits(LE[k]), ds = dec(hd), dist = DB[ds] + bits(DE[ds]);
          for (let i = 0; i < len; i++, op++) out[op] = out[op - dist];
        }
      }
    }
    return out;
  }

  /* Pictures: WebP bytes -> ImageBitmap, without any colour management so stored numbers survive. */
  D.bitmap = async (bytes) => {
    const blob = new Blob([bytes], { type: 'image/webp' });
    try { return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch (e) { /* older engines take no options */ }
    try { return await createImageBitmap(blob); } catch (e) { /* or have no createImageBitmap for blobs */ }
    const url = URL.createObjectURL(blob);
    try { const im = new Image(); im.src = url; await im.decode(); return im; } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
  };
  /* Pixel values of a picture, read back in strips to keep memory low. pick(rgba, count, offset) copies what is wanted. */
  async function read(bytes, w, h, pick) {
    const bm = await D.bitmap(bytes), strip = 256;
    const cv = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, strip) : Object.assign(document.createElement('canvas'), { width: w, height: strip });
    const cx = cv.getContext('2d', { willReadFrequently: true });
    for (let y = 0; y < h; y += strip) {
      const n = Math.min(strip, h - y);
      cx.drawImage(bm, 0, y, w, n, 0, 0, w, n);
      pick(cx.getImageData(0, 0, w, n).data, w * n, y * w);
    }
    if (bm.close) bm.close();
  }
  const grey = async (bytes, w, h) => { const o = new Uint8Array(w * h); await read(bytes, w, h, (p, n, k) => { for (let i = 0; i < n; i++) o[k + i] = p[i * 4 + 1]; }); return o; };
  D.grey = grey;

  /* Coarse heights: gradient-predicted residuals in whole metres, zigzag coded, split in two byte planes. */
  function unpackCoarse(raw, w, h) {
    const n = w * h, v = new Int32Array(n);
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
      const zz = raw[k] | (raw[n + k] << 8), r = (zz >>> 1) ^ -(zz & 1);
      const L = i ? v[k - 1] : j ? v[k - w] : 0, U = j ? v[k - w] : L, UL = i && j ? v[k - w - 1] : j ? U : L;
      const mn = L < U ? L : U, mx = L < U ? U : L;
      v[k] = (UL >= mx ? mn : UL <= mn ? mx : L + U - UL) + r;
    }
    return v;
  }
  /* Full grid = coarse grid interpolated x4 + detail. Detail levels are companded: fine steps near zero, coarse on cliffs. */
  function buildHeights(c, cw, ch, det, K, M) {
    const w = cw * 4, h = ch * 4, H = new Float32Array(w * h), lut = new Float32Array(256), ix = new Int32Array(w), fx = new Float32Array(w);
    for (let l = 0; l < 256; l++) { const u = Math.abs(l - 128); lut[l] = Math.sign(l - 128) * (K * u + M * u * u); }
    for (let i = 0; i < w; i++) { const p = (i + 0.5) / 4 - 0.5; ix[i] = clamp(Math.floor(p), 0, cw - 2); fx[i] = clamp(p - ix[i], 0, 1); }
    for (let j = 0, k = 0; j < h; j++) {
      const p = (j + 0.5) / 4 - 0.5, jy = clamp(Math.floor(p), 0, ch - 2), fy = clamp(p - jy, 0, 1), a = jy * cw, b = a + cw;
      for (let i = 0; i < w; i++, k++) {
        const x = ix[i], f = fx[i], t = c[a + x] + (c[a + x + 1] - c[a + x]) * f, u = c[b + x] + (c[b + x + 1] - c[b + x]) * f;
        H[k] = t + (u - t) * fy + lut[det[k]];
      }
    }
    return H;
  }
  async function heights(n) {
    const g = D.world.terrain[n], T = D.world.terrain;
    const far = n !== 'base' && n !== 'home', [z, wb] = await Promise.all([D.file('h_' + n + '.txt', far).then(unpack64), D.file('h_' + n + '.webp', far)]);
    const [raw, det] = await Promise.all([inflate(z, g.w * g.h / 8), grey(wb, g.w, g.h)]);
    return summits(Object.assign({}, g, { H: buildHeights(unpackCoarse(raw, g.w / 4, g.h / 4), g.w / 4, g.h / 4, det, T.K, T.M) }));
  }
  /* Sampling rounds off sharp summits. Raise each charted peak to its published height, as a cone about one cell wide. */
  function summits(g) {
    const H = g.H, s = Math.max(1.15 * g.cell, 170), n = Math.ceil(2.4 * s / g.cell);
    for (const p of D.world.peaks) {
      const ci = Math.round((p.x - g.x0) / g.cell - 0.5), cj = Math.round((p.y - g.y0) / g.cell - 0.5), r = Math.ceil(480 / g.cell); if (ci < r + n || cj < r + n || ci >= g.w - r - n || cj >= g.h - r - n) continue;
      let bi = ci, bj = cj; for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) if (H[j * g.w + i] > H[bj * g.w + bi]) { bi = i; bj = j; }
      const up = p.el * FT - H[bj * g.w + bi]; if (up < 1 || up > 320) continue;
      for (let j = bj - n; j <= bj + n; j++) for (let i = bi - n; i <= bi + n; i++) { const d2 = ((i - bi) ** 2 + (j - bj) ** 2) * g.cell * g.cell; H[j * g.w + i] += up * Math.exp(-d2 / (s * s)); }
    }
    return g;
  }

  function sampleGrid(g, x, y) {
    let fx = (x - g.x0) / g.cell - 0.5, fy = (y - g.y0) / g.cell - 0.5;
    fx = clamp(fx, 0, g.w - 1.001); fy = clamp(fy, 0, g.h - 1.001);
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * g.w + i, H = g.H;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + g.w] * (1 - u) + H[k + g.w + 1] * u) * v;
  }
  /* Ground elevation in metres MSL. The fine grids blend in over 3 km at their edges, exactly as in the shader. */
  D.ground = (x, y) => {
    const hb = sampleGrid(D.base, x, y);
    for (const g of D.insets) {
      const b = g.box, d = Math.min(x - b[0], b[2] - x, y - b[1], b[3] - y);
      if (d > 0) { const w = Math.min(1, d / 3000); return hb + (sampleGrid(g, x, y) - hb) * w; }
    }
    return hb;
  };
  D.inBounds = (x, y) => { const g = D.base; return x > g.x0 + 600 && y > g.y0 + 600 && x < g.x0 + g.w * g.cell - 600 && y < g.y0 + g.h * g.cell - 600; };

  /* Land types (town, trees, farmland) with the distance to water in the fourth channel. */
  D.landMap = async (n) => {
    const T = D.world.terrain, c = T.cls[n], o = new Uint8Array(c.w * c.h * 4).fill(0);
    await read(await D.file('k_' + n + '.webp'), c.w, c.h, (p, m, k) => { for (let i = 0; i < m; i++) { const q = (k + i) * 4; o[q] = p[i * 4]; o[q + 1] = p[i * 4 + 1]; o[q + 2] = p[i * 4 + 2]; } });
    if (n === 'st') await read(await D.file('w_st.webp'), c.w, c.h, (p, m, k) => { for (let i = 0; i < m; i++) o[(k + i) * 4 + 3] = p[i * 4 + 1]; });
    // downtowns are marked as town and farmland at once, a mix that never occurs, so the shaders draw blocks there instead of houses. Stadium grounds are open.
    const ring = (x, y, r, fn) => { const i0 = Math.max(0, Math.floor((x - r - c.x0) / c.cell)), i1 = Math.min(c.w - 1, Math.ceil((x + r - c.x0) / c.cell)), j0 = Math.max(0, Math.floor((y - r - c.y0) / c.cell)), j1 = Math.min(c.h - 1, Math.ceil((y + r - c.y0) / c.cell)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(c.x0 + (i + 0.5) * c.cell - x, c.y0 + (j + 0.5) * c.cell - y) < r) fn((j * c.w + i) * 4); };
    for (const [x, y, r] of D.world.cores) ring(x, y, r, (q) => { o[q] = 255; o[q + 1] = 0; o[q + 2] = 255; });
    for (const t of 'DU') { const S = D.world.obst[t] || []; for (let i = 0; i < S.length; i += 3) ring(S[i], S[i + 1], 250, (q) => { o[q] = Math.min(o[q], 20); o[q + 1] = 0; if (o[q + 2] > 200) o[q + 2] = 0; }); }
    // airfields are open ground: no houses, street lights or trees beside the runways
    for (const a of D.world.airports) for (const r of a.rw) {
      const [x0, y0, x1, y1] = r.p, m = 640, i0 = Math.max(0, Math.floor((Math.min(x0, x1) - m - c.x0) / c.cell)), i1 = Math.min(c.w - 1, Math.ceil((Math.max(x0, x1) + m - c.x0) / c.cell)), j0 = Math.max(0, Math.floor((Math.min(y0, y1) - m - c.y0) / c.cell)), j1 = Math.min(c.h - 1, Math.ceil((Math.max(y0, y1) + m - c.y0) / c.cell)), dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = c.x0 + (i + 0.5) * c.cell, y = c.y0 + (j + 0.5) * c.cell, t = clamp(((x - x0) * dx + (y - y0) * dy) / L2, 0, 1), k = sstep(240, 460, Math.hypot(x - x0 - t * dx, y - y0 - t * dy)); if (k >= 1) continue; const q = (j * c.w + i) * 4; o[q] *= k; o[q + 1] *= k;
      }
    }
    return Object.assign({ px: o }, c);
  };
  D.waterMap = async (n) => { const m = D.world.terrain.wat[n]; return Object.assign({ px: await grey(await D.file('w_' + n + '.webp', n !== 'home'), m.w, m.h) }, m); };
  /* Is this point water? Uses the fine map around the home city, the state-wide one elsewhere. */
  D.wet = (x, y) => { const F = D.fineWater; if (F) { const i = Math.floor((x - F.x0) / F.cell), j = Math.floor((y - F.y0) / F.cell); if (i > 1 && j > 1 && i < F.w - 2 && j < F.h - 2) return F.px[j * F.w + i] > 122; } return D.landAt(x, y, 3) > 0.492; };
  /* Land type at a point, 0..1. ch: 0 town, 1 trees, 2 farmland, 3 water distance (above 128 is water). */
  D.landAt = (x, y, ch) => { const L = D.land; if (!L) return 0; const i = Math.floor((x - L.x0) / L.cell), j = Math.floor((y - L.y0) / L.cell); return i < 0 || j < 0 || i >= L.w || j >= L.h ? 0 : L.px[(j * L.w + i) * 4 + ch] / 255; };
  /* Metres to the nearest dry land, from a coarse copy of the water map (2.6 km squares). Zero over land. */
  D.shore = (x, y) => {
    const L = D.land; if (!L) return 0;
    if (!D.far) {
      const k = 8, w = Math.floor(L.w / k), h = Math.floor(L.h / k), d = new Float32Array(w * h), c = L.cell * k; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let n = 0; for (let b = 1; b < k; b += 2) for (let a = 1; a < k; a += 2) if (L.px[((j * k + b) * L.w + i * k + a) * 4 + 3] > 128) n++; d[j * w + i] = n >= 15 ? 1e9 : 0; }
      const go = (i, j, a, b, s) => { const p = i + a, q = j + b; if (p >= 0 && q >= 0 && p < w && q < h) { const v = d[q * w + p] + s * c; if (v < d[j * w + i]) d[j * w + i] = v; } };
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { go(i, j, -1, 0, 1); go(i, j, 0, -1, 1); go(i, j, -1, -1, 1.414); go(i, j, 1, -1, 1.414); }
      for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { go(i, j, 1, 0, 1); go(i, j, 0, 1, 1); go(i, j, 1, 1, 1.414); go(i, j, -1, 1, 1.414); }
      D.far = { d, w, h, c };
    }
    const F = D.far, u = clamp((x - L.x0) / F.c - 0.5, 0, F.w - 1.001), v = clamp((y - L.y0) / F.c - 0.5, 0, F.h - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * F.w + i; return (F.d[o] * (1 - a) + F.d[o + 1] * a) * (1 - b) + (F.d[o + F.w] * (1 - a) + F.d[o + F.w + 1] * a) * b;
  };
  /* Brightness of the satellite picture at a point, 0..1. */
  D.brightAt = (x, y) => { const L = D.luma; if (!L) return 0.5; const i = clamp(Math.floor((x - L.x0) / L.cell), 0, L.w - 1), j = clamp(Math.floor((L.y1 - y) / L.cell), 0, L.h - 1); return L.px[j * L.w + i] / 255; };
  D.colour = async (n) => {
    const bm = await D.bitmap(await D.file('c_' + n + '.webp', n !== 'st' && n !== 'home')); if (!D.lite || bm.width < 1500) return bm;
    try { const half = await createImageBitmap(bm, { resizeWidth: bm.width >> 1, resizeHeight: bm.height >> 1, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); if (bm.close) bm.close(); return half; } catch (e) { return bm; }
  };

  const usable = (g) => { const m = 2 * g.cell; g.box = [g.x0 + m, g.y0 + m, g.x0 + g.w * g.cell - m, g.y0 + g.h * g.cell - m]; return g; };
  D.loadBase = async () => {
    D.world = JSON.parse(new TextDecoder().decode(await D.file('world.json'))); SIM.proj.init(D.world.proj);
    D.base = await heights('base'); D.land = await D.landMap('st');
    return D;
  };
  D.loadInset = async (n) => { const g = usable(await heights(n)); g.name = n; D[n] = g; D.insets.push(g); return g; };
  D.dropInset = (n) => { D.insets = D.insets.filter((g) => g.name !== n); D[n] = null; };
  return D;
})();
