'use strict';
/* Simulation state, cameras, flying starts and the frame loop. */
SIM.sim = (() => {
  const sim = {
    time: 0, warp: 1, paused: false, view: 'chase', ac: null, ctl: { x: 0, y: 0, thr: 0.7, brake: 0, rud: 0 }, magVar: 10, hdgMag: 0, rush: 0, touching: false,
    orbit: { tx: 0, ty: 0, dist: 150e3, az: 200, el: 32 }, look: { az: 0, el: 0, t: 0, held: false }, camPsi: 0, camZ: 0, zsOverview: 3, zsFlight: 1,
    opts: { invert: false }, last: null, manual: false, live: true,   // live: the clock keeps the state's real time
  };
  const Fl = SIM.flight;

  sim.varAt = (x, y) => { const d = SIM.data.world.decl; x /= 1e5; y /= 1e5; return d[0] + d[1] * x + d[2] * y + d[3] * x * x + d[4] * x * y + d[5] * y * y; };
  const airport = sim.airport = (id) => SIM.data.world.airports.find((a) => a.id === id);

  /* Put the airplane somewhere, flying or on the ground, without touching the camera. */
  sim.put = (o) => {
    const psi = o.psi !== undefined ? o.psi * R2D : (o.hdgTrue || 0) - SIM.proj.conv(o.x, o.y);
    if (o.clear) SIM.aware.clear(o.clear);
    sim.ctl.thr = Fl.place(sim.ac, { x: o.x, y: o.y, altFt: o.altFt, hdg: psi, kias: o.kias, ground: o.ground, descend: o.descend, climbTo: o.climbTo, stopped: o.stopped }); SIM.ground.reset(o.stopped); sim.ac.ring = o.ring || null; if (o.ring) sim.ac.selAlt = o.ring.alt; SIM.finder.arrive(o); sim.ac._ph = 0; sim.rush = 0;
    sim.camPsi = sim.ac.psi; sim.camZ = 0; sim.look.az = 0; sim.look.el = 0; sim.paused = false; sim.last = Object.assign({}, o);
    SIM.ui.drawThrottle(); SIM.ui.syncAircraft(); SIM.ui.setRate(1); $('bPause').textContent = 'Pause'; $('bPause').classList.remove('on');
    SIM.aware.update(sim.ac, sim.varAt(sim.ac.x, sim.ac.y));
  };
  sim.jump = (o) => { SIM.travel.stop(true); SIM.travel.cut(); sim.put(o); sim.setView(o.view || 'chase', true); };
  sim.rejump = () => { if (sim.last) SIM.travel.go(sim.last); };
  const longest = (a) => a.rw.reduce((p, q) => (q.len > p.len ? q : p), a.rw[0]);
  sim.HOW = { air: 'just after takeoff', rwy: 'on the runway', final: 'three miles out on final', ramp: 'parked at the FBO' };
  /* A start at an airport. how: air (just past the far end of the runway, climbing on the runway heading), rwy (lined up, engine idle)
     or final (on the glidepath, about three miles out). Without a runway, the longest one is used. */
  sim.startAt = (id, rw, how, nm) => {
    const a = airport(id), r = a.rw.find((k) => k.le === rw || k.he === rw) || longest(a), rev = r.he === rw, k = rev ? 1 : 0, name = rev ? r.he : r.le, p = rev ? [r.p[2], r.p[3], r.p[0], r.p[1]] : r.p, D = SIM.data;
    const L = Math.hypot(p[2] - p[0], p[3] - p[1]), ux = (p[2] - p[0]) / L, uy = (p[3] - p[1]) / L, at = (d) => [p[0] + ux * d, p[1] + uy * d], psi = Math.atan2(ux, uy), t0 = (r.dt ? r.dt[k] : 0) * FT, pick = { at: a.id, rw: name, how };
    const own = SIM.airspace.stackAt(a.x, a.y, a.el).find((s) => /^[BCD]$/.test(s.f.c) && s.f.lo[1] === 'SFC'), clear = own ? own.f : null;   // starts at a towered field begin with the tower already talking to you
    if (how === 'final') {
      let d = (nm || 3) * NM; while (d > 1500 && !D.inBounds(...at(t0 - d))) d -= 250; const ga = (r.ga && r.ga[k]) || 3, g = D.ground(...at(t0 + 311)) + 0.1, [x, y] = at(t0 - d);   // the path from the pilot's eye to the PAPI, 311 m past the threshold
      return { x, y, psi, altFt: (g + (d + 311) * Math.tan(ga * D2R)) / FT, kias: 95, descend: ga, clear, pick, tip: a.id + ' runway ' + name + ' is ' + Math.max(1, Math.round(d / NM)) + (d < 1.5 * NM ? ' mile' : ' miles') + ' ahead. Two white and two red lights beside it mean you are on the glidepath.' };
    }
    if (how === 'ramp') { const s = SIM.ramps.of(id); if (s) return { x: s.spot.x, y: s.spot.y, psi: s.spot.psi, ground: true, stopped: true, altFt: 0, clear, pick, tip: s.names[0] + ', ' + a.id + ' ' + a.n + '. Start the engine, or get out and look around first.' }; }
    if (how === 'rwy') { const [x, y] = at(45); return { x, y, psi, ground: true, altFt: 0, clear, pick, tip: a.id + ' runway ' + name + (clear ? ', cleared for takeoff' : '') + '. Push the power up, then pull at ' + (sim.ac.type.vr - 5) + ' knots.' }; }
    const past = L + 0.3 * NM, [x, y] = at(past); let top = 0, to = 0; for (let d = 0; d < 7 * NM; d += 400) top = Math.max(top, D.ground(...at(past + d)) / FT);
    to = Math.ceil(Math.max(a.el + 1500, Math.min(top + 1000, a.el + 6000)) / 500) * 500; const alt = Math.max(a.el + 450, D.ground(x, y) / FT + 350);
    for (let d = 0; d < 5 * NM; d += 500) { const [u, v] = at(past + d); for (const s of SIM.airspace.stackAt(u, v, a.el)) if (/^[BC]$/.test(s.f.c) && !(clear && s.f.g === clear.g) && s.lo > alt && s.lo <= to && s.lo - 200 >= a.el + 700) to = s.lo - 200; }   // stay under a shelf you have no clearance for
    return { x, y, psi, altFt: alt, kias: 100, climbTo: to, clear, pick, tip: a.id + ' runway ' + name + ', climbing to ' + fmtInt(to) + ' ft. Drag the stick to take over.' };
  };
  sim.jumpRunway = (a) => SIM.travel.go(sim.startAt(a.id, null, 'rwy'));
  /* Turn a flight from the list into a starting point. */
  sim.startOf = (sc) => {
    if (sc.final) return sim.startAt(sc.final.at, sc.final.rw, 'final', sc.final.nm);
    if (sc.corridor) return Object.assign(SIM.travel.corridorStart(sc.corridor, sc.dir, 9), { altFt: sc.alt });
    const a = airport(sc.at), b = (sc.brg - SIM.proj.conv(a.x, a.y)) * D2R; return { x: a.x + Math.sin(b) * sc.nm * NM, y: a.y + Math.cos(b) * sc.nm * NM, hdgTrue: sc.hdg, altFt: sc.alt };
  };
  /* Go to what was picked on the start screen: { at, rw, how }, { place } or { flight }. */
  sim.begin = (p, cut) => {
    if (p.flight) { const f = SIM.here.flights.find((q) => q.t === p.flight); if (cut && f.overview) sim.put(sim.startAt(SIM.here.first.at, SIM.here.first.rw, 'air')); sim.runScenario(f, cut); return; }
    const o = p.spot ? SIM.finder.start(p.spot) : p.place ? SIM.travel.places.find((q) => q.n === p.place) : sim.startAt(p.at, p.rw, p.how);
    if (cut) { sim.jump(o); if (o.stopped) SIM.ui.hideTip(); else SIM.ui.tip(o.tip || o.n + '. ' + o.d + '.', 9000); } else SIM.travel.go(o);
  };
  /* cut: change scene at once instead of gliding there. */
  sim.runScenario = (sc, cut) => {
    if (sc.hour) SIM.ui.setHour(sc.hour);
    if (sc.overview) {
      const a = airport(sc.overview.at), v = sc.overview, o = sim.orbit, p = { x: a.x + (v.dx || 0), y: a.y + (v.dy || 0), dist: v.dist, az: v.az, el: v.el, zs: v.zs }; p.z = SIM.data.ground(p.x, p.y);
      const set = () => { Object.assign(o, { tx: p.x, ty: p.y, dist: p.dist, az: p.az, el: p.el, lift: null }); sim.zsOverview = v.zs; SIM.ui.syncZsBar(); sim.setView('overview', true); };
      SIM.travel.stop(true); if (cut) { SIM.travel.g = null; set(); } else { SIM.travel.glide(p, { then: set }); sim.view = 'overview'; SIM.ui.syncView(); }
      return;
    }
    if (sc.rwy) { const o = sim.startAt(sc.at, sc.rw, 'rwy'); if (cut) { sim.jump(o); SIM.ui.tip(o.tip); } else SIM.travel.go(o); return; }
    const o = Object.assign(sim.startOf(sc), { tip: sc.d }); if (cut) { sim.jump(o); SIM.ui.tip(sc.d); } else SIM.travel.go(o);
  };
  sim.setAircraft = (key) => {
    const ac = sim.ac; if (ac.type.key === key) return;
    ac.type = Fl.TYPES[key];
    if (!ac.onGround) sim.ctl.thr = clamp(Fl.levelThrottle(ac, ac.V), 0.3, 1);
    SIM.ui.syncAircraft(); SIM.ui.drawThrottle(); sim.saveOpts();
    SIM.ui.tip(ac.type.name + ' \u00b7 ' + ac.type.engine + ' \u00b7 ceiling ' + ac.type.book.ceiling);
  };
  /* Change view. The camera glides unless the change is direct (the caller has already moved it, or wants a cut). */
  sim.setView = (v, direct) => {
    const Tv = SIM.travel;
    if (v === 'overview' && !direct && sim.view !== 'overview') {
      const o = sim.orbit, ac = sim.ac, p = { x: ac.x, y: ac.y, z: SIM.data.ground(ac.x, ac.y), dist: 90e3, az: ac.psi * R2D + 205, el: 30, zs: sim.zsOverview };
      Tv.glide(p, { then: () => { Object.assign(o, { tx: p.x, ty: p.y, dist: p.dist, az: p.az, el: p.el, lift: null }); } });
    } else if (v !== 'overview' && !direct) { if (sim.view === 'overview') { Tv.stop(false, v); return; } Tv.cut(); }
    sim.view = v; SIM.ui.syncView();
  };
  let kept = {};   // layer choices, state by state
  sim.saveOpts = () => {
    try { localStorage.setItem('as3d.opts', JSON.stringify({ v: 3, invert: sim.opts.invert, zs: sim.zsFlight, ac: sim.ac.type.key, show: Object.assign({}, kept, { [SIM.here.key]: SIM.airspace.show }), labels: SIM.hud.showLabels, hud: SIM.hud.show, contours: SIM.scene.S.opts.contours, yoke: SIM.pilot.mode, look: SIM.scene.S.look, wx: SIM.wx.brief ? 'live' : SIM.wx.mode, live: SIM.live.on })); } catch (e) { /* storage may be unavailable */ }
  };
  function loadOpts() {
    try {
      const o = JSON.parse(localStorage.getItem('as3d.opts') || 'null'), S = SIM.scene.S; if (!o) return null;
      sim.opts.invert = !!o.invert; if (o.yoke === 'real') SIM.pilot.mode = 'real'; if (o.zs === 2 || o.zs === 3) sim.zsFlight = o.zs; kept = o.show || {}; Object.assign(SIM.airspace.show, kept[SIM.here.key] || {}); Object.assign(SIM.hud.show, o.hud || {});
      if (o.labels !== undefined) SIM.hud.showLabels = o.labels;
      if (o.contours) Object.assign(S.opts.contours, o.contours);
      if (o.look === 'chart') S.look = 'chart'; if (o.live === false) SIM.live.on = false; if (o.wx >= 0 && o.wx < 5) SIM.wx.mode = o.wx;
      return o;
    } catch (e) { return null; }
  }

  /* ---------------- cameras ---------------- */
  /* Eye and target of the chase view for an airplane at a place, heading psi. */
  sim.chaseRig = (x, y, z, psi, la, le, back) => {
    const zd = SIM.scene.acZ({ x, y, z }, sim.zsFlight), az = psi + (la || 0) * D2R, el = (11.5 + (le || 0)) * D2R, dist = 25 * (back || 1), eye = [x - Math.sin(az) * Math.cos(el) * dist, y - Math.cos(az) * Math.cos(el) * dist, zd + Math.sin(el) * dist];
    eye[2] = Math.max(eye[2], SIM.data.ground(eye[0], eye[1]) * sim.zsFlight + 1.8); const lead = 14 * Math.max(0, 1 - Math.abs(la || 0) / 50); return { eye, tgt: [x + Math.sin(psi) * lead, y + Math.cos(psi) * lead, zd + 2.1] };
  };
  function camera(dt) {
    if (sim.view === 'walk') return SIM.ground.camera(); const Sc = SIM.scene, S = Sc.S, ac = sim.ac, D = SIM.data, aspect = S.viewport[0] / S.viewport[1], tv = SIM.travel.camera(Math.max(dt, Math.min(sim.gap || 0, 0.5))); if (tv !== null) return tv;   // a glide keeps to the clock even when frames are slow
    if (!sim.look.held && sim.time > sim.look.t) { const k = Math.exp(-dt * (ac.ring ? 2 : 3.5)), r = ac.ring, az = r && sim.view !== 'walk' ? wrap180((Math.atan2(r.x - ac.x, r.y - ac.y) - (sim.view === 'cockpit' ? ac.psi : sim.camPsi)) * R2D) * 0.86 : 0, up = r ? (sim.view === 'cockpit' ? -14 : 9) : 0; sim.look.az = az + (sim.look.az - az) * k; sim.look.el = up + (sim.look.el - up) * k; }   // while circling a house, look at it
    if (sim.view === 'overview') { const o = sim.orbit; if (SIM.finder.near && !SIM.finder.picking && !sim.touching && !matchMedia('(prefers-reduced-motion:reduce)').matches) o.az += dt * 3; SIM.travel.look({ x: o.tx, y: o.ty, z: o.lift ? o.lift : D.ground(o.tx, o.ty), dist: o.dist, az: o.az, el: o.el, zs: sim.zsOverview, low: SIM.finder.near ? SIM.finder.lift(o.el) : 0 }); return Math.max(1, o.dist / 55e3); }
    S.zs = sim.zsFlight; S.far = false; S.clear = lerp(lerp(0.58, 0.36, sstep(600, 3200, ac.z - D.ground(ac.x, ac.y))), 1, SIM.wx.thick || 0); S.vis = 175e3; S.det = 16e3; ac.drawScale = 1;
    const rush = sim.rush || 0;
    if (sim.view === 'cockpit') {
      const ax = Sc.axes(ac), la = sim.look.az * D2R, le = (sim.look.el - 6) * D2R, pos = [ac.x, ac.y, Sc.acZ(ac)];
      const f = V3.add(V3.add(V3.scale(ax.f, Math.cos(la) * Math.cos(le)), V3.scale(ax.r, -Math.sin(la) * Math.cos(le))), V3.scale(ax.u, Math.sin(le)));
      Sc.setCamera(V3.add(pos, V3.add(V3.scale(ax.u, SIM.airplane.eye[2]), V3.add(V3.scale(ax.f, SIM.airplane.eye[1]), V3.scale(ax.r, SIM.airplane.eye[0])))), f, ax.u, aspect, 70, rush * 0.35);
      S.focus[2] = Math.max(S.focus[2], 1);
      return 1;
    }
    sim.camPsi += wrap180((ac.psi - sim.camPsi) * R2D) * D2R * (1 - Math.exp(-dt * 2.4)); sim.camZ += (clamp(ac.vs, -8, 8) * 0.12 - sim.camZ) * (1 - Math.exp(-dt * 1.6));
    const c = sim.chaseRig(ac.x, ac.y, ac.z, sim.camPsi, sim.look.az, sim.look.el, 1 + rush * 0.5); c.eye[2] -= sim.camZ;
    Sc.setCamera(c.eye, V3.sub(c.tgt, c.eye), [Math.cos(sim.camPsi) * ac.phi * 0.10, -Math.sin(sim.camPsi) * ac.phi * 0.10, 1], aspect, 64, rush * 0.42);
    return 1;
  }

  function nearestRunway(ac) {
    let best = null;
    for (const a of SIM.data.world.airports) {
      if (Math.abs(a.x - ac.x) > 8000 || Math.abs(a.y - ac.y) > 8000) continue;
      for (const r of a.rw) {
        const dx = r.p[2] - r.p[0], dy = r.p[3] - r.p[1], L2 = dx * dx + dy * dy, t = clamp(((ac.x - r.p[0]) * dx + (ac.y - r.p[1]) * dy) / L2, 0, 1);
        const d = Math.hypot(ac.x - (r.p[0] + t * dx), ac.y - (r.p[1] + t * dy));
        if (d < 60 && (!best || d < best.d)) { const along = Math.cos(ac.psi - Math.atan2(dx, dy)) > 0; best = { d, a, name: along ? r.le : r.he }; }
      }
    }
    return best;
  }
  function events() {
    const ac = sim.ac, ev = ac.event; if (!ev) return; ac.event = null; if (ev.k !== 'liftoff') SIM.ui.setRate(1);
    if (ev.k === 'fuel') { SIM.ui.tip('Out of fuel. Best glide is ' + (ac.type.key === 'SR22T' ? 92 : 100) + ' knots: pick a place to land.', 12000); return; }
    if (ev.k === 'terrain') {
      const g = SIM.data.ground(ac.x, ac.y);
      ac.onGround = false; ac.flap = 0; ac.path = null; ac.track = null; ac.at = null; if (ac.off) Fl.engine(ac, true); ac.off = false; ac.z = g + 1500 * FT; ac.gamma = 0; ac.phi = 0; ac.holdAlt = ac.z; ac.selAlt = null; ac.selHdg = null;
      ac.V = (ac.type.key === 'SR22T' ? 150 : 125) * KT / Math.sqrt(isaRho(ac.z) / 1.225); sim.ctl.thr = Fl.levelThrottle(ac, ac.V); ac.thr = sim.ctl.thr; SIM.ui.drawThrottle();
      SIM.ui.tip(({ hard: 'Too hard: ' + fmtInt(ev.sink) + ' ft/min at touchdown.', water: 'That was water.', scrape: 'Something other than the wheels touched the ground.' }[ev.why] || 'Terrain contact.') + ' You are back at 1,500 ft above the ground on the same heading.');
    } else if (ev.k === 'touchdown') {
      const r = nearestRunway(ac); sim.ctl.thr = 0; SIM.ui.drawThrottle(); SIM.ground.landed = true;
      SIM.ui.tip(r ? 'Down at ' + r.a.id + ' runway ' + r.name + ', ' + fmtInt(ev.sink) + ' ft/min at touchdown. ' + (ev.sink < 120 ? 'Smooth. ' : '') + 'Add power to go again.' : 'Off-airport landing, ' + fmtInt(ev.sink) + ' ft/min at touchdown.');
    } else if (ev.k === 'edge') {
      ac.psi = (ac.psi + Math.PI) % (2 * Math.PI); ac.selHdg = null; ac.x += Math.sin(ac.psi) * 1500; ac.y += Math.cos(ac.psi) * 1500; sim.camPsi = ac.psi;
      SIM.ui.tip('Edge of the model. Turned you around.');
    }
  }

  /* Time runs at 1x again when the ground or a runway comes close. Once: after that the choice is the pilot's. */
  let close = '';
  function slow() {
    const A = SIM.aware.now, w = SIM.aware.msgs.some((m) => m.key === 'terr' || m.key === 'low') ? 'Ground close ahead' : A.land && A.agl < 500 && sim.ac.vs < -0.5 ? 'Runway ahead' : '';
    if (w && !close && sim.warp > 1) { SIM.ui.setRate(1); SIM.ui.tip(w + ': time is back at 1\u00d7.', 4000); } close = w;
  }

  /* Keep the clock on the state's real time until another hour is picked. */
  sim.clock = (now) => { if (!sim.live) return; const n = SIM.sky.now(); SIM.sky.doy = n.doy; if (now || Math.abs(n.hour - SIM.scene.S.hour) > 0.012) SIM.ui.setHour(n.hour, true); };

  /* ---------------- frame ---------------- */
  let lastT = 0, tAware = 0, tText = 0, tMap = 0, tLoad = 0, tLive = 0;
  sim.frame = (dtReal, now) => {
    const ac = sim.ac, U = SIM.ui, Tv = SIM.travel, busy = Tv.step(dtReal);
    if (busy) { sim.time += Tv.dash || Tv.exp ? 0 : dtReal; U.readStick(dtReal); if ((Tv.dash || Tv.exp) && U.stick.active) { Tv.stop(true); ac.holdAlt = ac.z; sim.rush = 0; } }
    else if (SIM.ground.on) { sim.time += dtReal; SIM.ground.step(dtReal, U.readStick(dtReal)); }
    else if (!sim.paused && sim.view !== 'overview') {
      const st = U.readStick(dtReal), was = sim.ctl.thr; sim.ctl.x = st.x; sim.ctl.y = st.y; if (SIM.ground.auto) SIM.ground.drive(dtReal * sim.warp, st);
      const dt = dtReal * sim.warp, n = Math.max(1, Math.ceil(dt / 0.03));
      for (let i = 0; i < n; i++) { Fl.step(ac, sim.ctl, dt / n, sim.magVar); if (ac.event) break; }
      sim.time += dt; if (Math.abs(sim.ctl.thr - was) > 0.002) U.drawThrottle(); events();
    } else sim.time += dtReal;
    SIM.wx.frame(dtReal); SIM.photos.frame(dtReal); SIM.homes.frame(dtReal); SIM.groves.frame(dtReal);
    sim.magVar = sim.varAt(ac.x, ac.y);
    sim.hdgMag = wrap360(ac.psi * R2D + SIM.proj.conv(ac.x, ac.y) - sim.magVar);
    const rangeK = camera(dtReal);
    SIM.scene.draw(ac, Tv.g || sim.view === 'overview' ? 'overview' : sim.view, dtReal);
    const ov = $('ov').getContext('2d'); ov.setTransform(U.odpr, 0, 0, U.odpr, 0, 0);
    SIM.hud.gliding = !!Tv.g; if (SIM.ground.on) { ov.clearRect(0, 0, U.w, U.h); SIM.ground.draw(ov, U.w, U.h); } else SIM.hud.drawLabels(ov, U.w, U.h, U.odpr, ac, rangeK);
    if (now - tAware > 240) { tAware = now; SIM.aware.update(ac, sim.magVar); slow(); if (sim.view !== 'overview') { const [px, pw, ph] = U.ctx2('pf'); SIM.hud.drawProfile(px, pw, ph, ac, SIM.aware.now); } }
    if (now - tText > 95) { SIM.ground.tick(Math.min((now - tText) / 1000, 0.5) * (sim.paused ? 0 : 1)); tText = now; U.updateText(); }
    if (now - tLive > 220) { tLive = now; SIM.live.tick(); }
    SIM.finder.tick(now);
    if (now - tLoad > 500) { tLoad = now; sim.clock(); SIM.wx.tick(); const S = SIM.scene.S; L.tick(S.far ? S.target[0] : ac.x, S.far ? S.target[1] : ac.y); }
    if (now - tMap > 160) {
      tMap = now; const [mx, mw, mh] = U.ctx2('mm'), far = sim.view === 'overview' || Tv.g, p = Tv.g ? Tv.g.now : null;
      const span = p ? clamp(p.dist * 1.3, 44 * NM, 700e3) : far ? clamp(sim.orbit.dist * 1.3, 60e3, 700e3) : 44 * NM, c = p ? [p.x, p.y] : far ? [sim.orbit.tx, sim.orbit.ty] : [ac.x, ac.y];
      SIM.hud.drawMap(mx, mw, mh, { cx: c[0], cy: c[1], s: mw / span }, ac, { labels: mw > 150, places: false, acSize: 0.85 });
    }
  };
  /* Keep the frame rate up. When frames run long, step down: fewer pixels first, then fewer houses and coarser clouds. When there is
     time to spare, step back up; a step that turns out too slow is not tried again. The longest frame of each spell is left out, so one
     hitch does not count. Some phones hold the screen to 30 frames to save power: a lower step gains nothing there, so it is undone. */
  const STEPS = [[1, 1], [0.84, 1], [0.70, 0.75], [0.58, 0.5], [0.46, 0]]; let lvl = 0, cap = 0, since = 99, frames = 0, sum = 0, top = 0, quick = 0, bar = 0.029, tried = null, full = null;
  function level(n) {
    const S = SIM.scene.S, [k, more] = STEPS[n]; if (!full) full = { town: S.q.town, cloudSteps: S.q.cloudSteps }; lvl = n; quick = 0;
    SIM.ui.scale = k; S.q.town = full.town * more; S.q.cloudSteps = Math.round(full.cloudSteps * (0.6 + 0.4 * more)); SIM.ui.fit();
  }
  function pace(dt) {
    if (dt <= 0) return; since += dt; sum += dt; top = Math.max(top, dt); if (++frames < 4 || sum - top < 1.5) return;
    const t = (sum - top) / (frames - 1), was = tried; frames = sum = top = 0; tried = null; quick = t < 0.0185 ? quick + 1.5 : 0;
    if (was && t > 0.031 && t < 0.0355 && t > was.t * 0.94) { bar = 0.037; level(was.from); }
    else if (t > bar && lvl < STEPS.length - 1) {
      if (t < 0.25 && !SIM.complete && sim.time < 40) return;   // still unpacking
      if (since < 9) cap = lvl + 1; tried = { t, from: lvl }; level(Math.min(STEPS.length - 1, lvl + (t > 0.25 ? 4 : t > 0.12 ? 2 : 1))); since = 99;
    } else if (quick > 8 && lvl > cap) { level(lvl - 1); since = 0; }
  }
  sim.quality = (n) => { if (n !== undefined) level(n); return lvl; }; sim.pace = pace;
  function loop(now) {
    const gap = Math.max(0, (now - lastT) / 1000); lastT = now;
    if (!sim.manual && !document.hidden && !sim.lost && !SIM.start.on) { sim.gap = gap; sim.frame(Math.min(0.1, gap), now); pace(gap); }
    requestAnimationFrame(loop);
  }

  /* ---------------- regions ----------------
     Each close-up has its own colours, most have finer heights and shorelines too. The home city's heights are always loaded. The rest
     is fetched and unpacked when the view comes near, nearest first and one at a time, and dropped again when far away. */
  const L = SIM.load = { have: new Set(), busy: null, ready: false }, REACH = 95e3;
  const away = (n, x, y) => { const m = SIM.data.world.terrain.col[n], x1 = m.x0 + m.w * m.cell, y1 = m.y0 + m.h * m.cell; return Math.hypot(Math.max(m.x0 - x, 0, x - x1), Math.max(m.y0 - y, 0, y - y1)); };
  const names = () => Object.keys(SIM.data.world.terrain.col).filter((n) => n !== 'st');
  const breathe = () => new Promise((r) => setTimeout(r));
  L.shape = async (n) => {   // finer heights and shoreline
    const D = SIM.data, S = SIM.scene.S, T = SIM.terrain, W = D.world.terrain; if (!W[n] || D[n]) return;
    await D.loadInset(n); await breathe(); T.addInset(S, n); if (W.wat[n]) { const w = await D.waterMap(n); if (n === 'home') D.fineWater = w; T.addWater(S, n, w.px, W.wat[n]); } await breathe();
  };
  L.get = async (n) => {
    if (L.have.has(n)) return; const D = SIM.data, S = SIM.scene.S, T = SIM.terrain; L.have.add(n); await L.shape(n);
    const bm = await D.colour(n); SIM.travel.snap(n, bm); T.addColour(S, n, bm); await breathe();
  };
  L.drop = (n) => { SIM.terrain.drop(SIM.scene.S, n); if (SIM.data[n]) SIM.data.dropInset(n); L.have.delete(n); };
  /* Ask for what is near a place. True if it is all there already. */
  L.near = (x, y) => { L.at = [x, y]; L.until = performance.now() + 9e3; const need = names().filter((n) => away(n, x, y) < 25e3 && !L.have.has(n)); if (need.length) L.tick(x, y); return !need.length; };
  L.around = (x, y) => names().filter((n) => away(n, x, y) < 12e3).sort((a, b) => away(a, x, y) - away(b, x, y));
  /* Fetch the other close-ups in the background, so that later trips do not wait for them. Skipped when the device asks to save data. */
  L.idle = async () => { const D = SIM.data; if (navigator.connection && navigator.connection.saveData) return; for (const n of names()) for (const f of ['h_' + n + '.txt', 'h_' + n + '.webp', 'w_' + n + '.webp', 'c_' + n + '.webp']) { if (L.have.has(n) || !D.has(f)) continue; try { await D.file(f, true); } catch (e) { return; } await new Promise((r) => setTimeout(r, 250)); } };
  L.tick = (x, y) => {
    if (!L.ready || L.busy) return; const now = performance.now(); if (L.at && now < L.until) [x, y] = L.at;
    const far = names().map((n) => [away(n, x, y), n]).sort((a, b) => a[0] - b[0]), next = far.find(([d, n]) => d < REACH && !L.have.has(n));
    if (next) { L.busy = next[1]; L.get(next[1]).catch((e) => { console.warn('region', next[1], e); L.have.delete(next[1]); L.until = 0; }).then(() => { L.busy = null; }); return; }
    const most = SIM.gl.caps.small ? 3 : 5; if (L.have.size > most) { const out = far.reverse().find(([d, n]) => d > REACH * 1.4 && L.have.has(n) && n !== 'home' && !SIM.terrain.inUse(SIM.scene.S, n)); if (out) L.drop(out[1]); }
  };

  /* Phones can take the graphics memory back, usually after the page has been in the background. Keep the place, say so, and
     start again from there; after a second time, with a lighter picture. */
  const RES = 'as3d.resume', snap = () => (sim.ac && SIM.here ? { st: SIM.here.key, ac: sim.ac.type.key, x: sim.ac.x, y: sim.ac.y, psi: sim.ac.psi, alt: sim.ac.z / FT, ground: sim.ac.onGround, hour: sim.live ? null : SIM.scene.S.hour } : {}); let losses = 0;
  const recall = () => { try { const r = JSON.parse(localStorage.getItem(RES) || 'null'); localStorage.removeItem(RES); return r && Date.now() - r.t < 18e5 ? r : null; } catch (e) { return null; } };
  function onLost(e) {
    e.preventDefault(); if (sim.lost) return; sim.lost = true; try { localStorage.setItem(RES, JSON.stringify(Object.assign(snap(), { t: Date.now(), n: losses + 1 }))); } catch (err) { /* storage may be unavailable */ }
    const d = document.createElement('div'); d.id = 'boot'; d.innerHTML = '<div><h1>The 3D view was reset</h1><p>This device took back its graphics memory. Your position is saved.</p><button class="pri" id="again">Continue</button></div>'; document.body.appendChild(d); $('again').addEventListener('click', () => location.reload()); $('again').focus();
  }

  /* Load a state and begin. want: the start picked on the start screen. saved: where to carry on from after a reset. */
  async function boot(st, want, saved) {
    const St = SIM.start, D = SIM.data, S = SIM.scene.S, Te = SIM.terrain; losses = saved && saved.n || 0; D.lite = losses > 1; if (SIM.here !== st) D.open(st);
    const need = St.files(want || { st: st.key, place: st.places[0][0] }), total = need.reduce((n, f) => n + D.size(f), 0); let text = 'Loading ' + st.name, done = 0;
    const show = () => St.progress(text, clamp(0.72 * D.got / total, 0, 0.72) + done * 0.28), tick = setInterval(show, 120), msg = (t, f) => { text = t; done = f; show(); return breathe(); };
    try {
      if (location.protocol === 'file:') throw new Error('open this page through a web server, not as a file: in its folder run "python3 -m http.server" and go to http://localhost:8000');
      const eng = SIM.fdm.open(); D.fetchAhead(need); show(); await D.loadBase();
      sim.manual = /[?&]manual\b/.test(location.search);   // ?manual stops the frame loop so a test can step frames itself
      await msg('Raising the terrain', 0.15);
      SIM.gl.init($('gl')); $('gl').addEventListener('webglcontextlost', onLost); if (losses) SIM.gl.caps.small = true; if (SIM.gl.caps.small) Object.assign(S.q, { lod: 2.6, cloudDiv: 3.5, cloudSteps: 16, town: 1200, woods: 0.75 }); else Object.assign(S.q, { lod: 3.4, cloudDiv: 2.5, cloudSteps: 20, town: 2600, woods: 0.85 });
      Te.init(S); Te.addLand(S, 'st', D.land.px, D.land);
      await msg('Building the airspace', 0.3);
      SIM.airspace.init(); SIM.travel.init(); { const bm = await D.colour('st'); SIM.travel.snap('st', bm); Te.addColour(S, 'st', bm); }
      await msg('Laying out the satellite pictures', 0.45);
      await L.shape('home'); { const k = await D.landMap('home'); Te.addLand(S, 'home', k.px, k); }
      await Promise.race([eng, new Promise((r) => setTimeout(r, 25000))]);
      const o = loadOpts(); sim.ac = Fl.create((saved && saved.ac) || (o && o.ac) || 'SR22T'); const back = saved && saved.x !== undefined && D.inBounds(saved.x, saved.y) ? saved : null, from = back || whereIs(want), sky = SIM.wx.ask(from.x, from.y); { const n = SIM.sky.now(); SIM.sky.doy = n.doy; S.hour = n.hour; }
      for (const n of L.around(from.x, from.y).slice(0, 3)) await L.get(n);
      await msg('Preflight', 0.65);
      if (document.fonts && document.fonts.load) { try { await Promise.all([document.fonts.load('700 12px "B612"'), document.fonts.load('400 12px "B612"'), document.fonts.load('700 12px "B612 Mono"')]); } catch (e) { /* fall back to system fonts */ } }
      await Promise.race([sky, new Promise((r) => setTimeout(r, 3500))]);
      SIM.scene.init(); SIM.field.init(); SIM.ramps.init(); SIM.ships.init(); SIM.airplane.init(); SIM.clouds.init(); SIM.hud.buildMapImage();
      SIM.ui.init(); SIM.ui.fit();
      await msg('Laying out the streets', 0.85); await SIM.detail.build(S);
      if (back) { sim.jump({ x: back.x, y: back.y, psi: back.psi, altFt: back.alt, ground: back.ground }); if (back.hour) SIM.ui.setHour(back.hour); } else sim.begin(want, true);
      const tip = $('tip').textContent, intro = !back && !sim.manual && sim.view === 'chase' && !matchMedia('(prefers-reduced-motion:reduce)').matches, I = st.intro;
      if (intro) { Object.assign(sim.orbit, { tx: I.x, ty: I.y, dist: I.dist, az: I.az, el: I.el, lift: null }); sim.setView('overview', true); document.body.classList.add('gliding'); }   // open on the whole state, then settle in behind the airplane
      Te.choose(S, sim.ac.x, sim.ac.y, 1); Te.choose(S, sim.ac.x, sim.ac.y, 1); S.eye = [sim.ac.x, sim.ac.y, sim.ac.z]; SIM.wx.frame(0, true);
      await msg('Ready', 1); sim.frame(0.016, performance.now()); Te.shade(S, true);
      if (SIM.gl.caps.small) level(1);
      clearInterval(tick); D.forget(need); SIM.ready = true; St.close(); try { if (location.hash) history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* a frame may not allow it */ }   // a reload shows the start screen again
      lastT = performance.now(); requestAnimationFrame(loop);
      if (intro) { const first = sim.last; await new Promise((r) => setTimeout(r, 350)); if (sim.view === 'overview' && !SIM.travel.g && !SIM.travel.stops) { SIM.travel.stop(false, 'chase'); SIM.travel.g.T = 4.6; } for (let i = 0; i < 80 && SIM.travel.g; i++) await new Promise((r) => setTimeout(r, 120)); if (sim.last === first && !SIM.travel.stops && !SIM.ui.sheet && !St.on && !sim.ac.off) SIM.ui.tip(tip, 9000); }
      // the rest arrives while you fly
      L.ready = true; if (D.has('places.webp')) { try { SIM.travel.cards(await D.bitmap(await D.file('places.webp'))); } catch (e) { /* the cards keep their satellite pictures */ } }
      SIM.complete = true; setTimeout(L.idle, 6000);
    } catch (e) {
      clearInterval(tick); console.error(e); const gl = /webgl|context|shader|program/i.test(e && e.message || ''), t = (e && e.message ? e.message.split('\n')[0] : String(e)).replace(/\.$/, ''); St.fail('Could not start: ' + t + '.' + (gl ? ' This page needs WebGL2.' : ''));
    }
  }
  /* About where a picked start is, for loading its surroundings before anything else. */
  const whereIs = (p) => { if (p.spot) { const q = SIM.proj.fwd(p.spot.lon, p.spot.lat); return { x: q[0], y: q[1] }; } if (p.place) return SIM.travel.places.find((q) => q.n === p.place); if (p.flight) { const f = SIM.here.flights.find((q) => q.t === p.flight); return f.overview ? airport(f.overview.at) : f.rwy ? airport(f.at) : sim.startOf(f); } return airport(p.at); };
  sim.load = (st, want) => boot(st, want, null);
  sim.start = () => {
    const hot = window.claude && window.claude.hot, kept = recall(), St = SIM.start, link = St.fromLink(); St.init();
    try { if (hot && hot.snapshot) hot.snapshot(snap); } catch (e) { /* optional */ }
    const go = (d) => {   // carry on after a reset, follow a link, or ask
      const s = kept || (d && d.x !== undefined ? d : null), st = s && SIM.states[s.st]; if (st) { St.show(Object.assign({ st: st.key, how: 'air' }, st.first)); St.wait('Back to where you were'); boot(st, null, s); } else if (link) { St.show(link); St.go(); } else St.show();
    };
    if (!kept && hot && hot.ready) hot.ready((d) => go(d || {})); else go((hot && hot.data) || {});
  };
  return sim;
})();
