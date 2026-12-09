/**
 * Templates for new entries (`pnpm new <type> <id>`). Pure: returns the files to write.
 * Required fields hold `TODO`, which validation reports until they are filled in; optional
 * fields are listed as comments.
 */
import { LOCALES } from './locales.ts';
import {
  BODY_KINDS,
  ENTRY_FOLDERS,
  ENTRY_TYPES,
  ID_PATTERN,
  LAGRANGE_POINTS,
  SETTLEMENT_KINDS,
  type EntryType,
} from './schemas.ts';

const TEMPLATES: Record<EntryType, string> = {
  body: `kind: planet # ${BODY_KINDS.join(', ')}
parent: TODO
radiusKm: TODO
orbit:
  semiMajorAxisKm: TODO
  eccentricity: 0
  periodDays: TODO
  # inclinationDeg: 0
  # longitudeOfAscendingNodeDeg: 0
  # argumentOfPeriapsisDeg: 0
  # meanAnomalyDeg: 0
  # epoch: 2000
# Stars without a parent use \`stellar\` instead of \`parent\` and \`orbit\`:
# stellar: { distanceLy: 0, rightAscensionDeg: 0, declinationDeg: 0 }
# Belts use \`belt\` instead of \`radiusKm\` and \`orbit\`:
# belt: { innerRadiusKm: 0, outerRadiusKm: 0 }
`,
  settlement: `kind: colony # ${SETTLEMENT_KINDS.join(', ')}
body: TODO
founded: TODO
# abandoned: 2400
# faction: some-faction
# orbital: true
# lagrange: L4 # ${LAGRANGE_POINTS.join(', ')}, of the pair (parent of body, body)
# population:
#   - { date: 2100, count: 1000 }
`,
  probe: `launched: TODO
origin: TODO
destination: TODO
cruiseSpeedC: TODO
# faction: some-faction
`,
  faction: `# founded: 2100
# dissolved: 2300
# headquarters: some-place
`,
  character: `# born: 2100
# died: 2190
# birthplace: some-place
# faction: some-faction
`,
  technology: `# introduced: 2150
`,
  event: `date: TODO
# end: 2101
related: []
`,
};

export interface ScaffoldOptions {
  /** Title written in every locale file (defaults to the id). */
  title?: string;
  /** Top-level fields to set, as raw YAML values: `{ body: 'mars', founded: '2100' }`. */
  fields?: Record<string, string>;
}

/** Resolves a type name or its content folder name (`settlement` or `settlements`). */
export function parseEntryType(value: string): EntryType | undefined {
  return ENTRY_TYPES.find((type) => type === value || ENTRY_FOLDERS[type] === value);
}

/** Files of a new entry, keyed by path relative to the content directory. */
export function scaffoldEntry(
  type: EntryType,
  id: string,
  { title = id, fields = {} }: ScaffoldOptions = {},
): Record<string, string> {
  if (!ID_PATTERN.test(id)) throw new Error(`"${id}" is not a kebab-case id`);
  let yaml = TEMPLATES[type];
  for (const [key, value] of Object.entries(fields)) {
    // Replace the field (or its commented-out example) at the top level, or append it.
    const line = new RegExp(`^(?:# )?${key}:.*$`, 'm');
    yaml = line.test(yaml) ? yaml.replace(line, `${key}: ${value}`) : `${yaml}${key}: ${value}\n`;
  }
  const dir = `${ENTRY_FOLDERS[type]}/${id}`;
  const frontmatter = `---\ntitle: ${JSON.stringify(title)}\n# summary: One sentence.\n---\n\n`;
  return {
    [`${dir}/entry.yaml`]: yaml,
    ...Object.fromEntries(LOCALES.map((locale) => [`${dir}/${locale}.md`, frontmatter])),
  };
}
