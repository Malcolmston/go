'use client';

import { useEffect, useState } from 'react';
import { AceCode } from '../../src/components/AceCode';
import { GO_API, GO_GIT } from '../../src/services';
import type { useLocalFork } from './LocalFork';

type Workspace = ReturnType<typeof useLocalFork>;
export type Panel = 'fork' | 'clone' | 'branch' | null;
const starKey = 'goported:git-stars:v1';

export function useStars() {
  const [stars, setStars] = useState<string[]>([]);
  const [warning, setWarning] = useState('');
  useEffect(() => {
    function read() {
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(starKey) || '[]');
        if (Array.isArray(saved)) setStars(saved.filter(id => typeof id === 'string'));
      } catch { /* Unavailable storage does not block public browsing. */ }
    }
    read();
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, []);
  function toggle(id: string) {
    const next = stars.includes(id) ? stars.filter(item => item !== id) : [...stars, id];
    setStars(next);
    try {
      localStorage.setItem(starKey, JSON.stringify(next));
      setWarning('');
    } catch { setWarning('Storage is unavailable. This star will only last until you leave the page.'); }
  }
  return { stars, warning, toggle };
}

export function Star({ active, toggle, name }: { active: boolean; toggle: () => void; name?: string }) {
  return (
    <button type="button" className="git-btn git-star" onClick={toggle} aria-pressed={active}
      aria-label={name ? 'Star ' + name : 'Star repository'} title="Save this repository on this device">
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill={active ? 'currentColor' : 'none'}
        stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
        <path d="m12 2.8 2.9 6 6.6 1-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.8l6.6-1Z" />
      </svg>
      {!name && (active ? 'Starred' : 'Star')}
    </button>
  );
}

export function ActionPanel({ panel, id, base, workspace, close, openFork }: {
  panel: NonNullable<Panel>; id: string; base?: string; workspace: Workspace; close: () => void; openFork: (base: string) => void;
}) {
  const [branch, setBranch] = useState('feature/my-change');
  const [invalid, setInvalid] = useState(false);
  const clone = 'git -c http.version=HTTP/1.1 clone ' + GO_GIT + '/' + id + '.git';
  const valid = /^(?!.*(?:\.\.|\/\/|\.lock(?:\/|$)|\.\/))[a-zA-Z0-9][a-zA-Z0-9_./-]{0,77}[a-zA-Z0-9_-]$/.test(branch)
    && !branch.includes('/.') && branch !== 'HEAD' && branch !== 'main';
  const pinned = base && /^[a-f0-9]{40}$/.test(base) ? base : '';
  const fork = workspace.fork;

  return (
    <section className="git-action-panel" aria-labelledby="git-action-title"
      onKeyDown={event => { if (event.key === 'Escape') close(); }}>
      <div className="git-action-title">
        <h2 id="git-action-title">{panel === 'clone' ? 'Clone repository' :
          panel === 'fork' ? 'Fork repository' : 'Create a branch'}</h2>
        <button type="button" onClick={close} aria-label="Close repository action"><i className="fa-solid fa-xmark" aria-hidden="true" /></button>
      </div>
      {panel === 'clone' ? (
        <AceCode language="sh" label="Clone over HTTPS" text={clone} />
      ) : <>
        {fork ? <p>Your browser fork is on <code>{fork.branch}</code> at <code>{fork.base.slice(0, 8)}</code>.{' '}
          <button type="button" onClick={() => openFork(fork.base)}>Open my fork</button></p> : <>
          <p>Start a working copy {pinned && <>at <code>{pinned.slice(0, 8)}</code></>} in this browser.
            Edit text files and download a patch. Changes stay on this device until you submit them for review.</p>
          <form className="git-branch-form" onSubmit={event => {
            event.preventDefault();
            setInvalid(!valid);
            if (valid && pinned && workspace.create(pinned, branch)) openFork(pinned);
          }}>
            <label>Branch name
              <input value={branch} required maxLength={79} spellCheck={false} aria-invalid={invalid}
                onChange={event => { setBranch(event.target.value); setInvalid(false); }} />
            </label>
            <button className="git-btn git-primary" type="submit" disabled={!pinned}>Create browser fork</button>
          </form>
          {invalid && <p role="alert">Choose a new branch name such as <code>fix/issue-12</code>.</p>}
          {workspace.error && <p role="alert">{workspace.error}</p>}
        </>}
        <details className="git-cli">
          <summary>Work in a local Git checkout</summary>
          <AceCode language="sh" label="Terminal" text={clone + '\ncd ' + id + '\ngit switch -c ' +
            (valid ? branch : 'feature/my-change') + (pinned ? ' ' + pinned : '')} />
        </details>
        <a className="git-mirror" href={'https://github.com/Malcolmston/' + id + '/fork'} target="_blank" rel="noopener noreferrer">
          Fork the GitHub mirror ↗</a> <small>Its history can differ from GoPorted.</small>
      </>}
    </section>
  );
}

export function Contribute({ id, openBranch }: { id: string; openBranch: () => void }) {
  return (
    <section className="git-contribute">
      <h2>Contribute to {id}</h2>
      <ol>
        <li><strong>Prepare your change</strong>
          <p><button type="button" onClick={openBranch}>Create a working branch</button> to edit your own copy.
            Keep your patch focused and add a test when behavior changes.</p></li>
        <li><strong>Propose a change</strong>
          <p>Sign in with a GoPorted contributor credential. Select <code>{id}</code> and the file on main,
            then paste your revised contents and explain the change.</p>
          <div className="status-links">
            <a target="_blank" rel="noopener noreferrer" href={GO_API + '/dashboard/new'}>New code proposal ↗</a>
            <a target="_blank" rel="noopener noreferrer" href={GO_API + '/dashboard/request'}>Request a package, patch or fix ↗</a>
          </div>
        </li>
        <li><strong>Follow the review</strong>
          <p>An independent reviewer checks the change before a maintainer can publish it.
            Direct pushes to the public repository are disabled.</p>
          <div className="status-links">
            <a target="_blank" rel="noopener noreferrer" href={GO_API + '/dashboard'}>Contribution dashboard ↗</a>
            <a target="_blank" rel="noopener noreferrer" href={GO_GIT + '/contribute'}>Contribution policy ↗</a>
          </div>
        </li>
      </ol>
    </section>
  );
}
