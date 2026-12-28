'use strict';
/* The Travel panel: a satellite map to tap, photo cards for places, every airspace in two taps, tours, and airports. */
SIM.travel.sheet = (body) => {
  const Tv = SIM.travel, U = SIM.ui, W = SIM.data.world, sim = SIM.sim, el = U.el, esc = U.esc, tabs = el('div', 'tabs'), pane = el('div');
  const pages = { Places: places, Airspace: airspace, Tours: tours, Airports: airports };
  const show = (n) => { Tv.tab = n; pane.textContent = ''; pages[n](pane); for (const b of tabs.children) { b.classList.toggle('on', b.textContent === n); b.setAttribute('aria-pressed', b.textContent === n); } body.scrollTop = 0; };
  for (const n of Object.keys(pages)) { const b = el('button', '', n); b.addEventListener('click', () => show(n)); tabs.appendChild(b); }
  const fresh = el('button', 'row fresh', '<div><b>New start</b><span>Any runway or landmark, in ' + Object.values(SIM.states).map((s) => s.name).join(' or ') + '</span></div><em>Choose</em>'); fresh.addEventListener('click', () => { U.closeSheet(); SIM.start.show(); });
  body.appendChild(tabs); body.appendChild(fresh); body.appendChild(pane); show(Tv.tab || 'Places');

  function places(p) {
    const pick = el('div', 'tabs sub'), wrap = el('div', 'tmap'), c = el('canvas'), MP = SIM.here.travelMap, R = MP.regions; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Satellite map. Tap a point to travel there.'); wrap.appendChild(c);
    for (const n of Object.keys(R)) { const b = el('button', '', n); b.addEventListener('click', () => { Tv.region = n; draw(); }); pick.appendChild(b); }
    SIM.finder.box(p); p.appendChild(el('h3', '', 'Go somewhere')); p.appendChild(pick); p.appendChild(wrap); p.appendChild(el('p', 'note', 'Tap anywhere on the map to go there, or pick a place.'));
    const B = SIM.scene.S.bounds, w = Math.min(wrap.clientWidth || body.clientWidth - 24, 520), h = Math.round(Math.min(w * 1.02, (U.h || 700) * (U.h < 520 ? 0.74 : 0.52))), dpr = U.odpr || 2, x = c.getContext('2d'); c.width = w * dpr; c.height = h * dpr; c.style.width = w + 'px'; c.style.height = h + 'px'; let cx, cy, s, marks = [];
    const X = (v) => w / 2 + (v - cx) * s, Y = (v) => h / 2 - (v - cy) * s;
    const path = (f) => { x.beginPath(); for (const r of f.rings) { for (let i = 0; i < r.length; i += 2) x[i ? 'lineTo' : 'moveTo'](X(r[i]), Y(r[i + 1])); x.closePath(); } };
    function draw() {
      const n = R[Tv.region] === undefined ? SIM.here.name : Tv.region, g = R[n], ap = g && sim.airport(g[0]), near = !!g; for (const b of pick.children) { b.classList.toggle('on', b.textContent === n); b.setAttribute('aria-pressed', b.textContent === n); }
      if (g) { cx = ap.x + g[2] * NM; cy = ap.y + g[3] * NM; s = Math.min(w, h) / (2 * g[1] * NM); } else { const [dy, tall] = MP.trim || [0, B[3] - B[1]]; cx = (B[0] + B[2]) / 2; cy = (B[1] + B[3]) / 2 + dy; s = Math.min(w / (B[2] - B[0]), h / tall); }
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = MP.back; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; const P = SIM.data.photos || {};
      for (const k of near ? ['st', ...Object.keys(P).filter((v) => v !== 'st')] : ['st']) if (P[k]) { const r = P[k].r; x.drawImage(P[k].c, X(r[0]), Y(r[3]), (r[2] - r[0]) * s, (r[3] - r[1]) * s); }
      for (const [cl, st, fi, lw] of [['MOA', 'rgba(240,110,200,.6)', null, 0.8], ['R', 'rgba(120,170,255,.85)', 'rgba(70,120,240,.10)', 0.9], ['SFRA', 'rgba(130,175,255,.85)', near ? null : 'rgba(60,110,240,.12)', 0.9], ['FFZ', '#a9c4ff', 'rgba(20,50,150,.28)', near ? 1.1 : 0.6], ['D', '#8fb4ff', null, 1], ['C', '#ff8ad6', 'rgba(230,60,170,.20)', 1.2], ['B', '#bcd1ff', 'rgba(50,100,240,.10)', near ? 1.3 : 0.9]]) for (const f of SIM.airspace.feats) if (f.c === cl) { path(f); if (fi) { x.fillStyle = fi; x.fill('evenodd'); } x.strokeStyle = st; x.lineWidth = lw; x.setLineDash(near && cl === 'D' ? [4, 3] : []); x.stroke(); }
      x.setLineDash([]); x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 1.1; for (const b of W.borders) if (b.c === 1 || b.c === 0) { x.beginPath(); for (let i = 0; i < b.p.length; i += 2) x[i ? 'lineTo' : 'moveTo'](X(b.p[i]), Y(b.p[i + 1])); x.stroke(); }
      const used = []; marks = []; x.textBaseline = 'middle'; x.lineJoin = 'round';
      const word = (t, a, b, al, col) => { x.textAlign = al; x.strokeStyle = 'rgba(8,14,26,.85)'; x.lineWidth = 3; x.strokeText(t, a, b); x.fillStyle = col; x.fillText(t, a, b); };
      const dots = Tv.places.map((q) => ({ x: q.sx, y: q.sy, q, n: q.n.replace(', South Rim', '').replace(' Mountains', '').replace('Santa Catalina', 'Catalinas').replace('Downtown ', near ? 'Downtown ' : '').replace('Camelback and Scottsdale', 'Camelback') }));
      if (near) for (const a of W.airports) if (a.twr) dots.push({ x: a.x, y: a.y, n: a.id, a });
      for (const q of dots) used.push([X(q.x) - 5, Y(q.y) - 5, X(q.x) + 5, Y(q.y) + 5]);
      for (const q of dots) {
        const a = X(q.x), b = Y(q.y); if (a < -4 || b < -4 || a > w + 4 || b > h + 4) continue; if (q.q) marks.push({ a, b, q: q.q }); x.font = (q.a ? '400 9.5px' : '700 10.5px') + ' "B612", sans-serif'; const tw = x.measureText(q.n).width, r = q.a ? 2.6 : 3.8;
        x.fillStyle = q.a ? '#8fb4ff' : '#fff'; x.strokeStyle = '#14213a'; x.lineWidth = 1.5; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); x.stroke();
        const spots = [[a + 7, b, 'left', a + 7], [a - 7, b, 'right', a - 7 - tw], [a, b - 11, 'center', a - tw / 2], [a, b + 11, 'center', a - tw / 2]], ok = spots.find((t) => t[3] > 2 && t[3] + tw < w - 2 && !used.some((k) => t[3] < k[2] && t[3] + tw > k[0] && t[1] - 6 < k[3] && t[1] + 6 > k[1])); if (!ok) continue;
        used.push([ok[3], ok[1] - 6, ok[3] + tw, ok[1] + 6]); word(q.n, ok[0], ok[1], ok[2], q.a ? '#cfdcff' : '#fff');
      }
      if (near) { x.font = '700 10px "B612 Mono", monospace'; for (const f of SIM.airspace.feats) if (f.c === 'B' || f.c === 'C') { const t = (f.hi[0] / 100) + '/' + (f.lo[1] === 'SFC' ? 'SFC' : f.lo[0] / 100), a = X(f.lab[0]), b = Y(f.lab[1]), tw = x.measureText(t).width / 2; if (a < tw || a > w - tw || b < 8 || b > h - 8 || used.some((k) => a - tw < k[2] && a + tw > k[0] && b - 6 < k[3] && b + 6 > k[1])) continue; used.push([a - tw, b - 6, a + tw, b + 6]); word(t, a, b, 'center', f.c === 'B' ? '#a9c8ff' : '#ff9add'); } }
      const ac = sim.ac; x.save(); x.translate(X(ac.x), Y(ac.y)); x.rotate(ac.psi); x.fillStyle = '#ffd21f'; x.strokeStyle = '#14213a'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(0, -9); x.lineTo(6, 7); x.lineTo(0, 3.5); x.lineTo(-6, 7); x.closePath(); x.fill(); x.stroke(); x.restore();
    }
    draw();
    c.addEventListener('click', (e) => {
      const r = c.getBoundingClientRect(), mx = (e.clientX - r.left) * w / r.width, my = (e.clientY - r.top) * h / r.height; let best = null; for (const q of marks) { const d = Math.hypot(q.a - mx, q.b - my); if (d < 17 && (!best || d < best.d)) best = { d, q: q.q }; }
      if (best) { Tv.go(best.q); return; } const gx = cx + (mx - w / 2) / s, gy = cy - (my - h / 2) / s; if (SIM.data.inBounds(gx, gy)) Tv.go({ x: gx, y: gy, psi: sim.ac.psi, altFt: U.startAlt(gx, gy), tip: 'Level at ' + fmtInt(U.startAlt(gx, gy)) + ' ft. ' + SIM.travel.near(gx, gy) });
    });
    p.appendChild(el('h3', '', 'Places')); const grid = el('div', 'cards'); for (const q of Tv.places) { const b = el('button', 'card'); b.appendChild(q.pic); b.appendChild(el('span', 'ct', '<b>' + esc(q.n) + '</b><small>' + esc(q.d) + '</small>')); b.addEventListener('click', () => Tv.go(q)); grid.appendChild(b); } p.appendChild(grid);
  }

  function airspace(p) {
    p.appendChild(el('p', 'note', 'Step through a group, or jump to one. Each stop lights up its airspace and says what it asks of you.'));
    for (const g of Tv.groups()) {
      const stops = Tv.stopsOf(g.list), box = el('div', 'grp'), go = el('button', 'pri', 'Step through'); box.appendChild(el('div', '', '<b>' + esc(g.n) + '</b><small>' + esc(g.d) + '</small>')); go.addEventListener('click', () => Tv.browse(stops, 0)); box.appendChild(go);
      const chips = el('div', 'chips'); stops.forEach((s, i) => { const b = el('button', '', esc(s.chip)); b.title = s.t; b.addEventListener('click', () => Tv.browse(stops, i)); chips.appendChild(b); }); box.appendChild(chips); p.appendChild(box);
    }
  }

  function tours(p) {
    for (const t of Tv.tours()) { const b = el('button', 'row', '<div><b>' + esc(t.n) + '</b><span>' + esc(t.d) + '</span></div><em>' + t.stops.length + ' stops</em>'); b.addEventListener('click', () => Tv.browse(t.stops, 0, { play: true })); const r = el('div', 'rows'); r.appendChild(b); p.appendChild(r); }
    p.appendChild(el('h3', '', 'Flights')); const rows = el('div', 'rows');
    for (const sc of SIM.here.flights) { const b = el('button', 'row', '<div><b>' + esc(sc.t) + '</b><span>' + esc(sc.d) + '</span></div><em>' + (sc.overview ? 'overview' : sc.rwy ? 'on runway' : sc.final ? 'on final' : fmtInt(sc.alt) + ' ft') + '</em>'); b.addEventListener('click', () => { U.closeSheet(); sim.runScenario(sc); }); rows.appendChild(b); } p.appendChild(rows);
    const T = SIM.flight.TYPES, spec = el('div', 'spec'); p.appendChild(el('h3', '', 'Aircraft'));
    for (const k of ['SR22T', 'SR20']) { const t = T[k]; spec.appendChild(el('div', '', '<b>' + t.name + '</b><span class="note" style="display:block">' + t.engine + '</span><dl><dt>Cruise</dt><dd>' + t.book.cruise + '</dd><dt>Climb</dt><dd>' + t.book.climb + '</dd><dt>Ceiling</dt><dd>' + t.book.ceiling + '</dd><dt>Stall</dt><dd>' + t.book.stall + '</dd></dl>')); } p.appendChild(spec);
  }

  function airports(p) {
    const f = el('input', 'find'); f.type = 'search'; f.id = 'aptFind'; f.placeholder = 'Find an airport'; f.setAttribute('aria-label', 'Find an airport'); f.autocomplete = 'off'; p.appendChild(f); p.appendChild(el('p', 'note', 'Go sets you down five miles out. Express flies the whole leg from here in seconds and lists every airspace on the way.')); const list = el('div'); p.appendChild(list);
    const here = SIM.here.code, all = W.airports.slice().sort((a, b) => ((b.s === here) - (a.s === here)) || (b.twr - a.twr) || a.id.localeCompare(b.id));
    const fill = () => {
      const q = f.value.trim().toLowerCase(); list.textContent = '';
      for (const a of all) {
        if (q && !(a.id + ' ' + a.n + ' ' + (a.c || '') + (a.s === here ? '' : ' ' + a.s)).toLowerCase().includes(q)) continue; const r = el('div', 'apt', '<span class="id ' + (a.twr ? 't' : 'n') + '">' + esc(a.id) + '</span><div>' + esc(a.n) + '<small>' + esc(a.c || '') + (a.s && a.s !== here ? ', ' + (a.s === 'ON' ? 'Ontario' : a.s) : '') + ' \u00b7 ' + fmtInt(a.el) + ' ft \u00b7 ' + (a.twr ? 'tower' : 'non-towered') + '</small></div>');
        const b = [['Go', () => Tv.go({ x: a.x, y: a.y - 5 * NM, psi: 0, altFt: Math.ceil((a.el + 2500) / 500) * 500, tip: a.n + ' is five miles ahead.' })], ['Runway', () => sim.jumpRunway(a)], ['Express', () => Tv.express({ x: a.x, y: a.y, n: a.id, el: a.el })]], row = el('div', 'three'); for (const [t, fn] of b) { const k = el('button', '', t); k.setAttribute('aria-label', t + ', ' + a.n); k.addEventListener('click', () => { U.closeSheet(); fn(); }); row.appendChild(k); } r.appendChild(row); list.appendChild(r);
      }
      if (!list.children.length) list.appendChild(el('p', '', 'No airport matches. Try an identifier such as ' + SIM.here.example + ' or a city.'));
    };
    f.addEventListener('input', fill); fill();
  }
};
/* Merge volumes that share a name and limits (a zone drawn in several pieces is one stop), and give each a short tag. */
SIM.travel.stopsOf = (list) => {
  const m = new Map(); for (const f of list) { const k = [f.c, f.n, f.s, f.lo, f.hi].join('|'); if (m.has(k)) m.get(k).push(f); else m.set(k, [f]); }
  return [...m.values()].map((fs) => { const f = fs[0], s = SIM.travel.stopFor(fs), t = SIM.ui.title; s.chip = f.c === 'B' ? (f.g === SIM.here.homeB ? '' : f.g.slice(0, 3) + ' ') + f.s.replace('Area ', '') : f.c === 'C' ? (f.ca ? f.s.replace('Canada, ', '') : f.g === 'TUSC' ? f.s.replace(' Intl surface area', ' core').replace(' AFB surface area', ' core') : f.g.slice(0, 3) + (/Surface/.test(f.s) ? ' core' : ' ' + limitText(f.lo)) + (f.tni ? ' to ' + limitText(f.hi) : '')) : f.c === 'D' ? f.id + (f.ca && f.id === 'CYAM' ? ' Canada' : '') + (f.lo[1] === 'AGL' ? (f.id === 'CYQG' ? ' riverside' : ' raised part') : f.hi[0] < 2600 && f.tni ? ' under ' + limitText(f.hi) : '') : f.c === 'SFRA' || f.c === 'FFZ' ? f.s.replace(' Sector', '').replace(' Flight-Free Zone', ' FFZ') : f.c === 'SATR' ? f.s.replace(' sector', '') : /^[RPA]$/.test(f.c) ? f.n : t(f.n.replace(' MOA', '')); return s; });
};
/* The nearest named thing, for "you are here" messages. */
SIM.travel.near = (x, y) => {
  let b = null; for (const p of SIM.data.world.places) { const d = Math.hypot(p.x - x, p.y - y); if (!b || d < b.d) b = { d, n: p.n, x: p.x, y: p.y }; } if (!b) return '';
  if (b.d < 6 * NM) return 'Over ' + b.n + '.'; const dir = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(wrap360(Math.atan2(x - b.x, y - b.y) * R2D) / 45) % 8]; return Math.round(b.d / NM) + ' NM ' + dir + ' of ' + b.n + '.';
};
