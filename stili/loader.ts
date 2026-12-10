// Loader per i StylePack in `stili/<id>/style.json` validati con `StylePackSchema`.
// Solo TypeScript cancellabile: eseguibile direttamente da Node (--experimental-strip-types).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StylePackSchema, type StylePack } from './schema.ts';

export const STILI_DIR = path.dirname(fileURLToPath(import.meta.url));
const SLUG_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type LoaderOptions = {
  dir?: string;
};

export type ListStylesOptions = LoaderOptions & {
  includiFixture?: boolean;
};

export function caricaStile(id: string, opz: LoaderOptions = {}): StylePack {
  if (typeof id !== 'string' || !SLUG_ID_RE.test(id)) {
    throw new Error(`ID stile non valido: "${String(id)}" (atteso slug lowercase, es. blackden-v1)`);
  }

  const baseDir = opz.dir ?? STILI_DIR;
  const filePath = path.join(baseDir, id, 'style.json');
  if (!fs.existsSync(filePath)) {
    throw new Error(`Stile "${id}" non trovato: manca ${filePath}`);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    throw new Error(`JSON non valido in ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
  }

  const parsed = StylePackSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`).join('; ');
    throw new Error(`StylePack "${id}" non valido: ${details}`);
  }

  if (parsed.data.meta.id !== id) {
    throw new Error(`Mismatch ID stile: cartella "${id}" ma meta.id è "${parsed.data.meta.id}"`);
  }

  return parsed.data;
}

export function elencaStili(opz: ListStylesOptions = {}): StylePack[] {
  const baseDir = opz.dir ?? STILI_DIR;
  const includiFixture = opz.includiFixture ?? false;
  if (!fs.existsSync(baseDir)) return [];

  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  const styles: StylePack[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || !SLUG_ID_RE.test(entry.name)) continue;
    const stylePath = path.join(baseDir, entry.name, 'style.json');
    if (!fs.existsSync(stylePath)) continue;

    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(stylePath, 'utf8'));
    } catch {
      continue;
    }

    const parsed = StylePackSchema.safeParse(raw);
    if (!parsed.success) continue;
    if (parsed.data.meta.id !== entry.name) continue;
    if (!includiFixture && parsed.data.meta.fixture) continue;

    styles.push(parsed.data);
  }

  styles.sort((a, b) => {
    if (a.meta.id === 'blackden-v1') return -1;
    if (b.meta.id === 'blackden-v1') return 1;
    return a.meta.id.localeCompare(b.meta.id);
  });

  return styles;
}
