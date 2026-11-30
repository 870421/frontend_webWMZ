import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { autocompletePlaces } from '../../services/api/geocodingApi.js';
import { getWeatherSuggestion } from '../../services/api/routePreferencesApi.js';
import { getCurrentWeather } from '../../services/api/weatherApi.js';
import { GuidedAssistant } from './GuidedAssistant.jsx';
import { NOT_FOUND_MESSAGE } from './PlaceStep.jsx';
import { useGuidedAssistant } from './useGuidedAssistant.js';

jest.mock('../../services/api/geocodingApi.js', () => ({
  autocompletePlaces: jest.fn(),
  reversePlace: jest.fn(),
}));
jest.mock('../../services/api/routePreferencesApi.js', () => ({
  ...jest.requireActual('../../services/api/routePreferencesApi.js'),
  getWeatherSuggestion: jest.fn(),
}));
jest.mock('../../services/api/weatherApi.js', () => ({ getCurrentWeather: jest.fn() }));

const PARQUE_GRANDE = { id: 'pg', lat: 41.635, lng: -0.894, label: 'Parque Grande' };
const PLAZA_ESPANA = { id: 'pe', lat: 41.65, lng: -0.88, label: 'Plaza de España' };
const MAP_POINT = { lat: 41.645, lng: -0.885, source: 'map' };

// The assistant with its real state, opened from a button as in the app; the map is a button too.
function Harness({ onConfirm = jest.fn(), recentPlaces = [] }) {
  const assistant = useGuidedAssistant();
  return (
    <>
      <button type="button" onClick={assistant.open}>
        Te ayudo paso a paso
      </button>
      {assistant.isPickingOnMap && (
        <button type="button" onClick={() => assistant.answer(MAP_POINT)}>
          Tocar el mapa
        </button>
      )}
      <GuidedAssistant assistant={assistant} recentPlaces={recentPlaces} onConfirm={onConfirm} />
    </>
  );
}

const dialog = () => screen.getByRole('dialog', { name: 'Te ayudo paso a paso' });
const question = () => within(dialog()).getByRole('heading', { level: 3 });

async function open(user, props) {
  render(<Harness {...props} />);
  await user.click(screen.getByRole('button', { name: 'Te ayudo paso a paso' }));
  return dialog();
}

async function searchPlace(user, text, label) {
  await user.click(screen.getByRole('button', { name: 'Escribir el nombre del sitio' }));
  await user.type(screen.getByLabelText('Escribe el nombre del sitio'), text);
  await user.click(await screen.findByRole('button', { name: label }));
}

describe('GuidedAssistant (PBI-22)', () => {
  beforeEach(() => {
    autocompletePlaces.mockReset().mockImplementation(async (text) => ({
      results: [PARQUE_GRANDE, PLAZA_ESPANA].filter((place) =>
        place.label.toLowerCase().includes(text.toLowerCase())
      ),
    }));
    getWeatherSuggestion.mockReset().mockResolvedValue({
      status: 'available',
      answers: { sunShade: 'sun', avoidWind: false },
      message: 'Hace frío.',
    });
    getCurrentWeather.mockReset().mockResolvedValue({
      temperature: 6,
      temperatureUnit: '°C',
      windSpeed: 8,
      windSpeedUnit: 'km/h',
      windDirection: 300,
      time: '2026-11-28T11:45',
    });
  });

  it('welcomes the user and asks where they leave from, with the focus on the question', async () => {
    const user = userEvent.setup();
    await open(user);

    expect(dialog()).toHaveTextContent('¡Hola! Te ayudo a encontrar un camino cómodo');
    expect(question()).toHaveTextContent('¿Desde dónde sales?');
    expect(question()).toHaveFocus();
    expect(dialog()).toHaveTextContent('Pregunta 1 de 6');
    ['Desde donde estoy ahora', 'Escribir el nombre del sitio', 'Señalarlo en el mapa'].forEach(
      (name) => expect(within(dialog()).getByRole('button', { name })).toBeInTheDocument()
    );
    expect(screen.queryByText('Volver a la pregunta anterior')).not.toBeInTheDocument();
  });

  it('goes through every question to the summary and confirms', async () => {
    const user = userEvent.setup();
    const onConfirm = jest.fn();
    await open(user, { onConfirm });

    await searchPlace(user, 'plaza', 'Plaza de España');
    expect(question()).toHaveTextContent('¿A dónde quieres ir?');
    await searchPlace(user, 'parque', 'Parque Grande');

    // The weather of now and the answer it recommends.
    expect(question()).toHaveTextContent(
      'Hoy hace frío, 6 °C. ¿Prefieres ir a la sombra o al sol?'
    );
    expect(screen.getByRole('button', { name: /Al sol/ })).toHaveTextContent(
      'Recomendado con el tiempo de hoy'
    );
    await user.click(screen.getByRole('button', { name: /Al sol/ }));
    expect(question()).toHaveTextContent('Ahora el viento sopla a 8 km/h.');
    await user.click(screen.getByRole('button', { name: /Sí, evitar el viento/ }));
    await user.click(screen.getByRole('button', { name: 'Me da igual' }));
    await user.click(screen.getByRole('button', { name: '10 min' }));

    expect(question()).toHaveTextContent('Esto es lo que me has dicho:');
    expect(dialog()).toHaveTextContent('Todo listo');
    const summary = within(dialog())
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(summary).toEqual([
      'Sales desdePlaza de EspañaCambiar',
      'Vas aParque GrandeCambiar',
      'PrefieresIr al solCambiar',
      'VientoEvitar el vientoCambiar',
      'ParquesMe da igualCambiar',
      'Andar másHasta 10 minutosCambiar',
    ]);
    await user.click(screen.getByRole('button', { name: 'Buscar mi ruta' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('shows the previous answers as a conversation and goes back keeping them', async () => {
    const user = userEvent.setup();
    await open(user);
    await searchPlace(user, 'plaza', 'Plaza de España');
    await searchPlace(user, 'parque', 'Parque Grande');

    const conversation = screen.getByRole('list', { name: 'Lo que me has contestado' });
    expect(conversation).toHaveTextContent('¿Desde dónde sales?Plaza de España');
    expect(conversation).toHaveTextContent('¿A dónde quieres ir?Parque Grande');

    await user.click(screen.getByRole('button', { name: 'Volver a la pregunta anterior' }));
    expect(question()).toHaveTextContent('¿A dónde quieres ir?');
    expect(question()).toHaveFocus();
    expect(conversation).toHaveTextContent('Plaza de España');
  });

  it('changes one answer from the summary and comes back to it', async () => {
    const user = userEvent.setup();
    await open(user);
    await searchPlace(user, 'plaza', 'Plaza de España');
    await searchPlace(user, 'parque', 'Parque Grande');
    await user.click(screen.getByRole('button', { name: /Al sol/ }));
    await user.click(screen.getByRole('button', { name: 'Me da igual' }));
    await user.click(screen.getByRole('button', { name: 'Me da igual' }));
    await user.click(screen.getByRole('button', { name: '5 min' }));

    await user.click(screen.getByRole('button', { name: 'Cambiar «Viento»' }));
    expect(question()).toHaveTextContent('¿Quieres evitar el viento?');
    expect(screen.getByRole('button', { name: 'Me da igual' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await user.click(screen.getByRole('button', { name: /Sí, evitar el viento/ }));

    expect(question()).toHaveTextContent('Esto es lo que me has dicho:');
    expect(dialog()).toHaveTextContent('VientoEvitar el viento');
  });

  it('points at a place on the map with a notice instead of the questions', async () => {
    const user = userEvent.setup();
    await open(user);

    await user.click(screen.getByRole('button', { name: 'Señalarlo en el mapa' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Toca en el mapa el sitio desde el que sales.'
    );
    await user.click(screen.getByRole('button', { name: 'Tocar el mapa' }));

    expect(question()).toHaveTextContent('¿A dónde quieres ir?');
    expect(dialog()).toHaveTextContent('41.64500, -0.88500');
  });

  it('goes back from the map with «Volver» or Escape without an answer', async () => {
    const user = userEvent.setup();
    await open(user);

    await user.click(screen.getByRole('button', { name: 'Señalarlo en el mapa' }));
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    expect(question()).toHaveTextContent('¿Desde dónde sales?');

    await user.click(screen.getByRole('button', { name: 'Señalarlo en el mapa' }));
    await user.keyboard('{Escape}');
    expect(question()).toHaveTextContent('¿Desde dónde sales?');
  });

  it('says when a place is not found and lets the user choose another way', async () => {
    const user = userEvent.setup();
    await open(user);

    await user.click(screen.getByRole('button', { name: 'Escribir el nombre del sitio' }));
    await user.type(screen.getByLabelText('Escribe el nombre del sitio'), 'xyzzy');

    expect(await screen.findByText(NOT_FOUND_MESSAGE)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Elegir de otra forma' }));
    expect(screen.getByRole('button', { name: 'Señalarlo en el mapa' })).toBeInTheDocument();
  });

  it('offers the recent places, but not the one chosen as origin', async () => {
    const user = userEvent.setup();
    await open(user, { recentPlaces: [PLAZA_ESPANA, PARQUE_GRANDE] });

    await user.click(screen.getByRole('button', { name: 'Escribir el nombre del sitio' }));
    expect(screen.getByText('Sitios que has usado:')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Plaza de España' }));
    await user.click(screen.getByRole('button', { name: 'Escribir el nombre del sitio' }));

    expect(screen.queryByRole('button', { name: 'Plaza de España' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Parque Grande' })).toBeInTheDocument();
  });

  it('rejects the same place as destination and keeps asking for it', async () => {
    const user = userEvent.setup();
    await open(user);
    await searchPlace(user, 'plaza', 'Plaza de España');

    await searchPlace(user, 'plaza', 'Plaza de España');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Ese es el mismo sitio desde el que sales. Elige otro destino.'
    );
    expect(question()).toHaveTextContent('¿A dónde quieres ir?');
  });

  it('explains a denied location and offers the other ways', async () => {
    const user = userEvent.setup();
    const getCurrentPosition = jest.fn((success, failure) => failure({ code: 1 }));
    Object.defineProperty(global.navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    await open(user);

    await user.click(screen.getByRole('button', { name: 'Desde donde estoy ahora' }));

    expect(screen.getByRole('alert')).toHaveTextContent('No he podido saber dónde estás.');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Puedes escribir el nombre del sitio o señalarlo en el mapa.'
    );
    expect(question()).toHaveTextContent('¿Desde dónde sales?');
  });

  it('answers with the location of the device and does not offer it again', async () => {
    const user = userEvent.setup();
    const getCurrentPosition = jest.fn((success) =>
      success({ coords: { latitude: 41.65, longitude: -0.88 } })
    );
    Object.defineProperty(global.navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    await open(user);

    await user.click(screen.getByRole('button', { name: 'Desde donde estoy ahora' }));

    expect(question()).toHaveTextContent('¿A dónde quieres ir?');
    expect(dialog()).toHaveTextContent('Donde estás ahora');
    expect(screen.queryByRole('button', { name: 'Donde estoy ahora' })).not.toBeInTheDocument();
  });

  it('keeps Tab inside the assistant: its answers, «Volver…» and «Salir del asistente»', async () => {
    const user = userEvent.setup();
    await open(user);
    await searchPlace(user, 'plaza', 'Plaza de España');
    await searchPlace(user, 'parque', 'Parque Grande');
    const exit = screen.getByRole('button', { name: 'Salir del asistente' });
    const back = screen.getByRole('button', { name: 'Volver a la pregunta anterior' });

    await user.tab();
    expect(screen.getByRole('button', { name: 'A la sombra' })).toHaveFocus();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(back).toHaveFocus();
    await user.tab();
    expect(exit).toHaveFocus();
    await user.tab({ shift: true });
    expect(back).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Te ayudo paso a paso' })).not.toHaveFocus();
  });

  it('leaves with «Salir del asistente» or Escape, giving the focus back to its button', async () => {
    const user = userEvent.setup();
    await open(user);

    await user.click(screen.getByRole('button', { name: 'Salir del asistente' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Te ayudo paso a paso' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Te ayudo paso a paso' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
