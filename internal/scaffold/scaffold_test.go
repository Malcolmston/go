package scaffold

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestProjectReadmeUsesInstalledCommand(t *testing.T) {
	files, err := Project(Params{Name: "demo", Module: "example.com/demo", ReactVersion: "v0.1.0"})
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range files {
		if f.Path != "README.md" {
			continue
		}
		for _, want := range []string{"reactcli dev", "reactcli build", "reactcli doctor", "reactcli add tailwind"} {
			if !strings.Contains(f.Content, want) {
				t.Errorf("generated README missing %q", want)
			}
		}
		return
	}
	t.Fatal("generated README missing")
}

func TestStaticUpgradeRechecksBeforeReplacing(t *testing.T) {
	dir := t.TempDir()
	files, err := Project(Params{Name: "demo", Module: "example.com/demo", ReactVersion: "v0.1.0"})
	if err != nil {
		t.Fatal(err)
	}
	if err := Write(dir, files); err != nil {
		t.Fatal(err)
	}
	upgrade, err := PlanStaticUpgrade(dir, "demo")
	if err != nil || upgrade == nil {
		t.Fatalf("pristine plan = %v, %v", upgrade, err)
	}
	mainPath := filepath.Join(dir, "main.go")
	original, err := os.ReadFile(mainPath)
	if err != nil {
		t.Fatal(err)
	}
	edited := append(original, []byte("\n// changed after planning\n")...)
	if err := os.WriteFile(mainPath, edited, 0644); err != nil {
		t.Fatal(err)
	}
	if err := upgrade.Apply(); err == nil {
		t.Fatal("overwrote edited main.go")
	}
	got, err := os.ReadFile(mainPath)
	if err != nil || string(got) != string(edited) {
		t.Fatalf("edited main changed: %v", err)
	}
}
