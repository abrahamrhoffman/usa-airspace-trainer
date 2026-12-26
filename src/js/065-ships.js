'use strict';
/* Life on the water: lake freighters on the usual courses, the island ferries, motor boats and sails.
   Scenery, like the houses: it shows the kind of traffic these waters carry, not where any ship is today. */
SIM.ships = (() => {
  const F = {}, KIND = { laker: 0, old: 1, badger: 2, ferry: 3, boat: 4, sail: 5 };
  // length, beam (metres), how far it is drawn, wake length and strength
  const DIM = [[305, 32, 27e3, 1500, 0.55], [222, 23, 24e3, 1200, 0.5], [125, 18, 18e3, 1000, 0.6], [26, 8.5, 10e3, 620, 1.0], [8, 2.8, 6e3, 300, 0.95], [11, 3.4, 8e3, 60, 0.12]];
  let P, wP, meshes = [], wakeV, wakeN, lV, lB, lanes = [], sails = [], boats = [], lights = new Float32Array(8 * 260), nl = 0;

  const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aV; layout(location=1) in vec3 aN;        // metres from the middle of the waterline, paint; normal
layout(location=2) in vec4 aI; layout(location=3) in vec4 aJ;         // place, heading as sine and cosine; scale, colours, heel, smallest size on screen
uniform mat4 uVP; uniform vec2 uS; ${SIM.gl.COMMON}${SIM.gl.RTE}
out vec3 vWP, vN; out vec2 vK;
void main(){
  float d = distance(aI.xy, uEye.xy), k = aJ.x * clamp(d * uS.x * aJ.w, 1.0, 2.6), c = cos(aJ.z), s = sin(aJ.z); vec3 p = aV.xyz * k, n = aN; p = vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s); n = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s);
  vec2 f = aI.zw, r = vec2(f.y, -f.x); vWP = vec3(aI.xy + r * p.x + f * p.y, (terrainH(aI.xy) + p.z) * uZS); vN = vec3(r * n.x + f * n.y, n.z); vK = vec2(aV.w, aJ.y); gl_Position = aJ.x > 0.01 ? toClip(uVP, vWP) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
  const FS = `#version 300 es
precision highp float;
${SIM.gl.COMMON}${SIM.gl.AIR}${SIM.field.LIT}
uniform vec3 uEye; uniform vec2 uT; in vec3 vWP, vN; in vec2 vK; out vec4 o;
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vWP); if (dot(n, v) < 0.0 && vK.x > 6.5) n = -n; float k = vK.x, h = vK.y, glow = 0.0; vec3 c;
  if (k < 0.5) c = h < 0.42 ? vec3(0.125, 0.042, 0.032) : h < 0.64 ? vec3(0.030, 0.032, 0.036) : h < 0.80 ? vec3(0.13, 0.15, 0.17) : h < 0.92 ? vec3(0.035, 0.065, 0.13) : vec3(0.70);   // hull: oxide red, black, grey, blue, white
  else if (k < 1.5) c = h < 0.5 ? vec3(0.19, 0.075, 0.055) : vec3(0.21, 0.20, 0.19);                                                       // deck
  else if (k < 2.5) c = vec3(0.70, 0.69, 0.65);                                                                                            // deckhouse
  else if (k < 3.5) { c = vec3(0.03, 0.04, 0.05); glow = 1.0; }                                                                            // windows
  else if (k < 4.5) c = h < 0.3 ? vec3(0.32, 0.05, 0.04) : h < 0.6 ? vec3(0.05, 0.05, 0.055) : vec3(0.42, 0.33, 0.12);                       // stack
  else if (k < 5.5) c = h < 0.6 ? vec3(0.36, 0.33, 0.29) : vec3(0.42, 0.18, 0.10);                                                          // hatches and the unloading boom
  else if (k < 6.5) c = vec3(0.22, 0.13, 0.07);                                                                                            // woodwork
  else c = h > 0.93 ? vec3(0.55, 0.10, 0.10) : h > 0.88 ? vec3(0.12, 0.25, 0.50) : vec3(0.80, 0.80, 0.78);                                  // sails
  float nl = max(dot(n, uSunD), 0.0); if (k > 6.5) nl = max(nl, 0.55 * max(dot(-n, uSunD), 0.0));                                             // sails let light through
  vec3 L = c * (uSunE * nl * sunAt(vWP.xy) + uAmbU * (0.5 + 0.5 * n.z) + uAmbD * (0.5 - 0.5 * n.z)) / PI; L += (vec3(1.0, 0.80, 0.52) * glow * 0.6 + c * vec3(1.0, 0.75, 0.45) * step(0.5, k) * 0.05) * uT.x / uAirM.w;
  o = vec4(finish(aerial(L, vWP, uEye, uZS)), 1.0);
}`;
  /* The wake: a broken white track behind the screw and two feathered arms that open at the angle every wake has. */
  const WVS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aV; layout(location=2) in vec4 aI; layout(location=3) in vec4 aJ;   // across -1..1, along 0..1; place and heading; length of hull, beam, length of wake, strength
uniform mat4 uVP; ${SIM.gl.COMMON}${SIM.gl.RTE}
out vec2 vU; out vec3 vWP; flat out vec4 vJ;
void main(){ float s = aV.y * (aJ.x + aJ.z), w = aJ.y * 1.2 + s * 0.40; vec2 f = aI.zw, r = vec2(f.y, -f.x), p = aI.xy + f * (aJ.x * 0.5 - s) + r * aV.x * w; vU = vec2(aV.x * w, s); vJ = aJ; vWP = vec3(p, terrainH(aI.xy) * uZS + 0.12); gl_Position = aJ.w > 0.01 ? toClip(uVP, vWP) : vec4(2.0, 2.0, 2.0, 1.0); nudge(gl_Position, 0.0028); }`;
  const WFS = `#version 300 es
precision highp float;
${SIM.gl.COMMON}${SIM.gl.AIR}${SIM.field.LIT}
uniform vec3 uEye; uniform sampler2D uCov; in vec2 vU; in vec3 vWP; flat in vec4 vJ; out vec4 o;
void main(){
  float x = abs(vU.x), s = vU.y, b = s - vJ.x, L = vJ.z, fw = fwidth(vU.x) * 0.7, n1 = textureLod(uCov, vWP.xy / (vJ.y * 5.0 + 9.0), 0.0).b, n2 = textureLod(uCov, vWP.xy / (vJ.y * 1.4 + 4.0) + 0.37, 0.0).g;
  float w0 = vJ.y * 0.42 + max(b, 0.0) * 0.022, core = exp(-x * x / (w0 * w0 + fw * fw)) * w0 / (w0 + fw) * smoothstep(-vJ.y * 0.4, vJ.y * 0.3, b) * exp(-max(b, 0.0) / (L * 0.36)) * (0.45 + 0.9 * n1 * n2 * 2.0);
  float at = vJ.y * 0.42 + s * 0.30, w1 = vJ.y * 0.10 + 0.4 + s * 0.022, a1 = exp(-(x - at) * (x - at) / (w1 * w1 + fw * fw)) * w1 / (w1 + fw) * exp(-s / (L * 0.16 + vJ.x * 0.25)) * (0.5 + 0.5 * sin(s * 6.28 / (vJ.y * 1.5 + 3.0)) * sin(s * 6.28 / (vJ.y * 1.5 + 3.0))) * smoothstep(0.0, vJ.y * 0.8, s);
  float a = clamp((core * 0.95 + a1 * 0.5) * vJ.w, 0.0, 0.92) * smoothstep(1.0, 0.7, s / (vJ.x + L)); if (a < 0.004) discard;
  vec3 E = uSunE * max(uSunD.z, 0.0) * sunAt(vWP.xy) + uAmbU; o = vec4(finish(aerial(vec3(0.62, 0.66, 0.67) * E / PI, vWP, uEye, uZS)), a);
}`;

  /* ---------------- shapes ---------------- */
  const shape = () => { const v = []; const g = { v,
    quad(P, n, k) { for (const i of [0, 1, 2, 0, 2, 3]) v.push(...P[i], k, ...n); },
    tri(P, n, k) { for (const p of P) v.push(...p, k, ...n); },
    box(x0, x1, y0, y1, z0, z1, k, top) { g.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], k); g.quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], k); g.quad([[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], [0, 1, 0], k); g.quad([[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], [-1, 0, 0], k); g.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], top === undefined ? k : top); },
    house(x, y0, y1, z0, z1, floors) { g.box(-x, x, y0, y1, z0, z1, 2); const h = (z1 - z0) / floors; for (let i = 0; i < floors; i++) g.box(-x - 0.12, x + 0.12, y0 - 0.12, y1 + 0.12, z0 + h * (i + 0.42), z0 + h * (i + 0.74), 3); },
    // plan: half widths from stern to bow; sides flare a little toward the bow
    hull(plan, deck, sheer, k, dk) { for (let i = 0; i < plan.length - 1; i++) { const [a, ya] = plan[i], [b, yb] = plan[i + 1], za = deck + sheer(ya), zb = deck + sheer(yb), l = Math.hypot(b - a, yb - ya) || 1; for (const s of [1, -1]) { const q = [[s * a * 0.97, ya, -1], [s * b * 0.97, yb, -1], [s * b, yb, zb], [s * a, ya, za]]; g.quad(s > 0 ? q : q.reverse(), [s * (yb - ya) / l, -(b - a) / l, 0], k); } g.quad([[-a, ya, za - 1], [a, ya, za - 1], [b, yb, zb - 1], [-b, yb, zb - 1]], [0, 0, 1], dk); }
      const [a, y] = plan[0], z = deck + sheer(y); g.quad([[-a, y, -1], [a, y, -1], [a, y, z], [-a, y, z]], [0, -1, 0], k); } }; return g; };
  const plan = (L, B, bow, st) => { const o = []; for (let i = 0; i <= 5; i++) { const t = i / 5; o.push([B / 2 * (0.80 + 0.20 * Math.sin(t * Math.PI / 2)), -L / 2 + st * t]); } for (let i = 0; i <= 8; i++) { const t = i / 8; o.push([B / 2 * Math.max(0.03, Math.pow(Math.cos(t * Math.PI / 2), 0.62)), L / 2 - bow * (1 - t)]); } return o; };
  const build = [
    () => { const g = shape(), L = 305, B = 32; g.hull(plan(L, B, 26, 20), 8.5, (y) => 2.6 * Math.pow(clamp((y - 90) / 62, 0, 1), 2), 0, 1); for (let i = 0; i < 27; i++) g.box(-10.5, 10.5, -104 + i * 8.4, -104 + i * 8.4 + 5.2, 7.5, 9.4, 5); g.box(-1.6, 1.6, -108, -28, 11.2, 13.4, 5); g.box(-3, 3, -112, -106, 7.5, 15, 5); g.house(14, -146, -122, 7.5, 24, 5); g.box(-16.5, 16.5, -131, -122.5, 24, 24.7, 2); g.house(9.5, -132, -122.6, 24.7, 28.6, 1); g.box(-10, -4, -145, -137, 24, 33, 4); g.box(4, 10, -145, -137, 24, 33, 4); g.box(-0.5, 0.5, 143, 144, 9, 25, 2); g.box(-0.5, 0.5, -128, -127, 28.6, 37, 2); return g; },
    () => { const g = shape(), L = 222, B = 23; g.hull(plan(L, B, 24, 18), 6.8, (y) => 3.2 * Math.pow(clamp((y - 50) / 61, 0, 1), 2) + 1.4 * Math.pow(clamp((-y - 70) / 41, 0, 1), 2), 0, 1); for (let i = 0; i < 18; i++) g.box(-7, 7, -66 + i * 8, -66 + i * 8 + 4.6, 5.8, 7.4, 5); g.box(-1.2, 1.2, -4, 70, 9.4, 11.2, 5); g.box(-2.2, 2.2, 68, 73, 5.8, 13.6, 5); g.house(9, 80, 94, 6.4, 13, 2); g.house(6.6, 83, 93, 13, 19, 2); g.box(-7.6, 7.6, 84, 93.6, 19, 19.5, 2); g.box(-0.35, 0.35, 85, 85.7, 19, 29, 2); g.house(9.6, -106, -80, 6.4, 13, 2); g.house(6, -100, -86, 13, 16, 1); g.box(-2.6, 2.6, -97, -90, 16, 25, 4); g.box(-0.35, 0.35, -86, -85.3, 16, 30, 2); return g; },
    () => { const g = shape(), L = 125, B = 18; g.hull(plan(L, B, 22, 14), 7, (y) => 2 * Math.pow(clamp((y - 20) / 42, 0, 1), 2), 0, 1); g.house(8.4, -56, 40, 6.2, 14.6, 3); g.house(7, -40, 34, 14.6, 17.4, 1); g.house(6.4, 26, 35, 17.4, 20.6, 1); g.box(-2.4, 2.4, -20, -13, 17.4, 26, 4); g.box(-2.4, 2.4, 2, 9, 17.4, 26, 4); g.box(-0.3, 0.3, 28, 28.6, 20.6, 31, 2); return g; },
    () => { const g = shape(), L = 26, B = 8.5; g.hull(plan(L, B, 8, 3), 2.4, (y) => 0.8 * clamp(y / 13, 0, 1), 2, 2); g.house(3.8, -11, 6, 2, 4.6, 1); g.box(-3.8, 3.8, -11, 4, 4.6, 4.8, 2); g.house(2, 0, 4.5, 4.8, 6.8, 1); return g; },
    () => { const g = shape(), L = 8, B = 2.8; g.hull(plan(L, B, 3.6, 0.8), 0.95, () => 0, 2, 6); g.box(-0.95, 0.95, 0.4, 1.0, 0.8, 1.7, 3); return g; },
    () => { const g = shape(), L = 11, B = 3.4; g.hull(plan(L, B, 5.5, 2), 1.0, () => 0, 2, 6); g.box(-0.9, 0.9, -1.4, 2.0, 0.9, 1.45, 2); g.box(-0.07, 0.07, 1.1, 1.24, 0.9, 15, 5); g.tri([[0.02, 1.0, 1.9], [1.0, -3.9, 2.0], [0.05, 1.0, 14.6]], [0.98, 0.2, 0], 7); g.tri([[0, 5.3, 1.2], [1.1, 0.9, 1.7], [0, 1.4, 12.8]], [0.97, 0.24, 0], 7); return g; },
  ];

  F.init = () => {
    const gl = SIM.gl.gl, W = SIM.data.world.ships, r = SIM.noise.rng(17); if (!W) return;
    P = SIM.gl.program(VS, FS, 'ships'); wP = SIM.gl.program(WVS, WFS, 'wakes');
    const inst = (v, loc, n) => { const b = SIM.gl.buffer(new Float32Array(8 * n), gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); for (const [l, o] of loc) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(l, 1); } return b; };
    meshes = build.map((f) => { const g = f(), v = gl.createVertexArray(); gl.bindVertexArray(v); SIM.gl.buffer(new Float32Array(g.v)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16); const b = inst(v, [[2, 0], [3, 16]], 128); gl.bindVertexArray(null); return { v, b, n: g.v.length / 7, d: new Float32Array(8 * 128), c: 0 }; });
    const q = []; for (let i = 0; i < 24; i++) { const a = i / 24, b = (i + 1) / 24, A = a * a, B = b * b; for (const [x0, x1] of [[-1, 0], [0, 1]]) q.push(x0, A, x1, A, x1, B, x0, A, x1, B, x0, B); }
    wakeV = gl.createVertexArray(); gl.bindVertexArray(wakeV); SIM.gl.buffer(new Float32Array(q)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); wakeN = { n: q.length / 2, b: inst(wakeV, [[2, 0], [3, 16]], 256), d: new Float32Array(8 * 256), c: 0 }; gl.bindVertexArray(null);
    lV = gl.createVertexArray(); gl.bindVertexArray(lV); lB = SIM.gl.buffer(lights, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16); gl.bindVertexArray(null);
    lanes = W.lanes.map(([name, kind, starts, v, p]) => { const s = [0]; for (let i = 2; i < p.length; i += 2) s.push(s[s.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); const L = s[s.length - 1]; return { p, s, L, v, side: kind === 'laker' ? 55 : 22, bb: [Math.min(...p.filter((_, i) => !(i & 1))), Math.min(...p.filter((_, i) => i & 1)), Math.max(...p.filter((_, i) => !(i & 1))), Math.max(...p.filter((_, i) => i & 1))],
      list: starts.map((at, i) => ({ k: kind === 'laker' ? (r() < 0.45 ? 0 : 1) : KIND[kind], dir: i & 1 ? -1 : 1, at, hue: kind === 'badger' ? 0.5 : r(), v: v * (0.9 + r() * 0.2), size: 0.94 + r() * 0.06 })) }; });
    for (let i = 0; i < W.sails.length; i += 2) sails.push({ x: W.sails[i], y: W.sails[i + 1], h: (r() < 0.5 ? 0.75 : 3.6) + (r() - 0.5) * 1.5, hue: r(), z: 0.75 + r() * 0.5, v: 1.6 + r() * 1.6 });
    for (let i = 0; i < W.boats.length; i += 4) boats.push({ x: W.boats[i], y: W.boats[i + 1], h: W.boats[i + 2] * D2R, half: W.boats[i + 3], v: 8 + r() * 6, ph: r(), hue: r(), z: 0.8 + r() * 0.7 });
  };

  const where = (L, s) => { s = clamp(s, 0, L.L); let a = 0, b = L.s.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (L.s[m] <= s) a = m; else b = m; } const t = (s - L.s[a]) / (L.s[b] - L.s[a] || 1); return [lerp(L.p[a * 2], L.p[b * 2], t), lerp(L.p[a * 2 + 1], L.p[b * 2 + 1], t)]; };
  const lamp = (x, y, z, p) => { if (nl >= 260) return; lights.set([x, y, z, 5, 2, 2, p, 0], nl * 8); nl++; };
  const put = (k, x, y, sn, cs, size, hue, heel, wake) => {
    const m = meshes[k], w = wakeN, D = DIM[k]; if (m.c < 128) { m.d.set([x, y, sn, cs, size, hue, heel, 1.6 / (k === 5 ? 14 : k > 2 ? D[0] * 0.5 : D[1] * 1.2)], m.c * 8); m.c++; } if (wake > 0.01 && w.c < 256) { w.d.set([x, y, sn, cs, D[0] * size, D[1] * size, D[3], D[4] * wake], w.c * 8); w.c++; }
    if (k < 4) { const a = (f, r, z, p) => lamp(x + sn * f + cs * r, y + cs * f - sn * r, z, p), l = D[0] * size; if (k < 3) { a(l * 0.46, 0, k ? 24 : 25, 0); a(-l * 0.42, 0, k ? 30 : 37, 0); a(-l * 0.45, 0, 11, 0.9); a(-l * 0.40, D[1] * 0.45, 14, 0.9); a(-l * 0.40, -D[1] * 0.45, 14, 0.9); a(k === 1 ? l * 0.40 : -l * 0.40, 0, 17, 0.6); } else { a(0, 0, 7.5, 0); a(-9, 0, 4, 0.8); } } else if (k === 4) lamp(x, y, 2, 0);
  };
  F.gather = (S, t) => {
    const ex = S.eye[0], ey = S.eye[1], up = S.eye[2] / S.zs; for (const m of meshes) m.c = 0; wakeN.c = 0; nl = 0;
    for (const L of lanes) {
      const reach = 29e3 + up; if (ex < L.bb[0] - reach || ex > L.bb[2] + reach || ey < L.bb[1] - reach || ey > L.bb[3] + reach) continue;
      for (const q of L.list) {
        let s = (q.at + q.dir * q.v * t) % L.L; if (s < 0) s += L.L; const p = where(L, s), R = DIM[q.k][2] + up; if (Math.hypot(p[0] - ex, p[1] - ey) > R) continue;
        const h = DIM[q.k][0] * 0.55, a = where(L, s - h), b = where(L, s + h); let sx = (b[0] - a[0]) * q.dir, sy = (b[1] - a[1]) * q.dir; const l = Math.hypot(sx, sy) || 1; sx /= l; sy /= l; const e = Math.min(s, L.L - s); put(q.k, (a[0] + b[0] + p[0]) / 3 + sy * L.side, (a[1] + b[1] + p[1]) / 3 - sx * L.side, sx, sy, q.size * sstep(0, 60, e), q.hue, 0, 1);
      }
    }
    const day = 1 - SIM.sky.night;
    for (const q of boats) { if (Math.abs(q.x - ex) > 9e3 + up || Math.abs(q.y - ey) > 9e3 + up) continue; const sn = Math.sin(q.h), cs = Math.cos(q.h), u = ((q.ph + q.v * t / (4 * q.half)) % 1) * 4, out = u < 2, a = (out ? u - 1 : 3 - u) * q.half, e = q.half - Math.abs(a), d = out ? 1 : -1; put(4, q.x + sn * a, q.y + cs * a, sn * d, cs * d, q.z * sstep(0, 90, e), 0.95, 0, sstep(20, 200, e)); }
    if (day > 0.25) for (const q of sails) { if (Math.abs(q.x - ex) > 9e3 + up || Math.abs(q.y - ey) > 9e3 + up) continue; const sn = Math.sin(q.h), cs = Math.cos(q.h), a = ((q.hue * 260 + q.v * t) % 260) - 130, lee = sn * Math.cos(4.2) - cs * Math.sin(4.2) > 0 ? 1 : -1; put(5, q.x + sn * a, q.y + cs * a, sn, cs, q.z * sstep(130, 118, Math.abs(a)), q.hue, lee * 0.16, 0.5); }
  };
  F.draw = (S) => {
    if (!P || S.look !== 'photo' || (S.far && S.zs > 2.1) || S.eye[2] / S.zs > 14e3) return;
    const gl = SIM.gl.gl, G = SIM.gl, I = S.inset.h, base = S.lay.base, white = SIM.terrain.white(), shades = (u) => { G.bind(3, base.shade || white, u.uSB); G.bind(4, I && I.shade ? I.shade : base.shade || white, u.uSI); }, t = SIM.sim ? SIM.sim.time : 0; F.gather(S, t);
    const send = (b, d, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 8); };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    if (wakeN.c) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); G.setCommon(wP, S); shades(wP.u); G.bind(6, SIM.clouds.cover(), wP.u.uCov); gl.bindVertexArray(wakeV); send(wakeN.b, wakeN.d, wakeN.c); gl.drawArraysInstanced(gl.TRIANGLES, 0, wakeN.n, wakeN.c); }
    gl.disable(gl.BLEND); gl.depthMask(true); G.setCommon(P, S); shades(P.u); gl.uniform2f(P.u.uS, 2 * S.tan[1] / S.viewport[1], 0); gl.uniform2f(P.u.uT, SIM.sky.night, 0);
    for (const m of meshes) if (m.c) { gl.bindVertexArray(m.v); send(m.b, m.d, m.c); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, m.c); }
    if (nl && SIM.sky.sunEl < 0.06) { send(lB, lights, nl); SIM.field.points(S, lV, nl); }
    gl.bindVertexArray(null);
  };
  F.list = () => lanes.flatMap((L) => L.list.map((q) => { let s = (q.at + q.dir * q.v * SIM.sim.time) % L.L; if (s < 0) s += L.L; const p = where(L, s), b = where(L, s + 80); return { k: q.k, x: p[0], y: p[1], h: Math.atan2(b[0] - p[0], b[1] - p[1]) + (q.dir < 0 ? Math.PI : 0), hue: q.hue }; }));
  F.count = () => ({ shown: meshes.map((m) => m.c), wakes: wakeN && wakeN.c, lights: nl });
  return F;
})();
