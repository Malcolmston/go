import { pageMetadata } from '../seo';
import RepositoryBrowser from './RepositoryBrowser';

export const metadata = pageMetadata({
  title: 'Go Repository',
  description: 'Search GoPorted modules and Go symbols, choose a published version, and configure your Go module proxy.',
  path: '/repository',
});

export default function RepositoryPage() {
  return <RepositoryBrowser />;
}
