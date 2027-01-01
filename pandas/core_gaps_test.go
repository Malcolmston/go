package pandas

import (
	"encoding/json"
	"math"
	"os"
	"os/exec"
	"reflect"
	"testing"
)

func TestCoreGapOperations(t *testing.T) {
	s := NewSeriesTyped("x", Int64, []any{1, nil, 3, 4})
	df, err := NewDataFrame(s, NewSeriesTyped("y", String, []any{"a", "b", nil, "d"}))
	if err != nil {
		t.Fatal(err)
	}
	if df.Head(-1).NumRows() != 3 || df.Tail(-1).NumRows() != 3 || df.ILoc(-3, -1).NumRows() != 2 {
		t.Fatal("frame slicing")
	}
	if s.Head(math.MinInt).Len() != 0 || s.Tail(math.MinInt).Len() != 0 || s.Tail(math.MaxInt).Len() != 4 || s.ILoc(99, -99).Len() != 0 {
		t.Fatal("series bounds")
	}
	empty := df.Drop("x", "y")
	if empty.NumRows() != 4 || !empty.Empty() || empty.Size() != 0 || empty.Head(2).NumRows() != 2 {
		t.Fatal("empty columns lost row axis")
	}
	if _, err := empty.WithColumn(NewSeries("z", []any{1})); err == nil {
		t.Fatal("accepted mismatched row count")
	}
	if !reflect.DeepEqual(df.AddPrefix("pre_").Names(), []string{"pre_x", "pre_y"}) || !reflect.DeepEqual(df.AddSuffix("_s").Names(), []string{"x_s", "y_s"}) || !reflect.DeepEqual(df.Names(), []string{"x", "y"}) {
		t.Fatal("column labels")
	}
	if !reflect.DeepEqual(s.AddPrefix("i").Index(), []any{"i0", "i1", "i2", "i3"}) || !reflect.DeepEqual(s.AddSuffix("i").Index(), []any{"0i", "1i", "2i", "3i"}) {
		t.Fatal("index labels")
	}
	if !reflect.DeepEqual(df.DTypes(), []DType{Int64, String}) || df.Size() != 8 || df.Empty() || s.Size() != 4 || s.Empty() {
		t.Fatal("metadata")
	}
	x, _ := df.IsNA().Col("x")
	y, _ := df.NotNA().Col("y")
	if !reflect.DeepEqual(x.Values(), []any{false, true, false, false}) || !reflect.DeepEqual(y.Values(), []any{true, true, false, true}) || !reflect.DeepEqual(s.NotNA(), []bool{true, false, true, true}) {
		t.Fatal("null masks")
	}
}

func TestCoreGapLivePandas(t *testing.T) {
	python := os.Getenv("PANDAS_PARITY_PYTHON")
	if python == "" {
		t.Skip("set PANDAS_PARITY_PYTHON to interpreter with pandas==2.3.3")
	}
	s := NewSeriesTyped("x", Int64, []any{1, nil, 3, 4})
	df, _ := NewDataFrame(s, NewSeriesTyped("y", String, []any{"a", "b", nil, "d"}))
	empty := df.Drop("x", "y")
	x, _ := df.IsNA().Col("x")
	y, _ := df.NotNA().Col("y")
	got := map[string]any{"head": df.Head(-1).Index(), "tail": df.Tail(-1).Index(), "iloc": df.ILoc(-3, -1).Index(), "shead": s.Head(-1).Index(), "stail": s.Tail(-1).Index(), "siloc": s.ILoc(-3, -1).Index(), "empty": empty.Empty(), "rows": empty.NumRows(), "size": df.Size(), "prefix": df.AddPrefix("pre_").Names(), "suffix": df.AddSuffix("_s").Names(), "sprefix": s.AddPrefix("i").Index(), "ssuffix": s.AddSuffix("i").Index(), "isna": x.Values(), "notna": y.Values(), "snotna": s.NotNA()}
	const script = `
import json
import pandas as p
assert p.__version__ == '2.3.3', p.__version__
s=p.Series([1,None,3,4],name='x',dtype='Int64')
df=p.DataFrame({'x':s, 'y':['a','b',None,'d']})
empty=df.drop(columns=['x','y'])
print(json.dumps(dict(head=df.head(-1).index.tolist(),tail=df.tail(-1).index.tolist(),iloc=df.iloc[-3:-1].index.tolist(),shead=s.head(-1).index.tolist(),stail=s.tail(-1).index.tolist(),siloc=s.iloc[-3:-1].index.tolist(),empty=empty.empty,rows=len(empty),size=int(df.size),prefix=df.add_prefix('pre_').columns.tolist(),suffix=df.add_suffix('_s').columns.tolist(),sprefix=s.add_prefix('i').index.tolist(),ssuffix=s.add_suffix('i').index.tolist(),isna=df.isna()['x'].tolist(),notna=df.notna()['y'].tolist(),snotna=s.notna().tolist())))
`
	want, err := exec.Command(python, "-c", script).CombinedOutput()
	if err != nil {
		t.Fatalf("pandas oracle: %v: %s", err, want)
	}
	actual, err := json.Marshal(got)
	if err != nil {
		t.Fatal(err)
	}
	var a, b any
	if err = json.Unmarshal(actual, &a); err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(want, &b); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(a, b) {
		t.Fatalf("Go: %s\nPandas: %s", actual, want)
	}
}
