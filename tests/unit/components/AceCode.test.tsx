import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { gitLanguage } from '../../../app/git/language';
import { AceCode, type Language } from '../../../src/components/AceCode';

const files: Record<string, Language> = {
  'src/server.go': 'golang', 'go.mod': 'golang', 'go.sum': 'golang', 'go.work': 'golang',
  'nested/go.work.sum': 'golang', '.goported/ci.yml': 'yaml', 'rules.YAML': 'yaml', '.goported': 'yaml',
  'package.json': 'json', 'data.jsonl': 'json', 'events.ndjson': 'json', 'config.jsonc': 'json5',
  'deploy.bash': 'sh', '.env.local': 'sh', 'README.md': 'markdown', 'bin/a.sh': 'sh',
  'lib.cjs': 'javascript', 'index.mjs': 'javascript', 'page.jsx': 'jsx', 'index.d.ts': 'typescript',
  'view.TSX': 'tsx', 'index.html': 'html', 'style.css': 'css', 'x.svg': 'xml',
  'Gemfile': 'ruby', 'a.rb': 'ruby', 'A.java': 'java', 'a.py': 'python',
  'a.c': 'c_cpp', 'a.h': 'c_cpp', 'a.cpp': 'c_cpp', 'a.hpp': 'c_cpp', 'lib.rs': 'rust',
  'Cargo.toml': 'toml', 'app.xml': 'xml', '.git/config': 'ini', '.gitmodules': 'ini',
  '.gitignore': 'gitignore', 'build/Dockerfile': 'dockerfile', 'Dockerfile.test': 'dockerfile',
  'GNUmakefile': 'makefile', 'Makefile': 'makefile', 'data.up.sql': 'sql', 'mix.exs': 'elixir',
  'a.go/readme.txt': 'text', 'unknown': 'text', 'a.constructor': 'text', 'a.__proto__': 'text',
};

describe('Git file highlighting', () => {
  it('selects modes by basename and extension with a plain-text fallback', () => {
    for (const [path, mode] of Object.entries(files)) expect(gitLanguage(path), path).toBe(mode);
  });

  it.each([
    ['go.mod', 'module goported.com/express', 'keyword', 'module'],
    ['go.work', 'use ./api', 'keyword', 'use'],
    ['go.sum', 'example.org/api v1.2.3 h1:xyz=', 'string', 'h1:xyz='],
    ['ci.yml', 'steps:\n  - run: go test ./...', 'meta.ace_tag', 'steps'],
    ['events.jsonl', '{"ok":true}\n{"ok":false}', 'variable', '"ok"'],
    ['view.tsx', 'const view = <span>hello</span>', 'storage', 'const'],
    ['Dockerfile', 'FROM alpine', 'constant', 'FROM'],
    ['.gitmodules', '[submodule "test"]\npath = test', 'keyword', 'path'],
  ])('renders Ace tokens and preserves source for %s', async (label, text, token, value) => {
    render(<AceCode numbered label={label} text={text} language={gitLanguage(label)} />);
    const source = screen.getByLabelText(label);
    await waitFor(() => expect(source.querySelector('.ace_' + token)?.textContent).toBe(value));
    expect(source.textContent).toBe(text);
  });

  it('renders markup as inert, selectable text across mode changes', async () => {
    const text = '<button>Source only</button>';
    const { rerender } = render(<AceCode label="page.html" language="html" text={text} />);
    const source = screen.getByLabelText('page.html');
    await waitFor(() => expect(source.querySelector('.ace_meta.ace_tag')).toBeInTheDocument());
    expect(source.querySelector('button')).toBeNull();
    expect(source.textContent).toBe(text);
    rerender(<AceCode label="page.txt" language="text" text={text} />);
    expect(screen.getByLabelText('page.txt').querySelector('[class^="ace_"]')).toBeNull();
  });

  it('leaves minified lines intact and still highlights the following lines', async () => {
    const text = 'a,'.repeat(6000) + '\nconst x = 1;';
    render(<AceCode numbered label="bundle.js" language="javascript" text={text} />);
    const source = screen.getByLabelText('bundle.js');
    await waitFor(() => expect(source.querySelector('[data-line="2"] .ace_storage')).toBeInTheDocument());
    expect(source.querySelector('[data-line="1"] span')).toBeNull();
    expect(source.textContent).toBe(text);
  });

  it('limits DOM nodes for huge line counts while preserving full copy and line wrapping', async () => {
    const user = userEvent.setup();
    const text = 'a\n'.repeat(40000) + 'end';
    render(<AceCode numbered label="output.go" language="golang" text={text} />);
    const source = screen.getByLabelText('output.go');
    expect(source.textContent).toBe(text);
    expect(source.querySelectorAll('span').length).toBeLessThan(10);
    await user.click(screen.getByRole('button', { name: 'Wrap lines' }));
    expect(source).toHaveClass('lib-wrap');
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await navigator.clipboard.readText()).toBe(text);
  });
});
