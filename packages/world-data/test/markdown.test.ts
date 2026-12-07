import { describe, expect, it } from 'vitest';
import { extractWikilinks, renderMarkdown } from '../src/markdown.ts';

describe('extractWikilinks', () => {
  it('finds targets and labels, but not inside code', () => {
    const md =
      'See [[mars]] and [[earth|our planet]].\n\n`[[not-a-link]]`\n\n```\n[[nor-this]]\n```';
    expect(extractWikilinks(md)).toEqual([
      { target: 'mars' },
      { target: 'earth', label: 'our planet' },
    ]);
  });
});

describe('renderMarkdown', () => {
  const resolve = (id: string) =>
    id === 'mars' ? { href: '/en/wiki/mars/', title: 'Mars' } : null;

  it('turns wikilinks into links using the resolved title', () => {
    expect(renderMarkdown('To [[mars]]!', resolve)).toBe(
      '<p>To <a href="/en/wiki/mars/" class="wikilink">Mars</a>!</p>',
    );
  });

  it('keeps explicit labels and flags broken links', () => {
    expect(renderMarkdown('[[mars|the red planet]] [[nowhere]]', resolve)).toBe(
      '<p><a href="/en/wiki/mars/" class="wikilink">the red planet</a> ' +
        '<span class="wikilink wikilink--broken">nowhere</span></p>',
    );
  });
});
