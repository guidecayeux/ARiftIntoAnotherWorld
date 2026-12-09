/**
 * Creates a new entry folder from a template.
 * Usage: pnpm new <type> <id> [--title "Title"] [--set key=value]... [--content <dir>]
 *   <type> is an entry type or its folder: body|bodies, settlement|settlements, probe, faction,
 *   character, technology, event.
 * Example: pnpm new settlement ceres-station --title "Station Cérès" --set body=ceres --set founded=2210
 */
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ENTRY_FOLDERS, ENTRY_TYPES } from '../schemas.ts';
import { parseEntryType, scaffoldEntry } from '../scaffold.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    content: { type: 'string', default: path.join(repoRoot, 'content') },
    title: { type: 'string' },
    set: { type: 'string', multiple: true, default: [] },
  },
});

function fail(message: string): never {
  console.error(`${message}\nUsage: pnpm new <type> <id> [--title "Title"] [--set key=value]...`);
  process.exit(1);
}

const [typeArg, id] = positionals;
if (!typeArg || !id) fail('Missing <type> or <id>.');
const type = parseEntryType(typeArg);
if (!type) fail(`Unknown type "${typeArg}" (expected one of ${ENTRY_TYPES.join(', ')}).`);

const fields: Record<string, string> = {};
for (const pair of values.set) {
  const match = /^([A-Za-z]\w*)=(.*)$/.exec(pair);
  if (!match) fail(`Invalid --set "${pair}" (expected key=value).`);
  fields[match[1]!] = match[2]!;
}

const contentDir = path.resolve(values.content);
for (const other of ENTRY_TYPES) {
  const ids = await readdir(path.join(contentDir, ENTRY_FOLDERS[other])).catch((): string[] => []);
  if (ids.includes(id)) fail(`The id "${id}" is already used by ${ENTRY_FOLDERS[other]}/${id}.`);
}

let files: Record<string, string>;
try {
  files = scaffoldEntry(type, id, { ...(values.title && { title: values.title }), fields });
} catch (error) {
  fail((error as Error).message);
}
for (const [rel, content] of Object.entries(files)) {
  const file = path.join(contentDir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content, { flag: 'wx' });
  console.log(`Created ${path.relative(process.cwd(), file)}`);
}
console.log('Fill in the TODO fields, then run `pnpm test` to validate the content.');
