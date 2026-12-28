'use strict';
/* Aerial photographs under you. Up to four squares of map tiles travel with the airplane, each sharper and smaller than the one below:
   USGS pictures at 7, 3.5 and 1.8 metres per pixel, and close to the ground the USDA's own at 0.6. They live in one layered texture whose
   edges wrap around, so moving on replaces only the tiles that fall behind. An airport picture packed with the page uses the same slot. */
SIM.photos = (() => {
  const P = { n: 0, L: [], loaded: 0 }, U = SIM.live, K8 = 8, SIZE = 2048; let tex = null, dirty = false, mipAt = 0, usgs, naip, pw = new Float32Array(256);
  const pa = new Float32Array(16), po = new Float32Array(16), pk = new Float32Array(16), pf = new Float32Array(16);

  /* z: map zoom; K: tiles a side; px: pixels a tile; top: highest useful height above the ground, m. */
  const layer = (z, K, px, src, top) => ({ z, K, px, src, top, win: null, key: new Array(K * K).fill(''), st: new Uint8Array(K * K), w: new Float32Array(K * K), pix: new Array(K * K).fill(null), on: 0, live: false, a: null, o: null, t: null, base: null });
  function setup() {
    const gl = SIM.gl.gl, small = SIM.gl.caps.small; usgs = U.lane('photos', 8, 20e3); naip = U.lane('sharp photos', 4, 30e3);
    P.L = (small ? [] : [layer(14, K8, 256, 'usgs', 5200)]).concat([layer(15, K8, 256, 'usgs', 3200), layer(16, K8, 256, 'usgs', 1900), layer(17, 4, 512, 'naip', small ? 380 : 560)]);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 12, small ? gl.RGB565 : gl.RGBA8, SIZE, SIZE, P.L.length); SIM.gl.texParams(gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT, true); P.fmt = small ? gl.RGB : gl.RGBA;
  }
  const url = (L, x, y) => (L.src === 'usgs' ? 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/' + L.z + '/' + y + '/' + x : 'https://planetarycomputer.microsoft.com/api/data/v1/mosaic/' + search + '/tiles/WebMercatorQuad/' + L.z + '/' + x + '/' + y + '@2x.jpg?assets=image&asset_bidx=image%7C1%2C2%2C3&collection=naip');

  /* The sharp photographs are found through a search that has to be registered once a day. */
  let search = '', asked = 0; const KEY = 'as3d.naip';
  function findSharp() {
    if (search) return true; try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.until > Date.now()) { search = o.id; return true; } } catch (e) { /* ask */ }
    if (performance.now() < asked) return false; asked = performance.now() + 45e3;
    naip.fill([{ k: 'search', url: 'https://planetarycomputer.microsoft.com/api/data/v1/mosaic/register', opt: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 'filter-lang': 'cql2-json', filter: { op: 'and', args: [{ op: '=', args: [{ property: 'collection' }, 'naip'] }, { op: '>=', args: [{ property: 'datetime' }, '2018-01-01T00:00:00Z'] }] }, sortby: [{ field: 'datetime', direction: 'desc' }] }) },
      go: async (r) => { const j = await r.json(); search = j.searchid || j.id || ''; const m = /^pc1\.(\d{10})\./.exec(search), until = m ? m[1] * 1e3 - 36e5 : Date.now() + 36e5; try { localStorage.setItem(KEY, JSON.stringify({ id: search, until })); } catch (e) { /* ask again next time */ } } }]);
    return false;
  }

  /* Where each square should be, what is missing in it, and in which order to fetch that. */
  P.tick = (at, calm) => {
    if (!tex) { if (!calm || U.saver || at.agl > 5200 || !SIM.ready) return; setup(); }
    const want = { usgs: [], naip: [] }, use = new Set();
    P.L.forEach((L, i) => {
      L.live = at.agl < L.top * (L.live ? 1.12 : 1) && calm; if (!L.live && !(L.on > 0)) return; if (!L.live) return;
      const s = Math.hypot(at.vx, at.vy) || 1, m = 1 / Math.hypot(...U.affine(at.x, at.y, L.z).slice(0, 2)), lead = Math.min(s * 7, m * L.K * 0.2), cx = at.x + at.vx / s * lead, cy = at.y + at.vy / s * lead, c = U.tile(cx, cy, L.z), K = L.K, half = K / 2;
      let win = L.win; if (!win || Math.abs(c[0] - win[0] - half) > 0.62 || Math.abs(c[1] - win[1] - half) > 0.62) win = [Math.round(c[0] - half), Math.round(c[1] - half)];
      if (!L.win || win[0] !== L.win[0] || win[1] !== L.win[1]) {
        L.win = win; for (let y = win[1]; y < win[1] + K; y++) for (let x = win[0]; x < win[0] + K; x++) { const n = (y & K - 1) * K + (x & K - 1), k = x + '/' + y; if (L.key[n] !== k) { L.key[n] = k; L.st[n] = 0; L.w[n] = 0; L.pix[n] = null; } }
      }
      const o = [Math.fround(at.x), Math.fround(at.y)], t = U.tile(o[0], o[1], L.z); L.base = [Math.floor(win[0] / K) * K, Math.floor(win[1] / K) * K]; L.a = U.affine(at.x, at.y, L.z); L.o = o; L.t = [t[0] - L.base[0], t[1] - L.base[1]];
      if (L.src === 'naip' && !findSharp()) return;
      for (let n = 0; n < K * K; n++) if (!L.st[n] || L.st[n] === 9) {
        const [x, y] = L.key[n].split('/').map(Number), d = Math.hypot(x + 0.5 - t[0], y + 0.5 - t[1]) * m, k = i + ':' + L.key[n]; if (L.st[n] === 9 && performance.now() < L.retry) continue;
        use.add(k); want[L.src].push({ k, d: d * (L.z === 16 ? 1 : 0.55) + (L.z === 14 ? 900 : 0), url: url(L, x, y), go: (r) => take(L, i, n, x + '/' + y, r), no: (e) => { if (L.key[n] === x + '/' + y) { L.st[n] = 9; L.retry = performance.now() + 20e3; } if (L.src === 'naip' && e.status === 404) { search = ''; try { localStorage.removeItem(KEY); } catch (q) { /* none kept */ } } } });
      }
    });
    if (!usgs) return; for (const l of [want.usgs, want.naip]) l.sort((a, b) => a.d - b.d); usgs.fill(want.usgs, (k) => use.has(k)); naip.fill(want.naip, (k) => k === 'search' || use.has(k));
  };

  let cv = null, full = null;
  async function take(L, i, n, k, r) {
    const bm = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); if (L.key[n] !== k || SIM.sim.lost) { bm.close(); return; }
    // a small copy stays in ordinary memory: roof colours and trees are read from it
    if (!cv) { const mk = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'medium'; return x; }; cv = mk(128); full = mk(256); } if (L.z >= 16) { cv.drawImage(bm, 0, 0, 128, 128); L.pix[n] = cv.getImageData(0, 0, 128, 128).data; } if (L.z === 16) { full.drawImage(bm, 0, 0); SIM.groves.add(k, full.getImageData(0, 0, 256, 256).data); }
    if (L.z === 17) { let dark = 0; const p = L.pix[n]; for (let q = 0; q < p.length; q += 64) if (p[q] + p[q + 1] + p[q + 2] < 9) dark++; if (dark > 40) { L.st[n] = 8; bm.close(); return; } }   // beyond the edge of the survey
    const gl = SIM.gl.gl, K = L.K; gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, (n % K) * L.px, Math.floor(n / K) * L.px, i, L.px, L.px, 1, P.fmt, gl.UNSIGNED_BYTE, bm); bm.close(); L.st[n] = 2; dirty = true; P.loaded++;
  }

  /* Each frame: fresh tiles fade in once their smaller copies are made. */
  P.frame = (dt) => {
    if (!tex) return; const now = performance.now(), gl = SIM.gl.gl; if (dirty && now - mipAt > 240) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); mipAt = now; dirty = false; for (const L of P.L) for (let n = 0; n < L.st.length; n++) if (L.st[n] === 2) L.st[n] = 3; }
    P.n = 0; P.L.forEach((L, i) => { L.on = clamp(L.on + (L.live ? dt : -dt) * 1.5, 0, 1); let any = 0; for (let n = 0; n < L.st.length; n++) { if (L.st[n] === 3 && L.w[n] < 1) L.w[n] = Math.min(1, L.w[n] + dt * 2.2); if (L.w[n]) any = 1; } if (L.on > 0 && any && L.win) P.n = i + 1; });
  };
  P.on = () => P.n > 0 && SIM.scene.S.look === 'photo';

  /* Hand the squares to a shader that includes SIM.gl.PHOTO. Without live pictures, the packed airport picture takes the slot. */
  P.uniforms = (prog, unit) => {
    const gl = SIM.gl.gl, u = prog.u, S = SIM.scene.S, shot = S.col[SIM.here.aerial]; let n = 0, t = P.blank();
    if (P.on() && !S.far) {
      n = P.n; t = tex; pk.fill(0); for (let i = 0; i < n; i++) { const L = P.L[i]; if (!L.a || !L.win) continue; pa.set(L.a, i * 4); po.set([L.o[0], L.o[1], L.t[0], L.t[1]], i * 4); pk.set([L.win[0] - L.base[0], L.win[1] - L.base[1], L.K, L.on], i * 4); pf.set([L.K * 0.09, 0.85, Math.log2(L.px * 226 * Math.hypot(L.a[0], L.a[1])), 0], i * 4); pw.set(L.w, i * 64); }
    } else if (shot) { n = 1; t = shot.tex; const g = shot.g; pa.set([g[2], 0, 0, g[3]]); po.set([g[0], g[1], 0, 0]); pk.set([0, 0, 1, shot.w || 0]); pf.set([420 * g[2], 0, 0, 0]); pw[0] = 1; }
    gl.uniform1i(u.uPn, n); if (n) { gl.uniform4fv(u.uPa, pa); gl.uniform4fv(u.uPo, po); gl.uniform4fv(u.uPk, pk); gl.uniform4fv(u.uPf, pf); gl.uniform4fv(u.uPw, pw); } if (u.uPh && unit !== undefined) SIM.gl.bind(unit, t, u.uPh, gl.TEXTURE_2D_ARRAY);
  };
  /* A single packed picture as a one-layer texture. */
  P.pack = (bm) => { const gl = SIM.gl.gl, t = gl.createTexture(), w = bm.width, h = bm.height; gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, SIM.gl.caps.small ? gl.RGB565 : gl.RGBA8, w, h, 1); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, w, h, 1, SIM.gl.caps.small ? gl.RGB : gl.RGBA, gl.UNSIGNED_BYTE, bm); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); SIM.gl.texParams(gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, true); return t; };
  let none = null; P.blank = () => { if (!none) { const gl = SIM.gl.gl; none = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, none); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255])); SIM.gl.texParams(gl.TEXTURE_2D_ARRAY, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE); } return none; };

  /* Average colour of the photograph around a point, from the sharpest square that has it. */
  P.colour = (x, y, r) => {
    for (let i = P.L.length - 1; i >= 0; i--) {
      const L = P.L[i]; if (L.z < 16 || !L.win) continue; const t = U.tile(x, y, L.z), n = (Math.floor(t[1]) & L.K - 1) * L.K + (Math.floor(t[0]) & L.K - 1); if (L.key[n] !== Math.floor(t[0]) + '/' + Math.floor(t[1]) || !L.pix[n]) continue;
      const p = L.pix[n], u = (t[0] - Math.floor(t[0])) * 128, v = (t[1] - Math.floor(t[1])) * 128, k = Math.max(0.6, r * 128 * Math.hypot(L.a[0], L.a[1])); let a = 0, R = 0, G = 0, B = 0; for (let j = Math.max(0, Math.round(v - k - 0.5)); j <= Math.min(127, Math.round(v + k - 0.5)); j++) for (let q = Math.max(0, Math.round(u - k - 0.5)); q <= Math.min(127, Math.round(u + k - 0.5)); q++) { const m = (j * 128 + q) * 4; R += p[m]; G += p[m + 1]; B += p[m + 2]; a++; }
      if (a) return [R / a, G / a, B / a, L.z];
    }
    return null;
  };
  /* Share of the ground within r metres that shows a photograph, for the status line. */
  P.share = () => { let a = 0, b = 0; for (const L of P.L) if (L.live && L.z === 16) for (const s of L.st) { b++; if (s === 3) a++; } return b ? a / b : 0; };
  return P;
})();
