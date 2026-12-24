// Datos del negocio. Este es un restaurante ficticio: son datos de ejemplo.
export const negocio = {
  nombre: 'Leña y Totumo',
  whatsapp: '573000000001',
  whatsappVisible: '300 000 0001',
  correo: 'hola@ejemplo.com',
  direccion: 'Kilómetro 0 vía de ejemplo',
  zona: 'a las afueras de Neiva',
  ciudad: 'Neiva',
  departamento: 'Huila',
} as const;

/**
 * Solo va en `true` en un sitio de muestra con un negocio ficticio: ninguna
 * página se indexa y el pie lo avisa. En el sitio de un cliente queda en `false`.
 */
export const SITIO_DE_MUESTRA: boolean = true;

export function enlaceWhatsApp(mensaje: string): string {
  return `https://wa.me/${negocio.whatsapp}?text=${encodeURIComponent(mensaje)}`;
}

/** Pesos colombianos sin decimales y con punto de miles. */
export function formatoPesos(valor: number): string {
  return `$${String(Math.round(valor)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}
