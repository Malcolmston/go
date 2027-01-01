package markdown

// Upstream-parity tests. Every case exercised here is a real vector from the
// conformance suite of the specification this package mirrors — CommonMark
// 0.31.2 (https://spec.commonmark.org/0.31.2/spec.json), the same suite
// markdown-it and cmark are measured against. The corpus is vendored verbatim
// at testdata/commonmark-spec-0.31.2.json; see testdata/UPSTREAM.md for the
// retrieval date and its CC BY-SA 4.0 attribution.
//
// Each entry pairs a Markdown input with the exact HTML fragment the spec
// requires, so the assertions are deterministic and are made against this
// package's real exported API (markdown.Render) rather than internals.
// Subtests are named "<section>/example_<n>", which is also how the published
// spec addresses a case (https://spec.commonmark.org/0.31.2/#example-<n>), so a
// failure names the exact paragraph of the spec that is not yet implemented.
//
// A full CommonMark implementation is a moving target, and this port does not
// yet pass every case. Rather than delete or weaken the failing vectors — which
// would make the measured parity number a fiction — the known gaps are listed
// in knownGaps below. Those cases still run, and are still compared, but a
// mismatch is reported with t.Log instead of t.Error so that CI stays green
// while the real score keeps being measured. TestUpstreamParitySummary prints
// the honest per-section and overall pass rate, and it fails if a case in
// knownGaps has started passing (so the list cannot rot) or if the overall
// score regresses below parityFloor.

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"testing"
)

//go:embed testdata/commonmark-spec-0.31.2.json
var commonmarkSpecJSON []byte

// specCase is one entry of the CommonMark spec.json conformance corpus.
type specCase struct {
	Markdown  string `json:"markdown"`
	HTML      string `json:"html"`
	Example   int    `json:"example"`
	StartLine int    `json:"start_line"`
	EndLine   int    `json:"end_line"`
	Section   string `json:"section"`
}

// name returns the subtest name for a case: section plus spec example number.
func (c specCase) name() string {
	section := strings.NewReplacer(" ", "_", "/", "-").Replace(c.Section)
	return fmt.Sprintf("%s/example_%d", section, c.Example)
}

// key returns the stable "<section>/<example>" identifier used by knownGaps.
func (c specCase) key() string {
	return fmt.Sprintf("%s/%d", c.Section, c.Example)
}

// parityFloor is the measured pass rate the suite must not drop below. It is
// the honest score recorded in parity.json — as of 2026-07-24 this port renders
// all 652 CommonMark 0.31.2 examples byte-identically, so the floor is 1.0 and
// any regression fails CI.
const parityFloor = 1.0

// knownGaps lists spec cases this port does not yet render byte-identically,
// keyed by "<section>/<example>" with the reason. They are still executed and
// compared; the mismatch is logged rather than failed. Removing an entry is the
// only way to lock in a fix, and TestUpstreamParitySummary fails if an entry
// here unexpectedly passes.
//
// It is empty: the measured score against the vendored corpus is 652/652. The
// map is kept as the mechanism for recording an honest, documented gap should a
// future spec revision or feature land one, rather than silently skipping it.
var knownGaps = map[string]string{}

// loadSpec decodes the vendored CommonMark conformance corpus.
func loadSpec(t *testing.T) []specCase {
	t.Helper()
	var cases []specCase
	if err := json.Unmarshal(commonmarkSpecJSON, &cases); err != nil {
		t.Fatalf("decode testdata/commonmark-spec-0.31.2.json: %v", err)
	}
	if len(cases) == 0 {
		t.Fatal("testdata/commonmark-spec-0.31.2.json contains no cases")
	}
	return cases
}

// TestUpstreamCommonMarkSpec runs every CommonMark 0.31.2 example through
// Render and compares the output to the HTML the spec mandates.
func TestUpstreamCommonMarkSpec(t *testing.T) {
	for _, c := range loadSpec(t) {
		t.Run(c.name(), func(t *testing.T) {
			got := Render(c.Markdown)
			if got == c.HTML {
				return
			}
			reason, known := knownGaps[c.key()]
			msg := fmt.Sprintf("spec.commonmark.org/0.31.2/#example-%d (%s, spec lines %d-%d)\ninput:\n%q\n got: %q\nwant: %q",
				c.Example, c.Section, c.StartLine, c.EndLine, c.Markdown, got, c.HTML)
			if known {
				t.Logf("known gap (%s): %s", reason, msg)
				return
			}
			t.Errorf("%s", msg)
		})
	}
}

// sectionScore tallies passes and failures for one spec section.
type sectionScore struct {
	section string
	pass    int
	total   int
}

// TestUpstreamParitySummary measures and logs the real parity score: overall,
// and section by section, worst sections first. It fails if the score falls
// below parityFloor or if knownGaps has grown stale.
func TestUpstreamParitySummary(t *testing.T) {
	cases := loadSpec(t)

	scores := map[string]*sectionScore{}
	order := []string{}
	var pass int
	var staleGaps []string

	for _, c := range cases {
		s, ok := scores[c.Section]
		if !ok {
			s = &sectionScore{section: c.Section}
			scores[c.Section] = s
			order = append(order, c.Section)
		}
		s.total++

		ok = Render(c.Markdown) == c.HTML
		if ok {
			pass++
			s.pass++
			if _, listed := knownGaps[c.key()]; listed {
				staleGaps = append(staleGaps, c.key())
			}
		}
	}

	total := len(cases)
	rate := float64(pass) / float64(total)

	t.Logf("CommonMark 0.31.2 parity: %d/%d = %.1f%% (%d known gaps allowlisted)",
		pass, total, rate*100, len(knownGaps))

	sort.Slice(order, func(i, j int) bool {
		a, b := scores[order[i]], scores[order[j]]
		af, bf := a.total-a.pass, b.total-b.pass
		if af != bf {
			return af > bf
		}
		return a.section < b.section
	})
	for _, name := range order {
		s := scores[name]
		t.Logf("  %-32s %3d/%-3d %5.1f%%", s.section, s.pass, s.total,
			float64(s.pass)/float64(s.total)*100)
	}

	if len(staleGaps) > 0 {
		sort.Strings(staleGaps)
		t.Errorf("knownGaps is stale — these cases now pass and must be removed: %s",
			strings.Join(staleGaps, ", "))
	}
	if rate < parityFloor {
		t.Errorf("CommonMark parity %.1f%% regressed below the recorded floor of %.1f%%",
			rate*100, parityFloor*100)
	}
}

// TestUpstreamRenderToMatchesRender checks that the streaming entry point
// agrees with Render on every upstream vector, so the two exported forms of the
// contract cannot drift apart.
func TestUpstreamRenderToMatchesRender(t *testing.T) {
	for _, c := range loadSpec(t) {
		var buf strings.Builder
		if err := RenderTo(&buf, c.Markdown); err != nil {
			t.Fatalf("RenderTo(example %d): %v", c.Example, err)
		}
		if got, want := buf.String(), Render(c.Markdown); got != want {
			t.Errorf("example %d: RenderTo = %q, Render = %q", c.Example, got, want)
		}
	}
}
