import { isCalmWind, windColor, windStretchLines } from './routeWind.js';

describe('route wind', () => {
  it('goes from light (sheltered) to dark (wind in the face)', () => {
    expect(windColor(0)).toBe('rgb(159, 211, 240)');
    expect(windColor(50)).toBe('rgb(43, 123, 196)');
    expect(windColor(100)).toBe('rgb(59, 31, 138)');
    expect(windColor(150)).toBe('rgb(59, 31, 138)');
  });

  it('cuts the route geometry by stretches', () => {
    const geometry = {
      type: 'LineString',
      coordinates: [
        [0, 0],
        [0, 1],
        [0, 2],
        [1, 2],
      ],
    };
    expect(
      windStretchLines(geometry, [
        { from: 0, to: 2, exposure: 100 },
        { from: 2, to: 3, exposure: 0 },
      ])
    ).toEqual([
      {
        coordinates: [
          [0, 0],
          [0, 1],
          [0, 2],
        ],
        exposure: 100,
        color: 'rgb(59, 31, 138)',
      },
      {
        coordinates: [
          [0, 2],
          [1, 2],
        ],
        exposure: 0,
        color: 'rgb(159, 211, 240)',
      },
    ]);
  });

  it('says when the wind is calm in every stretch', () => {
    expect(isCalmWind([{ from: 0, to: 3, exposure: 0 }])).toBe(true);
    expect(isCalmWind([{ from: 0, to: 3, exposure: 20 }])).toBe(false);
  });
});
