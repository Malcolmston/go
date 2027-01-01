import { describe, expect, it } from 'vitest';
import { LIBS } from '../../../src/data';
import { libraryGuides } from '../../../src/libraryGuides';
import { libraryFeatures } from '../../../src/libraryFeatures';
import { quickStarts } from '../../../src/quickStarts';
import { installCommand, sourceText } from '../../../src/components/LibraryGuide';
import { parityPanelData } from '../../../src/components/ParityPanel';

describe('Individual library guides', () => {
  it.each(LIBS.map(lib => [lib.id, lib] as const))('has specific copy, features and runnable source for %s', (id, lib) => {
    const guide = libraryGuides[id];
    expect(guide.original).toBeTruthy();
    expect(guide.summary).toBeTruthy();
    expect(guide.goNote).toBeTruthy();
    expect(guide.quickStart).toBeTruthy();
    const features = libraryFeatures[id] ?? lib.features;
    expect(features.length).toBeGreaterThanOrEqual(3);
    expect(features.join(' ')).not.toMatch(/Pinned upstream comparison|Standalone module with a runnable example/);
    const code = quickStarts[id] ?? lib.go_code;
    if (lib.tool) {
      expect(installCommand(lib, 'v1.0.0')).toBe('go install ' + lib.pkg + '@v1.0.0');
      expect(code).toContain('reactcli new');
    } else {
      expect(code).toContain('package main');
      expect(code).toContain('func main()');
      expect(code).toContain(lib.pkg);
      expect(installCommand(lib, 'v1.0.0')).toContain('@v1.0.0');
    }
    for (const snippet of [code, lib.node_code, lib.go_code, lib.integrate]) {
      expect(sourceText(snippet)).not.toMatch(/<span class="tok-|&(?:gt|lt);/);
    }
  });

  it('retains source literals when removing the old comment decoration', () => {
    expect(sourceText('<span class="tok-c">// HTML</span>\nfmt.Println("<p>&copy;</p>")'))
      .toBe('// HTML\nfmt.Println("<p>&copy;</p>")');
  });

  it('uses subpackages and installs the driver for SQLite-backed examples', () => {
    const command = (id: string) => installCommand(LIBS.find(lib => lib.id === id)!, 'v1.0.0');
    expect(command('streamlit')).toContain('/streamlit/st@v1.0.0');
    expect(command('d3')).toContain('/d3/scale@v1.0.0');
    for (const id of ['migrate', 'sequelize']) expect(command(id)).toContain('modernc.org/sqlite@');
    expect(command('sqlite')).not.toContain('modernc.org/sqlite');
  });

  it('only sends the parity summary to the individual library route', () => {
    const summary = { upstream: { raw: 'abc@1' }, total: 10, match: 8, mismatch: 2,
      deviations: 0, parityPercent: 80, comparedTotal: 10 };
    const report = { ...summary, cases: [], nested: {}, coverage: ['large'] };
    expect(parityPanelData(report)).toEqual(summary);
    expect(parityPanelData(null)).toBeNull();
  });
});
