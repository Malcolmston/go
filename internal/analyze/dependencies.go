package analyze

import (
	"fmt"
	"go/ast"
	"go/token"
	"sort"
)

// hookBindings names hook results whose identity is stable or whose inclusion
// in an effect dependency list is specifically discouraged (Effect Events).
type hookBinding uint8

const (
	stableHookBinding hookBinding = iota + 1
	effectEventBinding
)

type dependencyAnalysis struct {
	file    *ast.File
	fa      *fileAnalysis
	stable  map[*ast.Object]hookBinding
	globals map[*ast.Object]bool
}

func (fa *fileAnalysis) checkDependencies(file *ast.File) {
	d := dependencyAnalysis{file: file, fa: fa, stable: map[*ast.Object]hookBinding{}, globals: map[*ast.Object]bool{}}
	for _, obj := range file.Scope.Objects {
		d.globals[obj] = true
	}
	ast.Inspect(file, func(n ast.Node) bool {
		switch x := n.(type) {
		case *ast.AssignStmt:
			if x.Tok == token.DEFINE {
				d.record(x.Lhs, x.Rhs)
			}
		case *ast.ValueSpec:
			names := make([]ast.Expr, len(x.Names))
			for i, id := range x.Names {
				names[i] = id
			}
			d.record(names, x.Values)
		}
		return true
	})
	ast.Inspect(file, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		d.checkCall(call)
		return true
	})
	// A direct call of an Effect Event in the same function's render body is
	// rejected by React. A nested callback may run later, so do not infer its
	// runtime schedule from syntax.
	ast.Inspect(file, func(n ast.Node) bool {
		switch node := n.(type) {
		case *ast.FuncDecl:
			if node.Body != nil {
				d.checkRenderEventCalls(node.Body, node.Pos())
			}
		case *ast.FuncLit:
			d.checkRenderEventCalls(node.Body, node.Pos())
		}
		return true
	})
}

func (d *dependencyAnalysis) record(names, values []ast.Expr) {
	if len(values) != 1 {
		return
	}
	name, ok := d.fa.reactCall(values[0])
	if !ok {
		return
	}
	index, kind := 0, stableHookBinding
	switch name {
	case "UseState", "UseReducer", "UseTransition", "UseActionState", "UseFormState":
		index = 1
	case "UseRef", "UseId":
	case "UseEffectEvent":
		kind = effectEventBinding
	default:
		return
	}
	if index >= len(names) {
		return
	}
	id, ok := names[index].(*ast.Ident)
	if ok && id.Obj != nil && id.Name != "_" {
		d.stable[id.Obj] = kind
	}
}

func dependencyIndexes(hook string) (callback, deps int, ok bool) {
	switch hook {
	case "UseEffect", "UseEffectFn", "UseLayoutEffect", "UseLayoutEffectFn", "UseInsertionEffect", "UseMemo", "UseCallback":
		return 0, 1, true
	case "UseImperativeHandle":
		return 1, 2, true
	default:
		return 0, 0, false
	}
}

func usedObjects(node ast.Node) map[*ast.Object]*ast.Ident {
	objects := map[*ast.Object]*ast.Ident{}
	ast.Inspect(node, func(n ast.Node) bool {
		if id, ok := n.(*ast.Ident); ok && id.Obj != nil {
			if _, seen := objects[id.Obj]; !seen {
				objects[id.Obj] = id
			}
		}
		return true
	})
	return objects
}

func (d *dependencyAnalysis) checkCall(call *ast.CallExpr) {
	hook, ok := d.fa.reactCall(call)
	if !ok {
		return
	}
	callbackIndex, depsIndex, ok := dependencyIndexes(hook)
	if !ok || len(call.Args) <= depsIndex {
		return
	}
	callback, ok := call.Args[callbackIndex].(*ast.FuncLit)
	if !ok {
		return
	}
	// Nil deps are deliberately rerun every commit; named/dynamic slice
	// values are not statically knowable. Check only explicit literals.
	deps, ok := call.Args[depsIndex].(*ast.CompositeLit)
	if !ok {
		return
	}
	if _, ok := deps.Type.(*ast.ArrayType); !ok {
		return
	}
	listed := usedObjects(deps)
	for obj, id := range listed {
		if d.stable[obj] == effectEventBinding {
			d.fa.report(id.Pos(), Warning, "effect-event-dependency",
				fmt.Sprintf("%s is an Effect Event and should not be in %s dependencies", id.Name, hook),
				"Remove the Effect Event from the dependency list; it reads the latest committed values.")
		}
	}
	captured := usedObjects(callback.Body)
	missing := make([]*ast.Ident, 0)
	for obj, id := range captured {
		if obj.Kind != ast.Var || d.globals[obj] || d.stable[obj] != 0 {
			continue
		}
		if obj.Pos() >= callback.Pos() && obj.Pos() < callback.End() {
			continue
		}
		if _, ok := listed[obj]; ok {
			continue
		}
		missing = append(missing, id)
	}
	sort.Slice(missing, func(i, j int) bool { return missing[i].Pos() < missing[j].Pos() })
	for _, id := range missing {
		d.fa.report(id.Pos(), Warning, "missing-dependency",
			fmt.Sprintf("%s captures %q but its explicit dependency list does not mention that binding", hook, id.Name),
			fmt.Sprintf("Include %s or the relevant derived value in dependencies, or restructure the effect; use nil dependencies only when rerunning on every commit is intended.", id.Name))
	}
}

func (d *dependencyAnalysis) checkRenderEventCalls(body *ast.BlockStmt, ownerStart token.Pos) {
	ast.Inspect(body, func(n ast.Node) bool {
		if _, ok := n.(*ast.FuncLit); ok {
			return false
		}
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		id, ok := call.Fun.(*ast.Ident)
		if !ok || id.Obj == nil || d.stable[id.Obj] != effectEventBinding {
			return true
		}
		if id.Obj.Pos() >= ownerStart && id.Obj.Pos() < body.End() {
			d.fa.report(call.Pos(), Error, "effect-event-render",
				fmt.Sprintf("Effect Event %s is invoked directly in the function that created it", id.Name),
				"Call Effect Events from an effect, not during component rendering.")
		}
		return true
	})
}
