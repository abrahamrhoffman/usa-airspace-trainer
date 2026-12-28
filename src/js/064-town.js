'use strict';
/* Houses, stores, barns and trees standing up out of the close-up patterns, so the ground has depth when you fly low.
   They share the patterns' layout: SIM.detail records what it paints on one square mile, and that mile is repeated
   (turned and mirrored) over the real survey grid wherever the land map says there is town, woods or farmland. */
SIM.town = (() => {
  const W = { n: 0 }, M = 1609.344, C = 8; let P, sets = null;

  const VS = (K) => `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec4 aV;   // unit shape: across, along (-1..1), level (0 ground, 1 eaves, 2 ridge), roof flag
layout(location=1) in vec3 aN;
layout(location=2) in vec4 aP;   // centre in the mile, half width, half depth (metres)
layout(location=3) in vec4 aQ;   // height of walls, rise of roof, turned, seed
layout(location=4) in vec3 aC;   // tint against the ground colour
uniform mat4 uVP; ${SIM.gl.COMMON}${SIM.gl.RTE}${SIM.gl.MILE}${SIM.gl.SEASON}${SIM.gl.PHOTO}
uniform vec2 uId, uSurvey, uRot; uniform vec4 uFade; uniform vec2 uNeed;   // mile, survey origin and direction; fade start, fade end, tree flag, land type; land share where they start and finish growing
uniform sampler2D uKA, uKP, uCA, uC1, uC2; uniform vec4 uKAg, uKPg, uKPb, uCAg, uC1g, uC2g, uC1b, uC2b; uniform vec2 uCs; uniform float uKs; uniform vec4 uReal; uniform sampler2D uWI; uniform vec4 uWIg; uniform float uWs;
out vec3 vWP, vN, vC; out vec4 vE; flat out float vBare;
vec3 toLinV(vec3 c){ return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
void main(){
  vec2 t = aP.xy, l = aV.xy * aP.zw; vec3 n = aN; float rise = aQ.y;
  if (aV.w > 0.5 && uFade.z < 0.5) n = rise < 0.05 ? vec3(0.0, 0.0, 1.0) : abs(aN.x) > 0.5 ? normalize(vec3(aN.x * rise, 0.0, 0.64 * aP.z)) : normalize(vec3(0.0, aN.y * rise, aP.w));
  if (aQ.z > 0.5) { l = vec2(-l.y, l.x); n.xy = vec2(-n.y, n.x); }
  uint b = mileBits(uId); if ((b & 4u) != 0u) { t = t.yx; l = l.yx; n.xy = n.yx; } if ((b & 2u) != 0u) { t.y = ${M.toFixed(3)} - t.y; l.y = -l.y; n.y = -n.y; } if ((b & 1u) != 0u) { t.x = ${M.toFixed(3)} - t.x; l.x = -l.x; n.x = -n.x; }
  mat2 R = mat2(uRot.x, uRot.y, -uRot.y, uRot.x); l = R * l; n.xy = R * n.xy;
  vec2 q = uSurvey + R * (uId * ${M.toFixed(3)} + t); float d = distance(vec3(q, 0.0), vec3(uEye.xy, 0.0));
  vec4 k = textureLod(uKA, (q - uKAg.xy) * uKAg.zw, 0.0); k.rgb = mix(k.rgb, textureLod(uKP, (q - uKPg.xy) * uKPg.zw, 0.0).rgb, boxW(q, uKPb, 2500.0) * uKs);
  k.a = mix(k.a, textureLod(uWI, (q - uWIg.xy) * uWIg.zw, 0.0).r, insetW(q) * uWs);
  float share = uFade.w < 0.5 ? k.r * (1.0 - smoothstep(0.45, 0.6, k.b)) : uFade.w < 1.5 ? k.g * (1.0 - smoothstep(0.30, 0.55, k.r)) : k.b * (1.0 - smoothstep(0.35, 0.7, k.g)) * (1.0 - smoothstep(0.15, 0.40, k.r));
  ${K.glsl.grove || ''}
  float up = smoothstep(uNeed.x, uNeed.y, share + (aQ.w - 0.5) * 0.10) * (1.0 - smoothstep(uFade.x, uFade.y, d)) * step(k.a, 0.494) * (1.0 - step(0.02, photoW(q))) * step(uReal.z, distance(q, uReal.xy));   // none where an aerial photograph shows the real thing, or real buildings stand
  if (up < 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vWP = vec3(0.0); vN = vec3(0.0, 0.0, 1.0); vC = vec3(0.0); vE = vec4(0.0); vBare = 0.0; return; }
  vec3 c = textureLod(uCA, (q - uCAg.xy) * uCAg.zw, 0.0).rgb; c = mix(c, textureLod(uC1, (q - uC1g.xy) * uC1g.zw, 0.0).rgb, boxW(q, uC1b, 2600.0) * uCs.x); c = mix(c, textureLod(uC2, (q - uC2g.xy) * uC2g.zw, 0.0).rgb, boxW(q, uC2b, 2600.0) * uCs.y);
  vBare = uFade.z * uSn.x * (1.0 - evergreen(c)); c = season(c, uFade.z, aQ.w);
  vC = toLinV(clamp(mix(c, vec3(dot(c, vec3(0.30, 0.59, 0.11))), 0.25) * mix(aC, vec3(1.02, 0.96, 0.90) * 0.86, vBare) * (aV.w > 0.5 ? 1.0 : 1.12), 0.0, 1.0)) * vec3(0.450, 0.474, 0.455);
  float hG = terrainH(q); if (uFade.w > 0.5 && uFade.w < 1.5) up *= ${K.glsl.grow};
  float h = uFade.z > 0.5 ? aV.z * aQ.x : aV.z < 0.5 ? -1.0 : aV.z < 1.5 ? aQ.x : aQ.x + rise;
  vWP = vec3(q + l * (uFade.z > 0.5 ? up : 1.0), (hG + h * up) * uZS); vN = n; vE = vec4(aV.w, aQ.w, h, abs(aN.x) > 0.5 ? aV.y * aP.w : aV.x * aP.z); gl_Position = toClip(uVP, vWP);
}`;
  const FS = `#version 300 es
precision highp float;
${SIM.gl.COMMON}${SIM.gl.AIR}${SIM.field.LIT}${SIM.gl.SEASON}
uniform vec3 uEye; uniform float uNight, uLeaf, uStreet; in vec3 vWP, vN, vC; in vec4 vE; flat in float vBare; out vec4 o;   // vE: roof or leaf flag, seed, height, distance along the wall
void main(){
  if (vBare > 0.02) {   // bare branches: lines that climb around the crown close by, a haze of twigs from farther off
    float a = atan(vN.y, vN.x) * 0.159155, z = vE.z, s = vE.y, q = min(min(abs(fract(a * 7.0 + z * 0.31 + s * 7.0) - 0.5), abs(fract(a * 11.0 - z * 0.47 + s * 3.0) - 0.5)), abs(fract(a * 5.0 + z * 1.15 + s) - 0.5) * 1.5), fw = fwidth(z) * 0.5 + 0.02;
    float twig = mix(1.0 - smoothstep(0.07, 0.07 + fw, q), 0.42, smoothstep(0.10, 0.55, fw)); if (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + s * 40.0) * 43758.547) > mix(1.0, twig + 0.10, vBare)) discard;
  }
  vec3 n = normalize(vN), alb = uSn.z > 0.01 ? snowy(vC, uSn.z * mix(1.0, 0.45, uLeaf), vE.y, 0.0, vE.x < 0.5 ? 0.0 : n.z + 0.25) : vC; float nl = max(dot(n, uSunD), 0.0) * sunAt(vWP.xy), ao = mix(0.55, 1.0, smoothstep(0.0, 4.0, vE.z));
  float wrap = max((dot(n, uSunD) + 0.55) / 1.55, 0.0) * sunAt(vWP.xy);                      // leaves let light through, so a crown's far side is green, not black
  vec3 v = normalize(uEye - vWP); wrap += 0.35 * pow(max(dot(-v, uSunD), 0.0), 4.0) * sunAt(vWP.xy);
  vec3 L = alb * (uSunE * mix(nl, wrap * 0.92, uLeaf) + (uAmbU * (0.5 + 0.5 * n.z) + uAmbD * (0.5 - 0.5 * n.z)) * mix(ao, 0.72 + 0.28 * ao, uLeaf)) / PI;
  L += alb * vec3(1.0, 0.78, 0.54) * uStreet * (0.55 + 0.45 * abs(n.z)) * mix(1.0, 0.45, smoothstep(2.0, 9.0, vE.z)) * 0.42 / uAirM.w;   // street light on walls and leaves
  if (vE.x < 0.5) {                                                                    // windows: dark glass by day, some of them lit after sunset
    vec2 g = vec2(vE.w / 3.1 + 0.5, vE.z / 2.7), f = fract(g); float fw = max(fwidth(g.x), fwidth(g.y)), vis = 1.0 - smoothstep(0.3, 0.9, fw), w = mix(0.16, step(0.28, f.x) * step(f.x, 0.72) * step(0.36, f.y) * step(f.y, 0.80), vis) * step(0.0, vE.z);
    L *= 1.0 - 0.62 * w; float r = fract(sin(dot(floor(g), vec2(12.99, 78.23)) + vE.y * 91.0) * 43758.55); L += vec3(1.0, 0.68, 0.36) * w * mix(0.45, step(0.55, r) * (0.5 + r), vis) * uNight * 0.34 / uAirM.w;
  }
  o = vec4(finish(aerial(L, vWP, uEye, uZS)), 1.0);
}`;

  /* Unit shapes: a hipped-roof house (flat when the rise is zero) and a rounded crown for trees. */
  const house = () => {
    const V = [], f = (P, n, r) => { for (const i of P.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) V.push(...P[i], r, ...n); }, k = 0.36;
    f([[-1, -1, 0], [1, -1, 0], [1, -1, 1], [-1, -1, 1]], [0, -1, 0], 0); f([[1, 1, 0], [-1, 1, 0], [-1, 1, 1], [1, 1, 1]], [0, 1, 0], 0); f([[1, -1, 0], [1, 1, 0], [1, 1, 1], [1, -1, 1]], [1, 0, 0], 0); f([[-1, 1, 0], [-1, -1, 0], [-1, -1, 1], [-1, 1, 1]], [-1, 0, 0], 0);
    f([[-1, -1, 1], [1, -1, 1], [k, 0, 2], [-k, 0, 2]], [0, -1, 0], 1); f([[1, 1, 1], [-1, 1, 1], [-k, 0, 2], [k, 0, 2]], [0, 1, 0], 1); f([[1, -1, 1], [1, 1, 1], [k, 0, 2]], [1, 0, 0], 1); f([[-1, 1, 1], [-1, -1, 1], [-k, 0, 2]], [-1, 0, 0], 1);
    return new Float32Array(V);
  };
  const crown = () => {
    const V = [], N = 6, v = (r, z, a) => { const c = Math.cos(a), s = Math.sin(a); V.push(c * r, s * r, z, 1, ...V3.norm([c * r, s * r, (z - 0.5) * 1.4])); };
    for (let i = 0; i < N; i++) { const a = i / N * 6.28318, b = (i + 1) / N * 6.28318; v(0, 1, 0); v(0.78, 0.78, a); v(0.78, 0.78, b); v(0.78, 0.78, a); v(1, 0.42, a); v(1, 0.42, b); v(0.78, 0.78, a); v(1, 0.42, b); v(0.78, 0.78, b); v(1, 0.42, a); v(0.25, 0.02, a); v(1, 0.42, b); }
    return new Float32Array(V);
  };

  W.crown = crown;
  /* items: [x, y, half width, half depth, wall height, roof rise, turned, seed, r, g, b] for one square mile. */
  W.init = (houses, trees, woods, barns, rows) => {
    const gl = SIM.gl.gl, G = SIM.gl; P = G.program(VS(SIM.here.look), FS, 'town');
    const pack = (L, shape) => {
      const at = (o) => Math.min(C - 1, o[1] / M * C | 0) * C + Math.min(C - 1, o[0] / M * C | 0), K = L.map((o) => [at(o), o]).sort((a, b) => a[0] - b[0]), d = new Float32Array(L.length * 11), off = new Uint32Array(C * C + 1); K.forEach(([c, o], i) => { d.set(o, i * 11); off[c + 1]++; }); for (let i = 0; i < C * C; i++) off[i + 1] += off[i];
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); G.buffer(shape); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
      const buf = G.buffer(d); for (const l of [2, 3, 4]) { gl.enableVertexAttribArray(l); gl.vertexAttribDivisor(l, 1); } gl.bindVertexArray(null); return { vao, buf, off, n: shape.length / 7 };
    };
    const H = house(), T = crown(); const mk = (L, shape, o) => Object.assign(pack(L, shape), o);
    // kind of thing, which land it needs, from what share of it, and how far out it is drawn
    const farm = SIM.here.look.farm || [0.40, 0.60]; sets = [mk(houses, H, { tree: 0, land: 0, need: [0.34, 0.52], far: 1 }), mk(trees, T, { tree: 1, land: 0, need: [0.34, 0.52], far: 0.72 }), mk(woods, T, { tree: 1, land: 1, need: [0.42, 0.62], far: 0.85, woods: true }), mk(barns, H, { tree: 0, land: 2, need: farm, far: 1 }), mk(rows, T, { tree: 1, land: 2, need: [farm[0] - 0.04, farm[1] - 0.04], far: 0.72 })];
  };

  const none = [1e9, 1e9, 1e9 + 1, 1e9 + 1], noneG = [0, 0, 1e-9, 1e-9];
  W.draw = (S) => {
    W.n = 0; if (!sets || S.look !== 'photo' || S.far || !S.k_st || !S.q.town) return; const R = S.q.town, agl = S.focus[2] / S.zs; if (agl > R * 0.8) return;
    const gl = SIM.gl.gl, G = SIM.gl, u = P.u, I = S.inset.h, [a, b] = S.pair, m = S.vp, ex = S.eye[0], ey = S.eye[1], gz = SIM.data.ground(ex, ey) * S.zs, w = SIM.terrain.white(), side = M / C, rad = side * 0.75, [cr, sr] = S.rot;
    G.setCommon(P, S); G.bind(3, S.lay.base.shade || w, u.uSB); G.bind(4, I && I.shade ? I.shade : S.lay.base.shade || w, u.uSI); G.bind(5, S.k_st.tex, u.uKA); G.bind(6, S.k_home ? S.k_home.tex : S.k_st.tex, u.uKP); G.bind(7, S.col.st.tex, u.uCA); G.bind(8, a ? a.tex : S.col.st.tex, u.uC1); G.bind(9, b ? b.tex : S.col.st.tex, u.uC2);
    gl.uniform4fv(u.uKAg, S.k_st.g); gl.uniform4fv(u.uKPg, S.k_home ? S.k_home.g : noneG); gl.uniform4fv(u.uKPb, S.k_home ? S.k_home.box : none); gl.uniform1f(u.uKs, S.k_home ? 1 : 0); gl.uniform4fv(u.uCAg, S.col.st.g); gl.uniform4fv(u.uC1g, a ? a.g : noneG); gl.uniform4fv(u.uC2g, b ? b.g : noneG); gl.uniform4fv(u.uC1b, a ? a.box : none); gl.uniform4fv(u.uC2b, b ? b.box : none);
    gl.uniform2f(u.uCs, S.pairW[0], S.pairW[1]); SIM.photos.uniforms(P); { const r = SIM.homes ? SIM.homes.ring() : null; gl.uniform4f(u.uReal, r ? r.x : 0, r ? r.y : 0, r ? r.r : 0, 0); } { const wt = I && I.water; G.bind(10, wt ? wt.tex : S.k_st.tex, u.uWI); gl.uniform4fv(u.uWIg, wt ? wt.g : noneG); gl.uniform1f(u.uWs, wt ? 1 : 0); } gl.uniform2f(u.uSurvey, S.survey[0], S.survey[1]); gl.uniform2f(u.uRot, cr, sr); 
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    // which 200 m squares are near and in view (four side planes of the view, as spheres)
    const planes = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([sx, sy]) => { const p = [0, 1, 2, 3].map((c) => m[c * 4 + 3] + sx * m[c * 4] + sy * m[c * 4 + 1]), L = Math.hypot(p[0], p[1], p[2]); return p.map((v) => v / L); });
    const seen = (x, y) => { for (const p of planes) if (p[0] * x + p[1] * y + p[2] * gz + p[3] < -rad - 30) return false; return true; };
    const dx = ex - S.survey[0], dy = ey - S.survey[1], eu = dx * cr + dy * sr, ev = -dx * sr + dy * cr, i0 = Math.floor((eu - R) / M), i1 = Math.floor((eu + R) / M), j0 = Math.floor((ev - R) / M), j1 = Math.floor((ev + R) / M);
    const grove = a && SIM.here.look.glsl.grove;   // trees are also placed by the picture itself, so the land map alone cannot rule a square out
    for (const set of sets) {
      if (set.woods && !S.q.woods) continue; const t = set.tree, far = R * set.far * (set.woods ? S.q.woods : 1), land = SIM.data.landAt; gl.uniform2f(u.uNeed, set.need[0], set.need[1]); gl.uniform1f(u.uNight, SIM.sky.night * (set.land === 2 ? 0.25 : 1)); gl.uniform1f(u.uLeaf, t); gl.uniform1f(u.uStreet, set.land ? 0 : SIM.sky.night); gl.bindVertexArray(set.vao); gl.bindBuffer(gl.ARRAY_BUFFER, set.buf); gl.uniform4f(u.uFade, far * 0.62, far, t, set.land);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const bits = G.mileBits(i, j); let run = -1, end = 0; const flush = () => { if (run < 0) return; const n = end - run; if (n > 0) { const o = run * 44; gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 44, o); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 44, o + 16); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 44, o + 32); gl.uniform2f(u.uId, i, j); gl.drawArraysInstanced(gl.TRIANGLES, 0, set.n, n); W.n += n; } run = -1; };
        for (let c = 0; c < C * C; c++) {
          let x = (c % C + 0.5) * side, y = ((c / C | 0) + 0.5) * side; if (bits & 4) [x, y] = [y, x]; if (bits & 2) y = M - y; if (bits & 1) x = M - x; x += i * M; y += j * M; [x, y] = [S.survey[0] + x * cr - y * sr, S.survey[1] + x * sr + y * cr];
          const ok = Math.hypot(x - ex, y - ey) < far + rad && (land(x, y, set.land) > 0.08 || (grove && set.woods && land(x, y, 0) < 0.93)) && seen(x, y); if (ok) { if (run < 0) run = set.off[c]; end = set.off[c + 1]; } else flush();
        }
        flush();
      }
    }
    gl.bindVertexArray(null);
  };
  return W;
})();
