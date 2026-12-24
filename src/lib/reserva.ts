// Reserva para grupos: las reglas del día y de las personas, y el texto que se
// envía. Funciones puras: reciben el instante actual y no tocan la página.

import { abreElDia, CIERRE, minutosDe } from './horario.ts';

export const SERVICIO_RESERVA = 'reserva-grupo';

const MINIMO_PERSONAS = 8;
/** Colombia está en UTC-5 todo el año. */
const DESFASE_COLOMBIA_MS = 5 * 3_600_000;
const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** El reloj de Colombia en ese instante: se lee con los métodos UTC. */
function relojColombia(instante: Date): Date {
  return new Date(instante.getTime() - DESFASE_COLOMBIA_MS);
}

/** Fecha AAAA-MM-DD como número, para comparar también años de más de cuatro cifras. */
function comoNumero(fecha: string): number {
  return Number(fecha.replaceAll('-', ''));
}

/** La fecha de hoy en Colombia (AAAA-MM-DD), mire desde donde mire el visitante. */
export function hoyEnColombia(instante: Date): string {
  return relojColombia(instante).toISOString().slice(0, 10);
}

/** El mismo día del año siguiente; el 29 de febrero pasa al 28. */
export function ultimoDiaReservable(instante: Date): string {
  const hoy = hoyEnColombia(instante);
  const mesDia = hoy.slice(5) === '02-29' ? '02-28' : hoy.slice(5);
  return `${Number(hoy.slice(0, 4)) + 1}-${mesDia}`;
}

/** Lo que impide reservar ese día, o null. `fecha` es el valor de un input de tipo date. */
export function errorFecha(fecha: string, instante: Date): string | null {
  if (!/^\d{4,}-\d{2}-\d{2}$/.test(fecha)) {
    return 'Elige el día de la visita.';
  }
  const hoy = hoyEnColombia(instante);
  if (comoNumero(fecha) < comoNumero(hoy)) {
    return 'Ese día ya pasó. Elige otro.';
  }
  const reloj = relojColombia(instante);
  const minutos = reloj.getUTCHours() * 60 + reloj.getUTCMinutes();
  if (fecha === hoy && minutos >= minutosDe(CIERRE) && abreElDia(fecha)) {
    return 'Por hoy ya cerramos. Elige otro día.';
  }
  // El calendario no entiende años de más de cuatro cifras: esos quedan fuera del plazo.
  if (fecha.length === 10 && !abreElDia(fecha)) {
    return 'Ese día no abrimos. Elige viernes, sábado, domingo o festivo.';
  }
  if (comoNumero(fecha) > comoNumero(ultimoDiaReservable(instante))) {
    return 'Elige un día de los próximos 12 meses.';
  }
  return null;
}

/** Lo que impide reservar para esas personas, o null. */
export function errorPersonas(texto: string): string | null {
  const personas = texto.trim();
  if (!/^\d{1,3}$/.test(personas)) {
    return 'Escribe cuántas personas vienen, solo el número.';
  }
  if (Number(personas) < MINIMO_PERSONAS) {
    return 'Para menos de 8 no hace falta reservar: los esperamos.';
  }
  return null;
}

/**
 * El `mensaje` de una reserva: la frase con los datos y, si lo hay, el texto de
 * la persona en la línea siguiente. Recibe una fecha y unas personas sin errores.
 */
export function mensajeReserva(fecha: string, personas: string, texto: string): string {
  const dia = new Date(Date.parse(fecha));
  const nombreDia = NOMBRES_DIA[dia.getUTCDay()];
  const mes = MESES[dia.getUTCMonth()];
  const frase = `Reserva para ${Number(personas)} personas, ${nombreDia} ${dia.getUTCDate()} de ${mes} de ${dia.getUTCFullYear()}.`;
  const propio = texto.trim();
  return propio === '' ? frase : `${frase}\n${propio}`;
}
