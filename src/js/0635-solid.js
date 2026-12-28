'use strict';
/* Buildings, ramps, trucks and signs near the ground: one compact mesh format, one shader, and the tools to build with. Used by the
   airport ramps (066-ramps.js) and by the real houses and shops. A mesh has its own origin; positions are kept to 3 cm. */
SIM.solid = (() => {
  const X = {}, U = 32; let P = null, blank = null;
  /* What a face is made of. */
  X.M = { PLAIN: 0, HOUSE: 1, ROOF: 2, GLASS: 3, METAL: 4, DOOR: 5, SIGN: 6, LAMP: 7, SHOP: 8, BRICK: 9, FLAT: 10, PAVE: 20, PAINT: 21, TAXI: 22 };

  /* ---------------- building ---------------- */
  /* A growing mesh. Every vertex: x, y, z (1/32 m), material; normal and a random number; colour; two texture lengths (1/16 m) and the
     point whose ground height the vertex stands on (1/32 m). */
  X.mesh = (cap) => {
    let n = 0, N = cap || 2048, buf = new ArrayBuffer(N * 24), I = new Int16Array(buf), B = new Uint8Array(buf);
    const grow = () => { N *= 2; const b = new ArrayBuffer(N * 24); new Uint8Array(b).set(B); buf = b; I = new Int16Array(buf); B = new Uint8Array(buf); };
    const M = { base: [0, 0], seed: 0, get n() { return n; } };
    M.v = (x, y, z, mat, nx, ny, nz, c, u, v) => {
      if (n === N) grow(); const i = n * 12, b = n * 24; I[i] = x * U; I[i + 1] = y * U; I[i + 2] = z * U; I[i + 3] = mat; B[b + 8] = (nx * 127) & 255; B[b + 9] = (ny * 127) & 255; B[b + 10] = (nz * 127) & 255; B[b + 11] = (M.seed * 127) & 255;
      B[b + 12] = c[0]; B[b + 13] = c[1]; B[b + 14] = c[2]; B[b + 15] = c[3] === undefined ? 255 : c[3]; I[i + 8] = clamp((u || 0) * 16, -32768, 32767); I[i + 9] = clamp((v || 0) * 16, -32768, 32767); I[i + 10] = M.base[0] * U; I[i + 11] = M.base[1] * U; n++;
    };
    /* A flat four- or three-cornered face, corners counter-clockwise from outside. uv: per corner, or lengths along it. */
    M.face = (p, mat, c, uv) => {
      const a = V3.sub(p[1], p[0]), b = V3.sub(p[2], p[0]), nn = V3.norm(V3.cross(a, b)); for (const i of p.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) M.v(p[i][0], p[i][1], p[i][2], mat, nn[0], nn[1], nn[2], c, uv ? uv[i][0] : 0, uv ? uv[i][1] : 0);
    };
    /* A wall between two points on the ground, from height z0 to z1. */
    M.wall = (a, b, z0, z1, mat, c) => { const w = Math.hypot(b[0] - a[0], b[1] - a[1]); M.face([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], mat, c, [[0, z0], [w, z0], [w, z1], [0, z1]]); };
    /* A turned box. t: [cos, sin] of its long axis. o: { top: [material, colour], sides: {front, back, left, right} overrides, under: colour } */
    M.box = (cx, cy, t, hx, hy, z0, z1, mat, c, o) => {
      const at = (i, j) => [cx + i * hx * t[0] - j * hy * t[1], cy + i * hx * t[1] + j * hy * t[0]], q = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], s = (o && o.sides) || {}, nm = ['front', 'right', 'back', 'left'];
      for (let i = 0; i < 4; i++) { const m = s[nm[i]] || [mat, c]; M.wall(q[i], q[(i + 1) % 4], z0, z1, m[0], m[1]); } const tp = (o && o.top) || [mat === X.M.PLAIN ? mat : X.M.FLAT, c]; if (tp[0] >= 0) M.face(q.map((p) => [p[0], p[1], z1]), tp[0], tp[1], [[0, 0], [2 * hx, 0], [2 * hx, 2 * hy], [0, 2 * hy]]); if (z0 > 0.2) M.face([q[3], q[2], q[1], q[0]].map((p) => [p[0], p[1], z0]), X.M.PLAIN, (o && o.under) || c);
    };
    /* An upright round thing: rings of [radius, height]. */
    M.drum = (cx, cy, rings, mat, c, seg) => {
      const K = seg || 10; for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < K; k++) {
        const [r0, z0] = rings[i], [r1, z1] = rings[i + 1], a = k / K * 6.28318, b = (k + 1) / K * 6.28318, sl = Math.atan2(r0 - r1, z1 - z0), nz = Math.sin(sl), nr = Math.cos(sl), p = (r, z, g) => [cx + Math.cos(g) * r, cy + Math.sin(g) * r, z, Math.cos(g) * nr, Math.sin(g) * nr], Q = [p(r0, z0, a), p(r0, z0, b), p(r1, z1, b), p(r1, z1, a)];
        for (const j of [0, 1, 2, 0, 2, 3]) M.v(Q[j][0], Q[j][1], Q[j][2], mat, Q[j][3], Q[j][4], nz, c, 0, Q[j][2]);
      }
    };
    /* A round bar lying between two points (tanks, poles at an angle). */
    M.tube = (a, b, r, mat, c, seg) => {
      const K = seg || 8, d = V3.norm(V3.sub(b, a)), s = V3.norm(Math.abs(d[2]) > 0.9 ? [1, 0, 0] : V3.cross(d, [0, 0, 1])), w = V3.cross(s, d), at = (p, g) => { const m = V3.add(V3.scale(s, Math.cos(g)), V3.scale(w, Math.sin(g))); return [V3.add(p, V3.scale(m, r)), m]; };
      for (let k = 0; k < K; k++) { const g = -k / K * 6.28318, h = -(k + 1) / K * 6.28318, Q = [at(a, g), at(a, h), at(b, h), at(b, g)]; for (const j of [0, 2, 1, 0, 3, 2]) M.v(...Q[j][0], mat, ...Q[j][1], c, 0, 0); for (const [e, m] of [[a, -1], [b, 1]]) { const p = at(e, g)[0], q = at(e, h)[0], n = V3.scale(d, m); for (const z of m > 0 ? [e, p, q] : [e, q, p]) M.v(...z, mat, ...n, c, 0, 0); } }
    };
    /* A paved or painted patch that follows the ground: corners in order, cut into squares no larger than step. */
    M.patch = (q, mat, c, step, lift) => {
      const L = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), W = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]), a = Math.max(1, Math.ceil(L / (step || 12))), b = Math.max(1, Math.ceil(W / (step || 12))), was = M.base;
      const at = (i, j) => { const s = i / a, t = j / b, k = [0, 1].map((d) => lerp(lerp(q[0][d], q[1][d], s), lerp(q[3][d], q[2][d], s), t)); return [k[0], k[1], s * L, t * W]; };
      for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const Q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]; for (const k of [0, 1, 2, 0, 2, 3]) { M.base = [Q[k][0], Q[k][1]]; M.v(Q[k][0], Q[k][1], lift || 0, mat, 0, 0, 1, c, Q[k][2], Q[k][3]); } } M.base = was;
    };
    /* A painted line. */
    M.line = (a, b, w, c) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * w / 2, ny = dx / L * w / 2; M.patch([[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], X.M.PAINT, c, 12); };
    /* Hand the mesh to the graphics card. Decals (paving, paint) go in their own mesh, drawn first. */
    M.done = (x, y) => {
      if (!n) return null; const gl = SIM.gl.gl, vao = gl.createVertexArray(), vbo = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, 0, n * 24), gl.STATIC_DRAW); X.layout(); gl.bindVertexArray(null); return { vao, vbo, n, x, y };
    };
    M.bytes = () => new Uint8Array(buf, 0, n * 24);
    return M;
  };
  X.layout = () => { const gl = SIM.gl.gl; for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i); gl.vertexAttribPointer(0, 4, gl.SHORT, false, 24, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 24, 8); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 24, 12); gl.vertexAttribPointer(3, 4, gl.SHORT, false, 24, 16); };
  X.free = (m) => { if (!m) return; const gl = SIM.gl.gl; gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vbo); if (m.sign) gl.deleteTexture(m.sign); };
  /* Colours are given as people write them. */
  X.rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  /* ---------------- drawing ---------------- */
  const VS = () => `#version 300 es
precision highp float;
layout(location=0) in vec4 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC; layout(location=3) in vec4 aU;
uniform mat4 uVP; uniform vec2 uO; ${SIM.gl.COMMON}${SIM.gl.RTE}
out vec3 vWP, vN, vL, vR; out vec4 vC; out vec2 vU; flat out float vM, vS;
void main(){
  vec2 b = uO + aU.zw / ${U}.0; vec3 p = vec3(uO + aP.xy / ${U}.0, 0.0); float h = aP.z / ${U}.0; vM = aP.w; bool flat_ = vM > 19.5;
  p.z = (terrainH(b) + (flat_ ? 0.02 : h)) * uZS; vWP = p; vR = p - uEye; vL = vec3(aP.xy / ${U}.0, h); vN = aN.xyz; vS = aN.w; vC = aC; vU = aU.xy / 16.0; gl_Position = toClip(uVP, p); if (flat_) nudge(gl_Position, vM > 20.5 && vM < 21.5 ? 0.0034 : 0.0022);
}`;
  const FS = () => `#version 300 es
precision highp float;
${SIM.gl.COMMON}${SIM.gl.AIR}${SIM.field.LIT}${SIM.gl.SEASON}
uniform vec3 uEye; uniform sampler2D uCov, uSign; uniform vec4 uLamp[4]; uniform vec4 uK;   // lamps: place in the mesh, height; uK: night, how strongly the lamps shine, clouds' shade on the sun, opacity of paving
in vec3 vWP, vN, vL, vR; in vec4 vC; in vec2 vU; flat in float vM, vS; out vec4 o;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float cell(vec2 f, vec4 r, float w){ vec2 a = smoothstep(r.xy - w, r.xy + w, f) * (1.0 - smoothstep(r.zw - w, r.zw + w, f)); return a.x * a.y; }
void main(){
  vec3 n = normalize(vN), v = -normalize(vR), c = toLin(vC.rgb);   // vR: seen from the eye, kept apart because places far from the map's middle are only good to a centimetre or two
  float m = vM, spec = 0.0, glow = 0.0, a = 1.0, up = max(n.z, 0.0), wall = 1.0 - step(0.5, abs(n.z));
  vec2 fw = fwidth(vU); float fx = max(fw.x, fw.y);
  if (m > 19.5) {                                                                                       // paving and paint
    float g1 = textureLod(uCov, vWP.xy / 47.0, 0.0).g, g2 = textureLod(uCov, vWP.xy / 7.3, 0.0).b, crack = smoothstep(0.030, 0.0, abs(fract(vU.x / 7.6) - 0.5) * 7.6 * (1.0 - smoothstep(0.05, 0.3, fx))) + smoothstep(0.030, 0.0, abs(fract(vU.y / 7.6) - 0.5) * 7.6 * (1.0 - smoothstep(0.05, 0.3, fx)));
    c *= m < 20.5 || m > 21.5 ? (0.78 + 0.30 * g1 + 0.16 * g2) * (1.0 - 0.30 * min(crack, 1.0)) : 0.80 + 0.28 * g2; a = vC.a * uK.w; n = vec3(0.0, 0.0, 1.0); if (m > 20.5 && m < 21.5) a *= 0.9;
    if (uSn.z > 0.05) c = mix(c, vec3(0.62, 0.65, 0.70), smoothstep(0.42, 0.85, g1 * 0.7 + g2 * 0.5) * smoothstep(0.05, 0.5, uSn.z) * 0.6);              // ploughed, not bare
  } else if (m < 0.5) { }
  else if (m < 1.5) {                                                                                   // a house: clapboard, windows with white frames
    float vis = 1.0 - smoothstep(0.10, 0.42, fx); c *= 1.0 - 0.10 * wall * smoothstep(0.72, 1.0, fract(vU.y / 0.19)) * (1.0 - smoothstep(0.03, 0.12, fx));
    vec2 g = vec2(vU.x / 3.3 + vS * 3.0, (vU.y - 0.15) / 2.75), f = fract(g), id = floor(g); float has = step(0.22, h21(id + vS * 77.0)) * wall, w = cell(f, vec4(0.30, 0.36, 0.70, 0.78), 0.012 + fx * 0.25), fr = cell(f, vec4(0.27, 0.33, 0.73, 0.81), 0.012 + fx * 0.25);
    w *= has; fr *= has; w = mix(0.13 * wall, w, vis); fr = mix(0.0, fr, vis); c = mix(c, vec3(0.72), max(fr - w, 0.0)); c = mix(c, vec3(0.030, 0.036, 0.044), w); spec = w; float r = h21(id * 1.7 + vS * 131.0); glow = w * mix(0.42, step(0.45, r) * (0.55 + r * 0.7), vis);
  } else if (m < 2.5) {                                                                                 // shingles
    float k = 1.0 - smoothstep(0.05, 0.28, fx), row = floor(vU.y / 0.28); c *= 1.0 + k * (0.22 * (h21(vec2(floor(vU.x / 0.6 + row * 0.5), row)) - 0.5) - 0.16 * smoothstep(0.80, 1.0, fract(vU.y / 0.28))); c *= 0.90 + 0.2 * textureLod(uCov, vWP.xy / 13.0, 0.0).b;
  } else if (m < 3.5) {                                                                                 // a glass front, lit from inside after dark
    vec2 g = vec2(vU.x / 1.6, vU.y / 2.9), f = fract(g); float vis = 1.0 - smoothstep(0.10, 0.45, fx), w = mix(0.88, cell(f, vec4(0.035, 0.03, 0.965, 0.97), 0.008 + fx * 0.3), vis); c = mix(c, vec3(0.020, 0.026, 0.032), w); spec = w; glow = w * (0.75 + 0.25 * h21(floor(g))) * (0.55 + 0.45 * smoothstep(0.0, 2.8, vU.y));
  } else if (m < 4.5) c *= 1.0 - 0.13 * wall * smoothstep(0.55, 1.0, abs(fract(vU.x / 0.45) - 0.5) * 2.0) * (1.0 - smoothstep(0.06, 0.25, fx));                                  // ribbed metal
  else if (m < 5.5) c *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.03 + fx, abs(fract(vU.x / 5.0 + 0.5) - 0.5) * 5.0)) - 0.10 * (1.0 - smoothstep(0.0, 0.03 + fx, abs(fract(vU.y / 1.9) - 0.5) * 1.9)) * (1.0 - smoothstep(0.1, 0.4, fx));   // hangar door leaves
  else if (m < 6.5) { vec4 s = texture(uSign, vU); c = toLin(s.rgb); glow = 0.95 * dot(s.rgb, vec3(0.3, 0.6, 0.1)); }
  else if (m < 7.5) { glow = 3.0; c = vec3(0.5); }
  else if (m < 8.5) {                                                                                   // a shop or office: a band of glass on each floor
    vec2 g = vec2(vU.x / 2.4, vU.y / 3.9), f = fract(g); float vis = 1.0 - smoothstep(0.15, 0.6, fx), low = step(vU.y, 3.9), w = cell(f, mix(vec4(0.06, 0.34, 0.94, 0.72), vec4(0.04, 0.08, 0.96, 0.70), low), 0.012 + fx * 0.3) * wall; w *= mix(step(0.12, h21(floor(vec2(g.x / 3.0, g.y)) + vS * 17.0)), 1.0, 0.0); w = mix(0.30 * wall, w, vis); c = mix(c, vec3(0.028, 0.034, 0.040), w); spec = w; glow = w * mix(0.35, step(0.55, h21(floor(g) + vS * 91.0)) * 0.9, vis);
  } else if (m < 9.5) { vec2 g = vec2(vU.x / 0.42, vU.y / 0.15), f; g.x += 0.5 * mod(floor(g.y), 2.0); f = fract(g); float k = 1.0 - smoothstep(0.03, 0.10, fx); c *= 1.0 + k * (0.22 * (h21(floor(g)) - 0.5) + 0.12 * (1.0 - cell(f, vec4(0.03, 0.08, 0.97, 0.92), 0.03))); }
  else c *= 0.86 + 0.28 * textureLod(uCov, vWP.xy / 21.0, 0.0).g;                                       // a flat roof
  vec3 alb = c * 0.80; if (uSn.z > 0.01 && m < 19.5) alb = snowy(alb, uSn.z * 1.2, 0.35 + 0.3 * vS, 0.0, n.z + 0.1);
  float sun = sunAt(vWP.xy) * uK.z, ao = m > 19.5 ? 1.0 : mix(0.62, 1.0, smoothstep(0.0, 2.6, vL.z)); vec3 L = alb * (uSunE * max(dot(n, uSunD), 0.0) * sun + (uAmbU * (0.5 + 0.5 * n.z) + uAmbD * (0.5 - 0.5 * n.z)) * ao) / PI;
  if (spec > 0.0) { vec3 r = reflect(-v, n); float fr = 0.05 + 0.95 * pow(1.0 - max(dot(v, n), 0.0), 5.0); r.z = abs(r.z) * 0.85 + 0.02; r = normalize(r); L = mix(L, skyRad(r, 0.2) * 0.85 + uSunE * sun * pow(max(dot(r, uSunD), 0.0), 700.0) * 10.0, spec * fr); }
  float lit = 0.0; if (uK.y > 0.0) for (int i = 0; i < 4; i++) { vec3 d = vec3(uLamp[i].xy - vL.xy, uLamp[i].z - vL.z); float r2 = dot(d, d); lit += uLamp[i].w * (0.25 + 0.75 * max(dot(n, d / sqrt(r2)), 0.0)) * 130.0 / (r2 + 130.0) * step(0.01, uLamp[i].w); }
  L += (alb * vec3(1.0, 0.90, 0.74) * lit * (m > 19.5 ? 3.0 : 1.35) * uK.y + vec3(1.0, 0.80, 0.52) * glow * uK.x * 0.46) / uAirM.w;
  o = vec4(finish(aerial(L, vWP, uEye, uZS)), a);
}`;
  const lamps = new Float32Array(16);
  /* Start drawing solids. */
  X.begin = (S) => {
    const gl = SIM.gl.gl, G = SIM.gl; if (!P) { P = G.program(VS(), FS(), 'solids'); blank = G.byteTex(new Uint8Array([200, 200, 200, 255]), 1, 1, 4); }
    G.setCommon(P, S); const I = S.inset.h, b = S.lay.base, w = SIM.terrain.white(), u = P.u; G.bind(3, b.shade || w, u.uSB); G.bind(4, I && I.shade ? I.shade : b.shade || w, u.uSI); G.bind(5, SIM.clouds.cover(), u.uCov); G.bind(6, blank, u.uSign);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); lamps.fill(0);
  };
  /* Draw one mesh. o: { decal, sign, lamps: [[x, y, z, strength], ...], fade } */
  X.draw = (m, o) => {
    if (!m) return; const gl = SIM.gl.gl, u = P.u, K = SIM.sky; o = o || {}; gl.uniform2f(u.uO, m.x, m.y); let on = 0; if (o.lamps && K.night > 0.02) { o.lamps.forEach((l, i) => { if (i < 4) lamps.set(l, i * 4); }); on = K.night; } gl.uniform4fv(u.uLamp, lamps); gl.uniform4f(u.uK, K.night, on, o.shade === undefined ? 1 : o.shade, o.fade === undefined ? 1 : o.fade);
    if (o.sign) SIM.gl.bind(6, o.sign, u.uSign); if (o.decal) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); } else { gl.disable(gl.BLEND); gl.depthMask(true); }
    gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); if (o.sign) SIM.gl.bind(6, blank, u.uSign);
  };
  X.end = () => { const gl = SIM.gl.gl; gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.depthMask(true); };

  /* The shadow of a mesh on level ground, each point slid down the light's ray; overlaps darken once. */
  let shP = null;
  X.shadow = (S, list) => {
    const K = SIM.sky, gl = SIM.gl.gl, G = SIM.gl, dark = 0.52 * sstep(0.03, 0.12, K.sunEl) * K.thru; if (S.look !== 'photo' || dark < 0.03) return;
    if (!shP) shP = G.program(`#version 300 es
precision highp float; layout(location=0) in vec4 aP; layout(location=3) in vec4 aU; uniform mat4 uVP; uniform vec2 uO; uniform vec3 uSunD; ${SIM.gl.COMMON}${SIM.gl.RTE}
void main(){ vec2 b = uO + aU.zw / ${U}.0, p = uO + aP.xy / ${U}.0 - uSunD.xy / max(uSunD.z, 0.10) * max(aP.z / ${U}.0, 0.0); gl_Position = toClip(uVP, vec3(p, (terrainH(b) + 0.05) * uZS)); nudge(gl_Position, 0.0045); }`, SIM.field.SHADOW_FS, 'solid shadows');
    G.setCommon(shP, S); const u = shP.u; gl.uniform3fv(u.uSunD, K.dir); gl.uniform4f(u.uDark, 0.02, 0.028, 0.055, dark); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); G.once(true);
    for (const m of list) if (m) { gl.uniform2f(u.uO, m.x, m.y); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); } G.once(false); gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.depthMask(true);
  };

  /* A painted sign board. */
  X.sign = (text, sub, back, ink) => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d'); x.fillStyle = back; x.fillRect(0, 0, 1024, 128); x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; let s = 78; x.font = '700 ' + s + 'px "B612", Arial, sans-serif'; while (x.measureText(text).width > 960 && s > 24) { s -= 3; x.font = '700 ' + s + 'px "B612", Arial, sans-serif'; } x.fillText(text, 512, sub ? 52 : 68); if (sub) { x.font = '400 27px "B612", Arial, sans-serif'; x.fillText(sub, 512, 104); }
    const gl = SIM.gl.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); SIM.gl.texParams(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); return t;
  };
  return X;
})();
