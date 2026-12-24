import { test, expect } from '@playwright/test';
import { enlaceWhatsApp, formatoPesos, negocio, SITIO_DE_MUESTRA } from '../src/lib/negocio.ts';
import { configuracionSeo } from '../src/lib/configuracion-seo.ts';

test('N1. Los datos del negocio son los de Leña y Totumo y el sitio es de muestra', () => {
  expect(negocio).toEqual({
    nombre: 'Leña y Totumo',
    whatsapp: '573000000001',
    whatsappVisible: '300 000 0001',
    correo: 'hola@ejemplo.com',
    direccion: 'Kilómetro 0 vía de ejemplo',
    zona: 'a las afueras de Neiva',
    ciudad: 'Neiva',
    departamento: 'Huila',
  });
  expect(SITIO_DE_MUESTRA).toBe(true);
});

test('N2. La configuración de SEO es la del asado huilense en Neiva', () => {
  expect(configuracionSeo).toEqual({
    servicio: 'asado huilense',
    variantes: ['restaurante', 'asadero'],
    ciudad: 'Neiva',
  });
});

test('N3. formatoPesos pone punto de miles, sin espacio ni decimales', () => {
  expect(formatoPesos(0)).toBe('$0');
  expect(formatoPesos(999)).toBe('$999');
  expect(formatoPesos(1000)).toBe('$1.000');
  expect(formatoPesos(34000)).toBe('$34.000');
  expect(formatoPesos(1250000)).toBe('$1.250.000');
  expect(formatoPesos(34000.6)).toBe('$34.001');
});

test('N4. enlaceWhatsApp codifica el mensaje y al decodificarlo sale igual', () => {
  const mensaje = '¿Está & #1?\nSí';
  const enlace = enlaceWhatsApp(mensaje);
  expect(enlace).toBe(
    'https://wa.me/573000000001?text=%C2%BFEst%C3%A1%20%26%20%231%3F%0AS%C3%AD',
  );
  const url = new URL(enlace);
  expect(url.searchParams.get('text')).toBe(mensaje);
  expect(url.hash).toBe('');
});
