import type { Tab } from 'go-ui';
import { LIBS } from '../src/data';
import { ecosystemOf, groupByOrigin, libraryIcon, originColors } from '../src/libraryOrigins';
import { GO_GIT } from '../src/services';
import { pathForTab } from './nav';

export const SITE_TABS: Tab[] = [
  { id: 'home', label: 'Home', icon: 'fa-solid fa-house', section: 'Discover' },
  { id: 'explore', label: 'Explore', icon: 'fa-solid fa-compass', section: 'Discover' },
  { id: 'ask', label: 'Ask', icon: 'fa-solid fa-magnifying-glass', section: 'Discover' },
  { id: 'howto', label: 'How-to', icon: 'fa-solid fa-book-open', section: 'Discover' },
  { id: 'parity', label: 'Parity', icon: 'fa-solid fa-scale-balanced', section: 'Quality' },
  { id: 'security', label: 'Security', icon: 'fa-solid fa-shield-halved', section: 'Quality' },
  { id: 'releases', label: 'Releases', icon: 'fa-solid fa-tag', section: 'Quality' },
  { id: 'git', label: 'Git', icon: 'fa-solid fa-code-branch', section: 'Platform', href: GO_GIT + '/', external: true },
  { id: 'repository', label: 'Go Repository', icon: 'fa-solid fa-box-open', section: 'Platform' },
  { id: 'developers', label: 'Developers', icon: 'fa-solid fa-code', section: 'Platform' },
  { id: 'faq', label: 'FAQ', icon: 'fa-solid fa-circle-question', section: 'Resources' },
  { id: 'ai', label: 'AI', icon: 'fa-solid fa-robot', section: 'Resources' },
  { id: 'about', label: 'About', icon: 'fa-solid fa-circle-info', section: 'Resources' },
  ...groupByOrigin(LIBS, ecosystemOf).flatMap(([origin, libs]) =>
    libs.slice().sort((a, b) => a.name.localeCompare(b.name, 'en')).map(lib => ({
      id: lib.id, label: lib.name, dot: originColors[origin] ?? lib.accent, icon: libraryIcon(lib.id), origin,
    }))),
].map(tab => ({ ...tab, href: 'href' in tab ? tab.href : pathForTab(tab.id) }));
