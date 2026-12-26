'use strict';
/* Clouds: a fair-weather cumulus layer marched at quarter resolution, its shadow map for the ground, and night stars.
   The layer sits above the Class B and every mountain in the state, so drawing it before the land (seen from below) or after it (seen
   from above) is always the right order. */
SIM.clouds = (() => {
  const C = { amount: 1, drift: [0, 0], tops: 0, list: ['Clear', 'Few', 'Scattered'] };
  let prog, comp, cov, n3, rt = null, rw = 0, rh = 0, built = -1, starP, starV, nStar = 0;

  const FS = `#version 300 es
precision highp float; precision highp sampler3D;
${SIM.gl.AIR}
uniform vec3 uEye, uR, uU, uF; uniform vec2 uTan; uniform float uZS;
uniform sampler2D uCov; uniform sampler3D uN3; uniform vec4 uCl; uniform vec2 uLay;   // uCl: unused, base, drift; uLay: top, steps
in vec2 vUV; out vec4 o;
float depth16(ivec2 p){ p &= 3; int m = ((p.x ^ p.y) & 1) << 3 | (p.y & 1) << 2 | ((p.x ^ p.y) & 2) | (p.y & 2) >> 1; return (float(m) + 0.5) / 16.0; }
float dens(vec3 p, float fine){
  float h = (p.z - uCl.y) / (uLay.x - uCl.y); if (h <= 0.0 || h >= 1.0) return 0.0;
  float c = smoothstep(0.50, 0.86, textureLod(uCov, (p.xy + uCl.zw) / 61440.0, 0.0).r); if (c <= 0.0) return 0.0;
  float top = 0.22 + 0.78 * c, pr = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(top * 0.45, top, h));
  vec3 u = vec3(p.xy + uCl.zw * 1.15, p.z * 1.25);
  float n = textureLod(uN3, u / 4100.0, 0.0).r, m = textureLod(uN3, u / 1130.0, 0.0).r;
  return clamp((c * pr * 1.55 - (1.0 - n) * 0.62 - (1.0 - m) * 0.30 * fine) * 2.6, 0.0, 1.0);
}
void main(){
  vec3 rd = normalize(uF + uR * vUV.x * uTan.x + uU * vUV.y * uTan.y), d = normalize(vec3(rd.xy, rd.z / uZS)), e = vec3(uEye.xy, uEye.z / uZS);
  o = vec4(0.0);
  float a = (uCl.y - e.z) / d.z, b = (uLay.x - e.z) / d.z, t0 = min(a, b), t1 = max(a, b); if (abs(d.z) < 1e-4) { t0 = 0.0; t1 = e.z > uCl.y && e.z < uLay.x ? 6e4 : -1.0; }
  t0 = max(t0, 0.0); if (t1 <= t0 || t0 > 1.0e5) return;
  t1 = min(t1, t0 + 5.5e4);
  float n = uLay.y, len = t1 - t0, J = depth16(ivec2(gl_FragCoord.xy)), pw = mix(1.0, 1.75, smoothstep(5e3, 3e4, len)), A = 0.0, D = 0.0; vec3 S = vec3(0.0);   // long slanting looks take short steps first
  float cs = dot(d, uSunD), ph = 0.55 + 3.4 * hg(cs, 0.62) + 1.2 * hg(cs, -0.22);
  for (float i = 0.0; i < n && A < 0.985; i += 1.0) {
    float s0 = pow(i / n, pw), s1 = pow((i + 1.0) / n, pw), dt = len * (s1 - s0), t = t0 + len * mix(s0, s1, J); vec3 p = e + d * t; float s = dens(p, 1.0); if (s < 0.01) continue;
    float tau = (dens(p + uSunD * 170.0, 1.0) * 240.0 + dens(p + uSunD * 520.0, 0.6) * 480.0 + dens(p + uSunD * 1250.0, 0.3) * 900.0) * 0.0075;
    float h = (p.z - uCl.y) / (uLay.x - uCl.y), lit = 0.72 * exp(-tau) + 0.28 * exp(-0.22 * tau);
    vec3 L = uSunE * 0.235 * ph * lit * (1.0 - 0.45 * exp(-s * 7.0)) + uAmbU * mix(0.13, 0.27, h) + uAmbD * mix(0.17, 0.04, h);
    float k = (1.0 - exp(-s * dt * 0.0075)) * (1.0 - A); S += L * k; D += t * k; A += k;
  }
  if (A < 0.004) return;
  D /= A; S /= A; vec3 T = airT(e.z, e.z + d.z * D, D);
  S = S * T + skyRad(normalize(vec3(d.xy, 0.02)), 0.75) * (1.0 - T); A *= 1.0 - smoothstep(5.5e4, 1.0e5, D);
  o = vec4(tone(S) * A, A);
}`;
  const COMP = `#version 300 es
precision highp float; uniform sampler2D uT; uniform vec2 uPx; in vec2 vUV; out vec4 o;
// average exactly four by four coarse pixels: the march starts at one of 16 depths in a repeating 4 x 4 pattern, so this cancels the pattern completely
void main(){
  vec2 b = vUV / uPx - 2.0, i = floor(b), f = b - i, wa = 2.0 - f, pa = i + 1.0 / wa; vec2 P[3], W[3]; P[0] = pa; W[0] = wa; P[1] = i + 2.5; W[1] = vec2(2.0); P[2] = i + 4.0; W[2] = f; o = vec4(0.0);
  for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) o += texture(uT, (vec2(P[x].x, P[y].y) + 0.5) * uPx) * W[x].x * W[y].y; o /= 16.0;
}`;

  /* Cover map (r) plus two channels of ripples for water and high cloud. */
  function buildCover() {
    const N = 256, gl = SIM.gl.gl, big = SIM.noise.fbm(N, 5, 4, 0.5, 101, 0), cel = SIM.noise.cells(N, 11, 7), cel2 = SIM.noise.cells(N, 24, 9), g = SIM.noise.fbm(N, 16, 4, 0.55, 33, 0), b = SIM.noise.fbm(N, 16, 4, 0.55, 57, 0), px = new Uint8Array(N * N * 4);
    const v = new Float32Array(N * N); for (let i = 0; i < v.length; i++) v[i] = big[i] * 0.62 + cel[i] * 0.30 + cel2[i] * 0.14;
    const s = Float32Array.from(v).sort(), share = [0, 0.13, 0.32][C.amount], thr = s[Math.min(s.length - 1, Math.floor(s.length * (1 - share)))], span = Math.max(1e-3, s[s.length - 1] - s[Math.floor(s.length * 0.4)]);
    for (let i = 0; i < v.length; i++) { px[i * 4] = share ? clamp((0.5 + (v[i] - thr) / span * 1.15) * 255, 0, 255) : 0; px[i * 4 + 1] = g[i] * 255; px[i * 4 + 2] = b[i] * 255; px[i * 4 + 3] = 255; }
    if (cov) gl.deleteTexture(cov); cov = SIM.gl.byteTex(px, N, N, 4, gl.REPEAT); built = C.amount;
  }
  C.cover = () => { if (built !== C.amount) buildCover(); return cov; };
  C.base = () => SIM.here.look.clouds[0] * FT;
  C.shade = () => (C.amount ? 0.62 : 0);
  C.active = (S) => C.amount > 0 && S.look === 'photo' && !S.far;

  C.init = () => {
    C.tops = SIM.here.look.clouds[1] * FT;
    C.tops = SIM.here.look.clouds[1] * FT;
    const gl = SIM.gl.gl, N = 48, a = SIM.noise.cells3(N, 4, 3), b = SIM.noise.cells3(N, 9, 5), px = new Uint8Array(N * N * N);
    for (let i = 0; i < px.length; i++) px[i] = clamp((a[i] * 0.68 + b[i] * 0.42 - 0.18) * 1.32 * 255, 0, 255);
    n3 = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, n3); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, N, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, px);
    SIM.gl.texParams(gl.TEXTURE_3D, gl.LINEAR, gl.LINEAR, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT);
    prog = SIM.gl.program(SIM.gl.QUAD_VS.replace('vUV = aP * 0.5 + 0.5', 'vUV = aP'), FS, 'clouds'); comp = SIM.gl.program(SIM.gl.QUAD_VS, COMP, 'cloud composite');
  };
  /* Render the layer off screen. */
  C.pass = (S) => {
    if (!C.active(S)) return;
    const gl = SIM.gl.gl, u = prog.u, w = Math.max(64, Math.round(S.viewport[0] / S.q.cloudDiv)), h = Math.max(64, Math.round(S.viewport[1] / S.q.cloudDiv));
    if (!rt || rw !== w || rh !== h) { if (rt) gl.deleteTexture(rt); rt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, rt); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); SIM.gl.texParams(gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); rw = w; rh = h; }
    SIM.gl.target(rt, w, h, () => {
      gl.useProgram(prog.p); SIM.sky.uniforms(prog); SIM.gl.bind(3, C.cover(), u.uCov); SIM.gl.bind(4, n3, u.uN3, gl.TEXTURE_3D);
      gl.uniform3fv(u.uEye, S.eye32); gl.uniform3fv(u.uR, S.basis.r); gl.uniform3fv(u.uU, S.basis.u); gl.uniform3fv(u.uF, S.basis.f); gl.uniform2fv(u.uTan, S.tan); gl.uniform1f(u.uZS, S.zs);
      gl.uniform4f(u.uCl, 0, C.base(), C.drift[0], C.drift[1]); gl.uniform2f(u.uLay, C.tops, S.q.cloudSteps); SIM.gl.fullTri();
    });
  };
  C.compose = (S) => {
    if (!C.active(S) || !rt) return;
    const gl = SIM.gl.gl; gl.useProgram(comp.p); SIM.gl.bind(0, rt, comp.u.uT); gl.uniform2f(comp.u.uPx, 1 / rw, 1 / rh);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); SIM.gl.fullTri(); gl.disable(gl.BLEND);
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
    const u = starP.u, ll = SIM.proj.inv(S.eye[0], S.eye[1]), y = new Date().getFullYear(), jd = Date.UTC(y, 0, 0) / 864e5 + 2440587.5 + SIM.sky.doy + (SIM.sky.hour - SIM.utcOff(SIM.sky.doy)) / 24, lst = (280.46062 + 360.98564737 * (jd - 2451545) + ll[0]) % 360, cv = -SIM.proj.conv(S.eye[0], S.eye[1]) * D2R;
    gl.useProgram(starP.p); gl.uniform4f(u.uT, lst * D2R, Math.sin(ll[1] * D2R), Math.cos(ll[1] * D2R), SIM.sky.night); gl.uniform2f(u.uC, Math.cos(cv), -Math.sin(cv));
    gl.uniform3fv(u.uR, S.basis.r); gl.uniform3fv(u.uU, S.basis.u); gl.uniform3fv(u.uF, S.basis.f); gl.uniform2fv(u.uTan, S.tan); gl.uniform1f(u.uPx, S.dpr);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(starV); gl.drawArrays(gl.POINTS, 0, nStar); gl.bindVertexArray(null); gl.disable(gl.BLEND);
  };
  return C;
})();
