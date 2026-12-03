// Helpers of the 3D view: pure functions, so they can be tested without a map.

const METRES_PER_DEGREE_LAT = 111_195;
const METRES_PER_DEGREE_LNG = 83_100; // at the latitude of Zaragoza

// Half side of the area shown in 3D. The backend accepts up to 1,200 m of side.
export const AREA_HALF_SIDE_M = 550;

export function areaAround({ lat, lng }, halfSideM = AREA_HALF_SIDE_M) {
  const dLat = halfSideM / METRES_PER_DEGREE_LAT;
  const dLng = halfSideM / METRES_PER_DEGREE_LNG;
  return { west: lng - dLng, south: lat - dLat, east: lng + dLng, north: lat + dLat };
}

// The 3D view loads the city by tiles of about 1 km (the backend accepts up to 1,200 m of side) on a
// fixed grid, so each tile is asked once and kept. As many as the screen shows, up to MAX_TILES
// around the centre: with the map tilted the horizon would ask for half of Zaragoza.
export const TILE_LNG = 0.012; // about 1,000 m
export const TILE_LAT = 0.009; // about 1,000 m
export const MAX_TILES = 12;
const MAX_TILE_RING = 2;

export function tileBbox(key) {
  const [x, y] = key.split('|').map(Number);
  return {
    west: x * TILE_LNG,
    south: y * TILE_LAT,
    east: (x + 1) * TILE_LNG,
    north: (y + 1) * TILE_LAT,
  };
}

/**
 * The tiles to load for what the map shows (west, south, east, north), nearest to the centre first.
 * `isInside(point)` leaves out the tiles outside Zaragoza, where the backend has no data.
 */
export function tilesInView(bounds, center, isInside = () => true) {
  const cx = Math.floor(center.lng / TILE_LNG);
  const cy = Math.floor(center.lat / TILE_LAT);
  const tiles = [];
  for (let x = cx - MAX_TILE_RING; x <= cx + MAX_TILE_RING; x += 1) {
    for (let y = cy - MAX_TILE_RING; y <= cy + MAX_TILE_RING; y += 1) {
      const key = `${x}|${y}`;
      const box = tileBbox(key);
      const visible =
        box.east > bounds.west &&
        box.west < bounds.east &&
        box.north > bounds.south &&
        box.south < bounds.north;
      const inside =
        isInside({ lat: box.south, lng: box.west }) && isInside({ lat: box.north, lng: box.east });
      if (visible && inside) tiles.push({ key, distance: Math.hypot(x - cx, y - cy) });
    }
  }
  return tiles
    .sort((a, b) => a.distance - b.distance || a.key.localeCompare(b.key))
    .slice(0, MAX_TILES)
    .map(({ key }) => key)
    .sort();
}

/**
 * The answers of several tiles as one: a building or tree on the edge of two tiles comes in both
 * and is kept once; the shadow of each tile is cut to the tile, so the pieces fit together.
 */
export function mergeAreas(areas) {
  if (!areas.length) return null;
  const unique = (items) => [...new Map(items.map((item) => [item.id, item])).values()];
  return {
    ...areas[0],
    buildings: unique(areas.flatMap((area) => area.buildings ?? [])),
    trees: unique(areas.flatMap((area) => area.trees ?? [])),
    shadows: {
      type: 'FeatureCollection',
      features: areas
        .filter((area) => area.shadow)
        .map((area) => ({ type: 'Feature', properties: {}, geometry: area.shadow })),
    },
  };
}

/** Polygon of a tree crown: a circle of `sides` vertices around the trunk. */
export function crownPolygon({ lat, lng, crownDiameterM }, sides = 8) {
  const radius = crownDiameterM / 2;
  const ring = Array.from({ length: sides + 1 }, (_, index) => {
    const angle = ((index % sides) / sides) * 2 * Math.PI;
    return [
      lng + (radius * Math.cos(angle)) / METRES_PER_DEGREE_LNG,
      lat + (radius * Math.sin(angle)) / METRES_PER_DEGREE_LAT,
    ];
  });
  return { type: 'Polygon', coordinates: [ring] };
}

export function buildingsCollection(buildings = []) {
  return {
    type: 'FeatureCollection',
    features: buildings.map(({ heightM, geometry }) => ({
      type: 'Feature',
      properties: { height: heightM },
      geometry,
    })),
  };
}

// The crown starts at about 40 % of the height of the tree: the trunk is left out.
export function treesCollection(trees = []) {
  return {
    type: 'FeatureCollection',
    features: trees.map((tree) => ({
      type: 'Feature',
      properties: { height: tree.heightM, base: Math.round(tree.heightM * 0.4 * 10) / 10 },
      geometry: crownPolygon(tree),
    })),
  };
}

export function featureOf(geometry) {
  return {
    type: 'FeatureCollection',
    features: geometry ? [{ type: 'Feature', properties: {}, geometry }] : [],
  };
}

const DIRECTIONS = [
  'el norte',
  'el noreste',
  'el este',
  'el sureste',
  'el sur',
  'el suroeste',
  'el oeste',
  'el noroeste',
];

/** Where the sun comes from, in words: «el sur», «el suroeste»… */
export function sunDirection(azimuthDegrees) {
  const index = Math.round((((azimuthDegrees % 360) + 360) % 360) / 45) % 8;
  return DIRECTIONS[index];
}

/**
 * The wind of the 3D view in words, as the routes use it: the forecast of the chosen hour, the wind
 * of now, or the wind of now because there is no forecast for that day. null without wind data.
 */
export function windText(wind) {
  if (!wind || !Number.isFinite(wind.speedKmh)) return null;
  const speed = Math.round(wind.speedKmh);
  let label = 'Viento de ahora';
  if (wind.source === 'forecast') label = 'Viento previsto';
  else if (wind.forecastUnavailable) label = 'Viento de ahora (sin previsión para ese día)';
  if (speed < 1) return `${label}: en calma`;
  const from = sunDirection(wind.directionDeg).replace(/^el /, 'del ');
  return `${label}: ${speed} km/h ${from}`;
}

/** Hours of the slider, every 30 minutes from 06:00 to 21:30. */
export const SLIDER_TIMES = Array.from({ length: 32 }, (_, index) => {
  const minutes = 6 * 60 + index * 30;
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
});

/** The slider position closest to a time "HH:MM". */
export function closestSliderIndex(time) {
  const [hh, mm] = String(time).split(':').map(Number);
  const minutes = (Number.isFinite(hh) ? hh : 12) * 60 + (Number.isFinite(mm) ? mm : 0);
  const index = Math.round((minutes - 6 * 60) / 30);
  return Math.min(SLIDER_TIMES.length - 1, Math.max(0, index));
}
