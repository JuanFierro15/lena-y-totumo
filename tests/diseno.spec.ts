import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compilar, crearCopia } from './apoyo/copia.ts';
import { horasJuntas } from '../src/lib/texto.ts';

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
  await expect(menu).toHaveText(['Carta', 'Cómo llegar', 'Reservar grupo'], { useInnerText: true });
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
  await expect(menu.filter({ visible: true })).toHaveText(['Carta', 'Grupos'], { useInnerText: true });
  await expect(texto).toHaveCSS('font-size', '17px');
  // El horno mide el 158 % del ancho y el paisaje el 78 %.
  expect((await caja(page.locator('.boca'))).width).toBeCloseTo(616.2, 0);
  expect((await caja(page.locator('.paisaje'))).height).toBeCloseTo(304.2, 0);
  await expect(direccion).toBeHidden();
  const [ancho, debajo] = await Promise.all([boton, estado].map(caja));
  expect(ancho.width).toBe(350);
  expect(debajo.y + debajo.height).toBeLessThan(ancho.y);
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
    ['Reservar para 8 o más', TEJA],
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
        nombre: elemento.id || elemento.innerText.replace(/\s+/g, ' ').trim(),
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
  // La del asado es la alta: parte de 3:4 y crece hasta cerrar su columna.
  const alta = await caja(page.locator('[data-plato="asado"] img'));
  expect(alta.width / alta.height).toBeLessThan(0.75);
  expect(alta.width / alta.height).toBeGreaterThan(0.7);
  for (const [id, forma] of [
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

test('D18. En celular todo va en una columna, con los botones a lo ancho', async ({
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
  expect(fila[1].y).toBeGreaterThan(fila[0].y + fila[0].height);
  expect(fila[2].y).toBeGreaterThan(fila[1].y + fila[1].height);

  // El degradado de la base no le cae encima al botón de la portada.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const boton = await caja(page.locator('.hero .boton-portada'));
  const borde = { x: boton.x + 8, y: boton.y + boton.height - 8, width: boton.width - 16, height: 6 };
  const conDegradado = await page.screenshot({ clip: borde });
  await page.addStyleTag({ content: '.hero::after{display:none!important}' });
  expect((await page.screenshot({ clip: borde })).equals(conDegradado)).toBe(true);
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
      await expect(page.locator('#carta .rejilla')).toHaveCount(columnas.length === 0 ? 0 : 1);
      if (columnas.length === 0) {
        // Sin rejilla, la fila no arrastra la separación que llevaba debajo de ella.
        await expect(page.locator('#carta .fila')).toHaveCSS('margin-top', '0px');
      }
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

// ---- Arreglos de la revisión de diseño ----

test('D21. En celular el estado va encima del botón, con su texto más grande', async ({ page }) => {
  await abrir(page, 760, 900, MARTES);
  const estado = page.locator('#estado-hoy');
  await expect(estado).toHaveText(CERRADO);
  await expect(estado).toHaveCSS('font-size', '19.2px');
  const boton = await caja(page.locator('.hero .boton-portada'));
  const textos = await caja(page.locator('.pie-portada p').first());
  expect(textos.y + textos.height).toBeLessThan(boton.y);

  await abrir(page, 761, 900, MARTES);
  await expect(estado).toHaveCSS('font-size', '18px');

  // El horno queda al 16 % de la base y, en pantallas bajas, nunca a menos de 9.5rem.
  for (const [ancho, alto, suelo] of [
    [390, 1000, 160],
    [360, 640, 152],
  ]) {
    await abrir(page, ancho, alto);
    const portada = await caja(page.locator('.hero'));
    const boca = await caja(page.locator('.boca'));
    expect(portada.y + portada.height - (boca.y + boca.height), `${ancho}×${alto}`).toBeCloseTo(
      suelo,
      0,
    );
  }
});

test('D22. El menú lleva a la reserva con un solo enlace: "Grupos" en celular y "Reservar grupo" en lo demás', async ({
  page,
}) => {
  const menu = page.getByRole('navigation', { name: 'Principal' });
  for (const [ancho, visibles, oculto] of [
    [320, ['Carta', 'Grupos'], 'Reservar grupo'],
    [760, ['Carta', 'Grupos'], 'Reservar grupo'],
    [761, ['Carta', 'Cómo llegar', 'Reservar grupo'], 'Grupos'],
  ] as const) {
    await abrir(page, ancho, 800);
    await expect(menu.locator('a[href="#contacto"]')).toHaveCount(1);
    await expect(menu.locator('ul a').filter({ visible: true })).toHaveText([...visibles], {
      useInnerText: true,
    });
    await expect(
      menu.getByRole('link', { name: visibles[visibles.length - 1], exact: true }),
    ).toHaveCount(1);
    await expect(menu.getByRole('link', { name: oculto })).toHaveCount(0);
  }
});

/** Cuántos renglones ocupa cada hora escrita dentro de los elementos. */
async function renglonesDeLasHoras(page: Page): Promise<Array<{ hora: string; renglones: number }>> {
  return page.evaluate(() => {
    const horas: Array<{ hora: string; renglones: number }> = [];
    const patron = /\d{1,2}:\d{2}\s+(?:[ap]\.\s+m\.|de\s+la\s+(?:mañana|tarde))/g;
    for (const elemento of document.querySelectorAll<HTMLElement>(
      '#estado-hoy, #llegar dd, #llegar .datos__relato',
    )) {
      // Tan angosto que el texto se parte en cada sitio donde se pueda.
      elemento.style.width = '1px';
      const nodos = document.createTreeWalker(elemento, NodeFilter.SHOW_TEXT);
      for (let nodo = nodos.nextNode(); nodo; nodo = nodos.nextNode()) {
        for (const hallazgo of nodo.textContent!.matchAll(patron)) {
          const rango = document.createRange();
          rango.setStart(nodo, hallazgo.index);
          rango.setEnd(nodo, hallazgo.index + hallazgo[0].length);
          const tops = [...rango.getClientRects()].map((caja) => Math.round(caja.top));
          horas.push({ hora: hallazgo[0].replace(/\s+/g, ' '), renglones: new Set(tops).size });
        }
      }
    }
    return horas;
  });
}

test('D23. Ninguna hora se parte entre líneas, ni con el texto lo más angosto posible', async ({
  page,
}) => {
  await abrir(page, 390, 844, MARTES);
  const unRenglon = (hora: string) => ({ hora, renglones: 1 });
  expect(await renglonesDeLasHoras(page)).toEqual(
    [
      '11:30 a. m.', // el estado de la portada
      '11:30 de la mañana',
      '5:00 de la tarde',
      '11:30 a. m.', // "Hoy"
      '11:30 a. m.', // el horario
      '5:00 p. m.',
    ].map(unRenglon),
  );
});

test('D41. horasJuntas une solo lo que va detrás de una hora', () => {
  expect(horasJuntas('turno a. m.')).toBe('turno a. m.');
  expect(horasJuntas('de 11:30 a. m. a 5:00 p. m.')).toBe(
    'de 11:30\u00a0a.\u00a0m. a 5:00\u00a0p.\u00a0m.',
  );
});

test('D24. La base de la portada es un solo degradado a todo el ancho, sin velos en los textos', async ({
  page,
}) => {
  await abrir(page, 1440, 900);
  const degradado = await page.locator('.hero').evaluate((hero) => {
    const estilo = getComputedStyle(hero, '::after');
    return {
      alto: estilo.height,
      ancho: estilo.width,
      abajo: estilo.bottom,
      izquierda: estilo.left,
      fondo: estilo.backgroundImage,
    };
  });
  // El 22 % de una portada de 900 px.
  expect(degradado).toMatchObject({ alto: '198px', ancho: '1440px', abajo: '0px', izquierda: '0px' });
  expect(degradado.fondo).toMatch(/^linear-gradient\(rgba\(0, 0, 0, 0\),.*rgb\(7, 4, 3\)\)$/);
  for (const texto of await page.locator('.pie-portada p').all()) {
    await expect(texto).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(texto).toHaveCSS('box-shadow', 'none');
  }
});

test('D25. El enlace de cómo llegar invita a reservar para 8 o más', async ({ page }) => {
  await abrir(page);
  const enlace = page.locator('#llegar .acciones a[href="#contacto"]');
  await expect(enlace).toHaveText('Reservar para 8 o más');
});

test('D26. Cada casilla se alinea con su primera línea y su enlace y su error van debajo, en la columna del texto', async ({
  page,
}) => {
  for (const ancho of [390, 1440]) {
    await abrir(page, ancho, 900);
    await page.getByRole('button', { name: 'Enviar solicitud' }).click();
    await expect(page.locator('#form-datos-error')).toBeVisible();
    const bloques: Array<{ arriba: number; abajo: number; huecoInterno: number }> = [];
    for (const casilla of await page.locator('.formulario__casilla').all()) {
      const medidas = await casilla.evaluate((bloque) => {
        const control = bloque.querySelector('input')!.getBoundingClientRect();
        const rango = document.createRange();
        rango.selectNodeContents(bloque.querySelector('label')!);
        const linea = rango.getClientRects()[0];
        const etiqueta = bloque.querySelector('label')!.getBoundingClientRect();
        const enlace = bloque.querySelector('a')!.getBoundingClientRect();
        const error = bloque.querySelector('.formulario__error:not([hidden])');
        const cajaError = error?.getBoundingClientRect();
        return {
          desfase: control.y + control.height / 2 - (linea.y + linea.height / 2),
          enlace: { x: enlace.x - etiqueta.x, y: enlace.y - etiqueta.bottom, alto: enlace.height },
          error: cajaError ? { x: cajaError.x - etiqueta.x, y: cajaError.y - enlace.bottom } : null,
          arriba: etiqueta.y,
          abajo: cajaError ? cajaError.bottom : enlace.bottom,
          huecoInterno: enlace.y - etiqueta.bottom + (cajaError ? cajaError.y - enlace.bottom : 0),
          borde: getComputedStyle(bloque.querySelector('input')!, '::before').borderTopColor,
        };
      });
      const conError = medidas.error !== null;
      expect(Math.abs(medidas.desfase), `${ancho}px`).toBeLessThanOrEqual(1.5);
      expect(Math.abs(medidas.enlace.x)).toBeLessThanOrEqual(0.5);
      expect(medidas.enlace.y).toBeGreaterThanOrEqual(0);
      expect(medidas.enlace.alto).toBeGreaterThanOrEqual(44);
      if (medidas.error !== null) {
        expect(Math.abs(medidas.error.x)).toBeLessThanOrEqual(0.5);
        expect(medidas.error.y).toBeGreaterThanOrEqual(0);
      }
      expect(medidas.borde).toBe(conError ? 'rgb(185, 28, 28)' : 'rgb(139, 122, 109)');
      bloques.push(medidas);
    }
    expect(bloques).toHaveLength(3);
    for (let i = 1; i < bloques.length; i += 1) {
      const entre = bloques[i].arriba - bloques[i - 1].abajo;
      expect(entre).toBeGreaterThan(bloques[i - 1].huecoInterno);
    }
    expect((await new AxeBuilder({ page }).analyze()).violations, `${ancho}px`).toEqual([]);
  }
});

test('D27. El selector dibuja su flecha a 1.1rem del borde, sin imágenes, y con colores forzados usa la del sistema', async ({
  page,
}) => {
  await abrir(page);
  const selector = page.locator('#form-servicio');
  await expect(selector).toHaveCSS('appearance', 'none');
  await expect(selector).toHaveCSS('background-image', /^linear-gradient\(45deg.*linear-gradient\(135deg/);
  await expect(selector).not.toHaveCSS('background-image', /url\(/);
  // 1.1rem son 17.6 px; la otra mitad de la flecha va 6 px más adentro.
  await expect(selector).toHaveCSS(
    'background-position',
    'calc(100% - 23.6px) 50%, calc(100% - 17.6px) 50%',
  );

  await page.emulateMedia({ forcedColors: 'active' });
  await expect(selector).toHaveCSS('appearance', 'auto');
  await expect(selector).toHaveCSS('background-image', 'none');
});

test('D28. En el aviso de privacidad el punto va pegado al enlace, sin un espacio subrayado', async ({
  page,
}) => {
  await abrir(page);
  const hueco = await page.locator('.formulario__aviso-texto a').evaluate((enlace) => {
    const visible = enlace.firstChild!;
    const punto = enlace.nextSibling!;
    const fin = document.createRange();
    fin.setStart(visible, visible.textContent!.length - 1);
    fin.setEnd(visible, visible.textContent!.length);
    const inicio = document.createRange();
    inicio.setStart(punto, 0);
    inicio.setEnd(punto, 1);
    return {
      ultimo: fin.toString(),
      punto: inicio.toString(),
      separacion: inicio.getBoundingClientRect().left - fin.getBoundingClientRect().right,
    };
  });
  expect(hueco.ultimo).toBe('d');
  expect(hueco.punto).toBe('.');
  expect(Math.abs(hueco.separacion)).toBeLessThanOrEqual(1);
});

test('D29. En celular los platos sin foto van en una columna: nombre, precio a la derecha y detalle debajo', async ({
  page,
}) => {
  for (const ancho of [320, 760]) {
    await abrir(page, ancho, 800);
    const fila = await caja(page.locator('#carta .fila'));
    let anterior = fila.y - 1;
    for (const plato of await page.locator('#carta .fila li').all()) {
      const cajaPlato = await caja(plato);
      const nombre = await caja(plato.locator('h3'));
      const precio = await caja(plato.locator('.plato__precio'));
      expect(cajaPlato.width).toBeCloseTo(fila.width, 0);
      expect(cajaPlato.y).toBeGreaterThan(anterior);
      expect(nombre.x).toBeCloseTo(fila.x, 0);
      expect(precio.x + precio.width).toBeCloseTo(fila.x + fila.width, 0);
      expect(precio.x).toBeGreaterThanOrEqual(nombre.x + nombre.width);
      expect(precio.y).toBeLessThan(nombre.y + nombre.height);
      anterior = cajaPlato.y + cajaPlato.height;
    }
    const jarra = page.locator('[data-plato="limonada"]');
    const debajo = await caja(jarra.locator('.plato__detalle'));
    const titulo = await caja(jarra.locator('h3'));
    expect(debajo.y).toBeGreaterThanOrEqual(titulo.y + titulo.height);
    expect(debajo.x).toBeCloseTo(titulo.x, 0);
  }
  await abrir(page, 761, 800);
  const cajas = await Promise.all((await page.locator('#carta .fila li').all()).map(caja));
  expect(cajas.map((plato) => plato.y)).toEqual([cajas[0].y, cajas[0].y, cajas[0].y]);
});

test('D30. El detalle de los platos va en --texto-lg y sin transparencia', async ({ page }) => {
  for (const ancho of [390, 1440]) {
    await abrir(page, ancho, 800);
    const detalles = await page.locator('#carta .plato__detalle').all();
    expect(detalles).toHaveLength(5);
    for (const detalle of detalles) {
      await expect(detalle).toHaveCSS('font-size', '18px');
      await expect(detalle).toHaveCSS('opacity', '1');
    }
  }
});

/** En cuántos renglones se pinta un elemento en línea. */
async function renglones(elemento: Locator): Promise<number> {
  return elemento.evaluate((nodo) => {
    const rango = document.createRange();
    rango.selectNodeContents(nodo);
    return new Set([...rango.getClientRects()].map((r) => Math.round(r.top))).size;
  });
}

test('D31. "el horno trabaja" no se parte donde cabe y, si no cabe, no desborda', async ({
  page,
}) => {
  const titulo = page.locator('.brasas h2');
  const frase = titulo.getByText('el horno trabaja', { exact: true });
  for (const ancho of [320, 390, 768, 1024, 1440, 1920]) {
    await abrir(page, ancho, 800);
    expect(await renglones(frase), `${ancho}px`).toBe(1);
  }
  await abrir(page, 390, 844);
  await titulo.evaluate((h2: HTMLElement) => (h2.style.width = '200px'));
  expect(await renglones(frase)).toBeGreaterThan(1);
  expect((await caja(frase)).width).toBeLessThanOrEqual(200);
});

test('D32. El h1 nunca es más pequeño en tableta que en celular', async ({ page }) => {
  for (const [ancho, tamano] of [
    [760, '54.4px'],
    [761, '56px'],
    [768, '56px'],
    [1440, '80.64px'],
  ] as const) {
    await abrir(page, ancho, 1024);
    await expect(page.locator('h1'), `${ancho}px`).toHaveCSS('font-size', tamano);
  }
});

test('D33. El paisaje se funde arriba y abajo, y a 1440 y 1920 px se encuadra cerca de arriba', async ({
  page,
}) => {
  for (const [ancho, alto] of [
    [1440, 806.4],
    [1920, 1000],
  ]) {
    await abrir(page, ancho, 900);
    const paisaje = page.locator('.paisaje');
    await expect(paisaje).toHaveCSS(
      'mask-image',
      'linear-gradient(rgba(0, 0, 0, 0), rgb(0, 0, 0) 12%, rgb(0, 0, 0) 86%, rgba(0, 0, 0, 0))',
    );
    expect((await caja(paisaje)).height).toBeCloseTo(alto, 0);
    await expect(paisaje.locator('img')).toHaveCSS('object-position', '50% 10%');
  }
});

test('D34. Las dos columnas de la carta cierran a la misma altura de 768 a 1920 px', async ({
  page,
}) => {
  for (const ancho of [768, 900, 1024, 1366, 1440, 1920]) {
    await abrir(page, ancho, 900);
    const finales = await page
      .locator('#carta .rejilla > ul > li:last-child')
      .evaluateAll((platos) => platos.map((plato) => plato.getBoundingClientRect().bottom));
    expect(finales).toHaveLength(2);
    expect(Math.abs(finales[0] - finales[1]), `${ancho}px`).toBeLessThanOrEqual(2);
    await expect(page.locator('[data-plato="asado"] img')).toHaveCSS('object-fit', 'cover');
  }
  // En una columna no hay nada que igualar: la foto alta mide 3:4.
  await abrir(page, 390, 844);
  const alta = await caja(page.locator('[data-plato="asado"] img'));
  expect(alta.width / alta.height).toBeCloseTo(0.75, 2);
});

test('D35. La barra de las páginas legales usa los márgenes de la portada y el h1 la letra del pie', async ({
  page,
}) => {
  for (const [ancho, margen] of [
    [390, 20],
    [1440, 80],
    [1920, 320],
  ]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto('/legal/datos-personales/');
    const marca = await caja(page.locator('.legal-barra__marca'));
    const volver = await caja(page.locator('.legal-barra__volver'));
    expect(marca.x, `${ancho}px`).toBeCloseTo(margen, 0);
    expect(volver.x + volver.width, `${ancho}px`).toBeCloseTo(ancho - margen, 0);
    const titulo = page.locator('h1');
    await expect(titulo).toHaveCSS('font-size', '44px');
    await expect(titulo).toHaveCSS('font-weight', '300');
    await expect(titulo).toHaveCSS('font-family', /^Grenze/);
  }
});

test('D36. Con movimiento reducido la foto no cambia de tamaño al pasar el cursor', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await abrir(page);
  const foto = page.locator('[data-plato="asado"] img');
  await foto.hover();
  await expect(foto).toHaveCSS('transform', 'none');
});

test('D37. A 1920×1080 el horno mide 1036,8 px de alto y la zona empieza en mayúscula', async ({
  page,
}) => {
  await abrir(page, 1920, 1080);
  // El 96 % de una portada de 1080 px.
  expect((await caja(page.locator('.boca'))).height).toBeCloseTo(1036.8, 0);
  await expect(page.locator('.pie-portada__direccion')).toHaveText(/A las afueras de Neiva/);
});

test('D38. Al volver atrás con una petición elegida, el mensaje ya no dice "(opcional)"', async ({
  page,
}) => {
  await abrir(page);
  await page.locator('#form-servicio').selectOption('pqr');
  await page.goto('/legal/terminos/');
  await page.goBack();
  // El navegador restaura lo elegido: sin eso la prueba no diría nada.
  await expect(page.locator('#form-servicio')).toHaveValue('pqr');
  await expect(page.locator('[data-opcional]')).toBeHidden();
  await expect(page.locator('#form-mensaje')).toHaveAttribute('aria-required', 'true');
});

// El formulario de las pruebas no ofrece la reserva: estas compilan una copia con
// el del sitio.
test.describe('con la reserva del sitio', () => {
  let dist = '';
  let borrar = () => {};

  test.beforeAll(() => {
    test.setTimeout(200_000);
    const creada = crearCopia('diseno');
    borrar = creada.borrar;
    const resultado = compilar(creada.copia);
    expect(resultado.estado, resultado.salida).toBe(0);
    dist = path.join(creada.copia, 'dist');
  });

  test.afterAll(() => borrar());

  async function servir(page: Page): Promise<void> {
    await page.route('http://copia.test/**', (pedido) => {
      const ruta = new URL(pedido.request().url()).pathname.slice(1) || 'index.html';
      const archivo = path.join(dist, ruta);
      return existsSync(archivo)
        ? pedido.fulfill({ path: archivo })
        : pedido.fulfill({ status: 404 });
    });
  }

  test('D39. Desde 761 px el título se queda fijo y el día y las personas van lado a lado', async ({
    page,
  }) => {
    await servir(page);
    await page.clock.setFixedTime(DOMINGO);
    for (const ancho of [761, 1440]) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.goto('http://copia.test/');
      await page.getByRole('button', { name: 'Enviar solicitud' }).click();
      await expect(page.locator('#form-fecha-error')).toBeVisible();
      const fecha = await caja(page.locator('#form-fecha'));
      const personas = await caja(page.locator('#form-personas'));
      expect(personas.y, `${ancho}px`).toBe(fecha.y);
      expect(personas.x).toBeGreaterThan(fecha.x + fecha.width);

      for (const bajado of [200, 500]) {
        await page.evaluate((bajado) => {
          const seccion = document.querySelector('#contacto')!;
          window.scrollTo({
            top: seccion.getBoundingClientRect().top + window.scrollY + bajado,
            behavior: 'instant',
          });
        }, bajado);
        // El margen de arriba: --espacio-6.
        expect((await caja(page.locator('#contacto h2').locator('..'))).y).toBeCloseTo(32, 0);
      }

      await page.locator('#form-servicio').focus();
      const recorrido: string[] = [];
      // El campo de fecha tiene varias paradas internas: se anota una vez.
      for (let paso = 0; paso < 8 && recorrido.at(-1) !== 'form-mensaje'; paso += 1) {
        await page.keyboard.press('Tab');
        const id = await page.evaluate(() => document.activeElement!.id);
        if (recorrido.at(-1) !== id) recorrido.push(id);
      }
      expect(recorrido).toEqual(['form-fecha', 'form-personas', 'form-mensaje']);
    }

    await page.setViewportSize({ width: 760, height: 800 });
    await page.goto('http://copia.test/');
    const fecha = await caja(page.locator('#form-fecha'));
    expect((await caja(page.locator('#form-personas'))).y).toBeGreaterThan(fecha.y + fecha.height);
    await expect(page.locator('#contacto h2').locator('..')).toHaveCSS('position', 'static');
  });

  test('D40. Los límites del día quedan puestos sin esperar a que carguen las imágenes', async ({
    page,
  }) => {
    await servir(page);
    // Las imágenes nunca llegan: la página no termina de cargar.
    await page.route('http://copia.test/**/*.webp', () => {});
    await page.clock.setFixedTime(new Date('2027-01-15T10:00:00-05:00'));
    await page.goto('http://copia.test/', { waitUntil: 'domcontentloaded' });
    const fecha = page.locator('#form-fecha');
    await expect(fecha).toHaveAttribute('min', '2027-01-15');
    await expect(fecha).toHaveAttribute('max', '2028-01-15');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});

test('D42. Las marcas de lo que falta se ven igual en el aviso del formulario y en las páginas legales', async ({
  page,
}) => {
  for (const [ruta, zona] of [
    ['/', '#contacto'],
    ['/legal/datos-personales/', 'main'],
  ]) {
    await page.goto(ruta);
    if (ruta === '/') {
      // El aviso de este sitio ya no tiene marcas: se le pone una para medir su estilo.
      await page.locator('.formulario__aviso p').first().evaluate((parrafo) => {
        parrafo.insertAdjacentHTML('beforeend', '<mark class="legal-marca">Pendiente: dato</mark>');
      });
    }
    const marca = page.locator(`${zona} .legal-marca`).first();
    await expect(marca, ruta).toBeVisible();
    await expect(marca, ruta).toHaveCSS('background-color', 'rgb(168, 67, 31)');
    await expect(marca, ruta).toHaveCSS('color', 'rgb(238, 240, 234)');
  }
});
