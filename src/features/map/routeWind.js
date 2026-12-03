// The wind of a route by stretches, as the backend measures it (exposure 0-100, ADR-024/025), in
// colours for the map: light where the street shelters you, dark where the wind blows in your face.

const STOPS = [
  [0, [159, 211, 240]],
  [50, [43, 123, 196]],
  [100, [59, 31, 138]],
];

const rgb = ([r, g, b]) => `rgb(${r}, ${g}, ${b})`;

export function windColor(exposure) {
  const value = Math.min(100, Math.max(0, Number(exposure) || 0));
  const upper = STOPS.findIndex(([at]) => at >= value);
  if (upper <= 0) return rgb(STOPS[0][1]);
  const [fromAt, from] = STOPS[upper - 1];
  const [toAt, to] = STOPS[upper];
  const t = (value - fromAt) / (toAt - fromAt);
  return rgb(from.map((channel, index) => Math.round(channel + (to[index] - channel) * t)));
}

/** The stretches of a route as lines ([lng, lat] coordinates) with their colour. */
export function windStretchLines(geometry, stretches) {
  const coordinates = geometry?.coordinates;
  if (!Array.isArray(coordinates) || !Array.isArray(stretches)) return [];
  return stretches
    .map(({ from, to, exposure }) => ({
      coordinates: coordinates.slice(from, to + 1),
      exposure,
      color: windColor(exposure),
    }))
    .filter((line) => line.coordinates.length >= 2);
}

/** Calm: below the threshold of ADR-024 the wind does not count in any stretch. */
export function isCalmWind(stretches) {
  return Array.isArray(stretches) && stretches.every(({ exposure }) => !(exposure > 0));
}
