# A Rift Into Another World

A private encyclopedia for a hard science-fiction setting: the Solar System around **2526**.
Travel from planet to moon to learn how each one was settled, and follow the probes sent to nearby
stars. No aliens: humanity is alone.

- **Encyclopedia** in French and English, written in Markdown, with `[[id]]` wikilinks and backlinks.
- **Timeline** of events, using Earth dates (2026 → 2526), and a **year-by-year** page showing
  what exists and what has just happened in any year.
- **Full-text search** (Pagefind, per language) and a **relationship graph** of every entry.
- **2D explorer**: Solar System → a planet and its moons → stellar neighbourhood, with a time slider
  that brings settlements into existence and moves probes along their journey.

## Getting started

Requirements: Node ≥ 24 and pnpm (`corepack enable pnpm`).

```sh
pnpm install
pnpm dev            # http://127.0.0.1:4321
```

| Command             | Purpose                                                                            |
| ------------------- | ---------------------------------------------------------------------------------- |
| `pnpm dev`          | Development server (content is reloaded on every request)                          |
| `pnpm build`        | Static site and search index in `apps/wiki/dist` (fails if the content is invalid) |
| `pnpm preview`      | Serves the build                                                                   |
| `pnpm test`         | Vitest tests (including validation of the real content)                            |
| `pnpm lint`         | ESLint                                                                             |
| `pnpm format`       | Prettier                                                                           |
| `pnpm typecheck`    | `tsc` / `astro check` on every package                                             |
| `pnpm export:world` | Writes the world model to `dist/world.json` and its JSON Schema                    |
| `pnpm new`          | Creates an entry from a template (see below)                                       |

## Architecture

```
content/                 The content (Markdown + YAML), the source of truth
packages/world-data      Schemas, loading, validation, Markdown rendering, world-model export
packages/explorer-2d     Framework-free SVG explorer; reads only the world model
apps/wiki                Bilingual Astro site (encyclopedia, timeline, explorer)
```

The **world model** (`WorldModel`, defined in
[packages/world-data/src/model.ts](packages/world-data/src/model.ts)) is a versioned JSON document
holding celestial bodies with their real orbital elements, settlements, probes and dated events. It
is the contract between the content and the explorers. The site serves it at `/world.json`, and its
JSON Schema at `/world.schema.json` (generated from
[model-schema.ts](packages/world-data/src/model-schema.ts), which a compile-time check keeps in sync
with the TypeScript types). A future 3D explorer (Three.js, Godot, Unity…) can consume it without
touching the wiki.

The 2D explorer is deliberately schematic: distances are compressed on a log scale and orbits are
drawn as circles. The data still keeps real orbital mechanics for more faithful rendering later.

Search only works on a build (`pnpm build`, then `pnpm preview`): the Pagefind index is generated
after the static site is written. Only entry pages are indexed.

## Writing content

Each entry is a folder named after its **id** (kebab-case, unique across all types):

```
content/<type>/<id>/
  entry.yaml   structured, language-independent data
  fr.md        title, summary and text in French
  en.md        same in English (optional: falls back to the other language with a notice)
```

| Folder         | Type                     | Main `entry.yaml` fields                                                                 |
| -------------- | ------------------------ | ---------------------------------------------------------------------------------------- |
| `bodies`       | Celestial bodies         | `kind`, `parent`, `radiusKm`, `orbit` (Keplerian) or `stellar`; belts use `belt`         |
| `settlements`  | Settlements              | `kind`, `body`, `orbital` or `lagrange`, `founded`, `abandoned`, `faction`, `population` |
| `probes`       | Probes & ships           | `launched`, `origin`, `destination` (a star), `cruiseSpeedC`                             |
| `factions`     | Factions & organisations | `founded`, `dissolved`, `headquarters`                                                   |
| `characters`   | Characters               | `born`, `died`, `birthplace`, `faction`                                                  |
| `technologies` | Technologies & concepts  | `introduced`                                                                             |
| `events`       | Events (timeline)        | `date`, `end`, `related`                                                                 |

Every type also accepts `tags: [...]` and `sample: true` (placeholder content to be replaced). The
exact schemas live in [packages/world-data/src/schemas.ts](packages/world-data/src/schemas.ts).

- **Dates**: `2187`, `2187-03` or `2187-03-14` (Gregorian calendar).
- **Links**: `[[mars]]` shows the entry's localized title; `[[mars|the red planet]]` shows custom
  text. A link to a missing entry fails validation.
- **`.md` files**: front matter with `title` (required) and `summary`, followed by Markdown (GFM).
- **Global settings**: `content/world.yaml` (timeline bounds).
- **Belts** (`kind: belt`) are ring-shaped regions with `belt: { innerRadiusKm, outerRadiusKm }`
  instead of `radiusKm` and `orbit`. A settlement whose `body` is a belt lies somewhere in it.
- **Lagrange points**: `lagrange: L1`…`L5` puts a settlement at that point of the pair formed by
  `body` and its parent (`body: moon` + `lagrange: L5` is the Earth–Moon L5).
- **Population**: `population: [{ date: 2100, count: 1200 }, …]`, censuses in chronological order.
  Values in between are interpolated exponentially.

To start an entry, run `pnpm new <type> <id>` (type name or folder, e.g. `settlement` or
`settlements`). Options: `--title "Title"` and `--set key=value` (repeatable) to fill fields:

```sh
pnpm new settlement ceres-station --title "Station Cérès" --set body=ceres --set founded=2210
```

Required fields left as `TODO` are reported by validation until they are filled in.

Validation (`pnpm test` or `pnpm build`) reports invalid fields, broken or wrongly typed references,
duplicate ids and inconsistent dates.
