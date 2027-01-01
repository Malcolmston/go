package mitt

import "sync"

type ID uint64
type Handler func(event string, value any)
type subscription struct {
	id ID
	fn Handler
}
type Bus struct {
	mu     sync.Mutex
	next   ID
	events map[string][]subscription
}

func New() *Bus { return &Bus{events: make(map[string][]subscription)} }
func (b *Bus) On(event string, fn Handler) ID {
	if fn == nil {
		return 0
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.events == nil {
		b.events = make(map[string][]subscription)
	}
	b.next++
	b.events[event] = append(b.events[event], subscription{b.next, fn})
	return b.next
}
func (b *Bus) Off(event string, id ID) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	a := b.events[event]
	for i, s := range a {
		if s.id == id {
			copy(a[i:], a[i+1:])
			a[len(a)-1] = subscription{}
			b.events[event] = a[:len(a)-1]
			return true
		}
	}
	return false
}
func (b *Bus) RemoveAll(event string) { b.mu.Lock(); defer b.mu.Unlock(); delete(b.events, event) }
func (b *Bus) Clear()                 { b.mu.Lock(); defer b.mu.Unlock(); b.events = make(map[string][]subscription) }
func (b *Bus) Count(event string) int { b.mu.Lock(); defer b.mu.Unlock(); return len(b.events[event]) }
func (b *Bus) Emit(event string, value any) {
	b.mu.Lock()
	a := append([]subscription(nil), b.events[event]...)
	b.mu.Unlock()
	for _, s := range a {
		s.fn(event, value)
	}
	b.mu.Lock()
	wild := append([]subscription(nil), b.events["*"]...)
	b.mu.Unlock()
	for _, s := range wild {
		s.fn(event, value)
	}
}
