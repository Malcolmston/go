package quicklru

import (
	"errors"
	"sync"
)

type Cache[K comparable, V any] struct {
	mu           sync.Mutex
	max          int
	current, old map[K]V
}

func New[K comparable, V any](max int) (*Cache[K, V], error) {
	if max < 1 {
		return nil, errors.New("max must be positive")
	}
	return &Cache[K, V]{max: max, current: make(map[K]V), old: make(map[K]V)}, nil
}
func (c *Cache[K, V]) set(k K, v V) {
	if _, ok := c.current[k]; ok {
		c.current[k] = v
		return
	}
	delete(c.old, k)
	c.current[k] = v
	if len(c.current) >= c.max {
		c.old = c.current
		c.current = make(map[K]V)
	}
}
func (c *Cache[K, V]) Set(k K, v V) { c.mu.Lock(); defer c.mu.Unlock(); c.set(k, v) }
func (c *Cache[K, V]) Get(k K) (V, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if v, ok := c.current[k]; ok {
		return v, true
	}
	if v, ok := c.old[k]; ok {
		c.set(k, v)
		return v, true
	}
	var v V
	return v, false
}
func (c *Cache[K, V]) Peek(k K) (V, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if v, ok := c.current[k]; ok {
		return v, true
	}
	v, ok := c.old[k]
	return v, ok
}
func (c *Cache[K, V]) Has(k K) bool { _, ok := c.Peek(k); return ok }
func (c *Cache[K, V]) Delete(k K) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	_, a := c.current[k]
	_, b := c.old[k]
	delete(c.current, k)
	delete(c.old, k)
	return a || b
}
func (c *Cache[K, V]) Clear() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.current = make(map[K]V)
	c.old = make(map[K]V)
}
func (c *Cache[K, V]) Len() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	n := len(c.current) + len(c.old)
	if n > c.max {
		return c.max
	}
	return n
}
