'use strict';
/* Live map services. Real houses, streets and aerial photographs come from public services while you fly, asked for straight from this
   page. Each service has a lane of its own: a few requests at a time, nearest first, dropped when no longer wanted, and left in peace
   for a while when it does not answer. Everything here is extra: without it the simulator falls back on what it was packed with. */
SIM.live = (() => {
  const V = { on: true, blocked: false, lanes: {}, at: null, web: '<a href="https://abrahamrhoffman.github.io/usa-airspace-trainer/" target="_blank" rel="noopener">web version</a>' };
  document.addEventListener('securitypolicyviolation', (e) => { if (/^connect/.test(e.effectiveDirective || e.violatedDirective || '')) V.blocked = true; });   // the copy inside Claude may not reach other sites

  /* max: requests at a time. patience: ms before one is given up. */
  V.lane = (name, max, patience) => {
    const L = V.lanes[name] = { name, got: 0, bad: 0, rest: 0, busy: new Map() }, now = () => performance.now();
    L.ok = () => V.on && !V.blocked && now() > L.rest; L.down = () => L.bad >= 3;
    async function run(w) {
      const c = new AbortController(); let slow = false; const t = setTimeout(() => { slow = true; c.abort(); }, patience); L.busy.set(w.k, c);
      try { const r = await fetch(w.url, Object.assign({ signal: c.signal, credentials: 'omit' }, w.opt)); if (!r.ok) throw Object.assign(new Error('status ' + r.status), { status: r.status }); await w.go(r, c.signal); L.got++; L.bad = 0; }
      catch (e) { if (slow || !c.signal.aborted) { L.bad++; if (w.no) w.no(e, slow); if (L.bad >= 3) L.rest = now() + Math.min(300e3, 12e3 * Math.pow(2, L.bad - 3)); } }
      clearTimeout(t); if (L.busy.get(w.k) === c) L.busy.delete(w.k);
    }
    /* want: [{ k, url, opt, go(response), no(error) }], the most wanted first. keep(k): is a request under way still of use? */
    L.fill = (want, keep) => {
      if (keep) for (const [k, c] of L.busy) if (!keep(k)) { L.busy.delete(k); c.abort(); }
      if (L.ok()) for (const w of want) { if (L.busy.size >= max) break; if (!L.busy.has(w.k)) run(w); }
    };
    L.stop = () => { for (const c of L.busy.values()) c.abort(); L.busy.clear(); };
    return L;
  };

  /* Heavy arithmetic is done beside the page, by a worker that knows 0637-outline.js. If the browser will not start one, it is done here. */
  let hand = null, O = null, id = 0; const jobs = new Map();
  V.work = (f, args, give) => new Promise((ok, no) => {
    const here = () => { try { O = O || SIM.outline(); ok(O[f](...args)); } catch (e) { no(e); } };
    if (hand === null) {
      try {
        const src = 'const O=(' + SIM.outline.toString() + ')();onmessage=(e)=>{const m=e.data;try{const r=O[m.f](...m.a);postMessage({id:m.id,r},Object.values(r).map((v)=>v instanceof ArrayBuffer?v:ArrayBuffer.isView(v)?v.buffer:null).filter(Boolean));}catch(q){postMessage({id:m.id,fail:String(q)});}};';
        hand = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); hand.onmessage = (e) => { const j = jobs.get(e.data.id); jobs.delete(e.data.id); if (j) { if (e.data.fail) j.no(new Error(e.data.fail)); else j.ok(e.data.r); } }; hand.onerror = () => { hand = false; for (const j of jobs.values()) j.here(); jobs.clear(); };
      } catch (e) { hand = false; }
    }
    if (!hand) { here(); return; } const n = ++id; jobs.set(n, { ok, no, here }); hand.postMessage({ id: n, f, a: args }, give || []);
  });
  V.working = () => jobs.size;

  /* Squares of the web map: place on the ground to tile numbers at a zoom level, and back. */
  V.tile = (x, y, z) => { const q = SIM.proj.inv(x, y); return V.tileLL(q[0], q[1], z); };
  V.tileLL = (lon, lat, z) => { const n = Math.pow(2, z); return [(lon / 360 + 0.5) * n, (0.5 - Math.asinh(Math.tan(lat * D2R)) / (2 * Math.PI)) * n]; };
  V.lon = (i, z) => (i / Math.pow(2, z) - 0.5) * 360; V.lat = (j, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * j / Math.pow(2, z)))) * R2D;
  /* The ground around a place is close to flat: tile numbers as a linear function of metres east and north. [a b; c d], tiles per metre. */
  V.affine = (x, y, z) => { const h = 800, a = V.tile(x + h, y, z), b = V.tile(x - h, y, z), c = V.tile(x, y + h, z), d = V.tile(x, y - h, z); return [(a[0] - b[0]) / (2 * h), (c[0] - d[0]) / (2 * h), (a[1] - b[1]) / (2 * h), (c[1] - d[1]) / (2 * h)]; };

  /* Several times a second: where are we, and what should be there? Not at eight times speed, on the chart, or from far above. */
  V.tick = (dt) => {
    const s = SIM.sim, S = SIM.scene.S, ac = s.ac, g = SIM.travel.g; V.saver = !!(navigator.connection && navigator.connection.saveData);
    let x = S.eye[0], y = S.eye[1], agl = S.eye[2] / S.zs - SIM.data.ground(x, y), vx = 0, vy = 0; if (s.view !== 'overview' && !SIM.ground.on && !s.paused && !ac.onGround) { vx = Math.sin(ac.psi) * ac.gs; vy = Math.cos(ac.psi) * ac.gs; }
    if (g) { x = g.b.x; y = g.b.y; agl = Math.max(300, g.b.dist * Math.sin(g.b.el * D2R)); } else if (S.far) agl = 1e5;                          // on the way somewhere: get the far end ready
    V.at = { x, y, agl, vx, vy }; const calm = V.on && !V.blocked && S.look === 'photo' && s.warp <= 2 && !SIM.travel.dash && !SIM.travel.exp && !s.lost; V.calm = calm;
    SIM.photos.tick(V.at, calm); SIM.homes.tick(V.at, calm); SIM.groves.tick(V.at, calm); SIM.streets.tick(V.at, calm); credit();
  };
  /* The credits these maps ask for, on the screen for as long as they are. */
  let told = null; const credit = () => {
    const c = document.getElementById('cred'), S = SIM.scene.S, far = S.far || S.look !== 'photo', a = [], home = !far && SIM.homes.ring().r > 60, map = !far && (home || SIM.streets.n), photo = !far && SIM.photos.on(); if (map) a.push('\u00a9 OpenStreetMap contributors', '\u00a9 OpenMapTiles' + (home ? ' \u00b7 FEMA' : '') + (photo ? ' \u00b7 USGS' : '')); else if (photo) a.push('Photos: USGS');
    const t = a.join('\n'); if (t !== told) { told = t; c.textContent = t; c.hidden = !t; }
  };
  /* One line for the Layers panel. */
  V.words = () => {
    const a = 'Houses, shops, trees and streets as they are, below about 5,000 feet. '; if (V.blocked) return a + 'Only in the ' + V.web + ': this copy may not reach other sites.'; if (!V.on) return a + 'Off.'; if (V.saver) return a + 'Off while this device saves data.'; if (!SIM.homes) return a;
    const c = SIM.homes.count(), l = V.lanes, down = Object.values(l).filter((k) => k.down()).map((k) => k.name); return a + (c.n ? fmtInt(c.n) + ' buildings here now.' : 'Uses about 5 MB for each new area.') + (down.length ? ' Not answering: ' + down.join(', ') + '.' : '');
  };
  return V;
})();
