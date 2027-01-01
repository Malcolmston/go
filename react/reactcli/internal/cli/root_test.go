package cli

import "testing"

func TestInstalledCommandName(t *testing.T) {
	if got := newRootCommand().Name(); got != "reactcli" {
		t.Fatalf("installed command is reactcli, got %q", got)
	}
}

func TestResolveVersion(t *testing.T) {
	for _, tt := range []struct{ stamp, module, want string }{
		{"dev", "v0.1.0", "v0.1.0"},
		{"dev", "(devel)", "dev"},
		{"dev", "", "dev"},
		{"v0.2.0", "v0.1.0", "v0.2.0"},
	} {
		if got := resolveVersion(tt.stamp, tt.module); got != tt.want {
			t.Errorf("resolveVersion(%q, %q) = %q; want %q", tt.stamp, tt.module, got, tt.want)
		}
	}
}
