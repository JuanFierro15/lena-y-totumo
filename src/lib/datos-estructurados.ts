// El JSON-LD de la portada: lo que leen los buscadores. Sale de los mismos datos
// que la página, así que no se escribe nada dos veces.

import { carta } from './carta.ts';
import { APERTURA, CIERRE } from './horario.ts';
import { negocio } from './negocio.ts';

/** `url` es la dirección canónica de la portada e `imagen` la de la imagen para redes. */
export function datosEstructurados(url: string, imagen: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: negocio.nombre,
    url,
    image: imagen,
    telephone: `+${negocio.whatsapp}`,
    address: {
      '@type': 'PostalAddress',
      streetAddress: negocio.direccion,
      addressLocality: negocio.ciudad,
      addressRegion: negocio.departamento,
      addressCountry: 'CO',
    },
    servesCuisine: 'Asado huilense',
    acceptsReservations: true,
    openingHoursSpecification: {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Friday', 'Saturday', 'Sunday', 'PublicHolidays'],
      opens: APERTURA,
      closes: CIERRE,
    },
    hasMenu: {
      '@type': 'Menu',
      hasMenuItem: carta.map((plato) => ({
        '@type': 'MenuItem',
        name: plato.nombre,
        ...(plato.detalle !== null && { description: plato.detalle }),
        offers: { '@type': 'Offer', price: String(plato.precio), priceCurrency: 'COP' },
      })),
    },
  };
}
