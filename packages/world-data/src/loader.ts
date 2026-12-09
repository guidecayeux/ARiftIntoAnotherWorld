import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import type { z } from 'zod';
import { compareFuzzyDates, type FuzzyDate } from './dates.ts';
import { LOCALES, isLocale, type Locale } from './locales.ts';
import {
  ENTRY_FOLDERS,
  ENTRY_SCHEMAS,
  ENTRY_TYPES,
  ID_PATTERN,
  REFERENCE_FIELDS,
  localizedFrontmatterSchema,
  worldSettingsSchema,
  type EntryType,
} from './schemas.ts';
import { World, type AnyEntry, type LocalizedText } from './world.ts';

export interface ContentIssue {
  /** File or folder path, relative to the content directory. */
  file: string;
  message: string;
}

export class ContentError extends Error {
  readonly issues: ContentIssue[];
  constructor(issues: ContentIssue[]) {
    super(
      `Invalid content (${issues.length} issue${issues.length > 1 ? 's' : ''}):\n` +
        issues.map((i) => `  - ${i.file}: ${i.message}`).join('\n'),
    );
    this.name = 'ContentError';
    this.issues = issues;
  }
}

export interface LoadResult {
  world: World | null;
  issues: ContentIssue[];
}

const ENTRY_DATA_FILE = 'entry.yaml';
const SETTINGS_FILE = 'world.yaml';

function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length ? `${issue.path.join('.')}: ` : '') + issue.message)
    .join('; ');
}

function splitFrontmatter(source: string): { frontmatter: unknown; body: string } {
  const text = source.replace(/^\uFEFF/, '');
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!match) return { frontmatter: {}, body: text };
  return { frontmatter: parseYaml(match[1] ?? '') ?? {}, body: text.slice(match[0].length) };
}

async function readDirNames(dir: string, kind: 'dirs' | 'files'): Promise<string[]> {
  try {
    const dirents = await readdir(dir, { withFileTypes: true });
    return dirents
      .filter((d) => (kind === 'dirs' ? d.isDirectory() : d.isFile()))
      .map((d) => d.name)
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

async function loadEntry(
  contentDir: string,
  type: EntryType,
  id: string,
  issues: ContentIssue[],
): Promise<AnyEntry | null> {
  const rel = `${ENTRY_FOLDERS[type]}/${id}`;
  const dir = path.join(contentDir, rel);
  const report = (file: string, message: string) =>
    issues.push({ file: `${rel}/${file}`, message });
  let ok = true;

  if (!ID_PATTERN.test(id)) {
    issues.push({ file: rel, message: 'folder name must be a kebab-case id' });
    ok = false;
  }

  const files = await readDirNames(dir, 'files');
  let data: unknown = null;
  if (!files.includes(ENTRY_DATA_FILE)) {
    report(ENTRY_DATA_FILE, 'missing file');
    ok = false;
  } else {
    const parsed = ENTRY_SCHEMAS[type].safeParse(
      parseYaml(await readFile(path.join(dir, ENTRY_DATA_FILE), 'utf8')) ?? {},
    );
    if (parsed.success) data = parsed.data;
    else {
      report(ENTRY_DATA_FILE, formatZodError(parsed.error));
      ok = false;
    }
  }

  const texts: Partial<Record<Locale, LocalizedText>> = {};
  for (const file of files) {
    if (file === ENTRY_DATA_FILE) continue;
    const locale = file.replace(/\.md$/, '');
    if (!file.endsWith('.md') || !isLocale(locale)) {
      report(file, `unexpected file (expected ${ENTRY_DATA_FILE} or ${LOCALES.join('/')}.md)`);
      continue;
    }
    const { frontmatter, body } = splitFrontmatter(await readFile(path.join(dir, file), 'utf8'));
    const parsed = localizedFrontmatterSchema.safeParse(frontmatter);
    if (!parsed.success) {
      report(file, formatZodError(parsed.error));
      ok = false;
      continue;
    }
    texts[locale] = { ...parsed.data, markdown: body.trim() };
  }
  if (Object.keys(texts).length === 0) {
    issues.push({
      file: rel,
      message: `needs at least one of ${LOCALES.map((l) => `${l}.md`).join(', ')}`,
    });
    ok = false;
  }

  return ok ? ({ id, type, data, texts } as AnyEntry) : null;
}

/** Cross-entry checks: references, wikilinks, date ordering. */
export function validateWorld(world: World): ContentIssue[] {
  const issues: ContentIssue[] = [];
  for (const entry of world.list()) {
    const file = `${ENTRY_FOLDERS[entry.type]}/${entry.id}`;
    const messages = new Set<string>();
    const report = (message: string) => {
      if (!messages.has(message)) issues.push({ file, message });
      messages.add(message);
    };
    const allowedByField = new Map<string, readonly EntryType[]>(
      (
        REFERENCE_FIELDS[entry.type] as ReadonlyArray<{
          field: string;
          allowed: readonly EntryType[];
        }>
      ).map((r) => [r.field, r.allowed]),
    );

    for (const { via, target } of world.references(entry.id)) {
      const where = via === null ? `wikilink [[${target}]]` : `${via}: "${target}"`;
      const found = world.get(target);
      if (!found) {
        report(`${where} points to an unknown entry`);
        continue;
      }
      if (via === null) continue;
      if (target === entry.id) report(`${where} references itself`);
      const allowed = allowedByField.get(via);
      if (allowed && !allowed.includes(found.type)) {
        report(`${where} must be a ${allowed.join(' or ')}, not a ${found.type}`);
      }
    }

    const ordered = (from: FuzzyDate | undefined, to: FuzzyDate | undefined, label: string) => {
      if (from && to && compareFuzzyDates(to, from) < 0) report(`${label} is before its start`);
    };
    switch (entry.type) {
      case 'settlement': {
        const { founded, abandoned, population, lagrange, orbital } = entry.data;
        ordered(founded, abandoned, 'abandoned');
        if (lagrange) {
          const body = world.get(entry.data.body);
          if (orbital) report('lagrange and orbital are mutually exclusive');
          if (body?.type === 'body' && (!body.data.parent || body.data.kind === 'belt')) {
            report(`lagrange: "${body.id}" must orbit a parent body to have Lagrange points`);
          }
        }
        population.forEach(({ date }, i) => {
          const previous = population[i - 1];
          if (previous && compareFuzzyDates(date, previous.date) <= 0) {
            report(`population: ${date.iso} must come after ${previous.date.iso}`);
          }
          if (compareFuzzyDates(date, founded) < 0) {
            report(`population: ${date.iso} is before the founding (${founded.iso})`);
          }
          if (abandoned && compareFuzzyDates(date, abandoned) > 0) {
            report(`population: ${date.iso} is after the abandonment (${abandoned.iso})`);
          }
        });
        break;
      }
      case 'faction':
        ordered(entry.data.founded, entry.data.dissolved, 'dissolved');
        break;
      case 'character':
        ordered(entry.data.born, entry.data.died, 'died');
        break;
      case 'event':
        ordered(entry.data.date, entry.data.end, 'end');
        break;
      case 'probe': {
        const destination = world.get(entry.data.destination);
        if (destination?.type === 'body' && !destination.data.stellar) {
          report(`destination "${entry.data.destination}" must be a star with stellar coordinates`);
        }
        break;
      }
      case 'body':
      case 'technology':
        break;
    }
  }
  return issues;
}

/** Loads and validates the content directory. `world` is null when issues were found. */
export async function loadWorld(contentDir: string): Promise<LoadResult> {
  const issues: ContentIssue[] = [];

  const settingsSource = await readFile(path.join(contentDir, SETTINGS_FILE), 'utf8').catch(
    () => null,
  );
  const settings = worldSettingsSchema.safeParse(
    settingsSource === null ? {} : parseYaml(settingsSource),
  );
  if (!settings.success)
    issues.push({ file: SETTINGS_FILE, message: formatZodError(settings.error) });

  const entries: AnyEntry[] = [];
  const seen = new Map<string, EntryType>();
  for (const type of ENTRY_TYPES) {
    for (const id of await readDirNames(path.join(contentDir, ENTRY_FOLDERS[type]), 'dirs')) {
      const other = seen.get(id);
      if (other) {
        issues.push({
          file: `${ENTRY_FOLDERS[type]}/${id}`,
          message: `id already used by ${ENTRY_FOLDERS[other]}/${id} (ids are unique across types)`,
        });
        continue;
      }
      seen.set(id, type);
      const entry = await loadEntry(contentDir, type, id, issues);
      if (entry) entries.push(entry);
    }
  }

  if (!settings.success) return { world: null, issues };
  const world = new World(settings.data, entries);
  issues.push(...validateWorld(world));
  return { world: issues.length ? null : world, issues };
}

export async function loadWorldOrThrow(contentDir: string): Promise<World> {
  const { world, issues } = await loadWorld(contentDir);
  if (!world) throw new ContentError(issues);
  return world;
}
