'use strict';
/* The airplane: a lofted Cirrus SR2x (26 ft long, 38 ft 4 in span) with cuffed wing, moving control surfaces, wheel
   fairings, reflective paint and glass, its own sun shadows, exterior lights, and a cockpit seen from the left seat.
   Body frame in metres: x right, y forward, z up. */
SIM.airplane = (() => {
  const EYE = [-0.30, 0.02, 0.72];                                                      // pilot's eye, metres from the wing-body datum: right, forward, up
  const P = {}, F32 = (a) => new Float32Array(a);
  let prog, depthP, groundP, discP, spP, scrP, ext, cab, disc, scr, shTex, shFb, tagTex = {}, pfdC, pfdT, mfdT, scrT = 0;
  const HINGE = [];   // {o: origin, d: axis}

  /* ---------------- geometry ---------------- */
  function mesh() {
    const V = [];
    const M = { V, tri: (a, b, c) => { for (const v of [a, b, c]) V.push(v.p[0], v.p[1], v.p[2], v.n[0], v.n[1], v.n[2], v.q, v.h); } };
    /* Skin a list of rings (same point count). Normals are smooth; "out" is a point inside each ring used to orient them. */
    M.loft = (rings, part, hinge, closed, caps) => {
      const m = rings.length, n = rings[0].length, G = [], mid = rings.map((r) => r.reduce((a, p) => V3.add(a, V3.scale(p, 1 / n)), [0, 0, 0]));
      for (let i = 0; i < m; i++) { G.push([]); for (let k = 0; k < n; k++) {
        const a = rings[Math.max(i - 1, 0)][k], b = rings[Math.min(i + 1, m - 1)][k], c = closed ? rings[i][(k + n - 1) % n] : rings[i][Math.max(k - 1, 0)], d = closed ? rings[i][(k + 1) % n] : rings[i][Math.min(k + 1, n - 1)];
        const N = V3.cross(V3.sub(b, a), V3.sub(d, c)), l = Math.hypot(...N);
        G[i].push({ p: rings[i][k], n: l < 1e-9 ? null : V3.scale(N, 1 / l), q: part, h: hinge || 0 });
      } }
      // one sign for the whole skin, chosen so that most normals point away from the ring centres
      let sg = 0; G.forEach((r, i) => r.forEach((v) => { if (v.n) sg += V3.dot(v.n, V3.sub(v.p, mid[i])); })); sg = sg < 0 ? -1 : 1;
      G.forEach((r, i) => r.forEach((v, k) => { if (v.n) v.n = V3.scale(v.n, sg); else { const w = V3.sub(v.p, mid[i]); v.n = Math.hypot(...w) > 1e-6 ? V3.norm(w) : [0, 1, 0]; } }));
      const quad = (a, b, c, d) => { const f = V3.cross(V3.sub(b.p, a.p), V3.sub(c.p, a.p)), g = V3.add(a.n, V3.add(b.n, V3.add(c.n, d.n))); if (V3.dot(f, g) >= 0) { M.tri(a, b, c); M.tri(a, c, d); } else { M.tri(a, c, b); M.tri(a, d, c); } };
      for (let i = 0; i < m - 1; i++) for (let k = 0; k < (closed ? n : n - 1); k++) { const j = (k + 1) % n; quad(G[i][k], G[i][j], G[i + 1][j], G[i + 1][k]); }
      if (caps) for (const [i, s] of [[0, -1], [m - 1, 1]]) {
        const ax = V3.norm(V3.scale(V3.sub(mid[Math.min(1, m - 1)], mid[0]), 1)), nn = V3.scale(i ? V3.norm(V3.sub(mid[m - 1], mid[m - 2])) : ax, i ? 1 : -1), c = { p: mid[i], n: nn, q: part, h: hinge || 0 };
        for (let k = 0; k < n; k++) { const a = { p: rings[i][k], n: nn, q: part, h: hinge || 0 }, b = { p: rings[i][(k + 1) % n], n: nn, q: part, h: hinge || 0 }, f = V3.cross(V3.sub(a.p, c.p), V3.sub(b.p, c.p)); if (V3.dot(f, nn) >= 0) M.tri(c, a, b); else M.tri(c, b, a); }
      }
    };
    return M;
  }
  /* Smooth interpolation through control rows [key, v1, v2, ...]. */
  const spline = (R, t) => {
    let i = 0; const dir = R[1][0] > R[0][0] ? 1 : -1; while (i < R.length - 2 && (R[i + 1][0] - t) * dir < 0) i++;
    const a = R[Math.max(i - 1, 0)], b = R[i], c = R[i + 1], d = R[Math.min(i + 2, R.length - 1)], h = c[0] - b[0], u = clamp((t - b[0]) / h, 0, 1);
    return b.map((_, k) => { if (!k) return t; const m0 = i ? (c[k] - a[k]) / (c[0] - a[0]) * h : c[k] - b[k], m1 = i < R.length - 2 ? (d[k] - b[k]) / (d[0] - b[0]) * h : c[k] - b[k], u2 = u * u, u3 = u2 * u; return b[k] * (2 * u3 - 3 * u2 + 1) + m0 * (u3 - 2 * u2 + u) + c[k] * (3 * u2 - 2 * u3) + m1 * (u3 - u2); });
  };
  // station, half width, top, bottom, height of the widest point, squareness
  const BODY = [[2.79, 0.185, 0.155, -0.215, -0.03, 2.0], [2.70, 0.37, 0.215, -0.35, -0.06, 2.3], [2.52, 0.485, 0.275, -0.44, -0.08, 2.5], [2.2, 0.555, 0.338, -0.52, -0.08, 2.7], [1.8, 0.59, 0.39, -0.565, -0.08, 2.8], [1.4, 0.608, 0.432, -0.59, -0.07, 2.8], [1.2, 0.615, 0.468, -0.597, -0.05, 2.7],
    [0.95, 0.62, 0.59, -0.60, 0, 2.6], [0.65, 0.626, 0.725, -0.60, 0.02, 2.5], [0.35, 0.63, 0.818, -0.60, 0.03, 2.45], [0.05, 0.63, 0.862, -0.60, 0.03, 2.4], [-0.35, 0.625, 0.876, -0.595, 0.04, 2.4], [-0.75, 0.605, 0.858, -0.58, 0.05, 2.4], [-1.15, 0.565, 0.808, -0.545, 0.07, 2.35], [-1.6, 0.50, 0.715, -0.475, 0.09, 2.3],
    [-2.1, 0.41, 0.602, -0.375, 0.12, 2.2], [-2.7, 0.31, 0.498, -0.25, 0.14, 2.1], [-3.3, 0.225, 0.432, -0.13, 0.17, 2.05], [-3.9, 0.15, 0.386, -0.02, 0.19, 2], [-4.4, 0.095, 0.35, 0.06, 0.21, 2], [-4.75, 0.05, 0.32, 0.13, 0.225, 2], [-4.9, 0.012, 0.28, 0.18, 0.23, 2]];
  const ringAt = (y, N) => { const [, hw, zt, zb, zc, q] = spline(BODY, y), r = []; for (let k = 0; k < N; k++) { const a = k / N * 2 * Math.PI, s = Math.sin(a), c = Math.cos(a), e = 2 / q; r.push([hw * Math.sign(s) * Math.pow(Math.abs(s), e), y, c >= 0 ? zc + (zt - zc) * Math.pow(c, e) : zc - (zc - zb) * Math.pow(-c, e)]); } return r; };
  // wing planform: span station, leading edge, trailing edge, height, thickness, leading-edge droop
  const WING = [[0.40, 0.87, -0.67, -0.425, 0.150, 0], [3.33, 0.712, -0.482, -0.197, 0.145, 0], [3.35, 0.757, -0.482, -0.196, 0.145, 0.016], [5.18, 0.640, -0.338, -0.053, 0.135, 0.014], [5.42, 0.585, -0.325, -0.030, 0.128, 0.006], [5.62, 0.47, -0.325, 0.004, 0.115, 0], [5.76, 0.30, -0.335, 0.062, 0.10, 0], [5.835, 0.06, -0.335, 0.150, 0.085, 0]];
  const wingAt = (x) => { let i = 0; while (i < WING.length - 2 && WING[i + 1][0] < x) i++; const a = WING[i], b = WING[i + 1], t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1); return a.map((v, k) => lerp(v, b[k], t)); };
  const thick = (c) => 5 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c * c * c - 0.1036 * c * c * c * c);
  /* Closed airfoil ring between two chord fractions, from the rear upper edge round the nose to the rear lower edge. */
  function foil(le, te, z, tk, droop, c0, c1, n) {
    const L = le - te, out = [], pt = (c, up) => { const cam = 0.022 * 4 * c * (1 - c) * (1 - 0.3 * c), t = thick(c) * tk; return [le - c * L, z + (cam + (up ? t : -t * 0.82)) * L - droop * Math.pow(Math.max(0, 1 - c / 0.3), 2)]; };
    for (let i = 0; i <= n; i++) { const u = i / n; out.push(pt(c0 + (c1 - c0) * (1 - u) * (1 - u) * (c0 > 0 ? 1 : 1), 1)); }
    for (let i = c0 > 0 ? 0 : 1; i <= n; i++) { const u = i / n; out.push(pt(c0 + (c1 - c0) * u * u, 0)); }
    return out;
  }
  function build() {
    const M = mesh(), N = 40, ys = [];
    for (let y = 2.79; y > 2.4; y -= 0.06) ys.push(y); for (let y = 2.4; y > -1.7; y -= 0.13) ys.push(y); for (let y = -1.7; y > -4.9; y -= 0.27) ys.push(y); ys.push(-4.9);
    M.loft(ys.map((y) => ringAt(y, N)), 0, 0, true);
    // spinner
    const sp = []; for (let i = 0; i <= 9; i++) { const t = i / 9, r = 0.18 * Math.sqrt(Math.max(0, 1 - t * t)) + 0.001, y = 2.775 + 0.245 * t, g = []; for (let k = 0; k < 20; k++) { const a = k / 20 * 2 * Math.PI; g.push([Math.sin(a) * r, y, -0.03 + Math.cos(a) * r]); } sp.push(g); } M.loft(sp, 8, 0, true);
    for (const s of [1, -1]) {
      const R = (x, c0, c1, n) => { const [, le, te, z, tk, dr] = wingAt(x); return foil(le, te, z, tk, dr, c0, c1, n).map((p) => [s * x, p[0], p[1]]); };
      const span = (a, b, st) => { const r = []; for (let i = 0; i <= st; i++) r.push(a + (b - a) * i / st); return r; };
      M.loft([...span(0.40, 3.33, 8), 3.35, ...span(3.6, 5.18, 5)].map((x) => R(x, 0, 0.745, 9)), 1, 0, true, true);
      M.loft([5.185, 5.3, 5.42, 5.54, 5.62, 5.70, 5.76, 5.80, 5.825, 5.835].map((x) => R(x, 0, 1, 11)), 1, 0, true, true);
      const hingeLine = (x0, x1, c) => { const a = wingAt(x0), b = wingAt(x1), q = (w) => [s * w[0], w[1] - (w[1] - w[2]) * c, w[3] + 0.02]; const o = q(a), e = q(b); HINGE.push({ o, d: V3.norm(V3.scale(V3.sub(e, o), s)) }); return HINGE.length; };
      M.loft(span(0.66, 3.27, 5).map((x) => R(x, 0.755, 1, 5)), 2, hingeLine(0.66, 3.27, 0.77), true, true);
      M.loft(span(3.31, 5.17, 4).map((x) => R(x, 0.755, 1, 5)), 2, hingeLine(3.31, 5.17, 0.77), true, true);
      // tailplane and elevator
      const T = [[0.02, -3.93, -4.80, 0.235, 0.09], [1.80, -4.20, -4.76, 0.235, 0.085], [1.90, -4.28, -4.76, 0.235, 0.075], [1.96, -4.42, -4.75, 0.235, 0.05]], tr = (x, c0, c1) => { let i = 0; while (i < 2 && T[i + 1][0] < x) i++; const a = T[i], b = T[i + 1], t = (x - a[0]) / (b[0] - a[0]), v = a.map((q, k) => lerp(q, b[k], t)); return foil(v[1], v[2], v[3], v[4], 0, c0, c1, 6).map((p) => [s * x, p[0], p[1]]); };
      M.loft([0.02, 0.6, 1.2, 1.80].map((x) => tr(x, 0, 0.60)), 3, 0, true, true); M.loft([1.805, 1.86, 1.90, 1.94, 1.96].map((x) => tr(x, 0, 1)), 3, 0, true, true);
      HINGE.push({ o: [0, -4.46, 0.235], d: [1, 0, 0] }); M.loft([0.10, 0.9, 1.79].map((x) => tr(x, 0.61, 1)), 3, HINGE.length, true, true);
      // main gear: composite leg, fairing, tyre
      const leg = []; for (let i = 0; i <= 6; i++) { const t = i / 6, c = [s * lerp(0.42, 1.60, t), lerp(-0.22, -0.36, t), lerp(-0.50, -0.86, Math.pow(t, 1.25))], w = lerp(0.115, 0.07, t), g = []; for (let k = 0; k < 10; k++) { const a = k / 10 * 6.2832; g.push([c[0] + s * 0.028 * Math.cos(a) * 0.4, c[1] + Math.sin(a) * w, c[2] + Math.cos(a) * 0.026]); } leg.push(g); } M.loft(leg, 5, 0, true, true);
      pant(M, [s * 1.65, -0.36, -0.925], 0.56, 0.125, 0.185); tyre(M, [s * 1.65, -0.30, -0.955], 0.195, 0.075);
    }
    // fin, rudder and dorsal fairing
    const FN = [[0.24, -3.42, -4.72, 0.105], [0.45, -3.62, -4.76, 0.10], [1.42, -4.23, -4.93, 0.095], [1.52, -4.36, -4.94, 0.075], [1.565, -4.55, -4.93, 0.04]], fr = (z, c0, c1) => { let i = 0; while (i < 3 && FN[i + 1][0] < z) i++; const a = FN[i], b = FN[i + 1], t = (z - a[0]) / (b[0] - a[0]), v = a.map((q, k) => lerp(q, b[k], t)), L = v[1] - v[2], out = [], n = 6; for (let j = 0; j <= n; j++) { const u = 1 - j / n, c = c0 + (c1 - c0) * u * u; out.push([thick(c) * v[3] * L, v[1] - c * L, z]); } for (let j = c0 > 0 ? 0 : 1; j <= n; j++) { const u = j / n, c = c0 + (c1 - c0) * u * u; out.push([-thick(c) * v[3] * L, v[1] - c * L, z]); } return out; };
    M.loft([0.24, 0.45, 0.8, 1.15, 1.42].map((z) => fr(z, 0, 0.64)), 4, 0, true, true); M.loft([1.425, 1.48, 1.52, 1.55, 1.565].map((z) => fr(z, 0, 1)), 4, 0, true, true);
    { const a = fr(0.30, 0.65, 1)[0], b = fr(1.41, 0.65, 1)[0]; HINGE.push({ o: [0, lerp(a[1], a[1], 0), 0.30], d: V3.norm([0, b[1] - a[1], 1.11]) }); M.loft([0.30, 0.7, 1.05, 1.41].map((z) => fr(z, 0.65, 1)), 4, HINGE.length, true, true); }
    { const g = []; for (let i = 0; i <= 5; i++) { const t = i / 5, y = lerp(-2.62, -3.70, t), zt = spline(BODY, y)[2], h = 0.30 * t * t, w = 0.02 + 0.035 * t; g.push([[w, y, zt - 0.03], [w * 0.5, y, zt + h * 0.6], [0, y, zt + h + 0.005], [-w * 0.5, y, zt + h * 0.6], [-w, y, zt - 0.03]]); } M.loft(g, 4, 0, false); }
    // nose gear
    const ng = []; for (let i = 0; i <= 4; i++) { const t = i / 4, c = [0, lerp(1.72, 1.93, t), lerp(-0.50, -0.88, t)], g = []; for (let k = 0; k < 10; k++) { const a = k / 10 * 6.2832; g.push([c[0] + Math.cos(a) * 0.03, c[1] + Math.sin(a) * 0.055, c[2]]); } ng.push(g); } M.loft(ng, 5, 0, true, true);
    pant(M, [0, 1.90, -0.93], 0.45, 0.10, 0.165); tyre(M, [0, 1.95, -0.975], 0.175, 0.06);
    // pitot tube under the left wing
    { const st = [], tb = []; for (const [z, l] of [[-0.21, 0.10], [-0.36, 0.07]]) { const q = []; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832; q.push([-3.9 + Math.cos(a) * 0.009, 0.36 + Math.sin(a) * l / 2, z]); } st.push(q); } M.loft(st, 5, 0, true, true); for (const [y, r] of [[0.30, 0.008], [0.36, 0.013], [0.70, 0.012], [0.76, 0.007]]) { const q = []; for (let k = 0; k < 10; k++) { const a = k / 10 * 6.2832; q.push([-3.9 + Math.cos(a) * r, y, -0.365 + Math.sin(a) * r]); } tb.push(q); } M.loft(tb, 5, 0, true, true); }
    // antennas, step, tail tie-down
    const blade = (x, y, z, h, L, up) => { const g = []; for (const t of [0, 1]) { const l = L * (1 - 0.4 * t), q = []; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832; q.push([x + Math.cos(a) * 0.008, y - t * L * 0.35 + Math.sin(a) * l / 2, z + up * t * h]); } g.push(q); } M.loft(g, 5, 0, true, true); };
    blade(0, -1.2, 0.79, 0.24, 0.13, 1); blade(0, -0.35, -0.59, 0.10, 0.12, -1); blade(0, -1.9, -0.41, 0.12, 0.12, -1);
    // propeller blades (seen when the engine is slow)
    const b0 = M.V.length / 8;
    for (let b = 0; b < 3; b++) { const g = [], a0 = b / 3 * 2 * Math.PI; for (let i = 0; i <= 9; i++) { const t = i / 9, r = lerp(0.13, 1, t), ch = 0.075 * (0.55 + 1.5 * t * (1 - t) * 1.6 + 0.35 * (1 - t)) * (t > 0.92 ? Math.sqrt(Math.max(0.02, 1 - Math.pow((t - 0.92) / 0.08, 2))) : 1), tw = lerp(0.95, 0.32, Math.sqrt(t)), q = []; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832, u = Math.cos(a) * ch, v = Math.sin(a) * 0.014 * (1.4 - t), cx = u * Math.cos(tw) - v * Math.sin(tw), cy = u * Math.sin(tw) + v * Math.cos(tw); q.push([r * Math.sin(a0) + cx * Math.cos(a0), 2.86 + cy, -0.03 + r * Math.cos(a0) - cx * Math.sin(a0)]); } g.push(q); } M.loft(g, 9, 9, true, true); }
    return { data: F32(M.V), solid: b0, total: M.V.length / 8 };
  }
  function pant(M, c, L, w, h) { const g = []; for (let i = 0; i <= 12; i++) { const t = i / 12, u = Math.sin(Math.pow(t, 0.62) * Math.PI), r = Math.pow(Math.max(u, 0), 0.72) * (1 - 0.25 * t), y = c[1] + L * (0.42 - t) * 1.0 + 0.02, q = []; for (let k = 0; k < 16; k++) { const a = k / 16 * 6.2832, up = Math.cos(a); q.push([c[0] + Math.sin(a) * w * r, y * 1, c[2] + (up > 0 ? up * h * r : up * h * 0.8 * r)]); } g.push(q); } M.loft(g, 6, 0, true); }
  function tyre(M, c, R, w) { const g = []; for (let k = 0; k <= 24; k++) { const a = k / 24 * 6.2832, q = []; for (let j = 0; j < 8; j++) { const b = j / 8 * 6.2832, r = R - 0.055 + Math.cos(b) * 0.055; q.push([c[0] + Math.sin(b) * w, c[1] + Math.sin(a) * r, c[2] + Math.cos(a) * r]); } g.push(q); } M.loft(g, 7, 0, true); }

  /* Cockpit: posts, roof edge, glareshield, panel, side yoke. Seen only from inside. */
  function buildCabin() {
    const M = mesh(), n = [0, 0, 1], q4 = (a, b, c, d, part) => { let N = V3.norm(V3.cross(V3.sub(b, a), V3.sub(c, a))); if (V3.dot(N, V3.sub(EYE, a)) < 0) N = V3.scale(N, -1); const k = (p) => ({ p, n: N, q: part, h: 0 }); M.tri(k(a), k(b), k(c)); M.tri(k(a), k(c), k(d)); };
    const tube = (pts, w, d, part) => { const g = pts.map((p) => { const r = []; for (let k = 0; k < 12; k++) { const a = k / 12 * 6.2832; r.push([p[0] + Math.cos(a) * w, p[1] + Math.sin(a) * d, p[2] + Math.sin(a) * d * 0.4]); } return r; }); M.loft(g, part, 0, true); };
    const curve = (P, m) => { const o = [], at = (i) => P[clamp(i, 0, P.length - 1)]; for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < m; k++) { const t = k / m, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); o.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); } o.push(P[P.length - 1]); return o; };
    // glareshield: a shallow brow across the cabin with a padded lip, then the panel face below it
    const sag = (u) => 0.045 * u * u + 0.02 * u * u * u * u, gs = []; for (let i = 0; i <= 5; i++) { const t = i / 5, r = []; for (let k = 0; k <= 20; k++) { const u = k / 20 * 2 - 1; r.push([u * 0.615, lerp(1.17, 0.80, t) - 0.03 * u * u * t, lerp(0.425, 0.388, t * t) - sag(u) * (0.5 + 0.5 * t)]); } gs.push(r); }
    for (let i = 0; i < 5; i++) for (let k = 0; k < 20; k++) q4(gs[i][k], gs[i][k + 1], gs[i + 1][k + 1], gs[i + 1][k], 20);
    const lip = gs[5], ring = lip.map((p) => { const r = []; for (let k = 0; k < 10; k++) { const a = k / 10 * 6.2832; r.push([p[0], p[1] - 0.004 + Math.cos(a) * 0.013, p[2] - 0.010 + Math.sin(a) * 0.014]); } return r; }); M.loft(ring, 21, 0, true);
    for (let k = 0; k < 20; k++) { const a = lip[k], b = lip[k + 1]; q4([a[0], 0.812, a[2] - 0.012], [b[0], 0.812, b[2] - 0.012], [b[0], 0.735, -0.10], [a[0], 0.735, -0.10], 22); }
    for (const s of [1, -1]) {
      tube(curve([[s * 0.632, 0.655, 0.27], [s * 0.622, 0.585, 0.42], [s * 0.596, 0.49, 0.58], [s * 0.548, 0.38, 0.73], [s * 0.480, 0.27, 0.845]], 5), 0.012, 0.024, 23);            // door post, leaning out and aft
      tube(curve([[s * 0.480, 0.27, 0.845], [s * 0.470, 0, 0.862], [s * 0.460, -0.5, 0.85]], 4), 0.026, 0.026, 23); tube(curve([[s * 0.615, -0.40, 0.33], [s * 0.565, -0.41, 0.62], [s * 0.46, -0.42, 0.845]], 5), 0.05, 0.05, 23);
      q4([s * 0.622, 1.05, 0.318], [s * 0.622, -0.6, 0.318], [s * 0.60, -0.6, -0.2], [s * 0.60, 1.05, -0.2], 24); tube([[s * 0.618, 1.05, 0.322], [s * 0.618, -0.6, 0.322]], 0.022, 0.016, 21);
    }
    tube(curve([[-0.48, 0.27, 0.86], [0, 0.31, 0.885], [0.48, 0.27, 0.86]], 6), 0.02, 0.022, 23); q4([-0.47, 0.27, 0.875], [0.47, 0.27, 0.875], [0.47, -0.8, 0.88], [-0.47, -0.8, 0.88], 25);
    tube([[-0.51, 0.76, 0.10], [-0.51, 0.60, 0.11], [-0.51, 0.47, 0.13]], 0.016, 0.016, 21); tube([[-0.51, 0.45, 0.06], [-0.51, 0.46, 0.14], [-0.52, 0.45, 0.21]], 0.022, 0.028, 21);                    // side yoke
    for (const x of [-0.300, 0.060]) { const o = (dx, z, e) => [x + dx, 0.80 - (0.38 - z) * 0.17 - e, z]; q4(o(-0.170, 0.340, 0.008), o(0.170, 0.340, 0.008), o(0.170, 0.100, 0.008), o(-0.170, 0.100, 0.008), 26); }   // display bezels
    return { data: F32(M.V), total: M.V.length / 8 };
  }

  /* ---------------- shaders ---------------- */
  const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aQ;   // position, normal, material + hinge
uniform mat4 uMVP, uSh; uniform mat3 uRot; uniform vec3 uHo[10], uHd[10]; uniform float uHa[10];
out vec3 vN, vO; out vec4 vS; flat out float vM; out vec3 vV; uniform vec3 uEyeB;
vec3 spin(vec3 p, vec3 d, float a){ float c = cos(a), s = sin(a); return p * c + cross(d, p) * s + d * dot(d, p) * (1.0 - c); }
void main(){
  vec3 p = aP, n = aN; int h = int(aQ.y + 0.5);
  if (h > 0) { p = spin(p - uHo[h], uHd[h], uHa[h]) + uHo[h]; n = spin(n, uHd[h], uHa[h]); }
  vN = uRot * n; vO = aP; vM = aQ.x; vV = uRot * (uEyeB - p); vS = uSh * vec4(p + n * 0.02, 1.0); gl_Position = uMVP * vec4(p, 1.0);
}`;
  const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
${SIM.gl.AIR}
uniform vec3 uAcc, uAcc2; uniform sampler2DShadow uShT; uniform sampler2D uTag; uniform vec4 uK;   // uK: night, sun visibility at the airplane, inside, ramp lamps
in vec3 vN, vO, vV; in vec4 vS; flat in float vM; out vec4 o;
float edge(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return dot(p - a, normalize(vec2(d.y, -d.x))); }
float aa(float d){ float w = max(fwidth(d), 1e-4); return clamp(0.5 - d / w, 0.0, 1.0); }
float panes(vec2 q){                                                                    // window outlines in side view (forward, up): negative inside the glass
  float ws = max(-(q.y - mix(0.345, 0.475, smoothstep(0.66, 1.21, q.x))), max(q.x - 1.215, -(q.x - mix(0.665, 0.385, clamp((q.y - 0.345) / 0.49, 0.0, 1.15)))));
  float dw = max(max(-(q.y - 0.345), q.y - 0.775), max(q.x - mix(0.585, 0.33, (q.y - 0.345) / 0.43), -(q.x + 0.415 + 0.06 * (q.y - 0.345))));
  float rw = max(max(-(q.y - 0.36), q.x + 0.52), max(-(q.x + 1.63), q.y - mix(0.44, 0.775, smoothstep(-1.62, -0.72, q.x))));
  return min(ws, min(dw, rw)) - 0.012;
}
uniform vec3 uSunB;                                                                     // sun direction in airplane axes
float shell(vec3 q){ float top = mix(0.83, 0.46, clamp((q.y - 0.385) / 0.84, 0.0, 1.0)); return max(length(vec2(q.x / 0.63, max(q.z - 0.34, 0.0) / (top - 0.33))) - 1.0, q.y - 1.215); }
float sunIn(vec3 p){                                                                    // follow the sun ray to the cabin wall and ask whether it leaves through glass
  if (uSunB.z < -0.05) return 0.0; float a = 0.02, b = 0.02; for (int i = 0; i < 16; i++) { b += 0.085; if (shell(p + uSunB * b) > 0.0) break; a = b; }
  for (int i = 0; i < 5; i++) { float m = 0.5 * (a + b); if (shell(p + uSunB * m) > 0.0) b = m; else a = m; } vec3 q = p + uSunB * b; return smoothstep(0.016, -0.016, panes(q.yz));
}
float grain(vec2 p){ return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 n = normalize(vN), v = normalize(vV), p = vO; float ax = abs(p.x), glass = 0.0, coat = 1.0, rough = 0.10, ao = 1.0; vec3 c = vec3(0.80, 0.81, 0.82);
  if (vM < 0.5) {                                                                      // fuselage
    float t = smoothstep(2.6, -4.3, p.y), mid = -0.34 + 0.56 * t * t + 0.05 * sin(p.y * 0.9), th = 0.055 + 0.17 * t * (1.0 - 0.35 * t);
    float s = aa(abs(p.z - mid) - th), s2 = aa(abs(p.z - mid - th - 0.035) - 0.013); c = mix(c, uAcc, s); c = mix(c, uAcc2, s2);
    c = mix(c, vec3(0.20, 0.21, 0.23), aa(p.z + 0.47 - 0.10 * smoothstep(-1.5, -4.0, p.y) * 5.0) * step(-2.6, p.y) * 0.0);
    vec2 q = p.yz; float w = panes(q); glass = aa(w); c = mix(c, vec3(0.05), aa(abs(w - 0.012) - 0.012) * (1.0 - glass));
    float door = abs(max(max(-(q.y + 0.36), q.y - 0.83), max(q.x - mix(0.72, 0.36, clamp((q.y + 0.05) / 0.88, 0.0, 1.0)), -(q.x + 0.47)))); c *= 1.0 - 0.5 * aa(door - 0.004) * step(0.3, ax);
    c *= 1.0 - 0.45 * (aa(abs(p.y - 1.26) - 0.004) + aa(abs(p.z + 0.09) - 0.004) * step(1.26, p.y));
    float inl = min(length((vec2(ax, p.z) - vec2(0.275, -0.025)) / vec2(0.095, 0.075)) - 1.0, length((p.xz - vec2(0.0, -0.265)) / vec2(0.12, 0.05)) - 1.0) * 0.08; float fr = aa(inl) * step(2.60, p.y); c = mix(c, vec3(0.012), fr); coat *= 1.0 - fr;
    vec2 tg = vec2((p.x > 0.0 ? -1.0 : 1.0) * (p.y + 2.55) / 1.24 * -1.0 + 0.5, (p.z - 0.265) / 0.25 + 0.5); float reg = tg.x > 0.0 && tg.x < 1.0 && tg.y > 0.0 && tg.y < 1.0 ? textureLod(uTag, tg, 0.0).r : 0.0; c = mix(c, s > 0.5 ? vec3(0.85) : vec3(0.05, 0.06, 0.08), reg * step(0.06, ax));
    ao = mix(0.55, 1.0, smoothstep(-0.62, -0.1, p.z));
  } else if (vM < 1.5) { c = mix(c, uAcc, aa(5.36 + 0.35 * p.y - ax)); { float top = step(0.2, n.z), walk = aa(ax - 1.08) * aa(p.y - 0.12) * top, cap = length(vec2(ax - 2.75, p.y - 0.22)); c = mix(c, vec3(0.045), walk); coat *= 1.0 - 0.8 * walk; c = mix(c, vec3(0.34), aa(abs(cap - 0.046) - 0.005) * top); c = mix(c, vec3(0.52), aa(cap - 0.040) * top); c = mix(c, vec3(0.02), aa(length(vec2(p.x - 3.4, p.z + 0.203)) - 0.011) * step(0.5, n.y)); }   // the black walkway, the fuel caps, the stall warning port
    c *= 1.0 - 0.35 * aa(abs(ax - 5.18) - 0.004); ao = n.z < 0.0 ? mix(0.6, 1.0, smoothstep(0.6, 3.0, ax)) : mix(0.72, 1.0, smoothstep(0.62, 0.95, ax)); }
  else if (vM < 2.5) { c *= 0.985; ao = n.z < 0.0 ? 0.8 : 1.0; }
  else if (vM < 3.5) c = mix(c, uAcc, aa(1.86 - ax));
  else if (vM < 4.5) { float d = (p.z - 0.62) - 0.55 * (p.y + 4.4); c = mix(c, uAcc, aa(-d)); c = mix(c, uAcc2, aa(abs(d + 0.05) - 0.02)); }
  else if (vM < 5.5) { c = vec3(0.70); rough = 0.3; }
  else if (vM < 6.5) { c = mix(c, uAcc, aa(abs(p.z + 0.93) - 0.035)); }
  else if (vM < 7.5) { c = vec3(0.025); coat = 0.15; rough = 0.6; }
  else if (vM < 8.5) { c = vec3(0.60, 0.61, 0.62); coat = 6.0; rough = 0.08; }
  else if (vM < 9.5) { float r = length(p.xz + vec2(0.0, 0.03)); c = r > 0.9 ? vec3(0.75, 0.72, 0.62) : vec3(0.03); coat = 0.6; }
  else {                                                                               // cockpit trim
    coat = 0.35; rough = 0.62; c = vM < 20.5 ? vec3(0.205, 0.205, 0.212) : vM < 21.5 ? vec3(0.150, 0.148, 0.150) : vM < 22.5 ? vec3(0.255, 0.258, 0.270) : vM < 23.5 ? vec3(0.300, 0.292, 0.282) : vM < 24.5 ? vec3(0.43, 0.37, 0.31) : vM < 25.5 ? vec3(0.70, 0.68, 0.65) : vec3(0.075);
    ao = vM > 21.5 && vM < 22.5 ? 0.30 : vM > 25.5 ? 0.25 : 0.62; if (vM < 24.5) c *= 0.93 + 0.14 * mix(0.5, grain(p.xy * 620.0 + p.z * 410.0), clamp(1.6 - fwidth(p.y) * 900.0, 0.0, 1.0));
  }
  float sh = 1.0; vec3 s = vS.xyz * 0.5 + 0.5;
  if (all(greaterThan(s, vec3(0.0))) && all(lessThan(s, vec3(1.0)))) { sh = 0.0; for (int i = 0; i < 4; i++) sh += 0.25 * texture(uShT, vec3(s.xy + (vec2(i & 1, i >> 1) - 0.5) * 0.0032, s.z - 0.0022)); }
  if (uK.z > 0.5 && vM > 19.5) sh = sunIn(p);
  float nl = max(dot(n, uSunD), 0.0) * sh * uK.y; vec3 gr = uAmbD / PI, E = uSunE * nl + (uAmbU * (0.5 + 0.5 * n.z) + uAmbD * (0.5 - 0.5 * n.z)) * ao;
  vec3 L = c * c * 1.12 * E / PI, r = reflect(-v, n); float nv = max(dot(n, v), 0.0), fr = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  vec3 env = mix(gr, skyRad(normalize(vec3(r.xy, max(r.z, 0.01))), 0.4), smoothstep(-0.06, 0.05, r.z)); float gd = max(dot(r, uSunD), 0.0), m = mix(rough * rough, 0.0008, glass), hl = exp((gd - 1.0) / m) / (2.0 * PI * m) * 0.5;
  L = mix(L, L * 0.12 + vec3(0.006, 0.008, 0.009) * (uAmbU + uSunE * nl), glass);
  float refl = min(mix(fr * coat, 0.09 + 0.91 * pow(1.0 - nv, 4.0), glass), 0.95); L = L * (1.0 - refl * 0.8) + env * refl * mix(ao, 1.0, glass) + uSunE * hl * refl * sh * uK.y;
  L += c * c * (uK.x * uK.z * 0.22 + vec3(1.0, 0.90, 0.74) * uK.w * (0.42 + 0.50 * max(n.z, 0.0)) * (1.0 - glass * 0.8)) / uAirM.w;   // panel light inside; ramp lamps outside
  o = vec4(finish(L), 1.0);
}`;
  const DEPTH_VS = VS.replace('gl_Position = uMVP * vec4(p, 1.0);', 'gl_Position = uSh * vec4(p, 1.0);');
  const GVS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=2) in vec2 aQ; uniform mat4 uVP, uM; uniform vec4 uG; ${SIM.gl.RTE}   // uG: sun slope x, y, ground height, vertical scale
void main(){ vec3 w = (uM * vec4(aP, 1.0)).xyz; float h = max(w.z, 0.0); w = vec3(w.xy - uG.xy * h, 0.0) + vec3(uEye.xy, uG.z); gl_Position = aQ.x > 8.5 ? vec4(3.0) : toClip(uVP, w); nudge(gl_Position, 0.006); }`;
  const DVS = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; uniform mat4 uMVP; uniform vec4 uD; out vec2 vP; void main(){ vP = aP; gl_Position = uMVP * vec4(aP.x * uD.x, 2.86, -0.03 + aP.y * uD.x, 1.0); }`;
  const DFS = `#version 300 es
precision highp float; ${SIM.gl.AIR}
uniform vec4 uD; in vec2 vP; out vec4 o;   // radius, phase, strength, inside
void main(){ float r = length(vP); if (r > 1.0) discard; float a = atan(vP.x, vP.y), b = pow(0.5 + 0.5 * cos(3.0 * (a - uD.y)), 5.0), tip = smoothstep(0.90, 0.925, r) * (1.0 - smoothstep(0.985, 1.0, r)), hub = smoothstep(0.17, 0.24, r);
  float al = (0.055 + 0.20 * b * (1.0 - 0.45 * r) + tip * 0.10) * hub * uD.z * (1.0 - smoothstep(0.975, 1.0, r)); vec3 L = mix(vec3(0.030), vec3(0.62, 0.58, 0.46), tip) * (uSunE * 0.45 + uAmbU * 0.6) / PI; o = vec4(finish(L), al * mix(1.0, 0.45, uD.w)); }`;
  const PVS = `#version 300 es
precision highp float; layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; uniform mat4 uMVP; uniform vec2 uS; out vec4 vC; void main(){ gl_Position = uMVP * vec4(aP.xyz, 1.0); gl_Position.z -= 0.0006 * gl_Position.w; gl_PointSize = clamp(uS.x * aP.w / gl_Position.w, 2.0, 220.0); vC = aC; }`;
  const PFS = `#version 300 es
precision highp float; in vec4 vC; out vec4 o; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0, c = exp(-r * r * 60.0) * 1.4 + exp(-r * r * 7.0) * 0.30 * (1.0 - smoothstep(0.7, 1.0, r)); o = vec4(mix(vC.rgb, vec3(1.0), clamp(c - 0.55, 0.0, 1.0)) * c * vC.a, 0.0); }`;
  const SVS2 = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec2 aU; uniform mat4 uMVP; out vec2 vU; void main(){ vU = aU; gl_Position = uMVP * vec4(aP, 1.0); }`;
  const SFS2 = `#version 300 es
precision highp float; uniform sampler2D uT; uniform float uB; in vec2 vU; out vec4 o; void main(){ vec2 e = min(vU, 1.0 - vU); float k = step(0.0, min(e.x, e.y)); o = vec4(mix(vec3(0.02), texture(uT, vU).rgb * uB, k), 1.0); }`;

  P.init = () => {
    const gl = SIM.gl.gl, G = SIM.gl, m = build(), c = buildCabin();
    const vao = (d) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); G.buffer(d); for (const [l, n, o] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, o); } gl.bindVertexArray(null); return v; };
    ext = { v: vao(m.data), solid: m.solid, total: m.total }; cab = { v: vao(c.data), n: c.total };
    HINGE.push({ o: [0, 2.86, -0.03], d: [0, 1, 0] }); while (HINGE.length < 9) HINGE.push(HINGE[HINGE.length - 1]);
    prog = G.program(VS, FS, 'airplane'); depthP = G.program(DEPTH_VS, '#version 300 es\nprecision highp float; void main(){}', 'airplane depth'); groundP = G.program(GVS, SIM.field.SHADOW_FS, 'airplane shadow'); discP = G.program(DVS, DFS, 'propeller'); spP = G.program(PVS, PFS, 'airplane lights'); scrP = G.program(SVS2, SFS2, 'displays');
    disc = gl.createVertexArray(); gl.bindVertexArray(disc); G.buffer(F32([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // two 12-inch displays, tilted slightly toward the pilot
    const S = [], pane = (x0, x1, z0, z1) => { const y = (z) => 0.80 - (0.38 - z) * 0.17; for (const [x, z, u, v] of [[x0, z0, 0, 1], [x1, z0, 1, 1], [x1, z1, 1, 0], [x0, z0, 0, 1], [x1, z1, 1, 0], [x0, z1, 0, 0]]) S.push(x, y(z) - 0.012, z, u, v); }; pane(-0.455, -0.145, 0.116, 0.326); pane(-0.095, 0.215, 0.116, 0.326);
    scr = gl.createVertexArray(); gl.bindVertexArray(scr); G.buffer(F32(S)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); gl.bindVertexArray(null);
    P.lv = gl.createVertexArray(); P.lb = gl.createBuffer(); gl.bindVertexArray(P.lv); gl.bindBuffer(gl.ARRAY_BUFFER, P.lb); gl.bufferData(gl.ARRAY_BUFFER, 8 * 32, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16); gl.bindVertexArray(null);
    shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, 768, 768); G.texParams(gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    shFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // registrations that cannot exist (no N-number starts with zero)
    for (const [k, t] of [['SR22T', 'N022T'], ['SR20', 'N020C']]) { const e = document.createElement('canvas'); e.width = 256; e.height = 64; const x = e.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#fff'; x.font = '700 58px "B612", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(128, 34); x.scale(1.18, 1); x.fillText(t, 0, 0); x.restore(); const d = x.getImageData(0, 0, 256, 64).data, b = new Uint8Array(256 * 64); for (let j = 0; j < 64; j++) for (let i = 0; i < 256; i++) b[j * 256 + i] = d[((63 - j) * 256 + i) * 4]; tagTex[k] = G.byteTex(b, 256, 64, 1); }
  };

  const m3 = (M) => F32([M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]]);
  const st = { ail: 0, el: 0, rud: 0, flap: 0, prop: 0, seen: 0 }, now = st, REST = { ail: 0, el: -0.10, rud: 0, flap: 0, prop: 0.35 };
  /* Flaps, ailerons, elevator, rudder and propeller stand where the flight engine has them. */
  function pose(ac, dt) {
    const c = SIM.sim.ctl, k = 1 - Math.exp(-dt * 14), F = SIM.flight.real() ? SIM.pilot.out : null, roll = clamp((ac.phi - (ac._ph === undefined ? ac.phi : ac._ph)) / Math.max(dt, 1e-3), -0.7, 0.7); ac._ph = ac.phi;
    const ail = F ? F.ail * 0.30 : clamp(c.x * 0.22 + roll * 0.32, -0.35, 0.35), el = F ? -F.el * (F.el < 0 ? 0.42 : 0.24) : clamp(c.y * 0.24, -0.3, 0.3), rud = F ? -F.rud * 0.34 : clamp(c.x * 0.10 + roll * 0.08, -0.2, 0.2); st.ail += (ail - st.ail) * k; st.el += (el - st.el) * k; st.rud += (rud - st.rud) * k;
    const f = ac.flapPos || 0; st.flap = F ? (f < 0.5 ? f * 0.56 : 0.28 + (f - 0.5) * 0.68) : st.flap + (((ac.z - SIM.data.ground(ac.x, ac.y)) < 330 && ac.ias < 100 ? 0.28 : 0) - st.flap) * (1 - Math.exp(-dt * 0.9));
    st.rpm = F ? ac.rpm / 2700 : ac.onGround && ac.thr < 0.03 ? 0.25 : 0.55 + 0.45 * ac.thr; st.prop += dt * (F && ac.rpm < 300 ? ac.rpm * 0.10472 : lerp(4, 11, st.rpm)); st.still = F ? ac.rpm < 300 : ac.onGround && ac.thr < 0.03 && ac.V < 4;
  }
  function hinges(u, q) {
    const st = q || now, gl = SIM.gl.gl, o = new Float32Array(30), d = new Float32Array(30), a = new Float32Array(10), ang = [st.flap, -st.ail, -st.el, st.flap, st.ail, -st.el, st.rud, 0, st.prop];   // right flap, aileron, elevator; left flap, aileron, elevator; rudder; -, propeller
    for (let i = 0; i < 9; i++) { o.set(HINGE[i].o, (i + 1) * 3); d.set(HINGE[i].d, (i + 1) * 3); a[i + 1] = ang[i]; } gl.uniform3fv(u.uHo, o); gl.uniform3fv(u.uHd, d); gl.uniform1fv(u.uHa, a);
  }

  /* Shadow on the ground, drawn with the scene. */
  P.groundShadow = (S, ac) => {
    const d = SIM.sky.dir; if (S.look !== 'photo' || SIM.sky.sunEl < 0.05 || ac.drawScale > 1.01) return;
    const agl = ac.z - SIM.data.ground(ac.x, ac.y); if (agl > 520) return;
    const gl = SIM.gl.gl, u = groundP.u, sx = d[0] / d[2], sy = d[1] / d[2], gx = ac.x - sx * agl, gy = ac.y - sy * agl, g = SIM.data.ground(gx, gy) * S.zs, z = SIM.scene.acZ(ac), M = SIM.scene.modelMatrix(ac);
    M[12] -= S.eye32[0]; M[13] -= S.eye32[1]; M[14] = z - g; SIM.gl.setCommon(groundP, S);
    gl.uniformMatrix4fv(u.uM, false, F32(M)); gl.uniform4f(u.uG, sx / (agl > 3 ? S.zs : 1), sy / (agl > 3 ? S.zs : 1), g + 0.13, S.zs); gl.uniform4f(u.uDark, 0.015, 0.02, 0.045, 0.62 * (1 - sstep(60, 520, agl)) * SIM.sky.thru * SIM.clouds.lit(ac.x, ac.y, ac.z));
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); SIM.gl.once(true); gl.bindVertexArray(ext.v); gl.drawArrays(gl.TRIANGLES, 0, ext.solid); SIM.gl.once(false); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  };

  const eyeIn = (S, M, b, k) => { const e = V3.sub(S.eye, [M[12], M[13], M[14]]); return [V3.dot(e, b.r) / k, V3.dot(e, b.f) / k, V3.dot(e, b.u) / k]; };
  /* Airplanes standing on a ramp, drawn into the scene. glow: how much lamp light falls on them. */
  const PAINT = [['SR22T', [0.05, 0.13, 0.34], [0.55, 0.57, 0.60]], ['SR20', [0.36, 0.05, 0.05], [0.20, 0.21, 0.23]], ['SR22T', [0.10, 0.11, 0.12], [0.70, 0.52, 0.12]], ['SR20', [0.03, 0.22, 0.24], [0.60, 0.62, 0.64]]]; let clearSh = null;
  P.parked = (S, list, glow) => {
    if (!list || !list.length || !prog) return; const gl = SIM.gl.gl, G = SIM.gl, u = prog.u, Sc = SIM.scene, d = SIM.sky.dir;
    if (!clearSh) { clearSh = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, clearSh); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, 1, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, new Uint16Array([65535])); G.texParams(gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
    for (const p of list) { const q = PAINT[p.k % 4]; if (!p.ac) p.ac = { x: p.x, y: p.y, z: 0, psi: p.psi, phi: 0, theta: 0, drawScale: 1, onGround: true, type: { key: q[0], accent: q[1], accent2: q[2] } }; p.ac.z = SIM.data.ground(p.x, p.y) + 1.17; P.groundShadow(S, p.ac); }
    gl.useProgram(prog.p); SIM.sky.uniforms(prog); G.bind(3, clearSh, u.uShT); hinges(u, REST); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW); gl.bindVertexArray(ext.v);
    for (const p of list) {
      const ac = p.ac, M = Sc.modelMatrix(ac), b = Sc.axes(ac), Q = M.slice(); Q[12] -= S.eye32[0]; Q[13] -= S.eye32[1]; Q[14] -= S.eye32[2]; gl.uniformMatrix4fv(u.uMVP, false, F32(M4.mul(Float64Array.from(S.vpRel32), Q))); gl.uniformMatrix3fv(u.uRot, false, m3(M)); gl.uniform3fv(u.uEyeB, eyeIn(S, M, b, 1)); gl.uniform3fv(u.uAcc, ac.type.accent); gl.uniform3fv(u.uAcc2, ac.type.accent2);
      G.bind(4, tagTex[ac.type.key], u.uTag); gl.uniform4f(u.uK, SIM.sky.night, SIM.sky.litEl > -0.01 ? SIM.clouds.lit(ac.x, ac.y, ac.z) : 0, 0, glow || 0); gl.uniform3fv(u.uSunB, V3.norm([V3.dot(d, b.r), V3.dot(d, b.f), V3.dot(d, b.u)])); gl.drawArrays(gl.TRIANGLES, 0, ext.total);
    }
    gl.disable(gl.CULL_FACE); gl.bindVertexArray(null);
  };

  P.draw = (S, ac, mode, dt) => {
    const gl = SIM.gl.gl, G = SIM.gl, Sc = SIM.scene, inside = mode === 'cockpit', big = ac.drawScale > 1.01, M = Sc.modelMatrix(ac), rot = m3(M); pose(ac, dt);
    if (big) for (let i = 0; i < 9; i++) rot[i] /= ac.drawScale;
    // sun view for self-shadowing
    const d = SIM.sky.dir, b = Sc.axes(ac), ld = V3.norm([V3.dot(d, b.r), V3.dot(d, b.f), V3.dot(d, b.u)]), lr = V3.norm(V3.cross([0, 1, 0.02], ld)), lu = V3.cross(ld, lr), R = 6.4, sh = new Float64Array(16);
    for (let i = 0; i < 3; i++) { sh[i * 4] = lr[i] / R; sh[i * 4 + 1] = lu[i] / R; sh[i * 4 + 2] = -ld[i] / R; } sh[14] = 0; sh[15] = 1; const sh32 = F32(sh);
    const lit = S.look === 'chart' || SIM.sky.litEl > -0.01;
    if (lit) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shFb); gl.viewport(0, 0, 768, 768); gl.clearDepth(1); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(depthP.p); gl.uniformMatrix4fv(depthP.u.uSh, false, sh32); hinges(depthP.u); gl.bindVertexArray(ext.v); gl.drawArrays(gl.TRIANGLES, 0, ext.solid);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, S.viewport[0], S.viewport[1]);
    }
    // in the air the airplane gets its own depth range, so that the scene can keep its near plane far out; on the ground it stands among other things
    const world = big || mode === 'walk' || (ac.onGround && !inside); let mvp; if (world) { const Q = M.slice(); Q[12] -= S.eye32[0]; Q[13] -= S.eye32[1]; Q[14] -= S.eye32[2]; mvp = F32(M4.mul(Float64Array.from(S.vpRel32), Q)); }
    else { mvp = F32(M4.mul(M4.mul(M4.perspective(S.fovY, S.viewport[0] / S.viewport[1], inside ? 0.05 : 0.6, 900), M4.view(S.eye, S.basis.r, S.basis.u, S.basis.f)), M)); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); }
    const eb = eyeIn(S, M, b, ac.drawScale || 1), u = prog.u, ty = ac.type;
    gl.useProgram(prog.p); SIM.sky.uniforms(prog); gl.uniformMatrix4fv(u.uMVP, false, mvp); gl.uniformMatrix4fv(u.uSh, false, sh32); gl.uniformMatrix3fv(u.uRot, false, rot); gl.uniform3fv(u.uEyeB, eb); gl.uniform3fv(u.uAcc, ty.accent); gl.uniform3fv(u.uAcc2, ty.accent2 || [0.35, 0.36, 0.38]); hinges(u);
    G.bind(3, shTex, u.uShT); G.bind(4, tagTex[ty.key], u.uTag); gl.uniform4f(u.uK, SIM.sky.night, lit ? P.sunVis(S, ac) * (S.look === 'photo' && !S.far ? SIM.clouds.lit(ac.x, ac.y, ac.z) : 1) : 0, inside ? 1 : 0, ac.onGround && S.look === 'photo' ? SIM.ramps.glow(ac.x, ac.y) : 0); gl.uniform3fv(u.uSunB, ld);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    const slow = st.still; gl.bindVertexArray(ext.v); gl.drawArrays(gl.TRIANGLES, 0, slow ? ext.total : ext.solid);
    gl.disable(gl.CULL_FACE);
    if (inside) {
      gl.bindVertexArray(cab.v); gl.drawArrays(gl.TRIANGLES, 0, cab.n); screens(ac);
      gl.useProgram(scrP.p); gl.uniformMatrix4fv(scrP.u.uMVP, false, mvp); gl.uniform1f(scrP.u.uB, lerp(0.95, 0.5, SIM.sky.night)); gl.bindVertexArray(scr); G.bind(0, pfdT, scrP.u.uT); gl.drawArrays(gl.TRIANGLES, 0, 6); if (mfdT) { G.bind(0, mfdT, scrP.u.uT); gl.drawArrays(gl.TRIANGLES, 6, 6); }
    }
    if (!slow && !big) { const q = discP.u; gl.useProgram(discP.p); SIM.sky.uniforms(discP); gl.uniformMatrix4fv(q.uMVP, false, mvp); gl.uniform4f(q.uD, ty.key === 'SR22T' ? 0.99 : 0.95, st.prop, clamp(st.rpm * 1.1, 0.4, 1), inside ? 1 : 0); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindVertexArray(disc); gl.drawArrays(gl.TRIANGLES, 0, 6); }
    // position lights, strobes, landing light
    if (!big && S.look === 'photo' && !ac.off) {   // switched off with the engine
      const t = SIM.sim.time, dusk = Math.max(SIM.sky.night, sstep(0.10, -0.03, SIM.sky.sunEl)), f = t % 1.25, strobe = (f < 0.045 || (f > 0.12 && f < 0.165) ? 1 : 0) * lerp(0.55, 1, dusk), L = [];
      const add = (p, s, c, a) => L.push(p[0], p[1], p[2], s, c[0], c[1], c[2], a), behind = (p, side) => eb[0] * side > p; const red = eb[0] < 5.8, green = eb[0] > -5.8;
      if (red) add([-5.84, 0.06, 0.15], 1.5, [1, 0.10, 0.06], dusk * 0.95); if (green) add([5.84, 0.06, 0.15], 1.5, [0.08, 1, 0.35], dusk * 0.95); if (eb[1] < 0) { add([-5.80, -0.34, 0.12], 1.1, [1, 0.97, 0.9], dusk * 0.7); add([5.80, -0.34, 0.12], 1.1, [1, 0.97, 0.9], dusk * 0.7); }
      if (strobe) { const sz = lerp(1.7, 4.6, dusk); add([-5.84, 0.0, 0.15], sz, [1, 1, 1], strobe); add([5.84, 0.0, 0.15], sz, [1, 1, 1], strobe); } if (eb[1] > 2.7) add([0, 2.72, -0.30], 3.2, [1, 0.96, 0.88], Math.max(0.25, dusk));
      if (L.length) { gl.useProgram(spP.p); gl.uniformMatrix4fv(spP.u.uMVP, false, mvp); gl.uniform2f(spP.u.uS, S.viewport[1] / 2 / S.tan[1], 0); gl.bindVertexArray(P.lv); gl.bindBuffer(gl.ARRAY_BUFFER, P.lb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, F32(L)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.drawArrays(gl.POINTS, 0, L.length / 8); }
    }
    gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.depthMask(true);
  };
  /* Is the airplane itself in sunlight (not behind a mountain or below a cloud)? A coarse walk toward the sun. */
  let visT = -1, visV = 1; P.sunVis = (S, ac) => { const t = SIM.sim.time; if (Math.abs(t - visT) < 0.4) return visV; visT = t; const d = SIM.sky.dir; let v = 1; if (S.look === 'photo') for (let r = 400; r < 30000; r *= 1.35) if (SIM.data.ground(ac.x + d[0] * r, ac.y + d[1] * r) > ac.z + d[2] * r) { v = 0; break; } visV = v; return v; };

  /* Cockpit displays: a flight display drawn here, and the moving map copied from the page's own. */
  function screens(ac) {
    const gl = SIM.gl.gl, now = performance.now(); if (now - scrT < 110 && pfdT) return; scrT = now;
    if (!pfdC) { pfdC = document.createElement('canvas'); pfdC.width = 512; pfdC.height = 348; }
    const x = pfdC.getContext('2d'), W = 512, H = 348, ph = 7.2, F = '"B612 Mono", monospace', al = ac.z / FT;
    x.save(); x.beginPath(); x.rect(0, 0, W, H); x.clip(); x.translate(W / 2, 150); x.rotate(-ac.phi); x.translate(0, ac.theta * R2D * ph); x.fillStyle = '#1d6fc4'; x.fillRect(-700, -900, 1400, 900); x.fillStyle = '#7a5230'; x.fillRect(-700, 0, 1400, 900); x.fillStyle = '#fff'; x.fillRect(-700, -1, 1400, 2.4); x.font = '700 13px ' + F; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let p = -30; p <= 30; p += 5) if (p) { const w = p % 10 ? 26 : 50; x.fillRect(-w, -p * ph - 1, 2 * w, 2); if (p % 10 === 0) { x.fillText(Math.abs(p), -w - 16, -p * ph); x.fillText(Math.abs(p), w + 16, -p * ph); } } x.restore();
    x.fillStyle = '#ffd21f'; x.beginPath(); x.moveTo(W / 2, 150); x.lineTo(W / 2 - 58, 176); x.lineTo(W / 2 - 22, 170); x.closePath(); x.moveTo(W / 2, 150); x.lineTo(W / 2 + 58, 176); x.lineTo(W / 2 + 22, 170); x.closePath(); x.fill();
    const tape = (X, v, step, px, left) => { x.save(); x.beginPath(); x.rect(X, 34, 74, 232); x.clip(); x.fillStyle = 'rgba(10,16,28,.55)'; x.fillRect(X, 34, 74, 232); x.fillStyle = '#fff'; x.font = '700 15px ' + F; x.textAlign = left ? 'right' : 'left'; x.textBaseline = 'middle'; for (let k = Math.floor(v / step) - 6; k <= v / step + 6; k++) if (k >= 0) { const y = 150 - (k * step - v) * px; x.fillRect(left ? X + 66 : X, y - 1, 8, 2); x.fillText(k * step, left ? X + 60 : X + 13, y); } x.restore(); x.fillStyle = '#000'; x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.fillRect(X, 135, 74, 30); x.strokeRect(X, 135, 74, 30); x.fillStyle = '#fff'; x.font = '700 20px ' + F; x.textAlign = 'center'; x.fillText(left ? Math.round(v) : Math.round(v / 10) * 10, X + 37, 151); };
    tape(64, ac.ias, 10, 3.0, true); tape(374, al, 100, 0.46, false);
    const h = SIM.sim.hdgMag; x.save(); x.translate(W / 2, 330); x.fillStyle = 'rgba(8,12,22,.72)'; x.beginPath(); x.arc(0, 0, 92, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '700 14px ' + F; x.textAlign = 'center'; for (let q = 0; q < 36; q++) { x.save(); x.rotate((q * 10 - h) * D2R); x.fillRect(-1, -90, 2, q % 3 ? 7 : 12); if (q % 3 === 0) x.fillText(['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'][q / 3], 0, -68); x.restore(); } x.restore();
    x.fillStyle = '#0b1322'; x.fillRect(0, 0, W, 26); x.fillStyle = '#4fe36b'; x.font = '700 15px ' + F; x.textAlign = 'left'; x.fillText('GS ' + Math.round((SIM.flight.real() ? ac.gs : ac.V * Math.cos(ac.gamma)) / KT) + 'KT', 12, 14); x.textAlign = 'center'; x.fillStyle = '#fff'; x.fillText(pad3(h) + '\u00b0', W / 2, 14); x.textAlign = 'right'; x.fillStyle = '#39d0ff'; x.fillText('VS ' + Math.round(ac.vs / FT * 60 / 50) * 50, W - 12, 14);
    const up = (t, src) => { if (!t) { t = gl.createTexture(); } gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src); SIM.gl.texParams(gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); return t; };
    gl.activeTexture(gl.TEXTURE0); pfdT = up(pfdT, pfdC); const mm = $('mm'); if (mm && mm.width > 40) mfdT = up(mfdT, mm);
  }
  P.eye = EYE; return P;
})();
