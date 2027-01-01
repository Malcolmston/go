package cli

import (
	"bytes"
	"fmt"
	"go/ast"
	"go/build"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strings"

	"github.com/spf13/cobra"

	"goported.com/reactcli/internal/project"
	"goported.com/reactcli/internal/rsccompile"
	"goported.com/reactcli/internal/scaffold"
	"goported.com/reactcli/internal/ui"
)

func newRSCCommand() *cobra.Command {
	return &cobra.Command{
		Use:   "rsc",
		Short: "Compile client components into Go references and a browser entry",
		Long: `Compile client components into Go references and a browser entry.

Scans the client directory for modules marked "use client", then writes two
files that have to agree about them:

  <entry package>/rsc_gen.go   Go declarations the server references them by
  <out>/rsc/entry.js           the browser module that loads and mounts them

Both are generated, so renaming a component cannot leave a stale string behind —
the failure mode this replaces is a blank component at runtime with no build
error anywhere.

This runs automatically as part of ` + "`reactcli build`" + ` and ` + "`reactcli dev`" + `.`,
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			m, err := requireProject()
			if err != nil {
				return err
			}
			printer.Banner("compiling client components")
			if err := compileRSC(m, true); err != nil {
				return err
			}
			printer.Blank()
			return nil
		},
	}
}

// checkRSCNameCollisions catches generated bridge names that would collide
// with existing package-level declarations before it overwrites rsc_gen.go.
func checkRSCNameCollisions(dir, generated string, exports []rsccompile.Export) error {
	names := map[string]string{
		"ClientHead": "RSC bridge", "RSCPath": "RSC bridge", "MountID": "RSC bridge",
	}
	for _, e := range exports {
		source := e.Module.Rel + ":" + e.Name
		if other, ok := names[e.GoName]; ok {
			return fmt.Errorf("RSC name %q from %s conflicts with %s; rename the client export", e.GoName, source, other)
		}
		names[e.GoName] = source
	}
	entries, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	check := func(name, filename string) error {
		if source, ok := names[name]; ok {
			return fmt.Errorf("RSC name %q from %s conflicts with %s; rename the client export or Go declaration", name, source, filename)
		}
		return nil
	}
	for _, entry := range entries {
		filename := entry.Name()
		if entry.IsDir() || filename == generated || !strings.HasSuffix(filename, ".go") || strings.HasSuffix(filename, "_test.go") {
			continue
		}
		match, err := build.Default.MatchFile(dir, filename)
		if err != nil {
			return err
		}
		if !match {
			continue
		}
		f, err := parser.ParseFile(token.NewFileSet(), filepath.Join(dir, filename), nil, parser.SkipObjectResolution)
		if err != nil {
			return err
		}
		for _, decl := range f.Decls {
			switch d := decl.(type) {
			case *ast.FuncDecl:
				if d.Recv == nil {
					if err := check(d.Name.Name, filename); err != nil {
						return err
					}
				}
			case *ast.GenDecl:
				for _, spec := range d.Specs {
					switch v := spec.(type) {
					case *ast.ValueSpec:
						for _, name := range v.Names {
							if err := check(name.Name, filename); err != nil {
								return err
							}
						}
					case *ast.TypeSpec:
						if err := check(v.Name.Name, filename); err != nil {
							return err
						}
					}
				}
			}
		}
	}
	return nil
}

// compileRSC scans for client components and regenerates the bridge.
//
// verbose distinguishes an explicit `reactcli rsc` from the silent pass that a
// build makes: a build should not narrate work the user did not ask about, but
// it must still fail on a real problem.
func compileRSC(m *project.Manifest, verbose bool) error {
	if m.Client == "" {
		return fmt.Errorf("RSC is not configured; run reactcli init first")
	}
	clientDir := m.Path(m.Client)

	compiled, err := rsccompile.Compile(clientDir, "/"+m.Client)
	if err != nil {
		return err
	}

	result := compiled.Result
	for _, w := range result.Warnings {
		printer.Warn("%s", w)
	}

	opts := rsccompile.Options{
		Package:  filepath.Base(m.Path(m.Entry)),
		RSCPath:  m.RSCPath,
		MountID:  m.MountID,
		EntryURL: "/rsc/entry.js",
	}
	if opts.Package == "." || opts.Package == string(filepath.Separator) {
		opts.Package = "app"
	}

	exports := result.Exports()

	// The generated Go file lives beside the components that reference it. The
	// app package is the convention the scaffold sets up; a project that moved
	// it says so in the manifest.
	goPath := m.Path(filepath.Join("app", "rsc_gen.go"))
	opts.Package = "app"

	if err := checkRSCNameCollisions(filepath.Dir(goPath), filepath.Base(goPath), exports); err != nil {
		return err
	}
	source, err := rsccompile.GenerateGo(exports, opts)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(goPath), 0o755); err != nil {
		return err
	}
	if previous, err := os.ReadFile(goPath); err != nil || !bytes.Equal(previous, []byte(source)) {
		if err := os.WriteFile(goPath, []byte(source), 0o644); err != nil {
			return err
		}
	}

	entry, err := rsccompile.GenerateEntry(opts)
	if err != nil {
		return err
	}
	entryPath := filepath.Join(m.OutDir(), "rsc", "entry.js")
	if err := os.MkdirAll(filepath.Dir(entryPath), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(entryPath, []byte(entry), 0o644); err != nil {
		return err
	}

	// Compile leaves ES modules and their import-map specifiers intact. All
	// syntax/import checks ran before touching the generated bridge files.
	if err := compiled.Write(filepath.Join(m.OutDir(), m.Client)); err != nil {
		return fmt.Errorf("writing client components: %w", err)
	}

	if verbose {
		if len(exports) == 0 {
			printer.Note("no client components found in %s", ui.File(m.Client))
		}
		for _, e := range exports {
			printer.Success("%s %s %s", ui.Accent(e.GoName), ui.Dim("←"), ui.File(e.Module.Rel))
		}
		printer.Success("wrote %s", ui.File("app/rsc_gen.go"))
		printer.Success("wrote %s", ui.File(filepath.Join(m.Out, "rsc", "entry.js")))
	}
	return nil
}

func newInitCommand() *cobra.Command {
	var force bool

	cmd := &cobra.Command{
		Use:   "init",
		Short: "Add React Server Components to this project",
		Long: `Add React Server Components to this project.

Where ` + "`reactcli new`" + ` creates a project that renders static HTML, this wires up the
interactive half: the browser loads a real React runtime, fetches the tree your
Go code renders, and mounts it — so client components keep their state and their
event handlers while everything else stays server-rendered Go.

It creates a client directory with a working component, records the RSC settings
in react.json, and runs the compiler once. An unedited static scaffold is
automatically converted. Customized app.go and main.go are never overwritten;
the command prints wiring instructions for those projects. Nothing is downloaded and no
JavaScript toolchain is required: client components are plain ES modules and
React is loaded from an ES module host.`,
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			m, err := requireProject()
			if err != nil {
				return err
			}

			printer.Banner("adding server components to " + ui.Accent(m.Name))

			var upgrade *scaffold.StaticUpgrade
			if m.Client == "" && m.Entry == "." && m.RSCPath == "" && m.MountID == "" {
				upgrade, err = scaffold.PlanStaticUpgrade(m.Root(), m.Name)
				if err != nil {
					return err
				}
			}

			if m.Client == "" {
				m.Client = "client"
			}
			if m.RSCPath == "" {
				if upgrade != nil {
					m.RSCPath = scaffold.StaticRSCPath
				} else {
					m.RSCPath = "/rsc"
				}
			}
			if m.MountID == "" {
				m.MountID = "root"
			}
			if err := m.Save(); err != nil {
				return err
			}
			printer.Success("recorded RSC settings in %s", ui.File(project.ManifestName))

			sample := m.Path(filepath.Join(m.Client, "ClientCounter.js"))
			if _, err := os.Stat(sample); os.IsNotExist(err) || force {
				if err := os.MkdirAll(filepath.Dir(sample), 0o755); err != nil {
					return err
				}
				if err := os.WriteFile(sample, []byte(scaffold.SampleClientComponent), 0o644); err != nil {
					return err
				}
				printer.Success("created %s", ui.File(filepath.Join(m.Client, "ClientCounter.js")))
			} else {
				printer.Note("%s already exists; leaving it alone",
					ui.File(filepath.Join(m.Client, "ClientCounter.js")))
			}

			if err := compileRSC(m, true); err != nil {
				return err
			}

			printer.Blank()
			if upgrade != nil {
				if err := upgrade.Apply(); err != nil {
					return err
				}
				printer.Success("wired the original static scaffold for interactive RSC")
				printer.NextSteps("go mod tidy", "reactcli build", "reactcli preview")
				return nil
			}
			printer.Step("wire it up (existing application code left untouched):")
			printer.Note("1. serve the payload:  rsc.Render(w, tree)  with Content-Type: text/x-component")
			printer.Note("2. add to <head>:      react.Frag(app.ClientHead()...)")
			printer.Note("3. add to <body>:      react.H(\"div\", react.Props{\"id\": app.MountID})")
			printer.Note("4. render a component: app.ClientCounter.El(react.Props{\"start\": 0})")
			printer.NextSteps("reactcli dev")
			return nil
		},
	}

	cmd.Flags().BoolVar(&force, "force", false, "overwrite the sample client component if it exists")
	return cmd
}
