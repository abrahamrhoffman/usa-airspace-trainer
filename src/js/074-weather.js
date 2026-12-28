'use strict';
/* The weather outside, now. The nearest airport that reports to the National Weather Service gives the surface wind, visibility, clouds,
   temperature and pressure; Open-Meteo's forecast models fill in what no station sees: winds and temperatures aloft, cloud tops, high
   cloud, and snow on the ground across the state. Both answer any web page. Where they cannot be reached the air is calm and clear, and
   the panel says so. It is for the look and feel of the day, never for a real flight. */
SIM.wx = (() => {
  const W = { mode: 'live', state: 'off', now: null, why: '', near: 30 * NM, every: 10 * 6e4 };   // mode: 'live', or the number of a sky picked by hand
  const NWS = 'https://api.weather.gov/stations/', OM = 'https://api.open-meteo.com/v1/forecast?', LV = [975, 925, 850, 800, 700, 600, 500, 400, 300];
  const AMT = { FEW: 0.19, SCT: 0.42, BKN: 0.76, OVC: 1, VV: 1 }, WORD = { FEW: 'few', SCT: 'scattered', BKN: 'broken', OVC: 'overcast', VV: 'sky hidden above' };
  let old = null, mix = 1, asked = 0, at = null, job = null, tried = 0; const dead = {};

  const get = async (u, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 9000); try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } };
  const num = (v, a, b) => (typeof v === 'number' && isFinite(v) && v >= a && v <= b ? v : null), val = (o, a, b) => num(o && o.value, a, b);
  const toward = (dir, ms) => [-Math.cos(dir * D2R) * ms, -Math.sin(dir * D2R) * ms];   // a wind is named for where it comes from; this is where it goes: north, east

  /* ---------------- reading the two services ---------------- */
  /* One observation. Any field can be missing; a report older than two and a half hours is not the weather now. */
  function station(j, a) {
    const p = j && j.properties; if (!p) return null; const t = Date.parse(p.timestamp); if (!(Date.now() - t < 9e6)) return null;
    const kt = val(p.windSpeed, 0, 400), dir = val(p.windDirection, 0, 360), gust = val(p.windGust, 0, 500), T = val(p.temperature, -60, 60), pa = val(p.barometricPressure, 9e4, 1.1e5), vis = val(p.visibility, 0, 2e5), L = [];
    if (kt === null && vis === null && T === null) return null;
    for (const c of Array.isArray(p.cloudLayers) ? p.cloudLayers.slice(0, 8) : []) { const b = val(c.base, 0, 15000); if (AMT[c.amount] && b !== null) L.push({ c: c.amount, a: AMT[c.amount], agl: b, z: b + a.el * FT }); }
    const raw = typeof p.rawMessage === 'string' ? p.rawMessage.replace(/[^ -~]/g, '').slice(0, 220) : '', said = (raw.split(' RMK')[0] + ' ' + (Array.isArray(p.presentWeather) ? p.presentWeather.map((w) => String(w && w.rawString || '')).join(' ') : ''));
    const has = (re) => { const m = re.exec(said); return m ? (m[1] === '+' ? 1 : m[1] === '-' ? 0.32 : 0.62) : 0; };
    return { t, id: a.id, name: a.n, x: a.x, y: a.y, elev: a.el * FT, raw, kt: kt === null ? null : kt / 1.852, dir, gust: gust === null ? null : gust / 1.852, vis, T, Td: val(p.dewpoint, -70, 40), qnh: pa === null ? null : pa / 100, layers: L.sort((q, r) => q.agl - r.agl), sky: Array.isArray(p.cloudLayers) && p.cloudLayers.length > 0,
      rain: has(/(?:^| )([+-]?)(?:TS|SH|FZ|VC)*(?:RA|DZ|UP)/), snow: has(/(?:^| )([+-]?)(?:SH|BL|DR)*(?:SN|SG|PL|GS)/), ts: /(?:^| )[+-]?TS/.test(said) };
  }
  /* The forecast model at one point, between its last hour and the next. */
  function model(j) {
    const c = j && j.current, h = j && j.hourly; if (!c || !h || !h.time) return null; const k = clamp((Date.now() / 1000 - h.time[0]) / 3600, 0, 1), H = (n, a, b) => { const v = h[n]; if (!v) return null; const p = num(v[0], a, b), q = num(v[1], a, b); return p === null ? q : q === null ? p : lerp(p, q, k); };
    const up = []; for (const l of LV) { const z = H('geopotential_height_' + l + 'hPa', -500, 12000), s = H('wind_speed_' + l + 'hPa', 0, 300), T = H('temperature_' + l + 'hPa', -90, 60); let d = null; { const q = h['wind_direction_' + l + 'hPa']; if (q && num(q[0], 0, 360) !== null) d = wrap360(q[0] + wrap180((num(q[1], 0, 360) === null ? q[0] : q[1]) - q[0]) * k); } if (z !== null && s !== null && d !== null) { const [n, e] = toward(d, s * KT); up.push({ z, n, e, T, cc: (H('cloud_cover_' + l + 'hPa', 0, 100) || 0) / 100 }); } }
    const code = num(c.weather_code, 0, 99) || 0, wet = num(c.precipitation, 0, 100) || 0, sn = (code > 70 && code < 78) || code === 85 || code === 86, force = clamp(0.2 + wet * 0.8, 0.2, 1);   // mm in a quarter of an hour
    return { t: c.time * 1000, elev: num(j.elevation, -100, 5000) || 0, kt: num(c.wind_speed_10m, 0, 200), dir: num(c.wind_direction_10m, 0, 360), gust: num(c.wind_gusts_10m, 0, 250), vis: num(c.visibility, 0, 3e5), T: num(c.temperature_2m, -60, 60), Td: num(c.dew_point_2m, -70, 40), qnh: num(c.pressure_msl, 900, 1080), up: up.sort((a, b) => a.z - b.z),
      low: (H('cloud_cover_low', 0, 100) || 0) / 100, mid: (H('cloud_cover_mid', 0, 100) || 0) / 100, high: (H('cloud_cover_high', 0, 100) || 0) / 100, cape: H('cape', 0, 9000) || 0, blh: H('boundary_layer_height', 0, 6000) || 300, rain: code >= 51 && !sn && code < 95 || code >= 95 ? force : 0, snow: sn ? force : 0, ts: code >= 95 };
  }

  /* Put the two together: what a person at the airport reported comes first, the model fills the gaps. */
  function merge(s, m) {
    const a = s || {}, b = m || {}, or = (k, d) => (a[k] !== null && a[k] !== undefined ? a[k] : b[k] !== null && b[k] !== undefined ? b[k] : d), R = { t: a.t || b.t, id: a.id || null, name: a.name || '', x: a.x, y: a.y, raw: a.raw || '', from: (s ? 1 : 0) + (m ? 2 : 0) };
    R.elev = s ? s.elev : b.elev; R.kt = or('kt', 0); R.dir = or('dir', 0); R.vrb = !!(s && s.kt !== null && s.kt > 0 && s.dir === null); R.gust = s && s.kt !== null ? s.gust : R.kt > 12 && b.gust > R.kt + 8 ? b.gust : null; R.T = or('T', 15 - 0.0065 * R.elev); R.Td = or('Td', R.T - 12); R.qnh = or('qnh', 1013.25); R.far = !s || s.vis === null || s.vis > 15500; R.vis = R.far ? Math.max(b.vis || 0, s ? 24e3 : 0) || 4e4 : s.vis;
    if (!s && b.vis && b.vis < 15500) { R.vis = b.vis; R.far = false; } R.up = b.up || []; R.cape = b.cape || 0; R.blh = b.blh || 400; R.high = b.high || 0; R.rain = s ? s.rain : b.rain || 0; R.snow = s ? s.snow : b.snow || 0; R.ts = s ? s.ts : !!b.ts; R.layers = s && s.sky ? s.layers : [];
    if (!(s && s.sky) && m) {   // no report of the sky: put a layer where the model has cloud, or at the height where rising air would make it
      const lcl = Math.max(200, 125 * (R.T - R.Td)), name = (v) => (v > 0.88 ? 'OVC' : v > 0.55 ? 'BKN' : v > 0.28 ? 'SCT' : 'FEW'), first = (z0, z1) => { const q = R.up.find((u) => u.cc > 0.3 && u.z - R.elev > z0 && u.z - R.elev < z1); return q ? q.z - R.elev : null; };
      if (m.low > 0.08) { const g = first(60, 2100) || Math.min(lcl, 1900); R.layers.push({ c: name(m.low), a: m.low, agl: g, z: g + R.elev }); } if (m.mid > 0.15) { const g = first(2100, 6500) || 3600; R.layers.push({ c: name(m.mid), a: m.mid, agl: g, z: g + R.elev }); }
    } else if (m && m.mid > 0.3 && !R.layers.some((l) => l.agl > 2600) && (R.layers.length ? R.layers[R.layers.length - 1].a < 0.9 : true)) { const g = 4300; R.layers.push({ c: null, a: m.mid, agl: g, z: g + R.elev }); }   // ceilometers look no higher than 12,000 ft
    R.sky = sky(R); R.cat = category(R); return R;
  }
  function category(R) { const c = R.layers.find((l) => l.a > 0.55), g = c ? c.agl / FT : 1e5, v = R.far ? 99 : R.vis / 1609; return g < 500 || v < 1 ? 'LIFR' : g < 1000 || v < 3 ? 'IFR' : g <= 3000 || v <= 5 ? 'MVFR' : 'VFR'; }
  /* What the clouds and the air should look like: one deep layer, one thin one above it, and high cloud. */
  function sky(R) {
    const L = R.layers, low = L.find((l) => l.a > 0.55) || L[0], over = low && L.find((l) => l.z > low.z + 500 && l.a > 0.28), o = { share: 0, base: R.elev + 3000, top: R.elev + 4000, flat: 0, s2: 0, z2: R.elev + 5000, high: clamp(R.high * 1.3, 0, 1), vis: R.vis, elev: R.elev, rain: R.rain, snow: R.snow };
    if (low) {
      const heap = R.blh > 600 && low.a < 0.6; o.share = low.a; o.base = low.z; o.flat = low.a > 0.55 ? 1 : heap ? 0 : 0.45; let top = low.z + (R.ts ? 6000 : low.a > 0.55 ? 650 : 420 + Math.min(R.blh, 1800) * 0.45);
      for (const u of R.up) if (u.z > low.z && u.z < low.z + 3500 && u.cc > 0.45 && u.z > top) top = u.z; else if (u.z > top + 900) break; o.top = clamp(top, low.z + 260, low.z + (R.ts ? 7500 : 3200));
      if (over) { o.s2 = over.a; o.z2 = Math.max(over.z, o.top + 250); }
    }
    return o;
  }

  /* ---------------- asking ---------------- */
  const stations = (x, y) => SIM.data.world.airports.filter((a) => /^K[A-Z]{3}$/.test(a.id) && a.fr && (a.fr.WX || a.fr.ATIS) && !(dead[a.id] > Date.now())).map((a) => ({ a, d: Math.hypot(a.x - x, a.y - y) })).sort((p, q) => p.d - q.d).slice(0, 4).filter((q) => q.d < 60 * NM);
  /* Ask for the weather at a place. Resolves when there is an answer, or when there will not be one. */
  W.ask = (x, y) => {
    if (job) return job; at = [x, y]; asked = Date.now(); if (W.state !== 'live') W.state = 'asking'; const st = SIM.here;
    job = (async () => {
      const [lon, lat] = SIM.proj.inv(x, y), v = ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'cape', 'boundary_layer_height']; for (const l of LV) v.push(...['temperature', 'wind_speed', 'wind_direction', 'geopotential_height', 'cloud_cover'].map((n) => n + '_' + l + 'hPa'));
      const fc = get(OM + 'latitude=' + lat.toFixed(3) + '&longitude=' + lon.toFixed(3) + '&current=temperature_2m,dew_point_2m,precipitation,snowfall,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility&hourly=' + v.join(',') + '&forecast_hours=2&wind_speed_unit=kn&timeformat=unixtime').then(model).catch((e) => { W.why = String(e && e.message || e); return null; });
      const ob = (async () => { for (const { a } of stations(x, y)) { try { const s = station(await get(NWS + a.id + '/observations/latest', 7000), a); if (s) return s; dead[a.id] = Date.now() + 18e5; } catch (e) { if (/^\d+$/.test(e && e.message)) dead[a.id] = Date.now() + 36e5; else return null; } } return null; })();
      const [m, s] = await Promise.all([fc, ob]); if (SIM.here !== st) return false; if (!m && !s) { if (!W.now) W.state = 'none'; tried++; return false; }
      tried = 0; old = W.now; W.now = merge(s, m); W.state = 'live'; mix = old && SIM.ready ? 0 : 1; if (SIM.ready && SIM.ui.wxPanel) SIM.ui.wxPanel(); return true;
    })().catch((e) => { console.warn('weather', e); return false; }).then((ok) => { job = null; return ok; });
    return job;
  };
  /* Snow on the ground, all over the state at once: a grid of points and the high peaks, spread over the land by distance and by height. */
  W.snow = { map: null, w: 0, h: 0, max: 0, tex: null };
  W.askSnow = async () => {
    const D = SIM.data, b = D.base, P = [], nx = 8, ny = 9, x1 = b.x0 + b.w * b.cell, y1 = b.y0 + b.h * b.cell, st = SIM.here; if (W.snow.map || W.snow.busy) return; W.snow.busy = true;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) P.push([lerp(b.x0, x1, (i + 0.5) / nx), lerp(b.y0, y1, (j + 0.5) / ny)]); for (const p of (D.world.peaks || []).slice(0, 24)) P.push([p.x, p.y]);
    try {
      const ll = P.map((p) => SIM.proj.inv(p[0], p[1])), j = await get(OM + 'latitude=' + ll.map((q) => q[1].toFixed(2)).join() + '&longitude=' + ll.map((q) => q[0].toFixed(2)).join() + '&current=snow_depth&timeformat=unixtime', 15000); if (!Array.isArray(j) || SIM.here !== st) return;
      const S = j.map((o, i) => ({ x: P[i][0], y: P[i][1], z: num(o.elevation, -100, 5000) || 0, d: num(o.current && o.current.snow_depth, 0, 20) })).filter((o) => o.d !== null); if (S.length > 9) W.spread(S);
    } catch (e) { /* no snow is drawn */ } finally { W.snow.busy = false; }
  };
  /* depth (m) at points -> how white the ground is, as a small map over the state. A hundred metres of height counts like 25 km of distance. */
  W.spread = (S) => {
    const D = SIM.data, b = D.base, w = 144, h = Math.round(144 * b.h / b.w), map = new Uint8Array(w * h); let max = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = b.x0 + (i + 0.5) / w * b.w * b.cell, y = b.y0 + (j + 0.5) / h * b.h * b.cell, z = D.ground(x, y); let s = 0, t = 0;
      for (const p of S) { const dx = (x - p.x) / 1e3, dy = (y - p.y) / 1e3, dz = (z - p.z) * 0.25, q = 1 / (dx * dx + dy * dy + dz * dz + 60), k = q * q; s += k * Math.min(p.d, 0.4); t += k; }
      const v = clamp(Math.pow(s / t / 0.12, 0.6), 0, 1); map[j * w + i] = v * 255; if (v > max) max = v;
    }
    Object.assign(W.snow, { map, w, h, max, tex: null });
  };
  W.snowAt = (x, y) => { const s = W.snow, b = SIM.data.base; if (!s.map || W.mode !== 'live' || s.max < 0.02) return 0; const u = clamp((x - b.x0) / (b.w * b.cell) * s.w - 0.5, 0, s.w - 1.001), v = clamp((y - b.y0) / (b.h * b.cell) * s.h - 0.5, 0, s.h - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, a = s.map; return (lerp(a[j * s.w + i], a[j * s.w + i + 1], f) * (1 - g) + lerp(a[(j + 1) * s.w + i], a[(j + 1) * s.w + i + 1], f) * g) / 255; };

  /* ---------------- the air at the airplane ---------------- */
  const isa = (z) => 15 - 0.0065 * z, LOG = Math.log(50);
  /* Wind (towards north, east, m/s) and temperature away from standard, from one report. Friction slows the lowest 500 m. */
  function column(R, z, agl) {
    const U = R.up, [sn, se] = toward(R.dir, R.vrb ? 0 : R.kt * KT); let n = sn * 1.5, e = se * 1.5, T = R.T - 0.0065 * (z - R.elev);
    if (U.length) { let i = 0; while (i < U.length - 1 && U[i + 1].z < z) i++; const a = U[i], b = U[Math.min(i + 1, U.length - 1)], k = b === a ? 0 : clamp((z - a.z) / (b.z - a.z), 0, 1); n = lerp(a.n, b.n, k); e = lerp(a.e, b.e, k); if (a.T !== null && b.T !== null) T = z < a.z ? lerp(a.T, R.T, clamp((a.z - z) / Math.max(a.z - R.elev, 50), 0, 1)) : lerp(a.T, b.T, k); }
    if (agl < 500) { const k = clamp(Math.log(Math.max(agl, 10) / 10) / LOG, 0, 1), low = agl < 10 ? clamp(Math.log(Math.max(agl, 0.6) / 0.05) / 5.3, 0.4, 1) : 1; n = lerp(sn * low, n, k); e = lerp(se * low, e, k); }
    return { n, e, dT: clamp(T - isa(z), -45, 45) };
  }
  W.at = (z, agl) => { if (W.mode !== 'live' || !W.now) return { n: 0, e: 0, dT: 0 }; const a = column(W.now, z, agl); if (mix >= 1 || !old) return a; const b = column(old, z, agl); return { n: lerp(b.n, a.n, mix), e: lerp(b.e, a.e, mix), dT: lerp(b.dT, a.dT, mix) }; };
  /* How rough the ride is, 0 (smooth) to 4: wind over the ground, gusts, sunshine on the ground, and cloud. */
  W.rough = (z, agl, inCloud) => {
    const R = W.now; if (W.mode !== 'live' || !R) return 0; const sun = clamp(Math.sin(SIM.sky.sunEl) * 1.6, 0, 1), low = Math.exp(-agl / 900), g = R.gust ? (R.gust - R.kt) / 9 : 0;
    const v = (Math.max(0, R.kt - 7) / 13 + g) * low + sun * clamp(R.blh / 1600, 0, 1) * 1.1 * sstep(R.blh * 1.15, R.blh * 0.8, agl) + (inCloud || 0) * (R.ts ? 3 : W.now.sky.flat > 0.5 ? 0.6 : 1.5); return v < 0.25 ? 0 : Math.min(v, 4);
  };
  /* Before each step of the engine. Gusts are slow swells of wind on top of the engine's own turbulence. */
  SIM.flight.weather = (ac) => {
    const A = SIM.fdm.air, R = W.now; if (W.mode !== 'live' || !R) { A.n = A.e = A.d = A.dT = A.rough = A.w20 = 0; A.p = 1013.25; return; }
    const agl = Math.max(0, ac.z - SIM.data.ground(ac.x, ac.y)), c = W.at(ac.z, agl); let k = 1; if (R.gust && agl < 400) { const t = SIM.sim ? SIM.sim.time : 0, s = Math.sin(t * 0.71) + Math.sin(t * 0.43 + 1.7) + 0.6 * Math.sin(t * 1.37 + 0.4); k = 1 + clamp((R.gust / Math.max(R.kt, 4) - 1) * 0.42 * s, -0.4, 0.9) * (1 - agl / 400); }
    A.n = c.n * k; A.e = c.e * k; A.dT = c.dT; A.p = R.qnh; A.rough = W.rough(ac.z, agl, W.cloud || 0); A.w20 = Math.max(R.kt, (R.gust || 0) * 0.8) * KT * 0.9;
  };

  /* ---------------- keeping up ---------------- */
  /* Is the weather in hand the weather about here? */
  W.about = (x, y) => !job && !!at && Math.hypot(at[0] - x, at[1] - y) < 45e3;
  /* Skies to pick by hand, in still, standard air. */
  W.list = ['Clear', 'Few clouds', 'Scattered', 'Broken', 'Overcast'];
  const hand = (n) => { const K = SIM.here.look, base = K.clouds[0] * FT, top = K.clouds[1] * FT; return { share: [0, 0.13, 0.32, 0.72, 1][n], base, top: n > 2 ? base + 700 : top, flat: n > 2 ? 1 : 0, s2: 0, z2: top + 1500, high: n ? 1 : 0, vis: null, elev: 0, rain: 0, snow: 0 }; };
  W.sky = () => (W.mode === 'live' ? (W.now ? W.now.sky : Object.assign(hand(0), { high: 0.25 })) : hand(W.mode));
  W.pick = (m) => { W.mode = m; W.brief = false; if (m === 'live' && (!W.now || Date.now() - asked > W.every)) W.tick(true); };
  /* Called about twice a second with the place in view. */
  W.tick = (force) => {
    const s = SIM.sim, far = s.view === 'overview', x = far ? s.orbit.tx : s.ac.x, y = far ? s.orbit.ty : s.ac.y, since = Date.now() - asked; if (W.mode !== 'live' || job || document.hidden) return;
    if (force || (W.state === 'live' ? since > W.every || (since > 2e4 && !SIM.travel.g && at && Math.hypot(at[0] - x, at[1] - y) > W.near) : since > Math.min(12e5, 6e4 * Math.pow(2, tried)))) W.ask(x, y); if (W.state === 'live') W.askSnow();
  };
  /* Once a frame: clouds, haze, mist, the season and the snow follow the report; clouds drift with the wind at their height. once: no fading. */
  W.frame = (dt, once) => {
    const K = SIM.sky, C = SIM.clouds, S = SIM.scene.S, w = W.sky(), ac = SIM.sim.ac, live = W.mode === 'live' && W.now; if (mix < 1) mix = Math.min(1, mix + dt / 18); C.toward(w, dt, once);
    const c = live ? W.at(C.now.base, 5000) : { n: 2.5, e: 7 }; C.drift[0] -= c.e * dt; C.drift[1] -= c.n * dt; W.cloud = C.inside(ac.x, ac.y, ac.z);
    // what is seen of the air: haze through its whole depth, and below about six miles a mist that lies near the ground
    const v = w.vis || 2e5, h = clamp((3.912 / Math.max(v, 9e3) - 1.3e-5) / 2.15e-6 * Math.exp(Math.min(w.elev, 1200) / K.HM), 3.6, 175), f = Math.max(0, 3.912 / v - 3.912 / 9e3); if (once || Math.abs(Math.log(h / K.haze)) > 0.22) K.haze = h;
    K.fog[0] += (f - K.fog[0]) * (once ? 1 : 1 - Math.exp(-dt / 4)); if (K.fog[0] < 2e-6) K.fog[0] = 0; K.fog[1] = v < 1600 ? 160 : 420; K.fog[2] = w.elev; W.thick = sstep(16e3, 6e3, v);
    const d = K.doy === null ? K.start() : K.doy, [rest, fall] = K.rest(d), map = live && W.snow.map && d === K.today() ? 1 : 0, deep = map ? W.snowAt(S.eye[0], S.eye[1]) : SIM.here.clock.summer && W.byHand ? 0.62 * (d > 200 ? sstep(345, 360, d) : 1 - sstep(55, 75, d)) : 0;   // a winter's day picked by hand gets a little snow
    K.snow += (deep - K.snow) * (once ? 1 : 1 - Math.exp(-dt / 2)); K.season[0] = rest; K.season[1] = fall; K.season[2] = K.snow; K.season[3] = map; if (once) { SIM.precip.rain = w.rain; SIM.precip.snow = w.snow; }
  };

  /* ---------------- in words ---------------- */
  const brg = (d) => String(Math.round(wrap360(d) / 10) * 10 % 360 || 360).padStart(3, '0') + '\u00b0', deg = (t) => String(Math.round(t)).replace('-', '\u2212'), ft = (m) => fmtInt(Math.max(100, Math.round(m / FT / 100) * 100));
  W.words = () => W.now && W.say(W.now);
  /* A quick look at one airport's report, for the start screen. */
  W.peek = async (a) => { const s = station(await get(NWS + a.id + '/observations/latest', 6000), a); return s && merge(s, null); };
  W.say = (R) => {
    const o = {}; const wx = [R.ts ? 'thunderstorm' : '', R.rain ? (R.rain > 0.8 ? 'heavy rain' : R.rain < 0.4 ? 'light rain' : 'rain') : '', R.snow ? (R.snow > 0.8 ? 'heavy snow' : R.snow < 0.4 ? 'light snow' : 'snow') : ''].filter(Boolean), said = R.layers.filter((l) => l.c);
    o.wind = R.kt < 1.5 ? 'calm' : (R.vrb ? 'variable' : brg(R.dir)) + ' at ' + Math.round(R.kt) + (R.gust ? ' gusting ' + Math.round(R.gust) : '') + ' kt';
    const mi = R.vis / 1609.34; o.vis = R.far ? '10 miles or more' : mi >= 3 ? Math.round(mi) + ' miles' : mi >= 0.9 ? (Math.round(mi * 2) / 2) + ' mile' + (mi < 1.25 ? '' : 's') : 'less than a mile';
    o.sky = (said.length ? said.map((l) => WORD[l.c] + ' ' + ft(l.agl)).join(', ') + ' ft' : R.from & 1 ? 'clear below 12,000 ft' : 'clear') + (wx.length ? ', ' + wx.join(', ') : ''); o.temp = deg(R.T) + ' \u00b0C (' + deg(R.T * 1.8 + 32) + ' \u00b0F), dew point ' + deg(R.Td) + ' \u00b0C'; o.qnh = (R.qnh * 0.0295300).toFixed(2) + ' in';
    o.up = R.up.length ? [3000, 6000, 9000, 12000].filter((h) => h * FT > R.elev + 450).map((h) => { const c = column(R, h * FT, 5000), v = Math.hypot(c.n, c.e) / KT, d = wrap360(Math.atan2(-c.e, -c.n) * R2D); return [h, v < 3 ? 'light' : brg(d) + ' ' + Math.round(v), deg(isa(h * FT) + c.dT)]; }) : [];
    const age = Math.max(0, Math.round((Date.now() - R.t) / 6e4)); o.age = age < 1 ? 'now' : age < 90 ? age + ' min ago' : Math.round(age / 60) + ' h ago'; o.who = R.id ? R.id + ' ' + R.name : 'Forecast model'; o.cat = R.cat; o.raw = R.raw; return o;
  };
  /* The runway end that points into the wind, or null when it hardly matters. */
  W.into = (a) => { const R = W.now; if (W.mode !== 'live' || !R || R.kt < 4 || R.vrb) return null; let b = null; for (const r of a.rw) for (const [n, p] of [[r.le, r.p], [r.he, [r.p[2], r.p[3], r.p[0], r.p[1]]]]) { const h = Math.atan2(p[2] - p[0], p[3] - p[1]) * R2D + SIM.proj.conv(a.x, a.y), w = Math.cos((h - R.dir) * D2R) * R.kt + r.len / 4000; if (!b || w > b.w) b = { w, n }; } return b && b.n; };
  return W;
})();
