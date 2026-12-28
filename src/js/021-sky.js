'use strict';
/* Sky: the sun's position and a clear-air atmosphere computed on the CPU (Rayleigh, haze, ozone, and multiple
   scattering after Hillaire 2020). The result is a small lookup table of sky radiance that the shaders share. */
SIM.sky = (() => {
  const K = { hour: 10, doy: null, haze: 3.6, sunEl: 0, sunAz: 0, night: 0, tex: null, dir: [0, 0, 1], E: [1, 1, 1], ambU: [0, 0, 0], ambD: [0, 0, 0], glow: [1, 1, 1], exp: 8, over: 0, thru: 1, snow: 0, fog: [0, 400, 0], moon: null, litEl: 0, skyD: [0, 0, 1], E0: [1, 1, 1], oc: [0, 0, 0], season: [0, 0, 0, 0], hzn: [0.8, 0.86, 0.92], zen: [0, 0, 0] };
  const RG = 6360e3, RT = 6460e3, HR = 8000, HM = 1200, bR = [5.802e-6, 13.558e-6, 33.1e-6], bO = [0.650e-6, 1.881e-6, 0.085e-6], MIE = 1.9e-6, MIA = 0.25e-6, GG = 0.78;
  const NA = 128, NE = 64, SUN = [1.0, 0.975, 0.93];
  K.g = GG; K.bR = bR; K.HR = HR; K.HM = HM;

  /* Sun direction from the state's local clock and the day of the year. */
  K.sun = (hour, doy, lat, lon) => {
    const B = 2 * Math.PI * (doy - 81) / 364, eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    const dec = 23.44 * D2R * Math.sin(2 * Math.PI * (284 + doy) / 365), ha = (hour - SIM.utcOff(doy) + lon / 15 + eot / 60 - 12) * 15 * D2R, la = lat * D2R;
    const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
    const az = Math.atan2(-Math.cos(dec) * Math.sin(ha), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(ha));
    return { el, az: (az + 2 * Math.PI) % (2 * Math.PI) };
  };
  K.SUMMER = 196;   // 15 July
  /* The time and date in the state at this moment, wherever the device is. */
  K.now = () => { const z = (o) => { const d = new Date(Date.now() + o * 36e5); return { hour: d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600, doy: Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5) }; }; return z(SIM.utcOff(z(SIM.here.clock.utc).doy)); };
  K.today = K.start = () => K.now().doy;
  /* Plants at rest (0..1) and autumn colour (0..1) on a date, where the state has seasons to speak of. */
  K.rest = (doy) => (!SIM.here.clock.summer ? [0, 0] : [doy >= 200 ? sstep(291, 320, doy) : 1 - sstep(106, 142, doy), sstep(262, 286, doy) * (1 - sstep(298, 322, doy))]);
  K.jd = () => Date.UTC(new Date().getFullYear(), 0, 0) / 864e5 + 2440587.5 + K.doy + (K.hour - SIM.utcOff(K.doy)) / 24;
  /* Where the moon stands and how much of it is lit: the main terms of its motion, good to a third of a degree. */
  K.moonAt = (jd, lat, lon) => {
    const d = jd - 2451545, s = (a) => Math.sin(a * D2R), c = (a) => Math.cos(a * D2R), M = 134.963 + 13.064993 * d, F = 93.272 + 13.22935 * d, D = 297.850 + 12.190749 * d, g = 357.529 + 0.98560028 * d;
    const lo = 218.316 + 13.176396 * d + 6.289 * s(M) + 1.274 * s(2 * D - M) + 0.658 * s(2 * D) - 0.186 * s(g), be = 5.128 * s(F) + 0.281 * s(M + F) - 0.278 * s(F - M), ec = 23.439, sun = 280.459 + 0.98564736 * d + 1.915 * s(g), th = Math.acos(clamp(c(be) * c(lo - sun), -1, 1));
    const x = c(be) * c(lo), y = c(ec) * c(be) * s(lo) - s(ec) * s(be), z = s(ec) * c(be) * s(lo) + c(ec) * s(be), ha = (280.46062 + 360.98564737 * d + lon) * D2R - Math.atan2(y, x), de = Math.asin(z), la = lat * D2R;
    const el = Math.asin(Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(ha)), az = Math.atan2(-Math.cos(de) * Math.sin(ha), Math.sin(de) * Math.cos(la) - Math.cos(de) * Math.sin(la) * Math.cos(ha));
    return { el: el - 0.0166 * Math.cos(el), az: (az + 2 * Math.PI) % (2 * Math.PI), lit: (1 - Math.cos(th)) / 2 };
  };
  /* Local time of sunrise or sunset (when the sun's upper edge meets the horizon). */
  K.sunEvent = (set, doy, lat, lon) => { let a = set ? 12 : 0, b = set ? 24 : 12; for (let i = 0; i < 24; i++) { const m = (a + b) / 2, up = K.sun(m, doy, lat, lon).el > -0.0145; if (up === set) a = m; else b = m; } return (a + b) / 2; };

  // ---------- transmittance from height h along a ray whose cosine to the vertical is mu
  const TH = 28, TM = 96; let TT = null;
  const muOf = (j) => { const t = j / (TM - 1) * 2 - 1; return Math.sign(t) * t * t * (t < 0 ? 0.35 : 1); };
  const muIx = (mu) => { const t = mu < 0 ? -Math.sqrt(-mu / 0.35) : Math.sqrt(mu); return clamp((t + 1) / 2 * (TM - 1), 0, TM - 1.001); };
  function buildT(mie) {
    TT = new Float32Array(TH * TM * 3);
    for (let i = 0; i < TH; i++) {
      const h = 100e3 * Math.pow(i / (TH - 1), 2.4), r = RG + h + 1;
      for (let j = 0; j < TM; j++) {
        const mu = muOf(j), disc = r * r * (mu * mu - 1) + RG * RG, k = (i * TM + j) * 3;
        if (mu < 0 && disc > 0) { TT[k] = TT[k + 1] = TT[k + 2] = 0; continue; }
        const D = -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT)), n = 32; let oR = 0, oM = 0, oO = 0, p = 0;
        for (let s = 0; s < n; s++) { const q = D * Math.pow((s + 1) / n, 1.8), t = (p + q) / 2, ds = q - p, hh = Math.sqrt(r * r + t * t + 2 * r * mu * t) - RG; p = q; oR += Math.exp(-hh / HR) * ds; oM += Math.exp(-hh / HM) * ds; oO += Math.max(0, 1 - Math.abs(hh - 25e3) / 15e3) * ds; }
        for (let c = 0; c < 3; c++) TT[k + c] = Math.exp(-(bR[c] * oR + (MIE + MIA) * mie * oM + bO[c] * oO));
      }
    }
  }
  const tOut = [0, 0, 0];
  function T(h, mu) {
    const x = clamp(Math.pow(Math.max(h, 0) / 100e3, 1 / 2.4) * (TH - 1), 0, TH - 1.001), y = muIx(mu), i = x | 0, j = y | 0, u = x - i, v = y - j, a = (i * TM + j) * 3, b = a + TM * 3;
    for (let c = 0; c < 3; c++) tOut[c] = (TT[a + c] * (1 - v) + TT[a + 3 + c] * v) * (1 - u) + (TT[b + c] * (1 - v) + TT[b + 3 + c] * v) * u;
    return tOut;
  }

  /* Light arriving after two or more bounces, as an isotropic source per unit of scattering. */
  const MH = 10, MS = 24; let PS = null;
  function buildMS(mie) {
    PS = new Float32Array(MH * MS * 3); const nd = 32, dirs = [];
    for (let i = 0; i < nd; i++) { const z = 1 - (2 * i + 1) / nd, a = i * 2.399963, q = Math.sqrt(1 - z * z); dirs.push([q * Math.cos(a), q * Math.sin(a), z]); }
    for (let i = 0; i < MH; i++) for (let j = 0; j < MS; j++) {
      const h0 = 60e3 * Math.pow(i / (MH - 1), 2) + 5, ms = -0.25 + 1.25 * j / (MS - 1), sx = Math.sqrt(Math.max(0, 1 - ms * ms)), r = RG + h0, L = [0, 0, 0], F = [0, 0, 0];
      for (const d of dirs) {
        const mu = d[2], g = r * r * (mu * mu - 1) + RG * RG, hit = mu < 0 && g > 0, D = hit ? -r * mu - Math.sqrt(g) : -r * mu + Math.sqrt(r * r * (mu * mu - 1) + RT * RT), n = 12; let p = 0; const tr = [1, 1, 1];
        for (let s = 0; s < n; s++) {
          const q = D * Math.pow((s + 1) / n, 1.6), t = (p + q) / 2, ds = q - p; p = q;
          const px = d[0] * t, pz = r + mu * t, rr = Math.sqrt(px * px + (d[1] * t) ** 2 + pz * pz), hh = rr - RG, eR = Math.exp(-hh / HR), eM = Math.exp(-hh / HM) * mie, eO = Math.max(0, 1 - Math.abs(hh - 25e3) / 15e3), st = T(hh, (px * sx + pz * ms) / rr);
          for (let c = 0; c < 3; c++) { const sc = bR[c] * eR + MIE * eM, ex = sc + MIA * eM + bO[c] * eO, a = Math.exp(-ex * ds), w = tr[c] * (1 - a) / Math.max(ex, 1e-12); L[c] += w * sc * st[c] / (4 * Math.PI); F[c] += w * sc; tr[c] *= a; }
        }
        if (hit) { const px = d[0] * D, pz = r + mu * D, rr = Math.hypot(px, d[1] * D, pz), m2 = (px * sx + pz * ms) / rr, st = T(0, m2); for (let c = 0; c < 3; c++) L[c] += tr[c] * st[c] * Math.max(m2, 0) * 0.28 / Math.PI; }
      }
      for (let c = 0; c < 3; c++) PS[(i * MS + j) * 3 + c] = (L[c] / nd) / (1 - Math.min(0.95, F[c] / nd));
    }
  }
  const pOut = [0, 0, 0];
  function Psi(h, ms) {
    const x = clamp(Math.sqrt(Math.max(h, 0) / 60e3) * (MH - 1), 0, MH - 1.001), y = clamp((ms + 0.25) / 1.25 * (MS - 1), 0, MS - 1.001), i = x | 0, j = y | 0, u = x - i, v = y - j, a = (i * MS + j) * 3, b = a + MS * 3;
    for (let c = 0; c < 3; c++) pOut[c] = (PS[a + c] * (1 - v) + PS[a + 3 + c] * v) * (1 - u) + (PS[b + c] * (1 - v) + PS[b + 3 + c] * v) * u;
    return pOut;
  }

  // half floats for the texture
  const f32 = new Float32Array(1), i32 = new Int32Array(f32.buffer);
  function half(v) { f32[0] = v; const x = i32[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112, m = x & 0x7fffff; if (e <= 0) return e < -10 ? s : s | (((m | 0x800000) >> (14 - e))); return e > 30 ? s | 0x7bff : s | (e << 10) | (m >> 13); }

  const lut = new Float32Array(NA * NE * 4), hl = new Uint16Array(NA * NE * 4);
  /* Radiance table for an observer at height h0 (m). About 8,000 rays. */
  let work = lut, gAcc = [0, 0, 0];
  function buildRows(h0, sunEl, mie, j0, j1) {
    const r = RG + Math.max(h0, 10), ms = Math.sin(sunEl), sh = Math.cos(sunEl), g = gAcc, lut = work;
    for (let j = j0; j < j1; j++) {
      const el = Math.pow(j / (NE - 1), 2) * Math.PI / 2, mu = Math.sin(el), ch = Math.cos(el), D = -r * mu + Math.sqrt(r * r * (mu * mu - 1) + RT * RT), n = 22;
      for (let i = 0; i < NA; i++) {
        const ca = Math.cos(i / (NA - 1) * Math.PI), dx = ch * ca, cs = dx * sh + mu * ms, pr = 3 / (16 * Math.PI) * (1 + cs * cs), o = (j * NA + i) * 4; let p = 0, a0 = 0, a1 = 0, a2 = 0, m0 = 0, m1 = 0, m2 = 0, t0 = 1, t1 = 1, t2 = 1;
        for (let s = 0; s < n; s++) {
          const q = D * Math.pow((s + 1) / n, 2.0), t = (p + q) / 2, ds = q - p; p = q;
          const pz = r + mu * t, px = dx * t, rr = Math.sqrt(ch * ch * t * t + pz * pz), hh = rr - RG, eR = Math.exp(-hh / HR), eM = Math.exp(-hh / HM) * mie, eO = Math.max(0, 1 - Math.abs(hh - 25e3) / 15e3), m = (px * sh + pz * ms) / rr;
          const st = T(hh, m), s0 = st[0], s1 = st[1], s2 = st[2], ps = Psi(hh, m), mS = MIE * eM;
          let sc = bR[0] * eR, ex = sc + mS + MIA * eM + bO[0] * eO, a = Math.exp(-ex * ds), w = t0 * (1 - a) / Math.max(ex, 1e-12); a0 += w * (sc * s0 * pr + (sc + mS) * ps[0]); m0 += w * mS * s0; t0 *= a;
          sc = bR[1] * eR; ex = sc + mS + MIA * eM + bO[1] * eO; a = Math.exp(-ex * ds); w = t1 * (1 - a) / Math.max(ex, 1e-12); a1 += w * (sc * s1 * pr + (sc + mS) * ps[1]); m1 += w * mS * s1; t1 *= a;
          sc = bR[2] * eR; ex = sc + mS + MIA * eM + bO[2] * eO; a = Math.exp(-ex * ds); w = t2 * (1 - a) / Math.max(ex, 1e-12); a2 += w * (sc * s2 * pr + (sc + mS) * ps[2]); m2 += w * mS * s2; t2 *= a;
        }
        lut[o] = a0 * SUN[0]; lut[o + 1] = a1 * SUN[1]; lut[o + 2] = a2 * SUN[2]; lut[o + 3] = m0 * 0.3 + m1 * 0.6 + m2 * 0.1;
        if (i < 6 && j > 2) { const w = 1 / (1 + Math.abs(el - Math.max(sunEl, 0)) * 20); g[0] += m0 * SUN[0] * w; g[1] += m1 * SUN[1] * w; g[2] += m2 * SUN[2] * w; }
      }
    }
  }
  function buildSky(h0, sunEl, mie) { work = lut; gAcc = [0, 0, 0]; buildRows(h0, sunEl, mie, 0, NE); }
  K.wb = [1, 1, 1]; K.clear = 1; K.adapt = 1;
  /* The same response as tone() in the shaders. */
  K.tone = (c) => {
    const x = c.map((v, i) => v * K.exp * K.adapt * K.wb[i]), m = [[0.842479062, 0.0784336, 0.079223745], [0.042328242, 0.878468636, 0.079166127], [0.042375655, 0.0784336, 0.879142974]], n = [[1.196879005, -0.098020881, -0.099029744], [-0.052896852, 1.15190313, -0.098961177], [-0.052971636, -0.09804345, 1.151073673]];
    let v = m.map((r) => { const t = clamp((Math.log2(Math.max(r[0] * x[0] + r[1] * x[1] + r[2] * x[2], 1e-10)) + 12.47393) / 16.5, 0, 1), a = t * t, b = a * a; return Math.pow(Math.max(15.5 * b * a - 40.14 * b * t + 31.96 * b - 6.868 * a * t + 0.4298 * a + 0.1191 * t - 0.00232, 0), 1.2); });
    const y = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; const sat = lerp(0.72, 1.40, sstep(0.04, 0.40, y)); v = v.map((q) => y + (q - y) * sat); return n.map((r) => clamp(r[0] * v[0] + r[1] * v[1] + r[2] * v[2], 0, 1));
  };
  /* Table lookup on the CPU, for overlay haze and the cockpit. */
  K.at = (az, el) => { const i = Math.round(clamp(az / Math.PI, 0, 1) * (NA - 1)), j = Math.round(Math.sqrt(clamp(el / (Math.PI / 2), 0, 1)) * (NE - 1)), o = (j * NA + i) * 4; return [out[o], out[o + 1], out[o + 2]]; };

  let last = null, job = null, clear = null, said = null; const spare = new Float32Array(NA * NE * 4), out = new Float32Array(NA * NE * 4);
  /* Recompute when the sun, the haze setting or the height has moved enough to matter. psi0 = grid convergence (radians). */
  K.update = (x, y, zM, force) => {
    const gl = SIM.gl.gl, ll = SIM.proj.inv(x, y); if (K.doy === null) K.doy = K.start();
    const s = K.sun(K.hour, K.doy, ll[1], ll[0]), conv = SIM.proj.conv(x, y) * D2R, vec = (q) => { const a = q.az - conv; return [Math.sin(a) * Math.cos(q.el), Math.cos(a) * Math.cos(q.el), Math.sin(q.el)]; }, mie = K.haze, m = K.moon = K.moonAt(K.jd(), ll[1], ll[0]);
    K.sunEl = s.el; K.sunAz = s.az; K.skyD = vec(s); m.dir = vec(m); const night = s.el < -0.105 && m.el > 0.02; K.dir = night ? m.dir : K.skyD; K.litEl = night ? m.el : s.el;   // well after sunset the moon is what casts shadows
    K.moonE = night ? 9.5e-4 * Math.pow(m.lit, 1.4) * sstep(0.02, 0.55, Math.sin(m.el)) * sstep(-0.105, -0.21, s.el) : 0;
    if (!force && last && Math.abs(last.el - s.el) < 0.012 && last.mie === mie) {
      if (!job && Math.abs(last.z - zM) < 420 && Math.abs(last.el - s.el) < 0.0022) return compose(false);
      if (!job) { job = { z: zM, el: s.el, j: 0 }; gAcc = [0, 0, 0]; }
      work = spare; const e = Math.min(NE, job.j + 4); buildRows(job.z, job.el, mie, job.j, e); job.j = e; if (e < NE) return compose(false);
      lut.set(spare); last = { el: job.el, mie, z: job.z }; job = null;
    } else {
      if (!last || last.mie !== mie) { buildT(mie); buildMS(mie); }
      job = null; last = { el: s.el, mie, z: zM }; buildSky(zM, s.el, mie);
    }
    { const g = gAcc, y = 0.3 * g[0] + 0.6 * g[1] + 0.1 * g[2] || 1; K.glow = g.map((v) => v / y); }
    // light reaching the ground on a clear day: direct sun, then the whole sky dome
    const st = T(700, Math.sin(s.el)).slice(), E = st.map((v, c) => v * SUN[c]), A = [0, 0, 0];
    for (let j = 0; j < NE; j++) { const el = Math.pow(j / (NE - 1), 2) * Math.PI / 2, de = 2 * (j + 0.5) / ((NE - 1) * (NE - 1)) * Math.PI / 2, w = Math.sin(el) * Math.cos(el) * de; for (let i = 0; i < NA; i += 4) { const o = (j * NA + i) * 4, cs = Math.cos(el) * Math.cos(s.el) * Math.cos(i / (NA - 1) * Math.PI) + Math.sin(el) * Math.sin(s.el), ph = (1 - GG * GG) / (4 * Math.PI * Math.pow(1 + GG * GG - 2 * GG * cs, 1.5)); for (let c = 0; c < 3; c++) A[c] += (lut[o + c] + K.glow[c] * lut[o + 3] * ph) * w; } }
    const k = 2 * Math.PI / (NA / 4); K.night = sstep(-0.03, -0.19, s.el);
    clear = { E, A: A.map((v, c) => v * k * [1.95, 1.45, 1.03][c] + DARK[c] * lerp(6, 15, K.night)) };   // a little extra, and whiter, for light scattered back by clouds and dust
    return compose(true);
  };
  const DARK = [0.9e-5, 1.15e-5, 1.7e-5], WHITE = [0.985, 1.0, 1.03], MOON = [0.86, 0.94, 1.06];
  /* The clear sky, then the clouds' share of it. Under a deck the light is white, even and dim: over is how much of the sky it fills,
     thru how much of the direct light gets past it. Cheap enough to redo whenever either changes. */
  function compose(fresh) {
    const gl = SIM.gl.gl, q = [K.over, K.thru, K.snow, K.moonE * 1e3, K.dir[2] * 0.3]; if (!fresh && said && q.every((v, i) => Math.abs(v - said[i]) < 0.012)) return false; said = q;
    const E = clear.E.map((v, c) => v + K.moonE * MOON[c]), A = clear.A.map((v, c) => v + K.moonE * [0.10, 0.14, 0.20][c]), sv = Math.max(Math.sin(K.litEl), 0), Y = (v) => 0.3 * v[0] + 0.6 * v[1] + 0.1 * v[2], oc = Y(E.map((v, c) => v * sv + A[c])) * lerp(0.34, 0.75, K.night), k = K.over; K.E0 = E; K.A0 = A;
    K.E = E.map((v) => v * K.thru); K.ambU = A.map((v, c) => lerp(v, oc * WHITE[c], k)); K.oc = WHITE.map((v) => v * oc * 3 / (7 * Math.PI));   // oc: a deck's brightness toward the horizon; three times that overhead
    K.ambD = K.ambU.map((v, c) => (v + K.E[c] * sv) * lerp(SIM.here.look.bounce[c], [0.55, 0.58, 0.62][c], K.snow * 0.8));   // light thrown back up by the ground: pale desert gives more than green country, snow the most
    const key = (0.3 * (K.E[0] * sv + K.ambU[0]) + 0.6 * (K.E[1] * sv + K.ambU[1]) + 0.1 * (K.E[2] * sv + K.ambU[2])) / Math.PI * 0.22;   // exposure follows the light but not all the way, so dusk still reads as dusk
    K.key = key; K.exp = lerp(Math.min((K.ev || 8.8) * Math.pow(Math.max(key, 1.5e-6) / 0.03, -0.72), 1500), 1500, K.night);
    { const I = K.E.map((v, c) => v * sv + K.ambU[c]), y = 0.2126 * I[0] + 0.7152 * I[1] + 0.0722 * I[2], a = 0.10; K.wb = I.map((v) => clamp(Math.pow(y / Math.max(v, 1e-9), a), 0.85, 1.15)); }
    for (let j = 0; j < NE; j++) { const se = Math.sin(Math.pow(j / (NE - 1), 2) * Math.PI / 2), h = (1 + 2 * se) * k; for (let i = 0; i < NA; i++) { const o = (j * NA + i) * 4; for (let c = 0; c < 3; c++) hl[o + c] = half(out[o + c] = (lut[o + c] + DARK[c] + K.moonE * [0.012, 0.020, 0.034][c]) * (1 - k) + K.oc[c] * h); hl[o + 3] = half(out[o + 3] = lut[o + 3] * (1 - k) * (1 - k)); } }
    if (!K.tex) { K.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, K.tex); SIM.gl.texParams(gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); }
    gl.bindTexture(gl.TEXTURE_2D, K.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, NA, NE, 0, gl.RGBA, gl.HALF_FLOAT, hl);
    const h0 = K.at(Math.PI * 0.5, 0.01); K.hzn = K.tone(h0); K.zen = K.tone(K.at(Math.PI / 2, 1.2));
    return true;
  }
  K.uniforms = (prog) => {
    const gl = SIM.gl.gl, u = prog.u, q = K.clear, m = (MIE + MIA) * K.haze * q;                 // clear: seen from high above, most of the haze is dialled out so the map stays crisp
    SIM.gl.bind(2, K.tex, u.uSky);
    if (u.uSunD) gl.uniform3fv(u.uSunD, K.dir); if (u.uSunE) gl.uniform3fv(u.uSunE, K.E); if (u.uSkyD) gl.uniform3fv(u.uSkyD, K.skyD); if (u.uFog) gl.uniform4f(u.uFog, K.fog[0], K.fog[1], K.fog[2], 0);
    if (u.uAmbU) gl.uniform3fv(u.uAmbU, K.ambU); if (u.uAmbD) gl.uniform3fv(u.uAmbD, K.ambD); if (u.uGlow) gl.uniform3fv(u.uGlow, K.glow);
    if (u.uWB) gl.uniform3fv(u.uWB, K.wb);
    if (u.uAirR) gl.uniform4f(u.uAirR, bR[0] * q, bR[1] * q, bR[2] * q, HR); if (u.uAirM) gl.uniform4f(u.uAirM, m, HM, GG, K.exp * K.adapt);
  };
  return K;
})();
