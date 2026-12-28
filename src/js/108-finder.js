'use strict';
/* Find a house. An address is looked up with OpenStreetMap's search (Nominatim) and, when that does not know the house, with the Census
   Bureau's. The airplane circles the place at a thousand feet, and the house is lit up. The address goes nowhere else and is kept, if
   at all, only in this browser. */
SIM.finder = (() => {
  const F = { spot: null, near: false, picking: false }, U = SIM.live, KEY = 'as3d.home', el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; }, esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  let open = false, was = 3, last = 0; const asked = new Map();

  /* ---------------- looking up ---------------- */
  const STATE = { Michigan: 'mi', Arizona: 'az', MI: 'mi', AZ: 'az' }, BOX = { mi: '-90.6,48.3,-82.0,41.6', az: '-115.0,37.1,-108.9,31.2' }, NAMED = /\b(mi|mich|michigan|az|ariz|arizona)\b/i;
  async function osm(q, st) {
    const wait = last + 1100 - Date.now(); last = Date.now() + Math.max(wait, 0); if (wait > 0) await new Promise((r) => setTimeout(r, wait));   // at most one search a second
    const c = new AbortController(), t = setTimeout(() => c.abort(), 9e3);
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=us&q=' + encodeURIComponent(q) + (st ? '&bounded=1&viewbox=' + BOX[st] : ''), { signal: c.signal, credentials: 'omit' }); if (!r.ok) throw new Error('status ' + r.status);
      const o = []; for (const p of await r.json()) { const a = p.address || {}, s = STATE[a.state]; if (!s) continue; const road = a.road || '', n = (a.house_number ? a.house_number + ' ' : '') + (road || p.name || String(p.display_name).split(',')[0]), d = [a.city || a.town || a.village || a.hamlet || a.municipality || a.county, a.state].filter(Boolean).join(', '); if (!o.some((v) => v.n === n && v.d === d)) o.push({ st: s, n, d, lon: +p.lon, lat: +p.lat, num: a.house_number || '', road, via: 'osm' }); } return o;
    } finally { clearTimeout(t); }
  }
  /* The Census Bureau answers only by way of a script. It runs in a frame of its own that can reach nothing here but the message it sends back. */
  const census = (q) => new Promise((ok, no) => {
    const f = document.createElement('iframe'), end = (g, v) => { clearTimeout(t); removeEventListener('message', hear); f.remove(); g(v); }, t = setTimeout(() => end(no, new Error('slow')), 9e3), name = (s) => String(s || '').toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
    const hear = (e) => {
      if (e.source !== f.contentWindow) return; const l = e.data && e.data.found; if (!Array.isArray(l)) { end(no, new Error('census')); return; }
      const o = []; for (const m of l.slice(0, 6)) { const a = m && m.addressComponents || {}, c = m && m.coordinates || {}, s = STATE[a.state], num = (/^\d+[A-Z]?\b/.exec(m && m.matchedAddress || '') || [''])[0]; if (!s || !Number.isFinite(c.x) || !Number.isFinite(c.y)) continue; const road = [a.preDirection, name(a.preType), name(a.streetName), name(a.suffixType), a.suffixDirection].filter(Boolean).join(' '); o.push({ st: s, n: (num + ' ' + road).trim(), d: name(a.city) + ', ' + (s === 'mi' ? 'Michigan' : 'Arizona'), lon: c.x, lat: c.y, num, road, rough: true, via: 'census' }); } end(ok, o);
    };
    addEventListener('message', hear); f.setAttribute('sandbox', 'allow-scripts'); f.hidden = true; f.title = 'Address search';
    f.srcdoc = '<script>const say=(m)=>parent.postMessage(m,"*");function cb(r){say({found:r&&r.result&&r.result.addressMatches})}<\/script><script src="https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&amp;format=jsonp&amp;callback=cb&amp;address=' + encodeURIComponent(q) + '" onerror="say({})"><\/script>'; document.body.appendChild(f);
  });
  /* Resolves to a list of { st, n, d, lon, lat, num, road, via }; throws when neither search can be reached. st: the state to prefer. */
  F.ask = async (text, st) => {
    const q = text.trim().replace(/\s+/g, ' '), k = st + '|' + q.toLowerCase(), named = NAMED.test(q); if (asked.has(k)) return asked.get(k); if (U.blocked) throw new Error('blocked'); let first = [], fail = null, got = false;
    for (const s of named ? [null] : [st, st === 'mi' ? 'az' : 'mi']) {
      let l = []; try { l = await osm(q, s); got = true; } catch (e) { if (U.blocked) throw new Error('blocked'); fail = e; }
      if (/^\d/.test(q) && !l.some((v) => v.num)) try { l = (await census(s ? q + ', ' + s.toUpperCase() : q)).concat(l); got = true; } catch (e) { fail = fail || e; }   // no such number on the street map
      if (l.some((v) => v.num)) { asked.set(k, l); return l; } first = first.concat(l.filter((v) => !first.some((w) => w.n === v.n && w.d === v.d)));
    }
    if (!got) throw fail; asked.set(k, first); return first;
  };
  F.credit = (l) => 'Search by ' + [['osm', '\u00a9 OpenStreetMap contributors'], ['census', 'the U.S. Census Bureau']].filter(([k]) => l.some((v) => v.via === k)).map((v) => v[1]).join(' and ');
  /* Where this device is, if it says so. */
  F.here = () => new Promise((ok, no) => { if (!navigator.geolocation) { no(new Error('This browser does not share a location.')); return; } navigator.geolocation.getCurrentPosition((p) => { const lon = p.coords.longitude, lat = p.coords.latitude, st = lat > 41.6 && lat < 48.3 && lon > -90.6 && lon < -82 ? 'mi' : lat > 31.2 && lat < 37.1 && lon > -115 && lon < -108.9 ? 'az' : ''; if (st) ok({ st, n: 'Your location', d: SIM.states[st].name, lon, lat, num: '', road: '' }); else no(new Error('That is outside Michigan and Arizona.')); }, (e) => no(new Error(e.code === 1 ? 'Location is turned off for this page.' : 'The location could not be found.')), { enableHighAccuracy: true, timeout: 12000, maximumAge: 6e4 }); });
  F.saved = () => { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && SIM.states[s.st] && s.lon ? s : null; } catch (e) { return null; } };
  F.save = (s) => { try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch (e) { /* storage may be unavailable */ } };
  F.why = (e) => (e && e.message === 'blocked' ? 'Address search needs the web version of this simulator.' : 'The address search did not answer. Try again in a moment.');

  /* ---------------- going there ---------------- */
  const RING = 620;
  /* A start that circles the place to the left, a thousand feet above the ground, slow enough to look. */
  F.start = (s) => {
    const p = SIM.proj.fwd(s.lon, s.lat), D = SIM.data; let g = 0; for (let i = 0; i < 12; i++) g = Math.max(g, D.ground(p[0] + Math.sin(i / 6 * Math.PI) * RING, p[1] + Math.cos(i / 6 * Math.PI) * RING)); const alt = Math.round((g / FT + 1000) / 50) * 50, a = 2.5; 
    return { x: p[0] + Math.sin(a) * RING, y: p[1] + Math.cos(a) * RING, psi: a - Math.PI / 2, altFt: alt, kias: 100, ring: { x: p[0], y: p[1], r: RING, alt }, spot: s, tip: s.n + ' is off the left wing. Move the stick to fly on.' };
  };
  F.go = (s) => { SIM.ui.closeSheet(); SIM.travel.go(F.start(s)); };
  /* The airplane was put somewhere: remember what it circles, if anything. */
  F.arrive = (o) => { if (F.near) F.leave(true); real(); if (!o.spot) return; F.spot = o.spot; open = true; const p = SIM.proj.fwd(o.spot.lon, o.spot.lat); SIM.homes.mark = { x: p[0], y: p[1], house: false, since: performance.now() }; F.save(o.spot); for (const q of SIM.airspace.stackAt(o.x, o.y, SIM.data.ground(o.x, o.y) / FT)) if (/^[BCD]$/.test(q.f.c)) SIM.aware.clear(q.f); };

  /* Which of the real buildings is it? By its address where the data has one, then by the house number on the street map, then the nearest home. */
  const short = (t) => t.toUpperCase().replace(/[.,]/g, '').replace(/\b(NORTH|SOUTH|EAST|WEST)\b/g, (m) => m[0]).replace(/\b(STREET|AVENUE|DRIVE|ROAD|LANE|COURT|PLACE|BOULEVARD|CIRCLE|TRAIL|PARKWAY|TERRACE)\b/g, (m) => ({ STREET: 'ST', AVENUE: 'AVE', DRIVE: 'DR', ROAD: 'RD', LANE: 'LN', COURT: 'CT', PLACE: 'PL', BOULEVARD: 'BLVD', CIRCLE: 'CIR', TRAIL: 'TRL', PARKWAY: 'PKWY', TERRACE: 'TER' }[m])).replace(/\s+/g, ' ').trim();
  function settle() {
    const m = SIM.homes.mark, s = F.spot, H = SIM.homes; if (!m || m.house || !s || !H.ready(m.x, m.y)) return; if (SIM.streets.tiles.size && !SIM.streets.n && performance.now() - m.since < 9e3) return; let b = null;
    if (s.num && s.road && !s.fixed) { const want = short(s.num + ' ' + s.road); for (const q of H.tiles.values()) { if (q.st !== 'ok' || !q.adr) continue; const i = q.adr.findIndex((a) => a && short(a) === want); if (i >= 0) { const x = q.x + q.info[i * 6], y = q.y + q.info[i * 6 + 1]; if (Math.hypot(x - m.x, y - m.y) < 900) b = { x, y }; } } }
    if (!b && s.num && !s.fixed) { const n = SIM.streets.numbers(m.x, m.y, s.rough ? 220 : 130).find((v) => v[0] === s.num); if (n) b = H.at(n[1], n[2], 14); }
    if (!b) { const l = H.around(m.x, m.y, s.rough ? 75 : 55), cost = (q) => q.d + (q.a < 70 ? 22 : 0) + (q.kind > 2 ? 12 : 0); b = l.find((q) => q.d < 1 && q.a > 40) || l.sort((p, q) => cost(p) - cost(q))[0]; } if (b) set(b);   // a garage is not the house
  }
  function set(b) { const m = SIM.homes.mark, ac = SIM.sim.ac; m.x = b.x; m.y = b.y; m.house = true; if (ac.ring) { ac.ring.x = b.x; ac.ring.y = b.y; } if (F.near && !F.picking) { SIM.sim.orbit.tx = b.x; SIM.sim.orbit.ty = b.y; } }

  /* No one circles a house in the clouds. Where they hang below 1,500 feet, or the air is thick, it is shown on a clear day instead, and
     the card says so. The real weather, and the real hour if that was changed for daylight, come back with the next start. */
  let why = '', lit = false; const dark = () => SIM.sky.sunEl < -0.05;
  function clear() {
    const W = SIM.wx, m = SIM.homes.mark, ac = SIM.sim.ac; if (!m || !ac.ring || W.mode !== 'live' || !W.now || !W.about(m.x, m.y)) return; const w = W.sky(), b = (w.base - SIM.data.ground(m.x, m.y)) / FT, low = w.share > 0.55 && b < 1500, thick = w.vis && w.vis < 4800; if (!low && !thick) return;
    why = low ? 'Shown on a clear day: the clouds there are at ' + fmtInt(Math.max(100, Math.round(b / 100) * 100)) + ' feet just now.' : 'Shown on a clear day: it is misty there just now.'; W.pick(0); W.brief = true; SIM.ui.wxPanel(); SIM.ground.show();
  }
  const day = () => { lit = true; SIM.ui.setHour(13); SIM.ground.show(); };
  const real = () => { why = ''; if (SIM.wx.brief) SIM.wx.pick('live'); if (lit && !SIM.sim.live && SIM.scene.S.hour === 13) { const n = SIM.sky.now(); SIM.ui.setHour(n.hour, true); } lit = false; };

  /* ---------------- closer ---------------- */
  /* How far below the house to aim, as a share of the distance, so that it stands in the middle of what the card leaves free. */
  F.lift = (el) => { const h = SIM.ui.h, c = document.getElementById('gnd').getBoundingClientRect(), y = ((SIM.ui.w < h ? 130 : 56) + (c.height ? c.top : h)) / 2; return clamp(1 - y / (h / 2), 0, 0.5) * SIM.scene.S.tan[1] / Math.max(Math.cos(el * D2R), 0.4); };
  /* A slow turn around the house from just above the roofs. */
  F.closer = (o) => { const m = SIM.homes.mark, s = SIM.sim, S = SIM.scene.S; if (!m) return; const q = Object.assign({ x: m.x, y: m.y, z: SIM.data.ground(m.x, m.y) + 3, dist: SIM.ui.w < SIM.ui.h ? 88 : 105, az: deg(Math.atan2(S.eye[0] - m.x, S.eye[1] - m.y)), el: 24, zs: 1 }, o || {}); q.low = F.lift(q.el); if (!F.near) was = s.zsOverview; F.near = true; document.body.classList.add('near'); s.zsOverview = 1; SIM.travel.glide(q, { T: 2.2, then: () => { Object.assign(s.orbit, { tx: q.x, ty: q.y, dist: q.dist, az: q.az, el: q.el, lift: null }); } }); s.view = 'overview'; SIM.ui.syncView(); SIM.ground.show(); };
  const deg = (r) => r * R2D;
  F.leave = (cut) => { if (!F.near) return; F.near = F.picking = false; document.body.classList.remove('near'); SIM.sim.zsOverview = was; if (!cut) SIM.travel.stop(false, 'chase'); SIM.ground.show(); };
  /* The ground point under a place on the screen. */
  F.under = (px, py) => {
    const S = SIM.scene.S, B = S.basis, u = (px / SIM.ui.w * 2 - 1) * S.tan[0], v = (1 - py / SIM.ui.h * 2) * S.tan[1], d = V3.norm(V3.add(B.f, V3.add(V3.scale(B.r, u), V3.scale(B.u, v)))); if (d[2] > -0.01) return null; let t = 0, x = S.eye[0], y = S.eye[1]; for (let i = 0; i < 8; i++) { t = (S.eye[2] - (SIM.data.ground(x, y) + 2.6) * S.zs) / -d[2]; x = S.eye[0] + d[0] * t; y = S.eye[1] + d[1] * t; } return t > 0 && t < 4000 ? [x, y] : null;
  };
  /* True if the tap was for us. */
  F.tap = (px, py) => {
    if (!F.picking) return false; const g = F.under(px, py), b = g && SIM.homes.at(g[0], g[1], 9); if (!b) { SIM.ui.tip('No building there. Tap a roof.', 2500); return true; }
    F.picking = false; const q = SIM.proj.inv(b.x, b.y); Object.assign(F.spot, { lon: q[0], lat: q[1], fixed: true }); set(b); F.save(F.spot); F.closer(); return true;
  };

  const TYPE = ['', 'A home', 'An apartment building', 'A farm building', 'A shop, office or public building', 'An industrial building'];
  /* The card under the view: what is circled and what can be done next. */
  F.card = (ac) => {
    if (!F.spot || !open || SIM.travel.g || SIM.start.on || !SIM.homes.mark) return null; const m = SIM.homes.mark, s = F.spot, off = Math.hypot(ac.x - m.x, ac.y - m.y); if (!F.near && (off > 5200 || SIM.sim.view === 'overview')) return null;
    const b = m.house && SIM.homes.at(m.x, m.y, 6), done = () => { open = false; ac.ring = null; if (F.near) F.leave(); SIM.ground.show(); }, ask = () => { F.picking = true; F.closer({ dist: 210, el: 58 }); };
    if (F.picking) return { key: 'pick', ttl: 'Which one is it?', txt: 'Drag to turn, pinch to zoom, then tap the right roof.', B: [['Cancel', () => { F.picking = false; F.closer(); }]] };
    const say = b ? (TYPE[b.kind] || 'A building') + ', ' + fmtInt(Math.round(b.a * 10.764 / 10) * 10) + ' sq ft on the ground.' : U.blocked ? 'Real houses are only in the web version.' : !U.on ? 'Real neighborhoods are off. Turn them on in Layers.' : 'Looking for the house\u2026';
    const night = dark(), more = (night ? [['Daylight', day]] : []).concat(b && (F.near || !night) ? [['Not this house', ask]] : []), note = [F.near ? say : s.d + (why || night ? '.' : ''), F.near ? '' : why, night ? 'It is dark there now.' : ''].filter(Boolean).join(' ');
    return { key: 'home' + F.near + (b ? b.x : say) + night + why, ttl: s.n, txt: note, B: (F.near ? [['Fly on', done, 1]] : [['Look closer', () => F.closer(), 1], ['Fly on', done]]).concat(more) };
  };
  let t0 = 0; F.tick = (now) => { if (now - t0 < 300) return; t0 = now; settle(); clear(); if (F.near && SIM.sim.view !== 'overview') { F.near = F.picking = false; document.body.classList.remove('near'); SIM.sim.zsOverview = was; } };
  /* The pin over the house. */
  F.pin = (put, sprite) => { const m = SIM.homes.mark, s = F.spot; if (!m || !s) return; const b = m.house ? SIM.homes.at(m.x, m.y, 6) : null; put(m.x, m.y, SIM.data.ground(m.x, m.y) + (b ? b.h : 8) + 2, 120, 9e4, () => sprite(s.n)); };

  /* ---------------- the search box in the Travel panel ---------------- */
  F.box = (p) => {
    p.appendChild(el('h3', '', 'Find a house')); const f = el('form', 'ask'), i = el('input', 'find'), b = el('button', 'pri', 'Find'), out = el('div', 'rows'), say = (t) => { out.innerHTML = t ? '<p class="note">' + esc(t).replace('web version', U.web) + '</p>' : ''; }; i.type = 'search'; i.placeholder = 'Street address and city'; i.setAttribute('aria-label', 'Street address and city'); i.autocomplete = 'street-address'; b.type = 'submit'; f.append(i, b); p.append(f, out);
    const row = (s, tag) => { const r = el('button', 'row', '<div><b>' + esc(s.n) + '</b><span>' + esc(s.d) + '</span></div><em>' + tag + '</em>'); r.type = 'button'; r.addEventListener('click', () => { if (s.st === SIM.here.key) F.go(s); else { SIM.ui.closeSheet(); SIM.start.show({ st: s.st, spot: s }); } }); return r; };
    const idle = () => { out.textContent = ''; const s = F.saved(); if (s) { const w = el('div', 'kept'); w.append(row(s, 'saved')); const x = el('button', '', 'Forget'); x.type = 'button'; x.addEventListener('click', () => { F.save(null); F.spot = null; SIM.homes.mark = null; idle(); }); w.append(x); out.append(w); } const g = el('button', '', 'Use my location'); g.type = 'button'; g.addEventListener('click', async () => { say('Asking this device\u2026'); try { const s = await F.here(); out.textContent = ''; out.append(row(s, 'go')); } catch (e) { say(e.message); } }); out.append(g, el('p', 'note', 'An address goes only to OpenStreetMap\u2019s search, or the Census Bureau\u2019s if that has no answer, and is kept only in this browser.')); };
    f.addEventListener('submit', async (e) => { e.preventDefault(); if (i.value.trim().length < 4) return; i.blur(); say('Looking\u2026'); try { const l = await F.ask(i.value, SIM.here.key); if (!l.length) say('No such address in Michigan or Arizona. Add the city, and check the spelling.'); else { out.textContent = ''; for (const s of l) out.append(row(s, 'go')); out.append(el('p', 'note', F.credit(l))); } } catch (q) { say(F.why(q)); } }); i.addEventListener('input', () => { if (!i.value) idle(); }); i.addEventListener('keydown', (e) => e.stopPropagation()); idle();
  };
  return F;
})();
