# Wellington backyard sky

An interactive 3D view from a deck in Newtown, Wellington. Open `index.html` (needs internet once, for three.js and the font).

## What is real
- **Weather chances and "Roll a real day"**: 173,494 METAR reports from Wellington Airport, 2015 to 2024 (NOAA Global Hourly, station 93436), reduced to 86,912 local hours.
- **Sun, moon, stars**: computed for the date, time and place; 2,899 catalogue stars (d3-celestial / XHIP, BSD-3).
- **Sky colour**: Rayleigh, Mie and ozone scattering, worked out for the sun's position. Blue-hour light is fitted to typical measured brightness.
- **Hills**: Mapzen/LINZ elevation tiles, 84 distances by 540 bearings around Newtown.

## What is invented
The yard, house, neighbours, trees and hillside houses. The wind turbine's position is approximate.

## Limits of the data
- Airport cloud sensors miss most high cloud, so the thin cirrus is decoration and "Cloudy sky" means low or middle cloud.
- METARs give rain as light, moderate or heavy. The mm/h figures are typical values for each class.
- The airport is windier than most backyards; the yard uses about 60% of the reported wind.
- Rolled chances: if you change several chances at once they are combined as independent, so results are approximate.

## Files
`sky.js` physics and shaders, `yard.js` the backyard and cloth, `land.js` terrain, stars, rain and lightning, `main.js` controls and loop, `data.js` packed data (`wx` is 9 byte-columns: temperature + 50, humidity, wind kt, direction / 10, gust kt, cloud eighths and fog/mist/hail bits, cloud base / 200 ft, rain class and type bits, visibility / 100 m).

Move the viewpoint by changing `SITE` in `sky.js`; the hills would need re-sampling for the new spot.
