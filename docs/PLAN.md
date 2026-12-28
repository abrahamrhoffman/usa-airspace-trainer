# Realism plan

What was asked for: airplanes that fly like the real SR22T and SR20, the real weather and the real time of day by
default, landing and getting out for a short walk, FBOs, and real houses and shops so people can find their own home.

This plan was written before the work started. The status column is updated as each stage passes its tests. A stage goes
live only after its own checks and the full regression pass.

| Stage | What it delivers | Status |
|---|---|---|
| 0 | Research and this plan | done |
| 1 | Real flight dynamics for both airplanes | done: [results](FLIGHT_MODEL.md) |
| 2 | The real moment and the real weather by default | done |
| 3 | Taxi, park, shut down, get out, walk around | done |
| 4 | FBOs | done |
| 5 | Real houses, shops, streets and aerial photos, address search | done |
| 6 | Full test in both states, documents, release | done |

## 0. What the research found

### Flight dynamics engines

| Option | Verdict |
|---|---|
| **JSBSim** (C++, LGPL 2.1): six degrees of freedom, rotating round Earth, piston and turbo engines, constant-speed propellers, landing gear, wind and turbulence. Used by FlightGear and in research. | **Chosen.** A WebAssembly build exists (`@0x62/jsbsim-wasm`, MIT wrapper). Measured here: 1.6 MB (0.48 MB compressed), 48 ms to load an airplane, 14 microseconds per step, so 120 steps a second cost under 1% of one core on a laptop. The same engine runs in Python, so the airplanes can be tested away from the browser. |
| YASim (FlightGear, GPL) | Tied to FlightGear; licence does not fit this project. |
| X-Plane's blade-element model | Closed source, not embeddable. |
| General game physics (Rapier, Jolt, Cannon) | Rigid bodies only, no aerodynamics, engines or propellers. |
| Keep the old point-mass model | It has no real pitch, roll or yaw dynamics. Kept only as a fallback for browsers without WebAssembly. |

JSBSim ships no SR22T or SR20, and the FlightGear ones are GPL, so both airplanes are built from scratch here from
published figures.

### Published figures used as targets

SR22T: AFM P/N 44767-001 (G7). SR20: POH/AFM P/N 11934-005. Both tables were read section by section: limits, stall
speeds, airspeed calibration, takeoff, climb, cruise and landing.

| | SR22T | SR20 |
|---|---|---|
| Engine and propeller | TSIO-550-K, 315 hp at 2,500 rpm, 36.5 inHg, 78 in | IO-390-C3B6, 215 hp at 2,700 rpm, 74 in |
| Gross weight | 3,600 lb | 3,150 lb |
| Stall, flaps up / 50% / 100% (KCAS) | 73 / 67 / 61 | 69 / 64 / 60 |
| Takeoff roll / over 50 ft, sea level | 1,517 / 2,080 ft | 1,685 / 2,530 ft |
| Climb, sea level | 1,174 ft/min at 120 KIAS | 864 ft/min at 97 KIAS |
| Climb, 10,000 ft | 1,067 ft/min | 294 ft/min |
| Cruise | 184 KTAS at 85%, 10,000 ft; 213 at 25,000 ft | 156 KTAS at 90%, 2,000 ft; 152 at 72%, 8,000 ft |
| Landing roll, sea level | 1,178 ft | 853 ft |
| Best glide | 92 KIAS | 100 KIAS |

### Live data the page can load from the visitor's browser

Each was requested from another web address first, to prove a browser is allowed to use it.

| Need | Service | Notes |
|---|---|---|
| Observed weather | `api.weather.gov` station observations | Wind, gusts, cloud layers, visibility, rain or snow, temperature, pressure |
| Winds and temperatures aloft, snow on the ground | Open-Meteo | Pressure levels, gust and snow depth; free for non-commercial use, credit required |
| Every building over 450 sq ft with its type | FEMA / Oak Ridge **USA Structures** | Outline, "Single Family Dwelling", "Retail Trade" and so on. Updated September 2026. Heights and addresses for most of Arizona, hardly any in Michigan |
| Streets, taxiways, ramps, tall buildings | OpenFreeMap vector tiles | OpenStreetMap data, credit required |
| Aerial photos | USGS National Map | Public domain, down to 1.8 m a pixel |
| Sharper photos close to the ground | USDA NAIP, 0.6 m a pixel, by way of Microsoft Planetary Computer | Public domain pictures. The service is a preview that may change or stop, so it is only an extra on top of the USGS ones |
| Address search | Nominatim (OpenStreetMap), then the Census Geocoder | One search at a time, credit required. The Census answers only by script, so it runs in a sandboxed frame |
| FBO names | Two public FBO directories, compiled December 2026 | About 150 airports |

The copy of the simulator inside Claude cannot reach other websites. It keeps generated houses and a calm clear day,
and says so. Everything else works in both.

## 1. Flight dynamics

1. **Propellers.** Blade-element tables of thrust and power against advance ratio and blade angle for the 78-inch and
   74-inch three-blade propellers, from fully stalled at rest to windmilling.
2. **Engines.** Turbocharged to a 25,000 ft critical altitude for the SR22T, normally aspirated for the SR20. One power
   lever sets manifold pressure and propeller speed together, as in the airplane.
3. **Airframes.** Mass, balance and inertia; lift with a real stall and post-stall drop; drag polar fitted to the cruise
   tables; ground effect; flaps at 0, 50 and 100% with their pitch change; full pitch, roll and yaw derivatives; torque,
   P-factor and slipstream.
4. **Landing gear.** Fixed main gear with brakes, a nosewheel that casters freely, grass and snow friction.
5. **Validation.** A script flies both airplanes through the handbook's own conditions and prints book against
   simulator. Pass marks: speeds within 3 knots or 2%, climb within 6%, takeoff and landing distances within 8%, stall
   within 2 knots. Also checked: short-period, phugoid, Dutch roll, roll rate and spiral behaviour.
6. **Pilot's controls.** Two ways to fly the same physics:
   - *Easy*: the stick asks for a climb and a bank, and letting go levels off. A control loop moves the real control
     surfaces, so speed, climb, stall and energy are still the airplane's own.
   - *Real yoke*: the stick is the yoke, with trim, torque, stalls and no help.
   Both get flaps, brakes and trim.
7. **Fit into the program.** Same state as before, so airspace, travel, approach and time controls keep working. If the
   engine cannot load, the old model takes over.

## 2. The real moment and the real weather

1. Clock: sun, moon, stars and date follow the real moment at the place you fly. Any other time stays one tap away.
2. Weather: observation from the nearest reporting station plus winds aloft, refreshed every ten minutes and when you
   travel. A plain-language card and the raw numbers.
3. Physics: wind at every height, gusts and turbulence, temperature and pressure (density altitude).
4. Sights: cloud layers at their reported heights and cover, visibility, rain, snow, snow on the ground, windsocks.
5. Night made worth flying: town, street and house lights, moonlight.
6. One tap switches to a clear, calm day.

## 3. On the ground

1. Rollout, brakes, taxi with differential braking, taxiways and ramps.
2. When stopped: shut down, then get out. The propeller stops, the door opens.
3. On foot: look and walk within about 250 m of the airplane, with eleven points to inspect, as on a real walk-around.
4. Close-up detail on the airplane: door, gear, propeller, lights, antennas.
5. Get back in, start the engine, fly on.

## 4. FBOs

1. Names for 159 airports, on their real ramps.
2. Building, sign, ramp, tie-downs, fuel truck, windsock and parked airplanes.
3. Walk in for fuel, weather and a short airport card. A start option parks you there with the engine off.

## 5. Real neighborhoods

1. Real outlines of houses and commercial buildings near the airplane, coloured and roofed by type, standing on the
   terrain. Generated houses make way. Outlines are cut into rectangles that each get a hip or gable roof, as a carpenter
   would frame them; towers and odd shapes keep their outline. In Arizona the photograph tells flat roofs from tile.
2. Real streets with signs, and lamps at night; aerial photos under it all; trees where the photograph shows them.
3. Address search: flies you there and marks the house. The address goes only to the map search service and is kept only
   on the visitor's own device.
4. Limits: distance, height and time speed decide how much loads, with a cap for phones. Each service has its own queue
   and is left alone for a while when it does not answer; the generated town stays until the real one has arrived. In
   Canada, and when the national outlines do not answer, the outlines in the street map stand in for them, where it has any.
5. `tools/live-check.html` runs the same code on what the live services send for one place and draws it over the
   photograph, to see that outlines sit on roofs. Checked on 28 December 2026 in Ann Arbor, Detroit and Phoenix.

## 6. Release

Phone and laptop sizes, both states, every runway start, tours, time controls, lost connection, slow device, then the
live page, then the copy inside Claude.

What was tested, in a desktop browser at phone, tablet and laptop sizes, with stand-ins for the services: starts from the
runways of both states in both airplanes, landings hands-off, taxi in and out at every FBO, the walk-around, each map
service and the weather switched off in turn, no flight engine, a lost graphics context twice over, the address search
with every mix of answers, and low cloud, mist and night over a house. The live services themselves were checked with
`tools/live-check.html` and on the start screen of the live page. Not tested: a real phone.
