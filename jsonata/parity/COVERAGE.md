# Upstream coverage

Pinned reference: jsonata@2.1.0, executed by the Node oracle for each expression
and data fixture. Undefined values have a separate result tag from JSON null;
errors are compared by upstream error code.

| Upstream expression surface | Go surface | Compared |
|---|---|---|
| jsonata(expression), evaluate(data) | Compile, Evaluate, Expression.Evaluate | Defined/undefined expressions and syntax handling |
| $.path, $$, named paths, backtick property names, numeric indexes | Evaluate | Nested properties, mapping arrays, singleton and sequence flattening |
| object and array constructors, dotted projections | Evaluate | Transformed JSON, omitted undefined fields and array behavior |
| $count, $sum, $average, $min, $max | Evaluate | Aggregate values, missing/null/empty data, type errors |
| $length, $uppercase, $lowercase, $join | Evaluate | String values, codepoint count, type errors |
| $exists, $string, $number, $boolean, $not | Evaluate | Definedness, basic type conversions and truthiness |
| +, -, *, /, &, =, !=, unary - | Evaluate | Scalar results, precedence, missing data and type errors |

100 cases matched the live reference. See API-DEVIATIONS.md for unsupported
JSONata syntax/functions and intentional Go adaptations.
