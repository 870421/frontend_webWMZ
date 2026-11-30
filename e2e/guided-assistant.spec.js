// The guided assistant «Te ayudo paso a paso» (PBI-22) end to end: the real frontend and backend with
// the mini-dataset and the fake services, as the happy path (#161, ADR-034). A new user asks for a
// route one question at a time, without AI: origin and destination with the place search, the weather
// of now before the questions, the summary, the route calculated by the backend and «Tu ruta está
// lista»; then changes an answer and leaves, and the answers stay as the preferences of the panel.
import { expect, test } from '@playwright/test';

import { FAKE_SERVICES_URL, FRONTEND_PORT } from './environment.js';
import { FASTEST_ROUTE_TEXT, PLACES } from './scenario.js';

// 1×1 transparent PNG for the OpenStreetMap tiles: the map is drawn without internet.
const EMPTY_TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

async function blockExternalRequests(page) {
  const blocked = [];
  await page.route('**/*', (route) => {
    const { hostname, port } = new URL(route.request().url());
    if (hostname === '127.0.0.1' && Number(port) === FRONTEND_PORT) return route.continue();
    blocked.push(route.request().url());
    return route.abort();
  });
  await page.route(/^https:\/\/[abc]\.tile\.openstreetmap\.org\//, (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: EMPTY_TILE })
  );
  return blocked;
}

async function signUp(page) {
  const user = {
    name: 'Prueba Asistente',
    email: `e2e-guided-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`,
    password: `e2e-${Math.random().toString(36).slice(2)}`,
  };
  await page.goto('/');
  await page.getByRole('button', { name: 'Regístrate' }).click();
  await page.getByLabel('Nombre').fill(user.name);
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('button', { name: `Menú de usuario de ${user.name}` })).toBeVisible();
  // The tutorial of PBI-20 opens for a new user: this test is about the assistant.
  const tutorial = page.getByRole('dialog', { name: 'Origen y destino' });
  await tutorial.getByRole('button', { name: 'Saltar tutorial' }).click();
  await expect(tutorial).toBeHidden();
}

async function searchPlace(assistant, text, place) {
  await assistant.getByRole('button', { name: 'Escribir el nombre del sitio' }).click();
  await assistant.getByLabel('Escribe el nombre del sitio').fill(text);
  await assistant.getByRole('button', { name: place.label }).click();
}

test('asks one question at a time, calculates the route and keeps the answers', async ({
  page,
  request,
}) => {
  const blocked = await blockExternalRequests(page);
  await signUp(page);

  const open = page.getByRole('button', { name: 'Te ayudo paso a paso' });
  await open.click();
  const assistant = page.getByRole('dialog', { name: 'Te ayudo paso a paso' });
  const question = assistant.getByRole('heading', { level: 3 });
  await expect(assistant).toContainText('¡Hola! Te ayudo a encontrar un camino cómodo');
  await expect(assistant).toContainText('Pregunta 1 de 6');
  await expect(question).toHaveText('¿Desde dónde sales?');
  await expect(question).toBeFocused();
  // While the assistant is open it is the only panel.
  await expect(page.getByRole('button', { name: 'Calcular ruta', exact: true })).toBeHidden();

  // Origin and destination with the place search of the app; the same place twice is refused.
  await searchPlace(assistant, 'Prueba Norte', PLACES.origin);
  await expect(question).toHaveText('¿A dónde quieres ir?');
  await searchPlace(assistant, 'Prueba Norte', PLACES.origin);
  await expect(assistant.getByRole('alert')).toHaveText(
    'Ese es el mismo sitio desde el que sales. Elige otro destino.'
  );
  // The search stays open with the reason, so another place is written right away.
  await assistant.getByLabel('Escribe el nombre del sitio').fill('Prueba Sur');
  await assistant.getByRole('button', { name: PLACES.destination.label }).click();

  // The fake weather of now: 18 °C and a cierzo of 40 km/h. Mild, so nothing is recommended for sun
  // or shade; strong wind, so «Sí, evitar el viento» is (PBI-21).
  await expect(question).toHaveText('Ahora hay 18 °C. ¿Prefieres ir a la sombra o al sol?');
  await assistant.getByRole('button', { name: 'Me da igual' }).click();
  await expect(question).toHaveText(
    'Hoy sopla viento fuerte, a 40 km/h. ¿Quieres evitar el viento?'
  );
  await expect(assistant.getByRole('button', { name: /Sí, evitar el viento/ })).toContainText(
    'Recomendado con el tiempo de hoy'
  );
  await assistant.getByRole('button', { name: /Sí, evitar el viento/ }).click();
  await assistant.getByRole('button', { name: 'Me da igual' }).click();
  await assistant.getByRole('button', { name: '10 min', exact: true }).click();

  // The summary, and a change from it.
  await expect(question).toHaveText('Esto es lo que me has dicho:');
  await expect(assistant).toContainText('Todo listo');
  await expect(assistant).toContainText(`Sales desde${PLACES.origin.label}`);
  await expect(assistant).toContainText(`Vas a${PLACES.destination.label}`);
  await assistant.getByRole('button', { name: 'Cambiar «Andar más»' }).click();
  await assistant.getByRole('button', { name: '5 min', exact: true }).click();
  await expect(assistant).toContainText('Andar másHasta 5 minutos');

  // The route of the answers, calculated by the backend. With the fake routes no alternative has
  // less wind: the fastest one, saying why.
  await assistant.getByRole('button', { name: 'Buscar mi ruta' }).click();
  const result = page.getByRole('region', { name: 'Tu ruta está lista' });
  await expect(result).toBeVisible();
  await expect(result.getByRole('heading', { level: 3 })).toHaveText(
    `${FASTEST_ROUTE_TEXT.duration.replace(' min', '')} minutos andando`
  );
  await expect(result).toContainText('Es el camino más rápido.');
  await expect(result).toContainText('No hay ningún camino con menos viento de cara');

  // «Cambiar alguna respuesta» goes back to the summary with every answer.
  await result.getByRole('button', { name: 'Cambiar alguna respuesta' }).click();
  await expect(question).toHaveText('Esto es lo que me has dicho:');
  await expect(assistant).toContainText('VientoEvitar el viento');

  // Leaving: the panel is back with the answers as the user's preferences, and the focus on the
  // button that opened the assistant.
  await page.keyboard.press('Escape');
  await expect(assistant).toBeHidden();
  await expect(open).toBeFocused();
  // With the route on screen the questions are the dropdown «Cambiar preferencias» (PBI-19).
  await page.getByRole('button', { name: 'Cambiar preferencias', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Evitar el viento' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Me da igual' })).toBeChecked();

  // Nothing left the machine and no AI was asked.
  expect(blocked).toEqual([]);
  const calls = await (await request.get(`${FAKE_SERVICES_URL}/__requests`)).json();
  expect(calls.directions).toBeGreaterThan(0);
  expect(calls.llm).toBe(0);
  expect(calls.unexpected).toEqual([]);
});
