// Copias temporales del repositorio para compilar con otros datos sin tocar el
// checkout, como las de tests/sitio-de-muestra.spec.ts.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { borrarCopia, enlazarNodeModules } from '../../scripts/probar-cliente.mjs';

const RAIZ = process.cwd();
const NO_SE_COPIA =
  /^(?:node_modules|test-results|playwright-report|dist(?:-.+)?|\.env.*|\.(?:git|astro|codegraph|cliente-simulado))$/;
const VARIABLES = [
  'SITIO_DEMO',
  'SITIO_PRUEBAS',
  'SITIO_PRUEBA_SEO',
  'SITIO_FINAL',
  'LEGAL_ORIGEN_PRUEBAS',
  'FORMULARIO_ORIGEN_PRUEBAS',
];

export function crearCopia(grupo: string): { copia: string; borrar: () => void } {
  const carpeta = path.join(RAIZ, 'test-results', grupo);
  mkdirSync(carpeta, { recursive: true });
  const base = mkdtempSync(path.join(carpeta, 'caso-'));
  // borrarCopia solo limpia una carpeta con este nombre.
  const copia = path.join(base, '.cliente-simulado');
  mkdirSync(copia);
  for (const nombre of readdirSync(RAIZ)) {
    if (!NO_SE_COPIA.test(nombre)) {
      cpSync(path.join(RAIZ, nombre), path.join(copia, nombre), { recursive: true });
    }
  }
  enlazarNodeModules(path.join(RAIZ, 'node_modules'), path.join(copia, 'node_modules'));
  return {
    copia,
    borrar: () => {
      borrarCopia(base);
      rmSync(base, { recursive: true, force: true });
    },
  };
}

export function compilar(copia: string): { estado: number | null; salida: string } {
  const env: Record<string, string | undefined> = { ...process.env };
  for (const clave of VARIABLES) delete env[clave];
  rmSync(path.join(copia, 'dist'), { recursive: true, force: true });
  const resultado = spawnSync(
    process.execPath,
    [path.join('node_modules', 'astro', 'bin', 'astro.mjs'), 'build'],
    {
      cwd: copia,
      env: { ...env, SITIO_URL: 'https://ejemplo.com' },
      encoding: 'utf8',
      timeout: 120_000,
    },
  );
  return {
    estado: resultado.status,
    salida: `${resultado.stdout ?? ''}\n${resultado.stderr ?? ''}`,
  };
}
