import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadWorldOrThrow } from '../src/loader.ts';
import { worldModelJsonSchema, worldModelSchema } from '../src/model-schema.ts';

const CONTENT_DIR = fileURLToPath(new URL('../../../content', import.meta.url));

describe('world model schema', () => {
  it('accepts the model exported from the repository content', async () => {
    const model = (await loadWorldOrThrow(CONTENT_DIR)).toModel();
    expect(worldModelSchema.safeParse(JSON.parse(JSON.stringify(model))).error).toBeUndefined();
  });

  it('rejects another model version', async () => {
    const model = (await loadWorldOrThrow(CONTENT_DIR)).toModel();
    expect(worldModelSchema.safeParse({ ...model, version: 1 }).success).toBe(false);
  });

  it('exports a JSON Schema with named definitions', () => {
    const schema = worldModelJsonSchema();
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.type).toBe('object');
    expect(Object.keys(schema.$defs as object)).toEqual(
      expect.arrayContaining(['ModelBody', 'ModelSettlement', 'ModelOrbit', 'ModelDate']),
    );
    expect(JSON.parse(JSON.stringify(schema))).toEqual(schema);
  });
});
