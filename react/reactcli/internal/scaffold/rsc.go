package scaffold

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// StaticRSCPath is the fetch URL and output file used in fresh RSC projects.
const StaticRSCPath = "/rsc/payload.rsc"

const rscMainTemplate = `// Command renders the shell and Flight payload for a static RSC site.
package main

import (
	"flag"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"goported.com/react"
	"goported.com/react/rsc"

	{{printf "%q" (printf "%s/app" .Module)}}
)

func main() {
	out := flag.String("out", "dist", "directory to write the site into")
	flag.Parse()
	if err := build(*out); err != nil {
		fmt.Fprintln(os.Stderr, "render failed:", err)
		os.Exit(1)
	}
}

func build(out string) error {
	html, err := react.RenderToString(react.CreateElement(app.Shell, nil))
	if err != nil {
		return err
	}
	payload, err := rsc.RenderToString(react.CreateElement(app.App, nil))
	if err != nil {
		return err
	}

	// The manifest's rscPath is also a static output filename. Keep it a
	// local .rsc path; for a dynamic API, serve the Flight payload separately.
	u, err := url.ParseRequestURI(app.RSCPath)
	if err != nil || u.IsAbs() || u.Host != "" || u.RawQuery != "" || !strings.HasPrefix(u.Path, "/") {
		return fmt.Errorf("rscPath must be a local absolute URL path: %q", app.RSCPath)
	}
	rel := filepath.FromSlash(strings.TrimPrefix(u.Path, "/"))
	if !filepath.IsLocal(rel) || filepath.Ext(rel) != ".rsc" {
		return fmt.Errorf("static rscPath must name a local .rsc file: %q", app.RSCPath)
	}
	payloadFile := filepath.Join(out, rel)
	if err := os.MkdirAll(filepath.Dir(payloadFile), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(payloadFile, []byte(payload), 0o644); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(out, "index.html"), []byte("<!doctype html>\n"+html+"\n"), 0o644)
}
`

const rscAppTemplate = `package app

import "goported.com/react"

// App is the server-rendered tree sent in the Flight payload. ClientCounter
// is a generated reference to the JavaScript module in client/ClientCounter.js.
var App react.Component = func(props react.Props) react.Node {
	return react.H("main", nil,
		react.H("h1", nil, {{printf "%q" .Name}}),
		react.H("p", nil, "This content is rendered in Go; the counter runs in React in your browser."),
		ClientCounter.El(react.Props{"start": 3},
			react.H("h2", nil, "Interactive counter"),
		),
	)
}

// Shell is the HTML document. Keep its mount element and generated ClientHead
// together so the browser can fetch and mount the Flight payload.
var Shell react.Component = func(props react.Props) react.Node {
	return react.H("html", react.Props{"lang": "en"},
		react.H("head", nil,
			react.H("meta", react.Props{"charSet": "utf-8"}),
			react.H("meta", react.Props{"name": "viewport", "content": "width=device-width, initial-scale=1"}),
			react.H("title", nil, {{printf "%q" .Name}}),
			react.Frag(integrationHead()...),
			react.Frag(ClientHead()...),
		),
		react.H("body", nil,
			react.H("div", react.Props{"id": MountID}, react.H("p", nil, "Loading…")),
			react.H("noscript", nil, "Enable JavaScript to use the interactive counter."),
		),
	)
}
`

const rscReadmeTemplate = `# {{.Name}}

A React Server Components project with server components written in Go and a
real React client counter.

## Develop

` + "```sh" + `
go mod tidy
reactcli dev
reactcli build
reactcli preview
` + "```" + `

The build emits a static HTML shell at dist/index.html, a Flight payload at
dist/rsc/payload.rsc, and browser modules including the generated bridge.
Serve dist/ from a static host (including Vercel); no Go server is required at
runtime. The default browser import map loads version-pinned React ES modules
from an external host, so browser connectivity to that host is required.

Edit app/app.go to change the Go server tree and shell; edit
client/ClientCounter.js to change the interactive React component. The generated
app/rsc_gen.go is rebuilt automatically. No JavaScript toolchain is required
for the plain ES-module scaffold.
`

// StaticUpgrade represents a checked conversion of the CLI's original,
// byte-identical static scaffold. It is never returned for edited components
// or custom projects, even if the project otherwise follows our conventions.
type StaticUpgrade struct {
	dir      string
	original []File
	rewrite  []File
}

// PlanStaticUpgrade recognizes only the original scaffold and prepares its
// RSC counterpart. No files are changed while detecting it.
func PlanStaticUpgrade(dir, name string) (*StaticUpgrade, error) {
	mod, err := os.ReadFile(filepath.Join(dir, "go.mod"))
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var module string
	for _, line := range strings.Split(string(mod), "\n") {
		if fields := strings.Fields(line); len(fields) == 2 && fields[0] == "module" {
			module = fields[1]
			if decoded, err := strconv.Unquote(module); err == nil {
				module = decoded
			}
			break
		}
	}
	if module == "" {
		return nil, nil
	}
	params := Params{Name: name, Module: module}
	// Refuse to write through a symlinked app directory as well as a symlinked
	// file. This is a conversion of our own scaffold, not a generic patcher.
	appDir, err := os.Lstat(filepath.Join(dir, "app"))
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if !appDir.IsDir() || appDir.Mode()&os.ModeSymlink != 0 {
		return nil, nil
	}
	u := &StaticUpgrade{dir: dir}
	for _, spec := range []struct {
		path, before, after string
		optional            bool
	}{
		{"main.go", mainTemplate, rscMainTemplate, false},
		{"app/app.go", appTemplate, rscAppTemplate, false},
		{"README.md", readmeTemplate, rscReadmeTemplate, true},
	} {
		before, err := render(spec.path, spec.before, params)
		if err != nil {
			return nil, err
		}
		full := filepath.Join(dir, filepath.FromSlash(spec.path))
		// A symlink is someone else's file, not a pristine scaffold.
		info, err := os.Lstat(full)
		if os.IsNotExist(err) {
			if spec.optional {
				continue
			}
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		if !info.Mode().IsRegular() {
			if spec.optional {
				continue
			}
			return nil, nil
		}
		body, err := os.ReadFile(full)
		if err != nil {
			return nil, err
		}
		if string(body) != before {
			if spec.optional {
				continue
			}
			return nil, nil
		}
		after, err := render(spec.path, spec.after, params)
		if err != nil {
			return nil, err
		}
		u.original = append(u.original, File{Path: spec.path, Content: before})
		u.rewrite = append(u.rewrite, File{Path: spec.path, Content: after})
	}
	return u, nil
}

// Apply replaces the original template files only if neither has changed
// since the plan was prepared. Customized projects require manual wiring.
func (u *StaticUpgrade) Apply() error {
	for _, file := range u.original {
		full := filepath.Join(u.dir, filepath.FromSlash(file.Path))
		info, err := os.Lstat(full)
		if err != nil || !info.Mode().IsRegular() {
			return fmt.Errorf("refusing to replace %s: file changed", file.Path)
		}
		body, err := os.ReadFile(full)
		if err != nil || string(body) != file.Content {
			return fmt.Errorf("refusing to replace %s: file changed", file.Path)
		}
	}
	for _, file := range u.rewrite {
		if err := os.WriteFile(filepath.Join(u.dir, filepath.FromSlash(file.Path)), []byte(file.Content), 0o644); err != nil {
			return err
		}
	}
	return nil
}
