package morgan

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// overlapWriter detects concurrent Write calls without introducing a data race
// of its own. A normal io.Writer, such as bytes.Buffer, need not be concurrent-safe.
type overlapWriter struct {
	active  atomic.Int32
	overlap atomic.Bool
	writes  atomic.Int32
}

func (w *overlapWriter) Write(p []byte) (int, error) {
	if w.active.Add(1) != 1 {
		w.overlap.Store(true)
	}
	defer w.active.Add(-1)
	time.Sleep(time.Millisecond)
	w.writes.Add(1)
	return len(p), nil
}

func TestStreamWritesSerialized(t *testing.T) {
	const requests = 32
	for _, immediate := range []bool{false, true} {
		t.Run(fmt.Sprintf("immediate=%t", immediate), func(t *testing.T) {
			writer := &overlapWriter{}
			h := New(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusNoContent)
			}), Tiny, Config{Stream: writer, Immediate: immediate})
			var wg sync.WaitGroup
			start := make(chan struct{})
			for i := 0; i < requests; i++ {
				wg.Add(1)
				go func() {
					defer wg.Done()
					<-start
					h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/", nil))
				}()
			}
			close(start)
			wg.Wait()
			if writer.overlap.Load() {
				t.Error("middleware invoked the configured writer concurrently")
			}
			if n := writer.writes.Load(); n != requests {
				t.Errorf("writes = %d, want %d", n, requests)
			}
		})
	}
}
