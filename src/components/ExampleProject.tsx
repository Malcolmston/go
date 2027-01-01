'use client';
import { useState } from 'react';
import type { ExampleDoc } from '../../api/_lib/data';
import { AceCode, type Language } from './AceCode';
import { withBase } from '../basePath';
import { SecH } from './SecH';

type ProjectFile = { name: string; content: string; truncated?: boolean };

function projectLanguage(name: string): Language {
  if (name.endsWith('.md')) return 'markdown';
  if (name.endsWith('.sql')) return 'sql';
  if (/\.(html|mustache)$/.test(name)) return 'html';
  if (/\.(snap|txt)$/.test(name)) return 'text';
  return 'golang';
}

export function ExampleProject({ example }: { example: ExampleDoc }) {
  const [selected, setSelected] = useState('main.go');
  const [downloaded, setDownloaded] = useState('');
  const files: ProjectFile[] = [
    { name: 'main.go', content: example.code, truncated: example.codeTruncated },
    ...(example.files ?? []),
    ...(example.goMod ? [{ name: 'go.mod', content: example.goMod }] : []),
    ...(example.goSum ? [{ name: 'go.sum', content: example.goSum }] : []),
    ...(example.readme ? [{ name: 'README.md', content: example.readme, truncated: example.readmeTruncated }] : []),
  ];
  const active = files.find(file => file.name === selected) ?? files[0];
  const directory = /^examples\/[a-z0-9._-]+\/main\.go$/.test(example.path)
    ? example.path.slice(0, -'/main.go'.length) : null;

  const folder = directory?.split('/')[1];
  function download(file: ProjectFile) {
    if (file.truncated || !file.content) return;
    const url = URL.createObjectURL(new Blob([file.content], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name.split('/').pop() ?? file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(file.name);
  }

  return (
    <section className="lib-project" aria-label="Runnable example project">
      <div className="lib-section-row">
        <SecH>Example project</SecH>
        {folder && <div className="lib-actions">
          <a href={'https://github.com/Malcolmston/go/tree/main/' + directory} target="_blank" rel="noopener noreferrer">
            <i className="fa-brands fa-github" aria-hidden="true" /> View source
          </a>
          <a href={withBase('example-projects/' + folder + '.zip')} download={folder + '.zip'}>
            <i className="fa-solid fa-file-zipper" aria-hidden="true" /> Download project
          </a>
        </div>}
      </div>
      <div className="lib-files" role="group" aria-label="Project files">
        {files.map(file => (
          <button key={file.name} type="button" aria-pressed={active.name === file.name}
            onClick={() => { setSelected(file.name); setDownloaded(''); }}>
            {file.name}
          </button>
        ))}
      </div>
      <div className="portal-example-code">
        <p role="status" className="sr-only">{downloaded ? downloaded + ' download requested' : ''}</p>
        {active.truncated && <p>Preview is shortened. View the complete file in the repository.</p>}
        <AceCode key={active.name} numbered text={active.content}
          label={active.content.trimEnd().split('\n').length + ' lines'}
          language={projectLanguage(active.name)}
          actions={
            <button type="button" onClick={() => download(active)} disabled={!!active.truncated || !active.content}>
              <i className="fa-solid fa-download" aria-hidden="true" /> Download
            </button>
          } />
      </div>
      {folder && <section className="lib-section">
        <SecH>Run locally</SecH>
        <p>Extract the project ZIP and open a terminal in the parent directory. Check the README for any additional setup.</p>
        <AceCode label="Terminal" language="sh" text={[
          'cd ' + folder,
          'GOWORK=off go mod download',
          'GOWORK=off go run .',
        ].join('\n')} />
      </section>}
    </section>
  );
}
