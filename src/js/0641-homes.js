'use strict';
/* The real neighborhood. Every building over 450 square feet, from the national USA Structures data (FEMA and Oak Ridge National
   Laboratory), fetched in squares of about a kilometre around the airplane and turned into walls and roofs by 0637-outline.js.
   Houses are many copies of one small model, each placed, stretched and coloured on its own; odd shapes and most larger buildings are
   meshes of their own. The generated town steps aside where these stand. */
SIM.homes = (() => {
  const H = { n: 0, drawn: 0 }, U = SIM.live, Z = 15, tiles = new Map(), D = { near: 0, far: 0 }; let lane, making = 0, P = null, PP, SP, SPP, model, ring = { x: 0, y: 0, r: 0 };
  const FEMA = 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/ArcGIS/rest/services/USA_Structures_View/FeatureServer/0/query?geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=OCC_CLS,PRIM_OCC,HEIGHT,PROP_ADDR&returnGeometry=true&outSR=4326&geometryPrecision=6&resultType=tile&f=geojson&geometry=';
  /* How far out they are drawn. Even the slowest device gets the nearest streets. */
  H.radius = () => Math.max(SIM.scene.S.q.town, 480) * 1.25;

  /* ---------------- which squares ---------------- */
  const free = (t) => { const gl = SIM.gl.gl; for (const v of [t.vao, t.pvao]) if (v) gl.deleteVertexArray(v); for (const b of [t.buf, t.pbuf]) if (b) gl.deleteBuffer(b); t.vao = t.pvao = t.buf = t.pbuf = null; };
  H.tick = (at, calm) => {
    if (!lane) { if (!calm || U.saver || !SIM.ready) return; lane = U.lane('buildings', 4, 25e3); }
    const R = H.radius(), use = calm && at.agl < R * 1.15 + 150, s = Math.hypot(at.vx, at.vy) || 1, x = at.x + at.vx / s * Math.min(s * 5, R * 0.25), y = at.y + at.vy / s * Math.min(s * 5, R * 0.25), a = U.affine(at.x, at.y, Z), m = 1 / Math.hypot(a[0], a[1]), t = U.tile(x, y, Z), w = Math.ceil((R + 150) / m), want = [], away = (i, j, q) => Math.hypot(Math.max(i - q[0], 0, q[0] - i - 1), Math.max(j - q[1], 0, q[1] - j - 1)) * m;
    H.use = use; const gone = R * 1.6 + 700; for (const [k, q] of tiles) if (away(q.i, q.j, t) > gone && q.st !== 'busy') { free(q); tiles.delete(k); }
    if (use) for (let j = Math.floor(t[1]) - w; j <= Math.floor(t[1]) + w; j++) for (let i = Math.floor(t[0]) - w; i <= Math.floor(t[0]) + w; i++) {
      const d = away(i, j, t); if (d > R + 120) continue; const k = i + '/' + j, q = tiles.get(k); if (q && (q.st !== 'bad' || performance.now() < q.again)) continue;
      const box = [U.lon(i, Z), U.lat(j + 1, Z), U.lon(i + 1, Z), U.lat(j, Z)], c = SIM.proj.fwd((box[0] + box[2]) / 2, (box[1] + box[3]) / 2); if (!SIM.data.inBounds(c[0], c[1])) continue;
      want.push({ k, d, alone: () => { const m = SIM.streets.tiles.get((i >> 1) + '/' + (j >> 1)); if (m && m.st === 'ok' && m.built.length) take(k, i, j, c, box, null); }, url: FEMA + box.map((v) => v.toFixed(6)).join(','), go: (r) => take(k, i, j, c, box, r), no: () => take(k, i, j, c, box, null) });
    }
    want.sort((p, q) => p.d - q.d); if (use && lane.down() && !lane.ok()) for (const w of want.slice(0, 3)) w.alone();   // no answer: make do with the street map
    lane.fill(want, use ? (k) => { const [i, j] = k.split('/').map(Number); return away(i, j, t) < gone; } : () => false);
    // the largest circle around us that is all there: inside it the generated town is hidden
    let r = use ? R * 1.05 : 0; if (use) { const e = U.tile(at.x, at.y, Z); for (let j = Math.floor(e[1]) - w; j <= Math.floor(e[1]) + w; j++) for (let i = Math.floor(e[0]) - w; i <= Math.floor(e[0]) + w; i++) { const q = tiles.get(i + '/' + j); if (!q || q.st !== 'ok') r = Math.min(r, away(i, j, e)); } } ring.x = at.x; ring.y = at.y; ring.to = r;
    tint();
  };
  H.ring = () => ring;
  /* Stadiums, round towers, water tanks and the like have models of their own (062-field.js): no outline and no tree may stand on them. c: the middle of a square. */
  const KEPT = { G: 44, U: 132, D: 108, P: 10, C: 9, Y: 62, E: 22 };
  H.kept = (c, within) => { const o = [], W = SIM.data.world.obst; for (const k in KEPT) { const L = W[k] || []; for (let n = 0; n < L.length; n += 3) if (Math.abs(L[n] - c[0]) < within && Math.abs(L[n + 1] - c[1]) < within) o.push([L[n], L[n + 1], 1, 0, KEPT[k], KEPT[k]]); } return o; };
  H.busy = () => making > 0 || !!(lane && lane.busy.size);
  /* r: the answer for this square, or null when there was none. */
  async function take(k, i, j, c, box, r) {
    const q = { k, i, j, x: c[0], y: c[1], st: 'busy', up: 0, tone: 0 }; tiles.set(k, q);
    try {
      const text = r ? await r.text() : '{}', W = SIM.data.world, near = (x, y) => Math.abs(x - c[0]) < 900 && Math.abs(y - c[1]) < 900, tall = [], B = W.obst.B || [], S = SIM.streets; await S.settled(c[0], c[1], 5e3);
      for (let n = 0; n < B.length; n += 3) if (near(B[n], B[n + 1])) tall.push([B[n], B[n + 1], B[n + 2] * FT]); for (const t of S.tall) if (near(t[0], t[1])) tall.push(t);
      const skip = SIM.ramps.sites.filter((s) => near(s.x, s.y)).map((s) => { const m = s.at(0, -17); return [m[0], m[1], s.e[0], s.e[1], s.L / 2 + 14, 54]; }).concat(H.kept(c, 1100)), o = { proj: H.proj(), x: c[0], y: c[1], box, st: SIM.here.key, tall, skip }, map = S.tiles.get((i >> 1) + '/' + (j >> 1)), osm = map && map.st === 'ok' && map.built.length ? { d: map.built, x: map.x, y: map.y } : null; if (!r && !osm) throw new Error('no outlines');
      making++; let g; try { if (r) g = await U.work('squareText', [text, o]); if ((!g || g.all < 3) && osm) g = await U.work('squareText', ['{}', Object.assign(o, { osm })]); } finally { making--; } if (tiles.get(k) !== q || SIM.sim.lost) return;
      Object.assign(q, { st: 'ok', n: g.n, nv: g.nv, info: g.info, rects: g.rects, adr: g.adr, count: g.all, homes: g.homes, inst: new Uint8Array(g.inst) }); H.n += g.all; if (SIM.here.key === 'az') roofs(q, () => null); upload(q, g);
    } catch (e) { if (e.name === 'AbortError') { tiles.delete(k); return; } q.st = 'bad'; q.again = performance.now() + (r ? 60e3 : 25e3); if (r) console.warn('buildings', k, e); }
  }

  /* ---------------- on the graphics card ---------------- */
  function upload(q, g) {
    const gl = SIM.gl.gl; if (!model) shape();
    if (g.n) {
      q.vao = gl.createVertexArray(); gl.bindVertexArray(q.vao); gl.bindBuffer(gl.ARRAY_BUFFER, model.v); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, model.i);
      q.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q.buf); gl.bufferData(gl.ARRAY_BUFFER, q.inst, gl.STATIC_DRAW); for (const [l, n, t, norm, o] of [[1, 4, gl.SHORT, false, 0], [2, 2, gl.UNSIGNED_SHORT, false, 8], [3, 2, gl.SHORT, true, 12], [4, 4, gl.UNSIGNED_BYTE, false, 16], [5, 4, gl.UNSIGNED_BYTE, false, 20], [6, 4, gl.UNSIGNED_BYTE, false, 24]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, t, norm, 28, o); gl.vertexAttribDivisor(l, 1); }
    }
    if (g.nv) { q.pvao = gl.createVertexArray(); gl.bindVertexArray(q.pvao); q.pbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q.pbuf); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(g.mesh), gl.STATIC_DRAW); for (const [l, n, t, o] of [[1, 4, gl.SHORT, 0], [2, 2, gl.SHORT, 8], [5, 4, gl.UNSIGNED_BYTE, 12], [6, 4, gl.UNSIGNED_BYTE, 16], [3, 2, gl.UNSIGNED_SHORT, 20]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, t, false, 24, o); } }
    gl.bindVertexArray(null);
  }
  /* The little house: corners of the walls at the ground (0) and top (1), of the eaves (2), and the two ends of the ridge (3). From afar the eaves are left out. */
  function shape() {
    const gl = SIM.gl.gl, v = [], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (const l of [0, 1, 2]) for (const [x, y] of c) v.push(x, y, l); v.push(-1, 0, 3, 1, 0, 3);
    const w = []; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; w.push(i, j, 4 + j, i, 4 + j, 4 + i); } const roof = (o) => [o, o + 1, 13, o, 13, 12, o + 2, o + 3, 12, o + 2, 12, 13, o + 1, o + 2, 13, o + 3, o, 12], a = w.concat(roof(8)), b = w.concat(roof(4));
    model = { v: SIM.gl.buffer(new Float32Array(v)), i: gl.createBuffer() }; gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, model.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(a.concat(b)), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); D.near = [0, a.length]; D.far = [a.length, b.length];
  }

  /* Arizona has both flat roofs and tile. A white one is flat, a red or brown one is not, and a dark gray one is shingle: the photograph
     tells. see(i): the colour of block i in it, or null, when the guess from the outline stands. */
  function roofs(q, see) {
    const u8 = q.inst, s16 = new Int16Array(u8.buffer), u16 = new Uint16Array(u8.buffer); if (!q.pit) { q.pit = new Uint8Array(q.n * 3); for (let i = 0; i < q.n; i++) q.pit.set([u8[i * 28 + 16], u8[i * 28 + 17], u8[i * 28 + 23]], i * 3); }
    for (let i = 0, j; i < q.n; i = j) {
      j = i + 1; while (j < q.n && s16[j * 14 + 2] === s16[i * 14 + 2] && s16[j * 14 + 3] === s16[i * 14 + 3]) j++; const kind = q.pit[i * 3 + 2]; if ((kind & 7) !== 2 || kind & 136) continue;   // homes of stucco only
      let r = 0, g = 0, b = 0, w = 0, flat = u8[i * 28 + 18] & 1, tile = true; for (let n = i; n < j; n++) { const c = see(n); if (c) { const a = u16[n * 14 + 4] * u16[n * 14 + 5]; r += c[0] * a; g += c[1] * a; b += c[2] * a; w += a; } }
      if (w) { r /= w; g /= w; b /= w; const l = r * 0.30 + g * 0.59 + b * 0.11, s = Math.max(r, g, b) - Math.min(r, g, b); if (l > 150 && s < 32) flat = 1; else if (l < 138 || s > 40) flat = 0; tile = s > 24 || l > 140; }
      for (let n = i; n < j; n++) { const k = n * 28, o = q.pit[n * 3 + 2]; u8[k + 16] = Math.min(255, q.pit[n * 3] + (flat ? 4 + n - i : 0)); u8[k + 17] = flat ? 0 : q.pit[n * 3 + 1]; u8[k + 23] = flat ? (o | 8) & ~16 : tile ? o : o & ~16; }
    }
  }

  /* Roofs take the colour they have in the aerial photograph, once there is one. Trees that hang over a roof are not mistaken for paint. */
  function tint() {
    const S = SIM.scene.S, best = SIM.photos.L.some((L) => L.z === 17 && L.live && L.st.some((s) => s === 3)); if (!SIM.photos.n) return; const k = 0.79 * Math.pow(SIM.here.look.bright || 1, 0.45);
    for (const q of tiles.values()) {
      if (q.st !== 'ok' || !q.n || q.tone >= (best ? 3 : 2) || performance.now() < (q.look || 0)) continue; q.look = performance.now() + 1500; const u8 = q.inst, s16 = new Int16Array(u8.buffer), u16 = new Uint16Array(u8.buffer), seen = []; let hit = 0, sharp = 0;
      for (let i = 0; i < q.n; i++) {
        const h = i * 14, b = i * 28, c = SIM.photos.colour(q.x + s16[h] / 16, q.y + s16[h + 1] / 16, Math.min(u16[h + 4], u16[h + 5]) / 64 * 0.55); if (!c) continue; seen[i] = c; hit++; if (c[3] > 16) sharp++; const green = clamp((c[1] - Math.max(c[0], c[2])) / 9 - 0.15, 0, 1), dark = c[0] + c[1] + c[2] < 105 ? 0.6 : 0, f = (1 - Math.max(green, dark)) * 0.88; if (f <= 0) continue;
        for (let j = 0; j < 3; j++) { const o = q.base ? q.base[i * 3 + j] : u8[b + 24 + j]; if (!q.base) { q.base = new Uint8Array(q.n * 3); for (let n = 0; n < q.n; n++) q.base.set(u8.subarray(n * 28 + 24, n * 28 + 27), n * 3); } u8[b + 24 + j] = clamp(lerp(o, c[j] * k, f), 8, 250); }
      }
      if (hit) { if (SIM.here.key === 'az') roofs(q, (i) => seen[i] || null); const gl = SIM.gl.gl; gl.bindBuffer(gl.ARRAY_BUFFER, q.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, u8); } q.tone = sharp > q.n * 0.9 ? 3 : hit > q.n * 0.95 ? (best && q.tone === 2 ? 2 : 2) : 1; if (hit) return;   // one square at a time
    }
  }

  /* ---------------- shaders ---------------- */
  const HEAD = () => `#version 300 es
precision highp float; precision highp int;
layout(location=1) in vec4 aA; layout(location=5) in vec4 aW; layout(location=6) in vec4 aT;
uniform mat4 uVP; uniform vec2 uO; uniform vec3 uOE; uniform vec4 uR; uniform vec4 uSh; uniform vec3 uMk; ${SIM.gl.COMMON}${SIM.gl.RTE}   // origin; origin from the eye; growth, where they shrink away, where eaves end; shadow: on, slide x, y; the marked house
out vec3 vWP, vR, vL; flat out vec4 vD, vW, vT; flat out vec2 vX; flat out float vPart, vMark;
vec3 lin(vec3 c){ c /= 255.0; return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
void place(vec2 p, float z, float up){   // p: metres from the square's origin
  vec2 b = aA.zw / 16.0; float g = terrainH(uO + b); if (uSh.x > 0.5) { p -= uSh.yz * max(z * up, 0.0); vWP = vec3(uO + p, (g + 0.05) * uZS); } else vWP = vec3(uO + p, (g + z * up) * uZS);
  vR = vec3(uOE.xy + p, vWP.z - uEye.z); gl_Position = up < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : uVP * vec4(vR, 1.0); if (uSh.x > 0.5) nudge(gl_Position, 0.0045);
  vW = vec4(lin(aW.rgb), aW.w); vMark = uMk.z > 0.5 && distance(b, uMk.xy) < 0.35 ? 1.0 : 0.0;
}`;
  const VS = () => HEAD() + `
layout(location=0) in vec3 aS; layout(location=2) in vec2 aH; layout(location=3) in vec2 aR; layout(location=4) in vec4 aZ;
void main(){
  vec2 h = aH / 64.0; float ht = aZ.x / 8.0, rise = aZ.y / 16.0, d = length(uOE.xy + aA.zw / 16.0), up = uR.x * (1.0 - smoothstep(uR.y * 0.90, uR.y, d)); bool hip = aZ.z > 127.0, fl = (int(aW.w + 0.5) & 8) != 0;
  float ov = fl ? 0.0 : 0.42 * (1.0 - smoothstep(uR.z * 0.70, uR.z, d)), k = rise / max(h.y, 0.4), z; vec2 l;
  if (aS.z < 1.5) { l = aS.xy * h; z = aS.z < 0.5 ? -1.5 : ht; } else if (aS.z < 2.5) { l = aS.xy * (h + vec2(hip ? ov : ov * 0.6, ov)); z = fl ? ht - 0.45 : ht - ov * k; } else { l = vec2(aS.x * (fl ? h.x : hip ? max(h.x - h.y, 0.03) : h.x + ov * 0.6), 0.0); z = fl ? ht - 0.45 : ht + rise; }
  vL = vec3(l, z); vD = vec4(h, ht, rise); vX = aR; vPart = -1.0; vT = vec4(lin(aT.rgb), aZ.w / 255.0); place(aA.xy / 16.0 + vec2(l.x * aR.x - l.y * aR.y, l.x * aR.y + l.y * aR.x), z, up);
}`;
  const PVS = () => HEAD() + `
layout(location=2) in vec2 aZ; layout(location=3) in vec2 aP;
void main(){ float z = aZ.x / 16.0, d = length(uOE.xy + aA.zw / 16.0), up = uR.x * (1.0 - smoothstep(uR.y * 0.90, uR.y, d)); vL = vec3(aZ.y / 16.0, 0.0, z); vD = vec4(500.0, 500.0, aP.x / 16.0, 0.0); vX = vec2(1.0, 0.0); vPart = aP.y; vT = vec4(lin(aT.rgb), aT.w / 255.0); place(aA.xy / 16.0, z, up); }`;
  const FS = () => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
${SIM.gl.COMMON}${SIM.gl.AIR}${SIM.field.LIT}${SIM.gl.SEASON}${SIM.gl.PHOTO}${SIM.gl.PHOTOS}
uniform vec3 uEye; uniform sampler2D uCov; uniform vec4 uQ;   // night, metres a pixel covers at one metre, seconds, clouds' shade on the sun
in vec3 vWP, vR, vL; flat in vec4 vD, vW, vT; flat in vec2 vX; flat in float vPart, vMark; out vec4 o;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float bx(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
void main(){
  float dist = length(vR), px = dist * uQ.y * 1.3, seed = vT.w, z = vL.z, H = vD.z, a = vL.x, wid = 1e3, id = 0.0, w0 = max(px * 0.55, 0.012); vec3 v = -vR / dist, n = normalize(cross(dFdx(vR), dFdy(vR))), c = vW.rgb; vec2 qx = dFdx(vWP.xy), qy = dFdy(vWP.xy); if (dot(n, v) < 0.0) n = -n;
  int kind = int(vW.w + 0.5), mat = kind & 7; bool fl = (kind & 8) != 0, wall = abs(n.z) < 0.24, under = false; float spec = 0.0, glow = 0.0, sh = 1.0, close = 1.0 - smoothstep(0.05, 0.16, px); vec2 nh = vec2(dot(n.xy, vX), dot(n.xy, vec2(-vX.y, vX.x)));
  if (vPart < -0.5) { if (wall) { if (abs(nh.x) > abs(nh.y)) { a = vL.y + vD.y; wid = 2.0 * vD.y; id = nh.x > 0.0 ? 1.0 : 2.0; } else { a = vL.x + vD.x; wid = 2.0 * vD.x; id = nh.y > 0.0 ? 3.0 : 4.0; } } else under = n.z < 0.0; } else if (vPart > 1.5) { wall = false; kind = 6; } else wall = vPart < 0.5;
  if (vPart > 1.5) c = vW.rgb * (0.86 + 0.14 * step(0.5, fract(z * 6.0)));
  else if (wall) {
    // ---- what the wall is made of
    if (mat == 0) c *= 1.0 - 0.13 * smoothstep(0.70, 1.0, fract(z / 0.20)) * close; else if (mat == 1 || (mat == 4 && seed > 0.45)) { vec2 g = vec2(a / 0.42, z / 0.15), f; g.x += 0.5 * mod(floor(g.y), 2.0); f = fract(g); c *= 1.0 + close * (0.20 * (h21(floor(g)) - 0.5) + 0.14 * (1.0 - bx(f.x, 0.04, 0.96, 0.04) * bx(f.y, 0.10, 0.90, 0.05))); }
    else if (mat == 2) c *= 0.93 + 0.14 * textureLod(uCov, vec2(a, z) / 23.0 + seed, 0.0).b; else if (mat == 3) c *= 1.0 - 0.16 * smoothstep(0.5, 1.0, abs(fract(a / 0.62) - 0.5) * 2.0) * (1.0 - smoothstep(0.1, 0.4, px));
    vec3 wallc = c;
    if (mat < 3 && (kind & 128) == 0) {                                                                   // ---- a home: windows in bays, storey by storey, a front door, a garage door
      float bays = max(1.0, floor(wid / 2.9)), cw = wid > 900.0 ? 2.9 : wid / bays, g = a / cw, fx = (fract(g) - 0.5) * cw, st = floor(max(z, 0.0) / 2.75), fz = z - st * 2.75, ok = step(st * 2.75 + 2.3, H) * step(0.05, z); vec2 q = vec2(floor(g), st) + id * 17.0 + floor(seed * 255.0) * 0.37; float r = h21(q), hw = min(mix(0.44, 0.86, step(0.52, h21(q * 1.31 + 3.1))), cw * 0.38), vis = 1.0 - smoothstep(0.30, 1.0, px), lo = 0.95, hi = 2.15, door = 0.0, gar = 0.0;
      if ((kind & 32) != 0 && id == (seed < 0.5 ? 3.0 : 4.0) && st < 0.5) { float m = floor(bays * 0.5); if (floor(g) == m) { door = bx(fx, -0.52, 0.52, w0) * bx(z, 0.02, 2.12, w0); r = 0.0; } }
      if ((kind & 64) != 0) { float gc, gw; bool on; if ((kind & 32) != 0) { gw = 2.45; gc = wid - 3.3; on = id == (seed < 0.5 ? 3.0 : 4.0) && wid > 11.0; } else { gw = min(2.5, vD.y - 0.55); gc = vD.y; on = id == 1.0; } if (on) { gar = bx(a, gc - gw, gc + gw, w0) * bx(z, 0.02, 2.2, w0); if (abs(a - gc) < gw + 0.75 && st < 0.5) r = 0.0; } }
      float has = step(0.17, r) * ok, win = bx(fx, -hw, hw, w0) * bx(fz, lo, hi, w0) * has, fr = bx(fx, -hw - 0.09, hw + 0.09, w0) * bx(fz, lo - 0.10, hi + 0.09, w0) * has; win = mix(0.135 * ok, win, vis); fr = mix(0.0, fr, vis);
      if (mat != 2) { c = mix(c, vec3(0.62), 0.9 * max(max(1.0 - step(0.13, a), step(wid - 0.13, a)) * float(mat == 0), step(H - 0.17, z) * step(z, H)) * (1.0 - smoothstep(0.1, 0.4, px))); c = mix(c, vec3(0.20, 0.195, 0.185), step(z, 0.32)); }
      c = mix(c, mat == 2 ? wallc * 1.12 : vec3(0.70), max(fr - win, 0.0)); c = mix(c, vec3(0.026, 0.032, 0.040), win); c = mix(c, vec3(0.66), win * vis * step(abs(fz - 1.55), 0.022 + w0 * 0.5) * 0.7 * close); spec = win;
      vec3 dc = seed < 0.25 ? vec3(0.25, 0.03, 0.03) : seed < 0.5 ? vec3(0.02, 0.05, 0.12) : seed < 0.75 ? vec3(0.03, 0.09, 0.05) : vec3(0.16, 0.08, 0.04); c = mix(c, dc, door); c = mix(c, mix(vec3(0.60, 0.59, 0.56), wallc, 0.35) * (1.0 - 0.22 * step(0.90, fract(z / 0.53)) * close), gar);
      glow = win * mix(0.40, step(0.50, h21(q * 1.7 + 9.0)) * (0.5 + 0.8 * h21(q + 5.0)), vis);
    } else if ((kind & 128) != 0) { if (id == 1.0 && vD.y > 1.5) { float gw = min(2.45, vD.y - 0.40), gar = bx(a, vD.y - gw, vD.y + gw, w0) * bx(z, 0.02, 2.15, w0); c = mix(c, vec3(0.58, 0.57, 0.54) * (1.0 - 0.22 * step(0.90, fract(z / 0.53)) * close), gar); } }
    else if (mat == 4) {                                                                                  // ---- a shop: glass below, a sign band above
      float vis = 1.0 - smoothstep(0.4, 1.2, px), g = a / 2.4, win = mix(0.62, bx(fract(g), 0.03, 0.97, w0 / 2.4), vis) * bx(z, 0.35, 3.0, w0) * step(0.20, h21(floor(vec2(a / 9.6, seed * 91.0)))); vec3 sg = seed < 0.2 ? vec3(0.35, 0.03, 0.03) : seed < 0.4 ? vec3(0.03, 0.10, 0.28) : seed < 0.6 ? vec3(0.04, 0.20, 0.09) : seed < 0.8 ? vec3(0.30, 0.16, 0.05) : vec3(0.12);
      c = mix(c, sg, bx(z, 3.15, 4.05, w0) * step(0.45, h21(floor(vec2(a / 9.6, 7.0 + seed * 31.0))))); c = mix(c, vec3(0.030, 0.036, 0.042), win); spec = win; glow = win * 0.95;
    } else if (mat == 5) {                                                                                // ---- offices and schools: rows of windows
      float tall = step(24.0, H), fh = mix(3.6, 3.9, tall), cw = mix(seed < 0.5 ? 3.0 : 1.7, 1.55, tall), vis = 1.0 - smoothstep(0.5, 1.5, px), win = mix(mix(0.36, 0.72, tall), bx(fract(a / cw), mix(seed < 0.5 ? 0.0 : 0.16, 0.04, tall), mix(seed < 0.5 ? 1.0 : 0.84, 0.96, tall), w0 / cw) * bx(fract(z / fh), mix(0.30, 0.10, tall), mix(0.76, 0.94, tall), w0 / fh), vis) * step(0.1, z) * step(z, H - 0.9);
      c = mix(c, vec3(0.028, 0.036, 0.046), win); spec = win; glow = win * mix(0.30, step(0.62, h21(floor(vec2(a / cw / 2.0, z / fh)) + seed * 57.0)) * 0.9, vis);
    } else if (mat == 6) { c *= 1.0 - 0.10 * step(z, 1.1); c = mix(c, c * (seed < 0.5 ? vec3(0.55, 0.52, 0.50) : vec3(1.15)), step(H - 1.3, z)); }
    if (mat > 3) { c = mix(c, c * 0.72 + 0.12, bx(z, H - 0.30, H + 0.1, w0)); c *= 1.0 - 0.12 * step(z, 0.45); }                                                      // a cap along the top, a darker foot
    if (!fl) sh = 1.0 - 0.55 * smoothstep(H - 1.05, H - 0.10, z) * step(z, H + 0.02) * smoothstep(0.1, 0.5, uSunD.z);     // the shade of the eaves
  } else if (under) c = vec3(0.42);
  else {
    // ---- roofs
    c = vT.rgb; float m1 = textureLod(uCov, vWP.xy / 19.0, 0.0).b;
    if (fl) { c *= 0.88 + 0.24 * m1; if (uPn > 0) { float k = photoW(vWP.xy); if (k > 0.0) { vec3 s = photoLay(vWP.xy, qx, qy, vec3(0.5), vec3(-1.0)); c = mix(c, toLin(s) * 0.575, k * 0.92); } } }
    else {
      float sl = sqrt(max(1.0 - n.z * n.z, 0.02)), row = (H + vD.w - z) / sl; vec2 t = normalize(vec2(-nh.y, nh.x) + 1e-5); float al = dot(vL.xy, t); c *= 0.90 + 0.20 * m1;
      if ((kind & 16) != 0) { float k = 1.0 - smoothstep(0.05, 0.20, px); c *= 1.0 + k * (0.20 * sin(al * 20.9) - 0.26 * smoothstep(0.80, 1.0, fract(row / 0.38)) + 0.16 * (h21(floor(vec2(al / 0.3, row / 0.38))) - 0.5)); }
      else if (mat == 3) c *= 1.0 - 0.18 * smoothstep(0.86, 1.0, abs(fract(al / 0.6) - 0.5) * 2.0) * (1.0 - smoothstep(0.1, 0.4, px));
      else { float r = floor(row / 0.145); c *= 1.0 + close * (0.24 * (h21(vec2(floor(al / 0.32 + r * 0.5), r)) - 0.5) - 0.16 * smoothstep(0.72, 1.0, fract(row / 0.145))); }
    }
  }
  // ---- light, as on everything else
  vec3 alb = c * 0.80; if (uSn.z > 0.01) alb = snowy(alb, uSn.z * 1.2, 0.35 + 0.3 * seed, 0.0, under || wall ? 0.0 : n.z + 0.1); float sun = sunAt(vWP.xy) * uQ.w * sh, ao = wall ? mix(0.58, 1.0, smoothstep(0.0, 2.8, z)) * (0.55 + 0.45 * sh) : under ? 0.45 : 1.0;
  vec3 L = alb * (uSunE * max(dot(n, uSunD), 0.0) * sun + (uAmbU * (0.5 + 0.5 * n.z) + uAmbD * (0.5 - 0.5 * n.z)) * ao) / PI;
  if (spec > 0.0) { vec3 r = reflect(-v, n); float f = 0.05 + 0.95 * pow(1.0 - max(dot(v, n), 0.0), 5.0); r.z = abs(r.z) * 0.85 + 0.02; r = normalize(r); L = mix(L, skyRad(r, 0.2) * 0.85 + uSunE * sun * pow(max(dot(r, uSunD), 0.0), 700.0) * 10.0, spec * f); }
  L += (alb * vec3(1.0, 0.78, 0.54) * (0.55 + 0.45 * abs(n.z)) * mix(1.0, 0.45, smoothstep(2.0, 9.0, z)) * 0.34 + vec3(1.0, 0.74, 0.44) * glow * 0.44) * uQ.x / uAirM.w;
  vec3 col = finish(aerial(L, vWP, uEye, uZS)); if (vMark > 0.5) col = mix(col, vec3(1.0, 0.80, 0.10), 0.34 + 0.16 * sin(uQ.z * 3.2)); o = vec4(col, 1.0);
}`;

  /* ---------------- each frame ---------------- */
  H.frame = (dt) => { for (const q of tiles.values()) if (q.st === 'ok' && q.up < 1) q.up = Math.min(1, q.up + dt * 1.4); const t = ring.to || 0; ring.r = t < ring.r ? t : Math.min(t, ring.r + dt * 900); };
  H.draw = (S) => {
    H.drawn = 0; if (!tiles.size || S.look !== 'photo' || S.far) return; const R = H.radius(), agl = S.eye[2] / S.zs - SIM.data.ground(S.eye[0], S.eye[1]); if (agl > R * 1.25 + 200) return; const gl = SIM.gl.gl, G = SIM.gl, K = SIM.sky, m = S.vp;
    if (!P) { P = G.program(VS(), FS(), 'houses'); PP = G.program(PVS(), FS(), 'buildings'); SP = G.program(VS(), SIM.field.SHADOW_FS, 'house shadows'); SPP = G.program(PVS(), SIM.field.SHADOW_FS, 'building shadows 2'); }
    const near = G.caps.small ? 520 : 1300, reach = G.caps.small ? 700 : 1700, planes = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([sx, sy]) => { const p = [0, 1, 2, 3].map((c) => m[c * 4 + 3] + sx * m[c * 4] + sy * m[c * 4 + 1]), l = Math.hypot(p[0], p[1], p[2]); return p.map((v) => v / l); }), list = [];
    for (const q of tiles.values()) { if (q.st !== 'ok' || !q.up || !(q.n || q.nv)) continue; const d = Math.hypot(q.x - S.eye[0], q.y - S.eye[1]), z = SIM.data.ground(q.x, q.y) * S.zs, rad = 720; if (d > R + rad || planes.some((p) => p[0] * q.x + p[1] * q.y + p[2] * z + p[3] < -rad)) continue; list.push([q, Math.max(0, d - 640)]); } if (!list.length) return; list.sort((a, b) => a[1] - b[1]);
    const each = (prog, prisms, L, extra) => { G.setCommon(prog, S); const u = prog.u; extra(u); for (const [q, d] of L) { const c = prisms ? q.nv : q.n; if (!c) continue; gl.uniform2f(u.uO, q.x, q.y); gl.uniform3f(u.uOE, q.x - S.eye32[0], q.y - S.eye32[1], 0); const e = q.up; gl.uniform4f(u.uR, e * e * (3 - 2 * e), R, near, 0); const k = H.mark; gl.uniform3f(u.uMk, k ? k.x - q.x : 0, k ? k.y - q.y : 0, k && k.house ? 1 : 0); gl.bindVertexArray(prisms ? q.pvao : q.vao); if (prisms) gl.drawArrays(gl.TRIANGLES, 0, c); else { const r = d < near ? D.near : D.far; gl.drawElementsInstanced(gl.TRIANGLES, r[1], gl.UNSIGNED_BYTE, r[0], c); } } };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); const dark = 0.50 * sstep(0.03, 0.12, K.sunEl) * K.thru;
    if (dark > 0.03) { const s = K.dir, cast = (u) => { gl.uniform4f(u.uSh, 1, s[0] / Math.max(s[2], 0.10), s[1] / Math.max(s[2], 0.10), 0); gl.uniform4f(u.uDark, 0.02, 0.028, 0.055, dark); }, L = list.filter((q) => q[1] < reach); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); G.once(true); each(SP, false, L, cast); each(SPP, true, L, cast); G.once(false); }
    gl.disable(gl.BLEND); gl.depthMask(true); const I = S.inset.h, b = S.lay.base, w = SIM.terrain.white(), t = SIM.sim ? SIM.sim.time : 0;
    const look = (prog) => (u) => { gl.uniform4f(u.uSh, 0, 0, 0, 0); G.bind(3, b.shade || w, u.uSB); G.bind(4, I && I.shade ? I.shade : b.shade || w, u.uSI); G.bind(5, SIM.clouds.cover(), u.uCov); SIM.photos.uniforms(prog, 6); gl.uniform4f(u.uQ, K.night, 2 * S.tan[1] / S.viewport[1], t % 3600, SIM.clouds.lit(S.eye[0], S.eye[1], SIM.data.ground(S.eye[0], S.eye[1]) + 4)); };
    each(P, false, list, look(P)); each(PP, true, list, look(PP)); gl.bindVertexArray(null); H.drawn = list.reduce((n, q) => n + q[0].n, 0);
  };

  /* ---------------- asking about them ---------------- */
  /* The building at a point, or the nearest one within a distance: { x, y, a (area), h, kind, adr, i, q }. */
  H.at = (x, y, within) => {
    let b = null; for (const q of tiles.values()) { if (q.st !== 'ok' || Math.abs(q.x - x) > 760 || Math.abs(q.y - y) > 760) continue; const I = q.info, r = q.rects, u = x - q.x, v = y - q.y;
      for (let k = 0; k < r.length; k += 7) { const dx = u - r[k], dy = v - r[k + 1], p = Math.abs(dx * r[k + 2] + dy * r[k + 3]) - r[k + 4], s = Math.abs(-dx * r[k + 3] + dy * r[k + 2]) - r[k + 5], d = Math.hypot(Math.max(p, 0), Math.max(s, 0)); if (d <= (within || 0) && (!b || d < b.d || (d === b.d && I[r[k + 6] * 6 + 3] < b.a))) { const i = r[k + 6]; b = { d, i, q, x: q.x + I[i * 6], y: q.y + I[i * 6 + 1], r: I[i * 6 + 2], a: I[i * 6 + 3], h: I[i * 6 + 4], kind: I[i * 6 + 5], adr: q.adr ? q.adr[i] : '' }; } } }
    return b;
  };
  /* Every building within a distance, nearest first: { x, y, a (area), d (distance to its walls), kind }. */
  H.around = (x, y, within) => {
    const o = []; for (const q of tiles.values()) { if (q.st !== 'ok' || Math.abs(q.x - x) > 800 || Math.abs(q.y - y) > 800) continue; const I = q.info, r = q.rects, u = x - q.x, v = y - q.y, m = new Map();
      for (let k = 0; k < r.length; k += 7) { const dx = u - r[k], dy = v - r[k + 1], d = Math.hypot(Math.max(Math.abs(dx * r[k + 2] + dy * r[k + 3]) - r[k + 4], 0), Math.max(Math.abs(-dx * r[k + 3] + dy * r[k + 2]) - r[k + 5], 0)), i = r[k + 6]; if (d <= within && !(m.get(i) <= d)) m.set(i, d); }
      for (const [i, d] of m) o.push({ d, x: q.x + I[i * 6], y: q.y + I[i * 6 + 1], a: I[i * 6 + 3], kind: I[i * 6 + 5] }); } return o.sort((a, b) => a.d - b.d);
  };
  H.proj = () => { const p = SIM.proj; return { a: p.a, e: p.e, n: p.n, F: p.F, rho0: p.rho0, lon0: p.lon0 }; };
  /* Distance from a point to the nearest wall in one square, up to 6 m; zero or less inside a building. Its blocks are kept in a grid of 24 m cells. */
  H.gap = (q, x, y) => {
    if (!q.grid) { const r = q.rects, M = q.grid = new Map(); for (let k = 0; k < r.length; k += 7) { const R = Math.hypot(r[k + 4], r[k + 5]) + 6; for (let j = Math.floor((r[k + 1] - R) / 24); j <= Math.floor((r[k + 1] + R) / 24); j++) for (let i = Math.floor((r[k] - R) / 24); i <= Math.floor((r[k] + R) / 24); i++) { const n = j * 4096 + i; let l = M.get(n); if (!l) M.set(n, l = []); l.push(k); } } }
    const u = x - q.x, v = y - q.y, l = q.grid.get(Math.floor(v / 24) * 4096 + Math.floor(u / 24)), r = q.rects; let b = 6; if (l) for (const k of l) { const dx = u - r[k], dy = v - r[k + 1], p = Math.abs(dx * r[k + 2] + dy * r[k + 3]) - r[k + 4], s = Math.abs(-dx * r[k + 3] + dy * r[k + 2]) - r[k + 5]; b = Math.min(b, p < 0 && s < 0 ? Math.max(p, s) : Math.hypot(Math.max(p, 0), Math.max(s, 0))); } return b;
  };
  H.ready = (x, y) => { const t = U.tile(x, y, Z), q = tiles.get(Math.floor(t[0]) + '/' + Math.floor(t[1])); return !!q && q.st === 'ok'; };
  H.count = () => { let n = 0, k = 0; for (const q of tiles.values()) if (q.st === 'ok') { n += q.count; k++; } return { n, tiles: k, waiting: lane ? lane.busy.size : 0 }; };
  H.tiles = tiles;
  return H;
})();
