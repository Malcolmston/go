import Link from 'next/link';
import { gitPage, GO_PROXY, GO_REPOSITORY } from '../services';
import { AceCode } from './AceCode';
import { LIBS } from '../data';

const categories = [
  {id:'web',icon:'fa-server',title:'A minimal web server', description:'Routing, handlers, middleware and HTTP APIs.', ids:['express','morgan','socketio']},
  {id:'realtime',icon:'fa-bolt',title:'Real-time stack',description:'Event-driven servers, WebSocket communication and interactive applications.',ids:['socketio','liveview','streamlit']},
  {id:'auth',icon:'fa-key',title:'Authentication',description:'Token handling, strategies and signing.',ids:['passport','jwt','jose']},
  {id:'math',icon:'fa-chart-line',title:'Math & data',description:'Numerics, tables, visualization and scientific computing.',ids:['algebra','numpy','pandas','scipy','d3','sklearn']},
  {id:'stores',icon:'fa-database',title:'Data stores',description:'Embedded SQL, persistence, ORM-style APIs and key/value storage.',ids:['sqlite','redis','sled','prisma','sequelize']},
  {id:'cli',icon:'fa-terminal',title:'Terminal and command-line tools',description:'Build command-line interfaces, format output and generate projects.',ids:['chalk','commander','reactcli']},
  {id:'http',icon:'fa-globe',title:'HTTP & HTML',description:'HTTP clients, parsing and browser-oriented tools.',ids:['axios','cheerio','puppeteer']},
  {id:'util',icon:'fa-vial',title:'Testing & utilities',description:'Test assertions, utility functions, schemas and serialization.',ids:['jest','lodash','zod','yaml','toml']},
];

export function HowTo() {
  return (
    <section className="view active developer-platform howto-platform" id="view-howto">
      <header className="portal-page-head">
        <h1>Getting started</h1>
        <p className="lead">Install a GoPorted module, run a working example and explore the published API reference.</p>
        <div className="developer-links howto-intro-links">
          <Link href="/">Browse libraries <i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>
          <Link href="/ask">Find an API with Ask</Link>
          <Link href="/lib/express#examples">Open a playground</Link>
        </div>
      </header>

      <div className="developer-services howto-quickstart">
        <section id="howto-install">
          <h2><i className="fa-solid fa-box-open" aria-hidden="true" />Install a Go module</h2>
          <p>Start in an empty directory with a Go version compatible with the module’s{' '}
            <Link href={gitPage('express', 'go.mod')}>go.mod</Link>. This command uses the GoPorted proxy
            for one download. Your import path stays <code>goported.com/express</code>.</p>
          <AceCode language="sh" label="Install Express" text={`go mod init example\nGOPROXY=${GO_PROXY},https://proxy.golang.org,direct go get goported.com/express@v0.6.0\ngo doc goported.com/express`} />
          <div className="developer-links">
            <Link href={GO_REPOSITORY + '#modules'}>Browse modules <i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>
            <Link href="/repository#setup">Set up GOPROXY</Link>
          </div>
        </section>

        <section id="howto-run">
          <h2><i className="fa-solid fa-terminal" aria-hidden="true" />Run the standalone example</h2>
          <p>Clone the GoPorted website repository into a separate directory and run the published Express example
            using its independent Go module.</p>
          <AceCode language="sh" label="Run Express example" text={'git clone --depth 1 https://github.com/Malcolmston/go.git\ncd go/examples/express\nGOWORK=off go mod download\nGOWORK=off go run .'} />
          <div className="developer-links">
            <Link href="/lib/express#examples">Try the browser example <i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>
            <Link href={gitPage('express')}>View source</Link>
            <Link href="/developers#git">Clone instructions</Link>
          </div>
        </section>
      </div>

      <div className="howto-category-head">
        <h2>Examples by category</h2>
        <p>Open a library’s runnable project or API reference. GoPorted has {LIBS.length} libraries.</p>
      </div>
      <div className="developer-services howto-categories">
        {categories.map(category => (
          <section key={category.id} id={'howto-' + category.id}>
            <h2><i className={'fa-solid ' + category.icon} aria-hidden="true" />{category.title}</h2>
            <p>{category.description}</p>
            <div className="developer-links">
              {category.ids.map(id => {
                const lib = LIBS.find(item => item.id === id);
                return lib ? <Link href={'/lib/' + encodeURIComponent(id) + '#examples'} key={id}>{lib.name}
                  <i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link> : null;
              })}
            </div>
          </section>
        ))}
      </div>

      <section className="developer-workflow" id="howto-next">
        <h2><i className="fa-solid fa-compass" aria-hidden="true" />Where to go next</h2>
        <p>Connect your own tools, propose a contribution, or review how the ports compare with their upstream libraries.</p>
        <div className="developer-links">
          <Link href="/developers#api">REST API and MCP</Link>
          <Link href="/developers#contribute">Contribute a change</Link>
          <Link href="/ask">Search documentation</Link>
          <Link href="/parity">Verify upstream parity</Link>
        </div>
      </section>
    </section>
  );
}
