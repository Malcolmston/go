// Command parity reads cases as JSON and writes normalized outcomes as JSON.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"

	"github.com/malcolmston/go/jsonpatch"
)

type testCase struct {
	Mode            string
	Document        any
	After           any
	Operations      []jsonpatch.Operation
	Invertible      bool
	Mutate          bool
	Pointer         string
	WithoutDocument bool
}

func metadata(item jsonpatch.OperationResult) map[string]any {
	out := make(map[string]any)
	if item.HasRemoved {
		out["removed"] = item.Removed
	}
	if item.Test != nil {
		out["test"] = *item.Test
	}
	if item.Index != nil {
		out["index"] = *item.Index
	}
	return out
}

func failure(err error) map[string]any {
	out := map[string]any{"ok": false}
	var e *jsonpatch.PatchError
	if errors.As(err, &e) {
		out["name"] = e.Name
		out["index"] = e.Index
	} else {
		out["name"] = "GO_ERROR"
		out["message"] = err.Error()
	}
	return out
}

func run(c testCase) map[string]any {
	switch c.Mode {
	case "apply":
		result, err := jsonpatch.ApplyPatch(c.Document, c.Operations, jsonpatch.Options{MutateDocument: c.Mutate})
		if err != nil {
			return failure(err)
		}
		items := make([]map[string]any, 0, len(result.Results))
		for _, item := range result.Results {
			items = append(items, metadata(item))
		}
		return map[string]any{"ok": true, "document": result.NewDocument, "metadata": items, "input": c.Document}
	case "operation":
		result, err := jsonpatch.ApplyOperation(c.Document, c.Operations[0], jsonpatch.Options{MutateDocument: c.Mutate})
		if err != nil {
			return failure(err)
		}
		return map[string]any{"ok": true, "document": result.NewDocument, "metadata": metadata(result), "input": c.Document}
	case "compare":
		patch, err := jsonpatch.Compare(c.Document, c.After, c.Invertible)
		if err != nil {
			return failure(err)
		}
		result, err := jsonpatch.ApplyPatch(c.Document, patch)
		if err != nil {
			return failure(err)
		}
		return map[string]any{"ok": true, "patch": patch, "document": result.NewDocument}
	case "validate":
		var err error
		if c.WithoutDocument {
			err = jsonpatch.Validate(c.Operations)
		} else {
			err = jsonpatch.Validate(c.Operations, c.Document)
		}
		if err != nil {
			return failure(err)
		}
		return map[string]any{"ok": true}
	case "pointer":
		value, err := jsonpatch.GetValueByPointer(c.Document, c.Pointer)
		if err != nil {
			return failure(err)
		}
		return map[string]any{"ok": true, "value": value}
	default:
		return map[string]any{"ok": false, "name": "UNKNOWN_CASE"}
	}
}

func main() {
	var cases []testCase
	d := json.NewDecoder(os.Stdin)
	d.UseNumber()
	if err := d.Decode(&cases); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	results := make([]map[string]any, 0, len(cases))
	for _, c := range cases {
		results = append(results, run(c))
	}
	if err := json.NewEncoder(os.Stdout).Encode(results); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
