import { apiRequest } from './client.js';

const SHADOW_ERROR_MESSAGES = {
  400: 'Esa zona o esa hora no se pueden mostrar en 3D.',
  401: 'Tu sesión ha caducado. Inicia sesión de nuevo.',
  504: 'Las sombras han tardado demasiado. Inténtalo de nuevo.',
};

/** Buildings, trees and ground shadow of a small area at a date and time (3D view). */
export function getShadowArea({ bbox, date, time, signal } = {}) {
  const params = new URLSearchParams({
    west: bbox.west.toFixed(5),
    south: bbox.south.toFixed(5),
    east: bbox.east.toFixed(5),
    north: bbox.north.toFixed(5),
    date,
    time,
  });
  return apiRequest(`/shadows/area?${params}`, {
    signal,
    errorMessages: SHADOW_ERROR_MESSAGES,
    fallbackErrorMessage: 'No se han podido cargar los edificios y las sombras.',
  });
}
