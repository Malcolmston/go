package glob

import (
	"errors"
	"github.com/malcolmston/minimatch"
	"io/fs"
	"os"
	"sort"
	"strings"
)

type Options struct{ Dot, NoDir, NoCase bool }

func Glob(root, pattern string, o Options) ([]string, error) {
	return GlobFS(os.DirFS(root), pattern, o)
}
func GlobFS(root fs.FS, pattern string, o Options) ([]string, error) {
	if strings.HasPrefix(pattern, "/") {
		return nil, errors.New("absolute patterns not supported")
	}
	for _, s := range strings.Split(pattern, "/") {
		if s == ".." {
			return nil, errors.New("parent traversal not supported")
		}
	}
	pattern = strings.TrimPrefix(pattern, "./")
	out := make([]string, 0)
	err := fs.WalkDir(root, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if p == "." {
			return nil
		}
		if o.NoDir && d.IsDir() {
			return nil
		}
		if minimatch.Match(p, pattern, minimatch.Options{Dot: o.Dot, NoCase: o.NoCase, NoNegate: true, NoComment: true}) {
			out = append(out, p)
		}
		return nil
	})
	sort.Strings(out)
	return out, err
}
