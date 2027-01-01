// /explore — search across every library and exported symbol.
import type { Metadata } from 'next';
import ExploreClient from './ExploreClient';
import '../discovery.css';
import { pageMetadata } from '../seo';

export const metadata: Metadata = pageMetadata({
  title: 'Explore every library and symbol',
  description: 'Find Go packages, functions and types across the library collection, explore their connections and jump to the matching API documentation.',
  path: '/explore',
});

export default function Page() {
  return <ExploreClient />;
}
