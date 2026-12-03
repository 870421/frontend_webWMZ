import {
  SLIDER_TIMES,
  areaAround,
  buildingsCollection,
  closestSliderIndex,
  crownPolygon,
  featureOf,
  mergeAreas,
  tileBbox,
  tilesInView,
  sunDirection,
  treesCollection,
  windText,
} from './map3dGeometry.js';

describe('3D view geometry', () => {
  it('asks for a square of 1.1 km around the centre', () => {
    const area = areaAround({ lat: 41.65, lng: -0.88 });
    expect((area.east - area.west) * 83_100).toBeCloseTo(1100, 0);
    expect((area.north - area.south) * 111_195).toBeCloseTo(1100, 0);
    expect((area.west + area.east) / 2).toBeCloseTo(-0.88, 6);
  });

  it('draws a tree crown as a closed circle of its diameter', () => {
    const polygon = crownPolygon({ lat: 41.65, lng: -0.88, crownDiameterM: 8 });
    const ring = polygon.coordinates[0];
    expect(ring).toHaveLength(9);
    expect(ring[0]).toEqual(ring[8]);
    expect((ring[0][0] - -0.88) * 83_100).toBeCloseTo(4, 5);
  });

  it('turns buildings and trees into features with their heights', () => {
    const geometry = { type: 'Polygon', coordinates: [] };
    expect(buildingsCollection([{ heightM: 21.5, geometry }]).features[0]).toEqual({
      type: 'Feature',
      properties: { height: 21.5 },
      geometry,
    });
    const [tree] = treesCollection([
      { lat: 41.65, lng: -0.88, heightM: 10, crownDiameterM: 6 },
    ]).features;
    expect(tree.properties).toEqual({ height: 10, base: 4 });
    expect(featureOf(null).features).toEqual([]);
  });

  it.each([
    [0, 'el norte'],
    [95, 'el este'],
    [180, 'el sur'],
    [250, 'el oeste'],
    [-45, 'el noroeste'],
  ])('says the sun at %s° comes from %s', (azimuth, text) => {
    expect(sunDirection(azimuth)).toBe(text);
  });

  it('moves the slider in half hours from 06:00 to 21:30', () => {
    expect(SLIDER_TIMES[0]).toBe('06:00');
    expect(SLIDER_TIMES.at(-1)).toBe('21:30');
    expect(SLIDER_TIMES[closestSliderIndex('13:10')]).toBe('13:00');
    expect(SLIDER_TIMES[closestSliderIndex('03:00')]).toBe('06:00');
    expect(SLIDER_TIMES[closestSliderIndex('23:59')]).toBe('21:30');
  });

  it('says the wind of the 3D view as the routes use it', () => {
    expect(windText({ speedKmh: 12.4, directionDeg: 315, source: 'forecast' })).toBe(
      'Viento previsto: 12 km/h del noroeste'
    );
    expect(windText({ speedKmh: 8, directionDeg: 180, source: 'open-meteo' })).toBe(
      'Viento de ahora: 8 km/h del sur'
    );
    expect(
      windText({ speedKmh: 8, directionDeg: 90, source: 'open-meteo', forecastUnavailable: true })
    ).toBe('Viento de ahora (sin previsión para ese día): 8 km/h del este');
    expect(windText({ speedKmh: 0.3, directionDeg: 90, source: 'forecast' })).toBe(
      'Viento previsto: en calma'
    );
    expect(windText(null)).toBeNull();
  });

  it('loads the tiles that the screen shows, nearest first and never more than 12', () => {
    const centre = { lat: 41.6565, lng: -0.882 };
    expect(tilesInView(areaAround(centre, 100), centre)).toEqual(['-74|4628']);
    expect(tileBbox('-74|4628').west).toBeCloseTo(-0.888, 6);
    // A tilted map reaches the horizon: only the nearest tiles.
    const huge = { west: -1.1, south: 41.5, east: -0.7, north: 41.8 };
    expect(tilesInView(huge, centre)).toHaveLength(12);
    // Outside Zaragoza there is nothing to load.
    expect(tilesInView(huge, centre, () => false)).toEqual([]);
  });

  it('joins the tiles without repeating what is on their edge', () => {
    const shadow = { type: 'Polygon', coordinates: [] };
    const merged = mergeAreas([
      { status: 'calculated', buildings: [{ id: 1 }, { id: 2 }], trees: [{ id: 7 }], shadow },
      { status: 'calculated', buildings: [{ id: 2 }, { id: 3 }], trees: [], shadow: null },
    ]);
    expect(merged.buildings.map(({ id }) => id)).toEqual([1, 2, 3]);
    expect(merged.trees).toHaveLength(1);
    expect(merged.shadows.features).toHaveLength(1);
    expect(mergeAreas([])).toBeNull();
  });
});
