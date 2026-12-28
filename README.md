# USA Airspace Trainer

[![Left: over the Ambassador Bridge toward downtown Detroit, Class B shelves ahead. Right: the Grand Canyon in the morning, between two flight-free zones](preview.jpg)](https://abrahamrhoffman.github.io/usa-airspace-trainer/)

**Open it: https://abrahamrhoffman.github.io/usa-airspace-trainer/**

Fly a Cirrus SR22T or SR20 through real VFR airspace in the browser, drawn in sectional chart style over satellite imagery and real terrain. Two states so far:

- **Michigan**: the Detroit Class B and its Canadian side, the Class C at Grand Rapids, Lansing and Flint, Camp Grayling, and the ranges over the lakes.
- **Arizona**: the Phoenix Class B, the Tucson Class C, the military airspace, and the Grand Canyon flight rules area.

Made for phones and laptops; needs WebGL2.

> **Not for navigation.** This is a study aid, and its data does not update. Michigan's Class B, C and D airspace is from the FAA cycle effective 2026-12-24, its other airspace from 2026-10-29, and the Canadian part from the 2026-09-03 handbook. Arizona's airspace was retrieved from the FAA on 2026-12-25. U.S. airports are from the 2026-10-29 cycle. Fly with current charts and a briefing.

## Choosing a start

The page opens on two outlines, Michigan and Arizona. Press **Fly** to start just after takeoff from Ann Arbor (KARB) runway 24, or pick a state and then any airport, city or landmark in it, by map, picture or search. A street address works too: see [Find your house](#find-your-house). At an airport, choose the runway and whether to start parked at the FBO, on the runway, after takeoff, or three miles out on final. It shows the latest weather there and the runway the wind favors. While flying, **Travel → New start** brings the map back.

A link can go straight to a start:

| Link ends in | Starts |
|---|---|
| `#karb-24` | after takeoff |
| `#kdvt-07r-rwy` | on the runway |
| `#ktvc-28-ramp` | parked at the FBO, engine off |
| `#kphx-25l-final` | on final |
| `#mackinac-bridge` | at a place |
| `#my-house` | circling the address you looked up last in this browser |

## Find your house

Type a street address and city on the start screen, or in **Travel**. The airplane circles it at 1,000 feet with the house lit up in gold; **Look closer** goes down to the roofs. If the search lands a few doors off, press **Not this house** and tap the right one. The address goes only to OpenStreetMap's search, or the U.S. Census Bureau's when that one does not know the house, and is kept only in your browser.

## Getting around

- **Stick**: drag to fly, let go to hold heading and altitude.
- **Travel**: glide to a place, step through airspace one volume at a time, take a tour, or fly a whole leg in seconds.
- **1× ▸▸**: how fast time runs. Each press goes to 2×, 4×, 8×, then skips ahead to half a mile before the next airspace change and returns to 1×.
- **Sky**: the page opens on the real time and the real weather at your airport. Pick another hour, month or sky at any time.
- **Yoke**: *Easy* asks the airplane for a climb and a bank; *Real* gives you the controls themselves, with trim and stalls.
- **On the ground**: after landing, let it taxi to the FBO, shut down, get out, walk around the airplane and fill the tanks.
- **Satellite / Chart** and **Layers** change the ground and what is drawn.

The Guide inside the page has the chart key, VFR rules, keyboard shortcuts, and a list of what is real and what is filled in for each state.

## How real is it?

- **Flight**: both airplanes fly on [JSBSim](https://github.com/JSBSim-Team/jsbsim), built from the published handbook figures and checked against 36 of them. See [docs/FLIGHT_MODEL.md](docs/FLIGHT_MODEL.md).
- **Weather**: the nearest airport's latest report, with winds aloft, cloud layers, visibility, rain, snow, and snow on the ground. It comes from the National Weather Service and Open-Meteo, asked for by your browser.
- **Neighborhoods**: every house, shop and office over 450 square feet stands where it does, with its real outline, over aerial photographs, with its streets, lamps and trees. Wall colors, windows and roof shapes are guesses, and in most of Michigan the height is too. Loaded as you fly below about 5,000 feet.
- **Airports**: 159 FBOs by name, each on a real ramp of its field. The buildings themselves are stock.
- **Night**: sun, moon and stars stand where they really are.

How it was planned and what each part rests on is in [docs/PLAN.md](docs/PLAN.md).

## Run and build

The page fetches its map data as it needs it, so it has to come from a web server:

```
python3 -m http.server
```

Then open http://localhost:8000. After changing anything in `src/`, `fonts/` or `data/`, rebuild `index.html`:

```
python3 build.py
```

| Folder | Holds |
|---|---|
| `src/js/` | the engine, shared by all states |
| `src/states/` | one profile per state: places, tours, rules, colours |
| `data/<state>/` | terrain, satellite ground, airspace and airports |
| `engine/` | the flight dynamics engine and the two airplanes |
| `tools/flight/` | makes the airplanes and checks them: `node tools/flight/validate.mjs` |
| `tools/live-check.html` | runs the neighborhood code on what the live map services send for one place, and draws it over the photograph |
| `docs/` | the plan and the flight model |
| `data/start.json` | the state outlines, airports and airspace on the start screen |

## License

Copyright © 2026 Abe Hoffman. All rights reserved. You may use the page for personal, non-commercial study; anything else needs written permission. See [LICENSE](LICENSE).

The flight engine, imagery, terrain, chart and map data, fonts and tone curve belong to others and keep their own licenses. See [THIRD_PARTY.md](THIRD_PARTY.md).
