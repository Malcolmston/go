import { describe, expect, it } from 'vitest';
import { LIBS } from '../../src/data';
import { readFileSync, existsSync } from 'node:fs';

describe('standalone library collection', () => {
  it('has a submodule path and standalone GitHub link for every catalog entry', () => {
    const modules = readFileSync('.gitmodules', 'utf8');
    const paths = new Set([...modules.matchAll(/^\s*path\s*=\s*(\S+)\s*$/gm)].map(match => match[1]));
    // React CLI is a real submodule of React, not of the aggregator.
    // Do not enumerate other nested submodules: web/vendor/go is cyclic.
    expect(paths.has('reactcli')).toBe(false);
    const reactModules = readFileSync('react/.gitmodules', 'utf8');
    const reactPaths = new Set([...reactModules.matchAll(/^\s*path\s*=\s*(\S+)\s*$/gm)].map(match => match[1]));
    expect(reactPaths.has('reactcli')).toBe(true);
    paths.add('react/reactcli');
    expect(existsSync('react/reactcli/go.mod')).toBe(true);
    expect(paths.size).toBe(LIBS.length);
    for (const lib of LIBS) {
      const moduleDir = lib.id === 'socketio' ? 'socket.io' : lib.id === 'reactcli' ? 'react/reactcli' : lib.id;
      expect(paths.has(moduleDir), lib.id).toBe(true);
      expect(lib.inRepo, lib.id).not.toBe(true);
      const exampleDir = lib.id === 'socketio' ? 'socket.io' : lib.id;
      expect(existsSync('examples/' + exampleDir + '/main.go'), lib.id).toBe(true);
      expect(existsSync('examples/' + exampleDir + '/go.mod'), lib.id).toBe(true);
      expect(lib.repo, lib.id).not.toContain('/go/tree/main/');
    }
  });
});
