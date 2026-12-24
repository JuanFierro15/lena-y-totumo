// Horario del restaurante. Funciones puras y sin dependencias: sirven igual en el
// build y en el navegador, y no dependen de la zona horaria de quien mira.

export const HORARIO_DIAS = 'Viernes a domingo y festivos';
export const HORARIO_HORAS = '11:30 a. m. a 5:00 p. m.';

const APERTURA = 11 * 60 + 30;
const CIERRE = 17 * 60;
const DIA_MS = 86_400_000;
/** Colombia está en UTC-5 todo el año. */
const DESFASE_COLOMBIA_MS = 5 * 3_600_000;
const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function fechaTexto(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function diaSemana(ms: number): number {
  return new Date(ms).getUTCDay();
}

function alLunes(ms: number): number {
  return ms + ((8 - diaSemana(ms)) % 7) * DIA_MS;
}

/** Domingo de Pascua del calendario gregoriano. */
function pascua(anio: number): number {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const h =
    (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const resto = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return Date.UTC(anio, Math.floor(resto / 31) - 1, (resto % 31) + 1);
}

/**
 * Festivos de Colombia como fechas AAAA-MM-DD, en orden. Vale desde 2027: el
 * 9 de julio es festivo por la Ley 2578 de 2026.
 */
export function festivosColombia(anio: number): string[] {
  const dia = (mes: number, numero: number): number => Date.UTC(anio, mes - 1, numero);
  const fijos = [dia(1, 1), dia(5, 1), dia(7, 20), dia(8, 7), dia(12, 8), dia(12, 25)];
  const trasladados = [
    dia(1, 6),
    dia(3, 19),
    dia(6, 29),
    dia(7, 9),
    dia(8, 15),
    dia(10, 12),
    dia(11, 1),
    dia(11, 11),
  ].map(alLunes);
  const domingo = pascua(anio);
  const dePascua = [-3, -2, 43, 64, 71].map((dias) => domingo + dias * DIA_MS);
  // Dos festivos pueden caer el mismo lunes: la fecha va una sola vez.
  return [...new Set([...fijos, ...trasladados, ...dePascua].map(fechaTexto))].sort();
}

/** Si el restaurante abre en esa fecha (AAAA-MM-DD). */
export function abreElDia(fecha: string): boolean {
  const dia = diaSemana(Date.parse(fecha));
  return (
    dia === 5 || dia === 6 || dia === 0 || festivosColombia(Number(fecha.slice(0, 4))).includes(fecha)
  );
}

export function estadoEn(instante: Date): { abierto: boolean; texto: string } {
  const local = new Date(instante.getTime() - DESFASE_COLOMBIA_MS);
  const hoy = local.getTime();
  const minutos = local.getUTCHours() * 60 + local.getUTCMinutes();

  if (abreElDia(fechaTexto(hoy))) {
    if (minutos < APERTURA) {
      return { abierto: false, texto: 'Hoy abrimos a las 11:30 a. m.' };
    }
    if (minutos < CIERRE) {
      return { abierto: true, texto: 'Abierto ahora, hasta las 5:00 p. m.' };
    }
  }

  let dias = 1;
  while (!abreElDia(fechaTexto(hoy + dias * DIA_MS))) {
    dias += 1;
  }
  const cuando = dias === 1 ? 'mañana' : `el ${NOMBRES_DIA[diaSemana(hoy + dias * DIA_MS)]}`;
  return { abierto: false, texto: `Cerrado ahora. Abrimos ${cuando} a las 11:30 a. m.` };
}
