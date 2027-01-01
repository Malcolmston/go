import { describe, expect, it } from 'vitest';
import { LIBS } from '../../src/data';
import { readFileSync, existsSync } from 'node:fs';

describe('standalone library collection', () => {
  it('has a submodule path and standalone GitHub link for every catalog entry', () => {
    const modules = readFileSync('.gitmodules', 'utf8');
    const paths = new Set([...modules.matchAll(/^\s*path\s*=\s*(\S+)\s*$/gm)].map(match => match[1]));
    expect(paths.size).toBe(LIBS.length);
    for (const lib of LIBS) {
      expect(paths.has(lib.id === 'socketio' ? 'socket.io' : lib.id), lib.id).toBe(true);
      expect(lib.inRepo, lib.id).not.toBe(true);
      const exampleDir = lib.id === 'socketio' ? 'socket.io' : lib.id;
      expect(existsSync('examples/' + exampleDir + '/main.go'), lib.id).toBe(true);
      expect(existsSync('examples/' + exampleDir + '/go.mod'), lib.id).toBe(true);
      expect(lib.repo, lib.id).not.toContain('/go/tree/main/');
    }
  });
});
