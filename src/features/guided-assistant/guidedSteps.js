import { DEVICE_SOURCE } from '../route-search/useDeviceLocation.js';
import { isInsideZaragoza, OUTSIDE_ZARAGOZA_MESSAGE } from '../map/zaragozaArea.js';
import { hasPreference, MINUTE_CHOICES } from '../route-preferences/preferenceTexts.js';

/*
 * The guided route assistant (PBI-22): a fixed conversation, without AI, that asks one question at a
 * time in plain words. The questions and their values are those of the simple preferences of PBI-18
 * (ADR-036), so the route is calculated exactly as from the panel. The answers are a draft: nothing in
 * the app changes until the user confirms the summary, so going back or leaving keeps the route and
 * the preferences there were.
 */

export const WELCOME_TEXT =
  '¡Hola! Te ayudo a encontrar un camino cómodo para ir andando. Te haré unas preguntas sencillas ' +
  'y puedes volver atrás o salir cuando quieras.';

export const STEPS = [
  'origin',
  'destination',
  'sunShade',
  'avoidWind',
  'preferParks',
  'extraMinutes',
];
const PREFERENCE_STEPS = ['sunShade', 'avoidWind', 'preferParks'];

const minutesLabel = (minutes) => (minutes === 0 ? 'Nada más' : `${minutes} min`);

export const QUESTIONS = {
  origin: { prompt: '¿Desde dónde sales?', summaryLabel: 'Sales desde' },
  destination: { prompt: '¿A dónde quieres ir?', summaryLabel: 'Vas a' },
  sunShade: {
    prompt: '¿Prefieres ir a la sombra o al sol?',
    summaryLabel: 'Prefieres',
    options: [
      { value: 'shade', label: 'A la sombra', icon: 'shade', summary: 'Ir a la sombra' },
      { value: 'sun', label: 'Al sol', icon: 'sun', summary: 'Ir al sol' },
      { value: 'any', label: 'Me da igual', icon: null, summary: 'Me da igual' },
    ],
  },
  avoidWind: {
    prompt: '¿Quieres evitar el viento?',
    summaryLabel: 'Viento',
    options: [
      { value: true, label: 'Sí, evitar el viento', icon: 'wind', summary: 'Evitar el viento' },
      { value: false, label: 'Me da igual', icon: null, summary: 'Me da igual' },
    ],
  },
  preferParks: {
    prompt: '¿Quieres pasar por parques y zonas verdes?',
    summaryLabel: 'Parques',
    options: [
      { value: true, label: 'Sí, por parques', icon: 'vegetation', summary: 'Sí, por parques' },
      { value: false, label: 'Me da igual', icon: null, summary: 'Me da igual' },
    ],
  },
  extraMinutes: {
    prompt: '¿Cuántos minutos más andarías para ir más cómodo?',
    summaryLabel: 'Andar más',
    options: MINUTE_CHOICES.map((minutes) => ({
      value: minutes,
      label: minutesLabel(minutes),
      icon: null,
      summary: minutes === 0 ? 'Nada más que la más rápida' : `Hasta ${minutes} minutos`,
    })),
  },
};

export const SAME_DESTINATION_MESSAGE =
  'Ese es el mismo sitio desde el que sales. Elige otro destino.';
export const SAME_ORIGIN_MESSAGE = 'Ese es el mismo sitio al que vas. Elige otro punto de salida.';
const NO_PLACE_MESSAGE = 'Elige un sitio para seguir.';
const NO_OPTION_MESSAGE = 'Elige una de las respuestas.';

// Closer than this, two points are the same place: there is no route to walk between them.
const SAME_PLACE_METRES = 20;
// The place search gives several points with the same name for one place (a big square has an entry
// for the square, its stops…): with the same name and this close, they are the same place too. Far
// apart they may be two ends of a long street.
const SAME_NAME_METRES = 300;
const EARTH_RADIUS_METRES = 6371000;

const normalizedName = (point) =>
  (point.label ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

function distanceMetres(a, b) {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng) * Math.cos(toRadians((a.lat + b.lat) / 2));
  return EARTH_RADIUS_METRES * Math.hypot(dLat, dLng);
}

export function isSamePlace(a, b) {
  const distance = distanceMetres(a, b);
  if (distance < SAME_PLACE_METRES) return true;
  const name = normalizedName(a);
  return Boolean(name) && name === normalizedName(b) && distance < SAME_NAME_METRES;
}

export const INITIAL_ANSWERS = Object.freeze({
  origin: null,
  destination: null,
  sunShade: null,
  avoidWind: null,
  preferParks: null,
  extraMinutes: null,
});

export const INITIAL_STATE = Object.freeze({
  step: 'origin',
  answers: INITIAL_ANSWERS,
  // Changing one answer from the summary: after it, back to the summary.
  editing: false,
  error: '',
});

/**
 * The minutes are only asked with some preference: with every answer indifferent the fastest route is
 * calculated (PBI-18). Until the three preferences are answered they count as asked.
 */
export function asksMinutes(answers) {
  if (PREFERENCE_STEPS.some((step) => answers[step] === null)) return true;
  return hasPreference(answers);
}

export function stepsFor(answers) {
  return asksMinutes(answers) ? STEPS : STEPS.filter((step) => step !== 'extraMinutes');
}

/** The reason an answer cannot be accepted, in plain words, or null. */
export function validateAnswer(step, value, answers) {
  if (step === 'origin' || step === 'destination') {
    if (!value || !Number.isFinite(value.lat) || !Number.isFinite(value.lng)) {
      return NO_PLACE_MESSAGE;
    }
    if (!isInsideZaragoza(value)) return OUTSIDE_ZARAGOZA_MESSAGE;
    const other = answers[step === 'origin' ? 'destination' : 'origin'];
    if (other && isSamePlace(value, other)) {
      return step === 'destination' ? SAME_DESTINATION_MESSAGE : SAME_ORIGIN_MESSAGE;
    }
    return null;
  }
  const question = QUESTIONS[step];
  return question?.options.some((option) => option.value === value) ? null : NO_OPTION_MESSAGE;
}

// After an answer: the next question or, from the summary, back to it. A preference changed from the
// summary may make the minutes necessary: then they are asked before going back.
function stepAfter(step, answers, editing) {
  const steps = stepsFor(answers);
  const minutesMissing = steps.includes('extraMinutes') && answers.extraMinutes === null;
  if (editing) return minutesMissing && step !== 'extraMinutes' ? 'extraMinutes' : 'summary';
  return steps[steps.indexOf(step) + 1] ?? 'summary';
}

function stepBefore(step, answers) {
  const steps = stepsFor(answers);
  if (step === 'summary') return steps.at(-1);
  return steps[Math.max(0, steps.indexOf(step) - 1)];
}

/**
 * The conversation as a reducer: `answer`, `back`, `edit` (from the summary), `name` (the name of a
 * point chosen on the map, when it arrives), `set` (an answer changed from the result, e.g. «Probar
 * con +10 min», without moving), `fail` (an error found outside, e.g. the GPS), `clearError` and
 * `reset`. Every answer is validated before it is kept, and
 * an error never removes the answers already given.
 */
export function guidedReducer(state, action) {
  switch (action.type) {
    case 'answer': {
      if (state.step === 'summary') return state;
      const error = validateAnswer(state.step, action.value, state.answers);
      if (error) return { ...state, error };
      const answers = { ...state.answers, [state.step]: action.value };
      const step = stepAfter(state.step, answers, state.editing);
      return { step, answers, editing: state.editing && step !== 'summary', error: '' };
    }
    case 'back':
      // Changing an answer from the summary, "back" leaves it as it was.
      if (state.editing) return { ...state, step: 'summary', editing: false, error: '' };
      return { ...state, step: stepBefore(state.step, state.answers), error: '' };
    case 'edit':
      if (state.step !== 'summary' || !stepsFor(state.answers).includes(action.step)) return state;
      return { ...state, step: action.step, editing: true, error: '' };
    case 'name':
      // Only if that point is still the answer: the user may have changed it meanwhile.
      if (state.answers[action.step] !== action.point) return state;
      return {
        ...state,
        answers: { ...state.answers, [action.step]: { ...action.point, label: action.label } },
      };
    case 'set':
      if (validateAnswer(action.step, action.value, state.answers)) return state;
      return { ...state, answers: { ...state.answers, [action.step]: action.value } };
    case 'fail':
      return { ...state, error: action.message };
    case 'clearError':
      return { ...state, error: '' };
    case 'reset':
      return INITIAL_STATE;
    default:
      return state;
  }
}

/** "Pregunta N de M", or done in the summary. */
export function progressOf({ step, answers }) {
  const total = stepsFor(answers).length;
  if (step === 'summary') return { done: true, current: total, total };
  return { done: false, current: stepsFor(answers).indexOf(step) + 1, total };
}

export const isComplete = (answers) => stepsFor(answers).every((step) => answers[step] !== null);

const placeText = (point) =>
  point.source === DEVICE_SOURCE
    ? 'Donde estás ahora'
    : point.label || `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;

/** The answer to one question in words, for the conversation and the summary. */
export function answerText(step, value) {
  if (value === null || value === undefined) return '';
  if (step === 'origin' || step === 'destination') return placeText(value);
  return QUESTIONS[step].options.find((option) => option.value === value)?.summary ?? '';
}

/** The rows of the summary: what was asked, the answer and the question to change it. */
export function summaryItems(answers) {
  return stepsFor(answers).map((step) => ({
    step,
    label: QUESTIONS[step].summaryLabel,
    text: answerText(step, answers[step]),
  }));
}

/**
 * What the confirmed answers calculate: the points and the preferences of PBI-18. Without minutes
 * (every answer indifferent) the user's own minutes are kept, so that the account does not lose them.
 */
export function routeRequest(answers, currentMinutes) {
  const { origin, destination, sunShade, avoidWind, preferParks, extraMinutes } = answers;
  return {
    origin,
    destination,
    preferences: {
      sunShade,
      avoidWind,
      preferParks,
      extraMinutes: extraMinutes ?? currentMinutes,
    },
  };
}

/**
 * The answer the weather of today recommends (PBI-21): shade, sun or avoiding the wind, never the
 * parks nor the minutes. «Me da igual» is not recommended: with mild weather nothing is. Without
 * weather there is no recommendation.
 */
export function recommendedAnswer(step, suggestion) {
  if (suggestion?.status !== 'available' || !suggestion.answers) return undefined;
  if (step !== 'sunShade' && step !== 'avoidWind') return undefined;
  const answer = suggestion.answers[step];
  return answer === 'any' || answer === false ? undefined : answer;
}

/**
 * The weather of now before the questions it matters to, so that the user knows it when answering
 * ("Hoy hace frío, 6 °C."). Cold, heat or strong wind are only said when «Según el tiempo de hoy»
 * (PBI-21, ADR-029) recommends for them; otherwise only the figure. Without weather, nothing.
 */
export function weatherLead(step, weather, recommended) {
  if (step === 'sunShade' && Number.isFinite(weather?.temperature)) {
    const degrees = `${Math.round(weather.temperature)} ${weather.temperatureUnit || '°C'}`;
    if (recommended === 'sun') return `Hoy hace frío, ${degrees}.`;
    if (recommended === 'shade') return `Hoy hace calor, ${degrees}.`;
    return `Ahora hay ${degrees}.`;
  }
  if (step === 'avoidWind' && Number.isFinite(weather?.windSpeed)) {
    const speed = `${Math.round(weather.windSpeed)} ${weather.windSpeedUnit || 'km/h'}`;
    return recommended === true
      ? `Hoy sopla viento fuerte, a ${speed}.`
      : `Ahora el viento sopla a ${speed}.`;
  }
  return '';
}
