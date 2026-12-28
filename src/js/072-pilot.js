'use strict';
/* The hands on the controls. Two ways to fly the same airplane:
   easy   the stick asks for a climb or descent and a bank. Let go and it levels off and holds altitude. A control loop moves
          the elevator, ailerons and rudder to get there, and keeps clear of the stall and the speed limits. How fast the airplane
          climbs, speeds up, slows down and turns is still up to its engine, wing and weight.
   real   the stick is the yoke. Trim, torque, stalls and speed are yours. Only the yaw damper helps, since a screen has no pedals.
   Setting an altitude or a heading hands that axis to the autopilot in either mode, until the stick moves. */
SIM.pilot = (() => {
  const P = { mode: 'easy' }, d = D2R;
  /* Knots indicated, from the handbooks. vs, app: flaps up, 50%, 100%. */
  const T = P.T = {
    SR22T: { vs: [74, 70, 64], app: [92, 88, 80], stall: [14.6, 13.4, 12.8], vr: 77, vx: 88, vy: 103, climb: 115, vno: 176, vne: 205, vfe: [205, 150, 110], gross: 3600 },
    SR20: { vs: [71, 67, 62], app: [90, 84, 79], stall: [14.6, 13.4, 12.8], vr: 71, vx: 83, vy: 97, climb: 100, vno: 164, vne: 201, vfe: [201, 150, 110], gross: 3150 },
  };
  const mid = (a, f) => (f < 0.5 ? lerp(a[0], a[1], f * 2) : lerp(a[1], a[2], f * 2 - 1));
  P.speeds = (ac) => { const t = T[ac.type.key], f = ac.flapPos || 0, w = Math.sqrt((ac.lbs || t.gross) / t.gross); return { vs: mid(t.vs, f) * w, app: mid(t.app, f) * w, vfe: f < 0.02 ? 1e3 : f <= 0.52 ? t.vfe[1] : t.vfe[2], t }; };
  P.fresh = () => ({ ie: 0, ia: 0, ir: 0, it: 0, gs: 0, gc: 0, trim: 0, brk: 0, hdg: null, toga: false, flare: false, rate: 0, fall: 0, dv: 0, pk: 0 });
  const out = P.out = { el: 0, ail: 0, rud: 0, steer: 0, bl: 0, br: 0, flap: 0, lever: 0, g: 0 };

  /* What to do in the flare: hold off, let the speed go, sink at about 90 ft/min onto the wheels. */
  const sinkFor = (agl) => 0.36 + agl / 3.3;

  /* ctl: x right, y pull, thr, brake, rud (optional pedals). s: engine state. agl: height of the wheels, m. */
  P.fly = (ac, ctl, s, agl, dt) => {
    const k = ac.fd, t = T[ac.type.key], sp = P.speeds(ac), V = Math.max(s.V, 18), W = G0 / V, Q = clamp(60 / Math.max(s.qbar, 6), 0.35, 3.4), sf = Math.sin(s.phi), cf = Math.cos(s.phi), easy = P.mode !== 'real';
    const x = Math.abs(ctl.x) > 0.04 ? ctl.x : 0, y = Math.abs(ctl.y) > 0.04 ? ctl.y : 0, gam = Math.asin(clamp(s.vs / Math.max(Math.hypot(s.vn, s.ve, s.vs), 5), -1, 1));
    // the climb angle that would hold the present speed, from the push the airplane feels along its path
    const push = Math.asin(clamp(s.ax * Math.cos(s.alpha) - s.n * Math.sin(s.alpha), -0.5, 0.5)); k.gs += (push - k.gs) * Math.min(1, dt * 1.6);
    out.flap = ac.flap; out.lever = ctl.thr; out.steer = 0; out.bl = out.br = 0; out.rud = 0;
    const damper = () => { k.ir = clamp(k.ir + s.beta * 1.3 * dt, -0.6, 0.6); out.rud = clamp(-(s.beta * 2.4 + k.ir) + 0.55 * (s.r - W * sf * Math.cos(s.theta)) + (ctl.rud || 0), -1, 1); };
    const pull = (q) => { const e = clamp(q - s.q, -0.5, 0.5); k.ie = clamp(k.ie + e * 2.6 * dt, -1.1, 1.1); out.el = clamp(-(e * 0.55 + k.ie) * Q, -1, 1); };
    const roll = (p) => { k.ia = clamp(k.ia + (p - s.p) * 0.35 * dt, -0.35, 0.35); out.ail = clamp(p * 190.6 / (V * 3.2808) + k.ia, -1, 1); };

    if (ac.onGround) { ground(ac, ctl, s, k, t, V, dt, x, y, easy, pull, agl); return out; }
    k.brk = 0;

    /* ---- roll */
    if (x) { ac.selHdg = null; ac.track = null; } if (x || y || ac.selHdg !== null) ac.ring = null;
    const free = !easy && ac.selHdg === null && !ac.track && !ac.ring;
    if (free) { if (!x) k.ia = clamp(k.ia - s.p * 0.22 * dt, -0.25, 0.25); out.ail = clamp(x * (0.35 + 0.65 * Math.abs(x)) * clamp(1.25 - s.kias / 400, 0.6, 1) + k.ia, -1, 1); }   // hands off, the roll trim takes out what the engine's torque puts in
    else {
      let pc = 0;
      if (x) pc = x * 42 * d;
      else if (ac.track) { const r = ac.track, off = (ac.x - r.x) * Math.cos(r.psi) - (ac.y - r.y) * Math.sin(r.psi), want = r.psi - clamp(off * 0.0030, -0.45, 0.45), have = Math.atan2(ac.gvx, ac.gvy); pc = clamp(Math.atan(wrap180((want - have) * R2D) * d * 0.55 / W), -22 * d, 22 * d); }
      else if (ac.ring) { const r = ac.ring, dx = ac.x - r.x, dy = ac.y - r.y, d0 = Math.hypot(dx, dy) || 1, gs = Math.max(ac.gs, 25), want = Math.atan2(-dy, dx) - clamp((d0 - r.r) * 0.0040, -0.9, 0.9), have = Math.atan2(ac.gvx, ac.gvy); pc = clamp(-Math.atan(gs * gs / (G0 * r.r)) * clamp(2 - d0 / r.r, 0, 1) + wrap180((want - have) * R2D) * d * 0.9, -34 * d, 20 * d); }   // a turn around a point, to the left, allowing for the wind
      else if (ac.selHdg !== null) pc = clamp(wrap180(ac.selHdg - ac.hdgMag) * 1.5, -25, 25) * d;
      if (agl < 9) pc = clamp(pc, -6 * d, 6 * d);
      roll(clamp((pc - s.phi) * 2.4, -42 * d, 42 * d));
    }

    /* ---- yaw */
    damper(); if (ac.track && agl < 3.2 && easy) { const off = wrap180((ac.track.psi - ac.psi) * R2D) * d; out.rud = clamp(-off * 2.6 + s.r * 1.2, -0.9, 0.9); }   // swing the nose straight just before the wheels touch

    /* ---- pitch */
    if (y) { ac.holdAlt = null; ac.selAlt = null; ac.path = null; k.toga = k.toga && y > 0; }
    if (!easy && ac.selAlt === null && !ac.path) {
      const reach = clamp(Math.sqrt(34 / Math.max(s.qbar, 10)), 0.30, 1); k.ie = k.trim / Q; out.el = clamp(-(y * (0.45 + 0.55 * Math.abs(y)) * reach) - k.trim, -1, 1); ac.holdAlt = null;
    } else {
      let gc; const land = agl < 16 && s.vs < 0.5 && (ctl.thr < 0.42 || ac.path) && !k.toga;
      if (y) gc = (y > 0 ? 14 : 10) * d * y;
      else if (k.toga && ac.selAlt === null) { gc = clamp(k.gs + (s.kias - (s.flap > 0.1 ? t.vx + 3 : t.vy + 4)) * 0.0045, 1 * d, 13 * d); if (agl > 300 || ctl.thr < 0.6) { k.toga = false; ac.holdAlt = null; } }
      else {
        if (ac.holdAlt === null) ac.holdAlt = ac.z + V * Math.sin(gam) * 1.1; if (ac.selAlt !== null) ac.path = null; if (ac.path) ac.holdAlt = ac.path.z - ac.dist * ac.path.k;
        const to = ac.selAlt !== null ? ac.selAlt * FT : ac.holdAlt, vc = clamp((to - ac.z) * (ac.path ? 0.42 : 0.24) - (ac.path ? ac.gs * ac.path.k : 0), ac.path ? -9 : -5.1, 7.7); gc = Math.asin(clamp(vc / V, -0.3, 0.3));
        if (ac.selAlt !== null && Math.abs(to - ac.z) < 4) ac.holdAlt = to;
        if (vc > 1) gc = Math.min(gc, Math.max(k.gs + (s.kias - t.climb) * 0.004, 0.2 * d));                       // climbs take the airspeed they need
      }
      // keep flying speed: give up climb near the slow end, shallow a dive near the fast end
      const low = (sp.vs * (agl < 25 ? 1.10 : 1.24)); if (gc > k.gs) gc = lerp(gc, k.gs, sstep(low + 6, low - 1, s.kias)); if (s.kias < low - 4 && agl > 25) gc = Math.min(gc, k.gs - 1.6 * d);
      const top = Math.min(t.vne - 3, sp.vfe); if (gc < k.gs) gc = lerp(gc, Math.max(gc, k.gs), sstep(top - 13, top - 2, s.kias));
      if (ac.z > ac.type.ceil * FT) gc = Math.min(gc, (ac.type.ceil * FT - ac.z) * 0.002);
      if (land) { gc = Math.max(gc, (clamp(k.fall || 0, -2.2, 1.2) - sinkFor(agl)) / V); k.flare = true; }                                     // measured from the runway, which may slope
      let q = clamp((gc - gam) * 1.35, -0.40 * W, 0.62 * W) + W * sf * Math.tan(clamp(s.phi, -1.1, 1.1)); const am = (mid(t.stall, s.flap) - (land ? 1.6 : 2.6)) * d; q = Math.min(q, (am - s.alpha) * 2.6 + 0.02);
      pull(q); k.gc = gc;
    }

    /* ---- power, when the approach is flying itself (the G7+ has an autothrottle) */
    if (ac.at) {
      if (!ac.path) ac.at = null;
      else { const e = clamp(ac.at - s.kias, -12, 12); if (agl < 11) ctl.thr = Math.max(0, ctl.thr - dt * 0.22); else { k.dv += clamp(((s.kias - (k.pk || s.kias)) / dt - k.dv) * dt * 1.2, -0.5, 0.5); k.it = clamp(k.it + e * 0.0042 * dt, 0, 0.7); ctl.thr = clamp(ctl.thr + clamp(k.it + e * 0.026 - k.dv * 0.055 - ctl.thr, -0.30 * dt, 0.30 * dt), 0.02, 0.9); } k.pk = s.kias; out.lever = ctl.thr; }
    }
    return out;
  };

  /* ---------------- wheels on the ground ---------------- */
  function ground(ac, ctl, s, k, t, V, dt, x, y, easy, pull, agl) {
    const gs = Math.hypot(s.vn, s.ve), idle = ctl.thr < 0.05, up = y > 0.12; k.flare = false;
    // direction: the stick turns the airplane; hands off keeps it straight
    if (x || gs < 1.2) k.hdg = null; else if (k.hdg === null) k.hdg = ac.track && Math.abs(wrap180((ac.track.psi - ac.psi) * R2D)) < 25 ? ac.track.psi : ac.psi;
    const most = Math.min(26 * D2R, 0.24 * G0 / Math.max(gs, 1)); let rc = x * most; if (k.hdg !== null) { rc = wrap180((k.hdg - ac.psi) * R2D) * D2R * 1.4; if (ac.track) rc -= clamp(((ac.x - ac.track.x) * Math.cos(ac.track.psi) - (ac.y - ac.track.y) * Math.sin(ac.track.psi)) * 0.006, -0.06, 0.06); rc = clamp(rc, -most, most); }
    k.rate = clamp(k.rate + (rc - s.r) * 0.9 * dt, -0.3, 0.3); const w = Math.max(gs, 1.1), a = Math.atan((rc + k.rate + (rc - s.r) * 0.25) * 2.24 / w); out.steer = clamp(a / (60 * D2R), -1, 1);
    out.rud = clamp(-(rc - s.r) * sstep(8, 22, gs) * 3.0 - rc * 0.6 + (ctl.rud || 0), -1, 1); out.ail = easy ? clamp(-s.phi * 3 - s.p * 0.5, -0.5, 0.5) : x * 0.6;
    // brakes: the brake button, or gently by themselves after landing with the power off
    const auto = easy && idle && !ac.taxi ? (gs > 14 ? 0.30 : 0.42) : 0; k.brk += (Math.max(ctl.brake || 0, auto, ac.parked ? 1 : 0) - k.brk) * Math.min(1, dt * 3.5); out.bl = out.br = k.brk;
    // pitch: rotate when asked at flying speed, let the nose down gently after landing
    if (!easy) { out.el = clamp(-y - k.trim * 0.6, -1, 1); k.ie = -out.el / 1.2; return; }
    const rot = ctl.thr > 0.35 && ((up && s.kias > t.vr - 5) || s.kias > t.vr + 7);
    if (rot) { pull(clamp((8.2 * D2R - s.theta) * 1.7, -3 * D2R, 5 * D2R)); k.toga = ctl.thr > 0.6; ac.holdAlt = null; }
    else if (!s.wn && gs > 15) pull(clamp((-0.5 * D2R - s.theta) * 0.9, -2.6 * D2R, 2 * D2R));
    else { k.ie *= 1 - Math.min(1, dt * 2); out.el = -0.04; }
  }
  /* Trim: takes over the pressure the stick is holding, so the airplane stays put when it is let go. */
  P.trim = (ac, ctl) => { const s = SIM.fdm.state(); if (!s || P.mode !== 'real') return; const k = ac.fd, reach = clamp(Math.sqrt(34 / Math.max(s.qbar, 10)), 0.30, 1), y = ctl.y; k.trim = clamp(k.trim + y * (0.45 + 0.55 * Math.abs(y)) * reach, -0.5, 0.8); };
  /* Going from one way of flying to the other: start from the trim the airplane has now. */
  P.set = (mode, ac) => { if (mode === P.mode) return; const s = SIM.fdm.state(); if (s && ac && !ac.onGround) ac.fd.trim = clamp(ac.fd.ie * clamp(60 / Math.max(s.qbar, 6), 0.35, 3.4), -0.5, 0.8); else if (ac) ac.fd.trim = 0; P.mode = mode; if (ac) ac.holdAlt = null; };
  P.nudge = (ac, u) => { ac.fd.trim = clamp(ac.fd.trim + u, -0.5, 0.8); };
  return P;
})();
