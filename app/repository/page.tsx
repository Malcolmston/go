import { pageMetadata } from '../seo';
import RepositoryBrowser from './RepositoryBrowser';

export const metadata = pageMetadata({
  title: 'Go Repository',
  description: 'Search GoPorted modules, choose a published version and copy a Go install command.',
  path: '/repository',
});

export default function RepositoryPage() {
  return <RepositoryBrowser />;
}
