package commander

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"reflect"
	"testing"
)

type parityDefinition struct {
	Name        string             `json:"name"`
	Description string             `json:"description"`
	Action      bool               `json:"action"`
	Options     []parityOption     `json:"options"`
	Arguments   []parityArgument   `json:"arguments"`
	Commands    []parityDefinition `json:"commands"`
}
type parityOption struct {
	Flags       string          `json:"flags"`
	Description string          `json:"description"`
	Required    bool            `json:"required"`
	Default     json.RawMessage `json:"default"`
}
type parityArgument struct {
	Spec        string          `json:"spec"`
	Description string          `json:"description"`
	Default     json.RawMessage `json:"default"`
}
type parityCase struct {
	ID      string   `json:"id"`
	Group   string   `json:"group"`
	Profile string   `json:"profile"`
	Argv    []string `json:"argv"`
}
type paritySuite struct {
	Profiles map[string]parityDefinition `json:"profiles"`
	Cases    []parityCase                `json:"cases"`
}
type parityGroup struct {
	Cases      int `json:"cases"`
	Match      int `json:"match"`
	Mismatch   int `json:"mismatch"`
	Deviations int `json:"deviations"`
}
type paritySummary struct {
	Library       string                  `json:"library"`
	Upstream      string                  `json:"upstream"`
	GoModule      string                  `json:"goModule"`
	Cases         int                     `json:"cases"`
	Match         int                     `json:"match"`
	Mismatch      int                     `json:"mismatch"`
	Deviations    int                     `json:"deviations"`
	ParityPercent float64                 `json:"parityPercent"`
	Groups        map[string]*parityGroup `json:"groups"`
}

func loadSuite(t *testing.T) paritySuite {
	t.Helper()
	data, err := os.ReadFile("parity/cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var suite paritySuite
	if err := json.Unmarshal(data, &suite); err != nil {
		t.Fatal(err)
	}
	return suite
}

func parityDefaults(t *testing.T, value json.RawMessage) []any {
	t.Helper()
	if len(value) == 0 {
		return nil
	}
	var parsed any
	if err := json.Unmarshal(value, &parsed); err != nil {
		t.Fatal(err)
	}
	return []any{parsed}
}

func buildParityCommand(t *testing.T, command *Command, definition parityDefinition) *Command {
	t.Helper()
	command.Description(definition.Description)
	for _, option := range definition.Options {
		defaults := parityDefaults(t, option.Default)
		if option.Required {
			command.RequiredOption(option.Flags, option.Description, defaults...)
		} else {
			command.Option(option.Flags, option.Description, defaults...)
		}
	}
	for _, argument := range definition.Arguments {
		command.Argument(argument.Spec, argument.Description, parityDefaults(t, argument.Default)...)
	}
	for _, child := range definition.Commands {
		buildParityCommand(t, command.Command(child.Name), child)
	}
	if definition.Action || len(definition.Commands) == 0 {
		command.Action(func(*Result) error { return nil })
	}
	return command
}

func actual(t *testing.T, definition parityDefinition, fixture parityCase) map[string]any {
	t.Helper()
	out := map[string]any{"id": fixture.ID, "group": fixture.Group}
	command := buildParityCommand(t, NewCommand(definition.Name), definition)
	got, err := command.Parse(fixture.Argv)
	if err != nil {
		var parseError *ParseError
		if !errors.As(err, &parseError) {
			t.Fatalf("unexpected error type: %v", err)
		}
		details := map[string]any{"code": parseError.Code, "message": parseError.Message}
		if parseError.Output != "" {
			details["output"] = parseError.Output
		}
		out["error"] = details
	} else {
		out["result"] = map[string]any{
			"commandPath": got.CommandPath, "options": got.Options,
			"globalOptions": got.GlobalOptions, "optionsByCommand": got.OptionsByCommand,
			"arguments": got.Arguments, "processedArguments": got.ProcessedArguments,
		}
	}
	// Normalize native Go slices and numbers to JSON semantics.
	data, err := json.Marshal(out)
	if err != nil {
		t.Fatal(err)
	}
	var normalized map[string]any
	if err := json.Unmarshal(data, &normalized); err != nil {
		t.Fatal(err)
	}
	return normalized
}

func compareParity(t *testing.T, upstream []byte, report bool) {
	t.Helper()
	suite := loadSuite(t)
	var reference []map[string]any
	if err := json.Unmarshal(upstream, &reference); err != nil {
		t.Fatal(err)
	}
	if len(reference) != len(suite.Cases) {
		t.Fatalf("upstream returned %d observations for %d cases", len(reference), len(suite.Cases))
	}
	summary := paritySummary{
		Library: "commander", Upstream: "commander@14.0.3", GoModule: "github.com/malcolmston/go/commander",
		Cases: len(suite.Cases), Groups: map[string]*parityGroup{},
	}
	for i, fixture := range suite.Cases {
		group := summary.Groups[fixture.Group]
		if group == nil {
			group = &parityGroup{}
			summary.Groups[fixture.Group] = group
		}
		group.Cases++
		got := actual(t, suite.Profiles[fixture.Profile], fixture)
		want := reference[i]
		if reflect.DeepEqual(got, want) {
			group.Match++
			summary.Match++
		} else {
			group.Mismatch++
			summary.Mismatch++
			gotJSON, _ := json.Marshal(got)
			wantJSON, _ := json.Marshal(want)
			t.Errorf("%s: mismatch\n got: %s\nwant: %s", fixture.ID, gotJSON, wantJSON)
		}
	}
	summary.ParityPercent = 100 * float64(summary.Match) / float64(summary.Cases)
	t.Logf("%d/%d matched pinned upstream (%.2f%%), %d deviations", summary.Match, summary.Cases, summary.ParityPercent, summary.Deviations)
	if report {
		data, err := json.MarshalIndent(summary, "", "  ")
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile("parity.json", append(data, '\n'), 0644); err != nil {
			t.Fatal(err)
		}
	}
}

// TestParityGolden checks the output independently recorded by the live
// reference runner. It does not require Node or a package install.
func TestParityGolden(t *testing.T) {
	data, err := os.ReadFile("parity/upstream.json")
	if err != nil {
		t.Fatal(err)
	}
	compareParity(t, data, false)
}

// TestParityLive compares the same case corpus to the real upstream npm package
// as it executes; enable via COMMANDER_PARITY=1 after npm ci in parity/.
func TestParityLive(t *testing.T) {
	if os.Getenv("COMMANDER_PARITY") != "1" {
		t.Skip("set COMMANDER_PARITY=1 after npm ci in parity/")
	}
	cmd := exec.Command("node", "upstream.mjs")
	cmd.Dir = "parity"
	data, err := cmd.Output()
	if err != nil {
		var exitError *exec.ExitError
		if errors.As(err, &exitError) {
			t.Fatalf("upstream runner: %s", exitError.Stderr)
		}
		t.Fatal(err)
	}
	// Ensure goldens exactly match live upstream before reporting.
	golden, err := os.ReadFile("parity/upstream.json")
	if err != nil {
		t.Fatal(err)
	}
	if string(golden) != string(data) {
		t.Error("recorded upstream observations differ from live pinned package")
	}
	compareParity(t, data, os.Getenv("COMMANDER_PARITY_REPORT") == "1")
}
