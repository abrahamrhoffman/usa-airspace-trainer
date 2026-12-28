'use strict';
/* Things that stand on the ground: runways with FAA markings, airfield lights (the PAPIs and VASIs stand where the FAA lists
   them and work), and the buildings, stacks, water towers, masts and wind turbines of the FAA obstacle file at their surveyed
   positions and heights. Everything is kept in 24 km squares, and only squares near the eye are drawn. */
SIM.field = (() => {
  const F = {};
  let rwP, rwV, rwR, glyph, liP, liV, liR, bdP, bdV, bdR, shP, inP, inst = [];
  const CELL = 24e3;

  const LIT = `
uniform sampler2D uSB, uSI;
float sunAt(vec2 q){ return mix(texture(uSB, (q - uGB.xy) * uGB.zw).r, texture(uSI, (q - uGI.xy) * uGI.zw).r, insetW(q)); }`;

  F.LIT = LIT;

  /* ---------------- runways ---------------- */
  const RVS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aP;     // x, y, metres across from the centreline, metres along from the low-numbered end
layout(location=1) in vec4 aD;     // length, width, designator codes for each end
uniform mat4 uVP; ${SIM.gl.COMMON}${SIM.gl.RTE}
out vec2 vU; flat out vec4 vD; out vec3 vWP;
void main(){ vU = aP.zw; vD = aD; vWP = vec3(aP.xy, terrainH(aP.xy) * uZS + 0.12); gl_Position = toClip(uVP, vWP); nudge(gl_Position, 0.0035); }`;
  const RFS = (K) => `#version 300 es
precision highp float;
${SIM.gl.COMMON}${SIM.gl.AIR}${LIT}
${SIM.gl.SEASON}
uniform vec3 uEye; uniform sampler2D uGly, uCov; uniform float uChart; uniform vec3 uHaze;
in vec2 vU; flat in vec4 vD; in vec3 vWP; out vec4 o;
float bx(float x, float a, float b, float w){ w = max(w, 1e-3); return clamp((x - a) / w + 0.5, 0.0, 1.0) * clamp((b - x) / w + 0.5, 0.0, 1.0); }
float gly(vec2 p, float id){ if (id < 0.0 || p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 0.0; return textureLod(uGly, vec2((id + 0.06 + p.x * 0.88) / 13.0, p.y), 0.0).r; }
void main(){
  if (vD.z < -0.5) { float gx = abs(vU.x) - vD.y * 0.5, in_ = 1.0 - smoothstep(-1.0, 1.5, max(gx, max(-vU.y, vU.y - vD.x))), s1 = textureLod(uCov, vWP.xy / 60.0, 0.0).g; if (uChart > 0.5) { o = vec4(mix(vec3(0.55, 0.62, 0.50), uHaze, 1.0 - exp(-distance(vWP, uEye) / 1.6e5)), in_); return; } vec3 E = uSunE * max(uSunD.z, 0.0) * sunAt(vWP.xy) + uAmbU; o = vec4(finish(aerial(turf(vec3(${K.glsl.strip}) * (0.85 + 0.3 * s1)) * E / PI, vWP, uEye, uZS)), in_ * 0.85); return; }   // a strip of mown grass or graded dirt
  float len = vD.x, w = vD.y, hw = w * 0.5, a = vU.x, d = vU.y; vec2 fw = max(fwidth(vU), vec2(1e-3)); bool far = d > len * 0.5;
  float code = far ? vD.w : vD.z; if (far) { d = len - d; a = -a; } float dt = floor(code / 160.0 + 0.01) * 10.0; code -= floor(code / 160.0 + 0.01) * 160.0; float raw = d; d -= dt;   // a displaced threshold moves the markings in
  float edge = bx(vU.x, -hw, hw, fw.x) * bx(vU.y, 0.0, len, fw.y);
  float shoulder = (1.0 - smoothstep(0.0, 11.0, abs(vU.x) - hw)) * (1.0 - smoothstep(0.0, 30.0, max(-vU.y, vU.y - len)));
  float s = w / 45.7, m = 0.0, big = step(2430.0, len), mid = step(1200.0, len), n0 = w < 21.0 ? 4.0 : w < 27.0 ? 6.0 : w < 40.0 ? 8.0 : w < 52.0 ? 12.0 : 16.0;
  // threshold stripes: 150 ft long, as many as the runway width calls for
  float bw = 1.75, k = floor((abs(a) - 0.9) / (2.0 * bw)), t0 = 6.1, dg = 6.1;
  if (mid > 0.5) { if (k >= 0.0 && k < n0 * 0.5) m = max(m, bx(abs(a) - 0.9 - k * 2.0 * bw, 0.0, bw, fw.x) * bx(d, t0, t0 + 45.7, fw.y)); dg = 63.9; }
  // designator: 60 ft tall, letter nearest the threshold
  float num = floor(code / 4.0 + 0.01), sf = code - num * 4.0, h = 18.3, gw = 6.1; 
  if (sf > 0.5) { m = max(m, gly(vec2(a / gw + 0.5, (d - dg) / h), 9.0 + sf)); dg += h + 6.1; }
  float tens = floor(num / 10.0), ones = num - tens * 10.0;
  if (tens > 0.5) { m = max(m, gly(vec2((a + gw * 1.12) / gw, (d - dg) / h), tens)); m = max(m, gly(vec2((a - gw * 0.12) / gw, (d - dg) / h), ones)); } else m = max(m, gly(vec2(a / gw + 0.5, (d - dg) / h), ones));
  dg += h + 12.2;
  // centreline: 120 ft stripes, 80 ft gaps
  if (dt > 5.0) { m = max(m, bx(d, -3.05, 0.0, fw.y)); if (d < -6.0 && raw > 0.0) m = max(m, bx(a, -0.46, 0.46, fw.x) * bx(mod(-d, 60.0), 10.0, 46.0, fw.y)); }
  if (d > dg) m = max(m, bx(a, -0.46, 0.46, fw.x) * mix(bx(mod(d - dg, 61.0), 0.0, 36.6, fw.y), 0.6, clamp(fw.y / 60.0, 0.0, 1.0)));
  // aiming point about 1,000 ft in, touchdown zone bars on the long runways, side stripes
  if (mid > 0.5) m = max(m, bx(abs(a), 11.0 * s, (11.0 + 9.1) * s, fw.x) * bx(d, 311.0, 356.7, fw.y));
  if (big > 0.5) {
    float bar = 0.0; for (int i = 0; i < 5; i++) { float at = i == 0 ? 152.4 : 457.2 + float(i - 1) * 152.4, cnt = i == 0 ? 3.0 : i < 3 ? 2.0 : 1.0, q = floor((abs(a) - 11.0 * s) / (3.35 * s)); if (q >= 0.0 && q < cnt) bar = max(bar, bx(abs(a) - 11.0 * s - q * 3.35 * s, 0.0, 1.83 * s, fw.x) * bx(d, at, at + 22.9, fw.y)); }
    m = max(m, bar);
  }
  if (mid > 0.5) m = max(m, bx(abs(a), hw - 1.4, hw - 0.5, fw.x));
  if (uChart > 0.5) { vec3 c = mix(vec3(0.20, 0.21, 0.24), vec3(0.97), max(m, bx(abs(a), hw - 2.2, hw, fw.x))); float dd = distance(vWP, uEye); o = vec4(mix(c, uHaze, 1.0 - exp(-dd / 1.6e5)), edge); return; }
  float g1 = textureLod(uCov, vWP.xy / 130.0, 0.0).g, g2 = textureLod(uCov, vWP.xy / 17.0, 0.0).b;
  vec3 c = mix(vec3(0.150, 0.150, 0.152), vec3(0.235, 0.230, 0.220), g1) * (0.90 + 0.2 * g2);
  float rub = step(0.0, d) * exp(-pow((abs(a) - 2.6) / 1.9, 2.0)) * smoothstep(120.0, 330.0, d) * (1.0 - smoothstep(560.0, 1150.0, d)) * mid; c *= 1.0 - 0.55 * rub * (0.6 + 0.4 * g2);
  c = mix(c, vec3(0.80, 0.80, 0.77), m * (0.86 - 0.3 * rub) * (0.84 + 0.16 * g2));
  c = mix(turf(vec3(${K.glsl.verge}) * (0.8 + 0.4 * g1)), c, edge);
  vec3 E = uSunE * max(uSunD.z, 0.0) * sunAt(vWP.xy) + uAmbU;
  vec3 L = aerial(c * E / PI, vWP, uEye, uZS);
  o = vec4(finish(L), max(edge, shoulder * 0.72));
}`;

  /* ---------------- airfield and obstruction lights ---------------- */
  const LVS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aP;     // x, y, height above ground, kind
layout(location=1) in vec4 aD;     // facing direction x, y; parameter; phase
uniform mat4 uVP; uniform vec2 uT; uniform float uPx; ${SIM.gl.COMMON}${SIM.gl.RTE}   // uT: night, seconds
out vec4 vC;
void main(){
  vec3 wp = vec3(aP.xy, (terrainH(aP.xy) + aP.z) * uZS); vec3 v = uEye - wp; float d = length(v), k = aP.w; vec3 c = vec3(0.0); float I = 0.0, R = 0.0;
  float face = dot(normalize(v.xy + 1e-4), aD.xy);
  if (k < 0.5) { c = mix(vec3(1.0, 0.93, 0.80), vec3(1.0, 0.72, 0.25), aD.z * step(face, 0.0)); I = uT.x; R = 24000.0; }                          // runway edge, amber near the far end
  else if (k < 1.5) { c = face > 0.0 ? vec3(0.15, 1.0, 0.42) : vec3(1.0, 0.13, 0.10); I = uT.x; R = 24000.0; }                                     // threshold: green to land, red at the end
  else if (k < 2.5) { float el = degrees(atan(v.z / uZS, length(v.xy))); c = mix(vec3(1.0, 0.10, 0.08), vec3(1.0, 0.98, 0.94), smoothstep(aD.z - 0.025, aD.z + 0.025, el)); I = smoothstep(0.955, 0.985, face) * mix(0.85, 1.0, uT.x) * 1.4; R = mix(9000.0, 34000.0, uT.x); }   // PAPI
  else if (k < 3.5) { float p = fract(uT.y / (aD.z > 0.5 ? 6.0 : 5.0) + aD.w), a = aD.z > 0.5 ? max(1.0 - abs(p - 0.10) * 40.0, 1.0 - abs(p - 0.17) * 40.0) : 1.0 - abs(p - 0.12) * 34.0, b = 1.0 - abs(p - 0.62) * 34.0; c = a > b ? vec3(1.0, 1.0, 0.95) : vec3(0.15, 1.0, 0.45); I = max(max(a, b), 0.0) * uT.x * 2.2; R = 45000.0; }   // beacon: white and green; military two quick whites
  else if (k < 4.5) { float bl = aD.z > 1.5 ? step(fract(uT.y / 2.4), 0.45) : aD.z > 0.5 ? 0.25 + 0.75 * smoothstep(0.1, 0.35, abs(fract(uT.y / 2.2 + aD.w) - 0.5) * 2.0) : 1.0; c = vec3(1.0, 0.08, 0.05); I = uT.x * bl; R = 30000.0; }   // red obstruction lights; wind farms flash together
  else if (k < 5.5) { c = mix(vec3(1.0, 0.95, 0.86), vec3(1.0, 0.78, 0.45), aD.z); I = max(step(1.5, length(aD.xy)), smoothstep(-0.2, 0.3, face)) * uT.x * 1.15; R = 26000.0; }                                     // approach light bars, bridge lights
  else if (k < 6.5) { float ph = fract(uT.y * 2.0 - aD.z), fl = smoothstep(0.0, 0.01, ph) * (1.0 - smoothstep(0.03, 0.06, ph)); c = vec3(0.95, 0.97, 1.0); I = fl * smoothstep(0.0, 0.3, face) * uT.x * 2.6; R = 30000.0; }   // the running flashers that lead to the runway
  else if (k < 7.5) { float ph = fract(uT.y / 1.5 + aD.w), fl = 1.0 - smoothstep(0.03, 0.07, ph); c = vec3(1.0); I = fl * (1.0 - uT.x) * 0.85; R = 16000.0; }                                                    // white daytime strobe on tall masts
  else { float ph = abs(fract(uT.y / aD.z + aD.w) - 0.5) * 2.0; c = aD.x > 0.5 ? vec3(1.0, 0.2, 0.15) : vec3(1.0, 0.98, 0.9); I = (0.12 + 2.6 * smoothstep(0.90, 0.98, ph)) * uT.x; R = 42000.0; }                       // lighthouse
  I *= 1.0 - smoothstep(R * 0.6, R, d); float base = k > 1.5 && k < 2.5 ? 2600.0 : k > 2.5 && k < 3.5 ? 4200.0 : 900.0;
  gl_PointSize = uPx * clamp(1.5 + base / d * 1.8, 1.8, 13.0); vC = vec4(c, I); gl_Position = I > 0.01 ? toClip(uVP, wp) : vec4(2.0, 2.0, 2.0, 1.0); nudge(gl_Position, 0.004);
}`;
  const LFS = `#version 300 es
precision highp float; in vec4 vC; out vec4 o;
void main(){ float r = length(gl_PointCoord - 0.5) * 2.0, c = smoothstep(0.55, 0.15, r), g = exp(-r * r * 3.2) * 0.55; vec3 k = mix(vC.rgb, vec3(1.0), c * 0.55) * c + vC.rgb * g; float a = clamp(max(c, g) * vC.a, 0.0, 1.0); o = vec4(k * vC.a * smoothstep(1.0, 0.8, r), a * 0.6 * smoothstep(1.0, 0.8, r)); }`;

  /* ---------------- buildings and structures ---------------- */
  const BVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aU; layout(location=3) in vec2 aB;   // position (height above ground), normal + seed, wall coordinates + total height + material, base point
uniform mat4 uVP; uniform vec3 uReal; ${SIM.gl.COMMON}${SIM.gl.RTE}
out vec3 vWP, vN; out vec4 vU; flat out float vS;
void main(){ vWP = vec3(aP.xy, (terrainH(aB) + aP.z) * uZS); vN = aN.xyz; vS = aN.w; vU = aU; gl_Position = toClip(uVP, vWP); if (aU.w > 9.5) { vU.w -= 10.0; if (distance(aB, uReal.xy) < uReal.z) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); } }`;   // ordinary buildings (10 added to the material) make way for the real ones
  const BFS = `#version 300 es
precision highp float;
${SIM.gl.COMMON}${SIM.gl.AIR}${LIT}
uniform vec3 uEye; uniform vec2 uT; in vec3 vWP, vN; in vec4 vU; flat in float vS; out vec4 o;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vWP); float mat = vU.w, glow = 0.0, spec = 0.0; vec3 c = vec3(0.4);
  if (mat < 1.5) {
    vec2 g = vec2(vU.x / 3.4, vU.y / 3.9), f = fract(g), fw = fwidth(g); float vis = 1.0 - smoothstep(0.25, 0.8, max(fw.x, fw.y));
    vec3 wall = mat < 0.5 ? mix(vec3(0.10, 0.13, 0.15), vec3(0.20, 0.18, 0.15), step(0.5, fract(vS * 7.0))) : mix(vec3(0.46, 0.42, 0.36), vec3(0.58, 0.55, 0.50), fract(vS * 5.0));
    float win = smoothstep(0.0, 0.08, f.x - (mat < 0.5 ? 0.04 : 0.18)) * smoothstep(0.0, 0.08, 0.96 - f.x) * smoothstep(0.0, 0.08, f.y - (mat < 0.5 ? 0.10 : 0.34)) * smoothstep(0.0, 0.08, 0.96 - f.y); win = mix(mat < 0.5 ? 0.78 : 0.45, win, vis) * step(abs(n.z), 0.5);
    c = mix(wall, vec3(0.035, 0.045, 0.055), win * 0.85); spec = win; float r = h21(floor(g) + vS * 91.0); glow = win * mix(0.16, step(0.80, r) * (0.5 + r), vis);
  } else if (mat < 2.5) c = vec3(0.42, 0.40, 0.37) * (0.85 + 0.3 * h21(floor(vWP.xy / 6.0)));
  else if (mat < 3.5) c = mix(vec3(0.62, 0.60, 0.57), mod(floor((vU.z - vU.y) / max(vU.z / 7.0, 8.0)), 2.0) < 0.5 ? vec3(0.62, 0.10, 0.07) : vec3(0.75), step(0.5, fract(vS * 3.0)));
  else if (mat < 4.5) c = vec3(0.70, 0.71, 0.72);
  else if (mat < 5.5) c = vec3(0.86, 0.87, 0.88);
  else if (mat < 6.5) c = vS < 0.12 ? vec3(0.70, 0.70, 0.61) : vS < 0.25 ? vec3(0.10, 0.22, 0.17) : vS < 0.37 ? vec3(0.45, 0.46, 0.47) : vS < 0.5 ? vec3(0.16, 0.18, 0.20) : vS < 0.62 ? vec3(0.13, 0.13, 0.135) : vS < 0.75 ? vec3(0.62, 0.63, 0.63) : vS < 0.87 ? vec3(0.30, 0.44, 0.52) : vec3(0.42, 0.13, 0.08);   // bridge ivory, green, grey, dark steel, asphalt, concrete, pale blue, rust red
  else if (mat < 7.5) c = mix(vec3(0.60, 0.59, 0.56), vec3(0.50, 0.49, 0.47), smoothstep(0.3, 0.7, h21(floor(vec2(vU.x / 9.0, vU.y / 6.0)))));                                                                       // weathered concrete
  else if (mat < 8.5) c = fract(vU.y / max(vU.z * 0.4, 6.0) + 0.1) < 0.5 ? vec3(0.80) : vec3(0.05);                                                                                                                 // black and white lighthouse bands
  else c = vec3(0.62, 0.70, 0.76);
  float nl = max(dot(n, uSunD), 0.0) * sunAt(vWP.xy); float ao = mix(0.55, 1.0, smoothstep(0.0, 26.0, vU.y));
  vec3 L = c * (uSunE * nl + (uAmbU * (0.5 + 0.5 * n.z) + uAmbD * (0.5 - 0.5 * n.z)) * ao) / PI;
  if (spec > 0.0) { vec3 r = reflect(-v, n); float fr = 0.06 + 0.94 * pow(1.0 - max(dot(v, n), 0.0), 5.0); r.z = abs(r.z) * 0.8 + 0.02; L = mix(L, skyRad(normalize(r), 0.2) * 0.8 + uSunE * pow(max(dot(normalize(reflect(-v, n)), uSunD), 0.0), 900.0) * 14.0, spec * fr); }
  L += vec3(1.0, 0.80, 0.55) * glow * uT.x * 0.55 / uAirM.w;
  o = vec4(finish(aerial(L, vWP, uEye, uZS)), 1.0);
}`;
  /* Flat shadow: every vertex slides down the sun ray to the ground. Equal depths, so overlaps darken only once. */
  F.SHADOW_FS = `#version 300 es
precision highp float; uniform vec4 uDark; out vec4 o; void main(){ o = uDark; }`;
  const SVS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=2) in vec4 aU; layout(location=3) in vec2 aB; uniform mat4 uVP; uniform vec3 uSunD, uReal; ${SIM.gl.COMMON}${SIM.gl.RTE}
void main(){ float g = terrainH(aB); vec2 p = aP.xy - uSunD.xy / max(uSunD.z, 0.08) * aP.z; gl_Position = toClip(uVP, vec3(p, g * uZS + 0.4)); nudge(gl_Position, 0.0022); if (aU.w > 9.5 && distance(aB, uReal.xy) < uReal.z) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;

  /* Masts, pylons and turbines. Thin things are never drawn thinner than about a pixel, so they stay in sight as they are in the air. */
  const IVS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aV; layout(location=1) in vec3 aN; layout(location=2) in vec4 aI;   // shape and part (0 mast, 1 arm, 2 nacelle, 3 blade); normal; x, y, height, seed
uniform mat4 uVP; uniform vec4 uW; ${SIM.gl.COMMON}${SIM.gl.RTE}   // uW: kind (0 mast, 1 pylon, 2 turbine), seconds, metres per pixel at one metre, reach
out vec3 vWP, vN; out vec3 vK;
void main(){
  float h = aI.z, g = terrainH(aI.xy), d = distance(vec3(aI.xy, 0.0), vec3(uEye.xy, 0.0)), fade = 1.0 - smoothstep(uW.w * 0.72, uW.w, d), thin = d * uW.z * 0.62; vec3 p, n = aN; float kind = uW.x, hub = kind > 1.5 ? h * 0.62 : h;
  if (aV.w < 0.5) { float r = kind < 0.5 ? mix(1.15, 0.80, aV.z) : kind < 1.5 ? mix(3.6, 0.9, sqrt(aV.z)) : mix(2.4, 1.35, aV.z); p = vec3(aV.xy * max(r, thin) * fade, aV.z * hub); }
  else if (aV.w < 1.5) { float c = cos(aI.w * 6.283), s = sin(aI.w * 6.283); vec2 q = vec2(aV.x * 8.5, aV.y * 10.0 * max(1.0, thin)); p = vec3(vec2(q.x * c - q.y * s, q.x * s + q.y * c) * fade, aV.z * h); n.xy = vec2(n.x * c - n.y * s, n.x * s + n.y * c); }
  else {
    float yaw = 4.20 + (aI.w - 0.5) * 0.25; vec3 ax = vec3(sin(yaw), cos(yaw), 0.0), sd = vec3(ax.y, -ax.x, 0.0), up = vec3(0.0, 0.0, 1.0);          // all of them face the same light west-southwest wind
    if (aV.w < 2.5) { p = vec3(0.0, 0.0, hub) + (ax * aV.y * 5.2 + sd * aV.x * 1.9 + up * aV.z * 1.9) * fade; n = normalize(ax * aN.y + sd * aN.x + up * aN.z); }
    else { float a = 6.28318 * (uW.y * 0.19 + aI.w * 7.0 + aV.z / 3.0); vec3 e = sd * sin(a) + up * cos(a), t = sd * cos(a) - up * sin(a); float R = h - hub; p = vec3(0.0, 0.0, hub) + ax * 6.4 + (e * aV.y * R + t * aV.x * max(3.4, thin * 1.6)) * fade; n = ax * sign(dot(ax, uEye - vec3(aI.xy, 0.0)) + 1e-3); }
  }
  vWP = vec3(aI.xy + p.xy, (g + p.z) * uZS); vN = n; vK = vec3(kind, aV.w < 0.5 ? aV.z * hub : -1.0, h); gl_Position = fade > 0.0 ? toClip(uVP, vWP) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
  const IFS = `#version 300 es
precision highp float;
${SIM.gl.COMMON}${SIM.gl.AIR}${LIT}
uniform vec3 uEye; in vec3 vWP, vN; in vec3 vK; out vec4 o;
void main(){
  vec3 n = normalize(vN), c = vK.x > 1.5 ? vec3(0.80, 0.81, 0.82) : vK.x > 0.5 ? vec3(0.36, 0.37, 0.38) : mod(floor((vK.z - vK.y) / max(vK.z / 7.0, 12.0)), 2.0) < 0.5 ? vec3(0.60, 0.11, 0.07) : vec3(0.72); float nl = abs(dot(n, uSunD)) * 0.8 + 0.1; if (dot(n, uSunD) < 0.0) nl *= 0.35;
  vec3 L = c * (uSunE * nl * step(0.0, uSunD.z) * sunAt(vWP.xy) + uAmbU * (0.5 + 0.5 * n.z) + uAmbD * (0.5 - 0.5 * n.z)) / PI; o = vec4(finish(aerial(L, vWP, uEye, uZS)), 1.0);
}`;

  function box(V, cx, cy, hx, hy, z0, z1, mat, seed, bx, by, H) {
    const q = (a, b, c, d, n, w, m) => { const P = [a, b, c, d], U = [[0, a[2]], [w, b[2]], [w, c[2]], [0, d[2]]]; for (const i of [0, 1, 2, 0, 2, 3]) V.push(P[i][0], P[i][1], P[i][2], n[0], n[1], n[2], seed, U[i][0], U[i][1], H, m, bx, by); };
    const a = [cx - hx, cy - hy], b = [cx + hx, cy - hy], c = [cx + hx, cy + hy], d = [cx - hx, cy + hy], lo = (p) => [p[0], p[1], z0], hi = (p) => [p[0], p[1], z1];
    q(lo(a), lo(b), hi(b), hi(a), [0, -1, 0], 2 * hx, mat); q(lo(b), lo(c), hi(c), hi(b), [1, 0, 0], 2 * hy, mat); q(lo(c), lo(d), hi(d), hi(c), [0, 1, 0], 2 * hx, mat); q(lo(d), lo(a), hi(a), hi(d), [-1, 0, 0], 2 * hy, mat);
    q(hi(a), hi(b), hi(c), hi(d), [0, 0, 1], 2 * hx, mat < 1.5 ? 2 : mat === 10 || mat === 11 ? 12 : mat);
  }
  function drum(V, cx, cy, prof, mat, seed, H, sx, seg, bx, by) {   // prof: [radius, height] from the ground up
    const N = seg || 14; sx = sx || 1; if (bx === undefined) { bx = cx; by = cy; }
    for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < N; k++) {
      const [r0, z0] = prof[i], [r1, z1] = prof[i + 1], a0 = k / N * 6.28318, a1 = (k + 1) / N * 6.28318, s = Math.atan2(r0 - r1, z1 - z0), nz = Math.sin(s), nr = Math.cos(s);
      const p = (r, z, a) => [[cx + Math.cos(a) * r * sx, cy + Math.sin(a) * r, z], [Math.cos(a) * nr, Math.sin(a) * nr, nz]], Q = [p(r0, z0, a0), p(r0, z0, a1), p(r1, z1, a1), p(r1, z1, a0)];
      for (const j of [0, 1, 2, 0, 2, 3]) V.push(...Q[j][0], ...Q[j][1], seed, a0 * r0, Q[j][0][2], H, mat, bx, by);
    }
  }

  /* A plain building turned to the street grid. */
  function slab(V, x, y, hx, hy, h, c, s, mat, seed) {
    const P = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]), q = (a, b, za, zb, n, w, m) => { const A = [[...a, za], [...b, za], [...b, zb], [...a, zb]], U = [[0, za], [w, za], [w, zb], [0, zb]]; for (const i of [0, 1, 2, 0, 2, 3]) V.push(...A[i], ...n, seed, ...U[i], h, m, x, y); };
    q(P[0], P[1], 0, h, [s, -c, 0], 2 * hx, mat); q(P[1], P[2], 0, h, [c, s, 0], 2 * hy, mat); q(P[2], P[3], 0, h, [-s, c, 0], 2 * hx, mat); q(P[3], P[0], 0, h, [-c, -s, 0], 2 * hy, mat); for (const i of [0, 1, 2, 0, 2, 3]) V.push(...P[i], h, 0, 0, 1, seed, 0, h, h, 12, x, y);
  }
  /* A straight bar between two points, square in section. */
  function bar(V, a, b, wx, wz, seed, H, bx, by, mat) {
    const d = V3.sub(b, a), L = Math.hypot(...d) || 1, f = V3.scale(d, 1 / L), s = V3.norm(Math.abs(f[2]) > 0.95 ? [1, 0, 0] : V3.cross(f, [0, 0, 1])), u = V3.cross(s, f), c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => V3.add(V3.scale(s, i * wx / 2), V3.scale(u, j * wz / 2)));
    for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4], n = V3.norm(V3.add(p, q)), P = [V3.add(a, p), V3.add(b, p), V3.add(b, q), V3.add(a, q)]; for (const i of [0, 1, 2, 0, 2, 3]) V.push(...P[i], ...n, seed, 0, P[i][2], H, mat || 6, bx, by); }
  }
  const IVORY = 0.05, GREEN = 0.2, GREY = 0.3, STEEL = 0.45, ROAD = 0.55, CONC = 0.7, PALE = 0.8, RED = 0.95;
  /* The great bridges, from their towers' surveyed positions and heights. Heights are above the water under the span. */
  function bridge(V, light, B) {
    const p = B.p, D = SIM.data, mx = (B.t[0] + B.t[2]) / 2, my = (B.t[1] + B.t[3]) / 2, w0 = D.ground(mx, my), Z = (ft) => ft * FT - w0, pts = [0, 1, 2, 3].map((i) => [p[i * 2], p[i * 2 + 1]]), dz = B.deck.map(Z), top = Z(B.top), hw = B.w / 2, H = top;
    const len = [0, 1, 2].map((i) => Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])), S1 = len[0], S2 = len[0] + len[1], S3 = S2 + len[2];
    const at = (s) => { const i = s < S1 ? 0 : s < S2 ? 1 : 2, t = i === 0 ? s / S1 : i === 1 ? (s - S1) / len[1] : (s - S2) / len[2], a = pts[i], b = pts[i + 1], q = i === 0 ? lerp(dz[0], dz[1], sstep(0, 1, t) * 0.4 + t * 0.6) : i === 2 ? lerp(dz[3], dz[4], sstep(0, 1, t) * 0.4 + t * 0.6) : lerp(lerp(dz[1], dz[2], t < 0.5 ? t * 2 : 2 - t * 2), dz[2], 0.35 * Math.sin(Math.PI * t)), ux = (b[0] - a[0]) / len[i], uy = (b[1] - a[1]) / len[i]; return { x: lerp(a[0], b[0], t), y: lerp(a[1], b[1], t), z: q, nx: uy, ny: -ux }; };
    const sOf = (x, y) => { const a = pts[1], b = pts[2]; return S1 + ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / len[1]; }, s0 = sOf(B.t[0], B.t[1]), s1 = sOf(B.t[2], B.t[3]), side = (q, o, z) => [q.x + q.nx * o, q.y + q.ny * o, z === undefined ? q.z : z], put = (a, b, wx, wz, c) => bar(V, a, b, wx, wz, c, H, mx, my);
    const mac = B.n === 'Mackinac Bridge', truss = mac ? GREEN : B.k === 'cable' ? CONC : B.k === 'arch' ? PALE : STEEL, tower = mac ? IVORY : B.k === 'cable' ? CONC : B.k === 'arch' ? PALE : STEEL, deep = B.k === 'cable' ? 3 : mac ? 9 : 6;
    const n = Math.ceil(S3 / 55); for (let i = 0; i < n; i++) { const a = at(S3 * i / n), b = at(S3 * (i + 1) / n), low = (q) => side(q, 0, q.z - deep / 2 - 0.6); put(low(a), low(b), B.w * 0.92, deep, truss); put(side(a, 0), side(b, 0), B.w, 1.1, ROAD); for (const o of [-1, 1]) put(side(a, o * hw, a.z + 0.9), side(b, o * hw, b.z + 0.9), 0.5, 1.2, GREY); }
    for (let s = 45; s < S3; s += s < S1 - 60 || s > S2 + 40 ? (mac ? 92 : 58) : 60) { if (s > S1 + 40 && s < S2 - 30) continue; const q = at(s); if (q.z < 5) continue; for (const o of [-0.5, 0.5]) put(side(q, o * B.w * 0.7, -4), side(q, o * B.w * 0.7, q.z - deep), 4.2, 4.2, CONC); put(side(q, -B.w * 0.5, q.z - deep - 1.5), side(q, B.w * 0.5, q.z - deep - 1.5), 4.5, 3, CONC); }
    for (let s = 20; s < S3; s += 62) { const q = at(s); for (const o of [-1, 1]) light(...side(q, o * hw, q.z + 9), 5, 2, 2, 0.35, 0, w0); }
    const legs = (s, h) => { const q = at(s), o = B.k === 'cable' ? 1.05 : 0.56; for (const k of [-1, 1]) { if (B.k === 'cable') { put(side(q, k * hw * 0.9, -6), side(q, k * hw * o, q.z), 8, 8, tower); put(side(q, k * hw * o, q.z), side(q, 0, h * 0.62), 6.5, 6.5, tower); } else put(side(q, k * B.w * o, -6), side(q, k * B.w * (o - 0.05), h), mac ? 5.5 : 4.2, mac ? 7.5 : 5, tower); }
      if (B.k === 'cable') put(side(q, 0, h * 0.60), side(q, 0, h), 7, 7, tower); else for (const z of [q.z + (h - q.z) * 0.36, q.z + (h - q.z) * 0.70, h - 4, q.z - deep - 3]) put(side(q, -B.w * o, z), side(q, B.w * o, z), 3.4, z > h - 5 ? 6 : 4.5, tower);
      put(side(q, -B.w * 0.9, -2), side(q, B.w * 0.9, -2), 26, 12, CONC); light(q.x, q.y, h + 3, 4, 0, 1, 1, 0.2, w0); };
    if (B.k !== 'arch') { legs(s0, top); legs(s1, top); }
    if (B.k === 'susp') {
      const mid = (s0 + s1) / 2, dip = at(mid).z + 3.5, ca = (s) => (s < s0 ? lerp(at(S1).z + 1, top, Math.pow((s - S1) / (s0 - S1), 1.18)) : s > s1 ? lerp(at(S2).z + 1, top, Math.pow((S2 - s) / (S2 - s1), 1.18)) : dip + (top - dip) * Math.pow((s - mid) / (s1 - mid), 2));
      for (const o of [-0.56, 0.56]) { const N = Math.ceil((S2 - S1) / 34); for (let i = 0; i < N; i++) { const a = S1 + (S2 - S1) * i / N, b = S1 + (S2 - S1) * (i + 1) / N; put(side(at(a), o * B.w, ca(a)), side(at(b), o * B.w, ca(b)), 1.1, 1.1, mac ? GREEN : STEEL); if (i) { put(side(at(a), o * B.w, at(a).z), side(at(a), o * B.w, ca(a)), 0.35, 0.35, mac ? GREEN : STEEL); light(...side(at(a), o * B.w, ca(a) + 1), 5, 2, 2, mac ? 0 : 0.6, 0, w0); } } }
    } else if (B.k === 'cable') for (const s of [s0, s1]) for (const o of [-0.98, 0.98]) for (let k = 1; k <= 17; k++) for (const d of [-1, 1]) { const e = s + d * k * (s1 - s0) / 36; if (e < 30 || e > S3 - 30) continue; put(side(at(s), 0, top * (0.985 - 0.018 * (17 - k))), side(at(e), o * hw), 0.7, 0.7, PALE); }
    else { const N = 16, h = top - at((s0 + s1) / 2).z, ar = (t) => at(lerp(s0, s1, t)).z - 14 + (h + 14) * (1 - Math.pow(2 * t - 1, 2)); for (const o of B.n.startsWith('Blue') ? [-1, -0.16, 0.16, 1] : [-1, 1]) for (let i = 0; i < N; i++) { const a = at(lerp(s0, s1, i / N)), b = at(lerp(s0, s1, (i + 1) / N)); put(side(a, o * hw, ar(i / N)), side(b, o * hw, ar((i + 1) / N)), 1.6, 2.2, PALE); put(side(a, o * hw, Math.min(a.z, ar(i / N))), side(a, o * hw, Math.max(a.z, ar(i / N))), 0.7, 0.7, PALE); } for (const s of [s0, s1]) for (const o of [-0.7, 0.7]) put(side(at(s), o * hw, -5), side(at(s), o * hw), 7, 7, CONC); }
  }

  F.init = () => {
    const gl = SIM.gl.gl, W = SIM.data.world, r = SIM.noise.rng(5);
    // everything is filed by the 24 km square it stands in; each square becomes one run of the shared buffer
    const files = () => { const m = new Map(); return { at(x, y) { const k = Math.floor(x / CELL) + ',' + Math.floor(y / CELL); let l = m.get(k); if (!l) { l = { x: (Math.floor(x / CELL) + 0.5) * CELL, y: (Math.floor(y / CELL) + 0.5) * CELL, v: [] }; m.set(k, l); } return l.v; }, pack(st) { let n = 0; for (const l of m.values()) n += l.v.length; const d = new Float32Array(n), R = []; let o = 0; for (const l of m.values()) { d.set(l.v, o); R.push({ x: l.x, y: l.y, s: o / st, n: l.v.length / st }); o += l.v.length; } return [d, R]; } }; };
    const VF = files(), LF = files(), BF = files();
    const des = (s, dt) => { const m = /^(\d+)([LCR]?)/.exec(s || ''); return (m ? +m[1] * 4 + { '': 0, L: 1, C: 2, R: 3 }[m[2]] : 0) + Math.round((dt || 0) * FT / 10) * 160; };
    const light = (x, y, z, k, dx, dy, p, ph) => LF.at(x, y).push(x, y, z, k, dx, dy, p, ph);
    for (const a of W.airports) {
      let longest = null;
      for (const q of a.rw) {
        const [x1, y1, x2, y2] = q.p, len = Math.hypot(x2 - x1, y2 - y1); if (len < 50) continue; const ux = (x2 - x1) / len, uy = (y2 - y1) / len, nx = uy, ny = -ux, w = Math.max(q.wid * FT, 15), hw = w / 2 + 12, dt = q.dt || [0, 0], c0 = des(q.le, dt[0]), c1 = des(q.he, dt[1]), n = Math.ceil((len + 60) / 60), V = VF.at(x1, y1);
        const at = (u, d) => [x1 + ux * d + nx * u, y1 + uy * d + ny * u, u, d, len, w, c0, c1];
        if (q.pv) for (let i = 0; i < n; i++) { const d0 = -30 + (len + 60) * i / n, d1 = -30 + (len + 60) * (i + 1) / n, A = at(-hw, d0), B = at(hw, d0), C = at(hw, d1), D = at(-hw, d1); V.push(...A, ...B, ...C, ...A, ...C, ...D); }
        else for (let i = 0; i < n; i++) { const d0 = -30 + (len + 60) * i / n, d1 = -30 + (len + 60) * (i + 1) / n, g = (u, d) => { const t = at(u, d); t[6] = -1; return t; }, A = g(-hw, d0), B = g(hw, d0), C = g(hw, d1), D = g(-hw, d1); V.push(...A, ...B, ...C, ...A, ...C, ...D); }
        if (!longest || len > longest.len) longest = { len, x: (x1 + x2) / 2 + nx * 230, y: (y1 + y2) / 2 + ny * 230 };
        const ends = [[x1, y1, ux, uy, q.v && q.v[0], q.ga && q.ga[0], dt[0], q.al && q.al[0]], [x2, y2, -ux, -uy, q.v && q.v[1], q.ga && q.ga[1], dt[1], q.al && q.al[1]]];
        // slope lights, on the side and at the angle the FAA lists. Four-box PAPIs change at 20 and 10 minutes either side of the path
        for (const [ex, ey, vx, vy, v, ga, d0, al] of ends) {
          const sx = vy, sy = -vx; if (v) { const side = v[2] === 'R' ? 1 : -1, g = ga || 3, set = v[0] === 'P' ? (v[1] === '4' ? [g - 0.5, g - 1 / 6, g + 1 / 6, g + 0.5] : [g - 0.25, g + 0.25]) : null, D = d0 * FT + 305;
            if (set) set.forEach((e, i) => { const o = side * (w / 2 + 15 + (set.length - 1 - i) * 9); light(ex + vx * D + sx * o, ey + vy * D + sy * o, 0.8, 2, -vx, -vy, e, 0); });
            else for (const [b, e] of [[150, g - 0.25], [360, g + 0.25]]) for (const i of v[1] === '4' ? [0, 1] : [0]) { const o = side * (w / 2 + 15 + i * 7); light(ex + vx * b + sx * o, ey + vy * b + sy * o, 0.8, 2, -vx, -vy, e, 0); } }
          if (al) { const far = /^ALSF|^MALS/.test(al) ? 732 : 460, two = /^ALSF/.test(al); for (let d = 61, i = 0; d <= far; d += two ? 30.5 : 61, i++) { const X = ex - vx * d, Y = ey - vy * d, wide = Math.abs(d - 305) < 16 ? 7 : d > 440 && !two ? 0 : 2; for (let k = -wide; k <= wide; k++) light(X + sx * k * 1.6, Y + sy * k * 1.6, 1.5, 5, -vx, -vy, 0, 0); if (d > (two ? 300 : 425) && al !== 'MALS' && al !== 'SALS') light(X, Y, 1.8, 6, -vx, -vy, (far - d) / far * 0.45, 0); } }
        }
        if (len < 500 || q.dk) continue;
        const ne = Math.round(len / 61);
        for (let i = 0; i <= ne; i++) for (const s of [-1, 1]) { const d = len * i / ne, X = x1 + ux * d + nx * s * (w / 2 + 1.5), Y = y1 + uy * d + ny * s * (w / 2 + 1.5), e = len - d < 610 ? 1 : d < 610 ? 2 : 0; const sg = e === 1 ? 1 : -1; light(X, Y, 0.6, 0, sg * ux, sg * uy, e && len > 1800 ? 1 : 0, 0); }
        const t0 = dt[0] * FT, t1 = dt[1] * FT; for (let i = -4; i <= 4; i++) if (i) { const o = i * w / 8.4; light(x1 + ux * t0 + nx * o, y1 + uy * t0 + ny * o, 0.4, 1, -ux, -uy, 0, 0); light(x2 - ux * t1 + nx * o, y2 - uy * t1 + ny * o, 0.4, 1, ux, uy, 0, 0); }
      }
      if (longest && (a.bcn || a.twr)) light(longest.x, longest.y, 18, 3, 0, 1, a.mil ? 1 : 0, r());
    }
    // ---- structures
    const O = W.obst, each = (k, fn) => { const L = O[k] || []; for (let i = 0; i < L.length; i += 3) fn(L[i], L[i + 1], L[i + 2] * FT, r()); }, tall = new Set(); each('B', (x, y) => tall.add(Math.round(x / 60) + ',' + Math.round(y / 60)));
    each('B', (x, y, h, s) => {
      const B = BF.at(x, y), w = clamp(h * 0.17, 13, 23) * (0.85 + r() * 0.3), d = clamp(h * 0.15, 12, 21) * (0.85 + r() * 0.35), m = s < 0.42 ? 10 : 11;
      if (h > 85) { box(B, x, y, w * 1.35, d * 1.3, 0, 13 + r() * 9, 11, s, x, y, h); box(B, x, y, w, d, 0, h * 0.94, m, s, x, y, h); box(B, x, y, w * 0.55, d * 0.55, h * 0.94, h, 12, s, x, y, h); }
      else { box(B, x, y, w, d, 0, h * 0.95, m, s, x, y, h); box(B, x + w * 0.2, y, w * 0.35, d * 0.4, h * 0.95, h, 12, s, x, y, h); }
      if (h > 45) light(x, y, h + 2, 4, 0, 1, 0, s);
      for (let i = 0; i < 3; i++) { const X = x + (Math.round(r() * 4 - 2) || 1) * 58 + (r() - 0.5) * 12, Y = y + Math.round(r() * 4 - 2) * 62 + (r() - 0.5) * 12, hh = 8 + r() * r() * h * 0.40, ww = 12 + r() * 12, dd = 11 + r() * 13, key = Math.round(X / 60) + ',' + Math.round(Y / 60); if (tall.has(key) || SIM.data.wet(X + 14, Y) || SIM.data.wet(X - 14, Y) || SIM.data.wet(X, Y + 14) || SIM.data.wet(X, Y - 14)) continue; tall.add(key); box(B, X, Y, ww, dd, 0, hh, 11, r(), X, Y, hh); }
    });
    // downtown blocks: low and middle-sized buildings on the local street grid, taller toward the middle, around the listed towers
    for (const [cx, cy, R, ang, base] of W.cores) {
      const c = Math.cos(-ang * D2R), s = Math.sin(-ang * D2R), n = Math.ceil(R / 80);
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) for (let k = 0; k < 2; k++) {
        const u = i * 98 + (k ? 21 : -21) + (r() - 0.5) * 5, v = j * 84 + (r() - 0.5) * 8, d = Math.hypot(u, v) / R; if (d > 0.97 || r() < 0.20 + d * 0.22) continue; const X = cx + u * c - v * s, Y = cy + u * s + v * c, key = Math.round(X / 60) + ',' + Math.round(Y / 60); if (tall.has(key) || SIM.data.wet(X, Y)) continue;
        const h = Math.max(5, base * (0.35 + r() * r() * 1.5) * (1.15 - 0.75 * d)), hx = 12 + r() * 7, hy = 17 + r() * 14, sd = r(); slab(BF.at(X, Y), X, Y, hx, hy, h, c, s, h > 14 ? 11 : sd < 0.5 ? 11 : 17, sd);
      }
    }
    each('G', (x, y, h, s) => { const B = BF.at(x, y), R = h > 180 ? 29 : 20; drum(B, x, y, [[R * 1.0, 0], [R, h * 0.97], [R * 0.9, h]], 0, 0.02, h, 1, 20); drum(B, x, y, [[R * 0.9, h], [0.1, h + 0.5]], 2, s, h, 1, 20); light(x, y, h + 4, 4, 0, 1, h > 180 ? 1 : 0, s); });
    each('S', (x, y, h, s) => { drum(BF.at(x, y), x, y, [[h * 0.045 + 1.6, 0], [h * 0.026 + 1.3, h]], s < 0.4 ? 3 : 7, s < 0.4 ? 0.9 : s, h, 1, 12); light(x, y, h + 1, 4, 0, 1, 1, s); });
    each('Y', (x, y, h, s) => { const p = []; for (let i = 0; i <= 9; i++) { const t = i / 9, z = (t - 0.78) / 0.78; p.push([h * (0.225 * Math.sqrt(1 + 1.65 * z * z)), h * t]); } drum(BF.at(x, y), x, y, p, 7, s, h, 1, 28); light(x + h * 0.23, y, h + 1, 4, 0, 1, 1, s); light(x - h * 0.23, y, h + 1, 4, 0, 1, 1, s); });
    each('P', (x, y, h, s) => { const R = clamp(h * 0.17, 5, 9), z = h - R * 1.5; drum(BF.at(x, y), x, y, [[R * 0.62, 0], [R * 0.30, h * 0.16], [R * 0.26, z - R * 0.4], [R * 0.75, z], [R, z + R * 0.55], [R * 0.94, z + R], [R * 0.55, z + R * 1.38], [0.1, h]], s < 0.6 ? 5 : 9, s, h, 1, 12); light(x, y, h + 1, 4, 0, 1, 0, s); });   // a water tower: a globe on a stem
    each('E', (x, y, h, s) => { const B = BF.at(x, y); for (let i = 0; i < 4; i++) drum(B, x + (i - 1.5) * 9.6, y, [[4.7, 0], [4.7, h * 0.72], [0.1, h * 0.78]], 7, s, h, 1, 10); box(B, x + 4, y, 5, 5, 0, h, 7, s, x, y, h); light(x + 4, y, h + 1, 4, 0, 1, 0, s); });
    each('C', (x, y, h, s) => { const B = BF.at(x, y); drum(B, x, y, [[5.2, 0], [4.4, h * 0.78]], 4, s, h, 1, 12); drum(B, x, y, [[5, h * 0.78], [7.6, h * 0.84], [8.4, h * 0.95]], 0, s, h, 1, 12); drum(B, x, y, [[8.6, h * 0.95], [0.1, h]], 5, s, h, 1, 12); });
    const bowl = (x, y, h, s) => { const B = BF.at(x, y); drum(B, x, y, [[126, 0], [132, h], [118, h * 0.9], [66, 3.0]], 7, s, h, 1.0, 34); drum(B, x, y, [[66, 3.0], [0.1, 3.1]], 6, 0.2, h, 1.0, 34); };
    each('U', bowl); each('D', (x, y, h, s) => (h < 25 ? bowl(x, y, h, s) : drum(BF.at(x, y), x, y, [[100, 0], [104, h * 0.62], [88, h * 0.86], [54, h * 0.97], [0.1, h]], 5, s, h, 1.16, 26)));   // open and covered stadiums
    each('F', (x, y, h, s) => drum(BF.at(x, y), x, y, [[2.5, 0], [4, h * 0.6], [9, h * 0.9], [0.1, h]], 5, s, h, 1, 12));   // the fountain at Fountain Hills
    for (const [x, y, h, m, per, red] of W.lights || []) { const B = BF.at(x, y), H = h * FT; drum(B, x, y, [[H * 0.10 + 1.1, 0], [H * 0.065 + 0.9, H * 0.82], [H * 0.085 + 1, H * 0.84], [H * 0.055 + 0.7, H * 0.86], [H * 0.055 + 0.7, H * 0.95], [0.1, H]], m, m === 6 ? RED : 0.5, H, 1, 14); light(x, y, H * 0.91, 8, red ? 1 : 0, 0, per, r()); }
    for (const b of W.bridges) { const V = BF.at((b.t[0] + b.t[2]) / 2, (b.t[1] + b.t[3]) / 2); bridge(V, (x, y, z, k, dx, dy, p, ph, w0) => light(x, y, z + w0 - SIM.data.ground(x, y), k, dx, dy, p, ph), b); }
    // ---- masts, power pylons and wind turbines: one shape each, drawn many times
    const mesh = () => { const v = []; return { v, f(P, n, part) { for (const i of P.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) v.push(...P[i], part, ...n); } }; };
    const mast = (n, g) => { for (let k = 0; k < n; k++) { const a = k / n * 6.28318, b = (k + 1) / n * 6.28318, c = [Math.cos(a), Math.sin(a)], d = [Math.cos(b), Math.sin(b)]; g.f([[c[0], c[1], 0], [d[0], d[1], 0], [d[0], d[1], 1], [c[0], c[1], 1]], [Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0], 0); } };
    const Tm = mesh(); mast(4, Tm); const Lm = mesh(); mast(4, Lm); for (const [z, w] of [[0.70, 1.0], [0.84, 0.8], [0.98, 0.3]]) { Lm.f([[-w, -0.05, z], [w, -0.05, z], [w, -0.05, z + 0.02], [-w, -0.05, z + 0.02]], [0, -1, 0], 1); Lm.f([[-w, -0.05, z + 0.02], [w, -0.05, z + 0.02], [w, 0.05, z + 0.02], [-w, 0.05, z + 0.02]], [0, 0, 1], 1); }
    const Wm = mesh(); mast(8, Wm); for (const [P, n] of [[[[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [0, -1, 0]], [[[1, 1, -1], [-1, 1, -1], [-1, 1, 1], [1, 1, 1]], [0, 1, 0]], [[[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [1, 0, 0]], [[[-1, 1, -1], [-1, -1, -1], [-1, -1, 1], [-1, 1, 1]], [-1, 0, 0]], [[[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [0, 0, 1]]]) Wm.f(P, n, 2);
    for (let k = 0; k < 3; k++) { Wm.f([[-0.35, 0.03, k], [1, 0.16, k], [0.32, 0.22, k]], [0, 0, 1], 3); Wm.f([[-0.35, 0.03, k], [0.32, 0.22, k], [0.10, 1, k], [-0.05, 1, k]], [0, 0, 1], 3); }
    const many = (k, m, reach, lamp) => { const L = O[k] || [], f = files(); for (let i = 0; i < L.length; i += 3) { const s = r(); f.at(L[i], L[i + 1]).push(L[i], L[i + 1], L[i + 2] * FT, s); if (lamp) lamp(L[i], L[i + 1], L[i + 2] * FT, s); } const [d, R] = f.pack(4), v = gl.createVertexArray(); gl.bindVertexArray(v); SIM.gl.buffer(new Float32Array(m.v)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16); const buf = SIM.gl.buffer(d); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(2, 1); gl.bindVertexArray(null); inst.push({ k, v, buf, R, n: m.v.length / 7, reach }); };
    // masts over 500 ft flash white by day as well
    many('T', Tm, 15e3, (x, y, h, s) => { light(x, y, h + 1, 4, 0, 1, 1, s); if (h > 105) light(x, y, h * 0.5, 4, 0, 1, 0, s); if (h > 150) light(x, y, h + 1, 7, 0, 1, 0, s); }); many('L', Lm, 9e3); many('W', Wm, 24e3, (x, y, h) => light(x, y, h * 0.62 + 4, 4, 0, 1, 2, 0));
    const vao = (data, st, at) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); SIM.gl.buffer(data); let o = 0; for (const [loc, n] of at) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, st * 4, o * 4); o += n; } gl.bindVertexArray(null); return v; };
    let d; [d, rwR] = VF.pack(8); rwV = vao(d, 8, [[0, 4], [1, 4]]); [d, liR] = LF.pack(8); liV = vao(d, 8, [[0, 4], [1, 4]]); [d, bdR] = BF.pack(13); bdV = vao(d, 13, [[0, 3], [1, 4], [2, 4], [3, 2]]);
    rwP = SIM.gl.program(RVS, RFS(SIM.here.look), 'runway'); liP = SIM.gl.program(LVS, LFS, 'lights'); bdP = SIM.gl.program(BVS, BFS, 'buildings'); shP = SIM.gl.program(SVS, F.SHADOW_FS, 'building shadows'); inP = SIM.gl.program(IVS, IFS, 'masts');
    F.counts = { runway: rwR.reduce((n, q) => n + q.n, 0), lights: liR.reduce((n, q) => n + q.n, 0), structures: bdR.reduce((n, q) => n + q.n, 0) };
    // ---- painted numerals: 0-9, L, C, R
    const c = document.createElement('canvas'); c.width = 13 * 32; c.height = 96; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, 96); x.fillStyle = '#fff'; x.font = '700 40px "B612", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    '0123456789LCR'.split('').forEach((ch, i) => { const m = x.measureText(ch), gw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight || 24, gh = m.actualBoundingBoxAscent || 29; x.save(); x.translate(i * 32 + 16, 92); x.scale(26 / gw, 88 / gh); x.fillText(ch, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, 0); x.restore(); });
    const im = x.getImageData(0, 0, c.width, 96).data, g8 = new Uint8Array(c.width * 96); for (let j = 0; j < 96; j++) for (let i = 0; i < c.width; i++) g8[j * c.width + i] = im[((95 - j) * c.width + i) * 4];
    glyph = SIM.gl.byteTex(g8, c.width, 96, 1);
  };

  const shades = (S, u) => { const I = S.inset.h, b = S.lay.base, w = SIM.terrain.white(); SIM.gl.bind(3, b.shade || w, u.uSB); SIM.gl.bind(4, I && I.shade ? I.shade : b.shade || w, u.uSI); };
  const near = (S, R, reach, fn) => { const x = S.eye[0], y = S.eye[1], f = S.basis.f, m = CELL * 0.72; for (const q of R) { const dx = q.x - x, dy = q.y - y, d = Math.hypot(dx, dy); if (d - m > reach || (d > m * 1.6 && dx * f[0] + dy * f[1] < -m && f[2] > -0.5)) continue; fn(q); } };
  F.draw = (S) => {
    const gl = SIM.gl.gl, G = SIM.gl, photo = S.look === 'photo', t = (SIM.sim ? SIM.sim.time : 0) % 3600, up = S.eye[2] / S.zs;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    G.setCommon(rwP, S); shades(S, rwP.u); G.bind(5, glyph, rwP.u.uGly); G.bind(6, SIM.clouds.cover(), rwP.u.uCov); gl.uniform1f(rwP.u.uChart, photo ? 0 : 1); gl.bindVertexArray(rwV); near(S, rwR, 90e3 + up, (q) => gl.drawArrays(gl.TRIANGLES, q.s, q.n));
    if (up < 60e3 && !(S.look === 'chart')) {
      const day = SIM.sky.sunEl > 0.02, reach = 55e3 + up * 0.5;
      if (day) { const real = SIM.homes.ring(); G.setCommon(shP, S); gl.uniform3f(shP.u.uReal, real.x, real.y, real.r); gl.uniform3fv(shP.u.uSunD, SIM.sky.dir); gl.uniform4f(shP.u.uDark, 0.02, 0.03, 0.06, 0.46 * sstep(0.02, 0.12, SIM.sky.sunEl) * SIM.sky.thru); G.once(true); gl.bindVertexArray(bdV); near(S, bdR, 16e3, (q) => gl.drawArrays(gl.TRIANGLES, q.s, q.n)); G.once(false); }
      gl.disable(gl.BLEND); gl.depthMask(true); G.setCommon(bdP, S); shades(S, bdP.u); { const real = SIM.homes.ring(); gl.uniform3f(bdP.u.uReal, real.x, real.y, real.r); } gl.uniform2f(bdP.u.uT, SIM.sky.night, t); gl.bindVertexArray(bdV); near(S, bdR, reach, (q) => gl.drawArrays(gl.TRIANGLES, q.s, q.n));
      if (S.zs < 2.1 || !S.far) { G.setCommon(inP, S); shades(S, inP.u); const mpp = 2 * S.tan[1] / S.viewport[1]; for (const m of inst) { gl.uniform4f(inP.u.uW, m.k === 'T' ? 0 : m.k === 'L' ? 1 : 2, t, mpp, m.reach); gl.bindVertexArray(m.v); gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); near(S, m.R, m.reach, (q) => { gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, q.s * 16); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, q.n); }); } }
    }
    if (photo) {
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      G.setCommon(liP, S); gl.uniform2f(liP.u.uT, Math.max(SIM.sky.night, sstep(0.06, -0.05, SIM.sky.sunEl)), t); gl.uniform1f(liP.u.uPx, S.dpr); gl.bindVertexArray(liV); near(S, liR, 48e3, (q) => gl.drawArrays(gl.POINTS, q.s, q.n));
    }
    gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.depthMask(true);
  };
  /* Extra lights from a moving list, drawn like the fixed ones. */
  F.points = (S, v, n) => { const gl = SIM.gl.gl; gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); SIM.gl.setCommon(liP, S); gl.uniform2f(liP.u.uT, Math.max(SIM.sky.night, sstep(0.06, -0.05, SIM.sky.sunEl)), (SIM.sim ? SIM.sim.time : 0) % 3600); gl.uniform1f(liP.u.uPx, S.dpr); gl.bindVertexArray(v); gl.drawArrays(gl.POINTS, 0, n); gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.depthMask(true); };
  return F;
})();
