/* Loads the page's own flight code outside the page: flat ground at a chosen height, still standard air. */
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const R = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
export async function bench(craftFile) {
  const ctx = vm.createContext({ console, performance, setTimeout, location: { protocol: 'http:' }, window: {}, document: { getElementById: () => null } });
  const src = ['00-util.js', '071-fdm.js', '072-pilot.js', '073-flight.js'].map((f) => fs.readFileSync(path.join(R, 'src/js', f), 'utf8').replace(/^'use strict';/, '')).join('\n;\n') + '\n;Object.assign(globalThis, { SIM, FT, NM, KT, D2R, R2D, G0, isaRho, clamp, lerp });';
  vm.runInContext(src, ctx, { filename: 'sim.js' }); const S = ctx.SIM;
  S.proj.init(JSON.parse(fs.readFileSync(path.join(R, 'data/michigan/world.json'), 'utf8')).proj); S.elev = 0;
  S.data = { ground: () => S.elev, inBounds: () => true, wet: () => false, world: { airports: [{ id: 'TEST', x: 0, y: 0, rw: [{ le: '18', he: '36', p: [0, -5000, 0, 5000], wid: 150, pv: 1 }] }] } };
  const js = (await import('file://' + path.join(R, 'engine/jsbsim.js'))).default;
  await S.fdm.load({ js, wasm: fs.readFileSync(path.join(R, 'engine/jsbsim.wasm')), craft: JSON.parse(fs.readFileSync(craftFile || path.join(R, 'engine/aircraft.json'), 'utf8')) });
  return { S, FT, KT, D2R: ctx.D2R, R2D: ctx.R2D };
}
const FT = 0.3048, KT = 0.514444;
