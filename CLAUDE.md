# CLAUDE.md

Private, bilingual (FR/EN) worldbuilding site for a hard-SF setting: the real Solar System around
2526, how each planet and moon was settled, and probes sent to nearby real stars. Humans only, no
aliens. The user writes in French; reply in French.

Write commit messages, code, comments and repository docs (README, CLAUDE.md) in English. Only the
site content (`content/**/fr.md`) and French UI strings are in French.

## Layout

- `content/`: the source of truth. One folder per entry, `content/<type-folder>/<id>/`, holding
  `entry.yaml` (language-independent data) and `fr.md` / `en.md` (title, summary, Markdown body).
- `packages/world-data`: zod schemas (`schemas.ts`), loader and cross-entry validation
  (`loader.ts`), the `World` query API (`world.ts`), Markdown and wikilinks (`markdown.ts`), and the
  `WorldModel` JSON contract (`model.ts`), its zod/JSON Schema mirror (`model-schema.ts`), and
  entry templates for `pnpm new` (`scaffold.ts`).
- `packages/explorer-2d`: framework-free SVG explorer. Pure layout lives in `layout.ts` (keep it
  DOM-free and tested); DOM code lives in `explorer.ts`. It must only depend on
  `@arift/world-data/model` types, never on the loader.
- `apps/wiki`: Astro static site. It loads the world through `src/lib/world.ts`, and its UI strings
  live in `src/i18n/ui.ts`. It serves the model at `/world.json` and its schema at
  `/world.schema.json`. A local integration (`src/integrations/pagefind.ts`) builds the search index
  after `astro build`; only elements marked `data-pagefind-body` (entry pages) are indexed.

## Rules

- The `WorldModel` (`model.ts`) is the contract for current and future explorers (a 3D one is
  planned, possibly in another engine). Keep it engine-agnostic and JSON-serializable, and bump
  `WORLD_MODEL_VERSION` on breaking changes. Mirror every change in `model-schema.ts` (typecheck
  fails otherwise).
- Store real physical data (orbital elements, star coordinates) in content. Any visual compression
  belongs in renderers only.
- New entry type or field: update `schemas.ts` (and `REFERENCE_FIELDS` for references), the
  template in `scaffold.ts`, `model.ts` and `model-schema.ts` if explorers need it,
  `apps/wiki/src/lib/infobox.ts`, and both locales in `ui.ts`.
- Ids are kebab-case and unique across all types. Wikilinks use ids: `[[id]]` or `[[id|label]]`.
- Every UI string exists in both `fr` and `en`.
- Packages are consumed as TypeScript source (no build step). Imports use explicit `.ts` extensions.
- TypeScript is pinned to 6.0 because typescript-eslint does not support 7 yet.

## Commands

`pnpm dev`, `pnpm build`, `pnpm test`, `pnpm lint`, `pnpm format`, `pnpm typecheck`, `pnpm export:world`,
`pnpm new <type> <id>`. Search needs a build: `pnpm build && pnpm preview`.
Run `pnpm test && pnpm lint && pnpm typecheck && pnpm build` before committing.
