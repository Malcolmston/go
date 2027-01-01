import type { Metadata } from 'next';
import Link from 'next/link';
import { AceCode } from '../../src/components/AceCode';
import { gitPage, GO_API, GO_GIT, GO_MCP, GO_PROXY, GO_REPOSITORY } from '../../src/services';
import { pageMetadata } from '../seo';
import './developers.css';

export const metadata: Metadata = pageMetadata({
  title: 'Developers',
  description: 'Browse GoPorted Git, install Go modules, query the REST catalog and connect your AI client to the MCP server.',
  path: '/developers',
});

const packages = `${GO_API}/v1/catalog/packages?library=express`;

export default function DevelopersPage() {
  return (
    <section className="view active developer-platform" id="view-developers">
      <header className="portal-page-head">
        <h1>Developer platform</h1>
        <p className="lead">Explore the source, install a release or bring GoPorted into your own tools.
          Your Go imports stay the same across services.</p>
      </header>

      <div className="developer-services">
        <section id="git">
          <h2><i className="fa-solid fa-code-branch" aria-hidden="true" />GoPorted Git</h2>
          <p>Browse files, branches and tags without signing in. Clone the Express source to inspect the latest code locally.</p>
          <AceCode language="sh" label="Clone Express" text={`git -c http.version=HTTP/1.1 clone --depth 1 ${GO_GIT}/express.git`} />
          <div className="developer-links">
            <Link href="/git">Browse Git <i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>
            <Link href={gitPage('express')}>View Express source</Link>
          </div>
        </section>

        <section id="repository">
          <h2><i className="fa-solid fa-box-open" aria-hidden="true" />Go repository</h2>
          <p>Install a published version from your Go project. This command uses the GoPorted proxy for one download and leaves your settings unchanged.</p>
          <AceCode language="sh" label="Install Express" text={`GOPROXY=${GO_PROXY},https://proxy.golang.org,direct go get goported.com/express@v0.6.0`} />
          <div className="developer-links">
            <Link href={GO_REPOSITORY + '#modules'}>Browse modules <i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>
            <Link href="/repository#setup">Set up GOPROXY</Link>
            <Link href="/howto#howto-install">Installation guide</Link>
          </div>
        </section>

        <section id="api">
          <h2><i className="fa-solid fa-code" aria-hidden="true" />REST API</h2>
          <p>Look up libraries, packages and documentation without a token. This request returns the Express packages as JSON.</p>
          <AceCode language="sh" label="List Express packages" text={`curl -fsS '${packages}'`} />
          <div className="developer-links">
            <a target="_blank" rel="noopener noreferrer" href={packages}>View response</a>
            <a target="_blank" rel="noopener noreferrer" href={`${GO_API}/openapi.json`}>OpenAPI specification</a>
            <a target="_blank" rel="noopener noreferrer" href={`${GO_API}/health`}>API health</a>
          </div>
        </section>

        <section id="mcp">
          <h2><i className="fa-solid fa-plug" aria-hidden="true" />MCP server</h2>
          <p>Add this URL to a Model Context Protocol client using Streamable HTTP. Ask it to find an Express example or check the latest published version.</p>
          <AceCode language="text" label="Server URL" text={`${GO_MCP}/mcp`} />
          <div className="developer-links">
            <a target="_blank" rel="noopener noreferrer" href={`${GO_MCP}/health`}>MCP health</a>
            <Link href="/ask">Try Ask on the website</Link>
          </div>
        </section>
      </div>

      <section className="developer-workflow" id="contribute">
        <h2>Contribute a change</h2>
        <p>Public repositories are read-only. Sign in with contributor access to propose a package, version, patch or fix.
          Track your submission in the dashboard while an independent reviewer checks it. Maintainers handle testing and publication.</p>
        <div className="developer-links">
          <a target="_blank" rel="noopener noreferrer" href={`${GO_API}/dashboard`}>Contribution dashboard <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" /></a>
          <a target="_blank" rel="noopener noreferrer" href={`${GO_GIT}/contribute`}>Contribution policy</a>
          <Link href="/security">Security information</Link>
        </div>
      </section>
    </section>
  );
}
