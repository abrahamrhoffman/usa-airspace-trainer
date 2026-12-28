/* Flies both airplanes through the conditions of their flight manuals and prints book against simulator.
   node tools/flight/validate.mjs [SR22T|SR20] [--md]      Standard day, no wind. */
import { bench } from './bench.mjs';
const { S, FT, KT } = await bench(), Fl = S.flight, E = S.fdm, P = S.pilot, rows = [], md = process.argv.includes('--md'), D2R = Math.PI / 180, R2D = 180 / Math.PI;
const only = process.argv.find((a) => /^SR2/.test(a));
const fpm = (v) => v / FT * 60;
/* book, simulator, allowed difference (absolute, or a share when it ends in %) */
const row = (ac, what, book, sim, tol, unit) => { const d = sim - book, ok = String(tol).endsWith('%') ? Math.abs(d) <= Math.abs(book) * parseFloat(tol) / 100 : Math.abs(d) <= tol; rows.push({ ac, what, book, sim, d, ok, unit }); };

function fresh(key, o, lb) {
  const ac = Fl.create(key), ctl = { x: 0, y: 0, thr: o.thr === undefined ? 0.65 : o.thr, brake: 0 }; P.mode = 'easy'; S.elev = 0;
  E.use(key); const full = P.T[key].gross; for (const [i, w] of Object.entries({ SR22T: [380, 214, 100], SR20: [380, 212, 100] }[key])) E.set('inertia/pointmass-weight-lbs' + (i > 0 ? '[' + i + ']' : ''), Math.max(w - (lb ? (full - lb) * w / 694 : 0), 0));
  ctl.thr = Fl.place(ac, Object.assign({ x: 0, y: 0, hdg: 0 }, o)); if (o.thr !== undefined) ctl.thr = o.thr; ac.step = (dt) => { ac.fuel = Fl.fuelMax(ac); Fl.step(ac, ctl, dt, 0); }; return [ac, ctl];
}
const run = (ac, sec, fn) => { for (let i = 0; i < sec * 30; i++) { ac.step(1 / 30); if (fn && fn(i / 30) === false) return i / 30; } return sec; };

/* ---- stall: power off, wings level, elevator easing back until the lift gives out */
function stall(key, flap) {
  const [ac] = fresh(key, { altFt: 4000, kias: 90, flap }); let best = 0; const c = { el: ac.fd.ie ? -ac.fd.ie : 0, ail: 0, rud: 0, steer: 0, bl: 0, br: 0, flap, lever: 0, g: 0 }; let ie = 0; const s = E.state(), a0 = s.alpha;
  for (let i = 0; i < 40 * 120; i++) {
    const t = i / 120, aim = Math.min(a0 + t * 0.55 * D2R, 19 * D2R), q = (aim - s.alpha) * 2.2; ie += (q - s.q) * 2.6 / 120; c.el = Math.max(-1, Math.min(1, -((q - s.q) * 0.55 + ie) * Math.min(60 / s.qbar, 3.4))); c.ail = Math.max(-1, Math.min(1, -s.phi * 2 - s.p)); c.rud = -s.beta * 2.4; E.step(c);
    const cl = s.n * s.lbs / (s.qbar * 144.9); if (t > 2) best = Math.max(best, cl); if (s.alpha > 17 * D2R) break;
  }
  return Math.sqrt(2 * s.lbs / (0.0023769 * 144.9 * best)) / 1.68781;
}
/* ---- level speed at a share of power */
function level(key, alt, pct, lb) { const [ac, ctl] = fresh(key, { altFt: alt }, lb); ctl.thr = pct; let v = 0; run(ac, 320, () => { ctl.thr = Math.max(0, Math.min(1, ctl.thr + (pct - ac.pct) * 0.02)); v = ac.V / KT; }); return v; }
/* ---- best steady climb at an airspeed */
function climb(key, alt, kias, flap) {
  const t = P.T[key], was = t.climb, vx = t.vx; t.climb = kias; const [ac, ctl] = fresh(key, { altFt: alt - 500, kias, flap: flap || 0 }); ctl.thr = 1; ac.selAlt = 30000; let a = 0, n = 0, v0 = 0;
  run(ac, 90, (s) => { if (s > 45) { a += ac.vs; n++; } if (Math.abs(ac.z / FT - alt) > 1500) return false; }); t.climb = was; t.vx = vx; return [fpm(a / Math.max(n, 1)), ac.ias];
}
/* ---- takeoff: roll and distance over 50 ft */
function takeoff(key, elev, vr) {
  const t = P.T[key], [ac, ctl] = fresh(key, { ground: true, altFt: 0, flap: 0.5 }); S.elev = elev * FT; const r = [0, 0]; Fl.place(ac, { x: 0, y: 0, hdg: 0, ground: true, altFt: 0, flap: 0.5 }); ctl.thr = 1; ctl.brake = 1; run(ac, 0.5); ctl.brake = 0; const y0 = ac.y; let vl = 0;
  run(ac, 90, () => { ctl.y = ac.onGround && ac.ias >= vr ? 0.6 : 0; if (!ac.onGround && !r[0]) { r[0] = (ac.y - y0) / FT; vl = ac.ias; } if (ac.z - S.elev - 1.17 > 50 * FT) { r[1] = (ac.y - y0) / FT; return false; } }); S.elev = 0; return [...r, vl, ac.ias];
}
/* ---- landing: power off from 50 ft at the reference speed, full flaps, firm braking */
function landing(key, vref, brake) {
  const [ac, ctl] = fresh(key, { altFt: 700, kias: vref, flap: 1 }); ctl.thr = 0.25; let y50 = 0, yt = 0, vt = 0, sink = 0; ac.path = { z: ac.z, d: 0, k: Math.tan(3 * D2R) }; ac.at = vref; ac.track = null;
  run(ac, 200, () => { const agl = (ac.z - 1.17) / FT; if (agl < 50 && !y50) { y50 = ac.y; ac.at = null; } if (y50) ctl.thr = Math.max(0, ctl.thr - 0.02); if (ac.event && ac.event.k === 'touchdown') { yt = ac.y; vt = ac.ias; sink = ac.event.sink; ac.event = null; ctl.brake = brake; ctl.thr = 0; } if (yt && ac.gs < 0.5) return false; }); return [(ac.y - yt) / FT, (ac.y - y50) / FT, vt, sink];
}
/* ---- glide: engine off, best glide speed */
function glide(key, kias) { const [ac, ctl] = fresh(key, { altFt: 7000, kias }); ctl.thr = 0; E.stop(); ac.off = true; let d = 0, z0 = 0, y0 = 0; ac.fd.gs = 0; const t = P.T[key]; run(ac, 90, (s) => { ac.holdAlt = null; ac.selAlt = null; const k = ac.fd; ctl.y = Math.max(-1, Math.min(0.9, (k.gs + (ac.ias - kias) * 0.006) / (10 * D2R))); if (Math.abs(ctl.y) < 0.05) ctl.y = -0.05; if (s > 30 && !z0) { z0 = ac.z; y0 = ac.y; } }); return (ac.y - y0) / (z0 - ac.z); }

const BOOK = {
  SR22T: () => {
    const k = 'SR22T'; [[0, 'up', 73], [0.5, '50%', 67], [1, '100%', 61]].forEach(([f, n, b]) => row(k, 'Stall, flaps ' + n + ', 3,600 lb', b, stall(k, f), 2, 'KCAS'));
    const T0 = takeoff(k, 0, 77); row(k, 'Takeoff roll, sea level', 1517, T0[0], '8%', 'ft'); row(k, 'Takeoff over 50 ft, sea level', 2080, T0[1], '8%', 'ft'); const T5 = takeoff(k, 5000, 77); row(k, 'Takeoff roll, 5,000 ft', 1954, T5[0], '10%', 'ft'); row(k, 'Takeoff over 50 ft, 5,000 ft', 2627, T5[1], '10%', 'ft');
    row(k, 'Climb, sea level, 120 KIAS', 1174, climb(k, 500, 120)[0], '6%', 'ft/min'); row(k, 'Climb, 10,000 ft, 120 KIAS', 1067, climb(k, 10000, 120)[0], '6%', 'ft/min'); row(k, 'Climb, flaps 50%, 91 KIAS', 1203, climb(k, 500, 91, 0.5)[0], '6%', 'ft/min'); row(k, 'Climb, flaps 100%, 79 KIAS', 1030, climb(k, 500, 79, 1)[0], '8%', 'ft/min');
    for (const [a, p, v] of [[2000, 0.85, 170], [2000, 0.55, 143], [10000, 0.85, 184], [10000, 0.65, 164], [18000, 0.75, 188], [25000, 0.85, 213]]) row(k, 'Cruise ' + a.toLocaleString('en-US') + ' ft, ' + Math.round(p * 100) + '% power, 3,400 lb', v, level(k, a, p, 3400), 3, 'KTAS');
    const L = landing(k, 79, 0.47); row(k, 'Landing roll, sea level', 1178, L[0], '10%', 'ft'); row(k, 'Glide ratio, 92 KIAS', 8.6, glide(k, 92), 1.0, ':1');
  },
  SR20: () => {
    const k = 'SR20'; [[0, 'up', 69], [0.5, '50%', 64], [1, '100%', 60]].forEach(([f, n, b]) => row(k, 'Stall, flaps ' + n + ', 3,150 lb', b, stall(k, f), 2, 'KCAS'));
    const T0 = takeoff(k, 0, 73); row(k, 'Takeoff roll, sea level', 1685, T0[0], '8%', 'ft'); row(k, 'Takeoff over 50 ft, sea level', 2530, T0[1], '8%', 'ft'); const T4 = takeoff(k, 4000, 73); row(k, 'Takeoff roll, 4,000 ft', 2329, T4[0], '10%', 'ft'); row(k, 'Takeoff over 50 ft, 4,000 ft', 3460, T4[1], '10%', 'ft');
    row(k, 'Climb, sea level, 97 KIAS', 835, climb(k, 500, 97)[0], '6%', 'ft/min'); row(k, 'Climb, 10,000 ft, 93 KIAS', 294, climb(k, 10000, 93)[0], '20%', 'ft/min'); row(k, 'Climb, flaps 50%, 88 KIAS', 756, climb(k, 500, 88, 0.5)[0], '6%', 'ft/min'); row(k, 'Climb, flaps 100%, 78 KIAS', 676, climb(k, 500, 78, 1)[0], '8%', 'ft/min');
    for (const [a, p, v] of [[2000, 0.90, 156], [2000, 0.59, 132], [8000, 0.72, 152], [8000, 0.52, 131], [14000, 0.57, 144]]) row(k, 'Cruise ' + a.toLocaleString('en-US') + ' ft, ' + Math.round(p * 100) + '% power, 2,600 lb', v, level(k, a, p, 2600), 3, 'KTAS');
    const L = landing(k, 78, 0.56); row(k, 'Landing roll, sea level', 853, L[0], '10%', 'ft');
  },
};
for (const k of ['SR22T', 'SR20']) if (!only || only === k) BOOK[k]();
const f = (v) => (Math.abs(v) < 20 ? v.toFixed(1) : Math.round(v).toLocaleString('en-US'));
if (md) { let was = ''; for (const r of rows) { if (r.ac !== was) { console.log('\n### ' + r.ac + '\n\n| Condition | Handbook | Simulator |\n|---|---|---|'); was = r.ac; } console.log('| ' + r.what + ' | ' + f(r.book) + ' ' + r.unit + ' | ' + f(r.sim) + ' ' + r.unit + ' |'); } }
else for (const r of rows) console.log((r.ok ? 'ok   ' : 'MISS ') + r.ac.padEnd(6) + r.what.padEnd(48) + f(r.book).padStart(8) + f(r.sim).padStart(8) + ('  ' + (r.d > 0 ? '+' : '') + (r.d / r.book * 100).toFixed(1) + '%').padStart(9) + '  ' + r.unit);
const bad = rows.filter((r) => !r.ok).length; console.log('\n' + (rows.length - bad) + ' of ' + rows.length + ' within limits'); process.exit(bad ? 1 : 0);
