import { Icon } from '../../components/ui/Icon.jsx';
import { explanationReasons, suggestionText } from '../route-comparison/explanationTexts.js';
import { noBetterText } from '../route-comparison/RouteResult.jsx';

// The icon of each reason, as in the result of the panel (PBI-19); sun or shade take what was asked.
const REASON_ICONS = { wind: 'wind', parks: 'vegetation' };

const minutesWord = (minutes) => (minutes === 1 ? 'minuto' : 'minutos');

// Whole minutes rounded up, as the panel (formatRouteDuration), so both say the same.
function durationTitle(seconds) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `${minutes} ${minutesWord(minutes)} andando`;
}

// How it compares with the fastest route, in whole minutes as the sketch says it.
function extraText(comparison, isAlternative) {
  if (!isAlternative) return 'Es el camino más rápido.';
  const extra = comparison.additionalDurationSeconds;
  if (!(extra > 0)) return 'Tarda lo mismo que el camino más rápido.';
  if (extra < 60) return 'Menos de un minuto más que el camino más rápido.';
  const minutes = Math.ceil(extra / 60);
  return `Solo ${minutes} ${minutesWord(minutes)} más que el camino más rápido.`;
}

/**
 * «Tu ruta está lista» (PBI-22, #210): the route calculated with the answers, already on the map,
 * with its minutes and why it suits them, in the sentences of PBI-19, which only say what was
 * measured. Without a better route it says why and offers the suggested change. From here the user
 * starts walking (only on phones and tablets, as «Iniciar ruta»), changes an answer, sees every detail
 * in the panel or leaves; the route stays in any case.
 */
export function GuidedResult({
  comparison,
  isSearching = false,
  errorMessage = '',
  onStart,
  onChangeAnswers,
  onTrySuggestion,
  onShowDetails,
  onClose,
  // The minutes of the route get the focus when it is ready, so a screen reader says them.
  titleRef = null,
}) {
  const isAlternative = comparison?.status === 'selected' && Boolean(comparison.shaded);
  const route = isAlternative ? comparison.shaded : comparison?.fastest;
  const sunShade = comparison?.preferences?.sunShade;
  const reasons = isAlternative
    ? explanationReasons(comparison, '«Tu ruta»').filter((reason) => reason.key !== 'time')
    : [];
  const suggestion = comparison?.explanation?.suggestion;

  return (
    <section className="guided-result" aria-labelledby="guided-result-title">
      <header className="guided-result-header">
        <h2 id="guided-result-title">Tu ruta está lista</h2>
        <button type="button" className="secondary-button guided-exit" onClick={onClose}>
          Salir
        </button>
      </header>
      <div className="guided-result-body" aria-live="polite">
        {isSearching && <p className="guided-note">Buscando tu ruta…</p>}
        {!isSearching && errorMessage && (
          <p className="form-message form-message-error" role="alert">
            {errorMessage}
          </p>
        )}
        {!isSearching && route && (
          <>
            <h3 ref={titleRef} tabIndex={-1} className="guided-result-title">
              {durationTitle(route.duration)}
            </h3>
            <p className="guided-result-extra">{extraText(comparison, isAlternative)}</p>
            {reasons.length > 0 && (
              <ul className="guided-reasons" aria-label="Por qué es tu ruta">
                {reasons.map((reason) => (
                  <li key={reason.key}>
                    <span className="guided-reason-icon" aria-hidden="true">
                      <Icon kind={REASON_ICONS[reason.key] ?? sunShade} />
                    </span>
                    <p>{reason.text}</p>
                  </li>
                ))}
              </ul>
            )}
            {!isAlternative && comparison.status !== 'fastest_only' && (
              <div className="guided-no-better">
                <p>{noBetterText(comparison)}</p>
                {suggestion?.kind === 'more_minutes' ? (
                  <button
                    type="button"
                    className="guided-option guided-try"
                    onClick={() => onTrySuggestion(suggestion.minutes)}
                  >
                    Probar con +{suggestion.minutes} min
                  </button>
                ) : (
                  suggestionText(suggestion) && <p>{suggestionText(suggestion)}</p>
                )}
              </div>
            )}
            {comparison.status === 'fastest_only' && (
              <p className="guided-note">{noBetterText(comparison)}</p>
            )}
          </>
        )}
      </div>
      <div className="guided-result-actions">
        {route && !isSearching && (
          <button type="button" className="route-submit guided-start" onClick={onStart}>
            Empezar a caminar
          </button>
        )}
        <button type="button" className="secondary-button guided-change" onClick={onChangeAnswers}>
          Cambiar alguna respuesta
        </button>
        {route && !isSearching && (
          <button type="button" className="guided-link" onClick={onShowDetails}>
            Ver más detalles
          </button>
        )}
      </div>
    </section>
  );
}
