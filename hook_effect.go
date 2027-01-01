package react

import "slices"

// This file implements React's three effect hooks: [UseEffect] (passive),
// [UseLayoutEffect] and [UseInsertionEffect], plus the cleanup-free
// conveniences [UseEffectFn] and [UseLayoutEffectFn].
//
// An effect is the port's answer to "do something outside the render", the same
// role it plays in React. A component body must be a pure function of props and
// hook state, because the runtime calls it more than once per visible update
// (see [Component]); anything that touches the world — a subscription, a timer,
// a log line, a channel send — belongs in an effect, which the runtime runs
// once per commit rather than once per render call.
//
// The Go shape differs from JavaScript's in one visible way: React's effect
// callback returns either undefined or a cleanup function, a union Go cannot
// express. The port makes the return explicit — `func() (cleanup func())` —
// and treats a nil return as "no cleanup". Because the overwhelmingly common
// case is an effect with no teardown, and writing `func() func() { …; return
// nil }` for it is pure ceremony, each of the two hooks a caller reaches for
// daily also has an Fn variant taking a plain `func()`.

// The effect hook kinds recorded on the hook slot. nextHook checks the kind on
// every render, so these strings are what turns "a UseEffect moved behind an
// if" into a diagnostic naming both hooks instead of silent state corruption.
const (
	passiveEffectHookKind   = "effect"
	layoutEffectHookKind    = "layout-effect"
	insertionEffectHookKind = "insertion-effect"
)

// UseEffect registers a passive effect: a side effect that runs after the
// commit, once the whole tree for this update is rendered. It is React's
// useEffect.
//
// effect returns its cleanup function, which the runtime runs before the next
// firing of the same effect and once more when the component unmounts.
// Returning nil means "nothing to tear down" — that is the Go spelling of
// React's callback that returns undefined. Use [UseEffectFn] when the effect
// has no cleanup at all.
//
// deps decides when the effect fires again, with React's three-way rule that
// hinges on nil versus empty:
//
//   - deps == nil — no dependency list at all: the effect fires after every
//     commit. This is JavaScript's `useEffect(fn)` with the second argument
//     omitted. In Go the absence of an argument has to be spelled as a nil
//     slice, which is why the nil/empty distinction carries so much weight
//     here and why a caller who means "on mount only" must be careful to write
//     []any{} rather than nil.
//   - deps == []any{} — an empty but non-nil list: the effect fires once, on
//     mount, and its cleanup runs once, on unmount. JavaScript's `[]`.
//   - a non-empty list — the effect fires on mount and again whenever any
//     entry differs from the previous firing, compared with [DepsChanged] and
//     hence [ObjectsEqual], the port's Object.is.
//
// The deps recorded on the hook slot are the ones from the last firing, not
// from the last render, exactly as in React: an effect that is skipped because
// its deps are unchanged leaves the recorded list alone, so a value that
// changes and changes back between two firings correctly does not re-fire it.
//
// The effect body never runs during render. A component that calls a state
// setter from an effect causes a second render pass, which the flush loop
// settles before [NewRoot] or [Root.Render] returns.
func UseEffect(effect func() (cleanup func()), deps []any) {
	if effect == nil {
		panic("react: UseEffect needs a non-nil effect function")
	}

	usePhasedEffect(effect, deps, passiveEffectHookKind, passivePhase)
}

// UseEffectFn is [UseEffect] for the very common effect that has nothing to
// tear down. It exists purely so callers are not forced to write
// `func() func() { …; return nil }` around a one-line body; the deps rules,
// including the nil-versus-empty distinction, are identical.
//
// React needs no such variant because a JavaScript arrow function that returns
// nothing already satisfies the signature.
func UseEffectFn(effect func(), deps []any) {
	if effect == nil {
		panic("react: UseEffectFn needs a non-nil effect function")
	}
	UseEffect(func() func() {
		effect()
		return nil
	}, deps)
}

// UseLayoutEffect registers a layout effect: like [UseEffect] in every way
// except that it runs earlier in the commit — all layout effects in the tree,
// child-first, before any passive effect of the same commit.
//
// In React that ordering exists so a layout effect can measure the DOM after
// mutation but before the browser paints. There is no DOM and no paint here, so
// what the port actually guarantees is the ordering itself: a layout effect
// observes a tree that no passive effect has had a chance to disturb, and a
// state update it makes is still folded into the same flush. Prefer [UseEffect]
// unless that ordering is the point — a layout effect blocks every passive
// effect in the commit behind it.
//
// deps follow exactly the rules documented on [UseEffect]. Use
// [UseLayoutEffectFn] for the cleanup-free case.
func UseLayoutEffect(effect func() (cleanup func()), deps []any) {
	if effect == nil {
		panic("react: UseLayoutEffect needs a non-nil effect function")
	}
	usePhasedEffect(effect, deps, layoutEffectHookKind, layoutPhase)
}

// UseLayoutEffectFn is [UseLayoutEffect] for an effect with no cleanup, the
// same convenience [UseEffectFn] is for [UseEffect].
func UseLayoutEffectFn(effect func(), deps []any) {
	if effect == nil {
		panic("react: UseLayoutEffectFn needs a non-nil effect function")
	}
	UseLayoutEffect(func() func() {
		effect()
		return nil
	}, deps)
}

// UseInsertionEffect registers an insertion effect. Every insertion effect
// runs before any layout effect setup, which in turn runs before any passive
// effect setup. Cleanup and setup for an insertion effect run together during
// the mutation phase, before the same fiber's layout cleanups.
//
// React added this hook for CSS-in-JS libraries. The port has no stylesheet,
// so the hook is offered for API parity and ordering; application code should
// reach for [UseEffect] or [UseLayoutEffect] instead.
//
// deps follow the rules documented on [UseEffect]. There is deliberately no Fn
// variant: an insertion effect that injects something almost always has
// something to remove again, and the missing convenience is a nudge to write
// the cleanup.
func UseInsertionEffect(effect func() (cleanup func()), deps []any) {
	if effect == nil {
		panic("react: UseInsertionEffect needs a non-nil effect function")
	}
	usePhasedEffect(effect, deps, insertionEffectHookKind, insertionPhase)
}

// usePhasedEffect compares with the most recent committed snapshot, rather
// than updating it during render. Abandoned renders must not suppress the
// next successful commit when the dependencies happen to match them.
func usePhasedEffect(effect func() func(), deps []any, kind string, phase effectPhase) {
	h, first := nextHook(kind)
	if !first && !DepsChanged(h.deps, deps) {
		enqueueCommitEffect(h, nil, phase)
		return
	}
	snapshot := slices.Clone(deps)
	enqueueCommitEffect(h, func() func() {
		cleanup := effect()
		h.deps = snapshot
		return cleanup
	}, phase)
}
