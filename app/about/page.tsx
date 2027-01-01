// /about — what the suite is and which libraries it covers.
import type { Metadata } from 'next';
import AboutClient from './AboutClient';
import '../discovery.css';
import { pageMetadata } from '../seo';

export const metadata: Metadata = pageMetadata({
  title: 'About the project',
  description: 'Learn how malcolmston/go adapts libraries from several ecosystems. Browse Go module paths, upstream repositories and dependency manifests.',
  path: '/about',
});

export default function Page() {
  return <AboutClient />;
}
