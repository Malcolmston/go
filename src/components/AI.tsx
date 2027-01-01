import Link from 'next/link';
import { GO_MCP } from '../services';
import { AceCode } from './AceCode';

export interface AIProps {
  assistant?: boolean;
  decimal?: { upstream: string; scored: number; matched: number };
}

export function AI({ assistant = false, decimal }: AIProps) {
  return (
    <section className="view active answers-view" id="view-ai">
      <header className="portal-page-head">
        <h1>The AI story behind the Go ports</h1>
        <p className="lead">
          AI helped translate libraries into Go, write tests and draft examples. To check the results,
          the project runs the original library and the Go port on the same inputs.
        </p>
      </header>

      <div className="story-columns">
        <section>
          <h2>How it was built</h2>
          <ol className="story-process">
            <li>
              <h3>Faithful behaviour</h3>
              <p>Each port starts with a specific upstream release. Its API and examples show what
                callers expect, including which inputs should return errors.</p>
            </li>
            <li>
              <h3>Implementation in Go</h3>
              <p>AI helps turn those expectations into functions, types and tests. Go conventions
                shape the public API, so an exception in the original library may become an error return.</p>
            </li>
            <li>
              <h3>Side-by-side tests</h3>
              <p>A test harness compares values and failures. Reviewers can inspect mismatches and
                intentional differences in the <Link href="/parity">parity reports</Link>.</p>
            </li>
            <li>
              <h3>Documentation from source</h3>
              <p>The project uses <code>go/doc</code> to extract signatures, examples and comments
                from the Go source. <Link href="/ask">Look up a symbol</Link> to check how to call it.</p>
            </li>
          </ol>
        </section>

        <section className="story-example" aria-labelledby="story-decimal">
          <h2 id="story-decimal">What a score can miss</h2>
          <p>Consider what happens when you divide one by zero in the Decimal library.</p>
          <AceCode language="golang" label="Go · Decimal.Div"
            text="func (d Decimal) Div(other Decimal) (Decimal, error)" />
          <dl>
            <div><dt>decimal.js</dt><dd>Returns <code>Infinity</code></dd></div>
            <div><dt>Go port</dt><dd>Returns <code>ErrDivisionByZero</code></dd></div>
          </dl>
          <p>
            {decimal && <>The Go port matched <strong>{decimal.matched} of {decimal.scored}</strong> scored
              cases against <code>{decimal.upstream}</code>. </>}
            The Go port only supports finite decimals. The test report lists division by zero
            separately as an intentional difference.
          </p>
          <div className="answer-links">
            <Link href="/parity/decimal#decimal-cases">Inspect the test cases <i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>
            <Link href="/lib/decimal#doc/goported.com%2Fdecimal/sym-Decimal.Div">Read the Go API <i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>
          </div>
        </section>
      </div>

      <section className="story-assistant">
        <h2>The site assistant</h2>
        <div>
          <p>{assistant ? (
            <>The <Link href="/ask">Go assistant</Link> searches the API index and can retrieve
              runnable projects. Check its citations against the source before using an answer.</>
          ) : (
            <>This deployment uses <Link href="/ask">documentation search</Link>. It finds
              packages and symbols directly in the documentation index.</>
          )}</p>
          <p>To use GoPorted in your own AI client, connect to <code>{GO_MCP}/mcp</code> over Streamable HTTP.
            The <Link href="/developers#mcp">MCP server</Link> lets your client search documentation, find examples and check module versions.</p>
          <details>
            <summary>What can the optional AI assistant access?</summary>
            <p>When a deployment sets <code>CHAT_MODEL</code>, the assistant can cite API entries,
              retrieve examples and look up <Link href="/security">recorded security findings</Link>.
              Those records describe affected versions and any documented fixes.</p>
            <p>Code execution in chat requires <code>CHAT_SANDBOX_ENABLED</code>. With that option enabled,
              the assistant can test a snippet in a temporary sandbox and report its output and exit code.
              Each conversation has limits on runs, time and output size.</p>
          </details>
        </div>
      </section>
    </section>
  );
}
