import type { APIRoute } from 'astro';
import { getWorld } from '../lib/world.ts';

/** The world model consumed by the explorer (and, later, a 3D engine). */
export const GET: APIRoute = async () => {
  const world = await getWorld();
  return new Response(JSON.stringify(world.toModel()), {
    headers: { 'Content-Type': 'application/json' },
  });
};
