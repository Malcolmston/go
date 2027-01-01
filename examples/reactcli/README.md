# React CLI example

Run the published CLI help without modifying the filesystem. The Go tool directive in this example’s go.mod pins the executable to v0.1.0.

```sh
GOWORK=off go mod tidy
GOWORK=off go run .
```

For a new sandbox, use this minimal module file before resolving dependencies:

```go
module sandbox

go 1.24.7

require github.com/malcolmston/reactcli v0.1.0

tool github.com/malcolmston/reactcli
```
