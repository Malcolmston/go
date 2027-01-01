# API deviations from CONTRACTS.md § 3 (jq)

Every signature in the contract is implemented exactly as written:

```go
func Compile(program string) (*Query, error)
func Eval(program string, input any) ([]any, error)
type Query struct{ /* ... */ }
func (q *Query) Run(input any) ([]any, error)
func (q *Query) RunFunc(input any, fn func(any) error) error
func (q *Query) WithVariables(vars map[string]any) *Query
func Unmarshal(data []byte) (any, error)
func Marshal(v any) ([]byte, error)
type CompileError struct{ Program string; Offset int; Msg string }
type RuntimeError struct{ Msg string }
```

The following are **additions**, not changes. Nothing in the contract was
renamed, removed, or given a different signature.

## Additions

| Symbol | Why |
| --- | --- |
| `DefaultMaxSteps`, `DefaultMaxDepth` | The contract requires a guard against runaway programs (`repeat`, `recurse`). These name the default budgets. |
| `(*Query).WithMaxSteps(int64) *Query` | Lets a caller raise, lower, or disable (`<= 0`) the step budget for a single query. |
| `MustCompile(program string) *Query` | Panicking constructor for package-level variables holding known-good programs. |
| `(*Query).String() string` | Returns the program text; useful in error messages and tests. |
| `(*RuntimeError).Value() (any, bool)` | Returns the raw jq value carried by `error/1`, which `Msg` alone cannot represent (e.g. `error({code: 42})`). `RuntimeError` also carries unexported fields; keyed composite literals such as `jq.RuntimeError{Msg: "x"}` still compile. |
| `(*CompileError).Is`, `(*CompileError).Unwrap`, `(*RuntimeError).Is`, `(*RuntimeError).Unwrap` | Required by the family rule that errors be usable with `errors.Is`. |
| Sentinels `ErrCompile`, `ErrSyntax`, `ErrUndefined`, `ErrRuntime`, `ErrType`, `ErrStepLimit`, `ErrBreak` | Same rule. |

## Behavioural notes

- **Bounded evaluation.** A `Query` stops with `ErrStepLimit` after
  `DefaultMaxSteps` evaluation steps or `DefaultMaxDepth` levels of nesting.
  The limit is not catchable by the program's own `try`/`catch`. Callers who
  want no budget can use `WithMaxSteps(0)` and stop from `RunFunc`.
- **Undefined names.** A reference to an undefined function, variable, or label
  is reported as a `*CompileError` (matching `ErrCompile`), but it surfaces when
  the query runs rather than from `Compile`, because `WithVariables` may still
  supply a `$name` after compilation.
- **Object key order** is not preserved: values are `map[string]any`, keys are
  marshalled sorted, and `keys_unsorted` is therefore identical to `keys`. The
  contract explicitly allows this.
- **Number literals** are `float64` throughout. jq 1.7 preserves the original
  text of numbers that pass through a program unchanged; this port does not.
- **Strict JSON input.** `Unmarshal` rejects the non-standard `nan`, `NaN`, and
  `Infinity` literals that jq's own parser accepts.
- **Regular expressions** are RE2 (`regexp`), so backreferences and lookaround
  are unsupported. This is the documented parity gap named in the contract.
- **Not implemented:** modules (`import`, `include`, `modulemeta`), the
  streaming builtins (`fromstream`, `truncate_stream`), and jq 1.8's
  value-depth limits (`Path too deep`, `Comparison too deep`, ...).
