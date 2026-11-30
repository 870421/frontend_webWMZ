import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { getWeatherSuggestion } from '../../services/api/routePreferencesApi.js';
import { getCurrentWeather } from '../../services/api/weatherApi.js';
import {
  guidedReducer,
  INITIAL_STATE,
  isComplete,
  progressOf,
  recommendedAnswer,
  routeRequest,
  summaryItems,
  validateAnswer,
  weatherLead,
} from './guidedSteps.js';

const valueOf = (result) => (result.status === 'fulfilled' ? result.value : null);

/**
 * The state of the guided assistant (PBI-22). Opening it starts a new conversation and asks the
 * weather of now (PBI-17), told before the questions it matters to, and what «Según el tiempo de hoy»
 * recommends (PBI-21). Either may fail: the questions are the same without them. Leaving it forgets
 * the draft; nothing else changes.
 */
export function useGuidedAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const [state, dispatch] = useReducer(guidedReducer, INITIAL_STATE);
  const [weather, setWeather] = useState({ current: null, suggestion: null });
  // «Señalarlo en el mapa»: the assistant steps aside and the next tap on the map is the answer.
  const [isPickingOnMap, setIsPickingOnMap] = useState(false);
  // «Tu ruta está lista»: after «Buscar mi ruta», the route on the map and why (#210).
  const [showsResult, setShowsResult] = useState(false);
  const weatherRef = useRef(null);

  const stopWeather = useCallback(() => {
    weatherRef.current?.abort();
    weatherRef.current = null;
  }, []);

  const open = useCallback(async () => {
    dispatch({ type: 'reset' });
    setWeather({ current: null, suggestion: null });
    setIsPickingOnMap(false);
    setShowsResult(false);
    setIsOpen(true);
    stopWeather();
    const controller = new AbortController();
    weatherRef.current = controller;
    const { signal } = controller;
    const [current, suggestion] = await Promise.allSettled([
      getCurrentWeather({ signal }),
      getWeatherSuggestion({ signal }),
    ]);
    if (!signal.aborted) setWeather({ current: valueOf(current), suggestion: valueOf(suggestion) });
    if (weatherRef.current === controller) weatherRef.current = null;
  }, [stopWeather]);

  const close = useCallback(() => {
    stopWeather();
    setIsOpen(false);
    setIsPickingOnMap(false);
    setShowsResult(false);
    dispatch({ type: 'reset' });
    setWeather({ current: null, suggestion: null });
  }, [stopWeather]);

  useEffect(() => stopWeather, [stopWeather]);

  const recommended = recommendedAnswer(state.step, weather.suggestion);

  // A point that is not valid (outside Zaragoza, the same as the other one) keeps the map open with
  // the reason, so that the user can tap again.
  function answer(value) {
    if (isPickingOnMap && !validateAnswer(state.step, value, state.answers)) {
      setIsPickingOnMap(false);
    }
    dispatch({ type: 'answer', value });
  }

  return {
    isOpen,
    step: state.step,
    answers: state.answers,
    editing: state.editing,
    error: state.error,
    progress: progressOf(state),
    summary: summaryItems(state.answers),
    canConfirm: state.step === 'summary' && isComplete(state.answers),
    recommended,
    weatherLead: weatherLead(state.step, weather.current, recommended),
    open,
    close,
    isPickingOnMap,
    showsResult,
    showResult: () => setShowsResult(true),
    /** «Cambiar alguna respuesta»: back to the summary, with every answer as it was. */
    changeAnswers: () => setShowsResult(false),
    /** An answer changed from the result («Probar con +10 min»), so the summary shows it. */
    setAnswer: (step, value) => dispatch({ type: 'set', step, value }),
    answer,
    back: () => {
      setIsPickingOnMap(false);
      dispatch({ type: 'back' });
    },
    pickOnMap: () => {
      dispatch({ type: 'clearError' });
      setIsPickingOnMap(true);
    },
    stopPickingOnMap: () => {
      dispatch({ type: 'clearError' });
      setIsPickingOnMap(false);
    },
    edit: (step) => dispatch({ type: 'edit', step }),
    /** The name of a point chosen on the map, which arrives after it (reverse geocoding). */
    nameAnswer: (step, point, label) => dispatch({ type: 'name', step, point, label }),
    fail: (message) => dispatch({ type: 'fail', message }),
    clearError: () => dispatch({ type: 'clearError' }),
    /** The points and preferences to calculate, once the summary is confirmed. */
    request: (currentMinutes) => routeRequest(state.answers, currentMinutes),
  };
}
