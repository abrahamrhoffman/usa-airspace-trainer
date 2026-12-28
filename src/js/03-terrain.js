'use strict';
/* Terrain: a quadtree of small grid tiles, finer near the eye, culled to the view and drawn in one instanced call.
   Two ways of looking at the same heights: "photo" lights satellite imagery with the real sun and sky, "chart" uses the
   sectional's elevation tints. Slopes, openness and sun shadows are baked into textures on the GPU.
   The shaders are written once the state is known: K is the look section of its profile. */
SIM.terrain = (() => {
  const T = { tiles: 0 }, N = 32, MAXT = 1100;
  let photo, chart, vao, nIdx, ib, white1, inst = new Float32Array(MAXT * 3), nInst = 0, rng = [], normP, shA, shB, shC, grey1, grey3;

  const fl = (v) => (Number.isInteger(v) ? v + '.0' : String(v));   // numbers the way GLSL wants them

  const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aG;   // place in the tile (0..1, 0..1), skirt flag
layout(location=1) in vec3 aI;   // tile origin x, y and size
uniform mat4 uVP;
${SIM.gl.COMMON}${SIM.gl.RTE}
uniform sampler2D uSnT; out vec2 vP; out vec3 vWP; out float vSn;   // vSn: snow on the ground
void main(){
  vec2 p = aI.xy + aG.xy * aI.z;
  float h = terrainH(p); vSn = textureLod(uSnT, (p - uGB.xy) * uGB.zw, 0.0).r;
  vP = p; vWP = vec3(p, h * uZS - aG.z * aI.z * 0.03);
  gl_Position = toClip(uVP, vWP);
}`;

  const CONTOUR = (K) => `
float contour(float ft, float interval, float df, float width){
  float d = abs(fract(ft / interval - 0.5) - 0.5) * interval;   // feet to the nearest contour level
  float px = d / max(df, 1e-4);
  return (1.0 - smoothstep(width * 0.5, width * 0.5 + 1.0, px)) * smoothstep(5.0, 12.0, interval / max(df, 1e-4)) * smoothstep(0.01, 0.06, df);
}
float contours(vec3 n, vec2 p, float ft){
  // feet of elevation change per screen pixel, measured along both screen axes (stays sharp at grazing angles)
  vec2 g = -n.xy / n.z; float df = length(vec2(dot(g, dFdx(p)), dot(g, dFdy(p)))) / 0.3048;
  return max(max(0.13 * contour(ft, ${fl(K.contour[0])}, df, 0.8), 0.31 * contour(ft, ${fl(K.contour[1])}, df, 1.0)), 0.54 * contour(ft, ${fl(K.contour[2])}, df, 1.6));   // closer together where the hills are low
}`;
  const MAPS = `
uniform sampler2D uNB, uNI;      // slope and openness: state, active inset
uniform sampler2D uKA, uKP;      // land types (town, trees, farmland) and water distance (alpha): state, home city
uniform sampler2D uWI;           // water distance in the active inset
uniform vec4 uKAg, uKPg, uWIg, uKPb; uniform vec2 uKs;   // grids x0, y0, 1/w, 1/h; home box; strengths (home types, inset water)
vec4 slopeAO(vec2 q){ vec4 a = texture(uNB, (q - uGB.xy) * uGB.zw), b = texture(uNI, (q - uGI.xy) * uGI.zw); return mix(a, b, insetW(q)); }
vec4 land(vec2 q){
  vec4 k = texture(uKA, (q - uKAg.xy) * uKAg.zw), kp = texture(uKP, (q - uKPg.xy) * uKPg.zw);
  k.rgb = mix(k.rgb, kp.rgb, boxW(q, uKPb, 2500.0) * uKs.x);
  k.a = mix(k.a, texture(uWI, (q - uWIg.xy) * uWIg.zw).r, insetW(q) * uKs.y);
  return k;
}
float shore(float s){ return clamp((s - 0.502) / max(fwidth(s), 0.004) + 0.5, 0.0, 1.0); }`;

  const PHOTO = (K) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
${SIM.gl.COMMON}${SIM.gl.AIR}${SIM.gl.MILE}${SIM.gl.SEASON}${SIM.gl.PHOTO}${SIM.gl.PHOTOS}${MAPS}${CONTOUR(K)}
uniform vec3 uEye;
uniform sampler2D uCA, uC1, uC2;                // satellite colour: state, two regional close-ups
uniform vec4 uCAg, uC1g, uC2g, uC1b, uC2b; uniform vec2 uCs;
uniform sampler2D uSB, uSI;                     // sun visibility: state, active inset
uniform highp sampler2DArray uPat3;              // close-up patterns: 0 suburb + street lights, 1 meadow + rock, 2 woods + crop rows, 3 parcels, 4 farmland + kind of field
uniform sampler2D uCov; uniform vec4 uCl;       // cloud cover map; shade depth, base height, drift x, y
uniform vec4 uMisc; uniform vec2 uRot;          // survey grid origin x, y; night 0..1; seconds; direction of the grid's east axis
uniform vec2 uOpt; uniform float uLit;          // contours, close-up pattern strength; real street lamps stand over the photographs as far as this, m
in vec2 vP; in vec3 vWP; in float vSn; out vec4 o;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec2 q = mir(vP), sg = vec2(vP.x < uBnd.x || vP.x > uBnd.z ? -1.0 : 1.0, vP.y < uBnd.y || vP.y > uBnd.w ? -1.0 : 1.0);
  float dist = distance(vWP, uEye), hM = vWP.z / uZS;

  // ---- surface: slope, openness, land type
  vec4 na = slopeAO(q); vec3 n; n.xy = (na.xy * 2.0 - 1.0) * sg; n.z = sqrt(max(1.0 - dot(n.xy, n.xy), 0.03)); float ao = na.z;
  vec3 nT = n; n = normalize(vec3(n.xy * uZS, n.z));
  vec4 k = land(q); float urb = smoothstep(0.12, 0.65, k.r), tree = smoothstep(0.15, 0.8, k.g), crop = smoothstep(${K.glsl.fields || '0.25, 0.8'}, k.b), wat = shore(k.a), core = smoothstep(0.55, 0.85, k.b) * smoothstep(0.55, 0.85, k.r);
  float steep = smoothstep(0.93, 0.72, nT.z);

  // ---- where this point sits on the square-mile survey grid (set to the real mile roads), turned and mirrored from mile to mile
  float w1 = boxW(q, uC1b, 2600.0) * uCs.x, w2 = boxW(q, uC2b, 2600.0) * uCs.y, wk = photoW(q); vec2 qx = dFdx(q), qy = dFdy(q);
  vec2 mi = vec2(dot(q - uMisc.xy, uRot), dot(q - uMisc.xy, vec2(-uRot.y, uRot.x))) / 1609.344, id = floor(mi), f = fract(mi), gx = dFdx(mi), gy = dFdy(mi);
  uint mb = mileBits(id); bool fx = (mb & 1u) != 0u, fy = (mb & 2u) != 0u, sw = (mb & 4u) != 0u;
  if (fx) f.x = 1.0 - f.x; if (fy) f.y = 1.0 - f.y; if (sw) { f = f.yx; gx = gx.yx; gy = gy.yx; }

  // ---- satellite colour, finest layer that covers the point. In town each lot takes one colour from the photograph,
  // so its coarse pixels turn into parcels with clean edges and the streets stay grey
  float foot = max(length(dFdx(q)), length(dFdy(q))), snap = urb * (1.0 - core) * smoothstep(46.0, 11.0, foot) * uOpt.y * (1.0 - wk) * (1.0 - wat); vec2 dq = vec2(0.0); float road = 0.0, tint = 0.0;
  if (snap > 0.01) {
    vec4 l = texelFetch(uPat3, ivec3(ivec2(f * 1024.0) & 1023, 3), 0); dq = (l.rg * 255.0 - 128.0) * 0.75; if (sw) dq = dq.yx; if (fy) dq.y = -dq.y; if (fx) dq.x = -dq.x; dq = vec2(dq.x * uRot.x - dq.y * uRot.y, dq.x * uRot.y + dq.y * uRot.x); road = l.b * snap; tint = (l.a - 0.5) * snap;
  }
  vec2 ta = (q - uCAg.xy) * uCAg.zw, t1 = (q - uC1g.xy) * uC1g.zw, t2 = (q - uC2g.xy) * uC2g.zw;
  vec3 c = texture(uCA, ta).rgb, p1 = texture(uC1, t1).rgb, p2 = texture(uC2, t2).rgb;
  if (snap > 0.01) { p1 = mix(p1, textureLod(uC1, t1 + dq * uC1g.zw, 0.0).rgb, snap); p2 = mix(p2, textureLod(uC2, t2 + dq * uC2g.zw, 0.0).rgb, snap); }
  c = mix(mix(c, p1, w1), p2, w2);
  if (w1 + w2 > 0.0) {                                                                               // restore local contrast that the satellite's own blur took away
    float lod = log2(max(min(length(dFdx(q)), length(dFdy(q))) / 36.0, 1.0)); vec3 soft = w1 > w2 ? textureLod(uC1, t1, lod + 2.2).rgb : textureLod(uC2, t2, lod + 2.2).rgb;
    c = clamp(c + (c - soft) * 0.85 * max(w1, w2) * (1.0 - wat), 0.0, 1.0); c = max(c, soft * 0.66 * snap); c = mix(c, mix(soft, vec3(dot(soft, vec3(0.30, 0.59, 0.11))), 0.55), road * 0.75 * max(w1, w2));
  }
  c *= 1.0 + tint * 0.34;
  if (wk > 0.0) c = photoLay(q, qx, qy, c, w1 > 0.5 && w1 >= w2 ? textureLod(uC1, t1, 3.6).rgb : w2 > 0.5 ? textureLod(uC2, t2, 3.6).rgb : textureLod(uCA, ta, 1.6).rgb);
  float fine = max(w1, w2);
  ${K.glsl.canopy || ''}
  float sNoise = textureLod(uCov, q / 610.0, 0.0).g * 0.5 + textureLod(uCov, q / 97.0, 0.0).b * 0.5; if (uSn.x + uSn.y > 0.0) c = mix(season(c, tree, sNoise), c, wat);

  // ---- close-up patterns, all averaging to one so they vanish smoothly with distance
  vec4 dC = textureGrad(uPat3, vec3(f, 0.0), gx, gy);
  vec2 rq = mat2(0.8, 0.6, -0.6, 0.8) * q;
  vec4 dD = texture(uPat3, vec3(q / 470.0, 1.0)), dE = texture(uPat3, vec3(rq / 2650.0, 1.0)), dF = texture(uPat3, vec3(q / 330.0, 2.0));
  float band = texture(uPat3, vec3((q.x + q.y) / 5200.0, hM / 210.0, 1.0)).a;                       // layered rock follows the level
  vec3 pat = dD.rgb * 2.0;
  float mo = textureLod(uCov, rq / 5200.0, 0.0).g * 0.55 + textureLod(uCov, q / 1900.0, 0.0).b * 0.45; pat *= ${K.glsl.mottle};   // broader mottling hides coarse pixels
  pat = mix(pat, dF.rgb * 2.0, tree);
  vec4 dG = textureGrad(uPat3, vec3(f, 4.0), gx, gy); float fld = crop * (1.0 - tree) * (1.0 - urb), ft_ = (dG.a - 0.5) * 2.0;
  pat = mix(pat, dG.rgb * 2.0 * mix(1.0, dF.a * 2.0, 0.35) * (1.0 + (0.34 - 0.24 * fine) * ft_ * vec3(1.15, 1.0, 0.75)), fld);   // whole fields differ in tone where the satellite is too coarse to show them
  pat = mix(pat, vec3(mix(dE.a, band, 0.62) * 2.0), steep * (1.0 - 0.5 * tree));
  pat = mix(pat, dC.rgb * 2.0, urb * (1.0 - steep)); pat = mix(pat, vec3(0.88 + 0.24 * mo), core);                                                                  // paved, between the blocks downtown
  if (uSn.x > 0.0) pat = mix(pat, vec3(dot(pat, vec3(0.30, 0.59, 0.11))), uSn.x * 0.8 * (1.0 - 0.6 * urb));   // the tufts and crops are not green out of season
  c *= mix(vec3(1.0), pat, uOpt.y * (1.0 - wk) * (1.0 - wat));
  float close = smoothstep(700.0, 40.0, dist) * uOpt.y * (1.0 - wat);                              // grit and grass right under the wheels
  if (close > 0.0) { vec2 mq = q / 37.0; vec3 g1 = textureGrad(uPat3, vec3(mq, 1.0), dFdx(q) / 37.0, dFdy(q) / 37.0).rgb, g2 = textureGrad(uPat3, vec3(rq / 163.0, 1.0), dFdx(rq) / 163.0, dFdy(rq) / 163.0).rgb, gg = g1 * g2 * 4.0; gg = mix(gg, vec3(dot(gg, vec3(0.30, 0.59, 0.11))), uSn.x * 0.8); c *= mix(vec3(1.0), gg, close * (0.85 - 0.5 * wk)); }
  vec3 alb = toLin(clamp(c, 0.0, 1.0)) * vec3(0.450, 0.474, 0.455) * mix(${fl(K.bright)}, 1.0, wat);
${K.glsl.rock || ''}
  // ---- light. The photographs already hold mid-morning shading, so divide that out before applying today's sun
  const vec3 acq = vec3(0.330, -0.560, 0.760);
  float was = clamp(0.30 + 0.70 * max(dot(nT, acq), 0.0) / acq.z, 0.50, 1.35);
  alb /= mix(1.0, was, 0.8);
  float much = max(vSn * uSn.w, uSn.z * (1.0 - uSn.w)); if (much > 0.01) alb = mix(snowy(alb, much, sNoise, tree * (1.0 - 0.5 * urb), nT.z) * mix(vec3(1.0), clamp(pat, 0.55, 1.3), 0.55 * uOpt.y * urb), alb, wat);
  float sun = mix(texture(uSB, (q - uGB.xy) * uGB.zw).r, texture(uSI, (q - uGI.xy) * uGI.zw).r, insetW(q));
  vec2 cq = vP + uSunD.xy / max(uSunD.z, 0.12) * max(uCl.y - hM, 0.0);
  float cov = textureLod(uCov, (cq + uCl.zw) / 61440.0, 0.0).r;
  sun *= 1.0 - uCl.x * smoothstep(0.60, 0.84, cov) * step(hM, uCl.y);
  float nl = max(dot(n, uSunD), 0.0);
  vec3 E = uSunE * nl * sun + uAmbU * (0.5 + 0.5 * n.z) * ao + uAmbD * (0.5 - 0.5 * n.z) * ao;
  vec3 L = alb * E / PI;

  // ---- water: sky mirrored in small waves, a deep tint, and sun glitter
  if (wat > 0.0) {
    vec3 v = normalize(uEye - vWP); float far = smoothstep(400.0, 9000.0, dist), t = uMisc.w;
    float open = smoothstep(0.62, 0.98, k.a), gust = 0.55 + 0.9 * textureLod(uCov, vP / 4300.0 + t * 0.0004, 0.0).g;                   // calm slicks and darker, ruffled patches
    vec2 w = ((0.050 + 0.030 * open) * (texture(uCov, vP / 262.0 + t * vec2(0.0042, 0.0025)).gb - 0.5) + 0.075 * (texture(uCov, mat2(0.8, 0.6, -0.6, 0.8) * vP / 61.0 - t * vec2(0.0090, 0.0055)).gb - 0.5) + 0.060 * (texture(uCov, mat2(0.6, -0.8, 0.8, 0.6) * vP / 17.0 + t * vec2(0.021, 0.017)).gb - 0.5)) * gust;
    vec3 wn = normalize(vec3(w, 1.0)), r = reflect(-v, wn); r.z = abs(r.z) + 0.004;
    float fr = 0.02 + 0.98 * pow(1.0 - clamp(dot(v, wn), 0.0, 1.0), 5.0); fr = mix(fr, fr * 0.72, far);
    vec3 body = (${K.glsl.water}) * (uSunE * max(uSunD.z, 0.0) * sun + uAmbU) / PI;
    vec3 rr = normalize(r); float rough = mix(0.0014, 0.0062 + 0.0030 * open, far) * mix(0.75, 1.2, gust), gd = dot(rr, uSunD);
    vec3 gl = uSunE * sun * fr * exp((gd - 1.0) / rough) / (2.0 * PI * rough) * 0.35; float hi = smoothstep(7000.0, 45000.0, uEye.z); gl = mix(gl, dot(gl, vec3(0.3, 0.5, 0.2)) * vec3(0.26, 0.28, 0.30), hi);   // seen from far above, silver and not dazzling
    L = mix(L, mix(body, skyRad(rr, 0.35), fr) + gl, wat);
  }

  // ---- night: street lights and lit windows on the same survey grid
  if (uMisc.z > 0.0) {
    float lr = h21(floor(mi * 2.0)); vec3 lamp = ${K.glsl.lamp};   // sodium in some districts, white LED in others
    float la = dC.a, px = max(length(gx), length(gy)) * 1024.0, pin = mix(la * 2.1, pow(la, 7.0) * 3.6 + la * la * 0.055, smoothstep(5.0, 0.9, px));   // points of light with faint pools close by, a glow along the arterials far away
    L += lamp * pin * smoothstep(0.10, 0.55, k.r) * (1.0 - wk * (1.0 - smoothstep(uLit * 0.8, uLit, length(vP - uEye.xy)))) * (1.0 - wat) * uMisc.z * 0.85 / uAirM.w;
    vec2 ym = mi * 7.0, yc = floor(ym); float yr = h21(yc + 3.7), yd = length((ym - yc - 0.25 - 0.5 * vec2(h21(yc + 11.3), h21(yc + 27.9))) * 230.0), ys = 5.0 + foot * 1.2;   // a yard light at the odd farm or cabin
    L += vec3(1.0, 0.86, 0.66) * step(yr, ${K.glsl.yard}) * (1.0 - smoothstep(0.05, 0.3, k.r)) * (1.0 - wat) * exp(-yd * yd / (ys * ys)) * (30.0 / (ys * ys) + 0.02) * uMisc.z * 1.1 / uAirM.w;
  }
  L = aerial(L, vWP, uEye, uZS);
  vec2 e = max(uBnd.xy - vP, vP - uBnd.zw); float outK = clamp(max(e.x, e.y) / 60000.0, 0.0, 1.0);
  if (outK > 0.0) L = mix(L, skyRad(normalize(vec3(vWP.xy - uEye.xy, 0.012 * length(vWP.xy - uEye.xy))), 0.75), outK * 0.92);
  vec3 col = finish(L);
  if (uOpt.x > 0.5) col = mix(col, vec3(1.0, 0.93, 0.78), 0.8 * contours(nT, vP, hM / 0.3048));
  o = vec4(col, 1.0);
}`;

  const CHART = (K) => `#version 300 es
precision highp float;
${SIM.gl.COMMON}${SIM.gl.FOG}${MAPS}${CONTOUR(K)}
uniform vec2 uOpt;
in vec2 vP; in vec3 vWP; out vec4 o;
vec3 tint(float ft){
  vec3 c = vec3(0.66, 0.80, 0.60);
  ${K.glsl.tint}
  c = mix(c, vec3(0.95, 0.90, 0.71), smoothstep(2850.0, 3150.0, ft));
  c = mix(c, vec3(0.94, 0.83, 0.62), smoothstep(4800.0, 5200.0, ft));
  c = mix(c, vec3(0.91, 0.75, 0.52), smoothstep(6800.0, 7200.0, ft));
  c = mix(c, vec3(0.86, 0.66, 0.44), smoothstep(8800.0, 9200.0, ft));
  c = mix(c, vec3(0.80, 0.58, 0.38), smoothstep(11700.0, 12300.0, ft));
  return c;
}
void main(){
  vec2 q = mir(vP); vec4 na = slopeAO(q); vec3 nT; nT.xy = na.xy * 2.0 - 1.0; nT.z = sqrt(max(1.0 - dot(nT.xy, nT.xy), 0.03));
  // Shaded relief the way a chart draws it: lit from the northwest, slopes steepened for the lighting only.
  const vec3 lt = vec3(-0.522, 0.482, 0.703);
  float ft = vWP.z / uZS / 0.3048, lam = dot(normalize(vec3(nT.xy * max(uZS, ${fl(K.relief)}), nT.z)), lt) - lt.z;
  vec4 k = land(q); vec3 c = tint(ft);
  c = mix(c, vec3(0.98, 0.91, 0.47), 0.56 * smoothstep(0.25, 0.7, k.r));
  c *= clamp(1.0 + (lam > 0.0 ? 0.80 : 1.25) * lam, 0.44, 1.20);
  if (uOpt.x > 0.5) c = mix(c, vec3(0.48, 0.30, 0.16), contours(nT, vP, ft));
  c = mix(c, vec3(0.60, 0.79, 0.93), shore(k.a));
  c = haze(c, vWP);
  vec2 e = max(uBnd.xy - vP, vP - uBnd.zw); c = mix(c, uHaze, clamp(max(e.x, e.y) / 9000.0 + 0.4, 0.0, 1.0) * step(0.0, max(e.x, e.y)));
  o = vec4(c, 1.0);
}`;

  /* ---------------- maps derived from the heights, rendered once on the GPU ---------------- */
  const NORM = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uH, uM; uniform vec3 uC; in vec2 vUV; out vec4 o;    // heights, the same heights with mip levels; cell, width, height
float H(ivec2 q){ return texelFetch(uH, clamp(q, ivec2(0), ivec2(uC.yz) - 1), 0).r; }
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy);
  float a = H(q + ivec2(-1, 1)), b = H(q + ivec2(0, 1)), c = H(q + ivec2(1, 1)), d = H(q + ivec2(-1, 0)), e = H(q + ivec2(1, 0)), f = H(q + ivec2(-1, -1)), g = H(q + ivec2(0, -1)), h = H(q + ivec2(1, -1));
  vec3 n = normalize(vec3(-((c + 2.0 * e + h) - (a + 2.0 * d + f)), -((a + 2.0 * b + c) - (f + 2.0 * g + h)), 8.0 * uC.x));
  // openness: how far the point sits below its surroundings, over five neighbourhood sizes
  float z = H(q), s = 0.0;
  for (int i = 1; i <= 5; i++) { float r = uC.x * exp2(float(i)); s = max(s, max(0.0, textureLod(uM, vUV, float(i)).r - z) / r); }
  o = vec4(n.xy * 0.5 + 0.5, 1.0 / (1.0 + 1.9 * s), 1.0);
}`;
  function derive(H, mips, w, h, cell) {
    const gl = SIM.gl.gl, src = gl.createTexture(), dst = gl.createTexture(), lv = Math.floor(Math.log2(Math.max(w, h))) + 1;
    if (!normP) normP = SIM.gl.program(SIM.gl.QUAD_VS, NORM, 'normals');
    gl.bindTexture(gl.TEXTURE_2D, src); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, H); SIM.gl.texParams(gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, dst); gl.texStorage2D(gl.TEXTURE_2D, lv, gl.RGB10_A2, w, h);
    SIM.gl.target(dst, w, h, () => { gl.useProgram(normP.p); SIM.gl.bind(0, src, normP.u.uH); SIM.gl.bind(1, mips, normP.u.uM); gl.uniform3f(normP.u.uC, cell, w, h); SIM.gl.fullTri(); });
    gl.deleteTexture(src); gl.bindTexture(gl.TEXTURE_2D, dst); gl.generateMipmap(gl.TEXTURE_2D); SIM.gl.texParams(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, true);
    return dst;
  }

  /* Sun shadows by pointer jumping: after pass k every cell knows the highest shadow line cast over it from the next
     2^k cells toward the sun. About ten passes reach far enough even near sunset. Heights travel in two 8-bit channels. */
  const PACK = `
vec2 enc(float h){ float v = clamp((h + 100.0) / 4300.0, 0.0, 1.0) * 65535.0, a = floor(v / 256.0); return vec2(a, floor(v - a * 256.0 + 0.5)) / 255.0; }
float dec(vec2 c){ return dot(floor(c * 255.0 + 0.5), vec2(256.0, 1.0)) / 65535.0 * 4300.0 - 100.0; }`;
  const SHA = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D uT; out vec4 o; ${PACK}
void main(){ o = vec4(enc(texelFetch(uT, ivec2(gl_FragCoord.xy), 0).r), 0.0, 1.0); }`;
  const SHB = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D uT; uniform vec4 uS; uniform vec2 uW; out vec4 o; ${PACK}
float S(ivec2 q){ return dec(texelFetch(uT, q, 0).rg); }
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy); float s = S(q); vec2 r = vec2(q) + uS.xy; ivec2 i = ivec2(floor(r + 1e-3)); vec2 f = max(r - vec2(i), 0.0);
  ivec2 j = i + (abs(uS.w) > 0.5 ? ivec2(0, 1) : ivec2(1, 0)); float t = abs(uS.w) > 0.5 ? f.y : f.x;
  if (i.x >= 0 && i.y >= 0 && j.x < int(uW.x) && j.y < int(uW.y)) s = max(s, mix(S(i), S(j), t) - uS.z);
  o = vec4(enc(s), 0.0, 1.0);
}`;
  const SHC = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D uT, uH; uniform vec2 uS; out vec4 o; ${PACK}
void main(){ ivec2 q = ivec2(gl_FragCoord.xy); float d = dec(texelFetch(uT, q, 0).rg) - texelFetch(uH, q, 0).r; o = vec4(1.0 - smoothstep(uS.x, uS.x + uS.y, d)); }`;
  function shadow(g) {
    const gl = SIM.gl.gl, B = SIM.gl, w = g.w, h = g.h, d = SIM.sky.dir, el = Math.max(SIM.sky.litEl, 0.028);
    if (!shA) { shA = B.program(B.QUAD_VS, SHA, 'shadow a'); shB = B.program(B.QUAD_VS, SHB, 'shadow b'); shC = B.program(B.QUAD_VS, SHC, 'shadow c'); }
    const mk = (f) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); B.texParams(gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE); return t; };
    if (!g.shade) { g.shade = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, g.shade); gl.texStorage2D(gl.TEXTURE_2D, 6, gl.R8, w, h); B.texParams(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); }
    let a = mk(gl.RG8), b = mk(gl.RG8);
    B.target(a, w, h, () => { gl.useProgram(shA.p); B.bind(0, g.tex, shA.u.uT); B.fullTri(); });
    const L = Math.hypot(d[0], d[1]) || 1, ux = d[0] / L, uy = d[1] / L, mj = Math.max(Math.abs(ux), Math.abs(uy)), sx = ux / mj, sy = uy / mj, xMajor = Math.abs(ux) >= Math.abs(uy);
    const drop = g.cell * Math.hypot(sx, sy) * Math.tan(el), passes = Math.min(11, Math.ceil(Math.log2(3700 / drop + 1)));
    for (let k = 0; k < passes; k++) {
      const m = 1 << k;
      B.target(b, w, h, () => { gl.useProgram(shB.p); B.bind(0, a, shB.u.uT); gl.uniform4f(shB.u.uS, sx * m, sy * m, drop * m, xMajor ? 1 : 0); gl.uniform2f(shB.u.uW, w, h); B.fullTri(); });
      const t = a; a = b; b = t;
    }
    B.target(g.shade, w, h, () => { gl.useProgram(shC.p); B.bind(0, a, shC.u.uT); B.bind(1, g.tex, shC.u.uH); gl.uniform2f(shC.u.uS, 1.5, 4 + g.cell * 0.5 * Math.tan(el)); B.fullTri(); });
    gl.deleteTexture(a); gl.deleteTexture(b); gl.bindTexture(gl.TEXTURE_2D, g.shade); gl.generateMipmap(gl.TEXTURE_2D);
    g.sun = SIM.sky.dir.slice();
  }
  const moved = (g) => !g.sun || V3.dot(g.sun, SIM.sky.dir) < 0.99995;

  /* ---------------- setup ---------------- */
  function heightLayer(d, levels) {
    const tex = SIM.gl.heightTex(d.H, d.w, d.h, levels);
    return { tex, w: d.w, h: d.h, cell: d.cell, g: new Float32Array([d.x0, d.y0, 1 / (d.w * d.cell), 1 / (d.h * d.cell)]), box: d.box ? new Float32Array(d.box) : null, norm: derive(d.H, tex, d.w, d.h, d.cell), shade: null, sun: null };
  }
  const gridOf = (m) => new Float32Array([m.x0, m.y0, 1 / (m.w * m.cell), 1 / (m.h * m.cell)]);
  const boxOf = (m, k) => { const e = (k || 1.5) * m.cell; return new Float32Array([m.x0 + e, m.y0 + e, m.x0 + m.w * m.cell - e, m.y0 + m.h * m.cell - e]); };

  T.init = (S) => {
    const gl = SIM.gl.gl, D = SIM.data, b = D.base, K = SIM.here.look;
    photo = SIM.gl.program(VS, PHOTO(K), 'terrain photo'); chart = SIM.gl.program(VS, CHART(K), 'terrain chart');
    // one tile: a 32 x 32 grid with a skirt that hides the joints between tiles of different size
    const v = [], ix = [], M = N + 1;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) v.push(i / N, j / N, 0);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * M + i, c = a + M; if ((i + j) & 1) ix.push(a, a + 1, c + 1, a, c + 1, c); else ix.push(a, a + 1, c, a + 1, c + 1, c); }
    const rim = []; for (let i = 0; i < N; i++) rim.push([i, 0]); for (let j = 0; j < N; j++) rim.push([N, j]); for (let i = N; i > 0; i--) rim.push([i, N]); for (let j = N; j > 0; j--) rim.push([0, j]);
    const s0 = v.length / 3; for (const [i, j] of rim) v.push(i / N, j / N, 1);
    for (let r = 0; r < rim.length; r++) { const q = (r + 1) % rim.length, a = rim[r][1] * M + rim[r][0], c = rim[q][1] * M + rim[q][0]; ix.push(a, s0 + r, c, c, s0 + r, s0 + q); }
    nIdx = ix.length; vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    SIM.gl.buffer(new Float32Array(v)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    ib = SIM.gl.buffer(inst, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    SIM.gl.buffer(new Uint16Array(ix), gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);

    white1 = SIM.gl.byteTex(new Uint8Array([255, 255, 255, 255]), 1, 1, 4);
    grey1 = SIM.gl.byteTex(new Uint8Array([128, 128, 128, 255]), 1, 1, 4);
    grey3 = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, grey3); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 5, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 0, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 0, 128, 128, 128, 128, 128])); SIM.gl.texParams(gl.TEXTURE_2D_ARRAY, gl.NEAREST, gl.NEAREST, gl.REPEAT);
    S.lay = { base: heightLayer(b, 6) };
    S.texHB = S.lay.base.tex; S.gb = S.lay.base.g;
    const c = SIM.data.world.terrain.col.st;
    S.bounds = new Float32Array([Math.max(b.x0, c.x0), Math.max(b.y0, c.y0), Math.min(b.x0 + b.w * b.cell, c.x0 + c.w * c.cell), Math.min(b.y0 + b.h * b.cell, c.y0 + c.h * c.cell)]);
    S.inset = { h: null, hw: 0 };
    S.col = {}; S.pair = [null, null]; S.pairW = [0, 0];
    // block minima and maxima for culling
    const B = 8, bw = Math.ceil(b.w / B), bh = Math.ceil(b.h / B), mn = new Float32Array(bw * bh).fill(1e9), mx = new Float32Array(bw * bh).fill(-1e9);
    for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) { const h = b.H[j * b.w + i], k = (j / B | 0) * bw + (i / B | 0); if (h < mn[k]) mn[k] = h; if (h > mx[k]) mx[k] = h; }
    rng = [{ w: bw, h: bh, s: B * b.cell, mn, mx }];
    while (rng[rng.length - 1].w > 2) {
      const p = rng[rng.length - 1], w = Math.ceil(p.w / 2), h = Math.ceil(p.h / 2), a = new Float32Array(w * h).fill(1e9), z = new Float32Array(w * h).fill(-1e9);
      for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) { const k = (j >> 1) * w + (i >> 1), q = j * p.w + i; a[k] = Math.min(a[k], p.mn[q]); z[k] = Math.max(z[k], p.mx[q]); }
      rng.push({ w, h, s: p.s * 2, mn: a, mx: z });
    }
  };
  T.white = () => white1;
  T.addInset = (S, name) => { S.lay[name] = Object.assign(heightLayer(SIM.data[name], 5), { name }); };
  /* Let go of a region's textures. Called only when it is neither shown nor near. */
  T.drop = (S, name) => {
    const gl = SIM.gl.gl, l = S.lay[name], c = S.col[name], del = (t) => { if (t) gl.deleteTexture(t); };
    if (l) { del(l.tex); del(l.norm); del(l.shade); if (l.water) del(l.water.tex); delete S.lay[name]; } if (c) { del(c.tex); delete S.col[name]; }
  };
  T.inUse = (S, name) => (S.inset.h && S.inset.h.name === name) || S.pair.some((c) => c && c.name === name);
  T.addColour = (S, name, bitmap) => { const m = SIM.data.world.terrain.col[name]; S.col[name] = { tex: name === SIM.here.aerial ? SIM.photos.pack(bitmap) : SIM.gl.photoTex(bitmap), g: gridOf(m), box: boxOf(m), born: performance.now(), name }; if (bitmap.close) bitmap.close(); };
  T.addLand = (S, name, rgba, m) => { S['k_' + name] = { tex: SIM.gl.byteTex(rgba, m.w, m.h, 4), g: gridOf(m), box: boxOf(m) }; };
  T.addWater = (S, name, bytes, m) => { S.lay[name].water = { tex: SIM.gl.byteTex(bytes, m.w, m.h, 1), g: gridOf(m) }; };

  /* Which fine layers matter for this view. Changes fade over a third of a second. */
  const away = (b, x, y) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));
  T.choose = (S, x, y, dt) => {
    let best = null, bd = 90e3;
    for (const n in S.lay) { const l = S.lay[n]; if (n === 'base') continue; const d = away(l.box, x, y); if (d < bd) { bd = d; best = l; } }
    const I = S.inset, k = dt * 3.2;
    if (I.h !== best) { I.hw -= k; if (I.hw <= 0 || !I.h) { I.h = best; I.hw = 0; } } else I.hw = Math.min(1, I.hw + k);
    I.hw = clamp(I.hw, 0, 1);
    const shot = SIM.here.aerial, near = Object.values(S.col).filter((c) => c.name !== 'st' && c.name !== shot).map((c) => [away(c.box, x, y), c]).sort((a, b) => a[0] - b[0]).slice(0, 2).map((a) => a[1]);
    for (let i = 0; i < 2; i++) if (S.pair[i] && !near.includes(S.pair[i])) { S.pairW[i] -= k; if (S.pairW[i] <= 0) { S.pair[i] = null; S.pairW[i] = 0; } }
    for (const c of near) if (!S.pair.includes(c)) { const i = S.pair.indexOf(null); if (i >= 0) { S.pair[i] = c; S.pairW[i] = 0; } }
    for (let i = 0; i < 2; i++) if (S.pair[i] && near.includes(S.pair[i])) S.pairW[i] = Math.min(1, S.pairW[i] + k);
    if (S.col[shot]) S.col[shot].w = Math.min(1, (S.col[shot].w || 0) + k);
  };
  /* Keep the shadow maps in step with the sun. One map per frame at most, so a moving sun stays smooth. */
  T.shade = (S, force) => {
    if (SIM.sky.litEl < -0.02 || S.look !== 'photo') return;
    for (const l of [S.inset.h, S.lay.base]) if (l && moved(l)) { shadow(l); if (!force) return; }
  };

  function range(x, y, s) {
    const b = SIM.data.base;
    if (x < b.x0 || y < b.y0 || x + s > b.x0 + b.w * b.cell || y + s > b.y0 + b.h * b.cell) return SIM.here.look.outside;
    const L = rng[clamp(Math.ceil(Math.log2(s / rng[0].s)), 0, rng.length - 1)], i0 = Math.floor((x - b.x0) / L.s), j0 = Math.floor((y - b.y0) / L.s), i1 = Math.min(L.w - 1, Math.floor((x + s - b.x0) / L.s)), j1 = Math.min(L.h - 1, Math.floor((y + s - b.y0) / L.s));
    let a = 1e9, z = -1e9;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * L.w + i; if (L.mn[k] < a) a = L.mn[k]; if (L.mx[k] > z) z = L.mx[k]; }
    return [a - 40, z + 40];
  }
  function select(S) {
    const m = S.vp, P = [], [ex, ey, ez] = S.eye, zs = S.zs, R = S.q.lod, ib = S.inset.h ? S.inset.h.box : null, up = S.focus[2] / zs, fine = S.far ? 1 : up < 160 ? 0.125 : up < 420 ? 0.25 : 1; nInst = 0;   // near the ground the mesh is finer close by, so that ramps and buildings sit on it
    for (const [r, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) P.push([m[3] + s * m[r], m[7] + s * m[4 + r], m[11] + s * m[8 + r], m[15] + s * m[12 + r]]);
    const visit = (x, y, s) => {
      const h = range(x, y, s), z0 = h[0] * zs - s * 0.03, z1 = h[1] * zs;
      for (const p of P) if (p[0] * (p[0] > 0 ? x + s : x) + p[1] * (p[1] > 0 ? y + s : y) + p[2] * (p[2] > 0 ? z1 : z0) + p[3] < 0) return;
      const dx = Math.max(x - ex, 0, ex - x - s), dy = Math.max(y - ey, 0, ey - y - s), dz = Math.max(z0 - ez, 0, ez - z1), d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const base = ib && x < ib[2] && x + s > ib[0] && y < ib[3] && y + s > ib[1] ? 2000 : 4000;
      if (s > base * fine && d < s * R * (s > base ? 1 : 0.5)) {
        const k = s / 2, a = ex > x + k ? 1 : 0, b = ey > y + k ? 1 : 0;
        visit(x + a * k, y + b * k, k); visit(x + (1 - a) * k, y + b * k, k); visit(x + a * k, y + (1 - b) * k, k); visit(x + (1 - a) * k, y + (1 - b) * k, k);
      } else if (nInst < MAXT) { inst[nInst * 3] = x; inst[nInst * 3 + 1] = y; inst[nInst * 3 + 2] = s; nInst++; }
    };
    const B = S.bounds, s = 256e3, cx = (B[0] + B[2]) / 2, cy = (B[1] + B[3]) / 2, roots = [];
    for (let j = -2; j < 2; j++) for (let i = -2; i < 2; i++) roots.push([cx + i * s, cy + j * s]);
    roots.sort((a, b) => Math.hypot(a[0] + s / 2 - ex, a[1] + s / 2 - ey) - Math.hypot(b[0] + s / 2 - ex, b[1] + s / 2 - ey));
    for (const r of roots) visit(r[0], r[1], s);
    T.tiles = nInst;
  }

  const none = new Float32Array([1e9, 1e9, 1e9 + 1, 1e9 + 1]), noneG = new Float32Array([0, 0, 1e-9, 1e-9]);
  T.draw = (S) => {
    const gl = SIM.gl.gl, G = SIM.gl, isPhoto = S.look === 'photo', pr = isPhoto ? photo : chart, u = pr.u, I = S.inset.h, base = S.lay.base;
    select(S); if (!nInst) return;
    G.setCommon(pr, S);
    G.bind(3, base.norm, u.uNB); G.bind(4, I ? I.norm : base.norm, u.uNI);
    G.bind(5, S.k_st ? S.k_st.tex : grey1, u.uKA); G.bind(6, S.k_home ? S.k_home.tex : grey1, u.uKP); G.bind(7, I && I.water ? I.water.tex : grey1, u.uWI);
    gl.uniform4fv(u.uKAg, S.k_st ? S.k_st.g : noneG); gl.uniform4fv(u.uKPg, S.k_home ? S.k_home.g : noneG); gl.uniform4fv(u.uKPb, S.k_home ? S.k_home.box : none); gl.uniform4fv(u.uWIg, I && I.water ? I.water.g : noneG);
    if (!T.snow) T.snow = G.byteTex(new Uint8Array([0]), 1, 1, 1); { const w = SIM.wx.snow; if (w.map && !w.tex) w.tex = G.byteTex(w.map, w.w, w.h, 1); G.bind(16, w.tex || T.snow, u.uSnT); }
    gl.uniform2f(u.uKs, S.k_home ? 1 : 0, I && I.water ? 1 : 0); gl.uniform2f(u.uOpt, S.opts.contours[S.look] ? 1 : 0, S.det3 ? S.q.pattern : 0);
    if (isPhoto) {
      const [a, b] = S.pair, A = S.col.st, C = SIM.clouds;
      G.bind(8, A.tex, u.uCA); G.bind(9, a ? a.tex : grey1, u.uC1); G.bind(10, b ? b.tex : grey1, u.uC2); SIM.photos.uniforms(pr, 11);
      gl.uniform4fv(u.uCAg, A.g); gl.uniform4fv(u.uC1g, a ? a.g : noneG); gl.uniform4fv(u.uC2g, b ? b.g : noneG);
      gl.uniform4fv(u.uC1b, a ? a.box : none); gl.uniform4fv(u.uC2b, b ? b.box : none); gl.uniform2f(u.uCs, S.pairW[0], S.pairW[1]);
      G.bind(12, base.shade || white1, u.uSB); G.bind(13, I && I.shade ? I.shade : base.shade || white1, u.uSI);
      G.bind(14, S.det3 || grey3, u.uPat3, gl.TEXTURE_2D_ARRAY); G.bind(15, C.cover(), u.uCov);
      gl.uniform4f(u.uCl, C.shade(), C.base(), C.drift[0], C.drift[1]); gl.uniform4f(u.uMisc, S.survey[0], S.survey[1], SIM.sky.night, (SIM.sim ? SIM.sim.time : 0) % 3600); gl.uniform2f(u.uRot, S.rot[0], S.rot[1]); gl.uniform1f(u.uLit, Math.max(1, SIM.streets.reach));
    }
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst.subarray(0, nInst * 3));
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.drawElementsInstanced(gl.TRIANGLES, nIdx, gl.UNSIGNED_SHORT, 0, nInst);
    gl.bindVertexArray(null);
  };
  return T;
})();
