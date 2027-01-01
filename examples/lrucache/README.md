# LRU Cache runnable example

Bounded generic cache with least-recently-used eviction. Consumes the published `goported.com/lrucache@v0.2.0` module, without a replacement.

```sh
GOWORK=off go mod tidy
GOWORK=off go run .
```

See the [standalone library](https://github.com/Malcolmston/lrucache) for scope and API deviations.
