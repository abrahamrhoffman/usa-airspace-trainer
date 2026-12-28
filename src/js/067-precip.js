'use strict';
/* Rain and snow: short streaks in a box of air that moves with the eye. Each falls at its own speed in the wind, and the airplane's own
   motion does the rest, so rain comes at the windshield in flight and straight down when standing still. */
SIM.precip = (() => {
  const P = { rain: 0, snow: 0 }, N = 2400, TAU = [1 / 42, 1 / 70]; let pr = null, vao, last = null, off = [0, 0, 0];
  function build() {
    const gl = SIM.gl.gl, r = SIM.noise.rng ? SIM.noise.rng(7) : (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), v = new Float32Array(N * 4); for (let i = 0; i < v.length; i++) v[i] = r();
    pr = SIM.gl.program(`#version 300 es
precision highp float; layout(location=0) in vec2 aC; layout(location=1) in vec4 aS; uniform mat4 uVP; uniform vec3 uOff, uVel; uniform vec4 uK; uniform vec2 uPx; uniform float uNear; out vec2 vU; out float vA;   // uK: half box, streak time, how many, kind
void main(){
  vU = aC; vA = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (aS.w > uK.z) return;
  vec3 q = (fract(aS.xyz + uOff) - 0.5) * 2.0 * uK.x, s = uVel * uK.y; float d = length(q); if (uK.w > 0.5) s += normalize(vec3(aS.yz - 0.5, 0.3)) * 0.02;
  vec4 a = uVP * vec4(q - s * 0.5, 1.0), b = uVP * vec4(q + s * 0.5, 1.0); if (a.w < 0.05 || b.w < 0.05) return;
  vec2 pa = a.xy / a.w / uPx, pb = b.xy / b.w / uPx, t = pb - pa; float l = max(length(t), 1e-3); t /= l; vec2 n = vec2(-t.y, t.x); vec4 c = mix(a, b, aC.x * 0.5 + 0.5); float w = uK.w > 0.5 ? clamp(26.0 / d, 0.8, 4.5) : clamp(8.0 / d, 0.62, 1.8);
  c.xy += (n * aC.y + t * aC.x * (uK.w > 0.5 ? 1.0 : 0.3)) * w * uPx * c.w; if (uNear > 1.0) c.z = 0.0; gl_Position = c;   // high up, the near limit of the view lies beyond the drops
  vA = smoothstep(1.7, 3.2, d) * (1.0 - smoothstep(uK.x * 0.62, uK.x * 0.98, d)) * (uK.w > 0.5 ? 0.85 : clamp(46.0 / l, 0.34, 1.0) * 0.62);
}`, `#version 300 es
precision highp float; in vec2 vU; in float vA; uniform vec3 uCol; out vec4 o; void main(){ float e = (1.0 - vU.y * vU.y) * (1.0 - pow(abs(vU.x), 6.0)); o = vec4(uCol, 1.0) * vA * e; }`, 'rain and snow');
    vao = gl.createVertexArray(); gl.bindVertexArray(vao); SIM.gl.buffer(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); SIM.gl.buffer(v); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1); gl.bindVertexArray(null);
  }
  P.draw = (S, dt) => {
    const w = SIM.wx.sky(), C = SIM.clouds.now, z = S.eye[2] / S.zs, k = 1 - Math.exp(-dt / 3), under = C ? 1 - sstep(C.base, C.top, z) : 1, eye = S.eye; P.rain += (w.rain * under - P.rain) * k; P.snow += (w.snow * under - P.snow) * k;
    const vel = last && dt > 0 && !S.far ? [0, 1, 2].map((i) => (eye[i] - last[i]) / dt) : [0, 0, 0]; last = eye.slice(); if (S.far || S.look !== 'photo' || (P.rain < 0.02 && P.snow < 0.02)) return; if (Math.hypot(...vel) > 260) vel.fill(0);
    if (!pr) build(); const gl = SIM.gl.gl, u = pr.u, K = SIM.sky, air = SIM.wx.at(z, Math.max(3, z - SIM.data.ground(eye[0], eye[1]))), sv = Math.max(Math.sin(K.litEl), 0);
    gl.useProgram(pr.p); gl.uniformMatrix4fv(u.uVP, false, S.vpRel32); gl.uniform2f(u.uPx, 2 * S.dpr / S.viewport[0], 2 * S.dpr / S.viewport[1]); gl.uniform1f(u.uNear, S.near); if (S.near > 1) gl.disable(gl.DEPTH_TEST); else gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(vao);
    for (const [much, fall, kind] of [[P.rain, 8.2, 0], [P.snow, 1.25, 1]]) {
      if (much < 0.02) continue; const R = kind ? 12 : 14, v = [air.e - vel[0], air.n - vel[1], -fall - vel[2]]; for (let i = 0; i < 3; i++) off[i] = (off[i] + v[i] * dt / (2 * R) % 1 + 1) % 1;
      const c = K.tone(K.ambU.map((q, i) => (q + K.E[i] * sv) / Math.PI)).map((q) => lerp(Math.max(q, 0.14), 1, lerp(0.55, 0.10, K.night)));   // a drop gathers light from the whole sky, so it is brighter than what is behind it
      gl.uniform3fv(u.uOff, off); gl.uniform3fv(u.uVel, v); gl.uniform4f(u.uK, R, TAU[kind], clamp(0.25 + much * 0.75, 0, 1), kind); gl.uniform3fv(u.uCol, c); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, N);
    }
    gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
  };
  return P;
})();
