import { act, renderHook, waitFor } from '@testing-library/react';

import { getWeatherSuggestion } from '../../services/api/routePreferencesApi.js';
import { getCurrentWeather } from '../../services/api/weatherApi.js';
import { useGuidedAssistant } from './useGuidedAssistant.js';

jest.mock('../../services/api/routePreferencesApi.js', () => ({
  ...jest.requireActual('../../services/api/routePreferencesApi.js'),
  getWeatherSuggestion: jest.fn(),
}));
jest.mock('../../services/api/weatherApi.js', () => ({ getCurrentWeather: jest.fn() }));

const NOW = {
  temperature: 6.2,
  temperatureUnit: '°C',
  windSpeed: 8.4,
  windSpeedUnit: 'km/h',
  windDirection: 315,
  time: '2026-11-28T11:45',
};

const PLAZA_ESPANA = { lat: 41.65, lng: -0.88, label: 'Plaza de España', source: 'search' };
const PARQUE_GRANDE = { lat: 41.635, lng: -0.894, label: 'Parque Grande', source: 'search' };
const COLD = {
  status: 'available',
  answers: { sunShade: 'sun', avoidWind: false },
  message: 'Hace frío (6 °C): he marcado «Sol».',
};

describe('useGuidedAssistant (PBI-22)', () => {
  beforeEach(() => {
    getWeatherSuggestion.mockReset().mockResolvedValue(COLD);
    getCurrentWeather.mockReset().mockResolvedValue(NOW);
  });

  it('tells the weather of now before the sun or shade and the wind questions', async () => {
    const { result } = renderHook(() => useGuidedAssistant());
    await act(() => result.current.open());
    expect(result.current.weatherLead).toBe('');

    act(() => result.current.answer(PLAZA_ESPANA));
    act(() => result.current.answer(PARQUE_GRANDE));
    expect(result.current.weatherLead).toBe('Hoy hace frío, 6 °C.');

    act(() => result.current.answer('sun'));
    expect(result.current.weatherLead).toBe('Ahora el viento sopla a 8 km/h.');
  });

  it('asks without the weather of now when it fails', async () => {
    getCurrentWeather.mockRejectedValue(new Error('Open-Meteo no está disponible ahora mismo.'));
    const { result } = renderHook(() => useGuidedAssistant());
    await act(() => result.current.open());

    act(() => result.current.answer(PLAZA_ESPANA));
    act(() => result.current.answer(PARQUE_GRANDE));

    expect(result.current.weatherLead).toBe('');
    expect(result.current.recommended).toBe('sun');
  });

  it('opens a new conversation on the first question', async () => {
    const { result } = renderHook(() => useGuidedAssistant());

    await act(() => result.current.open());

    expect(result.current).toMatchObject({
      isOpen: true,
      step: 'origin',
      progress: { done: false, current: 1, total: 6 },
      canConfirm: false,
    });
  });

  it('recommends the answer of the weather of today on its question', async () => {
    const { result } = renderHook(() => useGuidedAssistant());
    await act(() => result.current.open());

    act(() => result.current.answer(PLAZA_ESPANA));
    act(() => result.current.answer(PARQUE_GRANDE));

    expect(result.current.step).toBe('sunShade');
    expect(result.current.recommended).toBe('sun');
  });

  it('asks the same questions without a recommendation when the weather fails', async () => {
    getWeatherSuggestion.mockRejectedValue(new Error('Sin conexión'));
    const { result } = renderHook(() => useGuidedAssistant());
    await act(() => result.current.open());

    act(() => result.current.answer(PLAZA_ESPANA));
    act(() => result.current.answer(PARQUE_GRANDE));

    expect(result.current.recommended).toBeUndefined();
    expect(result.current.error).toBe('');
  });

  it('reaches the summary and gives what to calculate', async () => {
    const { result } = renderHook(() => useGuidedAssistant());
    await act(() => result.current.open());

    [PLAZA_ESPANA, PARQUE_GRANDE, 'shade', true, false, 5].forEach((value) =>
      act(() => result.current.answer(value))
    );

    expect(result.current.canConfirm).toBe(true);
    expect(result.current.summary).toHaveLength(6);
    expect(result.current.request(10)).toEqual({
      origin: PLAZA_ESPANA,
      destination: PARQUE_GRANDE,
      preferences: { sunShade: 'shade', avoidWind: true, preferParks: false, extraMinutes: 5 },
    });
  });

  it('forgets the draft on leaving, and starts again when opened', async () => {
    const { result } = renderHook(() => useGuidedAssistant());
    await act(() => result.current.open());
    act(() => result.current.answer(PLAZA_ESPANA));

    act(() => result.current.close());

    expect(result.current).toMatchObject({ isOpen: false, step: 'origin' });
    expect(result.current.answers.origin).toBeNull();
    await act(() => result.current.open());
    expect(result.current.answers.origin).toBeNull();
  });

  it('ignores the weather that arrives after leaving', async () => {
    let resolve;
    getWeatherSuggestion.mockImplementation(
      ({ signal }) =>
        new Promise((done, fail) => {
          resolve = done;
          signal.addEventListener('abort', () => fail(new DOMException('aborted', 'AbortError')));
        })
    );
    const { result } = renderHook(() => useGuidedAssistant());
    act(() => {
      result.current.open();
    });

    act(() => result.current.close());
    resolve(COLD);

    await waitFor(() => expect(getWeatherSuggestion).toHaveBeenCalledTimes(1));
    expect(getWeatherSuggestion.mock.calls[0][0].signal.aborted).toBe(true);
    expect(result.current.recommended).toBeUndefined();
  });

  it('shows an error found outside, such as the GPS, keeping the answers', async () => {
    const { result } = renderHook(() => useGuidedAssistant());
    await act(() => result.current.open());
    act(() => result.current.answer(PLAZA_ESPANA));

    act(() => result.current.fail('No he podido saber dónde estás.'));

    expect(result.current.error).toBe('No he podido saber dónde estás.');
    expect(result.current.answers.origin).toBe(PLAZA_ESPANA);
    act(() => result.current.clearError());
    expect(result.current.error).toBe('');
  });
});
