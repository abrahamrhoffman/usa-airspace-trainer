'use strict';
/* Arizona: what the shared engine needs to know about this state. The data itself is in data/arizona. */
SIM.states.az = {
  key: 'az', lead: 'Phoenix Class B and the Grand Canyon', imagery: 'EOX', name: 'Arizona', code: 'AZ', dir: 'arizona/', example: 'KSEZ',
  home: 'Phoenix', homeB: 'PHXB',
  aerial: 'kphx',   // Sky Harbor from an aerial photograph, 6 m per pixel: no generated streets or houses there
  first: { at: 'KDVT', rw: '07R' },   // Phoenix Deer Valley, eastbound across the north valley
  clock: { utc: -7, dst: false, summer: false, noon: 12.4, night: 21, note: 'Mountain Standard Time.', tail: '' },
  towers: { KDVT: 'Deer Valley', KIWA: 'Gateway', KFFZ: 'Falcon', KGYR: 'Goodyear', KRYN: 'Ryan', KFLG: 'Flagstaff', KPRC: 'Prescott', KIFP: 'Bullhead', KFHU: 'Libby', KNYL: 'Yuma', KLUF: 'Luke', KGXF: 'Gila Bend', KLGF: 'Laguna', KGCN: 'Grand Canyon' },
  intro: { x: 1.9e4, y: 4.8e4, dist: 520e3, az: 196, el: 44 },
  ridge: 700,   // sharp ridges outside the close-ups can read a little low

  look: {
    contour: [100, 500, 1000], relief: 2.6, bright: 1, outside: [0, 3850], bounce: [0.30, 0.25, 0.20], clouds: [12500, 16500], eye: [0.48, 0.8],
    map: { tint: [[0, 168, 204, 153], [1000, 194, 219, 168], [2000, 222, 230, 179], [3000, 242, 230, 181], [5000, 240, 212, 158], [7000, 232, 191, 133], [9000, 219, 168, 112], [12000, 204, 148, 97]], relief: 2.2, ground: ['#c9a877', '#7a5a34'] },
    glsl: {
      tint: 'c = mix(c, vec3(0.76, 0.86, 0.66), smoothstep(850.0, 1150.0, ft)); c = mix(c, vec3(0.87, 0.90, 0.70), smoothstep(1850.0, 2150.0, ft));',
      mottle: 'mix(vec3(1.0), dE.rgb * 2.0, mix(0.85, 0.35, fine))',
      water: 'vec3(0.010, 0.030, 0.034) + alb * 0.22',   // desert reservoirs: deep, clear and dark
      lamp: 'mix(vec3(1.0, 0.56, 0.22), vec3(1.0, 0.86, 0.66), smoothstep(0.35, 0.8, lr))', yard: '0.10 * crop',
      verge: '0.34, 0.285, 0.215', strip: '0.270, 0.215, 0.150', grow: 'mix(0.32, 1.0, smoothstep(1900.0, 2150.0, hG))',   // pinyon and juniper below about 6,500 ft, tall ponderosa above
    },
  },
  ground: {
    town: {
      base: '#ab9c86', mean: [171, 156, 134], roofs: ['#beae98', '#a8957f', '#9b7a66', '#b8b1a6', '#8f8173', '#cfc7ba', '#9a938b', '#a88b77', '#c2b7a4'], trees: ['#4d5c38', '#5d6b40', '#3f5033', '#6a7646'],
      crown: { shade: 'rgba(40,40,35,.45)', off: 0.8, tall: [1.9, 1.6, 1.5], gain: 0.85 }, two: 0.22, rise: [1.7, 0.8], street: '#7b7a79', road: ['#bdb6a8', '#5f5f61', '#8b8f6c'], pools: true,
    },
    open: 'desert', woods: 'pines',
    farm: { kinds: [['#4f7a3a', 40, 9], ['#5d7d44', 66, 6.1], ['#7d9450', 110, 7], ['#c8ad74', 214, 8.4], ['#a58a68', 170, 7.6], ['#b89c7a', 200, 12], ['#85705a', 140, 7]], mean: [140, 139, 91], trees: ['#56703c', '#64794a', '#4a5f35', '#718455'], yard: '#a39470', verge: '#a59a80', big: true },
  },

  /* Places: name, region, what is ahead, start lat, lon, altitude, true heading, sight lat, lon; or a corridor to enter. */
  places: [
    ['Downtown Phoenix', 'Phoenix', 'Skyline ahead, Sky Harbor beyond it', 33.433, -112.128, 2800, 70, 33.449, -112.074],
    ['Camelback and Scottsdale', 'Phoenix', 'Camelback Mountain, 2,704 ft, with Scottsdale behind', 33.462, -112.045, 4000, 52, 33.515, -111.962],
    ['Superstition Mountains', 'Phoenix', 'The Flatiron and the wall above Apache Junction', 33.372, -111.600, 4500, 72, 33.405, -111.455],
    ['Lake Pleasant', 'Phoenix', 'Water in the desert, northwest of the valley', 33.755, -112.285, 4500, 4, 33.872, -112.270],
    ['Four Peaks', 'Phoenix', 'Four summits, the tallest 7,657 ft, with Roosevelt Lake behind them', 33.590, -111.480, 8500, 52, 33.684, -111.330],
    ['Sedona', 'North', 'Red rock country and the mesa-top runway', 34.725, -111.845, 6500, 18, 34.862, -111.770],
    ['San Francisco Peaks', 'North', 'Humphreys Peak, the highest point in Arizona, over Flagstaff', 35.140, -111.760, 10500, 13, 35.346, -111.678],
    ['Meteor Crater', 'North', '3,900 ft across and 560 ft deep, in open plateau', 34.985, -111.115, 6800, 60, 35.028, -111.022],
    ['Grand Canyon, South Rim', 'Canyon', 'Northbound in the Dragon Corridor at 11,500', 0, 0, 11500, 0, 36.10, -112.20, { corridor: 'Dragon Corridor', dir: 'N' }],
    ['Marble Canyon', 'Canyon', 'Where the gorge begins, above the 8,000 ft sector minimum', 36.700, -111.740, 8500, 36, 36.810, -111.640],
    ['Lake Powell', 'North', 'Glen Canyon Dam and Page', 36.850, -111.620, 8500, 55, 36.950, -111.470],
    ['Monument Valley', 'North', 'Buttes on the Utah line', 36.880, -110.260, 7500, 42, 36.985, -110.105],
    ['Prescott', 'Central', 'Granite Mountain and the high basins', 34.500, -112.560, 8500, 10, 34.640, -112.540],
    ['Mogollon Rim', 'Central', 'A 2,000 ft escarpment, pine forest on top', 34.215, -111.330, 8500, 6, 34.420, -111.280],
    ['White Mountains', 'East', 'Baldy Peak, 11,403 ft, and forest to the horizon', 33.760, -109.760, 12500, 48, 33.906, -109.563],
    ['Santa Catalina Mountains', 'Tucson', 'Tucson under the nose, Mount Lemmon above', 32.290, -110.980, 8500, 47, 32.440, -110.790],
    ['Picacho Peak', 'Tucson', 'The landmark halfway between Phoenix and Tucson', 32.735, -111.500, 4500, 140, 32.636, -111.401],
    ['Mule Mountains', 'South', 'Bisbee and the border country', 31.560, -110.060, 8500, 142, 31.450, -109.925],
    ['Yuma', 'West', 'The Colorado River and the farm fields', 32.800, -114.480, 3500, 236, 32.690, -114.620],
    ['Lake Havasu', 'West', 'The reservoir and Lake Havasu City', 34.330, -114.240, 4000, 322, 34.480, -114.350],
  ],
  where: (p) => (p.region === 'Canyon' ? 'Grand Canyon' : p.region + (/^(North|South|East|West)$/.test(p.region) ? 'ern Arizona' : p.region === 'Central' ? ' Arizona' : '')),
  travelMap: { back: '#5b5247', trim: [-6e3, 645e3], regions: { Arizona: null, Phoenix: ['KPHX', 33, 0, 0], 'Grand Canyon': ['KGCN', 52, -9, 16], Tucson: ['KTUS', 34, 2, 4] } },
  flights: [
    { t: 'Toward the Bravo from the north', d: 'Southbound at 6,500 ft, 22 NM north of Sky Harbor. The shelves step down ahead of you.', at: 'KPHX', brg: 0, nm: 22, hdg: 180, alt: 6500 },
    { t: 'Phoenix Class B from above', d: 'The whole upside-down wedding cake with heights stretched. Drag to orbit, pinch to zoom.', overview: { at: 'KPHX', dist: 165e3, az: 205, el: 30, zs: 4 } },
    { t: 'Under the east shelf', d: 'Westbound toward Falcon Field at 3,500 ft, beneath the Class B floor.', at: 'KFFZ', brg: 95, nm: 13, hdg: 275, alt: 3500 },
    { t: 'Across the north valley', d: 'Eastbound past Deer Valley toward Scottsdale at 4,500 ft, just over both Class D ceilings.', at: 'KDVT', brg: 270, nm: 9, hdg: 90, alt: 4500 },
    { t: 'West valley: Luke', d: 'Northbound past Goodyear through alert area A-231 and the Luke special air traffic rule area.', at: 'KGYR', brg: 185, nm: 9, hdg: 5, alt: 3500 },
    { t: 'Tucson Class C from the northwest', d: 'Southeast-bound at 6,500 ft toward the outer shelf, 4,200 to 6,600.', at: 'KTUS', brg: 320, nm: 24, hdg: 140, alt: 6500 },
    { t: 'Sedona', d: 'Up the Verde Valley at 7,500 ft toward the red rocks and the mesa-top runway.', at: 'KSEZ', brg: 185, nm: 14, hdg: 5, alt: 7500 },
    { t: 'Flagstaff and Humphreys Peak', d: 'Northbound at 10,500 ft, above the Flagstaff Class D ceiling of 9,500.', at: 'KFLG', brg: 190, nm: 12, hdg: 10, alt: 10500 },
    { t: 'Grand Canyon: Dragon Corridor', d: 'Northbound at 11,500 ft between the Bright Angel and Toroweap/Shinumo flight-free zones.', corridor: 'Dragon Corridor', dir: 'N', alt: 11500 },
    { t: 'Grand Canyon: Zuni Point Corridor', d: 'Southbound at 10,500 ft between the Desert View and Bright Angel flight-free zones.', corridor: 'Zuni Point Corridor', dir: 'S', alt: 10500 },
    { t: 'Grand Canyon from above', d: 'The special flight rules area, its flight-free zones and corridors, heights stretched.', overview: { at: 'KGCN', dist: 150e3, az: 170, el: 34, zs: 3, dy: 30e3, dx: -30e3 } },
    { t: 'Gila Bend ranges', d: 'Southbound at 5,500 ft toward restricted areas R-2305 and R-2304.', at: 'KGXF', brg: 10, nm: 16, hdg: 190, alt: 5500 },
    { t: 'Take off from Deer Valley', d: 'On the runway. Push the power to 100%, then pull at 70 knots.', at: 'KDVT', rwy: true },
    { t: 'Night arrival at Sky Harbor', d: 'Three miles out on final for 25 Left, 9 pm. Watch the PAPI: two white, two red is on the glidepath.', final: { at: 'KPHX', rw: '25L', nm: 3.2 }, hour: 21 },
  ],

  groups: ({ by }) => [
    ['Phoenix Class B', '21 areas', () => by(['B']).sort((a, b) => a.s.localeCompare(b.s))], ['Class C', 'Tucson', () => by(['C'])], ['Class D towers', '', () => by(['D']).sort((a, b) => a.n.localeCompare(b.n))],
    ['Grand Canyon', 'sectors and flight-free zones', () => by(['SFRA', 'FFZ'])], ['Luke special rule', '', () => by(['SATR'])], ['Restricted areas', '', () => by(['R']).sort((a, b) => a.n.localeCompare(b.n))], ['MOAs and alert area', '', () => by(['MOA', 'A']).sort((a, b) => a.n.localeCompare(b.n))],
  ],
  tours: ({ by, st, stopOf, pl, B, fl }) => {
    const one = (c, n) => by([c]).find((f) => !n || f.n.includes(n) || (f.s || '').includes(n)) || by([c])[0];
    return [
      { n: 'Phoenix Class B, floor by floor', d: 'Nine steps from the surface core to the 8,000 ft shelves', stops: [
        st('The whole Class B', 'Surface to 9,000 MSL', 'Twenty-one areas share one ceiling, 9,000 MSL. Only the floors change, stepping up as you move away from Sky Harbor so arrivals stay inside while everyone else fits underneath.', B),
        st('The core: Area A', 'Surface to 9,000 MSL', 'Surface area around the runways. It stretches east and west because that is how Sky Harbor lands and departs.', fl(0)),
        st('Floors 2,700 to 3,400', 'Areas B, C and U', 'The first step, 7 to 13 miles out and only about 1,600 ft above the ground. There is not much room underneath.', fl(2700, 3000, 3400)), st('Floor 4,000', 'Areas F and G', 'West and east of the core. Falcon, Chandler, Glendale, Goodyear and Luke all lie under this shelf, inside their own Class D.', fl(4000)),
        st('Floor 5,000', 'Areas D, E, H and I', 'D sits right beside the core to the north and E to the south, because the runways point east and west. H and I are farther out; Gateway lies under I.', fl(5000)), st('Floor 6,000', 'Areas J, K and L', 'Deer Valley and Scottsdale are under Area J, with 2,000 ft of open air between the top of their Class D and the shelf.', fl(6000)),
        st('Floor 7,000', 'Areas M, N, O, P and T', 'Mostly beyond 19 miles, with more than 5,000 ft of room above the valley floor.', fl(7000)), st('Floor 8,000', 'Areas Q, R and S', 'The outermost shelves, 24 to 31 miles out, are only 1,000 ft thick. Over the top at 9,500 you need no clearance, just Mode C and ADS-B Out.', fl(8000)),
        st('And the veil', '30 NM, surface to 10,000 MSL', 'Inside this ring you need a transponder with altitude reporting and ADS-B Out, whether or not you enter the Class B.', by(['MODEC']))] },
      { n: 'Every kind of airspace', d: 'One example of each, and what it asks of you', stops: [
        st('Class B', 'Phoenix', 'Solid blue. You must hear \u201ccleared into the Class Bravo\u201d.', B), st('Class C', 'Tucson and Davis-Monthan', 'Solid magenta. Two-way radio contact, with the controller using your callsign, before you enter.', by(['C'])), st('Class D', 'Deer Valley', 'Dashed blue. Radio contact with the tower before you enter.', [one('D', 'DEER')]),
        st('Class E to the surface', 'Winslow, dashed magenta', 'No tower and nobody to call in good weather, but visual flight needs 3 miles and cloud clearance all the way to the ground.', by(['E']).filter((f) => f.id === 'INW')), stopOf(one('R', 'R-2305')), stopOf(by(['MOA'])[0]), stopOf(by(['A'])[0]),
        st('Luke special air traffic rule', 'West valley', 'Seven stacked areas for the fighter training base. When active, call Luke RAPCON first.', by(['SATR'])), st('Grand Canyon flight-free zones', 'No flight below 14,500 MSL (Sanup: 8,000)', 'Four zones over the park. The gaps between them are the corridors.', by(['FFZ'])), st('Grand Canyon sectors', 'Minimum 8,000 to 10,000 MSL', 'Around the zones, general aviation keeps to a minimum altitude that depends on the sector.', by(['SFRA']))] },
      { n: 'Arizona end to end', d: 'Twelve sights from the border to Utah', stops: [pl('Mule Mountains', 22e3), pl('Santa Catalina Mountains', 34e3), pl('Superstition Mountains', 20e3), pl('Downtown Phoenix', 8.5e3, 17), pl('Four Peaks', 24e3), pl('Mogollon Rim', 30e3), pl('Sedona', 19e3), pl('San Francisco Peaks', 34e3), pl('Meteor Crater', 6.5e3, 26), pl('Grand Canyon, South Rim', 36e3, 24), pl('Lake Powell', 32e3, 24), pl('Monument Valley', 24e3, 17)] },
    ];
  },

  off: ['PARK'],   // the boundaries follow the rivers closely and crowd the view, so they are off until asked for
  layers: [
    ['B', 'Class B', 'Phoenix: 21 areas, surface to 9,000'], ['C', 'Class C', 'Tucson Intl and Davis-Monthan'], ['D', 'Class D', ''], ['E', 'Class E', 'Surface areas; on the chart also the 700 ft shading'],
    ['MODEC', 'Mode C veil', '30 NM of Sky Harbor'], ['R', 'Restricted areas', 'R-2301 to R-2312'], ['MOA', 'MOAs and alert areas', 'Military operations areas, A-231'], ['SFRA', 'Grand Canyon SFRA', 'Sectors, flight-free zones, corridors'],
    ['SATR', 'Luke special air traffic rule', 'West valley, 14 CFR 93 Subpart O'], ['PARK', 'National park boundaries', 'Where pilots are asked to stay 2,000 ft above'],
  ],
  legend: {
    B: ['90 over 40', 'Ceiling over floor in hundreds of feet MSL. Each area is a slab; step risers join neighbouring floors, so the whole forms the upside-down wedding cake.'],
    C: ['66 over 42', 'Tucson: two surface cores to 6,600 and one shared outer shelf from 4,200.'],
    D: ['[40]', 'The boxed number is the ceiling in hundreds of feet MSL. A minus sign, [\u221230], means up to but not including.'],
    MODEC: 'Within 30 NM of Sky Harbor, surface to 10,000 MSL: transponder with altitude reporting and ADS-B Out.',
    R: ['Restricted area: hatched blue', 'No entry while active without permission from the controlling agency.'],
    MOA: ['MOA and alert area: hatched magenta', 'VFR flight is allowed. Expect military training; check activity with Flight Service or ATC.'],
    SFRA: 'No flight below 14,500 MSL (8,000 over Sanup). Lighter blue sectors show the general aviation minimum altitude. Green lines are the corridors.',
    SATR: 'When active, VFR aircraft must be talking to Luke RAPCON.',
    PARK: 'Grand Canyon, Glen Canyon, Lake Mead, Petrified Forest, Organ Pipe Cactus and others. Pilots are asked to stay 2,000 ft above the ground.',
    tint: ['linear-gradient(90deg,#a8cc99,#dee6b3,#f2e6b5,#e8bf85,#cc9461)', 'Colour steps at 1,000, 2,000, 3,000, 5,000, 7,000, 9,000 and 12,000 ft, as on the chart. Yellow marks cities. Brown contours every 500 ft, heavier each 1,000, and every 100 ft up close.'],
  },
  contourNote: '500 ft, bold every 1,000, fine 100 ft up close', cake: '9,000 ft tall and 60 NM wide',
  rules: [
    '<h3>Grand Canyon (14 CFR 93 Subpart U)</h3>',
    '<p>The special flight rules area runs from the surface to 17,999 MSL. Inside it, transient and general aviation flights stay at or above the sector minimum: Marble Canyon 8,000, Supai 10,000, Diamond Creek 9,000, Pearce Ferry 8,000 MSL.</p>',
    '<p>Flight-free zones (Desert View, Bright Angel, Toroweap/Shinumo) are closed below 14,500 MSL; Sanup below 8,000. Cross between them in the Zuni Point, Dragon, Fossil Canyon or Tuckup corridors, each 4 NM wide for general aviation, at 10,500 MSL or above: northbound 11,500 or 13,500, southbound 10,500 or 12,500.</p>',
    '<h3>Luke AFB (14 CFR 93 Subpart O)</h3>',
    '<p>In effect during official daylight hours Monday to Friday while Luke flight training is under way, as broadcast on the ATIS. Establish radio contact with Luke RAPCON before entering the area and keep two-way communication while inside.</p>',
    '<h3>Parks and monuments (AC 91-36D)</h3>',
    '<p>Over national parks, monuments and wilderness, pilots are asked to stay at least 2,000 ft above the highest ground within 2,000 ft of the route. It is a request, not a rule. At the Grand Canyon the altitudes above are the rule.</p>',
  ].join(''),
  about: {
    cycle: (c) => 'Airspace is from the FAA\u2019s open data as it stood on ' + c + '.',
    height: 'Ground height is sampled every 62.5 m around Phoenix and the Grand Canyon and 300 m elsewhere. The named peaks stand at their published heights; other sharp ridges, mostly in the 300 m areas, can read a few hundred feet low.',
    real: 'The ground is satellite imagery from 2016 and 2017, 35 to 40 m per pixel around Phoenix, the canyon, Flagstaff to Sedona and north Tucson, and coarser elsewhere, so newer building is missing. Lower down the live photographs, buildings and streets described above take over. Where those are switched off or out of reach, streets, houses, field rows, trees and brush are a generated pattern lined up with the survey grid: they look right but are not a map, building shapes are generic, and small blocks fill in around the listed towers. Cloud layers stand where the reports put them, but their shapes are scenery. The sun and stars are placed for the date and the time you pick. Land beyond the model edge is a mirror image fading into haze.',
    limits: 'VFR flyways, parachute areas and wilderness boundaries are not drawn. Class E is taken to start no higher than 1,200 ft AGL anywhere. Approach frequencies follow the FAA\u2019s published sectors; it lists none for some bearings west of Sky Harbor, so the nearest sector is shown there, and Tucson\u2019s are the ones for runway 12. Tower hours, MOA and restricted-area activity are shown as published times, not live status. Lakes near Phoenix are approximate. Wind is calm and the altimeter reads true altitude.',
  },
};
