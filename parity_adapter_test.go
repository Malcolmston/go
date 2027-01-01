package graphql

import (
	"encoding/json"
	"os/exec"
)

const libraryName = "graphql"
const upstreamName = "graphql@16.11.0"
const upstreamEcosystem = "node"

func oracleCommand() *exec.Cmd { return exec.Command("node", "parity/oracle.mjs") }
func executeCase(c parityCase) (any, error) {
	var in struct {
		Schema string
		Query  string
		Data   map[string]any
	}
	if err := json.Unmarshal(c.Input, &in); err != nil {
		return nil, err
	}
	schema, err := BuildSchema(in.Schema)
	if err != nil {
		return nil, err
	}
	return Execute(schema, in.Query, in.Data), nil
}
func parityError(err error) string { return err.Error() }
