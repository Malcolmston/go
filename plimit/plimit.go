package plimit

import (
	"errors"
	"sync"
)

type Result struct {
	Value any
	Err   error
}
type task struct {
	fn   func() (any, error)
	done chan Result
}
type Limiter struct {
	mu            sync.Mutex
	limit, active int
	queue         []task
}

func New(limit int) (*Limiter, error) {
	if limit < 1 {
		return nil, errors.New("concurrency must be positive")
	}
	return &Limiter{limit: limit}, nil
}
func (l *Limiter) ActiveCount() int  { l.mu.Lock(); defer l.mu.Unlock(); return l.active }
func (l *Limiter) PendingCount() int { l.mu.Lock(); defer l.mu.Unlock(); return len(l.queue) }
func (l *Limiter) Submit(fn func() (any, error)) <-chan Result {
	done := make(chan Result, 1)
	if fn == nil {
		done <- Result{Err: errors.New("nil task")}
		close(done)
		return done
	}
	l.mu.Lock()
	l.queue = append(l.queue, task{fn, done})
	l.dispatchLocked()
	l.mu.Unlock()
	return done
}
func (l *Limiter) dispatchLocked() {
	for l.active < l.limit && len(l.queue) > 0 {
		t := l.queue[0]
		l.queue[0] = task{}
		l.queue = l.queue[1:]
		l.active++
		go l.run(t)
	}
}
func (l *Limiter) run(t task) {
	v, e := t.fn()
	l.mu.Lock()
	l.active--
	l.dispatchLocked()
	l.mu.Unlock()
	t.done <- Result{v, e}
	close(t.done)
}
