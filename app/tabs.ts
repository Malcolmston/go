import type { Tab } from 'go-ui';
import { LIBS } from '../src/data';
import { pathForTab } from './nav';

export const SITE_TABS: Tab[] = [
  { id: 'home', label: 'Home', icon: 'fa-solid fa-house' },
  { id: 'parity', label: 'Parity', icon: 'fa-solid fa-scale-balanced' },
  { id: 'security', label: 'Security', icon: 'fa-solid fa-shield-halved' },
  { id: 'explore', label: 'Explore', icon: 'fa-solid fa-compass' },
  { id: 'releases', label: 'Releases', icon: 'fa-solid fa-tag' },
  { id: 'howto', label: 'How-to', icon: 'fa-solid fa-book-open' },
  { id: 'faq', label: 'FAQ', icon: 'fa-solid fa-circle-question' },
  { id: 'ai', label: 'AI', icon: 'fa-solid fa-robot' },
  { id: 'ask', label: 'Ask', icon: 'fa-solid fa-comments' },
  { id: 'about', label: 'About', icon: 'fa-solid fa-circle-info' },
  ...LIBS.map((l) => ({ id: l.id, label: l.name, dot: l.accent })),
].map(tab => ({ ...tab, href: pathForTab(tab.id) }));
