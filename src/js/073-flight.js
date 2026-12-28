'use strict';
/* The airplane as the rest of the simulator sees it: position on the map grid, attitude, speeds, and what just happened to it.
   The flying itself is done by JSBSim (071-fdm.js) with the pilot's hands from 072-pilot.js. If that engine cannot start in
   this browser, a simpler point-mass model at the end of this file takes over, so the airspace can still be flown. */
SIM.flight = (() => {
  const Fl = {};
  const S_WING = 13.46;   // m2 (144.9 sq ft), same wing on both
  Fl.TYPES = {
    SR22T: {
      key: 'SR22T', name: 'Cirrus SR22T', engine: 'Continental TSIO-550-K \u00b7 315 hp turbocharged', hp: 315, turbo: true, crit: 25000 * FT,
      mass: 1633, cd0: 0.0298, k: 0.0419, eta: 0.85, v0: 35, vs0: 61, vne: 205, vy: 103, vr: 77, ceil: 25000, accent: new Float32Array([0.66, 0.05, 0.07]), accent2: new Float32Array([0.16, 0.17, 0.19]),
      book: { cruise: '213 KTAS max', climb: '1,203 fpm', ceiling: '25,000 ft', stall: '61 KCAS', gross: '3,600 lb' },
    },
    SR20: {
      key: 'SR20', name: 'Cirrus SR20', engine: 'Lycoming IO-390-C3B6 \u00b7 215 hp', hp: 215, turbo: false, crit: 0,
      mass: 1429, cd0: 0.0280, k: 0.0419, eta: 0.86, v0: 36, vs0: 60, vne: 201, vy: 97, vr: 71, ceil: 17500, accent: new Float32Array([0.05, 0.30, 0.62]), accent2: new Float32Array([0.42, 0.46, 0.50]),
      book: { cruise: '155 KTAS max', climb: '781 fpm', ceiling: '17,500 ft', stall: '60 KCAS', gross: '3,150 lb' },
    },
  };

  Fl.create = (typeKey) => ({
    type: Fl.TYPES[typeKey] || Fl.TYPES.SR22T, x: 0, y: 0, z: 2000, psi: 0, gamma: 0, phi: 0, theta: 0, V: 80, thr: 0.7,
    onGround: false, holdAlt: null, selAlt: null, selHdg: null, ias: 0, vs: 0, n: 1, stall: false, event: null, t: 0, dist: 0,
    flap: 0, flapPos: 0, alpha: 0, beta: 0, gs: 0, gvx: 0, gvy: 0, hdgMag: 0, rpm: 0, pct: 0, gph: 0, fuel: 0, lbs: 0, track: null, at: null, parked: false, off: false, fd: SIM.pilot ? SIM.pilot.fresh() : null,
  });

  function power(ac, thr) {
    const t = ac.type, sig = isaRho(ac.z) / 1.225;
    const lapse = t.turbo ? (ac.z <= t.crit ? 1 : Math.max(0, 1 - (ac.z - t.crit) / 1500)) : Math.max(0, 1.132 * sig - 0.132);
    return t.hp * 745.7 * thr * lapse;
  }
  function thrust(ac, thr, V) {
    const v = Math.max(V, 20);
    return power(ac, thr) * ac.type.eta * (1 - Math.exp(-v / ac.type.v0)) / v;
  }
  function drag(ac, V, n) {
    const t = ac.type, q = 0.5 * isaRho(ac.z) * V * V, cl = n * t.mass * G0 / (q * S_WING);
    return { D: q * S_WING * (t.cd0 + t.k * cl * cl), cl };
  }
  /* Throttle needed for level flight at a true airspeed. */
  Fl.levelThrottle = (ac, V) => {
    const D = drag(ac, V, 1).D, full = thrust(ac, 1, V);
    return clamp(D / Math.max(full, 1), 0.05, 1);
  };
  /* Best sustained climb (fpm) at full power, scanning speeds. Used for the spec sheet and sanity checks. */
  Fl.bestClimb = (typeKey, altFt) => {
    const ac = Fl.create(typeKey); ac.z = altFt * FT;
    let best = -1e9, at = 0;
    for (let kias = 60; kias < 180; kias += 1) {
      const V = kias * KT / Math.sqrt(isaRho(ac.z) / 1.225), ex = (thrust(ac, 1, V) - drag(ac, V, 1).D) * V / (ac.type.mass * G0);
      if (ex > best) { best = ex; at = kias; }
    }
    return { fpm: best / FT * 60, kias: at };
  };
  Fl.maxLevel = (typeKey, altFt, thr) => {
    const ac = Fl.create(typeKey); ac.z = altFt * FT;
    let v = 30;
    for (let V = 30; V < 140; V += 0.25) if (thrust(ac, thr, V) >= drag(ac, V, 1).D) v = V;
    return v / KT;
  };

  const simple = {};
  simple.place = (ac, o) => {
    ac.x = o.x; ac.y = o.y; ac.psi = (o.hdg || 0) * D2R; ac.gamma = 0; ac.phi = 0; ac.theta = 0;
    ac.onGround = !!o.ground;
    const g = SIM.data.ground(ac.x, ac.y);
    if (ac.onGround) { ac.z = g + 1.2; ac.V = 0; ac.thr = 0; } else {
      ac.z = Math.max(o.altFt * FT, g + (o.climbTo ? 90 : 150));
      const kias = o.kias || (ac.type.key === 'SR22T' ? 160 : 135);
      ac.V = kias * KT / Math.sqrt(isaRho(ac.z) / 1.225);
      ac.thr = Fl.levelThrottle(ac, ac.V);
      // on final: trimmed for the slope, and the autopilot follows it until the stick moves
      if (o.descend) { const a = o.descend * D2R, d = drag(ac, ac.V, 1).D - ac.type.mass * G0 * Math.sin(a); ac.gamma = -a; ac.vs = -ac.V * Math.sin(a); ac.path = { z: ac.z, d: 0, k: Math.tan(a) }; ac.thr = clamp(d / thrust(ac, 1, ac.V), 0.06, 1); }
    }
    ac.holdAlt = ac.z; ac.selAlt = null; ac.selHdg = null; ac.stall = false; ac.event = null; if (!o.descend) { ac.vs = 0; ac.path = null; } ac.dist = 0;
    // just off the runway: full power, already climbing, and the autopilot levels off at the chosen altitude
    if (!ac.onGround && o.climbTo) { ac.thr = 1; ac.selAlt = o.climbTo; ac.gamma = Math.max(0.02, Math.min(6 * D2R, Math.asin(clamp((thrust(ac, 1, ac.V) - drag(ac, ac.V, 1).D) / (ac.type.mass * G0), 0, 0.3)))); ac.vs = ac.V * Math.sin(ac.gamma); ac.theta = ac.gamma + 0.05; }
    ac.ias = ac.V * Math.sqrt(isaRho(ac.z) / 1.225) / KT;
    return ac.thr;
  };

  /* Advance the aircraft. ctl: {x, y, thr} with x right-positive, y pull-positive, thr 0..1. magVar in degrees east. */
  simple.step = (ac, ctl, dt, magVar) => {
    const t = ac.type, D = SIM.data, W = t.mass * G0;
    ac.t += dt;
    ac.thr += clamp(ctl.thr - ac.thr, -dt / 1.0, dt / 1.0);
    const rho = isaRho(ac.z), sig = rho / 1.225, sq = Math.sqrt(sig);
    const g = D.ground(ac.x, ac.y);

    if (ac.onGround) {
      const T = thrust(ac, ac.thr, ac.V), q = 0.5 * rho * ac.V * ac.V, Dg = q * S_WING * (t.cd0 + 0.02);
      const brake = ac.thr < 0.06 ? 0.30 : 0.03;
      ac.V = Math.max(0, ac.V + ((T - Dg) / t.mass - brake * G0 * (ac.V > 0.1 ? 1 : 0)) * dt);
      ac.psi += ctl.x * 22 * D2R * dt * clamp(ac.V / 12, 0.15, 1);
      ac.x += ac.V * Math.sin(ac.psi) * dt; ac.y += ac.V * Math.cos(ac.psi) * dt;
      ac.z = D.ground(ac.x, ac.y) + 1.2; ac.gamma = 0; ac.phi = 0; ac.vs = 0; ac.n = 1;
      ac.ias = ac.V * sq / KT; ac.theta = 0; ac.stall = false;
      if (ac.ias >= t.vr && ctl.y > 0.12) { ac.onGround = false; ac.gamma = 2.5 * D2R; ac.holdAlt = null; ac.event = { k: 'liftoff' }; }
      else if (ac.ias >= t.vr + 14) { ac.onGround = false; ac.gamma = 2 * D2R; ac.holdAlt = null; ac.event = { k: 'liftoff' }; }
      ac.dist += ac.V * dt;
      return;
    }

    const V = Math.max(ac.V, 20);
    const n = Math.min(1 / Math.max(Math.cos(ac.phi), 0.38), 2.6);
    const T = thrust(ac, ac.thr, V), dr = drag(ac, V, n);
    const ias = V * sq / KT;
    const gSust = Math.asin(clamp((T - dr.D) / W, -0.6, 0.6));   // climb angle that holds the present speed

    // ---- pitch axis: stick commands flight-path angle; hands-off holds or captures altitude
    let gc;
    if (Math.abs(ctl.y) > 0.04) {
      gc = (ctl.y > 0 ? 12 : 9) * D2R * ctl.y;
      ac.holdAlt = null; ac.selAlt = null; ac.path = null;
    } else {
      if (ac.holdAlt === null) ac.holdAlt = ac.z + V * Math.sin(ac.gamma) * 0.8;
      if (ac.selAlt !== null) ac.path = null; if (ac.path) ac.holdAlt = ac.path.z - ac.dist * ac.path.k;
      const tgt = ac.selAlt !== null ? ac.selAlt * FT : ac.holdAlt;
      const vsC = clamp((tgt - ac.z) * (ac.path ? 0.5 : 0.20) - (ac.path ? V * ac.path.k : 0), -6.1, 7.6);   // about -1,200 to +1,500 fpm, less if power-limited
      gc = Math.asin(clamp(vsC / V, -0.3, 0.3));
      if (ac.selAlt !== null && Math.abs(tgt - ac.z) < 4) { ac.holdAlt = tgt; }
    }
    // ---- envelope protection: trade climb for speed near Vy, shallow the dive near Vne
    if (gc > gSust) gc = lerp(gc, gSust, sstep(t.vy + 4, t.vy - 3, ias));
    if (ias < t.vy - 6) gc = Math.min(gc, gSust - 1.5 * D2R);
    if (gc < gSust) gc = lerp(gc, Math.max(gc, gSust), sstep(t.vne - 14, t.vne - 3, ias));
    if (ac.z > t.ceil * FT) gc = Math.min(gc, (t.ceil * FT - ac.z) * 0.002);
    ac.gamma += clamp((gc - ac.gamma) * 2.2 * dt, -4.5 * D2R * dt, 4.5 * D2R * dt);

    // ---- roll axis: stick commands bank; hands-off levels the wings or turns to a selected heading
    let pc = 0;
    if (Math.abs(ctl.x) > 0.04) { pc = ctl.x * 40 * D2R; ac.selHdg = null; }
    else if (ac.selHdg !== null) {
      const mag = wrap360(ac.psi * R2D + SIM.proj.conv(ac.x, ac.y) - magVar);
      pc = clamp(wrap180(ac.selHdg - mag) * 1.5, -25, 25) * D2R;
    }
    ac.phi += clamp((pc - ac.phi) * 3.2 * dt, -32 * D2R * dt, 32 * D2R * dt);
    ac.psi = (ac.psi + G0 * Math.tan(ac.phi) / V * dt + 2 * Math.PI) % (2 * Math.PI);

    // ---- energy and position
    ac.V = Math.max(18, V + ((T - dr.D) / t.mass - G0 * Math.sin(ac.gamma)) * dt);
    const cg = Math.cos(ac.gamma), sg = Math.sin(ac.gamma);
    ac.x += ac.V * cg * Math.sin(ac.psi) * dt; ac.y += ac.V * cg * Math.cos(ac.psi) * dt; ac.z += ac.V * sg * dt;
    ac.dist += ac.V * cg * dt;
    ac.vs = ac.V * sg; ac.n = n; ac.ias = ac.V * sq / KT;
    ac.stall = ac.ias < t.vs0 * Math.sqrt(n) * 1.02;
    if (ac.stall) ac.gamma -= 5 * D2R * dt;
    const alpha = clamp(dr.cl / 0.095 - 2, -2, 14) * D2R;
    ac.theta = lerp(ac.theta, ac.gamma + alpha, clamp(dt * 6, 0, 1));

    // ---- ground contact
    const g2 = D.ground(ac.x, ac.y);
    if (ac.z <= g2 + 1.2) {
      const sink = -ac.vs / FT * 60;
      if (sink < 900 && Math.abs(ac.phi) < 14 * D2R && ac.ias < 125) {
        ac.onGround = true; ac.z = g2 + 1.2; ac.gamma = 0; ac.phi = 0; ac.selAlt = null; ac.selHdg = null;
        ac.event = { k: 'touchdown', sink: Math.max(0, sink) };
      } else {
        ac.event = { k: 'terrain', sink };
      }
    }
    if (!D.inBounds(ac.x, ac.y)) ac.event = { k: 'edge' };
  };

  /* ---------------- the real thing ---------------- */
  const E = SIM.fdm, Pi = SIM.pilot, RIDE = 1.17, FUEL = { SR22T: [92, [[0, 2.6], [0.25, 7.5], [0.55, 12.7], [0.65, 14.6], [0.75, 16.4], [0.85, 18.3], [0.92, 27], [1, 38.5]]], SR20: [56, [[0, 2.0], [0.25, 5.6], [0.5, 9.0], [0.6, 10.4], [0.72, 12.0], [0.82, 14.2], [0.9, 15.8], [1, 17.6]]] };
  let raw = null, seen = null, left = 0, still = 0, tick = 0, off = [0, 0];                       // engine position, what was last handed out, time not yet stepped, time off the wheels
  Fl.real = () => !!(E && E.ready); Fl.fuelMax = (ac) => FUEL[ac.type.key][0];
  const gauge = (T, v) => { let i = 0; while (i < T.length - 2 && T[i + 1][0] < v) i++; return lerp(T[i][1], T[i + 1][1], clamp((v - T[i][0]) / (T[i + 1][0] - T[i][0]), 0, 1.2)); };
  const ground = (x, y) => SIM.data.ground(x, y);
  /* What the wheels are rolling on. */
  Fl.surface = (x, y) => {
    for (const a of SIM.data.world.airports) { if (Math.abs(a.x - x) > 6000 || Math.abs(a.y - y) > 6000) continue; for (const r of a.rw) { const dx = r.p[2] - r.p[0], dy = r.p[3] - r.p[1], L = Math.hypot(dx, dy), u = ((x - r.p[0]) * dx + (y - r.p[1]) * dy) / L, w = Math.abs((x - r.p[0]) * dy - (y - r.p[1]) * dx) / L; if (u > -60 && u < L + 60 && w < r.wid * FT / 2 + 3) return r.pv ? 'paved' : 'grass'; } }
    return SIM.field && SIM.field.ramp && SIM.field.ramp(x, y) ? 'paved' : 'grass';
  };
  function take(ac, s, magVar) {
    const P = SIM.proj, [px, py] = P.fwd(s.lon, s.lat); raw.x = px + off[0]; raw.y = py + off[1]; raw.z = s.h + 0.158 * Math.cos(s.theta) * Math.cos(s.phi);
    const c = P.conv(raw.x, raw.y) * D2R, cc = Math.cos(c), sc = Math.sin(c); ac.gvx = s.ve * cc - s.vn * sc; ac.gvy = s.ve * sc + s.vn * cc; ac.gs = Math.hypot(ac.gvx, ac.gvy);
    ac.psi = (s.psi - c + 4 * Math.PI) % (2 * Math.PI); ac.phi = s.phi; ac.theta = s.theta; ac.vs = s.vs; ac.V = s.V; ac.gamma = Math.asin(clamp(s.vs / Math.max(Math.hypot(ac.gs, s.vs), 4), -1, 1)); ac.ias = s.kias; ac.n = s.n; ac.alpha = s.alpha; ac.beta = s.beta;
    ac.flapPos = s.flap; ac.rpm = s.rpm; ac.lbs = s.lbs; ac.pct = Math.max(0, s.hp / ac.type.hp); ac.hdgMag = wrap360(s.psi * R2D - magVar); ac.x = raw.x; ac.y = raw.y; ac.z = raw.z;
  }
  const note = (ac) => { seen = { x: ac.x, y: ac.y, z: ac.z, V: ac.V, psi: ac.psi, phi: ac.phi, gamma: ac.gamma, key: ac.type.key, ground: ac.onGround }; };
  const moved = (ac) => !seen || seen.x !== ac.x || seen.y !== ac.y || seen.z !== ac.z || seen.V !== ac.V || seen.psi !== ac.psi || seen.phi !== ac.phi || seen.gamma !== ac.gamma || seen.key !== ac.type.key || seen.ground !== ac.onGround;
  /* Hand the airplane to the engine as it now stands. Used after every jump, trip, skip or change of airplane. */
  function settle(ac, ctl) {
    const P = SIM.proj, was = Object.assign({}, ac), [lon, lat] = P.inv(ac.x, ac.y), c = P.conv(ac.x, ac.y) * D2R, g = ground(ac.x, ac.y); if (Fl.weather) Fl.weather(ac); if (ac.ias > 145 || ac.V > 95) ac.flap = 0;
    E.use(ac.type.key); if (seen && seen.key !== ac.type.key) { ac.fuel = 0; } if (!(ac.fuel > 0)) ac.fuel = FUEL[ac.type.key][0]; tank(ac); raw = {}; off = [0, 0]; left = 0; still = 0; tick = 0; ac.fd = Object.assign(Pi.fresh(), { trim: 0, toga: !ac.onGround && ac.fd && ac.fd.toga });
    const r = E.put({ lat, lon, h: ac.z - 0.158, g, psi: ac.psi + c, gamma: ac.gamma, phi: ac.phi, V: ac.V, flap: ac.flap, power: ctl.thr, ground: ac.onGround, stopped: ac.off });
    if (!ac.onGround) {   // let the engine and the controls settle, then set the airplane back where it was asked to be
      ac.fd.ie = -r.el * E.state().qbar / 60; const keep = [ac.holdAlt, ac.selAlt, ac.path, ac.at, ac.track, ctl.thr, ac.dist], hands = { x: 0, y: 0, thr: ctl.thr };
      for (let i = 0; i < 150; i++) { take(ac, E.state(), 0); const cmd = Pi.fly(ac, hands, E.state(), 300, E.DT); cmd.g = g; E.step(cmd); if (i % 50 === 49) E.set('position/h-sl-ft', (was.z - 0.158) / FT); }
      [ac.holdAlt, ac.selAlt, ac.path, ac.at, ac.track, ctl.thr, ac.dist] = keep; if (ac.path) ac.path = Object.assign({}, ac.path); E.set('position/h-sl-ft', (was.z - 0.158) / FT);
    }
    const s = E.read(), [px, py] = P.fwd(s.lon, s.lat); off = [was.x - px, was.y - py]; take(ac, s, 0); if (!ac.onGround) { ac.x = raw.x = was.x; ac.y = raw.y = was.y; } note(ac);
  }
  const tank = (ac) => { E.set('propulsion/fuel_freeze', 1); for (const i of ['', '[1]']) E.set('propulsion/tank' + i + '/contents-lbs', Math.max(ac.fuel, 0.05) * 3); };
  const real = {};
  real.place = (ac, o) => {
    const g = ground(o.x, o.y), t = Pi.T[ac.type.key]; ac.x = o.x; ac.y = o.y; ac.psi = (o.hdg || 0) * D2R; ac.gamma = 0; ac.phi = 0; ac.theta = 0; ac.vs = 0; ac.onGround = !!o.ground; ac.off = !!o.stopped; ac.parked = !!o.stopped; ac.taxi = !!o.stopped; ac.fuel = 0; ac.stall = false; ac.event = null; ac.selAlt = null; ac.selHdg = null; ac.path = null; ac.track = null; ac.at = null; ac.dist = 0; ac.flap = o.flap !== undefined ? o.flap : 0; ac.fd = Pi.fresh(); ac.lbs = t.gross;
    const ctl = { x: 0, y: 0, thr: 0 }; E.use(ac.type.key);
    if (ac.onGround) { ac.z = g + RIDE; ac.V = 0; if (!o.stopped && !o.ramp) { if (o.flap === undefined) ac.flap = 0.5; ac.track = { x: ac.x, y: ac.y, psi: ac.psi }; } }
    else {
      ac.z = Math.max(o.altFt * FT, g + (o.climbTo ? 90 : 150)); let kias = o.kias || (ac.type.key === 'SR22T' ? 160 : 135); const tas = (k) => k * KT / Math.sqrt(isaRho(ac.z) / 1.225);
      if (o.climbTo) { ac.flap = 0; kias = t.climb; ctl.thr = 1; ac.selAlt = o.climbTo; ac.V = tas(kias); ac.gamma = (ac.type.key === 'SR22T' ? 5.2 : 4.3) * D2R; }
      else if (o.descend) { const a = o.descend * D2R; if (o.flap === undefined) ac.flap = 0.5; kias = t.app[1]; ac.V = tas(kias); ac.gamma = -a; ac.path = { z: ac.z, d: 0, k: Math.tan(a) }; ac.track = { x: ac.x, y: ac.y, psi: ac.psi }; ac.at = kias; ctl.thr = 0.16; ac.fd.it = 0.13; }
      else { ac.V = tas(kias); ctl.thr = Fl.levelThrottle(ac, ac.V); }
      ac.ias = kias;
    }
    ac.holdAlt = ac.selAlt === null ? ac.z : null; ac.thr = ctl.thr; settle(ac, ctl); ac.holdAlt = ac.selAlt === null ? ac.z : null; if (ac.at) { ac.fd.it = ctl.thr; } ac.thr = ctl.thr; return ctl.thr;
  };
  real.step = (ac, ctl, dt, magVar) => {
    const D = SIM.data; if (moved(ac)) settle(ac, ctl); else { ac.x = raw.x; ac.y = raw.y; ac.z = raw.z; } if (Fl.weather) Fl.weather(ac);
    ac.t += dt; left += dt; let n = Math.floor(left / E.DT + 1e-6); left = Math.max(0, left - n * E.DT); const x0 = ac.x, y0 = ac.y, g0 = ground(x0, y0), gx = (ground(x0 + 14, y0) - ground(x0 - 14, y0)) / 28, gy = (ground(x0, y0 + 14) - ground(x0, y0 - 14)) / 28;
    if ((tick -= dt) <= 0) { tick = 0.3; if (ac.z - g0 < 30) E.surface(Fl.surface(x0, y0)); const f = FUEL[ac.type.key][1]; ac.gph = ac.off ? 0 : gauge(f, ac.pct); tank(ac); }
    for (; n > 0; n--) {
      const s = E.state(), g = g0 + gx * (ac.x - x0) + gy * (ac.y - y0), agl = ac.z - RIDE - g, was = ac.vs; ac.fd.fall += (gx * ac.gvx + gy * ac.gvy - ac.fd.fall) * 0.02; const c = Pi.fly(ac, ctl, s, agl, E.DT); c.g = g; E.step(c); take(ac, s, magVar); ac.dist += ac.gs * E.DT; ac.fuel = Math.max(0, ac.fuel - ac.gph * E.DT / 3600); ac.thr = ctl.thr;
      const on = s.wl || s.wr; ac.stall = !ac.onGround && s.alpha > (Pi.T[ac.type.key].stall[0] - (s.flap > 0.3 ? 1.6 : 0) - 3.2) * D2R && s.kias > 25;
      if (ac.onGround) { still = on || s.wn ? 0 : still + E.DT; if (still > 0.3 && agl > 0.4) { ac.onGround = false; ac.parked = false; ac.taxi = false; still = 0; ac.track = null; ac.holdAlt = null; ac.fd.ie = -s.qbar / 60 * c.el; ac.event = { k: 'liftoff' }; } }
      else if (on) { const sink = Math.max(0, -was / FT * 60); ac.onGround = true; ac.taxi = false; ac.selAlt = null; ac.selHdg = null; ac.path = null; ac.at = null; still = 0; ac.event = sink > 1000 || Math.abs(ac.phi) > 0.4 ? { k: 'terrain', sink, why: 'hard' } : D.wet && D.wet(ac.x, ac.y) && Fl.surface(ac.x, ac.y) === 'grass' ? { k: 'terrain', sink, why: 'water' } : { k: 'touchdown', sink }; }
      if (agl < 2.6 && E.scrape(s)) ac.event = { k: 'terrain', sink: Math.max(0, -was / FT * 60), why: 'scrape' };
      if (ac.fuel <= 0 && !ac.off) { ac.off = true; E.stop(); ac.event = ac.event || { k: 'fuel' }; }
      if (!Number.isFinite(ac.x + ac.y + ac.z + ac.V)) { Object.assign(ac, seen, { z: ground(seen.x, seen.y) + 450, V: 75, gamma: 0, phi: 0, onGround: false }); raw = {}; settle(ac, ctl); ac.event = { k: 'terrain', sink: 0, why: 'lost' }; }
      if (ac.event) break;
    }
    if (!D.inBounds(ac.x, ac.y)) ac.event = { k: 'edge' };
    if (!ac.event) { ac.x = raw.x + ac.gvx * left; ac.y = raw.y + ac.gvy * left; ac.z = raw.z + (ac.onGround ? 0 : ac.vs * left); } note(ac);
  };
  Fl.engine = (ac, on) => { if (!Fl.real()) return; ac.off = !on; if (on) { ac.parked = false; E.start(); } else E.stop(); };
  Fl.place = (ac, o) => (Fl.real() ? real : simple).place(ac, o);
  Fl.step = (ac, ctl, dt, magVar) => (Fl.real() ? real : simple).step(ac, ctl, dt, magVar);
  return Fl;
})();
