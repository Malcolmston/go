package networkx

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

type parityCase struct {
	ID         string          `json:"id"`
	Group      string          `json:"group"`
	Fn         string          `json:"fn"`
	UpstreamFn string          `json:"upstreamFn"`
	GoFn       string          `json:"goFn"`
	Input      json.RawMessage `json:"input"`
}

type score struct {
	Cases      int `json:"cases"`
	Match      int `json:"match"`
	Mismatch   int `json:"mismatch"`
	Deviations int `json:"deviations"`
}
type caseStatus struct {
	ID     string `json:"id"`
	Status string `json:"status"`
}
type mismatch struct {
	ID       string `json:"id"`
	Go       any    `json:"go"`
	Upstream any    `json:"upstream"`
}
type report struct {
	Library           string `json:"library"`
	Upstream          string `json:"upstream"`
	UpstreamEcosystem string `json:"upstreamEcosystem"`
	GoModule          string `json:"goModule"`
	score
	ParityPercent  float64           `json:"parityPercent"`
	Groups         map[string]*score `json:"groups"`
	CaseResults    []caseStatus      `json:"caseResults"`
	Mismatches     []mismatch        `json:"mismatches"`
	DeviationCases []string          `json:"deviationCases"`
}

func readJSON(t *testing.T, path string, target any) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(data, target); err != nil {
		t.Fatal(err)
	}
}

func compare(t *testing.T, expected []map[string]any, writeReport bool) {
	t.Helper()
	var cases []parityCase
	readJSON(t, "parity/cases.json", &cases)
	if len(expected) != len(cases) {
		t.Fatalf("expected %d reference observations; got %d", len(cases), len(expected))
	}
	r := report{
		Library: libraryName, Upstream: upstreamName, UpstreamEcosystem: upstreamEcosystem,
		GoModule: "github.com/malcolmston/go/" + libraryName,
		score:    score{Cases: len(cases)}, Groups: map[string]*score{},
		CaseResults: []caseStatus{}, Mismatches: []mismatch{}, DeviationCases: []string{},
	}
	seen := map[string]bool{}
	for i, c := range cases {
		if c.ID == "" || seen[c.ID] || c.Group == "" || c.Fn == "" || c.UpstreamFn == "" || c.GoFn == "" || len(c.Input) == 0 {
			t.Fatalf("invalid fixture %+v", c)
		}
		seen[c.ID] = true
		value, err := executeCase(c)
		got := map[string]any{"id": c.ID}
		if err != nil {
			got["error"] = parityError(err)
		} else {
			got["result"] = value
		}
		b, err := json.Marshal(got)
		if err != nil {
			t.Fatal(err)
		}
		var normalized map[string]any
		if err = json.Unmarshal(b, &normalized); err != nil {
			t.Fatal(err)
		}
		group := r.Groups[c.Group]
		if group == nil {
			group = &score{}
			r.Groups[c.Group] = group
		}
		group.Cases++
		status := "match"
		if reflect.DeepEqual(normalized, expected[i]) {
			r.Match++
			group.Match++
		} else {
			status = "mismatch"
			r.Mismatch++
			group.Mismatch++
			r.Mismatches = append(r.Mismatches, mismatch{c.ID, normalized, expected[i]})
			b, _ := json.Marshal(normalized)
			want, _ := json.Marshal(expected[i])
			t.Errorf("%s: got %s; want %s", c.ID, b, want)
		}
		r.CaseResults = append(r.CaseResults, caseStatus{c.ID, status})
	}
	if r.Cases != 0 {
		r.ParityPercent = 100 * float64(r.Match) / float64(r.Cases)
	}
	t.Logf("%d/%d live/golden cases matched (%g%%)", r.Match, r.Cases, r.ParityPercent)
	if writeReport {
		b, err := json.MarshalIndent(r, "", "  ")
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile("parity/parity.json", append(b, '\n'), 0644); err != nil {
			t.Fatal(err)
		}
	}
}

func TestParityGolden(t *testing.T) {
	var expected []map[string]any
	readJSON(t, "parity/upstream.json", &expected)
	compare(t, expected, false)
}

func TestParityLive(t *testing.T) {
	if os.Getenv("PARITY_LIVE") != "1" {
		t.Skip("set PARITY_LIVE=1 after installing pinned upstream")
	}
	cmd := oracleCommand()
	output, err := cmd.Output()
	if err != nil {
		t.Fatalf("reference runner: %v", err)
	}
	var expected, golden []map[string]any
	if err = json.Unmarshal(output, &expected); err != nil {
		t.Fatal(err)
	}
	readJSON(t, "parity/upstream.json", &golden)
	if !reflect.DeepEqual(golden, expected) {
		t.Error("committed upstream observations differ from live oracle")
	}
	compare(t, expected, os.Getenv("PARITY_REPORT") == "1")
}
