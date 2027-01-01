package cli

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/malcolmston/reactcli/internal/project"
)

func TestCompileRSCRequiresConfigurationAndPreservesIdenticalBridge(t *testing.T) {
	m := project.New(t.TempDir(), "test")
	if err := compileRSC(m, false); err == nil || !strings.Contains(err.Error(), "reactcli init") {
		t.Fatalf("expected actionable error for unconfigured RSC, got %v", err)
	}
	m.Client, m.RSCPath, m.MountID = "client", "/rsc", "root"
	if err := os.MkdirAll(m.Path(m.Client), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(m.Path("client/Card.js"), []byte("'use client';\nexport function Card() { return null; }\n"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := compileRSC(m, false); err != nil {
		t.Fatal(err)
	}
	path := m.Path("app/rsc_gen.go")
	past := time.Unix(1000000000, 0)
	if err := os.Chtimes(path, past, past); err != nil {
		t.Fatal(err)
	}
	if err := compileRSC(m, false); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if !info.ModTime().Equal(past) {
		t.Fatalf("identical bridge was rewritten: %v", info.ModTime())
	}
}
