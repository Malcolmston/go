import type { Lib } from '../data';
import './EcosystemIcon.css';

// A comparison snippet sometimes uses a client from a different ecosystem.
const origins: Record<string, string> = {
  matplotlib: 'Python', pandas: 'Python', numpy: 'Python', sqlite: 'C', gltf: 'Khronos',
};

export function ecosystemOf(lib: Pick<Lib, 'id' | 'source'>) {
  return origins[lib.id] ?? lib.source ?? 'Node.js';
}

const brands: Record<string, string> = {
  'node.js': 'node-js', node: 'node-js', nodejs: 'node-js', npm: 'npm', javascript: 'js',
  java: 'java', jvm: 'java', python: 'python', cpython: 'python', rust: 'rust', rustc: 'rust',
  go: 'golang', golang: 'golang',
};

// The app already ships Font Awesome Free. Use its real brand marks when
// available and compact vector marks for ecosystems missing from that set.
export function EcosystemIcon({ name }: { name: string }) {
  const key = name.toLowerCase();
  const brand = brands[key];
  if (brand) {
    return <i aria-hidden="true" data-ecosystem={brand} className={'eco-icon fa-brands fa-' + brand} />;
  }
  if (key === 'c') return (
    <svg aria-hidden="true" data-ecosystem="c" className="eco-icon" viewBox="0 0 24 24">
      <path fill="#568ac1" d="M12 0 22.4 6v12L12 24 1.6 18V6Z" />
      <path fill="#16558d" d="M12 12 1.6 18 12 24l10.4-6V6Z" />
      <path fill="none" stroke="#fff" strokeWidth="3.6" d="M17.1 9a5.9 5.9 0 1 0 0 6" />
    </svg>
  );
  if (key === 'elixir') return (
    <svg aria-hidden="true" data-ecosystem="elixir" className="eco-icon" viewBox="0 0 24 24">
      <path fill="#a283c6" d="M14.8.2C12 7.2 21 9.7 20 16.7c-.5 4-3.3 7.1-8.1 7.1S3.2 20 4 14.5C4.7 9.1 9.7 3.2 14.8.2Z" />
      <path fill="#674390" d="M14.8.2C11 8.1 8.2 19 13.3 23.7 4.6 21.8 1.9 11.1 14.8.2Z" />
      <path fill="#d9c5f2" d="M12.9 8.4c2.5 5.6 6.2 6.3 3.7 12.1C16 16.4 11.6 15.4 12.9 8.4Z" />
    </svg>
  );
  if (key === 'ruby' || key === 'cruby') return (
    <svg aria-hidden="true" data-ecosystem="ruby" className="eco-icon" viewBox="0 0 24 24">
      <path fill="#ce2541" d="M1 16 4 8l8-6 8-1 3 4-3 15-15 3Z" />
      <path fill="#ff8791" d="M1 16 4 8l8-6 8-1-3 6-9 8Z" />
      <path fill="#8c102b" d="m8 15 12 5-15 3Zm9-8 6-2-3 15Z" />
      <path fill="#ffe1dc" d="m4 8 8-6-4 6-7 8Z" />
    </svg>
  );
  if (key === 'khronos') return (
    <svg aria-hidden="true" data-ecosystem="khronos" className="eco-icon" viewBox="0 0 24 24">
      <ellipse cx="12" cy="12" rx="11" ry="7.5" transform="rotate(-24 12 12)" stroke="currentColor" strokeWidth="1.7" fill="none" />
      <path d="M9 7v10m7-10-6 5 6 5" fill="none" stroke="currentColor" strokeWidth="2.4" />
    </svg>
  );
  const collection = key === 'collection';
  return <i aria-hidden="true" data-ecosystem={collection ? 'collection' : 'all'}
    className={'eco-icon fa-solid ' + (collection ? 'fa-layer-group' : 'fa-grip')} />;
}
