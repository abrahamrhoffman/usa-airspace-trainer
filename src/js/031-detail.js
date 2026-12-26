'use strict';
/* Tileable noise, and the close-up ground patterns that take over where the satellite pixels run out.
   Every pattern averages to mid-grey in every small block, so it adds texture without changing the photographed colour. */
SIM.noise = (() => {
  const K = {};
  K.rng = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  /* Fractal value noise on an n x n torus, scaled to 0..1. mode 1 gives sharp ridges. */
  K.fbm = (n, cells, oct, gain, seed, mode) => {
    const o = new Float32Array(n * n), r = K.rng(seed); let amp = 1, P = cells, lo = 1e9, hi = -1e9;
    const ix = new Int32Array(n), jx = new Int32Array(n), fx = new Float32Array(n);
    for (let k = 0; k < oct && P <= n; k++, P *= 2, amp *= gain) {
      const L = new Float32Array(P * P); for (let i = 0; i < L.length; i++) L[i] = r();
      for (let i = 0; i < n; i++) { const p = i * P / n, a = Math.floor(p), f = p - a; ix[i] = a % P; jx[i] = (a + 1) % P; fx[i] = f * f * f * (f * (f * 6 - 15) + 10); }
      for (let y = 0, q = 0; y < n; y++) {
        const a = ix[y] * P, b = jx[y] * P, v = fx[y];
        for (let x = 0; x < n; x++, q++) {
          const i = ix[x], j = jx[x], u = fx[x], t = L[a + i] + (L[a + j] - L[a + i]) * u, w = L[b + i] + (L[b + j] - L[b + i]) * u; let s = t + (w - t) * v;
          if (mode === 1) { s = 1 - Math.abs(2 * s - 1); s *= s; }
          o[q] += s * amp;
        }
      }
    }
    for (const v of o) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < o.length; i++) o[i] = (o[i] - lo) / (hi - lo);
    return o;
  };
  /* Rounded cells (inverted distance to the nearest random point), 2D torus. */
  K.cells = (n, c, seed) => {
    const r = K.rng(seed), P = new Float32Array(c * c * 2), o = new Float32Array(n * n); for (let i = 0; i < P.length; i++) P[i] = r();
    for (let y = 0, q = 0; y < n; y++) for (let x = 0; x < n; x++, q++) {
      const u = x * c / n, v = y * c / n, a = Math.floor(u), b = Math.floor(v); let d = 9;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const k = (((b + j + c) % c) * c + (a + i + c) % c) * 2, dx = a + i + P[k] - u, dy = b + j + P[k + 1] - v, e = dx * dx + dy * dy; if (e < d) d = e; }
      o[q] = 1 - Math.min(1, Math.sqrt(d));
    }
    return o;
  };
  K.cells3 = (n, c, seed) => {
    const r = K.rng(seed), P = new Float32Array(c * c * c * 3), o = new Float32Array(n * n * n); for (let i = 0; i < P.length; i++) P[i] = r();
    for (let z = 0, q = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, q++) {
      const u = x * c / n, v = y * c / n, w = z * c / n, a = Math.floor(u), b = Math.floor(v), g = Math.floor(w); let d = 9;
      for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
        const m = ((((g + k + c) % c) * c + (b + j + c) % c) * c + (a + i + c) % c) * 3, dx = a + i + P[m] - u, dy = b + j + P[m + 1] - v, dz = g + k + P[m + 2] - w, e = dx * dx + dy * dy + dz * dz; if (e < d) d = e;
      }
      o[q] = 1 - Math.min(1, Math.sqrt(d));
    }
    return o;
  };
  return K;
})();

SIM.detail = (() => {
  const D = {}, n = 1024, rng = SIM.noise.rng;
  const canvas = () => { const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(n, n) : Object.assign(document.createElement('canvas'), { width: n, height: n }); return c.getContext('2d', { willReadFrequently: true }); };
  /* Divide out everything broader than one block, leaving texture around 128. Channels: rgb. */
  function level(px, block, gain) {
    const m = n / block, S = new Float32Array(m * m * 3);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = ((y / block | 0) * m + (x / block | 0)) * 3, q = (y * n + x) * 4; S[k] += px[q]; S[k + 1] += px[q + 1]; S[k + 2] += px[q + 2]; }
    for (let i = 0; i < S.length; i++) S[i] /= block * block;
    for (let y = 0; y < n; y++) {
      const v = (y + 0.5) / block - 0.5, b = Math.floor(v), fy = v - b, b0 = ((b + m) % m) * m, b1 = ((b + 1) % m) * m;
      for (let x = 0; x < n; x++) {
        const u = (x + 0.5) / block - 0.5, a = Math.floor(u), fx = u - a, a0 = (a + m) % m, a1 = (a + 1) % m, q = (y * n + x) * 4;
        for (let c = 0; c < 3; c++) { const t = S[(b0 + a0) * 3 + c] * (1 - fx) + S[(b0 + a1) * 3 + c] * fx, w = S[(b1 + a0) * 3 + c] * (1 - fx) + S[(b1 + a1) * 3 + c] * fx, r = px[q + c] / Math.max(t + (w - t) * fy, 1); px[q + c] = clamp(128 * (1 + (r - 1) * gain), 8, 255); }
      }
    }
    return px;
  }
  const wrapDot = (x, X, Y, r, W) => { for (const ox of X < r * 2 ? [0, W] : X > W - r * 2 ? [0, -W] : [0]) for (const oy of Y < r * 2 ? [0, W] : Y > W - r * 2 ? [0, -W] : [0]) { x.beginPath(); x.arc(X + ox, Y + oy, r, 0, 6.3); x.fill(); } };

  /* One square mile of town: main roads on the section lines, collectors at the half mile, tract housing, and shopping strips along
     the edges. C (the state's ground.town) says how it looks: shingled houses, lawns and street trees on deep lots around Detroit,
     tile roofs, gravel and pools around Phoenix. */
  function city() {
    const C = SIM.here.ground.town, K = C.crown;
    const x = canvas(), L = canvas(), M = 1609.344, k = n / M, r = rng(11), pick = (a) => a[r() * a.length | 0]; x.scale(k, k); L.scale(k, k);
    x.fillStyle = C.base; x.fillRect(0, 0, M, M); L.fillStyle = '#000'; L.fillRect(0, 0, M, M);
    const ROOF = C.roofs, TREE = C.trees;
    // lots: for each texel the offset to the centre of its parcel (0.75 m steps), a road flag, and a random tint
    const lots = new Uint8Array(n * n * 4), rl = rng(5); for (let i = 0; i < n * n; i++) { lots[i * 4] = lots[i * 4 + 1] = 128; lots[i * 4 + 3] = 128; } let turnAt = null;
    const cell = (X, Y, w, h, road) => {
      let x0 = X, y0 = Y, x1 = X + w, y1 = Y + h; if (turnAt) { const [cx, cy] = turnAt; [x0, x1, y0, y1] = [cx - (Y + h - cy), cx - (Y - cy), cy + X - cx, cy + X + w - cx]; }
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, t = 60 + rl() * 136, i0 = Math.ceil(x0 * k - 0.5), i1 = Math.ceil(x1 * k - 0.5), j0 = Math.ceil(y0 * k - 0.5), j1 = Math.ceil(y1 * k - 0.5);
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const q = (((j + n) % n) * n + (i + n) % n) * 4; lots[q] = road ? 128 : clamp(Math.round(128 + (mx - (i + 0.5) / k) / 0.75), 0, 255); lots[q + 1] = road ? 128 : clamp(Math.round(128 + (my - (j + 0.5) / k) / 0.75), 0, 255); lots[q + 2] = road ? 255 : 0; lots[q + 3] = road ? 128 : t; }
    };
    const hs = [], ts = [], hex = (c, g) => { const v = parseInt(c.slice(1), 16); return C.mean.map((m, i) => 1 + (((v >> (16 - i * 8)) & 255) / m - 1) * g); }, spot = (X, Y) => (turnAt ? [turnAt[0] - (Y - turnAt[1]), turnAt[1] + X - turnAt[0]] : [X, Y]);
    const stand = (X, Y, w, h, wall, rise, col) => { const p = spot(X + w / 2, Y + h / 2); hs.push([p[0], p[1], w / 2, h / 2, wall, rise, turnAt ? 1 : 0, rl(), ...hex(col, 0.8)]); };
    const lamp = (X, Y, R, a) => { const g = L.createRadialGradient(X, Y, 0, X, Y, R); g.addColorStop(0, 'rgba(255,255,255,' + a + ')'); g.addColorStop(0.25, 'rgba(255,255,255,' + a * 0.42 + ')'); g.addColorStop(1, 'rgba(255,255,255,0)'); L.fillStyle = g; L.fillRect(X - R, Y - R, 2 * R, 2 * R); };
    const tree = (X, Y, R) => { x.fillStyle = K.shade; x.beginPath(); x.arc(X - K.off, Y + K.off * 1.1, R, 0, 6.3); x.fill(); const tc = pick(TREE), p = spot(X, Y); ts.push([p[0], p[1], R * 1.10, R * 1.10, R * K.tall[0] + K.tall[1] + rl() * K.tall[2], 0, 0, rl(), ...hex(tc, K.gain)]); x.fillStyle = tc; x.beginPath(); x.arc(X, Y, R, 0, 6.3); x.fill(); };
    const house = (X, Y, w, h) => {
      x.fillStyle = 'rgba(50,45,40,.55)'; x.fillRect(X - 1.6, Y - 1.2, w + 3, h + 3); const c = pick(ROOF); stand(X, Y, w, h, rl() < C.two ? 5.5 : 3.0, C.rise[0] + rl() * C.rise[1], c); x.fillStyle = c; x.fillRect(X, Y, w, h);
      x.fillStyle = 'rgba(255,250,240,.22)'; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + w, Y); x.lineTo(X + w * 0.68, Y + h / 2); x.lineTo(X + w * 0.32, Y + h / 2); x.fill();
      x.fillStyle = 'rgba(40,20,0,.20)'; x.beginPath(); x.moveTo(X, Y + h); x.lineTo(X + w, Y + h); x.lineTo(X + w * 0.68, Y + h / 2); x.lineTo(X + w * 0.32, Y + h / 2); x.fill();
    };
    const store = (X, Y, w, h) => {
      cell(X, Y, w, h);
      x.fillStyle = '#6d6c6c'; x.fillRect(X, Y, w, h); x.fillStyle = 'rgba(225,225,220,.5)';
      for (let a = X + 8; a < X + w - 8; a += 17) for (let b = Y + 6; b < Y + h - 6; b += 3) x.fillRect(a, b, 9, 0.35);
      for (let i = 0; i < w * h / 160; i++) { x.fillStyle = pick(['#dfe2e6', '#2e3137', '#a02c28', '#8d9298', '#f3f3f0', '#35507e']); x.fillRect(X + 8 + (r() * (w - 20) / 17 | 0) * 17 + (r() < 0.5 ? 0 : 5), Y + r() * (h - 5), 4.4, 1.9); }
      const bw = w * (0.38 + r() * 0.3), bh = h * (0.36 + r() * 0.2), bx = X + r() * (w - bw), by = r() < 0.5 ? Y : Y + h - bh;
      x.fillStyle = 'rgba(40,40,42,.6)'; x.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3); const sc = pick(['#e9e7e0', '#d6d2c8', '#bdb7aa', '#f2f0ea', '#a9a49a']); stand(bx, by, bw, bh, 5.5 + rl() * 3.5, 0, sc); x.fillStyle = sc; x.fillRect(bx, by, bw, bh);
      x.fillStyle = 'rgba(120,120,120,.8)'; for (let i = 0; i < 8; i++) x.fillRect(bx + r() * (bw - 4), by + r() * (bh - 4), 3, 3);
      for (let a = X + 16; a < X + w; a += 36) for (let b = Y + 16; b < Y + h; b += 36) lamp(a, b, 17, 0.62);
    };
    for (let qy = 0; qy < 2; qy++) for (let qx = 0; qx < 2; qx++) {
      const X0 = qx * M / 2 + 16, Y0 = qy * M / 2 + 16, W = M / 2 - 32, turn = (qx + qy) & 1;
      x.save(); L.save(); if (turn) { const cx = X0 + W / 2, cy = Y0 + W / 2; for (const t of [x, L]) { t.translate(cx, cy); t.rotate(Math.PI / 2); t.translate(-cx, -cy); } turnAt = [cx, cy]; } else turnAt = null;
      for (let row = 0, y = Y0 + 4; y < Y0 + W - 70; y += 77.5, row++) {
        const sy = y + 33; x.fillStyle = C.street; x.fillRect(X0, sy, W, 11); x.fillStyle = 'rgba(235,232,225,.55)'; x.fillRect(X0, sy - 1.2, W, 1.2); x.fillRect(X0, sy + 11, W, 1.2);
        cell(X0, sy - 1.2, W, 13.4, true);
        for (let a = X0 + 20 + r() * 40; a < X0 + W; a += 74) lamp(a, sy + (row & 1 ? 2 : 9), 15, 0.34);
        if (row === 4 && !turn) {   // a school and its playing field
          cell(X0 + 36, y - 72, 200, 102); cell(X0 + 240, y - 72, 240, 102); x.fillStyle = '#6f8f48'; x.fillRect(X0 + 40, y - 70, 180, 98);
          if (C.pools) { x.fillStyle = '#c7a27c'; x.beginPath(); x.moveTo(X0 + 60, y + 10); x.arc(X0 + 60, y + 10, 34, -1.57, 0); x.fill(); }
          else { x.strokeStyle = '#a5533f'; x.lineWidth = 9; x.beginPath(); x.ellipse(X0 + 130, y - 21, 82, 41, 0, 0, 6.3); x.stroke(); x.fillStyle = '#5c8a3f'; x.fillRect(X0 + 80, y - 45, 100, 48); x.fillStyle = 'rgba(255,255,255,.5)'; for (let g = 0; g <= 10; g++) x.fillRect(X0 + 80 + g * 10, y - 45, 0.6, 48); }
          x.fillStyle = '#d8d3c6'; x.fillRect(X0 + 250, y - 62, 90, 40); x.fillRect(X0 + 270, y - 14, 110, 32); stand(X0 + 250, y - 62, 90, 40, 5, 0, '#d8d3c6'); stand(X0 + 270, y - 14, 110, 32, 6, 0, '#d8d3c6'); x.fillStyle = '#77757a'; x.fillRect(X0 + 400, y - 66, 70, 90);
        }
        for (const side of [0, 1]) for (let a = X0 + 3; a < X0 + W - 17; a += 19.5 + r() * 2.5) {
          if (row === 4 && !turn && side === 0 && a < X0 + 480) continue; if (row === 3 && !turn && side === 1 && a > X0 + 36 && a < X0 + 480) continue;
          cell(a - 2, side ? sy + 12.2 : sy - 1.2 - 32, 22, 32); const w = 12.5 + r() * 3, h = 13 + r() * 5, hy = side ? sy + 17 : sy - 6 - h; x.fillStyle = '#c3bdb2'; x.fillRect(a + 1, side ? sy + 11 : sy - 7, 5, 7); house(a, hy, w, h);
          const by = side ? hy + h + 5 : hy - 6;
          if (C.pools) {
            if (r() < 0.36) { x.fillStyle = '#6fa6b0'; x.beginPath(); x.ellipse(a + 7, by, 4.2, 2.5, r(), 0, 6.3); x.fill(); } else if (r() < 0.4) { x.fillStyle = '#728250'; x.fillRect(a, by - 3, 12, 6); }
            if (r() < 0.85) tree(a + r() * 16, by + (r() - 0.5) * 7, 1.8 + r() * 2.1); if (r() < 0.45) tree(a + 13 + r() * 4, side ? sy + 14 : sy - 3, 1.5 + r() * 1.8); if (r() < 0.5) lamp(a + w / 2, hy + h / 2, 6, 0.13); continue;
          }
          x.fillStyle = r() < 0.5 ? 'rgba(112,140,74,.55)' : 'rgba(140,150,98,.45)'; x.fillRect(a - 1.5, side ? hy + h + 1 : hy - 11, 20, 10); x.fillStyle = 'rgba(178,174,166,.75)'; if (r() < 0.55) { x.fillRect(a + 15, side ? sy + 11 : hy - 6, 3, h + 10); x.fillStyle = pick(ROOF); x.fillRect(a + 13, side ? hy + h + 4 : hy - 10, 6.4, 6.4); } if (r() < 0.06) { x.fillStyle = '#7fb4c4'; x.beginPath(); x.arc(a + 6, by + (side ? 6 : -6), 3.4, 0, 6.3); x.fill(); }
          if (r() < 0.92) tree(a + r() * 16, by + (side ? 3 : -3) + (r() - 0.5) * 9, 2.4 + r() * 2.6); if (r() < 0.40) tree(a + r() * 18, by + (side ? 7 : -7) + (r() - 0.5) * 6, 2.0 + r() * 2.2); if (r() < 0.62) tree(a + 13 + r() * 4, side ? sy + 14.5 : sy - 3.5, 2.2 + r() * 2.0);
          if (r() < 0.5) lamp(a + w / 2, hy + h / 2, 6, 0.13);
        }
      }
      x.restore(); L.restore(); turnAt = null;
    }
    const strip = (a, len) => { for (let d = 20; d < M - len; d += len + 14 + r() * 90) { const l = len * (0.7 + r() * 0.5), h = 78 + r() * 34; if (d < 260 || d > M - 420 || r() < 0.33) { if (a === 0) store(d, 18, l, h); else if (a === 1) store(d, M - 18 - h, l, h); else if (a === 2) store(18, d, h, l); else store(M - 18 - h, d, h, l); } } };
    for (let a = 0; a < 4; a++) strip(a, 130);
    const road = (h, c, w, cars, lampA) => {
      const R = (d, wd, col) => { x.fillStyle = col; if (h) { x.fillRect(0, c + d, M, wd); if (c === 0) x.fillRect(0, M + d, M, wd); } else { x.fillRect(c + d, 0, wd, M); if (c === 0) x.fillRect(M + d, 0, wd, M); } };
      if (h) { cell(0, c - w / 2 - 2.5, M, w + 5, true); } else cell(c - w / 2 - 2.5, 0, w + 5, M, true);
      R(-w / 2 - 2.5, w + 5, C.road[0]); R(-w / 2, w, C.road[1]); R(-1.6, 3.2, C.road[2]);
      for (const o of [-0.25, 0.25]) { x.fillStyle = 'rgba(240,240,240,.55)'; for (let d = 0; d < M; d += 12) h ? (x.fillRect(d, c + o * w, 4, 0.8), c === 0 && x.fillRect(d, M + o * w, 4, 0.8)) : (x.fillRect(c + o * w, d, 0.8, 4), c === 0 && x.fillRect(M + o * w, d, 0.8, 4)); }
      for (let i = 0; i < cars; i++) { const d = r() * M, o = (r() < 0.5 ? -1 : 1) * (0.14 + r() * 0.26) * w; x.fillStyle = pick(['#eceef0', '#24272c', '#9b2f2b', '#a5aab0', '#dcdcd6']); h ? (x.fillRect(d, c + o, 4.8, 2), c === 0 && x.fillRect(d, M + o, 4.8, 2)) : (x.fillRect(c + o, d, 2, 4.8), c === 0 && x.fillRect(M + o, d, 2, 4.8)); }
      for (let d = 15; d < M; d += c === 0 ? 44 : 56) for (const o of [-w / 2, w / 2]) for (const e of c === 0 ? [0, M] : [0]) h ? lamp(d, c + e + o, 26, lampA) : lamp(c + e + o, d, 26, lampA);
    };
    road(true, M / 2, 17, 34, 0.6); road(false, M / 2, 17, 34, 0.6); road(true, 0, 30, 95, 1); road(false, 0, 30, 95, 1);
    for (const a of [0, M]) for (const b of [0, M]) lamp(a, b, 70, 0.9);
    return [level(x.getImageData(0, 0, n, n).data, 64, 0.70), L.getImageData(0, 0, n, n).data, lots, hs, ts];
  }
  /* One square mile of farmland, laid out on the same section lines: fields, tree lines between them, and farmsteads set back from the
     road. Michigan grows corn, soybeans, hay and wheat in strips and halves. Arizona's fields are bigger, laser-levelled and watered
     from canals on the section lines. The spare channel says which kind of field it is, dark to pale. */
  function farm() {
    const F = SIM.here.ground.farm;
    const x = canvas(), T = canvas(), M = 1609.344, k = n / M, r = rng(71), pick = (a) => a[r() * a.length | 0]; x.scale(k, k); T.scale(k, k);
    const KIND = F.kinds, bs = [], ts = [];
    const tint = (c, g) => { const v = parseInt(c.slice(1), 16); return F.mean.map((m, i) => 1 + (((v >> (16 - i * 8)) & 255) / m - 1) * g); };
    const field = (X, Y, w, h) => {
      const [c, tone, gap] = pick(KIND), up = r() < 0.5; x.fillStyle = c; x.fillRect(X, Y, w, h); T.fillStyle = 'rgb(' + tone + ',' + tone + ',' + tone + ')'; T.fillRect(X, Y, w, h);
      x.save(); x.beginPath(); x.rect(X + 1, Y + 1, w - 2, h - 2); x.clip();
      for (let d = r() * gap; d < (up ? w : h); d += gap) { x.fillStyle = r() < 0.5 ? 'rgba(20,24,10,.10)' : 'rgba(255,248,220,.08)'; up ? x.fillRect(X + d, Y, gap * 0.45, h) : x.fillRect(X, Y + d, w, gap * 0.45); }
      for (let d = 9; d < (up ? w : h); d += 27.4) { x.fillStyle = 'rgba(40,34,20,.16)'; up ? (x.fillRect(X + d, Y, 0.9, h), x.fillRect(X + d + 2.4, Y, 0.9, h)) : (x.fillRect(X, Y + d, w, 0.9), x.fillRect(X, Y + d + 2.4, w, 0.9)); }
      for (let i = 0; i < 5; i++) { x.fillStyle = r() < 0.5 ? 'rgba(150,140,95,.13)' : 'rgba(30,44,18,.12)'; x.beginPath(); x.ellipse(X + r() * w, Y + r() * h, 14 + r() * 46, 8 + r() * 24, r() * 3, 0, 6.3); x.fill(); }
      x.fillStyle = 'rgba(120,130,80,.7)'; x.fillRect(X, Y, w, 2.2); x.fillRect(X, Y, 2.2, h); x.restore();
    };
    for (let qy = 0; qy < 2; qy++) for (let qx = 0; qx < 2; qx++) {
      const X0 = qx * M / 2, Y0 = qy * M / 2, Q = M / 2, how = r();
      if (F.big) { if (how < 0.2) field(X0, Y0, Q, Q); else if (how < 0.6) { const u = r() < 0.5; for (let a = 0; a < 2; a++) u ? field(X0 + a * Q / 2, Y0, Q / 2, Q) : field(X0, Y0 + a * Q / 2, Q, Q / 2); } else for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) field(X0 + a * Q / 2, Y0 + b * Q / 2, Q / 2, Q / 2); }
      else if (how < 0.3) { for (let a = 0; a < 4; a++) field(X0 + a * Q / 4, Y0, Q / 4, Q); } else if (how < 0.55) { for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) field(X0 + a * Q / 2, Y0 + b * Q / 2, Q / 2, Q / 2); }
      else if (how < 0.8) { for (let b = 0; b < 3; b++) { const c = 0.35 + r() * 0.3; field(X0, Y0 + b * Q / 3, Q * c, Q / 3); field(X0 + Q * c, Y0 + b * Q / 3, Q * (1 - c), Q / 3); } } else { field(X0, Y0, Q, Q * 0.45); for (let a = 0; a < 3; a++) field(X0 + a * Q / 3, Y0 + Q * 0.45, Q / 3, Q * 0.55); }
    }
    const crown = (X, Y, R) => { x.fillStyle = 'rgba(24,30,18,.5)'; wrapDot(x, X - 1.6, Y + 1.7, R, M); const c = pick(F.trees); x.fillStyle = c; wrapDot(x, X, Y, R, M); ts.push([(X + M) % M, (Y + M) % M, R * 1.1, R * 1.1, R * 1.7 + 4 + r() * 4, 0, 0, r(), ...tint(c, 0.52)]); };
    const line = (h, c, a, b, step) => { for (let d = a; d < b; d += step * (0.55 + r() * 0.9)) crown(h ? d : c + (r() - 0.5) * 5, h ? c + (r() - 0.5) * 5 : d, 2.8 + r() * 3.0); };
    if (F.big) { line(true, M / 2, 60, M * 0.24, 13); line(false, M / 2, M * 0.72, M - 60, 13);
      for (const h of [0, 1]) for (const [d, w, col] of [[M / 2 - 4, 5.4, '#cfc6b4'], [M / 2 - 2.6, 2.6, '#58756f'], [M / 2 + 3, 5, '#b7a88e'], [15, 6.4, '#cfc6b4'], [16.6, 3.2, '#4f6f6d']]) { x.fillStyle = col; h ? x.fillRect(0, d, M, w) : x.fillRect(d, 0, w, M); }   // lined ditches, and the farm roads beside them
    } else { line(true, M / 2, 60, M * 0.62, 10); line(false, M / 2, M * 0.30, M - 60, 10); line(true, M * 0.25, 40, M * 0.45, 12); line(false, M * 0.75, 20, M * 0.42, 12); line(false, M * 0.25, M * 0.55, M - 40, 15); }
    const shed = (X, Y, w, h, c, wall, rise) => { x.fillStyle = 'rgba(30,28,24,.55)'; x.fillRect(X - 1.8, Y - 1.6, w + 3, h + 3); x.fillStyle = c; x.fillRect(X, Y, w, h); x.fillStyle = 'rgba(255,255,255,.16)'; x.fillRect(X, Y, w, h / 2); bs.push([X + w / 2, Y + h / 2, w / 2, h / 2, wall, rise, 0, r(), ...tint(c, 0.8)]); };
    const stead = (X, Y, dx, dy) => {   // a farmhouse, two or three barns, a silo, and a windbreak
      x.fillStyle = F.yard; x.fillRect(X - 44, Y - 40, 88, 80); x.fillStyle = '#b3aa94'; x.fillRect(X - (dx ? 60 : 3), Y - (dy ? 60 : 3), dx ? 90 : 6, dy ? 90 : 6); shed(X - 32, Y - 26, 13, 10, pick(['#8c8883', '#6f6a66', '#a29b92']), 5.4, 2.6); shed(X + 2, Y - 30, 14 + r() * 8, 26 + r() * 12, pick(['#c9cbca', '#9d3b30', '#b9bcbb', '#8d9290']), 5.6, 4.2);
      shed(X - 26, Y + 10, 34 + r() * 14, 13 + r() * 4, pick(['#d8d9d5', '#b9bcbb', '#a8aaa6']), 4.6, 2.2); if (r() < 0.6) shed(X + 24, Y + 6, 13, 24, pick(['#c9cbca', '#8c2f28']), 5.2, 3.4); for (let i = 0; i < 11; i++) crown(X - 46 + r() * 92, Y - 42 + r() * 84 * (i < 6 ? 0.12 : 1), 2.8 + r() * 2.8);
    };
    if (F.big) for (const [X, Y, a, b] of [[210, 72, 0, 1], [M - 78, 380, 1, 0], [66, 1180, 1, 0]]) stead(X, Y, a, b);
    else for (const [X, Y, a, b] of [[210, 66, 0, 1], [905, 70, 0, 1], [1330, 64, 0, 1], [70, 640, 1, 0], [66, 1180, 1, 0], [M - 72, 380, 1, 0], [M - 70, 1010, 1, 0], [620, M - 68, 0, 1], [1180, M - 66, 0, 1]]) stead(X, Y, a, b);
    for (const h of [0, 1]) for (const [c, w, col] of [[0, 15, F.verge], [0, 7.4, '#aaa598']]) for (const o of [0, M]) { x.fillStyle = col; h ? x.fillRect(0, o - w / 2, M, w) : x.fillRect(o - w / 2, 0, w, M); }
    const tone = T.getImageData(0, 0, n, n).data, a = new Uint8Array(n * n); let s = 0; for (let i = 0; i < a.length; i++) s += tone[i * 4]; s = 128 - s / a.length; for (let i = 0; i < a.length; i++) a[i] = clamp(tone[i * 4] + s, 0, 255);
    return [level(x.getImageData(0, 0, n, n).data, 64, 0.80), a, null, bs, ts];
  }
  /* 470 m of open ground: rough grass, weeds and scattered shrubs. The spare channel is layered rock and sand for steep banks. */
  function meadow() {
    const x = canvas(), W = 470, k = n / W, r = rng(23), g = SIM.noise.fbm(n, 8, 6, 0.62, 5, 0), g2 = SIM.noise.fbm(512, 24, 4, 0.6, 15, 0), im = x.createImageData(n, n), px = im.data;
    for (let j = 0, i = 0; j < n; j++) for (let q = 0; q < n; q++, i++) { const v = 128 + (g[i] - 0.5) * 70 + (r() - 0.5) * 18, w = (g2[(j >> 1) * 512 + (q >> 1)] - 0.5) * 40; px[i * 4] = v + 2 + w; px[i * 4 + 1] = v + 6; px[i * 4 + 2] = v - 10 - w * 0.4; px[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0); x.scale(k, k);
    for (let i = 0; i < 5200; i++) { const X = r() * W, Y = r() * W, R = 0.5 + r() * r() * 1.5; x.fillStyle = 'rgba(34,40,24,.38)'; wrapDot(x, X - R * 0.5, Y + R * 0.5, R, W); x.fillStyle = r() < 0.6 ? 'rgba(86,104,52,.8)' : 'rgba(150,150,92,.7)'; wrapDot(x, X, Y, R, W); }
    for (let i = 0; i < 150; i++) { const X = r() * W, Y = r() * W, R = 1.2 + r() * r() * 3.0; x.fillStyle = 'rgba(24,30,18,.55)'; wrapDot(x, X - R * 0.6, Y + R * 0.6, R, W); x.fillStyle = r() < 0.6 ? '#4a6533' : '#5d7a3e'; wrapDot(x, X, Y, R, W); for (let q = 0; q < 3; q++) { const t = r() * 6.3; x.fillStyle = 'rgba(128,150,82,.35)'; wrapDot(x, X + Math.cos(t) * R * 0.45, Y + Math.sin(t) * R * 0.45, R * 0.42, W); } }
    const rock = SIM.noise.fbm(512, 6, 6, 0.6, 77, 1), a = new Uint8Array(n * n); for (let y = 0; y < n; y++) for (let q = 0; q < n; q++) a[y * n + q] = clamp(128 + (rock[(y >> 1) * 512 + (q >> 1)] - 0.36) * 150, 12, 250);
    let s = 0; for (const v of a) s += v; s = 128 - s / a.length; for (let i = 0; i < a.length; i++) a[i] = clamp(a[i] + s, 0, 255);
    return [level(x.getImageData(0, 0, n, n).data, 64, 0.95), a];
  }
  /* 470 m of Sonoran desert: creosote and bursage, palo verde along the washes. */
  function desert() {
    const x = canvas(), W = 470, k = n / W, r = rng(23), g = SIM.noise.fbm(n, 8, 6, 0.62, 5, 0), im = x.createImageData(n, n), px = im.data; for (let i = 0; i < n * n; i++) { const v = 128 + (g[i] - 0.5) * 74 + (r() - 0.5) * 16; px[i * 4] = v + 6; px[i * 4 + 1] = v; px[i * 4 + 2] = v - 8; px[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0); x.scale(k, k); const path = [];
    for (let w = 0; w < 4; w++) {
      const p = [], y0 = r() * W, a = 14 + r() * 26, ph = r() * 6; for (let t = 0; t <= W; t += 6) p.push([t, y0 + a * Math.sin(t / W * 6.283 + ph) + 9 * Math.sin(t / W * 18.85 + ph * 3)]);
      x.strokeStyle = 'rgba(214,196,168,.75)'; x.lineWidth = 2.5 + r() * 5; for (const o of [-W, 0, W]) { x.beginPath(); p.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](q[0], q[1] + o)); x.stroke(); } path.push(p);
    }
    for (let i = 0; i < 8600; i++) { const X = r() * W, Y = r() * W, R = 0.45 + r() * r() * 1.35; x.fillStyle = 'rgba(52,46,40,.42)'; wrapDot(x, X - R * 0.5, Y + R * 0.5, R, W); x.fillStyle = r() < 0.7 ? 'rgba(86,88,58,.88)' : 'rgba(118,112,78,.88)'; wrapDot(x, X, Y, R, W); }
    for (let i = 0; i < 620; i++) { let X = r() * W, Y = r() * W; if (i < 430) { const p = path[i & 3], q = p[r() * p.length | 0]; X = (q[0] + W) % W; Y = (q[1] + (r() - 0.5) * 17 + W) % W; } const R = 1.5 + r() * 2.1; x.fillStyle = 'rgba(38,36,32,.5)'; wrapDot(x, X - R * 0.55, Y + R * 0.55, R, W); x.fillStyle = r() < 0.5 ? '#5c6a3c' : '#6f7a48'; wrapDot(x, X, Y, R, W); x.fillStyle = 'rgba(150,160,96,.6)'; wrapDot(x, X + R * 0.28, Y - R * 0.28, R * 0.5, W); }
    const rock = SIM.noise.fbm(512, 6, 6, 0.6, 77, 1), a = new Uint8Array(n * n); for (let y = 0; y < n; y++) for (let q = 0; q < n; q++) a[y * n + q] = clamp(128 + (rock[(y >> 1) * 512 + (q >> 1)] - 0.36) * 190, 12, 250);
    let s = 0; for (const v of a) s += v; s = 128 - s / a.length; for (let i = 0; i < a.length; i++) a[i] = clamp(a[i] + s, 0, 255);
    return [level(x.getImageData(0, 0, n, n).data, 64, 0.95), a];
  }
  /* 330 m of northern hardwoods with pine and spruce mixed in; the spare channel holds crop rows. */
  function hardwoods() {
    const x = canvas(), W = 330, r = rng(37); x.scale(n / W, n / W); x.fillStyle = '#4a5a32'; x.fillRect(0, 0, W, W);
    for (let i = 0; i < 2600; i++) { x.fillStyle = r() < 0.5 ? 'rgba(30,40,20,.6)' : 'rgba(84,96,54,.5)'; wrapDot(x, r() * W, r() * W, 1 + r() * 3, W); }
    for (let i = 0; i < 2700; i++) {
      const X = r() * W, Y = r() * W, pine = r() < 0.26, R = pine ? 1.5 + r() * 1.6 : 2.6 + r() * 3.0; x.fillStyle = 'rgba(14,20,12,.52)'; wrapDot(x, X - R * 0.7, Y + R * 0.7, R * 1.03, W);
      const g = pine ? 58 + r() * 18 : 84 + r() * 34, wa = pine ? 0.70 : 0.72 + r() * 0.16; x.fillStyle = 'rgb(' + (g * wa | 0) + ',' + (g | 0) + ',' + (g * (pine ? 0.68 : 0.48) | 0) + ')'; wrapDot(x, X, Y, R, W);
      if (pine) { x.fillStyle = 'rgba(' + (g * 1.3 | 0) + ',' + (g * 1.7 | 0) + ',' + (g * 1.1 | 0) + ',.6)'; wrapDot(x, X + R * 0.25, Y - R * 0.25, R * 0.45, W); } else for (let q = 0; q < 4; q++) { const t = r() * 6.3, d = r() * R * 0.55; x.fillStyle = 'rgba(' + (g * 1.35 | 0) + ',' + (g * 1.62 | 0) + ',' + (g * 0.8 | 0) + ',.34)'; wrapDot(x, X + Math.cos(t) * d + R * 0.16, Y + Math.sin(t) * d - R * 0.16, R * 0.40, W); }
    }
    const f = SIM.noise.fbm(512, 8, 5, 0.6, 91, 0), a = new Uint8Array(n * n); for (let y = 0; y < n; y++) for (let q = 0; q < n; q++) a[y * n + q] = 128 + 24 * Math.sin(q * 2 * Math.PI * 64 / n) + 14 * Math.sin(q * 2 * Math.PI * 8 / n) + (f[(y >> 1) * 512 + (q >> 1)] - 0.5) * 46;
    return [level(x.getImageData(0, 0, n, n).data, 64, 0.95), a];
  }
  /* 330 m of ponderosa pine, open enough to see the ground; the spare channel holds crop rows. */
  function pines() {
    const x = canvas(), W = 330, r = rng(37); x.scale(n / W, n / W); x.fillStyle = '#8b8064'; x.fillRect(0, 0, W, W);
    for (let i = 0; i < 5200; i++) { x.fillStyle = r() < 0.5 ? 'rgba(120,110,82,.5)' : 'rgba(98,96,68,.5)'; wrapDot(x, r() * W, r() * W, 1 + r() * 2.4, W); }
    for (let i = 0; i < 2900; i++) {
      const X = r() * W, Y = r() * W, R = 1.7 + r() * 2.5; x.fillStyle = 'rgba(22,26,20,.55)'; wrapDot(x, X - R * 0.8, Y + R * 0.8, R * 1.02, W);
      const g = 62 + r() * 26; x.fillStyle = 'rgb(' + (g * 0.72 | 0) + ',' + (g | 0) + ',' + (g * 0.6 | 0) + ')'; wrapDot(x, X, Y, R, W); x.fillStyle = 'rgba(' + (g * 1.5 | 0) + ',' + (g * 1.85 | 0) + ',' + (g * 1.05 | 0) + ',.62)'; wrapDot(x, X + R * 0.26, Y - R * 0.26, R * 0.52, W);
    }
    const f = SIM.noise.fbm(512, 8, 5, 0.6, 91, 0), a = new Uint8Array(n * n); for (let y = 0; y < n; y++) for (let q = 0; q < n; q++) a[y * n + q] = 128 + 24 * Math.sin(q * 2 * Math.PI * 64 / n) + 14 * Math.sin(q * 2 * Math.PI * 8 / n) + (f[(y >> 1) * 512 + (q >> 1)] - 0.5) * 46;
    return [level(x.getImageData(0, 0, n, n).data, 64, 0.95), a];
  }
  /* Canopy for one square mile of woods: clumps of crowns about 28 m apart, so forest stands up when you fly low. */
  function woods() {
    if (SIM.here.ground.woods === 'pines') { const r = rng(53), M = 1609.344, c = 60, s = M / c, o = []; for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const R = 3.6 + r() * 3.0, v = 0.80 + r() * 0.38; o.push([(i + 0.1 + r() * 0.8) * s, (j + 0.1 + r() * 0.8) * s, R, R, 15 + r() * 11, 0, 0, r(), v * 0.86, v * 0.98, v * 0.84]); } return o; }
    const r = rng(53), M = 1609.344, c = 58, s = M / c, o = []; for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const pine = r() < 0.24, R = pine ? 5.4 + r() * 2.8 : 9.5 + r() * 6.0, v = (0.86 + r() * 0.36); o.push([(i + 0.1 + r() * 0.8) * s, (j + 0.1 + r() * 0.8) * s, R, R, pine ? 16 + r() * 7 : 11 + r() * 7, 0, 0, r(), v * (pine ? 0.80 : 1.02), v * (pine ? 0.88 : 1.04), v * (pine ? 0.92 : 0.90)]); }
    return o;
  }

  /* Built after the first picture is on screen, one layer per idle slice. */
  D.build = async (S) => {
    const gl = SIM.gl.gl, t = gl.createTexture(), lv = Math.log2(n) + 1, rest = () => new Promise((r) => setTimeout(r, 0));
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, gl.RGBA8, n, n, 5);
    const G = {}; let i = 0;
    const kinds = { meadow, desert, hardwoods, pines }, g = SIM.here.ground;
    for (const f of [city, kinds[g.open], kinds[g.woods], farm]) {
      if (i === 3) i++;   // layer 3 holds the parcels that belong to the city
      const [rgb, a, extra, hs, ts] = f(), px = new Uint8Array(rgb.buffer), four = a.length === px.length; for (let q = 0; q < n * n; q++) px[q * 4 + 3] = four ? a[q * 4] : a[q];
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i++, n, n, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (extra) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 3, n, n, 1, gl.RGBA, gl.UNSIGNED_BYTE, extra); if (hs) G[f.name] = [hs, ts];
      await rest();
    }
    SIM.town.init(G.city[0], G.city[1], woods(), G.farm[0], G.farm[1]); await rest();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); SIM.gl.texParams(gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT, true);
    S.det3 = t;
  };
  return D;
})();
