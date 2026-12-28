'use strict';
/* The start screen: choose where to begin. It works from a small index of both states (SIM.index), so it is there at once, while the
   data of the state on show is fetched behind it. It can be opened again in flight; another state then starts the page afresh.
   It has two steps: the states as outlines, then the map of the one that was picked. Fly works from either.
   A start is { st, at, rw, how } at an airport, { st, place } or { st, flight }. The same thing in a link: #karb-24, #kdtw-21l-final. */
SIM.start = (() => {
  const St = { on: false }, X = SIM.index, KEYS = Object.keys(SIM.states), HOW = { ramp: 'At the FBO', rwy: 'On the runway', air: 'After takeoff', final: 'On final' }, fbo = (st, id) => (SIM.fbo[st] || []).find((f) => f[0] === id);
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; }, esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const first = (st) => Object.assign({ st, how: 'air' }, SIM.states[st].first);
  let pick = first('mi'), busy = false, was = false, timer = 0;

  /* The index as objects: airports with positions in metres, places and flights with theirs. */
  const DATA = {};
  for (const k of KEYS) {
    const S = SIM.states[k], I = X[k], P = Object.assign(Object.create(SIM.proj), I.proj), apt = I.apt.map((a) => ({ id: a[0], n: a[1], c: a[2], s: a[3], twr: a[4], el: a[5], x: a[6] * 1e3, y: a[7] * 1e3, rw: a[8] })), at = (id) => apt.find((a) => a.id === id);
    const places = S.places.map((p, i) => { const s = P.fwd(p[8], p[7]), q = p[9] ? null : P.fwd(p[4], p[3]); return { n: p[0], d: p[2], alt: p[5], i, x: s[0], y: s[1], fx: q ? q[0] : s[0], fy: q ? q[1] : s[1], psi: q ? (p[6] - P.conv(q[0], q[1])) * D2R : 0 }; });
    const flights = S.flights.map((f) => { const a = at(f.at || (f.overview && f.overview.at) || (f.final && f.final.at)), g = places.find((p) => p.n.startsWith('Grand Canyon')), b = a && f.nm ? (f.brg - P.conv(a.x, a.y)) * D2R : 0, o = a ? { x: a.x + Math.sin(b) * (f.nm || 0) * NM, y: a.y + Math.cos(b) * (f.nm || 0) * NM } : { x: g.x, y: g.y }; const r = a && (f.final || f.rwy) && (a.rw.find((k) => f.final && (k[0] === f.final.rw || k[1] === f.final.rw)) || a.rw[0]), turn = r ? (r[4] + (f.final && r[1] === f.final.rw ? 180 : 0)) * D2R : 0; if (f.final) { o.x -= Math.sin(turn) * f.final.nm * NM; o.y -= Math.cos(turn) * f.final.nm * NM; } return { t: f.t, d: f.d, x: o.x, y: o.y, psi: r ? turn : f.hdg !== undefined ? (f.hdg - P.conv(o.x, o.y)) * D2R : f.corridor ? (f.dir === 'N' ? 0 : Math.PI) : null }; });
    DATA[k] = { S, I, P, apt, at, places, flights };
  }
  const D = () => DATA[pick.st], one = () => $('start').classList.contains('first'), last = {};   // last: what was picked in each state
  /* Position and heading of a start, near enough for the map and for choosing what to fetch first. */
  function spot(p) {
    const d = DATA[p.st]; if (p.spot) { const q = d.P.fwd(p.spot.lon, p.spot.lat); return { x: q[0], y: q[1], psi: 0 }; } if (p.place) { const q = d.places.find((k) => k.n === p.place); return { x: q.fx, y: q.fy, psi: q.psi }; } if (p.flight) return d.flights.find((k) => k.t === p.flight);
    const a = d.at(p.at), r = a.rw.find((k) => k[0] === p.rw || k[1] === p.rw) || a.rw[0], psi = (r[4] + (r[1] === p.rw ? 180 : 0)) * D2R, go = p.how === 'air' ? r[2] * FT / 2 + 500 : p.how === 'final' ? -3 * NM : 0; return { x: a.x + Math.sin(psi) * go, y: a.y + Math.cos(psi) * go, psi };
  }
  /* The end of the longest runway that points into the usual westerly wind. */
  const usual = (a) => { const r = a.rw[0], off = (d) => Math.abs(wrap180(d - 240)); return off(r[4]) <= off(r[4] + 180) ? r[0] : r[1]; };

  /* ---------------- links ---------------- */
  const KEEP = 'as3d.spot';   // an address is never put into a link
  St.link = (p) => (p.spot ? (() => { try { sessionStorage.setItem(KEEP, JSON.stringify(p.spot)); } catch (e) { /* the saved one is used */ } return 'my-house'; })() : p.place ? slug(p.place) : p.flight ? slug(p.flight) : slug(p.at) + '-' + slug(p.rw) + (p.how === 'air' ? '' : '-' + p.how));
  St.fromLink = (h) => {
    h = slug(decodeURIComponent(h || location.hash.slice(1))); if (!h) return null; if (h === 'my-house') { let s = null; try { s = JSON.parse(sessionStorage.getItem(KEEP) || 'null'); sessionStorage.removeItem(KEEP); } catch (e) { /* none */ } s = s || SIM.finder.saved(); return s && DATA[s.st] ? { st: s.st, spot: s } : null; } const m = /^([a-z0-9]{3,4})(?:-(\d{1,2}[lcr]?))?(?:-(rwy|final|air|ramp))?$/.exec(h);
    for (const st of KEYS) {
      const d = DATA[st], p = d.places.find((k) => slug(k.n) === h), f = d.flights.find((k) => slug(k.t) === h); if (p) return { st, place: p.n }; if (f) return { st, flight: f.t }; if (!m) continue;
      const a = d.at(m[1].toUpperCase()); if (a) { const rw = (m[2] || '').toUpperCase().padStart(/[LCR]$/i.test(m[2] || '') ? 3 : 2, '0'); return { st, at: a.id, rw: a.rw.some((r) => r[0] === rw || r[1] === rw) ? rw : usual(a), how: m[3] || 'air' }; }
    }
    return null;
  };

  /* ---------------- fetching ---------------- */
  /* What the first picture needs: the state-wide layers, the home city's heights, and the close-ups around the start. */
  St.files = (p) => {
    const q = spot(p), R = X[p.st].reg, near = Object.keys(R).filter((n) => { const b = R[n]; return q.x / 1e3 > b[0] - 12 && q.x / 1e3 < b[2] + 12 && q.y / 1e3 > b[1] - 12 && q.y / 1e3 < b[3] + 12; });
    return ['world.json', 'h_base.txt', 'h_base.webp', 'k_st.webp', 'w_st.webp', 'c_st.webp', 'h_home.txt', 'h_home.webp', 'w_home.webp', 'k_home.webp', ...near.flatMap((n) => ['h_' + n + '.txt', 'h_' + n + '.webp', 'w_' + n + '.webp', 'c_' + n + '.webp'])].filter((f, i, l) => l.indexOf(f) === i && SIM.files[SIM.states[p.st].dir + f]);
  };
  function ahead() {   // a moment after the choice settles
    clearTimeout(timer); if (SIM.ready || busy || one()) return; const p = pick;
    timer = setTimeout(() => { if (SIM.ready || busy) return; const F = SIM.data; if (SIM.here !== SIM.states[p.st]) F.open(SIM.states[p.st]); F.fetchAhead(St.files(p)); }, SIM.here ? 450 : 0);
  }

  /* ---------------- the map ---------------- */
  const V = { x: 0, y: 0, s: 1e-3, w: 0, h: 0, pics: {} };
  function picture(st, name, box) {
    const k = st + name; if (V.pics[k]) return V.pics[k]; const o = V.pics[k] = { c: null, tiny: null, r: box.map((v) => v * 1e3) }, im = new Image();
    im.onload = () => {   // pictures fade out at their edges: the close-up into the state, the state into a blurred copy of itself
      const c = o.c = document.createElement('canvas'), w = c.width = im.naturalWidth, h = c.height = im.naturalHeight, x = c.getContext('2d'); x.drawImage(im, 0, 0); const e = name === 'map' ? 0.03 : 0.09; if (name === 'map') { const t = o.tiny = document.createElement('canvas'); t.width = 14; t.height = 16; const y = t.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(im, 0, 0, 14, 16); }
      x.globalCompositeOperation = 'destination-in'; for (const [q, r] of [[w, 0], [0, h]]) { const g = x.createLinearGradient(0, 0, q, r); g.addColorStop(0, 'transparent'); g.addColorStop(e, '#000'); g.addColorStop(1 - e, '#000'); g.addColorStop(1, 'transparent'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
      draw();
    };
    im.src = 'data/' + SIM.states[st].dir + name + '.webp'; return o;
  }
  const size = () => { const c = $('sCv'), b = $('sMap').getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 3); V.w = Math.max(b.width, 10); V.h = Math.max(b.height, 10); c.width = Math.round(V.w * d); c.height = Math.round(V.h * d); return c.getContext('2d'); };
  const whole = (f) => { const b = D().I.box, q = spot(pick), sw = V.w / ((b[2] - b[0]) * 1e3), sh = V.h / ((b[3] - b[1]) * 1e3); return f === 'wide' ? { x: q.x, y: q.y, s: Math.max(sw, sh) } : { x: (b[0] + b[2]) * 500, y: (b[1] + b[3]) * 500, s: Math.min(sw, sh) }; };   // all of it, or as much as fills the space around the start
  const local = () => { const q = spot(pick), low = V.h < 260, s = Math.min(V.w, V.h * 1.5) / (low ? 150e3 : 230e3); return { x: q.x, y: q.y - (low ? 16 / s : 0), s }; };   // on a short map, closer in and clear of the buttons below
  const keep = () => { const b = D().I.box.map((v) => v * 1e3); V.s = clamp(V.s, Math.min(V.w / (b[2] - b[0]), V.h / (b[3] - b[1])) * 0.98, 4e-3); const hw = V.w / 2 / V.s, hh = V.h / 2 / V.s, mid = (a, z, v, half) => (z - a < 2 * half ? (a + z) / 2 : clamp(v, a + half, z - half)); V.x = mid(b[0], b[2], V.x, hw); V.y = mid(b[1], b[3], V.y, hh); };
  const home = () => (V.w > 520 && V.h > 480 ? whole('wide') : local()), open = () => Object.assign(V, home()); let move = 0, fresh = true;   // fresh: nobody has moved the map yet, so it follows a change of size
  function glide(to, ms) {   // ease to a view
    fresh = false; cancelAnimationFrame(move); const a = { x: V.x, y: V.y, s: V.s }, t0 = performance.now(), T = matchMedia('(prefers-reduced-motion:reduce)').matches || !St.on ? 1 : ms || 420;
    const step = (now) => { const t = clamp((now - t0) / T, 0, 1), e = t * t * (3 - 2 * t); V.x = lerp(a.x, to.x, e); V.y = lerp(a.y, to.y, e); V.s = a.s * Math.pow(to.s / a.s, e); keep(); draw(); if (t < 1) move = requestAnimationFrame(step); }; move = requestAnimationFrame(step);
  }
  const PX = (x) => V.w / 2 + (x - V.x) * V.s, PY = (y) => V.h / 2 - (y - V.y) * V.s;
  function draw() {
    if (!St.on || one()) return; const x = $('sCv').getContext('2d'), k = $('sCv').width / V.w, d = D(), S = d.S, mpp = 1 / V.s; x.setTransform(k, 0, 0, k, 0, 0); x.fillStyle = S.travelMap.back; x.fillRect(0, 0, V.w, V.h); x.imageSmoothingQuality = 'high'; { const p = picture(pick.st, 'map', d.I.box); if (p.tiny) { x.drawImage(p.tiny, 0, 0, V.w, V.h); x.fillStyle = 'rgba(14,22,40,.42)'; x.fillRect(0, 0, V.w, V.h); } }
    for (const [n, b] of [['map', d.I.box], ['map_home', d.I.home]]) { const p = picture(pick.st, n, b); if (p.c) x.drawImage(p.c, PX(p.r[0]), PY(p.r[3]), (p.r[2] - p.r[0]) * V.s, (p.r[3] - p.r[1]) * V.s); }
    x.lineJoin = 'round'; x.strokeStyle = 'rgba(255,255,255,.62)'; x.lineWidth = 1.1; for (const p of d.I.line) { x.beginPath(); for (let i = 0; i < p.length; i += 2) x[i ? 'lineTo' : 'moveTo'](PX(p[i] * 1e3), PY(p[i + 1] * 1e3)); x.stroke(); }
    for (const [c, col, fill, w] of [['D', '#a9c6ff', null, 1], ['C', '#ff9add', 'rgba(230,60,170,.16)', 1.4], ['B', '#cfe0ff', 'rgba(50,100,240,.10)', 1.5]]) {
      x.strokeStyle = col; x.lineWidth = w; x.setLineDash(c === 'D' ? [4, 3] : []); for (const [t, p] of d.I.air) if (t === c && (c !== 'D' || mpp < 700)) { x.beginPath(); for (let i = 0; i < p.length; i += 2) x[i ? 'lineTo' : 'moveTo'](PX(p[i] * 1e3), PY(p[i + 1] * 1e3)); x.closePath(); if (fill) { x.fillStyle = fill; x.fill(); } x.stroke(); }
    }
    x.setLineDash([]); x.textBaseline = 'middle'; const used = [], q = spot(pick), qx = PX(q.x), qy = PY(q.y), word = (t, a, b, al, col) => { x.textAlign = al; x.strokeStyle = 'rgba(8,14,26,.85)'; x.lineWidth = 3; x.strokeText(t, a, b); x.fillStyle = col; x.fillText(t, a, b); };
    // the picked start: an airplane pointing the way it will fly, with a flag that names it
    const name = pick.spot ? pick.spot.n : pick.place || pick.flight || pick.at + ' ' + pick.rw; x.font = '700 13px "B612",sans-serif'; const nw = x.measureText(name).width + 14, fx = clamp(qx - nw / 2, 4, V.w - nw - 4), fy = qy > 52 ? qy - 40 : qy + 18; used.push([fx - 3, fy - 3, fx + nw + 3, fy + 25], [qx - 13, qy - 13, qx + 13, qy + 13]);
    if (mpp <= 560) for (const a of d.apt) if (a.twr) { const u = PX(a.x), v = PY(a.y); used.push([u - 5, v - 5, u + 5, v + 5]); }
    for (const a of d.apt) {
      const u = PX(a.x), v = PY(a.y), here = a.s === S.code; if (u < -5 || v < -5 || u > V.w + 5 || v > V.h + 5 || (!a.twr && mpp > 1100) || (!here && mpp > 900)) continue; const r = a.twr ? (mpp > 900 ? 3 : 4.2) : mpp > 600 ? 1.8 : 2.8;
      x.beginPath(); x.arc(u, v, r, 0, 7); x.fillStyle = a.twr ? '#2f6cff' : '#e05ab4'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = r > 2.5 ? 1.4 : 0.8; x.stroke();
      if (mpp > (a.twr ? 560 : 240)) continue; x.font = '700 10.5px "B612",sans-serif'; const w = x.measureText(a.id).width, spots = [[u + 7, v, 'left', u + 7], [u - 7, v, 'right', u - 7 - w], [u, v - 11, 'center', u - w / 2], [u, v + 11, 'center', u - w / 2]], ok = spots.find((s) => s[3] > 2 && s[3] + w < V.w - 2 && !used.some((b) => s[3] < b[2] && s[3] + w > b[0] && s[1] - 6 < b[3] && s[1] + 6 > b[1])); if (ok) { used.push([ok[3], ok[1] - 6, ok[3] + w, ok[1] + 6]); word(a.id, ok[0], ok[1], ok[2], a.twr ? '#e3edff' : '#ffd9f0'); }
    }
    x.save(); x.translate(qx, qy); x.beginPath(); x.arc(0, 0, 15, 0, 7); x.fillStyle = 'rgba(255,210,31,.28)'; x.fill(); x.fillStyle = '#ffd21f'; x.strokeStyle = '#14213a'; x.lineWidth = 1.6; x.beginPath(); if (q.psi === null) x.arc(0, 0, 5.5, 0, 7); else { x.rotate(q.psi); x.moveTo(0, -11); x.lineTo(7.5, 8.5); x.lineTo(0, 4.5); x.lineTo(-7.5, 8.5); x.closePath(); } x.fill(); x.stroke(); x.restore();
    x.fillStyle = '#f7f4ea'; x.strokeStyle = '#14213a'; x.lineWidth = 1; x.beginPath(); x.rect(fx + 0.5, fy + 0.5, nw, 22); x.fill(); x.stroke(); x.fillStyle = '#14213a'; x.font = '700 13px "B612",sans-serif'; x.textAlign = 'center'; x.fillText(name, fx + nw / 2, fy + 12);
  }
  function bindMap() {
    const m = $('sMap'), pts = new Map(); let moved = 0, pinch = 0; const at = (e) => { const b = $('sCv').getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const zoom = (f, a, b) => { const wx = V.x + (a - V.w / 2) / V.s, wy = V.y - (b - V.h / 2) / V.s; V.s *= f; keep(); V.x = wx - (a - V.w / 2) / V.s; V.y = wy + (b - V.h / 2) / V.s; keep(); };
    m.addEventListener('pointerdown', (e) => { if (busy || e.target.closest('button')) return; fresh = false; cancelAnimationFrame(move); try { m.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ } pts.set(e.pointerId, at(e)); if (pts.size === 1) moved = 0; pinch = 0; });
    m.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return; const q = at(e), dx = q[0] - p[0], dy = q[1] - p[1]; pts.set(e.pointerId, q); moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 1) { V.x -= dx / V.s; V.y += dy / V.s; keep(); } else { const [a, b] = [...pts.values()], w = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(w / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = w; moved += 9; } draw();
    });
    const up = (e) => {
      const p = pts.get(e.pointerId); if (!p) return; pts.delete(e.pointerId); pinch = 0; if (e.type !== 'pointerup' || moved > 8 || pts.size) return;
      const d = D(), mpp = 1 / V.s; let b = null; for (const a of d.apt) { if ((!a.twr && mpp > 1100) || (a.s !== d.S.code && mpp > 900)) continue; const r = Math.hypot(PX(a.x) - p[0], PY(a.y) - p[1]) - (a.twr ? 7 : 0); if (r < 24 && (!b || r < b.r)) b = { r, a }; } if (b) St.choose({ st: pick.st, at: b.a.id, rw: usual(b.a), how: pick.how || 'air' }, true);
    };
    m.addEventListener('pointerup', up); m.addEventListener('pointercancel', up); m.addEventListener('wheel', (e) => { if (busy) return; fresh = false; const p = at(e); zoom(Math.exp(-e.deltaY * 0.0016), p[0], p[1]); draw(); e.preventDefault(); }, { passive: false });
  }

  /* ---------------- the states ---------------- */
  /* Each state's outline, filled with its own satellite picture and airspace. */
  function states() {
    const box = $('sStates'), path = (l) => l.map((p) => 'M' + p.map((v, i) => (i % 2 ? -v : v) + (i % 2 ? ' ' : ',')).join('') + 'Z').join('');
    for (const k of KEYS) {
      const { S, I } = DATA[k], e = [1e9, 1e9, -1e9, -1e9], b = el('button', 'st'), own = (p) => { let u = 0, v = 0, n = false; const m = p.length / 2; for (let i = 0; i < p.length; i += 2) { u += p[i] / m; v += p[i + 1] / m; } for (const s of I.shape) for (let i = 0, j = s.length - 2; i < s.length; j = i, i += 2) if ((s[i + 1] > v) !== (s[j + 1] > v) && u < (s[j] - s[i]) * (v - s[i + 1]) / (s[j + 1] - s[i + 1]) + s[i]) n = !n; return n; }, of = (c) => path(I.air.filter((a) => a[0] === c && own(a[1])).map((a) => a[1])), d = path(I.shape); for (const p of I.shape) p.forEach((v, i) => { const y = i % 2, q = y ? -v : v; e[y] = Math.min(e[y], q); e[y + 2] = Math.max(e[y + 2], q); });
      b.innerHTML = '<div><b>' + esc(S.name) + '</b><span>' + esc(S.lead) + '</span></div><svg viewBox="' + [e[0] - 6, e[1] - 6, e[2] - e[0] + 12, e[3] - e[1] + 12].map(Math.round).join(' ') + '" aria-hidden="true"><clipPath id="cut-' + k + '"><path d="' + d + '"/></clipPath><path class="land" d="' + d + '"/><g clip-path="url(#cut-' + k + ')"><image href="data/' + S.dir + 'map.webp" x="' + I.box[0] + '" y="' + -I.box[3] + '" width="' + (I.box[2] - I.box[0]) + '" height="' + (I.box[3] - I.box[1]) + '" preserveAspectRatio="none"/><path class="c" d="' + of('C') + '"/><path class="b" d="' + of('B') + '"/></g><path class="edge" d="' + d + '"/></svg>';
      b.type = 'button'; b.addEventListener('click', () => St.pick(k)); box.appendChild(b);
    }
  }
  const step = (first) => { $('start').classList.toggle('first', first); $('sTitle').textContent = first ? (SIM.ready ? 'Pick a state' : 'USA Airspace Trainer') : D().S.name; $('sSub').textContent = first ? (SIM.ready ? '' : 'Pick a state, or just press Fly.') : 'Choose where to start.'; $('sNote').textContent = 'A study aid, not for navigation.' + (first ? ' Imagery: EOX, NASA.' : ''); };
  St.states = () => { if (busy) return; hits(false); pick = first('mi'); step(true); fill(); };
  St.pick = (st) => { if (busy) return; pick = last[st] || first(st); step(false); size(); places(); fill(); Object.assign(V, whole()); keep(); draw(); glide(home(), 700); ahead(); if (matchMedia('(hover:hover)').matches) $('sFly').focus({ preventScroll: true }); };

  /* ---------------- choosing ---------------- */
  St.choose = (p, still) => { const other = p.st !== pick.st; pick = last[p.st] = p; if (other) places(); fill(); hits(false); if (!still || other) glide(V.w > 520 && V.h > 480 && !p.place ? Object.assign(spot(p), { s: Math.max(V.s, whole('wide').s) }) : local()); else draw(); ahead(); };
  /* The latest report from the airport that is picked, and the runway end its wind favors. One small request, good for ten minutes. */
  const heard = {};
  async function report(a) {
    const box = $('sWx'); if (box._id !== a.id) { box._id = a.id; box.textContent = ''; } if (!/^K[A-Z]{3}$/.test(a.id)) return; if (!heard[a.id] || Date.now() - heard[a.id].t > 6e5) heard[a.id] = { t: Date.now(), p: SIM.wx.peek({ id: a.id, n: a.n, el: a.el, x: a.x, y: a.y }).catch(() => null) };
    const R = await heard[a.id].p; if (!R || pick.at !== a.id) return; const o = SIM.wx.say(R); let b = null; if (R.kt >= 4 && !R.vrb) for (const r of a.rw) for (const [n, h] of [[r[0], r[4]], [r[1], r[4] + 180]]) { const w = Math.cos((h - R.dir) * D2R) * R.kt + (r[3] ? 3 : 0) + r[2] / 4000; if (!b || w > b.w) b = { w, n }; }
    box.innerHTML = '<i data-c="' + o.cat + '">' + o.cat + '</i>Wind ' + esc(o.wind) + (b ? ', favors runway ' + esc(b.n) : '') + '. ' + esc(o.vis.replace(/^./, (c) => c.toUpperCase())) + ', ' + esc(o.sky) + '.';
  }
  const seg = (box, items, on, fn) => { box.textContent = ''; for (const [k, t, tip] of items) { const b = el('button', k === on ? 'on' : '', esc(t)); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k === on); if (tip) b.setAttribute('aria-label', tip); b.addEventListener('click', () => { if (!busy) fn(k); }); box.appendChild(b); } };
  function fill() {
    const d = D(), S = d.S; if (!one()) $('sTitle').textContent = S.name;
    $('sCred').textContent = 'Imagery: ' + S.imagery; seg($('sReg'), [['all', 'All of ' + S.name], ['home', S.home]], '', (k) => { if (k === 'all') glide(whole()); else { const b = d.I.home; glide({ x: (b[0] + b[2]) * 500, y: (b[1] + b[3]) * 500, s: Math.min(V.w / ((b[2] - b[0]) * 1e3), V.h / ((b[3] - b[1]) * 1e3)) * 1.05 }); } });
    for (const c of $('sPlaces').children) { const on = c._n === pick.place; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); }
    const rw = $('sRw'), how = $('sHow'); rw.hidden = how.hidden = !pick.at; let go;
    if (pick.at) {
      const a = d.at(pick.at), r = a.rw.find((k) => k[0] === pick.rw || k[1] === pick.rw); $('sName').textContent = a.n; $('sInfo').textContent = a.id + ' \u00b7 ' + (a.twr ? 'control tower' : 'no tower') + ' \u00b7 ' + fmtInt(a.el) + ' ft \u00b7 runway ' + fmtInt(r[2]) + ' ft' + (r[3] ? '' : ', unpaved');
      seg(rw, a.rw.flatMap((k) => [k[0], k[1]]).map((e) => [e, e, 'Runway ' + e]), pick.rw, (e) => St.choose(Object.assign({}, pick, { rw: e }), true)); if (pick.how === 'ramp' && !fbo(pick.st, a.id)) pick.how = 'air'; seg(how, Object.entries(HOW).filter(([k]) => k !== 'ramp' || fbo(pick.st, a.id)), pick.how, (k) => St.choose(Object.assign({}, pick, { how: k }), true));
      const on = rw.querySelector('.on'); if (on) rw.scrollLeft = on.offsetLeft - rw.clientWidth / 2 + on.offsetWidth / 2; go = pick.how === 'ramp' ? a.id + ', parked at ' + fbo(pick.st, a.id)[1][0] : a.id + ' runway ' + pick.rw + ', ' + SIM.sim.HOW[pick.how];
    } else if (pick.spot) { $('sName').textContent = pick.spot.n; $('sInfo').textContent = pick.spot.d + '. You circle it at 1,000 feet.'; go = 'circling ' + pick.spot.n; } else { const q = pick.place ? d.places.find((k) => k.n === pick.place) : d.flights.find((k) => k.t === pick.flight); $('sName').textContent = pick.place || pick.flight; $('sInfo').textContent = q.d.replace(/\.?$/, '.') + (pick.place ? ' In the air at ' + fmtInt(q.alt) + ' ft.' : ''); go = pick.place || pick.flight; }
    $('sGoing').textContent = go; if (pick.at && !one()) report(d.at(pick.at)); else { $('sWx').textContent = ''; $('sWx')._id = ''; }
  }
  function places() {
    const box = $('sPlaces'), d = D(), rows = Math.ceil(d.places.length / 5), url = 'data/' + d.S.dir + 'places.webp', has = SIM.files[d.S.dir + 'places.webp']; box.textContent = ''; box.scrollLeft = 0;
    for (const p of d.places) { const b = el('button', 'pc', '<span>' + esc(p.n) + '</span>'); b.type = 'button'; b._n = p.n; if (has) { b.style.backgroundImage = 'url(' + url + ')'; b.style.backgroundSize = '500% ' + rows * 100 + '%'; b.style.backgroundPosition = (p.i % 5) * 25 + '% ' + (rows > 1 ? Math.floor(p.i / 5) / (rows - 1) * 100 : 0) + '%'; } b.addEventListener('click', () => { if (!busy) St.choose({ st: pick.st, place: p.n }); }); box.appendChild(b); }
  }

  /* ---------------- search across both states ---------------- */
  function hits(open) {
    const box = $('sHits'), q = $('sQ').value.trim().toLowerCase(); box.textContent = ''; box.hidden = !open; if (!open) { $('sQ').value = ''; return; } if (!q) { offer(box); return; }
    const out = []; for (const st of KEYS) {
      const d = DATA[st], home = st === pick.st ? 0 : 1; for (const a of d.apt) { const id = a.id.toLowerCase(), s = (a.n + ' ' + a.c).toLowerCase(), k = id === q || id === 'k' + q ? 0 : id.startsWith(q) || id.startsWith('k' + q) ? 1 : s.startsWith(q) ? 2 : s.includes(' ' + q) ? 3 : s.includes(q) ? 5 : -1; if (k >= 0) out.push({ k: k + home * 0.5 + (a.twr ? 0 : 0.3) + (a.s === d.S.code ? 0 : 0.6), t: a.id + ' ' + a.n, d: a.c + ', ' + (a.s === 'ON' ? 'Ontario' : a.s), kind: 'Airport', p: { st, at: a.id, rw: usual(a), how: 'air' } }); }
      for (const p of d.places) { const s = p.n.toLowerCase(), k = s.startsWith(q) ? 1.8 : s.includes(q) ? 2.6 : -1; if (k >= 0) out.push({ k: k + home * 0.5, t: p.n, d: d.S.name, kind: 'Place', p: { st, place: p.n } }); }
      for (const f of d.flights) { const s = (f.t + ' ' + f.d).toLowerCase(), k = f.t.toLowerCase().includes(q) ? 3.2 : s.includes(q) ? 5.5 : -1; if (k >= 0) out.push({ k: k + home * 0.5, t: f.t, d: d.S.name, kind: 'Flight', p: { st, flight: f.t } }); }
    }
    out.sort((a, b) => a.k - b.k); for (const o of out.slice(0, 12)) { const b = el('button', 'hit', '<b>' + esc(o.t) + '</b><span>' + esc(o.d) + '</span><em>' + o.kind + '</em>'); b.type = 'button'; b.addEventListener('click', () => { $('sQ').blur(); St.choose(o.p); }); box.appendChild(b); }
    const text = $('sQ').value.trim(); if (text.length > 5 && (/\d+\s+\S/.test(text) || !out.length)) box.insertBefore(look(text), /^\d+\s/.test(text) ? box.firstChild : null); else if (!out.length) box.appendChild(el('p', 'note', 'Nothing by that name in Michigan or Arizona. Try an identifier such as KTVC, a city, or a street address.')); box.scrollTop = 0;
  }
  const hit = (s, kind) => { const b = el('button', 'hit', '<b>' + esc(s.n) + '</b><span>' + esc(s.d) + '</span><em>' + kind + '</em>'); b.type = 'button'; b.addEventListener('click', () => { $('sQ').blur(); St.choose({ st: s.st, spot: s }); }); return b; };
  /* A street address is looked up only when asked for. */
  function look(text) {
    const b = el('button', 'hit', '<b>Look up \u201c' + esc(text) + '\u201d</b><span>as a street address</span><em>Address</em>'); b.type = 'button';
    b.addEventListener('click', async () => { const box = $('sHits'), say = (t) => { box.innerHTML = '<p class="note">' + esc(t).replace('web version', SIM.live.web) + '</p>'; }; $('sQ').blur(); say('Looking\u2026'); try { const l = await SIM.finder.ask(text, pick.st); if (!l.length) say('No such address in Michigan or Arizona. Add the city, and check the spelling.'); else { box.textContent = ''; for (const s of l) box.appendChild(hit(s, 'Address')); box.appendChild(el('p', 'note', 'Search by © OpenStreetMap contributors')); } } catch (e) { say(SIM.finder.why(e)); } }); return b;
  }
  /* What to offer before anything is typed: the house that was found last time, and this device's own location. */
  function offer(box) {
    const s = SIM.finder.saved(); if (s) box.appendChild(hit(s, 'My house')); const b = el('button', 'hit', '<b>Use my location</b><span>and circle it</span><em>Location</em>'); b.type = 'button'; b.addEventListener('click', async () => { box.innerHTML = '<p class="note">Asking this device\u2026</p>'; try { const q = await SIM.finder.here(); $('sQ').blur(); St.choose({ st: q.st, spot: q }); } catch (e) { box.innerHTML = '<p class="note">' + esc(e.message) + '</p>'; } }); box.appendChild(b);
  }

  /* ---------------- opening, loading, closing ---------------- */
  St.progress = (text, f) => { $('sFlyT').textContent = text; $('sFill').style.width = Math.round(f * 100) + '%'; };
  St.fail = (text) => { busy = false; const s = $('start'); s.classList.remove('busy'); s.classList.add('err'); $('sNote').textContent = text; $('sFlyT').textContent = 'Try again'; $('sGoing').textContent = ''; $('sFill').style.width = '0'; $('sFly').disabled = false; $('sFly').onclick = () => location.reload(); };
  /* Show the loading state for a start and hand it over. */
  St.go = () => {
    if (busy) return; const p = pick; hits(false);
    if (SIM.ready && SIM.here === SIM.states[p.st]) { St.close(); SIM.sim.begin(p); return; }
    busy = true; clearTimeout(timer); $('start').classList.add('busy'); $('sFly').disabled = true;
    if (SIM.ready) { St.progress('Opening ' + SIM.states[p.st].name, 0.05); location.hash = St.link(p); setTimeout(() => location.reload(), 60); return; }   // the other state: start afresh with its data
    SIM.sim.load(SIM.states[p.st], p);
  };
  St.wait = (t) => { busy = true; clearTimeout(timer); $('start').classList.add('busy'); $('sFly').disabled = true; $('sGoing').textContent = t; };
  St.show = (p) => {
    if (p) pick = p; else if (SIM.ready && SIM.here !== SIM.states[pick.st]) pick = first(SIM.here.key); St.on = true; const s = $('start'); s.hidden = false; step(!p && !SIM.ready); s.classList.remove('off', 'busy', 'err'); busy = false; $('sFly').disabled = false; $('sBack').hidden = !SIM.ready; $('sFlyT').textContent = 'Fly'; $('sFill').style.width = '0';
    if (SIM.ready) { was = SIM.sim.paused; SIM.sim.paused = true; } size(); places(); fill(); fresh = true; open(); keep(); draw(); ahead(); if (!one() && matchMedia('(hover:hover)').matches) $('sFly').focus({ preventScroll: true });
  };
  St.close = () => { if (!St.on) return; St.on = false; busy = false; if (SIM.ready) SIM.sim.paused = was; const s = $('start'); s.classList.add('off'); setTimeout(() => { if (!St.on) s.hidden = true; }, 480); };
  St.init = () => {
    states(); bindMap(); $('sUp').addEventListener('click', St.states); $('sFly').onclick = St.go; $('sBack').addEventListener('click', St.close); $('sQ').addEventListener('input', () => hits(true)); $('sQ').addEventListener('focus', () => hits(true)); $('sQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = $('sHits').querySelector('button'); if (b) b.click(); } else if (e.key === 'Escape') { hits(false); $('sQ').blur(); } e.stopPropagation(); });
    $('start').addEventListener('pointerdown', (e) => { if (!e.target.closest('#sFind')) hits(false); }); $('start').addEventListener('keydown', (e) => { if (e.key === 'Escape' && St.on) { if (SIM.ready) St.close(); else if (!one()) St.states(); } });
    const fit = () => { if (St.on && !one()) { size(); if (fresh) open(); keep(); draw(); } }; window.addEventListener('resize', fit); if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe($('sMap')); if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
  };
  return St;
})();
SIM.sim.start();
