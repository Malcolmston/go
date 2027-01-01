# Reactive dependency diagnostics

`reactcli doctor` checks explicit slice/array dependency literals passed to
inline callbacks for effects, layout/insertion effects, memo/callback hooks
and imperative handles. It reports captured local variables that are absent
from dependencies. Stable state/reducer setters, refs, IDs and Effect Events
are exempt; Effect Events listed in dependencies are warned about, and direct
invocation in the creating render function is an error.

This is a Go source-level diagnostic rather than a port of the JavaScript
eslint-plugin-react-hooks analyzer. It reasons about lexical bindings, not
individual field paths, assignments, dynamic dependency lists, interprocedural
execution or package-wide types. Nil dependencies intentionally mean every
commit, so they are not linted as empty literals. Review warnings in context.
