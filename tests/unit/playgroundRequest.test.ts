import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ExampleDoc } from '../../api/_lib/data';
import { LIBS } from '../../src/data';
import { isPlaygroundFile, parsePlaygroundRequest } from '../../src/playgroundRequest';

const project: ExampleDoc = {
  library: 'socket.io',
  path: 'examples/socket.io/main.go',
  code: 'package main\n',
  readme: 'Instructions',
  goMod: 'module example',
  goSum: 'checksums',
  files: [
    { name: 'helper.go', content: 'package main\n' },
    { name: 'views/index.html', content: '<h1>Hello</h1>' },
    { name: 'main_test.go', content: 'package main\n' },
  ],
};
const main = 'package main\n\nfunc main() {}\n';
const body = { library: project.library, files: { 'main.go': main } };

describe('parsePlaygroundRequest', () => {
  it('overlays only submitted files on the original project and keeps the manifest unchanged', () => {
    const files = { ...body.files, 'views/index.html': 'Edited' };
    expect(parsePlaygroundRequest({ ...body, files }, project)).toEqual({
      library: 'socket.io', variant: 'project',
      files: { ...files, 'helper.go': 'package main\n' },
    });
    expect(parsePlaygroundRequest(body, project)?.files['views/index.html']).toBe('<h1>Hello</h1>');
  });

  it('limits quick starts to main.go even for known supplemental paths', () => {
    const quick = { ...body, variant: 'quick' };
    expect(parsePlaygroundRequest(quick, project)).toEqual(quick);
    expect(parsePlaygroundRequest({ ...quick, files: { ...body.files, 'helper.go': '' } }, project)).toBeNull();
  });

  it('requires a known, exact library, a valid variant and a source map with main.go', () => {
    expect(parsePlaygroundRequest(body, null)).toBeNull();
    for (const input of [
      null, [], true, 'source', {}, { ...body, library: 'socketio' }, { ...body, library: ' socket.io ' },
      { ...body, variant: 'test' }, { ...body, variant: null }, { ...body, env: {} },
      ...[null, [], {}, { 'helper.go': main }, { 'main.go': 4 }, { 'main.go': ' \n' },
        { 'main.go': 'a\0b' }, { ...body.files, 'helper.go': { symlink: 'main.go' } },
        Object.create(body.files)].map(files => ({ ...body, files })),
    ]) {
      expect(parsePlaygroundRequest(input, project)).toBeNull();
    }
  });

  it('rejects undeclared names, module files, tests, hidden files and path aliases', () => {
    for (const name of [
      'other.go', 'views/unknown.html', 'main_test.go', 'go.mod', 'go.sum', 'go.work', 'README.md',
      '.env', '../main.go', '/main.go', './main.go', 'views//index.html', 'views\\index.html',
      'views/../main.go', 'main.go\0', '__proto__', 'constructor',
    ]) {
      expect(parsePlaygroundRequest({ ...body, files: { ...body.files, [name]: '' } }, project), name).toBeNull();
    }
  });

  it('never promotes restricted names or link metadata into writable entries', () => {
    for (const name of ['sub/a_test.go', 'go.mod', 'go.sum', 'README.txt', '.env', 'views/../a.go', 'C:/a.go']) {
      const example = { ...project, files: [{ name, content: '' }] };
      expect(isPlaygroundFile(name), name).toBe(false);
      expect(parsePlaygroundRequest({ ...body, files: { ...body.files, [name]: '' } }, example)).toBeNull();
    }
    const link = { name: 'helper.go', content: '', symlink: 'main.go' };
    expect(parsePlaygroundRequest(body, { ...project, files: [link] })).toBeNull();
  });

  it('uses UTF-8 bytes for both limits, including unedited supporting files', () => {
    const source = 'é'.repeat(40 * 1024);
    const asset = 'a'.repeat(48 * 1024);
    const input = { ...body, files: { 'main.go': source } };
    const example = { ...project, files: [{ name: 'data.txt', content: asset }] };
    expect(parsePlaygroundRequest(input, example)).not.toBeNull();
    const tooLong = { ...body, variant: 'quick', files: { 'main.go': source + 'a' } };
    expect(parsePlaygroundRequest(tooLong, project)).toBeNull();
    expect(parsePlaygroundRequest(input, { ...project, files: [{ name: 'data.txt', content: asset + 'a' }] })).toBeNull();
    expect(parsePlaygroundRequest(body, { ...project, files: [{ name: 'data.txt', content: source + 'a' }] })).toBeNull();
  });

  it('accepts all 106 original projects, including their embedded assets', () => {
    // Read the checked-in examples directly. CI runs tests before generating
    // public/example-projects and the server manifest.
    const assets: Record<string, string[]> = {
      express: ['public/hello.txt', 'views/card.mustache', 'views/index.html'],
      jest: ['main_test.go', '__snapshots__/snapshots.snap'],
      migrate: ['migrations/20240104_create_tags.up.sql', 'migrations/20240104_create_tags.down.sql'],
      nodemailer: ['smtpserver.go'],
    };
    expect(LIBS).toHaveLength(106);
    for (const { id } of LIBS) {
      const library = id === 'socketio' ? 'socket.io' : id;
      const root = 'examples/' + library + '/';
      const path = root + 'main.go';
      const code = readFileSync(path, 'utf8');
      const files = (assets[library] ?? []).map(name => ({ name, content: readFileSync(root + name, 'utf8') }));
      const example = { library, path, code, files, readme: '' };
      const expected = { 'main.go': code, ...Object.fromEntries(
        files.filter(f => !f.name.endsWith('_test.go')).map(f => [f.name, f.content]),
      ) };
      const input = { library, files: expected, variant: 'project' };
      expect(parsePlaygroundRequest(input, example), library).toEqual(input);
      expect(parsePlaygroundRequest({ library, files: { 'main.go': code } }, example), library).toEqual(input);
    }
  });
});
