import type { CSSProperties } from 'react';
import { libraryIcon, originColors } from '../libraryOrigins';

export function LibraryMark({ id, origin, className = '' }: { id: string; origin: string; className?: string }) {
  return <span className={'library-mark ' + className} aria-hidden="true" data-origin={origin}
    style={{ '--origin': originColors[origin] ?? 'var(--link)' } as CSSProperties}>
    <i className={libraryIcon(id)} />
  </span>;
}
