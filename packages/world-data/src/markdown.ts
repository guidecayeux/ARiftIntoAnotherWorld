import type { PhrasingContent, Root, Text } from 'mdast';
import rehypeStringify from 'rehype-stringify';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { SKIP, visit } from 'unist-util-visit';

/** `[[target]]` or `[[target|label]]`, where target is an entry id. */
const WIKILINK_RE = /\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]/g;

export interface Wikilink {
  target: string;
  label?: string;
}

export interface ResolvedLink {
  href: string;
  /** Text used when the wikilink has no explicit label. */
  title: string;
}

/** Returns the link for an entry id, or null if the target does not exist. */
export type WikilinkResolver = (target: string) => ResolvedLink | null;

function parse(markdown: string): Root {
  return unified().use(remarkParse).use(remarkGfm).parse(markdown);
}

function* matchWikilinks(text: string): Generator<Wikilink & { index: number; length: number }> {
  for (const match of text.matchAll(WIKILINK_RE)) {
    const [raw, target, label] = match;
    yield {
      target: (target ?? '').trim(),
      ...(label !== undefined && { label: label.trim() }),
      index: match.index,
      length: raw.length,
    };
  }
}

/** Lists the wikilinks of a Markdown document, ignoring code spans and blocks. */
export function extractWikilinks(markdown: string): Wikilink[] {
  const links: Wikilink[] = [];
  visit(parse(markdown), 'text', (node: Text) => {
    for (const { target, label } of matchWikilinks(node.value)) {
      links.push(label === undefined ? { target } : { target, label });
    }
  });
  return links;
}

function remarkWikilinks(resolve: WikilinkResolver) {
  return (tree: Root) => {
    visit(tree, 'text', (node: Text, index, parent) => {
      if (!parent || index === undefined) return;
      const parts: PhrasingContent[] = [];
      let cursor = 0;
      for (const link of matchWikilinks(node.value)) {
        if (link.index > cursor) {
          parts.push({ type: 'text', value: node.value.slice(cursor, link.index) });
        }
        const resolved = resolve(link.target);
        const text = link.label ?? resolved?.title ?? link.target;
        parts.push(
          resolved
            ? {
                type: 'link',
                url: resolved.href,
                children: [{ type: 'text', value: text }],
                data: { hProperties: { className: ['wikilink'] } },
              }
            : {
                type: 'emphasis',
                children: [{ type: 'text', value: text }],
                data: {
                  hName: 'span',
                  hProperties: { className: ['wikilink', 'wikilink--broken'] },
                },
              },
        );
        cursor = link.index + link.length;
      }
      if (parts.length === 0) return;
      if (cursor < node.value.length) parts.push({ type: 'text', value: node.value.slice(cursor) });
      parent.children.splice(index, 1, ...parts);
      return [SKIP, index + parts.length];
    });
  };
}

/** Renders Markdown (GFM + wikilinks) to HTML. */
export function renderMarkdown(markdown: string, resolve: WikilinkResolver): string {
  return String(
    unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(remarkWikilinks, resolve)
      .use(remarkRehype)
      .use(rehypeStringify)
      .processSync(markdown),
  );
}
