'use strict';
/* Michigan: what the shared engine needs to know about this state. The data itself is in data/michigan. */
SIM.states.mi = {
  key: 'mi', lead: 'Detroit Class B and the Great Lakes', imagery: 'EOX, NASA', name: 'Michigan', code: 'MI', dir: 'michigan/', example: 'KTVC',
  /* Home: the main city, whose fine terrain and pictures are loaded before the first flight. */
  home: 'Detroit', homeB: 'DTWB',
  first: { at: 'KARB', rw: '24' },   // Ann Arbor, runway 24: where the page starts unless you choose otherwise
  clock: { utc: -5, dst: true, summer: true, noon: 13.5, night: 23.2, note: 'Eastern time.', tail: '' },
  towers: { KDET: 'Detroit City', KMTC: 'Selfridge', KPTK: 'Pontiac', KYIP: 'Willow Run', CYQG: 'Windsor', CYAM: 'Sault', KGOV: 'Grayling', KSAW: 'Marquette', KAPN: 'Alpena', KTVC: 'Traverse City', KMBS: 'Saginaw', KAZO: 'Kalamazoo', KBTL: 'Battle Creek', KARB: 'Ann Arbor', KJXN: 'Jackson', KMKG: 'Muskegon' },
  intro: { x: 9e4, y: 4e4, dist: 780e3, az: 190, el: 47 },   // the opening view: the whole state
  ridge: 500,   // room kept under the airplane when skipping ahead

  /* How the ground, sky and water look. The glsl entries are pieces of the terrain shader. */
  look: {
    contour: [50, 250, 1000], relief: 5, bright: 1.14, farm: [0.30, 0.46], outside: [130, 620], bounce: [0.150, 0.175, 0.115], clouds: [11400, 15200], eye: [0.56, 0.72],
    map: { tint: [[0, 168, 204, 153], [1000, 204, 224, 173], [2000, 237, 235, 184]], relief: 14, ground: ['#b9b37c', '#5d6b34'] },
    glsl: {
      tint: 'c = mix(c, vec3(0.80, 0.88, 0.68), smoothstep(950.0, 1050.0, ft)); c = mix(c, vec3(0.93, 0.92, 0.72), smoothstep(1950.0, 2050.0, ft));',
      mottle: '1.0 + (mo - 0.5) * mix(0.75, 0.30, fine) * vec3(1.12, 1.0, 0.86)',
      water: 'alb',   // the picture's water already holds the lake's own colour, silt and shallows included
      lamp: 'mix(vec3(1.0, 0.60, 0.27), vec3(1.0, 0.90, 0.76), smoothstep(0.25, 0.7, lr))', yard: '0.05 + 0.16 * crop',
      verge: '0.125, 0.155, 0.070', strip: '0.075, 0.115, 0.040', grow: '1.0',
      fields: '0.15, 0.55',
      // the close-up pictures show woods as their darkest green, at a finer grain than the land types: trees stand there too
      canopy: '{ vec3 s = mix(p1, p2, w2 / max(w1 + w2, 1e-4)); tree = max(tree, smoothstep(0.345, 0.300, dot(s, vec3(0.30, 0.59, 0.11))) * fine * (1.0 - urb)); }',
      grove: `if (uFade.w > 0.5 && uFade.w < 1.5 && share < uNeed.y) { float a = boxW(q, uC1b, 2600.0) * uCs.x, b = boxW(q, uC2b, 2600.0) * uCs.y; vec3 s = mix(textureLod(uC1, (q - uC1g.xy) * uC1g.zw, 0.0).rgb, textureLod(uC2, (q - uC2g.xy) * uC2g.zw, 0.0).rgb, b / max(a + b, 1e-4)); share = max(share, smoothstep(0.345, 0.300, dot(s, vec3(0.30, 0.59, 0.11))) * max(a, b) * (1.0 - smoothstep(0.30, 0.55, k.r)) * 0.75); }`,
      rock: `
  // ---- the sandstone cliffs of Pictured Rocks: a bare wall between the forest and the lake
  vec2 pa = q - vec2(-23185.0, 221457.0); float al = dot(pa, vec2(0.829, 0.559)), pe = dot(pa, vec2(0.559, -0.829)), pr = smoothstep(-2500.0, -2100.0, al) * smoothstep(15400.0, 15000.0, al) * smoothstep(-2600.0, -2300.0, pe) * smoothstep(900.0, 700.0, pe);
  if (pr > 0.0) {
    float s0 = textureLod(uCov, q / 340.0, 0.0).g - 0.5, up = hM - 183.0, ed = (0.502 - k.a) * mix(1290.0, 403.0, insetW(q) * uKs.y), st = pr * (1.0 - wat) * smoothstep(118.0, 88.0, ed + 26.0 * s0), s1 = texture(uPat3, vec3(al / 1400.0, up / 26.0, 1.0)).a, s2 = textureLod(uCov, vec2(al / 64.0, up / 420.0), 0.0).b;
    vec3 rock = mix(vec3(0.270, 0.215, 0.145), vec3(0.225, 0.130, 0.080), smoothstep(0.38, 0.62, s1)); rock = mix(rock, vec3(0.075, 0.068, 0.055), smoothstep(0.54, 0.70, s2) * 0.7); alb = mix(alb, rock, st);
  }
`,
    },
  },
  /* The generated close-up patterns: town, open ground, woods and farmland. */
  ground: {
    town: {
      base: '#828a69', mean: [128, 126, 118], roofs: ['#8f8a85', '#7c7772', '#a49d94', '#6e6965', '#95846f', '#857566', '#b1aba3', '#767069', '#9c9389'], trees: ['#415b2f', '#4c6935', '#567439', '#3b522b', '#627f41'],
      crown: { shade: 'rgba(30,36,24,.50)', off: 1.2, tall: [1.75, 3.4, 2.6], gain: 0.62 }, two: 0.42, rise: [2.3, 1.2], street: '#a3a19a', road: ['#a9ab98', '#7d7c78', '#8d8c80'], pools: false,
    },
    open: 'meadow', woods: 'hardwoods',
    farm: { kinds: [['#56713a', 40, 6.1], ['#617f43', 74, 7.6], ['#7c9554', 128, 9.2], ['#b09c6c', 226, 8.4], ['#8d9a5c', 156, 12], ['#50693a', 52, 6.1], ['#9a8b68', 196, 7.0]], mean: [118, 131, 80], trees: ['#40592c', '#4b6733', '#364d27', '#577238'], yard: '#8aa05a', verge: '#7f8a58', big: false },
  },

  /* Places: name, region, what is ahead, start lat, lon, altitude, true heading, sight lat, lon. */
  places: [
    ['Downtown Detroit', 'Detroit', 'Skyline ahead, the river and Windsor on the right', 42.272, -83.112, 2300, 37, 42.330, -83.046],
    ['The river bridges', 'Detroit', 'Gordie Howe and Ambassador, side by side over the border', 42.236, -83.128, 1900, 22, 42.292, -83.092],
    ['Belle Isle', 'Detroit', 'An island park where the river opens into Lake St. Clair', 42.322, -83.072, 2300, 68, 42.343, -82.975],
    ['Detroit Metro', 'Detroit', 'Six runways at the heart of the Class B, seen from under its shelf', 42.045, -83.425, 2500, 17, 42.212, -83.353],
    ['Ann Arbor', 'Detroit', 'Michigan Stadium and the university', 42.205, -83.870, 2800, 55, 42.266, -83.749],
    ['Port Huron', 'Detroit', 'The Blue Water Bridge, where Lake Huron drains south', 42.925, -82.480, 2300, 28, 42.999, -82.423],
    ['Thumb wind farms', 'East', 'Turbines by the hundred, all facing the same way', 43.655, -83.560, 2100, 68, 43.720, -83.330],
    ['Grand Haven', 'West', 'Dunes and piers along Lake Michigan', 42.955, -86.265, 2000, 2, 43.057, -86.252],
    ['Sleeping Bear Dunes', 'North', 'Sand bluffs 400 ft above Lake Michigan', 44.828, -86.110, 2900, 28, 44.880, -86.060],
    ['Traverse City', 'North', 'The bay, split by the Old Mission Peninsula', 44.690, -85.660, 2700, 22, 44.840, -85.560],
    ['Torch Lake', 'North', 'Eighteen miles of turquoise', 44.835, -85.400, 3000, 12, 44.980, -85.310],
    ['Mackinac Bridge', 'Straits', 'Five miles of bridge between the two peninsulas', 45.789, -84.754, 1450, 30, 45.815, -84.728],
    ['Mackinac Island', 'Straits', 'No cars, three miles long, in the middle of the Straits', 45.836, -84.668, 1700, 46, 45.862, -84.628],
    ['Soo Locks', 'Upper Peninsula', 'Freighters step down 21 ft from Lake Superior', 46.447, -84.455, 3500, 52, 46.503, -84.352],
    ['Whitefish Point', 'Upper Peninsula', 'The lighthouse at the turn into Lake Superior', 46.715, -85.035, 2000, 43, 46.771, -84.957],
    ['Pictured Rocks', 'Upper Peninsula', 'Sandstone cliffs, fifteen miles of them', 46.492, -86.590, 2650, 50, 46.555, -86.460],
    ['Marquette', 'Upper Peninsula', 'Ore docks and the hills behind the city', 46.485, -87.270, 2500, 306, 46.560, -87.420],
    ['Copper Harbor', 'Upper Peninsula', 'Brockway Mountain and the tip of the Keweenaw', 47.432, -88.030, 2400, 62, 47.466, -87.930],
    ['Houghton', 'Upper Peninsula', 'The canal that cuts the Keweenaw in two', 47.030, -88.440, 2300, 316, 47.122, -88.565],
    ['Porcupine Mountains', 'Upper Peninsula', 'Lake of the Clouds under its escarpment', 46.838, -89.828, 2600, 124, 46.805, -89.763],
    ['Isle Royale', 'Upper Peninsula', 'Ridge after ridge, 45 miles long, in Lake Superior', 47.866, -89.225, 2800, 52, 48.000, -88.900],
  ],
  where: (p) => (p.region === 'East' || p.n === 'Port Huron' ? 'Eastern Michigan' : p.region === 'West' ? 'West Michigan' : p.region === 'North' ? 'Northern Michigan' : p.region === 'Straits' ? 'Straits of Mackinac' : p.region),
  travelMap: { back: '#1b3442', regions: { Michigan: null, Detroit: ['KDTW', 33, 3, 2], 'West Michigan': ['KGRR', 46, 22, 4], Straits: ['KPLN', 56, -18, 4], 'Upper Peninsula': ['KSAW', 100, 14, 14] } },   // airport, half width in NM, offset east and north
  flights: [
    { t: 'Toward the Bravo from the north', d: 'Southbound at 5,500 ft, 34 NM north of Detroit Metro. The shelves step down ahead of you.', at: 'KDTW', brg: 348, nm: 34, hdg: 170, alt: 5500 },
    { t: 'Detroit Class B from above', d: 'The whole upside-down wedding cake with heights stretched. Drag to orbit, pinch to zoom.', overview: { at: 'KDTW', dist: 165e3, az: 205, el: 30, zs: 4, dx: 9e3, dy: 0 } },
    { t: 'Up the Detroit River', d: 'Northbound at 2,300 ft from Grosse Ile, under the 3,000 ft shelf, with Canada on the right.', at: 'KONZ', brg: 170, nm: 6, hdg: 12, alt: 2300 },
    { t: 'Under the west shelf', d: 'Eastbound toward Ann Arbor at 2,500 ft, then Willow Run beyond it.', at: 'KARB', brg: 272, nm: 11, hdg: 91, alt: 2500 },
    { t: 'North suburbs, over Pontiac', d: 'Eastbound at 4,500 ft over the Pontiac Class D, under the 6,000 ft shelf.', at: 'KPTK', brg: 278, nm: 10, hdg: 100, alt: 4500 },
    { t: 'Grand Rapids Class C from the lake', d: 'Eastbound at 4,500 ft from the Lake Michigan shore toward the outer shelf, 2,000 to 4,800.', at: 'KGRR', brg: 268, nm: 28, hdg: 90, alt: 4500 },
    { t: 'Mackinac Bridge', d: 'Northbound at 2,000 ft over Mackinaw City with the bridge ahead.', at: 'KMCD', brg: 212, nm: 9.5, hdg: 14, alt: 2000 },
    { t: 'Sleeping Bear Dunes', d: 'Up the Lake Michigan shore at 3,500 ft, above the 2,000 ft the Lakeshore asks for.', at: 'KTVC', brg: 262, nm: 25, hdg: 18, alt: 3500 },
    { t: 'Camp Grayling ranges', d: 'Northbound at 5,500 ft toward restricted areas R-4201A and B, with the MOAs around them.', at: 'KGOV', brg: 170, nm: 17, hdg: 12, alt: 5500 },
    { t: 'Across Lake Michigan', d: 'Westbound at 8,500 ft from Muskegon toward Milwaukee. Watch the glide distance in the alerts.', at: 'KMKG', brg: 262, nm: 6, hdg: 258, alt: 8500 },
    { t: 'The Soo', d: 'Eastbound at 3,500 ft, over the U.S. and Canadian Class D, both to 3,000, with the locks below.', at: 'CYAM', brg: 262, nm: 11, hdg: 84, alt: 3500 },
    { t: 'Keweenaw', d: 'Northeast at 3,000 ft along the spine of the peninsula to Copper Harbor.', at: 'KCMX', brg: 52, nm: 14, hdg: 56, alt: 3000 },
    { t: 'Take off from Pontiac', d: 'On the runway. Push the power to 100%, then pull at 70 knots.', at: 'KPTK', rwy: true },
    { t: 'Night arrival at Detroit Metro', d: 'Three miles out on final for 21 Left, 11 pm. Watch the PAPI: two white, two red is on the glidepath.', final: { at: 'KDTW', rw: '21L', nm: 3.2 }, hour: 23.2 },
  ],

  /* Lists of airspace for the Travel panel: name, short description, the volumes. */
  groups: ({ by, inState }) => { const HOME = /^(DTW|GRR|LAN|FNT)/; return [
    ['Detroit Class B', 'nine areas', () => by(['B']).filter((f) => f.g === 'DTWB').sort((a, b) => a.s.localeCompare(b.s))],
    ['Detroit, Canadian side', 'Class C above, Windsor below', () => by(['C', 'D']).filter((f) => f.ca && f.id !== 'CYAM').sort((a, b) => a.c.localeCompare(b.c) || a.lo[0] - b.lo[0])],
    ['Class C in Michigan', 'Flint, Grand Rapids, Lansing', () => by(['C']).filter((f) => HOME.test(f.g) && !f.ca).sort((a, b) => a.g.localeCompare(b.g) || a.lo[0] - b.lo[0])], ['Class D towers in Michigan', '', () => by(['D']).filter((f) => inState(f) || f.id === 'CYAM').sort((a, b) => a.n.localeCompare(b.n))],
    ['Restricted and prohibited areas', '', () => by(['R', 'P']).sort((a, b) => a.n.localeCompare(b.n))], ['MOAs', '', () => by(['MOA']).sort((a, b) => a.n.localeCompare(b.n))],
    ['Class C next door', 'Toledo, South Bend, Milwaukee and others', () => by(['C']).filter((f) => !HOME.test(f.g) && !f.ca).sort((a, b) => a.g.localeCompare(b.g) || a.lo[0] - b.lo[0])],
    ['Chicago and Cleveland Class B', '', () => by(['B']).filter((f) => f.g !== 'DTWB').sort((a, b) => a.n.localeCompare(b.n) || a.s.localeCompare(b.s))], ['Class D towers next door', '', () => by(['D']).filter((f) => !inState(f) && !f.ca && f.id !== 'CYAM').sort((a, b) => a.n.localeCompare(b.n))],
  ]; },
  tours: ({ by, st, stopOf, pl, B, fl, sum, limitText }) => {
    const CA = by(['C']).filter((f) => f.ca), of = (c, g) => by([c]).filter((f) => f.g === g || f.n === g), three = (g, t, d) => st(t, limitText([Math.max(...of('C', g).map((f) => f.hi[0])), 'MSL']) + ' MSL top', d, of('C', g));
    return [
      { n: 'Detroit Class B, floor by floor', d: 'From the surface core to the 9,000 ft slab, and across the river', stops: [
        st('The whole Class B', 'Surface to 10,000 MSL', 'Nine areas share one ceiling, 10,000 MSL. Only the floors change, stepping up as you move away from Detroit Metro, so arrivals stay inside while everyone else fits underneath.', B),
        st('The core: Area A', 'Surface to 10,000 MSL', 'About eight miles around the runways, with a bite taken out to the west where Willow Run has its own airspace.', fl(0)), st('Floor 2,500: Area B', 'A narrow collar', 'Two miles wide, wrapped around the core on the north, east and south, and only about 1,900 ft above the ground.', fl(2500)),
        st('Floor 3,000: Area C', 'Out to 20 miles', 'The big one. Willow Run, Mettetal, Grosse Ile and Custer all lie under it, with about 2,300 ft between the ground and the shelf.', fl(3000)), st('Floor 3,500: Areas D and E', 'Ann Arbor and Detroit City', 'Two notches 500 ft higher than their surroundings, so the tower at Ann Arbor and the one at Detroit City have room for their own Class D underneath.', fl(3500)),
        st('Floor 4,000: Area F', '20 to 25 miles', 'Two pieces. Warren and Troy\u2019s airport lie under the northern one; the southern one runs from Dundee out to Lake Erie.', fl(4000)), st('Floor 6,000: Areas G and H', '25 to 30 miles', 'H wraps around the north, with Pontiac and its Class D below it, and has a sliver over Lake Erie. G is the southwest corner.', fl(6000)), st('Floor 9,000: Area I', 'The southern rim', 'Only 1,000 ft thick, along the Ohio line. There is a lot of room underneath.', fl(9000)),
        st('The Canadian half', 'Class C, 3,000, 4,000 and 6,000 to 10,000', 'The Class B ends at the boundary in the river. The same shelves carry on as Canadian Class C, where you need a clearance before you enter, and Windsor\u2019s Class D sits below them from the surface to 3,000.', CA.concat(by(['D']).filter((f) => f.id === 'CYQG'))),
        st('And the veil', '30 NM, surface to 10,000 MSL', 'Inside this ring you need a transponder with altitude reporting and ADS-B Out, whether or not you enter the Class B.', by(['MODEC']).filter((f) => f.id === 'KDTW'))] },
      { n: 'Every kind of airspace', d: 'One example of each, and what it asks of you', stops: [
        st('Class B', 'Detroit', 'Solid blue. You must hear \u201ccleared into the Class Bravo\u201d.', B), three('GRRC', 'Class C: Grand Rapids', 'Solid magenta. Two-way radio contact, with the controller using your callsign, before you enter.'), st('Class C in Canada', 'Across from Detroit', 'Same letter, different rule: Canada wants a clearance, not just a call.', CA), st('Class D', 'Pontiac', 'Dashed blue. Radio contact with the tower before you enter.', by(['D']).filter((f) => f.id === 'KPTK')),
        st('Class E to the surface', 'Pellston, dashed magenta', 'No tower and nobody to call in good weather, but visual flight needs 3 miles and cloud clearance all the way to the ground.', by(['E']).filter((f) => /PELLSTON/.test(f.n))), stopOf(by(['R']).find((f) => f.n === 'R-4201A')), stopOf(by(['P'])[0]), stopOf(by(['MOA']).find((f) => /^STEELHEAD MOA/.test(f.n)))] },
      { n: 'Three cities, three Class C\u2019s', d: 'Flint, Lansing and Grand Rapids in a row', stops: [
        three('FNTC', 'Flint', 'Surface core and an outer shelf from 2,100, twenty miles across. Its south edge comes within about 8 miles of the Detroit Class B. ' + sum(of('C', 'FNTC'))), three('LANC', 'Lansing', 'The same shape over the capital: 5 miles to the ground, 10 miles for the shelf. ' + sum(of('C', 'LANC'))), three('GRRC', 'Grand Rapids', 'Built around Ford International, southeast of the city. ' + sum(of('C', 'GRRC')))] },
      { n: 'Ranges and MOAs', d: 'Camp Grayling, Alpena and the airspace over the lakes', stops: [
        st('Camp Grayling', 'R-4201A and R-4201B, surface to 23,000', 'The National Guard\u2019s range north and east of Grayling. A is published for Tuesday to Saturday, B for the weekend, and both can be switched on by NOTAM at other times.', by(['R']).filter((f) => /^R-4201/.test(f.n))), stopOf(by(['R']).find((f) => f.n === 'R-4202')), st('Grayling MOAs', '500 AGL and 10,000 MSL up to 18,000', 'West reaches down to 500 ft above the ground; East starts at 10,000, so you can pass under it.', by(['MOA']).filter((f) => /GRAYLING/.test(f.n))),
        st('Pike MOAs', 'Up to 18,000', 'Northeast Michigan and out over Lake Huron, used by units training at Alpena. East goes down to 300 ft above the water.', by(['MOA']).filter((f) => /PIKE/.test(f.n))), stopOf(by(['R']).find((f) => f.n === 'R-4207')), st('Steelhead MOAs', '500 AGL to 18,000', 'Four pieces over the Thumb, Saginaw Bay and Lake Huron. The low ones stop at 6,000, where the big one begins.', by(['MOA']).filter((f) => /STEELHEAD/.test(f.n))), stopOf(by(['R']).find((f) => f.n === 'R-4305'))] },
      { n: 'Lakeshore to the Straits', d: 'Eight sights from the Detroit River to Mackinac Island', stops: [pl('Downtown Detroit', 9e3, 15), pl('Belle Isle', 9e3, 17), pl('Port Huron', 9e3, 15), pl('Grand Haven', 11e3, 15), pl('Sleeping Bear Dunes', 15e3, 15), pl('Traverse City', 26e3, 20), pl('Mackinac Bridge', 7.5e3, 11), pl('Mackinac Island', 9e3, 17)] },
      { n: 'Across the Upper Peninsula', d: 'Eight sights from the Soo to Isle Royale', stops: [pl('Soo Locks', 10e3, 20), pl('Whitefish Point', 14e3, 17), pl('Pictured Rocks', 15e3, 15), pl('Marquette', 14e3, 17), pl('Copper Harbor', 14e3, 15), pl('Houghton', 13e3, 18), pl('Porcupine Mountains', 13e3, 16), pl('Isle Royale', 34e3, 22)] },
    ];
  },

  /* The Layers panel and the guide. */
  layers: [
    ['B', 'Class B', 'Detroit: nine areas, surface to 10,000'], ['C', 'Class C', 'Grand Rapids, Lansing, Flint, and the Canadian side of Detroit'], ['D', 'Class D', ''], ['E', 'Class E', 'Surface areas; on the chart also the 700 ft shading'],
    ['MODEC', 'Mode C veils', '30 NM of Detroit Metro, O\u2019Hare and Cleveland'], ['R', 'Restricted and prohibited areas', 'Camp Grayling, the lake ranges, Volk Field'], ['MOA', 'MOAs', 'Steelhead, Pike, Grayling, Big Bear and others'], ['PARK', 'National park boundaries', 'Where pilots are asked to stay 2,000 ft above'],
  ],
  legend: {
    B: ['100 over 30', 'Ceiling over floor in hundreds of feet MSL. Each area is a slab; step risers join neighbouring floors, so the whole forms the upside-down wedding cake.'],
    C: ['48 over 20', 'Grand Rapids: a surface core and a shelf from 2,000, both topping out at 4,800. Lansing, Flint, Toledo and South Bend are built the same way.'],
    CA: ['The Canadian half of Detroit', 'The Class B stops at the boundary in the river. On the other side the same shelves carry on as Canadian Class C, where you need a clearance, not just a call. Windsor has its own Class D below them.'],
    D: ['[35]', 'The boxed number is the ceiling in hundreds of feet MSL. A minus sign, [\u221230] at Willow Run, means up to but not including.'],
    MODEC: 'Within 30 NM of Detroit Metro, surface to 10,000 MSL: transponder with altitude reporting and ADS-B Out.',
    R: ['Restricted and prohibited areas: hatched blue', 'No entry to a restricted area while it is active without permission from the controlling agency. Prohibited areas are closed all the time.'],
    MOA: ['MOA: hatched magenta', 'VFR flight is allowed. Expect military training; check activity with Flight Service or ATC.'],
    PARK: 'Sleeping Bear Dunes, Pictured Rocks and Isle Royale. Pilots are asked to stay 2,000 ft above the ground.',
    tint: ['linear-gradient(90deg,#a8cc99 0 45%,#cce0ad 45% 80%,#edebb8 80%)', 'Colour steps at 1,000 and 2,000 ft, as on the chart. Yellow marks towns. Brown contours every 250 ft, heavier each 1,000, and every 50 ft up close.'],
  },
  contourNote: '250 ft, bold every 1,000, fine 50 ft up close', cake: '10,000 ft tall and 60 NM wide',
  canada: 'Only the airspace around Detroit, Sarnia and the Soo is modelled on the Canadian side', canadaShort: 'Drawn here only around Detroit, Sarnia and the Soo',
  rulesRow: '<tr><td>Class C in Canada</td><td>ATC clearance (CAR 601.08)</td><td>Two-way radio, Mode C</td></tr>',
  rules: [
    '<h3>Across the river</h3>',
    '<p>A flight between the United States and Canada needs a filed VFR or IFR flight plan unless ATC authorizes otherwise (91.707). Landing on the other side also means customs. North of the boundary, controlled airspace above 12,500 ft is Class B and needs a clearance.</p>',
    '<h3>Over the lakes</h3>',
    '<p>The 500 ft rule does not apply over open water, but you may not fly within 500 ft of a person, vessel or structure (91.119). From 9,500 ft MSL a Cirrus with no engine glides about 13 NM in still air. Between Muskegon and Milwaukee the middle of the lake is about 35 NM from either shore. The alerts tell you when you are out of gliding range.</p>',
    '<h3>Camp Grayling, the lake ranges and the MOAs</h3>',
    '<p>R-4201A is published for Tuesday to Saturday, 0800 to 1600, and R-4201B for Saturday and Sunday, both up to 23,000 MSL; other times by NOTAM. R-4207 over Lake Huron, R-6903 off Sheboygan and R-4305 over Lake Superior are switched on by NOTAM and reach 45,000. Most of the MOAs are activated by NOTAM four hours ahead.</p>',
    '<h3>Parks and refuges (AC 91-36D)</h3>',
    '<p>Over national parks, lakeshores and wildlife refuges, pilots are asked to stay at least 2,000 ft above the highest ground within 2,000 ft of the route. It is a request, not a rule, and it is charted at Sleeping Bear Dunes, Pictured Rocks and Isle Royale.</p>',
  ].join(''),
  about: {
    cycle: (c) => 'Class B, C and D are from the FAA cycle that took effect on ' + c + '.',
    height: 'Ground height is sampled every 62.5 m around Detroit, 80 to 100 m at Traverse City, the Straits, Pictured Rocks, the Keweenaw, the Porcupines and Isle Royale, and 360 m elsewhere.',
    real: 'The ground is satellite imagery, not one photograph: Landsat pictures from 2000 coloured by a clear August day in 2010 for the state as a whole, and Sentinel-2 pictures from 2016 at 35 m per pixel around Detroit and 42 to 60 m in seven other areas. Newer building is missing. Lower down the live photographs, buildings and streets described above take over. Where those are switched off or out of reach, streets, houses, barns, field rows and trees are a generated pattern lined up with the mile roads of Detroit, Grand Rapids, Lansing and Flint: they look right but are not a map, building shapes are generic, and small blocks fill in around the listed towers. Farther off, woods stand where the land types or the darkest green in the pictures suggest them. The bridges stand at their surveyed tower positions and heights with simplified steelwork. Lighthouses are right to within a few hundred metres, and the cliff face at Pictured Rocks was sharpened by hand. Ships and sails are scenery: the freighters follow the usual courses between the lakes, but none of them is a real ship\u2019s position. Cloud layers stand where the reports put them, but their shapes are scenery. Land beyond the model edge is a mirror image fading into haze.',
    limits: 'Ground height was rebuilt from contours, hill shading and published spot heights rather than read from a survey grid. Compared with the ground height under 19,460 charted structures in Lower Michigan, which played no part in building it, half the points are within 3 ft and 95 percent within 21 ft; around Detroit 95 percent are within 9 ft. The western Upper Peninsula is rougher (95 percent within 51 ft), and the eastern Upper Peninsula and Ontario are smoother than the real ground. VFR flyways, parachute areas and airspace on the Canadian side beyond Detroit, Sarnia and the Soo are not drawn. Tower hours and the activity of MOAs, restricted areas and part-time Class C are shown as published, not live. Wind is calm and the altimeter reads true altitude. The clock is Eastern time everywhere.',
  },
};
