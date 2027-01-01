package react

import (
	"context"
	"fmt"
	"io"
	"reflect"
	"sync"
)

// SSRStream is an all-ready, cancellable server render with backpressure. It
// implements io.ReadCloser, or can pipe its output into an io.Writer. Choose one
// consumer, and close or abort a stream that will not be fully consumed.
//
// Unlike React's Fizz shell mode, this subset waits for all Suspense resources
// before emitting HTML. Completed boundaries use React 19's comments, but
// there are no fallback-patch scripts, client hydration, or resumable streams.
// See STREAMING-SSR.md for the precise contract.
type SSRStream struct {
	ctx           context.Context
	cancel        context.CancelCauseFunc
	reader        *io.PipeReader
	writer        *io.PipeWriter
	ready, done   chan struct{}
	readyOnce     sync.Once
	mu            sync.Mutex
	readyErr, err error
}

// RenderToReadableStream begins a server render. Read blocks until all
// Suspense resources have settled, then receives HTML as it is serialized.
// A canceled context, a rendering error, or Abort is delivered to the reader.
func RenderToReadableStream(ctx context.Context, node Node) *SSRStream {
	return newSSRStream(ctx, node)
}

// RenderToPipeableStream begins the same all-ready server render for callers
// who want to provide an io.Writer through Pipe rather than pull bytes with
// Read. It does not close the destination writer.
func RenderToPipeableStream(ctx context.Context, node Node) *SSRStream {
	return newSSRStream(ctx, node)
}

func newSSRStream(parent context.Context, node Node) *SSRStream {
	ctx, cancel := context.WithCancelCause(parent)
	pr, pw := io.Pipe()
	s := &SSRStream{
		ctx: ctx, cancel: cancel, reader: pr, writer: pw,
		ready: make(chan struct{}), done: make(chan struct{}),
	}
	// Closing the pipe releases a producer blocked on backpressure and a
	// consumer blocked on Read, even if the worker is inside user code.
	stop := context.AfterFunc(ctx, func() {
		err := context.Cause(ctx)
		s.markReady(err)
		_ = pw.CloseWithError(err)
	})
	go s.run(node, stop)
	return s
}

// AllReady closes when every component/Suspense resource has settled, or when
// an earlier error/cancellation makes it impossible to become ready. Inspect
// WaitReady for the outcome. Serialization and destination errors can still
// occur after readiness; they are reported by Read/Pipe and Err.
func (s *SSRStream) AllReady() <-chan struct{} { return s.ready }

// WaitReady waits for the all-ready result (not for the bytes to be consumed).
func (s *SSRStream) WaitReady() error {
	<-s.ready
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.readyErr
}

// Done closes after the renderer has released its tree. A normal stream must
// be consumed (or closed) for Done to close, because the pipe is backpressured.
func (s *SSRStream) Done() <-chan struct{} { return s.done }

// Err returns the terminal result after Done, or nil while it is still
// running. WaitReady and Read/Pipe report errors at their respective stages.
func (s *SSRStream) Err() error {
	select {
	case <-s.done:
	default:
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.err
}

// Read implements io.Reader.
func (s *SSRStream) Read(p []byte) (int, error) { return s.reader.Read(p) }

// Pipe copies the stream to dst and returns the source or destination error.
// A destination error also aborts the render, preserving that error as cause.
// Arbitrary destination Write methods must cooperate with cancellation; Go
// cannot interrupt a caller-provided Write that blocks forever.
func (s *SSRStream) Pipe(dst io.Writer) error {
	if dst == nil {
		err := fmt.Errorf("react: SSR stream destination is nil")
		s.Abort(err)
		return err
	}
	_, err := io.Copy(dst, s.reader)
	if err != nil {
		s.Abort(err)
	}
	return err
}

// Abort cancels pending Suspense waits and wakes blocked stream I/O. A nil
// reason means context.Canceled. It is safe to call repeatedly.
func (s *SSRStream) Abort(reason error) {
	s.cancel(reason)
}

// Close abandons an unread or partially read stream, releasing backpressure.
func (s *SSRStream) Close() error {
	s.Abort(io.ErrClosedPipe)
	return s.reader.Close()
}

func (s *SSRStream) markReady(err error) {
	s.readyOnce.Do(func() {
		s.mu.Lock()
		s.readyErr = err
		s.mu.Unlock()
		close(s.ready)
	})
}

func (s *SSRStream) run(node Node, stop func() bool) {
	var err error
	defer func() {
		if p := recover(); p != nil {
			err = ssrPanicError(p)
		}
		if cause := context.Cause(s.ctx); cause != nil {
			err = cause
		}
		s.markReady(err)
		s.mu.Lock()
		s.err = err
		s.mu.Unlock()
		// Stop the cancellation callback before releasing the derived context
		// so that a successful producer closes its pipe with EOF, not Cancelled.
		stop()
		_ = s.writer.CloseWithError(err)
		close(s.done)
		s.cancel(nil)
	}()

	// Own this root's flush for its lifetime: only this worker can reconcile.
	// Client-style setters may mark it dirty, but never start another flush
	// while the immutable tree is being serialized to a backpressured pipe.
	root := &Root{serverStream: true, flushing: true}
	root.container = &fiber{typ: fragmentTag{}, props: Props{}, root: root}
	defer root.Unmount()

	immediateRetries := 0
	for {
		if err = context.Cause(s.ctx); err != nil {
			return
		}
		var signals []<-chan struct{}
		signals, err = streamRenderPass(root, node)
		if err != nil {
			return
		}
		if len(signals) == 0 {
			break
		}
		// Repeatedly suspending on already-closed channels is a malformed
		// resource, not useful work. Bound this spin just like render updates.
		alreadyReady := false
		for _, ch := range signals {
			if ch != nil && suspenseReady(ch) {
				alreadyReady = true
				break
			}
		}
		if alreadyReady {
			immediateRetries++
		} else {
			immediateRetries = 0
		}
		if immediateRetries >= maxRenderPasses {
			err = fmt.Errorf("react: server stream repeatedly suspended on settled resources")
			return
		}
		if err = streamWait(s.ctx, signals); err != nil {
			return
		}
	}
	if err = context.Cause(s.ctx); err != nil {
		return
	}
	s.markReady(nil)
	err = streamEmit(s.writer, root.tree())
}

// streamRenderPass uses the same reconciliation, hooks and context as a Root,
// but skips the commit-effect phase (server rendering does not run effects).
// Unlike the client scheduler, the stream owns every retry, so a suspended
// root or boundary cannot leave a goroutine waiting after request abortion.
func streamRenderPass(root *Root, node Node) (pending []<-chan struct{}, err error) {
	renderMu.Lock()
	defer renderMu.Unlock()
	defer func() {
		if p := recover(); p != nil {
			if sig, ok := p.(SuspendSignal); ok {
				// A suspended root has no shell yet. Discard this partial
				// tree and retry from the root when the resource resolves.
				boundaryDropChildren(root.container)
				pending = []<-chan struct{}{sig.Ready}
			} else {
				err = ssrPanicError(p)
			}
		}
	}()
	for pass := 0; ; pass++ {
		root.mu.Lock()
		root.dirty = false
		root.mu.Unlock()
		root.renderPass(node)
		root.mu.Lock()
		root.pendingEffects = nil
		dirty := root.dirty
		root.mu.Unlock()
		if !dirty {
			break
		}
		if pass+1 >= maxRenderPasses {
			return nil, fmt.Errorf("react: too many re-renders (%d passes without settling)", maxRenderPasses)
		}
	}
	walk(root.tree(), func(f *fiber) {
		if _, ok := f.typ.(suspenseTag); !ok {
			return
		}
		if st, ok := f.state.(*suspenseState); ok && st.pending {
			pending = append(pending, st.ready)
			// A pending boundary might sit beneath Memo; mark its ancestors
			// before the next pass, just as a client wakeup would.
			f.markNeedsRender()
		}
	})
	return pending, nil
}

// streamWait parks only the stream worker; reflect.Select supports multiple
// boundary signals without a helper goroutine for every awaited resource.
func streamWait(ctx context.Context, pending []<-chan struct{}) error {
	cases := []reflect.SelectCase{{Dir: reflect.SelectRecv, Chan: reflect.ValueOf(ctx.Done())}}
	seen := make(map[<-chan struct{}]bool)
	for _, ch := range pending {
		if ch == nil || seen[ch] {
			continue
		}
		seen[ch] = true
		cases = append(cases, reflect.SelectCase{Dir: reflect.SelectRecv, Chan: reflect.ValueOf(ch)})
	}
	chosen, _, _ := reflect.Select(cases)
	if chosen == 0 || ctx.Err() != nil {
		return context.Cause(ctx)
	}
	return nil
}

func streamEmit(w io.Writer, tree *fiber) error {
	e := &ssrEmitter{w: w, streamCompleted: true}
	document := false
	walk(tree, func(f *fiber) {
		if tag, ok := f.typ.(string); ok && tag == "html" && ssrHoistDocumentLevel(f) {
			document = true
		}
	})
	if document {
		out, err := ssrHoistRender(e, tree)
		if err != nil {
			return err
		}
		if _, err = io.WriteString(w, "<!DOCTYPE html>"); err != nil {
			return err
		}
		_, err = io.WriteString(w, out)
		return err
	}
	return ssrHoistRenderToWriter(e, w, tree)
}
