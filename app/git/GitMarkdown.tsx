'use client';

import { isValidElement, useEffect, useRef } from 'react';
import ReactMarkdown, { type AllowElement } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AceCode, type Language } from '../../src/components/AceCode';
import { gitLanguage } from './language';
import './git-markdown.css';

type Props = {
  text: string;
  path: string;
  linkFor: (path: string, directory: boolean) => string;
};

const fenceAliases = new Map<string, Language>([
  ['golang', 'golang'], ['shell', 'sh'], ['console', 'sh'], ['javascript', 'javascript'],
  ['typescript', 'typescript'], ['python', 'python'], ['ruby', 'ruby'], ['rust', 'rust'],
  ['elixir', 'elixir'], ['c++', 'c_cpp'], ['csharp', 'csharp'], ['powershell', 'powershell'],
  ['protobuf', 'protobuf'], ['kotlin', 'kotlin'], ['perl', 'perl'], ['makefile', 'makefile'],
]);

// Give headings private IDs. Unprefixed hashes belong to the Git router.
type Parent = NonNullable<Parameters<AllowElement>[2]>;
function headingText(node: Parent): string {
  return node.children.map(child => {
    if (child.type === 'text') return child.value;
    if (child.type !== 'element') return '';
    return child.tagName === 'img' ? String(child.properties.alt ?? '') : headingText(child);
  }).join('');
}

function addHeadingIds() {
  return (tree: Parent) => {
    const next = new Map<string, number>();
    function visit(node: Extract<Parent['children'][number], { type: 'element' }>) {
      if (/^h[1-6]$/.test(node.tagName) && !node.properties.id) {
        const base = headingText(node).trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-') || 'section';
        let i = next.get(base) || 0;
        let slug = base;
        while (next.has(slug)) slug = base + '-' + (++i);
        next.set(base, i);
        next.set(slug, 0);
        node.properties.id = 'git-md-' + slug;
        node.properties.tabIndex = -1;
        // The repository name already owns the page's h1.
        node.tagName = 'h' + Math.min(6, Number(node.tagName[1]) + 1);
      }
      for (const child of node.children) if (child.type === 'element') visit(child);
    }
    for (const node of tree.children) if (node.type === 'element') visit(node);
  };
}

function relativeTarget(raw: string, current: string) {
  const hash = raw.indexOf('#');
  const path = (hash < 0 ? raw : raw.slice(0, hash)).split('?')[0];
  try {
    const section = hash < 0 ? '' : decodeURIComponent(raw.slice(hash + 1));
    if (!path) return section ? { path: current, directory: false, section } : null;
    if (path.startsWith('//')) return null;
    const stack = path.startsWith('/') ? [] : current.split('/').slice(0, -1);
    for (const encoded of path.split('/')) {
      const name = decodeURIComponent(encoded);
      if (!name || name === '.') continue;
      if (name === '..') {
        if (!stack.length) return null;
        stack.pop();
      } else {
        if (/[:/\\\u0000-\u001f\u007f]/.test(name)) return null;
        stack.push(name);
      }
    }
    const directory = !stack.length || /(?:^|\/)\.{0,2}$/.test(path);
    return { path: stack.join('/'), directory, section };
  } catch {
    return null;
  }
}

export function GitMarkdown({ text, path, linkFor }: Props) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    function followSection() {
      const params = new URLSearchParams(window.location.hash.split('?')[1]);
      const section = params.get('section');
      if (!section || params.get('path') !== path) return;
      const target = document.getElementById('git-md-' + section) || document.getElementById(section);
      if (!target || !root.current?.contains(target)) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'start' });
    }
    // The Git shell restores the repository heading after navigation.
    let frame = requestAnimationFrame(followSection);
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(followSection);
    };
    window.addEventListener('hashchange', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('hashchange', schedule);
    };
  }, [path, text]);

  return (
    <article ref={root} className="git-markdown" aria-label="Markdown preview">
      <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} rehypePlugins={[addHeadingIds]} components={{
        img: ({ alt }) => <span className="git-image-label">{alt || 'Image'}</span>,
        a: ({ href, children, title, id }) => {
          if (!href) return <>{children}</>;
          if (/^https:\/\//i.test(href)) {
            try {
              const url = new URL(href);
              if (!url.username && !url.password) {
                return <a href={href} title={title} rel="noopener noreferrer" target="_blank">{children}</a>;
              }
            } catch { /* Render malformed destinations as plain text. */ }
            return <>{children}</>;
          }
          const target = relativeTarget(href, path);
          if (!target) return <>{children}</>;
          const base = linkFor(target.path, target.directory);
          const section = !target.section || target.directory ? '' :
            (base.includes('?') ? '&' : '?') + 'section=' + encodeURIComponent(target.section);
          return <a href={base + section} id={id} title={title}>{children}</a>;
        },
        pre: ({ children }) => {
          if (!isValidElement<{ children?: unknown; className?: string }>(children) ||
            typeof children.props.children !== 'string') return <pre tabIndex={0}>{children}</pre>;
          const language = /^language-([^\s]+)/.exec(children.props.className ?? '')?.[1]?.toLowerCase() || '';
          const mode = fenceAliases.get(language) ?? gitLanguage('code.' + language);
          return <AceCode language={mode} label={mode === 'golang' ? 'Go' : language || 'Code'}
            text={children.props.children.replace(/\n$/, '')} />;
        },
        table: ({ children }) => (
          <div className="git-md-table" role="region" aria-label="Markdown table" tabIndex={0}>
            <table>{children}</table>
          </div>
        ),
      }}>{text}</ReactMarkdown>
    </article>
  );
}
