'use strict';
/* From a building's outline on the map to walls and a roof. Only arithmetic in here, no page and no graphics, so that it can run in a
   worker: SIM.homes sends it one square of the map at a time and gets back arrays ready for the graphics card.
   The outline, its use and (in most of Arizona) its height and address are real. What the map does not say, such as the pitch of the
   roof, brick or siding, one storey or two, is a guess that suits the state, the size and the neighbors. */
SIM.outline = function () {
  const O = {}, D2R = Math.PI / 180, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const hash = (a, b, c) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  O.STRIDE = 28; O.PSTRIDE = 24;
  /* What the walls are made of (low bits), and flags. */
  O.K = { SIDING: 0, BRICK: 1, STUCCO: 2, METAL: 3, SHOP: 4, OFFICE: 5, PLAIN: 6, FLAT: 8, TILE: 16, MAIN: 32, GARAGE: 64, SHED: 128 };
  const K = O.K;

  /* The state's Lambert projection, same as SIM.proj. */
  O.projector = (p) => (lon, lat) => { const phi = lat * D2R, s = Math.sin(phi), t = Math.tan(Math.PI / 4 - phi / 2) / Math.pow((1 - p.e * s) / (1 + p.e * s), p.e / 2), rho = p.a * p.F * Math.pow(t, p.n), th = p.n * (lon - p.lon0) * D2R; return [rho * Math.sin(th), p.rho0 - rho * Math.cos(th)]; };

  /* ---------------- outlines ---------------- */
  /* Drop repeated and in-between corners; return them counter-clockwise. */
  function clean(r) {
    let q = []; for (const p of r) { const l = q[q.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.25) q.push(p); } while (q.length > 1 && Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) < 0.25) q.pop();
    for (let i = 0; i < q.length && q.length > 3;) { const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy) || 1e-6; if (Math.abs((b[0] - a[0]) * dy - (b[1] - a[1]) * dx) / l < 0.18) q.splice(i, 1); else i++; }
    return area(q) < 0 ? q.reverse() : q;
  }
  const area = (q) => { let a = 0; for (let i = 0; i < q.length; i++) { const p = q[i], r = q[(i + 1) % q.length]; a += p[0] * r[1] - r[0] * p[1]; } return a / 2; };
  const middle = (q) => { let a = 0, x = 0, y = 0; for (let i = 0; i < q.length; i++) { const p = q[i], r = q[(i + 1) % q.length], k = p[0] * r[1] - r[0] * p[1]; a += k; x += (p[0] + r[0]) * k; y += (p[1] + r[1]) * k; } return Math.abs(a) > 1e-6 ? [x / (3 * a), y / (3 * a)] : q[0]; };
  const inside = (q, x, y) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  O.inside = inside;
  /* The direction most walls run in, and how strictly they keep to it (1: every corner is square). */
  const axis = (q) => { let x = 0, y = 0, L = 0; for (let i = 0; i < q.length; i++) { const p = q[i], r = q[(i + 1) % q.length], d = Math.hypot(r[0] - p[0], r[1] - p[1]), h = Math.atan2(r[1] - p[1], r[0] - p[0]) * 4; x += Math.cos(h) * d; y += Math.sin(h) * d; L += d; } return [Math.atan2(y, x) / 4, Math.hypot(x, y) / (L || 1)]; };
  const lines = (v) => { const s = v.slice().sort((a, b) => a - b), o = []; let g = [s[0]]; for (let i = 1; i < s.length; i++) if (s[i] - g[g.length - 1] < 0.55 && s[i] - g[0] < 1.1) g.push(s[i]); else { o.push(g.reduce((a, b) => a + b, 0) / g.length); g = [s[i]]; } o.push(g.reduce((a, b) => a + b, 0) / g.length); return o; };

  /* Cover a square-cornered outline with a few overlapping rectangles, the largest first. A roof of the same pitch on each of them meets
     the others in valleys, the way a carpenter would build it. An outline with slanted or rounded walls is covered on a grid of about
     that many metres instead. */
  function blocks(q, grid) {
    const even = (v) => { const a = Math.min(...v), b = Math.max(...v), n = clamp(Math.round((b - a) / grid), 2, 26); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); }, cut = grid ? even : lines;
    const X = cut(q.map((p) => p[0])), Y = cut(q.map((p) => p[1])), nx = X.length - 1, ny = Y.length - 1, most = grid ? 26 : 13; if (nx < 1 || ny < 1 || nx > most || ny > most) return null;
    const inn = new Uint8Array(nx * ny), got = new Uint8Array(nx * ny); let total = 0, left = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (inside(q, (X[i] + X[i + 1]) / 2, (Y[j] + Y[j + 1]) / 2)) { inn[j * nx + i] = 1; total += (X[i + 1] - X[i]) * (Y[j + 1] - Y[j]); } left = total;
    const R = [], W = nx + 1, out = new Int32Array(W * (ny + 1)), fresh = new Float64Array(W * (ny + 1));
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out[(j + 1) * W + i + 1] = out[j * W + i + 1] + out[(j + 1) * W + i] - out[j * W + i] + (inn[j * nx + i] ? 0 : 1);
    while (left > Math.max(5, total * (grid ? 0.10 : 0.04)) && R.length < (grid ? 5 : 6)) {
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) fresh[(j + 1) * W + i + 1] = fresh[j * W + i + 1] + fresh[(j + 1) * W + i] - fresh[j * W + i] + (inn[j * nx + i] && !got[j * nx + i] ? (X[i + 1] - X[i]) * (Y[j + 1] - Y[j]) : 0);
      let b = null; for (let j0 = 0; j0 < ny; j0++) for (let j1 = j0 + 1; j1 <= ny; j1++) for (let i0 = 0; i0 < nx; i0++) for (let i1 = i0 + 1; i1 <= nx; i1++) {
        if (out[j1 * W + i1] - out[j0 * W + i1] - out[j1 * W + i0] + out[j0 * W + i0]) break; const w = X[i1] - X[i0], h = Y[j1] - Y[j0]; if (Math.min(w, h) < (grid ? 2.4 : 1.5)) continue;
        const f = fresh[j1 * W + i1] - fresh[j0 * W + i1] - fresh[j1 * W + i0] + fresh[j0 * W + i0], s = f + w * h * 0.03; if (f > (grid && R.length ? Math.max(9, total * 0.07) : 2) && (!b || s > b.s)) b = { s, f, i0, i1, j0, j1 };
      }
      if (!b) break; left -= b.f; for (let j = b.j0; j < b.j1; j++) for (let i = b.i0; i < b.i1; i++) got[j * nx + i] = 1; R.push([X[b.i0], Y[b.j0], X[b.i1], Y[b.j1], b.f]);
    }
    return R.length && (!grid || left < total * 0.24) ? R : null;
  }
  O.blocks = blocks;

  /* Cut a polygon, with holes if it has any, into triangles. */
  function triangles(ring, holes) {
    let q = ring.slice(); for (const h0 of (holes || []).map((h) => (area(h) > 0 ? h.slice().reverse() : h)).sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])))) {   // join each courtyard to the outside with a slit
      let k = 0; h0.forEach((p, i) => { if (p[0] > h0[k][0]) k = i; }); const p = h0[k]; let b = null; for (let i = 0; i < q.length; i++) { const d = Math.hypot(q[i][0] - p[0], q[i][1] - p[1]); if (b && d >= b.d) continue; let ok = true; for (let j = 0; j < q.length && ok; j++) { const c = q[j], e = q[(j + 1) % q.length]; if (j !== i && (j + 1) % q.length !== i && cross(p, q[i], c, e)) ok = false; } if (ok) b = { d, i }; }
      if (b) q = q.slice(0, b.i + 1).concat(h0.slice(k), h0.slice(0, k + 1), q.slice(b.i));
    }
    const T = [], I = q.map((_, i) => i); let guard = I.length * I.length + 9;
    while (I.length > 3 && guard-- > 0) {
      let cut = -1, best = -1; for (let i = 0; i < I.length; i++) {
        const a = q[I[(i + I.length - 1) % I.length]], b = q[I[i]], c = q[I[(i + 1) % I.length]], k = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (k <= 1e-7) { if (Math.abs(k) <= 1e-7) { cut = i; best = 9; break; } continue; }
        let ok = true; for (const j of I) { const p = q[j]; if (p === a || p === b || p === c || (p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1])) continue; if (side(a, b, p) >= 0 && side(b, c, p) >= 0 && side(c, a, p) >= 0) { ok = false; break; } }
        if (ok) { const l = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1])), f = k / (l * l); if (f > best) { best = f; cut = i; } }   // the fattest ear first
      }
      if (cut < 0) break; if (best !== 9) T.push(q[I[(cut + I.length - 1) % I.length]], q[I[cut]], q[I[(cut + 1) % I.length]]); I.splice(cut, 1);
    }
    if (I.length === 3) T.push(q[I[0]], q[I[1]], q[I[2]]); return T;
  }
  const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), cross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
  O.triangles = triangles;

  /* ---------------- looks ---------------- */
  const LOOK = {
    mi: { side: ['#e6e3da', '#dcd6c6', '#cfc8b8', '#b9bec1', '#98a3aa', '#86917f', '#b39a80', '#7b8086', '#e9e6df', '#c4bba6'].map(rgb), brick: ['#6b5851', '#75635b', '#60504b', '#7c6c62', '#70655e', '#8b7f74', '#685a54', '#7f7772'].map(rgb), roof: ['#4b4b4d', '#59534d', '#675d53', '#3e4145', '#72675b', '#55514c', '#5e5b58'].map(rgb), shop: ['#c8c2b5', '#b3a28a', '#9c8d7d', '#d5d0c5', '#a8afb3', '#76645c', '#bfb299'].map(rgb), flat: ['#a9a7a1', '#c6c3ba', '#868480', '#d6d4cd'].map(rgb), metal: ['#b9bdbf', '#9fa9ae', '#c9c4b6', '#8f9698'].map(rgb), barn: ['#6e3f3a', '#c9c6bd', '#7c8287', '#7a4a42'].map(rgb) },
    az: { side: ['#d8c2a4', '#ccb08d', '#c39a76', '#dfd1ba', '#b89878', '#d4b699', '#c5a88a', '#e6dac6', '#bfa58a', '#cdbba2'].map(rgb), brick: ['#847064', '#917e70', '#80736a'].map(rgb), roof: ['#a5694e', '#b27f62', '#976955', '#8b7566', '#a38b77', '#7c6b60', '#b08a6c'].map(rgb), shop: ['#cdb797', '#b99a78', '#d9cbb3', '#a88668', '#c7bba8', '#94786a'].map(rgb), flat: ['#d6d1c6', '#e4e1da', '#c4b8a6', '#cfc8ba'].map(rgb), metal: ['#c6c2b7', '#b3ab9d', '#d1cdc3', '#a7a49c'].map(rgb), barn: ['#c3b7a2', '#9d9a92', '#8f6a55'].map(rgb) } };
  const pick = (l, s) => l[Math.min(l.length - 1, Math.floor(s * l.length))], shade = (c, k) => c.map((v) => clamp(Math.round(v * k), 0, 255));

  /* ---------------- one square of the map ---------------- */
  /* fc: the features. o: { proj, x, y (origin on the ground), box: [west, south, east, north], st, tall: [[x, y, height, outline, lon, lat], ...], osm: outlines from the street map, skip: [[x, y, cos, sin, hu, hv], ...] } */
  O.square = (fc, o) => {
    const fwd = O.projector(o.proj), look = LOOK[o.st] || LOOK.mi, az = o.st === 'az', F = fc.features || [], all = [], taken = (c) => (o.skip || []).some((s) => { const dx = c[0] + o.x - s[0], dy = c[1] + o.y - s[1]; return Math.abs(dx * s[2] + dy * s[3]) < s[4] && Math.abs(-dx * s[3] + dy * s[2]) < s[5]; }); let homes = 0;
    for (const f of F) {
      const g = f.geometry; if (!g) continue; const P = f.properties || {}; for (const poly of g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : []) {
        const loc = (r) => r.map((p) => { const q = fwd(p[0], p[1]); return [q[0] - o.x, q[1] - o.y]; }), ll = middle(poly[0].slice(0, -1)); if (ll[0] < o.box[0] || ll[0] >= o.box[2] || ll[1] < o.box[1] || ll[1] >= o.box[3]) continue;   // it belongs to the next square
        const ring = clean(loc(poly[0])); if (ring.length < 3) continue; const a = area(ring); if (a < 14) continue; const c = middle(ring);
        if (taken(c)) continue;
        const b = { ring, holes: poly.slice(1).map((h) => clean(loc(h))).filter((h) => h.length > 2 && Math.abs(area(h)) > 6), a, c, occ: P.OCC_CLS || '', use: P.PRIM_OCC || '', h: +P.HEIGHT || 0, adr: P.PROP_ADDR || '' }; if (b.occ === 'Residential') homes++; all.push(b);
      }
    }
        // over the border, or while the national data does not answer: the outlines of the street map, which knows no uses
    if (all.length < 3 && o.osm) { const d = o.osm.d, dx = o.osm.x - o.x, dy = o.osm.y - o.y; for (let i = 0; i < d.length; i += 4 + d[i] * 2) { if (d[i + 2] < o.box[0] || d[i + 2] >= o.box[2] || d[i + 3] < o.box[1] || d[i + 3] >= o.box[3]) continue; const r = []; for (let k = 0; k < d[i]; k++) r.push([d[i + 4 + k * 2] + dx, d[i + 5 + k * 2] + dy]); const ring = clean(r), a = ring.length > 2 ? area(ring) : 0; if (a < 14) continue; const c = middle(ring); if (taken(c)) continue; if (a < 330) homes++; all.push({ ring, holes: [], a, c, occ: a < 330 ? 'Residential' : 'Commercial', use: '', h: d[i + 1] > 5.01 ? d[i + 1] : 0, adr: '' }); } }
    // towers: the street map has them one by one with their heights, where the national outlines run neighbors together
    for (const t of o.tall || []) {
      if (!t[3] || t[2] < 18) continue; const ring = clean(t[3].map((p) => [p[0] - o.x, p[1] - o.y])), a = ring.length > 2 ? area(ring) : 0; if (a < 40) continue; const c = middle(ring); if (taken(c)) continue; let from = null;
      for (let i = all.length - 1; i >= 0; i--) { const b = all[i]; if (b.tower || Math.hypot(b.c[0] - c[0], b.c[1] - c[1]) > 400) continue; const its = inside(b.ring, c[0], c[1]); if ((its && b.a < a * 1.6) || (b.a < a * 1.5 && inside(ring, b.c[0], b.c[1]))) { if (!from || b.a > from.a) from = b; all.splice(i, 1); } else if (its) b.foot = Math.max(b.foot || 0, t[2]); }
      if (t[4] >= o.box[0] && t[4] < o.box[2] && t[5] >= o.box[1] && t[5] < o.box[3]) all.push({ ring, holes: [], a, c, occ: from ? from.occ : 'Commercial', use: from ? from.use : '', h: t[2], adr: from ? from.adr : '', tower: true });
    }
    for (const b of all) if (b.foot) b.h = Math.min(b.h || 12, Math.max(12, b.foot * 0.35));                                                       // what is left of such a block is the part between the towers
    for (const t of o.tall || []) { if (t[3] && t[2] >= 18) continue; if (all.some((b) => b.tower && b.h > t[2] * 0.5 && Math.hypot(b.c[0] + o.x - t[0], b.c[1] + o.y - t[1]) < 55)) continue; let k = null; for (const b of all) { const d = Math.hypot(b.c[0] + o.x - t[0], b.c[1] + o.y - t[1]); if (d < 30 && (!k || d < k.d) && b.a > 90) k = { d, b }; } if (k && !k.b.foot && !k.b.tower && t[2] > Math.max(k.b.h, 6)) k.b.h = t[2]; }
    const town = homes > all.length * 0.55, I = [], V = [], info = new Float32Array(all.length * 6), rects = [], adr = [];
    all.forEach((b, n) => { shape(b, n); info.set([b.c[0], b.c[1], Math.sqrt(Math.max(...b.ring.map((p) => (p[0] - b.c[0]) ** 2 + (p[1] - b.c[1]) ** 2))), b.a, b.top, b.kind], n * 6); adr.push(b.adr); });

    function shape(b, n) {
      const gx = Math.round(b.c[0] + o.x), gy = Math.round(b.c[1] + o.y), r1 = hash(gx, gy, 1), r2 = hash(gx, gy, 2), r3 = hash(gx, gy, 3), block = hash(Math.floor(gx / 230), Math.floor(gy / 230), 7), res = b.occ === 'Residential', many = /Multi|Dormitory|Lodging|Nursing/.test(b.use), farm = b.occ === 'Agriculture', works = b.occ === 'Industrial' || /Utility/.test(b.occ);
      const home = (res && (!many || b.a < 330)) || (town && b.a < 270 && !works && !farm && !/Parking|Emergency/.test(b.use)), shed = b.a < 46; const [ang, sq] = axis(b.ring), ca = Math.cos(ang), sa = Math.sin(ang), q = b.ring.map((p) => [(p[0] - b.c[0]) * ca + (p[1] - b.c[1]) * sa, -(p[0] - b.c[0]) * sa + (p[1] - b.c[1]) * ca]);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of q) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } const w = x1 - x0, d = y1 - y0, slim = Math.min(w, d), fill = b.a / (w * d), one = [[x0, y0, x1, y1, b.a]];
      let R = b.holes.length ? null : b.ring.length === 4 && fill > 0.9 ? one : sq > 0.90 ? blocks(q) : null; if (!R && !b.holes.length && fill > 0.74 && b.a < 400) { const s = Math.sqrt(fill), mx = (x0 + x1) / 2, my = (y0 + y1) / 2; R = [[mx - w / 2 * s, my - d / 2 * s, mx + w / 2 * s, my + d / 2 * s, b.a]]; }
      if (!R && !b.holes.length && b.a < 900 && (home || many || farm)) R = blocks(q, 1.1);
      // storeys and walls
      let kind, wall, roof, H, pitch = 0, hip = 0, flat, level = 0; const st2 = b.h > 4.9;
      if (home || (many && slim < 21 && b.h < 13) || (farm && slim < 26)) {
        const old = az ? 0 : block < 0.30 ? 1 : block < 0.66 ? 0 : 2; flat = farm ? false : az ? r2 < (o.y < -210e3 ? 0.42 : 0.14) + (block > 0.8 ? 0.45 : 0) : many && r2 < 0.3 && slim > 14; if (az && home && !shed && flat) { level = 1; flat = false; }   // flat or pitched? SIM.homes decides from the photograph; this is what to show until then
        const two = b.h ? st2 : many ? true : az ? r1 < 0.18 && b.a > 110 : shed ? false : b.a < 75 ? r1 < 0.35 : old === 1 ? r1 < 0.18 : r1 < 0.62 && b.a > 62;
        if (farm) { kind = K.METAL; wall = pick(look.barn, r1); H = clamp(b.h * 0.72 || 3.4 + slim * 0.11, 3, 8); pitch = 0.36; roof = shade(pick(look.metal, r2), 0.92); }
        else if (shed) { kind = az ? K.STUCCO : old === 1 && r3 < 0.4 ? K.BRICK : K.SIDING; H = 2.45; pitch = az ? 0.30 : 0.52; wall = pick(kind === K.BRICK ? look.brick : look.side, r1); kind |= K.SHED; }
        else { kind = az ? K.STUCCO : (old === 1 ? r3 < 0.80 : r3 < 0.24) ? K.BRICK : K.SIDING; wall = pick(kind === K.BRICK ? look.brick : look.side, old === 1 && kind === K.BRICK ? (r1 * 0.35 + block) % 1 : r1); H = many ? clamp(Math.round((b.h || (b.a > 260 ? 7.6 : 5.6)) / 3), 1, 4) * 2.85 : two ? 5.55 : old === 1 && b.a < 120 ? 3.15 : 2.8; pitch = az ? 0.32 + 0.08 * r2 : /Manufactured/.test(b.use) ? 0.24 : old === 0 ? 0.52 + 0.16 * r2 : old === 1 ? (b.a < 120 ? 0.72 : 0.44) : 0.70 + 0.18 * r2; }
        hip = farm || shed || /Manufactured/.test(b.use) ? 0 : az ? (r3 < 0.72 ? 1 : 0) : old === 1 ? (r2 < 0.5 ? 1 : 0) : r2 < 0.22 ? 1 : 0; if (!farm) roof = az ? pick(look.roof, r2) : pick(look.roof, (r2 * 0.6 + block * 0.4) % 1); if (az && !farm && !shed) kind |= K.TILE;
        if (flat) { pitch = 0; H += 0.55; roof = pick(look.flat, r2); kind = kind & ~K.TILE; }
      } else {
        flat = true; roof = pick(look.flat, r2); const big = b.a > 2300; const u = b.use;
        if (works) { kind = K.METAL; wall = pick(look.metal, r1); H = b.a > 900 ? 8.2 : 5.2; } else if (/School|College|Educat|Govern|General|Emergency|Community|Relig|Church/.test(u + b.occ)) { kind = b.a > 420 ? K.OFFICE : K.BRICK; wall = pick(r1 < 0.7 && !az ? look.brick : look.shop, r2); H = b.a > 3000 ? 8 : 5.6; }
        else if (/Professional|Bank|Medical|Hospital|Technical|Lodging|Nursing|Technology/.test(u) || many) { kind = K.OFFICE; wall = pick(look.shop, r1); H = /Hospital/.test(u) ? 19 : /Lodging/.test(u) || many ? 10.5 : b.a > 1500 ? 9.6 : 5.0; } else if (/Parking/.test(u)) { kind = K.PLAIN; wall = [176, 173, 166]; H = 9; } else { kind = big ? K.PLAIN : K.SHOP; wall = pick(look.shop, r1); H = big ? 8.4 : b.a < 260 ? 4.6 : 5.6; }
        if (b.h > 2.5) H = b.h + 0.4; if (H > 14 && (kind === K.SHOP || (kind === K.PLAIN && !/Parking/.test(u))) || H > 24) kind = K.OFFICE;
      }
      if (flat && (kind & 7) !== K.METAL) kind |= K.FLAT; const seed = Math.floor(hash(gx, gy, 9) * 256); b.kind = home ? 1 : many ? 2 : farm ? 3 : works ? 5 : 4; b.top = H;
      if (flat && (kind & 7) === K.METAL) kind |= K.FLAT; if (R && !(flat && R.length > 1) && H < 31) { pitched(b, n, R, { ca, sa, kind, wall, roof, H, pitch, hip, flat, level, seed, home, az, r1 }); return; }
      prism(b, n, { kind: kind | K.FLAT, wall, roof: pitch ? pick(look.roof, r2) : roof, H: pitch ? H + 1.4 : H, seed, r1 });
    }

    /* Rectangles with a roof on each: handed over as a list of placed, stretched and coloured copies of one little house. */
    function pitched(b, n, R, s) {
      const main = (R[0][2] - R[0][0]) * (R[0][3] - R[0][1]), short0 = Math.min(R[0][2] - R[0][0], R[0][3] - R[0][1]);
      R.forEach((k, i) => {
        let hx = (k[2] - k[0]) / 2 - i * 0.045, hy = (k[3] - k[1]) / 2 - i * 0.045, c = s.ca, d = s.sa; const u = (k[0] + k[2]) / 2, v = (k[1] + k[3]) / 2, x = b.c[0] + u * s.ca - v * s.sa, y = b.c[1] + u * s.sa + v * s.ca; if (hy > hx) { [hx, hy] = [hy, hx]; [c, d] = [-s.sa, s.ca]; } if (hx < 0.5 || hy < 0.5) return;
        const low = i > 0 && s.home && s.H > 4 && (k[4] < main * 0.34 || hy * 2 < short0 * 0.62), H = low ? 2.85 : s.H, rise = s.flat ? 0 : clamp(hy * s.pitch, 0.5, 5.4); let kind = s.kind | (i ? 0 : K.MAIN); if (i && low && hy > 2.4) kind |= K.GARAGE; if (!i && R.length === 1 && s.home && b.a > 120 && s.seed % 3 === 0) kind |= K.GARAGE;
        I.push([x, y, b.c[0], b.c[1], hx, hy, c, d, H, rise, (s.hip ? 254 : 0) + s.level, s.seed, s.wall, kind, s.roof, i]); b.top = Math.max(b.top, H + rise); rects.push(x, y, c, d, hx, hy, n);
      });
    }

    /* Everything else: walls along the outline and a flat roof with a rim, and machinery on the larger ones. */
    function prism(b, n, s) {
      const lid = s.H - (s.H > 4 ? 0.55 : 0.25), put = (x, y, z, along, part, wall, kind) => V.push([x, y, b.c[0], b.c[1], z, along, wall || s.wall, kind === undefined ? s.kind : kind, s.roof, s.seed, s.H, part]);
      const walls = (r) => { let al = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); for (const [m, t] of [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]]) put(m[0], m[1], t ? s.H : -1.6, al + (m === q ? l : 0), 0); al += l; } };
      walls(b.ring); for (const h of b.holes) walls(area(h) > 0 ? h.slice().reverse() : h); for (const p of triangles(b.ring, b.holes)) put(p[0], p[1], lid, 0, 1);
      if (b.a > 650) { const [an] = axis(b.ring), c = Math.cos(an), d = Math.sin(an), xs = b.ring.map((p) => p[0]), ys = b.ring.map((p) => p[1]), ax = Math.min(...xs), bx = Math.max(...xs), ay = Math.min(...ys), by = Math.max(...ys); let left = Math.min(9, Math.round(b.a / 420)); for (let t = 0; t < 40 && left > 0; t++) { const x = ax + hash(t, s.seed, 21) * (bx - ax), y = ay + hash(t, s.seed, 22) * (by - ay); if (![[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].every(([i, j]) => inside(b.ring, x + i, y + j)) || b.holes.some((h) => inside(h, x, y))) continue; left--; unit(x, y, c, d, 1.3 + hash(t, s.seed, 23) * 1.4, 1.0 + hash(t, s.seed, 24) * 0.8, lid, lid + 1.0 + hash(t, s.seed, 25) * 0.9, put); } }
      { const [an] = axis(b.ring), c = Math.cos(an), d = Math.sin(an); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of b.ring) { const u = p[0] * c + p[1] * d, v = -p[0] * d + p[1] * c; x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); } const u = (x0 + x1) / 2, v = (y0 + y1) / 2; rects.push(u * c - v * d, u * d + v * c, c, d, (x1 - x0) / 2, (y1 - y0) / 2, n); }
    }
    function unit(x, y, c, d, hx, hy, z0, z1, put) {
      const at = (i, j) => [x + i * hx * c - j * hy * d, y + i * hx * d + j * hy * c], q = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], col = [188, 190, 188]; for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4]; for (const [m, z] of [[p, z0], [r, z0], [r, z1], [p, z0], [r, z1], [p, z1]]) put(m[0], m[1], z, 0, 2, col, K.PLAIN); } for (const m of [q[0], q[1], q[2], q[0], q[2], q[3]]) put(m[0], m[1], z1, 0, 2, col, K.PLAIN);
    }

    /* Pack. Lengths in sixteenths of a metre from the square's origin, sizes finer. */
    const a = new ArrayBuffer(I.length * O.STRIDE), s16 = new Int16Array(a), u16 = new Uint16Array(a), u8 = new Uint8Array(a); I.forEach((v, i) => { const h = i * 14, k = i * 28; for (let j = 0; j < 4; j++) s16[h + j] = clamp(Math.round(v[j] * 16), -32768, 32767); u16[h + 4] = clamp(v[4] * 64, 0, 65535); u16[h + 5] = clamp(v[5] * 64, 0, 65535); s16[h + 6] = Math.round(v[6] * 32767); s16[h + 7] = Math.round(v[7] * 32767); u8[k + 16] = clamp(Math.round(v[8] * 8), 0, 255); u8[k + 17] = clamp(Math.round(v[9] * 16), 0, 255); u8[k + 18] = v[10]; u8[k + 19] = v[11]; u8.set(v[12], k + 20); u8[k + 23] = v[13]; u8.set(v[14], k + 24); u8[k + 27] = v[15]; });
    const m = new ArrayBuffer(V.length * O.PSTRIDE), p16 = new Int16Array(m), q16 = new Uint16Array(m), p8 = new Uint8Array(m); V.forEach((v, i) => { const h = i * 12, k = i * 24; for (let j = 0; j < 5; j++) p16[h + j] = clamp(Math.round(v[j] * 16), -32768, 32767); p16[h + 5] = clamp(Math.round(v[5] * 16), 0, 32767); p8.set(v[6], k + 12); p8[k + 15] = v[7]; p8.set(v[8], k + 16); p8[k + 19] = v[9]; q16[h + 10] = clamp(v[10] * 16, 0, 65535); q16[h + 11] = v[11]; });
    return { inst: a, n: I.length, mesh: m, nv: V.length, info, rects: new Float32Array(rects), adr: adr.some(Boolean) ? adr : null, homes, all: all.length };
  };
  O.squareText = (text, o) => O.square(JSON.parse(text), o);

  /* ---------------- trees ---------------- */
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  /* Find the trees in one square of aerial photograph (n x n pixels of about 1.8 m). Trees are green, darker than what is around them and
     rough; lawns and crops are smooth, roofs are not green. High in Arizona they are almost black. One tree at most in each cell.
     o: { proj, z, i, j (the tile), x, y (origin on the ground), cell, az, high, skip } -> 12 bytes a tree, in random order. */
  O.trees = (px, n, o) => {
    const N = n * n, L = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), Q = new Float32Array(N), T = new Float32Array(N), W = n + 1; for (let i = 0; i < N; i++) { const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], l = r * 0.30 + g * 0.59 + b * 0.11; L[i] = l; G[i] = g - r; B[i] = g - b; Q[i] = l * l; }
    const sum = (a) => { const S = new Float64Array(W * W); for (let y = 0; y < n; y++) { let row = 0; for (let x = 0; x < n; x++) { row += a[y * n + x]; S[(y + 1) * W + x + 1] = S[y * W + x + 1] + row; } } return S; }, box = (S, x, y, r) => { const x0 = x - r < 0 ? 0 : x - r, y0 = y - r < 0 ? 0 : y - r, x1 = x + r + 1 > n ? n : x + r + 1, y1 = y + r + 1 > n ? n : y + r + 1; return (S[y1 * W + x1] - S[y0 * W + x1] - S[y1 * W + x0] + S[y0 * W + x0]) / ((x1 - x0) * (y1 - y0)); };
    const SL = sum(L), SG = sum(G), SB = sum(B), S2 = sum(Q); let h = (o.i * 73856093) ^ (o.j * 19349663) | 0; const rnd = () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const g = box(SG, x, y, 1); if (g < (o.az ? -16 : 0)) continue; const i = y * n + x, l = box(SL, x, y, 1); if (l > 126) continue; const b = box(SB, x, y, 1), m = box(SL, x, y, 2), sd = Math.sqrt(Math.max(0, box(S2, x, y, 2) - m * m));
      if (!o.az) T[i] = sm(1, 8, g) * sm(-5, 3, b) * Math.max(sm(0, 16, 97 - l) * sm(4.5, 8, sd), sm(0, 20, 124 - l) * sm(9.5, 15, sd));
      else if (o.high) T[i] = sm(-5, 3, g) * sm(-5, 2, b) * sm(0, 16, 80 - l) * sm(6, 10, sd);
      else { const M = box(SL, x, y, 12), near = box(SL, x, y, 4); T[i] = Math.max(sm(-4, 3, g) * sm(-1, 5, b) * sm(0, 12, M * 0.90 - l) * sm(4, 8, sd), 0.75 * sm(0, 0.09, 0.80 - l / M) * sm(0.86, 0.93, near / M) * sm(-16, -9, g) * sm(-3, 3, b)); }
    }
    const ST = sum(T), cell = o.cell, C = Math.ceil(n / cell), at = new Int32Array(C * C).fill(-1), P = [], fwd = O.projector(o.proj), z2 = Math.pow(2, o.z), kx = 1 / n;
    for (let cy = 0; cy < C; cy++) for (let cx = 0; cx < C; cx++) {
      let best = 0.42, bx = -1, by = 0; const x0 = Math.floor(cx * cell), y0 = Math.floor(cy * cell), x1 = Math.min(n, Math.floor((cx + 1) * cell)), y1 = Math.min(n, Math.floor((cy + 1) * cell)); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = box(ST, x, y, 1); if (k > 0.35 && k + rnd() * 0.10 > best) { best = k; bx = x; by = y; } } if (bx < 0) continue;
      const X = bx + rnd(), Y = by + rnd(); let ok = true; for (let j = Math.max(0, cy - 1); j <= cy && ok; j++) for (let i = Math.max(0, cx - 1); i <= Math.min(C - 1, cx + 1); i++) { const q = at[j * C + i]; if (q >= 0 && Math.hypot(P[q].X - X, P[q].Y - Y) < cell * 0.72) { ok = false; break; } } if (!ok) continue;
      const cover = box(ST, bx, by, 4), l = box(SL, bx, by, 1); let R = 0, Gr = 0, Bl = 0, a = 0; for (let y = Math.max(0, by - 1); y <= Math.min(n - 1, by + 1); y++) for (let x = Math.max(0, bx - 1); x <= Math.min(n - 1, bx + 1); x++) { const i = y * n + x; if (L[i] < l * 0.92) continue; R += px[i * 4]; Gr += px[i * 4 + 1]; Bl += px[i * 4 + 2]; a++; } if (!a) { a = 1; R = px[(by * n + bx) * 4]; Gr = px[(by * n + bx) * 4 + 1]; Bl = px[(by * n + bx) * 4 + 2]; }
      const lon = ((o.i + X * kx) / z2 - 0.5) * 360, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (o.j + Y * kx) / z2))) / D2R, q = fwd(lon, lat), u = q[0] - o.x, v = q[1] - o.y; if ((o.skip || []).some((s) => { const dx = q[0] - s[0], dy = q[1] - s[1]; return Math.abs(dx * s[2] + dy * s[3]) < s[4] && Math.abs(-dx * s[3] + dy * s[2]) < s[5]; })) continue;
      at[cy * C + cx] = P.length; const s = rnd(), t = rnd(), pine = o.high ? 1 : o.az ? 0 : (l < 62 && Bl / a > R / a - 2 ? t < 0.30 : t < 0.05) || t < (o.north || 0) ? 1 : 0, r = (o.az && !o.high ? 1.3 + 2.1 * cover : pine ? 1.9 + 1.7 * cover : 2.0 + 3.5 * cover) * (0.82 + 0.36 * s), tall = o.high ? 9 + 11 * t : o.az ? 1.4 + r * 1.35 : pine ? 8 + 9 * t : 3.6 + r * 2.0 * (0.85 + 0.3 * t); P.push({ X, Y, u, v, r, tall, s, pine, c: [R / a, Gr / a, Bl / a] });
    }
    for (let i = P.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), p = P[i]; P[i] = P[j]; P[j] = p; }
    const buf = new ArrayBuffer(P.length * 12), s16 = new Int16Array(buf), u8 = new Uint8Array(buf); P.forEach((p, i) => { s16[i * 6] = clamp(Math.round(p.u * 16), -32768, 32767); s16[i * 6 + 1] = clamp(Math.round(p.v * 16), -32768, 32767); const k = i * 12; u8[k + 4] = clamp(p.r * 16, 8, 255); u8[k + 5] = clamp(p.tall * 8, 8, 255); u8[k + 6] = p.s * 255; u8[k + 7] = p.pine; u8[k + 8] = p.c[0]; u8[k + 9] = p.c[1]; u8[k + 10] = p.c[2]; u8[k + 11] = 255; });
    return { inst: buf, n: P.length };
  };

  /* ---------------- the street map ---------------- */
  const RANK = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, minor: 5 }, WORTH = { stadium: 9, hospital: 8, college: 8, school: 6, grocery: 6, town_hall: 6, library: 5, museum: 5, attraction: 5, aerialway: 0, golf: 5, zoo: 7, place_of_worship: 4, shop: 3, lodging: 3, cinema: 4, fire_station: 4, police: 4, post: 3, fuel: 2, bank: 2, restaurant: 1, fast_food: 1, cafe: 1, bar: 1, beer: 1, pharmacy: 2, theatre: 4 };
  /* One OpenMapTiles vector tile: where lamps stand along the streets, street and business names, taxiways and ramps, tall buildings and
     house numbers. o: { proj, z, i, j, x, y }. Places are metres from the origin. */
  O.map = (buf, o) => {
    const b = new Uint8Array(buf), dv = new DataView(buf), dec = new TextDecoder(), fwd = O.projector(o.proj), n2 = Math.pow(2, o.z), out = { lamps: [], names: [], taxi: [], apron: [], tall: [], nums: [], poi: [], built: [] };
    const V = (c) => { let r = 0, s = 1, x; do { x = b[c.p++]; r += (x & 127) * s; s *= 128; } while (x > 127); return r; }, each = (s, e, f) => { const c = { p: s }; while (c.p < e) { const t = V(c), w = t & 7, k = Math.floor(t / 8); if (w === 2) { const l = V(c); f(k, c.p, c.p + l); c.p += l; } else if (w === 0) f(k, V(c)); else { f(k, c.p, c.p, w); c.p += w === 5 ? 4 : 8; } } }, str = (s, e) => dec.decode(b.subarray(s, e));
    const NEED = { transportation: 1, transportation_name: 1, aeroway: 1, building: 1, housenumber: 1, poi: 1 };
    each(0, b.length, (f, s, e) => {
      if (f !== 3) return; let name = '', ext = 4096; const F = [], K = [], W = []; each(s, e, (g, p, q) => { if (g === 1) name = str(p, q); else if (g === 2) F.push(p, q); else if (g === 3) K.push([p, q]); else if (g === 4) W.push([p, q]); else if (g === 5) ext = p; }); if (!NEED[name]) return;
      const key = K.map(([p, q]) => str(p, q)), val = W.map(([p, q]) => { let v = null; each(p, q, (g, c, d, w) => { v = g === 1 ? str(c, d) : g === 2 ? dv.getFloat32(c, true) : g === 3 ? dv.getFloat64(c, true) : g === 6 ? (c % 2 ? -(c + 1) / 2 : c / 2) : c; }); return v; }), P = (x, y) => { const q = fwd(((o.i + x / ext) / n2 - 0.5) * 360, Math.atan(Math.sinh(Math.PI * (1 - 2 * (o.j + y / ext) / n2))) / D2R); return [q[0] - o.x, q[1] - o.y]; };
      for (let i = 0; i < F.length; i += 2) {
        const A = {}, G = []; let type = 0; each(F[i], F[i + 1], (g, p, q) => { if (g === 3) type = p; else if (g === 2) { const c = { p }; while (c.p < q) { const a = V(c), v = V(c); A[key[a]] = val[v]; } } else if (g === 4) { const c = { p }; let x = 0, y = 0, l = null; while (c.p < q) { const h = V(c), m = h & 7; if (m === 7) continue; for (let z = h >> 3; z > 0; z--) { const a = V(c), v = V(c); x += a % 2 ? -(a + 1) / 2 : a / 2; y += v % 2 ? -(v + 1) / 2 : v / 2; if (m === 1) G.push(l = []); if (l) l.push([x, y]); } } } });
        const inn = (p) => p[0] >= 0 && p[1] >= 0 && p[0] < ext && p[1] < ext, title = A['name:en'] || A['name:latin'] || A.name;
        if (name === 'transportation' || name === 'transportation_name') {
          const c = RANK[A.class]; if (c === undefined || A.brunnel === 'tunnel') continue; for (const l of G) {
            const q = l.map((p) => P(p[0], p[1])), L = [0]; for (let k = 1; k < q.length; k++) L.push(L[k - 1] + Math.hypot(q[k][0] - q[k - 1][0], q[k][1] - q[k - 1][1])); const len = L[L.length - 1]; if (len < 8) continue; const at = (d) => { let k = 1; while (k < L.length - 1 && L[k] < d) k++; const t = (d - L[k - 1]) / (L[k] - L[k - 1] || 1), dx = q[k][0] - q[k - 1][0], dy = q[k][1] - q[k - 1][1], m = Math.hypot(dx, dy) || 1; return { x: q[k - 1][0] + dx * t, y: q[k - 1][1] + dy * t, nx: -dy / m, ny: dx / m, in: inn([l[k - 1][0] + (l[k][0] - l[k - 1][0]) * t, l[k - 1][1] + (l[k][1] - l[k - 1][1]) * t]) }; };
            if (name === 'transportation') { if (A.ramp) continue; const gap = c < 2 ? 58 : c < 5 ? 44 : 64, off = c < 2 ? 15 : c < 5 ? 8 : 5.6; let side = hash(Math.round(q[0][0]), Math.round(q[0][1]), 3) < 0.5 ? 1 : -1; for (let d = gap * 0.5; d < len; d += gap) { const p = at(d); if (p.in) out.lamps.push(p.x + p.nx * off * side, p.y + p.ny * off * side, c < 2 ? 2 : c < 5 ? 1 : 0); if (c < 5) side = -side; } }
            else { const t = c < 2 && A.ref ? String(A.ref).replace(/^(I|US|M|SR|AZ)\s*/, '$1-').replace('US-', 'US ').split(';')[0] : title || A.ref; if (!t) continue; for (let d = Math.min(len / 2, 190); d < len; d += 380) { const p = at(d); if (p.in) out.names.push([String(t), c, p.x, p.y]); } }
          }
        } else if (name === 'aeroway') { if (A.class === 'taxiway' && type === 2) for (const l of G) out.taxi.push([A.ref || '', l.map((p) => P(p[0], p[1]))]); else if (A.class === 'apron' && type === 3 && G[0]) out.apron.push(G[0].map((p) => P(p[0], p[1]))); }
        else if (name === 'building') {
          const h = +A.render_height || 0; if (A.hide_3d || !G[0] || G[0].length < 3 || (h - (+A.render_min_height || 0) < 5 && +A.render_min_height > 4)) continue; const m = middle(G[0]); if (!inn(m)) continue;
          const R = G[0].map((v) => P(v[0], v[1])), lon = ((o.i + m[0] / ext) / n2 - 0.5) * 360, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (o.j + m[1] / ext) / n2))) / D2R; out.built.push(R.length, h, lon, lat); for (const r of R) out.built.push(r[0], r[1]);
          if (h > 9) { const p = P(m[0], m[1]); out.tall.push([p[0] + o.x, p[1] + o.y, h, h < 18 ? null : R.map((r) => [r[0] + o.x, r[1] + o.y]), lon, lat]); }
        }
        else if (name === 'housenumber') { if (G[0] && inn(G[0][0])) { const p = P(G[0][0][0], G[0][0][1]); out.nums.push([String(A.housenumber), p[0], p[1]]); } }
        else if (name === 'poi' && title && WORTH[A.class] && G[0] && inn(G[0][0])) { const p = P(G[0][0][0], G[0][0][1]); out.poi.push([String(title), WORTH[A.class] - Math.min(+A.rank || 0, 60) / 20, p[0], p[1], A.class]); }
      }
    });
    out.poi.sort((a, b) => b[1] - a[1]); out.poi.length = Math.min(out.poi.length, 240); out.lamps = new Float32Array(out.lamps); out.built = new Float32Array(out.built); return out;
  };
  return O;
};
