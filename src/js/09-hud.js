'use strict';
/* HUD drawing: chart-style labels over the 3D view, the moving map, the profile strip and the heading tape. */
SIM.hud = (() => {
  const H = { showLabels: true };
  const FONT = '"B612", "Segoe UI", system-ui, sans-serif', MONO = '"B612 Mono", ui-monospace, Menlo, monospace';
  const BLUE = '#1c4fb8', MAG = '#a32175', INK = '#14213a', WATER = '#17548f', NAVY = '#12357f', SLATE = '#4a5d8f', GREEN = '#0c7a52';
  const CLS_COL = { B: BLUE, C: MAG, D: BLUE, E: MAG, MODEC: MAG, R: BLUE, MOA: MAG, P: BLUE, A: MAG, SFRA: BLUE, FFZ: NAVY, SATR: SLATE };
  H.CLS_COL = CLS_COL;
  const sprites = new Map();
  let SPR = 2;

  /* ---------------- label sprites: drawn once, reused every frame ---------------- */
  function mk(w, h, draw) {
    const c = document.createElement('canvas'); c.width = Math.ceil(w * SPR); c.height = Math.ceil(h * SPR);
    const x = c.getContext('2d'); x.scale(SPR, SPR); x.lineJoin = 'round'; x.textBaseline = 'middle';
    draw(x);
    return { c, w, h };
  }
  const measure = (() => { const c = document.createElement('canvas').getContext('2d'); return (t, f) => { c.font = f; return c.measureText(t).width; }; })();
  function halo(x, t, px, py, f, col, align, hw) {
    x.font = f; x.textAlign = align || 'center'; x.lineWidth = hw || 3.2; x.strokeStyle = 'rgba(255,255,255,0.93)'; x.strokeText(t, px, py); x.fillStyle = col; x.fillText(t, px, py);
  }
  function sprite(key, build) { let s = sprites.get(key); if (!s) { s = build(); sprites.set(key, s); } return s; }

  function spFrac(top, bot, col, sub) {
    return sprite('f|' + top + bot + col + sub, () => {
      const f = '700 15px ' + FONT, fs = '400 9.5px ' + FONT, w = Math.max(measure(top, f), measure(bot, f), sub ? measure(sub, fs) : 0) + 12, h = sub ? 50 : 38;
      return Object.assign(mk(w, h, (x) => {
        halo(x, top, w / 2, 10, f, col); halo(x, bot, w / 2, 29, f, col);
        const bw = Math.max(measure(top, f), measure(bot, f)) + 4;
        x.strokeStyle = 'rgba(255,255,255,0.93)'; x.lineWidth = 4; x.beginPath(); x.moveTo(w / 2 - bw / 2, 19.5); x.lineTo(w / 2 + bw / 2, 19.5); x.stroke();
        x.strokeStyle = col; x.lineWidth = 1.6; x.beginPath(); x.moveTo(w / 2 - bw / 2, 19.5); x.lineTo(w / 2 + bw / 2, 19.5); x.stroke();
        if (sub) halo(x, sub, w / 2, 43, fs, col, 'center', 2.6);
      }), { ax: 0.5, ay: 19.5 / h });
    });
  }
  function spBox(txt, col, sub) {
    return sprite('b|' + txt + col + sub, () => {
      const f = '700 13px ' + FONT, fs = '400 9.5px ' + FONT, tw = measure(txt, f), bw = tw + 12, w = Math.max(bw, sub ? measure(sub, fs) : 0) + 8, h = sub ? 38 : 24;
      return Object.assign(mk(w, h, (x) => {
        x.fillStyle = 'rgba(255,255,255,0.86)'; x.fillRect(w / 2 - bw / 2, 2, bw, 20);
        x.strokeStyle = col; x.lineWidth = 1.4; x.setLineDash([3.5, 2.5]); x.strokeRect(w / 2 - bw / 2, 2, bw, 20); x.setLineDash([]);
        x.font = f; x.textAlign = 'center'; x.fillStyle = col; x.fillText(txt, w / 2, 12.5);
        if (sub) halo(x, sub, w / 2, 31, fs, col, 'center', 2.6);
      }), { ax: 0.5, ay: 12 / h });
    });
  }
  function spText(main, col, size, sub, weight, slant) {
    return sprite('t|' + main + col + size + sub + weight + (slant || ''), () => {
      const f = (slant ? 'italic ' : '') + (weight || 700) + ' ' + size + 'px ' + FONT, fs = '400 ' + Math.max(9, size - 3) + 'px ' + FONT;
      const w = Math.max(measure(main, f), sub ? measure(sub, fs) : 0) + 10, h = size + 8 + (sub ? size + 1 : 0);
      return Object.assign(mk(w, h, (x) => { halo(x, main, w / 2, size / 2 + 4, f, col); if (sub) halo(x, sub, w / 2, size + 6 + size / 2, fs, col, 'center', 2.6); }), { ax: 0.5, ay: 0.5 });
    });
  }
  /* The pin over the house that was looked for. */
  function spPin(n) { return sprite('h|' + n, () => { const f = '700 12px ' + FONT, w = measure(n, f) + 18, h = 34; return Object.assign(mk(w, h, (x) => { x.fillStyle = '#ffd21f'; x.strokeStyle = '#14213a'; x.lineWidth = 1.5; x.beginPath(); x.roundRect(1, 1, w - 2, 22, 5); x.fill(); x.stroke(); x.beginPath(); x.moveTo(w / 2 - 6, 22.4); x.lineTo(w / 2, 33); x.lineTo(w / 2 + 6, 22.4); x.closePath(); x.fill(); x.stroke(); x.fillRect(w / 2 - 5, 20, 10, 3); x.font = f; x.textAlign = 'center'; x.fillStyle = '#14213a'; x.fillText(n, w / 2, 12.6); }), { ax: 0.5, ay: 1 }); }); }
  /* A street sign: white on green, as they are here. */
  function spSign(n) { return sprite('s|' + n, () => { const f = '700 10px ' + FONT, w = measure(n, f) + 14, h = 17; return Object.assign(mk(w, h, (x) => { x.fillStyle = '#fff'; x.beginPath(); x.roundRect(0.5, 0.5, w - 1, h - 1, 3); x.fill(); x.fillStyle = '#0b6438'; x.beginPath(); x.roundRect(1.6, 1.6, w - 3.2, h - 3.2, 2.2); x.fill(); x.font = f; x.textAlign = 'center'; x.fillStyle = '#fff'; x.fillText(n, w / 2, h / 2 + 0.6); }), { ax: 0.5, ay: 1 }); }); }
  function drawAptSymbol(x, cx, cy, a, r) {
    const col = a.twr ? BLUE : MAG;
    x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cy, r + 1.6, 0, 7); x.fill();
    x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    const rw = a.rw.reduce((p, q) => (q.len > p.len ? q : p), a.rw[0]);
    const ang = Math.atan2(rw.p[2] - rw.p[0], rw.p[3] - rw.p[1]);
    x.strokeStyle = '#fff'; x.lineWidth = Math.max(1.6, r * 0.34); x.lineCap = 'butt'; x.beginPath();
    x.moveTo(cx - Math.sin(ang) * (r - 1.2), cy + Math.cos(ang) * (r - 1.2)); x.lineTo(cx + Math.sin(ang) * (r - 1.2), cy - Math.cos(ang) * (r - 1.2)); x.stroke();
  }
  H.drawAptSymbol = drawAptSymbol;
  function spAirport(a, detail) {
    return sprite('a|' + a.id + detail, () => {
      const col = a.twr ? BLUE : MAG, f = '700 12.5px ' + FONT, fs = '400 9.5px ' + FONT, lines = [];
      if (detail) {
        lines.push(a.n);
        const fr = a.fr; lines.push(a.twr ? 'CT ' + (fr.TWR || '\u2013') + (fr.ATIS ? '  ATIS ' + fr.ATIS : '') : 'CTAF ' + (fr.CTAF || fr.UNICOM || '\u2013'));
        lines.push(fmtInt(a.el).replace(',', '') + (a.rw.some((r) => !r.dk) ? ' L ' : ' \u2013 ') + Math.round(a.L / 100));
      }
      const tw = Math.max(measure(a.id, f), ...lines.map((l) => measure(l, fs))), w = 22 + tw + 8, h = Math.max(20, 16 + lines.length * 11.5);
      return Object.assign(mk(w, h, (x) => {
        drawAptSymbol(x, 10, 10, a, 6.5);
        halo(x, a.id, 21, 10, f, col, 'left');
        lines.forEach((l, i) => halo(x, l, 21, 23 + i * 11.5, fs, col, 'left', 2.6));
      }), { ax: 10 / w, ay: 10 / h });
    });
  }
  function spPeak(p) {
    return sprite('p|' + p.n, () => {
      const f = '400 10px ' + FONT, fe = '700 10.5px ' + FONT, t = p.n.toUpperCase(), e = String(p.el), w = Math.max(measure(t, f), measure(e, fe)) + 18, h = 26;
      return Object.assign(mk(w, h, (x) => {
        x.fillStyle = '#fff'; x.beginPath(); x.arc(6, 8, 3.6, 0, 7); x.fill(); x.fillStyle = INK; x.beginPath(); x.arc(6, 8, 2.2, 0, 7); x.fill();
        halo(x, e, 13, 8, fe, INK, 'left', 2.8); halo(x, t, 13, 19.5, f, '#4a3a2a', 'left', 2.6);
      }), { ax: 6 / w, ay: 8 / h });
    });
  }
  function spNav(n) {
    return sprite('n|' + n.id, () => {
      const f = '700 10px ' + FONT, t = n.id + ' ' + n.f.toFixed(n.f * 100 % 10 ? 2 : 1), w = measure(t, f) + 26, h = 18;
      return Object.assign(mk(w, h, (x) => {
        x.strokeStyle = '#fff'; x.lineWidth = 3.4; hex(x, 8, 9, 6); x.stroke(); x.strokeStyle = BLUE; x.lineWidth = 1.5; hex(x, 8, 9, 6); x.stroke();
        x.fillStyle = BLUE; x.beginPath(); x.arc(8, 9, 1.4, 0, 7); x.fill();
        halo(x, t, 18, 9.5, f, BLUE, 'left', 2.6);
      }), { ax: 8 / w, ay: 0.5 });
    });
  }
  function hex(x, cx, cy, r) { x.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; x[i ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a)); } x.closePath(); }

  function featSprite(f, near) {
    const L = f.label, col = CLS_COL[f.c];
    if (L.frac) return spFrac(L.frac[0], L.frac[1], col, near ? L.sub : '');
    if (L.box) return spBox(L.box, col, near ? L.sub : '');
    return spText(L.text, col, /^(P|R|FFZ)$/.test(f.c) ? 11.5 : 10.5, near ? L.sub : '', 700);
  }
  const FEAT_PRI = { B: 90, C: 88, D: 80, P: 72, FFZ: 72, R: 64, SFRA: 60, MOA: 50, A: 48, SATR: 40, MODEC: 30, E: 18 };
  const FEAT_RNG = { B: 150e3, C: 150e3, D: 80e3, P: 170e3, FFZ: 170e3, R: 170e3, SFRA: 170e3, MOA: 190e3, A: 90e3, SATR: 70e3, MODEC: 120e3, E: 30e3 };
  const LAKE = [[13, 420e3, 62], [11, 150e3, 40], [10, 62e3, 26]];   // Great Lakes, bays, rivers and inland lakes: size, range, priority

  /* Labels over the 3D view. ctx is scaled to CSS pixels. */
  H.drawLabels = (ctx, w, h, dpr, ac, rangeK) => {
    SPR = Math.min(Math.max(dpr, 1), 3);
    ctx.clearRect(0, 0, w, h);
    if (!H.showLabels) return;
    const Sc = SIM.scene, A = SIM.airspace, W = SIM.data.world, D = SIM.data, eyeZ = Sc.S.eye[2] / Sc.S.zs, list = [];
    const put = (x, y, z, pri, range, spr, k) => {
      const p = Sc.project(x, y, z, w, h);
      if (!p || p[2] > range * rangeK || p[0] < -60 || p[0] > w + 60 || p[1] < -30 || p[1] > h + 30) return;
      list.push({ x: p[0], y: p[1], d: p[2], pri, range: range * rangeK, spr, k: k || 1 });
    };
    const foc = A.focus ? [].concat(A.focus) : null;
    if (!H.gliding && !SIM.finder.near) for (const f of A.feats) {
      if (!A.show[f.st.layer] || (foc && !foc.includes(f) && f.c !== 'B')) continue;
      const g = D.ground(f.lab[0], f.lab[1]);
      let z;
      const lo = f.lo[1] === 'MSL' ? f.lo[0] * FT : null, hi = Math.min(f.hi[0], 18000) * FT;
      if (/^(D|P|SFRA|FFZ)$/.test(f.c)) z = f.hi[1] === 'AGL' ? g + hi : hi;
      else if (f.c === 'E' || f.c === 'MODEC') z = g + 250;
      else if (lo !== null) z = eyeZ > hi + 30 ? hi : lo;
      else z = eyeZ > hi + 30 ? hi : Math.min(g + 450, hi);
      const dx = f.lab[0] - Sc.S.eye[0], dy = f.lab[1] - Sc.S.eye[1], near = dx * dx + dy * dy < 30e3 * 30e3 * rangeK * rangeK;
      put(f.lab[0], f.lab[1], z, foc && foc.includes(f) ? 99 : FEAT_PRI[f.c], FEAT_RNG[f.c], () => featSprite(f, near));
    }
    if (A.show.SFRA && !H.gliding) for (const c of A.corridors) put(c.mx, c.my, 10500 * FT, 74, 110e3, () => spText(c.n.toUpperCase(), GREEN, 11, 'GA: NB 11,500 or 13,500 \u00b7 SB 10,500 or 12,500', 700));
    if (H.show.airports && !H.gliding) for (const a of W.airports) {
      const dx = a.x - Sc.S.eye[0], dy = a.y - Sc.S.eye[1], d2 = dx * dx + dy * dy, det = d2 < 26e3 * 26e3 * rangeK * rangeK;
      put(a.x, a.y, a.el * FT + 6, a.twr ? 76 : a.L > 5500 ? 54 : 44, a.twr ? 110e3 : a.L > 5500 ? 60e3 : 38e3, () => spAirport(a, det));
    }
    if (H.show.terrain) {
      for (const p of W.peaks) put(p.x, p.y, p.el * FT, 36, 85e3, () => spPeak(p));
      for (const l of W.lakes) { const q = LAKE[l.k]; put(l.x, l.y, D.ground(l.x, l.y) + 10, q[2], q[1], () => spText(l.n.toUpperCase(), WATER, q[0], '', l.k ? 400 : 700, true)); }
      for (const m of W.marks) put(m.x, m.y, D.ground(m.x, m.y) + m.h * FT * 1.1 + 6, 48, 34e3, () => spText(m.n, '#4a3a2a', 10.5, '', 700));
    }
    if (H.show.places) for (const p of W.places) put(p.x, p.y, D.ground(p.x, p.y) + 20, p.k === 0 ? 86 : p.k === 1 ? 58 : 28, p.k === 0 ? 210e3 : p.k === 1 ? 110e3 : 46e3, () => spText(p.n.toUpperCase(), INK, p.k === 0 ? 13 : p.k === 1 ? 11 : 10, '', p.k === 2 ? 400 : 700));
    if (H.show.navaids && !H.gliding) for (const n of W.navaids) put(n.x, n.y, D.ground(n.x, n.y) + 15, 24, 60e3, () => spNav(n));
    if (!H.gliding) SIM.finder.pin(put, (n) => spPin(n)); if (H.show.streets && !H.gliding) SIM.streets.labels(put, (n) => spSign(n), (n) => spText(n, '#3b2a5c', 10, '', 700));
    list.sort((p, q) => q.pri - p.pri || p.d - q.d); if (sprites.size > 900) sprites.clear();
    const placed = H.avoid ? H.avoid.slice() : [];
    let n = 0;
    for (const l of list) {
      if (n >= 54) break;
      const s = l.spr(), k = clamp(1.12 - 0.5 * l.d / l.range, 0.72, 1.1), sw = s.w * k, sh = s.h * k;
      const x0 = l.x - s.ax * sw, y0 = l.y - s.ay * sh;
      if (x0 < 1 || x0 + sw > w - 1) continue;
      let hit = false;
      for (const r of placed) if (x0 < r[2] && x0 + sw > r[0] && y0 < r[3] && y0 + sh > r[1]) { hit = true; break; }
      if (hit) continue;
      placed.push([x0 - 2, y0 - 1, x0 + sw + 2, y0 + sh + 1]);
      ctx.globalAlpha = 1 - sstep(0.72 * l.range, l.range, l.d);
      ctx.drawImage(s.c, x0, y0, sw, sh);
      n++;
    }
    ctx.globalAlpha = 1;
  };
  H.show = { airports: true, terrain: true, places: true, navaids: true, obst: true, streets: true };

  /* ---------------- shaded-relief chart image for the moving map ---------------- */
  function tintJS(ft) {
    const st = SIM.here.look.map.tint;
    let i = st.length - 1;
    while (i > 0 && ft < st[i][0]) i--;
    return st[i];
  }
  H.buildMapImage = () => {
    const D = SIM.data, b = D.base, k = 2, w = b.w / k, h = b.h / k, c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d'), im = x.createImageData(w, h), px = im.data, Hh = b.H, L = D.land;
    for (let j = 0; j < h; j++) {
      const sj = b.h - 1 - j * k;
      for (let i = 0; i < w; i++) {
        const si = i * k, idx = sj * b.w + si, e = Hh[idx], t = tintJS(e / FT);
        const dx = Hh[Math.min(idx + 2, sj * b.w + b.w - 1)] - Hh[Math.max(idx - 2, sj * b.w)], dy = Hh[Math.min(sj + 2, b.h - 1) * b.w + si] - Hh[Math.max(sj - 2, 0) * b.w + si];
        const sh = clamp(1 + (dx - dy) / 1400 * SIM.here.look.map.relief, 0.66, 1.21);
        let r = t[1] * sh, g = t[2] * sh, bl = t[3] * sh;
        const li = clamp(Math.floor((b.x0 + (si + 1) * b.cell - L.x0) / L.cell), 0, L.w - 1), lj = clamp(Math.floor((b.y0 + (sj + 0.5) * b.cell - L.y0) / L.cell), 0, L.h - 1), lk = (lj * L.w + li) * 4, u = L.px[lk] / 255, wa = L.px[lk + 3];
        if (u > 0.3) { const a = Math.min(1, (u - 0.3) * 2.5) * 0.6; r += (252 - r) * a; g += (232 - g) * a; bl += (110 - bl) * a; }
        if (wa > 128) { r = 158; g = 204; bl = 238; }
        const o = (j * w + i) * 4; px[o] = r; px[o + 1] = g; px[o + 2] = bl; px[o + 3] = 255;
      }
    }
    x.putImageData(im, 0, 0);
    H.mapImage = c;
    H.mapRect = [b.x0, b.y0, b.x0 + b.w * b.cell, b.y0 + b.h * b.cell];
  };

  /* Chart drawing shared by the mini map and the full chart. view: {cx, cy, s} with s = CSS px per metre. */
  H.drawMap = (ctx, w, h, view, ac, o) => {
    const A = SIM.airspace, W = SIM.data.world, s = view.s, X = (x) => w / 2 + (x - view.cx) * s, Y = (y) => h / 2 - (y - view.cy) * s;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    ctx.fillStyle = '#dfe6ee'; ctx.fillRect(0, 0, w, h);
    const r = H.mapRect;
    if (H.mapImage) { ctx.imageSmoothingEnabled = true; ctx.drawImage(H.mapImage, X(r[0]), Y(r[3]), (r[2] - r[0]) * s, (r[3] - r[1]) * s); ctx.beginPath(); ctx.rect(X(r[0]), Y(r[3]), (r[2] - r[0]) * s, (r[3] - r[1]) * s); ctx.clip(); }
    const x0 = view.cx - w / 2 / s, x1 = view.cx + w / 2 / s, y0 = view.cy - h / 2 / s, y1 = view.cy + h / 2 / s;
    const path = (flat, close) => { ctx.beginPath(); for (let i = 0; i < flat.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](X(flat[i]), Y(flat[i + 1])); if (close) ctx.closePath(); };
    const mpp = 1 / s;   // metres per pixel
    ctx.lineJoin = 'round';
    if (mpp < 900) {
      ctx.strokeStyle = 'rgba(40,110,200,0.75)'; ctx.lineWidth = 1;
      for (const rv of W.rivers) { path(rv.p); ctx.stroke(); }
      for (const rd of W.roads) { if (rd.c === 1 && mpp > 260) continue; ctx.strokeStyle = rd.c ? 'rgba(90,70,70,0.45)' : 'rgba(84,60,64,0.85)'; ctx.lineWidth = rd.c ? 0.7 : 1.3; path(rd.p); ctx.stroke(); }
    }
    ctx.strokeStyle = 'rgba(60,64,80,0.7)'; ctx.lineWidth = 1; ctx.setLineDash([7, 3]);
    for (const b of W.borders) { path(b.p); ctx.stroke(); }
    ctx.setLineDash([]);
    // airspace
    // Class E from 700 ft: the chart's magenta shading, sharp at the edge and fading inward
    if (A.show.E && mpp < 420) for (const e of A.e7) {
      const b = e.bb; if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) continue; if (e.hole === undefined) { const g = e.rings[0], n = g.length; let cx = 0, cy = 0; e.hole = false; for (let k = 0; k < n && !e.hole; k += Math.max(2, (n >> 4) & ~1)) { cx = g[k] * 0.98 + (b[0] + b[2]) * 0.01; cy = g[k + 1] * 0.98 + (b[1] + b[3]) * 0.01; if (A.inside(e, cx, cy)) { e.hole = A.eFloor(cx, cy) === 1200; break; } } }
      ctx.save(); ctx.beginPath(); const g = e.rings[0]; if (e.hole) ctx.rect(-9, -9, w + 18, h + 18); for (let i = 0; i < g.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](X(g[i]), Y(g[i + 1])); ctx.closePath(); ctx.clip('evenodd'); ctx.beginPath(); for (let i = 0; i < g.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](X(g[i]), Y(g[i + 1])); ctx.closePath(); ctx.strokeStyle = MAG; for (const [lw, al] of [[15, 0.07], [10, 0.09], [5.5, 0.13], [2.2, 0.20]]) { ctx.globalAlpha = al; ctx.lineWidth = lw; ctx.stroke(); } ctx.restore();
    }
    if (A.show.PARK && mpp < 700) { ctx.strokeStyle = BLUE; ctx.lineWidth = 1.2; ctx.setLineDash([2, 3]); for (const q of W.parks) { path(q.p, true); ctx.stroke(); } ctx.setLineDash([]); }
    const order = ['MOA', 'A', 'SATR', 'MODEC', 'E', 'SFRA', 'R', 'P', 'FFZ', 'D', 'C', 'B'], solid = (c) => c === 'P' || c === 'FFZ';
    for (const cls of order) for (const f of A.feats) {
      if (f.c !== cls || !A.show[f.st.layer]) continue;
      const b = f.bb; if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) continue;
      const col = CLS_COL[cls];
      ctx.beginPath();
      for (const rg of f.rings) { for (let i = 0; i < rg.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](X(rg[i]), Y(rg[i + 1])); ctx.closePath(); }
      if (cls === 'B' || cls === 'C' || solid(cls)) { ctx.globalAlpha = solid(cls) ? 0.18 : 0.07; ctx.fillStyle = col; ctx.fill('evenodd'); ctx.globalAlpha = 1; }
      ctx.strokeStyle = col; ctx.lineWidth = cls === 'B' || cls === 'C' ? 1.7 : cls === 'MODEC' ? 0.8 : 1.1;
      ctx.setLineDash(f.st.dash ? [4, 3] : f.st.hatch && cls !== 'FFZ' ? [1.5, 2] : []);
      if (f.st.hatch && cls !== 'FFZ') ctx.lineWidth = 2.4;
      ctx.stroke(); ctx.setLineDash([]);
    }
    if (A.show.SFRA && W.sfra) { ctx.strokeStyle = BLUE; ctx.lineWidth = 1.6; ctx.setLineDash([8, 2, 2, 2]); path(W.sfra); ctx.stroke(); ctx.setLineDash([]); ctx.strokeStyle = GREEN; ctx.lineWidth = 2; for (const c of A.corridors) { path(c.p); ctx.stroke(); } }
    // obstructions, as the chart shows them: a tent with a dot, a taller one from 1,000 ft, a little rotor for a wind turbine
    const mastTops = []; if (mpp < 110 && H.show.obst) {
      ctx.lineWidth = 1.1; for (const k of ['W', 'T', 'S']) { const O = W.obst[k]; ctx.strokeStyle = BLUE; ctx.fillStyle = BLUE; ctx.beginPath(); for (let i = 0; i < O.length; i += 3) { const ox = O[i], oy = O[i + 1], hh = O[i + 2]; if (ox < x0 || ox > x1 || oy < y0 || oy > y1 || (mpp > 45 && hh < 400 && k !== 'W')) continue; const a = X(ox), b = Y(oy); if (k === 'W') { if (mpp > 70 && (i / 3) % 2) continue; ctx.moveTo(a, b); ctx.lineTo(a, b - 4); ctx.moveTo(a - 2.6, b - 2.8); ctx.lineTo(a, b - 4); ctx.lineTo(a + 2.6, b - 2.8); ctx.moveTo(a, b - 4); ctx.lineTo(a, b - 7); } else { const t = hh >= 1000 ? 10 : 6; ctx.moveTo(a - 2.8, b + 1); ctx.lineTo(a, b - t); ctx.lineTo(a + 2.8, b + 1); ctx.rect(a - 0.5, b - 0.5, 1, 1); if (o.labels && (hh >= 700 || mpp < 24)) mastTops.push([ox, oy, hh, a, b]); } } ctx.stroke(); }
    }
    // labels
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    const txt = (t, x, y, f, col) => { ctx.font = f; ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); };
    // Labels are collected first and placed by priority so that crowded areas stay readable.
    const cands = [], F95 = '700 9.5px ' + FONT;
    const tw = (t, f) => { ctx.font = f; return ctx.measureText(t).width; };
    const cand = (pri, bx, by, bw, bh, draw) => cands.push({ pri, b: [bx, by, bx + bw, by + bh], draw });
    if (o.labels) for (const f of A.feats) {
      if (!A.show[f.st.layer] || f.lab[0] < x0 || f.lab[0] > x1 || f.lab[1] < y0 || f.lab[1] > y1) continue;
      const rpx = f.lab[2] * s, L = f.label, col = CLS_COL[f.c], lx = X(f.lab[0]), ly = Y(f.lab[1]);
      if (L.frac && rpx > 11) {
        const fs = clamp(rpx * 0.55, 8.5, 13), ff = '700 ' + fs + 'px ' + FONT, bw = Math.max(tw(L.frac[0], ff), tw(L.frac[1], ff)) + 4;
        cand(f.c === 'B' ? 90 : 88, lx - bw / 2, ly - fs * 1.25, bw, fs * 2.5, () => { ctx.textAlign = 'center'; txt(L.frac[0], lx, ly - fs * 0.62, ff, col); txt(L.frac[1], lx, ly + fs * 0.62, ff, col); ctx.fillStyle = col; ctx.fillRect(lx - fs * 0.9, ly - 0.6, fs * 1.8, 1.2); });
      } else if (L.box && rpx > 9) {
        const t = '[' + L.box + ']', oy = Math.min(rpx * 0.55, 12), bw = tw(t, F95) + 4;
        cand(70, lx - bw / 2, ly + oy - 6, bw, 12, () => { ctx.textAlign = 'center'; txt(t, lx, ly + oy, F95, col); });
      } else if (L.text && rpx > 26 && f.c !== 'E' && f.c !== 'MODEC') {
        const bw = tw(L.text, F95) + 4;
        cand(solid(f.c) ? 62 : f.c === 'R' ? 58 : f.c === 'SFRA' ? 52 : 42, lx - bw / 2, ly - 6, bw, 12, () => { ctx.textAlign = 'center'; txt(L.text, lx, ly, F95, col); });
      }
    }
    for (const [ox, oy, hh, a, b] of mastTops) { const top = String(Math.round(SIM.data.ground(ox, oy) / FT + hh)), ag = '(' + hh + ')', bw = Math.max(tw(top, F95), tw(ag, F95)) + 2; cand(28 + hh / 100, a + 4, b - 10, bw, 20, () => { ctx.textAlign = 'left'; txt(top, a + 5, b - 5, F95, BLUE); txt(ag, a + 5, b + 5, '400 9px ' + FONT, BLUE); }); }
    // airports
    for (const a of W.airports) {
      if (a.x < x0 || a.x > x1 || a.y < y0 || a.y > y1) continue;
      const big = a.twr || a.L > 5500;
      if (!big && mpp > 420) continue;
      if (mpp < 60) { ctx.strokeStyle = '#333'; ctx.lineWidth = Math.max(1.5, 45 * s); for (const rw of a.rw) { ctx.beginPath(); ctx.moveTo(X(rw.p[0]), Y(rw.p[1])); ctx.lineTo(X(rw.p[2]), Y(rw.p[3])); ctx.stroke(); } }
      drawAptSymbol(ctx, X(a.x), Y(a.y), a, mpp > 300 ? 3.4 : 5);
      if (o.labels && (mpp < 260 || (a.twr && mpp < 520))) { const ax = X(a.x) + 7, ay = Y(a.y) - 6, col = a.twr ? BLUE : MAG; cand(a.twr ? 80 : 50, ax, ay - 6, tw(a.id, F95) + 3, 12, () => { ctx.textAlign = 'left'; txt(a.id, ax, ay, F95, col); }); }
    }
    if (o.labels && o.places !== false && mpp < 700) for (const p of W.places) {
      if (p.k > (mpp < 250 ? 2 : mpp < 450 ? 1 : 0) || p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      const t = p.n.toUpperCase(), ff = (p.k === 0 ? '700 11px ' : '400 9.5px ') + FONT, bw = tw(t, ff) + 4, px = X(p.x), py = Y(p.y) + 9;
      cand(p.k === 0 ? 76 : p.k === 1 ? 46 : 30, px - bw / 2, py - 6, bw, 12, () => { ctx.textAlign = 'center'; txt(t, px, py, ff, INK); });
    }
    if (o.labels && o.places !== false) for (const l of W.lakes) { if (l.x < x0 || l.x > x1 || l.y < y0 || l.y > y1 || mpp > [1600, 520, 160][l.k]) continue; const t = l.n.toUpperCase(), ff = 'italic ' + (l.k ? '400 9.5px ' : '700 11px ') + FONT, bw = tw(t, ff) + 4, px = X(l.x), py = Y(l.y); cand([60, 34, 24][l.k], px - bw / 2, py - 6, bw, 12, () => { ctx.textAlign = 'center'; txt(t, px, py, ff, WATER); }); }
    cands.sort((p, q) => q.pri - p.pri);
    const used = [];
    for (const c of cands) {
      const b = c.b;
      if (used.some((r) => b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1])) continue;
      used.push(b); c.draw();
    }
    ctx.textAlign = 'center';
    // own aircraft: a two-minute track line and a chart-style aircraft symbol
    if (ac) {
      const ax = X(ac.x), ay = Y(ac.y), psi = ac.psi, len = ac.V * 120 * s;
      ctx.strokeStyle = 'rgba(20,33,58,0.85)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.sin(psi) * len, ay - Math.cos(psi) * len); ctx.stroke(); ctx.setLineDash([]);
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(psi);
      const k = o.acSize || 1;
      ctx.beginPath(); ctx.moveTo(0, -9 * k); ctx.lineTo(1.8 * k, -3 * k); ctx.lineTo(8.5 * k, 1.5 * k); ctx.lineTo(8.5 * k, 3.4 * k); ctx.lineTo(1.6 * k, 2 * k); ctx.lineTo(1.2 * k, 6.5 * k); ctx.lineTo(3.4 * k, 8.2 * k); ctx.lineTo(3.4 * k, 9.4 * k); ctx.lineTo(0, 8.6 * k);
      ctx.lineTo(-3.4 * k, 9.4 * k); ctx.lineTo(-3.4 * k, 8.2 * k); ctx.lineTo(-1.2 * k, 6.5 * k); ctx.lineTo(-1.6 * k, 2 * k); ctx.lineTo(-8.5 * k, 3.4 * k); ctx.lineTo(-8.5 * k, 1.5 * k); ctx.lineTo(-1.8 * k, -3 * k); ctx.closePath();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = INK; ctx.fill();
      ctx.restore();
    }
    // scale bar
    if (o.scale) {
      const cand = [1, 2, 5, 10, 20, 50, 100], nm = cand.find((c) => c * NM * s > 44) || 100, bw = nm * NM * s;
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(8, h - 22, bw + 12, 16);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(14, h - 14); ctx.lineTo(14, h - 10); ctx.lineTo(14 + bw, h - 10); ctx.lineTo(14 + bw, h - 14); ctx.stroke();
      ctx.font = '400 9px ' + FONT; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(nm + ' NM', 14 + bw / 2, h - 16);
    }
    ctx.restore();
  };

  /* ---------------- profile strip: terrain and airspace ahead on the present track ---------------- */
  const PF = { n: 72, rangeNm: 24 };
  H.drawProfile = (ctx, w, h, ac, aw) => {
    const A = SIM.airspace, D = SIM.data, n = PF.n, R = PF.rangeNm * NM, sx = Math.sin(ac.psi), sy = Math.cos(ac.psi);
    const L = 34, B = 14, T = 4, pw = w - L - 6, ph = h - B - T, altFt = ac.z / FT;
    ctx.clearRect(0, 0, w, h);
    const cols = [];
    let gMin = 1e9, gMax = -1e9;
    for (let i = 0; i <= n; i++) {
      const d = R * i / n, x = ac.x + sx * d, y = ac.y + sy * d, g = D.ground(x, y) / FT;
      gMin = Math.min(gMin, g); gMax = Math.max(gMax, g);
      cols.push({ g, st: D.inBounds(x, y) ? A.stackAt(x, y, g) : [], w: D.landAt(x, y, 3) > 0.502 });
    }
    let top = Math.max(altFt + 2500, gMax + 2500, 9500), bot = Math.max(0, Math.floor((Math.min(gMin, altFt) - 700) / 1000) * 1000);
    for (const c of cols) for (const s of c.st) if ((s.f.c === 'B' || s.f.c === 'C' || s.f.c === 'D') && s.hiRaw + 800 > top && s.hiRaw < altFt + 9000) top = s.hiRaw + 800;
    top = Math.min(Math.ceil(top / 1000) * 1000, 19000);
    const X = (i) => L + pw * i / n, Yf = (ft) => T + ph * (1 - (clamp(ft, bot, top) - bot) / (top - bot));
    ctx.fillStyle = '#f8fbff'; ctx.fillRect(L, T, pw, ph);
    // altitude grid
    const stepFt = top - bot > 9000 ? 2000 : 1000;
    ctx.font = '400 9px ' + MONO; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let ft = Math.ceil(bot / stepFt) * stepFt; ft <= top; ft += stepFt) {
      ctx.strokeStyle = 'rgba(20,33,58,0.10)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, Yf(ft) + 0.5); ctx.lineTo(L + pw, Yf(ft) + 0.5); ctx.stroke();
      ctx.fillStyle = 'rgba(20,33,58,0.7)'; ctx.fillText(ft >= 18000 ? 'FL180' : String(ft / 1000) + (ft % 1000 ? '' : 'k'), L - 4, Yf(ft));
    }
    // airspace columns
    const layerOrder = { MOA: 0, A: 0, SATR: 1, E: 1, SFRA: 2, R: 3, P: 4, FFZ: 4, D: 5, C: 6, B: 7 };
    const runs = new Map();
    for (let i = 0; i < n; i++) {
      const st = cols[i].st.filter((s) => A.show[s.f.st.layer] && s.f.c !== 'MODEC').sort((p, q) => layerOrder[p.f.c] - layerOrder[q.f.c]);
      for (const s of st) {
        const lo = Math.max(s.lo, cols[i].g), hi = Math.min(s.hiRaw, 18000);
        if (hi <= bot || lo >= top || hi <= lo) continue;
        const col = CLS_COL[s.f.c], y1 = Yf(hi), y0 = Yf(lo), x = X(i), xw = pw / n + 0.6;
        ctx.globalAlpha = s.f.c === 'B' || s.f.c === 'C' ? 0.30 : s.f.c === 'D' || s.f.c === 'P' || s.f.c === 'FFZ' ? 0.26 : s.f.c === 'E' ? 0.10 : 0.13;
        ctx.fillStyle = col; ctx.fillRect(x, y1, xw, y0 - y1);
        ctx.globalAlpha = 0.9; ctx.fillRect(x, y1 - 0.6, xw, 1.2); if (lo > cols[i].g + 5) ctx.fillRect(x, y0 - 0.6, xw, 1.2);
        const r = runs.get(s.f) || { i0: i, i1: i, lo, hi, f: s.f }; r.i1 = i; r.lo = lo; r.hi = hi; runs.set(s.f, r);
      }
    }
    ctx.globalAlpha = 1;
    // terrain
    ctx.beginPath(); ctx.moveTo(L, T + ph);
    for (let i = 0; i <= n; i++) ctx.lineTo(X(i), Yf(cols[i].g));
    ctx.lineTo(L + pw, T + ph); ctx.closePath(); ctx.fillStyle = SIM.here.look.map.ground[0]; ctx.fill(); ctx.fillStyle = '#5f9ccb'; for (let i = 0; i < n; i++) if (cols[i].w) ctx.fillRect(X(i) - 0.3, Yf(cols[i].g), pw / n + 0.6, T + ph - Yf(cols[i].g));   // blue where the track is over water
    ctx.beginPath(); for (let i = 0; i <= n; i++) ctx[i ? 'lineTo' : 'moveTo'](X(i), Yf(cols[i].g)); ctx.strokeStyle = SIM.here.look.map.ground[1]; ctx.lineWidth = 1.2; ctx.stroke();
    // block labels
    ctx.textAlign = 'center'; ctx.font = '700 9.5px ' + FONT;
    const done = [];
    for (const r of [...runs.values()].sort((p, q) => layerOrder[q.f.c] - layerOrder[p.f.c])) {
      const wpx = X(r.i1 + 1) - X(r.i0), hpx = Yf(r.lo) - Yf(r.hi);
      if (wpx < 30 || hpx < 11) continue;
      const f = r.f, t = f.c === 'B' || f.c === 'C' ? f.c + ' ' + f.label.frac.join('/') : f.c === 'D' ? 'D [' + f.label.box + ']' : f.c === 'E' ? 'E sfc' : f.c === 'SFRA' ? 'SFRA min' : f.c === 'FFZ' || f.c === 'SATR' ? f.c : f.n.replace(' MOA', '');
      const tw = ctx.measureText(t).width, lx = (X(r.i0) + X(r.i1 + 1)) / 2, ly = Yf(r.hi) + Math.min(hpx / 2, 9);
      if (tw > wpx - 4 || done.some((b) => lx - tw / 2 < b[2] && lx + tw / 2 > b[0] && ly - 6 < b[3] && ly + 6 > b[1])) continue;
      done.push([lx - tw / 2 - 3, ly - 6, lx + tw / 2 + 3, ly + 6]);
      ctx.fillStyle = CLS_COL[f.c]; ctx.fillText(t, lx, ly);
    }
    // distance ticks
    ctx.font = '400 9px ' + MONO; ctx.fillStyle = 'rgba(20,33,58,0.7)'; ctx.textBaseline = 'alphabetic';
    for (let nm = 0; nm <= PF.rangeNm; nm += 6) { const x = L + pw * nm / PF.rangeNm; ctx.textAlign = nm === 0 ? 'left' : nm === PF.rangeNm ? 'right' : 'center'; ctx.fillText(nm === 0 ? 'NM' : String(nm), x, h - 3); ctx.fillRect(x - 0.5, T + ph, 1, 3); }
    // VFR cruising altitude ticks for the present magnetic course
    if (aw) { const cr = SIM.aware.cruise(aw.magCourse); ctx.fillStyle = '#0a8fb8'; for (let ft = 3500; ft < top; ft += 1000) if (ft > bot && cr.ok(ft)) ctx.fillRect(L, Yf(ft) - 1, 5, 2); }
    // flight path: where the present vertical speed takes you
    const y0 = Yf(altFt), dz = Math.tan(ac.gamma) * R / FT;
    ctx.strokeStyle = '#111a2e'; ctx.lineWidth = 1.3; ctx.setLineDash([5, 3]); ctx.beginPath(); ctx.moveTo(L + 6, y0); ctx.lineTo(L + pw, T + ph * (1 - (altFt + dz - bot) / (top - bot))); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#111a2e'; ctx.beginPath(); ctx.moveTo(L + 9, y0); ctx.lineTo(L - 1, y0 - 4.5); ctx.lineTo(L + 1.5, y0); ctx.lineTo(L - 1, y0 + 4.5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,33,58,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(L + 0.5, T + 0.5, pw - 1, ph - 1);
  };

  /* ---------------- heading tape ---------------- */
  H.drawHdg = (ctx, w, h, hdg, sel) => {
    ctx.clearRect(0, 0, w, h);
    const ppd = w / 70, cx = w / 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = '700 9.5px ' + MONO;
    for (let d = Math.floor((hdg - 40) / 5) * 5; d <= hdg + 40; d += 5) {
      const x = cx + (d - hdg) * ppd, m = wrap360(d), major = m % 10 === 0;
      ctx.fillStyle = 'rgba(255,255,255,' + (major ? 0.85 : 0.45) + ')'; ctx.fillRect(x - 0.5, h - (major ? 7 : 4), 1, major ? 7 : 4);
      if (m % 30 === 0) { const t = m === 0 ? 'N' : m === 90 ? 'E' : m === 180 ? 'S' : m === 270 ? 'W' : String(m / 10).padStart(2, '0'); ctx.fillStyle = m % 90 === 0 ? '#ffd166' : '#fff'; ctx.fillText(t, x, h - 9); }
    }
    if (sel !== null && sel !== undefined) { const x = clamp(cx + wrap180(sel - hdg) * ppd, 4, w - 4); ctx.fillStyle = '#39d0ff'; ctx.beginPath(); ctx.moveTo(x - 5, h); ctx.lineTo(x - 5, h - 5); ctx.lineTo(x, h - 2); ctx.lineTo(x + 5, h - 5); ctx.lineTo(x + 5, h); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(cx, h - 8); ctx.lineTo(cx - 4, h - 14); ctx.lineTo(cx + 4, h - 14); ctx.closePath(); ctx.fill();
  };
  return H;
})();
