package eventemitter3

import "sync"

type ID uint64
type Listener func(...any)
type subscription struct {
	id   ID
	fn   Listener
	once bool
}
type Emitter struct {
	mu     sync.Mutex
	next   ID
	events map[string][]subscription
	order  []string
}

func New() *Emitter { return &Emitter{events: make(map[string][]subscription)} }
func (e *Emitter) add(event string, fn Listener, once bool) ID {
	if fn == nil {
		return 0
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.events == nil {
		e.events = make(map[string][]subscription)
	}
	if len(e.events[event]) == 0 {
		e.order = append(e.order, event)
	}
	e.next++
	e.events[event] = append(e.events[event], subscription{e.next, fn, once})
	return e.next
}
func (e *Emitter) On(event string, fn Listener) ID   { return e.add(event, fn, false) }
func (e *Emitter) Once(event string, fn Listener) ID { return e.add(event, fn, true) }
func (e *Emitter) removeLocked(event string, id ID) bool {
	a := e.events[event]
	for k, v := range a {
		if v.id == id {
			copy(a[k:], a[k+1:])
			a[len(a)-1] = subscription{}
			a = a[:len(a)-1]
			if len(a) == 0 {
				e.removeEventLocked(event)
			} else {
				e.events[event] = a
			}
			return true
		}
	}
	return false
}
func (e *Emitter) removeEventLocked(event string) {
	delete(e.events, event)
	for k, v := range e.order {
		if v == event {
			e.order = append(e.order[:k], e.order[k+1:]...)
			break
		}
	}
}
func (e *Emitter) Off(event string, id ID) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.removeLocked(event, id)
}
func (e *Emitter) RemoveAll(event string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.removeEventLocked(event)
}
func (e *Emitter) Clear() {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.events = make(map[string][]subscription)
	e.order = nil
}
func (e *Emitter) ListenerCount(event string) int {
	e.mu.Lock()
	defer e.mu.Unlock()
	return len(e.events[event])
}
func (e *Emitter) EventNames() []string {
	e.mu.Lock()
	defer e.mu.Unlock()
	return append([]string{}, e.order...)
}
func (e *Emitter) Emit(event string, args ...any) bool {
	e.mu.Lock()
	snapshot := append([]subscription(nil), e.events[event]...)
	e.mu.Unlock()
	for _, v := range snapshot {
		if v.once && !e.Off(event, v.id) {
			continue
		}
		v.fn(args...)
	}
	return len(snapshot) > 0
}
