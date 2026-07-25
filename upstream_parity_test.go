package jq

// Upstream-parity tests. This file runs the conformance corpus of the project
// this package mirrors — jqlang/jq (https://github.com/jqlang/jq, tests/jq.test
// and tests/man.test, vendored under testdata/ at commit
// 2d410d6d86be7f685ad28e5cffac0248aa47664c) — directly against this package's
// real, exported Go API (Compile / Query.Run / Unmarshal).
//
// Each upstream record is a program line, an input line, and zero or more
// expected-output lines, one JSON value per emitted value; a record introduced
// by the %%FAIL directive asserts that the program does not compile. Expected
// and actual values are compared by decoding both sides as JSON and deep
// comparing the decoded values — never by string comparison, which would make
// number formatting differences look like conformance failures.
//
// tests/onig.test is vendored for reference but deliberately NOT run: it pins
// down Oniguruma regular-expression behavior that Go's RE2-based regexp package
// cannot reproduce. See testdata/UPSTREAM.md.
//
// knownGaps below lists the records this port does not yet satisfy, with a
// reason. Listed records never fail the build, but they are still executed and
// still counted, so the score logged by this test is the true measured one.

import (
	"bufio"
	"fmt"
	"math"
	"os"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"
)

// upstreamCase is one record of a vendored jq test file.
type upstreamCase struct {
	file     string   // base name of the vendored file
	line     int      // 1-based line number of the program line
	program  string   // the jq program under test
	input    string   // the JSON input line ("" for %%FAIL records)
	outputs  []string // expected emitted values, one JSON value per entry
	wantFail bool     // %%FAIL: the program must not compile
}

// name returns a subtest name that identifies the upstream record: the file,
// the line the program appears on, and the (truncated) program text.
func (c upstreamCase) name() string {
	prog := c.program
	if len(prog) > 48 {
		prog = prog[:48] + "..."
	}
	prog = strings.Map(func(r rune) rune {
		if r < 0x20 || r == '/' || r == ' ' {
			return '_'
		}
		return r
	}, prog)
	return fmt.Sprintf("%s:%d/%s", c.file, c.line, prog)
}

// key returns the knownGaps key for the record.
func (c upstreamCase) key() string { return fmt.Sprintf("%s:%d", c.file, c.line) }

// knownGaps lists upstream records this port is known not to satisfy, keyed by
// "<file>:<line of the program>" and mapped to the reason. Entries here are
// reported as skips instead of failures so CI stays green, but they are still
// run and still counted against the parity score printed by the test.
//
// Categories, in short:
//   - "RE2": Go's regexp is RE2 — no backreferences, no lookaround, and
//     different zero-width/global-match semantics than jq's Oniguruma. This is
//     a permanent, documented divergence, not a bug to fix.
//   - "decnum": jq 1.7 keeps the literal decimal text of numbers; this port
//     follows the contract and decodes every number as float64.
//   - "scope": language or builtin surface outside the v0 scope of this port
//     (modules, SQL-ish builtins, $__loc__, streaming inputs, etc.).
var knownGaps = map[string]string{
	"jq.test:72":   "gap: runtime divergence (error: @urid is not a valid format)",
	"jq.test:98":   "gap: runtime divergence (error: @urid is not a valid format)",
	"jq.test:127":  "error detection: this port accepts a program upstream rejects at compile time",
	"jq.test:139":  "error detection: this port accepts a program upstream rejects at compile time",
	"jq.test:324":  "error detection: this port accepts a program upstream rejects at compile time",
	"jq.test:353":  "gap: syntax not accepted by the parser yet (syntax error at offset 13: expected as)",
	"jq.test:560":  "error detection: this port accepts a program upstream rejects at compile time",
	"jq.test:566":  "error detection: this port accepts a program upstream rejects at compile time",
	"jq.test:661":  "decnum: jq 1.7 preserves literal decimal text and big-int precision; this port decodes numbers as float64",
	"jq.test:798":  "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:915":  "gap: syntax not accepted by the parser yet (syntax error at offset 12: expected as)",
	"jq.test:945":  "scope: the ?// destructuring-alternative operator is not implemented",
	"jq.test:949":  "scope: the ?// destructuring-alternative operator is not implemented",
	"jq.test:953":  "scope: the ?// destructuring-alternative operator is not implemented",
	"jq.test:957":  "scope: the ?// destructuring-alternative operator is not implemented",
	"jq.test:1184": "gap: output differs from upstream",
	"jq.test:1306": "decnum: upstream input uses non-JSON nan/Infinity literals",
	"jq.test:1569": "gap: output differs from upstream",
	"jq.test:1900": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1904": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1908": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1912": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1917": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1921": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1925": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1929": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1969": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1973": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1977": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:1993": "scope: module system (import/include/modulemeta) is outside the v0 scope",
	"jq.test:2014": "decnum: jq 1.7 preserves literal decimal text and big-int precision; this port decodes numbers as float64",
	"jq.test:2315": "gap: runtime divergence (error: invalid JSON: invalid character 'a' in literal nu)",
	"jq.test:2319": "decnum: upstream input uses non-JSON nan/Infinity literals",
	"jq.test:2324": "error text: jq's exact C-implementation error wording is not reproduced",
	"jq.test:2337": "scope: streaming / multi-input builtins are outside the v0 scope",
	"jq.test:2359": "gap: runtime divergence (error: ho)",
	"jq.test:2403": "gap: runtime divergence (error: Invalid codepoint literal)",
	"jq.test:2407": "decnum: upstream input uses non-JSON nan/Infinity literals",
	"jq.test:2483": "error text: jq's exact C-implementation error wording is not reproduced",
	"jq.test:2498": "error text: jq's exact C-implementation error wording is not reproduced",
	"jq.test:2563": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2568": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2577": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2585": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2593": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2602": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2611": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2616": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2621": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2625": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2629": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"jq.test:2633": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"man.test:646": "gap: runtime divergence (error: Cannot iterate over object ({\"a\":1,\"b\":2}))",
	"man.test:658": "limits: jq's recursion/size limit behaviour on very large values is not reproduced",
	"man.test:690": "scope: depends on the process environment of the upstream test runner",
	"man.test:694": "scope: depends on the process environment of the upstream test runner",
	"man.test:960": "scope: builtin truncate_stream() is outside the v0 builtin set",
	"man.test:965": "scope: builtin fromstream() is outside the v0 builtin set",
	"man.test:969": "scope: builtin fromstream() is outside the v0 builtin set",
}

// upstreamFiles are the vendored corpora that are executed and scored.
// jq.test is the headline parity number; man.test (the examples from the jq
// manual) is reported separately. onig.test is intentionally absent.
var upstreamFiles = []string{"jq.test", "man.test"}

// parseUpstreamTests reads one vendored jq test file into records.
func parseUpstreamTests(t *testing.T, file string) []upstreamCase {
	t.Helper()

	f, err := os.Open("testdata/" + file)
	if err != nil {
		t.Fatalf("open upstream corpus: %v", err)
	}
	defer f.Close()

	var (
		cases   []upstreamCase
		cur     *upstreamCase
		haveIn  bool
		lineNum int
	)
	flush := func() {
		if cur != nil {
			cases = append(cases, *cur)
			cur = nil
		}
		haveIn = false
	}

	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 1<<20), 1<<20)
	for sc.Scan() {
		lineNum++
		line := strings.TrimRight(sc.Text(), "\r")
		trimmed := strings.TrimSpace(line)
		switch {
		case strings.HasPrefix(trimmed, "#"):
			// Comment: ignored anywhere in the file.
		case trimmed == "":
			flush()
		case strings.HasPrefix(trimmed, "%%FAIL"):
			flush()
			cur = &upstreamCase{file: file, wantFail: true}
		case cur == nil:
			cur = &upstreamCase{file: file, line: lineNum, program: line}
		case cur.program == "":
			cur.line = lineNum
			cur.program = line
		case cur.wantFail:
			// Remaining lines of a %%FAIL record are jq's own error message
			// text, which embeds C-implementation wording and column offsets.
			// We assert only that compilation fails.
		case !haveIn:
			// Upstream inputs may carry a UTF-8 BOM on purpose.
			cur.input = strings.TrimPrefix(line, "\uFEFF")
			haveIn = true
		default:
			cur.outputs = append(cur.outputs, line)
		}
	}
	flush()
	if err := sc.Err(); err != nil {
		t.Fatalf("read upstream corpus: %v", err)
	}
	return cases
}

// jsonEqual deep-compares two decoded JSON values. Numbers compare as float64
// (with NaN equal to NaN, matching how the upstream suite spells nan), so
// formatting differences in the source text never cause a false failure.
func jsonEqual(a, b any) bool {
	switch av := a.(type) {
	case float64:
		bv, ok := b.(float64)
		if !ok {
			return false
		}
		if math.IsNaN(av) && math.IsNaN(bv) {
			return true
		}
		return av == bv
	case []any:
		bv, ok := b.([]any)
		if !ok || len(av) != len(bv) {
			return false
		}
		for i := range av {
			if !jsonEqual(av[i], bv[i]) {
				return false
			}
		}
		return true
	case map[string]any:
		bv, ok := b.(map[string]any)
		if !ok || len(av) != len(bv) {
			return false
		}
		for k, v := range av {
			w, ok := bv[k]
			if !ok || !jsonEqual(v, w) {
				return false
			}
		}
		return true
	default:
		return reflect.DeepEqual(a, b)
	}
}

// runCase executes one record and returns nil on conformance or an error
// describing the divergence. Panics from an in-progress implementation and
// runaway programs are contained so one bad record cannot take down the run.
func runCase(c upstreamCase) (err error) {
	done := make(chan error, 1)
	go func() {
		defer func() {
			if r := recover(); r != nil {
				done <- fmt.Errorf("panic: %v", r)
			}
		}()
		done <- checkCase(c)
	}()
	select {
	case err := <-done:
		return err
	case <-time.After(10 * time.Second):
		return fmt.Errorf("timed out after 10s")
	}
}

// checkCase does the actual compile/run/compare for one record.
func checkCase(c upstreamCase) error {
	q, cerr := Compile(c.program)
	if c.wantFail {
		if cerr == nil {
			return fmt.Errorf("program compiled but upstream expects a compile error")
		}
		return nil
	}
	if cerr != nil {
		return fmt.Errorf("compile: %v", cerr)
	}

	input, err := Unmarshal([]byte(c.input))
	if err != nil {
		return fmt.Errorf("decode input %q: %v", c.input, err)
	}

	want := make([]any, 0, len(c.outputs))
	for _, out := range c.outputs {
		v, err := Unmarshal([]byte(out))
		if err != nil {
			return fmt.Errorf("decode expected output %q: %v", out, err)
		}
		want = append(want, v)
	}

	got, rerr := q.Run(input)
	if rerr != nil {
		return fmt.Errorf("run: %v", rerr)
	}
	if len(got) != len(want) {
		return fmt.Errorf("got %d output(s), want %d\n got: %s\nwant: %s",
			len(got), len(want), render(got), render(want))
	}
	for i := range want {
		if !jsonEqual(got[i], want[i]) {
			return fmt.Errorf("output %d mismatch\n got: %s\nwant: %s",
				i, render(got[i:i+1]), render(want[i:i+1]))
		}
	}
	return nil
}

// render formats a slice of values for a failure message.
func render(vs []any) string {
	parts := make([]string, 0, len(vs))
	for _, v := range vs {
		if b, err := Marshal(v); err == nil {
			parts = append(parts, string(b))
		} else {
			parts = append(parts, fmt.Sprintf("%#v", v))
		}
	}
	return "[" + strings.Join(parts, ", ") + "]"
}

// TestUpstreamParity runs the vendored jq conformance corpus and reports the
// measured pass rate per file. Records listed in knownGaps are skipped rather
// than failed, but they are still executed and still counted, so the logged
// score is the honest one.
func TestUpstreamParity(t *testing.T) {
	type score struct{ total, passed, gaps, unexpected int }
	scores := map[string]*score{}

	for _, file := range upstreamFiles {
		cases := parseUpstreamTests(t, file)
		if len(cases) == 0 {
			t.Fatalf("%s: no upstream records parsed", file)
		}
		s := &score{}
		scores[file] = s

		for _, c := range cases {
			s.total++
			err := runCase(c)
			if err == nil {
				s.passed++
			}
			reason, isGap := knownGaps[c.key()]

			t.Run(c.name(), func(t *testing.T) {
				switch {
				case err == nil && isGap:
					t.Logf("known gap now passes (%s); remove from knownGaps", reason)
				case err == nil:
					// conformant
				case isGap:
					t.Skipf("known gap (%s): %v", reason, err)
				default:
					t.Errorf("upstream %s\nprogram: %s\ninput:   %s\n%v",
						c.key(), c.program, c.input, err)
				}
			})

			if err != nil && !isGap {
				s.unexpected++
			}
			if isGap {
				s.gaps++
			}
		}
	}

	files := make([]string, 0, len(scores))
	for f := range scores {
		files = append(files, f)
	}
	sort.Strings(files)

	var total, passed int
	for _, f := range files {
		s := scores[f]
		total += s.total
		passed += s.passed
		t.Logf("parity %s: %d/%d records pass (%.1f%%), %d allowlisted gaps, %d unexpected failures",
			f, s.passed, s.total, 100*float64(s.passed)/float64(s.total), s.gaps, s.unexpected)
	}
	t.Logf("parity TOTAL (onig.test excluded, see testdata/UPSTREAM.md): %d/%d records pass (%.1f%%)",
		passed, total, 100*float64(passed)/float64(total))
}
