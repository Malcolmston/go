'use client';

import { useEffect, useMemo, useState } from 'react';
import { diffLines } from 'diff';
import { withBase } from '../../src/basePath';
import { ReleaseMenu } from '../../src/components/ReleaseMenu';

type Option = { value: string; label: string };
type Row = { left?: number; right?: number; mark: string; content: string };

function compare(before: string, after: string) {
  if (before === after) return 'No differences in this file.';
  const limit = 'This change is too large to compare here. Clone the repository to compare it locally.';
  if (before.length + after.length > 512 * 1024 || (before + after).split('\n', 16001).length > 16000) return limit;
  const chunks = diffLines(before, after, { maxEditLength: 2000, timeout: 200 });
  if (!chunks) return limit;
  const rows: Row[] = [];
  let left = 1, right = 1, added = 0, removed = 0;
  for (const chunk of chunks) {
    const lines = chunk.value.split('\n');
    if (!lines.at(-1)) lines.pop();
    const mark = chunk.removed ? '-' : chunk.added ? '+' : ' ';
    if (chunk.added) added += lines.length;
    if (chunk.removed) removed += lines.length;
    for (let i = 0; i < lines.length; i++) {
      if (mark === ' ' && i === 3 && lines.length > 8) {
        const skip = lines.length - 6;
        rows.push({ mark: '…', content: skip + ' unchanged lines' });
        left += skip;
        right += skip;
        i += skip;
      }
      rows.push({ left: chunk.added ? undefined : left++, right: chunk.removed ? undefined : right++,
        mark, content: lines[i] });
    }
    if (mark !== ' ' && !chunk.value.endsWith('\n')) rows.push({ mark: '…', content: 'No newline at end of file' });
  }
  return { rows, added, removed };
}

function Changes({ before, after }: { before: string; after: string }) {
  const data = useMemo(() => compare(before, after), [before, after]);
  if (typeof data === 'string') return <p role="status">{data}</p>;
  return <>
    <p role="status">{data.added} added · {data.removed} removed</p>
    <div className="git-diff" role="region" aria-label="File differences" tabIndex={0}>
      <div>{data.rows.map((row, index) => <div key={index} data-mark={row.mark}>
        <span>{row.left}</span><span>{row.right}</span><b>{row.mark}</b><code>{row.content}</code>
      </div>)}</div>
    </div>
  </>;
}

export default function FileCompare({ id, path, options, current, value, original }: {
  id: string; path: string; options: Option[]; current: string; value: string; original?: string;
}) {
  const [base, setBase] = useState(options[0]?.value);
  const [source, setSource] = useState<{ ref: string; text?: string; error?: string }>();
  const local = original !== undefined && base === 'local-base';
  const before = local ? original : source?.ref === base ? source?.text : undefined;
  useEffect(() => {
    if (local || !base) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ repo: id, view: 'file', ref: base, path });
    fetch(withBase('/api/git?' + params), { signal: controller.signal }).then(async res => {
      if (!res.ok) throw res.status;
      const { text } = await res.json();
      if (!controller.signal.aborted) setSource(typeof text === 'string' ? { ref: base, text } :
        { ref: base, error: 'The other file is binary or too large to compare.' });
    }).catch(error => {
      if (!controller.signal.aborted) setSource({ ref: base, error: error === 404 ?
        'This path is unavailable at that revision.' : 'Couldn’t load the comparison. Try another revision.' });
    });
    return () => controller.abort();
  }, [id, path, base, local]);
  if (!options.length) return <p>There’s no other branch or tag to compare yet.</p>;
  return <section className="git-comparison" aria-label="Compare revisions">
    <div className="git-toolbar">
      <ReleaseMenu label="Compare from" value={base} options={options} onChange={setBase} />
      <span>→ <code>{current}</code></span>
    </div>
    {before !== undefined ? <Changes before={before} after={value} /> :
      <p role="status">{(source?.ref === base && source?.error) || 'Loading comparison…'}</p>}
  </section>;
}
