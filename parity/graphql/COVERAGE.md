# Upstream coverage

Pinned reference: GraphQL.js 16.11.0. The Node oracle calls buildSchema and
graphqlSync with the fixture's SDL, query and root data. JSON response values,
error messages, locations, and response paths are compared directly.

| Upstream surface | Go surface | Compared |
|---|---|---|
| buildSchema | BuildSchema | Object types, built-in scalars, lists, non-null types, custom query root |
| parse | Parse | Named/anonymous queries, aliases, nested selections, syntax errors |
| validate | Validate | Unknown fields, required/forbidden subselections, basic alias conflicts |
| graphqlSync | Execute | Scalars, aliases, nested JSON data, repeated fields, lists and __typename |
| Execution scalar serialization and completion | Execute | Scalar conversion, nullable and non-null values, list errors and response paths |
| GraphQL response | Result, Error | Encoded data and error messages/locations/paths |

The committed 45 cases all matched the live reference. The implementation
is not a complete GraphQL language or spec-conformance engine. See
API-DEVIATIONS.md for the explicit exclusions.
