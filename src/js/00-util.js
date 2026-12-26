'use strict';
/* Shared constants and small maths. Everything hangs off one namespace, SIM. The engine is the same for every state. What differs
   from one to the next (the look of the ground, flights, tours, rules, names) is a profile in src/states, and SIM.here is the
   profile in use. The page works in one state at a time: going to another starts it afresh with that state's data. */
const SIM = { ready: false, states: {}, here: null };
const FT = 0.3048, NM = 1852, KT = 0.514444, D2R = Math.PI / 180, R2D = 180 / Math.PI, G0 = 9.80665;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap360 = (d) => ((d % 360) + 360) % 360;
const wrap180 = (d) => { d = wrap360(d); return d > 180 ? d - 360 : d; };
const $ = (id) => document.getElementById(id);
const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
const pad3 = (n) => String(Math.round(wrap360(n)) % 360).padStart(3, '0');

/* 4x4 matrices, column-major, as Float64 for the CPU side (cast to Float32 on upload). */
const M4 = {
  mul(a, b) {
    const o = new Float64Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), o = new Float64Array(16);
    o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = (2 * far * near) / (near - far);
    return o;
  },
  /* View matrix from eye position and an orthonormal basis: r (right), u (up), f (forward). */
  view(eye, r, u, f) {
    const o = new Float64Array(16);
    o[0] = r[0]; o[4] = r[1]; o[8] = r[2]; o[12] = -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]);
    o[1] = u[0]; o[5] = u[1]; o[9] = u[2]; o[13] = -(u[0] * eye[0] + u[1] * eye[1] + u[2] * eye[2]);
    o[2] = -f[0]; o[6] = -f[1]; o[10] = -f[2]; o[14] = f[0] * eye[0] + f[1] * eye[1] + f[2] * eye[2];
    o[15] = 1;
    return o;
  },
};
const V3 = {
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
};

/* Lambert Conformal Conic, the projection sectional charts use. World frame is metres east/north of a point near the
   middle of the state. */
SIM.proj = {
  init(p) { Object.assign(this, p); },
  fwd(lon, lat) {
    const phi = lat * D2R, s = Math.sin(phi);
    const t = Math.tan(Math.PI / 4 - phi / 2) / Math.pow((1 - this.e * s) / (1 + this.e * s), this.e / 2);
    const rho = this.a * this.F * Math.pow(t, this.n), th = this.n * (lon - this.lon0) * D2R;
    return [rho * Math.sin(th), this.rho0 - rho * Math.cos(th)];
  },
  inv(x, y) {
    const rho = Math.hypot(x, this.rho0 - y), t = Math.pow(rho / (this.a * this.F), 1 / this.n);
    const lon = Math.atan2(x, this.rho0 - y) / this.n * R2D + this.lon0;
    let phi = Math.PI / 2 - 2 * Math.atan(t);
    for (let i = 0; i < 5; i++) { const s = Math.sin(phi); phi = Math.PI / 2 - 2 * Math.atan(t * Math.pow((1 - this.e * s) / (1 + this.e * s), this.e / 2)); }
    return [lon, phi * R2D];
  },
  /* Grid convergence in degrees: true bearing = grid bearing + convergence. */
  conv(x, y) { return Math.atan2(x, this.rho0 - y) * R2D; },
};

/* Clock: the state's own. Daylight saving runs from the second Sunday in March to the first Sunday in November, where it is kept. */
SIM.dst = (doy) => { const y = new Date().getFullYear(), sun = (m, n) => { const d = new Date(Date.UTC(y, m, 1)).getUTCDay(); return Math.round((Date.UTC(y, m, 1 + (7 - d) % 7 + 7 * (n - 1)) - Date.UTC(y, 0, 0)) / 864e5); }; return doy >= sun(2, 2) && doy < sun(10, 1); };
SIM.utcOff = (doy) => SIM.here.clock.utc + (SIM.here.clock.dst && SIM.dst(doy) ? 1 : 0);

/* Standard atmosphere density (kg/m3) below the tropopause. */
function isaRho(altM) { const T = 288.15 - 0.0065 * altM; return 1.225 * Math.pow(T / 288.15, 4.2559); }

function fmtLat(lat) { const d = Math.floor(lat), m = (lat - d) * 60; return d + '\u00b0' + m.toFixed(1).padStart(4, '0') + '\u2032N'; }
function fmtLon(lon) { const a = Math.abs(lon), d = Math.floor(a), m = (a - d) * 60; return d + '\u00b0' + m.toFixed(1).padStart(4, '0') + '\u2032W'; }

/* Altitude limit helpers. A limit is [value_ft, ref] with ref SFC | AGL | MSL | FL | UNL. */
function limitFt(lim, groundFt) {
  const r = lim[1];
  if (r === 'SFC') return groundFt;
  if (r === 'AGL') return groundFt + lim[0];
  return lim[0];
}
function limitText(lim) {
  const r = lim[1];
  if (r === 'SFC') return 'SFC';
  if (r === 'AGL') return fmtInt(lim[0]) + ' AGL';
  if (r === 'FL') return 'FL' + Math.round(lim[0] / 100);
  if (r === 'UNL') return 'UNL';
  return fmtInt(lim[0]);
}
