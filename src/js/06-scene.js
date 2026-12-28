'use strict';
/* Scene: shared view state, the camera, the sky, chart base lines, and the order things are drawn in. */
SIM.scene = (() => {
  const Sc = {};
  const S = Sc.S = {
    vp: null, vpRel32: new Float32Array(16), eye: [0, 0, 0], eye32: new Float32Array(3), focus: new Float32Array(4), bounds: new Float32Array(4),
    zs: 1, near: 1, fovY: 1, det: 16000, haze: new Float32Array([0.80, 0.86, 0.92]), vis: 170000, viewport: new Float32Array(2), dpr: 1,
    look: 'photo', far: false, opts: { contours: { photo: false, chart: true } }, q: { lod: 3, cloudDiv: 4, cloudSteps: 28, pattern: 1, town: 1500, woods: 1 }, survey: [0, 0], rot: [1, 0], basis: null, tan: [1, 1], inset: { h: null, hw: 0 }, hour: 9.5,
  };
  let skyProg, batches = {};
  Sc.show = { roads: true, water: true, borders: true };

  const SKY_FS = `#version 300 es
precision highp float;
${SIM.gl.AIR}
uniform vec3 uR, uU, uF, uHaze, uSunS; uniform vec2 uTan; uniform float uChart; uniform sampler2D uCov; uniform vec4 uCi, uMoon;   // uCi: high-cloud amount, drift x, y, night; uMoon: direction to the moon, brightness
uniform float uZS, uEyeZ; in vec2 vUV; out vec4 o;
void main(){
  vec3 d = normalize(uF + uR * vUV.x * uTan.x + uU * vUV.y * uTan.y);
  if (uChart > 0.5) { vec3 c = mix(uHaze, vec3(0.33, 0.54, 0.86), pow(clamp(d.z, 0.0, 1.0), 0.6)); if (d.z < 0.0) c = uHaze * mix(1.0, 0.94, clamp(-d.z * 5.0, 0.0, 1.0)); o = vec4(c, 1.0); return; }
  vec3 L = d.z > 0.0 ? skyRad(d, 1.0) : skyRad(normalize(vec3(d.xy, 0.003)), 0.75) * mix(1.0, 0.72, clamp(-d.z * 2.2, 0.0, 1.0));
  float c = dot(d, uSkyD);
  // the moon, half as large again as in life, lit by the sun from where the sun really is; its plains are a little darker
  float mc = dot(d, uMoon.xyz); if (uMoon.w > 0.0 && mc > 0.99990 && d.z > -0.004) {
    const float R = 0.0068; vec3 mx = normalize(cross(vec3(0.0, 0.0, 1.0), uMoon.xyz)), my = cross(uMoon.xyz, mx); vec2 p = vec2(dot(d, mx), dot(d, my)) / R; float r2 = dot(p, p), px = 2.0 * fwidth(p.x) + 0.02;
    vec3 n = normalize(mx * p.x + my * p.y - uMoon.xyz * sqrt(max(1.0 - r2, 0.0))); float mare = textureLod(uCov, p * 0.07 + 0.31, 0.0).g; L += vec3(1.0, 0.98, 0.93) * uMoon.w * (1.0 - smoothstep(1.0 - px, 1.0 + px, sqrt(r2))) * smoothstep(-0.04, 0.16, dot(n, uSkyD)) * (0.72 + 0.5 * smoothstep(0.35, 0.65, mare));
  }
  if (d.z > -0.004) L += uSunS * (smoothstep(0.9999633, 0.9999795, c) * 900.0 + exp((c - 1.0) * 5200.0) * 1.1);
  // thin high cloud, brighter toward the sun
  if (uCi.x > 0.0 && d.z > 0.015) {
    vec2 p = d.xy / (d.z + 0.06) * 0.42 + uCi.yz; mat2 m = mat2(0.94, 0.34, -0.34, 0.94); vec2 q = m * p;
    float a = textureLod(uCov, vec2(q.x * 0.55, q.y * 0.13), 0.0).g, b = textureLod(uCov, vec2(q.x * 1.9 + a * 0.35, q.y * 0.42), 0.0).b;
    float k = smoothstep(0.60, 1.02, a * 0.72 + b * 0.42) * uCi.x * smoothstep(0.02, 0.22, d.z) * 0.42;
    L = mix(L, uSunE * (0.17 + 0.55 * hg(dot(d, uSunD), 0.72)) + uAmbU * 0.17, k);
  }
  if (uFog.x > 0.0) { float el = max(d.z, 0.004), t = uFog.x * uFog.y * exp(-max(uEyeZ / uZS - uFog.z, -60.0) / uFog.y) / el; L = mix(skyRad(normalize(vec3(d.xy, 0.02)), 0.75), L, exp(-t)); }
  o = vec4(finish(L), 1.0);
}`;

  Sc.init = () => {
    const W = SIM.data.world;
    skyProg = SIM.gl.program(SIM.gl.QUAD_VS.replace('vUV = aP * 0.5 + 0.5', 'vUV = aP'), SKY_FS, 'sky');
    const drape = (flat, z) => { const p = []; for (let i = 0; i < flat.length; i += 2) p.push(flat[i], flat[i + 1], z, 1); return p; };
    const group = (items, pred) => { let start = -1, count = 0; for (const it of items) if (pred(it)) { const r = SIM.lines.add(drape(it.p, 8), false, 450); if (start < 0) start = r.start; count += r.count; } return { start: Math.max(start, 0), count }; };
    batches.roads0 = group(W.roads, (r) => r.c === 0); batches.roads1 = group(W.roads, (r) => r.c === 1); batches.rivers = group(W.rivers, () => true);
    batches.borders0 = group(W.borders, (b) => b.c === 0); batches.borders1 = group(W.borders, (b) => b.c === 1);
  };

  /* The close-up street pattern follows the real mile roads: each metro area's grid is known, or was measured from the satellite picture.
     The nearest one is used; the change happens far from any of them, where the pattern is too small to see. */
  Sc.grid = (x, y) => { let b = null; for (const g of Object.values(SIM.data.world.survey)) { const d = Math.hypot(g[0] - x, g[1] - y); if (!b || d < b.d) b = { d, g }; } S.survey = [b.g[0], b.g[1]]; S.rot = [Math.cos(b.g[2] * D2R), Math.sin(b.g[2] * D2R)]; };

  /* Build view-projection from an eye point (render space), forward vector and up hint. widen: extra field of view (radians). */
  Sc.setCamera = (eye, fwd, upHint, aspect, hfovMinDeg, widen) => {
    const f = V3.norm(fwd), r = V3.norm(V3.cross(f, upHint)), u = V3.cross(r, f);
    let fovY = 56 * D2R; const need = 2 * Math.atan(Math.tan((hfovMinDeg || 62) * D2R / 2) / aspect); if (need > fovY) fovY = Math.min(need, 100 * D2R); fovY = Math.min(fovY + (widen || 0), 120 * D2R);
    const g = SIM.data.ground(clamp(eye[0], S.bounds[0], S.bounds[2]), clamp(eye[1], S.bounds[1], S.bounds[3])) * S.zs, agl = Math.max(eye[2] - g, 1);
    S.near = S.close || clamp(agl * 0.16, 0.5, 220); S.focus[0] = eye[0]; S.focus[1] = eye[1]; S.focus[2] = agl; S.focus[3] = 32 * S.q.lod;
    const Pm = M4.perspective(fovY, aspect, S.near, 1.6e6);
    S.vp = M4.mul(Pm, M4.view(eye, r, u, f)); S.eye = eye.slice(); S.eye32.set(eye);
    // the shaders subtract the 32-bit eye position, so the matrix only carries what that rounding left over
    S.vpRel32.set(M4.mul(Pm, M4.view([eye[0] - S.eye32[0], eye[1] - S.eye32[1], eye[2] - S.eye32[2]], r, u, f)));
    S.basis = { r, u, f }; S.fovY = fovY; S.tan = [Math.tan(fovY / 2) * aspect, Math.tan(fovY / 2)];
  };

  /* World point (metres, true altitude) -> CSS pixel position, or null if behind the eye. */
  Sc.project = (x, y, z, w, h) => {
    const m = S.vp, zz = z * S.zs, cw = m[3] * x + m[7] * y + m[11] * zz + m[15]; if (cw < 1) return null;
    return [((m[0] * x + m[4] * y + m[8] * zz + m[12]) / cw * 0.5 + 0.5) * w, (0.5 - (m[1] * x + m[5] * y + m[9] * zz + m[13]) / cw * 0.5) * h, cw];
  };

  /* The eye opens up over dark woods and water and stops down over pale farmland and desert: exposure from the ground's own brightness ahead. */
  Sc.adaptTo = () => {
    let t = 0; const D = SIM.data, f = S.basis.f, n = Math.hypot(f[0], f[1]) || 1, o = S.far ? S.target : S.eye, R = S.far ? [-2e4, -7e3, 0, 7e3, 2e4] : [0, 2e3, 5e3, 9e3, 15e3]; for (const r of R) t += D.brightAt(o[0] + f[0] / n * r, o[1] + f[1] / n * r) / 5;
    t = lerp(t, 0.85, SIM.sky.snow * 0.75); return lerp(clamp(Math.pow(SIM.here.look.eye[0] / Math.max(t, 0.05), SIM.here.look.eye[1]), 1.0, 1.75), 1, SIM.sky.night);
  };

  Sc.draw = (ac, mode, dt) => {
    const gl = SIM.gl.gl, photo = S.look === 'photo', C = SIM.clouds;
    SIM.sky.adapt += (Sc.adaptTo() - SIM.sky.adapt) * (1 - Math.exp(-(dt || 0.016) * 0.9));
    { const d = C.dim(S.eye[2] / S.zs), K = SIM.sky; K.over = photo && !S.far ? d.over : 0; K.thru = photo && !S.far ? d.thru : 1; } SIM.sky.clear = S.clear || 1; SIM.sky.hour = photo ? S.hour : 10; SIM.sky.update(S.eye[0], S.eye[1], clamp(S.eye[2] / S.zs, 0, 9000)); if (photo) S.haze.set(SIM.sky.hzn); else S.haze.set([0.80, 0.86, 0.92]);
    if (!S.far) Sc.grid(S.eye[0], S.eye[1]); else Sc.grid(S.target[0], S.target[1]);
    SIM.terrain.choose(S, S.far ? S.target[0] : S.eye[0], S.far ? S.target[1] : S.eye[1], dt || 0.016); SIM.terrain.shade(S); C.pass(S);
    gl.viewport(0, 0, S.viewport[0], S.viewport[1]); gl.clearDepth(1); gl.clearStencil(0); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    const u = skyProg.u; gl.useProgram(skyProg.p); SIM.sky.uniforms(skyProg); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND);
    gl.uniform3fv(u.uR, S.basis.r); gl.uniform3fv(u.uU, S.basis.u); gl.uniform3fv(u.uF, S.basis.f); gl.uniform2fv(u.uTan, S.tan); gl.uniform3fv(u.uHaze, S.haze); gl.uniform1f(u.uChart, photo ? 0 : 1);
    SIM.gl.bind(3, C.cover(), u.uCov); gl.uniform4f(u.uCi, S.far ? 0 : C.now.high, C.drift[0] / 9e5, C.drift[1] / 9e5, SIM.sky.night); gl.uniform1f(u.uZS, S.zs); gl.uniform1f(u.uEyeZ, S.eye[2]);
    { const K = SIM.sky, m = K.moon, v = Math.max(0, 1 - K.over * 1.1); gl.uniform4f(u.uMoon, m.dir[0], m.dir[1], m.dir[2], photo && m.el > -0.01 ? lerp(0.030, 0.0042, K.night) * v : 0); gl.uniform3fv(u.uSunS, K.sunEl > -0.02 ? K.E0.map((q) => q * (K.sunEl > -0.105 ? K.thru : 0)) : [0, 0, 0]); } SIM.gl.fullTri();
    C.stars(S);
    SIM.terrain.draw(S); SIM.ships.draw(S); SIM.town.draw(S); SIM.homes.draw(S); SIM.groves.draw(S); SIM.streets.draw(S); SIM.field.draw(S); SIM.ramps.draw(S); if (mode !== 'overview') SIM.airplane.groundShadow(S, ac);
    C.compose(S); if (mode === 'cockpit') SIM.precip.draw(S, dt || 0.016);
    // base-map lines: all of them on the chart, only state borders over the imagery
    if (mode !== 'walk' && !SIM.finder.near) { SIM.lines.begin(S);
    if (!photo) {
      if (Sc.show.water) SIM.lines.draw(batches.rivers, { col: [0.22, 0.50, 0.82], a: 0.85, w: 1.5, bias: 0.004, far: 260000 });
      if (Sc.show.roads) { SIM.lines.draw(batches.roads1, { col: [0.42, 0.36, 0.36], a: 0.55, w: 1.0, bias: 0.004, far: 110000 }); SIM.lines.draw(batches.roads0, { col: [0.36, 0.28, 0.30], a: 0.9, w: 1.8, bias: 0.004, far: 320000 }); }
      if (Sc.show.borders) { SIM.lines.draw(batches.borders1, { col: [0.30, 0.32, 0.38], a: 0.7, w: 1.3, dash: [9000, 0.72], bias: 0.004 }); SIM.lines.draw(batches.borders0, { col: [0.22, 0.24, 0.30], a: 0.85, w: 1.8, dash: [9000, 0.85], bias: 0.004 }); }
    } else if (Sc.show.borders && S.far) SIM.lines.draw(batches.borders1, { col: [1, 1, 1], a: 0.55, w: 1.2, dash: [9000, 0.72], bias: 0.004 }), SIM.lines.draw(batches.borders0, { col: [1, 1, 1], a: 0.7, w: 1.6, dash: [9000, 0.85], bias: 0.004 });
    SIM.lines.end();
    SIM.airspace.draw(S); }                 // on foot, and close to a house, the sky is left clear
    if (ac) SIM.airplane.draw(S, ac, mode, dt || 0.016);
    if (mode !== 'cockpit') SIM.precip.draw(S, dt || 0.016);
    gl.bindVertexArray(null);
  };

  /* Aircraft body axes in the world frame from heading, pitch and bank. */
  Sc.axes = (ac) => {
    const sp = Math.sin(ac.psi), cp = Math.cos(ac.psi), th = ac.theta, st = Math.sin(th), ct = Math.cos(th);
    const f = [sp * ct, cp * ct, st], r0 = [cp, -sp, 0], u0 = V3.cross(r0, f), cr = Math.cos(ac.phi), sr = Math.sin(ac.phi);
    return { f, r: V3.sub(V3.scale(r0, cr), V3.scale(u0, sr)), u: V3.add(V3.scale(u0, cr), V3.scale(r0, sr)) };
  };
  /* Height at which the aircraft is drawn. Heights are multiplied by the vertical scale, except that the last
     metre between wheels and runway stays a metre, so the airplane sits on the ground at any scale. */
  Sc.acZ = (ac, scale) => {
    const zs = scale || S.zs; if (zs === 1) return ac.z;
    const agl = ac.z - SIM.data.ground(ac.x, ac.y); return ac.z * zs - (zs - 1) * Math.min(agl, 1.2) * clamp(1 - (agl - 1.2) / 40, 0, 1);
  };
  Sc.modelMatrix = (ac) => {
    const { f, r, u } = Sc.axes(ac), k = ac.drawScale || 1, M = new Float64Array(16);
    M[0] = r[0] * k; M[1] = r[1] * k; M[2] = r[2] * k; M[4] = f[0] * k; M[5] = f[1] * k; M[6] = f[2] * k; M[8] = u[0] * k; M[9] = u[1] * k; M[10] = u[2] * k;
    M[12] = ac.x; M[13] = ac.y; M[14] = Sc.acZ(ac); M[15] = 1;
    return M;
  };
  return Sc;
})();
