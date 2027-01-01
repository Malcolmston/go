'use client';

import { useState } from 'react';
import type { ExampleDoc } from '../../api/_lib/data';
import { AceCode } from './AceCode';
import { downloadBlob, GoPlayground, type ProjectFile } from './GoPlayground';
import { withBase } from '../basePath';
import { SecH } from './SecH';

function ProjectDownload({ folder, edits }: { folder: string; edits: Record<string, string> }) {
  const [status, setStatus] = useState<'idle' | 'packing' | 'failed'>('idle');
  const href = withBase('example-projects/' + folder + '.zip');
  if (!Object.keys(edits).length) {
    return (
      <a href={href} download={folder + '.zip'}>
        <i className="fa-solid fa-file-zipper" aria-hidden="true" /> Download project
      </a>
    );
  }

  async function downloadEdited() {
    setStatus('packing');
    try {
      // Patch the bundled archive to keep full README text and pinned modules,
      // even when one of the previews is truncated.
      const [response, { unzipSync, zipSync, strToU8 }] = await Promise.all([
        fetch(href), import('fflate'),
      ]);
      if (!response.ok) throw new Error('Could not load the project ZIP');
      const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
      for (const [name, text] of Object.entries(edits)) {
        const path = folder + '/' + name;
        if (!Object.hasOwn(files, path)) throw new Error('Missing source file');
        files[path] = strToU8(text);
      }
      const bytes = Uint8Array.from(zipSync(files));
      downloadBlob(new Blob([bytes], { type: 'application/zip' }), folder + '.zip');
      setStatus('idle');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <>
      <button type="button" className="lib-action" disabled={status === 'packing'} onClick={downloadEdited}>
        <i className="fa-solid fa-file-zipper" aria-hidden="true" />
        {status === 'packing' ? 'Preparing ZIP…' : 'Download project'}
      </button>
      {status === 'failed' && <span role="alert">Could not prepare the edited ZIP. Try again.</span>}
    </>
  );
}

export function ExampleProject({ example }: { example: ExampleDoc }) {
  const files: ProjectFile[] = [
    { name: 'main.go', content: example.code, truncated: example.codeTruncated },
    ...(example.files ?? []),
    ...(example.goMod ? [{ name: 'go.mod', content: example.goMod }] : []),
    ...(example.goSum ? [{ name: 'go.sum', content: example.goSum }] : []),
    ...(example.readme ? [{ name: 'README.md', content: example.readme, truncated: example.readmeTruncated }] : []),
  ];
  const folder = /^examples\/([a-z0-9._-]+)\/main\.go$/.exec(example.path)?.[1];

  return (
    <section className="lib-project" aria-label="Runnable example project">
      <GoPlayground library={example.library} variant="project" files={files} heading={edits => (
        <div className="lib-section-row">
          <SecH>Example project</SecH>
          {folder && <div className="lib-actions">
            <a href={'https://github.com/Malcolmston/go/tree/main/examples/' + folder} target="_blank" rel="noopener noreferrer">
              <i className="fa-brands fa-github" aria-hidden="true" /> View source
            </a>
            <ProjectDownload folder={folder} edits={edits} />
          </div>}
        </div>
      )} />
      {folder && <section className="lib-section">
        <SecH>Run locally</SecH>
        <p>Download the project to keep your edits. Extract the ZIP and open a terminal in the parent directory. Check the README for any additional setup.</p>
        <AceCode label="Terminal" language="sh" text={[
          'cd ' + folder,
          'GOWORK=off go mod download',
          'GOWORK=off go run .',
        ].join('\n')} />
      </section>}
    </section>
  );
}
