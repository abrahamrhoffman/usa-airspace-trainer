'use strict';
/* Does the neighborhood code still understand what the live map services send? This runs src/js/0637-outline.js on one place, says what
   came back, and draws the result from above over the aerial photograph: outlines should sit on roofs, signs on streets, trees on trees.
   Open tools/live-check.html on a web server or on the site. Add ?lon=-83.745&lat=42.28&st=mi&span=250 for another place. */
const PROJ = {
  mi: { a: 6378137, e: 0.08181919084262149, n: 0.701053659090732, F: 1.8668836561855466, rho0: 6495853.169451229, lon0: -86.25 },
  az: { a: 6378137, e: 0.08181919084262149, n: 0.5593086265841125, F: 2.106866674268769, rho0: 9458192.288181111, lon0: -112 },
};
/* o: { lon, lat, st, span (metres each way), canvas, say(text) } */
async function liveCheck(o) {
  const O = SIM.outline(), proj = PROJ[o.st], fwd = O.projector(proj), c = fwd(o.lon, o.lat), S = o.span, W = o.canvas.width, k = W / (2 * S), g = o.canvas.getContext('2d'), out = [];
  const say = (t) => { out.push(t); o.say(t); }, X = (x) => (x - c[0] + S) * k, Y = (y) => (S - y + c[1]) * k;
  const tile = (lon, lat, z) => { const n = 2 ** z; return [(lon / 360 + 0.5) * n, (0.5 - Math.asinh(Math.tan(lat * Math.PI / 180)) / (2 * Math.PI)) * n]; }, lonOf = (i, z) => (i / 2 ** z - 0.5) * 360, latOf = (j, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * j / 2 ** z))) * 180 / Math.PI;
  const around = (z) => { const m = 40075017 * Math.cos(o.lat * Math.PI / 180) / 2 ** z, t = tile(o.lon, o.lat, z), r = S / m, l = []; for (let j = Math.floor(t[1] - r); j <= Math.floor(t[1] + r); j++) for (let i = Math.floor(t[0] - r); i <= Math.floor(t[0] + r); i++) l.push([i, j]); return l; };
  const timed = async (f) => { const t = performance.now(), r = await f(); return [r, Math.round(performance.now() - t)]; };
  /* Put a picture tile where it belongs, turned as the projection turns it. */
  const lay = (im, i, j, z) => { const a = fwd(lonOf(i, z), latOf(j, z)), b = fwd(lonOf(i + 1, z), latOf(j, z)), d = fwd(lonOf(i, z), latOf(j + 1, z)), n = im.width; g.save(); g.setTransform((X(b[0]) - X(a[0])) / n, (Y(b[1]) - Y(a[1])) / n, (X(d[0]) - X(a[0])) / n, (Y(d[1]) - Y(a[1])) / n, X(a[0]), Y(a[1])); g.drawImage(im, 0, 0); g.restore(); };
  const trees = [], homes = [], kinds = {};

  // photographs, and the trees in them
  try {
    const [l, ms] = await timed(() => Promise.all(around(16).map(async ([i, j]) => { const r = await fetch(`https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/16/${j}/${i}`); if (!r.ok) throw new Error('status ' + r.status); return [await createImageBitmap(await r.blob()), i, j]; })));
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d', { willReadFrequently: true });
    for (const [im, i, j] of l) { lay(im, i, j, 16); x.drawImage(im, 0, 0); const q = fwd(lonOf(i + 0.5, 16), latOf(j + 0.5, 16)), t = O.trees(x.getImageData(0, 0, 256, 256).data, 256, { proj, z: 16, i, j, x: q[0], y: q[1], cell: 5, az: o.st === 'az', high: !!o.high, north: 0, skip: [] }), s = new Int16Array(t.inst), u = new Uint8Array(t.inst); for (let n = 0; n < t.n; n++) trees.push([q[0] + s[n * 6] / 16, q[1] + s[n * 6 + 1] / 16, u[n * 12 + 4] / 16]); }
    say(`USGS photographs: ${l.length} tiles in ${ms} ms, ${trees.length} trees found`);
  } catch (e) { say('USGS photographs: ' + e); }
  if (o.sharp) try {
    const [id, m0] = await timed(async () => (await (await fetch('https://planetarycomputer.microsoft.com/api/data/v1/mosaic/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 'filter-lang': 'cql2-json', filter: { op: 'and', args: [{ op: '=', args: [{ property: 'collection' }, 'naip'] }, { op: '>=', args: [{ property: 'datetime' }, '2018-01-01T00:00:00Z'] }] }, sortby: [{ field: 'datetime', direction: 'desc' }] }) })).json()).searchid);
    const [l, ms] = await timed(() => Promise.all(around(17).map(async ([i, j]) => { const r = await fetch(`https://planetarycomputer.microsoft.com/api/data/v1/mosaic/${id}/tiles/WebMercatorQuad/17/${i}/${j}@2x.jpg?assets=image&asset_bidx=image%7C1%2C2%2C3&collection=naip`); if (!r.ok) throw new Error('status ' + r.status); return [await createImageBitmap(await r.blob()), i, j]; })));
    for (const [im, i, j] of l) lay(im, i, j, 17); say(`NAIP photographs: search ${m0} ms, ${l.length} tiles in ${ms} ms, ${l[0][0].width} px each`);
  } catch (e) { say('NAIP photographs: ' + e); }

  // the street map
  let map = null; try {
    const form = (await (await fetch('https://tiles.openfreemap.org/planet')).json()).tiles[0]; let ms = 0, kb = 0; const all = [];
    for (const [i, j] of around(14)) { const q = fwd(lonOf(i + 0.5, 14), latOf(j + 0.5, 14)), [buf, t] = await timed(async () => { const r = await fetch(form.replace('{z}', 14).replace('{x}', i).replace('{y}', j)); if (!r.ok) throw new Error('status ' + r.status); return r.arrayBuffer(); }); ms += t; kb += buf.byteLength / 1024; const m = O.map(buf, { proj, z: 14, i, j, x: q[0], y: q[1] }); m.x = q[0]; m.y = q[1]; m.k = i + '/' + j; all.push(m); }
    map = all; const n = (f) => all.reduce((s, m) => s + m[f].length, 0); say(`OpenFreeMap: ${all.length} tile(s), ${Math.round(kb)} kB in ${ms} ms: ${n('lamps') / 3} lamps, ${n('names')} street names, ${n('nums')} house numbers, ${n('poi')} places, ${n('taxi')} taxiways, ${n('apron')} ramps, ${n('tall')} tall buildings, ${all.reduce((s, m) => { let c = 0; for (let i = 0; i < m.built.length; i += 4 + m.built[i] * 2) c++; return s + c; }, 0)} outlines`);
  } catch (e) { say('OpenFreeMap: ' + e); }

  // the buildings
  try {
    let ms = 0, work = 0, kb = 0, count = 0, sent = 0, high = 0, adr = 0, blocks = 0, mesh = 0; const use = {};
    for (const [i, j] of around(15)) {
      const box = [lonOf(i, 15), latOf(j + 1, 15), lonOf(i + 1, 15), latOf(j, 15)], q = fwd((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), [text, t] = await timed(async () => { const r = await fetch('https://services2.arcgis.com/FiaPA4ga0iQKduv3/ArcGIS/rest/services/USA_Structures_View/FeatureServer/0/query?geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=OCC_CLS,PRIM_OCC,HEIGHT,PROP_ADDR&returnGeometry=true&outSR=4326&geometryPrecision=6&resultType=tile&f=geojson&geometry=' + box.map((v) => v.toFixed(6)).join(',')); if (!r.ok) throw new Error('status ' + r.status); return r.text(); });
      ms += t; kb += text.length / 1024; const fc = JSON.parse(text); sent += fc.features.length; for (const f of fc.features) { const p = f.properties; use[p.OCC_CLS] = (use[p.OCC_CLS] || 0) + 1; if (p.HEIGHT) high++; if (p.PROP_ADDR) adr++; } if (fc.exceededTransferLimit || (fc.properties && fc.properties.exceededTransferLimit)) say('  a square was cut short: ' + fc.features.length);
      const t0 = performance.now(), at = map && map.find((m) => m.k === (i >> 1) + '/' + (j >> 1)), s = O.square(fc, { proj, x: q[0], y: q[1], box, st: o.st, tall: map ? map.flatMap((m) => m.tall) : [], osm: at ? { d: at.built, x: at.x, y: at.y } : null, skip: [] }); work += performance.now() - t0; count += s.all; blocks += s.n; mesh += s.nv / 3; for (let n = 0; n < s.all; n++) { const v = s.info[n * 6 + 5]; kinds[v] = (kinds[v] || 0) + 1; }
      const a = new Int16Array(s.inst), u = new Uint16Array(s.inst), b = new Uint8Array(s.inst); for (let n = 0; n < s.n; n++) homes.push({ x: q[0] + a[n * 14] / 16, y: q[1] + a[n * 14 + 1] / 16, hx: u[n * 14 + 4] / 64, hy: u[n * 14 + 5] / 64, c: a[n * 14 + 6] / 32767, d: a[n * 14 + 7] / 32767, H: b[n * 28 + 16] / 8, k: b[n * 28 + 23] });
      const v = new Int16Array(s.mesh), w = new Uint16Array(s.mesh); g.fillStyle = 'rgba(255,120,40,.35)'; for (let n = 0; n + 2 < s.nv; n += 3) if (w[n * 12 + 11] === 1) { g.beginPath(); for (let e = 0; e < 3; e++) g.lineTo(X(q[0] + v[(n + e) * 12] / 16), Y(q[1] + v[(n + e) * 12 + 1] / 16)); g.fill(); }
    }
    say(`USA Structures: ${count} buildings, ${Math.round(kb)} kB in ${ms} ms; ${sent ? Math.round(100 * high / sent) + '% with a height, ' + Math.round(100 * adr / sent) + '% with an address' : 'none in the national data, outlines from the street map instead'}; ${blocks} blocks and ${Math.round(mesh)} triangles made in ${Math.round(work)} ms`); say('  uses: ' + Object.entries(use).map(([a, b]) => a + ' ' + b).join(', ') + '; drawn as homes ' + (kinds[1] || 0) + ', apartments ' + (kinds[2] || 0) + ', farm ' + (kinds[3] || 0) + ', shops and offices ' + (kinds[4] || 0) + ', works ' + (kinds[5] || 0));
  } catch (e) { say('USA Structures: ' + e); }

  // draw what the simulator would build
  g.lineWidth = 1.6; for (const h of homes) { g.strokeStyle = h.k & 32 ? '#ffd21f' : '#39e0ff'; g.beginPath(); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.lineTo(X(h.x + i * h.hx * h.c - j * h.hy * h.d), Y(h.y + i * h.hx * h.d + j * h.hy * h.c)); g.closePath(); g.stroke(); }
  g.strokeStyle = 'rgba(90,255,120,.85)'; g.lineWidth = 1; for (const t of trees) { g.beginPath(); g.arc(X(t[0]), Y(t[1]), t[2] * k, 0, 7); g.stroke(); }
  if (map) for (const m of map) {
    g.fillStyle = '#fff'; for (let n = 0; n < m.lamps.length; n += 3) g.fillRect(X(m.x + m.lamps[n]) - 1.5, Y(m.y + m.lamps[n + 1]) - 1.5, 3, 3); g.font = '10px sans-serif'; g.fillStyle = '#ff9df0'; for (const v of m.nums) g.fillText(v[0], X(m.x + v[1]), Y(m.y + v[2]));
    g.font = '700 13px sans-serif'; g.lineWidth = 3; g.strokeStyle = '#063'; g.fillStyle = '#fff'; for (const v of m.names) { g.strokeText(v[0], X(m.x + v[2]), Y(m.y + v[3])); g.fillText(v[0], X(m.x + v[2]), Y(m.y + v[3])); } g.strokeStyle = '#426'; for (const v of m.poi) { g.strokeText(v[0], X(m.x + v[2]), Y(m.y + v[3])); g.fillText(v[0], X(m.x + v[2]), Y(m.y + v[3])); }
  }
  g.strokeStyle = '#f22'; g.lineWidth = 2; g.strokeRect(W / 2 - 6, W / 2 - 6, 12, 12); return out;
}
