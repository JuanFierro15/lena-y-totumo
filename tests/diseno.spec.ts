import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compilar, crearCopia } from './apoyo/copia.ts';

// Domingo a mediodía en Colombia: abierto.
const DOMINGO = new Date('2027-01-17T12:00:00-05:00');
const ABIERTO = 'Abierto ahora, hasta las 5:00 p. m.';
// Martes en la mañana: el texto del estado más largo.
const MARTES = new Date('2027-01-19T10:00:00-05:00');
const CERRADO = 'Cerrado ahora. Abrimos el viernes a las 11:30 a. m.';

const PLATOS: Record<string, { nombre: string; detalle: string | null; precio: string }> = {
  asado: { nombre: 'Asado huilense', detalle: 'con insulso, arepa y yuca', precio: '$34.000' },
  compartir: { nombre: 'Asado para compartir', detalle: 'para 3 personas', precio: '$95.000' },
  costilla: { nombre: 'Costilla al horno de leña', detalle: null, precio: '$36.000' },
  sancocho: { nombre: 'Sancocho de gallina', detalle: 'solo los domingos', precio: '$32.000' },
  infantil: { nombre: 'Plato infantil', detalle: null, precio: '$18.000' },
  envueltos: { nombre: 'Envueltos de maíz', detalle: '2 unidades', precio: '$8.000' },
  cholupa: { nombre: 'Jugo de cholupa', detalle: null, precio: '$9.000' },
  limonada: { nombre: 'Limonada de panela', detalle: 'la jarra', precio: '$16.000' },
};

async function abrir(page: Page, ancho = 1440, alto = 900, instante = DOMINGO): Promise<void> {
  await page.setViewportSize({ width: ancho, height: alto });
  await page.clock.setFixedTime(instante);
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
}

async function caja(elemento: Locator) {
  const medida = await elemento.boundingBox();
  expect(medida, String(elemento)).not.toBeNull();
  return medida!;
}

async function cargarImagenes(page: Page): Promise<void> {
  for (const imagen of await page.locator('img').all()) {
    await imagen.scrollIntoViewIfNeeded();
    await imagen.evaluate((elemento: HTMLImageElement) => elemento.decode());
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

/** Los platos de cada columna de fotos y de la fila de texto, en orden. */
async function composicion(page: Page): Promise<{ columnas: string[][]; fila: string[] }> {
  const ids = (elementos: Element[]) =>
    elementos.map((elemento) => elemento.getAttribute('data-plato')!);
  const columnas: string[][] = [];
  for (const columna of await page.locator('#carta .rejilla > ul').all()) {
    columnas.push(await columna.locator('li').evaluateAll(ids));
  }
  return { columnas, fila: await page.locator('#carta .fila li').evaluateAll(ids) };
}

async function textosDe(page: Page, id: string): Promise<void> {
  const { nombre, detalle, precio } = PLATOS[id];
  const plato = page.locator(`#carta [data-plato="${id}"]`);
  await expect(plato, id).toHaveCount(1);
  await expect(plato.locator('h3'), id).toHaveText(nombre);
  await expect(plato.locator('span'), id).toHaveText(
    detalle === null ? [nombre, precio] : [nombre, precio, detalle],
  );
}

for (const [ancho, alto] of [
  [360, 640],
  [390, 844],
  [768, 1024],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
]) {
  test(`D1. A ${ancho}×${alto} la portada se ve completa, sin textos encima y con el título sobre el arco`, async ({
    page,
  }) => {
    await abrir(page, ancho, alto);
    const piezas = [
      page.locator('.hero nav > a'),
      page.locator('.hero h1'),
      page.locator('.hero').getByRole('link', { name: 'Cómo llegar', exact: true }).last(),
      page.locator('#estado-hoy'),
    ];
    await expect(piezas[0]).toHaveText('Leña y Totumo');
    await expect(piezas[3]).toHaveText(ABIERTO);
    for (const pieza of piezas) {
      await expect(pieza).toBeInViewport({ ratio: 1 });
    }

    const textos = await page
      .locator('.hero a, .hero h1, .hero p')
      .filter({ visible: true })
      .all();
    const cajas = await Promise.all(textos.map((texto) => caja(texto)));
    for (let a = 0; a < cajas.length; a += 1) {
      for (let b = a + 1; b < cajas.length; b += 1) {
        const cruce =
          Math.min(cajas[a].x + cajas[a].width, cajas[b].x + cajas[b].width) >
            Math.max(cajas[a].x, cajas[b].x) &&
          Math.min(cajas[a].y + cajas[a].height, cajas[b].y + cajas[b].height) >
            Math.max(cajas[a].y, cajas[b].y);
        expect(cruce, `${await textos[a].innerText()} / ${await textos[b].innerText()}`).toBe(false);
      }
    }

    // En horno.jpg el arco empieza al 13,5 % del alto de la foto.
    const titulo = await caja(piezas[1]);
    const boca = await caja(page.locator('.boca'));
    expect(titulo.y + titulo.height).toBeLessThan(boca.y + boca.height * 0.135);
    // El horno no se encoge hasta desaparecer para dejar sitio.
    expect(boca.width).toBeGreaterThan(Math.min(ancho, 700));
  });
}

test('D2. Sin desborde horizontal de 320 a 1920 px', async ({ page }) => {
  for (const ancho of [320, 360, 390, 768, 1024, 1440, 1920]) {
    await abrir(page, ancho, 800);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${ancho}px`).toBe(ancho);
  }
});

test('D3. En computador la portada reparte estado, botón y dirección, y en celular va en una columna', async ({
  page,
}) => {
  await abrir(page);
  const menu = page.locator('.hero nav ul a');
  await expect(menu).toHaveText(['Carta', 'Cómo llegar', 'Reservar grupo']);
  const texto = page.locator('.pie-portada p').first();
  await expect(texto).toHaveCSS('font-size', '18px');
  const estado = page.locator('#estado-hoy');
  const boton = page.locator('.hero .boton-portada');
  const direccion = page.locator('.hero').getByText('A las afueras de Neiva');
  await expect(direccion).toBeVisible();
  await expect(page.locator('.hero')).toContainText('Viernes a domingo y festivos');
  await expect(page.locator('.hero')).toContainText('Kilómetro 0 vía de ejemplo');
  const [izquierda, centro, derecha, titulo] = await Promise.all(
    [estado, boton, direccion, page.locator('h1')].map(caja),
  );
  expect(izquierda.x).toBeLessThan(centro.x);
  expect(Math.abs(centro.x + centro.width / 2 - 720)).toBeLessThanOrEqual(1);
  expect(derecha.x).toBeGreaterThan(centro.x + centro.width);
  expect(izquierda.x).toBeCloseTo(80, 0);
  expect(derecha.x + derecha.width).toBeCloseTo(1360, 0);
  expect(Math.abs(titulo.x + titulo.width / 2 - 720)).toBeLessThanOrEqual(1);

  await abrir(page, 390, 844);
  await expect(menu.filter({ visible: true })).toHaveText(['Carta']);
  await expect(texto).toHaveCSS('font-size', '17px');
  // El horno mide el 158 % del ancho y el paisaje el 78 %.
  expect((await caja(page.locator('.boca'))).width).toBeCloseTo(616.2, 0);
  expect((await caja(page.locator('.paisaje'))).height).toBeCloseTo(304.2, 0);
  await expect(direccion).toBeHidden();
  const [ancho, debajo] = await Promise.all([boton, estado].map(caja));
  expect(ancho.width).toBe(350);
  expect(debajo.y).toBeGreaterThan(ancho.y + ancho.height);
  expect(debajo.x + debajo.width / 2).toBeCloseTo(195, 0);
});

interface Medida {
  texto: string;
  razon: number;
  minimo: number;
}

/**
 * Contraste de cada texto contra el píxel más desfavorable de lo que queda
 * detrás, sacado de una captura de la página con los textos transparentes.
 */
async function medirContraste(page: Page, selector: string): Promise<Medida[]> {
  // La captura completa agranda la ventana: se fija el alto de la portada, que
  // depende de ella, para que los textos no se muevan entre medir y capturar.
  await page.locator('.hero').evaluate((hero: HTMLElement) => {
    hero.style.height = `${hero.offsetHeight}px`;
  });
  const textos = await page.locator(selector).evaluateAll((elementos) =>
    elementos
      .filter((elemento) => elemento.getClientRects().length > 0)
      .map((elemento) => {
        const estilo = getComputedStyle(elemento);
        let opacidad = 1;
        for (let nodo: Element | null = elemento; nodo; nodo = nodo.parentElement) {
          opacidad *= Number(getComputedStyle(nodo).opacity);
        }
        const rectangulos: Array<[number, number, number, number]> = [];
        const nodos = document.createTreeWalker(elemento, NodeFilter.SHOW_TEXT);
        for (let nodo = nodos.nextNode(); nodo; nodo = nodos.nextNode()) {
          if (nodo.textContent!.trim() === '') continue;
          const rango = document.createRange();
          rango.selectNodeContents(nodo);
          for (const r of rango.getClientRects()) {
            rectangulos.push([r.x + scrollX, r.y + scrollY, r.width, r.height]);
          }
        }
        const tamano = parseFloat(estilo.fontSize);
        const grande = tamano >= 24 || (tamano >= 18.66 && Number(estilo.fontWeight) >= 700);
        return {
          texto: elemento.textContent!.replace(/\s+/g, ' ').trim(),
          color: estilo.color.match(/[\d.]+/g)!.slice(0, 3).map(Number),
          opacidad,
          minimo: grande ? 3 : 4.5,
          rectangulos,
        };
      }),
  );

  const oculto = await page.addStyleTag({
    content: '*,*::before{color:transparent!important;text-decoration-color:transparent!important}',
  });
  const captura = (await page.screenshot({ fullPage: true, scale: 'css' })).toString('base64');
  await oculto.evaluate((estilo) => (estilo as HTMLElement).remove());

  const lienzo = await page.context().newPage();
  const medidas = await lienzo.evaluate(
    async ({ captura, textos }) => {
      const imagen = new Image();
      imagen.src = `data:image/png;base64,${captura}`;
      await imagen.decode();
      const canvas = document.createElement('canvas');
      canvas.width = imagen.width;
      canvas.height = imagen.height;
      const dibujo = canvas.getContext('2d', { willReadFrequently: true })!;
      dibujo.drawImage(imagen, 0, 0);
      const luminancia = (rgb: ArrayLike<number>) => {
        const [r, g, b] = [rgb[0], rgb[1], rgb[2]].map((canal) => {
          const c = canal / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return textos.map(({ texto, color, opacidad, minimo, rectangulos }) => {
        let razon = Infinity;
        for (const [x, y, ancho, alto] of rectangulos) {
          const datos = dibujo.getImageData(x, y, Math.ceil(ancho), Math.ceil(alto)).data;
          for (let i = 0; i < datos.length; i += 4) {
            const fondo = [datos[i], datos[i + 1], datos[i + 2]];
            const frente = color.map((c, canal) => c * opacidad + fondo[canal] * (1 - opacidad));
            const [alta, baja] = [luminancia(frente), luminancia(fondo)].sort((a, b) => b - a);
            razon = Math.min(razon, (alta + 0.05) / (baja + 0.05));
          }
        }
        return { texto, razon: Math.round(razon * 100) / 100, minimo };
      });
    },
    { captura, textos },
  );
  await lienzo.close();
  return medidas;
}

for (const [ancho, alto] of [
  [360, 640],
  [390, 844],
  [768, 1024],
  [844, 390],
  [1024, 768],
  [1280, 720],
  [1280, 960],
  [1366, 768],
  [1440, 900],
  [1680, 1050],
  [1920, 1080],
]) {
  test(`D4. A ${ancho}×${alto} los textos sobre fotos y degradados cumplen contraste AA`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await abrir(page, ancho, alto);
    await cargarImagenes(page);
    // El momento más claro de la llama.
    await page.addStyleTag({ content: '.boca img{filter:brightness(1.13)!important}' });

    const medidas = await medirContraste(
      page,
      [
        '.hero h1',
        '.hero nav a',
        '#estado-hoy',
        '.pie-portada p',
        '.hero .boton-portada',
        '.brasas h2',
        '.brasas p',
        '#carta h2',
        '#carta .rejilla > ul:first-child > li:first-child span',
        '#carta .rejilla > ul:last-child > li:last-child span',
        '#carta .fila span',
        '.carta__aviso',
      ].join(', '),
    );
    expect(medidas.map((medida) => medida.texto)).toEqual(
      expect.arrayContaining([
        ABIERTO,
        'Cómo llegar',
        'Asado huilense',
        '$8.000',
        'la jarra',
        'Fotos de referencia: no son los platos del restaurante.',
      ]),
    );
    expect(
      medidas.filter((medida) => medida.razon < medida.minimo),
      `textos sin contraste a ${ancho}px`,
    ).toEqual([]);

    // Cerrado, el estado es casi el doble de largo y llega más adentro del horno.
    await abrir(page, ancho, alto, MARTES);
    await cargarImagenes(page);
    await page.addStyleTag({ content: '.boca img{filter:brightness(1.13)!important}' });
    const cerrado = await medirContraste(page, '#estado-hoy, .pie-portada p');
    expect(cerrado.map((medida) => medida.texto)).toContain(CERRADO);
    expect(
      cerrado.filter((medida) => medida.razon < medida.minimo),
      `textos sin contraste a ${ancho}px con el restaurante cerrado`,
    ).toEqual([]);
  });
}

test('D5. axe no reporta violaciones en la portada ni en una página legal, con un h1 y sin saltos', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const ruta of ['/', '/legal/terminos/']) {
    for (const ancho of [390, 1440]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.goto(ruta);
      const revision = await new AxeBuilder({ page }).analyze();
      expect(revision.violations, `${ruta} a ${ancho}px`).toEqual([]);
      const niveles = await page
        .locator('h1, h2, h3, h4, h5, h6')
        .evaluateAll((titulos) => titulos.map((titulo) => Number(titulo.tagName[1])));
      expect(niveles.filter((nivel) => nivel === 1), ruta).toHaveLength(1);
      expect(niveles[0], ruta).toBe(1);
      for (let i = 1; i < niveles.length; i += 1) {
        expect(niveles[i] - niveles[i - 1], `${ruta}: ${niveles.join(' ')}`).toBeLessThanOrEqual(1);
      }
    }
  }
});

test('D6. Con Tab se recorre la portada en orden, con foco ámbar sobre lo oscuro y teja sobre lo claro', async ({
  page,
}) => {
  const AMBAR = 'rgb(255, 180, 84)';
  const TEJA = 'rgb(168, 67, 31)';
  await abrir(page);
  for (const [nombre, color] of [
    ['Leña y Totumo', AMBAR],
    ['Carta', AMBAR],
    ['Cómo llegar', AMBAR],
    ['Reservar grupo', AMBAR],
    ['Cómo llegar', AMBAR],
    ['Abrir el mapa', TEJA],
    ['Somos 8 o más', TEJA],
    ['Pregúntanos cómo llegar por WhatsApp', TEJA],
    ['form-nombre', TEJA],
    ['form-telefono', TEJA],
    ['form-servicio', TEJA],
    ['form-mensaje', TEJA],
    ['form-terminos', TEJA],
    ['Leer los Términos y condiciones (abre en una pestaña nueva)', TEJA],
    ['form-datos', TEJA],
    ['Leer la política de tratamiento de datos (abre en una pestaña nueva)', TEJA],
    ['form-publicidad', TEJA],
    ['Leer la política de privacidad (abre en una pestaña nueva)', TEJA],
    ['Enviar solicitud', TEJA],
    ['política de tratamiento de datos personales y privacidad (abre en una pestaña nueva)', TEJA],
    ['Términos y condiciones', AMBAR],
    ['Tratamiento de datos personales', AMBAR],
    ['Política de cookies', AMBAR],
    ['Reembolso y retracto', AMBAR],
  ]) {
    await page.keyboard.press('Tab');
    const foco = await page.evaluate(() => {
      const elemento = document.activeElement as HTMLElement;
      const estilo = getComputedStyle(elemento);
      return {
        nombre: elemento.id || elemento.textContent!.replace(/\s+/g, ' ').trim(),
        estilo: estilo.outlineStyle,
        color: estilo.outlineColor,
      };
    });
    expect(foco).toEqual({ nombre, estilo: 'solid', color });
  }
});

test('D7. Los objetivos táctiles de la portada miden al menos 44 px', async ({ page }) => {
  for (const ancho of [360, 390, 768, 1440]) {
    await abrir(page, ancho, 800);
    const objetivos = await page
      .locator('a, button, input:not([name="sitio_web"]), select, textarea')
      .filter({ visible: true })
      .all();
    expect(objetivos.length).toBeGreaterThan(15);
    for (const objetivo of objetivos) {
      const medida = await caja(objetivo);
      const nombre = await objetivo.evaluate((e) => `${e.id} ${e.textContent!.trim()}`);
      expect(medida.height, `alto de ${nombre} a ${ancho}px`).toBeGreaterThanOrEqual(44);
      expect(medida.width, `ancho de ${nombre} a ${ancho}px`).toBeGreaterThanOrEqual(44);
    }
  }
});

test('D8. La carta pone cinco platos con foto en dos columnas, los demás en la fila y cada uno una vez', async ({
  page,
}) => {
  await abrir(page);
  await expect(page.locator('#carta h2')).toHaveText('Lo que sale del horno');
  expect(await composicion(page)).toEqual({
    columnas: [
      ['asado', 'sancocho'],
      ['compartir', 'costilla', 'envueltos'],
    ],
    fila: ['infantil', 'cholupa', 'limonada'],
  });
  await expect(page.locator('#carta [data-plato]')).toHaveCount(8);
  for (const id of Object.keys(PLATOS)) {
    await textosDe(page, id);
  }
  // Las formas de la referencia: ancho entre alto.
  for (const [id, forma] of [
    ['asado', 3 / 4],
    ['sancocho', 4 / 3.1],
    ['compartir', 1.5],
    ['costilla', 1.5],
    ['envueltos', 1.5],
  ] as const) {
    const foto = await caja(page.locator(`[data-plato="${id}"] img`));
    expect(foto.width / foto.height, id).toBeCloseTo(forma, 2);
  }
  await expect(page.locator('[data-plato="sancocho"] img')).toHaveCSS('object-position', '50% 62%');
  await expect(page.locator('[data-plato="asado"] img')).toHaveCSS('object-position', '50% 50%');
  const aviso = page.getByText('Fotos de referencia: no son los platos del restaurante.', {
    exact: true,
  });
  const fila = await caja(page.locator('#carta .fila'));
  expect((await caja(aviso)).y).toBeGreaterThan(fila.y + fila.height);
});

test('D9. Los textos del horno, de cómo llegar y de la reserva son los de la referencia', async ({
  page,
}) => {
  await abrir(page);
  await expect(page.locator('.brasas h2')).toHaveText('Mientras Neiva duerme, el horno trabaja');
  await expect(page.locator('.brasas p')).toHaveText(
    'El asado pasa la noche entera con leña, como lo hacía la mamá de la dueña. Once años con el mismo horno, y nunca recalentamos lo del día anterior.',
  );
  const llegar = page.locator('#llegar');
  await expect(llegar.locator('h2')).toHaveText('Se sirve hasta que se acaba');
  await expect(llegar.locator('p').first()).toHaveText(
    'Abrimos a las 11:30 de la mañana y cerramos a las 5:00 de la tarde, o antes si se acaba el asado.',
  );
  await expect(llegar.locator('dt')).toHaveText(['Hoy', 'Horario', 'Dirección', 'WhatsApp']);
  await expect(llegar.locator('dt').nth(0)).toBeVisible();
  await expect(llegar.locator('dd').nth(0)).toBeVisible();
  await expect(llegar.locator('dd').nth(0)).toHaveText(ABIERTO);
  await expect(llegar.locator('dd').nth(1)).toHaveText(
    'Viernes a domingo y festivos11:30 a. m. a 5:00 p. m.',
  );
  await expect(llegar.locator('address')).toHaveText(
    'Kilómetro 0 vía de ejemplo, a las afueras de Neiva',
  );
  await expect(llegar.locator('dd').nth(3)).toContainText(
    '300 000 0001, también para pedir y recoger',
  );
  const reserva = page.locator('#contacto');
  await expect(reserva.locator('h2')).toHaveText('¿Son ocho o más?');
  await expect(reserva.locator('p').first()).toHaveText(
    'Déjanos el día y cuántos vienen. Te confirmamos por WhatsApp. Para grupos más pequeños no hace falta reservar.',
  );
  const pie = page.locator('footer');
  await expect(
    pie.getByText('Sitio de muestra de Pharos Dev, negocio ficticio', { exact: true }),
  ).toBeVisible();
  await expect(
    pie.getByText(
      'Las fotos son de referencia y no muestran el local, los platos ni a la gente del restaurante.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(pie).toHaveCSS('background-color', 'rgb(34, 54, 43)');
  await expect(page.locator('body')).not.toContainText(/reseña|calificaci|estrellas|opiniones/i);
});

test('D10. Los enlaces bajan a su sección, el mapa abre Neiva en otra pestaña y el WhatsApp sigue igual', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await abrir(page);
  await page.locator('.hero .boton-portada').click();
  await expect(page).toHaveURL(/#llegar$/);
  expect(Math.abs((await caja(page.locator('#llegar'))).y)).toBeLessThanOrEqual(1);

  const destinos = await page
    .locator('.hero nav ul a, .acciones a[href^="#"]')
    .evaluateAll((enlaces) => enlaces.map((enlace) => enlace.getAttribute('href')));
  expect(destinos).toEqual(['#carta', '#llegar', '#contacto', '#contacto']);

  const mapa = page.getByRole('link', { name: 'Abrir el mapa' });
  await expect(mapa).toHaveAttribute(
    'href',
    'https://www.google.com/maps/search/?api=1&query=Neiva%2C+Huila',
  );
  await expect(mapa).toHaveAttribute('target', '_blank');
  await expect(mapa).toHaveAttribute('rel', 'noopener');
  const nota = page.getByText(
    'Es una muestra: el mapa abre en Neiva, porque la dirección es de ejemplo.',
    { exact: true },
  );
  const boton = await caja(mapa);
  expect((await caja(nota)).y).toBeGreaterThan(boton.y + boton.height);

  const whatsapp = page.locator('#llegar').getByRole('link', { name: /WhatsApp/ });
  await expect(whatsapp).toHaveAttribute(
    'href',
    'https://wa.me/573000000001?text=Hola%2C%20quiero%20saber%20c%C3%B3mo%20llegar.',
  );
  await expect(whatsapp).toHaveAttribute('target', '_blank');
  await expect(whatsapp).toHaveAttribute('rel', 'noopener');
});

test('D11. Solo se mueven la llama y la foto bajo el cursor, y con movimiento reducido nada', async ({
  page,
}) => {
  const animaciones = () =>
    page.evaluate(() =>
      document.getAnimations().map((animacion) => (animacion as CSSAnimation).animationName),
    );
  const transiciones = () =>
    page
      .locator('body *')
      .evaluateAll((elementos) =>
        elementos
          .filter((elemento) => getComputedStyle(elemento).transitionDuration !== '0s')
          .map((elemento) => elemento.closest('[data-plato]')?.getAttribute('data-plato')),
      );
  await abrir(page);
  expect(await animaciones()).toEqual(['llama']);
  expect(await transiciones()).toEqual(['asado', 'sancocho', 'compartir', 'costilla', 'envueltos']);
  const foto = page.locator('[data-plato="asado"] img');
  await foto.hover();
  await expect(foto).toHaveCSS('transform', 'matrix(1.035, 0, 0, 1.035, 0, 0)');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  expect(await animaciones()).toEqual([]);
  expect(await transiciones()).toEqual([]);
});

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('D12. Se ve toda la página con el horario completo y sin un "Hoy" vacío', async ({ page }) => {
    await page.goto('/');
    for (const seccion of ['.hero', '.brasas', '#carta', '#llegar', '#contacto', 'footer']) {
      await expect(page.locator(seccion), seccion).toBeVisible();
    }
    await expect(page.locator('#llegar')).toContainText('Viernes a domingo y festivos');
    await expect(page.locator('#llegar')).toContainText('11:30 a. m. a 5:00 p. m.');
    await expect(page.locator('#estado-hoy')).toBeHidden();
    await expect(page.locator('#llegar dt').filter({ visible: true })).toHaveText([
      'Horario',
      'Dirección',
      'WhatsApp',
    ]);
  });
});

test('D13. Las imágenes van en WebP, con varios anchos y tamaño, y solo la del horno carga primero', async ({
  page,
}) => {
  await abrir(page);
  const imagenes = await page.locator('img').evaluateAll((elementos) =>
    (elementos as HTMLImageElement[]).map((imagen) => ({
      alt: imagen.getAttribute('alt'),
      carga: imagen.getAttribute('loading'),
      prioridad: imagen.getAttribute('fetchpriority'),
      src: imagen.getAttribute('src')!,
      anchos: imagen.getAttribute('srcset')!.split(',').length,
      sizes: imagen.getAttribute('sizes'),
      width: Number(imagen.getAttribute('width')),
      height: Number(imagen.getAttribute('height')),
    })),
  );
  expect(imagenes.map((imagen) => imagen.alt)).toEqual([
    'Horno de barro con leña encendida, de noche',
    '',
    'Cerdo asado con insulso, arepa y yuca, servido en barro sobre hoja de plátano',
    'Plato de barro con sancocho de gallina, yuca, plátano y mazorca, con arroz y aguacate al lado',
    'Bandeja de cerdo asado con arepas, yuca e insulsos, vista desde arriba',
    'Costillar de cerdo sobre la parrilla',
    'Dos envueltos de maíz en hoja de mazorca, uno abierto',
    'Casa de teja entre árboles, con montañas al fondo',
  ]);
  for (const [indice, imagen] of imagenes.entries()) {
    expect(imagen.src, imagen.src).toMatch(/\.webp$/);
    expect(imagen.anchos, imagen.src).toBeGreaterThanOrEqual(3);
    expect(imagen.sizes, imagen.src).not.toBeNull();
    expect(imagen.width, imagen.src).toBeGreaterThan(0);
    expect(imagen.height, imagen.src).toBeGreaterThan(0);
    expect(imagen.carga, imagen.src).toBe(indice === 0 ? 'eager' : 'lazy');
    expect(imagen.prioridad, imagen.src).toBe(indice === 0 ? 'high' : null);
  }
});

test.describe('celular de densidad 2', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

  test('D14. La página completa pesa menos de 1,5 MB y la foto de la portada menos de 200 KB', async ({
    page,
  }) => {
    const pesos = new Map<string, Promise<number>>();
    page.on('response', (respuesta) => {
      pesos.set(
        respuesta.url(),
        respuesta.body().then((cuerpo) => cuerpo.length),
      );
    });
    await page.goto('/');
    await cargarImagenes(page);
    await page.waitForLoadState('networkidle');

    const horno = await page.locator('.boca img').evaluate((e: HTMLImageElement) => e.currentSrc);
    expect(await pesos.get(horno)).toBeLessThan(200_000);
    const todos = await Promise.all(pesos.values());
    expect([...pesos.keys()].filter((url) => url.endsWith('.webp'))).toHaveLength(8);
    expect(todos.reduce((suma, peso) => suma + peso, 0)).toBeLessThan(1_500_000);
  });
});

test('D15. Grenze y Rosario salen del propio sitio, nada llega de otro dominio y no queda Inter', async ({
  page,
}) => {
  const pedidos: string[] = [];
  page.on('request', (pedido) => pedidos.push(pedido.url()));
  for (const ruta of ['/', '/legal/terminos/']) {
    await page.goto(ruta);
    await page.evaluate(() => document.fonts.ready);
    const familias = await page
      .locator('body, body *')
      .evaluateAll((elementos) => [
        ...new Set(elementos.map((elemento) => getComputedStyle(elemento).fontFamily)),
      ]);
    expect(familias.join(' | '), ruta).not.toMatch(/\bInter\b/);
  }
  await page.goto('/');
  await cargarImagenes(page);
  await page.evaluate(() => document.fonts.ready);
  const cargadas = await page.evaluate(() =>
    [...document.fonts]
      .filter((fuente) => fuente.status === 'loaded')
      .map((fuente) => `${fuente.family.replaceAll('"', '')} ${fuente.weight}`)
      .sort(),
  );
  expect(cargadas).toEqual(['Grenze 300', 'Grenze 400', 'Rosario 400', 'Rosario 600']);
  expect(pedidos.filter((url) => new URL(url).origin !== 'http://localhost:4321')).toEqual([]);
  await expect(page.locator('body')).toHaveCSS('font-variant-numeric', 'lining-nums');
});

test('D16. El formulario va en dos columnas en computador y la casilla marcada se ve', async ({
  page,
}) => {
  await abrir(page);
  const nombre = page.locator('#form-nombre');
  const telefono = page.locator('#form-telefono');
  expect((await caja(nombre)).y).toBe((await caja(telefono)).y);
  expect((await caja(page.locator('#form-mensaje'))).width).toBeGreaterThan(
    (await caja(nombre)).width * 1.9,
  );

  const casilla = page.locator('#form-terminos');
  const marca = () => casilla.evaluate((e) => getComputedStyle(e, '::after').transform);
  expect(await marca()).toBe('matrix(0, 0, 0, 0, 0, 0)');
  await casilla.check();
  expect(await marca()).toBe('matrix(1, 0, 0, 1, 0, 0)');

  await abrir(page, 390, 844);
  expect((await caja(telefono)).y).toBeGreaterThan((await caja(nombre)).y);
});

test('D18. En celular todo va en una columna, con los botones a lo ancho y la fila en dos', async ({
  page,
}) => {
  await abrir(page, 390, 844);
  const [titulo, formulario, nota, datos, marca, avisos] = await Promise.all(
    [
      '#contacto h2',
      '#form-nombre',
      '#llegar .nota',
      '#llegar dl',
      '.pie__marca',
      '.pie__avisos',
    ].map((selector) => caja(page.locator(selector))),
  );
  expect(formulario.y).toBeGreaterThan(titulo.y + titulo.height);
  expect(formulario.width).toBe(350);
  expect(datos.y).toBeGreaterThan(nota.y + nota.height);
  expect(avisos.y).toBeGreaterThan(marca.y + marca.height);
  expect((await caja(page.getByRole('link', { name: 'Abrir el mapa' }))).width).toBe(350);
  expect((await caja(page.getByRole('button', { name: 'Enviar solicitud' }))).width).toBe(350);
  const fila = await Promise.all((await page.locator('#carta .fila li').all()).map(caja));
  expect(fila[1].y).toBe(fila[0].y);
  expect(fila[2].y).toBeGreaterThan(fila[0].y);

  // El velo de los textos de abajo no le cae encima al botón de la portada.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const boton = await caja(page.locator('.hero .boton-portada'));
  const borde = { x: boton.x + 8, y: boton.y + boton.height - 8, width: boton.width - 16, height: 6 };
  const conVelo = await page.screenshot({ clip: borde });
  await page.addStyleTag({
    content: '.pie-portada p{background:none!important;box-shadow:none!important}',
  });
  expect((await page.screenshot({ clip: borde })).equals(conVelo)).toBe(true);
});

test('D19. Los botones y los enlaces del menú responden al cursor', async ({ page }) => {
  await abrir(page);
  const menu = page.locator('.hero nav ul a').first();
  await expect(menu).toHaveCSS('text-decoration-line', 'none');
  await menu.hover();
  await expect(menu).toHaveCSS('text-decoration-line', 'underline');

  for (const [boton, antes, despues] of [
    [page.locator('.hero .boton-portada'), 'rgb(246, 165, 66)', 'rgb(255, 192, 107)'],
    [page.getByRole('link', { name: 'Abrir el mapa' }), 'rgb(168, 67, 31)', 'rgb(140, 53, 23)'],
    [page.getByRole('button', { name: 'Enviar solicitud' }), 'rgb(168, 67, 31)', 'rgb(140, 53, 23)'],
  ] as const) {
    await expect(boton).toHaveCSS('background-color', antes);
    await boton.hover();
    await expect(boton).toHaveCSS('background-color', despues);
  }

  // El botón secundario de la confirmación no toma el fondo oscuro: su texto es teja.
  await page.route('**/api/solicitud.php', (pedido) =>
    pedido.fulfill({
      status: 201,
      json: { radicado: 'LT-0001', fecha: '2027-01-17T12:00:00-05:00' },
    }),
  );
  await page.locator('#form-nombre').fill('Ana Pérez');
  await page.locator('#form-telefono').fill('300 000 0000');
  await page.locator('#form-servicio').selectOption({ index: 1 });
  await page.locator('#form-terminos').check();
  await page.locator('#form-datos').check();
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  const otra = page.getByRole('button', { name: 'Enviar otra solicitud' });
  await otra.hover();
  await expect(otra).toHaveCSS('background-color', 'rgb(238, 240, 234)');
  await expect(otra).toHaveCSS('color', 'rgb(168, 67, 31)');
});

test('D20. Las brasas se apagan del lado del texto hasta 1365 px y no desde 1366', async ({
  page,
}) => {
  const brasas = page.locator('.brasas img');
  await abrir(page, 1365, 768);
  await expect(brasas).toHaveCSS('mask-image', /^linear-gradient\(90deg/);
  await abrir(page, 1366, 768);
  await expect(brasas).toHaveCSS('mask-image', 'none');
});

// Cada caso compila una copia con otra carta: los platos que quedan con foto se
// reacomodan y ninguna columna deja un hueco.
const CARTAS = [
  {
    caso: 'sin el asado y con un plato nuevo sin foto',
    ids: ['compartir', 'costilla', 'sancocho', 'infantil', 'envueltos', 'cholupa', 'limonada'],
    nuevo: true,
    columnas: [
      ['sancocho', 'compartir'],
      ['costilla', 'envueltos'],
    ],
    fila: ['infantil', 'cholupa', 'limonada', 'mojarra'],
    formas: [0.75, 1.29, 1.29, 0.75],
  },
  {
    caso: 'con tres platos con foto',
    ids: ['asado', 'compartir', 'envueltos', 'infantil'],
    columnas: [['asado'], ['compartir'], ['envueltos']],
    fila: ['infantil'],
    formas: [0.8, 0.8, 0.8],
  },
  {
    caso: 'con dos platos con foto y ninguno sin foto',
    ids: ['costilla', 'sancocho'],
    columnas: [['sancocho'], ['costilla']],
    fila: [],
    formas: [1.29, 1.29],
  },
  {
    caso: 'con un solo plato con foto',
    ids: ['envueltos', 'limonada'],
    columnas: [['envueltos']],
    fila: ['limonada'],
    formas: [1.78],
  },
  {
    caso: 'sin platos con foto',
    ids: ['infantil', 'cholupa'],
    columnas: [],
    fila: ['infantil', 'cholupa'],
    formas: [],
  },
];

for (const { caso, ids, nuevo, columnas, fila, formas } of CARTAS) {
  test(`D17. Una carta ${caso} compila, muestra sus platos y no deja huecos`, async ({ page }) => {
    test.setTimeout(200_000);
    const { copia, borrar } = crearCopia('diseno');
    try {
      const ruta = path.join(copia, 'src', 'lib', 'carta.json');
      const platos = (JSON.parse(readFileSync(ruta, 'utf8')) as Array<{ id: string }>).filter(
        (plato) => ids.includes(plato.id),
      );
      if (nuevo) {
        platos.push({ id: 'mojarra', nombre: 'Mojarra', detalle: null, precio: 27000 } as never);
      }
      writeFileSync(ruta, JSON.stringify(platos));
      const resultado = compilar(copia);
      expect(resultado.estado, resultado.salida).toBe(0);

      const dist = path.join(copia, 'dist');
      await page.route('http://copia.test/**', (pedido) => {
        const relativo = new URL(pedido.request().url()).pathname.slice(1) || 'index.html';
        const archivo = path.join(dist, relativo);
        return existsSync(archivo)
          ? pedido.fulfill({ path: archivo })
          : pedido.fulfill({ status: 404 });
      });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('http://copia.test/');

      expect(await composicion(page)).toEqual({ columnas, fila });
      const fotos = await page.locator('#carta .rejilla img').all();
      expect(fotos).toHaveLength(formas.length);
      for (const [indice, foto] of fotos.entries()) {
        const medida = await caja(foto);
        expect(medida.width / medida.height, `foto ${indice + 1}`).toBeCloseTo(formas[indice], 1);
      }
      await expect(page.locator('#carta [data-plato]')).toHaveCount(ids.length + (nuevo ? 1 : 0));
      await expect(page.locator('#carta .fila')).toHaveCount(fila.length === 0 ? 0 : 1);
      if (nuevo) {
        await expect(page.locator('[data-plato="mojarra"] span')).toHaveText(['Mojarra', '$27.000']);
      }
      if (columnas.length > 0) {
        const rejilla = await caja(page.locator('#carta .rejilla'));
        const cajas = await Promise.all(
          (await page.locator('#carta .rejilla > ul').all()).map(caja),
        );
        // Las columnas llenan el ancho y terminan casi a la misma altura.
        const ultima = cajas[cajas.length - 1];
        expect(ultima.x + ultima.width).toBeCloseTo(rejilla.x + rejilla.width, 0);
        const finales = cajas.map((columna) => columna.y + columna.height);
        expect(Math.max(...finales) - Math.min(...finales)).toBeLessThan(60);
      }
    } finally {
      borrar();
    }
  });
}
