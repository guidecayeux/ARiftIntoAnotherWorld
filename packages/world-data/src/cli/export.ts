/**
 * Writes the world model JSON, e.g. for an external 3D engine, and its JSON Schema next to it
 * (`world.json` → `world.schema.json`).
 * Usage: pnpm export:world [--content <dir>] [--out <file>]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadWorldOrThrow } from '../loader.ts';
import { worldModelJsonSchema } from '../model-schema.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const { values } = parseArgs({
  options: {
    content: { type: 'string', default: path.join(repoRoot, 'content') },
    out: { type: 'string', default: path.join(repoRoot, 'dist/world.json') },
  },
});

const world = await loadWorldOrThrow(path.resolve(values.content));
const out = path.resolve(values.out);
const schemaOut = out.replace(/(\.json)?$/, '.schema.json');
await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(world.toModel(), null, 2) + '\n');
await writeFile(schemaOut, JSON.stringify(worldModelJsonSchema(), null, 2) + '\n');
console.log(`World model written to ${out}, its JSON Schema to ${schemaOut}`);
