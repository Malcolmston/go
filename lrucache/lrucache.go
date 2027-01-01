package lrucache

import (
	"container/list"
	"errors"
	"sync"
)

type entry[K comparable, V any] struct {
	key   K
	value V
}
type Pair[K comparable, V any] struct {
	Key   K
	Value V
}
type Cache[K comparable, V any] struct {
	mu    sync.Mutex
	max   int
	items map[K]*list.Element
	order *list.List
}

func New[K comparable, V any](max int) (*Cache[K, V], error) {
	if max <= 0 {
		return nil, errors.New("max must be positive")
	}
	return &Cache[K, V]{max: max, items: make(map[K]*list.Element), order: list.New()}, nil
}
func (c *Cache[K, V]) Set(k K, v V) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if e, ok := c.items[k]; ok {
		e.Value = entry[K, V]{k, v}
		c.order.MoveToFront(e)
		return
	}
	c.items[k] = c.order.PushFront(entry[K, V]{k, v})
	if c.order.Len() > c.max {
		last := c.order.Back()
		delete(c.items, last.Value.(entry[K, V]).key)
		c.order.Remove(last)
	}
}
func (c *Cache[K, V]) Get(k K) (V, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if e, ok := c.items[k]; ok {
		c.order.MoveToFront(e)
		return e.Value.(entry[K, V]).value, true
	}
	var zero V
	return zero, false
}
func (c *Cache[K, V]) Peek(k K) (V, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if e, ok := c.items[k]; ok {
		return e.Value.(entry[K, V]).value, true
	}
	var zero V
	return zero, false
}
func (c *Cache[K, V]) Has(k K) bool { _, ok := c.Peek(k); return ok }
func (c *Cache[K, V]) Delete(k K) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if e, ok := c.items[k]; ok {
		delete(c.items, k)
		c.order.Remove(e)
		return true
	}
	return false
}
func (c *Cache[K, V]) Clear() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.items = make(map[K]*list.Element)
	c.order.Init()
}
func (c *Cache[K, V]) Len() int { c.mu.Lock(); defer c.mu.Unlock(); return c.order.Len() }
func (c *Cache[K, V]) Entries() []Pair[K, V] {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := make([]Pair[K, V], 0, c.order.Len())
	for e := c.order.Front(); e != nil; e = e.Next() {
		x := e.Value.(entry[K, V])
		out = append(out, Pair[K, V]{x.key, x.value})
	}
	return out
}
func (c *Cache[K, V]) Keys() []K {
	pairs := c.Entries()
	out := make([]K, 0, len(pairs))
	for _, p := range pairs {
		out = append(out, p.Key)
	}
	return out
}
