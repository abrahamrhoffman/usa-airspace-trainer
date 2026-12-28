'use strict';
/* The street map around you, from OpenStreetMap by way of OpenFreeMap's vector tiles: names on street signs, the names of shops and
   schools, lamps that light the real streets at night, taxiways and ramps, and the heights of tall buildings for 0641-homes.js. */
SIM.streets = (() => {
  const T = { n: 0, tall: [], reach: 0 }, U = SIM.live, Z = 14, tiles = new Map(); let lane, form = '', P = null, quad, shown = { signs: [], shops: [] }, waits = [];
  const key = (x, y) => { const t = U.tile(x, y, Z); return Math.floor(t[0]) + '/' + Math.floor(t[1]); }, free = (q) => { const gl = SIM.gl.gl; if (q.vao) gl.deleteVertexArray(q.vao); if (q.buf) gl.deleteBuffer(q.buf); q.vao = q.buf = null; };
  /* Resolves when the map around a place is here, or is not coming. */
  T.settled = (x, y, ms) => new Promise((ok) => { const k = key(x, y), q = tiles.get(k); if (!lane || !lane.ok() || (q && q.st !== 'busy')) ok(); else waits.push({ k, ok, until: performance.now() + ms }); });

  const FAR = () => (SIM.gl.caps.small ? 1700 : 3300);   // how far the lamps are drawn, m
  T.tick = (at, calm) => {
    if (!lane) { if (!calm || U.saver || !SIM.ready) return; lane = U.lane('streets', 3, 20e3); }
    const night = SIM.sky.night > 0.02, R = Math.max(SIM.homes.radius(), 1500, night ? FAR() : 0) + 200, use = calm && at.agl < R + 500, t = U.tile(at.x, at.y, Z), a = U.affine(at.x, at.y, Z), m = 1 / Math.hypot(a[0], a[1]), w = Math.ceil(R / m), away = (i, j) => Math.hypot(Math.max(i - t[0], 0, t[0] - i - 1), Math.max(j - t[1], 0, t[1] - j - 1)) * m, now = performance.now(), want = [];
    for (const [k, q] of tiles) if (away(q.i, q.j) > R * 1.5 + 1200 && q.st !== 'busy') { free(q); tiles.delete(k); }
    if (use && !form) lane.fill([{ k: 'index', url: 'https://tiles.openfreemap.org/planet', go: async (r) => { form = (await r.json()).tiles[0]; } }]);
    else if (use) { for (let j = Math.floor(t[1]) - w; j <= Math.floor(t[1]) + w; j++) for (let i = Math.floor(t[0]) - w; i <= Math.floor(t[0]) + w; i++) { const d = away(i, j), k = i + '/' + j, q = tiles.get(k); if (d > R || (q && (q.st !== 'bad' || now < q.again))) continue; want.push({ k, d, url: form.replace('{z}', Z).replace('{x}', i).replace('{y}', j), go: (r) => take(k, i, j, r), no: () => { tiles.set(k, { k, i, j, st: 'bad', again: now + 30e3 }); } }); } want.sort((p, q) => p.d - q.d); lane.fill(want, () => true); }
    waits = waits.filter((v) => { const q = tiles.get(v.k); if (now > v.until || !lane.ok() || (q && q.st !== 'busy')) { v.ok(); return false; } return true; }); T.n = 0; for (const q of tiles.values()) if (q.st === 'ok') T.n++; pick(at);
    { const e = SIM.scene.S.eye, c = U.tile(e[0], e[1], Z), n = Math.ceil(FAR() / m); let r = night && T.n ? FAR() : 0; for (let j = Math.floor(c[1]) - n; r && j <= Math.floor(c[1]) + n; j++) for (let i = Math.floor(c[0]) - n; i <= Math.floor(c[0]) + n; i++) { const q = tiles.get(i + '/' + j); if (!q || q.st !== 'ok') r = Math.min(r, Math.hypot(Math.max(i - c[0], 0, c[0] - i - 1), Math.max(j - c[1], 0, c[1] - j - 1)) * m); } T.reach = r < T.reach ? r : Math.min(r, T.reach + 260); }   // real lamps to here, the drawn ones beyond
  };
  async function take(k, i, j, r) {
    const c = SIM.proj.fwd(U.lon(i + 0.5, Z), U.lat(j + 0.5, Z)), q = { k, i, j, x: c[0], y: c[1], st: 'busy' }; tiles.set(k, q);
    try {
      const buf = await r.arrayBuffer(), g = await U.work('map', [buf, { proj: SIM.homes.proj(), z: Z, i, j, x: c[0], y: c[1] }], [buf]); if (tiles.get(k) !== q || SIM.sim.lost) return; Object.assign(q, g, { st: 'ok' });
      const L = g.lamps, o = new Int16Array(L.length / 3 * 4); let n = 0; for (let s = 0; s < L.length; s += 3) if (SIM.data.landAt(c[0] + L[s], c[1] + L[s + 1], 0) > 0.20) { o[n * 4] = L[s] * 8; o[n * 4 + 1] = L[s + 1] * 8; o[n * 4 + 2] = L[s + 2]; o[n * 4 + 3] = (s * 7919) % 256; n++; } q.lit = n; q.data = o.subarray(0, n * 4); q.lamps = null;   // country roads are dark
      T.tall = []; for (const v of tiles.values()) if (v.st === 'ok') T.tall.push(...v.tall);
    } catch (e) { if (e.name === 'AbortError') { tiles.delete(k); return; } q.st = 'bad'; q.again = performance.now() + 60e3; console.warn('streets', k, e); }
  }
  /* Is this point on a mapped taxiway or ramp? */
  T.paved = (x, y) => { const q = tiles.get(key(x, y)); if (!q || q.st !== 'ok') return false; const u = x - q.x, v = y - q.y; if (q.apron.some((p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if (a[1] > v !== b[1] > v && u < (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; })) return true; return q.taxi.some(([, l]) => l.some((b, i) => { if (!i) return false; const a = l[i - 1], dx = b[0] - a[0], dy = b[1] - a[1], s = clamp(((u - a[0]) * dx + (v - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(u - a[0] - dx * s, v - a[1] - dy * s) < 7; })); };
  /* House numbers near a point: [number, x, y, distance]. */
  T.numbers = (x, y, within) => { const o = []; for (const q of tiles.values()) if (q.st === 'ok' && Math.abs(q.x - x) < 1400 + within && Math.abs(q.y - y) < 1400 + within) for (const [n, u, v] of q.nums) { const d = Math.hypot(q.x + u - x, q.y + v - y); if (d < within) o.push([n, q.x + u, q.y + v, d]); } return o.sort((a, b) => a[3] - b[3]); };

  /* ---------------- names in the view ---------------- */
  /* The signs worth showing now: each street once, where it passes nearest to what you look at. */
  function pick(at) {
    const S = SIM.scene.S, agl = S.eye[2] / S.zs - SIM.data.ground(S.eye[0], S.eye[1]); shown = { signs: [], shops: [] }; if (!S.basis || S.far || agl > 1000 || S.look !== 'photo') return; const f = S.basis.f, h = Math.hypot(f[0], f[1]) || 1, L = clamp(agl * 2.0, 90, 800), x = S.eye[0] + f[0] / h * L, y = S.eye[1] + f[1] / h * L, best = new Map(), shops = [];
    for (const q of tiles.values()) { if (q.st !== 'ok') continue; const u = x - q.x, v = y - q.y; for (const [n, c, a, b] of q.names) { const d = Math.hypot(a - u, b - v); if (d > (c < 3 ? 2300 : c < 5 ? 1500 : 800)) continue; const o = best.get(n), k = d + c * 90; if (!o || k < o.k) best.set(n, { n, c, k, x: q.x + a, y: q.y + b }); } for (const p of q.poi) { const d = Math.hypot(p[2] - u, p[3] - v); if (d < 1300) shops.push({ n: p[0], k: d - p[1] * 150, x: q.x + p[2], y: q.y + p[3], w: p[1] }); } }
    shown.signs = [...best.values()].sort((a, b) => a.k - b.k).slice(0, 14); shown.shops = shops.sort((a, b) => a.k - b.k).slice(0, 9); for (const s of shown.shops) { const b = SIM.homes.at(s.x, s.y, 12); s.z = (b ? b.h : 6) + 3; }
  }
  T.labels = (put, sign, shop) => { const D = SIM.data; for (const s of shown.signs) put(s.x, s.y, D.ground(s.x, s.y) + 4, 38 - s.c * 1.5, s.c < 3 ? 3400 : 2300, () => sign(s.n)); for (const s of shown.shops) put(s.x, s.y, D.ground(s.x, s.y) + s.z, 27 + s.w * 0.6, 2100, () => shop(s.n)); };

  /* ---------------- street lamps ---------------- */
  function setup() {
    const G = SIM.gl; quad = G.buffer(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]));
    P = G.program(`#version 300 es
precision highp float; layout(location=0) in vec2 aV; layout(location=1) in vec4 aP;   // corner; place (1/8 m), kind of road, seed
uniform mat4 uVP; uniform vec2 uO; uniform vec3 uOE; uniform vec4 uS; ${G.COMMON}${G.RTE}   // uS: 0 light on the ground, 1 the lamp itself; reach; pixels across a metre at one metre; screen height
out vec2 vU; out vec3 vWP; flat out vec4 vC;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec2 c = aP.xy / 8.0; float d = length(uOE.xy + c), k = aP.z, big = k > 0.5 ? 1.0 : 0.0; vec3 col = h21(floor((uO + c) / 1700.0) + k) < 0.45 ? vec3(1.0, 0.60, 0.27) : vec3(0.92, 0.95, 1.0); vU = aV; vC = vec4(col, 1.0 - smoothstep(uS.y * 0.8, uS.y, d));
  if (uS.x < 0.5) { vec2 p = c + aV * (14.0 + 6.0 * big); vWP = vec3(uO + p, terrainH(uO + p) * uZS + 0.1); gl_Position = uVP * vec4(uOE.xy + p, vWP.z - uEye.z, 1.0); nudge(gl_Position, 0.0045); }
  else { vWP = vec3(uO + c, (terrainH(uO + c) + (k > 1.5 ? 13.0 : k > 0.5 ? 9.5 : 7.5)) * uZS); gl_Position = uVP * vec4(uOE.xy + c, vWP.z - uEye.z, 1.0); float px = max(uS.z * 1.3 / max(gl_Position.w, 1.0), 2.1 + big * 0.7) * 2.0; gl_Position.xy += aV * px / vec2(uView.x, uView.y) * gl_Position.w; vC.a *= clamp(700.0 / max(d, 1.0), 0.35, 1.0); }
  if (vC.a < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`.replace('uniform vec4 uS;', 'uniform vec4 uS; uniform vec2 uView;'), `#version 300 es
precision highp float;
${G.COMMON}${G.AIR}
uniform vec3 uEye; uniform vec2 uN; in vec2 vU; in vec3 vWP; flat in vec4 vC; out vec4 o;   // uN: night, 0 ground or 1 lamp
void main(){ float r = dot(vU, vU); if (r > 1.0) discard; float a = uN.y < 0.5 ? exp(-r * 2.6) * (1.0 - r) * 0.55 : smoothstep(1.0, 0.1, r); vec3 T = airT(uEye.z / uZS, vWP.z / uZS, length(vWP - uEye)); vec3 c = uN.y < 0.5 ? vC.rgb : mix(vC.rgb, vec3(1.0), 0.5 * (1.0 - r)); o = vec4(c * a * vC.a * uN.x * T, 0.0); }`, 'street lamps');
  }
  T.draw = (S) => {
    const K = SIM.sky; if (K.night < 0.03 || S.look !== 'photo' || S.far || !tiles.size || !SIM.photos.on()) return; const R = T.reach, gl = SIM.gl.gl, G = SIM.gl; if (R < 60) return; if (!P) setup();
    G.setCommon(P, S); const u = P.u; gl.uniform2fv(u.uView, S.viewport); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.CULL_FACE);
    for (const pass of [0, 1]) for (const q of tiles.values()) {
      if (q.st !== 'ok' || !q.lit) continue; const d = Math.hypot(q.x - S.eye[0], q.y - S.eye[1]) - 1300, far = pass ? R : Math.min(R, 1500); if (d > far) continue;
      if (!q.vao) { q.vao = gl.createVertexArray(); gl.bindVertexArray(q.vao); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); q.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q.buf); gl.bufferData(gl.ARRAY_BUFFER, q.data, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.SHORT, false, 0, 0); gl.vertexAttribDivisor(1, 1); }
      gl.uniform4f(u.uS, pass, far, S.viewport[1] / (2 * S.tan[1]), 0); gl.uniform2f(u.uN, K.night, pass); gl.uniform2f(u.uO, q.x, q.y); gl.uniform3f(u.uOE, q.x - S.eye32[0], q.y - S.eye32[1], 0); gl.bindVertexArray(q.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, q.lit);
    }
    gl.bindVertexArray(null); gl.depthMask(true); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.BLEND);
  };
  T.tiles = tiles;
  return T;
})();
