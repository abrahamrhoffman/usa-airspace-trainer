'use strict';
/* UI: input (stick, throttle, keys, camera drag), instrument text, the airspace card, sheets and the full chart. */
SIM.ui = (() => {
  const U = { keys: {}, stick: { x: 0, y: 0, active: false }, kx: 0, ky: 0, sheet: null };
  const title = (s) => s.toLowerCase().replace(/(^|[\s\-\/(])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Afb|Aaf|Angb|Moa|Mbs|Sfra|Af|Ffz)\b/g, (m) => m.toUpperCase()).replace(/Class ([a-g])\b/g, (m, c) => 'Class ' + c.toUpperCase());
  U.title = title;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const capture = (node, e) => { try { node.setPointerCapture(e.pointerId); } catch (err) { /* synthetic or already-released pointer */ } };
  U.el = el; U.scale = 1;
  const esc = U.esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------- canvases ---------------- */
  U.fit = () => {
    const S = SIM.scene.S, dpr = window.devicePixelRatio || 1, w = window.innerWidth, h = window.innerHeight;
    S.dpr = Math.min(dpr, 2) * U.scale; U.w = w; U.h = h; U.odpr = Math.min(dpr, 3);
    const gl = $('gl'), ov = $('ov');
    gl.width = Math.round(w * S.dpr); gl.height = Math.round(h * S.dpr); S.viewport[0] = gl.width; S.viewport[1] = gl.height;
    ov.width = Math.round(w * U.odpr); ov.height = Math.round(h * U.odpr);
    for (const id of ['mm', 'pf', 'hdgTape', 'cm']) { const c = $(id), r = c.getBoundingClientRect(); if (r.width) { c.width = Math.round(r.width * U.odpr); c.height = Math.round(r.height * U.odpr); c._w = r.width; c._h = r.height; } }
  };
  const ctx2 = (id) => { const c = $(id), x = c.getContext('2d'); x.setTransform(U.odpr, 0, 0, U.odpr, 0, 0); return [x, c._w || 1, c._h || 1]; };
  U.ctx2 = ctx2;

  /* ---------------- stick, throttle, keyboard ---------------- */
  function bindStick() {
    const st = $('stick'), kn = $('knob');
    const set = (e) => {
      const r = st.getBoundingClientRect(), R = r.width / 2 - 26;
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
      kn.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      const shape = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.4);
      U.stick.x = shape(dx / R); U.stick.y = shape(dy / R) * (SIM.sim.opts.invert ? -1 : 1);   // down = pull = climb
    };
    st.addEventListener('pointerdown', (e) => { capture(st, e); U.stick.active = true; set(e); hideTip(); });
    st.addEventListener('pointermove', (e) => { if (U.stick.active) set(e); });
    const up = () => { U.stick.active = false; U.stick.x = 0; U.stick.y = 0; kn.style.transform = ''; };
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  }
  function bindThrottle() {
    const t = $('thr');
    let down = false;
    const set = (e) => { const r = $('thrTrack').getBoundingClientRect(); SIM.sim.ctl.thr = clamp(1 - (e.clientY - r.top) / r.height, 0, 1); SIM.sim.ac.at = null; U.drawThrottle(); };
    t.addEventListener('pointerdown', (e) => { capture(t, e); down = true; set(e); });
    t.addEventListener('pointermove', (e) => { if (down) set(e); });
    t.addEventListener('pointerup', () => { down = false; }); t.addEventListener('pointercancel', () => { down = false; });
  }
  U.drawThrottle = () => {
    const v = SIM.sim.ctl.thr, tr = $('thrTrack'), top = tr.offsetTop, hh = tr.offsetHeight;
    $('thrFill').style.height = (v * 100) + '%'; $('thrKnob').style.top = (top + hh * (1 - v)) + 'px';
    $('thrTxt').textContent = Math.round(v * 100) + '%'; $('thr').setAttribute('aria-valuenow', Math.round(v * 100));
  };
  function bindKeys() {
    const map = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'u', w: 'u', W: 'u', ArrowDown: 'd', s: 'd', S: 'd' };
    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const k = e.key, sim = SIM.sim; if ((k === 'Enter' || k === ' ') && e.target && e.target.closest && e.target.closest('button')) return;   // a focused button keeps its own keys
      if (SIM.travel.stops && (k === 'ArrowLeft' || k === 'ArrowRight')) { SIM.travel.next(k === 'ArrowLeft' ? -1 : 1); e.preventDefault(); return; }
      if (map[k]) { U.keys[map[k]] = true; e.preventDefault(); hideTip(); return; }
      if (e.repeat && !/^[=+\-_\[\],.iIkK]|Page/.test(k)) return;
      if (k === '=' || k === '+') { sim.ac.at = null; sim.ctl.thr = clamp(sim.ctl.thr + 0.05, 0, 1); U.drawThrottle(); }
      else if (k === '-' || k === '_') { sim.ac.at = null; sim.ctl.thr = clamp(sim.ctl.thr - 0.05, 0, 1); U.drawThrottle(); }
      else if (k === 'PageUp') { U.selAlt(500); e.preventDefault(); } else if (k === 'PageDown') { U.selAlt(-500); e.preventDefault(); }
      else if (k === '[' || k === ',') U.selHdg(-10); else if (k === ']' || k === '.') U.selHdg(10);
      else if (k === 'v' || k === 'V') U.cycleView();
      else if (k === 'm' || k === 'M') U.openChart();
      else if (k === 'p' || k === 'P' || k === ' ') { U.togglePause(); e.preventDefault(); }
      else if (k === 't' || k === 'T') U.nextRate();
      else if (k === 'e' || k === 'E') U.flaps(1); else if (k === 'q' || k === 'Q') U.flaps(-1); else if (k === 'b' || k === 'B') U.brake(true); else if (k === 'n' || k === 'N') U.trim(); else if (k === 'y' || k === 'Y') U.yoke(); else if (k === 'z' || k === 'Z') sim.ctl.rud = 0.6; else if (k === 'x' || k === 'X') sim.ctl.rud = -0.6;
      else if (k === 'i' || k === 'I') SIM.pilot.nudge(sim.ac, -0.012); else if (k === 'k' || k === 'K') SIM.pilot.nudge(sim.ac, 0.012);
      else if (k === 'l' || k === 'L') { SIM.hud.showLabels = !SIM.hud.showLabels; }
      else if (k === 'h' || k === 'H') U.cycleZs();
      else if (k === 'j' || k === 'J') U.openSheet('travel'); else if (k === 'f' || k === 'F' || k === 'Enter') SIM.travel.skip(); else if (k === 'o' || k === 'O') U.toggleLook(); else if (k === 'c' || k === 'C') document.body.classList.toggle('clean'); else if (k === 'g' || k === 'G') U.openSheet('guide');
      else if (k === '1') sim.setAircraft('SR22T'); else if (k === '2') sim.setAircraft('SR20');
      else if (k === 'r' || k === 'R') sim.rejump();
      else if (k === 'Escape') { if (U.sheet || !$('chart').hidden || !$('sunPop').hidden) { U.closeSheet(); U.closeChart(); $('sunPop').hidden = true; } else if (SIM.ground.on) SIM.ground.in(); else if (SIM.travel.stops) SIM.travel.stop(); }
    });
    window.addEventListener('keyup', (e) => { if (map[e.key]) U.keys[map[e.key]] = false; if (e.key === 'b' || e.key === 'B') U.brake(false); if (/^[zx]$/i.test(e.key)) SIM.sim.ctl.rud = 0; });
    window.addEventListener('blur', () => { U.keys = {}; });
  }
  /* Combined stick input for this frame: keys ramp in so taps are gentle. */
  U.readStick = (dt) => {
    const k = U.keys, tx = (k.r ? 1 : 0) - (k.l ? 1 : 0), ty = ((k.d ? 1 : 0) - (k.u ? 1 : 0)) * (SIM.sim.opts.invert ? -1 : 1);
    U.kx += clamp(tx - U.kx, -dt * 3.5, dt * 3.5); U.ky += clamp(ty - U.ky, -dt * 3.5, dt * 3.5);
    return { x: clamp(U.stick.x + U.kx, -1, 1), y: clamp(U.stick.y + U.ky, -1, 1) };
  };

  /* ---------------- heading and altitude select ---------------- */
  U.selAlt = (d) => {
    const ac = SIM.sim.ac; if (ac.onGround) return;
    const base = ac.selAlt !== null ? ac.selAlt : Math.round(ac.z / FT / 500) * 500;
    ac.selAlt = clamp(base + d, 500, ac.type.ceil); ac.holdAlt = ac.z; hideTip();
  };
  U.selHdg = (d) => {
    const ac = SIM.sim.ac; if (ac.onGround) return;
    const base = ac.selHdg !== null ? ac.selHdg : Math.round(SIM.sim.hdgMag / 10) * 10;
    ac.selHdg = wrap360(base + d); hideTip();
  };
  function hold(btn, fn) {
    let t = null, iv = null;
    const stop = () => { clearTimeout(t); clearInterval(iv); };
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); t = setTimeout(() => { iv = setInterval(fn, 140); }, 420); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, stop);
  }

  /* ---------------- camera drag on the 3D view ---------------- */
  function bindView() {
    const c = $('gl'), pts = new Map();
    let pinch = 0, moved = 0, t0 = 0;
    c.addEventListener('pointerdown', (e) => { capture(c, e); if (!pts.size) { moved = 0; t0 = performance.now(); } else moved = 99; pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; SIM.sim.touching = true; if (!$('sunPop').hidden) { $('sunPop').hidden = true; moved = 99; }   // the touch that closes the panel does nothing else
      });
    c.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const sim = SIM.sim, dx = e.clientX - p[0], dy = e.clientY - p[1];
      p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy); if (SIM.travel.g) return;
      if (pts.size === 1) {
        if (SIM.ground.on) SIM.ground.look(dx, dy);
        else if (sim.view === 'overview') {
          if (e.shiftKey || e.buttons === 2) U.panOrbit(dx, dy);
          else { sim.orbit.az -= dx * 0.35; sim.orbit.el = clamp(sim.orbit.el + dy * 0.25, 6, 88); }
        } else { sim.look.az = clamp(sim.look.az - dx * 0.4, -170, 170); sim.look.el = clamp(sim.look.el + dy * 0.25, -35, 60); sim.look.t = sim.time + 2.5; sim.look.held = true; }
      } else if (pts.size === 2 && sim.view === 'overview') {
        const a = [...pts.values()], d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
        if (pinch) sim.orbit.dist = clamp(sim.orbit.dist * pinch / d, SIM.finder.near ? 32 : 6e3, SIM.finder.near ? 1500 : 900e3);
        pinch = d; U.panOrbit(dx * 0.5, dy * 0.5);
      }
    });
    const up = (e) => {
      const had = pts.delete(e.pointerId); pinch = 0; SIM.sim.look.held = false; if (!pts.size) SIM.sim.touching = false;
      if (had && e.type === 'pointerup' && moved < 8 && performance.now() - t0 < 320 && !pts.size) tapScene(e.clientX, e.clientY);
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { const sim = SIM.sim; if (sim.view === 'overview') { sim.orbit.dist = clamp(sim.orbit.dist * Math.exp(e.deltaY * 0.0012), SIM.finder.near ? 32 : 6e3, SIM.finder.near ? 1500 : 900e3); e.preventDefault(); } }, { passive: false });
  }
  /* A tap hides or shows the panels in flight; in overview it brings the tapped ground to the middle. */
  function tapScene(px, py) {
    const s = SIM.sim, S = SIM.scene.S; if (SIM.travel.g) { SIM.travel.g.t = Math.max(SIM.travel.g.t, 0.86); return; }
    if (SIM.ground.on) { SIM.ground.tap(px, py); return; } if (SIM.finder.tap(px, py)) return; if (s.view !== 'overview') { document.body.classList.toggle('clean'); return; }
    const u = (px / U.w * 2 - 1) * S.tan[0], v = (1 - py / U.h * 2) * S.tan[1], b = S.basis, d = V3.norm(V3.add(b.f, V3.add(V3.scale(b.r, u), V3.scale(b.u, v)))); if (d[2] > -0.02) return;
    let z = SIM.data.ground(s.orbit.tx, s.orbit.ty) * S.zs, x = 0, y = 0; for (let i = 0; i < 6; i++) { const t = (z - S.eye[2]) / d[2]; x = S.eye[0] + d[0] * t; y = S.eye[1] + d[1] * t; if (!SIM.data.inBounds(x, y)) return; z = SIM.data.ground(x, y) * S.zs; }
    const o = s.orbit, q = { x, y, z: z / S.zs, dist: o.dist, az: o.az, el: o.el, zs: s.zsOverview }; SIM.travel.glide(q, { T: 0.8, then: () => { o.tx = x; o.ty = y; o.lift = null; } });
  }
  U.panOrbit = (dx, dy) => {
    const o = SIM.sim.orbit, k = 2 * o.dist * SIM.scene.S.tan[1] / U.h, a = o.az * D2R; o.lift = null;
    o.tx += (-dx * Math.cos(a) + dy * Math.sin(a)) * k * -1; o.ty += (dx * Math.sin(a) + dy * Math.cos(a)) * k * -1;
    const b = SIM.scene.S.bounds; o.tx = clamp(o.tx, b[0], b[2]); o.ty = clamp(o.ty, b[1], b[3]);
  };

  /* ---------------- buttons ---------------- */
  U.cycleView = () => { if (SIM.ground.on) return; const s = SIM.sim, n = { chase: 'cockpit', cockpit: 'overview', overview: 'chase' }[s.view]; s.setView(n); };
  /* The clock: each press goes 1x, 2x, 4x, 8x, then skips to the next airspace, and it is 1x again. */
  U.syncRate = () => {
    const s = SIM.sim, Tv = SIM.travel, b = $('bRate'), t = Tv.exp ? 'Stop' : Tv.dash ? 'Skip' : s.warp + '\u00d7 \u25b8\u25b8'; b.textContent = t; b.classList.toggle('on', !!Tv.exp || !!Tv.dash || s.warp > 1);
    b.setAttribute('aria-label', Tv.exp ? 'Stop here' : Tv.dash ? 'Skipping to the next airspace' : 'Time runs at ' + s.warp + '\u00d7. Press for ' + (s.warp < 8 ? s.warp * 2 + '\u00d7' : 'a skip to the next airspace'));
  };
  U.setRate = (n) => { SIM.sim.warp = n; U.syncRate(); };
  U.nextRate = () => {
    const s = SIM.sim; if (SIM.travel.dash || SIM.travel.exp) { SIM.travel.skip(); return; }
    if (s.warp < 8) { U.setRate(s.warp * 2); U.tip(s.warp < 8 ? s.warp + '\u00d7 time' : '8\u00d7 time. Press again to skip to the next airspace.', s.warp < 8 ? 1600 : 4500); } else { U.setRate(1); SIM.travel.skip(); }
  };
  U.togglePause = () => { const s = SIM.sim; s.paused = !s.paused; $('bPause').textContent = s.paused ? 'Resume' : 'Pause'; $('bPause').classList.toggle('on', s.paused); };
  U.cycleZs = () => { const s = SIM.sim; s.zsFlight = s.zsFlight % 3 + 1; U.syncZs(); s.saveOpts(); U.tip(s.zsFlight === 1 ? 'True vertical scale.' : 'Heights stretched \u00d7' + s.zsFlight + ' so the shelves are easier to read. Distances are unchanged.'); };
  U.syncZs = () => { const z = SIM.sim.zsFlight; $('bZsTxt').textContent = '\u00d7' + z; $('bZs').classList.toggle('on', z > 1); };
  U.syncZsBar = () => { $('zs').value = Math.round(SIM.sim.zsOverview); $('zsTxt').textContent = Math.round(SIM.sim.zsOverview); };
  U.syncView = () => { const v = SIM.sim.view; $('bView').textContent = { chase: 'Chase', cockpit: 'Cockpit', overview: 'Overview' }[v]; document.body.classList.toggle('overview', v === 'overview'); document.body.classList.toggle('cockpit', v === 'cockpit'); $('hT').textContent = v === 'walk' ? 'WALK' : SIM.sim.opts.invert ? 'CLIMB' : 'DESCEND'; $('hB').textContent = v === 'walk' ? 'BACK' : SIM.sim.opts.invert ? 'DESCEND' : 'CLIMB'; };
  const cell = (id, top, val, on, dim) => { const b = $(id), i = b.firstChild, v = b.lastChild; if (i.textContent !== top) i.textContent = top; if (v.textContent !== val) v.textContent = val; b.classList.toggle('on', !!on); b.classList.toggle('dim', !!dim); };
  U.syncAircraft = () => { const ac = SIM.sim.ac; cell('bAc', 'Plane', ac.type.key); U.syncControls(); };
  const FLAPS = [['Up', 0], ['50%', 0.5], ['100%', 1]];
  U.syncControls = () => {
    const s = SIM.sim, ac = s.ac, real = SIM.pilot.mode === 'real', f = FLAPS.find((q) => q[1] === ac.flap) || FLAPS[0], move = Math.abs((ac.flapPos || 0) - ac.flap) > 0.02;
    cell('bFlap', move ? 'Flaps \u2026' : 'Flaps', f[0], ac.flap > 0); cell('bYoke', 'Yoke', real ? 'Real' : 'Easy', real);
    if (ac.onGround) cell('bBrk', 'Brakes', ac.parked ? 'Set' : 'Hold', ac.parked || s.ctl.brake > 0); else cell('bBrk', 'Trim', real ? 'Set' : 'Auto', false, !real);
  };
  /* Flaps, one notch at a time: they go down only below the speed they are built for. */
  U.flaps = (d) => {
    const ac = SIM.sim.ac, T = SIM.pilot.T[ac.type.key], i = FLAPS.findIndex((q) => q[1] === ac.flap), n = d ? clamp(i + d, 0, 2) : (i + 1) % 3; if (n === i || !SIM.flight.real()) return;
    if (n > i && ac.ias > T.vfe[n]) { U.tip('Flaps ' + FLAPS[n][0] + ' is for ' + T.vfe[n] + ' knots or less. Slow down first.', 3500); return; } ac.flap = FLAPS[n][1]; U.syncControls(); hideTip();
  };
  U.yoke = () => {
    const s = SIM.sim, m = SIM.pilot.mode === 'real' ? 'easy' : 'real'; SIM.pilot.set(m, s.ac); if (m === 'easy') s.ac.holdAlt = null; U.syncControls(); s.saveOpts();
    U.tip(m === 'real' ? 'Real yoke: it stays where the trim puts it. Hold the stick, then press Trim to take the pressure off. It can stall.' : 'Easy: the stick asks for a climb and a bank. Let go and it levels off.', 6500);
  };
  U.trim = () => { const s = SIM.sim; if (SIM.pilot.mode !== 'real') { U.tip('Trim looks after itself in Easy. Switch the yoke to Real to set it.', 3000); return; } SIM.pilot.trim(s.ac, s.ctl); U.tip('Trimmed.', 1000); };
  U.brake = (on) => { const s = SIM.sim, ac = s.ac; if (on && ac.parked && !ac.off) ac.parked = false; s.ctl.brake = on && ac.onGround ? 1 : 0; U.syncControls(); };
  function bindControls() {
    $('bAc').addEventListener('click', () => SIM.sim.setAircraft(SIM.sim.ac.type.key === 'SR22T' ? 'SR20' : 'SR22T')); $('bFlap').addEventListener('click', () => U.flaps(0)); $('bYoke').addEventListener('click', U.yoke);
    const b = $('bBrk'); b.addEventListener('pointerdown', (e) => { capture(b, e); if (SIM.sim.ac.onGround) U.brake(true); else U.trim(); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => U.brake(false));
  }
  let tipOff = false;
  const hideTip = U.hideTip = () => { if (!tipOff) { tipOff = true; $('tip').classList.add('off'); } };
  U.tip = (t, ms) => { const e = $('tip'); e.textContent = t; e.classList.remove('off'); tipOff = false; clearTimeout(U._tipT); U._tipT = setTimeout(hideTip, ms || 7000); };

  /* ---------------- the sky: weather, time of day, date; satellite or chart look ---------------- */
  const clock = U.clock = (h) => { const m = Math.round(h * 60), a = Math.floor(m / 60) % 24; return (a % 12 || 12) + ':' + String(m % 60).padStart(2, '0') + (a < 12 ? ' am' : ' pm'); };
  /* live: the clock itself is moving, nobody picked this hour. */
  U.setHour = (h, live) => { SIM.sim.live = !!live; SIM.scene.S.hour = clamp(h, 0, 23.99); $('sunTxt').textContent = clock(h); const r = $('sunS'); if (Math.abs(+r.value - h) > 0.01) r.value = h; for (const b of $('sunChips').children) b.classList.toggle('on', live ? b._h === null : b._h !== null && Math.abs(b._h - h) < 0.03); };
  U.wxPanel = () => {
    if ($('sunPop').hidden) return; const W = SIM.wx, box = $('wxNow'), k = $('cloudChips'), o = W.mode === 'live' ? W.words() : null, cat = $('wxCat'); box.textContent = ''; cat.textContent = o ? o.cat : ''; cat.dataset.c = o ? o.cat : '';
    if (o) {
      const rows = [['Wind', o.wind], ['Visibility', o.vis], ['Sky', o.sky], ['Temperature', o.temp], ['Altimeter', o.qnh]]; if (o.up.length) rows.push(['Winds aloft', o.up.map((u) => fmtInt(u[0]) + ' ft: ' + u[1] + ', ' + u[2] + ' \u00b0C').join('<br>')]);
      box.innerHTML = '<p class="who"><b>' + esc(o.who) + '</b> ' + o.age + '</p><dl>' + rows.map(([t, d]) => '<dt>' + t + '</dt><dd>' + d + '</dd>').join('') + '</dl>' + (o.raw ? '<code>' + esc(o.raw) + '</code>' : '');
    } else box.innerHTML = '<p>' + (W.mode !== 'live' ? 'Still air on a standard day.' : W.state === 'none' ? 'No live weather could be reached from this page, so the air is calm and clear.' + (SIM.live.blocked ? ' The ' + SIM.live.web + ' has it.' : '') : 'Asking the nearest airport\u2026') + '</p>';
    k.textContent = ''; for (const [n, m] of [['Live', 'live'], ...W.list.map((q, i) => [q, i])]) { const b = el('button', W.mode === m ? 'on' : '', n); b.addEventListener('click', () => { W.pick(m); U.wxPanel(); SIM.sim.saveOpts(); }); k.appendChild(b); }
  };
  function sunPanel() {
    const K = SIM.sky, ll = SIM.proj.inv(SIM.sim.ac.x, SIM.sim.ac.y), c = $('sunChips'), s = $('dateChips'), today = K.today(), Z = SIM.here.clock, d = K.doy === null ? K.start() : K.doy, up = K.sunEvent(false, d, ll[1], ll[0]), dn = K.sunEvent(true, d, ll[1], ll[0]); c.textContent = ''; s.textContent = '';
    for (const [n, h] of [['Now', null], ['Sunrise', up + 0.2], ['Morning', Math.max(9.5, up + 1.5)], ['Midday', Z.noon], ['Golden hour', dn - 0.5], ['Dusk', Math.min(23.9, dn + 0.42)], ['Night', Z.night]]) { const b = el('button', '', n); b._h = h; b.addEventListener('click', () => { if (h === null) { SIM.sim.live = true; SIM.wx.byHand = false; SIM.sim.clock(true); sunPanel(); } else U.setHour(h); }); c.appendChild(b); }
    for (const [n, q] of [['Today', today], ['January', 15], ['April', 110], ['July', K.SUMMER], ['October', 289]]) { const b = el('button', d === q ? 'on' : '', n); b.addEventListener('click', () => { const h = SIM.scene.S.hour; K.doy = q; SIM.wx.byHand = q !== today; SIM.sim.live = SIM.sim.live && q === today; sunPanel(); if (!SIM.sim.live) U.setHour(h); }); s.appendChild(b); }
    const m = K.moon, lit = m ? Math.round(m.lit * 100) : 0; $('sunNote').textContent = Z.note + ' Sunrise ' + clock(up) + ', sunset ' + clock(dn) + ' here on that date.' + (m && K.sunEl < 0 ? ' The moon is ' + lit + '% lit and ' + (m.el > 0 ? 'up.' : 'below the horizon.') : '') + (Z.tail ? ' ' + Z.tail : ''); U.setHour(SIM.scene.S.hour, SIM.sim.live); U.wxPanel();
  }
  U.syncLook = () => { const p = SIM.scene.S.look === 'photo'; $('lookTxt').textContent = p ? 'Satellite' : 'Chart'; $('bLook').classList.toggle('on', !p); $('bSun').hidden = !p; if (!p) $('sunPop').hidden = true; };
  U.toggleLook = () => { const S = SIM.scene.S; S.look = S.look === 'photo' ? 'chart' : 'photo'; U.syncLook(); SIM.sim.saveOpts(); U.tip(S.look === 'photo' ? 'Satellite imagery under the airspace.' : 'Sectional tints and contours under the airspace.', 3000); };

  /* ---------------- instrument text and airspace card (about 10 Hz) ---------------- */
  let casKey = '', actFeat = null, nText = 0;
  /* Screen rectangles of the panels, so chart labels are not drawn underneath them. */
  U.avoidRects = () => {
    const out = [];
    for (const id of ['pfd', 'asp', 'cas', 'mini', 'bZs', 'bSun', 'bLook', 'prof', 'stick', 'mid', 'thr', 'tip', 'ovBar', 'stop', 'route', 'sunPop', 'gnd']) {
      const e = $(id), cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none' || (id === 'tip' && e.classList.contains('off'))) continue;
      const r = e.getBoundingClientRect();
      if (r.width > 2 && r.height > 2) out.push([r.left - 3, r.top - 3, r.right + 3, r.bottom + 3]);
    }
    SIM.hud.avoid = out;
  };
  /* In overview the card reads the airspace stacked above the crosshair instead of around the airplane. */
  function overviewCard() {
    const o = SIM.sim.orbit, A = SIM.airspace, g = SIM.data.ground(o.tx, o.ty) / FT;
    const st = A.stackAt(o.tx, o.ty, g).filter((s) => A.show[s.f.st.layer]).sort((a, b) => b.f.st.pr - a.f.st.pr);
    const top = st.find((s) => /^[BCD]$/.test(s.f.c)), cls = top ? top.f.c : st.some((s) => s.f.c === 'E') ? 'E' : 'G', chip = $('clsChip');
    const name = (s) => (s.f.c === 'MODEC' ? 'Mode C veil' : s.f.c === 'SFRA' || s.f.c === 'FFZ' ? s.f.s : title(s.f.n) + (s.f.c === 'B' || s.f.ca ? ' \u00b7 ' + (s.f.s || 'Canada') : ''));
    const span = (s) => (s.f.c === 'FFZ' ? 'closed below ' + fmtInt(s.f.hi[0]) : s.f.c === 'SFRA' ? 'general aviation at or above ' + fmtInt(s.f.hi[0]) : limitText(s.f.lo) + ' to ' + (s.f.tni ? 'below ' : '') + limitText(s.f.hi));
    const sp = top ? null : st.find((s) => /^(FFZ|SFRA|P|R|MOA|A|SATR)$/.test(s.f.c)), ca = A.inCanada(o.tx, o.ty), ef = A.eFloor(o.tx, o.ty);
    chip.dataset.c = sp ? (sp.f.c === 'MOA' || sp.f.c === 'A' ? 'SM' : 'SB') : cls; chip.textContent = sp ? sp.f.c : cls;
    chip.style.fontSize = sp && sp.f.c.length > 1 ? (sp.f.c.length > 3 ? '9px' : '11px') : '';
    $('clsTitle').textContent = top ? name(top) : st.length ? name(st[0]) : ca ? 'Canadian airspace' : 'Open airspace';
    $('clsSub').textContent = 'Above the crosshair \u00b7 ground ' + fmtInt(Math.round(g / 10) * 10) + ' ft';
    const rows = st.slice(0, 5).map((s) => (/^[BCD]$/.test(s.f.c) ? (s.f.ca ? 'Canadian Class ' : 'Class ') + s.f.c : name(s)) + ' ' + span(s));
    $('clsReq').textContent = rows.length ? rows.join(' \u00b7 ') : ca ? SIM.here.canada : 'Class G at the surface, Class E from ' + fmtInt(ef) + ' ft AGL up to 17,999 MSL';
    $('clsAct').hidden = true; actFeat = null;
  }
  U.updateText = () => {
    const sim = SIM.sim, ac = sim.ac, aw = SIM.aware.now; if (!aw) return;
    if (nText++ % 4 === 0) U.avoidRects(); U.syncControls();
    const tas = ac.V / KT, gs = (SIM.flight.real() ? ac.gs : ac.V * Math.cos(ac.gamma)) / KT, vs = Math.round(ac.vs / FT * 60 / 50) * 50;
    const slow = ac.onGround && ac.ias < 18; $('vIas').textContent = slow ? 0 : Math.round(ac.ias);                   // an airspeed indicator does not move below about 20 knots
    $('vIas').style.color = ac.stall ? '#ff6b5e' : ac.ias > ac.type.vne - 6 ? '#ffb020' : '';
    $('vTas').innerHTML = 'TAS ' + (slow ? 0 : Math.round(tas)) + '<span class="wide"> \u00b7 GS ' + Math.round(gs) + '</span>';
    $('vHdg').textContent = pad3(sim.hdgMag);
    const wnd = SIM.wx.at(ac.z, Math.max(0, aw.agl * FT)), wk = Math.hypot(wnd.n, wnd.e) / KT, va = wk > 2.5 ? '<i class="wa" style="transform:rotate(' + Math.round(wrap360(Math.atan2(wnd.e, wnd.n) * R2D - ac.psi * R2D - SIM.proj.conv(ac.x, ac.y))) + 'deg)">\u2191</i> ' + Math.round(wk) + ' KT' : 'VAR ' + Math.abs(Math.round(sim.magVar)) + '\u00b0' + (sim.magVar < -0.5 ? 'W' : sim.magVar > 0.5 ? 'E' : ''); $('vSel').innerHTML = (ac.selHdg !== null ? 'HDG <b>' + pad3(ac.selHdg) + '</b>' : 'TRK ' + pad3(sim.hdgMag)) + ' \u00b7 ' + va;
    $('vAlt').textContent = fmtInt(Math.round(aw.altFt / 10) * 10);
    $('vAgl').innerHTML = (ac.selAlt !== null ? 'SEL <b>' + fmtInt(ac.selAlt) + '</b>' : 'AGL ' + fmtInt(Math.max(0, Math.round(aw.agl / 10) * 10))) + ' \u00b7 VS ' + (vs > 0 ? '+' : '') + vs;
    const [hx, hw, hh] = ctx2('hdgTape'); SIM.hud.drawHdg(hx, hw, hh, sim.hdgMag, ac.selHdg);

    if (sim.view === 'overview') { if (!SIM.travel.stops && !SIM.travel.g) overviewCard(); return; }
    // airspace card
    const c = aw.cur, A = SIM.aware, chip = $('clsChip');
    chip.dataset.c = c.cls; chip.textContent = c.cls; chip.style.fontSize = '';
    let ttl, sub, act = null;
    if (c.feat) {
      const f = c.feat.f; ttl = title(f.n) + (f.c === 'B' ? ' \u00b7 ' + f.s : f.ca && !/Ont/i.test(f.n) ? ' (Canada)' : '');
      sub = limitText(f.lo) + ' to ' + (f.tni ? 'below ' : '') + fmtInt(f.hi[0]) + ' MSL' + (f.c !== 'B' && f.s ? ' \u00b7 ' + f.s.replace('Canada, ', '') : '');
      if (!A.cleared.has(f.g)) act = f;
    } else if (c.cls === 'A') { ttl = 'Class A'; sub = '18,000 MSL and above'; }
    else {
      ttl = c.ca ? 'Canadian airspace' : c.cls === 'G' ? 'Class G near the surface' : 'Class E';
      if (c.above) sub = 'Class ' + c.above.f.c + ' floor ' + fmtInt(c.above.lo) + ' is ' + fmtInt(c.above.lo - aw.altFt) + ' ft above';
      else if (c.below) sub = 'Above ' + title(c.below.f.n) + ' (top ' + fmtInt(c.below.hiRaw) + ')';
      else if (c.eSurface) sub = 'Class E extends to the surface here';
      else sub = c.ca ? SIM.here.canadaShort : c.cls === 'G' ? 'Class E starts at ' + fmtInt(c.floor || 1200) + ' ft AGL here' : 'Controlled airspace, no entry requirement for VFR';
    }
    if (!act && aw.ahead && aw.ahead.s && /^[BCD]$/.test(aw.ahead.s.f.c) && !A.cleared.has(aw.ahead.s.f.g)) act = aw.ahead.s.f;
    $('clsTitle').textContent = ttl; $('clsSub').textContent = sub;
    const req = [A.wxMin(c.cls, aw.altFt, aw.agl, c.ca)];
    if (c.veil) req.push('Mode C veil: transponder and ADS-B Out');
    if (c.above && c.above.f.c === 'B') req.push('200 KIAS limit beneath Class B');
    const sf = c.stack.find((s) => s.f.c === 'SFRA'); if (sf) req.push('Grand Canyon SFRA: ' + sf.f.s + ' minimum ' + fmtInt(sf.f.hi[0]) + ' MSL');
    $('clsReq').textContent = req.join(' \u00b7 ');
    const btn = $('clsAct');
    if (act) {
      const fc = A.facility(act);
      btn.hidden = false; actFeat = act;
      btn.textContent = act.c === 'B' ? 'Request Class B clearance' + (fc.freq ? ' \u00b7 ' + fc.freq : '') : act.ca && act.c === 'C' ? 'Request clearance \u00b7 ' + fc.who + (fc.freq ? ' ' + fc.freq : '') : 'Call ' + fc.who + (fc.freq ? ' ' + fc.freq : '');
    } else { btn.hidden = true; actFeat = null; }

    // alerts
    const msgs = SIM.aware.msgs.slice(0, U.h < 500 ? 2 : 4), key = msgs.map((m) => m.key + m.text + m.sub).join('|');
    if (key !== casKey) {
      casKey = key;
      const ul = $('cas'); ul.textContent = '';
      for (const m of msgs) { const li = el('li', '', '<b>' + esc(m.text) + '</b><span>' + esc(m.sub || '') + '</span>'); li.dataset.l = m.lvl; ul.appendChild(li); }
    }
  };

  /* ---------------- sheets ---------------- */
  U.openSheet = (name) => {
    if (U.sheet === name) { U.closeSheet(); return; }
    U.sheet = name; const body = $('sheetBody'); body.textContent = ''; body.scrollTop = 0;
    $('sheetTitle').textContent = { travel: 'Travel', layers: 'Layers and options', guide: 'Guide' }[name] || (SIM.ground.site() || { names: ['FBO'] }).names[0]; body.classList.toggle('fbo', name === 'fbo');
    $('sheet').hidden = false; $('sunPop').hidden = true;
    ({ travel: SIM.travel.sheet, layers: sheetLayers, guide: sheetGuide, fbo: SIM.ground.sheet })[name](body);
    for (const b of ['bJump', 'bLayers', 'bGuide']) $(b).classList.toggle('on', b === { travel: 'bJump', layers: 'bLayers', guide: 'bGuide' }[name]);
  };
  U.closeSheet = () => { U.sheet = null; $('sheet').hidden = true; for (const b of ['bJump', 'bLayers', 'bGuide']) $(b).classList.remove('on'); };

  function sheetLayers(body) {
    const A = SIM.airspace, H = SIM.hud, Sc = SIM.scene, sim = SIM.sim;
    const sw = (css) => '<span class="sw" style="' + css + '"></span>';
    const tog = (label, desc, get, set, swatch) => {
      const r = el('label', 'tog'), id = 'tg' + Math.random().toString(36).slice(2, 8);
      r.innerHTML = '<input type="checkbox" id="' + id + '"' + (get() ? ' checked' : '') + '><span><b>' + label + '</b><span class="note" style="display:block">' + desc + '</span></span>' + (swatch || '<span></span>');
      r.querySelector('input').addEventListener('change', (e) => { set(e.target.checked); sim.saveOpts(); });
      body.appendChild(r);
    };
    body.appendChild(el('h3', '', 'Ground'));
    const seg = el('div', 'tabs'); for (const [k, n] of [['photo', 'Satellite'], ['chart', 'Sectional chart']]) { const b = el('button', Sc.S.look === k ? 'on' : '', n); b.addEventListener('click', () => { if (Sc.S.look !== k) U.toggleLook(); U.sheet = null; U.openSheet('layers'); }); seg.appendChild(b); } body.appendChild(seg);
    tog('Real neighborhoods', SIM.live.words(), () => SIM.live.on, (v) => { SIM.live.on = v; if (!v) for (const l of Object.values(SIM.live.lanes)) l.stop(); });
    body.appendChild(el('h3', '', 'Airspace'));
    const B = 'var(--blue)', M = 'var(--mag)';
    const SW = { B: 'border:2.5px solid ' + B, C: 'border:2.5px solid ' + M, D: 'border:2px dashed ' + B, E: 'border:2px dashed ' + M, MODEC: 'border:1px solid ' + M + ';border-radius:50%', R: 'border:3px dotted ' + B, MOA: 'border:3px dotted ' + M, SFRA: 'border:2px solid #12357f;background:rgba(18,53,127,.25)', SATR: 'border:2px dashed #4a5d8f', PARK: 'border:2px dotted ' + B };
    for (const [k, name, d] of SIM.here.layers) tog(name, d || new Set(A.feats.filter((f) => f.c === k).map((f) => f.id)).size + ' airports with control towers', () => A.show[k], (v) => { A.show[k] = v; }, sw(SW[k]));
    body.appendChild(el('h3', '', 'Chart detail'));
    tog('Labels', 'Altitudes, names and data blocks', () => H.showLabels, (v) => { H.showLabels = v; });
    tog('Airports', 'Blue: control tower. Magenta: non-towered', () => H.show.airports, (v) => { H.show.airports = v; });
    tog('Navaids', 'VOR, VORTAC, TACAN', () => H.show.navaids, (v) => { H.show.navaids = v; });
    tog('Cities, lakes and landmarks', 'Place names and spot elevations', () => H.show.places, (v) => { H.show.places = v; H.show.terrain = v; });
    tog('Obstructions', 'Masts and wind turbines on the chart, zoomed in', () => H.show.obst, (v) => { H.show.obst = v; });
    tog('Street and shop names', 'Low over a town, from OpenStreetMap', () => H.show.streets, (v) => { H.show.streets = v; });
    tog('Contours', SIM.here.contourNote, () => Sc.S.opts.contours[Sc.S.look], (v) => { Sc.S.opts.contours[Sc.S.look] = v; });
    tog('Roads, rivers, borders', 'Drawn on the chart look; state lines in overview', () => Sc.show.roads, (v) => { Sc.show.roads = v; Sc.show.water = v; Sc.show.borders = v; });
    body.appendChild(el('h3', '', 'Controls'));
    tog('Invert pitch', 'Off: pull the stick down to climb, as in an airplane', () => sim.opts.invert, (v) => { sim.opts.invert = v; });
  }

  function sheetGuide(body) {
    const tabs = el('div', 'tabs'), pane = el('div');
    const pages = { 'Chart key': guideKey, 'VFR rules': guideRules, Controls: guideControls, 'About the data': guideAbout };
    const show = (name) => { pane.textContent = ''; pages[name](pane); for (const b of tabs.children) b.classList.toggle('on', b.textContent === name); };
    for (const name of Object.keys(pages)) { const b = el('button', '', name); b.addEventListener('click', () => show(name)); tabs.appendChild(b); }
    body.appendChild(tabs); body.appendChild(pane); show(U._guideTab || 'Chart key');
  }
  function guideKey(p) {
    const B = '#1c4fb8', M = '#a32175', k = (sw, h, t) => p.appendChild(el('div', 'key', '<span class="sw" style="height:26px;width:50px;' + sw + '"></span><span><b>' + h + '</b>' + t + '</span>'));
    p.appendChild(el('p', '', 'Every line on the sectional becomes a surface here. The colours and line styles are the chart\u2019s own, printed a little brighter over the satellite ground.'));
    const Q = SIM.here.legend, num = (c, t) => ', <span style="color:' + c + '">' + t + '</span>';
    k('border:3px solid ' + B, 'Class B: solid blue' + num(B, Q.B[0]), Q.B[1]);
    k('border:3px solid ' + M, 'Class C: solid magenta' + num(M, Q.C[0]), Q.C[1]);
    if (Q.CA) k('border:3px solid ' + M + ';box-shadow:inset 0 0 0 3px rgba(28,79,184,.35)', Q.CA[0], Q.CA[1]);
    k('border:2px dashed ' + B, 'Class D: dashed blue' + num(B, Q.D[0]), Q.D[1]);
    k('border:2px dashed ' + M, 'Class E to the surface: dashed magenta', 'Drawn as a low fence.');
    k('background:linear-gradient(90deg,rgba(163,33,117,.55),rgba(163,33,117,0) 70%)', 'Class E from 700 ft: magenta shading', 'On the chart only. Inside the shading Class E starts at 700 ft above the ground; elsewhere at 1,200.');
    k('border:1px solid ' + M + ';border-radius:50%', 'Mode C veil: thin magenta ring', Q.MODEC);
    k('border:4px dotted ' + B, Q.R[0], Q.R[1]);
    k('border:4px dotted ' + M, Q.MOA[0], Q.MOA[1]);
    if (Q.SFRA) k('border:2px solid #12357f;background:rgba(18,53,127,.28)', 'Grand Canyon flight-free zones', Q.SFRA);
    if (Q.SATR) k('border:2px dashed #4a5d8f', 'Luke special air traffic rule', Q.SATR);
    k('border:2px dotted ' + B, 'National park boundary: dotted blue', Q.PARK);
    k('background:repeating-linear-gradient(0deg,rgba(28,79,184,.18) 0 5px,rgba(28,79,184,.55) 5px 6px)', 'Rungs, posts and squares', 'Walls carry a thin rung each 500 ft and a bold one each 1,000 ft MSL, with a post every nautical mile. Floors and ceilings are ruled in 1 NM squares, and 0.2 NM squares up close.');
    k('background:' + B + ';border-radius:50%;width:26px;justify-self:center', 'Airports', 'Blue has a control tower, magenta does not. The data block reads tower or CTAF frequency, then field elevation, L for lights, and the longest runway in hundreds of feet.');
    k('background:' + Q.tint[0], 'Terrain tints (Chart look)', Q.tint[1]);
    k('border-left:0;background:none', '\u2227 Obstructions', 'Zoom in on the chart for masts, taller ones from 1,000 ft, and wind turbines, with the top in feet MSL and the height above ground in brackets.');
  }
  function guideRules(p) {
    p.innerHTML = '<h3>Entry and equipment</h3><div class="scroll"><table class="rules"><tr><th>Airspace</th><th>To enter VFR</th><th>Equipment</th></tr>' +
      '<tr><td>Class B</td><td>ATC clearance, heard as \u201ccleared into the Class Bravo\u201d</td><td>Two-way radio, Mode C, ADS-B Out</td></tr>' +
      '<tr><td>Class C</td><td>Two-way radio contact (your callsign acknowledged)</td><td>Two-way radio, Mode C, ADS-B Out</td></tr>' +
      (SIM.here.rulesRow || '') +
      '<tr><td>Class D</td><td>Two-way radio contact</td><td>Two-way radio</td></tr>' +
      '<tr><td>Class E, G</td><td>None</td><td>Mode C and ADS-B Out at 10,000 MSL and above (not within 2,500 AGL), and inside the Mode C veil</td></tr>' +
      '<tr><td>Class A</td><td>IFR only, from 18,000 MSL</td><td></td></tr></table></div>' +
      '<h3>Basic VFR weather minimums (91.155)</h3><div class="scroll"><table class="rules"><tr><th>Where</th><th>Visibility</th><th>Cloud clearance</th></tr>' +
      '<tr><td>Class B</td><td>3 SM</td><td>Clear of clouds</td></tr>' +
      '<tr><td>Class C, D, and E below 10,000 MSL</td><td>3 SM</td><td>500 below, 1,000 above, 2,000 horizontal</td></tr>' +
      '<tr><td>Class E at or above 10,000 MSL</td><td>5 SM</td><td>1,000 below, 1,000 above, 1 SM horizontal</td></tr>' +
      '<tr><td>Class G, 1,200 AGL or less</td><td>Day 1 SM, night 3 SM</td><td>Day clear of clouds; night 500 / 1,000 / 2,000</td></tr>' +
      '<tr><td>Class G above 1,200 AGL, below 10,000 MSL</td><td>Day 1 SM, night 3 SM</td><td>500 below, 1,000 above, 2,000 horizontal</td></tr></table></div>' +
      '<h3>Speed, altitude, oxygen</h3>' +
      '<p><b>Speed (91.117).</b> 250 KIAS below 10,000 MSL. 200 KIAS at or below 2,500 AGL within 4 NM of a Class C or D primary airport, and 200 KIAS in the airspace beneath a Class B shelf.</p>' +
      '<p><b>Cruising altitude (91.159).</b> Above 3,000 AGL in level cruise: magnetic course 000 to 179, odd thousands plus 500; 180 to 359, even thousands plus 500. The profile strip marks the right altitudes in light blue.</p>' +
      '<p><b>Minimum safe altitude (91.119).</b> Over congested areas, 1,000 ft above the highest obstacle within 2,000 ft. Elsewhere 500 ft above the surface.</p>' +
      '<p><b>Oxygen (91.211).</b> Pilot: after 30 minutes above 12,500 MSL, and at all times above 14,000. Every occupant must be provided oxygen above 15,000.</p>' +
      SIM.here.rules +
      '<p class="note">Summaries for study. The regulations and current charts govern.</p>';
  }
  function guideControls(p) {
    p.innerHTML = '<h3>Getting around fast</h3>' +
      '<p><b>Travel</b> (<kbd>J</kbd>). Places, airspace, tours and airports. Tap the map or a card and the camera glides there, so you keep your bearings. <b>Step through</b> lights up one airspace at a time: use the arrows beside the title, <kbd>\u2190</kbd> <kbd>\u2192</kbd>, or Play. <b>Fly here</b> puts you three miles outside it, headed in.</p>' +
      '<p><b>New start</b> (at the top of Travel) brings back the start screen: any runway or landmark, and the arrow at its top leads to the other state. A link can go straight to one: add <kbd>#karb-24</kbd>, <kbd>#kphx-25l-final</kbd> or <kbd>#mackinac-bridge</kbd> to the address.</p>' +
      '<p><b>1\u00d7 \u25b8\u25b8</b> (<kbd>T</kbd>) sets how fast time runs. Each press goes to 2\u00d7, 4\u00d7, 8\u00d7, then <b>Skip</b>: the airplane runs ahead on its present heading and altitude to half a mile before the next airspace change, and time is back at 1\u00d7. <kbd>F</kbd> skips at once. Close to the ground it drops back to 1\u00d7 by itself.</p>' +
      '<p><b>Express</b> (Travel, Airports). Flies the whole leg in 7 to 24 seconds at the VFR cruising altitude for your direction, slows at each boundary, and sums up what you crossed and what it takes.</p>' +
      '<h3>Flying</h3>' +
      '<p><b>Stick.</b> Left and right bank the airplane. Pull down to climb, push up to descend. Let go and it rolls level and holds the altitude you reached. Keys: <kbd>\u2190</kbd> <kbd>\u2192</kbd> <kbd>\u2193</kbd> <kbd>\u2191</kbd> or <kbd>A</kbd> <kbd>D</kbd> <kbd>S</kbd> <kbd>W</kbd>. Pedals: <kbd>Z</kbd> <kbd>X</kbd>.</p>' +
      '<p><b>Yoke</b> (<kbd>Y</kbd>). <b>Easy</b> is the stick described above: it asks for a climb and a bank, and will not stall. <b>Real</b> moves the elevator and ailerons themselves. The airplane then seeks the speed it is trimmed for, needs a push or pull after every change of power or flaps, and stalls if you hold it off too long. Hold the stick where you want it and press <b>Trim</b> (<kbd>N</kbd>, or <kbd>I</kbd> <kbd>K</kbd> a little at a time) to take the pressure off.</p>' +
      '<p><b>Power.</b> Drag the PWR slider, or <kbd>+</kbd> and <kbd>\u2212</kbd>. The SR20 loses power as the air thins and runs out of climb near 17,500 ft; the turbocharged SR22T keeps going.</p>' +
      '<p><b>Flaps</b> (<kbd>E</kbd> down, <kbd>Q</kbd> up). 50% for takeoff and approach, 100% to land. They go down only below the speed they are built for.</p>' +
      '<p><b>Brakes.</b> On the ground the Trim button becomes Brakes: hold it, or <kbd>B</kbd>. In Easy they come on gently by themselves after landing.</p>' +
      '<p><b>Hold a heading or altitude.</b> The arrows beside the heading turn 10\u00b0 and hold. The arrows beside the altitude climb or descend 500 ft and level off. Keys: <kbd>[</kbd> <kbd>]</kbd> and <kbd>PgUp</kbd> <kbd>PgDn</kbd>. Moving the stick cancels the hold.</p>' +
      '<p><b>Speeds to fly</b> (' + Object.entries(SIM.pilot.T).map(([n, t]) => n + ': lift off ' + t.vr + ', best climb ' + t.vy + ', approach ' + t.app[2] + ' with full flaps, never above ' + t.vne).join('; ') + ' knots).</p>' +
      '<h3>On the ground</h3>' +
      '<p>After you land, a card offers to taxi to the FBO, the business at an airport that parks and fuels small airplanes. The airplane steers itself there; touch the stick or the power to take over. Shut down, then <b>Get out</b>: push the stick to walk, drag to look, and go around the airplane part by part as a pilot does before a flight. Walk into the FBO to fill the tanks. To leave, get in, start the engine and let it taxi to the runway.</p>' +
      '<p><b>At the FBO</b> on the start screen begins there, parked with the engine off, at ' + SIM.ramps.sites.length + ' airports in ' + SIM.here.name + '.</p>' +
      '<h3>Find your house</h3>' +
      '<p>Type a street address and city on the start screen, or in <b>Travel</b>, Places. The airplane circles it at 1,000 feet and the house turns gold. <b>Look closer</b> brings the camera down to the roofs: drag to go round it, pinch or scroll to zoom. The search can land a few doors off; <b>Not this house</b> lets you tap the right one, and it is remembered in this browser. A link that ends in <kbd>#my-house</kbd> opens there.</p>' +
      '<h3>Looking</h3>' +
      '<p><b>View</b> cycles chase, cockpit and overview (<kbd>V</kbd>). In chase and cockpit, drag the scene to look around. In overview the flight pauses and the airspace card reads the stack above the crosshair: drag to orbit, pinch or scroll to zoom, two fingers or shift-drag to pan, and stretch the heights to read the shelves.</p>' +
      '<p><b>Height</b> stretches the vertical scale \u00d72 or \u00d73. At true scale the Class B is ' + SIM.here.cake + ', a pancake; stretched, the shelves stand up. Altitudes, speeds and distances stay real.</p>' +
      '<p><b>Sky</b> starts as it is outside: the time and date in the state, and the latest report from the nearest airport, winds aloft included. Pick another hour, another month, or a still, clear day. The arrow beside the heading shows where the wind is blowing you.</p>' +
      '<p><b>Satellite / Chart</b> (<kbd>O</kbd>) swaps the ground between imagery and sectional tints with contours. Tap the scene in flight to hide the panels, and again to bring them back.</p>' +
      '<p><b>Chart</b> (<kbd>M</kbd>) opens the full map. Tap any point for the stack of airspace above it, then fly from there.</p>' +
      '<h3>Other keys</h3><p><kbd>C</kbd> hide panels \u00b7 <kbd>G</kbd> guide \u00b7 <kbd>H</kbd> height \u00b7 <kbd>L</kbd> labels \u00b7 <kbd>P</kbd> pause \u00b7 <kbd>1</kbd> SR22T \u00b7 <kbd>2</kbd> SR20 \u00b7 <kbd>R</kbd> restart from the last place</p>' +
      '<h3>Radio calls</h3><p>There is no ATC here. When the airspace card offers \u201cRequest Class B clearance\u201d or \u201cCall tower\u201d, tapping it stands in for the call so the warning clears. It expires two minutes after you leave.</p>';
  }
  function guideAbout(p) {
    const W = SIM.data.world, T = SIM.here.about;
    p.innerHTML = '<p><b>Not for navigation.</b> This is a study aid. Airspace changes with each 56-day chart cycle, part-time airspace keeps hours, and special use airspace is activated by NOTAM. Fly with current charts and a briefing.</p>' +
      '<h3>What is modelled</h3><p>' + W.airspace.length + ' airspace volumes, ' + W.airports.length + ' airports, ' + W.navaids.length + ' navaids and ' + fmtInt(Object.values(W.obst).reduce((n, l) => n + l.length / 3, 0)) + ' charted structures, ' + fmtInt(W.obst.W.length / 3) + ' of them wind turbines. ' + T.cycle(esc(W.meta.cycle)) + ' ' + T.height + ' Horizontal positions use a Lambert conformal conic projection, the same family the sectional uses, so distances and bearings hold to about 0.1 percent.</p>' +
      '<h3>How the airplanes fly</h3><p>' + (SIM.flight.real() ? 'By JSBSim, an open-source flight dynamics engine, at 120 steps a second: lift, drag and moments from every surface, a turning propeller and engine, wheels, wind and turbulence. The SR22T and SR20 were built for this page from the published handbook figures and checked against them; most speeds, climb rates and runway distances come out within a few percent.' : 'The full flight engine could not start in this browser, so a simpler one is in use: it holds the published speeds and climb rates, but not wind, stalls or trim.') + '</p>' +
      '<h3>The weather</h3><p>Surface reports come from the National Weather Service (weather.gov), upper winds, cloud tops and snow depth from Open-Meteo.com (CC BY 4.0). They are asked for by your browser, for the place you are flying over, and nothing else is sent. Between stations it is a good guess, not a briefing.</p>' +
      '<h3>FBOs</h3><p>Names come from two public directories as they stood in December 2026; businesses change hands, so call ahead. Each stands at a real ramp of its airport, placed from OpenStreetMap (\u00a9 OpenStreetMap contributors, ODbL), though at a field with several ramps it may be the wrong one. The buildings, trucks and parked airplanes are stock.</p>' +
      '<h3>Houses, streets and photographs</h3><p>Below about 5,000 feet your browser asks public map services for what is really there. <b>Buildings</b>: the USA Structures outlines of the Federal Emergency Management Agency (FEMA) and Oak Ridge National Laboratory, CC BY 4.0; in Canada, or when those do not answer, the ones the street map has. <b>Streets, names and ramps</b>: © OpenStreetMap contributors (ODbL), by way of © OpenMapTiles and OpenFreeMap. <b>Photographs</b>: the U.S. Geological Survey, and close to the ground the U.S. Department of Agriculture’s NAIP, by way of Microsoft’s Planetary Computer.</p>' +
      '<p>Where a building stands, its outline and its kind come from those data, and roof colors from the photograph. Walls, windows and the shape of the roof are guesses, and so is the height where none is on file: ' + (SIM.here.key === 'mi' ? 'most of Michigan' : 'about one in ten here') + '. Anything built or torn down lately can be wrong. Trees stand where the photograph shows them.</p>' +
      '<p>An address you look up goes only to OpenStreetMap’s search, or to the U.S. Census Bureau’s when that one does not know the house, and stays in this browser. The map services can tell which area you fly over, as with any map on the web. <b>Real neighborhoods</b> in Layers turns all of it off.</p>' +
      '<h3>Sources</h3><ul style="padding-left:18px;line-height:1.45">' + W.meta.sources.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ul>' +
      '<h3>What is real and what is filled in</h3><p>' + T.real + '</p>' +
      '<h3>Limits to know about</h3><p>' + T.limits + '</p>' +
      '<h3>Rights</h3><p>\u00a9 2026 Abe Hoffman. All rights reserved. The data, fonts and code credited above keep their own licenses. Cirrus, SR20 and SR22 are trademarks of Cirrus Design Corporation, which has no part in this page.</p>' +
      '<p class="note">Data built ' + esc(W.meta.built) + '.</p>';
  }

  /* ---------------- full chart ---------------- */
  const CV = { cx: 0, cy: 0, s: 0.004, open: false, pick: null };
  U.openChart = () => {
    const ac = SIM.sim.ac; CV.open = true; CV.cx = ac.x; CV.cy = ac.y; CV.pick = null; $('cmInfo').hidden = true;
    $('chart').hidden = false; U.fit(); CV.s = Math.min($('cm')._w, $('cm')._h) / (140 * NM); U.drawChart();
  };
  U.closeChart = () => { CV.open = false; $('chart').hidden = true; };
  U.drawChart = () => {
    if (!CV.open) return;
    const [x, w, h] = ctx2('cm'), r = SIM.hud.mapRect, hold = (c, a, b, half) => (b - a <= 2 * half ? (a + b) / 2 : clamp(c, a + half, b - half));   // keep the paper filled: stop at the edge of the map
    if (r) { CV.cx = hold(CV.cx, r[0], r[2], w / 2 / CV.s); CV.cy = hold(CV.cy, r[1], r[3], h / 2 / CV.s); }
    SIM.hud.drawMap(x, w, h, CV, SIM.sim.ac, { labels: true, scale: true, acSize: 1.2 });
    if (CV.pick) { const px = w / 2 + (CV.pick.x - CV.cx) * CV.s, py = h / 2 - (CV.pick.y - CV.cy) * CV.s; x.strokeStyle = '#14213a'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 9, 0, 7); x.moveTo(px - 15, py); x.lineTo(px + 15, py); x.moveTo(px, py - 15); x.lineTo(px, py + 15); x.stroke(); }
  };
  function bindChart() {
    const wrap = $('cmWrap'), pts = new Map();
    let moved = 0, pinch = 0;
    wrap.addEventListener('pointerdown', (e) => { if (e.target.closest('#cmInfo')) return; capture(wrap, e); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch = 0; });
    wrap.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 1) { CV.cx -= dx / CV.s; CV.cy += dy / CV.s; }
      else if (pts.size === 2) { const a = [...pts.values()], d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); if (pinch) CV.s = clamp(CV.s * d / pinch, 0.0006, 0.06); pinch = d; }
      U.drawChart();
    });
    const up = (e) => {
      const p = pts.get(e.pointerId); if (!p) return; pts.delete(e.pointerId); pinch = 0;
      if (moved < 7 && pts.size === 0) { const r = $('cm').getBoundingClientRect(); pickAt(CV.cx + (e.clientX - r.left - r.width / 2) / CV.s, CV.cy - (e.clientY - r.top - r.height / 2) / CV.s); }
    };
    wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', (e) => pts.delete(e.pointerId));
    wrap.addEventListener('wheel', (e) => { CV.s = clamp(CV.s * Math.exp(-e.deltaY * 0.0015), 0.0006, 0.06); U.drawChart(); e.preventDefault(); }, { passive: false });
  }
  /* A sensible altitude to start flying from a picked point: 2,000 ft or more above the ground, and above any Grand Canyon
     minimum that applies there. */
  U.startAlt = (x, y) => {
    const g = SIM.data.ground(x, y) / FT; let alt = Math.ceil((g + 2000) / 500) * 500;
    for (const s of SIM.airspace.stackAt(x, y, g)) if (s.f.c === 'FFZ' || s.f.c === 'SFRA') alt = Math.max(alt, Math.ceil((s.f.hi[0] + 500) / 500) * 500);
    return alt;
  };
  function pickAt(x, y) {
    const D = SIM.data, info = $('cmInfo');
    if (!D.inBounds(x, y)) return;
    const g = D.ground(x, y) / FT, st = SIM.airspace.stackAt(x, y, g).sort((a, b) => b.f.st.pr - a.f.st.pr), ll = SIM.proj.inv(x, y);
    CV.pick = { x, y };
    let h = '<b>' + fmtLat(ll[1]) + ' ' + fmtLon(ll[0]) + '</b> \u00b7 ground ' + fmtInt(g) + ' ft';
    if (!st.length) h += '<p class="note">' + (SIM.airspace.inCanada(x, y) ? 'Canadian airspace; not modelled here.' : 'No charted airspace volumes here: Class G to ' + fmtInt(SIM.airspace.eFloor(x, y)) + ' ft AGL, then Class E to 17,999.') + '</p>';
    for (const s of st) { const f = s.f; h += '<div class="st"><i style="color:' + SIM.hud.CLS_COL[f.c] + '">' + (f.c === 'MODEC' ? 'Veil' : f.c) + '</i><span>' + esc(title(f.n)) + (f.ca && !/Canad/.test(f.s) ? ' (Canada)' : '') + (f.s ? ' \u00b7 ' + esc(f.s) : '') + (f.t && f.c !== 'B' && f.c !== 'C' ? '<br><span class="note">' + esc(f.t) + '</span>' : '') + '</span><em>' + limitText(f.lo) + ' \u2013 ' + (f.tni ? '<' : '') + limitText(f.hi) + '</em></div>'; }
    h += '<button id="cmFly">Fly from here</button>';
    info.innerHTML = h; info.hidden = false;
    $('cmFly').addEventListener('click', () => { const ac = SIM.sim.ac; SIM.travel.go({ x, y, altFt: U.startAlt(x, y), psi: ac.psi, tip: 'Level at ' + fmtInt(U.startAlt(x, y)) + ' ft. ' + SIM.travel.near(x, y) }); });
    U.drawChart();
  }

  U.init = () => {
    bindStick(); bindThrottle(); bindKeys(); bindView(); bindChart();
    hold($('hdgL'), () => U.selHdg(-10)); hold($('hdgR'), () => U.selHdg(10)); hold($('altU'), () => U.selAlt(500)); hold($('altD'), () => U.selAlt(-500));
    $('bJump').addEventListener('click', () => U.openSheet('travel')); $('bLayers').addEventListener('click', () => U.openSheet('layers')); $('bGuide').addEventListener('click', () => U.openSheet('guide'));
    $('bView').addEventListener('click', U.cycleView); $('bRate').addEventListener('click', U.nextRate); U.syncRate(); $('bPause').addEventListener('click', U.togglePause);
    $('sheetX').addEventListener('click', U.closeSheet); $('chartX').addEventListener('click', U.closeChart);
    $('bZs').addEventListener('click', U.cycleZs); U.syncZs();
    $('mmOpen').addEventListener('click', U.openChart); $('mm').addEventListener('click', U.openChart);
    $('asp').addEventListener('click', (e) => { if (e.target.id !== 'clsAct') { U._guideTab = 'VFR rules'; U.sheet = null; U.openSheet('guide'); } });
    $('clsAct').addEventListener('click', (e) => {
      e.stopPropagation(); if (!actFeat) return;
      const f = actFeat, fc = SIM.aware.facility(f); SIM.aware.clear(f);
      U.tip(f.c === 'B' ? fc.who + ': \u201ccleared into the ' + fc.who.replace(' Approach', '') + ' Class Bravo.\u201d' : f.ca && f.c === 'C' ? fc.who + ' cleared you into the Class C airspace on the Canadian side.' : fc.who + ' answered with your callsign. Two-way contact established.');
    });
    bindControls();
    $('ovFly').addEventListener('click', () => { const s = SIM.sim, o = s.orbit; SIM.travel.go({ x: o.tx, y: o.ty, altFt: U.startAlt(o.tx, o.ty), psi: (o.az + 180) * D2R, tip: 'Level at ' + fmtInt(U.startAlt(o.tx, o.ty)) + ' ft. ' + SIM.travel.near(o.tx, o.ty) }); });
    $('ovBack').addEventListener('click', () => SIM.sim.setView('chase'));
    $('stPrev').addEventListener('click', () => { SIM.travel.play = false; SIM.travel.next(-1); }); $('stNext').addEventListener('click', () => { SIM.travel.play = false; SIM.travel.next(1); });
    $('stPlay').addEventListener('click', () => { const T = SIM.travel; T.play = !T.play; T.dwell = T.play ? 99 : 0; $('stPlay').textContent = T.play ? 'Pause' : 'Play'; });
    $('stFly').addEventListener('click', () => SIM.travel.flyStop()); $('stList').addEventListener('click', () => U.openSheet('travel')); $('stClose').addEventListener('click', () => SIM.travel.stop()); $('rtStop').addEventListener('click', () => SIM.travel.skip());
    $('bSun').addEventListener('click', () => { const p = $('sunPop'); p.hidden = !p.hidden; if (!p.hidden) sunPanel(); }); $('bLook').addEventListener('click', U.toggleLook); $('cred').addEventListener('click', () => { U._guideTab = 'About the data'; U.sheet = null; U.openSheet('guide'); }); U.setHour(SIM.scene.S.hour, SIM.sim.live); U.syncLook();
    $('sunS').addEventListener('input', (e) => U.setHour(+e.target.value));
    $('zs').addEventListener('input', (e) => { SIM.sim.zsOverview = +e.target.value; $('zsTxt').textContent = e.target.value; });
    window.addEventListener('resize', () => { U.fit(); U.drawThrottle(); U.drawChart(); });
    setTimeout(hideTip, 9000);
  };
  return U;
})();
