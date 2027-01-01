# fastmcp

[![Go Test](https://github.com/Malcolmston/fastmcp/actions/workflows/go-test.yml/badge.svg)](https://github.com/Malcolmston/fastmcp/actions/workflows/go-test.yml)
[![Go Lint](https://github.com/Malcolmston/fastmcp/actions/workflows/go-lint.yml/badge.svg)](https://github.com/Malcolmston/fastmcp/actions/workflows/go-lint.yml)
[![Go Vuln](https://github.com/Malcolmston/fastmcp/actions/workflows/go-vuln.yml/badge.svg)](https://github.com/Malcolmston/fastmcp/actions/workflows/go-vuln.yml)
[![Go Reference](https://pkg.go.dev/badge/github.com/malcolmston/fastmcp.svg)](https://pkg.go.dev/goported.com/fastmcp)
[![Go Report Card](https://goreportcard.com/badge/goported.com/fastmcp)](https://goreportcard.com/report/goported.com/fastmcp)
[![Go Version](https://img.shields.io/github/go-mod/go-version/Malcolmston/fastmcp)](go.mod)
[![Release](https://img.shields.io/github/v/release/Malcolmston/fastmcp?sort=semver)](https://github.com/Malcolmston/fastmcp/releases)
[![Last Commit](https://img.shields.io/github/last-commit/Malcolmston/fastmcp)](https://github.com/Malcolmston/fastmcp/commits)
[![Code Size](https://img.shields.io/github/languages/code-size/Malcolmston/fastmcp)](https://github.com/Malcolmston/fastmcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Docs](https://img.shields.io/badge/docs-vercel-2f9bff)](https://go-malcolms-projects-18e573c3.vercel.app/lib/fastmcp)

A from-scratch, standard-library-only Go framework for building Model Context Protocol (MCP) servers — an idiomatic Go port of Python's [FastMCP](https://github.com/jlowin/fastmcp).

## Installation

```sh
go get goported.com/fastmcp
```

## Quick start

Create a server, register an `add` tool, and serve it over stdio (the default transport):

```go
package main

import (
	"context"
	"log"

	"goported.com/fastmcp"
)

// AddArgs are the tool arguments. Field tags drive the reflected JSON schema.
type AddArgs struct {
	A int `json:"a" jsonschema:"description=the first addend"`
	B int `json:"b" jsonschema:"description=the second addend"`
}

func main() {
	s := fastmcp.New("demo", fastmcp.WithVersion("1.0.0"))

	s.Tool("add", "Add two integers together",
		func(ctx context.Context, args AddArgs) (any, error) {
			return args.A + args.B, nil
		})

	if err := s.Run(context.Background()); err != nil {
		log.Fatal(err)
	}
}
```

The server speaks newline-delimited JSON-RPC on stdin/stdout. Send it an
`initialize`, then call the tool:

```
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"add","arguments":{"a":2,"b":3}}}
{"jsonrpc":"2.0","id":2,"result":{"content":[{"type":"text","text":"5"}]}}
```

## Features

- **JSON-RPC 2.0** — a complete implementation of the wire protocol, including
  batch requests and notifications.
- **MCP protocol** — capability negotiation (`initialize`), discovery, and
  invocation for the full server surface.
- **Tools, resources & prompts** — register plain Go functions as callable
  tools, URI-addressable resources (and parameterized resource templates), and
  reusable prompt templates.
- **stdio + HTTP transports** — run over stdin/stdout or the MCP Streamable
  HTTP transport (POST for messages, GET/SSE for the server-to-client channel).
  The stdio transport is fully bidirectional.
- **MCP client** — a companion [`client`](client) package connects to any MCP
  server over stdio (attached streams or a spawned subprocess) or Streamable
  HTTP: `Initialize`, `ListTools`, `CallTool`, `ListResources`,
  `ListResourceTemplates`, `ReadResource`, `ListPrompts`, `GetPrompt`,
  `SetLoggingLevel`, `Ping`, and more.
- **Progress notifications** — handlers report incremental progress with
  `Context.Progress`, correlated with the caller's progress token.
- **List-changed & subscriptions** — broadcast `notifications/*/list_changed`
  with `NotifyToolsChanged` / `NotifyResourcesChanged` / `NotifyPromptsChanged`,
  and deliver `notifications/resources/updated` to `resources/subscribe`rs via
  `NotifyResourceUpdated`.
- **Client-controlled logging** — handlers emit `notifications/message` records
  with `Context.Log` (and `Debug`/`Info`/`Warning`/`Error`); a client narrows
  the stream with `logging/setLevel` and records below its chosen severity are
  dropped. `Context.LogLevel` / `Context.LogEnabled` expose the active
  threshold.
- **Completion** — answer `completion/complete` for prompt arguments and
  resource-template variables with a registerable callback.
- **Structured tool output** — `ToolWithOutput` reflects an output schema from
  the handler's return type and emits `structuredContent` alongside text.
- **Binary & image resources** — `BinaryResource` serves base64 `blob`
  contents, not just text.
- **Sampling & roots** — over a bidirectional transport, `Context.CreateMessage`
  asks the client to sample a completion and `Context.ListRoots` queries the
  client's roots.
- **Reflection-based schemas** — a tool's JSON input schema is generated from
  its Go argument struct via reflection and `json` / `jsonschema` struct tags,
  so you never hand-write schemas.
- **Zero dependencies** — pure Go standard library; nothing to audit but the
  toolchain.

## Registering capabilities

```go
s := fastmcp.New("example-server", fastmcp.WithVersion("1.0.0"))

// A tool with a reflected struct schema.
s.Tool("add", "Add two integers", func(ctx context.Context, a AddArgs) (any, error) {
	return a.A + a.B, nil
})

// A static resource.
s.Resource("greeting://hello", "greeting", "A friendly greeting", "text/plain",
	func(ctx context.Context) (string, error) {
		return "Hello, world!", nil
	})

// A prompt template.
s.Prompt("code_review", "Review a code snippet",
	func(ctx context.Context, args map[string]string) ([]fastmcp.PromptMessage, error) {
		return []fastmcp.PromptMessage{
			fastmcp.NewUserMessage("Please review this code."),
		}, nil
	})
```

See [`examples/main.go`](examples/main.go) for a complete server exposing a
tool, a resource, a resource template, and a prompt.

## Transports

Every registered server can be served over either transport without changing
your capability code.

### stdio (default)

```go
// Serve over os.Stdin / os.Stdout, blocking until EOF or ctx cancellation.
s.Run(ctx)

// Or serve over any reader/writer pair.
s.ServeStdio(ctx, in, out)
```

### Streamable HTTP

```go
// Obtain an http.Handler and mount it wherever you like.
http.Handle("/mcp", s.HTTPHandler())

// Or use the convenience listener.
s.ServeHTTP(":8080")
```

`POST` carries a single JSON-RPC message or a batch array and returns an
`application/json` response (notifications get `202 Accepted`). `GET` opens a
`text/event-stream` (SSE) channel for server-initiated messages, including
list-changed and resource-updated notifications.

## Client

The [`client`](client) package talks to any MCP server. Connect over stdio
(attach to a reader/writer pair or spawn a subprocess) or Streamable HTTP:

```go
import "goported.com/fastmcp/client"

// Spawn a server process and talk to it over its stdio.
c, err := client.NewCommand(ctx, "./my-mcp-server", nil)
if err != nil {
	log.Fatal(err)
}
defer c.Close()

if _, err := c.Initialize(ctx); err != nil {
	log.Fatal(err)
}

tools, _ := c.ListTools(ctx)
res, _ := c.CallTool(ctx, "add", map[string]any{"a": 2, "b": 3})
fmt.Println(res.Content[0].Text) // "5"
```

Over the bidirectional stdio transport the client answers the server's
`sampling/createMessage` and `roots/list` requests via
`client.WithSamplingHandler` and `client.WithRoots` / `client.WithRootsHandler`,
and receives server notifications through `client.WithNotificationHandler`.

## Framework subpackages

Around the root server and `client` sit eight framework subpackages that mirror
Python FastMCP 2.x. Each is standard-library-only, imports only the root
`fastmcp` package (and at most one sibling), and carries full godoc, tests and
runnable examples. Import the ones you need:

```go
import (
    "goported.com/fastmcp"
    "goported.com/fastmcp/auth"
    "goported.com/fastmcp/middleware"
)
```

- **`auth`** — token-based authentication. A small `TokenVerifier` turns a
  bearer token into a validated `AccessToken` (subject, scopes, expiry); ships
  `StaticTokenVerifier` and a `JWTVerifier` (HS256 + RS256 via local keys or a
  remote JWKS). `BearerMiddleware`/`Protect` guard a server and
  `ProtectedResourceMetadata` serves the RFC 9728 discovery document.
- **`middleware`** — a server-side middleware pipeline (`Middleware`, `Chain`,
  `Handler`, `Dispatcher`) with built-ins for logging, timing, rate limiting,
  panic recovery, error mapping and metrics.
- **`proxy`** — `New` builds a server that transparently forwards every request
  to a backend MCP server reached through a `client.Client`, discovering its
  tools, resources, resource templates and prompts at construction.
- **`openapi`** — `FromOpenAPI` generates a server from an OpenAPI 3 document,
  one tool per operation, with a handler that performs the real HTTP call.
- **`mount`** — `Import`/`Mount` compose several servers behind one parent
  (mirrors `import_server` and `mount`).
- **`transport`** — `InMemory` wires a `client.Client` directly to a server
  in-process, with no sockets, subprocess or network (the Go analogue of
  `FastMCPTransport`).
- **`elicit`** — server-side elicitation: a handler asks the client to collect
  structured input mid-request, with `SchemaFromStruct` deriving the schema.
- **`contrib`** — optional batteries: a bulk tool caller, retry/timeout wrappers
  and an `MCPMixin` helper.

## Documentation

- Full API reference on [pkg.go.dev](https://pkg.go.dev/goported.com/fastmcp).
- Docs site: <https://go-malcolms-projects-18e573c3.vercel.app/lib/fastmcp>.

## License

MIT
