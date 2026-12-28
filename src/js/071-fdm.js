'use strict';
/* Flight dynamics: JSBSim, the open-source engine FlightGear flies on, compiled to WebAssembly (engine/). It solves the six
   degrees of freedom 120 times a second: lift and drag with a real stall, the propeller and engine, the landing gear, wind and
   turbulence. The SR22T and SR20 are described in engine/aircraft.json, made by tools/flight/airplanes.py from the handbooks.

   This file starts the engine, puts an airplane into it in trim, steps it and reads it back into the simulator's own terms
   (metres, radians, map grid). The pilot's hands are in 072-pilot.js. */
SIM.fdm = (() => {
  const X = { ready: false, failed: '', DT: 1 / 120 }, F = 3.280839895, craft = {};
  let M = null, E = null, C = null;                                    // the module, the airplane in use, and its record
  const get = (n) => E.GetPropertyValue(n), set = (n, v) => { E.SetPropertyValue(n, v); };
  X.get = get; X.set = set;

  /* files: { js: module factory, wasm: bytes, craft: { 'aircraft/sr22t/sr22t.xml': text, ... } } */
  X.load = async (files) => {
    const said = []; M = await files.js({ wasmBinary: files.wasm, print: () => {}, printErr: (t) => { if (said.length < 20) said.push(t); } }); X.said = said;
    const dir = (p) => { let at = ''; for (const s of p.split('/').slice(1, -1)) { at += '/' + s; if (!M.FS.analyzePath(at).exists) M.FS.mkdir(at); } };
    for (const [n, text] of Object.entries(files.craft)) { const p = '/sim/' + n; dir(p); M.FS.writeFile(p, text); }
    for (const key of ['SR22T', 'SR20']) {
      const e = new M.FGFDMExec(); e.SetDebugLevel(0); e.SetRootDir('/sim'); e.SetAircraftPath('aircraft'); e.SetEnginePath('engine'); e.SetSystemsPath('systems'); e.Setdt(X.DT);
      if (!e.LoadModel(key.toLowerCase(), true)) throw new Error('flight engine: ' + key + ' did not load. ' + said.slice(-2).join(' '));
      craft[key] = { e, key, st: {}, up: false };
    }
    X.ready = true;
  };
  /* Fetch the engine and the airplanes. Resolves to true when it is ready; if this browser cannot run it, to false. */
  X.open = () => X.job || (X.job = (async () => {
    const at = (n) => new URL('engine/' + n, document.baseURI).href, ok = (r) => { if (!r.ok) throw new Error(r.url + ' ' + r.status); return r; };
    try { const [wasm, craft, js] = await Promise.all([fetch(at('jsbsim.wasm')).then(ok).then((r) => r.arrayBuffer()), fetch(at('aircraft.json')).then(ok).then((r) => r.json()), import(at('jsbsim.js'))]); await X.load({ js: js.default, wasm, craft }); return true; }
    catch (e) { X.failed = String(e && e.message || e); console.warn('flight engine', e); return false; }
  })());
  X.use = (key) => { if (C && C.key === key) return; C = craft[key]; E = C.e; C.up = false; };

  /* ---------------- air ---------------- */
  /* What the air is doing at the airplane: wind towards north, east and down (m/s), temperature away from standard (deg C),
     sea-level pressure (hPa), how rough it is (0 to 7) and the wind near the ground that stirs it (m/s). The weather fills it in. */
  X.air = { n: 0, e: 0, d: 0, dT: 0, p: 1013.25, rough: 0, w20: 0 };
  function breathe() {
    const a = X.air; set('atmosphere/wind-north-fps', a.n * F); set('atmosphere/wind-east-fps', a.e * F); set('atmosphere/wind-down-fps', a.d * F);
    if (C.dT !== a.dT) { C.dT = a.dT; set('atmosphere/delta-T', a.dT * 1.8); } if (C.p !== a.p) { C.p = a.p; set('atmosphere/P-sl-psf', a.p * 2.0885434); }
    if (C.rough !== a.rough) { C.rough = a.rough; set('atmosphere/turb-type', a.rough > 0 ? 3 : 0); set('atmosphere/turbulence/milspec/severity', a.rough); } if (a.rough > 0) set('atmosphere/turbulence/milspec/windspeed_at_20ft_AGL-fps', a.w20 * F);
  }

  /* ---------------- reading ---------------- */
  function read() {
    const s = C.st; s.lat = get('position/lat-geod-deg'); s.lon = get('position/long-gc-deg'); s.h = get('position/h-sl-ft') / F;
    s.phi = get('attitude/phi-rad'); s.theta = get('attitude/theta-rad'); s.psi = get('attitude/psi-rad'); s.p = get('velocities/p-rad_sec'); s.q = get('velocities/q-rad_sec'); s.r = get('velocities/r-rad_sec');
    s.V = get('velocities/vt-fps') / F; s.kias = get('velocities/vc-kts'); s.vn = get('velocities/v-north-fps') / F; s.ve = get('velocities/v-east-fps') / F; s.vs = -get('velocities/v-down-fps') / F;
    s.alpha = get('aero/alpha-rad'); s.beta = get('aero/beta-rad'); s.qbar = get('aero/qbar-psf'); s.n = get('accelerations/Nz'); s.ax = get('accelerations/Nx');
    s.wn = get('gear/unit/WOW'); s.wl = get('gear/unit[1]/WOW'); s.wr = get('gear/unit[2]/WOW'); s.rpm = get('propulsion/engine/propeller-rpm'); s.hp = get('propulsion/engine/power-hp'); s.flap = get('fcs/flap-pos-deg') / 32;
    s.lbs = get('inertia/weight-lbs'); return s;
  }
  X.ic = () => { E.RunIC(); };
  X.read = read; X.state = () => C && C.st;

  /* ---------------- starting conditions ---------------- */
  const W2 = 144.9, MAC = 4;
  function initial(o, alpha, el) {
    // pitch attitude for the wanted path: Stevens and Lewis, with the bank and no sideslip
    const sg = Math.sin(o.gamma), a = Math.cos(alpha), b = Math.sin(alpha) * Math.cos(o.phi), th = Math.atan2(a * b + sg * Math.sqrt(Math.max(a * a - sg * sg + b * b, 0)), a * a - sg * sg);
    set('ic/lat-geod-deg', o.lat); set('ic/long-gc-deg', o.lon); set('ic/terrain-elevation-ft', (o.g || 0) * F); set('ic/h-sl-ft', o.h * F);
    const A = X.air, wm = Math.hypot(A.n, A.e); set('ic/vw-mag-fps', wm * F); set('ic/vw-dir-deg', Math.atan2(A.e, A.n) * R2D); set('ic/vw-down-fps', 0);
    set('ic/phi-rad', o.phi); set('ic/theta-rad', th); set('ic/psi-true-rad', o.psi);
    // ground velocity: the air's own motion plus the flight through it
    const cp = Math.cos(o.phi), sp = Math.sin(o.phi), ct = Math.cos(th), st = Math.sin(th), cs = Math.cos(o.psi), ss = Math.sin(o.psi), u = o.V * Math.cos(alpha), w = o.V * Math.sin(alpha);
    set('ic/vn-fps', (u * ct * cs + w * (cp * st * cs + sp * ss) + A.n) * F); set('ic/ve-fps', (u * ct * ss + w * (cp * st * ss - sp * cs) + A.e) * F); set('ic/vd-fps', (-u * st + w * cp * ct) * F);
    const t = o.V > 20 ? G0 * Math.tan(o.phi) / o.V : 0; set('ic/p-rad_sec', -t * st); set('ic/q-rad_sec', t * ct * sp); set('ic/r-rad_sec', t * ct * cp);
    set('fcs/elevator-cmd-norm', el); set('fcs/pitch-trim-cmd-norm', 0); set('fcs/aileron-cmd-norm', 0); set('fcs/rudder-cmd-norm', 0); set('fcs/flap-cmd-norm', o.flap); set('fcs/flap-pos-deg', o.flap * 32);
    set('fcs/left-brake-cmd-norm', 0); set('fcs/right-brake-cmd-norm', 0); set('fcs/steer-cmd-norm', 0);
    E.RunIC(); breathe(); return th;
  }
  const still = () => { E.SuspendIntegration(); E.Run(); E.ResumeIntegration(); };
  /* Put the airplane somewhere in steady flight, or standing on its wheels.
     o: lat, lon (deg), h (m, wing-body datum), g (ground, m), psi (true, rad), gamma, phi (rad), V (true airspeed, m/s), flap (0..1),
     power (0..1), ground, stopped (engine off). */
  X.put = (o) => {
    o = Object.assign({ gamma: 0, phi: 0, V: 0, flap: 0, power: 0.6, g: 0 }, o); C.up = true; C.dT = C.p = C.rough = C.kind = undefined; C.off = !!o.stopped; C.crank = 0; C.idle = undefined; 
    if (o.ground) {
      o.V = 0; o.gamma = 0; o.phi = 0; o.h = o.g + 1.20; initial(o, 0, 0); if (!o.stopped) run(o); else { set('propulsion/magneto_cmd', 0); set('fcs/mixture-cmd-norm', 0); }
      C.thr = 0; C.el = 0; for (let i = 0; i < 300; i++) { land(o.g); set('fcs/left-brake-cmd-norm', 1); set('fcs/right-brake-cmd-norm', 1); lever(0, X.DT); E.Run(); }
      read(); return { el: 0 };
    }
    const m = get('inertia/weight-lbs'), rho = isaRho(o.h) / 515.379, qb = 0.5 * rho * Math.pow(o.V * F, 2); let el = 0, al = clamp((m * Math.cos(o.gamma) / Math.cos(o.phi) / (qb * W2) - (0.30 + 0.575 * o.flap)) / 5.35, -0.1, 0.24);
    for (let i = 0; i < 7; i++) {   // lift equal to weight, no pitching moment
      initial(o, al, el); const q = get('aero/qbar-psf'), wd = get('accelerations/wdot-ft_sec2') - get('velocities/q-rad_sec') * get('velocities/u-fps'), qd = get('accelerations/qdot-rad_sec2'), cd = q * W2 * MAC / get('inertia/iyy-slugs_ft2'); if (Math.abs(wd) < 0.05 && Math.abs(qd) < 0.004 && i) break;
      const da = clamp(wd * m / 32.174 / (q * W2 * 5.7), -0.06, 0.06); al = clamp(al + da, -0.12, 0.25); el = clamp(el + clamp((qd - cd * 0.88 * da) / (cd * 1.62 * 0.4363), -0.3, 0.3), -1, 0.9);
    }
    run(o); C.thr = clamp(o.power, 0.05, 1); C.el = el; read(); return { el };
  };
  /* Bring the engine up to speed at once. The blades are held near the angle they will need, then handed to the governor. */
  function run(o) {
    const J = o.V * F / (C.key === 'SR22T' ? 270.8 : 277.5), b = Math.max(C.key === 'SR22T' ? 13.5 : 11.5, Math.atan(J / 2.356) * R2D + (o.V > 5 ? 4.5 : 8));
    for (const d of [0, 2, 4, -2, 7, 10, 13]) { set('fcs/throttle-cmd-norm', 1); set('propulsion/engine/constant-speed-mode', 0); set('propulsion/engine/blade-angle', b + d); set('propulsion/set-running', -1); set('propulsion/engine/constant-speed-mode', 1); if (get('propulsion/engine/engine-rpm') > 1000) return; }
  }

  /* ---------------- power lever ----------------
     One lever, as in the airplane: it asks for a share of the power the engine has at this height, and the governor's speed
     goes with it. The throttle valve is moved until the engine gives that much. */
  const HP = { SR22T: 315, SR20: 215 }, IDLE = 780;
  X.has = () => { const sig = get('atmosphere/sigma'); return C.key === 'SR22T' ? 1 - sstep(25000, 31000, get('atmosphere/pressure-altitude')) * 0.45 : clamp(1.11 * sig - 0.145 - 0.25 * (1 - sig) * (1 - Math.min(1, Math.pow(C.st.V / 77, 2))), 0.1, 1.05); };
  const advance = (l) => (C.key === 'SR22T' ? 1 : lerp((2500 - 900) / 1800, 1, sstep(0.88, 0.97, l)));
  const mixture = () => clamp(get('atmosphere/delta') * (C.lever > 0.8 ? 1.18 : 1.02) / 1.3, 0.05, 1);
  function lever(l, dt) {
    C.lever = l; drag(get('propulsion/engine/engine-rpm')); if (C.crank > 0) { C.crank -= dt; if (C.crank <= 0 || get('propulsion/engine/engine-rpm') > 600) { C.crank = 0; set('propulsion/starter_cmd', 0); } } if (C.off) { set('fcs/throttle-cmd-norm', 0); return; }
    const want = Math.max(l, 0.005) * HP[C.key] * (C.key === 'SR22T' ? 1 : X.has()), hp = get('propulsion/engine/power-hp');
    const rpm = get('propulsion/engine/engine-rpm'), miss = clamp((IDLE - rpm) / 300, -0.8, 1.5), slow = rpm < 1100 ? miss * dt * 0.35 : -dt * 0.8;   // the idle stop: enough throttle to keep it turning
    C.idle = clamp((C.idle === undefined ? 0.3 : C.idle) + slow, 0, 0.75); C.thr = l < 0.02 ? lerp(C.thr, clamp(C.idle + miss * 0.30, 0, 1), Math.min(1, dt * 12)) : Math.max(C.idle, clamp(C.thr + clamp((want - hp) / HP[C.key], -0.25, 0.25) * dt * 1.6, 0.02, 1));
    set('fcs/throttle-cmd-norm', C.thr); set('fcs/advance-cmd-norm', advance(l)); set('fcs/mixture-cmd-norm', mixture());
  }

  const land = (g) => set('position/terrain-elevation-asl-ft', g * F);
  /* One step of 1/120 s. c: el, ail, rud (-1..1), steer, bl, br (0..1), flap (0..1), lever (0..1), g: ground height (m). */
  X.step = (c) => {
    land(c.g); breathe(); set('fcs/elevator-cmd-norm', c.el); set('fcs/aileron-cmd-norm', c.ail); set('fcs/rudder-cmd-norm', c.rud); set('fcs/steer-cmd-norm', c.steer); set('fcs/left-brake-cmd-norm', c.bl); set('fcs/right-brake-cmd-norm', c.br); set('fcs/flap-cmd-norm', c.flap);
    lever(c.lever, X.DT); E.Run(); return read();
  };
  /* Friction grows with speed. A dead engine is harder to turn than a running one. */
  const drag = (rpm) => set('propulsion/engine/friction-hp', C.off ? (C.key === 'SR22T' ? 27 : 12) * Math.pow(rpm / (C.key === 'SR22T' ? 1800 : 2500), 1.4) : (C.key === 'SR22T' ? 14 : 9) * Math.pow(rpm / 2500, 1.4));
  X.stop = () => { C.off = true; C.crank = 0; set('propulsion/magneto_cmd', 0); set('fcs/mixture-cmd-norm', 0); };
  /* Turn the key: magnetos on, starter engaged until the engine catches. */
  X.start = () => { C.off = false; C.crank = 6; C.thr = 0.06; set('propulsion/magneto_cmd', 3); set('propulsion/starter_cmd', 1); };
  /* What the tires are on: how hard they roll and grip. */
  X.surface = (kind) => { const t = { paved: [1, 1, 0], grass: [2.6, 0.75, 0.25], snow: [1.8, 0.45, 0.05] }[kind] || [1, 1, 0]; if (C.kind === kind) return; C.kind = kind; set('ground/rolling_friction-factor', t[0]); set('ground/static-friction-factor', t[1]); set('ground/bumpiness', t[2]); };
  /* Has something other than a tire touched the ground at speed? */
  X.scrape = (s) => { if (Math.hypot(s.vn, s.ve) < 3) return false; for (let i = 3; i < 9; i++) if (get('gear/unit[' + i + ']/WOW')) return true; return false; };
  return X;
})();
