package sqlite

import (
	"os/exec"
	"strings"
	"testing"
)

var extraSetup = []string{
	"CREATE TABLE t (v, sep)",
	"INSERT INTO t VALUES ('a', ':'), (NULL, '!'), ('b', '|'), ('a', '-')",
}

var extraCases = []struct {
	query string
	want  Value
}{
	{"SELECT 'apple' GLOB 'a*'", Int(1)},
	{"SELECT 'Apple' GLOB 'a*'", Int(0)},
	{"SELECT 'abc' NOT GLOB 'a?c'", Int(0)},
	{"SELECT 'Ä' LIKE 'ä'", Int(0)},
	{"SELECT 'A' LIKE 'a'", Int(1)},
	{"SELECT 'a%c' LIKE 'a!%c' ESCAPE '!'", Int(1)},
	{"SELECT 'abc' NOT LIKE 'a!%c' ESCAPE '!'", Int(1)},
	{"SELECT like('a!_c','a_c','!')", Int(1)},
	{"SELECT like('a!_c','abc','!')", Int(0)},
	{"SELECT like('A%', 'apple')", Int(1)},
	{"SELECT glob('[!a]', '!')", Int(1)},
	{"SELECT glob('[!a]', 'b')", Int(0)},
	{"SELECT glob('[a', 'a')", Int(0)},
	{"SELECT glob('[]]', ']')", Int(1)},
	{"SELECT glob('[^a]', 'b')", Int(1)},
	{"SELECT NULL LIKE '%'", Null()},
	{"SELECT max(1.0, 1)", Real(1)},
	{"SELECT min(1.0, 1)", Int(1)},
	{"SELECT min(1, 1.0)", Real(1)},
	{"SELECT max(9007199254740992,9007199254740993)", Int(9007199254740993)},
	{"SELECT min(2, 'a')", Int(2)},
	{"SELECT max(2, 'a')", Text("a")},
	{"SELECT max(3, NULL, 2)", Null()},
	{"SELECT iif('0', 'y', 'n')", Text("n")},
	{"SELECT iif('abc', 'y', 'n')", Text("n")},
	{"SELECT iif('12abc', 'y', 'n')", Text("y")},
	{"SELECT iif(NULL, 1, 2)", Int(2)},
	{"SELECT iif(1, 7, abs(-9223372036854775807-1))", Int(7)},
	{"SELECT coalesce(8, abs(-9223372036854775807-1))", Int(8)},
	{"SELECT ifnull(9, abs(-9223372036854775807-1))", Int(9)},
	{"SELECT likely(NULL)", Null()},
	{"SELECT unlikely(3)", Int(3)},
	{"SELECT group_concat(v, sep) FROM t", Text("a|b-a")},
	{"SELECT group_concat(DISTINCT v) FROM t", Text("a,b")},
	{"SELECT string_agg(v, sep) FROM t", Text("a|b-a")},
	{"SELECT group_concat(v) FROM t WHERE 0", Null()},
	{"SELECT total(v) FROM t", Real(0)},
	{"SELECT total('12x') FROM t", Real(48)},
	{"SELECT total(v) FROM t WHERE 0", Real(0)},
	{"SELECT iif(count(v), max(2, count(v)), 0) FROM t", Int(3)},
}

func extraDB(t *testing.T) *Database {
	t.Helper()
	db := NewDatabase()
	for _, sql := range extraSetup {
		if _, err := db.Exec(sql); err != nil {
			t.Fatal(err)
		}
	}
	return db
}

func TestAdditionalSQLiteScalarAndAggregateRegressions(t *testing.T) {
	db := extraDB(t)
	for _, tc := range extraCases {
		t.Run(tc.query, func(t *testing.T) {
			got := scalar(t, db, tc.query)
			if !valuesEqual(got, tc.want) {
				t.Fatalf("got %s (%s), want %s (%s)", got.String(), got.Type, tc.want.String(), tc.want.Type)
			}
		})
	}
	for _, q := range []string{
		"SELECT iif(1,2)",
		"SELECT coalesce(1)",
		"SELECT 'a' LIKE 'a' ESCAPE 'xx'",
		"SELECT group_concat(DISTINCT v, sep) FROM t",
	} {
		if _, err := db.Query(q); err == nil {
			t.Errorf("%s should reject invalid arguments", q)
		}
	}
}

// Optional actual-original differential: run the same concrete SQL against
// the exact upstream version used by the aggregator's pinned oracle.
func TestSQLite3453LiveAdditionalFunctions(t *testing.T) {
	bin, err := exec.LookPath("sqlite3")
	if err != nil {
		t.Skip("sqlite3 CLI unavailable")
	}
	version, err := exec.Command(bin, "--version").Output()
	if err != nil || !strings.HasPrefix(string(version), "3.45.3 ") {
		t.Skip("sqlite3 3.45.3 required")
	}
	db := extraDB(t)
	for _, tc := range extraCases {
		t.Run(tc.query, func(t *testing.T) {
			v := scalar(t, db, tc.query)
			got := Quote(v).String()
			if v.Type == TypeReal {
				got = sqliteText(v)
			}
			cmd := exec.Command(bin, "-batch", "-init", "/dev/null", ":memory:")
			cmd.Stdin = strings.NewReader(".bail on\n.mode quote\n" + strings.Join(extraSetup, ";\n") + ";\n" + tc.query + ";\n")
			out, err := cmd.CombinedOutput()
			if err != nil {
				t.Fatalf("upstream error: %s: %v", out, err)
			}
			if want := strings.TrimSuffix(string(out), "\n"); got != want {
				t.Fatalf("port %q, SQLite 3.45.3 %q", got, want)
			}
		})
	}
}
