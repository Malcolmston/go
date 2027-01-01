# LRU Cache runnable example

Bounded generic cache with least-recently-used eviction. Consumes the published `github.com/malcolmston/lrucache@v0.1.0` module, without a replacement.

```sh
GOWORK=off go mod tidy
GOWORK=off go run .
```

See the [standalone library](https://github.com/Malcolmston/lrucache) for scope and API deviations.
