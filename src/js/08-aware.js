'use strict';
/* Airspace awareness: turns position into plain statements a VFR pilot can act on.
   Sources for the rules text: 14 CFR 91.117, 91.119, 91.126-91.131, 91.133, 91.155, 91.159, 91.211, 91.215, 91.225, 91.707,
   Part 93 Subparts O (Luke) and U (Grand Canyon), AC 91-36D, and Canadian Aviation Regulations 601.08 and 601.09 for the Canadian
   side of the boundary. */
SIM.aware = (() => {
  const Aw = { cleared: new Map(), now: null, msgs: [] };

  const CLASS_INFO = {
    A: { name: 'Class A', entry: 'IFR clearance required. No VFR flight', wx: 'Not applicable (IFR only)', equip: 'Mode C transponder, ADS-B Out' },
    B: { name: 'Class B', entry: 'ATC clearance required before entry ("cleared into the Class Bravo")', wx: '3 SM visibility, clear of clouds', equip: 'Two-way radio, Mode C transponder, ADS-B Out' },
    C: { name: 'Class C', entry: 'Two-way radio contact established before entry', wx: '3 SM; 500 ft below, 1,000 ft above, 2,000 ft horizontal from clouds', equip: 'Two-way radio, Mode C transponder, ADS-B Out' },
    D: { name: 'Class D', entry: 'Two-way radio contact established before entry', wx: '3 SM; 500 ft below, 1,000 ft above, 2,000 ft horizontal from clouds', equip: 'Two-way radio' },
    E: { name: 'Class E', entry: 'No entry requirement for VFR', wx: '', equip: '' },
    G: { name: 'Class G', entry: 'No entry requirement (uncontrolled)', wx: '', equip: '' },
  };
  Aw.CLASS_INFO = CLASS_INFO;
  /* Canada uses the same letters with one difference that matters here: Class C needs a clearance, not just a call. */
  const CANADA = { C: { name: 'Class C (Canada)', entry: 'ATC clearance required before entry, unlike U.S. Class C (CAR 601.08)', wx: '3 SM; 500 ft vertically and 1 SM horizontally from clouds', equip: 'Two-way radio, Mode C transponder' }, D: { name: 'Class D (Canada)', entry: 'Two-way radio contact established before entry (CAR 601.09)', wx: '3 SM; 500 ft vertically and 1 SM horizontally from clouds', equip: 'Two-way radio' } };
  Aw.info = (f) => (f.ca && CANADA[f.c]) || CLASS_INFO[f.c];

  /* Basic VFR weather minimums (91.155) for a class and altitude, day. */
  Aw.wxMin = (cls, altFt, aglFt, ca) => {
    if (ca && cls !== 'A') return '3 SM \u00b7 500 ft vertically, 1 SM horizontally from clouds in controlled airspace (Canada)';
    if (cls === 'B') return '3 SM, clear of clouds';
    if (cls === 'C' || cls === 'D') return '3 SM \u00b7 500 below / 1,000 above / 2,000 horizontal';
    if (cls === 'E') return altFt >= 10000 ? '5 SM \u00b7 1,000 below / 1,000 above / 1 SM horizontal' : '3 SM \u00b7 500 below / 1,000 above / 2,000 horizontal';
    if (cls === 'G') {
      if (aglFt <= 1200) return 'Day: 1 SM, clear of clouds \u00b7 Night: 3 SM, 500 / 1,000 / 2,000';
      return altFt >= 10000 ? '5 SM \u00b7 1,000 below / 1,000 above / 1 SM horizontal' : 'Day: 1 SM \u00b7 500 below / 1,000 above / 2,000 horizontal';
    }
    return 'IFR only';
  };

  /* VFR cruising altitudes (91.159) for a magnetic course, above 3,000 ft AGL. */
  Aw.cruise = (magCourse) => {
    const east = wrap360(magCourse) < 180;
    return { east, text: east ? 'odd thousands + 500 (3,500 \u00b7 5,500 \u00b7 7,500\u2026)' : 'even thousands + 500 (4,500 \u00b7 6,500 \u00b7 8,500\u2026)', ok: (altFt) => { const k = Math.round((altFt - 500) / 1000); return Math.abs(altFt - (k * 1000 + 500)) <= 150 && ((k % 2 !== 0) === east); } };
  };

  /* Who to call, and on which frequency for the side of the airport you are on. */
  const DIR = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315, NORTH: 0, EAST: 90, SOUTH: 180, WEST: 270, SOUTHEAST: 135, SOUTHWEST: 225, NORTHEAST: 45, NORTHWEST: 315 };
  /* Sectors come from the FAA's airport data: words (NORTH), bearings (120-240), or bearings with an altitude band. Bearings are magnetic. */
  const sector = (fac, x, y, f, altFt) => {
    const ap = SIM.data.world.airports.find((a) => a.id === f.id) || { x: f.lab[0], y: f.lab[1] }, b = wrap360(Math.atan2(x - ap.x, y - ap.y) * R2D + SIM.proj.conv(ap.x, ap.y) - SIM.sim.varAt(ap.x, ap.y)), within = (lo, hi) => (lo <= hi ? b >= lo && b <= hi : b >= lo || b <= hi); let best = null;
    if (fac.s) { for (const [lo, hi, a0, a1, v] of fac.s) { const d = (within(lo, hi) ? 0 : Math.min(Math.abs(wrap180(b - lo)), Math.abs(wrap180(b - hi)))) + Math.max(a0 - altFt, 0, altFt - a1) / 250; if (!best || d < best.d) best = { d, v }; } return best.v; }
    const map = fac.f, keys = Object.keys(map); if (keys.length < 2) return map[keys[0]] || null;
    for (const k of keys) { const m = /^(\d{3})-(\d{3})$/.exec(k); let d = 999; if (m) d = within(+m[1] % 360, +m[2] % 360) ? 0 : 180; else for (const w of k.split(/[\/ ]/)) if (DIR[w] !== undefined) d = Math.min(d, Math.abs(wrap180(b - DIR[w]))); if (!best || d < best.d) best = { d, v: map[k] }; }
    return best.v;
  };
  const facility = (f, x, y) => {
    const W = SIM.data.world, ac = SIM.sim && SIM.sim.ac; if (x === undefined) { x = ac ? ac.x : f.lab[0]; y = ac ? ac.y : f.lab[1]; }
    if (f.fac) return { who: f.fac.who, freq: sector(f.fac, x, y, f, ac ? ac.z / FT : 0) || ((W.airports.find((a) => a.id === f.id) || { fr: {} }).fr.APP) };
    const ap = W.airports.find((a) => a.id === f.id), nm = SIM.here.towers[f.id];
    return { who: (nm || (ap ? ap.n.split(' / ')[0].replace(/ (Intl|Muni|Regional|Field)$/, '') : f.n.replace(' CLASS D', ''))) + ' Tower', freq: ap ? ap.fr.TWR : null };
  };
  Aw.facility = facility;

  const isCleared = (f) => Aw.cleared.has(f.g);
  Aw.clear = (f) => { Aw.cleared.set(f.g, SIM.sim ? SIM.sim.time : 0); };

  /* The runway this path leads down to, if any: lined up, within three miles, and not far below a normal slope. The ground ahead is
     then where it should be, and no reason for a warning. */
  function landing(ac, alt) {
    for (const a of SIM.data.world.airports) {
      if (Math.abs(a.x - ac.x) > 9e3 || Math.abs(a.y - ac.y) > 9e3) continue;
      for (const r of a.rw) for (const k of [0, 2]) {   // from either end
        const x = r.p[k], y = r.p[k + 1], dx = r.p[2 - k] - x, dy = r.p[3 - k] - y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, u = (ac.x - x) * ux + (ac.y - y) * uy, off = Math.abs((ac.x - x) * uy - (ac.y - y) * ux), out = Math.max(0, -u);
        if (u < L + 600 && out < 3 * NM && Math.sin(ac.psi) * ux + Math.cos(ac.psi) * uy > 0.94 && off < 60 + out * 0.12 && (!out || alt - SIM.data.ground(x, y) / FT > out / FT * 0.022 - 40)) return { a, rw: k ? r.he : r.le };
      }
    }
    return null;
  }

  /* Evaluate the present position and the next 90 seconds of flight path. Called a few times a second. */
  Aw.update = (ac, magVar) => {
    const D = SIM.data, A = SIM.airspace;
    const gFt = D.ground(ac.x, ac.y) / FT, altFt = ac.z / FT, agl = altFt - gFt;
    const cur = A.classify(ac.x, ac.y, altFt, gFt);
    const land = !ac.onGround && agl < 1500 ? landing(ac, altFt) : null;
    const msgs = [], add = (lvl, key, text, sub) => { if (!msgs.some((m) => m.key === key)) msgs.push({ lvl, key, text, sub }); };
    const hdgTrue = ac.psi * R2D + SIM.proj.conv(ac.x, ac.y), magCourse = wrap360(hdgTrue - magVar);

    // ---- governing class
    if (cur.feat) {
      const f = cur.feat.f;
      if (f.c === 'B') { if (isCleared(f)) add(0, 'in', 'CLEARED INTO CLASS B', f.s + ' \u00b7 ' + limitText(f.lo) + ' to ' + limitText(f.hi)); else add(3, 'in', 'CLASS B \u00b7 NO CLEARANCE', 'ATC clearance is required before entry (91.131)'); }
      else if (!isCleared(f)) { if (f.ca && f.c === 'C') add(3, 'in', 'CANADIAN CLASS C \u00b7 NO CLEARANCE', 'Canada requires an ATC clearance for Class C (CAR 601.08)'); else add(3, 'in', 'CLASS ' + f.c + ' \u00b7 NO RADIO CONTACT', 'Establish two-way radio contact before entry (' + (f.ca ? 'CAR 601.09' : f.c === 'C' ? '91.130' : '91.129') + ')'); }
    }
    if (altFt >= 17500 && !ac.onGround) add(altFt >= 18000 ? 3 : 2, 'A', altFt >= 18000 ? 'CLASS A \u00b7 IFR ONLY' : 'CLASS A BEGINS AT 18,000', 'VFR flight ends at 17,999 MSL');

    // ---- the weather
    { const w = SIM.wx.mode === 'live' ? SIM.wx.now : null; if (SIM.wx.cloud > 0.3 && !ac.onGround) add(3, 'cloud', 'IN CLOUD \u00b7 NOT VFR', 'Turn back or go down to clear air: VFR stays outside cloud (91.155)'); else if (w && !w.far && w.vis < 4800 && agl < 4000) add(1, 'vis', 'VISIBILITY ' + SIM.wx.words().vis.toUpperCase(), 'VFR in Class B, C, D and E below 10,000 ft needs 3 miles (91.155)'); }

    // ---- special use, special rules
    for (const s of cur.over) {
      const f = s.f;
      if (f.c === 'SFRA') {
        if (s.clearAbove !== undefined) add(0, 'sfraInfo', 'GRAND CANYON SFRA \u00b7 ' + f.s.toUpperCase(), 'General aviation minimum here is ' + fmtInt(f.hi[0]) + ' MSL; you are ' + fmtInt(Math.round((altFt - f.hi[0]) / 10) * 10) + ' ft above it (93.307)');
        else add(2, 'sfra', 'GRAND CANYON SFRA \u00b7 BELOW MINIMUM', f.s + ': transient and general aviation at or above ' + fmtInt(f.hi[0]) + ' MSL (93.307)');
        continue;
      }
      if (f.c === 'FFZ') {
        if (s.clearAbove === undefined) add(3, 'ffz', 'FLIGHT-FREE ZONE', f.s + ': no flight below ' + fmtInt(f.hi[0]) + ' MSL (93.305)');
        else if (s.clearAbove < 1000) add(1, 'ffz' + f.s, f.label.text + ' BELOW', 'You are ' + fmtInt(s.clearAbove) + ' ft above its top (' + fmtInt(f.hi[0] - 1) + ')');
        continue;
      }
      if (s.clearAbove !== undefined) { if (s.clearAbove < 1000) add(1, 'top' + f.n, f.n + ' BELOW', 'You are ' + fmtInt(s.clearAbove) + ' ft above its top (' + limitText(f.hi) + ')'); continue; }
      if (f.c === 'P') add(3, 'p' + f.n, f.n + ' \u00b7 PROHIBITED AREA', 'No flight ' + (f.lo[1] === 'SFC' ? 'below ' + limitText(f.hi) : limitText(f.lo) + ' to ' + limitText(f.hi)) + ' (91.133)');
      else if (f.c === 'R') add(/continuous/i.test(f.t) ? 3 : 2, 'r' + f.n, f.n + ' \u00b7 RESTRICTED AREA', 'Entry needs permission when active \u00b7 ' + f.t);
      else if (f.c === 'MOA') add(1, 'moa', f.n, 'VFR permitted; military training. Active: ' + f.t);
      else if (f.c === 'A') add(1, 'alert', 'ALERT AREA ' + f.n, f.note || 'High volume of pilot training');
      else if (f.c === 'SATR') add(2, 'satr', 'LUKE SPECIAL AIR TRAFFIC RULE', 'When active: contact Luke RAPCON before entry and stay in two-way contact (93.177)');
    }

    // ---- Grand Canyon corridors: 2 NM either side of the centreline, direction decides the altitude
    if (!ac.onGround) for (const c of A.corridors) {
      const p = c.p, dx = p[2] - p[0], dy = p[3] - p[1], L = Math.hypot(dx, dy), t = ((ac.x - p[0]) * dx + (ac.y - p[1]) * dy) / (L * L);
      if (t < -0.1 || t > 1.1 || Math.abs((ac.x - p[0]) * dy - (ac.y - p[1]) * dx) / L > 2 * NM) continue;
      const toward2 = Math.sin(ac.psi) * dx + Math.cos(ac.psi) * dy >= 0, north = (dy >= 0) === toward2, want = north ? [11500, 13500] : [10500, 12500];
      const ok = want.some((a) => Math.abs(altFt - a) <= 200);
      add(ok ? 0 : 1, 'corr', c.n.toUpperCase() + (ok ? '' : ' \u00b7 CHECK ALTITUDE'), (north ? 'Northbound' : 'Southbound') + ' general aviation: ' + fmtInt(want[0]) + ' or ' + fmtInt(want[1]) + ' MSL (93.307)');
      break;
    }

    // ---- the boundary, the parks, open water
    if (!ac.onGround) {
      if (cur.ca) { if (altFt >= 12500) add(2, 'can', 'CANADA ABOVE 12,500 \u00b7 CLASS B', 'Canadian controlled airspace from 12,500 to 18,000 ASL needs a clearance'); else add(1, 'can', 'CANADIAN AIRSPACE', 'Crossing the boundary takes a flight plan (91.707). Canadian rules apply here'); }
      const park = agl < 2000 && !cur.over.some((s) => s.f.c === 'SFRA' || s.f.c === 'FFZ') ? A.park(ac.x, ac.y) : null; if (park) add(1, 'park', 'BELOW 2,000 FT OVER A PARK', park + ': pilots are asked to stay 2,000 ft above the ground (AC 91-36D)');
      const shore = D.shore(ac.x, ac.y), glide = Math.max(0, agl) * FT * 9; if (shore > 3000 && shore > glide) add(1, 'water', 'OPEN WATER \u00b7 SHORE ' + (shore / NM).toFixed(0) + ' NM', 'With no engine this airplane glides about ' + Math.max(1, Math.round(glide / NM)) + ' NM from here');
    }

    // ---- shelf directly above
    if (cur.above && cur.above.lo - altFt < 700 && !ac.onGround) {
      const f = cur.above.f;
      add(isCleared(f) ? 0 : 1, 'shelf', (f.ca ? 'CANADIAN CLASS ' : 'CLASS ') + f.c + ' FLOOR ' + fmtInt(cur.above.lo) + ' \u00b7 ' + fmtInt(cur.above.lo - altFt) + ' FT ABOVE', f.n.replace(' CLASS ', ' ') + (f.s ? ' \u00b7 ' + f.s : ''));
    }

    // ---- look ahead along the present flight path
    let ahead = null, cross = 0;
    if (!ac.onGround && ac.V > 25) {
      const vx = ac.V * Math.cos(ac.gamma) * Math.sin(ac.psi), vy = ac.V * Math.cos(ac.gamma) * Math.cos(ac.psi);
      for (let t = 6; t <= 90 && !ahead; t += 6) {
        const x = ac.x + vx * t, y = ac.y + vy * t, z = (ac.z + ac.vs * t) / FT, g = D.ground(x, y) / FT;
        if (z < g + 100 && t <= 36) { if (!land) ahead = { terrain: true, t }; break; }
        const c = A.classify(x, y, z, g); if (!cross && c.ca !== cur.ca) cross = ac.V * t / NM;
        if (c.feat && (!cur.feat || c.feat.f.g !== cur.feat.f.g) && !isCleared(c.feat.f)) ahead = { s: c.feat, t, nm: ac.V * t / NM };
        for (const s of ahead ? [] : c.over) if (/^(P|R|FFZ)$/.test(s.f.c) && s.clearAbove === undefined && !cur.over.some((o) => o.f === s.f)) { ahead = { s, t, nm: ac.V * t / NM }; break; }
      }
    }
    if (ahead && ahead.terrain) add(3, 'terr', 'TERRAIN AHEAD', 'Impact in about ' + ahead.t + ' s on this path');
    else if (ahead) {
      const f = ahead.s.f;
      if (f.c === 'B') add(2, 'ahead', 'CLASS B IN ' + ahead.nm.toFixed(1) + ' NM', f.s + ' \u00b7 floor ' + limitText(f.lo) + ' \u00b7 clearance required');
      else if (f.c === 'C' || f.c === 'D') { const fc = facility(f); add(2, 'ahead', (f.ca ? 'CANADIAN CLASS ' : 'CLASS ') + f.c + ' IN ' + ahead.nm.toFixed(1) + ' NM', (f.ca && f.c === 'C' ? 'Clearance needed from ' : 'Call ') + fc.who + (fc.freq ? ' ' + fc.freq : '') + ' before entry'); }
      else if (f.c === 'FFZ') add(2, 'ahead', 'FLIGHT-FREE ZONE IN ' + ahead.nm.toFixed(1) + ' NM', 'Stay at or above ' + fmtInt(f.hi[0]) + ' MSL or use a corridor');
      else if (f.c === 'P') add(2, 'ahead', f.n + ' IN ' + ahead.nm.toFixed(1) + ' NM', 'Prohibited: no flight below ' + limitText(f.hi));
      else add(2, 'ahead', f.n + ' IN ' + ahead.nm.toFixed(1) + ' NM', limitText(f.lo) + ' to ' + limitText(f.hi) + ' \u00b7 ' + f.t);
    }

    if (cross && !cur.ca) add(1, 'border', 'CANADA IN ' + cross.toFixed(1) + ' NM', 'Crossing takes a filed flight plan, unless ATC authorizes otherwise (91.707)');

    // ---- general operating rules
    if (!ac.onGround) {
      if (agl < 450 && ac.vs < -1.5 && !land) add(3, 'low', 'TERRAIN \u00b7 ' + fmtInt(agl) + ' FT AGL', 'Pull up');
      const urban = D.landAt(ac.x, ac.y, 0);
      if (urban > 0.5 && agl < 1000 && agl > 60 && ac.ias > ac.type.vr + 25) add(2, 'msa', 'BELOW 1,000 FT OVER A CONGESTED AREA', 'Minimum safe altitude, 91.119(b), except for takeoff and landing');
      if (altFt > 12500) add(1, 'o2', altFt > 14000 ? 'OXYGEN REQUIRED FOR THE PILOT' : 'OXYGEN AFTER 30 MIN ABOVE 12,500', 'Above 14,000 at all times; above 15,000 for every occupant (91.211)');
      const cr = Aw.cruise(magCourse);
      if (agl > 3000 && Math.abs(ac.vs) < 1.0 && altFt < 17500 && !cr.ok(altFt)) add(0, 'cruise', 'VFR CRUISE: ' + (cr.east ? 'ODD' : 'EVEN') + ' THOUSANDS + 500', 'Magnetic course ' + pad3(magCourse) + '\u00b0 above 3,000 AGL (91.159)');
      if (ac.stall) add(3, 'stall', 'STALL', 'Lower the nose, add power');
    }
    msgs.sort((p, q) => q.lvl - p.lvl);
    // forget radio calls once well clear of that airspace
    for (const [grp, t] of Aw.cleared) {
      const near = cur.stack.some((s) => s.f.g === grp) || (ahead && ahead.s && ahead.s.f.g === grp);
      if (near) Aw.cleared.set(grp, SIM.sim.time); else if (SIM.sim.time - t > 120) Aw.cleared.delete(grp);
    }
    Aw.now = { cur, gFt, altFt, agl, magCourse, hdgTrue, ahead, land };
    Aw.msgs = msgs;
    return Aw.now;
  };
  return Aw;
})();
