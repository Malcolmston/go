'use client';
import { useState } from 'react';
import { CodeBlock } from 'go-ui';
import type { ExampleDoc } from '../../api/_lib/data';

type ProjectFile = { name: string; content: string; truncated?: boolean };

export function ExampleProject({ example }: { example: ExampleDoc }) {
  const [selected, setSelected] = useState('main.go');
  const [downloaded, setDownloaded] = useState('');
  const files: ProjectFile[] = [
    { name: 'main.go', content: example.code, truncated: example.codeTruncated },
    ...(example.goMod ? [{ name: 'go.mod', content: example.goMod }] : []),
    ...(example.goSum ? [{ name: 'go.sum', content: example.goSum }] : []),
    ...(example.readme ? [{ name: 'README.md', content: example.readme, truncated: example.readmeTruncated }] : []),
  ];
  const active = files.find(file => file.name === selected) ?? files[0];
  const directory = /^examples\/[a-z0-9._-]+\/main\.go$/.test(example.path) ? example.path.slice(0, -'/main.go'.length) : null;
  function download(file: ProjectFile) {
    if (file.truncated || !file.content) return;
    const url = URL.createObjectURL(new Blob([file.content], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(file.name);
  }
  return (
    <section className="portal-example" aria-label="Runnable example project">
      <div className="portal-example-heading"><div><h3>Runnable example project</h3><p>Committed source and pinned dependencies, not generated sample code.</p></div>
        {directory && <a className="btn" href={'https://github.com/Malcolmston/go/tree/main/' + directory} target="_blank" rel="noopener noreferrer"><i className="fa-brands fa-github" aria-hidden="true"/> View source</a>}
      </div>
      <div className="portal-example-workspace">
        <div className="portal-example-files">
          <div className="portal-result-label"><i className="fa-solid fa-folder-open" aria-hidden="true"/> Project files</div>
          {files.map(file => <button key={file.name} type="button" aria-pressed={active.name === file.name} onClick={() => {setSelected(file.name);setDownloaded('');}}><i className={file.name === 'main.go' ? 'fa-solid fa-code' : 'fa-solid fa-file-lines'} aria-hidden="true"/>{file.name}</button>)}
          <div className="portal-example-file-hint">Select a file to view or download it.</div>
        </div>
        <div className="portal-example-code">
          <div className="portal-example-toolbar"><strong>{active.name}</strong><button type="button" className="btn" onClick={() => download(active)} disabled={!!active.truncated || !active.content}><i className="fa-solid fa-download" aria-hidden="true"/> Download</button></div>
          <p role="status" className="sr-only">{downloaded ? downloaded + ' download requested' : ''}</p>
          {active.truncated && <p className="portal-example-warning">Preview is shortened; view the complete file in the repository.</p>}
          <CodeBlock key={active.name} lang={active.name} text={active.content}/>
        </div>
      </div>
      {directory && <div className="portal-run-local">
        <div><h4>Run locally</h4><p>Clone the collection without submodules and run this example from its own module. Follow its README for any setup or server instructions.</p></div>
        <CodeBlock lang="shell" text={'git clone --depth 1 https://github.com/Malcolmston/go.git\ncd go/' + directory + '\nGOWORK=off go mod download\nGOWORK=off go run .'}/>
      </div>}
    </section>
  );
}
