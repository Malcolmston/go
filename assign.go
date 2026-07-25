package jq

// collectPaths evaluates n in path-tracking mode and reports every path it
// denotes.
func (ev *evaluator) collectPaths(n node, in any, e *env, emit func([]any) error) error {
	ev.pathMode++
	defer func() { ev.pathMode-- }()
	return ev.eval(n, val{v: in, path: []any{}, ok: true}, e, func(x val) error {
		if !x.ok {
			return typeErrf("Invalid path expression with result %s", truncDump(x.v))
		}
		return emit(x.path)
	})
}

// evalAssign implements "=", "|=" and the arithmetic update operators. All of
// them collect the left-hand side's paths against the original input and then
// rewrite those locations.
func (ev *evaluator) evalAssign(t *assignNode, in val, e *env, emit func(val) error) error {
	if t.op == "=" {
		return ev.eval(t.rhs, in, e, func(r val) error {
			cur := in.v
			err := ev.collectPaths(t.lhs, in.v, e, func(p []any) error {
				nv, err := setPath(cur, p, r.v)
				if err != nil {
					return err
				}
				cur = nv
				return nil
			})
			if err != nil {
				return err
			}
			return emit(plain(cur))
		})
	}

	// update produces the replacement for the old value at a location. The
	// update filter itself is not a path expression, so path-mode diagnostics
	// are suspended while it runs.
	update := func(old any) (any, bool, error) {
		saved := ev.pathMode
		ev.pathMode = 0
		defer func() { ev.pathMode = saved }()
		if t.op == "|=" {
			var out any
			got := false
			err := ev.eval(t.rhs, plain(old), e, func(u val) error {
				out = u.v
				got = true
				return errStopIteration
			})
			if err != nil && err != errStopIteration {
				return nil, false, err
			}
			return out, got, nil
		}
		var rv any
		got := false
		err := ev.eval(t.rhs, in, e, func(u val) error {
			rv = u.v
			got = true
			return errStopIteration
		})
		if err != nil && err != errStopIteration {
			return nil, false, err
		}
		if !got {
			return nil, false, nil
		}
		if t.op == "//=" {
			if truthy(old) {
				return old, true, nil
			}
			return rv, true, nil
		}
		nv, err := binop(t.op[:1], old, rv)
		if err != nil {
			return nil, false, err
		}
		return nv, true, nil
	}

	cur := in.v
	var deleted [][]any
	err := ev.collectPaths(t.lhs, in.v, e, func(p []any) error {
		old, err := getPath(cur, p)
		if err != nil {
			return err
		}
		nv, got, err := update(old)
		if err != nil {
			return err
		}
		if !got {
			// An update filter that produces no output deletes the location.
			// jq defers every such deletion to a single delpaths at the end so
			// that earlier deletions do not shift later paths.
			deleted = append(deleted, p)
			return nil
		}
		cur, err = setPath(cur, p, nv)
		return err
	})
	if err != nil {
		return err
	}
	if len(deleted) > 0 {
		cur, err = delPaths(cur, deleted)
		if err != nil {
			return err
		}
	}
	return emit(plain(cur))
}
