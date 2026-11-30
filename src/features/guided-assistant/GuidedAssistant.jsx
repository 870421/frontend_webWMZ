import { useEffect, useRef } from 'react';

import { Icon } from '../../components/ui/Icon.jsx';
import { answerText, QUESTIONS, stepsFor, WELCOME_TEXT } from './guidedSteps.js';
import { GuidedResult } from './GuidedResult.jsx';
import { PlaceStep } from './PlaceStep.jsx';

const PLACE_STEPS = ['origin', 'destination'];
const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

// Tab and Shift+Tab go round the controls of the assistant (the answers, «Volver…» and «Salir del
// asistente») and never to the page behind it, as in any modal window.
function keepFocusInside(event, container) {
  const focusables = [...container.querySelectorAll(FOCUSABLE)];
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables.at(-1);
  const { activeElement } = document;
  const outside = !container.contains(activeElement);
  if (event.shiftKey && (outside || activeElement === first)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (outside || activeElement === last)) {
    event.preventDefault();
    first.focus();
  }
}
const SUMMARY_ICONS = {
  sunShade: 'sun',
  avoidWind: 'wind',
  preferParks: 'vegetation',
  extraMinutes: 'time',
};

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 5h14v10H9l-4 4V5Z" />
      <path d="M9 9h6M9 12h4" />
    </svg>
  );
}

function Progress({ progress }) {
  const label = progress.done ? 'Todo listo' : `Pregunta ${progress.current} de ${progress.total}`;
  return (
    <div className="guided-progress">
      <p>{label}</p>
      <ol aria-hidden="true">
        {Array.from({ length: progress.total }, (_, index) => (
          <li key={index} className={index < progress.current ? 'is-done' : ''} />
        ))}
      </ol>
    </div>
  );
}

// The questions already answered, as a conversation: the question and, on the right, the answer.
function Conversation({ step, answers }) {
  const steps = stepsFor(answers);
  const current = step === 'summary' ? steps.length : steps.indexOf(step);
  const answered = steps.slice(0, current).filter((name) => answers[name] !== null);
  return (
    <ol className="guided-conversation" aria-label="Lo que me has contestado">
      {step === 'origin' && (
        <li className="guided-bubble guided-bubble-assistant">{WELCOME_TEXT}</li>
      )}
      {answered.map((name) => (
        <li key={name} className="guided-exchange">
          <p className="guided-bubble guided-bubble-assistant">{QUESTIONS[name].prompt}</p>
          <p className="guided-bubble guided-bubble-user">{answerText(name, answers[name])}</p>
        </li>
      ))}
    </ol>
  );
}

function OptionButtons({ step, answers, recommended, onAnswer }) {
  return (
    <div className="guided-options">
      {QUESTIONS[step].options.map((option) => {
        const isRecommended = recommended !== undefined && option.value === recommended;
        return (
          <button
            key={String(option.value)}
            type="button"
            className={`guided-option ${isRecommended ? 'is-recommended' : ''}`}
            aria-pressed={answers[step] === option.value}
            onClick={() => onAnswer(option.value)}
          >
            {option.icon && <Icon kind={option.icon} />}
            <span>{option.label}</span>
            {isRecommended && <small>Recomendado con el tiempo de hoy</small>}
          </button>
        );
      })}
    </div>
  );
}

function Summary({ items, canConfirm, isConfirming, onEdit, onConfirm }) {
  return (
    <div className="guided-summary">
      <ul>
        {items.map((item) => (
          <li key={item.step} className={`guided-summary-item guided-summary-${item.step}`}>
            <span className="guided-summary-icon" aria-hidden="true">
              {SUMMARY_ICONS[item.step] ? <Icon kind={SUMMARY_ICONS[item.step]} /> : <span />}
            </span>
            <span className="guided-summary-text">
              <small>{item.label}</small>
              <strong>{item.text}</strong>
            </span>
            <button
              type="button"
              className="guided-link"
              aria-label={`Cambiar «${item.label}»`}
              onClick={() => onEdit(item.step)}
            >
              Cambiar
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="route-submit guided-confirm"
        disabled={!canConfirm || isConfirming}
        onClick={onConfirm}
      >
        {isConfirming ? 'Buscando tu ruta…' : 'Buscar mi ruta'}
      </button>
      <p className="guided-note">
        Te enseñaré el camino en el mapa y te explicaré por qué es el mejor.
      </p>
    </div>
  );
}

/**
 * The guided route assistant (PBI-22, #207): one question at a time, with big buttons, for people with
 * little experience of apps. It covers the screen, as in the sketches; to point at a place it steps
 * aside and leaves a notice over the map. Escape or «Salir del asistente» leave it without changing
 * anything: the answers are a draft until «Buscar mi ruta» (useGuidedAssistant).
 */
export function GuidedAssistant({
  assistant,
  recentPlaces = [],
  onConfirm = () => {},
  isConfirming = false,
  // «Tu ruta está lista» (#210): the comparison on the map and what can be done with it.
  result = null,
  resultError = '',
  onStart = () => {},
  onTrySuggestion = () => {},
  onShowDetails = () => {},
}) {
  const questionRef = useRef(null);
  const dialogRef = useRef(null);
  const resultRef = useRef(null);
  const { isOpen, step, answers, isPickingOnMap, showsResult, close } = assistant;

  // On leaving, the focus goes back to whatever opened the assistant. In the app its button is drawn
  // again (the route panel is hidden while the assistant is open): then the new one.
  useEffect(() => {
    if (!isOpen) return undefined;
    const opener = document.activeElement;
    return () => {
      // The button was already gone when the assistant opened (the focus was on the body) or now.
      const usable = opener && opener !== document.body && opener.isConnected;
      const target = usable ? opener : document.querySelector('[data-guided-open]');
      target?.focus?.();
    };
  }, [isOpen]);

  // Each new question gets the focus, so that a screen reader reads it and the keyboard starts there.
  useEffect(() => {
    if (isOpen && !isPickingOnMap && !showsResult) questionRef.current?.focus();
  }, [isOpen, isPickingOnMap, showsResult, step]);

  // The minutes of the route get the focus when they are ready, also after «Probar con +N min».
  useEffect(() => {
    if (isOpen && showsResult && !isConfirming) resultRef.current?.focus();
  }, [isOpen, showsResult, isConfirming, result]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Tab' && dialogRef.current) keepFocusInside(event, dialogRef.current);
      if (event.key !== 'Escape') return;
      if (isPickingOnMap) assistant.stopPickingOnMap();
      else close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isPickingOnMap, close, assistant]);

  if (!isOpen) return null;

  if (showsResult) {
    return (
      <GuidedResult
        comparison={result}
        isSearching={isConfirming}
        errorMessage={resultError}
        titleRef={resultRef}
        onStart={onStart}
        onChangeAnswers={assistant.changeAnswers}
        onTrySuggestion={onTrySuggestion}
        onShowDetails={onShowDetails}
        onClose={close}
      />
    );
  }

  const pointName = step === 'origin' ? 'desde el que sales' : 'al que quieres ir';
  if (isPickingOnMap) {
    return (
      <div className="guided-map-notice" role="status">
        <p>Toca en el mapa el sitio {pointName}.</p>
        {assistant.error && <p className="form-message form-message-error">{assistant.error}</p>}
        <button type="button" className="secondary-button" onClick={assistant.stopPickingOnMap}>
          Volver
        </button>
      </div>
    );
  }

  const isSummary = step === 'summary';
  const title = isSummary
    ? 'Esto es lo que me has dicho:'
    : [assistant.weatherLead, QUESTIONS[step].prompt].filter(Boolean).join(' ');
  const showsBack = isSummary || step !== 'origin' || assistant.editing;

  return (
    <div
      ref={dialogRef}
      className="guided-assistant"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guided-assistant-title"
    >
      <header className="guided-header">
        <span className="guided-logo" aria-hidden="true">
          <ChatIcon />
        </span>
        <h2 id="guided-assistant-title">Te ayudo paso a paso</h2>
        <Progress progress={assistant.progress} />
        <button type="button" className="secondary-button guided-exit" onClick={close}>
          Salir del asistente
        </button>
      </header>
      <div className="guided-body">
        {!isSummary && <Conversation step={step} answers={answers} />}
        <h3
          ref={questionRef}
          tabIndex={-1}
          className={isSummary ? 'guided-title' : 'guided-question'}
        >
          {title}
        </h3>
        {assistant.error && (
          <p className="form-message form-message-error" role="alert">
            {assistant.error}
          </p>
        )}
        {isSummary && (
          <Summary
            items={assistant.summary}
            canConfirm={assistant.canConfirm}
            isConfirming={isConfirming}
            onEdit={assistant.edit}
            onConfirm={onConfirm}
          />
        )}
        {PLACE_STEPS.includes(step) && (
          <PlaceStep
            key={step}
            step={step}
            answers={answers}
            recentPlaces={recentPlaces}
            onAnswer={assistant.answer}
            onPickOnMap={assistant.pickOnMap}
          />
        )}
        {!isSummary && !PLACE_STEPS.includes(step) && (
          <OptionButtons
            step={step}
            answers={answers}
            recommended={assistant.recommended}
            onAnswer={assistant.answer}
          />
        )}
        {showsBack && (
          <button type="button" className="guided-link guided-back" onClick={assistant.back}>
            {assistant.editing ? 'Volver al resumen' : 'Volver a la pregunta anterior'}
          </button>
        )}
      </div>
    </div>
  );
}
