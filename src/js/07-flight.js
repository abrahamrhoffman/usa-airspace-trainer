'use strict';
/* Flight model: a point-mass aircraft with real power, drag and atmosphere, flown through an
   envelope-protected control law. Stick left/right sets bank, fore/aft sets flight-path angle; releasing
   the stick levels the wings and holds altitude. Numbers are tuned to Cirrus published performance. */
SIM.flight = (() => {
  const Fl = {};
  const S_WING = 13.46;   // m2 (144.9 sq ft), same wing on both
  Fl.TYPES = {
    SR22T: {
      key: 'SR22T', name: 'Cirrus SR22T', engine: 'Continental TSIO-550-K \u00b7 315 hp turbocharged', hp: 315, turbo: true, crit: 25000 * FT,
      mass: 1633, cd0: 0.0268, k: 0.043, eta: 0.85, v0: 35, vs0: 60, vne: 205, vy: 103, vr: 75, ceil: 25000, accent: new Float32Array([0.66, 0.05, 0.07]), accent2: new Float32Array([0.16, 0.17, 0.19]),
      book: { cruise: '213 KTAS max', climb: '1,203 fpm', ceiling: '25,000 ft', stall: '60 KCAS', gross: '3,600 lb' },
    },
    SR20: {
      key: 'SR20', name: 'Cirrus SR20', engine: 'Lycoming IO-390-C3B6 \u00b7 215 hp', hp: 215, turbo: false, crit: 0,
      mass: 1429, cd0: 0.0238, k: 0.043, eta: 0.875, v0: 39, vs0: 57, vne: 200, vy: 96, vr: 68, ceil: 17500, accent: new Float32Array([0.05, 0.30, 0.62]), accent2: new Float32Array([0.42, 0.46, 0.50]),
      book: { cruise: '155 KTAS max', climb: '781 fpm', ceiling: '17,500 ft', stall: '57 KCAS', gross: '3,150 lb' },
    },
  };

  Fl.create = (typeKey) => ({
    type: Fl.TYPES[typeKey] || Fl.TYPES.SR22T, x: 0, y: 0, z: 2000, psi: 0, gamma: 0, phi: 0, theta: 0, V: 80, thr: 0.7,
    onGround: false, holdAlt: null, selAlt: null, selHdg: null, ias: 0, vs: 0, n: 1, stall: false, event: null, t: 0, dist: 0,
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

  Fl.place = (ac, o) => {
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
  Fl.step = (ac, ctl, dt, magVar) => {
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
  return Fl;
})();
