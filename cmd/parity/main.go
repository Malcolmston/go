package main

import (
	"encoding/json"
	lib "github.com/malcolmston/simple-statistics"
	"os"
)

type Input struct {
	X, Y   []float64
	P      float64
	Points [][2]float64
}
type Case struct {
	Fn    string
	Input Input
}

func run(c Case) (any, error) {
	x, y := c.Input.X, c.Input.Y
	switch c.Fn {
	case "sum":
		return lib.Sum(x), nil
	case "product":
		return lib.Product(x), nil
	case "mean":
		return lib.Mean(x)
	case "min":
		return lib.Min(x)
	case "max":
		return lib.Max(x)
	case "median":
		return lib.Median(x)
	case "variance":
		return lib.Variance(x)
	case "standardDeviation":
		return lib.StandardDeviation(x)
	case "sampleVariance":
		return lib.SampleVariance(x)
	case "sampleStandardDeviation":
		return lib.SampleStandardDeviation(x)
	case "medianAbsoluteDeviation":
		return lib.MedianAbsoluteDeviation(x)
	case "meanAbsoluteDeviation":
		return lib.MeanAbsoluteDeviation(x)
	case "rootMeanSquare":
		return lib.RootMeanSquare(x)
	case "quantile":
		return lib.Quantile(x, c.Input.P)
	case "geometricMean":
		return lib.GeometricMean(x)
	case "harmonicMean":
		return lib.HarmonicMean(x)
	case "sampleCovariance":
		return lib.SampleCovariance(x, y)
	case "sampleCorrelation":
		return lib.SampleCorrelation(x, y)
	default:
		return lib.LinearRegression(c.Input.Points)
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
