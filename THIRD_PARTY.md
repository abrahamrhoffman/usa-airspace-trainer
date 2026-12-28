# Third-party material

These items are not covered by [LICENSE](LICENSE). Each keeps its own terms.

## Both states

| Material | Where it is used | Source and terms |
|---|---|---|
| Sentinel-2 cloudless 2016 | Satellite ground: all of `data/arizona/c_*.webp` except `c_kphx`, and `data/michigan/c_*.webp` except `c_st`. Also what is derived from it: water maps `w_*.webp`, Arizona's land types `k_*.webp`, and the start maps `map*.webp` | [Sentinel-2 cloudless](https://s2maps.eu) by [EOX IT Services GmbH](https://eox.at), contains modified Copernicus Sentinel data 2016 and 2017. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: cropped, colour-graded, resampled, and in Michigan blended with Landsat |
| Star positions | `world.json` | [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn, [BSD 3-Clause](licenses/d3-celestial-BSD-3-Clause.txt) |
| B612 and B612 Mono typefaces | `fonts/`, subset to Latin | [The B612 Project Authors](https://github.com/polarsys/b612), [SIL Open Font License 1.1](licenses/B612-OFL-1.1.txt) |
| AgX tone curve | `tone()` in `src/js/02-gl.js`, `K.tone` in `src/js/021-sky.js` | AgX by Troy Sobotka; polynomial fit © 2024 Missing Deadlines (Benjamin Wrensch), [MIT](licenses/minimal-agx-MIT.txt) |
| JSBSim flight dynamics engine | `engine/jsbsim.wasm`, `engine/jsbsim.js`: separate files, loaded as they are and replaceable by your own build | [JSBSim](https://github.com/JSBSim-Team/jsbsim), © Jon S. Berndt and the JSBSim team, [LGPL 2.1](licenses/jsbsim-LGPL-2.1.txt), unmodified, version 1.2.5-dev. Compiled and wrapped by [jsbsim-wasm](https://www.npmjs.com/package/@0x62/jsbsim-wasm) 1.2.4-beta.4, © 2026 Benedict Lewis, [MIT](licenses/jsbsim-wasm-MIT.txt). Source: the JSBSim repository, and the wrapper's package, which says how it is built |
| FBO names and ramps | `data/*/fbo.json` | Names compiled in December 2026 from the public directories of [150th Aero](https://150thaero.org/directory/) and [AC-U-KWIK](https://acukwik.com). Ramp positions, directions and sizes from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, partly by way of [OpenFreeMap](https://openfreemap.org) and [OpenMapTiles](https://openmaptiles.org). These two files are therefore available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/) |
| Magnetic declination | `world.json` | World Magnetic Model 2025, NOAA/NCEI and British Geological Survey, public domain |

Asked for by the visitor's own browser while flying, never stored here:

| Service | What for | Terms |
|---|---|---|
| [National Weather Service](https://www.weather.gov/documentation/services-web-api) | airport weather reports | U.S. government work, public domain |
| [Open-Meteo](https://open-meteo.com) | winds and temperatures aloft, cloud tops, snow depth | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); free for non-commercial use |
| [USA Structures](https://gis-fema.hub.arcgis.com/pages/usa-structures) | outlines, uses, heights and addresses of buildings | Oak Ridge National Laboratory (ORNL) and Federal Emergency Management Agency (FEMA) Geospatial Response Office, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), served by Esri. Changed: cut into blocks, with roofs, walls and windows added |
| [OpenFreeMap](https://openfreemap.org) | streets, signs, shop names, house numbers, ramps, tall buildings | © [OpenMapTiles](https://openmaptiles.org) © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), Open Database License |
| [USGS National Map](https://www.usgs.gov/programs/national-geospatial-program/national-map) | aerial photographs | U.S. Geological Survey, public domain |
| [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com) | sharper aerial photographs close to the ground | Pictures: USDA National Agriculture Imagery Program (NAIP), public domain. The service is a preview |
| [Nominatim](https://nominatim.org) | finding a street address, only when asked to | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), Open Database License |
| [Census Geocoder](https://geocoding.geo.census.gov) | the same, when Nominatim does not know the house | U.S. Census Bureau, public domain |

`data/start.json` is a short extract of the two `world.json` files, with the state outlines from [Natural Earth](https://www.naturalearthdata.com) (public domain). The pictures in `places.webp` were taken in the simulator.

## Michigan (`data/michigan/`)

| Material | Where it is used | Source and terms |
|---|---|---|
| Landsat WELD and MODIS Aqua | State-wide satellite ground (`c_st.webp`), blended into the close-ups and the start maps | NASA and U.S. Geological Survey, by way of [NASA Global Imagery Browse Services](https://www.earthdata.nasa.gov/gibs) (GIBS), part of NASA's Earth Science Data and Information System. Public domain |
| Elevation | Terrain (`h_*`) | USGS 3D Elevation Program and SRTM (public domain) and Natural Resources Canada elevation data. Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). By way of Terrain Tiles on AWS and map packs by [Double-Perspective](https://github.com/DoublePerspective/Double-Perspective). Changed: rebuilt from contours, shading and spot heights, resampled |
| Land cover | Land types (`k_*.webp`), from a classifier trained on it | National Land Cover Database 2021, U.S. Geological Survey, public domain |
| U.S. airspace, airports, runways, navaids, frequencies, obstacles | `world.json` | FAA Aeronautical Information Services, U.S. government work. Class B, C and D shapes by way of [airviz](https://github.com/gabrielortiz00/airviz), © 2026 Gabriel Ortiz, [MIT](licenses/airviz-MIT.txt). Class E, airports, navaids and frequencies by way of the [@squawk data packages](https://github.com/neilcochran/squawk), © 2026 Neil Cochran, [MIT](licenses/squawk-MIT.txt) |
| Canadian airspace | `world.json` | Limits and coordinates read from the Designated Airspace Handbook (TP 1820E), issue of 3 September 2026, published by [NAV CANADA](https://www.navcanada.ca) for Transport Canada |
| Canadian airfields | `world.json` | [OurAirports](https://ourairports.com/data/), public domain |
| Towns | `world.json`, and town extents in `k_*.webp` | [GeoNames](https://www.geonames.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: selected and simplified |
| Roads, rivers, borders, parks | `world.json` | [Natural Earth](https://www.naturalearthdata.com), public domain |

## Arizona (`data/arizona/`)

| Material | Where it is used | Source and terms |
|---|---|---|
| USGS 3D Elevation Program | Terrain at Phoenix and the Grand Canyon (`h_home.*`, `h_gc.*`) | U.S. Geological Survey, public domain |
| Mapterhorn terrain | Terrain elsewhere (`h_base.*`) | [Mapterhorn](https://mapterhorn.com/attribution), built from open data including USGS 3DEP (public domain) and Copernicus. Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved. Changed: resampled to 300 m |
| Sky Harbor aerial photo | `c_kphx.webp` | USGS The National Map / USDA NAIP, public domain |
| Airspace, airports, runways, navaids, frequencies, obstacles | `world.json` | FAA Aeronautical Information Services, U.S. government work. Class B, C and D and special use airspace from its open data, retrieved 2026-12-25. Class E, airports, navaids and frequencies by way of the [@squawk data packages](https://github.com/neilcochran/squawk), © 2026 Neil Cochran, [MIT](licenses/squawk-MIT.txt) |
| A few private and military airfields | `world.json` | [OurAirports](https://ourairports.com/data/), public domain |
| Roads, rivers, borders, urban areas, places | `world.json` | [Natural Earth](https://www.naturalearthdata.com), public domain |

Cirrus, SR20 and SR22 are trademarks of Cirrus Design Corporation, which has no part in this project.
