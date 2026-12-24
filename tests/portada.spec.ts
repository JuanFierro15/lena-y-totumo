import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { compilar, crearCopia } from './apoyo/copia.ts';

const TITULO = 'Asado huilense en Neiva | Leña y Totumo';
const DESCRIPCION =
  'Asado al horno de leña a las afueras de Neiva. Viernes a domingo y festivos, de 11:30 a. m. a 5:00 p. m. Mira la carta, los precios y cómo llegar.';
const HORARIO = 'Viernes a domingo y festivos 11:30 a. m. a 5:00 p. m.';
const AVISO = 'Sitio de muestra de Pharos Dev, negocio ficticio';

const PLATOS = [
  ['Asado huilense', 'con insulso, arepa y yuca', '$34.000'],
  ['Sancocho de gallina', 'solo los domingos', '$32.000'],
  ['Asado para compartir', 'para 3 personas', '$95.000'],
  ['Costilla al horno de leña', null, '$36.000'],
  ['Envueltos de maíz', '2 unidades', '$8.000'],
  ['Plato infantil', null, '$18.000'],
  ['Jugo de cholupa', null, '$9.000'],
  ['Limonada de panela', 'la jarra', '$16.000'],
] as const;

test('I1. La portada tiene el título, la descripción y el h1 del negocio', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(TITULO);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', DESCRIPCION);
  expect(DESCRIPCION.length).toBeGreaterThanOrEqual(120);
  expect(DESCRIPCION.length).toBeLessThanOrEqual(160);
  await expect(page.locator('h1')).toHaveText('Asado huilense en Neiva, toda la noche al horno');
});

test('I2. La carta muestra los ocho platos con nombre, detalle y precio', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#carta h2')).toHaveText('Lo que sale del horno');
  const platos = page.locator('#carta li');
  await expect(platos).toHaveCount(8);
  for (const [indice, [nombre, detalle, precio]] of PLATOS.entries()) {
    const textos = detalle === null ? [nombre, precio] : [nombre, precio, detalle];
    await expect(platos.nth(indice).locator('span'), nombre).toHaveText(textos);
  }
});

test('I3. Cómo llegar da la dirección, el horario y el enlace de WhatsApp', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  const seccion = page.locator('#llegar');
  await expect(seccion.locator('h2')).toHaveText('Se sirve hasta que se acaba');
  await expect(seccion.locator('address')).toHaveText(
    'Kilómetro 0 vía de ejemplo, a las afueras de Neiva',
  );
  const horario = seccion.locator('dt:text-is("Horario") + dd');
  await expect(horario).toHaveText(HORARIO, { useInnerText: true });

  const enlace = seccion.getByRole('link', { name: /WhatsApp/ });
  await expect(enlace).toHaveAttribute(
    'href',
    'https://wa.me/573000000001?text=Hola%2C%20quiero%20saber%20c%C3%B3mo%20llegar.',
  );
  await expect(enlace).toHaveAttribute('target', '_blank');
  await expect(enlace).toHaveAttribute('rel', 'noopener');
  expect((await enlace.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test('I4. La sección de contacto es la de reservas para grupos y tiene el formulario', async ({
  page,
}) => {
  await page.goto('/');
  const seccion = page.locator('#contacto');
  await expect(seccion.locator('h2')).toHaveText('¿Son ocho o más?');
  await expect(seccion.locator('p').first()).toHaveText(
    'Déjanos el día y cuántos vienen. Te confirmamos por WhatsApp. Para grupos más pequeños no hace falta reservar.',
  );
  await expect(seccion.locator('form')).toHaveCount(1);
});

test.describe('estado de hoy con el navegador en Asia/Tokyo', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });

  for (const [hora, texto] of [
    ['11:29:59', 'Hoy abrimos a las 11:30 a. m.'],
    ['11:30:00', 'Abierto ahora, hasta las 5:00 p. m.'],
    ['17:00:00', 'Cerrado ahora. Abrimos el viernes a las 11:30 a. m.'],
  ]) {
    test(`I5. El domingo a las ${hora} de Colombia la portada dice "${texto}"`, async ({
      page,
    }) => {
      await page.clock.setFixedTime(new Date(`2027-01-17T${hora}-05:00`));
      await page.goto('/');
      await expect(page.locator('#estado-hoy')).toBeVisible();
      await expect(page.locator('#estado-hoy')).toHaveText(texto);
    });
  }
});

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('I6. Se ve el horario completo y el estado no deja hueco ni texto a medias', async ({
    page,
  }) => {
    await page.goto('/');
    const horario = page.locator('#llegar dt:text-is("Horario") + dd');
    await expect(horario).toBeVisible();
    await expect(horario).toHaveText(HORARIO, { useInnerText: true });
    await expect(page.locator('#estado-hoy')).toBeHidden();
    await expect(page.locator('#estado-hoy')).toHaveText('');
    expect(await page.locator('#estado-hoy').boundingBox()).toBeNull();
    await expect(page.locator('body')).not.toContainText(/hoy abrimos|abierto ahora|cerrado ahora/i);
  });
});

test('I7. No hay reseñas, calificaciones ni mapa del local', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main')).not.toContainText(/reseña|calificaci|estrellas|opiniones/i);
  await expect(page.locator('iframe')).toHaveCount(0);
  const mapas = page.locator('a[href*="maps"], a[href*="goo.gl"], a[href^="geo:"]');
  await expect(mapas).toHaveCount(1);
  await expect(mapas).toHaveText('Abrir el mapa');
  await expect(mapas).toHaveAttribute(
    'href',
    'https://www.google.com/maps/search/?api=1&query=Neiva%2C+Huila',
  );
});

test('I8. La portada y una página legal no se indexan y avisan una vez que el negocio es ficticio', async ({
  page,
}) => {
  for (const ruta of ['/', '/legal/terminos/']) {
    await page.goto(ruta);
    await expect(page.locator('meta[name="robots"]'), ruta).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
    await expect(page.locator('footer').getByText(AVISO, { exact: true }), ruta).toHaveCount(1);
  }
});

// Las demás pruebas compilan con el formulario fijo de tests/fixtures: esta usa
// una copia para leer el del sitio.
test('I9. El selector ofrece los servicios del restaurante y las dos opciones fijas', () => {
  test.setTimeout(150_000);
  const { copia, borrar } = crearCopia('portada');
  try {
    const resultado = compilar(copia);
    expect(resultado.estado, resultado.salida).toBe(0);
    const html = readFileSync(path.join(copia, 'dist', 'index.html'), 'utf8');
    const selector = /<select[^>]*name="servicio"[^>]*>([\s\S]*?)<\/select>/.exec(html);
    expect(selector).not.toBeNull();
    const opciones = [...selector![1].matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)];
    expect(opciones.map((opcion) => [opcion[1], opcion[2].trim()])).toEqual([
      ['', 'Elige una opción'],
      ['reserva-grupo', 'Reserva para un grupo de 8 o más'],
      ['otra-consulta', 'Otra consulta'],
      ['pqr', 'Petición, queja o reclamo'],
      ['datos-personales', 'Mis datos personales'],
    ]);
  } finally {
    borrar();
  }
});

test('El aviso de privacidad de la portada nombra el restaurante y no deja marcas sin llenar', async ({
  page,
}) => {
  await page.goto('/');
  const aviso = page.locator('.formulario__aviso');
  await expect(aviso).toContainText(
    'Leña y Totumo (negocio ficticio), de Neiva, es el responsable de los datos que escribes aquí.',
  );
  await expect(aviso).toContainText('por WhatsApp, al 300 000 0001, o por este mismo formulario');
  await expect(page.locator('.legal-marca')).toHaveCount(0);
});
