# How the airplanes fly

The simulator flies on [JSBSim](https://github.com/JSBSim-Team/jsbsim), the open-source flight dynamics engine behind
FlightGear, compiled to WebAssembly and used unmodified. It solves all six degrees of freedom 120 times a second. The
SR22T and SR20 were built from scratch for this page; no other simulator's airplane was copied.

| File | Holds |
|---|---|
| `tools/flight/airplanes.py` | both airplanes: weights, inertia, lift, drag, stability, controls, gear, engines |
| `tools/flight/propeller.py` | thrust and power tables for the 78-inch and 74-inch propellers, from blade-element theory |
| `engine/aircraft.json` | what those two write, in JSBSim's own format |
| `engine/jsbsim.js`, `engine/jsbsim.wasm` | the engine |
| `src/js/071-fdm.js` | starts the engine, trims an airplane into it, steps it, feeds it the weather |
| `src/js/072-pilot.js` | the hands: *Easy* and *Real* yoke, trim, autothrottle on approach, flare, nosewheel and brakes |
| `src/js/073-flight.js` | joins it to the rest of the page; also the simple model used if the engine cannot start |

## Checked against the handbooks

SR22T: AFM P/N 44767-001 (G7). SR20: POH/AFM P/N 11934-005. `node tools/flight/validate.mjs` flies every condition
below in the page's own code and fails if one leaves its limits: speeds within 3 knots or 2%, climb 6% (or 60 ft/min),
takeoff and landing distances 8%, stall 2 knots.


### SR22T

| Condition | Handbook | Simulator |
|---|---|---|
| Stall, flaps up, 3,600 lb | 73 KCAS | 72 KCAS |
| Stall, flaps 50%, 3,600 lb | 67 KCAS | 66 KCAS |
| Stall, flaps 100%, 3,600 lb | 61 KCAS | 61 KCAS |
| Takeoff roll, sea level | 1,517 ft | 1,502 ft |
| Takeoff over 50 ft, sea level | 2,080 ft | 1,981 ft |
| Takeoff roll, 5,000 ft | 1,954 ft | 1,979 ft |
| Takeoff over 50 ft, 5,000 ft | 2,627 ft | 2,533 ft |
| Climb, sea level, 120 KIAS | 1,174 ft/min | 1,198 ft/min |
| Climb, 10,000 ft, 120 KIAS | 1,067 ft/min | 1,089 ft/min |
| Climb, flaps 50%, 91 KIAS | 1,203 ft/min | 1,199 ft/min |
| Climb, flaps 100%, 79 KIAS | 1,030 ft/min | 1,039 ft/min |
| Cruise 2,000 ft, 85% power, 3,400 lb | 170 KTAS | 169 KTAS |
| Cruise 2,000 ft, 55% power, 3,400 lb | 143 KTAS | 141 KTAS |
| Cruise 10,000 ft, 85% power, 3,400 lb | 184 KTAS | 184 KTAS |
| Cruise 10,000 ft, 65% power, 3,400 lb | 164 KTAS | 165 KTAS |
| Cruise 18,000 ft, 75% power, 3,400 lb | 188 KTAS | 189 KTAS |
| Cruise 25,000 ft, 85% power, 3,400 lb | 213 KTAS | 214 KTAS |
| Landing roll, sea level | 1,178 ft | 1,157 ft |
| Glide ratio, 92 KIAS | 8.6 :1 | 9.3 :1 |

### SR20

| Condition | Handbook | Simulator |
|---|---|---|
| Stall, flaps up, 3,150 lb | 69 KCAS | 69 KCAS |
| Stall, flaps 50%, 3,150 lb | 64 KCAS | 64 KCAS |
| Stall, flaps 100%, 3,150 lb | 60 KCAS | 60 KCAS |
| Takeoff roll, sea level | 1,685 ft | 1,670 ft |
| Takeoff over 50 ft, sea level | 2,530 ft | 2,335 ft |
| Takeoff roll, 4,000 ft | 2,329 ft | 2,312 ft |
| Takeoff over 50 ft, 4,000 ft | 3,460 ft | 3,423 ft |
| Climb, sea level, 97 KIAS | 835 ft/min | 794 ft/min |
| Climb, 10,000 ft, 93 KIAS | 294 ft/min | 329 ft/min |
| Climb, flaps 50%, 88 KIAS | 756 ft/min | 734 ft/min |
| Climb, flaps 100%, 78 KIAS | 676 ft/min | 645 ft/min |
| Cruise 2,000 ft, 90% power, 2,600 lb | 156 KTAS | 155 KTAS |
| Cruise 2,000 ft, 59% power, 2,600 lb | 132 KTAS | 133 KTAS |
| Cruise 8,000 ft, 72% power, 2,600 lb | 152 KTAS | 149 KTAS |
| Cruise 8,000 ft, 52% power, 2,600 lb | 131 KTAS | 133 KTAS |
| Cruise 14,000 ft, 57% power, 2,600 lb | 144 KTAS | 141 KTAS |
| Landing roll, sea level | 853 ft | 829 ft |

## Not in the handbooks

These have no published number, so they were set from the airplane's geometry and from what is written about how it flies.
`node tools/flight/handling.mjs` prints them.

| | SR22T | SR20 |
|---|---|---|
| Roll rate, full aileron at 140 KIAS | 63°/s | 64°/s |
| Slow pitch swing (phugoid) | 42 s, dies away | 42 s, dies away |
| Dutch roll without the yaw damper | 2.0 s, dies away in four swings | 1.9 s, the same |
| Held in a full stall, power off | nose bobs, wings within 27°, sinks 1,500 to 4,500 ft/min | the same |

## Wind and weather

Wind at each height comes from the report (see the Sky panel), blended toward the ground over the lowest 500 m. Turbulence
is JSBSim's own (MIL-F-8785C), its strength set from wind, gusts, sunshine and cloud. Temperature and pressure change
engine power, lift and true airspeed as they do in life.

## Every runway

`takeoff`, `just after takeoff` and `three miles out on final` were flown hands-off from every runway end over 1,500 ft in
both states, in still air, and from a ninth of them in a 14 gusting 24 knot wind. Two dirt strips on uneven
ground are not smooth: Pearce Ferry (L25), with a hump in it, and runway 25 at 0L9. After takeoff the airplane can
also touch once more at L25 and at 67L.

## Limits

- One loading each: full weight for takeoff figures, with fuel burning off as you fly. No other loading can be set.
- No icing, no failures, no parachute.
- The forces past the stall are an estimate. Do not learn spins or stall recovery here.
- Main dimensions are the handbooks'; finer geometry and the moments of inertia are estimates.
