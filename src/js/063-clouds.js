'use strict';
/* Clouds: one layer marched at quarter resolution, heaped or flat, with any share of the sky covered; one thin sheet above it; its shadow
   map for the ground; and night stars. The march also keeps the distance of what it saw, so that the picture can be laid over the land
   with the depth test on: a ridge can stand in front of the cloud, inside it or behind it. */
SIM.clouds = (() => {
  const C = { drift: [0, 0], now: null };   // now: share, base, top, flat 0..1, s2 and z2 (the sheet's share and height), high (thin high cloud); heights in metres
  let prog, comp, cov, map = null, n3, rt = null, rd = null, rw = 0, rh = 0, built = -1, tBuilt = 0, starP, starV, nStar = 0;

  const FS = `#version 300 es
precision highp float; precision highp sampler3D;
${SIM.gl.AIR}
uniform vec3 uEye, uR, uU, uF; uniform vec2 uTan; uniform float uZS;
uniform sampler2D uCov; uniform sampler3D uN3; uniform vec4 uCl; uniform vec2 uLay; uniform vec4 uSh; uniform vec3 uDeck;   // uCl: flat, base, drift; uLay: top, steps; uSh: the sheet's height and share, whether the deep layer is there; uDeck: brightness of a deck's underside toward the horizon
in vec2 vUV; layout(location=0) out vec4 o; layout(location=1) out vec4 oD;
float far01(float d){ return clamp(log2(max(d, 32.0) / 32.0) / 13.0, 0.0, 1.0); }
float depth16(ivec2 p){ p &= 3; int m = ((p.x ^ p.y) & 1) << 3 | (p.y & 1) << 2 | ((p.x ^ p.y) & 2) | (p.y & 2) >> 1; return (float(m) + 0.5) / 16.0; }
float dens(vec3 p, float fine){
  float h = (p.z - uCl.y) / (uLay.x - uCl.y); if (h <= 0.0 || h >= 1.0) return 0.0;
  float c = smoothstep(0.50, 0.86, textureLod(uCov, (p.xy + uCl.zw) / 61440.0, 0.0).r); if (c <= 0.0) return 0.0;
  float fl = uCl.x, top = mix(0.22 + 0.78 * c, 0.70 + 0.30 * c, fl), pr = smoothstep(0.0, mix(0.07, 0.16, fl), h) * (1.0 - smoothstep(top * mix(0.45, 0.78, fl), top, h));
  vec3 u = vec3(p.xy + uCl.zw * 1.15, p.z * 1.25);
  float n = textureLod(uN3, u / 4100.0, 0.0).r, m = textureLod(uN3, u / 1130.0, 0.0).r;
  return clamp((c * pr * 1.55 - ((1.0 - n) * 0.62 + (1.0 - m) * 0.30 * fine) * (1.0 - 0.62 * fl)) * 2.6, 0.0, 1.0);
}
void main(){
  vec3 rd = normalize(uF + uR * vUV.x * uTan.x + uU * vUV.y * uTan.y), d = normalize(vec3(rd.xy, rd.z / uZS)), e = vec3(uEye.xy, uEye.z / uZS);
  o = vec4(0.0); oD = vec4(0.0); float A = 0.0, D = 0.0, cs = dot(d, uSunD), up = max(d.z, 0.0); vec3 S = vec3(0.0), H = skyRad(normalize(vec3(d.xy, 0.02)), 0.75);
  if (uSh.z > 0.5) {
  float a = (uCl.y - e.z) / d.z, b = (uLay.x - e.z) / d.z, t0 = min(a, b), t1 = max(a, b); if (abs(d.z) < 1e-4) { t0 = 0.0; t1 = e.z > uCl.y && e.z < uLay.x ? 6e4 : -1.0; }
  t0 = max(t0, 0.0); if (t1 > t0 && t0 < 1.0e5) {
  t1 = min(t1, t0 + 5.5e4);
  float n = uLay.y, len = t1 - t0, J = depth16(ivec2(gl_FragCoord.xy)), pw = mix(1.0, 1.75, smoothstep(5e3, 3e4, len));   // long slanting looks take short steps first
  float ph = 0.55 + 3.4 * hg(cs, 0.62) + 1.2 * hg(cs, -0.22);
  for (float i = 0.0; i < n && A < 0.985; i += 1.0) {
    float s0 = pow(i / n, pw), s1 = pow((i + 1.0) / n, pw), dt = len * (s1 - s0), t = t0 + len * mix(s0, s1, J); vec3 p = e + d * t; float s = dens(p, 1.0); if (s < 0.01) continue;
    float tau = (dens(p + uSunD * 170.0, 1.0) * 240.0 + dens(p + uSunD * 520.0, 0.6) * 480.0 + dens(p + uSunD * 1250.0, 0.3) * 900.0) * 0.0075;
    float h = (p.z - uCl.y) / (uLay.x - uCl.y), lit = 0.72 * exp(-tau) + 0.28 * exp(-0.22 * tau);
    vec3 L = uSunE * 0.235 * ph * lit * (1.0 - 0.45 * exp(-s * 7.0)) + uAmbU * mix(0.13, 0.27, h) + uAmbD * mix(0.17, 0.04, h);
    L = mix(L, vec3(dot(L, vec3(0.3, 0.6, 0.1))), 0.45);   // light that has bounced about in cloud loses its colour
    L = mix(L, mix(uDeck * (1.0 + 2.0 * up) * (0.80 + 0.36 * textureLod(uN3, p / vec3(2900.0, 2900.0, 9000.0), 0.0).r), L * 1.25, smoothstep(0.30, 0.95, h)), uCl.x);   // a deck is an even grey from below and white on top
    float k = (1.0 - exp(-s * dt * 0.0075)) * (1.0 - A); S += L * k; D += t * k; A += k;
  } } }
  if (A > 0.004) { D /= A; S /= A; vec3 T = airT(e.z, e.z + d.z * D, D); S = S * T + H * (1.0 - T); A *= 1.0 - smoothstep(5.5e4, 1.0e5, D); } else A = 0.0;
  // the sheet: a thin layer at one height
  float ts = (uSh.x - e.z) / d.z;
  if (uSh.y > 0.01 && ts > 0.0 && ts < 1.6e5) {
    vec2 q = e.xy + d.xy * ts + uCl.zw * 1.6; float g = textureLod(uCov, q / 52000.0, 0.0).g * 0.62 + textureLod(uCov, q.yx / 11700.0, 0.0).b * 0.38, lo = mix(0.78, -0.10, uSh.y), k = smoothstep(lo, lo + 0.30, g);
    float al = k * mix(0.62, 0.97, smoothstep(0.4, 1.0, uSh.y)) * (1.0 - smoothstep(9.0e4, 1.6e5, ts)); vec3 under = mix(uSunE * (0.16 + 0.6 * hg(cs, 0.6)) + uAmbU * 0.24, uDeck * (1.0 + 2.0 * up) * (0.86 + 0.28 * g), smoothstep(0.35, 0.85, uSh.y * k)), over = uSunE * max(uSunD.z, 0.0) * 0.26 + uAmbU * 0.22, L = d.z > 0.0 ? under : over * (0.90 + 0.2 * g);
    vec3 T = airT(e.z, uSh.x, ts); L = L * T + H * (1.0 - T);
    if (A < 0.001 || ts < D) { float w = A * (1.0 - al); S = S * w + L * al; D = D * w + ts * al; A = al + w; S = A > 0.0 ? S / A : S; D = A > 0.0 ? D / A : D; } else { float m = al * (1.0 - A); S = (S * A + L * m) / (A + m); D = (D * A + ts * m) / (A + m); A += m; }
  }
  if (A < 0.004) return;
  o = vec4(tone(S) * A, A); oD = vec4(far01(D) * A, 0.0, 0.0, 1.0);
}`;
  const COMP = `#version 300 es
precision highp float; uniform sampler2D uT, uD; uniform vec2 uPx, uTan; uniform vec3 uR, uU, uF; uniform float uZS, uNear; in vec2 vUV; out vec4 o;
// average exactly four by four coarse pixels: the march starts at one of 16 depths in a repeating 4 x 4 pattern, so this cancels the pattern completely
void main(){
  vec2 b = vUV / uPx - 2.0, i = floor(b), f = b - i, wa = 2.0 - f, pa = i + 1.0 / wa; vec2 P[3], W[3]; P[0] = pa; W[0] = wa; P[1] = i + 2.5; W[1] = vec2(2.0); P[2] = i + 4.0; W[2] = f; o = vec4(0.0); float d = 0.0;
  for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) { vec2 q = (vec2(P[x].x, P[y].y) + 0.5) * uPx; float w = W[x].x * W[y].y; o += texture(uT, q) * w; d += texture(uD, q).r * w; } o /= 16.0; if (o.a < 0.003) discard;
  float t = 32.0 * exp2(clamp(d / 16.0 / o.a, 0.0, 1.0) * 13.0); vec2 v = vUV * 2.0 - 1.0; vec3 r = normalize(uF + uR * v.x * uTan.x + uU * v.y * uTan.y), e = normalize(vec3(r.xy, r.z / uZS));   // where on this line of sight the cloud is
  float zf = max(dot(vec3(e.xy, e.z * uZS), uF) * t, uNear * 1.01), far = 1.6e6; gl_FragDepth = clamp(0.5 * ((far + uNear) / (far - uNear) - 2.0 * far * uNear / ((far - uNear) * zf)) + 0.5, 0.0, 1.0);
}`;

  /* Cover map (r) plus two channels of ripples for water and high cloud. The map is kept on this side too, to know what is overhead. */
  let field = null, rank = null, px = null; const N = 256;
  function buildCover(share) {
    const gl = SIM.gl.gl; if (!field) {
      const big = SIM.noise.fbm(N, 5, 4, 0.5, 101, 0), cel = SIM.noise.cells(N, 11, 7), cel2 = SIM.noise.cells(N, 24, 9), g = SIM.noise.fbm(N, 16, 4, 0.55, 33, 0), b = SIM.noise.fbm(N, 16, 4, 0.55, 57, 0); px = new Uint8Array(N * N * 4);
      field = new Float32Array(N * N); for (let i = 0; i < field.length; i++) { field[i] = big[i] * 0.62 + cel[i] * 0.30 + cel2[i] * 0.14; px[i * 4 + 1] = g[i] * 255; px[i * 4 + 2] = b[i] * 255; px[i * 4 + 3] = 255; } rank = Float32Array.from(field).sort();
    }
    const v = field, s = rank, thr = s[clamp(Math.floor(s.length * (1 - share)), 0, s.length - 1)], span = Math.max(1e-3, s[s.length - 1] - s[Math.floor(s.length * 0.4)]), full = 0.5 + 0.45 * sstep(0.86, 1, share);
    for (let i = 0; i < v.length; i++) px[i * 4] = share > 0.005 ? clamp((full + (v[i] - thr) / span * 1.15) * 255, 0, 255) : 0; map = px;
    if (cov) gl.deleteTexture(cov); cov = SIM.gl.byteTex(px, N, N, 4, gl.REPEAT); built = share; tBuilt = performance.now();
  }
  /* A changed sky is redrawn in small steps, a few times a second. */
  C.cover = () => { const s = C.now.share; if (built < 0 || (Math.abs(s - built) > 0.004 && (Math.abs(s - built) > 0.3 || performance.now() - tBuilt > 280))) buildCover(s); return cov; };
  C.base = () => C.now.base; C.top = () => C.now.top;
  C.shade = () => (C.now.share > 0.01 ? lerp(0.62, 0.94, C.now.flat) : 0);
  C.active = (S) => (C.now.share > 0.01 || C.now.s2 > 0.01) && S.look === 'photo' && !S.far;
  /* Move toward the sky that is wanted. at once: no fading. */
  C.toward = (w, dt, once) => {
    const o = C.now; if (!o || once) { C.now = Object.assign({}, w); return; } const k = 1 - Math.exp(-dt / 3.5), hide = Math.abs(w.base - o.base) > 400 && o.share > 0.02;   // a layer at another height fades out here before it fades in there
    o.share += ((hide ? 0 : w.share) - o.share) * (hide ? 1 - Math.exp(-dt / 0.8) : k); if (hide && o.share < 0.03) { o.base = w.base; o.top = w.top; o.flat = w.flat; } if (!hide) { o.base += (w.base - o.base) * k; o.top += (w.top - o.top) * k; o.flat += (w.flat - o.flat) * k; }
    if (o.s2 < 0.02) o.z2 = w.z2; o.z2 += (w.z2 - o.z2) * k; o.s2 += (w.s2 - o.s2) * k; o.high += (w.high - o.high) * k;
  };
  const look = (x, y) => { if (!map) return 0; const u = ((x + C.drift[0]) / 61440 * N - 0.5) % N, v = ((y + C.drift[1]) / 61440 * N - 0.5) % N, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, q = (a, b) => map[((((b % N) + N) % N) * N + (((a % N) + N) % N)) * 4]; return (lerp(q(i, j), q(i + 1, j), f) * (1 - g) + lerp(q(i, j + 1), q(i + 1, j + 1), f) * g) / 255; };
  /* How thick the cloud is around a point: 0 clear air, 1 well inside. */
  C.inside = (x, y, z) => { const o = C.now, h = (z - o.base) / (o.top - o.base); if (h <= 0 || h >= 1 || o.share < 0.02) return 0; const c = sstep(0.5, 0.86, look(x, y)), t = lerp(0.22 + 0.78 * c, 0.7 + 0.3 * c, o.flat); return clamp(c * sstep(0, 0.16, h) * (1 - sstep(t * 0.6, t, h)) * 1.6, 0, 1); };
  /* Share of the direct light that reaches a point past the deep layer. */
  C.lit = (x, y, z) => { const o = C.now; if (z > o.top || o.share < 0.01) return 1; const d = SIM.sky.dir, k = Math.max(o.base - z, 0) / Math.max(d[2], 0.12), v = 1 - C.shade() * sstep(0.60, 0.84, look(x + d[0] * k, y + d[1] * k)); return lerp(v, 1, clamp((z - o.base) / (o.top - o.base), 0, 1)); };
  /* What the sky above a height does to the light: its share of white sky, and what is left of the direct sun where no shadow map helps. */
  C.dim = (z) => { const o = C.now, b1 = 1 - sstep(o.base, o.top, z), b2 = z < o.z2 ? 1 : 0; return { over: 1 - (1 - b1 * sstep(0.35, 1, o.share)) * (1 - b2 * 0.8 * sstep(0.3, 1, o.s2)), thru: (1 - b1 * 0.96 * sstep(0.80, 1, o.share)) * (1 - b2 * 0.88 * sstep(0.25, 1, o.s2)) }; };

  C.init = () => {
    if (!C.now) C.toward(SIM.wx.sky(), 0, true);
    const gl = SIM.gl.gl, N = 48, a = SIM.noise.cells3(N, 4, 3), b = SIM.noise.cells3(N, 9, 5), px = new Uint8Array(N * N * N);
    for (let i = 0; i < px.length; i++) px[i] = clamp((a[i] * 0.68 + b[i] * 0.42 - 0.18) * 1.32 * 255, 0, 255);
    n3 = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, n3); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, N, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, px);
    SIM.gl.texParams(gl.TEXTURE_3D, gl.LINEAR, gl.LINEAR, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT);
    prog = SIM.gl.program(SIM.gl.QUAD_VS.replace('vUV = aP * 0.5 + 0.5', 'vUV = aP'), FS, 'clouds'); comp = SIM.gl.program(SIM.gl.QUAD_VS, COMP, 'cloud composite');
  };
  /* Render the layers off screen. */
  C.pass = (S) => {
    if (!C.active(S)) return;
    const gl = SIM.gl.gl, u = prog.u, o = C.now, w = Math.max(64, Math.round(S.viewport[0] / S.q.cloudDiv)), h = Math.max(64, Math.round(S.viewport[1] / S.q.cloudDiv)), cover = C.cover();
    if (!rt || rw !== w || rh !== h) { for (const t of [rt, rd]) if (t) gl.deleteTexture(t); const mk = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); SIM.gl.texParams(gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); return t; }; rt = mk(); rd = mk(); rw = w; rh = h; }
    SIM.gl.target(rt, w, h, () => {
      gl.useProgram(prog.p); SIM.sky.uniforms(prog); gl.uniform3fv(u.uSunE, SIM.sky.E0); gl.uniform3fv(u.uAmbU, SIM.sky.A0); gl.uniform3fv(u.uDeck, SIM.sky.oc); SIM.gl.bind(3, cover, u.uCov); SIM.gl.bind(4, n3, u.uN3, gl.TEXTURE_3D);
      gl.uniform3fv(u.uEye, S.eye32); gl.uniform3fv(u.uR, S.basis.r); gl.uniform3fv(u.uU, S.basis.u); gl.uniform3fv(u.uF, S.basis.f); gl.uniform2fv(u.uTan, S.tan); gl.uniform1f(u.uZS, S.zs);
      gl.uniform4f(u.uCl, o.flat, o.base, C.drift[0], C.drift[1]); gl.uniform2f(u.uLay, o.top, S.q.cloudSteps); gl.uniform4f(u.uSh, o.z2, o.s2, o.share > 0.01 ? 1 : 0, 0); SIM.gl.fullTri();
    }, rd);
  };
  /* Lay the picture over the land drawn so far. */
  C.compose = (S) => {
    if (!C.active(S) || !rt) return;
    const gl = SIM.gl.gl, u = comp.u; gl.useProgram(comp.p); SIM.gl.bind(0, rt, u.uT); SIM.gl.bind(1, rd, u.uD); gl.uniform2f(u.uPx, 1 / rw, 1 / rh); gl.uniform3fv(u.uR, S.basis.r); gl.uniform3fv(u.uU, S.basis.u); gl.uniform3fv(u.uF, S.basis.f); gl.uniform2fv(u.uTan, S.tan); gl.uniform1f(u.uZS, S.zs); gl.uniform1f(u.uNear, S.near);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); SIM.gl.fullTri(); gl.disable(gl.BLEND);
  };

  /* Stars at their true places for the date and time (right ascension, declination, magnitude, colour index). */
  C.stars = (S) => {
    if (SIM.sky.night < 0.02 || S.look !== 'photo') return;
    const gl = SIM.gl.gl, L = SIM.data.world.stars; if (!L) return;
    if (!starP) {
      starP = SIM.gl.program(`#version 300 es
precision highp float; layout(location=0) in vec4 aS; uniform vec4 uT; uniform vec2 uC; uniform vec3 uR, uU, uF; uniform vec2 uTan; uniform float uPx; out vec4 vC;
void main(){
  float ha = uT.x - aS.x, cd = cos(aS.y), sd = sin(aS.y); vec3 d = vec3(-cd * sin(ha), sd * uT.z - cd * cos(ha) * uT.y, sd * uT.y + cd * cos(ha) * uT.z);
  d.xy = mat2(uC.x, uC.y, -uC.y, uC.x) * d.xy; float z = dot(d, uF); vec2 p = vec2(dot(d, uR), dot(d, uU)) / max(z, 1e-3) / uTan;
  float b = pow(10.0, -0.4 * (aS.z - 1.4)); gl_Position = z > 0.05 && d.z > -0.01 ? vec4(p, 0.0, 1.0) : vec4(3.0); gl_PointSize = uPx * clamp(1.3 + 1.5 * sqrt(b), 1.4, 4.2);
  vC = vec4(mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.80, 0.58), clamp(aS.w * 0.6 + 0.12, 0.0, 1.0)), clamp(0.22 + 0.62 * sqrt(b), 0.0, 1.0) * uT.w * smoothstep(-0.01, 0.16, d.z));
}`, `#version 300 es
precision highp float; in vec4 vC; out vec4 o; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; o = vec4(vC.rgb * vC.a * smoothstep(1.0, 0.1, r), 0.0); }`, 'stars');
      nStar = L.length / 4; const v = new Float32Array(L.length); for (let i = 0; i < L.length; i += 4) { v[i] = L[i] / 100 * D2R; v[i + 1] = L[i + 1] / 100 * D2R; v[i + 2] = L[i + 2] / 10; v[i + 3] = L[i + 3] / 10; }
      starV = gl.createVertexArray(); gl.bindVertexArray(starV); SIM.gl.buffer(v); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    }
    const u = starP.u, ll = SIM.proj.inv(S.eye[0], S.eye[1]), jd = SIM.sky.jd(), lst = (280.46062 + 360.98564737 * (jd - 2451545) + ll[0]) % 360, cv = -SIM.proj.conv(S.eye[0], S.eye[1]) * D2R;
    gl.useProgram(starP.p); gl.uniform4f(u.uT, lst * D2R, Math.sin(ll[1] * D2R), Math.cos(ll[1] * D2R), SIM.sky.night); gl.uniform2f(u.uC, Math.cos(cv), -Math.sin(cv));
    gl.uniform3fv(u.uR, S.basis.r); gl.uniform3fv(u.uU, S.basis.u); gl.uniform3fv(u.uF, S.basis.f); gl.uniform2fv(u.uTan, S.tan); gl.uniform1f(u.uPx, S.dpr);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(starV); gl.drawArrays(gl.POINTS, 0, nStar); gl.bindVertexArray(null); gl.disable(gl.BLEND);
  };
  return C;
})();
