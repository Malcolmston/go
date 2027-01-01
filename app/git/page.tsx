import { pageMetadata } from '../seo';
import GitBrowser from './GitBrowser';

export const metadata = pageMetadata({
  title: 'Git',
  description: 'Browse the source code, branches, release tags and commit history of each GoPorted library.',
  path: '/git',
});

export default function GitPage() {
  return <GitBrowser />;
}
