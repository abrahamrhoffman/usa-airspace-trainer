# USA Airspace Trainer

[![Left: over the Ambassador Bridge toward downtown Detroit, Class B shelves ahead. Right: the Grand Canyon in the morning, between two flight-free zones](preview.jpg)](https://abrahamrhoffman.github.io/usa-airspace-trainer/)

**Open it: https://abrahamrhoffman.github.io/usa-airspace-trainer/**

Fly a Cirrus SR22T or SR20 through real VFR airspace in the browser, drawn in sectional chart style over satellite imagery and real terrain. Two states so far:

- **Michigan**: the Detroit Class B and its Canadian side, the Class C at Grand Rapids, Lansing and Flint, Camp Grayling, and the ranges over the lakes.
- **Arizona**: the Phoenix Class B, the Tucson Class C, the military airspace, and the Grand Canyon flight rules area.

Made for phones and laptops; needs WebGL2.

> **Not for navigation.** This is a study aid, and its data does not update. Michigan's Class B, C and D airspace is from the FAA cycle effective 2026-12-24, its other airspace from 2026-10-29, and the Canadian part from the 2026-09-03 handbook. Arizona's airspace was retrieved from the FAA on 2026-12-25. U.S. airports are from the 2026-10-29 cycle. Fly with current charts and a briefing.

## Choosing a start

The page opens on two outlines, Michigan and Arizona. Press **Fly** to start just after takeoff from Ann Arbor (KARB) runway 24, or pick a state and then any airport, city or landmark in it, by map, picture or search. At an airport, choose the runway and whether to start after takeoff, on the runway, or three miles out on final. While flying, **Travel → New start** brings the map back.

A link can go straight to a start:

| Link ends in | Starts |
|---|---|
| `#karb-24` | after takeoff |
| `#kdvt-07r-rwy` | on the runway |
| `#kphx-25l-final` | on final |
| `#mackinac-bridge` | at a place |

## Getting around

- **Stick**: drag to fly, let go to hold heading and altitude.
- **Travel**: glide to a place, step through airspace one volume at a time, take a tour, or fly a whole leg in seconds.
- **1× ▸▸**: how fast time runs. Each press goes to 2×, 4×, 8×, then skips ahead to half a mile before the next airspace change and returns to 1×.
- **Sun**, **Satellite / Chart** and **Layers** change the light, the ground and what is drawn.

The Guide inside the page has the chart key, VFR rules, keyboard shortcuts, and a list of what is real and what is filled in for each state.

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
| `data/start.json` | the state outlines, airports and airspace on the start screen |

## License

Copyright © 2026 Abe Hoffman. All rights reserved. You may use the page for personal, non-commercial study; anything else needs written permission. See [LICENSE](LICENSE).

The imagery, terrain, chart data, fonts and tone curve belong to others and keep their own licenses. See [THIRD_PARTY.md](THIRD_PARTY.md).
