package scaffold

import (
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
