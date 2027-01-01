package cli

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"goported.com/reactcli/internal/project"
)

const ownedBuildMarker = ".reactcli-build"
const ownedBuildContents = "reactcli generated output v1\n"

// runBuild renders a complete candidate into a separate staging directory.
// The previous successful output stays in place on render, asset, integration
// or cancellation failure. Publishing uses directory renames with rollback;
// readers may observe a very short gap during the two portable renames.
func runBuild(ctx context.Context, m *project.Manifest) error {
	if err := m.Validate(); err != nil {
		return err
	}
	stateDir := m.Path(".react")
	if info, err := os.Lstat(stateDir); err == nil {
		if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("%s is not a regular project state directory", stateDir)
		}
	} else if !os.IsNotExist(err) {
		return err
	}
	if err := os.MkdirAll(stateDir, 0o755); err != nil {
		return err
	}
	lockPath := filepath.Join(stateDir, "build.lock")
	lock, err := os.OpenFile(lockPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		if os.IsExist(err) {
			return fmt.Errorf("another build owns %s; if no build is running, remove the stale lock", lockPath)
		}
		return err
	}
	defer os.Remove(lockPath)
	if err = lock.Close(); err != nil {
		return err
	}
	stage, err := os.MkdirTemp(stateDir, "build-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	if err := os.Chmod(stage, 0o755); err != nil {
		return err
	}
	staged := *m
	staged.Out, err = filepath.Rel(m.Root(), stage)
	if err != nil {
		return err
	}
	staged.Integrations = make(map[string]project.Integration, len(m.Integrations))
	for name, entry := range m.Integrations {
		if entry.Output != "" {
			rel, err := filepath.Rel(m.OutDir(), m.Path(entry.Output))
			if err != nil {
				return err
			}
			entry.Output = filepath.ToSlash(filepath.Join(staged.Out, rel))
		}
		staged.Integrations[name] = entry
	}
	if err := runBuildInto(ctx, &staged); err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	info, err := os.Lstat(filepath.Join(stage, "index.html"))
	if err != nil || !info.Mode().IsRegular() {
		return fmt.Errorf("build did not produce a regular index.html in the requested output")
	}
	if err := os.WriteFile(filepath.Join(stage, ownedBuildMarker), []byte(ownedBuildContents), 0o644); err != nil {
		return err
	}
	if err := m.Validate(); err != nil {
		return err
	}
	return publishBuild(m.OutDir(), stage, stateDir)
}

func isOwnedBuild(dir string) bool {
	path := filepath.Join(dir, ownedBuildMarker)
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() != int64(len(ownedBuildContents)) {
		return false
	}
	b, err := os.ReadFile(path)
	return err == nil && string(b) == ownedBuildContents
}

// publishBuild does not delete an output directory the CLI cannot identify as
// its own. Existing pre-transactional builds are preserved as an explicit
// backup (rather than silently deleting files a user may have placed there).
func publishBuild(out, stage, stateDir string) error {
	if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
		return err
	}
	info, err := os.Lstat(out)
	if os.IsNotExist(err) {
		return os.Rename(stage, out)
	}
	if err != nil {
		return err
	}
	if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return fmt.Errorf("output %s is not a regular directory", out)
	}
	owned := isOwnedBuild(out)
	if !owned {
		// A misspelled output path must not move source trees, even into a
		// retained backup. Existing old-style built HTML can be adopted.
		err := filepath.WalkDir(out, func(name string, d os.DirEntry, walkErr error) error {
			if walkErr != nil {
				return walkErr
			}
			base := strings.ToLower(d.Name())
			if base == ".git" || base == "go.mod" || base == "go.sum" ||
				base == project.ManifestName || strings.HasSuffix(base, ".go") {
				return fmt.Errorf("refusing to replace unmarked output containing project source: %s", name)
			}
			return nil
		})
		if err != nil {
			return err
		}
	}
	backupDir, err := os.MkdirTemp(stateDir, "previous-build-")
	if err != nil {
		return err
	}
	backup := filepath.Join(backupDir, "output")
	if err := os.Rename(out, backup); err != nil {
		_ = os.Remove(backupDir)
		return err
	}
	if err := os.Rename(stage, out); err != nil {
		if restore := os.Rename(backup, out); restore != nil {
			return fmt.Errorf("publish failed: %v; restore failed: %v; previous output at %s", err, restore, backup)
		}
		_ = os.Remove(backupDir)
		return err
	}
	if owned {
		if err := os.RemoveAll(backupDir); err != nil {
			printer.Warn("published build; could not remove previous output at %s", backupDir)
		}
	} else {
		printer.Note("preserved previous unmarked output at %s", backup)
	}
	return nil
}
