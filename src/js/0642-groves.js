'use strict';
/* Trees where the aerial photograph shows trees. Each square of the 1.8 m pictures is searched once, in the worker (0637-outline.js), and
   every tree found gets a crown of the size and colour it has in the picture. They stay out of the way of the real buildings. */
SIM.groves = (() => {
  const V = { n: 0 }, U = SIM.live, Z = 16, tiles = new Map(), close = { max: 420 }; let P = null, near, far;
  V.radius = () => SIM.scene.S.q.town * 0.80;
  const free = (t) => { const gl = SIM.gl.gl; for (const v of [t.va, t.vb]) if (v) gl.deleteVertexArray(v); if (t.buf) gl.deleteBuffer(t.buf); t.va = t.vb = t.buf = null; };

  /* A new square of photograph. k: 'x/y'; px: 256 x 256 pixels. */
  V.add = async (k, px) => {
    if (tiles.has(k) || !SIM.scene.S.q.woods) return; const [i, j] = k.split('/').map(Number), c = SIM.proj.fwd(U.lon(i + 0.5, Z), U.lat(j + 0.5, Z)), t = { k, i, j, x: c[0], y: c[1], st: 'busy', up: 0, cut: false }; tiles.set(k, t);
    const A = SIM.data.world.airports, skip = [], lat = U.lat(j, Z); for (const a of A) if (Math.abs(a.x - c[0]) < 5000 && Math.abs(a.y - c[1]) < 5000) for (const r of a.rw) { const dx = r.p[2] - r.p[0], dy = r.p[3] - r.p[1], l = Math.hypot(dx, dy) || 1; skip.push([(r.p[0] + r.p[2]) / 2, (r.p[1] + r.p[3]) / 2, dx / l, dy / l, l / 2 + 260, 55]); }
    for (const s of SIM.ramps.sites) if (Math.abs(s.x - c[0]) < 900 && Math.abs(s.y - c[1]) < 900) { const m = s.at(0, -8); skip.push([m[0], m[1], s.e[0], s.e[1], s.L / 2 + 12, s.D / 2 + 32]); const p = [(s.front[0] + s.join.x) / 2, (s.front[1] + s.join.y) / 2], dx = s.join.x - s.front[0], dy = s.join.y - s.front[1], l = Math.hypot(dx, dy) || 1; skip.push([p[0], p[1], dx / l, dy / l, l / 2, s.hw + 8]); }
    const az = SIM.here.key === 'az', high = az && SIM.data.ground(c[0], c[1]) > 1850;
    skip.push(...SIM.homes.kept(c, 700));
    try { const g = await U.work('trees', [px, 256, { proj: SIM.homes.proj(), z: Z, i, j, x: c[0], y: c[1], cell: SIM.gl.caps.small ? 5.6 : 5, az, high, north: az ? 0 : clamp((lat - 43.6) * 0.11, 0, 0.32), skip }], [px.buffer]); if (tiles.get(k) !== t || SIM.sim.lost) return; t.raw = new Uint8Array(g.inst); t.m = g.n; wet(t); t.st = 'ok'; upload(t); }
    catch (e) { tiles.delete(k); console.warn('trees', k, e); }
  };
  /* Dark water can look like a wood. */
  function wet(t) { const s = new Int16Array(t.raw.buffer), o = []; for (let i = 0; i < t.m; i++) if (!SIM.data.wet(t.x + s[i * 6] / 16, t.y + s[i * 6 + 1] / 16)) o.push(i); keep(t, o); }
  function keep(t, o) { if (o.length === t.m) return; const a = new Uint8Array(o.length * 12); o.forEach((i, n) => a.set(t.raw.subarray(i * 12, i * 12 + 12), n * 12)); t.raw = a; t.m = o.length; }
  /* Once the buildings here are known: no trunk inside a house, and crowns drawn in where they would swallow one. */
  function trim(t, q) { const s = new Int16Array(t.raw.buffer), o = []; for (let i = 0; i < t.m; i++) { const g = SIM.homes.gap(q, t.x + s[i * 6] / 16, t.y + s[i * 6 + 1] / 16), r = t.raw[i * 12 + 4] / 16; if (g < 0.7) continue; if (r > g + 1.5) t.raw[i * 12 + 4] = Math.max(20, (g + 1.5) * 16); o.push(i); } keep(t, o); t.cut = true; upload(t); }

  const link = (b, shape) => { const gl = SIM.gl.gl, v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, shape.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16); gl.bindBuffer(gl.ARRAY_BUFFER, b); aim(0); gl.bindVertexArray(null); return v; };
  const aim = (at) => { const gl = SIM.gl.gl; for (const [l, n, ty, norm, o] of [[2, 2, gl.SHORT, false, 0], [3, 4, gl.UNSIGNED_BYTE, false, 4], [4, 4, gl.UNSIGNED_BYTE, true, 8]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, ty, norm, 12, at + o); gl.vertexAttribDivisor(l, 1); } };
  function upload(t) { const gl = SIM.gl.gl; if (!P) setup(); free(t); if (!t.m) return; t.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, t.buf); gl.bufferData(gl.ARRAY_BUFFER, t.raw, gl.STATIC_DRAW); t.va = link(t.buf, near); t.vb = link(t.buf, far); }

  /* A tree to stand beside: a trunk that forks into limbs and twigs, and tufts of leaves (or, in winter, a haze of twigs) at their ends.
     Grown once, 13 m tall and 9 m across, then stretched and turned for every tree. Corners: place in the tree; 1 for leaves, 2 + thickness (m) for wood. */
  function grow(fine) {
    const o = [], r = SIM.noise.rng(29), S = [4.5, 4.5, 13], ends = [], tube = (a, b, ra, rb) => {
      const d = V3.norm(V3.sub(b, a)), s = V3.norm(Math.abs(d[2]) > 0.95 ? [1, 0, 0] : V3.cross(d, [0, 0, 1])), w = V3.cross(s, d), v = (p, q, k) => { const g = k / 3 * 6.28318, m = V3.add(V3.scale(s, Math.cos(g)), V3.scale(w, Math.sin(g))); o.push(p[0] / S[0], p[1] / S[1], p[2] / S[2], 2 + q, ...m); }; for (let k = 0; k < 3; k++) { v(a, ra, k); v(a, ra, k + 1); v(b, rb, k + 1); v(a, ra, k); v(b, rb, k + 1); v(b, rb, k); } };
    const limb = (p, az, el, len, rad, lvl) => { const d = [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)], q = V3.add(p, V3.scale(d, len)), e = V3.sub(q, [0, 0, 7.9]), k = Math.hypot(e[0] / 4.3, e[1] / 4.3, e[2] / 4.9); if (k > 1) { q[0] = e[0] / k; q[1] = e[1] / k; q[2] = 7.9 + e[2] / k; } tube(p, q, rad, rad * 0.55); if (lvl === 1) ends.push(q); if (lvl >= (fine ? 2 : 1)) return; for (let i = 0; i < 3; i++) limb(V3.add(p, V3.scale(V3.sub(q, p), 0.62 + 0.19 * i)), az + (i - 1) * 1.05 + (r() - 0.5) * 0.7, clamp(el + (r() - 0.35) * 0.7, 0.05, 1.45), len * (0.56 + r() * 0.16), rad * 0.42, lvl + 1); };
    tube([0, 0, -0.4], [0.10, 0.05, 3.4], 0.25, 0.19); tube([0.10, 0.05, 3.4], [-0.06, 0.12, 6.6], 0.19, 0.11); for (let i = 0; i < 5; i++) limb([0.05, 0.05, 2.6 + i * 0.75], i * 2.4 + r() * 0.5, 0.45 + i * 0.13, 4.6 - i * 0.35, 0.115 - i * 0.008, 0); limb([-0.06, 0.12, 6.4], 1.0, 1.25, 4.4, 0.10, 0);
    const N = fine ? 6 : 5; for (const e of ends) { const q = 1.45 + r() * 0.75, v = (k, z, g) => { const c = Math.cos(g), s = Math.sin(g), p = [e[0] + c * k * q, e[1] + s * k * q, e[2] + z * q]; o.push(p[0] / S[0], p[1] / S[1], p[2] / S[2], 1, ...V3.norm([c * k + e[0] * 0.10, s * k + e[1] * 0.10, z + (e[2] - 7) * 0.08])); }; for (let i = 0; i < N; i++) { const g = i / N * 6.28318, h = (i + 1) / N * 6.28318; const m = (g + h) / 2, a = [0.66, 0.60], b = [1, 0.0], c = [0.62, -0.52]; v(0, 0.86, 0); v(...a, g); v(...a, h); v(...a, g); v(...b, m - 0.52); v(...b, m + 0.52); v(...a, g); v(...b, m + 0.52); v(...a, h); v(...c, g); v(...b, m - 0.52); v(...b, m + 0.52); v(...c, g); v(...b, m + 0.52); v(...c, h); } }
    return { b: SIM.gl.buffer(new Float32Array(o)), n: o.length / 7 };
  }

  function setup() {
    const G = SIM.gl, a = SIM.town.crown(), b = [], N = 5, v = (r, z, g) => { const c = Math.cos(g), s = Math.sin(g); b.push(c * r, s * r, z, 1, ...V3.norm([c * r, s * r, (z - 0.45) * 1.4])); }; for (let i = 0; i < N; i++) { const g = i / N * 6.28318, h = (i + 1) / N * 6.28318; v(0, 1, 0); v(1, 0.48, g); v(1, 0.48, h); v(1, 0.48, g); v(0, 0, 0); v(1, 0.48, h); }
    near = { b: G.buffer(a), n: a.length / 7 }; far = { b: G.buffer(new Float32Array(b)), n: b.length / 7 }; close.shape = grow(!G.caps.small); close.buf = G.buffer(new Uint8Array(close.max * 12), G.gl.ARRAY_BUFFER, G.gl.DYNAMIC_DRAW); close.va = link(close.buf, close.shape);
    P = G.program(`#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec4 aV; layout(location=1) in vec3 aN; layout(location=2) in vec2 aP; layout(location=3) in vec4 aQ; layout(location=4) in vec4 aC;   // the shape; place (1/16 m); radius, height, seed, needles; colour in the photograph
uniform mat4 uVP; uniform vec2 uO; uniform vec3 uOE; uniform vec4 uR; ${G.COMMON}${G.RTE}${G.SEASON}   // uR: growth, where they end, brightness, trees nearer than this (or, when negative, farther) are drawn another way
out vec3 vWP, vN, vC, vP; flat out vec4 vF;   // vP: place in the tree, m; vF: bare, seed, wood, needles
vec3 lin(vec3 c){ return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
void main(){
  vec2 c = aP / 16.0; float d = length(uOE.xy + c), seed = aQ.z / 255.0, up = uR.x * (1.0 - smoothstep(uR.y * (0.74 + 0.16 * seed), uR.y, d)); bool pine = aQ.w > 0.5, wood = aV.w > 1.5; vF = vec4(0.0); vN = aN; vC = vP = vWP = vec3(0.0);
  if (up < 0.03 || (uR.w > 0.0 && !pine && d < uR.w)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float r = aQ.x / 16.0, h = aQ.y / 8.0; vec3 v = aV.xyz, n = aN; if (pine) { float z = v.z; v.xy *= z > 0.6 ? 0.66 : z > 0.2 ? 1.0 : 0.6; v.z = z > 0.9 ? 1.0 : z > 0.6 ? 0.54 : z > 0.2 ? 0.13 : 0.10; n = normalize(vec3(n.xy * 1.6, 0.42)); }
  float a = seed * 40.0, s = sin(a), k = cos(a); v.xy = vec2(v.x * k - v.y * s, v.x * s + v.y * k); n.xy = vec2(n.x * k - n.y * s, n.x * s + n.y * k); vec3 p = vec3(v.xy * r, v.z * h) * up; if (wood) p += n * (aV.w - 2.0) * h / 13.0;
  vec3 col = aC.rgb * (0.90 + 0.22 * fract(seed * 7.0)); float bare = 0.0; if (!pine) { bare = uSn.x * (1.0 - evergreen(col) * 0.5); col = season(col, 1.0, seed); col = mix(col, vec3(dot(col, vec3(0.30, 0.59, 0.11))), 0.15); }
  vC = wood ? mix(vec3(0.105, 0.088, 0.070), vec3(0.150, 0.140, 0.125), fract(seed * 5.0)) : lin(clamp(col * mix(1.10, 1.0, bare), 0.0, 1.0)) * vec3(0.450, 0.474, 0.455) * uR.z; vF = vec4(bare, seed, wood ? 1.0 : 0.0, pine ? 1.0 : 0.0);
  vN = n; vP = p; vWP = vec3(uO + c + p.xy, (terrainH(uO + c) + p.z) * uZS); gl_Position = uVP * vec4(uOE.xy + c + p.xy, vWP.z - uEye.z, 1.0);
}`, `#version 300 es
precision highp float;
${G.COMMON}${G.AIR}${SIM.field.LIT}${G.SEASON}
uniform vec3 uEye; uniform vec3 uK; in vec3 vWP, vN, vC, vP; flat in vec4 vF; out vec4 o;   // uK: street light, metres a pixel covers at one metre, close up
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec3 e = uEye - vWP, v = normalize(e), n = normalize(vN); float px = length(e) * uK.y, up = n.z, rough = 0.0; if (dot(n, v) < 0.0 && vF.z < 0.5) n = -n;
  if (vF.z < 0.5) {
    float cs = exp2(ceil(log2(max(px * 1.3, 0.035)))), g = atan(vP.y, vP.x), R = max(length(vP.xy), 0.6), i = floor(g * R / cs), c = h21(vec2(i, floor(vP.z / (cs * 5.0) + 7.0 * h21(vec2(i, vF.y))))), rim = abs(dot(n, v));
    if (vF.x > 0.5) { if (c > mix(0.40, 0.17, uK.z) * (0.7 + 0.6 * rim)) discard; }                       // no leaves: strokes of twigs, and the limbs show through
    else if (vF.w > 0.5) { float t = fract(vP.z / 1.1 + 0.2 * h21(vec2(i, 3.0))); rough = t; if (rim < 0.42 * t * (0.6 + 0.8 * c)) discard; }   // needles, in tiers
    else { float f = exp2(ceil(log2(max(px * 1.6, 0.09)))), q = h21(floor(vec2(g * R, vP.z) / f)); rough = q; if (rim < 0.34 * q + 0.12 * uK.z) discard; }                                        // a leafy edge
  }
  vec3 alb = vC * (1.0 - 0.30 * rough); if (uSn.z > 0.01) alb = snowy(alb, uSn.z * (vF.w > 0.5 ? 0.85 : 0.45), vF.y, 0.0, up + 0.25);
  float sun = sunAt(vWP.xy), nl = max(dot(n, uSunD), 0.0) * sun, wrap = max((dot(n, uSunD) + 0.55) / 1.55, 0.0) * sun + 0.35 * pow(max(dot(-v, uSunD), 0.0), 4.0) * sun, ao = mix(0.60, 1.0, smoothstep(0.0, 5.0, vP.z));
  vec3 L = alb * (uSunE * mix(wrap * 0.92, nl, vF.z) + (uAmbU * (0.5 + 0.5 * n.z) + uAmbD * (0.5 - 0.5 * n.z)) * ao) / PI;
  L += alb * vec3(1.0, 0.78, 0.54) * uK.x * (0.55 + 0.45 * abs(n.z)) * mix(1.0, 0.45, smoothstep(2.0, 9.0, vP.z)) * 0.42 / uAirM.w;
  o = vec4(finish(aerial(L, vWP, uEye, uZS)), 1.0);
}`, 'groves');
  }

  V.tick = (at, calm) => {
    if (!tiles.size) return; const R = V.radius(), a = U.affine(at.x, at.y, Z), m = 1 / Math.hypot(a[0], a[1]), t = U.tile(at.x, at.y, Z); let done = 0;
    for (const [k, q] of tiles) { if (Math.hypot(q.i + 0.5 - t[0], q.j + 0.5 - t[1]) * m > Math.max(R * 1.5, 1500) + 900 && q.st === 'ok') { free(q); tiles.delete(k); continue; } if (q.st === 'ok' && !q.cut && done < 2) { const h = SIM.homes.tiles.get((q.i >> 1) + '/' + (q.j >> 1)); if (h && h.st === 'ok') { trim(q, h); done++; } } }
  };
  V.frame = (dt) => { for (const q of tiles.values()) if (q.st === 'ok' && q.up < 1) q.up = Math.min(1, q.up + dt * 1.2); };
  V.busy = () => [...tiles.values()].some((q) => q.st === 'busy');
  V.draw = (S) => {
    V.n = 0; if (!P || S.look !== 'photo' || S.far || !S.q.town || !SIM.photos.on()) return; const R = V.radius(), gl = SIM.gl.gl, G = SIM.gl, u = P.u, K = SIM.sky, m = S.vp, agl = S.eye[2] / S.zs - SIM.data.ground(S.eye[0], S.eye[1]); if (agl > R) return;
    const planes = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([sx, sy]) => { const p = [0, 1, 2, 3].map((c) => m[c * 4 + 3] + sx * m[c * 4] + sy * m[c * 4 + 1]), l = Math.hypot(p[0], p[1], p[2]); return p.map((v) => v / l); }), mid = G.caps.small ? 230 : 520, by = agl < 160 ? (G.caps.small ? 95 : 170) : 0, mpp = 2 * S.tan[1] / S.viewport[1], got = [], I = S.inset.h, b = S.lay.base, w = SIM.terrain.white();
    G.setCommon(P, S); G.bind(3, b.shade || w, u.uSB); G.bind(4, I && I.shade ? I.shade : b.shade || w, u.uSI); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    for (const q of tiles.values()) {
      if (q.st !== 'ok' || !q.m || !q.up) continue; const d = Math.hypot(q.x - S.eye[0], q.y - S.eye[1]) - 330, z = SIM.data.ground(q.x, q.y) * S.zs; if (d > R || planes.some((p) => p[0] * q.x + p[1] * q.y + p[2] * z + p[3] < -345)) continue;
      const e = q.up, s = d < mid, n = s ? q.m : Math.ceil(q.m * lerp(1, 0.62, clamp((d - mid) / (R - mid), 0, 1))), set = () => { gl.uniform2f(u.uO, q.x, q.y); gl.uniform3f(u.uOE, q.x - S.eye32[0], q.y - S.eye32[1], 0); }; set(); gl.uniform4f(u.uR, e * e * (3 - 2 * e), R, SIM.here.look.bright || 1, by); gl.uniform3f(u.uK, K.night * SIM.data.landAt(q.x, q.y, 0), mpp, 0); if (by && d < by) got.push([q, set]);
      gl.bindVertexArray(s ? q.va : q.vb); gl.drawArraysInstanced(gl.TRIANGLES, 0, s ? near.n : far.n, n); V.n += n;
    }
    // the ones beside you, picked out one by one
    if (got.length) {
      const list = []; let k = 0; const all = new Uint8Array(close.max * 12); for (const [q, set] of got) { const s16 = new Int16Array(q.raw.buffer), ex = (S.eye[0] - q.x) * 16, ey = (S.eye[1] - q.y) * 16, lim = by * 16, from = k; for (let i = 0; i < q.m && k < close.max; i++) { const dx = s16[i * 6] - ex, dy = s16[i * 6 + 1] - ey; if (Math.abs(dx) < lim && Math.abs(dy) < lim && dx * dx + dy * dy < lim * lim && !q.raw[i * 12 + 7]) { all.set(q.raw.subarray(i * 12, i * 12 + 12), k * 12); k++; } } if (k > from) list.push([set, from, k - from, q]); }
      if (k) { gl.bindVertexArray(close.va); gl.bindBuffer(gl.ARRAY_BUFFER, close.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, all.subarray(0, k * 12)); for (const [set, from, n, q] of list) { set(); gl.uniform4f(u.uR, q.up, R, SIM.here.look.bright || 1, 0); gl.uniform3f(u.uK, K.night * SIM.data.landAt(q.x, q.y, 0), mpp, 1); aim(from * 12); gl.drawArraysInstanced(gl.TRIANGLES, 0, close.shape.n, n); } V.n += k; }
    }
    gl.bindVertexArray(null);
  };
  V.tiles = tiles;
  return V;
})();
