'use strict';
/* Airspace: builds 3D geometry from the FAA-derived polygons and answers "what airspace is here" queries.
   Colours and line styles follow the sectional chart: blue = Class B / D / restricted / prohibited / special rules,
   magenta = Class C / E surface / MOA / alert / Mode C veil; dashed = Class D and E; hatched = special use. */
SIM.airspace = (() => {
  const A = { feats: [], show: { B: true, C: true, D: true, E: true, MODEC: true, R: true, MOA: true, SFRA: true, SATR: true, PARK: true } };
  const BLUE = [0.11, 0.31, 0.72], MAG = [0.64, 0.13, 0.46], NAVY = [0.07, 0.20, 0.55], SLATE = [0.26, 0.36, 0.58];
  A.BLUE = BLUE; A.MAG = MAG;
  const STYLE = {
    B: { col: BLUE, cap: 0.15, wall: 0.20, w: 2.4, layer: 'B', pr: 10 },
    C: { col: MAG, cap: 0.15, wall: 0.20, w: 2.4, layer: 'C', pr: 9 },
    D: { col: BLUE, cap: 0.09, wall: 0.13, w: 1.9, dash: [1100, 0.62], layer: 'D', pr: 8 },
    E: { col: MAG, cap: 0, wall: 0.07, w: 1.5, dash: [1100, 0.62], layer: 'E', pr: 3, grid: 0.5 },
    MODEC: { col: MAG, cap: 0, wall: 0.035, w: 1.3, layer: 'MODEC', pr: 2, grid: 0.22 },
    R: { col: BLUE, cap: 0.06, wall: 0.12, w: 1.8, hatch: true, layer: 'R', pr: 7 },
    MOA: { col: MAG, cap: 0.045, wall: 0.085, w: 1.6, hatch: true, layer: 'MOA', pr: 4 },
    P: { col: BLUE, cap: 0.12, wall: 0.16, w: 2.0, hatch: true, layer: 'R', pr: 7 },
    A: { col: MAG, cap: 0.04, wall: 0.08, w: 1.5, hatch: true, layer: 'MOA', pr: 4 },                                    // alert area
    SFRA: { col: BLUE, cap: 0.07, wall: 0.10, w: 1.6, layer: 'SFRA', pr: 6 },                                             // Grand Canyon special flight rules
    FFZ: { col: NAVY, cap: 0.17, wall: 0.20, w: 2.0, hatch: true, layer: 'SFRA', pr: 7 },                                 // flight-free zone
    SATR: { col: SLATE, cap: 0.04, wall: 0.07, w: 1.4, dash: [1400, 0.5], layer: 'SATR', pr: 3, grid: 0.6 },              // Luke special air traffic rule
  };
  A.STYLE = STYLE;
  /* Over imagery the same hues are printed a little brighter, with a pale edge, so they read on dark woods, open water, pale fields and desert alike. */
  const bright = (c) => (c === MAG ? [0.84, 0.13, 0.57] : c === BLUE ? [0.09, 0.38, 0.97] : c === NAVY ? [0.09, 0.25, 0.74] : [0.30, 0.45, 0.80]);
  A.focus = null;   // set to a feature (or list) to spotlight it and dim the rest
  const TOP_FT = 18000;   // Class A begins here; nothing VFR is drawn above it

  const zOf = (lim) => {   // -> [z_m, ref] for the vertex stream
    if (lim[1] === 'SFC') return [-200, 0];
    if (lim[1] === 'AGL') return [lim[0] * FT, 1];
    return [Math.min(lim[0], TOP_FT) * FT, 0];
  };

  function labelFor(f) {
    const hi = Math.round(f.hi[0] / 100), lo = f.lo[1] === 'SFC' ? 'SFC' : Math.round(f.lo[0] / 100);
    switch (f.c) {
      case 'B': case 'C': return { frac: [(f.tni ? '\u2212' : '') + hi, String(lo)], sub: f.ca ? 'DETROIT TCA C \u00b7 CANADA' : f.n.replace(' CLASS ', ' ') + (f.c === 'B' ? ' \u00b7 ' + f.s : '') };
      case 'D': return { box: (f.tni ? '\u2212' : '') + hi, sub: f.n + (f.ca ? ' \u00b7 CANADA' : '') };
      case 'E': return { text: 'E sfc', sub: f.n };
      case 'MODEC': return { text: '30 NM MODE C', sub: 'Transponder and ADS-B Out below 10,000' };
      case 'P': return { text: f.n, sub: 'PROHIBITED \u00b7 ' + limitText(f.lo) + ' to ' + limitText(f.hi) };
      case 'R': case 'MOA': case 'A': return { text: f.n, sub: limitText(f.lo) + ' to ' + limitText(f.hi) };
      case 'SFRA': return { text: f.s.toUpperCase(), sub: 'GA minimum ' + fmtInt(f.hi[0]) + ' MSL' };
      case 'FFZ': return { text: f.s.toUpperCase().replace('FLIGHT-FREE ZONE', 'FFZ'), sub: 'No flight below ' + fmtInt(f.hi[0]) + ' MSL' };
      case 'SATR': return { text: 'LUKE SATR', sub: limitText(f.lo) + ' to ' + limitText(f.hi) + ' \u00b7 ' + f.s };
    }
    return { text: f.n };
  }

  A.init = () => {
    const W = SIM.data.world; for (const k of SIM.here.off || []) A.show[k] = false;   // layers a state starts without
    for (const src of W.airspace) {
      const st = STYLE[src.c];
      const f = Object.assign({}, src, { st, rings: src.r.map((r) => Float64Array.from(r)) });
      f.label = labelFor(f);
      // ---- horizontal surfaces (floor if it is an MSL altitude, ceiling if below Class A)
      const capVerts = (lim, kind) => {
        const z = zOf(lim), v = [];
        for (const r of f.rings) for (let i = 0; i < r.length; i += 2) v.push(r[i], r[i + 1], z[0], z[1], kind);
        return v;
      };
      f.caps = [];
      if (st.cap > 0) {
        if (f.lo[1] === 'MSL') f.caps.push(SIM.surf.add(capVerts(f.lo, 0), f.tri));
        if ((f.hi[1] === 'MSL' || f.hi[1] === 'FL') && f.hi[0] < TOP_FT) f.caps.push(SIM.surf.add(capVerts(f.hi, 2), f.tri));
      }
      // ---- walls: only the faces not shared with a neighbouring volume of the same complex
      const wv = [], wt = [];
      for (const w of f.w) {
        const zl = zOf(w.lo), zh = zOf(w.hi);
        if (w.lo[1] === 'MSL' && w.lo[0] >= TOP_FT) continue;
        const follow = zl[1] > 0.5 || zh[1] > 0.5;
        const p = w.p;
        for (let i = 0; i < p.length - 2; i += 2) {
          const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
          const parts = follow ? Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 500)) : 1;
          for (let s = 0; s < parts; s++) {
            const x0 = ax + (bx - ax) * s / parts, y0 = ay + (by - ay) * s / parts, x1 = ax + (bx - ax) * (s + 1) / parts, y1 = ay + (by - ay) * (s + 1) / parts;
            const b = wv.length / 5;
            wv.push(x0, y0, zl[0], zl[1], 1, x1, y1, zl[0], zl[1], 1, x1, y1, zh[0], zh[1], 1, x0, y0, zh[0], zh[1], 1);
            wt.push(b, b + 1, b + 2, b, b + 2, b + 3);
          }
        }
      }
      f.walls = wv.length ? SIM.surf.add(wv, wt) : null;
      // caps and walls were added back to back, so the whole feature is one draw call
      const parts = f.caps.concat(f.walls ? [f.walls] : []);
      f.surf = parts.length ? { start: parts[0].start, count: parts.reduce((n, p) => n + p.count, 0) } : null;
      // ---- outlines: the bottom and top edge of every wall piece. Because walls exist only where the outside of a
      //      complex steps, this draws each floor edge and the outer rim of the ceiling once, and nothing in between.
      f.lines = [];
      const edge = (p, lim) => {
        let z, ref, seg = 0;
        if (lim[1] === 'SFC') { z = 12; ref = 1; seg = 450; } else if (lim[1] === 'AGL') { z = lim[0] * FT; ref = 1; seg = 450; } else { z = Math.min(lim[0], TOP_FT) * FT; ref = 0; }
        const closed = p.length > 6 && p[0] === p[p.length - 2] && p[1] === p[p.length - 1], n = closed ? p.length - 2 : p.length, pts = [];
        for (let i = 0; i < n; i += 2) pts.push(p[i], p[i + 1], z, ref);
        f.lines.push(SIM.lines.add(pts, closed, seg));
      };
      for (const w of f.w) {
        if (w.lo[1] === 'MSL' && w.lo[0] >= TOP_FT) continue;
        edge(w.p, w.lo);
        if (w.hi[1] !== 'UNL' && f.c !== 'E') edge(w.p, w.hi);
      }
      f.line = f.lines.length ? { start: f.lines[0].start, count: f.lines.reduce((n, l) => n + l.count, 0) } : null;
      f.zTop = Math.min(f.hi[1] === 'UNL' ? TOP_FT : f.hi[0] + (f.hi[1] === 'AGL' ? 9000 : 0), TOP_FT) * FT;
      A.feats.push(f);
    }
    // rings of the 700 ft Class E floor, the far side of a national boundary, and the parks that ask for 2,000 ft
    const ring = (r) => { const b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < r.length; i += 2) { b[0] = Math.min(b[0], r[i]); b[1] = Math.min(b[1], r[i + 1]); b[2] = Math.max(b[2], r[i]); b[3] = Math.max(b[3], r[i + 1]); } return { rings: [r], bb: b }; };
    A.e7 = W.e700.map(ring); A.can = W.canada ? ring(W.canada) : null; A.parks = W.parks.map((p) => Object.assign(ring(p.p), { n: p.n }));
    for (const p of W.parks) { const pts = []; for (let i = 0; i < p.p.length; i += 2) pts.push(p.p[i], p.p[i + 1], 10, 1); const l = SIM.lines.add(pts, false, 450); A.parkLine = A.parkLine ? { start: A.parkLine.start, count: A.parkLine.count + l.count } : l; }
    // Grand Canyon special flight rules area: the outer boundary, and the centrelines of the corridors between the flight-free zones
    A.corridors = [];
    if (W.sfra) {
      const so = W.sfra, sp = []; for (let i = 0; i < so.length; i += 2) sp.push(so[i], so[i + 1], 14, 1); A.sfraLine = SIM.lines.add(sp, false, 450);
      A.corridors = W.corridors.map((c) => { const z = 10500 * FT, p = c.p; return Object.assign({}, c, { line: SIM.lines.add([p[0], p[1], z, 0, p[2], p[3], z, 0], false, 0), mx: (p[0] + p[2]) / 2, my: (p[1] + p[3]) / 2 }); });
    }
  };
  /* Where Class E begins, in feet above the ground: 700 inside the chart's magenta shading, otherwise 1,200. */
  A.eFloor = (x, y) => { let c = false; for (const r of A.e7) if (inside(r, x, y)) c = !c; return c ? 700 : 1200; };
  A.inCanada = (x, y) => !!A.can && inside(A.can, x, y);
  A.park = (x, y) => { const p = A.parks.find((q) => inside(q, x, y)); return p ? p.n : null; };

  /* Translucent pass. Features are drawn far-to-near so nearer volumes tint what lies behind them. */
  A.draw = (S) => {
    const ex = S.eye[0], ey = S.eye[1], m = S.vp, zs = S.zs;
    // skip anything wholly behind the eye: test the eight corners of each feature's bounding box
    const ahead = (f) => {
      const b = f.bb, zt = f.zTop * zs;
      for (let i = 0; i < 8; i++) if (m[3] * b[i & 1 ? 2 : 0] + m[7] * b[i & 2 ? 3 : 1] + m[11] * (i & 4 ? zt : 0) + m[15] > 0) return true;
      return false;
    };
    const vis = A.feats.filter((f) => A.show[f.st.layer] && ahead(f));
    for (const f of vis) {
      const b = f.bb, dx = Math.max(b[0] - ex, 0, ex - b[2]), dy = Math.max(b[1] - ey, 0, ey - b[3]);
      f._d = Math.hypot(dx, dy) + (dx === 0 && dy === 0 ? -1e6 / (1 + f.a) : 0);
    }
    vis.sort((p, q) => q._d - p._d);
    const photo = S.look === 'photo', foc = A.focus ? [].concat(A.focus) : null, lit = (f) => !foc || foc.includes(f), pulse = foc ? 0.5 + 0.5 * Math.sin(performance.now() / 420) : 0;
    SIM.surf.begin(S, false);
    for (const f of vis) {
      const st = f.st, on = lit(f), dim = (f.c === 'B' || f.c === 'C' ? 1 : 0.9) * (photo ? 0.72 : 1) * (photo && f._d < 0 && !S.far ? (f.c === 'MOA' || f.c === 'MODEC' ? 0.16 : 0.45) : 1) * (photo && S.far && !/^[BCD]$/.test(f.c) && !(foc && on) ? 0.5 : 1) * (foc ? (on ? 1.9 + 0.35 * pulse : 0.35) : 1);
      if (f.surf) SIM.surf.draw(f.surf, { col: photo ? bright(st.col) : st.col, a: st.wall * dim, cap: st.cap * dim, hatch: st.hatch, grid: st.grid === undefined ? 1 : st.grid });
    }
    SIM.surf.end();
    SIM.lines.begin(S);
    for (const f of vis) {
      const st = f.st, on = lit(f);
      if (f.line) SIM.lines.draw(f.line, { col: photo ? bright(st.col) : st.col, a: on ? (photo && f._d < 0 && !S.far && f.c === 'MOA' ? 0.45 : 0.95) : 0.34, w: st.w * (foc && on ? 1.5 : 1), casing: photo && on ? (st.pr > 5 ? 1.1 : 0.7) : 0, dash: st.dash, bias: 0.004 });
    }
    if (A.show.SFRA && A.sfraLine) {
      SIM.lines.draw(A.sfraLine, { col: photo ? bright(BLUE) : BLUE, a: foc ? 0.5 : 0.9, w: 2.6, casing: photo ? 1 : 0, dash: [2400, 0.8], bias: 0.004 });
      for (const c of A.corridors) SIM.lines.draw(c.line, { col: photo ? [0.10, 0.78, 0.48] : [0.05, 0.50, 0.32], a: 0.95, w: 3.2, casing: photo ? 1 : 0, dash: [1852, 0.7], bias: 0 });
    }
    if (A.show.PARK && A.parkLine) SIM.lines.draw(A.parkLine, { col: photo ? bright(BLUE) : BLUE, a: foc ? 0.3 : 0.8, w: 1.5, casing: photo ? 0.7 : 0, dash: [520, 0.42], bias: 0.004, far: S.far ? 0 : 60e3 });
    SIM.lines.end();
  };

  /* Point in polygon, even-odd across all rings (handles holes and multi-part features alike). */
  function inside(f, x, y) {
    const b = f.bb;
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false;
    let c = false;
    for (const r of f.rings) {
      for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) {
        const yi = r[i + 1], yj = r[j + 1];
        if ((yi > y) !== (yj > y) && x < (r[j] - r[i]) * (y - yi) / (yj - yi) + r[i]) c = !c;
      }
    }
    return c;
  }
  A.inside = inside;

  /* Every airspace volume above a ground point, with numeric limits in feet MSL. */
  A.stackAt = (x, y, groundFt) => {
    const out = [];
    for (const f of A.feats) {
      if (!inside(f, x, y)) continue;
      const lo = limitFt(f.lo, groundFt), hi = limitFt(f.hi, groundFt);
      out.push({ f, lo, hi: f.tni ? hi - 1 : hi, hiRaw: hi });
    }
    return out;
  };

  /* Classify a position: governing airspace class for VFR purposes, plus everything else that applies. */
  A.classify = (x, y, altFt, groundFt, stack) => {
    stack = stack || A.stackAt(x, y, groundFt);
    const agl = altFt - groundFt, r = { cls: 'E', feat: null, over: [], stack, above: null, below: null, veil: false, eSurface: false, ca: A.inCanada(x, y) };
    for (const s of stack) {
      const c = s.f.c, inV = altFt >= s.lo && altFt <= s.hi;
      if (c === 'B' || c === 'C' || c === 'D') {
        if (inV) { if (!r.feat || s.f.st.pr > r.feat.f.st.pr) r.feat = s; }
        else if (altFt < s.lo) { if (!r.above || s.lo < r.above.lo) r.above = s; }
        else if (!r.below || s.hi > r.below.hi) r.below = s;
      } else if (c === 'E') { if (inV || agl < 1200) r.eSurface = true; }
      else if (c === 'MODEC') { if (altFt <= s.hi && !r.ca) r.veil = true; }
      else if (inV) r.over.push(s);
      else if (/^(P|R|FFZ|SFRA)$/.test(c) && altFt > s.hi && altFt - s.hi < (c.length > 1 ? 2500 : 1500)) r.over.push(Object.assign({ clearAbove: altFt - s.hi }, s));
    }
    if (altFt >= 18000) r.cls = 'A';
    else if (r.feat) r.cls = r.feat.f.c;
    else { if (agl < 1200 && !r.eSurface) r.floor = A.eFloor(x, y); r.cls = r.floor && agl < r.floor ? 'G' : 'E'; }
    return r;
  };
  return A;
})();
