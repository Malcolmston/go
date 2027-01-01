package pandas

import "fmt"

// headEnd and tailStart avoid negating MinInt or subtracting it from size.
func headEnd(n, size int) int {
	if n < 0 {
		return max(0, size+n)
	}
	return min(n, size)
}
func tailStart(n, size int) int {
	if n < 0 {
		if n <= -size {
			return size
		}
		return -n
	}
	return max(0, size-n)
}
func sliceBounds(start, end, size int) (int, int) {
	clamp := func(i int) int {
		if i < 0 {
			i += size
		}
		return min(size, max(0, i))
	}
	start, end = clamp(start), clamp(end)
	return min(start, end), end
}

// Empty reports whether either DataFrame axis has zero length.
func (df *DataFrame) Empty() bool { return df.NumRows() == 0 || df.NumCols() == 0 }

// Size returns the number of cells, including missing cells.
func (df *DataFrame) Size() int { return df.NumRows() * df.NumCols() }

// DTypes returns the column dtypes in column order.
func (df *DataFrame) DTypes() []DType {
	out := make([]DType, len(df.columns))
	for i, col := range df.columns {
		out[i] = col.DType()
	}
	return out
}

// AddPrefix returns a copy with prefix added to every column label.
func (df *DataFrame) AddPrefix(prefix string) *DataFrame {
	out := df.Copy()
	for i, name := range out.names {
		out.names[i] = prefix + name
		out.columns[i].name = out.names[i]
	}
	return out
}

// AddSuffix returns a copy with suffix added to every column label.
func (df *DataFrame) AddSuffix(suffix string) *DataFrame {
	out := df.Copy()
	for i, name := range out.names {
		out.names[i] = name + suffix
		out.columns[i].name = out.names[i]
	}
	return out
}

// IsNA returns a boolean DataFrame preserving both axes.
func (df *DataFrame) IsNA() *DataFrame { return df.missingMask(true) }

// NotNA returns a boolean DataFrame marking the nonmissing values.
func (df *DataFrame) NotNA() *DataFrame { return df.missingMask(false) }
func (df *DataFrame) missingMask(missing bool) *DataFrame {
	out := &DataFrame{names: df.Names(), index: df.Index()}
	for _, col := range df.columns {
		values := make([]any, col.Len())
		for i, valid := range col.valid {
			values[i] = valid != missing
		}
		nc := NewSeriesTyped(col.Name(), Bool, values)
		nc.index = out.index
		out.columns = append(out.columns, nc)
	}
	return out
}

// Empty reports whether the series contains no elements.
func (s *Series) Empty() bool { return s.Len() == 0 }

// Size returns the number of elements, including missing elements.
func (s *Series) Size() int { return s.Len() }

// NotNA reports, per position, whether the value is present.
func (s *Series) NotNA() []bool {
	out := make([]bool, len(s.valid))
	copy(out, s.valid)
	return out
}

// AddPrefix returns a copy with prefix added to every index label,
// using the Go textual representation of the label.
func (s *Series) AddPrefix(prefix string) *Series {
	out := s.Copy()
	for i, label := range out.index {
		out.index[i] = prefix + fmt.Sprint(label)
	}
	return out
}

// AddSuffix returns a copy with suffix added to every index label.
func (s *Series) AddSuffix(suffix string) *Series {
	out := s.Copy()
	for i, label := range out.index {
		out.index[i] = fmt.Sprint(label) + suffix
	}
	return out
}
