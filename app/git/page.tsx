import { pageMetadata } from '../seo';
import GitBrowser from './GitBrowser';

export const metadata = pageMetadata({
  title: 'Git',
  description: 'Browse code, track issues, review pull requests and manage stacked merges across GoPorted libraries.',
  path: '/git',
});

export default function GitPage() {
  return <GitBrowser />;
}
