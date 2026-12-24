// Qué foto acompaña a cada plato de carta.json, por su id. El orden es el de la
// composición de la carta. Un plato que no está aquí sale en la fila de texto.
import type { ImageMetadata } from 'astro';
import asado from '../assets/fotos/asado.jpg';
import compartir from '../assets/fotos/compartir.jpg';
import costilla from '../assets/fotos/costilla.jpg';
import envueltos from '../assets/fotos/envueltos.jpg';
import sancocho from '../assets/fotos/sancocho.jpg';

export interface FotoDePlato {
  id: string;
  imagen: ImageMetadata;
  alt: string;
  /** Punto de la foto que se conserva al recortarla (`object-position`). */
  encuadre?: string;
}

export const fotosDePlatos: readonly [
  FotoDePlato,
  FotoDePlato,
  FotoDePlato,
  FotoDePlato,
  FotoDePlato,
] = [
  {
    id: 'asado',
    imagen: asado,
    alt: 'Cerdo asado con insulso, arepa y yuca, servido en barro sobre hoja de plátano',
  },
  {
    id: 'sancocho',
    imagen: sancocho,
    alt: 'Plato de barro con sancocho de gallina, yuca, plátano y mazorca, con arroz y aguacate al lado',
    encuadre: '50% 62%',
  },
  {
    id: 'compartir',
    imagen: compartir,
    alt: 'Bandeja de cerdo asado con arepas, yuca e insulsos, vista desde arriba',
  },
  {
    id: 'costilla',
    imagen: costilla,
    alt: 'Costillar de cerdo sobre la parrilla',
  },
  {
    id: 'envueltos',
    imagen: envueltos,
    alt: 'Dos envueltos de maíz en hoja de mazorca, uno abierto',
  },
];
