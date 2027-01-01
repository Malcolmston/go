import type { Tab } from 'go-ui';
import { LIBS } from '../src/data';
import { pathForTab } from './nav';

export const SITE_TABS: Tab[] = [
  { id: 'home', label: 'Home', icon: 'fa-solid fa-house', section: 'Discover' },
  { id: 'explore', label: 'Explore', icon: 'fa-solid fa-compass', section: 'Discover' },
  { id: 'ask', label: 'Ask', icon: 'fa-solid fa-magnifying-glass', section: 'Discover' },
  { id: 'howto', label: 'How-to', icon: 'fa-solid fa-book-open', section: 'Discover' },
  { id: 'parity', label: 'Parity', icon: 'fa-solid fa-scale-balanced', section: 'Quality' },
  { id: 'security', label: 'Security', icon: 'fa-solid fa-shield-halved', section: 'Quality' },
  { id: 'releases', label: 'Releases', icon: 'fa-solid fa-tag', section: 'Quality' },
  { id: 'faq', label: 'FAQ', icon: 'fa-solid fa-circle-question', section: 'Resources' },
  { id: 'ai', label: 'AI', icon: 'fa-solid fa-robot', section: 'Resources' },
  { id: 'about', label: 'About', icon: 'fa-solid fa-circle-info', section: 'Resources' },
  ...LIBS.map((l) => ({ id: l.id, label: l.name, dot: l.accent })),
].map(tab => ({ ...tab, href: pathForTab(tab.id) }));
