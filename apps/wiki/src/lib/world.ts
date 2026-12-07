import path from 'node:path';
import { loadWorldOrThrow, type World } from '@arift/world-data';

/** Content lives at the repository root; override with ARIFT_CONTENT_DIR. */
const CONTENT_DIR = process.env.ARIFT_CONTENT_DIR ?? path.resolve(process.cwd(), '../../content');

let cached: Promise<World> | undefined;

/** Loads (and validates) the world. Reloaded on every request in dev so edits show up. */
export function getWorld(): Promise<World> {
  if (import.meta.env.DEV) return loadWorldOrThrow(CONTENT_DIR);
  return (cached ??= loadWorldOrThrow(CONTENT_DIR));
}
