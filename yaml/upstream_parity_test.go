package yaml

// Upstream-parity tests. This file runs this package against the canonical,
// language-agnostic YAML conformance corpus — the YAML Test Suite
// (https://github.com/yaml/yaml-test-suite), the same corpus used to score
// PyYAML, js-yaml, libyaml, and go-yaml. The corpus is vendored under
// testdata/yaml-test-suite (see testdata/UPSTREAM.md for the commit, the
// retrieval date, the suite's MIT attribution, and the exact
// included/excluded case list).
//
// Two kinds of upstream case are exercised through this package's real,
// exported API:
//
//   - value cases (the case directory has in.json): every document in
//     in.yaml is decoded with Decoder.Decode into an `any` and deep-compared
//     against the JSON value stream in in.json;
//   - error cases (the case directory has an `error` marker file): decoding
//     the whole in.yaml stream MUST report a non-nil error. Three upstream
//     cases carry both in.json and error (9MQT/01, DK95/01, DK95/06); the
//     error marker wins, matching the suite's own semantics.
//
// Subtests are named "<upstream case id> <upstream case label>" so a failure
// names the exact upstream case and can be looked up at
// https://matrix.yaml.info/ or in the suite repository.
//
// knownGaps is an allowlist of upstream cases this port does not yet handle.
// Allowlisted cases never fail the build, but they are still executed and
// still counted in the score that the test logs, so parity.json can quote a
// real measured number rather than an aspirational one.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"
)

// suiteRoot is the vendored copy of the upstream corpus.
const suiteRoot = "testdata/yaml-test-suite"

// maxSuiteDocs bounds the number of documents read from a single upstream
// input, so a decoder bug cannot turn a conformance case into an infinite
// loop.
const maxSuiteDocs = 256

// suiteCaseTimeout bounds the wall-clock time spent on one upstream case.
const suiteCaseTimeout = 10 * time.Second

// knownGaps lists upstream case IDs this port is known to get wrong, mapped
// to the reason. Entries here are still run and still counted in the measured
// score; they simply do not fail the build. Populated from a real run — see
// the "PARITY" line this test logs.
var knownGaps = map[string]string{
	"565N": "!!binary: this package decodes an explicit !!binary scalar to its " +
		"decoded bytes (like go-yaml), while the suite's in.json keeps the " +
		"base64 source text, so the two representations cannot be compared",
}

// errTooManySuiteDocs is reported when an upstream input yields more
// documents than maxSuiteDocs, which in practice means the decoder failed to
// make progress.
var errTooManySuiteDocs = errors.New("yaml: upstream case produced too many documents")

// suiteCase is one vendored upstream conformance case.
type suiteCase struct {
	// id is the upstream case identifier, e.g. "229Q" or "UKK6/00".
	id string
	// label is the human-readable case name from the upstream "===" file.
	label string
	// dir is the on-disk directory holding in.yaml and friends.
	dir string
	// wantErr is true when the upstream case carries an "error" marker,
	// i.e. the input MUST fail to parse.
	wantErr bool
	// in is the raw in.yaml input.
	in []byte
	// wantJSON is the raw in.json expected-value stream (nil for pure
	// error cases).
	wantJSON []byte
}

// loadSuite walks the vendored corpus and returns every case, sorted by ID.
func loadSuite(t *testing.T) []suiteCase {
	t.Helper()
	var cases []suiteCase
	err := filepath.WalkDir(suiteRoot, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() {
			return nil
		}
		in, err := os.ReadFile(filepath.Join(path, "in.yaml"))
		if errors.Is(err, fs.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		id := filepath.ToSlash(strings.TrimPrefix(strings.TrimPrefix(path, suiteRoot), "/"))
		label, _ := os.ReadFile(filepath.Join(path, "==="))
		_, errMarker := os.Stat(filepath.Join(path, "error"))
		wantJSON, jsonErr := os.ReadFile(filepath.Join(path, "in.json"))
		if jsonErr != nil {
			wantJSON = nil
		}
		cases = append(cases, suiteCase{
			id:       id,
			label:    strings.TrimSpace(string(label)),
			dir:      path,
			wantErr:  errMarker == nil,
			in:       in,
			wantJSON: wantJSON,
		})
		return nil
	})
	if err != nil {
		t.Fatalf("walking %s: %v", suiteRoot, err)
	}
	if len(cases) == 0 {
		t.Fatalf("no upstream cases found under %s", suiteRoot)
	}
	sort.Slice(cases, func(i, j int) bool { return cases[i].id < cases[j].id })
	return cases
}

// decodeYAMLStream decodes every document of a YAML stream through the
// exported Decoder API, stopping at io.EOF.
func decodeYAMLStream(data []byte) ([]any, error) {
	dec := NewDecoder(bytes.NewReader(data))
	docs := []any{}
	for range maxSuiteDocs {
		var v any
		err := dec.Decode(&v)
		if errors.Is(err, io.EOF) {
			return docs, nil
		}
		if err != nil {
			return docs, err
		}
		docs = append(docs, v)
	}
	return docs, errTooManySuiteDocs
}

// decodeJSONStream decodes the expected-value stream from an upstream
// in.json, which holds one JSON value per YAML document, concatenated.
func decodeJSONStream(data []byte) ([]any, error) {
	dec := json.NewDecoder(bytes.NewReader(data))
	docs := []any{}
	for {
		var v any
		err := dec.Decode(&v)
		if errors.Is(err, io.EOF) {
			return docs, nil
		}
		if err != nil {
			return nil, err
		}
		docs = append(docs, v)
	}
}

// normalize maps a decoded value onto a comparison-friendly shape shared by
// both sides.
//
// Normalization rule: JSON has exactly one numeric type, so every YAML
// integer (int/int8..int64, uint/uint8..uint64) and every YAML float is
// converted to float64 before comparison, matching encoding/json's default
// decoding of in.json. Integers beyond 2^53 therefore compare with float64
// precision — the upstream corpus contains no case that depends on more.
// Map keys are compared as strings (JSON object keys always are); a non-string
// YAML key is rendered with fmt.Sprint, which matches how the suite's in.json
// spells scalar keys such as 1 or true. Everything else (nil, bool, string,
// sequences, mappings) is compared structurally.
func normalize(v any) any {
	switch x := v.(type) {
	case nil:
		return nil
	case bool, string:
		return x
	case int:
		return float64(x)
	case int8:
		return float64(x)
	case int16:
		return float64(x)
	case int32:
		return float64(x)
	case int64:
		return float64(x)
	case uint:
		return float64(x)
	case uint8:
		return float64(x)
	case uint16:
		return float64(x)
	case uint32:
		return float64(x)
	case uint64:
		return float64(x)
	case float32:
		return float64(x)
	case float64:
		return x
	case json.Number:
		f, err := x.Float64()
		if err != nil {
			return x.String()
		}
		return f
	case []any:
		out := make([]any, len(x))
		for i := range x {
			out[i] = normalize(x[i])
		}
		return out
	case map[string]any:
		out := make(map[string]any, len(x))
		for k, val := range x {
			out[k] = normalize(val)
		}
		return out
	case map[any]any:
		out := make(map[string]any, len(x))
		for k, val := range x {
			out[keyString(k)] = normalize(val)
		}
		return out
	default:
		rv := reflect.ValueOf(v)
		switch rv.Kind() {
		case reflect.Slice, reflect.Array:
			out := make([]any, rv.Len())
			for i := range out {
				out[i] = normalize(rv.Index(i).Interface())
			}
			return out
		case reflect.Map:
			out := make(map[string]any, rv.Len())
			iter := rv.MapRange()
			for iter.Next() {
				out[keyString(iter.Key().Interface())] = normalize(iter.Value().Interface())
			}
			return out
		default:
			return fmt.Sprint(v)
		}
	}
}

// keyString renders a mapping key the way a JSON object key spells it.
func keyString(k any) string {
	switch x := k.(type) {
	case string:
		return x
	case float64:
		if x == math.Trunc(x) && !math.IsInf(x, 0) {
			return fmt.Sprintf("%d", int64(x))
		}
		return fmt.Sprint(x)
	default:
		return fmt.Sprint(k)
	}
}

// guardedResult is the outcome of running one upstream case under a timeout
// and a panic guard.
type guardedResult struct {
	docs []any
	err  error
}

// runGuarded decodes data with a timeout and turns a panic into an error, so
// one pathological upstream case cannot take the whole suite down.
func runGuarded(data []byte) (docs []any, err error) {
	ch := make(chan guardedResult, 1)
	go func() {
		defer func() {
			if r := recover(); r != nil {
				ch <- guardedResult{err: fmt.Errorf("panic: %v", r)}
			}
		}()
		d, e := decodeYAMLStream(data)
		ch <- guardedResult{docs: d, err: e}
	}()
	select {
	case res := <-ch:
		return res.docs, res.err
	case <-time.After(suiteCaseTimeout):
		return nil, fmt.Errorf("timed out after %s", suiteCaseTimeout)
	}
}

// checkCase runs one upstream case and returns nil on conformance or a
// description of the mismatch.
func checkCase(c suiteCase) error {
	docs, err := runGuarded(c.in)
	if c.wantErr {
		if err == nil {
			return fmt.Errorf("expected a parse error, got none (%d document(s) decoded)", len(docs))
		}
		return nil
	}
	if err != nil {
		return fmt.Errorf("unexpected error: %v", err)
	}
	want, jsonErr := decodeJSONStream(c.wantJSON)
	if jsonErr != nil {
		return fmt.Errorf("vendored in.json is not decodable: %v", jsonErr)
	}
	got := normalize(docs).([]any)
	wantN := normalize(want).([]any)
	if len(got) != len(wantN) {
		return fmt.Errorf("document count: got %d, want %d", len(got), len(wantN))
	}
	for i := range wantN {
		if !reflect.DeepEqual(got[i], wantN[i]) {
			return fmt.Errorf("document %d:\n got: %#v\nwant: %#v", i, got[i], wantN[i])
		}
	}
	return nil
}

// TestUpstreamYAMLTestSuite runs the vendored yaml/yaml-test-suite corpus and
// logs the measured parity score. Cases listed in knownGaps are reported but
// do not fail the build.
func TestUpstreamYAMLTestSuite(t *testing.T) {
	cases := loadSuite(t)

	var (
		passed      int
		failed      []string
		fixedGaps   []string
		valuePass   int
		valueTotal  int
		errorPass   int
		errorTotal  int
		gapsHitList []string
	)

	for _, c := range cases {
		name := c.id
		if c.label != "" {
			name += " " + c.label
		}
		t.Run(name, func(t *testing.T) {
			err := checkCase(c)
			if c.wantErr {
				errorTotal++
			} else {
				valueTotal++
			}
			reason, isGap := knownGaps[c.id]
			switch {
			case err == nil:
				passed++
				if c.wantErr {
					errorPass++
				} else {
					valuePass++
				}
				if isGap {
					fixedGaps = append(fixedGaps, c.id)
					t.Logf("known gap %q now passes; remove it from knownGaps", c.id)
				}
			case isGap:
				gapsHitList = append(gapsHitList, c.id)
				t.Skipf("known gap (%s): %v", reason, err)
			default:
				failed = append(failed, c.id)
				t.Errorf("%v", err)
			}
		})
	}

	total := len(cases)
	pct := float64(passed) / float64(total) * 100
	t.Logf("PARITY yaml/yaml-test-suite: %d/%d cases pass (%.1f%%)", passed, total, pct)
	t.Logf("  value cases (in.json): %d/%d", valuePass, valueTotal)
	t.Logf("  error cases:           %d/%d", errorPass, errorTotal)
	t.Logf("  known gaps exercised:  %d", len(gapsHitList))
	if len(fixedGaps) > 0 {
		t.Logf("  knownGaps entries that now pass: %s", strings.Join(fixedGaps, " "))
	}
	if len(failed) > 0 {
		t.Logf("  unexpected failures: %s", strings.Join(failed, " "))
	}
}
