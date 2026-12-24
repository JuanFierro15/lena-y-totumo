import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  abreElDia,
  estadoEn,
  festivosColombia,
  HORARIO_DIAS,
  HORARIO_HORAS,
} from '../src/lib/horario.ts';

const ABIERTO = 'Abierto ahora, hasta las 5:00 p. m.';
const HOY = 'Hoy abrimos a las 11:30 a. m.';
const MANANA = 'Cerrado ahora. Abrimos mañana a las 11:30 a. m.';
const VIERNES = 'Cerrado ahora. Abrimos el viernes a las 11:30 a. m.';

/** Instante dado en hora de Colombia. */
function enColombia(fechaHora: string): Date {
  return new Date(`${fechaHora}-05:00`);
}

function fechas(anio: number, dias: string): string[] {
  return dias.split(' ').map((dia) => `${anio}-${dia}`);
}

test('H1. Los textos del horario para la página', () => {
  expect(HORARIO_DIAS).toBe('Viernes a domingo y festivos');
  expect(HORARIO_HORAS).toBe('11:30 a. m. a 5:00 p. m.');
});

test('H2. festivosColombia devuelve los 19 festivos de 2027 y de 2028, en orden', () => {
  expect(festivosColombia(2027)).toEqual(
    fechas(
      2027,
      '01-01 01-11 03-22 03-25 03-26 05-01 05-10 05-31 06-07 07-05 07-12 07-20 08-07 08-16 10-18 11-01 11-15 12-08 12-25',
    ),
  );
  expect(festivosColombia(2028)).toEqual(
    fechas(
      2028,
      '01-01 01-10 03-20 04-13 04-14 05-01 05-29 06-19 06-26 07-03 07-10 07-20 08-07 08-21 10-16 11-06 11-13 12-08 12-25',
    ),
  );
});

// En 2030 el Sagrado Corazón y San Pedro caen el mismo lunes, el 1 de julio.
test('H3. festivosColombia no repite la fecha cuando dos festivos caen el mismo día', () => {
  expect(festivosColombia(2030)).toEqual(
    fechas(
      2030,
      '01-01 01-07 03-25 04-18 04-19 05-01 06-03 06-24 07-01 07-15 07-20 08-07 08-19 10-14 11-04 11-11 12-08 12-25',
    ),
  );
});

test('H4. abreElDia: viernes, sábado, domingo y festivos', () => {
  for (const fecha of ['2027-01-15', '2027-01-16', '2027-01-17', '2027-01-11', '2027-07-20']) {
    expect(abreElDia(fecha), fecha).toBe(true);
  }
  for (const fecha of ['2027-01-18', '2027-01-19', '2027-01-13', '2027-01-14', '2027-07-19']) {
    expect(abreElDia(fecha), fecha).toBe(false);
  }
});

test('H5. estadoEn cambia en el segundo exacto de abrir y de cerrar', () => {
  const casos = [
    ['2027-01-17T00:00:00', false, HOY],
    ['2027-01-17T11:29:59', false, HOY],
    ['2027-01-17T11:30:00', true, ABIERTO],
    ['2027-01-17T16:59:59', true, ABIERTO],
    ['2027-01-17T17:00:00', false, VIERNES],
    ['2027-01-16T17:00:00', false, MANANA],
  ] as const;
  for (const [fechaHora, abierto, texto] of casos) {
    expect(estadoEn(enColombia(fechaHora)), fechaHora).toEqual({ abierto, texto });
  }
});

test('H6. estadoEn da el texto de cada caso de calendario', () => {
  const casos = [
    ['2027-01-11T12:00:00', ABIERTO],
    ['2027-07-12T12:00:00', ABIERTO],
    ['2027-01-18T12:00:00', VIERNES],
    ['2027-01-14T20:00:00', MANANA],
    ['2027-12-31T17:00:00', MANANA],
    ['2027-01-10T17:00:00', MANANA],
    ['2027-07-19T09:00:00', MANANA],
    ['2027-07-20T12:00:00', ABIERTO],
    ['2027-07-20T17:00:00', VIERNES],
    ['2027-07-18T17:00:00', 'Cerrado ahora. Abrimos el martes a las 11:30 a. m.'],
    ['2027-03-23T12:00:00', 'Cerrado ahora. Abrimos el jueves a las 11:30 a. m.'],
  ] as const;
  for (const [fechaHora, texto] of casos) {
    expect(estadoEn(enColombia(fechaHora)).texto, fechaHora).toBe(texto);
  }
});

// Las 02:00 UTC del sábado son todavía las 9 p. m. del viernes en Colombia.
test('H7. estadoEn usa la fecha de Colombia y no la de UTC', () => {
  expect(estadoEn(new Date('2027-01-16T02:00:00Z'))).toEqual({ abierto: false, texto: MANANA });
  expect(estadoEn(new Date('2027-01-18T02:00:00Z'))).toEqual({ abierto: false, texto: VIERNES });
});

const LECTOR =
  'const { estadoEn } = await import(process.argv[1]);' +
  'const instantes = JSON.parse(process.argv[2]);' +
  'process.stdout.write(JSON.stringify({' +
  '  desfase: new Date("2027-01-15T12:00:00Z").getTimezoneOffset(),' +
  '  textos: instantes.map((instante) => estadoEn(new Date(instante)).texto),' +
  '}));';

test('H8. estadoEn no depende de la zona horaria de quien mira', () => {
  const modulo = pathToFileURL(path.resolve('src', 'lib', 'horario.ts')).href;
  const instantes = [
    '2027-01-17T11:29:59-05:00',
    '2027-01-17T11:30:00-05:00',
    '2027-01-17T17:00:00-05:00',
    '2027-12-31T17:00:00-05:00',
  ];
  for (const [zona, desfase] of [
    ['Asia/Tokyo', -540],
    ['America/Los_Angeles', 480],
    ['America/Bogota', 300],
  ] as const) {
    const resultado = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', LECTOR, modulo, JSON.stringify(instantes)],
      { env: { ...process.env, TZ: zona }, encoding: 'utf8', timeout: 30_000 },
    );
    expect(resultado.status, `${zona}: ${resultado.stderr}`).toBe(0);
    expect(JSON.parse(resultado.stdout), zona).toEqual({
      desfase,
      textos: [HOY, ABIERTO, VIERNES, MANANA],
    });
  }
});
