package main

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestLibrarySubmodulePathsIncludesNestedReactCLI(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, ".gitmodules"), []byte("[submodule \"react\"]\n\tpath = react\n[submodule \"express\"]\n\tpath = express\n"), 0644); err != nil {
		t.Fatal(err)
	}
	paths, err := librarySubmodulePaths(root)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"react", "express", filepath.Join("react", "reactcli")}
	if !reflect.DeepEqual(paths, want) {
		t.Fatalf("got %v, want %v", paths, want)
	}
}

func TestCollectPackagesExcludesNestedGoModules(t *testing.T) {
	root := t.TempDir()
	cli := filepath.Join(root, "reactcli")
	if err := os.MkdirAll(cli, 0755); err != nil {
		t.Fatal(err)
	}
	for path, contents := range map[string]string{
		filepath.Join(root, "react.go"): "package react\nfunc Component() {}\n",
		filepath.Join(cli, "go.mod"):    "module example.com/reactcli\n",
		filepath.Join(cli, "main.go"):   "package main\nfunc Command() {}\n",
	} {
		if err := os.WriteFile(path, []byte(contents), 0644); err != nil {
			t.Fatal(err)
		}
	}
	pkgs, err := collectPackages(root, "example.com/react")
	if err != nil {
		t.Fatal(err)
	}
	if len(pkgs) != 1 || pkgs[0].ImportPath != "example.com/react" {
		t.Fatalf("React docs must exclude nested CLI: %+v", pkgs)
	}
	pkgs, err = collectPackages(cli, "example.com/reactcli")
	if err != nil {
		t.Fatal(err)
	}
	if len(pkgs) != 1 || pkgs[0].ImportPath != "example.com/reactcli" {
		t.Fatalf("CLI docs must keep own module: %+v", pkgs)
	}
}
