# `redis` parity coverage

| | |
| --- | --- |
| upstream oracle | `redis-server 8.2.2` (`redis-server --version` → `v=8.2.2 sha=00000000:1 malloc=libc bits=64 build=b8c0c59a9db96eb1`) |
| upstream ecosystem | `c` (`parity/redis/c/run.py` boots the real server) |
| Go module under test | `goported.com/redis v0.4.1-0.20270101125539-11432e5611e1` (published commit, no local replace) |
| Go surface compared | `Store.Do(args ...string)` — the RESP dispatcher, i.e. what a client of `redis.NewServer(store)` reaches |
| harness | `GOWORK=off go test ./parity/redis/` |
| cases | 93 scripts across 12 groups |

## How the two sides are driven

Every case is a **script of commands against a fresh, empty database**. The Go
runner builds a new `redis.New()` store per case; the upstream runner opens a new
connection and issues `FLUSHALL` per case (a new connection also guarantees no
`MULTI`/`WATCH` state leaks between cases). The compared value is

```jsonc
{"steps": [<one normalised reply per command>], "dump": [<canonical key dump>]}
```

so a divergence in **state** is caught even when every return value agreed. The
dump is `KEYS *` sorted, and for each key its `TYPE`, a TTL bucket
(`none`/`set`/`gone`) and its value (`GET`, `LRANGE 0 -1`, `HGETALL`, `SMEMBERS`,
`ZRANGE 0 -1 WITHSCORES`). The dump deliberately uses **only commands the port
can dispatch**, so building the dump never biases the comparison.

The oracle is the real server, never an already-running one: `c/run.py` picks a
free ephemeral port with `bind(0)`, starts `redis-server` on `127.0.0.1` with a
`mkdtemp` dir and `--save '' --appendonly no --appendfsync no`, waits for `PING`,
and on exit sends `SHUTDOWN NOSAVE` and removes the temp dir. Nothing is
persisted and port 6379 is never touched.

### Command input

Commands are sent as arrays of argument strings in the case JSON, so both runners
receive byte-identical input. The Go side calls `Store.Do(args...)`; the upstream
side writes the same array as a RESP2 command (`*N\r\n$len\r\n…`) on a TCP socket.
The upstream runner speaks RESP directly rather than shelling out to `redis-cli`
per command because raw RESP preserves the reply *type* that `redis-cli`'s
human-readable output flattens; `redis-cli` is still the source of the command
inventory below.

### Reply normalisation (identical on both sides)

| RESP2 reply | `Store.Do` result | JSON |
| --- | --- | --- |
| integer `:5` | `int64` | `5` (number) |
| bulk string `$3\r\nfoo` | `string` | `"foo"` |
| null bulk / null array | `nil` | `null` |
| simple string `+OK` | `redis.SimpleString` | `{"status":"OK"}` |
| array `*2` | `[]any` | `[…]` (recursive) |
| error `-ERR …` | non-nil `error` (or a panic) | `{"error":true}` |

Only *whether* a command errored is compared — never the message text. A reply
that is not valid UTF-8 is reported as `{"error":true}` by both runners, so
implementation-defined binary payloads can never masquerade as agreement.

Commands whose reply order Redis does not define are sorted on both sides before
comparison: `KEYS`, `SMEMBERS`, `SINTER`, `SUNION`, `SDIFF`, `SRANDMEMBER`,
`SPOP`, `HKEYS`, `HVALS`; `HGETALL` is sorted as field/value pairs; `SCAN`-family
replies have their key array sorted. The dump sorts keys, set members and hash
pairs the same way.

### Determinism

* No `*` stream IDs, no `SRANDMEMBER`/`SPOP` on multi-member sets, no `INFO`,
  `COMMAND`, `OBJECT REFCOUNT`-style volatile output in a compared position.
* **Expiry uses a real, short sleep, not an injected clock.** The port does offer
  `redis.NewWithClock(*ManualClock)`, but the oracle has no such hook, so the
  runners share the only mechanism both can honour: `SET … PX 120` / `PEXPIRE …
  120` followed by a `{"op":"sleep","ms":400}` step. `PTTL` replies are rounded
  up to whole seconds (`"round": 1000` on the step) so the millisecond of
  in-flight time cannot flip a comparison.
* `BITOP XOR`/`NOT` and all HyperLogLog cases end with `FLUSHALL` so that
  implementation-defined binary representations stay out of the dump; those cases
  compare `BITCOUNT`/`STRLEN`/`PFCOUNT` instead.
* Two consecutive full runs produce a byte-identical `parity.json`.

**Pub/sub is `untested`.** `SUBSCRIBE`/`PSUBSCRIBE`/`PUBLISH` cannot be scripted
in this request/reply harness: `SUBSCRIBE` puts the upstream connection into
push mode where the number and timing of out-of-band messages is not a function
of the command stream, and the port's pub/sub (`pubsub.go`) is not in the RESP
dispatch table at all, so there is nothing to compare it against. It is recorded
as `missing` in the table below on the strength of the dispatch probe, and as
`untested` in the sense that no case exercises it.

## How the upstream command surface was derived

Mechanically, from the running oracle — not from memory and not from the README:

```
$ redis-cli -p <ephemeral> COMMAND COUNT
(integer) 267
$ redis-cli -p <ephemeral> COMMAND LIST | grep -v '|' | sort   # 267 names
```

`COMMAND LIST` returns 397 rows on this server; 130 of them are container
subcommands (`acl|cat`, `object|encoding`, `xinfo|stream`, …) which are folded
into their parent, leaving exactly the 267 top-level names that `COMMAND COUNT`
reports. The harness re-derives the same list at run time (`fn:"commands"` in
`c/run.py`) and stores the totals in `parity.json`.

**Denominator: 267.** That is every top-level command this `redis-server 8.2.2`
advertises, which is more than the ~240 of a bare Redis because the 8.x build
bundles the vector-set module (`VADD`, `VCARD`, `VDIM`, `VEMB`, `VGETATTR`,
`VINFO`, `VISMEMBER`, `VLINKS`, `VRANDMEMBER`, `VREM`, `VSETATTR`, `VSIM` — 12
commands). Excluding those leaves 255 core commands. All percentages below use the observed denominator of 267.

## How each command's status was derived

Name-level reachability is measured by the harness, not inferred from typed methods.
Command cases are mapped from the command arrays and the focused `upstreamFn`
labels in those scripts. A focused failed script marks its named reachable
commands `differs`; otherwise a reachable command occurring in a passing script
is marked `match`. A command without a matching or directly focused failing
script remains `untested`. These labels measure script coverage, not exhaustive
command-option semantics or independent blame for every step in a failing script.

## Score

| Metric | Observed |
| --- | --- |
| Upstream top-level commands | 267 |
| Reachable through `Store.Do` | 131 (49.06%) |
| Match (script-based) | 119 |
| Differs (focused failing script) | 8 |
| Untested | 4 |
| Missing | 136 |
| Match among classified, reachable names | 119 / 127 (93.70%) |
| Matching names as share of upstream inventory | 44.57% |
| **Script parity** | **85/93 (91.40%)** |
| Mismatching scripts | 8 |
| Declared deviations | 0 |

| Group | Cases | Match | Mismatch |
| --- | ---: | ---: | ---: |
| bitmaps | 5 | 5 | 0 |
| errors | 9 | 9 | 0 |
| expiry | 7 | 7 | 0 |
| gaps | 23 | 16 | 7 |
| hashes | 5 | 5 | 0 |
| hyperloglog | 3 | 3 | 0 |
| keyspace | 5 | 5 | 0 |
| lists | 6 | 6 | 0 |
| sets | 4 | 4 | 0 |
| sortedsets | 10 | 10 | 0 |
| streams | 4 | 3 | 1 |
| strings | 12 | 12 | 0 |

## Remaining observed gaps

- Floating increment reply/storage precision differs on the pinned upstream
  server (which emits more decimal digits than Go's shortest float64 round trip).
- Connection-scoped MULTI/EXEC, DISCARD and WATCH/UNWATCH are not wired into
  Store.Do; four transaction scripts remain failing.
- GEO commands are typed-only; the RESP geo script fails.
- Redis native DUMP/RESTORE binary payload format remains unsupported; the
  library's Go snapshot format is distinct.
- Stream entries are not consistently represented in generic keyspace commands.

Other undispatchable names are listed below. Some reachable commands also have
partial option support: SELECT supports database 0 only; COPY is
single-database; SORT supports ordering, LIMIT and STORE but not BY/GET;
SCAN cursors are deterministic local cursors; LPOS lacks MAXLEN; ZRANGE and
ZRANGESTORE support a subset of modern options; OBJECT metadata is approximate.
Random sampling responses are bounded. No failed case was marked a deviation.

## Full inventory — all 267 observed upstream commands

| Upstream command | Go symbol | Status | Cases | Note |
| --- | --- | --- | --- | --- |
| `ACL` | — | missing | — | not dispatchable |
| `APPEND` | `Store.Do("APPEND", …)` | match | `arity-generic`, `set-empty-value`, `set-get-basic`, `wrongtype-string-ops-on-list`, `wrongtype-string-ops-on-zset` | observed in a matching script; not exhaustive |
| `ASKING` | — | missing | — | not dispatchable |
| `AUTH` | — | missing | — | not dispatchable |
| `BGREWRITEAOF` | — | missing | — | not dispatchable |
| `BGSAVE` | — | missing | — | not dispatchable |
| `BITCOUNT` | `Store.Do("BITCOUNT", …)` | match | `bitmap-bitcount`, `bitmap-bitop`, `bitmap-errors` | observed in a matching script; not exhaustive |
| `BITFIELD` | — | missing | — | not dispatchable |
| `BITFIELD_RO` | — | missing | — | not dispatchable |
| `BITOP` | `Store.Do("BITOP", …)` | match | `bitmap-bitop`, `bitmap-errors` | observed in a matching script; not exhaustive |
| `BITPOS` | `Store.Do("BITPOS", …)` | match | `bitmap-bitpos`, `bitmap-errors` | observed in a matching script; not exhaustive |
| `BLMOVE` | — | missing | — | not dispatchable |
| `BLMPOP` | — | missing | — | not dispatchable |
| `BLPOP` | — | missing | — | not dispatchable |
| `BRPOP` | — | missing | — | not dispatchable |
| `BRPOPLPUSH` | — | missing | — | not dispatchable |
| `BZMPOP` | — | missing | — | not dispatchable |
| `BZPOPMAX` | — | missing | — | not dispatchable |
| `BZPOPMIN` | — | missing | — | not dispatchable |
| `CLIENT` | — | missing | — | not dispatchable |
| `CLUSTER` | — | missing | — | not dispatchable |
| `COMMAND` | — | missing | — | not dispatchable |
| `CONFIG` | — | missing | — | not dispatchable |
| `COPY` | `Store.Do("COPY", …)` | match | `gap-rename-copy` | observed in a matching script; not exhaustive |
| `DBSIZE` | `Store.Do("DBSIZE", …)` | differs | `arity-generic`, `del-mixed-types`, `exists-del`, `expire-elapses`, `expire-negative-deletes`, `flushall-dbsize`, `gap-connection-commands`, `hash-delete-empties-key`, `hash-missing-key-replies`, `list-pop-empties-key`, `pexpire-elapses`, `set-empty-removes-key`, `stream-keyspace-invisible`, `type-of-every-kind`, `unknown-command`, `zset-empty-removes-key` | focused failing script: stream-keyspace-invisible |
| `DEBUG` | — | missing | — | not dispatchable |
| `DECR` | `Store.Do("DECR", …)` | match | `incr-decr` | observed in a matching script; not exhaustive |
| `DECRBY` | `Store.Do("DECRBY", …)` | match | `decrby-llong-min`, `incr-decr`, `wrongtype-string-ops-on-list` | observed in a matching script; not exhaustive |
| `DEL` | `Store.Do("DEL", …)` | differs | `arity-generic`, `del-mixed-types`, `exists-del`, `stream-keyspace-invisible` | focused failing script: stream-keyspace-invisible |
| `DISCARD` | — | missing | `gap-transaction-discard` | not dispatchable |
| `DUMP` | — | missing | `gap-dump-restore` | not dispatchable |
| `ECHO` | `Store.Do("ECHO", …)` | match | `gap-connection-commands` | observed in a matching script; not exhaustive |
| `EVAL` | — | missing | — | not dispatchable |
| `EVALSHA` | — | missing | — | not dispatchable |
| `EVALSHA_RO` | — | missing | — | not dispatchable |
| `EVAL_RO` | — | missing | — | not dispatchable |
| `EXEC` | — | missing | `gap-transaction-discard`, `gap-transaction-queue-error`, `gap-transaction-watch`, `gap-transactions` | not dispatchable |
| `EXISTS` | `Store.Do("EXISTS", …)` | differs | `arity-generic`, `exists-del`, `expire-elapses`, `expire-negative-deletes`, `gap-getdel-getex`, `gap-keyspace-extras`, `gap-rename-copy`, `gap-set-extras`, `hash-arity`, `hash-delete-empties-key`, `hll-basic`, `hll-empty-and-errors`, `list-pop-empties-key`, `pexpire-elapses`, `set-empty-removes-key`, `set-empty-value`, `set-ex-invalid`, `set-nx-and-xx`, `set-nx-xx`, `stream-keyspace-invisible`, `zadd-flags`, `zset-empty-removes-key` | focused failing script: stream-keyspace-invisible |
| `EXPIRE` | `Store.Do("EXPIRE", …)` | match | `expire-negative-deletes`, `expire-non-integer`, `expire-other-types`, `expire-persist`, `gap-expire-variants` | observed in a matching script; not exhaustive |
| `EXPIREAT` | `Store.Do("EXPIREAT", …)` | match | `gap-expire-variants` | observed in a matching script; not exhaustive |
| `EXPIRETIME` | `Store.Do("EXPIRETIME", …)` | match | `gap-expire-variants` | observed in a matching script; not exhaustive |
| `FAILOVER` | — | missing | — | not dispatchable |
| `FCALL` | — | missing | — | not dispatchable |
| `FCALL_RO` | — | missing | — | not dispatchable |
| `FLUSHALL` | `Store.Do("FLUSHALL", …)` | match | `bitmap-bitop`, `flushall-dbsize`, `hll-basic`, `hll-cardinality-20`, `hll-empty-and-errors`, `stream-xadd-id-rules`, `stream-xadd-xlen-xrange`, `stream-xread` | observed in a matching script; not exhaustive |
| `FLUSHDB` | — | missing | — | not dispatchable |
| `FUNCTION` | — | missing | — | not dispatchable |
| `GEOADD` | — | missing | `gap-geo` | not dispatchable |
| `GEODIST` | — | missing | `gap-geo` | not dispatchable |
| `GEOHASH` | — | missing | `gap-geo` | not dispatchable |
| `GEOPOS` | — | missing | `gap-geo` | not dispatchable |
| `GEORADIUS` | — | missing | — | not dispatchable |
| `GEORADIUSBYMEMBER` | — | missing | — | not dispatchable |
| `GEORADIUSBYMEMBER_RO` | — | missing | — | not dispatchable |
| `GEORADIUS_RO` | — | missing | — | not dispatchable |
| `GEOSEARCH` | — | missing | — | not dispatchable |
| `GEOSEARCHSTORE` | — | missing | — | not dispatchable |
| `GET` | `Store.Do("GET", …)` | match | `arity-generic`, `bitmap-bitop`, `case-insensitive-command-names`, `decrby-llong-min`, `expire-elapses`, `flushall-dbsize`, `gap-incrbyfloat`, `gap-mset-mget`, `gap-rename-copy`, `gap-setex-setnx`, `gap-setrange-getrange`, `gap-transaction-discard`, `gap-transaction-queue-error`, `gap-transaction-watch`, `gap-transactions`, `getset`, `incr-decr`, `incr-errors`, `set-empty-value`, `set-ex-clears-on-plain-set`, `set-get-basic`, `set-keepttl`, `set-nx-xx`, `wrongtype-list-ops-on-string`, `wrongtype-string-ops-on-list`, `wrongtype-string-ops-on-zset` | observed in a matching script; not exhaustive |
| `GETBIT` | `Store.Do("GETBIT", …)` | match | `bitmap-errors`, `bitmap-setbit-getbit` | observed in a matching script; not exhaustive |
| `GETDEL` | `Store.Do("GETDEL", …)` | match | `gap-getdel-getex` | observed in a matching script; not exhaustive |
| `GETEX` | `Store.Do("GETEX", …)` | match | `gap-getdel-getex` | observed in a matching script; not exhaustive |
| `GETRANGE` | `Store.Do("GETRANGE", …)` | match | `gap-setrange-getrange` | observed in a matching script; not exhaustive |
| `GETSET` | `Store.Do("GETSET", …)` | match | `arity-generic`, `getset`, `wrongtype-string-ops-on-list` | observed in a matching script; not exhaustive |
| `HDEL` | `Store.Do("HDEL", …)` | match | `hash-arity`, `hash-delete-empties-key`, `hash-missing-key-replies`, `wrongtype-hash-ops-on-list` | observed in a matching script; not exhaustive |
| `HELLO` | — | missing | — | not dispatchable |
| `HEXISTS` | `Store.Do("HEXISTS", …)` | match | `hash-basics`, `wrongtype-hash-ops-on-list` | observed in a matching script; not exhaustive |
| `HEXPIRE` | — | missing | — | not dispatchable |
| `HEXPIREAT` | — | missing | — | not dispatchable |
| `HEXPIRETIME` | — | missing | — | not dispatchable |
| `HGET` | `Store.Do("HGET", …)` | match | `gap-hash-extras`, `hash-arity`, `hash-basics`, `hash-empty-field-and-value`, `wrongtype-hash-ops-on-list` | observed in a matching script; not exhaustive |
| `HGETALL` | `Store.Do("HGETALL", …)` | match | `case-insensitive-command-names`, `hash-basics`, `hash-empty-field-and-value`, `hash-missing-key-replies`, `wrongtype-hash-ops-on-list`, `wrongtype-set-ops-on-hash` | observed in a matching script; not exhaustive |
| `HGETDEL` | — | missing | — | not dispatchable |
| `HGETEX` | — | missing | — | not dispatchable |
| `HINCRBY` | `Store.Do("HINCRBY", …)` | match | `gap-hash-extras` | observed in a matching script; not exhaustive |
| `HINCRBYFLOAT` | `Store.Do("HINCRBYFLOAT", …)` | match | `gap-hash-extras` | observed in a matching script; not exhaustive |
| `HKEYS` | `Store.Do("HKEYS", …)` | match | `hash-basics`, `hash-missing-key-replies`, `wrongtype-hash-ops-on-list` | observed in a matching script; not exhaustive |
| `HLEN` | `Store.Do("HLEN", …)` | match | `hash-basics`, `hash-delete-empties-key`, `hash-empty-field-and-value`, `hash-missing-key-replies`, `wrongtype-hash-ops-on-list` | observed in a matching script; not exhaustive |
| `HMGET` | `Store.Do("HMGET", …)` | match | `gap-hash-extras` | observed in a matching script; not exhaustive |
| `HMSET` | `Store.Do("HMSET", …)` | match | `gap-hash-extras` | observed in a matching script; not exhaustive |
| `HPERSIST` | — | missing | — | not dispatchable |
| `HPEXPIRE` | — | missing | — | not dispatchable |
| `HPEXPIREAT` | — | missing | — | not dispatchable |
| `HPEXPIRETIME` | — | missing | — | not dispatchable |
| `HPTTL` | — | missing | — | not dispatchable |
| `HRANDFIELD` | `Store.Do("HRANDFIELD", …)` | match | `gap-hash-extras` | observed in a matching script; not exhaustive |
| `HSCAN` | `Store.Do("HSCAN", …)` | match | `gap-scan` | observed in a matching script; not exhaustive |
| `HSET` | `Store.Do("HSET", …)` | match | `case-insensitive-command-names`, `del-mixed-types`, `expire-other-types`, `gap-hash-extras`, `gap-scan`, `hash-arity`, `hash-basics`, `hash-delete-empties-key`, `hash-empty-field-and-value`, `type-of-every-kind`, `wrongtype-hash-ops-on-list`, `wrongtype-set-ops-on-hash`, `wrongtype-string-ops-on-zset` | observed in a matching script; not exhaustive |
| `HSETEX` | — | missing | — | not dispatchable |
| `HSETNX` | `Store.Do("HSETNX", …)` | match | `gap-hash-extras` | observed in a matching script; not exhaustive |
| `HSTRLEN` | `Store.Do("HSTRLEN", …)` | match | `gap-hash-extras` | observed in a matching script; not exhaustive |
| `HTTL` | — | missing | — | not dispatchable |
| `HVALS` | `Store.Do("HVALS", …)` | match | `hash-basics`, `hash-missing-key-replies`, `wrongtype-hash-ops-on-list` | observed in a matching script; not exhaustive |
| `INCR` | `Store.Do("INCR", …)` | match | `arity-generic`, `gap-transaction-watch`, `gap-transactions`, `incr-decr`, `incr-errors`, `wrongtype-string-ops-on-list`, `wrongtype-string-ops-on-zset`, `zadd-flags` | observed in a matching script; not exhaustive |
| `INCRBY` | `Store.Do("INCRBY", …)` | match | `arity-generic`, `decrby-llong-min`, `incr-decr`, `incr-errors` | observed in a matching script; not exhaustive |
| `INCRBYFLOAT` | `Store.Do("INCRBYFLOAT", …)` | differs | `gap-incrbyfloat` | focused failing script: gap-incrbyfloat |
| `INFO` | — | missing | — | not dispatchable |
| `KEYS` | `Store.Do("KEYS", …)` | differs | `arity-generic`, `bitmap-errors`, `del-mixed-types`, `expire-elapses`, `flushall-dbsize`, `gap-mset-mget`, `gap-rename-copy`, `keys-glob`, `pexpire-elapses`, `stream-keyspace-invisible`, `zset-arity-and-errors` | focused failing script: stream-keyspace-invisible |
| `LASTSAVE` | — | missing | — | not dispatchable |
| `LATENCY` | — | missing | — | not dispatchable |
| `LCS` | — | missing | — | not dispatchable |
| `LINDEX` | `Store.Do("LINDEX", …)` | match | `list-arity-and-non-integer`, `list-push-pop`, `wrongtype-list-ops-on-string` | observed in a matching script; not exhaustive |
| `LINSERT` | `Store.Do("LINSERT", …)` | match | `gap-list-mutators` | observed in a matching script; not exhaustive |
| `LLEN` | `Store.Do("LLEN", …)` | match | `list-arity-and-non-integer`, `list-duplicates-and-order`, `list-pop-empties-key`, `list-pop-with-count`, `list-push-pop`, `lrange-bounds`, `pexpire-elapses`, `wrongtype-list-ops-on-string` | observed in a matching script; not exhaustive |
| `LMOVE` | `Store.Do("LMOVE", …)` | match | `gap-lmove-lmpop` | observed in a matching script; not exhaustive |
| `LMPOP` | `Store.Do("LMPOP", …)` | match | `gap-lmove-lmpop` | observed in a matching script; not exhaustive |
| `LOLWUT` | — | missing | — | not dispatchable |
| `LPOP` | `Store.Do("LPOP", …)` | match | `list-pop-empties-key`, `list-pop-with-count`, `list-push-pop`, `wrongtype-list-ops-on-string` | observed in a matching script; not exhaustive |
| `LPOS` | `Store.Do("LPOS", …)` | match | `gap-list-mutators` | observed in a matching script; not exhaustive |
| `LPUSH` | `Store.Do("LPUSH", …)` | match | `list-arity-and-non-integer`, `list-duplicates-and-order`, `list-push-pop`, `wrongtype-list-ops-on-string`, `wrongtype-string-ops-on-zset` | observed in a matching script; not exhaustive |
| `LPUSHX` | `Store.Do("LPUSHX", …)` | untested | — | no matching or directly focused failing script |
| `LRANGE` | `Store.Do("LRANGE", …)` | match | `gap-list-mutators`, `gap-lmove-lmpop`, `list-arity-and-non-integer`, `list-duplicates-and-order`, `list-pop-with-count`, `list-push-pop`, `lrange-bounds`, `wrongtype-hash-ops-on-list`, `wrongtype-list-ops-on-string`, `wrongtype-string-ops-on-list` | observed in a matching script; not exhaustive |
| `LREM` | `Store.Do("LREM", …)` | match | `gap-list-mutators` | observed in a matching script; not exhaustive |
| `LSET` | `Store.Do("LSET", …)` | match | `gap-list-mutators` | observed in a matching script; not exhaustive |
| `LTRIM` | `Store.Do("LTRIM", …)` | match | `gap-list-mutators` | observed in a matching script; not exhaustive |
| `MEMORY` | — | missing | — | not dispatchable |
| `MGET` | `Store.Do("MGET", …)` | match | `gap-mset-mget` | observed in a matching script; not exhaustive |
| `MIGRATE` | — | missing | — | not dispatchable |
| `MODULE` | — | missing | — | not dispatchable |
| `MONITOR` | — | missing | — | not dispatchable |
| `MOVE` | — | missing | — | not dispatchable |
| `MSET` | `Store.Do("MSET", …)` | match | `gap-mset-mget` | observed in a matching script; not exhaustive |
| `MSETNX` | `Store.Do("MSETNX", …)` | match | `gap-mset-mget` | observed in a matching script; not exhaustive |
| `MULTI` | — | missing | `gap-transaction-discard`, `gap-transaction-queue-error`, `gap-transaction-watch`, `gap-transactions` | not dispatchable |
| `OBJECT` | `Store.Do("OBJECT", …)` | differs | `gap-dump-restore`, `gap-keyspace-extras` | focused failing script: gap-dump-restore |
| `PERSIST` | `Store.Do("PERSIST", …)` | match | `arity-generic`, `expire-persist`, `gap-dump-restore` | observed in a matching script; not exhaustive |
| `PEXPIRE` | `Store.Do("PEXPIRE", …)` | match | `expire-negative-deletes`, `expire-non-integer`, `pexpire`, `pexpire-elapses` | observed in a matching script; not exhaustive |
| `PEXPIREAT` | `Store.Do("PEXPIREAT", …)` | untested | — | no matching or directly focused failing script |
| `PEXPIRETIME` | `Store.Do("PEXPIRETIME", …)` | match | `gap-expire-variants` | observed in a matching script; not exhaustive |
| `PFADD` | `Store.Do("PFADD", …)` | match | `hll-basic`, `hll-cardinality-20`, `hll-empty-and-errors` | observed in a matching script; not exhaustive |
| `PFCOUNT` | `Store.Do("PFCOUNT", …)` | match | `hll-basic`, `hll-cardinality-20`, `hll-empty-and-errors` | observed in a matching script; not exhaustive |
| `PFDEBUG` | — | missing | — | not dispatchable |
| `PFMERGE` | `Store.Do("PFMERGE", …)` | match | `hll-basic`, `hll-empty-and-errors` | observed in a matching script; not exhaustive |
| `PFSELFTEST` | — | missing | — | not dispatchable |
| `PING` | `Store.Do("PING", …)` | match | `gap-connection-commands` | observed in a matching script; not exhaustive |
| `PSETEX` | `Store.Do("PSETEX", …)` | match | `gap-setex-setnx` | observed in a matching script; not exhaustive |
| `PSUBSCRIBE` | — | missing | — | not dispatchable |
| `PSYNC` | — | missing | — | not dispatchable |
| `PTTL` | `Store.Do("PTTL", …)` | match | `arity-generic`, `expire-persist`, `pexpire`, `set-px` | observed in a matching script; not exhaustive |
| `PUBLISH` | — | missing | — | not dispatchable |
| `PUBSUB` | — | missing | — | not dispatchable |
| `PUNSUBSCRIBE` | — | missing | — | not dispatchable |
| `QUIT` | — | missing | — | not dispatchable |
| `RANDOMKEY` | `Store.Do("RANDOMKEY", …)` | match | `gap-keyspace-extras` | observed in a matching script; not exhaustive |
| `READONLY` | — | missing | — | not dispatchable |
| `READWRITE` | — | missing | — | not dispatchable |
| `RENAME` | `Store.Do("RENAME", …)` | match | `gap-rename-copy` | observed in a matching script; not exhaustive |
| `RENAMENX` | `Store.Do("RENAMENX", …)` | match | `gap-rename-copy` | observed in a matching script; not exhaustive |
| `REPLCONF` | — | missing | — | not dispatchable |
| `REPLICAOF` | — | missing | — | not dispatchable |
| `RESET` | — | missing | — | not dispatchable |
| `RESTORE` | — | missing | — | not dispatchable |
| `RESTORE-ASKING` | — | missing | — | not dispatchable |
| `ROLE` | — | missing | — | not dispatchable |
| `RPOP` | `Store.Do("RPOP", …)` | match | `list-pop-empties-key`, `list-pop-with-count`, `list-push-pop`, `wrongtype-list-ops-on-string` | observed in a matching script; not exhaustive |
| `RPOPLPUSH` | `Store.Do("RPOPLPUSH", …)` | match | `gap-lmove-lmpop` | observed in a matching script; not exhaustive |
| `RPUSH` | `Store.Do("RPUSH", …)` | match | `bitmap-errors`, `del-mixed-types`, `expire-other-types`, `flushall-dbsize`, `gap-keyspace-extras`, `gap-list-mutators`, `gap-lmove-lmpop`, `hll-empty-and-errors`, `list-arity-and-non-integer`, `list-duplicates-and-order`, `list-pop-empties-key`, `list-pop-with-count`, `list-push-pop`, `lrange-bounds`, `pexpire-elapses`, `type-of-every-kind`, `wrongtype-hash-ops-on-list`, `wrongtype-list-ops-on-string`, `wrongtype-string-ops-on-list` | observed in a matching script; not exhaustive |
| `RPUSHX` | `Store.Do("RPUSHX", …)` | untested | — | no matching or directly focused failing script |
| `SADD` | `Store.Do("SADD", …)` | match | `del-mixed-types`, `expire-other-types`, `gap-scan`, `gap-set-extras`, `gap-set-store`, `set-algebra`, `set-arity`, `set-basics`, `set-empty-removes-key`, `type-of-every-kind`, `wrongtype-set-ops-on-hash`, `wrongtype-string-ops-on-zset`, `wrongtype-zset-ops-on-set` | observed in a matching script; not exhaustive |
| `SAVE` | — | missing | — | not dispatchable |
| `SCAN` | `Store.Do("SCAN", …)` | match | `gap-scan` | observed in a matching script; not exhaustive |
| `SCARD` | `Store.Do("SCARD", …)` | match | `set-arity`, `set-basics`, `set-empty-removes-key`, `wrongtype-set-ops-on-hash` | observed in a matching script; not exhaustive |
| `SCRIPT` | — | missing | — | not dispatchable |
| `SDIFF` | `Store.Do("SDIFF", …)` | match | `set-algebra`, `wrongtype-set-ops-on-hash` | observed in a matching script; not exhaustive |
| `SDIFFSTORE` | `Store.Do("SDIFFSTORE", …)` | match | `gap-set-store` | observed in a matching script; not exhaustive |
| `SELECT` | `Store.Do("SELECT", …)` | match | `gap-connection-commands` | observed in a matching script; not exhaustive |
| `SET` | `Store.Do("SET", …)` | match | `arity-generic`, `bitmap-bitcount`, `bitmap-bitop`, `bitmap-bitpos`, `case-insensitive-command-names`, `decrby-llong-min`, `del-mixed-types`, `exists-del`, `expire-elapses`, `expire-negative-deletes`, `expire-non-integer`, `expire-persist`, `flushall-dbsize`, `gap-dump-restore`, `gap-expire-variants`, `gap-getdel-getex`, `gap-incrbyfloat`, `gap-keyspace-extras`, `gap-rename-copy`, `gap-scan`, `gap-setrange-getrange`, `gap-transaction-discard`, `gap-transaction-queue-error`, `gap-transaction-watch`, `gap-transactions`, `getset`, `hll-empty-and-errors`, `incr-decr`, `incr-errors`, `keys-glob`, `pexpire`, `set-empty-value`, `set-ex-clears-on-plain-set`, `set-ex-invalid`, `set-get-basic`, `set-keepttl`, `set-nx-and-xx`, `set-nx-xx`, `set-px`, `type-of-every-kind`, `wrongtype-list-ops-on-string`, `wrongtype-string-ops-on-list` | observed in a matching script; not exhaustive |
| `SETBIT` | `Store.Do("SETBIT", …)` | match | `bitmap-errors`, `bitmap-setbit-getbit` | observed in a matching script; not exhaustive |
| `SETEX` | `Store.Do("SETEX", …)` | match | `gap-setex-setnx` | observed in a matching script; not exhaustive |
| `SETNX` | `Store.Do("SETNX", …)` | match | `gap-setex-setnx` | observed in a matching script; not exhaustive |
| `SETRANGE` | `Store.Do("SETRANGE", …)` | match | `gap-setrange-getrange` | observed in a matching script; not exhaustive |
| `SHUTDOWN` | — | missing | — | not dispatchable |
| `SINTER` | `Store.Do("SINTER", …)` | match | `set-algebra`, `set-arity`, `wrongtype-set-ops-on-hash` | observed in a matching script; not exhaustive |
| `SINTERCARD` | `Store.Do("SINTERCARD", …)` | match | `gap-set-store` | observed in a matching script; not exhaustive |
| `SINTERSTORE` | `Store.Do("SINTERSTORE", …)` | match | `gap-set-store` | observed in a matching script; not exhaustive |
| `SISMEMBER` | `Store.Do("SISMEMBER", …)` | match | `set-arity`, `set-basics`, `wrongtype-set-ops-on-hash` | observed in a matching script; not exhaustive |
| `SLAVEOF` | — | missing | — | not dispatchable |
| `SLOWLOG` | — | missing | — | not dispatchable |
| `SMEMBERS` | `Store.Do("SMEMBERS", …)` | match | `gap-set-extras`, `gap-set-store`, `set-arity`, `set-basics`, `wrongtype-set-ops-on-hash`, `wrongtype-zset-ops-on-set` | observed in a matching script; not exhaustive |
| `SMISMEMBER` | `Store.Do("SMISMEMBER", …)` | match | `gap-set-extras` | observed in a matching script; not exhaustive |
| `SMOVE` | `Store.Do("SMOVE", …)` | match | `gap-set-extras` | observed in a matching script; not exhaustive |
| `SORT` | `Store.Do("SORT", …)` | match | `gap-keyspace-extras` | observed in a matching script; not exhaustive |
| `SORT_RO` | — | missing | — | not dispatchable |
| `SPOP` | `Store.Do("SPOP", …)` | match | `gap-set-extras` | observed in a matching script; not exhaustive |
| `SPUBLISH` | — | missing | — | not dispatchable |
| `SRANDMEMBER` | `Store.Do("SRANDMEMBER", …)` | match | `gap-set-extras` | observed in a matching script; not exhaustive |
| `SREM` | `Store.Do("SREM", …)` | match | `set-arity`, `set-basics`, `set-empty-removes-key`, `wrongtype-set-ops-on-hash` | observed in a matching script; not exhaustive |
| `SSCAN` | `Store.Do("SSCAN", …)` | match | `gap-scan` | observed in a matching script; not exhaustive |
| `SSUBSCRIBE` | — | missing | — | not dispatchable |
| `STRLEN` | `Store.Do("STRLEN", …)` | match | `arity-generic`, `bitmap-bitop`, `bitmap-setbit-getbit`, `gap-setrange-getrange`, `set-empty-value`, `set-get-basic`, `wrongtype-string-ops-on-list`, `wrongtype-string-ops-on-zset` | observed in a matching script; not exhaustive |
| `SUBSCRIBE` | — | missing | — | not dispatchable |
| `SUBSTR` | `Store.Do("SUBSTR", …)` | untested | — | no matching or directly focused failing script |
| `SUNION` | `Store.Do("SUNION", …)` | match | `set-algebra`, `wrongtype-set-ops-on-hash` | observed in a matching script; not exhaustive |
| `SUNIONSTORE` | `Store.Do("SUNIONSTORE", …)` | match | `gap-set-store` | observed in a matching script; not exhaustive |
| `SUNSUBSCRIBE` | — | missing | — | not dispatchable |
| `SWAPDB` | — | missing | — | not dispatchable |
| `SYNC` | — | missing | — | not dispatchable |
| `TIME` | — | missing | — | not dispatchable |
| `TOUCH` | `Store.Do("TOUCH", …)` | match | `gap-keyspace-extras` | observed in a matching script; not exhaustive |
| `TTL` | `Store.Do("TTL", …)` | match | `arity-generic`, `case-insensitive-command-names`, `expire-elapses`, `expire-negative-deletes`, `expire-non-integer`, `expire-other-types`, `expire-persist`, `gap-expire-variants`, `gap-getdel-getex`, `gap-setex-setnx`, `pexpire`, `set-ex-clears-on-plain-set`, `set-keepttl`, `set-px` | observed in a matching script; not exhaustive |
| `TYPE` | `Store.Do("TYPE", …)` | differs | `arity-generic`, `bitmap-setbit-getbit`, `gap-dump-restore`, `gap-geo`, `hash-delete-empties-key`, `hll-basic`, `incr-decr`, `list-pop-empties-key`, `pexpire-elapses`, `set-empty-removes-key`, `stream-keyspace-invisible`, `type-of-every-kind`, `wrongtype-list-ops-on-string`, `wrongtype-string-ops-on-list`, `zset-empty-removes-key` | focused failing script: stream-keyspace-invisible |
| `UNLINK` | `Store.Do("UNLINK", …)` | match | `gap-keyspace-extras` | observed in a matching script; not exhaustive |
| `UNSUBSCRIBE` | — | missing | — | not dispatchable |
| `UNWATCH` | — | missing | `gap-transaction-watch` | not dispatchable |
| `VADD` | — | missing | — | not dispatchable |
| `VCARD` | — | missing | — | not dispatchable |
| `VDIM` | — | missing | — | not dispatchable |
| `VEMB` | — | missing | — | not dispatchable |
| `VGETATTR` | — | missing | — | not dispatchable |
| `VINFO` | — | missing | — | not dispatchable |
| `VISMEMBER` | — | missing | — | not dispatchable |
| `VLINKS` | — | missing | — | not dispatchable |
| `VRANDMEMBER` | — | missing | — | not dispatchable |
| `VREM` | — | missing | — | not dispatchable |
| `VSETATTR` | — | missing | — | not dispatchable |
| `VSIM` | — | missing | — | not dispatchable |
| `WAIT` | — | missing | — | not dispatchable |
| `WAITAOF` | — | missing | — | not dispatchable |
| `WATCH` | — | missing | `gap-transaction-watch` | not dispatchable |
| `XACK` | — | missing | — | not dispatchable |
| `XACKDEL` | — | missing | — | not dispatchable |
| `XADD` | `Store.Do("XADD", …)` | differs | `stream-keyspace-invisible`, `stream-xadd-id-rules`, `stream-xadd-xlen-xrange`, `stream-xread` | focused failing script: stream-keyspace-invisible |
| `XAUTOCLAIM` | — | missing | — | not dispatchable |
| `XCLAIM` | — | missing | — | not dispatchable |
| `XDEL` | — | missing | — | not dispatchable |
| `XDELEX` | — | missing | — | not dispatchable |
| `XGROUP` | — | missing | — | not dispatchable |
| `XINFO` | — | missing | — | not dispatchable |
| `XLEN` | `Store.Do("XLEN", …)` | match | `stream-keyspace-invisible`, `stream-xadd-id-rules`, `stream-xadd-xlen-xrange` | observed in a matching script; not exhaustive |
| `XPENDING` | — | missing | — | not dispatchable |
| `XRANGE` | `Store.Do("XRANGE", …)` | match | `stream-xadd-id-rules`, `stream-xadd-xlen-xrange` | observed in a matching script; not exhaustive |
| `XREAD` | `Store.Do("XREAD", …)` | match | `stream-xread` | observed in a matching script; not exhaustive |
| `XREADGROUP` | — | missing | — | not dispatchable |
| `XREVRANGE` | — | missing | — | not dispatchable |
| `XSETID` | — | missing | — | not dispatchable |
| `XTRIM` | — | missing | — | not dispatchable |
| `ZADD` | `Store.Do("ZADD", …)` | match | `del-mixed-types`, `expire-other-types`, `gap-scan`, `gap-zset-extras`, `gap-zset-lex`, `type-of-every-kind`, `wrongtype-string-ops-on-zset`, `wrongtype-zset-ops-on-set`, `zadd-flags`, `zrange-bounds`, `zrangebyscore`, `zset-arity-and-errors`, `zset-basics`, `zset-empty-removes-key`, `zset-fractional-scores`, `zset-infinite-scores`, `zset-large-scores`, `zset-ties-sort-lexically` | observed in a matching script; not exhaustive |
| `ZCARD` | `Store.Do("ZCARD", …)` | match | `gap-geo`, `gap-zset-extras`, `wrongtype-zset-ops-on-set`, `zadd-flags`, `zset-arity-and-errors`, `zset-basics`, `zset-empty-removes-key` | observed in a matching script; not exhaustive |
| `ZCOUNT` | `Store.Do("ZCOUNT", …)` | match | `gap-zset-extras` | observed in a matching script; not exhaustive |
| `ZDIFF` | — | missing | — | not dispatchable |
| `ZDIFFSTORE` | — | missing | — | not dispatchable |
| `ZINCRBY` | `Store.Do("ZINCRBY", …)` | match | `gap-zset-extras` | observed in a matching script; not exhaustive |
| `ZINTER` | — | missing | — | not dispatchable |
| `ZINTERCARD` | — | missing | — | not dispatchable |
| `ZINTERSTORE` | — | missing | — | not dispatchable |
| `ZLEXCOUNT` | `Store.Do("ZLEXCOUNT", …)` | match | `gap-zset-lex` | observed in a matching script; not exhaustive |
| `ZMPOP` | — | missing | — | not dispatchable |
| `ZMSCORE` | — | missing | — | not dispatchable |
| `ZPOPMAX` | `Store.Do("ZPOPMAX", …)` | match | `gap-zset-extras` | observed in a matching script; not exhaustive |
| `ZPOPMIN` | `Store.Do("ZPOPMIN", …)` | match | `gap-zset-extras` | observed in a matching script; not exhaustive |
| `ZRANDMEMBER` | — | missing | — | not dispatchable |
| `ZRANGE` | `Store.Do("ZRANGE", …)` | match | `gap-zset-extras`, `gap-zset-lex`, `wrongtype-string-ops-on-zset`, `wrongtype-zset-ops-on-set`, `zrange-bounds`, `zset-arity-and-errors`, `zset-basics`, `zset-fractional-scores`, `zset-infinite-scores`, `zset-large-scores`, `zset-ties-sort-lexically` | observed in a matching script; not exhaustive |
| `ZRANGEBYLEX` | `Store.Do("ZRANGEBYLEX", …)` | match | `gap-zset-lex` | observed in a matching script; not exhaustive |
| `ZRANGEBYSCORE` | `Store.Do("ZRANGEBYSCORE", …)` | match | `wrongtype-zset-ops-on-set`, `zrangebyscore` | observed in a matching script; not exhaustive |
| `ZRANGESTORE` | `Store.Do("ZRANGESTORE", …)` | match | `gap-zset-lex` | observed in a matching script; not exhaustive |
| `ZRANK` | `Store.Do("ZRANK", …)` | match | `wrongtype-zset-ops-on-set`, `zset-basics`, `zset-ties-sort-lexically` | observed in a matching script; not exhaustive |
| `ZREM` | `Store.Do("ZREM", …)` | match | `wrongtype-zset-ops-on-set`, `zset-arity-and-errors`, `zset-basics`, `zset-empty-removes-key` | observed in a matching script; not exhaustive |
| `ZREMRANGEBYLEX` | — | missing | — | not dispatchable |
| `ZREMRANGEBYRANK` | `Store.Do("ZREMRANGEBYRANK", …)` | match | `gap-zset-extras` | observed in a matching script; not exhaustive |
| `ZREMRANGEBYSCORE` | `Store.Do("ZREMRANGEBYSCORE", …)` | match | `gap-zset-extras` | observed in a matching script; not exhaustive |
| `ZREVRANGE` | `Store.Do("ZREVRANGE", …)` | match | `zrange-bounds`, `zset-basics`, `zset-ties-sort-lexically` | observed in a matching script; not exhaustive |
| `ZREVRANGEBYLEX` | `Store.Do("ZREVRANGEBYLEX", …)` | match | `gap-zset-lex` | observed in a matching script; not exhaustive |
| `ZREVRANGEBYSCORE` | `Store.Do("ZREVRANGEBYSCORE", …)` | match | `gap-zset-lex` | observed in a matching script; not exhaustive |
| `ZREVRANK` | `Store.Do("ZREVRANK", …)` | match | `zset-basics` | observed in a matching script; not exhaustive |
| `ZSCAN` | `Store.Do("ZSCAN", …)` | match | `gap-scan` | observed in a matching script; not exhaustive |
| `ZSCORE` | `Store.Do("ZSCORE", …)` | match | `gap-zset-extras`, `wrongtype-zset-ops-on-set`, `zadd-flags`, `zset-arity-and-errors`, `zset-basics`, `zset-fractional-scores`, `zset-infinite-scores`, `zset-large-scores` | observed in a matching script; not exhaustive |
| `ZUNION` | — | missing | — | not dispatchable |
| `ZUNIONSTORE` | — | missing | — | not dispatchable |
