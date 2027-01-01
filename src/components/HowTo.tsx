import Link from 'next/link';
import { gitPage, GO_PROXY, GO_REPOSITORY } from '../services';
import { AceCode } from './AceCode';
import { LIBS } from '../data';
import { SecH } from './SecH';

const categories = [
  {id:'web',title:'A minimal web server', description:'Routing, handlers, middleware and HTTP APIs.', ids:['express','morgan','socketio']},
  {id:'realtime',title:'Real-time stack',description:'Event-driven servers, WebSocket communication and interactive applications.',ids:['socketio','liveview','streamlit']},
  {id:'auth',title:'Authentication',description:'Token handling, strategies and signing.',ids:['passport','jwt','jose']},
  {id:'math',title:'Math & data',description:'Numerics, tables, visualization and scientific computing.',ids:['algebra','numpy','pandas','scipy','d3','sklearn']},
  {id:'stores',title:'Data stores',description:'Embedded SQL, persistence, ORM-style APIs and key/value storage.',ids:['sqlite','redis','sled','prisma','sequelize']},
  {id:'cli',title:'Terminal and command-line tools',description:'Build command-line interfaces, format output and generate projects.',ids:['chalk','commander','reactcli']},
  {id:'http',title:'HTTP & HTML',description:'HTTP clients, parsing and browser-oriented tools.',ids:['axios','cheerio','puppeteer']},
  {id:'util',title:'Testing & utilities',description:'Test assertions, utility functions, schemas and serialization.',ids:['jest','lodash','zod','yaml','toml']},
];

export function HowTo() {
  return (
    <section className="view active portal-guide" id="view-howto">
      <SecH h="h2">How to use this</SecH>
      <p className="lead">Install one module at a time and work from its published API reference and pinned, runnable example project.</p>
      <div className="portal-guide-steps">
        <div className="card"><span className="guide-step">1</span><h3>Choose a library</h3><p>Find the matching upstream ecosystem or search for an API symbol.</p><Link href="/">Browse the catalog</Link></div>
        <div className="card"><span className="guide-step">2</span><h3>Install a version</h3><p>Find a module and pin a published version in your project.</p><Link href={GO_REPOSITORY + '#modules'}>Browse the Go repository</Link></div>
        <div className="card"><span className="guide-step">3</span><h3>Run an example</h3><p>Edit main.go in your browser and press Run to see the output. Each run starts in a fresh sandbox.</p><Link href="/lib/express#examples">Open an example</Link></div>
      </div>
      <SecH id="howto-install">Install a Go module</SecH>
      <p>Start in an empty directory with a Go version compatible with the module’s <Link href={gitPage('express', 'go.mod')}>go.mod</Link>.
        This example uses the GoPorted proxy for one command. To reuse it across projects, <Link href="/repository#setup">set up GOPROXY</Link>.
        Your import path stays <code>goported.com/express</code>.</p>
      <AceCode language="sh" label="Terminal" text={`go mod init example\nGOPROXY=${GO_PROXY},https://proxy.golang.org,direct go get goported.com/express@v0.6.0\ngo doc goported.com/express`}/>
      <p>To read the implementation, open <Link href={gitPage('express')}>Express in GoPorted Git</Link>.
        The <Link href="/developers#git">developer guide</Link> includes a clone command.</p>
      <SecH id="howto-run">Run the standalone example</SecH>
      <p>The website repository on GitHub contains the example projects. From a separate directory, clone it and start the Express example.</p>
      <AceCode language="sh" label="Terminal" text={'git clone --depth 1 https://github.com/Malcolmston/go.git\ncd go/examples/express\nGOWORK=off go mod download\nGOWORK=off go run .'}/>
      <SecH>Examples by category</SecH>
      <p>Open any of the {LIBS.length} library pages to access its API and its actual example project.</p>
      <div className="portal-guide-categories">
        {categories.map(category => <section className="card" key={category.id} id={'howto-'+category.id}>
          <h3>{category.title}</h3><p>{category.description}</p>
          <div className="portal-guide-links">{category.ids.map(id=>{const lib=LIBS.find(item=>item.id===id);return lib ? <Link href={'/lib/'+encodeURIComponent(id)+'#examples'} key={id}>{lib.name} <i className="fa-solid fa-arrow-right" aria-hidden="true"/></Link>:null;})}</div>
        </section>)}
      </div>
      <SecH id="howto-next">Where to go next</SecH>
      <div className="portal-guide-categories">
        <Link className="card portal-guide-action" href="/developers#api"><h3>Connect your tools</h3><p>Read catalog data with the REST API or connect an AI client to the MCP server.</p></Link>
        <Link className="card portal-guide-action" href="/developers#contribute"><h3>Contribute a change</h3><p>Propose a new package, release, patch or fix for review.</p></Link>
        <Link className="card portal-guide-action" href="/ask"><h3>Search documentation</h3><p>Locate exact types, functions, signatures, and package paths.</p></Link>
        <Link className="card portal-guide-action" href="/parity"><h3>Verify upstream parity</h3><p>Inspect real comparison reports, including deviations and unknowns.</p></Link>
      </div>
    </section>
  );
}
