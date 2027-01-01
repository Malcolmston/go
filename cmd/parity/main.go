package main

import (
	"encoding/json"
	lib "github.com/malcolmston/mathjs"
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
	default:
		return lib.Determinant(i.Xmat)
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
