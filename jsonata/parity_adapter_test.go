package jsonata

import (
	"encoding/json"
	"os/exec"
)

const libraryName = "jsonata"
const upstreamName = "jsonata@2.1.0"
const upstreamEcosystem = "node"

func oracleCommand() *exec.Cmd { return exec.Command("node", "parity/oracle.mjs") }
func executeCase(c parityCase) (any, error) {
	var in struct {
		Expression string
		Data       any
	}
	if err := json.Unmarshal(c.Input, &in); err != nil {
		return nil, err
	}
	return Evaluate(in.Expression, in.Data)
}
func parityError(err error) string {
	if e, ok := err.(*Error); ok {
		return e.Code
	}
	return err.Error()
}
