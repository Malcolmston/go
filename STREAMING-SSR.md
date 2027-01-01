# All-ready server streams (React 19 subset)

The Go port now has both pull and writer-based streaming entry points:

```go
stream := react.RenderToReadableStream(ctx, app)
defer stream.Close()
if err := stream.WaitReady(); err != nil {
    return err
}
html, err := io.ReadAll(stream)
```

```go
stream := react.RenderToPipeableStream(request.Context(), app)
defer stream.Close()
if err := stream.WaitReady(); err != nil {
    // The tree could not finish. No bytes have been sent.
    return err
}
return stream.Pipe(responseWriter)
```

The two constructors return a `*SSRStream`: a Go `io.ReadCloser` with a
`Pipe(io.Writer) error` method. Choose one consumer. Rendering starts on its own
goroutine; reading or piping waits for every Suspense resource to settle.
A failed or canceled render is not reported as successful.

## Lifecycle

- `AllReady()` closes when render work has settled, or a preparation failure
  makes that impossible. `WaitReady()` reports its error. Unlike the JavaScript
  Promise, no shell is sent early.
- After readiness non-hoistable HTML is serialized directly into an
  unbuffered `io.Pipe`; the consumer controls backpressure. Trees requiring
  React 19 document/resource hoisting retain the existing document buffer.
  Full HTML documents include the streaming doctype.
- `Read` and `Pipe` deliver serialization and I/O errors as well as render
  failures; a serialization error may follow partial bytes. `Pipe` does not
  close the destination. A writer failure aborts an unfinished stream.
  `Done()` closes after the renderer tears down its tree, and `Err()` then
  reports the terminal rendering result.
- `Abort(reason)`, request-context cancellation, or closing an unread stream
  release internal resource waits and blocked pipe I/O. They do not interrupt
  arbitrary Go functions or a destination writer blocked in user code; callers
  own cancellation of their producers (for example, a resource should receive
  the request context).
- During server streaming, commit effects are discarded. Render-phase state
  updates can settle; Suspense retries belong to the stream and do not leave
  background client retry goroutines waiting after cancellation.

## Upstream compatibility and explicit limits

For ReactDOMServer 19.2.7's all-ready mode, the stream reproduces ordinary
markup, adjacent text separators, completed Suspense boundary comments
(`<!--$-->` / `<!--/$-->`), nested delayed boundaries, direct async roots,
document doctype and ordinary resource hoisting. The live test compares both
actual upstream APIs with the Go stream's bytes and checks server effects and
top-level error behavior:

```sh
# Install the exact original in a separate disposable directory.
mkdir oracle && cd oracle
npm install --save-exact react@19.2.7 react-dom@19.2.7
cd ..
REACT_SSR_ORACLE_DIR="$PWD/oracle" go test -run TestSSRStreamReact19Live .
```

This is **not** React's full Fizz stream: no early shell, out-of-order fallback
replacement, bootstrap scripts, selective hydration, hydration consumption,
prerender/resume or browser/client transport. Abort closes with its reason
instead of emitting React's client-recovery script. Error boundaries otherwise
retain the Go runtime's behavior. Existing `RenderToWriter`, `RenderToString`
and `RenderToStaticMarkup` remain unchanged. This is a server-output subset,
not a promise that React can hydrate the emitted markup.
