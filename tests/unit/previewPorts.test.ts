import { describe, it, expect } from 'vitest';
import { LIBS } from '../../src/data';
import { measuredParityFor } from '../../src/parityLookup';

describe('integrated standalone and in-repo ports', () => {
  it('lists each module with measured parity in the main catalog', () => {
    const expected = { zod: [147,147,0], jsonpatch: [146,124,22], commander: [78,78,0], xmlparser: [78,71,7], decimal: [232,231,1], exceljs: [42,42,0], networkx: [49,49,0], graphql: [45,45,0], docx: [58,58,0], scipy: [81,75,6], sklearn: [48,47,1], turf: [78,77,1], jsonata: [100,100,0], toml: [82,77,5] };
    for (const [id, [cases, match, deviations]] of Object.entries(expected)) {
      const lib = LIBS.find(l => l.id === id)!;
      const standalone = ['zod','jsonpatch','commander','xmlparser'].includes(id);
      expect(lib.inRepo === true).toBe(!standalone);
      expect(lib.pkg).toBe('github.com/malcolmston/'+(standalone ? '' : 'go/')+id);
      expect(measuredParityFor(lib)).toMatchObject({cases, match, deviations, mismatch:0, parityPercent:100});
    }
  });
});
