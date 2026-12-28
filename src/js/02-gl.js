'use strict';
/* WebGL2 helpers and the GLSL shared by the 3D programs: terrain height lookup, eye-relative transform,
   atmosphere (sky lookup, aerial perspective, sun and cloud shadow) and the tone curve. */
SIM.gl = (() => {
  const G = { gl: null, caps: {} };

  G.init = (canvas) => {
    const small = Math.min(screen.width || 9999, screen.height || 9999) < 620;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true, stencil: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available in this browser');
    G.gl = gl;
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    G.caps = { small, an, aniso: an ? Math.min(small ? 4 : 8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 0, maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) };
    gl.getExtension('OES_texture_float_linear');
    return gl;
  };

  G.program = (vs, fs, name) => {
    const gl = G.gl;
    const mk = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        throw new Error('Shader ' + name + ': ' + log + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link ' + name + ': ' + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name); }
    return { p, u, name };
  };

  G.buffer = (data, target, usage) => {
    const gl = G.gl, b = gl.createBuffer(), t = target || gl.ARRAY_BUFFER;
    gl.bindBuffer(t, b); gl.bufferData(t, data, usage || gl.STATIC_DRAW);
    return b;
  };
  const params = (target, min, mag, wrap, aniso) => {
    const gl = G.gl;
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, mag);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
    if (aniso && G.caps.aniso > 1) gl.texParameterf(target, G.caps.an.TEXTURE_MAX_ANISOTROPY_EXT, G.caps.aniso);
  };
  /* Sun shadows on the ground: each pixel is darkened once, however many triangles or buildings overlap there. */
  G.once = (on) => { const gl = G.gl; if (on) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.NOTEQUAL, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.depthMask(false); gl.depthFunc(gl.LEQUAL); } else gl.disable(gl.STENCIL_TEST); };
  G.texParams = params;

  /* Single-channel half-float texture with a CPU-built mip chain (heights). */
  G.heightTex = (H, w, h, levels) => {
    const gl = G.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    let src = H, sw = w, sh = h;
    for (let l = 0; l <= levels; l++) {
      gl.texImage2D(gl.TEXTURE_2D, l, gl.R16F, sw, sh, 0, gl.RED, gl.FLOAT, src);
      if (l === levels) break;
      const dw = sw >> 1, dh = sh >> 1, dst = new Float32Array(dw * dh);
      for (let j = 0; j < dh; j++) for (let i = 0; i < dw; i++) { const k = (2 * j) * sw + 2 * i; dst[j * dw + i] = (src[k] + src[k + 1] + src[k + sw] + src[k + sw + 1]) * 0.25; }
      src = dst; sw = dw; sh = dh;
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, levels);
    params(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    return t;
  };

  /* Photographic texture from an ImageBitmap. On phones it is stored in 16 bits per pixel, dithered on the way in. */
  let copyProg = null, triVao = null;
  G.fullTri = () => {
    const gl = G.gl;
    if (!triVao) { triVao = gl.createVertexArray(); gl.bindVertexArray(triVao); G.buffer(new Float32Array([-1, -1, 3, -1, -1, 3])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); }
    gl.bindVertexArray(triVao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  };
  G.QUAD_VS = `#version 300 es
layout(location=0) in vec2 aP; out vec2 vUV;
void main(){ vUV = aP * 0.5 + 0.5; gl_Position = vec4(aP, 0.0, 1.0); }`;
  G.photoTex = (bm, wrap) => {
    const gl = G.gl, w = bm.width, h = bm.height, lv = Math.floor(Math.log2(Math.max(w, h))) + 1;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const src = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, src);
    if (!G.caps.small) {
      gl.texStorage2D(gl.TEXTURE_2D, lv, gl.RGBA8, w, h); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, bm);
      gl.generateMipmap(gl.TEXTURE_2D); params(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, wrap || gl.CLAMP_TO_EDGE, true);
      return src;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bm); params(gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
    if (!copyProg) copyProg = G.program(G.QUAD_VS, `#version 300 es
precision highp float; uniform sampler2D uT; out vec4 o;
void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec3 c = texelFetch(uT, q, 0).rgb;
  float d = fract(52.9829189 * fract(dot(vec2(q), vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(c + d * vec3(1.0/31.0, 1.0/63.0, 1.0/31.0), 1.0); }`, 'dither');
    const dst = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dst); gl.texStorage2D(gl.TEXTURE_2D, lv, gl.RGB565, w, h);
    G.target(dst, w, h, () => { gl.useProgram(copyProg.p); G.bind(0, src, copyProg.u.uT); G.fullTri(); });
    gl.deleteTexture(src); gl.bindTexture(gl.TEXTURE_2D, dst); gl.generateMipmap(gl.TEXTURE_2D); params(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, wrap || gl.CLAMP_TO_EDGE, true);
    return dst;
  };
  G.byteTex = (bytes, w, h, ch, wrap) => {
    const gl = G.gl, t = gl.createTexture(), f = { 1: [gl.R8, gl.RED], 2: [gl.RG8, gl.RG], 4: [gl.RGBA8, gl.RGBA] }[ch];
    gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, f[0], w, h, 0, f[1], gl.UNSIGNED_BYTE, bytes);
    gl.generateMipmap(gl.TEXTURE_2D); params(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, wrap || gl.CLAMP_TO_EDGE);
    return t;
  };
  /* Render into a texture. */
  let fbo = null;
  G.target = (tex, w, h, fn, tex2) => {
    const gl = G.gl; if (!fbo) fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, tex2 || null, 0);
    gl.drawBuffers(tex2 ? [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1] : [gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(false);
    fn(); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  G.bind = (unit, tex, loc, target) => { const gl = G.gl; if (!loc) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target || gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); };

  /* Heights: the state-wide grid plus whichever fine inset is nearest. */
  G.COMMON = `
uniform highp sampler2D uHB;   // state-wide heights, metres
uniform highp sampler2D uHI;   // fine inset heights, metres
uniform vec4 uGB, uGI;         // grids: x0, y0, 1/width_m, 1/height_m
uniform vec4 uIBox;            // usable part of the inset: xmin, ymin, xmax, ymax
uniform vec4 uCell;            // cell sizes (state, inset), inset strength, unused
uniform vec4 uFocus;           // detail centre x, y, height above ground, and cells per unit distance
uniform vec4 uBnd;             // model limits; land beyond them is a mirror image that fades into haze
uniform float uZS;             // vertical scale
vec2 mir(vec2 p){ vec2 L = uBnd.zw - uBnd.xy, q = abs(p - uBnd.xy); return uBnd.xy + L - abs(L - q); }
float boxW(vec2 p, vec4 b, float f){ vec2 d = min(p - b.xy, b.zw - p); return clamp(min(d.x, d.y) / f, 0.0, 1.0); }
float insetW(vec2 p){ return uCell.z > 0.0 ? boxW(p, uIBox, 3000.0) * uCell.z : 0.0; }
float lodCell(vec2 p){ return max(62.5, length(vec3(p - uFocus.xy, uFocus.z)) / uFocus.w); }
float heightLod(vec2 p, float cell){
  p = mir(p);
  float h = textureLod(uHB, (p - uGB.xy) * uGB.zw, log2(cell / uCell.x)).r;
  float w = insetW(p);
  if (w > 0.0) h = mix(h, textureLod(uHI, (p - uGI.xy) * uGI.zw, log2(cell / uCell.y)).r, w);
  return h;
}
float terrainH(vec2 p){ return heightLod(p, lodCell(p)); }
`;
  /* How the repeated city mile is turned and mirrored on each square of the survey grid. Integer maths, so the shaders and
     the culling code always agree. Bits: 1 mirror x, 2 mirror y, 4 swap axes. */
  G.MILE = `
uint mileBits(vec2 id){ uint h = uint(int(id.x)) * 73856093u ^ uint(int(id.y)) * 19349663u; h ^= h >> 13; h *= 1540483477u; return h ^ (h >> 15); }
`;
  G.mileBits = (x, y) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663); h ^= h >>> 13; h = Math.imul(h, 1540483477); return (h ^ (h >>> 15)) >>> 0; };
  /* Vertex shaders transform positions relative to the eye. World coordinates reach hundreds of kilometres,
     too large for 32-bit floats to hold to the centimetre, so the big numbers are subtracted before the matrix. */
  G.RTE = `
uniform vec3 uEye; uniform float uNear;
vec4 toClip(mat4 vp, vec3 wp){ return vp * vec4(wp - uEye, 1.0); }
/* Pull a vertex toward the eye by the fraction k of its distance: a depth bias that is even at every range. */
void nudge(inout vec4 c, float k){ c.z -= 2.0 * uNear * k; }
`;
  /* Haze for overlay graphics (airspace, chart lines), which are drawn in display colours. */
  G.FOG = `
uniform vec3 uEye; uniform vec3 uHaze; uniform float uVis;
vec3 haze(vec3 c, vec3 wp){ float d = distance(wp, uEye); return mix(c, uHaze, 1.0 - exp(-d / uVis)); }
`;
  /* Aerial photographs over the satellite picture: up to four squares of tiles, each sharper and smaller than the one below it (0639-photos.js). */
  G.PHOTO = `
uniform int uPn; uniform highp vec4 uPa[4], uPo[4], uPk[4], uPf[4], uPw[64];   // how many; tiles per metre; place and tile of the origin; window corner, tiles a side, strength; edge softness, tone matching, level of its average; each tile's own strength
vec2 phAt(int i, vec2 q){ vec2 d = q - uPo[i].xy; return vec2(dot(uPa[i].xy, d), dot(uPa[i].zw, d)) + uPo[i].zw; }
float phHas(int i, vec2 t){
  vec2 a = t - uPk[i].xy, b = uPk[i].xy + uPk[i].z - t; float m = min(min(a.x, a.y), min(b.x, b.y)); if (m <= 0.0) return 0.0;
  int K = int(uPk[i].z); ivec2 c = ivec2(floor(t)) & (K - 1); int n = i * 64 + c.y * K + c.x; return clamp(m / uPf[i].x, 0.0, 1.0) * uPw[n >> 2][n & 3] * uPk[i].w;
}
/* How much of the ground here is a photograph. */
float photoW(vec2 q){ float k = 1.0; for (int i = 0; i < uPn; i++) k *= 1.0 - phHas(i, phAt(i, q)); return 1.0 - k; }
`;
  G.PHOTOS = `
uniform highp sampler2DArray uPh;
/* Lay them over colour c. sat: the satellite's own average around here; every photograph is brought to that tone, so seams and different years do not show. */
vec3 photoLay(vec2 q, vec2 dx, vec2 dy, vec3 c, vec3 sat){
  for (int i = 0; i < uPn; i++) {
    vec2 t = phAt(i, q); float w = phHas(i, t); if (w <= 0.0) continue; float K = uPk[i].z; vec3 at = vec3(t / K, float(i));
    vec3 s = textureGrad(uPh, at, vec2(dot(uPa[i].xy, dx), dot(uPa[i].zw, dx)) / K, vec2(dot(uPa[i].xy, dy), dot(uPa[i].zw, dy)) / K).rgb;
    if (uPf[i].y > 0.0 && sat.r >= 0.0) s = clamp(s * mix(vec3(1.0), clamp((sat + 0.03) / (textureLod(uPh, at, uPf[i].z).rgb + 0.03), 0.62, 1.6), uPf[i].y), 0.0, 1.0);
    c = mix(c, s, w);
  }
  return c;
}
`;
  /* Light and air for lit surfaces. */
  G.AIR = `
uniform sampler2D uSky;        // sky radiance: x = azimuth from the sun (0..180), y = sqrt(elevation / 90); a = sun-glow strength
uniform vec3 uSunD, uSunE;     // direction to the light that casts shadows (the sun, or the moon at night), irradiance from it at the ground
uniform vec3 uSkyD;            // direction to the sun, for the colours of the sky
uniform vec4 uFog;             // mist near the ground: extinction per metre, depth, height of its floor
uniform vec3 uAmbU, uAmbD;     // irradiance from the sky above and from sunlit ground below
uniform vec3 uGlow;            // colour of the glow around the sun
uniform vec4 uAirR;            // Rayleigh extinction per metre at sea level (rgb), scale height
uniform vec4 uAirM;            // haze extinction per metre, scale height, forward-scatter g, exposure
uniform vec3 uWB;              // white balance: the eye adapts part of the way to the colour of the light
const float PI = 3.14159265;
float hg(float c, float g){ float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }
vec3 skyRad(vec3 d, float glow){
  vec2 h = d.xy; float l = max(length(h), 1e-5); float ca = clamp(dot(h / l, normalize(uSkyD.xy + vec2(1e-6, 0.0))), -1.0, 1.0);
  float az = acos(ca) / PI, el = sqrt(clamp(asin(clamp(d.z, 0.0, 1.0)) / (0.5 * PI), 0.0, 1.0));
  vec4 s = textureLod(uSky, vec2(az * (127.0 / 128.0) + 0.5 / 128.0, el * (63.0 / 64.0) + 0.5 / 64.0), 0.0);
  return s.rgb + uGlow * s.a * hg(dot(d, uSkyD), uAirM.z) * glow;
}
float mist(float z0, float z1, float L){ float a = max(z0 - uFog.z, -60.0) / uFog.y, b = max(z1 - uFog.z, -60.0) / uFog.y, d = b - a; return uFog.x * L * (abs(d) < 0.01 ? exp(-a) : (exp(-a) - exp(-b)) / d); }
/* Extinction along the segment between two heights (true metres), distance L. */
vec3 airT(float z0, float z1, float L){
  float dz = z1 - z0, hr = uAirR.w, hm = uAirM.y;
  float r = abs(dz) < 20.0 ? exp(-z0 / hr) : hr * (exp(-z0 / hr) - exp(-z1 / hr)) / dz;
  float m = abs(dz) < 20.0 ? exp(-z0 / hm) : hm * (exp(-z0 / hm) - exp(-z1 / hm)) / dz;
  return exp(-(uAirR.rgb * r + uAirM.x * m) * L - (uFog.x > 0.0 ? mist(z0, z1, L) : 0.0));
}
/* Far things take on the colour of the sky just above the horizon in the same direction, so they meet it seamlessly. */
vec3 aerial(vec3 c, vec3 wp, vec3 eye, float zs){
  vec3 v = wp - eye; float L = length(vec3(v.xy, v.z / zs)); vec3 d = v / max(length(v), 1e-3);
  vec3 T = airT(eye.z / zs, wp.z / zs, L);
  vec3 hzn = skyRad(normalize(vec3(d.xy + vec2(1e-5, 0.0), 0.012 * length(d.xy) + 1e-4)), 0.75);
  return c * T + hzn * (1.0 - T);
}
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
/* Film-like response (AgX, after Troy Sobotka, polynomial fit by Benjamin Wrensch): bright colours ease toward white
   instead of clipping to yellow or cyan, which is what makes sunsets and glare look photographed. */
vec3 tone(vec3 L){
  vec3 v = mat3(0.842479062, 0.042328242, 0.042375655, 0.0784336, 0.878468636, 0.0784336, 0.079223745, 0.079166127, 0.879142974) * (L * uAirM.w * uWB);
  v = clamp((log2(max(v, vec3(1e-10))) + 12.47393) / 16.5, 0.0, 1.0); vec3 a = v * v, b = a * a;
  v = 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + 0.4298 * a + 0.1191 * v - 0.00232;
  v = pow(max(v, 0.0), vec3(1.20)); float y = dot(v, vec3(0.2126, 0.7152, 0.0722)); v = y + (v - y) * mix(0.72, 1.40, smoothstep(0.04, 0.40, y));   // shade keeps less colour than sunlight, as film and eyes do
  return clamp(mat3(1.196879005, -0.052896852, -0.052971636, -0.098020881, 1.151903130, -0.098043450, -0.099029744, -0.098961177, 1.151073673) * v, 0.0, 1.0);
}
vec3 finish(vec3 L){ return tone(L) + (ign(gl_FragCoord.xy) - 0.5) / 255.0; }
vec3 toLin(vec3 c){ return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
`;

  /* The time of year. The pictures were taken in summer; out of season their greens turn to straw and bare branches, and snow lies on top.
     uSn: plants at rest 0..1, autumn colour 0..1, snow near the eye 0..1, whether a snow map of the state is in use. */
  G.SEASON = `
uniform vec4 uSn;
float evergreen(vec3 c){ return smoothstep(0.30, 0.20, dot(c, vec3(0.30, 0.59, 0.11))); }   // needle woods are the darkest green there is
vec3 season(vec3 c, float wood, float n){
  if (uSn.x + uSn.y <= 0.0) return c;
  float y = dot(c, vec3(0.30, 0.59, 0.11)), g = clamp((c.g - max(c.r, c.b)) * 11.0 + (c.g - c.b) * 2.2 + 0.25 * wood, 0.0, 1.0), ever = evergreen(c) * wood * 0.75;
  vec3 straw = mix(vec3(1.10, 1.00, 0.79), vec3(1.04, 1.0, 0.87), n) * (y * 0.84 + 0.09), bare = mix(vec3(1.07, 0.99, 0.90), vec3(1.02, 1.0, 0.96), n) * (y * 0.42 + 0.19), leaf = mix(vec3(1.62, 0.78, 0.24), vec3(1.36, 1.06, 0.26), n) * (y * 0.85 + 0.10);
  vec3 rest = mix(mix(straw, bare, wood), c * vec3(0.98, 0.95, 0.96), ever), fall = mix(mix(c, straw, 0.35), mix(leaf, c, ever), wood);
  return mix(mix(c, fall, uSn.y * g), rest, uSn.x * g);
}
/* Snow over a surface's own (linear) colour. much: how deep; n: 0..1 unevenness; wood: trees hide most of it from above; up: how level it is. */
vec3 snowy(vec3 a, float much, float n, float wood, float up){ return mix(a, vec3(0.68, 0.72, 0.79), smoothstep(n * 0.42, n * 0.42 + 0.26, much) * mix(0.95, 0.42, wood) * smoothstep(0.55, 0.86, up)); }
vec3 turf(vec3 g){ g = mix(g, vec3(0.140, 0.122, 0.072), uSn.x); return mix(g, vec3(0.66, 0.70, 0.77), smoothstep(0.10, 0.50, uSn.z)); }
`;

  /* Set uniforms common to world programs. Units 0-2 are reserved: state heights, inset heights, sky. */
  G.setCommon = (prog, S) => {
    const gl = G.gl, u = prog.u;
    gl.useProgram(prog.p);
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, S.vpRel32);
    if (u.uHB) G.bind(0, S.texHB, u.uHB);
    if (u.uHI) G.bind(1, S.inset.h ? S.inset.h.tex : S.texHB, u.uHI);
    if (u.uGB) gl.uniform4fv(u.uGB, S.gb);
    if (u.uGI) gl.uniform4fv(u.uGI, S.inset.h ? S.inset.h.g : S.gb);
    if (u.uIBox) gl.uniform4fv(u.uIBox, S.inset.h ? S.inset.h.box : [1e9, 1e9, 1e9 + 1, 1e9 + 1]);
    if (u.uCell) gl.uniform4f(u.uCell, S.lay.base.cell, S.inset.h ? S.inset.h.cell : S.lay.base.cell, S.inset.h ? S.inset.hw : 0, 0);
    if (u.uFocus) gl.uniform4fv(u.uFocus, S.focus);
    if (u.uZS) gl.uniform1f(u.uZS, S.zs); if (u.uSn) gl.uniform4fv(u.uSn, SIM.sky.season);
    if (u.uBnd) gl.uniform4fv(u.uBnd, S.bounds);
    if (u.uEye) gl.uniform3fv(u.uEye, S.eye32);
    if (u.uHaze) gl.uniform3fv(u.uHaze, S.haze);
    if (u.uVis) gl.uniform1f(u.uVis, S.vis);
    if (u.uDet) gl.uniform1f(u.uDet, S.det);
    if (u.uNear) gl.uniform1f(u.uNear, S.near);
    if (u.uView) gl.uniform2fv(u.uView, S.viewport);
    if (u.uSky) SIM.sky.uniforms(prog);
  };
  return G;
})();
