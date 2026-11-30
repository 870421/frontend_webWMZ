import { OUTSIDE_ZARAGOZA_MESSAGE } from '../map/zaragozaArea.js';
import {
  answerText,
  guidedReducer,
  INITIAL_STATE,
  isComplete,
  isSamePlace,
  progressOf,
  recommendedAnswer,
  routeRequest,
  SAME_DESTINATION_MESSAGE,
  SAME_ORIGIN_MESSAGE,
  STEPS,
  summaryItems,
  validateAnswer,
  weatherLead,
} from './guidedSteps.js';

const PLAZA_ESPANA = { lat: 41.65, lng: -0.88, label: 'Plaza de España', source: 'search' };
const PARQUE_GRANDE = { lat: 41.635, lng: -0.894, label: 'Parque Grande', source: 'search' };
const HERE = { lat: 41.6505, lng: -0.8805, source: 'device' };
const MADRID = { lat: 40.4168, lng: -3.7038, label: 'Madrid' };

const run = (actions, state = INITIAL_STATE) => actions.reduce(guidedReducer, state);
const answer = (value) => ({ type: 'answer', value });
const answered = (...values) => run(values.map(answer));

describe('guided assistant steps (PBI-22)', () => {
  it('asks origin, destination, sun or shade, wind, parks and minutes, one at a time', () => {
    const steps = [INITIAL_STATE.step];
    let state = INITIAL_STATE;
    [PLAZA_ESPANA, PARQUE_GRANDE, 'sun', false, true, 10].forEach((value) => {
      state = guidedReducer(state, answer(value));
      steps.push(state.step);
    });

    expect(steps).toEqual([...STEPS, 'summary']);
    expect(state.answers).toEqual({
      origin: PLAZA_ESPANA,
      destination: PARQUE_GRANDE,
      sunShade: 'sun',
      avoidWind: false,
      preferParks: true,
      extraMinutes: 10,
    });
    expect(isComplete(state.answers)).toBe(true);
  });

  it('skips the minutes when every answer is indifferent: the fastest route', () => {
    const state = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'any', false, false);

    expect(state.step).toBe('summary');
    expect(progressOf(state)).toEqual({ done: true, current: 5, total: 5 });
    expect(isComplete(state.answers)).toBe(true);
    expect(summaryItems(state.answers).map((item) => item.step)).not.toContain('extraMinutes');
  });

  it('counts the questions as "Pregunta N de 6"', () => {
    expect(progressOf(INITIAL_STATE)).toEqual({ done: false, current: 1, total: 6 });
    expect(progressOf(answered(PLAZA_ESPANA, PARQUE_GRANDE))).toEqual({
      done: false,
      current: 3,
      total: 6,
    });
  });

  it('goes back one question keeping the answers, and stays on the first one', () => {
    const state = run([{ type: 'back' }], answered(PLAZA_ESPANA, PARQUE_GRANDE, 'shade'));

    // On the wind question, back to the sun or shade one, with its answer kept.
    expect(state.step).toBe('sunShade');
    expect(state.answers.sunShade).toBe('shade');
    expect(run([{ type: 'back' }]).step).toBe('origin');
  });

  it('goes back from the summary to the last question asked', () => {
    const withMinutes = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'sun', false, false, 5);
    const withoutMinutes = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'any', false, false);

    expect(run([{ type: 'back' }], withMinutes).step).toBe('extraMinutes');
    expect(run([{ type: 'back' }], withoutMinutes).step).toBe('preferParks');
  });

  it('changes one answer from the summary and returns to it', () => {
    const summary = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'sun', false, true, 10);

    const state = run([{ type: 'edit', step: 'avoidWind' }, answer(true)], summary);

    expect(state.step).toBe('summary');
    expect(state.editing).toBe(false);
    expect(state.answers).toEqual({ ...summary.answers, avoidWind: true });
  });

  it('asks the minutes when a change from the summary needs them', () => {
    const summary = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'any', false, false);

    const minutes = run([{ type: 'edit', step: 'sunShade' }, answer('shade')], summary);
    const done = run([answer(5)], minutes);

    expect(minutes.step).toBe('extraMinutes');
    expect(done.step).toBe('summary');
    expect(done.answers).toMatchObject({ sunShade: 'shade', extraMinutes: 5 });
  });

  it('leaves the answer as it was going back while changing it', () => {
    const summary = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'sun', false, true, 10);

    const state = run([{ type: 'edit', step: 'sunShade' }, { type: 'back' }], summary);

    expect(state).toEqual({ ...summary, editing: false });
  });

  it('only edits questions of the summary, from the summary', () => {
    const summary = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'any', false, false);

    expect(run([{ type: 'edit', step: 'extraMinutes' }], summary)).toBe(summary);
    expect(run([{ type: 'edit', step: 'origin' }])).toBe(INITIAL_STATE);
  });

  it('rejects a point outside Zaragoza and keeps asking the same question', () => {
    const state = run([answer(MADRID)]);

    expect(state).toEqual({ ...INITIAL_STATE, error: OUTSIDE_ZARAGOZA_MESSAGE });
  });

  it('rejects the same place as origin and destination', () => {
    const nearby = { lat: PLAZA_ESPANA.lat + 0.0001, lng: PLAZA_ESPANA.lng, label: 'Al lado' };

    expect(run([answer(nearby)], answered(PLAZA_ESPANA))).toMatchObject({
      step: 'destination',
      error: SAME_DESTINATION_MESSAGE,
    });
    const summary = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'any', false, false);
    expect(run([{ type: 'edit', step: 'origin' }, answer(PARQUE_GRANDE)], summary)).toMatchObject({
      step: 'origin',
      error: SAME_ORIGIN_MESSAGE,
    });
  });

  it('takes two results with the same name and close as the same place, not far ones', () => {
    const square = { lat: 41.6505, lng: -0.8795, label: 'Plaza de España, Zaragoza, España' };
    const itsStop = { lat: 41.6515, lng: -0.8785, label: 'Plaza de España, Zaragoza, España' };
    const farEnd = { lat: 41.6505, lng: -0.8695, label: 'Plaza de España, Zaragoza, España' };
    const nextDoor = { lat: 41.6515, lng: -0.8785, label: 'Calle del Coso, Zaragoza' };

    expect(isSamePlace(square, itsStop)).toBe(true);
    expect(isSamePlace(square, { ...itsStop, label: 'plaza de espana, zaragoza, espana' })).toBe(
      true
    );
    expect(isSamePlace(square, farEnd)).toBe(false);
    expect(isSamePlace(square, nextDoor)).toBe(false);
    expect(run([answer(itsStop)], answered(square)).error).toBe(SAME_DESTINATION_MESSAGE);
  });

  it('rejects answers that are not among the options', () => {
    const atSunShade = answered(PLAZA_ESPANA, PARQUE_GRANDE);

    expect(validateAnswer('sunShade', 'rain', atSunShade.answers)).toBe(
      'Elige una de las respuestas.'
    );
    expect(validateAnswer('extraMinutes', 7, atSunShade.answers)).toBe(
      'Elige una de las respuestas.'
    );
    expect(validateAnswer('origin', null, INITIAL_STATE.answers)).toBe(
      'Elige un sitio para seguir.'
    );
  });

  it('keeps the answers after an error and clears it with the next answer', () => {
    const failed = run(
      [{ type: 'fail', message: 'No he podido saber dónde estás.' }],
      answered(PLAZA_ESPANA)
    );

    expect(failed).toMatchObject({ step: 'destination', error: 'No he podido saber dónde estás.' });
    expect(failed.answers.origin).toBe(PLAZA_ESPANA);
    expect(run([answer(PARQUE_GRANDE)], failed).error).toBe('');
    expect(run([{ type: 'clearError' }], failed).error).toBe('');
  });

  it('changes an answer from the result without moving, only to a valid value', () => {
    const summary = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'sun', false, true, 5);

    const changed = run([{ type: 'set', step: 'extraMinutes', value: 10 }], summary);

    expect(changed).toMatchObject({ step: 'summary', answers: { extraMinutes: 10 } });
    expect(run([{ type: 'set', step: 'extraMinutes', value: 7 }], summary)).toBe(summary);
  });

  it('starts again on reset', () => {
    expect(run([{ type: 'reset' }], answered(PLAZA_ESPANA, PARQUE_GRANDE))).toBe(INITIAL_STATE);
  });

  it('says every answer in words for the summary', () => {
    const { answers } = answered(HERE, PARQUE_GRANDE, 'sun', false, true, 10);

    expect(summaryItems(answers)).toEqual([
      { step: 'origin', label: 'Sales desde', text: 'Donde estás ahora' },
      { step: 'destination', label: 'Vas a', text: 'Parque Grande' },
      { step: 'sunShade', label: 'Prefieres', text: 'Ir al sol' },
      { step: 'avoidWind', label: 'Viento', text: 'Me da igual' },
      { step: 'preferParks', label: 'Parques', text: 'Sí, por parques' },
      { step: 'extraMinutes', label: 'Andar más', text: 'Hasta 10 minutos' },
    ]);
    expect(answerText('extraMinutes', 0)).toBe('Nada más que la más rápida');
    expect(answerText('destination', { lat: 41.6, lng: -0.9 })).toBe('41.60000, -0.90000');
  });

  it('turns the answers into the route of PBI-18, keeping the user minutes without preferences', () => {
    const withMinutes = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'shade', true, false, 2);
    const withoutMinutes = answered(PLAZA_ESPANA, PARQUE_GRANDE, 'any', false, false);

    expect(routeRequest(withMinutes.answers, 10)).toEqual({
      origin: PLAZA_ESPANA,
      destination: PARQUE_GRANDE,
      preferences: { sunShade: 'shade', avoidWind: true, preferParks: false, extraMinutes: 2 },
    });
    expect(routeRequest(withoutMinutes.answers, 10).preferences.extraMinutes).toBe(10);
  });

  it('recommends shade, sun or avoiding the wind with the weather of today, never «Me da igual»', () => {
    const weather = { status: 'available', answers: { sunShade: 'shade', avoidWind: true } };

    expect(recommendedAnswer('sunShade', weather)).toBe('shade');
    expect(recommendedAnswer('avoidWind', weather)).toBe(true);
    expect(recommendedAnswer('preferParks', weather)).toBeUndefined();
    const mild = { status: 'available', answers: { sunShade: 'any', avoidWind: false } };
    expect(recommendedAnswer('sunShade', mild)).toBeUndefined();
    expect(recommendedAnswer('avoidWind', mild)).toBeUndefined();
    expect(recommendedAnswer('sunShade', { status: 'unavailable', answers: null })).toBeUndefined();
    expect(recommendedAnswer('sunShade', null)).toBeUndefined();
  });

  it('tells the temperature and the wind, cold, heat or strong only when recommended', () => {
    const now = {
      temperature: 31.4,
      temperatureUnit: '°C',
      windSpeed: 42.6,
      windSpeedUnit: 'km/h',
    };

    expect(weatherLead('sunShade', now, 'shade')).toBe('Hoy hace calor, 31 °C.');
    expect(weatherLead('sunShade', { ...now, temperature: 6 }, 'sun')).toBe('Hoy hace frío, 6 °C.');
    expect(weatherLead('sunShade', { ...now, temperature: 18 }, 'any')).toBe('Ahora hay 18 °C.');
    expect(weatherLead('avoidWind', now, true)).toBe('Hoy sopla viento fuerte, a 43 km/h.');
    expect(weatherLead('avoidWind', now, false)).toBe('Ahora el viento sopla a 43 km/h.');
    expect(weatherLead('preferParks', now, undefined)).toBe('');
    expect(weatherLead('sunShade', null, 'sun')).toBe('');
  });
});
