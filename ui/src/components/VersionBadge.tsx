'use client';

import { useEffect, useState } from 'react';

import { getVersion } from '../versions';
import type { Version } from '../versions';

export interface VersionBadgeProps {
  repo: string;
  href?: string;
  className?: string;
}

// VersionBadge fetches the latest release (falling back to the newest tag) for
// a repo and renders a green "vX.Y.Z · stable" pill (amber for pre-releases).
// Hidden until a version resolves, so it never shows a broken/empty state.
export function VersionBadge({ repo, href, className = '' }: VersionBadgeProps) {
  const [ver, setVer] = useState<Version | null>(null);

  useEffect(() => {
    let alive = true;
    setVer(null);
    getVersion(repo).then((version) => {
      if (alive) setVer(version);
    }).catch(() => {});
    return () => { alive = false; };
  }, [repo]);

  if (!ver) return null;
  const cls = `ver show ${ver.pre ? 'pre' : ''} ${className}`.trim();
  const body = (
    <>
      <span className="dot" />{ver.tag}
      <span className="stable">· {ver.pre ? 'pre' : 'stable'}</span>
    </>
  );
  return href
    ? <a className={cls} href={href} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}
         title={`${repo} ${ver.tag} — ${ver.pre ? 'pre-release' : 'stable'}`}>{body}</a>
    : <span className={cls} title={`${repo} ${ver.tag} — ${ver.pre ? 'pre-release' : 'stable'}`}>{body}</span>;
}
