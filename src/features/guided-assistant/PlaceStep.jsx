import { useEffect, useRef, useState } from 'react';

import { isInsideZaragoza, OUTSIDE_ZARAGOZA_MESSAGE } from '../map/zaragozaArea.js';
import { DEVICE_SOURCE, useDeviceLocation } from '../route-search/useDeviceLocation.js';
import { usePlaceAutocomplete } from '../route-search/usePlaceAutocomplete.js';

const MIN_SEARCH_LENGTH = 3;
const MAX_RECENT_PLACES = 4;
export const LOCATION_FAILED_MESSAGE = 'No he podido saber dónde estás.';
export const NOT_FOUND_MESSAGE =
  'No encuentro ese sitio. Prueba a escribirlo de otra forma o señálalo en el mapa.';

const samePlace = (a, b) => a && b && a.lat === b.lat && a.lng === b.lng;

function GpsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 1 1 13 0c0 4.9-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
}

/**
 * «Escribir el nombre del sitio»: the same place search as the panel (PBI-1) and the recent places
 * (#180), with big text and buttons. The place of the other question is not offered.
 */
function PlaceSearch({ step, otherPoint, recentPlaces, onAnswer, onCancel }) {
  const [text, setText] = useState('');
  const inputRef = useRef(null);
  // The field is what the user came for: the focus goes to it.
  useEffect(() => inputRef.current?.focus(), []);
  const searching = text.trim().length >= MIN_SEARCH_LENGTH;
  const search = usePlaceAutocomplete(text, searching, `guided-${step}`);
  const recents = recentPlaces
    .filter((place) => !samePlace(place, otherPoint))
    .slice(0, MAX_RECENT_PLACES);
  const options = searching ? search.results : recents;
  const settled = searching && !search.isLoading && !search.errorMessage;

  return (
    <div className="guided-search">
      <label htmlFor="guided-place-search">Escribe el nombre del sitio</label>
      <input
        id="guided-place-search"
        type="search"
        value={text}
        autoComplete="off"
        placeholder="Por ejemplo, Plaza de España"
        ref={inputRef}
        onChange={(event) => setText(event.target.value)}
      />
      <div aria-live="polite">
        {searching && search.isLoading && <p className="guided-note">Buscando…</p>}
        {search.errorMessage && searching && (
          <p className="form-message form-message-error">{search.errorMessage}</p>
        )}
        {settled && options.length === 0 && (
          <p className="form-message form-message-error">{NOT_FOUND_MESSAGE}</p>
        )}
      </div>
      {!searching && options.length > 0 && <p className="guided-note">Sitios que has usado:</p>}
      {options.length > 0 && (
        <ul className="guided-places">
          {options.map((place) => (
            <li key={place.id ?? `${place.lat},${place.lng}`}>
              <button
                type="button"
                className="guided-place"
                onClick={() =>
                  onAnswer({
                    lat: place.lat,
                    lng: place.lng,
                    label: place.label,
                    source: searching ? 'search' : 'recent',
                  })
                }
              >
                {place.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="guided-link" onClick={onCancel}>
        Elegir de otra forma
      </button>
    </div>
  );
}

/**
 * The origin or the destination (PBI-22, #208): from where the user is now, by its name or on the map,
 * reusing the location of the device, the place search and the tap on the map of the panel. Only one
 * of the two questions can be "where I am now".
 */
export function PlaceStep({ step, answers, recentPlaces = [], onAnswer, onPickOnMap }) {
  const [isSearching, setIsSearching] = useState(false);
  const otherPoint = answers[step === 'origin' ? 'destination' : 'origin'];
  const { geolocation, requestCurrentLocation, clearGeolocationMessage } = useDeviceLocation({
    onLocated: (_pointType, point) => onAnswer(point),
    validatePoint: (point) => (isInsideZaragoza(point) ? null : OUTSIDE_ZARAGOZA_MESSAGE),
  });
  const isLocating = geolocation.status === 'loading';
  const offersLocation = otherPoint?.source !== DEVICE_SOURCE;

  if (isSearching) {
    return (
      <PlaceSearch
        step={step}
        otherPoint={otherPoint}
        recentPlaces={recentPlaces}
        onAnswer={onAnswer}
        onCancel={() => setIsSearching(false)}
      />
    );
  }

  return (
    <>
      <div className="guided-options guided-options-places">
        {offersLocation && (
          <button
            type="button"
            className="guided-option"
            disabled={isLocating}
            onClick={() => requestCurrentLocation(step)}
          >
            <GpsIcon />
            {step === 'origin' ? 'Desde donde estoy ahora' : 'Donde estoy ahora'}
          </button>
        )}
        <button
          type="button"
          className="guided-option"
          onClick={() => {
            clearGeolocationMessage();
            setIsSearching(true);
          }}
        >
          <SearchIcon />
          Escribir el nombre del sitio
        </button>
        <button
          type="button"
          className="guided-option"
          onClick={() => {
            clearGeolocationMessage();
            onPickOnMap();
          }}
        >
          <PinIcon />
          Señalarlo en el mapa
        </button>
      </div>
      <div aria-live="polite">
        {isLocating && (
          <p className="guided-note">
            Buscando dónde estás…{' '}
            <button type="button" className="guided-link" onClick={clearGeolocationMessage}>
              Cancelar
            </button>
          </p>
        )}
        {geolocation.errorMessage && (
          <p className="form-message form-message-error" role="alert">
            {LOCATION_FAILED_MESSAGE} {geolocation.errorMessage} Puedes escribir el nombre del sitio
            o señalarlo en el mapa.
          </p>
        )}
      </div>
    </>
  );
}
