'use strict';
/* On the ground: what to do next once the airplane has stopped, taxiing by itself between ramp and runway, shutting down, getting out
   for a look around the airplane, and going into the FBO. */
SIM.ground = (() => {
  const Gd = { on: false, landed: false, auto: null, at: null }, el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; }, esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const w = { x: 0, y: 0, yaw: 0, pitch: -0.05, step: 0, v: 0, go: null, face: null, told: false }; let still = 0, card = '', pt = -1, starting = 0;

  /* ---------------- the airplane, piece by piece ---------------- */
  /* p: the part, s: where to stand; metres right of and ahead of the pilot's seat, and up. */
  const POINTS = [
    { n: 'Cabin door', p: [-0.62, -0.1, 0.35], s: [-2.0, -1.75], t: () => 'It opens out and up. You climb onto the wing from behind, on the black walkway, and never put a foot on the flap.' },
    { n: 'Left flap and aileron', p: [-3.3, -0.62, -0.18], s: [-3.7, -2.0], t: () => 'Hinges tight, rods connected, aileron free. With the flaps down, both sides should hang at the same angle.' },
    { n: 'Left wing tip', p: [-5.82, 0.05, 0.12], s: [-7.0, -0.5], t: () => 'Red light, white strobe, unbroken lens. The tip is 19 feet out from the centerline, so it is the part to watch when taxiing near anything.' },
    { n: 'Pitot tube', p: [-3.9, 0.74, -0.36], s: [-4.3, 2.0], t: () => 'It feels the oncoming air and gives the airspeed. Cover off, opening clear. It is heated, so do not grab it.' },
    { n: 'Fuel tank', p: [-2.75, 0.22, -0.10], s: [-2.6, 1.95], t: (ac) => 'One in each wing, ' + Math.round(SIM.flight.fuelMax(ac)) + ' gallons to use in all; you have ' + Math.round(ac.fuel) + '. Look in through the cap, then drain a little from below and look for water.' },
    { n: 'Main wheel', p: [-1.65, -0.2, -0.95], s: [-2.2, 2.3], t: () => 'Tire worn evenly, brake disc smooth, no fluid on the ground. The leg is one piece of composite and works as the spring.' },
    { n: 'Propeller', p: [0, 2.9, 0.0], s: [-1.5, 4.5], t: () => 'Run a finger along each blade for nicks. Treat it as live even now: a faulty magneto can kick it over. Look into both air inlets for birds\u2019 nests.' },
    { n: 'Engine', p: [0.55, 1.9, 0.1], s: [2.1, 2.7], t: (ac) => (ac.type.key === 'SR22T' ? 'Continental TSIO-550-K, 315 horsepower: six cylinders, two turbochargers.' : 'Lycoming IO-390-C3B6, 215 horsepower: four cylinders, no turbocharger.') + ' The dipstick is behind a small door in the cowl.' },
    { n: 'Stall warning port', p: [3.4, 0.76, -0.17], s: [3.5, 2.1], t: () => 'A small hole in the front edge of the right wing. As the stall comes near, the air there starts to pull instead of push, and the horn sounds.' },
    { n: 'Tail', p: [0.4, -4.5, 0.35], s: [2.2, -5.9], t: () => 'Elevator and rudder: hinges tight, free to move, nothing tied to them. Check that the tie-down rope is off before you go.' },
    { n: 'Parachute', p: [0.15, -1.75, 0.68], s: [2.2, -2.8], t: () => 'Every Cirrus carries a parachute for the whole airplane, under a cover behind the cabin. The red handle is in the ceiling, and its safety pin comes out before flight.' },
  ];
  const BODY = [[0, -0.98, 0.74, 3.95], [0, 0.12, 5.95, 0.90], [0, -4.40, 2.05, 0.52], [0, 2.88, 1.0, 0.18]];   // what cannot be walked through: centre and half size
  const RING = [[-2.6, -2.5], [-7.3, -2.2], [-7.3, 2.0], [-1.9, 4.8], [1.9, 4.8], [7.3, 2.0], [7.3, -2.2], [2.6, -2.5], [2.9, -6.2], [-2.9, -6.2]];   // a way around it
  const toWorld = (q) => { const a = SIM.sim.ac, s = Math.sin(a.psi), c = Math.cos(a.psi); return [a.x + q[0] * c + q[1] * s, a.y - q[0] * s + q[1] * c]; };
  const toBody = (x, y) => { const a = SIM.sim.ac, s = Math.sin(a.psi), c = Math.cos(a.psi), dx = x - a.x, dy = y - a.y; return [dx * c - dy * s, dx * s + dy * c]; };
  const clear = (a, b) => { for (let i = 0; i <= 14; i++) { const x = lerp(a[0], b[0], i / 14), y = lerp(a[1], b[1], i / 14); for (const r of BODY) if (Math.abs(x - r[0]) < r[2] + 0.28 && Math.abs(y - r[1]) < r[3] + 0.28) return false; } return true; };
  /* A walk from here to there that goes around the airplane. In its own axes. */
  function around(a, b) {
    if (clear(a, b)) return [b]; const n = RING.length, near = (q) => { let k = -1, d = 1e9; RING.forEach((r, i) => { const e = Math.hypot(r[0] - q[0], r[1] - q[1]) + (clear(q, r) ? 0 : 50); if (e < d) { d = e; k = i; } }); return k; }, i = near(a), j = near(b);
    const go = (s) => { const L = []; for (let k = i, c = 0; c <= n; k = (k + s + n) % n, c++) { L.push(RING[k]); if (k === j) break; } let d = 0; for (let k = 1; k < L.length; k++) d += Math.hypot(L[k][0] - L[k - 1][0], L[k][1] - L[k - 1][1]); return { L, d }; }, f = go(1), r = go(-1), L = [...(f.d < r.d ? f : r).L, b], out = []; let at = a;
    while (L.length) { let k = L.length - 1; while (k > 0 && !clear(at, L[k])) k--; at = L[k]; out.push(at); L.splice(0, k + 1); } return out;
  }

  /* ---------------- walking ---------------- */
  const fade = (fn) => { const f = $('fade'); f.classList.add('on'); setTimeout(() => { fn(); setTimeout(() => f.classList.remove('on'), 90); }, SIM.sim.manual ? 0 : 230); };
  Gd.out = () => {
    const s = SIM.sim, ac = s.ac; if (Gd.on || !ac.onGround || !ac.off) return; Gd.auto = null; SIM.ui.setRate(1); SIM.ui.closeSheet(); $('sunPop').hidden = true; document.body.classList.remove('clean');
    fade(() => { const p = toWorld([-2.6, -2.7]), q = toWorld([-0.4, 0.4]); Object.assign(w, { x: p[0], y: p[1], yaw: Math.atan2(q[0] - p[0], q[1] - p[1]), pitch: -0.04, v: 0, go: null, face: null, told: false }); Gd.on = true; pt = -1; Gd.was = s.view === 'cockpit' ? 'cockpit' : 'chase'; s.view = 'walk'; s.zsWas = s.zsFlight; s.zsFlight = 1; document.body.classList.add('walk'); SIM.ui.syncView(); show(); });
  };
  Gd.in = (cut) => {
    if (!Gd.on) return; const s = SIM.sim, back = () => { Gd.on = false; SIM.scene.S.close = 0; s.zsFlight = s.zsWas || 1; s.look.az = s.look.el = 0; s.look.t = 0; document.body.classList.remove('walk'); s.view = Gd.was || 'chase'; SIM.ui.syncView(); card = ''; show(); }; if (cut) back(); else fade(back);
  };
  /* Walk to a part of the airplane, or to a place. */
  Gd.goTo = (i) => { pt = (i + POINTS.length) % POINTS.length; const q = POINTS[pt]; w.go = around(toBody(w.x, w.y), q.s).map(toWorld); w.face = toWorld(q.p); w.look = q.p[2]; show(); };
  Gd.toDoor = () => { const s = Gd.site(); if (!s) return; pt = -1; const d = s.at(14.5, -s.D / 2 + 14.5), b = toBody(d[0], d[1]); w.go = around(toBody(w.x, w.y), b).map(toWorld); w.face = s.door; w.look = 2.9; show(); };
  Gd.look = (dx, dy) => { w.yaw -= dx * 0.0052; w.pitch = clamp(w.pitch + dy * 0.0042, -1.1, 1.0); w.face = null; };
  Gd.site = () => SIM.ramps.nearest(SIM.sim.ac.x, SIM.sim.ac.y, 400);
  Gd.step = (dt, st) => {
    let f = -st.y * (SIM.sim.opts.invert ? -1 : 1), turn = st.x; if (Math.abs(f) + Math.abs(turn) > 0.06) { w.go = null; w.face = null; }
    if (w.go) {
      const q = w.go[0], dx = q[0] - w.x, dy = q[1] - w.y, d = Math.hypot(dx, dy), last = w.go.length === 1; if (d < (last ? 0.12 : 0.6)) { w.go.shift(); if (!w.go.length) w.go = null; } else { const a = wrap180((Math.atan2(dx, dy) - w.yaw) * R2D) * D2R; w.yaw += clamp(a * 4, -2.6, 2.6) * dt; f = Math.abs(a) > 1.3 ? 0 : clamp(last ? d * 0.9 : 1, 0.12, 0.95) * Math.cos(a); }
    } else if (w.face) { const dx = w.face[0] - w.x, dy = w.face[1] - w.y, d = Math.hypot(dx, dy), g = SIM.data.ground(w.x, w.y), a = wrap180((Math.atan2(dx, dy) - w.yaw) * R2D) * D2R, z = Math.atan2(SIM.sim.ac.z + w.look - g - 1.7, Math.max(d, 0.4)) * 0.85; w.yaw += a * Math.min(1, dt * 4.5); w.pitch += (z - w.pitch) * Math.min(1, dt * 4); if (Math.abs(a) < 0.01 && Math.abs(z - w.pitch) < 0.01) w.face = null; }
    w.yaw += turn * 1.9 * dt; w.v += (f * 2.6 - w.v) * Math.min(1, dt * 7); if (Math.abs(w.v) < 0.01) w.v = 0; let x = w.x + Math.sin(w.yaw) * w.v * dt, y = w.y + Math.cos(w.yaw) * w.v * dt; w.step += Math.abs(w.v) * dt; if (w.go) w.pitch += (-0.06 - w.pitch) * Math.min(1, dt * 2);
    { const b = toBody(x, y), r = 0.27; let hit = false; for (const [cx, cy, hx, hy] of BODY) { const du = b[0] - cx, dv = b[1] - cy, pu = hx + r - Math.abs(du), pv = hy + r - Math.abs(dv); if (pu > 0 && pv > 0) { hit = true; if (pu < pv) b[0] = cx + Math.sign(du || 1) * (hx + r); else b[1] = cy + Math.sign(dv || 1) * (hy + r); } } if (hit) [x, y] = toWorld(b); }
    [x, y] = SIM.ramps.push(x, y, 0.3); const a = SIM.sim.ac, d = Math.hypot(x - a.x, y - a.y); if (d > 250) { x = a.x + (x - a.x) / d * 250; y = a.y + (y - a.y) / d * 250; if (!w.told) { w.told = true; SIM.ui.tip('This is as far as the walk goes. The airplane is behind you.', 4000); } } else if (d < 235) w.told = false;
    if (!SIM.data.inBounds(x, y)) return; w.x = x; w.y = y; Gd.x = x; Gd.y = y;
    if (!w.go) { const b = toBody(x, y); let k = -1, m = 1.5; POINTS.forEach((q, i) => { const e = Math.hypot(q.s[0] - b[0], q.s[1] - b[1]); if (e < m) { m = e; k = i; } }); if (k >= 0 && k !== pt) { pt = k; show(); } else if (k < 0 && pt >= 0) { pt = -1; show(); } }
    const s = Gd.site(), near = s && Math.hypot(s.door[0] - x, s.door[1] - y) < 17; if (!!near !== !!w.near) { w.near = near; show(); }
  };
  Gd.camera = () => {
    const S = SIM.scene.S, g = SIM.data.ground(w.x, w.y), h = g + 1.70 + 0.028 * Math.sin(w.step * 4.4) * Math.min(1, Math.abs(w.v)), c = Math.cos(w.pitch); S.zs = 1; S.far = false; S.clear = lerp(0.58, 1, SIM.wx.thick || 0); S.vis = 175e3; S.det = 16e3; S.close = 0.12; SIM.sim.ac.drawScale = 1;
    SIM.scene.setCamera([w.x, w.y, h], [Math.sin(w.yaw) * c, Math.cos(w.yaw) * c, Math.sin(w.pitch)], [0, 0, 1], S.viewport[0] / S.viewport[1], 66, 0); return 1;
  };
  /* Rings on the parts that can be looked at, and the way to the FBO. */
  Gd.draw = (x, W, H) => {
    Gd.marks = []; if (!Gd.on) return; const a = SIM.sim.ac, S = SIM.scene.S, b = toBody(w.x, w.y);
    POINTS.forEach((q, i) => { if ((q.s[0] - q.p[0]) * (b[0] - q.p[0]) + (q.s[1] - q.p[1]) * (b[1] - q.p[1]) <= 0) return; const d = Math.hypot(b[0] - q.p[0], b[1] - q.p[1]); if (d > 16) return; const p = toWorld(q.p), s = SIM.scene.project(p[0], p[1], a.z + q.p[2], W, H); if (!s || s[0] < 0 || s[1] < 0 || s[0] > W || s[1] > H) return; const on = i === pt, r = on ? 9 : 6; Gd.marks.push([s[0], s[1], i]); x.beginPath(); x.arc(s[0], s[1], r, 0, 7); x.fillStyle = on ? 'rgba(255,210,31,.35)' : 'rgba(255,255,255,.22)'; x.fill(); x.lineWidth = on ? 2.5 : 1.6; x.strokeStyle = on ? '#ffd21f' : 'rgba(255,255,255,.92)'; x.stroke(); });
    const f = Gd.site(); if (f) { const d = Math.hypot(f.door[0] - w.x, f.door[1] - w.y), s = d > 17 && SIM.scene.project(f.door[0], f.door[1], SIM.data.ground(f.door[0], f.door[1]) + 6.6, W, H); if (s && s[0] > 0 && s[0] < W) { x.font = '700 12.5px "B612",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; const t = f.names[0] + ' \u00b7 ' + Math.round(d) + ' m'; x.lineWidth = 3.5; x.strokeStyle = 'rgba(8,14,26,.85)'; x.strokeText(t, s[0], Math.max(s[1], 14)); x.fillStyle = '#fff'; x.fillText(t, s[0], Math.max(s[1], 14)); } }
  };
  Gd.tap = (px, py) => { let b = null; for (const [x, y, i] of Gd.marks || []) { const d = Math.hypot(x - px, y - py); if (d < 34 && (!b || d < b.d)) b = { d, i }; } if (b) Gd.goTo(b.i); };

  /* ---------------- taxiing by itself ---------------- */
  /* Follow a list of points at a taxi pace. Any touch of the stick or the power takes over. */
  Gd.taxi = (pts, name, then) => { const ac = SIM.sim.ac; Gd.auto = { pts: [[ac.x, ac.y], ...pts], i: 1, name, then, thr: 0.14 }; ac.taxi = true; ac.parked = false; ac.track = null; ac.flap = name[0] === 'r' ? 0.5 : 0; SIM.sim.ctl.brake = 0; SIM.sim.ctl.thr = 0.14; show(); };
  Gd.drive = (dt, st) => {
    const A = Gd.auto, s = SIM.sim, ac = s.ac, c = s.ctl; if (!A) return; if (SIM.ui.stick.active || Math.abs(st.x) + Math.abs(st.y) > 0.05 || Math.abs(c.thr - A.thr) > 0.03 || !ac.onGround) { Gd.auto = null; c.brake = 0; show(); return; }
    const P = A.pts, v = ac.gs, last = P.length - 1, ahead = 5.5 + v * 1.15; let i = A.i, q = P[i]; while (i < last && Math.hypot(q[0] - ac.x, q[1] - ac.y) < ahead) q = P[A.i = ++i];
    const a = P[i - 1], dx = q[0] - a[0], dy = q[1] - a[1], l = Math.hypot(dx, dy) || 1, t = clamp(((ac.x - a[0]) * dx + (ac.y - a[1]) * dy) / l + ahead, 0, l), g = [a[0] + dx / l * t, a[1] + dy / l * t], e = wrap180((Math.atan2(g[0] - ac.x, g[1] - ac.y) - ac.psi) * R2D) * D2R;
    let left = Math.hypot(q[0] - ac.x, q[1] - ac.y); const near = left; for (let k = i; k < last; k++) left += Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]); const bend = i < last ? Math.abs(wrap180((Math.atan2(P[i + 1][0] - q[0], P[i + 1][1] - q[1]) - Math.atan2(dx, dy)) * R2D)) / 90 : 0;
    if (i === last && (near < 1.2 || (near < 6 && Math.abs(e) > 1.4))) { c.x = 0; c.thr = A.thr = 0; c.brake = 1; if (v < 0.25) { const f = A.then; Gd.auto = null; c.brake = 0; ac.taxi = false; if (f) f(); SIM.ui.drawThrottle(); show(); } return; }
    const top = l > 260 ? 13 : 8, want = Math.max(1.5, Math.min(top, Math.sqrt(1.1 * left) , Math.sqrt(1.3 * near) + (i < last ? lerp(top, 3.2, clamp(bend, 0, 1)) * 0.8 : 0)) * (1 - 0.72 * clamp(Math.abs(e) / 1.1, 0, 1)));
    c.x = clamp(e * 1.9, -1, 1); c.y = 0; A.it = clamp((A.it || 0) + (want - v) * 0.010 * dt, -0.06, 0.12); c.thr = A.thr = clamp(0.12 + A.it + (want - v) * 0.045, 0, 0.42); c.brake = clamp((v - want - 0.6) * 0.28, 0, 0.6);
  };
  const alongRunway = (s) => { const j = s.join, ac = SIM.sim.ac, d = (ac.x - j.x) * j.u[0] + (ac.y - j.y) * j.u[1], o = Math.abs((ac.x - j.x) * j.u[1] - (ac.y - j.y) * j.u[0]); return o < 45 ? [[j.x + j.u[0] * d * 0.5, j.y + j.u[1] * d * 0.5]].filter(() => Math.abs(d) > 60).concat(SIM.ramps.route(s)) : SIM.ramps.route(s).slice(1); };
  Gd.toRamp = () => { const s = SIM.ramps.nearest(SIM.sim.ac.x, SIM.sim.ac.y, 4200); if (!s) return; Gd.taxi(alongRunway(s), s.names[0], () => { SIM.sim.ac.parked = true; Gd.landed = true; still = 2; }); };
  /* Which end to use: into the wind, or else the longer way ahead. */
  const endFor = (s) => { const w0 = SIM.wx.into(s.ap), r = s.join.r, pave = s.ap.rw.filter((q) => q.pv || !s.ap.rw.some((k) => k.pv)); let e = w0 && (r.le === w0 || r.he === w0) ? w0 : null; if (!e) e = SIM.wx.now && SIM.wx.mode === 'live' && SIM.wx.now.kt > 4 ? (Math.cos((wrap180(Math.atan2(s.join.u[0], s.join.u[1]) * R2D + SIM.proj.conv(s.x, s.y) - SIM.wx.now.dir)) * D2R) > 0 ? r.le : r.he) : s.join.along < s.join.len / 2 ? r.le : r.he; return { r, e, n: pave.length }; };
  Gd.toRunway = () => {
    const s = Gd.site(); if (!s) return; const { r, e } = endFor(s), rev = r.he === e, p = rev ? [r.p[2], r.p[3], r.p[0], r.p[1]] : r.p, l = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1, ux = (p[2] - p[0]) / l, uy = (p[3] - p[1]) / l, at = (d, o) => [p[0] + ux * d + uy * (o || 0), p[1] + uy * d - ux * (o || 0)], j = (s.join.x - p[0]) * ux + (s.join.y - p[1]) * uy, side = 5.5, psi = Math.atan2(ux, uy);
    const pts = [...SIM.ramps.route(s, true), ...(j > 150 ? [at(j - 60, 0), at(70, side * 0.4), at(26, side), at(18, 0), at(26, -side), at(50, -1), at(74, 0)] : [at(j + 26, 0)])];
    Gd.taxi(pts, 'runway ' + e, () => { const ac = SIM.sim.ac; ac.track = { x: p[0], y: p[1], psi }; ac.taxi = false; Gd.landed = false; { const o = own(s.ap); if (o) SIM.aware.clear(o); } SIM.ui.tip('Lined up on runway ' + e + '. Push the power all the way up when you are ready.', 9000); });
  };
  const own = (a) => { const f = SIM.airspace.stackAt(a.x, a.y, a.el).find((q) => /^[BCD]$/.test(q.f.c) && q.f.lo[1] === 'SFC'); return f ? f.f : null; };

  /* ---------------- engine ---------------- */
  Gd.shut = () => { const ac = SIM.sim.ac; Gd.auto = null; SIM.sim.ctl.thr = 0; ac.parked = true; ac.track = null; SIM.flight.engine(ac, false); SIM.ui.drawThrottle(); show(); };
  Gd.start = () => { const ac = SIM.sim.ac; if (ac.fuel < 1) { SIM.ui.tip('The tanks are empty. Get out and fill them at the FBO.', 4000); return; } SIM.sim.ctl.thr = 0; SIM.ui.drawThrottle(); SIM.flight.engine(ac, true); ac.parked = true; starting = 1; show(); };

  /* ---------------- the card with what to do next ---------------- */
  /* Called a few times a second. */
  Gd.tick = (dt) => {
    const s = SIM.sim, ac = s.ac, gs = ac.gs / KT; if (Gd.on) return; still = ac.onGround && gs < 1.2 ? still + dt : 0; if (!ac.onGround) { Gd.landed = false; Gd.auto = null; } if (starting && ac.rpm > 620) starting = 0; if (ac.parked && !ac.off && !starting && s.ctl.thr > 0.09) ac.parked = false; show();
  };
  Gd.reset = (parked) => { if (Gd.on) Gd.in(true); Gd.auto = null; Gd.landed = !!parked; still = parked ? 5 : 0; starting = 0; card = ''; };
  function show() {
    const s = SIM.sim, ac = s.ac, box = $('gnd'); if (!ac || !SIM.flight.real()) { box.hidden = true; return; } let key = '', ttl = '', txt = '', B = [], ask = null; const f = Gd.site(), far = f ? null : SIM.ramps.nearest(ac.x, ac.y, 4200), here = f && Math.hypot(ac.x - f.x, ac.y - f.y) < 75, feet = (d) => (d > 1600 ? (d / 1852).toFixed(1) + ' miles' : fmtInt(Math.round(d / FT / 50) * 50) + ' ft');
    if (Gd.on) {
      if (pt >= 0) { const q = POINTS[pt]; key = 'p' + pt + Math.round(ac.fuel); ttl = q.n; txt = q.t(ac); } else if (w.near && f) { key = 'door'; ttl = f.names[0]; txt = f.ap.id + ' ' + f.ap.n + '.'; } else { key = 'walk' + (f ? f.id : ''); ttl = 'Look around'; txt = 'Push the stick to walk, drag to look. The rings mark what a pilot checks before a flight.'; }
      if (w.near && f && pt < 0) B.push(['Go inside', () => SIM.ui.openSheet('fbo'), 1]); else { if (pt >= 0) B.push(['\u2039', () => Gd.goTo(pt - 1), 0, 'Previous part']); B.push([pt >= 0 ? 'Next' : 'Start the walk-around', () => Gd.goTo(pt + 1), 1]); if (f) B.push([f.self ? 'Fuel' : 'FBO', Gd.toDoor]); } B.push(['Get in', () => Gd.in()]);
    } else if (Gd.auto) { key = 'auto' + Gd.auto.name; ttl = 'Taxiing to ' + Gd.auto.name; txt = 'Move the stick or the power to take over.'; B = [['Stop', () => { Gd.auto = null; s.ctl.thr = 0; s.ctl.brake = 0; ac.taxi = false; SIM.ui.drawThrottle(); show(); }]]; }
    else if ((ask = SIM.finder.card(ac))) { key = ask.key; ttl = ask.ttl; txt = ask.txt; B = ask.B; }
    else if (!ac.onGround || !Gd.landed || s.view === 'overview' || SIM.travel.g || SIM.start.on) key = '';
    else if (ac.off) { key = 'off' + (f ? f.id : ''); ttl = here ? 'Parked at ' + f.names[0] : 'Engine off'; txt = here ? f.ap.id + ' ' + f.ap.n : ''; B = [['Get out', Gd.out, 1], ['Start engine', Gd.start]]; }
    else if (starting) { key = 'start'; ttl = 'Starting\u2026'; }
    else if (still > 1.2 && here) { const e = endFor(f); key = 'ramp' + e.e; ttl = 'On the ramp at ' + f.ap.id; txt = 'Or push the power up a little and steer with the stick.'; B = [['Taxi to runway ' + e.e, Gd.toRunway, 1], ['Shut down', Gd.shut]]; }
    else if (ac.gs < 22 && ac.thr < 0.3 && (f || far) && !here) { const q = f || far; key = 'land' + q.id + (still > 1.2); ttl = still > 1.2 ? 'Stopped at ' + q.ap.id : 'Down at ' + q.ap.id; txt = q.names[0] + ' is ' + feet(Math.hypot(q.x - ac.x, q.y - ac.y)) + ' away.'; B = [['Taxi there', Gd.toRamp, 1]]; if (still > 1.2) B.push(['Shut down here', Gd.shut]); }
    else if (still > 1.2) { key = 'stop'; ttl = 'Stopped'; txt = 'Add power to go again.'; B = [['Shut down', Gd.shut, 1]]; }
    if (key === card) return; card = key; box.hidden = !key; document.body.classList.toggle('gnd', !!key); if (!key) return; if (key !== 'auto') SIM.ui.hideTip(); box.innerHTML = '<h2>' + esc(ttl) + '</h2>' + (txt ? '<p>' + esc(txt) + '</p>' : ''); const row = el('div', 'r'); for (const [t, fn, main, say] of B) { const b = el('button', main ? 'pri' : '', esc(t)); b.type = 'button'; if (say) b.setAttribute('aria-label', say); b.addEventListener('click', fn); row.appendChild(b); } if (B.length) box.appendChild(row);
  }
  Gd.show = () => { card = '?'; show(); };

  /* ---------------- inside the FBO ---------------- */
  Gd.sheet = (body) => {
    const f = Gd.site(); if (!f) return; const ac = SIM.sim.ac, a = f.ap, o = SIM.wx.mode === 'live' ? SIM.wx.words() : null, max = SIM.flight.fuelMax(ac), into = SIM.wx.into(a), fr = a.fr || {};
    body.appendChild(el('p', '', '<b>' + esc(a.id + ' ' + a.n) + '</b>, ' + fmtInt(a.el) + ' ft above the sea.' + (f.names.length > 1 ? ' Also on this field: ' + esc(f.names.slice(1).join(', ')) + '.' : '')));
    body.appendChild(el('h3', '', 'Fuel')); const p = el('p'), say = () => { p.textContent = ac.type.name + ': ' + Math.round(ac.fuel) + ' of ' + Math.round(max) + ' gallons on board.'; }; say(); body.appendChild(p); const b = el('button', 'pri', 'Fill the tanks'); b.type = 'button'; b.disabled = ac.fuel > max - 0.5; b.addEventListener('click', () => { ac.fuel = max; say(); b.disabled = true; b.textContent = 'Tanks full'; }); body.appendChild(b);
    body.appendChild(el('h3', '', 'Weather')); body.appendChild(el('p', '', o ? 'Wind ' + o.wind + ', visibility ' + o.vis + ', sky ' + o.sky + '. ' + o.temp + '. Altimeter ' + o.qnh + '.' + (o.raw ? '</p><code class="raw">' + esc(o.raw) + '</code>' : '') : 'Calm and clear.'));
    body.appendChild(el('h3', '', 'The field')); body.appendChild(el('ul', 'fld', a.rw.filter((r) => r.le).map((r) => '<li>Runway ' + esc(r.le + '/' + r.he) + ', ' + fmtInt(r.len) + ' ft, ' + (r.pv ? 'paved' : 'grass or dirt') + (into && (r.le === into || r.he === into) ? '. The wind favors ' + into + '.' : '') + '</li>').join('') + Object.entries({ ATIS: 'ATIS', WX: 'Weather', GND: 'Ground', TWR: 'Tower', CTAF: 'Common traffic frequency', UNICOM: 'Unicom' }).filter(([k]) => fr[k] && !(k === 'CTAF' && fr.TWR)).map(([k, n]) => '<li>' + n + ' ' + esc(fr[k]) + '</li>').join('')));
    const c = el('button', '', 'Back outside'); c.type = 'button'; c.addEventListener('click', () => SIM.ui.closeSheet()); body.appendChild(c);
  };
  return Gd;
})();
