'use strict';
/* Two generic batched renderers used by everything that is not terrain:
   SIM.lines - screen-space thick polylines (solid or dashed), optionally draped on the terrain.
   SIM.surf  - flat-coloured surfaces (airspace floors, ceilings and walls, runways), optionally terrain-relative. */

SIM.lines = (() => {
  const L = {};
  let prog, vao, vbo, ibo, verts = [], idx = [], nSeg = 0, dirty = true;

  const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aA;   // x, y, z, ref (1 = z is height above terrain)
layout(location=1) in vec4 aB;
layout(location=2) in vec4 aP;   // side (-1 | 1), end (0 | 1), distance at A, distance at B
uniform mat4 uVP; uniform vec2 uView; uniform float uWidth, uCase, uBias;
${SIM.gl.COMMON}${SIM.gl.RTE}
out float vD; out vec3 vWP; out vec2 vSide;   // vSide: (offset * w, w), so the fragment shader can undo perspective
vec3 wpos(vec4 a){ float z = a.w > 0.5 ? terrainH(a.xy) + a.z : a.z; return vec3(a.xy, z * uZS); }
void main(){
  vec3 A = wpos(aA), B = wpos(aB);
  vec4 ca = toClip(uVP, A), cb = toClip(uVP, B);
  float dA = aP.z, dB = aP.w;
  float nearW = uNear * 1.02;
  if (ca.w < nearW && cb.w < nearW) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vD = 0.0; vWP = A; vSide = vec2(0.0, 1.0); return; }
  if (ca.w < nearW) { float t = (nearW - ca.w) / (cb.w - ca.w); ca = mix(ca, cb, t); A = mix(A, B, t); dA = mix(dA, dB, t); }
  else if (cb.w < nearW) { float t = (nearW - cb.w) / (ca.w - cb.w); cb = mix(cb, ca, t); B = mix(B, A, t); dB = mix(dB, dA, t); }
  vec2 sa = ca.xy / ca.w * uView * 0.5, sb = cb.xy / cb.w * uView * 0.5;
  vec2 d = sb - sa; float len = length(d); d = len > 1e-3 ? d / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-d.y, d.x);
  bool atA = aP.y < 0.5;
  vec4 c = atA ? ca : cb;
  float hw = uWidth * 0.5 + uCase + 1.0;
  c.xy += nrm * aP.x * hw / (uView * 0.5) * c.w;
  nudge(c, uBias); gl_Position = c;
  vD = atA ? dA : dB; vWP = atA ? A : B; vSide = vec2(aP.x * hw * c.w, c.w);
}`;
  const FS = `#version 300 es
precision highp float;
${SIM.gl.FOG}
uniform vec4 uColor; uniform vec3 uDash; uniform float uWidth, uCase, uFar, uDet;
in float vD; in vec3 vWP; in vec2 vSide;
out vec4 o;
void main(){
  // the across-line coordinate is defined in screen pixels, so it has to vary linearly on screen, not in depth
  float off = abs(vSide.x / vSide.y), core = clamp(uWidth * 0.5 + 0.5 - off, 0.0, 1.0), rim = uCase > 0.0 ? clamp((uWidth * 0.5 + uCase + 0.5 - off) / (uCase + 0.5), 0.0, 1.0) * 0.62 : 0.0;
  float a = uColor.a * max(core, rim); vec3 ink = mix(vec3(1.0), uColor.rgb, uCase > 0.0 ? core / max(max(core, rim), 1e-3) : 1.0);
  if (uDash.x > 0.0) {
    float f = fract(vD / uDash.x), fw = fwidth(vD) / uDash.x;
    float on = smoothstep(0.0, fw, f) * (1.0 - smoothstep(uDash.y, uDash.y + fw, f));
    a *= mix(on, uDash.y, clamp(fw * 2.5 - 0.5, 0.0, 1.0));
  }
  float dist = distance(vWP, uEye);
  if (uFar > 0.0) a *= 1.0 - smoothstep(uFar * 0.6, uFar, dist);
  else a *= 1.0 - 0.5 * smoothstep(2.0 * uDet, 6.0 * uDet, dist);
  if (a < 0.004) discard;
  o = vec4(haze(ink, vWP), a);
}`;

  /* Add a polyline. pts: flat [x, y, z, ref, ...]. Returns {start, count} in indices. maxSeg subdivides long
     segments so draped lines follow the ground. */
  L.add = (pts, closed, maxSeg) => {
    const start = idx.length, n = pts.length / 4;
    let dist = 0;
    const seg = (ax, ay, az, ar, bx, by, bz, br) => {
      const len = Math.hypot(bx - ax, by - ay, (ar > 0.5 || br > 0.5) ? 0 : bz - az);
      const parts = maxSeg ? Math.max(1, Math.ceil(len / maxSeg)) : 1;
      for (let s = 0; s < parts; s++) {
        const t0 = s / parts, t1 = (s + 1) / parts;
        const x0 = ax + (bx - ax) * t0, y0 = ay + (by - ay) * t0, z0 = az + (bz - az) * t0;
        const x1 = ax + (bx - ax) * t1, y1 = ay + (by - ay) * t1, z1 = az + (bz - az) * t1;
        const d0 = dist + len * t0, d1 = dist + len * t1, v = nSeg * 4;
        for (let k = 0; k < 4; k++) verts.push(x0, y0, z0, ar, x1, y1, z1, br, (k & 1) ? 1 : -1, k >> 1, d0, d1);
        idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        nSeg++;
      }
      dist += len;
    };
    for (let i = 0; i < n - 1; i++) seg(pts[i * 4], pts[i * 4 + 1], pts[i * 4 + 2], pts[i * 4 + 3], pts[i * 4 + 4], pts[i * 4 + 5], pts[i * 4 + 6], pts[i * 4 + 7]);
    if (closed && n > 2) seg(pts[(n - 1) * 4], pts[(n - 1) * 4 + 1], pts[(n - 1) * 4 + 2], pts[(n - 1) * 4 + 3], pts[0], pts[1], pts[2], pts[3]);
    dirty = true;
    return { start, count: idx.length - start };
  };

  function upload() {
    const gl = SIM.gl.gl;
    if (!prog) prog = SIM.gl.program(VS, FS, 'lines');
    if (!vao) { vao = gl.createVertexArray(); vbo = gl.createBuffer(); ibo = gl.createBuffer(); }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    dirty = false;
  }

  L.begin = (S) => {
    const gl = SIM.gl.gl;
    if (dirty) upload();
    SIM.gl.setCommon(prog, S);
    gl.bindVertexArray(vao);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    L._dpr = S.dpr;
  };
  /* style: {col:[r,g,b], a, w (css px), casing (css px of pale edge), dash:[period_m, onFraction] | null, bias, far} */
  L.draw = (range, st) => {
    if (!range || !range.count) return;
    const gl = SIM.gl.gl, u = prog.u;
    gl.uniform4f(u.uColor, st.col[0], st.col[1], st.col[2], st.a === undefined ? 1 : st.a);
    gl.uniform1f(u.uWidth, st.w * L._dpr); gl.uniform1f(u.uCase, (st.casing || 0) * L._dpr);
    if (st.dash) gl.uniform3f(u.uDash, st.dash[0], st.dash[1], 1); else gl.uniform3f(u.uDash, 0, 1, 0);
    gl.uniform1f(u.uBias, st.bias || 0); gl.uniform1f(u.uFar, st.far || 0);
    gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_INT, range.start * 4);
  };
  L.end = () => { SIM.gl.gl.bindVertexArray(null); };
  return L;
})();

SIM.surf = (() => {
  const Sf = {};
  let prog, vao, vbo, ibo, verts = [], idx = [], nV = 0, dirty = true;

  const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aPos;    // x, y, z, ref
layout(location=1) in float aKind;  // 0 = floor, 1 = wall, 2 = ceiling
uniform mat4 uVP;
${SIM.gl.COMMON}${SIM.gl.RTE}
uniform vec4 uPat;
out vec3 vWP; out float vKind; out float vZft;
void main(){
  float z = aPos.w > 0.5 ? terrainH(aPos.xy) + aPos.z : aPos.z;
  vWP = vec3(aPos.xy, z * uZS); vZft = z / 0.3048; vKind = aKind;
  vec4 c = toClip(uVP, vWP);
  nudge(c, uPat.w); gl_Position = c;
}`;
  const FS = `#version 300 es
precision highp float;
${SIM.gl.FOG}
uniform vec4 uColor; uniform vec4 uPat;   // x: hatch, y: rungs/grid strength, z: opaque, w: depth bias
uniform float uDet;                       // distance inside which fine detail is worth drawing
uniform float uCap;                       // opacity of floors and ceilings (uColor.a is the wall opacity)
in vec3 vWP; in float vKind; in float vZft;
out vec4 o;
float lineAA(float v, float w){ float fw = max(fwidth(v), 1e-6); return (1.0 - smoothstep(0.0, w * fw, abs(fract(v - 0.5) - 0.5))) * (1.0 - smoothstep(0.12, 0.42, fw)); }
void main(){
  bool wall = vKind > 0.5 && vKind < 1.5;
  float a = wall ? uColor.a : uCap; vec3 c = uColor.rgb;
  if (uPat.z < 0.5) {
    float d = distance(vWP, uEye);
    float nearK = 1.0 - smoothstep(0.5 * uDet, 1.4 * uDet, d);
    float midK = 1.0 - smoothstep(2.0 * uDet, 5.0 * uDet, d);
    vec2 g = vWP.xy / 1852.0;                                  // one nautical mile per unit
    if (wall) {
      // walls: a rung every 500 ft, a heavier one every 1,000 ft, and a post wherever the 1 NM grid crosses
      float rung = 0.18 * lineAA(vZft / 500.0, 1.4) * nearK + 0.30 * lineAA(vZft / 1000.0, 2.2) * mix(0.3, 1.0, nearK) * midK;
      float post = 0.13 * max(lineAA(g.x, 1.3), lineAA(g.y, 1.3)) * nearK;
      a += uPat.y * (rung + post);
      if (uPat.x > 0.5) a += 0.10 * lineAA((vWP.x + vWP.y + vWP.z * 3.0) / 1100.0, 1.6) * midK;
    } else {
      // floors and ceilings: 1 NM squares, with 0.2 NM squares when you are close enough to need them
      float major = 0.16 * max(lineAA(g.x, 1.4), lineAA(g.y, 1.4)) * midK;
      float minor = 0.10 * max(lineAA(g.x * 5.0, 1.2), lineAA(g.y * 5.0, 1.2)) * (1.0 - smoothstep(0.14 * uDet, 0.42 * uDet, d));
      if (vKind > 1.5) { a *= 0.45; major *= 0.55; minor = 0.0; }   // ceilings stay light so the floors show through
      a += uPat.y * (major + minor);
      if (uPat.x > 0.5) a += 0.10 * lineAA((vWP.x + vWP.y) / 1100.0, 1.6) * midK;
    }
    a *= smoothstep(8.0, 90.0, d);
    a *= 1.0 - 0.55 * (1.0 - exp(-d / uVis));
  }
  o = vec4(haze(c, vWP), a);
}`;

  /* Add triangles. v: flat [x, y, z, ref, kind, ...]; tris: indices into v. Returns {start, count}. */
  Sf.add = (v, tris) => {
    const start = idx.length, base = nV;
    for (let i = 0; i < v.length; i++) verts.push(v[i]);
    nV += v.length / 5;
    for (let i = 0; i < tris.length; i++) idx.push(base + tris[i]);
    dirty = true;
    return { start, count: tris.length };
  };

  function upload() {
    const gl = SIM.gl.gl;
    if (!prog) prog = SIM.gl.program(VS, FS, 'surf');
    if (!vao) { vao = gl.createVertexArray(); vbo = gl.createBuffer(); ibo = gl.createBuffer(); }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    dirty = false;
  }

  Sf.begin = (S, opaque) => {
    const gl = SIM.gl.gl;
    if (dirty) upload();
    SIM.gl.setCommon(prog, S);
    gl.bindVertexArray(vao);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    if (opaque) { gl.disable(gl.BLEND); gl.depthMask(true); }
    else { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
  };
  /* st: {col, a (walls), cap (floors and ceilings, defaults to a), hatch, grid, opaque, bias} */
  Sf.draw = (range, st) => {
    if (!range || !range.count) return;
    const gl = SIM.gl.gl, u = prog.u;
    gl.uniform4f(u.uColor, st.col[0], st.col[1], st.col[2], st.a);
    gl.uniform1f(u.uCap, st.cap === undefined ? st.a : st.cap);
    gl.uniform4f(u.uPat, st.hatch ? 1 : 0, st.grid === undefined ? 1 : st.grid, st.opaque ? 1 : 0, st.bias || 0);
    gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_INT, range.start * 4);
  };
  Sf.end = () => { SIM.gl.gl.bindVertexArray(null); };
  return Sf;
})();
