// La carta se cambia en carta.json. Aquí se revisa que esté bien escrita: si no
// lo está, el build se detiene y dice qué corregir.
import datosCarta from './carta.json' with { type: 'json' };

export interface Plato {
  id: string;
  nombre: string;
  detalle: string | null;
  precio: number;
}

const ARCHIVO = 'src/lib/carta.json';
/** Con punto de miles, JSON lee 25.000 como 25: un precio así se rechaza. */
const PRECIO_MINIMO = 1000;
const CAMPOS: readonly string[] = ['id', 'nombre', 'detalle', 'precio'];

function esTextoLimpio(valor: unknown): valor is string {
  return typeof valor === 'string' && valor !== '' && valor === valor.trim();
}

function esId(valor: unknown): valor is string {
  return typeof valor === 'string' && /^[a-z0-9-]+$/.test(valor);
}

export function validarCarta(datos: unknown): Plato[] {
  if (!Array.isArray(datos) || datos.length === 0) {
    throw new Error(`${ARCHIVO}: la carta debe ser una lista con al menos un plato.`);
  }

  const posiciones = new Map<string, number>();
  return datos.map((dato: unknown, indice): Plato => {
    const posicion = indice + 1;
    if (typeof dato !== 'object' || dato === null || Array.isArray(dato)) {
      throw new Error(
        `${ARCHIVO}: el plato en la posición ${posicion} debe tener los campos ${CAMPOS.join(', ')}.`,
      );
    }
    const plato = dato as Record<string, unknown>;
    const quien = esId(plato.id)
      ? `el plato "${plato.id}" (posición ${posicion})`
      : `el plato en la posición ${posicion}`;
    const error = (campo: string, problema: string): Error =>
      new Error(`${ARCHIVO}: ${quien}, campo "${campo}": ${problema}.`);

    // Primero los campos de más: un "precioo" se nombra antes que el "precio" que falta.
    for (const campo of Object.keys(plato)) {
      if (!CAMPOS.includes(campo)) {
        throw error(campo, `ese campo no existe; los campos son ${CAMPOS.join(', ')}`);
      }
    }
    for (const campo of CAMPOS) {
      if (!Object.hasOwn(plato, campo)) {
        throw error(campo, 'falta este campo');
      }
    }

    const { id, nombre, detalle, precio } = plato;
    if (!esId(id)) {
      throw error('id', 'debe ir en minúsculas sin tilde, solo con letras, dígitos y guiones');
    }
    const repetido = posiciones.get(id);
    if (repetido !== undefined) {
      throw error('id', `está repetido; ya lo usa el plato en la posición ${repetido}`);
    }
    posiciones.set(id, posicion);
    if (!esTextoLimpio(nombre)) {
      throw error('nombre', 'debe ser un texto, sin espacios al inicio ni al final');
    }
    if (detalle !== null && !esTextoLimpio(detalle)) {
      throw error('detalle', 'debe ser un texto sin espacios al inicio ni al final, o null');
    }
    if (typeof precio !== 'number' || !Number.isInteger(precio) || precio < PRECIO_MINIMO) {
      throw error(
        'precio',
        `debe ser un número entero desde ${PRECIO_MINIMO}, sin comillas, puntos ni signo de pesos`,
      );
    }
    return { id, nombre, detalle, precio };
  });
}

export const carta: Plato[] = validarCarta(datosCarta);
