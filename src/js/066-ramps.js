'use strict';
/* Airport ramps and FBOs (the businesses that park, fuel and look after small airplanes). Names and ramp positions are real, from two public
   directories and OpenStreetMap (data/<state>/fbo.json); the buildings, trucks and parked airplanes on them are stock. A site is built
   when you come within a few miles and let go when you leave. Along the ramp is e, toward the runway is n. */
SIM.field.ramp = (x, y) => SIM.ramps.paved(x, y);
SIM.ramps = (() => {
  const R = { sites: [], real: null }, X = SIM.solid, rgb = X.rgb, L = 112, D = 62, REACH = 5200; const built = new Map(); let sockV = null, sockT = 0;

  /* ---------------- places ---------------- */
  R.init = () => { R.sites = (SIM.fbo[SIM.here.key] || []).map(site).filter(Boolean); };
  function site([id, names, x, y, ang, self], idx) {
    const ap = SIM.data.world.airports.find((a) => a.id === id); if (!ap) return null; let b = null; const a = ang * D2R, s = { id, ap, names, self: !!self, x, y, seed: (idx * 0.618) % 1, L, D };
    for (const r of ap.rw) { if (r.p.length < 4) continue; const dx = r.p[2] - r.p[0], dy = r.p[3] - r.p[1], l = Math.hypot(dx, dy) || 1, t = clamp(((x - r.p[0]) * dx + (y - r.p[1]) * dy) / l, Math.min(70, l / 2), Math.max(l - 70, l / 2)), q = [r.p[0] + dx / l * t, r.p[1] + dy / l * t], d = Math.hypot(x - q[0], y - q[1]), w = d + (r.pv ? 0 : 900) + (l < 400 ? 600 : 0) - Math.min(l, 1500) * 0.12; if (!b || w < b.w) b = { w, d, q, u: [dx / l, dy / l], r, l, t }; }
    if (!b) return null; s.e = [Math.sin(a), Math.cos(a)]; s.n = [s.e[1], -s.e[0]]; if ((b.q[0] - x) * s.n[0] + (b.q[1] - y) * s.n[1] < 0) { s.n = [-s.n[0], -s.n[1]]; s.e = [-s.e[0], -s.e[1]]; }   // the building stands on the far side from the runway
    s.at = (u, v) => [x + s.e[0] * u + s.n[0] * v, y + s.e[1] * u + s.n[1] * v]; s.join = { x: b.q[0], y: b.q[1], u: b.u, r: b.r, d: b.d, along: b.t, len: b.l }; s.front = s.at(4, D / 2);
    const sp = s.at(6, -D / 2 + 20), h = [-s.n[0] * 0.80 + s.e[0] * 0.60, -s.n[1] * 0.80 + s.e[1] * 0.60]; s.spot = { x: sp[0], y: sp[1], psi: Math.atan2(h[0], h[1]) }; s.door = s.at(12, -D / 2 - 1.4);
    s.rects = []; s.sock = s.at(L / 2 + 10, D / 2 - 4); s.lamps = [[-L / 2 + 6, -D / 2 + 1], [34, -D / 2 + 1], [-L / 2 + 4, D / 2 - 2], [L / 2 - 4, D / 2 - 2]].map(([u, v]) => s.at(u, v)); s.hw = 5.4;
    return s;
  }
  R.of = (id) => R.sites.find((s) => s.id === id);
  /* The site nearest to a point. */
  R.nearest = (x, y, within) => { let b = null; for (const s of R.sites) { const d = Math.hypot(s.x - x, s.y - y); if (d < (within || REACH) && (!b || d < b.d)) b = { s, d }; } return b && b.s; };
  const strip = (x, y, a, b, hw) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, t = ((x - a[0]) * dx + (y - a[1]) * dy) / l; return t > -hw && t < l + hw && Math.abs((x - a[0]) * dy - (y - a[1]) * dx) / l < hw; };
  /* Is this point paved ramp or taxiway? */
  R.paved = (x, y) => { const s = R.nearest(x, y, 1500); if (!s) return false; const dx = x - s.x, dy = y - s.y, u = dx * s.e[0] + dy * s.e[1], v = dx * s.n[0] + dy * s.n[1]; return (Math.abs(u) < L / 2 + 1 && Math.abs(v) < D / 2 + 1) || strip(x, y, s.front, [s.join.x, s.join.y], s.hw + 1) || !!(SIM.streets && SIM.streets.paved && SIM.streets.paved(x, y)); };
  /* The way between the parking spot and the runway, as points to steer for. */
  R.route = (s, out) => { const j = s.join, a = s.at(4, D / 2 - 16), P = out ? [s.at(26, -D / 2 + 30), s.at(20, 2), a, s.front, [j.x, j.y]] : [[j.x, j.y], s.front, a, s.at(16, -2), [s.spot.x, s.spot.y]]; return P; };

  /* ---------------- building one ---------------- */
  const LOOK = {
    mi: { walls: ['#8a4b3c', '#b9b2a4', '#7f8a92', '#a58a6c'], trim: ['#22456f', '#7d1f26', '#2f5d46', '#333a45'], roof: '#6d6e70', hangar: ['#b8bdc1', '#8fa0ad', '#a9a294'], brick: 0.6 },
    az: { walls: ['#c9ae8c', '#b8825f', '#d6c6ab', '#a89478'], trim: ['#7a3e22', '#1f4e6b', '#5a5f3a', '#8c2f2a'], roof: '#9a958c', hangar: ['#cfc8ba', '#b5a893', '#c2c6c8'], brick: 0 } };
  const pick = (l, s) => l[Math.floor(s * 9973) % l.length], CARS = ['#c9ccd0', '#1f2226', '#7a1c1f', '#2b4565', '#e8e8e6', '#5c6166'];
  function car(M, p, t, c) { const g = rgb('#15181c'); M.box(p[0], p[1], t, 2.25, 0.92, 0.28, 0.92, X.M.PLAIN, c); M.box(p[0] - t[0] * 0.15, p[1] - t[1] * 0.15, t, 1.25, 0.80, 0.92, 1.45, X.M.PLAIN, g, { top: [X.M.PLAIN, c] }); for (const i of [-1.4, 1.4]) for (const j of [-0.86, 0.86]) { const w = [p[0] + i * t[0] - j * t[1], p[1] + i * t[1] + j * t[0]]; M.tube([w[0] + t[1] * 0.11, w[1] - t[0] * 0.11, 0.33], [w[0] - t[1] * 0.11, w[1] + t[0] * 0.11, 0.33], 0.33, X.M.PLAIN, g, 8); } }
  function build(s) {
    const K = LOOK[SIM.here.key] || LOOK.mi, G = X.mesh(4096), M = X.mesh(8192), W = X.M, loc = (p) => [p[0] - s.x, p[1] - s.y], at = (u, v) => loc(s.at(u, v)), t = s.e, r = SIM.noise.rng(Math.floor(s.seed * 1e6) + 3), set = (u, v) => { M.base = at(u, v); M.seed = r(); }, yellow = [222, 178, 32], white = [214, 214, 210], conc = s.seed < 0.45 ? rgb('#8f8e89') : rgb('#4d4e51');
    const block = (u, v, hx, hy, z0, z1, m, c, o) => { const p = at(u, v); M.box(p[0], p[1], t, hx, hy, z0, z1, m, c, o); };   // a block's 'front' faces the ramp
    const out = { signs: [], rects: [] }, solid = (u, v, hx, hy) => out.rects.push([u, v, hx, hy]);
    // paving: the ramp, the taxiway to the runway, a car park behind
    G.patch([at(-L / 2, -D / 2), at(L / 2, -D / 2), at(L / 2, D / 2), at(-L / 2, D / 2)], W.PAVE, conc, 8); const j = loc([s.join.x, s.join.y]), f = loc(s.front), dx = j[0] - f[0], dy = j[1] - f[1], len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy * s.hw, ny = ux * s.hw, end = len - s.join.r.wid * FT / 2 - 2;
    if (end > 4) {
      const a = [f[0] - ux * 3, f[1] - uy * 3], b = [f[0] + ux * end, f[1] + uy * end]; G.patch([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], W.TAXI, rgb('#4a4b4e'), 8);
      for (const q of [-1, 1]) { const w = s.hw + 9; G.patch([[b[0] + nx * q, b[1] + ny * q], [b[0] - ux * 16 + nx * q, b[1] - uy * 16 + ny * q], [b[0] - ux * 2 + nx * q * w / s.hw, b[1] - uy * 2 + ny * q * w / s.hw], [b[0] + nx * q * w / s.hw, b[1] + ny * q * w / s.hw]], W.TAXI, rgb('#4a4b4e'), 8); }   // fillets
      G.line(at(4, D / 2 - 18), b, 0.16, yellow); const h = len - Math.max(42, s.join.r.wid * FT / 2 + 24); if (h > 8) for (const [o, w, dash] of [[0, 0.30, 0], [0.75, 0.30, 0], [1.5, 0.30, 1], [2.25, 0.30, 1]]) for (let q = -s.hw + 0.3; q < s.hw - 0.3; q += dash ? 1.8 : 2 * s.hw) { const e = dash ? 0.9 : 2 * s.hw - 0.6, c = [f[0] + ux * (h + o), f[1] + uy * (h + o)], k = [-uy, ux]; G.line([c[0] + k[0] * q, c[1] + k[1] * q], [c[0] + k[0] * (q + e), c[1] + k[1] * (q + e)], w, yellow); }   // hold short of the runway
    }
    G.patch([at(-34, -D / 2 - 34), at(48, -D / 2 - 34), at(48, -D / 2 - 19), at(-34, -D / 2 - 19)], W.PAVE, rgb('#45464a'), 10); for (let i = 0; i < 16; i++) G.line(at(-30 + i * 4.6, -D / 2 - 33), at(-30 + i * 4.6, -D / 2 - 27.6), 0.12, white);
    G.patch([at(9, -D / 2), at(15, -D / 2), at(15, -D / 2 - 3.2), at(9, -D / 2 - 3.2)], W.PAVE, rgb('#a9a69e'), 6);
    // parking: a lead-in line and a T for each spot
    out.planes = []; const spots = [[-46, 0.1], [-32, 0.35], [46, 0.6], [-46, 1.7], [46, 2.2]]; for (const [u, k] of [...spots, [6, -1]]) { const v0 = k > 1 ? D / 2 - 22 : -D / 2 + 15, c = at(u, v0), b = at(u, v0 + 14); G.line(c, b, 0.14, yellow); G.line(at(u - 4.5, v0 + 1), at(u + 4.5, v0 + 1), 0.12, white); }
    spots.slice(0, s.self ? 2 : 4).forEach(([u, k], i) => { if (r() < 0.18 && i) return; const v = k > 1 ? D / 2 - 16 : -D / 2 + 20, p = s.at(u, v), h = [-s.n[0], -s.n[1]]; out.planes.push({ x: p[0], y: p[1], psi: Math.atan2(h[0], h[1]) + (r() - 0.5) * 0.1, k: i }); solid(u, v, 5.6, 4.2); });
    // the FBO, or two of them side by side
    s.names.slice(0, 2).forEach((name, i) => {
      const w = i ? 9.5 : 13, u = i ? 45 : 12, dep = i ? 5.5 : 6.5, v = -D / 2 - 3 - dep, h = i ? 4.0 : 4.6, sd = (s.seed * (i ? 7 : 3)) % 1, wall = rgb(pick(K.walls, sd)), trim = rgb(pick(K.trim, sd)), wm = K.brick && sd < 0.55 ? W.BRICK : W.PLAIN; set(u, v);
      const gl = [W.GLASS, trim], sh = [W.SHOP, wall]; block(u, v, w, dep, -1.2, h, wm, wall, { sides: { back: [wm, wall], front: sh, left: sh, right: sh }, top: [W.FLAT, rgb(K.roof)] }); block(u, v + dep + 0.06, w * 0.62, 0.07, 0.05, 3.1, W.GLASS, trim); block(u, v, w + 0.35, dep + 0.35, h - 0.05, h + 0.55, W.PLAIN, trim, { top: [W.FLAT, rgb(K.roof)], under: [205, 203, 196] });
      if (!i) { block(u, v + dep + 2.2, 4.6, 2.3, 3.25, 3.55, W.PLAIN, trim, { under: [226, 224, 216] }); for (const q of [-4.2, 4.2]) { const p = at(u + q, v + dep + 4.1); M.drum(p[0], p[1], [[0.11, 0], [0.11, 3.3]], W.PLAIN, white, 8); } block(u - 5.5, v - 1, 1.2, 1.0, h + 0.5, h + 1.5, W.PLAIN, rgb('#8d9194')); }
      const S = X.mesh(8), sw = i ? 7.2 : 10.4, sz = sw / 8, a = at(u - sw / 2, v + dep + 0.42), b = at(u + sw / 2, v + dep + 0.42), z = i ? 3.05 : 3.62; S.base = M.base; S.face([[a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + sz], [a[0], a[1], z + sz]], W.SIGN, white, [[0, 0], [1, 0], [1, 1], [0, 1]]); out.signs.push([S, X.sign(name, s.self ? 'Self-serve fuel, day and night' : SIM.ramps.sub(s, i), '#' + trim.map((q) => q.toString(16).padStart(2, '0')).join(''), '#f4f1e6')]);
      block(u, v + dep + 0.28, sw / 2 + 0.12, 0.10, z - 0.1, z + sz + 0.1, W.PLAIN, trim); solid(u, v, w, dep);
    });
    // a hangar
    { const u = -28, w = 16.5, dep = 13, v = -D / 2 - 5 - dep, c = rgb(pick(K.hangar, (s.seed * 5) % 1)), h = 6.6, top = 9.2; set(u, v); block(u, v, w, dep, -1.5, h, W.METAL, c, { sides: { front: [W.DOOR, [Math.min(255, c[0] + 22), Math.min(255, c[1] + 22), Math.min(255, c[2] + 22)]] }, top: [-1] });
      const P = (a, b, z) => [...at(u + a, v + b), z], g = [W.ROOF, rgb(K.roof)]; M.face([P(-w - 0.5, dep + 0.6, h), P(-w - 0.5, -dep - 0.6, h), P(0, -dep - 0.6, top), P(0, dep + 0.6, top)].reverse(), W.METAL, g[1]); M.face([P(0, dep + 0.6, top), P(0, -dep - 0.6, top), P(w + 0.5, -dep - 0.6, h), P(w + 0.5, dep + 0.6, h)].reverse(), W.METAL, g[1]); M.face([P(w, dep, h), P(-w, dep, h), P(0, dep, top)].reverse(), W.METAL, c); M.face([P(-w, -dep, h), P(w, -dep, h), P(0, -dep, top)].reverse(), W.METAL, c); solid(u, v, w, dep); }
    // fuel: a truck, or a tank with its own pump
    if (s.self) { set(28, -D / 2 + 4); const a = at(24, -D / 2 + 4), b = at(32, -D / 2 + 4); M.tube([...a, 1.75], [...b, 1.75], 1.25, W.PLAIN, [226, 227, 226], 14); for (const q of [25.5, 30.5]) block(q, -D / 2 + 4, 0.25, 1.1, 0, 0.8, W.PLAIN, rgb('#55585c')); block(21.6, -D / 2 + 4, 0.55, 0.45, 0, 1.9, W.PLAIN, rgb('#b3261e')); block(21.6, -D / 2 + 4.47, 0.35, 0.03, 1.1, 1.6, W.GLASS, rgb('#222222')); solid(27, -D / 2 + 4, 6, 1.7); }
    else { set(30, -D / 2 + 6); const v = -D / 2 + 6, red = s.seed > 0.5 ? rgb('#f0efeb') : rgb('#e9e9e6'); block(33.4, v, 1.15, 1.1, 0.55, 2.35, W.PLAIN, red); block(34.35, v, 0.22, 1.0, 1.35, 2.15, W.GLASS, rgb('#22262b')); block(30, v, 4.6, 1.0, 0.5, 0.8, W.PLAIN, rgb('#3a3d42')); M.tube([...at(25.6, v), 1.78], [...at(31.9, v), 1.78], 1.05, W.PLAIN, red, 14); block(28.6, v + 1.02, 2.4, 0.03, 1.55, 1.95, W.PLAIN, rgb('#b3261e')); block(28.6, v - 1.02, 2.4, 0.03, 1.55, 1.95, W.PLAIN, rgb('#b3261e')); for (const u of [26.4, 27.5, 33.3]) for (const q of [-0.95, 0.95]) M.tube([...at(u, v + q - 0.16), 0.48], [...at(u, v + q + 0.16), 0.48], 0.48, W.PLAIN, [24, 24, 26], 10); solid(30, v, 5, 1.5); }
    for (const [u, v] of [[24.4, -D / 2 + 9], [35.8, -D / 2 + 9]]) { set(u, v); const p = at(u, v); M.drum(p[0], p[1], [[0.19, 0], [0.19, 0.04], [0.13, 0.05], [0.03, 0.6]], W.PLAIN, [230, 92, 20], 8); }
    // lamp posts, fence, windsock pole, cars
    s.lamps.forEach((p, i) => { const q = loc(p), t2 = i < 2 ? s.n : [-s.n[0], -s.n[1]]; M.base = q; M.drum(q[0], q[1], [[0.13, 0], [0.09, 9]], W.PLAIN, rgb('#73777b'), 6); M.box(q[0] + t2[0] * 0.5, q[1] + t2[1] * 0.5, s.e, 0.45, 0.28, 8.9, 9.06, W.LAMP, [255, 240, 210]); });
    for (let u = -L / 2; u < L / 2; u += 3.4) { if ((u > -46.5 && u < -11) || (u > -3 && u < 26) || (s.names.length > 1 && u > 34 && u < 56)) continue; set(u, -D / 2 - 6); block(u, -D / 2 - 6, 0.04, 0.04, 0, 1.9, W.PLAIN, rgb('#8b8f92')); block(u + 1.7, -D / 2 - 6, 1.7, 0.015, 1.80, 1.86, W.PLAIN, rgb('#8b8f92')); block(u + 1.7, -D / 2 - 6, 1.7, 0.01, 0.95, 0.99, W.PLAIN, rgb('#8b8f92')); }
    { const q = loc(s.sock); M.base = q; M.drum(q[0], q[1], [[0.10, 0], [0.06, 6.4]], W.PLAIN, white, 8); G.patch([[-6, -6], [6, -6], [6, 6], [-6, 6]].map(([a, b]) => [q[0] + a, q[1] + b]), W.PAINT, [150, 146, 134], 6); }
    for (let i = 0; i < 14; i++) if (r() < 0.55) { const p = at(-27.7 + i * 4.6, -D / 2 - 30.2); set(-27.7 + i * 4.6, -D / 2 - 30.2); car(M, p, s.n, rgb(CARS[Math.floor(r() * CARS.length)])); solid(-27.7 + i * 4.6, -D / 2 - 30.2, 0.95, 2.2); }
    solid(L / 2 + 10, D / 2 - 4, 0.3, 0.3); s.rects = out.rects; s.planes = out.planes; const b = { g: G.done(s.x, s.y), m: M.done(s.x, s.y), signs: out.signs.map(([m, tex]) => Object.assign(m.done(s.x, s.y), { sign: tex })), planes: out.planes }; b.lamps = s.lamps.map((p) => [...loc(p), 9, 1]); return b;
  }
  R.sub = (s, i) => { const f = s.ap.fr || {}; return i ? s.ap.id : s.ap.id + '  \u00b7  ' + s.ap.n + (f.UNICOM ? '  \u00b7  Unicom ' + f.UNICOM : ''); };

  /* ---------------- each frame ---------------- */
  const near = (S) => { if (S.far || S.look !== 'photo' || S.eye[2] / S.zs - SIM.data.ground(S.eye[0], S.eye[1]) > 2600) return []; const x = S.eye[0], y = S.eye[1]; return R.sites.filter((s) => Math.abs(s.x - x) < REACH && Math.abs(s.y - y) < REACH && Math.hypot(s.x - x, s.y - y) < REACH); };
  let now = [];
  R.tick = (S) => {   // build one at a time, drop what is far behind
    now = near(S); for (const s of now) if (!built.has(s.id)) { built.set(s.id, build(s)); break; }
    for (const [id, b] of built) { const s = R.of(id); if (!s || Math.hypot(s.x - S.eye[0], s.y - S.eye[1]) > REACH * 1.6) { X.free(b.g); X.free(b.m); b.signs.forEach(X.free); built.delete(id); } }
  };
  R.clear = () => { for (const b of built.values()) { X.free(b.g); X.free(b.m); b.signs.forEach(X.free); } built.clear(); };
  R.draw = (S) => {
    R.tick(S); if (!now.length) return; const L = now.map((s) => [s, built.get(s.id)]).filter((q) => q[1]), lit = (s) => SIM.clouds.lit(s.x, s.y, SIM.data.ground(s.x, s.y) + 3);
    X.begin(S); for (const [s, b] of L) X.draw(b.g, { decal: true, lamps: b.lamps, shade: lit(s) }); X.end();
    X.shadow(S, L.map((q) => q[1].m)); X.begin(S); for (const [s, b] of L) { const o = { lamps: b.lamps, shade: lit(s) }; X.draw(b.m, o); for (const g of b.signs) X.draw(g, Object.assign({ sign: g.sign }, o)); } sock(S, L); X.end();
    for (const [s, b] of L) if (Math.hypot(s.x - S.eye[0], s.y - S.eye[1]) < 1700) SIM.airplane.parked(S, b.planes, R.glow(s.x, s.y));
  };
  /* How brightly the ramp lamps light a point at night, 0 to 1. */
  R.glow = (x, y) => { let v = 0; if (SIM.sky.night > 0.02) for (const s of now) if (Math.abs(s.x - x) < 90 && Math.abs(s.y - y) < 90) for (const p of s.lamps) { const d2 = (p[0] - x) ** 2 + (p[1] - y) ** 2 + 70; v += 130 / (d2 + 130); } return Math.min(v, 1) * SIM.sky.night; };
  /* The windsock turns downwind and lifts with the wind: straight out at about 15 knots. */
  function sock(S, list) {
    const gl = SIM.gl.gl, t = SIM.sim ? SIM.sim.time : 0; let c = null; for (const [s] of list) { const d = Math.hypot(s.sock[0] - S.eye[0], s.sock[1] - S.eye[1]); if (d < 2600 && (!c || d < c.d)) c = { s, d }; } if (!c) return;
    const s = c.s, p = s.sock, g = SIM.data.ground(p[0], p[1]), w = SIM.wx.at(g + 6, 6), kt = Math.hypot(w.n, w.e) / KT, dir = Math.atan2(w.e, w.n) - SIM.proj.conv(p[0], p[1]) * D2R + 0.10 * Math.sin(t * 1.9) + 0.05 * Math.sin(t * 5.1), lift = clamp(kt / 15, 0, 1), M = X.mesh(400), q = [p[0] - s.x, p[1] - s.y], C = [[232, 92, 20], [236, 234, 228]]; M.base = q; let a = [q[0], q[1], 6.2], tilt = lerp(-1.45, -0.05, Math.pow(lift, 0.7)) + 0.05 * Math.sin(t * 3.3) * lift;
    for (let i = 0; i < 5; i++) { const k = tilt - (1 - lift) * 0.02 * i + 0.06 * Math.sin(t * 4 - i) * lift, b = [a[0] + Math.sin(dir) * Math.cos(k) * 0.62, a[1] + Math.cos(dir) * Math.cos(k) * 0.62, a[2] + Math.sin(k) * 0.62], r0 = 0.40 - i * 0.045, r1 = 0.40 - (i + 1) * 0.045; M.tube(a, b, (r0 + r1) / 2, X.M.PLAIN, C[i % 2], 8); a = b; }
    const B = M.bytes(); if (!sockV) { sockV = { vao: gl.createVertexArray(), vbo: gl.createBuffer(), n: 0 }; gl.bindVertexArray(sockV.vao); gl.bindBuffer(gl.ARRAY_BUFFER, sockV.vbo); gl.bufferData(gl.ARRAY_BUFFER, 48000, gl.DYNAMIC_DRAW); X.layout(); gl.bindVertexArray(null); }
    gl.bindBuffer(gl.ARRAY_BUFFER, sockV.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, B); sockV.n = M.n; sockV.x = s.x; sockV.y = s.y; X.draw(sockV, {});
  }
  /* Keep a walker (or anything of radius r) out of the buildings: returns the nearest free point. */
  R.push = (x, y, r) => {
    const s = R.nearest(x, y, 260); if (!s) return [x, y]; let u = (x - s.x) * s.e[0] + (y - s.y) * s.e[1], v = (x - s.x) * s.n[0] + (y - s.y) * s.n[1];
    for (const [cu, cv, hu, hv] of s.rects) { const du = u - cu, dv = v - cv, pu = hu + r - Math.abs(du), pv = hv + r - Math.abs(dv); if (pu > 0 && pv > 0) { if (pu < pv) u = cu + Math.sign(du || 1) * (hu + r); else v = cv + Math.sign(dv || 1) * (hv + r); } }
    return s.at(u, v);
  };
  return R;
})();
