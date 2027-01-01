import { ReleaseList, ghrepo } from 'go-ui';
import type { RelLib } from 'go-ui';
import { LIBS } from '../data';
import { SecH } from './SecH';

const GO_ACCENT = '#2f9bff';
const RELEASE_LIBS: RelLib[] = LIBS.filter((l) => !l.inRepo).map((l) => ({ name: l.name, icon: l.icon, accent: l.accent, repo: ghrepo(l), url: l.repo }))
  .concat([{ name: 'malcolmston/go', icon: '<i class="fa-brands fa-golang"></i>', accent: GO_ACCENT, repo: 'go', url: 'https://github.com/malcolmston/go' }]);

// Releases renders the live release-history + changelog tab.
export function Releases() {
  return (
    <section className="view active" id="view-releases">
      <SecH h="h2">Releases &amp; changelogs</SecH>
      <p className="muted">Browse release history by library. Select a module to load its recent GitHub releases, or open its changelog for the full history. Release data is cached to avoid unnecessary requests.</p>
      <div style={{ marginTop: '1.4rem' }}><ReleaseList libs={RELEASE_LIBS} lazy /></div>
    </section>
  );
}
