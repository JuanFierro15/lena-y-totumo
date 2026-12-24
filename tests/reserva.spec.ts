// Reserva de grupos: las funciones de src/lib/reserva.ts con instantes fijos y el
// formulario en el navegador con el reloj fijo, sobre un build con el
// src/lib/formulario.json del repositorio (como formulario-sitio.spec.ts).
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  errorFecha,
  errorPersonas,
  hoyEnColombia,
  mensajeReserva,
  ultimoDiaReservable,
} from '../src/lib/reserva.ts';

const SIN_FECHA = 'Elige el día de la visita.';
const PASADA = 'Ese día ya pasó. Elige otro.';
const CERRADO_HOY = 'Por hoy ya cerramos. Elige otro día.';
const NO_ABRIMOS = 'Ese día no abrimos. Elige viernes, sábado, domingo o festivo.';
const LEJOS = 'Elige un día de los próximos 12 meses.';
const SIN_PERSONAS = 'Escribe cuántas personas vienen, solo el número.';
const POCAS = 'Para menos de 8 no hace falta reservar: los esperamos.';
const AYUDA = 'Abrimos viernes, sábados, domingos y festivos.';
const MAXIMO = 'El mensaje no puede pasar de 2000 caracteres.';
const DEMO =
  'Esta es una página de demostración: el formulario todavía no envía datos. Escríbenos por WhatsApp.';
const CLAVES = [
  'nombre',
  'telefono',
  'servicio',
  'mensaje',
  'casillas',
  'documentos',
  'textos',
  'pagina',
  'sitio_web',
];

/** Instante dado en hora de Colombia. */
function enColombia(fechaHora: string): Date {
  return new Date(`${fechaHora}-05:00`);
}

// Viernes en la mañana.
const HOY = enColombia('2027-01-15T10:00:00');

test.describe('funciones', () => {
  test('R1. hoyEnColombia cambia de día a las 05:00 UTC', () => {
    expect(hoyEnColombia(new Date('2027-01-16T04:59:59Z'))).toBe('2027-01-15');
    expect(hoyEnColombia(new Date('2027-01-16T05:00:00Z'))).toBe('2027-01-16');
  });

  test('R2. ultimoDiaReservable da el mismo día del año siguiente y pasa el 29 de febrero al 28', () => {
    for (const [hoy, ultimo] of [
      ['2027-01-15T10:00:00', '2028-01-15'],
      ['2027-12-31T23:59:59', '2028-12-31'],
      ['2027-02-28T10:00:00', '2028-02-28'],
      ['2028-02-28T10:00:00', '2029-02-28'],
      ['2028-02-29T10:00:00', '2029-02-28'],
      ['2028-03-01T10:00:00', '2029-03-01'],
    ]) {
      expect(ultimoDiaReservable(enColombia(hoy)), hoy).toBe(ultimo);
    }
  });

  test('R3. errorFecha da el primer mensaje de la tabla que se cumple', () => {
    for (const [hoy, fecha, esperado] of [
      ['2027-01-15T10:00:00', '', SIN_FECHA],
      ['2027-01-15T10:00:00', '2027-01', SIN_FECHA],
      ['2027-01-15T10:00:00', 'x2027-01-17', SIN_FECHA],
      ['2027-01-15T10:00:00', '2027-01-17x', SIN_FECHA],
      ['2027-01-15T10:00:00', '2027-0x-17', SIN_FECHA],
      ['2027-01-15T10:00:00', '2027-01-1x', SIN_FECHA],
      ['2027-01-15T10:00:00', '202-01-17', SIN_FECHA],
      // Un jueves ya pasado: gana "ya pasó" sobre "no abrimos".
      ['2027-01-15T10:00:00', '2027-01-14', PASADA],
      ['2027-01-15T10:00:00', '2027-01-10', PASADA],
      ['2027-01-15T10:00:00', '0002-01-01', PASADA],
      ['2027-01-15T16:59:59', '2027-01-15', null],
      ['2027-01-15T17:00:00', '2027-01-15', CERRADO_HOY],
      ['2027-01-15T23:59:59', '2027-01-15', CERRADO_HOY],
      // A las 5 p. m., otro día abierto se puede reservar.
      ['2027-01-15T17:00:00', '2027-01-16', null],
      // Hoy, martes, después de las 5: no era día de atención.
      ['2027-01-19T17:00:00', '2027-01-19', NO_ABRIMOS],
      // Hoy, lunes festivo.
      ['2027-03-22T16:59:00', '2027-03-22', null],
      ['2027-03-22T17:00:00', '2027-03-22', CERRADO_HOY],
      ['2027-01-15T10:00:00', '2027-01-19', NO_ABRIMOS],
      ['2027-01-15T10:00:00', '2027-03-22', null],
      ['2027-01-15T10:00:00', '2027-03-25', null],
      ['2027-01-15T10:00:00', '2028-01-15', null],
      ['2027-01-15T10:00:00', '2028-01-16', LEJOS],
      // Después del plazo y cerrado: gana "no abrimos".
      ['2027-01-15T10:00:00', '2028-01-18', NO_ABRIMOS],
      ['2027-01-15T10:00:00', '20277-01-03', LEJOS],
    ] as const) {
      expect(errorFecha(fecha, enColombia(hoy)), `${fecha} desde ${hoy}`).toBe(esperado);
    }
  });

  test('R4. errorPersonas acepta enteros de 8 a 999, con espacios alrededor', () => {
    for (const texto of ['', '   ', '8.5', '8,5', '-8', '+8', 'ocho', '1000', '8 personas', '1 2']) {
      expect(errorPersonas(texto), `"${texto}"`).toBe(SIN_PERSONAS);
    }
    for (const texto of ['0', '1', '7', ' 7 ', '007']) {
      expect(errorPersonas(texto), `"${texto}"`).toBe(POCAS);
    }
    for (const texto of ['8', '9', ' 12 ', '008', '999']) {
      expect(errorPersonas(texto), `"${texto}"`).toBeNull();
    }
  });

  test('R5. mensajeReserva escribe la frase y, en otra línea, el texto propio sin espacios sobrantes', () => {
    const frase = 'Reserva para 12 personas, domingo 3 de enero de 2027.';
    expect(mensajeReserva('2027-01-03', '12', '')).toBe(frase);
    expect(mensajeReserva('2027-01-03', ' 012 ', '  \n ')).toBe(frase);
    expect(mensajeReserva('2027-01-03', '12', '  Llevamos torta.\nSomos de Neiva.  ')).toBe(
      `${frase}\nLlevamos torta.\nSomos de Neiva.`,
    );
  });

  test('R6. mensajeReserva nombra bien cada día de la semana y cada mes', () => {
    for (const [fecha, dia] of [
      ['2027-01-04', 'lunes 4 de enero'],
      ['2027-01-05', 'martes 5 de enero'],
      ['2027-01-06', 'miércoles 6 de enero'],
      ['2027-01-07', 'jueves 7 de enero'],
      ['2027-01-08', 'viernes 8 de enero'],
      ['2027-01-09', 'sábado 9 de enero'],
      ['2027-01-10', 'domingo 10 de enero'],
      ['2027-02-01', 'lunes 1 de febrero'],
      ['2027-03-01', 'lunes 1 de marzo'],
      ['2027-04-01', 'jueves 1 de abril'],
      ['2027-05-01', 'sábado 1 de mayo'],
      ['2027-06-01', 'martes 1 de junio'],
      ['2027-07-01', 'jueves 1 de julio'],
      ['2027-08-01', 'domingo 1 de agosto'],
      ['2027-09-01', 'miércoles 1 de septiembre'],
      ['2027-10-01', 'viernes 1 de octubre'],
      ['2027-11-01', 'lunes 1 de noviembre'],
      ['2027-12-01', 'miércoles 1 de diciembre'],
    ]) {
      expect(mensajeReserva(fecha, '8', ''), fecha).toBe(`Reserva para 8 personas, ${dia} de 2027.`);
    }
  });
});

test.describe('formulario del sitio', () => {
  const RAIZ = process.cwd();
  const SALIDA = path.join(RAIZ, 'test-results', 'reserva-sitio');
  const ORIGEN = 'http://sitio-reserva.test';
  const TIPOS: Record<string, string> = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
  };

  test.beforeAll(() => {
    test.setTimeout(180_000);
    rmSync(SALIDA, { recursive: true, force: true });
    const env: Record<string, string | undefined> = { ...process.env };
    for (const clave of Object.keys(env)) {
      if (
        /^(FORMULARIO_ORIGEN_PRUEBAS|LEGAL_ORIGEN_PRUEBAS|SITIO_(DEMO|FINAL|PRUEBAS|PRUEBA_SEO))$/i.test(
          clave,
        )
      ) {
        delete env[clave];
      }
    }
    env.SITIO_URL = 'https://ejemplo.com';
    const build = spawnSync('npx astro build --outDir test-results/reserva-sitio', {
      cwd: RAIZ,
      env,
      encoding: 'utf8',
      timeout: 120_000,
      shell: true,
    });
    expect(build.status, `${build.stdout ?? ''}\n${build.stderr ?? ''}`).toBe(0);
  });

  test.afterAll(() => {
    rmSync(SALIDA, { recursive: true, force: true });
  });

  interface Respuesta {
    status: number;
    json: unknown;
  }

  const EXITO: Respuesta = {
    status: 201,
    json: { radicado: 'SW-20270115-0001', fecha: '2027-01-15T10:05:00-05:00' },
  };

  /** Abre el sitio con el reloj fijo y devuelve los cuerpos que se vayan enviando. */
  async function abrir(
    page: Page,
    instante = HOY,
    respuesta: Respuesta = EXITO,
  ): Promise<Array<Record<string, unknown>>> {
    const envios: Array<Record<string, unknown>> = [];
    await page.clock.setFixedTime(instante);
    await page.route(`${ORIGEN}/**`, async (route) => {
      const ruta = decodeURIComponent(new URL(route.request().url()).pathname);
      if (ruta === '/api/solicitud.php') {
        envios.push(route.request().postDataJSON() as Record<string, unknown>);
        await route.fulfill(respuesta);
        return;
      }
      const archivo = path.join(SALIDA, ruta.endsWith('/') ? `${ruta}index.html` : ruta);
      if (!existsSync(archivo) || !statSync(archivo).isFile()) {
        await route.fulfill({ status: 404, body: '' });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: TIPOS[path.extname(archivo)] ?? 'application/octet-stream',
        body: readFileSync(archivo),
      });
    });
    await page.goto(`${ORIGEN}/`);
    return envios;
  }

  const fecha = (page: Page) => page.locator('#form-fecha');
  const personas = (page: Page) => page.locator('#form-personas');
  const servicio = (page: Page) => page.locator('#form-servicio');
  const mensaje = (page: Page) => page.locator('#form-mensaje');
  const error = (page: Page, campo: string) => page.locator(`#contacto [data-error="${campo}"]`);
  const enviar = (page: Page) => page.locator('#contacto [data-enviar]').click();
  const exito = (page: Page) => page.getByRole('heading', { name: 'Recibimos tu solicitud' });

  async function llenarContacto(page: Page): Promise<void> {
    await page.locator('#form-nombre').fill('Ana María Pérez');
    await page.locator('#form-telefono').fill('310 774 0572');
    await page.locator('#form-terminos').check();
    await page.locator('#form-datos').check();
  }

  async function comprobarError(page: Page, campo: string, texto: string | null): Promise<void> {
    const control = page.locator(`#form-${campo}`);
    const ayuda = campo === 'fecha' ? 'form-fecha-ayuda' : null;
    if (texto === null) {
      await expect(error(page, campo)).toBeHidden();
      await expect(error(page, campo)).toHaveText('');
      await expect(control).not.toHaveAttribute('aria-invalid');
      if (ayuda === null) {
        await expect(control).not.toHaveAttribute('aria-describedby');
      } else {
        await expect(control).toHaveAttribute('aria-describedby', ayuda);
      }
      return;
    }
    await expect(error(page, campo)).toBeVisible();
    await expect(error(page, campo)).toHaveText(texto);
    await expect(control).toHaveAttribute('aria-invalid', 'true');
    await expect(control).toHaveAttribute(
      'aria-describedby',
      ayuda === null ? `form-${campo}-error` : `${ayuda} form-${campo}-error`,
    );
  }

  test('R7. Al cargar viene elegida la reserva, con sus dos campos entre el servicio y el mensaje', async ({
    page,
  }) => {
    await abrir(page);
    await expect(servicio(page)).toHaveValue('reserva-grupo');
    await expect(page.locator('label[for="form-fecha"]')).toHaveText('¿Qué día vienen?');
    await expect(fecha(page)).toBeVisible();
    await expect(fecha(page)).toHaveAttribute('type', 'date');
    await expect(fecha(page)).toHaveAttribute('name', 'fecha');
    await expect(fecha(page)).toHaveAttribute('min', '2027-01-15');
    await expect(fecha(page)).toHaveAttribute('max', '2028-01-15');
    await expect(fecha(page)).toHaveAccessibleDescription(AYUDA);
    await expect(page.locator('#form-fecha-ayuda')).toBeVisible();
    await expect(page.locator('#form-fecha-ayuda')).toHaveText(AYUDA);
    await expect(page.locator('label[for="form-personas"]')).toHaveText('¿Cuántas personas?');
    await expect(personas(page)).toBeVisible();
    await expect(personas(page)).toHaveAttribute('type', 'text');
    await expect(personas(page)).toHaveAttribute('inputmode', 'numeric');
    await expect(personas(page)).toHaveAttribute('name', 'personas');

    const medir = async () => {
      const cajas = [];
      for (const id of ['servicio', 'fecha', 'personas', 'mensaje']) {
        cajas.push((await page.locator(`#form-${id}`).boundingBox())!);
      }
      return cajas;
    };

    // Desde 761 px el día y las personas van lado a lado, dentro del ancho del selector.
    for (const ancho of [761, 1280]) {
      await page.setViewportSize({ width: ancho, height: 720 });
      const [selector, dia, cuantas, texto] = await medir();
      expect(dia.y, `${ancho}px`).toBeGreaterThan(selector.y + selector.height);
      expect(cuantas.y, `${ancho}px`).toBe(dia.y);
      expect(cuantas.height, `${ancho}px`).toBeCloseTo(dia.height, 0);
      expect(cuantas.x, `${ancho}px`).toBeGreaterThan(dia.x + dia.width);
      expect(dia.x, `${ancho}px`).toBeCloseTo(selector.x, 0);
      expect(cuantas.x + cuantas.width, `${ancho}px`).toBeCloseTo(selector.x + selector.width, 0);
      expect(texto.y, `${ancho}px`).toBeGreaterThan(dia.y + dia.height);
    }

    // Hasta 760 px siguen uno debajo del otro y tan anchos como el selector.
    await page.setViewportSize({ width: 760, height: 720 });
    const cajas = await medir();
    for (let indice = 1; indice < cajas.length; indice += 1) {
      expect(cajas[indice].y).toBeGreaterThan(cajas[indice - 1].y + cajas[indice - 1].height);
    }
    for (const caja of [cajas[1], cajas[2]]) {
      expect(caja.width).toBeCloseTo(cajas[0].width, 0);
      expect(caja.x).toBeCloseTo(cajas[0].x, 0);
    }
    await page.setViewportSize({ width: 1280, height: 720 });

    await servicio(page).focus();
    const recorrido = ['form-servicio'];
    // El campo de fecha tiene varias paradas internas: se anota cada campo una vez.
    for (let paso = 0; paso < 12 && recorrido.at(-1) !== 'form-mensaje'; paso += 1) {
      await page.keyboard.press('Tab');
      const id = await page.evaluate(() => document.activeElement!.id);
      if (id !== recorrido.at(-1)) recorrido.push(id);
    }
    expect(recorrido).toEqual(['form-servicio', 'form-fecha', 'form-personas', 'form-mensaje']);
  });

  test('R8. Una reserva válida envía las claves de siempre y mensaje empieza con la frase', async ({
    page,
  }) => {
    const envios = await abrir(page);
    await llenarContacto(page);
    await fecha(page).fill('2027-01-17');
    await personas(page).fill(' 12 ');
    await enviar(page);
    await expect(exito(page)).toBeVisible();

    await page.getByRole('button', { name: 'Enviar otra solicitud' }).click();
    await llenarContacto(page);
    await fecha(page).fill('2027-01-16');
    await personas(page).fill('8');
    await mensaje(page).fill('Celebración de cumpleaños.\n¿Hay sillón para niños?');
    await enviar(page);
    await expect(exito(page)).toBeVisible();

    expect(envios).toHaveLength(2);
    expect(envios.map((envio) => Object.keys(envio))).toEqual([CLAVES, CLAVES]);
    expect(envios.map((envio) => [envio.servicio, envio.mensaje])).toEqual([
      ['reserva-grupo', 'Reserva para 12 personas, domingo 17 de enero de 2027.'],
      [
        'reserva-grupo',
        'Reserva para 8 personas, sábado 16 de enero de 2027.\nCelebración de cumpleaños.\n¿Hay sillón para niños?',
      ],
    ]);
  });

  test('R9. Cada valor de personas que no sirve muestra su mensaje y no se envía; 8 sí', async ({
    page,
  }) => {
    const envios = await abrir(page);
    await llenarContacto(page);
    await fecha(page).fill('2027-01-17');
    for (const [valor, texto] of [
      ['', SIN_PERSONAS],
      ['0', POCAS],
      ['7', POCAS],
      ['8.5', SIN_PERSONAS],
      ['-8', SIN_PERSONAS],
      ['ocho', SIN_PERSONAS],
      ['1000', SIN_PERSONAS],
      ['8 personas', SIN_PERSONAS],
    ]) {
      await personas(page).fill(valor);
      await enviar(page);
      await comprobarError(page, 'personas', texto);
      await expect(personas(page)).toBeFocused();
      await expect(personas(page)).toHaveValue(valor);
    }
    expect(envios).toHaveLength(0);

    await personas(page).fill('8');
    await enviar(page);
    await expect(exito(page)).toBeVisible();
    expect(envios).toHaveLength(1);
  });

  test('R10. Cada fecha muestra el mensaje que le toca, junto al campo, y las buenas ninguno', async ({
    page,
  }) => {
    // Sin las casillas marcadas nada se envía: se mira solo el error de la fecha.
    const envios = await abrir(page);
    for (const [valor, texto] of [
      ['', SIN_FECHA],
      ['2027-01-14', PASADA],
      ['2027-01-15', null],
      ['2027-01-19', NO_ABRIMOS],
      ['2027-03-22', null],
      ['2027-03-25', null],
      ['2028-01-15', null],
      ['2028-01-16', LEJOS],
      ['2028-01-18', NO_ABRIMOS],
    ] as const) {
      await fecha(page).fill(valor);
      await enviar(page);
      await comprobarError(page, 'fecha', texto);
    }

    await fecha(page).fill('');
    await fecha(page).focus();
    await page.keyboard.type('01');
    await enviar(page);
    await comprobarError(page, 'fecha', SIN_FECHA);
    expect(envios).toHaveLength(0);
  });

  test('R11. Un viernes la reserva para hoy se envía a las 16:59 y no a las 17:00', async ({
    page,
  }) => {
    const envios = await abrir(page, enColombia('2027-01-15T17:00:00'));
    await llenarContacto(page);
    await fecha(page).fill('2027-01-15');
    await personas(page).fill('12');
    await enviar(page);
    await comprobarError(page, 'fecha', CERRADO_HOY);
    await expect(fecha(page)).toBeFocused();
    expect(envios).toHaveLength(0);

    await page.clock.setFixedTime(enColombia('2027-01-15T16:59:00'));
    await enviar(page);
    await expect(exito(page)).toBeVisible();
    expect(envios.map((envio) => envio.mensaje)).toEqual([
      'Reserva para 12 personas, viernes 15 de enero de 2027.',
    ]);
  });

  for (const caso of [
    {
      // En Tokio ya es sábado 16.
      zona: 'Asia/Tokyo',
      instante: '2027-01-15T20:00:00',
      diaDelNavegador: 16,
      min: '2027-01-15',
      max: '2028-01-15',
      ayer: '2027-01-14',
      hoy: CERRADO_HOY,
    },
    {
      // En Honolulu todavía es viernes 15.
      zona: 'Pacific/Honolulu',
      instante: '2027-01-16T02:00:00',
      diaDelNavegador: 15,
      min: '2027-01-16',
      max: '2028-01-16',
      ayer: '2027-01-15',
      hoy: null,
    },
  ]) {
    test.describe(`navegador en ${caso.zona}`, () => {
      test.use({ timezoneId: caso.zona });

      test(`R12. En ${caso.zona} los límites, los errores y la frase son los de Colombia`, async ({
        page,
      }) => {
        const envios = await abrir(page, enColombia(caso.instante));
        expect(await page.evaluate(() => new Date().getDate())).toBe(caso.diaDelNavegador);
        await expect(fecha(page)).toHaveAttribute('min', caso.min);
        await expect(fecha(page)).toHaveAttribute('max', caso.max);

        await llenarContacto(page);
        await personas(page).fill('12');
        await fecha(page).fill(caso.ayer);
        await enviar(page);
        await comprobarError(page, 'fecha', PASADA);
        await fecha(page).fill(caso.min);
        await enviar(page);
        if (caso.hoy !== null) {
          await comprobarError(page, 'fecha', caso.hoy);
          await fecha(page).fill('2027-01-17');
          await enviar(page);
        }
        await expect(exito(page)).toBeVisible();
        expect(envios.map((envio) => envio.mensaje)).toEqual([
          caso.hoy !== null
            ? 'Reserva para 12 personas, domingo 17 de enero de 2027.'
            : 'Reserva para 12 personas, sábado 16 de enero de 2027.',
        ]);
      });
    });
  }

  test('R13. Con otra opción los campos se ocultan, no se validan ni se envían, y vuelven con lo escrito y sin errores', async ({
    page,
  }) => {
    const envios = await abrir(page);
    await fecha(page).fill('2027-01-19');
    await personas(page).fill('3');
    await enviar(page);
    await comprobarError(page, 'fecha', NO_ABRIMOS);
    await comprobarError(page, 'personas', POCAS);

    await servicio(page).selectOption('otra-consulta');
    await expect(fecha(page)).toBeHidden();
    await expect(page.locator('#form-fecha-ayuda')).toBeHidden();
    await expect(page.locator('label[for="form-fecha"]')).toBeHidden();
    await expect(personas(page)).toBeHidden();
    await expect(page.locator('label[for="form-personas"]')).toBeHidden();

    await servicio(page).selectOption('reserva-grupo');
    await expect(fecha(page)).toBeVisible();
    await expect(fecha(page)).toHaveValue('2027-01-19');
    await expect(personas(page)).toBeVisible();
    await expect(personas(page)).toHaveValue('3');
    await comprobarError(page, 'fecha', null);
    await comprobarError(page, 'personas', null);

    // Con datos malos en los campos ocultos, la otra opción se envía sin ellos.
    await servicio(page).selectOption('otra-consulta');
    await llenarContacto(page);
    await mensaje(page).fill('  ¿Tienen parqueadero?  ');
    await enviar(page);
    await expect(exito(page)).toBeVisible();

    // Y con datos buenos tampoco salen en el mensaje.
    await page.getByRole('button', { name: 'Enviar otra solicitud' }).click();
    await fecha(page).fill('2027-01-17');
    await personas(page).fill('12');
    await servicio(page).selectOption('pqr');
    await llenarContacto(page);
    await mensaje(page).fill('corto');
    await enviar(page);
    await expect(error(page, 'mensaje')).toHaveText(
      'Cuéntanos más: el mensaje debe tener al menos 10 caracteres.',
    );
    await expect(mensaje(page)).toBeFocused();
    await mensaje(page).fill('El asado llegó frío.');
    await enviar(page);
    await expect(exito(page)).toBeVisible();

    expect(envios.map((envio) => [envio.servicio, envio.mensaje])).toEqual([
      ['otra-consulta', '  ¿Tienen parqueadero?  '],
      ['pqr', 'El asado llegó frío.'],
    ]);
    expect(envios.map((envio) => Object.keys(envio))).toEqual([CLAVES, CLAVES]);
  });

  test('R14. Enviar otra solicitud vuelve a la reserva, con los campos vacíos a la vista y los límites del día', async ({
    page,
  }) => {
    await abrir(page);
    await servicio(page).selectOption('otra-consulta');
    await llenarContacto(page);
    await enviar(page);
    await expect(exito(page)).toBeVisible();

    await page.clock.setFixedTime(enColombia('2027-01-16T00:00:00'));
    await page.getByRole('button', { name: 'Enviar otra solicitud' }).click();
    await expect(servicio(page)).toHaveValue('reserva-grupo');
    await expect(fecha(page)).toBeVisible();
    await expect(fecha(page)).toHaveValue('');
    await expect(fecha(page)).toHaveAttribute('min', '2027-01-16');
    await expect(fecha(page)).toHaveAttribute('max', '2028-01-16');
    await expect(personas(page)).toBeVisible();
    await expect(personas(page)).toHaveValue('');
  });

  test('R22. Al volver atrás con otra opción elegida, los campos de reserva siguen ocultos', async ({
    page,
  }) => {
    await abrir(page);
    await servicio(page).selectOption('pqr');
    await page.goto(`${ORIGEN}/legal/terminos/`);
    await page.goBack();
    // El navegador restaura lo elegido: sin eso la prueba no diría nada.
    await expect(servicio(page)).toHaveValue('pqr');
    await expect(fecha(page)).toBeHidden();
    await expect(personas(page)).toBeHidden();
  });

  test('R15. El foco va al primer error en el orden de la pantalla y axe no reporta violaciones', async ({
    page,
  }) => {
    await abrir(page);
    const revisar = async () =>
      (await new AxeBuilder({ page }).include('#contacto').analyze()).violations;
    expect(await revisar()).toEqual([]);

    await mensaje(page).fill('a'.repeat(2001));
    await enviar(page);
    await expect(page.locator('#form-nombre')).toBeFocused();
    await comprobarError(page, 'fecha', SIN_FECHA);
    await comprobarError(page, 'personas', SIN_PERSONAS);
    await expect(error(page, 'mensaje')).toHaveText(MAXIMO);
    for (const campo of ['nombre', 'telefono', 'terminos', 'datos']) {
      await expect(error(page, campo)).toBeVisible();
    }
    expect(await revisar()).toEqual([]);

    await page.locator('#form-nombre').fill('Ana María Pérez');
    await page.locator('#form-telefono').fill('310 774 0572');
    await enviar(page);
    await expect(fecha(page)).toBeFocused();

    await fecha(page).fill('2027-01-17');
    await enviar(page);
    await expect(personas(page)).toBeFocused();
    await comprobarError(page, 'fecha', null);

    await personas(page).fill('12');
    await enviar(page);
    await expect(mensaje(page)).toBeFocused();
    await comprobarError(page, 'personas', null);
  });

  test('R16. El límite de 2000 cuenta la frase: 2000 se envía y 2001 no', async ({ page }) => {
    const envios = await abrir(page);
    await llenarContacto(page);
    await fecha(page).fill('2027-01-17');
    await personas(page).fill('12');
    // La frase mide 54 caracteres y el salto de línea 1.
    await mensaje(page).fill('a'.repeat(1946));
    await enviar(page);
    await expect(error(page, 'mensaje')).toHaveText(MAXIMO);
    await expect(mensaje(page)).toBeFocused();
    expect(envios).toHaveLength(0);

    await mensaje(page).fill('a'.repeat(1945));
    await enviar(page);
    await expect(exito(page)).toBeVisible();
    expect(envios).toHaveLength(1);
    expect([...(envios[0].mensaje as string)]).toHaveLength(2000);
  });

  test('R17. Sin una frase que escribir, el límite cuenta solo el texto', async ({ page }) => {
    await abrir(page);
    await llenarContacto(page);
    await mensaje(page).fill('a'.repeat(2000));
    for (const [dia, cuantos] of [
      ['', '12'],
      ['2027-01-17', ''],
    ]) {
      await fecha(page).fill(dia);
      await personas(page).fill(cuantos);
      await enviar(page);
      await expect(error(page, dia === '' ? 'fecha' : 'personas')).toBeVisible();
      await expect(error(page, 'mensaje')).toBeHidden();
    }
  });

  test('R18. Un error del servidor se muestra como antes y conserva la fecha y las personas', async ({
    page,
  }) => {
    const envios = await abrir(page, HOY, {
      status: 422,
      json: {
        error: 'validacion',
        campos: { nombre: 'Nombre del servidor.', mensaje: 'Mensaje del servidor.' },
      },
    });
    await llenarContacto(page);
    await fecha(page).fill('2027-01-17');
    await personas(page).fill('12');
    await mensaje(page).fill('Llevamos torta.');
    await enviar(page);
    await expect(error(page, 'nombre')).toHaveText('Nombre del servidor.');
    await expect(error(page, 'mensaje')).toHaveText('Mensaje del servidor.');
    await expect(page.locator('#form-nombre')).toBeFocused();
    await expect(fecha(page)).toHaveValue('2027-01-17');
    await expect(personas(page)).toHaveValue('12');
    await expect(mensaje(page)).toHaveValue('Llevamos torta.');
    await comprobarError(page, 'fecha', null);
    await comprobarError(page, 'personas', null);
    expect(envios).toHaveLength(1);
  });

  test('R19. El modo de demostración valida la reserva y no envía nada', async ({ page }) => {
    const envios = await abrir(page);
    await page.locator('#contacto form').evaluate((formulario: HTMLElement) => {
      formulario.dataset.modo = 'demo';
    });
    await llenarContacto(page);
    await enviar(page);
    await comprobarError(page, 'fecha', SIN_FECHA);
    await comprobarError(page, 'personas', SIN_PERSONAS);
    await expect(page.locator('#contacto [role="alert"]')).toHaveText('');

    await fecha(page).fill('2027-01-17');
    await personas(page).fill('12');
    await enviar(page);
    await expect(page.locator('#contacto [role="alert"]')).toHaveText(DEMO);
    expect(envios).toHaveLength(0);
  });

  test('R20. A 320, 360, 768 y 1440 px no hay desborde y los campos miden como los demás', async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    await abrir(page);
    for (const ancho of [320, 360, 768, 1440]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.reload();
      await page.evaluate(() => document.fonts.ready);
      for (const estado of ['sin-errores', 'con-errores']) {
        if (estado === 'con-errores') {
          await mensaje(page).fill('a'.repeat(2001));
          await enviar(page);
          await expect(error(page, 'personas')).toBeVisible();
        }
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          `${ancho}px ${estado}`,
        ).toBeLessThanOrEqual(ancho);
        const referencia = (await servicio(page).boundingBox())!;
        // El alto se compara con otro input en el mismo estado: el select mide distinto.
        const altoEsperado = (await page.locator('#form-nombre').boundingBox())!.height;
        for (const campo of [fecha(page), personas(page)]) {
          const caja = (await campo.boundingBox())!;
          expect(caja.height, `${ancho}px ${estado}`).toBeGreaterThanOrEqual(44);
          expect(caja.height, `${ancho}px ${estado}`).toBeCloseTo(altoEsperado, 0);
          // Hasta 760 px van tan anchos como el selector.
          if (ancho <= 760) {
            expect(caja.width, `${ancho}px ${estado}`).toBeCloseTo(referencia.width, 0);
            expect(caja.x, `${ancho}px ${estado}`).toBeCloseTo(referencia.x, 0);
          }
        }
        // Desde 761 px van lado a lado, alineados arriba y dentro del ancho del selector.
        if (ancho > 760) {
          const dia = (await fecha(page).boundingBox())!;
          const cuantas = (await personas(page).boundingBox())!;
          expect(cuantas.y, `${ancho}px ${estado}`).toBe(dia.y);
          expect(cuantas.x, `${ancho}px ${estado}`).toBeGreaterThan(dia.x + dia.width);
          expect(dia.x, `${ancho}px ${estado}`).toBeCloseTo(referencia.x, 0);
          expect(cuantas.x + cuantas.width, `${ancho}px ${estado}`).toBeCloseTo(
            referencia.x + referencia.width,
            0,
          );
        }
        await page
          .locator('#contacto')
          .screenshot({ path: info.outputPath(`contacto-${ancho}-${estado}.png`) });
      }
    }
  });
});

// El webServer compila con tests/fixtures/formulario.json, que no tiene reserva.
test('R21. Sin reserva-grupo en formulario.json no hay campos de reserva y el formulario valida como antes', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('#contacto form')).toHaveCount(1);
  await expect(page.locator('#form-servicio')).toHaveValue('');
  await expect(page.locator('#form-fecha, #form-personas, [data-reserva]')).toHaveCount(0);
  await expect(page.locator('#contacto')).not.toContainText(AYUDA);

  await page.locator('#contacto [data-enviar]').click();
  await expect(page.locator('#contacto [data-error="servicio"]')).toHaveText('Elige un servicio.');
  await page.locator('#form-servicio').selectOption('otro-servicio');
  await page.locator('#contacto [data-enviar]').click();
  await expect(page.locator('#contacto [data-error="terminos"]')).toBeVisible();
});

test('R23. Sin reserva-grupo, cambiar de servicio y enviar otra solicitud no dan errores de página', async ({
  page,
}) => {
  const errores: string[] = [];
  page.on('pageerror', (error) => errores.push(error.message));
  await page.route('**/api/solicitud.php', (route) =>
    route.fulfill({
      status: 201,
      json: { radicado: 'SW-20270115-0001', fecha: '2027-01-15T10:05:00-05:00' },
    }),
  );
  await page.goto('/');
  await page.locator('#form-nombre').fill('Ana María Pérez');
  await page.locator('#form-telefono').fill('310 774 0572');
  await page.locator('#form-servicio').selectOption('otro-servicio');
  await page.locator('#form-terminos').check();
  await page.locator('#form-datos').check();
  await page.locator('#contacto [data-enviar]').click();
  await page.getByRole('button', { name: 'Enviar otra solicitud' }).click();
  await expect(page.locator('#form-nombre')).toBeFocused();
  expect(errores).toEqual([]);
});
