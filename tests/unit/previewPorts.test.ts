import { describe, expect, it } from 'vitest';
import { PREVIEW_PORTS, previewSummary } from '../../src/previewPorts';

describe('incubating port summaries', () => {
  it('lists four unique initial ports, separate from published library counts', () => {
    expect(PREVIEW_PORTS.map(port => port.id)).toEqual(['zod', 'jsonpatch', 'commander', 'xmlparser']);
  });

  it('shows every case, including declared deviations and unexpected differences', () => {
    for (const port of PREVIEW_PORTS) {
      const { cases, match, mismatch, deviations, library } = port.report;
      expect(library).toBe(port.id);
      expect(cases).toBeGreaterThan(0);
      expect(match + mismatch + deviations).toBe(cases);
      expect(previewSummary(port)).toContain(`${match}/${cases} live cases matched`);
      expect(previewSummary(port)).toContain(`${deviations} declared deviations`);
    }
  });
});
