package react

import (
	"reflect"
	"sync/atomic"
)

// effectEventCell keeps the latest committed callback, shared by function
// values returned from different renders of the same hook call.
type effectEventCell[F any] struct {
	committed atomic.Pointer[F]
}

// UseEffectEvent is React 19's useEffectEvent. It returns a function of the
// same Go type as fn, including variadic functions and multiple return values.
// Call it from an effect (or an asynchronous callback installed by an effect)
// to observe the latest committed state and props without restarting the effect
// when those values change.
//
// The hook returns a new function value on each render; do not include it
// in reactive dependency lists or pass it through props. An earlier returned
// function delegates to the latest committed implementation of the same hook.
// It panics if called during rendering or before its first commit. Since Go
// renders are globally serialized, the render-time check conservatively
// rejects calls from other goroutines while a component body is executing.
// The runtime cannot enforce React's lint-only restrictions on use sites.
//
// F must be a non-nil function. Go has no constraint encompassing all function
// signatures, so the type is checked at runtime.
func UseEffectEvent[F any](fn F) F {
	v := reflect.ValueOf(fn)
	if !v.IsValid() || v.Kind() != reflect.Func || v.IsNil() {
		panic("react: UseEffectEvent requires a non-nil function")
	}

	h, first := nextHook("effect-event")
	var cell *effectEventCell[F]
	if first {
		cell = &effectEventCell[F]{}
		h.value = cell
	} else {
		var ok bool
		cell, ok = h.value.(*effectEventCell[F])
		if !ok {
			panic("react: UseEffectEvent function type changed between renders")
		}
	}

	// Updating during render would let previously installed subscriptions
	// observe an implementation that has never committed (e.g. on suspension).
	enqueueCommitEffect(h, func() func() {
		cell.committed.Store(&fn)
		return nil
	}, eventPhase)

	// Reflect makes the public API accept the full set of Go function types.
	// MakeFunc passes variadic arguments as a slice, preserving their shape
	// when delegating with CallSlice.
	wrapped := reflect.MakeFunc(v.Type(), func(args []reflect.Value) []reflect.Value {
		if effectEventRendering.Load() {
			panic("react: UseEffectEvent callback cannot be called during rendering")
		}
		committed := cell.committed.Load()
		if committed == nil {
			panic("react: UseEffectEvent callback cannot be called before commit")
		}
		callback := reflect.ValueOf(*committed)
		if callback.Type().IsVariadic() {
			return callback.CallSlice(args)
		}
		return callback.Call(args)
	})
	return wrapped.Interface().(F)
}
