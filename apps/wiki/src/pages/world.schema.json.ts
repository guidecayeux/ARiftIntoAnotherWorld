import { worldModelJsonSchema } from '@arift/world-data';
import type { APIRoute } from 'astro';

/** JSON Schema of `/world.json`, for explorers written in other languages. */
export const GET: APIRoute = () =>
  new Response(JSON.stringify(worldModelJsonSchema(), null, 2), {
    headers: { 'Content-Type': 'application/schema+json' },
  });
