/**
 * Writes the world model JSON, e.g. for an external 3D engine.
 * Usage: pnpm export:world [--content <dir>] [--out <file>]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadWorldOrThrow } from '../loader.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const { values } = parseArgs({
  options: {
    content: { type: 'string', default: path.join(repoRoot, 'content') },
    out: { type: 'string', default: path.join(repoRoot, 'dist/world.json') },
  },
});

const world = await loadWorldOrThrow(path.resolve(values.content));
await mkdir(path.dirname(path.resolve(values.out)), { recursive: true });
await writeFile(path.resolve(values.out), JSON.stringify(world.toModel(), null, 2) + '\n');
console.log(`World model written to ${path.resolve(values.out)}`);
