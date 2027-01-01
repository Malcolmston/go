package rsccompile

import (
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/evanw/esbuild/pkg/api"
)

// Compilation is a validated collection of browser modules and static client
// assets. Compile performs transformations before Write modifies the output.
type Compilation struct {
	Result Result
	files  []clientOutput
}
type clientOutput struct {
	rel    string
	source string
	data   []byte
}

// Compile discovers client references and compiles all local client modules,
// including dependencies without a "use client" directive. Every source gets
// its own ESM output; no npm dependency is bundled into those outputs.
func Compile(root, prefix string) (Compilation, error) {
	var compiled Compilation
	var err error
	root, err = filepath.Abs(root)
	if err != nil {
		return compiled, err
	}
	compiled.Result, err = Scan(root, prefix)
	if err != nil {
		return compiled, err
	}
	if _, err := os.Stat(root); os.IsNotExist(err) {
		return compiled, nil
	}
	seen := map[string]string{}
	exported := map[string][]string{}
	err = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			switch d.Name() {
			case "node_modules", ".git", "dist", ".react":
				return filepath.SkipDir
			}
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 {
			return fmt.Errorf("rsccompile: client symlink %s is unsupported", path)
		}
		if d.Name() == ".gitkeep" || strings.HasSuffix(strings.ToLower(path), ".d.ts") {
			return nil
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		output := clientOutput{rel: rel, source: path}
		if clientSource(rel) {
			output.rel = clientOutputRel(rel)
		}
		key := strings.ToLower(output.rel)
		if prior, exists := seen[key]; exists {
			return fmt.Errorf("rsccompile: %s and %s emit the same browser path %s", prior, rel, output.rel)
		}
		seen[key] = rel
		if clientSource(rel) {
			data, exports, err := transformClient(root, path, output.rel)
			if err != nil {
				return err
			}
			output.source = ""
			output.data = data
			exported[path] = exports
		}
		compiled.files = append(compiled.files, output)
		return nil
	})
	if err != nil {
		return Compilation{}, err
	}
	// esbuild's real runtime export metadata excludes TypeScript-only names
	// and recognizes multiline declarations beyond the lexical scanner.
	for i := range compiled.Result.Modules {
		m := &compiled.Result.Modules[i]
		m.Exports = exported[m.Path]
		if len(m.Exports) == 0 {
			compiled.Result.Warnings = append(compiled.Result.Warnings, fmt.Sprintf("%s has no statically named runtime client exports", m.Rel))
		}
	}
	sort.Strings(compiled.Result.Warnings)
	return compiled, nil
}

// Write copies validated outputs into the generated client asset directory.
func (c Compilation) Write(dst string) error {
	for _, f := range c.files {
		path := filepath.Join(dst, filepath.FromSlash(f.rel))
		if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
			return err
		}
		if f.source == "" {
			if err := os.WriteFile(path, f.data, 0644); err != nil {
				return err
			}
			continue
		}
		if err := copyClientAsset(f.source, path); err != nil {
			return err
		}
	}
	return nil
}

func copyClientAsset(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	_, copyErr := io.Copy(out, in)
	closeErr := out.Close()
	if copyErr != nil {
		return copyErr
	}
	return closeErr
}

func transformClient(root, path, rel string) ([]byte, []string, error) {
	result := api.Build(api.BuildOptions{
		AbsWorkingDir: root,
		EntryPoints:   []string{path},
		Outfile:       filepath.Join(root, ".reactcli-output", filepath.FromSlash(rel)),
		Bundle:        true, Write: false, Metafile: true,
		Format: api.FormatESModule, Platform: api.PlatformBrowser, Target: api.ES2022,
		JSX: api.JSXAutomatic, JSXImportSource: "react",
		TreeShaking: api.TreeShakingFalse, LogLevel: api.LogLevelSilent,
		Plugins: []api.Plugin{{Name: "external-browser-modules", Setup: func(b api.PluginBuild) {
			b.OnResolve(api.OnResolveOptions{Filter: ".*"}, func(a api.OnResolveArgs) (api.OnResolveResult, error) {
				if a.Kind == api.ResolveEntryPoint {
					return api.OnResolveResult{}, nil
				}
				if a.Kind == api.ResolveJSRequireCall || a.Kind == api.ResolveJSRequireResolve {
					return api.OnResolveResult{}, fmt.Errorf("CommonJS require of %q is unsupported in browser ESM; use import", a.Path)
				}
				if !strings.HasPrefix(a.Path, "./") && !strings.HasPrefix(a.Path, "../") {
					// Bare specifiers and absolute browser URLs resolve in
					// the import map/browser; esbuild must not bundle React.
					return api.OnResolveResult{Path: a.Path, External: true}, nil
				}
				source, err := resolveClientSource(root, filepath.Dir(path), a.Path)
				if err != nil {
					return api.OnResolveResult{}, err
				}
				emitted, err := filepath.Rel(root, source)
				if err != nil {
					return api.OnResolveResult{}, err
				}
				emitted = clientOutputRel(filepath.ToSlash(emitted))
				from := filepath.Dir(filepath.FromSlash(rel))
				target, err := filepath.Rel(from, filepath.FromSlash(emitted))
				if err != nil {
					return api.OnResolveResult{}, err
				}
				target = filepath.ToSlash(target)
				if !strings.HasPrefix(target, ".") {
					target = "./" + target
				}
				return api.OnResolveResult{Path: target, External: true}, nil
			})
		}}},
	})
	if len(result.Errors) > 0 {
		messages := api.FormatMessages(result.Errors, api.FormatMessagesOptions{Kind: api.ErrorMessage})
		return nil, nil, fmt.Errorf("rsccompile: %s: %s", rel, strings.TrimSpace(strings.Join(messages, "\n")))
	}
	if len(result.OutputFiles) != 1 {
		return nil, nil, fmt.Errorf("rsccompile: expected one JS output for %s", rel)
	}
	var metadata struct {
		Outputs map[string]struct{ Exports []string }
	}
	if err := json.Unmarshal([]byte(result.Metafile), &metadata); err != nil {
		return nil, nil, err
	}
	var exports []string
	for _, out := range metadata.Outputs {
		exports = append(exports, out.Exports...)
	}
	sort.Strings(exports)
	return result.OutputFiles[0].Contents, exports, nil
}

// Resolve an import to a local source file; the emitted reference is rewritten
// to the corresponding .js/.mjs path rather than importing raw TS/JSX.
func resolveClientSource(root, from, spec string) (string, error) {
	base := filepath.Clean(filepath.Join(from, filepath.FromSlash(spec)))
	rel, err := filepath.Rel(root, base)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("relative import %q leaves the client directory", spec)
	}
	candidates := []string{base}
	exts := []string{".js", ".mjs", ".jsx", ".ts", ".tsx"}
	if ext := strings.ToLower(filepath.Ext(base)); ext == "" {
		for _, ext := range exts {
			candidates = append(candidates, base+ext)
		}
		for _, ext := range exts {
			candidates = append(candidates, filepath.Join(base, "index"+ext))
		}
	} else if ext == ".js" {
		// TypeScript commonly imports the emitted .js specifier.
		for _, ext := range []string{".ts", ".tsx", ".jsx"} {
			candidates = append(candidates, strings.TrimSuffix(base, filepath.Ext(base))+ext)
		}
	}
	for _, candidate := range candidates {
		if !clientSource(candidate) {
			continue
		}
		rel, err := filepath.Rel(root, candidate)
		if err != nil {
			continue
		}
		skipped := false
		for _, segment := range strings.Split(rel, string(filepath.Separator)) {
			switch segment {
			case "node_modules", ".git", "dist", ".react":
				skipped = true
			}
		}
		if skipped {
			continue
		}
		info, err := os.Lstat(candidate)
		if err == nil && info.Mode().IsRegular() {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("cannot resolve relative client module %q (only local JS/MJS/JSX/TS/TSX modules are supported)", spec)
}
