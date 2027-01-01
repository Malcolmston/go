import { describe, it, expect } from 'vitest';
import { LIBS } from '../../src/data';
import { measuredParityFor } from '../../src/parityLookup';

describe('integrated standalone ports', () => {
  it('lists each module with measured parity in the main catalog', () => {
    const expected = { zod: [147,147,0], jsonpatch: [146,124,22], commander: [78,78,0], xmlparser: [78,71,7] };
    for (const [id, [cases, match, deviations]] of Object.entries(expected)) {
      const lib = LIBS.find(l => l.id === id)!;
      expect(lib.inRepo).not.toBe(true);
      expect(lib.pkg).toBe('github.com/malcolmston/'+id);
      expect(measuredParityFor(lib)).toMatchObject({cases, match, deviations, mismatch:0, parityPercent:100});
    }
  });
});
