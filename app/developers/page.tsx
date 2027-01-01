import type { Metadata } from 'next';
import { pageMetadata } from '../seo';
import './developers.css';

export const metadata: Metadata = pageMetadata({
  title: 'Developers',
  description: 'Connect your Go applications and AI clients to GoPorted, search the collection and submit package contributions.',
  path: '/developers',
});

export default function DevelopersPage() {
  return <main className="developer-platform">
    <h1>Developer platform</h1>
    <p className="developer-intro">Use GoPorted from your own tools. The API and Model Context Protocol server are independent of the website and its built-in AI.</p>
    <div className="developer-services">
      <section><h2><i className="fa-solid fa-code" aria-hidden="true" /> REST API</h2>
        <p>Submit new packages, versions, patch proposals and maintenance fixes. Submissions remain pending until reviewed.</p>
        <code>https://api.goported.com/v1</code>
        <a href="https://api.goported.com/openapi.json">OpenAPI specification</a>
        <a href="https://api.goported.com/health">Service health</a>
      </section>
      <section><h2><i className="fa-solid fa-plug" aria-hidden="true" /> MCP server</h2>
        <p>Connect a compatible AI client to library metadata, documentation search and dependencies. Scoped access is required to submit contributions.</p>
        <code>https://mcp.goported.com/mcp</code>
        <a href="https://mcp.goported.com/health">Service health</a>
        <p className="developer-muted">Transport: Streamable HTTP.</p>
      </section>
      <section><h2><i className="fa-solid fa-code-branch" aria-hidden="true" /> Go modules & Git</h2>
        <p>Existing modules keep their GoPorted import paths and GitHub repositories. First-party Git snapshots and immutable module releases are hosted separately. New repositories and releases are published by maintainers; public repository writes are not enabled.</p>
        <code>goported.com/&lt;module&gt;</code>
        <a href="https://git.goported.com/v1/repositories">First-party Git repositories</a>
        <a href="https://registry.goported.com">Go module registry</a>
        <a href="/howto">Using GoPorted modules</a>
      </section>
    </div>
    <section className="developer-workflow"><h2>Contribution workflow</h2>
      <ol><li>Choose a package, version, patch, or fix submission.</li><li>Provide the import path, a summary, and relevant source or issue references.</li><li>Track, update, or withdraw your own pending submissions.</li><li>A maintainer reviews the proposal separately from publication.</li></ol>
      <p>For private security reports, follow the project&apos;s disclosure instructions. An approved proposal does not automatically run code or publish a module.</p>
      <a href="/security">Security information</a>
    </section>
  </main>;
}
