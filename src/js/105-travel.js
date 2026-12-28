'use strict';
/* Getting around fast. Four ways, one idea: never lose the thread of where you are.
   glide    the camera pulls back until both ends of the trip are in view, then settles in (van Wijk & Nuij, 2003)
   browse   step through airspaces or tours; each stop is spotlit and explained
   skip     run ahead along the present track to just before the next airspace boundary
   express  fly a whole leg in seconds, calling out every airspace crossed */
SIM.travel = (() => {
  const Tv = { g: null, dash: null, exp: null, stops: null, i: 0, play: false, dwell: 0, spin: 0, places: [] };
  const deg = (r) => r * R2D, sim = () => SIM.sim, ang = (a, b, t) => a + wrap180(b - a) * t;
  Tv.busy = () => !!(Tv.g || Tv.dash || Tv.exp);

  /* ---------------- places ---------------- */
  /* A start seven miles before the mouth of a Grand Canyon corridor, lined up with it. */
  Tv.corridorStart = (name, dir, nm) => {
    const c = SIM.airspace.corridors.find((k) => k.n === name).p, L = Math.hypot(c[2] - c[0], c[3] - c[1]), ux = (c[2] - c[0]) / L, uy = (c[3] - c[1]) / L;
    return dir === 'S' ? { x: c[2] + ux * nm * NM, y: c[3] + uy * nm * NM, psi: Math.atan2(-ux, -uy) } : { x: c[0] - ux * nm * NM, y: c[1] - uy * nm * NM, psi: Math.atan2(ux, uy) };
  };
  Tv.init = () => {
    Tv.places = SIM.here.places.map((p) => {
      const s = SIM.proj.fwd(p[8], p[7]), o = { n: p[0], region: p[1], d: p[2], sx: s[0], sy: s[1], altFt: p[5], place: true };
      if (p[9]) Object.assign(o, Tv.corridorStart(p[9].corridor, p[9].dir, 7)); else { const q = SIM.proj.fwd(p[4], p[3]); o.x = q[0]; o.y = q[1]; o.psi = (p[6] - SIM.proj.conv(q[0], q[1])) * D2R; }
      const c = document.createElement('canvas'); c.width = 320; c.height = 182; o.pic = c; return o;
    });
  };
  /* Pictures for the cards: small views from the starting points, taken with this simulator. */
  Tv.cards = (bm) => { const n = 5, w = bm.width / n, h = w * 182 / 320; Tv.places.forEach((p, i) => { const x = p.pic.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bm, (i % n) * w, Math.floor(i / n) * h, w, h, 0, 0, 320, 182); }); Tv.carded = true; };
  /* A reduced copy of each layer backs the maps in the Travel panel; the state-wide one also tells how bright the ground is. */
  Tv.snap = (name, bm) => {
    if (name === SIM.here.aerial) return;
    const m = SIM.data.world.terrain.col[name], q = bm.width / m.w;
    if (!Tv.carded) for (const p of Tv.places) {
      const w = (name === 'st' ? 30000 : 15000) / m.cell, h = w * 182 / 320, u = (p.sx - m.x0) / m.cell - w / 2, v = (p.sy - m.y0) / m.cell - h / 2; if (u < 0 || v < 0 || u + w > m.w || v + h > m.h) continue;
      const x = p.pic.getContext('2d'); x.imageSmoothingQuality = 'high'; x.save(); x.translate(0, 182); x.scale(1, -1); x.drawImage(bm, u * q, v * q, w * q, h * q, 0, 0, 320, 182); x.restore();
    }
    if (SIM.data.photos && SIM.data.photos[name]) return;
    const st = name === 'st', k = Math.min(1, (st ? (SIM.gl.caps.small ? 1200 : 1800) : 900) / Math.max(m.w, m.h)), W = Math.round(m.w * k), H = Math.round(m.h * k), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: false }); x.imageSmoothingQuality = 'high'; x.translate(0, H); x.scale(1, -1); x.drawImage(bm, 0, 0, W, H);
    if (st) { const lw = 512, lh = Math.round(512 * H / W), t = document.createElement('canvas'); t.width = lw; t.height = lh; const y = t.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, lw, lh); const d = y.getImageData(0, 0, lw, lh).data, l = new Uint8Array(lw * lh); for (let i = 0; i < l.length; i++) l[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; SIM.data.luma = { px: l, w: lw, h: lh, x0: m.x0, y1: m.y0 + m.h * m.cell, cell: m.w * m.cell / lw }; }
    (SIM.data.photos = SIM.data.photos || {})[name] = { c, r: [m.x0, m.y0, m.x0 + m.w * m.cell, m.y0 + m.h * m.cell] };
  };

  /* ---------------- camera poses: a target point, and the eye at a distance, azimuth and elevation from it ---------------- */
  const orbitPose = () => { const o = sim().orbit; return { x: o.tx, y: o.ty, z: SIM.data.ground(o.tx, o.ty), dist: o.dist, az: o.az, el: o.el, zs: sim().zsOverview, low: Tv.stops ? 0.13 : 0 }; };
  const fromEye = (eye, tgt, zs) => { const d = V3.sub(eye, tgt), L = Math.hypot(...d); return { x: tgt[0], y: tgt[1], z: tgt[2] / zs, dist: L, az: deg(Math.atan2(d[0], d[1])), el: deg(Math.asin(d[2] / L)), zs }; };
  const here = () => { const S = SIM.scene.S; return sim().view === 'overview' || Tv.g ? (Tv.g ? Object.assign({}, Tv.g.now) : orbitPose()) : fromEye(S.eye, V3.add(S.eye, V3.scale(S.basis.f, 43)), S.zs); };
  const chasePose = (x, y, z, psi) => { const s = sim(), c = s.chaseRig(x, y, z, psi); return fromEye(c.eye, c.tgt, s.zsFlight); };

  /* Smooth zoom and pan between two poses. mid() runs once when the view is widest. */
  Tv.glide = (b, opt) => {
    const a = here(), D = Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1), k = 1.42, w0 = a.dist, w1 = b.dist, g = { a, b, D, k, w0, w1, t: 0, now: a, mid: opt && opt.mid, then: opt && opt.then };
    if (D < Math.max(w0, w1) * 0.02) { g.zoom = true; g.S = Math.abs(Math.log(w1 / w0)) / k; } else {
      const q = (w, s) => (w1 * w1 - w0 * w0 + s * k * k * k * k * D * D) / (2 * w * k * k * D), r = (v) => Math.log(-v + Math.sqrt(v * v + 1)); g.r0 = r(q(w0, 1)); g.r1 = r(q(w1, -1)); g.S = (g.r1 - g.r0) / k;
    }
    g.T = opt && opt.T || clamp(0.9 + Math.abs(g.S) * 0.25, 1.1, 4.8); if (matchMedia('(prefers-reduced-motion:reduce)').matches) g.T = 0.05;
    if (SIM.load && !SIM.load.near(b.x, b.y)) g.T = Math.max(g.T, 2.6);   // give a region that has to be unpacked a moment
    Tv.g = g; document.body.classList.add('gliding'); SIM.ui.hideTip();
  };
  function stepGlide(dt) {
    const g = Tv.g, { a, b, k } = g; g.t = Math.min(1, g.t + dt / g.T); const t = g.t, e = t * t * t * (t * (t * 6 - 15) + 10), e2 = lerp(e, t, 0.25), s = g.S * e2; let f, w;
    if (g.zoom) { f = e; w = g.w0 * Math.pow(g.w1 / g.w0, e); } else { const c0 = Math.cosh(g.r0); w = g.w0 * c0 / Math.cosh(k * s + g.r0); f = clamp((g.w0 / (k * k) * c0 * Math.tanh(k * s + g.r0) - g.w0 / (k * k) * Math.sinh(g.r0)) / g.D, 0, 1); }
    const top = clamp(Math.log(w / 1500) / Math.log(60), 0, 1), base = lerp(a.el, b.el, e), p = { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), z: lerp(a.z, b.z, f), dist: w, az: ang(a.az, b.az, e), el: lerp(base, Math.max(base, 52), top * Math.sin(Math.PI * clamp(t, 0, 1))), zs: lerp(a.zs, b.zs, e), low: lerp(a.low || 0, b.low || 0, e) };
    g.now = p; if (g.mid && t > 0.5) { const m = g.mid; g.mid = null; m(); }
    return p;
  }
  /* Called by the main loop. Sets the camera while something here is steering it; returns the label range factor or null. */
  Tv.camera = (dt) => {
    const s = sim(), Sc = SIM.scene, S = Sc.S; let p = null, done = false;
    if (Tv.g) { p = stepGlide(dt); done = Tv.g.t >= 1; }
    else if (Tv.stops) { const o = s.orbit; if (!s.touching) o.az += dt * 2.0 * Math.min(1, (Tv.spin += dt * 0.5)); else Tv.spin = 0; return null; }
    if (!p) return null;
    look(p); if (done) { const g = Tv.g; Tv.g = null; document.body.classList.remove('gliding'); if (g.then) g.then(); }
    return Math.max(1, p.dist / 55e3);
  };
  const look = Tv.look = (p) => {
    const Sc = SIM.scene, S = Sc.S, ac = sim().ac, a = p.az * D2R, e = p.el * D2R, tz = p.z * p.zs, eye = [p.x + Math.sin(a) * Math.cos(e) * p.dist, p.y + Math.cos(a) * Math.cos(e) * p.dist, tz + Math.sin(e) * p.dist], B = S.bounds;
    S.zs = p.zs; S.far = p.dist > 6500; S.target = [p.x, p.y]; S.clear = lerp(0.66, 0.07, sstep(2e3, 70e3, p.dist)); S.vis = lerp(175e3, Math.max(260e3, p.dist * 4), clamp(p.dist / 20e3, 0, 1)); S.det = Math.max(16e3, p.dist * 1.6);
    eye[2] = Math.max(eye[2], SIM.data.ground(clamp(eye[0], B[0], B[2]), clamp(eye[1], B[1], B[3])) * p.zs + 2.5 + p.dist * 0.012);
    ac.drawScale = Math.max(1, p.dist / 620); Sc.setCamera(eye, [p.x - eye[0], p.y - eye[1], tz - eye[2] - (p.low || 0) * p.dist], [0, 0, 1], S.viewport[0] / S.viewport[1], lerp(64, 50, clamp(p.dist / 9000, 0, 1)));
  };

  /* ---------------- go: glide to a flying start somewhere else ---------------- */
  // Being set down inside controlled airspace counts as having made the call.
  const settle = () => { const ac = sim().ac, st = SIM.airspace.stackAt(ac.x, ac.y, SIM.data.ground(ac.x, ac.y) / FT), alt = ac.z / FT; for (const q of st) if (/^[BCD]$/.test(q.f.c) && alt >= q.lo && alt <= q.hi) SIM.aware.clear(q.f); };
  Tv.go = (o) => {
    const s = sim(), ac = s.ac; Tv.stop(true); SIM.ui.closeSheet(); SIM.ui.closeChart(); if (!SIM.data.inBounds(o.x, o.y)) return;
    const psi = o.psi !== undefined ? o.psi : (o.hdgTrue - SIM.proj.conv(o.x, o.y)) * D2R, g = SIM.data.ground(o.x, o.y), z = o.ground ? g + 1.2 : Math.max(o.altFt * FT, g + 150); let set = false;
    const place = () => { if (set) return; set = true; s.put(Object.assign({}, o, { psi })); if (!o.ground) settle(); };
    Tv.glide(chasePose(o.x, o.y, z, psi), { mid: place, then: () => { place(); s.setView(o.view || 'chase', true); if (o.stopped) SIM.ui.hideTip(); else if (o.tip || o.d) SIM.ui.tip(o.tip || o.n + '. ' + o.d + '.'); } });
  };

  /* ---------------- browse: spotlight one stop after another ---------------- */
  const T = () => SIM.ui.title, nameD = (f) => T()(f.n.replace(/,? ONT/, '').replace(/ CLASS D/, '')), short = (f) => (f.c === 'B' ? (f.g === SIM.here.homeB ? '' : T()(f.n.replace(' CLASS B', '')) + ' ') + 'Class B, ' + f.s : f.c === 'C' ? (f.ca ? 'Canadian Class C, ' + f.s.replace('Canada, ', '') : f.g === 'TUSC' ? 'Class C, ' + f.s.replace(' Intl', '').replace(' AFB', '').replace('Outer', 'outer') : T()(f.n.replace(' CLASS C', '')) + ' Class C, ' + f.s.toLowerCase()) : f.c === 'D' ? nameD(f) + ' Class D' + (f.lo[1] === 'AGL' ? (f.id === 'CYQG' ? ', riverside part' : ', raised part') : f.ca && f.id === 'CYAM' ? ', Canadian side' : '') : f.c === 'MODEC' ? T()(f.n.replace(' MODE C VEIL', '')) + ' Mode C veil' : f.c === 'SFRA' || f.c === 'FFZ' ? f.s : f.c === 'SATR' ? 'Luke special rule, ' + f.s : /^[RPA]$/.test(f.c) ? f.n : T()(f.n));
  Tv.short = short;
  function words(f) {
    const I = SIM.aware.info(f);
    if (I && f.c !== 'E') { const fc = /[BCD]/.test(f.c) ? SIM.aware.facility(f, f.lab[0], f.lab[1]) : null; return I.entry + '.' + (fc ? ' ' + fc.who + (fc.freq ? ' ' + fc.freq : '') + '.' : '') + (I.wx ? ' Weather: ' + I.wx + '.' : '') + (/^Part-time/.test(f.note) ? ' ' + f.note + '.' : ''); }
    return { R: 'Entry needs permission while active. Published times: ' + (f.t || 'by NOTAM') + '.', P: 'Closed to all flight' + (f.s ? ': ' + f.s : '') + ' (14 CFR 91.133).', MOA: 'VFR is allowed; expect military training. Active: ' + (f.t || 'by NOTAM') + '.' + (f.note ? ' ' + f.note + '.' : ''), A: f.note || 'High volume of pilot training. ' + (f.t || ''), SFRA: 'General aviation flies at or above ' + fmtInt(f.hi[0]) + ' MSL here (14 CFR 93.307).', FFZ: 'No flight below ' + fmtInt(f.hi[0]) + ' MSL. Cross in a corridor (14 CFR 93.305).', SATR: 'While active, talk to Luke RAPCON before entering and stay in contact (14 CFR 93.177).', MODEC: 'Transponder with altitude reporting and ADS-B Out from the surface to 10,000 MSL.', E: 'No entry requirement in VFR weather. Controlled airspace down to the ground.' }[f.c] || '';
  }
  const framing = (fs) => {
    const b = [1e9, 1e9, -1e9, -1e9]; let lo = 1e9, hi = 0; for (const f of fs) { b[0] = Math.min(b[0], f.bb[0]); b[1] = Math.min(b[1], f.bb[1]); b[2] = Math.max(b[2], f.bb[2]); b[3] = Math.max(b[3], f.bb[3]); lo = Math.min(lo, f.lo[1] === 'MSL' ? f.lo[0] : 0); hi = Math.max(hi, Math.min(f.hi[1] === 'UNL' ? 18000 : f.hi[0], 18000)); }
    const w = Math.max(b[2] - b[0], b[3] - b[1]), one = fs.length === 1, x = one && w < 90e3 ? fs[0].lab[0] : (b[0] + b[2]) / 2, y = one && w < 90e3 ? fs[0].lab[1] : (b[1] + b[3]) / 2, tall = SIM.ui.h > SIM.ui.w;
    return { x, y, z: SIM.data.ground(clamp(x, SIM.scene.S.bounds[0], SIM.scene.S.bounds[2]), clamp(y, SIM.scene.S.bounds[1], SIM.scene.S.bounds[3])) + (hi - 2000) * FT * 0.35, dist: clamp(tall ? w * 1.34 + 11e3 : w * 0.98 + 9e3, 17e3, 420e3), el: 27, zs: clamp(w * 0.16 / Math.max((hi - lo) * FT, 600), 1.5, 4) };
  };
  const stopOf = (f) => ({ t: short(f), s: limitText(f.lo) + ' to ' + (f.tni ? 'below ' : '') + limitText(f.hi) + (/^\d/.test(limitText(f.hi)) ? ' MSL' : ''), d: words(f), fs: [f], pose: framing([f]) });
  Tv.stopFor = (fs) => Object.assign(stopOf(fs[0]), { fs, pose: framing(fs) });
  const by = (c) => SIM.airspace.feats.filter((f) => c.includes(f.c));
  /* The lists and tours are written in the state's profile. This is the kit they are built with. */
  const kit = () => {
    const B = by(['B']).filter((f) => f.g === SIM.here.homeB), at = (f) => SIM.data.world.airports.find((a) => a.id === f.id);
    return {
      by, stopOf, B, limitText, inState: (f) => { const a = at(f); return !!a && a.s === SIM.here.code; }, fl: (...v) => B.filter((f) => v.includes(f.lo[1] === 'SFC' ? 0 : f.lo[0])), st: (t, s, d, fs) => ({ t, s, d, fs, pose: framing(fs) }), sum: (fs) => stopOf(fs[0]).d,
      pl: (n, w, el) => { const p = Tv.places.find((k) => k.n === n); return { t: p.n, s: SIM.here.where(p), d: p.d + '.', fs: null, place: p, pose: { x: p.sx, y: p.sy, z: SIM.data.ground(p.sx, p.sy), dist: w || 24e3, el: el || 20, zs: 1.6, az: deg(p.psi) + 180 } }; },
    };
  };
  Tv.groups = () => SIM.here.groups(kit()).map(([n, d, f]) => { const l = f(); return { n, d: d || l.length + ' areas', list: l }; });
  Tv.tours = () => SIM.here.tours(kit());
  const layerOn = (f) => { SIM.airspace.show[f.st.layer] = true; };

  Tv.browse = (stops, i, o) => {
    SIM.ui.closeSheet(); SIM.ui.closeChart(); Tv.dash = null; Tv.exp = null; $('route').hidden = true; Tv.stops = stops; Tv.play = !!(o && o.play); Tv.label = o && o.label || ''; document.body.classList.add('browse'); $('stop').hidden = false; show(i || 0);
  };
  function show(i) {
    const L = Tv.stops, n = L.length; Tv.i = (i + n) % n; const p = L[Tv.i], s = sim(), o = s.orbit, az = p.pose.az !== undefined ? p.pose.az : (s.view === 'overview' ? o.az : 200) + 16, b = Object.assign({}, p.pose, { az, low: 0.13 });
    if (p.fs) p.fs.forEach(layerOn); SIM.airspace.focus = p.fs; $('stTitle').textContent = p.t; $('stSub').textContent = p.s; $('stText').textContent = p.d; $('stNum').textContent = (Tv.i + 1) + ' of ' + n; $('stBar').style.width = (100 * (Tv.i + 1) / n) + '%'; $('stPlay').textContent = Tv.play ? 'Pause' : 'Play'; $('stFly').hidden = !(p.place || (p.fs && p.fs.length));
    Tv.dwell = 0; Tv.spin = 0;
    const from = here(); Tv.glide(b, { then: () => { Object.assign(o, { tx: b.x, ty: b.y, dist: b.dist, az: b.az, el: b.el, lift: b.z }); s.zsOverview = b.zs; SIM.ui.syncZsBar(); } }); Tv.g.a = Tv.g.now = from; s.setView('overview', true);
  }
  Tv.next = (d) => { if (Tv.stops) show(Tv.i + d); };
  /* End a camera move where it stands. */
  Tv.cut = () => { Tv.g = null; document.body.classList.remove('gliding'); };
  /* Leave whatever is running and return to the airplane. keepView: the caller is about to move the camera itself. */
  Tv.stop = (keepView, view) => {
    const was = !!Tv.stops || !!view; Tv.stops = null; Tv.play = false; Tv.dash = null; Tv.exp = null; SIM.airspace.focus = null; sim().orbit.lift = null; document.body.classList.remove('browse'); $('stop').hidden = true; $('route').hidden = true; SIM.ui.syncRate();
    if (was && !keepView) { const ac = sim().ac; Tv.glide(chasePose(ac.x, ac.y, ac.z, ac.psi), { then: () => sim().setView(view || 'chase', true) }); }
  };
  /* A flying start three miles outside a volume, headed for its middle: from the side that is clear of restricted areas and
     flight-free zones, on the American side of the boundary if there is a choice, at a height inside the volume where that is legal,
     and never under a Grand Canyon sector minimum. */
  Tv.flyInto = (f) => {
    const [lx, ly] = f.lab, A = SIM.airspace, D = SIM.data, gl = D.ground(lx, ly) / FT, top = sim().ac.type.ceil - 500, lo = f.lo[1] === 'MSL' ? f.lo[0] : gl, hi = Math.max(Math.min(f.hi[1] === 'UNL' ? 14000 : f.hi[0], 14000), lo + 1000), mid = Math.round((lo + hi) / 1000) * 500, over = /^(SFRA|FFZ)$/.test(f.c); let best = null;
    for (let k = 0; k < 24; k++) {
      const b = k * Math.PI / 12, sx = Math.sin(b), sy = Math.cos(b); let r = 0; while (r < 160e3 && A.inside(f, lx + sx * r, ly + sy * r)) r += 500; r += 3.2 * NM; const x = lx + sx * r, y = ly + sy * r; if (!D.inBounds(x, y)) continue;
      const g = D.ground(x, y) / FT, gm = Math.max(g, gl), st = A.stackAt(x, y, g); let alt = clamp(mid, Math.ceil((gm + 1300) / 500) * 500, 17500);
      if (over) for (const q of st.concat(A.stackAt(lx, ly, gl))) if (q.f.c === 'SFRA') alt = Math.max(alt, q.f.hi[0] + 500);
      if (!over && f.hi[1] === 'MSL' && alt > f.hi[0] - 100 && f.hi[0] - 100 > gm + 900) alt = f.hi[0] - 100; alt = Math.min(alt, top);
      let c = r + g * 4 + (A.inCanada(x, y) && !f.ca ? 30e3 : 0); for (const q of st) if (q.f !== f && alt >= q.lo && alt <= q.hi) c += /^(R|P|FFZ|SFRA)$/.test(q.f.c) ? 400e3 : q.f.c === f.c ? 0 : /^[BCD]$/.test(q.f.c) ? 60e3 : /^(A|SATR)$/.test(q.f.c) ? 12e3 : 0;
      if (!best || c < best.c) best = { c, x, y, psi: b + Math.PI, alt };
    }
    if (!best) best = { x: lx, y: ly, psi: 0, alt: Math.max(mid, Math.ceil((gl + 1500) / 500) * 500) };
    const no = /^(R|P|FFZ)$/.test(f.c) && best.alt >= lo && best.alt <= (f.hi[1] === 'UNL' ? 99e3 : f.hi[0]);
    Tv.go({ x: best.x, y: best.y, psi: best.psi, altFt: best.alt, tip: 'Three miles outside ' + short(f) + ', ' + (f.lo[1] === 'MSL' ? limitText(f.lo) : f.lo[1] === 'AGL' ? limitText(f.lo) : 'surface') + ' to ' + limitText(f.hi) + ', level at ' + fmtInt(best.alt) + '.' + (no ? ' Turn away before the edge.' : f.c === 'SFRA' ? ' That is above the sector minimum.' : '') });
  };
  Tv.flyStop = () => { const p = Tv.stops && Tv.stops[Tv.i]; if (!p) return; if (p.place) Tv.go(p.place); else if (p.fs) Tv.flyInto(p.fs.length > 1 ? p.fs.reduce((a, b) => (b.a > a.a ? b : a)) : p.fs[0]); };

  /* Return to the airplane first, then carry on with something that needs it. */
  const back = (then) => { const s = sim(), ac = s.ac; SIM.ui.closeSheet(); Tv.stop(true); Tv.glide(chasePose(ac.x, ac.y, ac.z, ac.psi), { then: () => { s.setView('chase', true); then(); } }); };

  /* ---------------- what changes along a track ---------------- */
  const WATCH = /^(R|P|FFZ|MOA|A|SATR|SFRA)$/;
  function sense(x, y, alt) {
    const g = SIM.data.ground(x, y) / FT, c = SIM.airspace.classify(x, y, alt, g), l = []; if (c.feat) l.push(c.feat.f); for (const q of c.over) if (q.clearAbove === undefined && WATCH.test(q.f.c)) l.push(q.f);
    return { g, l, ca: c.ca, up: c.above && c.above.lo - alt < 3500 ? c.above : null, key: (c.ca ? 'ca|' : '') + l.map((f) => f.n + f.s).sort().join('|') + (c.above && c.above.lo - alt < 3500 ? '^' + c.above.lo : '') };
  }
  Tv.skip = () => {
    const s = sim(), ac = s.ac; if (Tv.dash) { Tv.dash.to = Math.min(Tv.dash.to, Tv.dash.d + 400); return; } if (Tv.exp) { Tv.stop(true); s.setView('chase'); return; }
    if (Tv.stops) { Tv.next(1); return; } if (s.view === 'overview') { back(Tv.skip); return; } if (Tv.g) return; if (ac.onGround) { SIM.ui.tip('Skip works in the air. Take off first, or open Travel.'); return; }
    const sx = Math.sin(ac.psi), sy = Math.cos(ac.psi), alt = ac.z / FT, step = 250, rate = clamp(Math.abs(ac.vs) / Math.max(ac.V, 30), 0.04, 0.12) / FT, at = (d) => (ac.selAlt === null ? alt : alt + clamp(ac.selAlt - alt, -d * rate, d * rate));   // a climb or descent to a selected altitude goes on during the skip
    let p = sense(ac.x, ac.y, alt), end = 60 * NM, msg = 'Nothing new for 60 miles on this track.'; const room = Math.min(SIM.here.ridge, (alt - p.g) * 0.6);
    for (let d = step; d < 60 * NM; d += step) {
      const x = ac.x + sx * d, y = ac.y + sy * d;
      if (!SIM.data.inBounds(x + sx * 6e3, y + sy * 6e3)) { end = d - 3 * NM; msg = 'Edge of the model ahead. Turn around, or open Travel.'; break; }
      const q = sense(x, y, at(d)); if (q.g > at(d) - room) { end = d - 2.4 * NM; msg = 'High ground ahead: ' + fmtInt(Math.ceil(q.g / 100) * 100) + ' ft. Climb or turn.'; break; }
      if (q.key !== p.key && d > 0.9 * NM) {
        const inn = q.l.filter((f) => !p.l.includes(f)), out = p.l.filter((f) => !q.l.includes(f)); end = d - 0.55 * NM;
        msg = q.ca && !p.ca ? 'Half a mile to the Canadian boundary' + (inn.length ? ' and ' + inn.map(short).join(' and ') : '') + '.' : inn.length ? 'Half a mile to ' + inn.map(short).join(' and ') + '.' : out.length ? 'Half a mile to the edge of ' + short(out[0]) + '.' : q.up ? 'Half a mile to a new shelf above: Class ' + q.up.f.c + ' floor ' + fmtInt(q.up.lo) + '.' : p.up ? 'Half a mile to the edge of the Class ' + p.up.f.c + ' shelf above.' : 'Half a mile to open airspace.'; break;
      }
      p = q;
    }
    if (end < 0.3 * NM) { SIM.ui.tip(msg); return; }
    Tv.dash = { x: ac.x, y: ac.y, z: alt, goal: ac.selAlt, rate, sx, sy, d: 0, to: end, t: 0, T: clamp(0.9 + end / NM * 0.075, 1.1, 3.6), msg }; ac.phi = 0; ac.gamma = 0; if (ac.path) { ac.path = null; s.ctl.thr = ac.thr = SIM.flight.levelThrottle(ac, ac.V); SIM.ui.drawThrottle(); }   /* off the glidepath: level flight needs its power back */
    if (s.view === 'overview') s.setView('chase'); SIM.ui.setRate(1); SIM.ui.hideTip();
  };

  /* ---------------- express: a whole leg, with every crossing called out ---------------- */
  const listOf = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0] || '');
  function recap(seen) {
    if (!seen.length) return 'Nothing on the way needed a call.';
    const of = (c) => seen.filter((f) => c.includes(f.c)), B = of(['B']), rest = seen.filter((f) => f.c !== 'B'), l = [], ask = [], cc = seen.filter((f) => f.ca && f.c === 'C'); if (B.length) l.push('Class B area' + (B.length > 1 ? 's ' : ' ') + listOf(B.map((f) => f.s.replace('Area ', '')))); for (const f of rest) l.push(short(f));
    if (B.length) ask.push('a Class B clearance'); if (cc.length) ask.push('a clearance for the Canadian Class C'); if (of(['C', 'D']).length > cc.length) ask.push('radio contact for ' + listOf(of(['C', 'D']).filter((f) => !cc.includes(f)).map(short))); if (of(['R']).length) ask.push('permission for ' + listOf(of(['R']).map((f) => f.n))); if (of(['SATR']).length) ask.push('a call to Luke RAPCON while the special rule is active');
    return 'You crossed ' + l.join('; ') + '.' + (ask.length ? ' That takes ' + listOf(ask) + '.' : ' None of it needs a call.');
  }
  Tv.express = (o) => {
    const s = sim(), ac = s.ac, D = SIM.data; if (s.view === 'overview') { back(() => Tv.express(o)); return; } Tv.stop(true); Tv.cut(); SIM.ui.closeSheet(); const dx = o.x - ac.x, dy = o.y - ac.y, L0 = Math.hypot(dx, dy), L = L0 - 6 * NM; if (L < 8 * NM) { Tv.go({ x: o.x - dx / L0 * 5 * NM, y: o.y - dy / L0 * 5 * NM, psi: Math.atan2(dx, dy), altFt: Math.ceil((o.el + 2500) / 500) * 500, tip: o.n + ' is 5 miles ahead.' }); return; }
    const ux = dx / L0, uy = dy / L0, psi = Math.atan2(dx, dy), z0 = ac.onGround ? D.ground(ac.x, ac.y) / FT + 1500 : ac.z / FT, z1 = Math.ceil((o.el + 2500) / 500) * 500, mc = wrap360(deg(psi) + SIM.proj.conv(ac.x, ac.y) - s.magVar), east = mc < 180; let top = 0, need = 0;
    for (let d = 0; d < L; d += 1000) { const x = ac.x + ux * d, y = ac.y + uy * d, g = D.ground(x, y) / FT; top = Math.max(top, g); for (const q of SIM.airspace.stackAt(x, y, g)) if (q.f.c === 'FFZ' || q.f.c === 'SFRA') need = Math.max(need, q.f.hi[0]); }
    let alt = 3500; while (alt < Math.max(top + 1500, need, 5500) || ((Math.floor(alt / 1000) % 2 === 1) !== east)) alt += 1000; alt = Math.min(alt, ac.type.ceil - 500);
    // climb, cruise, descend; and where a mountain stands under the climb or the descent, over it with 1,000 ft to spare
    const r = Math.min(22 * NM, L * 0.3), plan = (d) => lerp(lerp(z0, alt, sstep(0, r, d)), z1, sstep(L - r, L, d)), Q = [], n = Math.ceil(L / 300) + 1; for (let i = 0; i <= n; i++) { const d = i * 300; Q.push(Math.max(plan(d), d > 2 * NM ? D.ground(ac.x + ux * d, ac.y + uy * d) / FT + 1000 : 0)); }
    for (let i = 1; i <= n; i++) Q[i] = Math.max(Q[i], Q[i - 1] - 100); for (let i = n - 1; i >= 0; i--) Q[i] = Math.max(Q[i], Q[i + 1] - 100); Q[0] = z0; for (let i = 1; i <= n; i++) Q[i] = Math.min(Q[i], Q[i - 1] + 170);
    const at = (d) => { const i = Math.min(n - 1, Math.floor(d / 300)); return lerp(Q[i], Q[i + 1], d / 300 - i); }, ev = []; let p = sense(ac.x, ac.y, z0);
    for (let d = 300; d < L; d += 300) { const q = sense(ac.x + ux * d, ac.y + uy * d, at(d)); for (const f of q.l) if (!p.l.includes(f)) ev.push({ d, f, inn: true }); p = q; }
    const T = clamp(L / NM * 0.13, 7, 24); if (ac.onGround) { ac.onGround = false; ac.z = z0 * FT; } ac.V = Math.max(ac.V, 75); ac.selAlt = null; ac.selHdg = null; ac.thr = s.ctl.thr = Math.max(s.ctl.thr, 0.75); SIM.ui.drawThrottle(); s.setView('chase'); s.camPsi = ac.psi;
    Tv.exp = { x: ac.x, y: ac.y, ux, uy, psi, L, at, ev, k: 0, d: 0, v: L / T, o, alt, seen: [], turn: 0, from: ac.psi }; $('rtTo').textContent = 'To ' + o.n + ' \u00b7 ' + Math.round(L0 / NM) + ' NM \u00b7 ' + fmtInt(alt) + ' ft'; $('rtNow').textContent = ev.length ? 'First: ' + short(ev[0].f) : 'Open airspace all the way'; $('rtBar').style.width = '0'; $('route').hidden = false; SIM.ui.setRate(1); SIM.ui.hideTip();
  };

  /* Per-frame work for skip, express and tours. Returns true while the airplane is being moved here. */
  Tv.step = (dt) => {
    const s = sim(), ac = s.ac;
    if (Tv.stops && !Tv.g && Tv.play) { Tv.dwell += dt; if (Tv.dwell > 3.2 + $('stText').textContent.length * 0.030) { if (Tv.i === Tv.stops.length - 1) { Tv.play = false; $('stPlay').textContent = 'Play'; } else show(Tv.i + 1); } }
    if (Tv.dash) {
      const q = Tv.dash; q.t = Math.min(1, q.t + dt / q.T); const e = q.t * q.t * (3 - 2 * q.t), d = q.to * e, was = q.d; q.d = d; ac.x = q.x + q.sx * d; ac.y = q.y + q.sy * d; if (q.goal !== null) ac.z = (q.z + clamp(q.goal - q.z, -d * q.rate, d * q.rate)) * FT; s.time += (d - was) / ac.V; ac.dist += d - was; s.rush = 4 * q.t * (1 - q.t) * clamp(q.to / (12 * NM), 0.35, 1);
      if (q.t >= 1) { Tv.dash = null; s.rush = 0; ac.holdAlt = ac.selAlt !== null ? null : ac.z; SIM.ui.syncRate(); SIM.ui.tip(q.msg); }
      return true;
    }
    if (Tv.exp) {
      const q = Tv.exp; q.turn = Math.min(1, q.turn + dt / 1.1); const e = sstep(0, 1, q.turn), near = q.ev.reduce((m, v) => Math.min(m, Math.abs(v.d - q.d - 700)), 1e9), slow = 1 - 0.72 * Math.exp(-Math.pow(near / (1.9 * NM), 2)), ends = Math.min(1, 0.12 + q.d / (3 * NM), 0.10 + (q.L - q.d) / (6 * NM)), v = q.v * 1.35 * slow * ends * e, was = q.d;
      q.d = Math.min(q.L, q.d + v * dt); ac.x = q.x + q.ux * q.d; ac.y = q.y + q.uy * q.d; const z = q.at(q.d) * FT; ac.vs = clamp((z - ac.z) / Math.max(dt, 1e-3) / 40, -6, 7); ac.z = z; ac.psi = q.from + wrap180(deg(q.psi - q.from)) * D2R * e; ac.phi = Math.sin(Math.PI * e) * clamp(wrap180(deg(q.psi - q.from)) / 90, -1, 1) * 0.5; ac.gamma = 0; ac.theta = 0.03 + ac.vs * 0.006; ac.holdAlt = ac.z; s.time += (q.d - was) / ac.V; ac.dist += q.d - was; s.rush = clamp(v / 9000, 0, 1) * 0.8;
      while (q.k < q.ev.length && q.ev[q.k].d <= q.d + 900) { const f = q.ev[q.k++].f; if (!q.seen.includes(f)) q.seen.push(f); if (/^[BCD]$/.test(f.c)) SIM.aware.clear(f); $('rtNow').textContent = short(f) + ' \u00b7 ' + limitText(f.lo) + ' to ' + limitText(f.hi); }
      $('rtBar').style.width = (100 * q.d / q.L) + '%';
      if (q.d >= q.L) {
        Tv.exp = null; s.rush = 0; ac.vs = 0; ac.theta = 0.03; ac.phi = 0; ac.selAlt = null; $('route').hidden = true; SIM.ui.syncRate(); SIM.ui.tip(q.o.n + ' is 6 miles ahead. ' + recap(q.seen), 14000);
      }
      return true;
    }
    s.rush = Math.max(0, (s.rush || 0) - dt * 2); return !!Tv.g || !!Tv.stops;
  };
  return Tv;
})();
