import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { carta, validarCarta } from '../src/lib/carta.ts';
import { compilar, crearCopia } from './apoyo/copia.ts';

const OCHO_PLATOS = [
  { id: 'asado', nombre: 'Asado huilense', detalle: 'con insulso, arepa y yuca', precio: 34000 },
  { id: 'compartir', nombre: 'Asado para compartir', detalle: 'para 3 personas', precio: 95000 },
  { id: 'costilla', nombre: 'Costilla al horno de leña', detalle: null, precio: 36000 },
  { id: 'sancocho', nombre: 'Sancocho de gallina', detalle: 'solo los domingos', precio: 32000 },
  { id: 'infantil', nombre: 'Plato infantil', detalle: null, precio: 18000 },
  { id: 'envueltos', nombre: 'Envueltos de maíz', detalle: '2 unidades', precio: 8000 },
  { id: 'cholupa', nombre: 'Jugo de cholupa', detalle: null, precio: 9000 },
  { id: 'limonada', nombre: 'Limonada de panela', detalle: 'la jarra', precio: 16000 },
];

const BUENO = { id: 'uno', nombre: 'Uno', detalle: null, precio: 1000 };
const OTRO = { id: 'dos-2', nombre: 'Dos', detalle: 'con todo', precio: 2000 };

function mensajeDe(datos: unknown): string {
  try {
    validarCarta(datos);
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
    return (error as Error).message;
  }
  throw new Error(`validarCarta aceptó ${JSON.stringify(datos)}`);
}

const SEGUNDO = 'src/lib/carta.json: el plato "dos-2" (posición 2), campo';
const MALO_PRECIO =
  'debe ser un número entero desde 1000, sin comillas, puntos ni signo de pesos.';
const MALO_NOMBRE = 'debe ser un texto, sin espacios al inicio ni al final.';
const MALO_DETALLE = 'debe ser un texto sin espacios al inicio ni al final, o null.';
const MALO_ID = 'debe ir en minúsculas sin tilde, solo con letras, dígitos y guiones.';
const SIN_LISTA = 'src/lib/carta.json: la carta debe ser una lista con al menos un plato.';
const SIN_FORMA =
  'src/lib/carta.json: el plato en la posición 2 debe tener los campos id, nombre, detalle, precio.';

test('C1. carta.json trae los ocho platos, en su orden', () => {
  const archivo = JSON.parse(readFileSync('src/lib/carta.json', 'utf8')) as unknown;
  expect(archivo).toEqual(OCHO_PLATOS);
  expect(carta).toEqual(OCHO_PLATOS);
});

test('C3. validarCarta acepta precio 1000 e ids con dígitos y guiones', () => {
  const datos = [
    { ...BUENO, precio: 1000 },
    { ...OTRO, id: '2-por-1' },
  ];
  expect(validarCarta(datos)).toEqual([
    { id: 'uno', nombre: 'Uno', detalle: null, precio: 1000 },
    { id: '2-por-1', nombre: 'Dos', detalle: 'con todo', precio: 2000 },
  ]);
});

test('C3. validarCarta rechaza un precio que no sea un entero desde 1000, como 34.000 con punto de miles', () => {
  for (const precio of [0, 1, 34.000, 999, -1, -34000, 1.5, '34000', '$34.000', null, Number.NaN, Infinity]) {
    expect(mensajeDe([BUENO, { ...OTRO, precio }]), String(precio)).toBe(
      `${SEGUNDO} "precio": ${MALO_PRECIO}`,
    );
  }
});

test('C3. validarCarta rechaza un nombre o un detalle vacío, con espacios o que no sea texto', () => {
  for (const valor of ['', '   ', ' Dos', 'Dos ', 5]) {
    expect(mensajeDe([BUENO, { ...OTRO, nombre: valor }]), `nombre ${valor}`).toBe(
      `${SEGUNDO} "nombre": ${MALO_NOMBRE}`,
    );
    expect(mensajeDe([BUENO, { ...OTRO, detalle: valor }]), `detalle ${valor}`).toBe(
      `${SEGUNDO} "detalle": ${MALO_DETALLE}`,
    );
  }
  expect(mensajeDe([BUENO, { ...OTRO, nombre: null }])).toBe(
    `${SEGUNDO} "nombre": ${MALO_NOMBRE}`,
  );
});

test('C3. validarCarta nombra por su posición el plato con un id mal escrito', () => {
  for (const id of ['', 'Dos', 'dós', 'dos tres', 'dos_tres', 5, null]) {
    expect(mensajeDe([BUENO, { ...OTRO, id }]), String(id)).toBe(
      `src/lib/carta.json: el plato en la posición 2, campo "id": ${MALO_ID}`,
    );
  }
});

test('C3. validarCarta rechaza un id repetido, también si es el último', () => {
  expect(mensajeDe([BUENO, OTRO, { ...OTRO, id: 'tres' }, { ...OTRO }])).toBe(
    'src/lib/carta.json: el plato "dos-2" (posición 4), campo "id": está repetido; ya lo usa el plato en la posición 2.',
  );
});

test('C3. validarCarta rechaza un campo que no existe y uno que falta', () => {
  const sinPrecio = { id: 'dos-2', nombre: 'Dos', detalle: null };
  expect(mensajeDe([BUENO, { ...sinPrecio, precioo: 2000 }])).toBe(
    `${SEGUNDO} "precioo": ese campo no existe; los campos son id, nombre, detalle, precio.`,
  );
  expect(mensajeDe([BUENO, { ...OTRO, foto: 'a.jpg' }])).toBe(
    `${SEGUNDO} "foto": ese campo no existe; los campos son id, nombre, detalle, precio.`,
  );
  expect(mensajeDe([BUENO, sinPrecio])).toBe(`${SEGUNDO} "precio": falta este campo.`);
  expect(mensajeDe([BUENO, { id: 'dos-2', nombre: 'Dos', precio: 1 }])).toBe(
    `${SEGUNDO} "detalle": falta este campo.`,
  );
  expect(mensajeDe([BUENO, { nombre: 'Dos', detalle: null, precio: 1 }])).toBe(
    'src/lib/carta.json: el plato en la posición 2, campo "id": falta este campo.',
  );
});

test('C3. validarCarta rechaza una lista vacía, otra forma y un plato que no es un objeto', () => {
  for (const datos of [[], {}, { platos: [BUENO] }, null, 'carta', 5]) {
    expect(mensajeDe(datos), JSON.stringify(datos)).toBe(SIN_LISTA);
  }
  for (const plato of [null, [], 'asado', 5]) {
    expect(mensajeDe([BUENO, plato]), JSON.stringify(plato)).toBe(SIN_FORMA);
  }
});

test('C3. Una carta mal escrita detiene el build y nombra el plato y el campo', () => {
  test.setTimeout(300_000);
  const { copia, borrar } = crearCopia('carta');
  try {
    const ruta = path.join(copia, 'src', 'lib', 'carta.json');
    const casos = [
      {
        datos: [...OCHO_PLATOS.slice(0, 7), { ...OCHO_PLATOS[7], precio: '$34.000' }],
        mensaje: `src/lib/carta.json: el plato "limonada" (posición 8), campo "precio": ${MALO_PRECIO}`,
      },
      { datos: { platos: OCHO_PLATOS }, mensaje: SIN_LISTA },
    ];
    for (const { datos, mensaje } of casos) {
      writeFileSync(ruta, JSON.stringify(datos));
      const resultado = compilar(copia);
      // En Windows, Node a veces se cae al salir con error y no devuelve 1.
      expect(resultado.estado, resultado.salida).not.toBe(0);
      expect(resultado.salida).toContain(mensaje);
    }
  } finally {
    borrar();
  }
});

test('C2. Un cambio hecho solo en carta.json sale en la portada compilada', () => {
  test.setTimeout(300_000);
  const { copia, borrar } = crearCopia('carta');
  try {
    const platos = OCHO_PLATOS.map((plato) => ({ ...plato }));
    platos[0].precio = 41000;
    platos[3].precio = 42000;
    platos[3].nombre = 'Sancocho trifásico';
    platos[3].detalle = 'solo los sábados';
    platos[7].precio = 43000;
    writeFileSync(path.join(copia, 'src', 'lib', 'carta.json'), JSON.stringify(platos));
    const resultado = compilar(copia);
    expect(resultado.estado, resultado.salida).toBe(0);

    const html = readFileSync(path.join(copia, 'dist', 'index.html'), 'utf8');
    for (const texto of [
      '$41.000',
      '$42.000',
      '$43.000',
      'Sancocho trifásico',
      'solo los sábados',
    ]) {
      expect(html, texto).toContain(texto);
    }
    for (const texto of ['$34.000', '$32.000', '$16.000', 'Sancocho de gallina']) {
      expect(html, texto).not.toContain(texto);
    }
  } finally {
    borrar();
  }
});

// El nombre "Asado huilense" no entra: el h1, el título y el SEO lo dicen a
// propósito, como el plato que anuncia el negocio.
test('C2. Ningún precio ni nombre de plato está escrito en otro archivo de src/', () => {
  const archivos = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .map((archivo) => archivo.split(path.sep).join('/'))
    .filter((archivo) => /\.(?:astro|ts|css|json)$/.test(archivo) && archivo !== 'lib/carta.json');
  expect(archivos).toContain('pages/index.astro');
  const prohibidos = OCHO_PLATOS.flatMap((plato, indice) => [
    String(plato.precio),
    ...(indice === 0 ? [] : [plato.nombre]),
  ]).concat(['34.000', '95.000', '36.000', '32.000', '18.000', '8.000', '9.000', '16.000']);
  for (const archivo of archivos) {
    const texto = readFileSync(path.join('src', archivo), 'utf8');
    for (const prohibido of prohibidos) {
      expect(texto.includes(prohibido), `"${prohibido}" en src/${archivo}`).toBe(false);
    }
  }
});
