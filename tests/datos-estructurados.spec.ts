// El JSON-LD, las etiquetas para redes y el favicon, leídos del HTML compilado en
// dist/. Cada grupo compila una copia del repositorio; los esperados se escriben
// a mano.
import { test, expect, type Page } from '@playwright/test';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compilar, crearCopia } from './apoyo/copia.ts';

const ORIGEN = 'https://ejemplo.com';
const IMAGEN = 'https://ejemplo.com/redes.jpg';

function compilada(preparar: (copia: string) => void = () => {}) {
  const { copia, borrar } = crearCopia('datos-estructurados');
  preparar(copia);
  const resultado = compilar(copia);
  expect(resultado.estado, resultado.salida).toBe(0);
  return { dist: path.join(copia, 'dist'), borrar };
}

function paginas(dist: string): string[] {
  return (readdirSync(dist, { recursive: true }) as string[])
    .map((archivo) => archivo.replaceAll('\\', '/'))
    .filter((archivo) => archivo.endsWith('.html'));
}

const leer = (dist: string, archivo: string) => readFileSync(path.join(dist, archivo), 'utf8');

function bloquesJsonLd(html: string): string[] {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (bloque) => bloque[1],
  );
}

function meta(html: string, propiedad: string): string[] {
  return [...html.matchAll(new RegExp(`<meta property="${propiedad}" content="([^"]*)"`, 'g'))].map(
    (etiqueta) => etiqueta[1],
  );
}

/** Ancho y alto de un JPEG, del segmento de inicio de cuadro. */
function medidasJpeg(archivo: string): { ancho: number; alto: number } {
  const datos = readFileSync(archivo);
  let i = 2;
  while (i < datos.length) {
    const marca = datos[i + 1];
    if (marca >= 0xc0 && marca <= 0xc3) {
      return { alto: datos.readUInt16BE(i + 5), ancho: datos.readUInt16BE(i + 7) };
    }
    i += 2 + datos.readUInt16BE(i + 2);
  }
  throw new Error(`${archivo} no tiene un inicio de cuadro`);
}

function plato(name: string, price: string, description?: string) {
  return {
    '@type': 'MenuItem',
    name,
    ...(description === undefined ? {} : { description }),
    offers: { '@type': 'Offer', price, priceCurrency: 'COP' },
  };
}

test.describe('el sitio tal como está', () => {
  let dist = '';
  let borrar = () => {};

  test.beforeAll(() => {
    test.setTimeout(200_000);
    ({ dist, borrar } = compilada());
  });

  test.afterAll(() => borrar());

  test('J1. La portada trae un solo JSON-LD, un Restaurant con esos campos y ninguno más', () => {
    const bloques = bloquesJsonLd(leer(dist, 'index.html'));
    expect(bloques).toHaveLength(1);
    expect(JSON.parse(bloques[0])).toStrictEqual({
      '@context': 'https://schema.org',
      '@type': 'Restaurant',
      name: 'Leña y Totumo',
      url: 'https://ejemplo.com/',
      image: IMAGEN,
      telephone: '+573000000001',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Kilómetro 0 vía de ejemplo',
        addressLocality: 'Neiva',
        addressRegion: 'Huila',
        addressCountry: 'CO',
      },
      servesCuisine: 'Asado huilense',
      acceptsReservations: true,
      openingHoursSpecification: {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Friday', 'Saturday', 'Sunday', 'PublicHolidays'],
        opens: '11:30',
        closes: '17:00',
      },
      hasMenu: {
        '@type': 'Menu',
        hasMenuItem: [
          plato('Asado huilense', '34000', 'con insulso, arepa y yuca'),
          plato('Asado para compartir', '95000', 'para 3 personas'),
          plato('Costilla al horno de leña', '36000'),
          plato('Sancocho de gallina', '32000', 'solo los domingos'),
          plato('Plato infantil', '18000'),
          plato('Envueltos de maíz', '8000', '2 unidades'),
          plato('Jugo de cholupa', '9000'),
          plato('Limonada de panela', '16000', 'la jarra'),
        ],
      },
    });
  });

  test('J2. La portada usa redes.jpg como og:image, con sus medidas y su texto', () => {
    const html = leer(dist, 'index.html');
    expect(meta(html, 'og:image')).toEqual([IMAGEN]);
    expect(meta(html, 'og:image:width')).toEqual(['1200']);
    expect(meta(html, 'og:image:height')).toEqual(['630']);
    expect(meta(html, 'og:image:alt')).toEqual(['Horno de barro encendido, de noche']);
    expect(medidasJpeg(path.join(dist, 'redes.jpg'))).toEqual({ ancho: 1200, alto: 630 });
  });

  test('J3. Todas las páginas enlazan el favicon y siguen con noindex; las demás no llevan imagen ni JSON-LD', () => {
    const todas = paginas(dist);
    expect(todas).toEqual(
      expect.arrayContaining(['index.html', '404.html', 'legal/terminos/index.html']),
    );
    expect(statSync(path.join(dist, 'favicon.svg')).size).toBeGreaterThan(0);
    for (const archivo of todas) {
      const html = leer(dist, archivo);
      expect(html, archivo).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml">');
      expect(html, archivo).toContain('<meta name="robots" content="noindex, nofollow">');
      if (archivo !== '404.html') {
        expect(html, archivo).toContain('Sitio de muestra de Pharos Dev, negocio ficticio');
      }
      if (archivo !== 'index.html') {
        expect(html, archivo).not.toContain('og:image');
        expect(bloquesJsonLd(html), archivo).toEqual([]);
      }
    }
  });
});

// Otra carta, otro teléfono y otro horario, sin tocar ningún otro archivo.
const NOMBRE_RARO = 'Niño "al horno" </script><b>&amp;</b>';

test.describe('con otra carta, otro teléfono y otro horario', () => {
  let dist = '';
  let borrar = () => {};

  test.beforeAll(() => {
    test.setTimeout(200_000);
    ({ dist, borrar } = compilada((copia) => {
      writeFileSync(
        path.join(copia, 'src', 'lib', 'carta.json'),
        JSON.stringify([
          { id: 'limonada', nombre: 'Limonada de panela', detalle: null, precio: 17500 },
          { id: 'infantil', nombre: NOMBRE_RARO, detalle: 'con "papas" & </script>', precio: 1000 },
          { id: 'asado', nombre: 'Asado huilense', detalle: 'con yuca', precio: 40000 },
        ]),
      );
      const cambiar = (archivo: string, viejo: string, nuevo: string) => {
        const ruta = path.join(copia, 'src', 'lib', archivo);
        const texto = readFileSync(ruta, 'utf8');
        expect(texto.split(viejo), `${viejo} en ${archivo}`).toHaveLength(2);
        writeFileSync(ruta, texto.replace(viejo, nuevo));
      };
      cambiar('negocio.ts', "whatsapp: '573000000001'", "whatsapp: '573111111111'");
      cambiar('horario.ts', "APERTURA = '11:30'", "APERTURA = '12:00'");
      cambiar('horario.ts', "CIERRE = '17:00'", "CIERRE = '20:30'");
    }));
  });

  test.afterAll(() => borrar());

  async function abrir(page: Page, instante: string): Promise<void> {
    await page.route('http://copia.test/**', (pedido) => {
      const ruta = new URL(pedido.request().url()).pathname.slice(1) || 'index.html';
      const archivo = path.join(dist, ruta);
      return existsSync(archivo)
        ? pedido.fulfill({ path: archivo })
        : pedido.fulfill({ status: 404 });
    });
    await page.clock.setFixedTime(new Date(`${instante}-05:00`));
    await page.goto('http://copia.test/');
  }

  test('J4. El JSON-LD sigue a la carta, al teléfono y al horario; sin detalle no hay description', () => {
    const bloques = bloquesJsonLd(leer(dist, 'index.html'));
    expect(bloques).toHaveLength(1);
    const datos = JSON.parse(bloques[0]);
    expect(datos.telephone).toBe('+573111111111');
    expect(datos.url).toBe(`${ORIGEN}/`);
    expect(datos.openingHoursSpecification.opens).toBe('12:00');
    expect(datos.openingHoursSpecification.closes).toBe('20:30');
    expect(datos.hasMenu.hasMenuItem).toStrictEqual([
      plato('Limonada de panela', '17500'),
      plato('Niño "al horno" </script><b>&amp;</b>', '1000', 'con "papas" & </script>'),
      plato('Asado huilense', '40000', 'con yuca'),
    ]);
  });

  test('J5. Un nombre con </script>, comillas y & se ve tal cual y no rompe la página', async ({
    page,
  }) => {
    await abrir(page, '2027-01-15T13:00:00');
    await expect(page.locator('[data-plato="infantil"] h3')).toHaveText(NOMBRE_RARO);
    await expect(page.locator('#carta b')).toHaveCount(0);
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
  });

  test('J6. El horario de la página sale de las horas de horario.ts', async ({ page }) => {
    await abrir(page, '2027-01-15T13:00:00');
    await expect(page.locator('#llegar dt:text-is("Horario") + dd')).toHaveText(
      'Viernes a domingo y festivos 12:00 p. m. a 8:30 p. m.',
      { useInnerText: true },
    );
    await expect(page.locator('.datos__relato')).toHaveText(
      'Abrimos a las 12:00 de la tarde y cerramos a las 8:30 de la tarde, o antes si se acaba el asado.',
    );
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      /de 12:00 p\. m\. a 8:30 p\. m\./,
    );
  });

  for (const [hora, texto] of [
    ['11:59:59', 'Hoy abrimos a las 12:00 p. m.'],
    ['12:00:00', 'Abierto ahora, hasta las 8:30 p. m.'],
    ['20:29:59', 'Abierto ahora, hasta las 8:30 p. m.'],
    ['20:30:00', 'Cerrado ahora. Abrimos mañana a las 12:00 p. m.'],
  ]) {
    test(`J7. El viernes a las ${hora} el estado de hoy dice "${texto}"`, async ({ page }) => {
      await abrir(page, `2027-01-15T${hora}`);
      await expect(page.locator('#estado-hoy')).toHaveText(texto);
    });
  }

  for (const [hora, error] of [
    ['20:29:00', ''],
    ['20:30:00', 'Por hoy ya cerramos. Elige otro día.'],
  ]) {
    test(`J8. La reserva para hoy a las ${hora} respeta el cierre de horario.ts`, async ({
      page,
    }) => {
      await abrir(page, `2027-01-15T${hora}`);
      await page.locator('#form-fecha').fill('2027-01-15');
      await page.getByRole('button', { name: 'Enviar solicitud' }).click();
      // El nombre vacío confirma que el formulario sí se validó.
      await expect(page.locator('#form-nombre-error')).toBeVisible();
      await expect(page.locator('#form-fecha-error')).toHaveText(error);
    });
  }
});

// El webServer compila con SITIO_PRUEBAS=1: /prueba-jsonld/ pasa imagen sin imagenDatos.
test('J9. Una página con imagen y sin imagenDatos lleva og:image y ninguna medida ni texto', async ({
  request,
}) => {
  const html = await (await request.get('/prueba-jsonld/')).text();
  expect(meta(html, 'og:image')).toEqual(['https://ejemplo.com/imagen-redes.png']);
  expect(meta(html, 'og:image:width')).toEqual([]);
  expect(meta(html, 'og:image:height')).toEqual([]);
  expect(meta(html, 'og:image:alt')).toEqual([]);
});
