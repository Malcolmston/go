package cli

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"

	"github.com/spf13/cobra"
	"goported.com/reactcli/internal/project"
	"goported.com/reactcli/internal/ui"
)

func newPreviewCommand() *cobra.Command {
	var host string
	var port int
	cmd := &cobra.Command{
		Use:   "preview",
		Short: "Serve an existing production build without rebuilding",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			m, err := requireProject()
			if err != nil {
				return err
			}
			return runPreview(cmd.Context(), m, host, port)
		},
	}
	cmd.Flags().StringVar(&host, "host", "localhost", "interface to bind")
	cmd.Flags().IntVarP(&port, "port", "p", 4173, "port to serve on")
	return cmd
}

// previewHandler checks the built entry before serving, so a missing build
// gives the user an actionable error instead of a directory listing or 404.
func previewHandler(m *project.Manifest) (http.Handler, error) {
	index := filepath.Join(m.OutDir(), "index.html")
	info, err := os.Stat(index)
	if err != nil || !info.Mode().IsRegular() {
		return nil, fmt.Errorf("no built index.html in %s; run reactcli build first", m.Out)
	}
	return staticFiles(m), nil
}

// staticFiles serves the exact configured Flight payload as text/x-component
// when it is a regular file. Ordinary static responses retain Go's MIME types.
func staticFiles(m *project.Manifest) http.Handler {
	files := http.FileServer(http.Dir(m.OutDir()))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if m.Client != "" && m.RSCPath != "" && r.URL.Path == m.RSCPath &&
			path.Clean(r.URL.Path) == r.URL.Path && strings.HasPrefix(r.URL.Path, "/") {
			f := filepath.Join(m.OutDir(), filepath.FromSlash(strings.TrimPrefix(r.URL.Path, "/")))
			if info, err := os.Lstat(f); err == nil && info.Mode().IsRegular() {
				w.Header().Set("Content-Type", "text/x-component")
			}
		}
		files.ServeHTTP(w, r)
	})
}

func runPreview(ctx context.Context, m *project.Manifest, host string, port int) error {
	handler, err := previewHandler(m)
	if err != nil {
		return err
	}
	addr := net.JoinHostPort(host, fmt.Sprint(port))
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		return fmt.Errorf("cannot listen on %s: %w", addr, err)
	}
	defer listener.Close()
	server := &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second}
	result := make(chan error, 1)
	go func() { result <- server.Serve(listener) }()
	printer.Success("previewing %s at %s", ui.File(m.Out), ui.Accent(fmt.Sprintf("http://%s/", listener.Addr())))
	printer.Note("serving existing output — ctrl-c to stop")
	select {
	case err := <-result:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		err := server.Shutdown(shutdown)
		if err != nil {
			_ = server.Close()
		}
		return err
	}
}
