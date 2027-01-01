package main

import (
	"encoding/json"
	"fmt"
	lib "goported.com/mathjs"
	"os"
)

type Input struct {
	A, B       float64
	N          int
	X, Y       []float64
	Xmat, Ymat [][]float64
}
type Case struct {
	Fn    string
	Input Input
}

func run(c Case) (any, error) {
	i := c.Input
	a, b := i.A, i.B
	switch c.Fn {
	case "abs":
		return lib.Abs(a)
	case "sign":
		return lib.Sign(a)
	case "ceil":
		return lib.Ceil(a)
	case "floor":
		return lib.Floor(a)
	case "fix":
		return lib.Fix(a)
	case "sin":
		return lib.Sin(a)
	case "cos":
		return lib.Cos(a)
	case "tan":
		return lib.Tan(a)
	case "exp":
		return lib.Exp(a)
	case "log":
		return lib.Log(a)
	case "log10":
		return lib.Log10(a)
	case "cbrt":
		return lib.Cbrt(a)
	case "asin":
		return lib.Asin(a)
	case "acos":
		return lib.Acos(a)
	case "atan":
		return lib.Atan(a)
	case "min":
		return lib.Min(i.X)
	case "max":
		return lib.Max(i.X)
	case "median":
		return lib.Median(i.X)
	case "prod":
		return lib.Prod(i.X)
	case "variance":
		return lib.Variance(i.X)
	case "std":
		return lib.Std(i.X)
	case "add":
		return lib.Add(a, b), nil
	case "subtract":
		return lib.Subtract(a, b), nil
	case "multiply":
		return lib.Multiply(a, b), nil
	case "divide":
		return lib.Divide(a, b)
	case "mod":
		return lib.Mod(a, b)
	case "pow":
		return lib.Pow(a, b)
	case "sqrt":
		return lib.Sqrt(a)
	case "round":
		return lib.Round(a, i.N)
	case "gcd":
		return lib.GCD(a, b)
	case "lcm":
		return lib.LCM(a, b)
	case "factorial":
		return lib.Factorial(a)
	case "combinations":
		return lib.Combinations(a, b)
	case "sum":
		return lib.Sum(i.X), nil
	case "mean":
		return lib.Mean(i.X)
	case "dot":
		return lib.Dot(i.X, i.Y)
	case "cross":
		return lib.Cross(i.X, i.Y)
	case "norm":
		return lib.Norm(i.X)
	case "matrixadd":
		return lib.MatrixAdd(i.Xmat, i.Ymat)
	case "matrixmul":
		return lib.MatrixMultiply(i.Xmat, i.Ymat)
	case "transpose":
		return lib.Transpose(i.Xmat)
	case "det":
		return lib.Determinant(i.Xmat)
	default:
		return nil, fmt.Errorf("unknown function: %s", c.Fn)
	}
}
func main() {
	var in []Case
	if json.NewDecoder(os.Stdin).Decode(&in) != nil {
		os.Exit(1)
	}
	out := make([]any, len(in))
	for i, c := range in {
		v, e := run(c)
		if e != nil {
			out[i] = map[string]string{"error": "invalid input"}
		} else {
			out[i] = v
		}
	}
	if json.NewEncoder(os.Stdout).Encode(out) != nil {
		os.Exit(1)
	}
}
