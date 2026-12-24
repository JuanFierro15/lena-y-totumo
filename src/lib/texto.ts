// Arreglos de presentación: los textos no cambian, solo cómo se parten en líneas.

/** Une cada hora con su "a. m." o "p. m." con espacios que no dejan partirlas entre líneas. */
export function horasJuntas(texto: string): string {
  return texto.replace(/(\d{1,2}:\d{2}) ([ap])\. m\./g, '$1\u00a0$2.\u00a0m.');
}
