import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import * as pagefind from 'pagefind';

/**
 * Builds the Pagefind full-text index into `dist/pagefind/` once the static site is written.
 * Only elements marked `data-pagefind-body` (entry pages) are indexed; Pagefind splits the
 * index by the `<html lang>` of each page, so each locale searches its own pages.
 */
export function pagefindIntegration(): AstroIntegration {
  return {
    name: 'arift-pagefind',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const site = fileURLToPath(dir);
        const { index, errors } = await pagefind.createIndex({});
        if (!index) throw new Error(`Pagefind: ${errors.join('; ')}`);
        try {
          const added = await index.addDirectory({ path: site });
          if (added.errors.length) throw new Error(`Pagefind: ${added.errors.join('; ')}`);
          const written = await index.writeFiles({ outputPath: `${site}/pagefind` });
          if (written.errors.length) throw new Error(`Pagefind: ${written.errors.join('; ')}`);
          logger.info(`Indexed ${added.page_count} pages.`);
        } finally {
          await pagefind.close();
        }
      },
    },
  };
}
