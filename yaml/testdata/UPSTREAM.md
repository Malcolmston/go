# Vendored upstream conformance corpus

## Source

- **Repository:** <https://github.com/yaml/yaml-test-suite>
- **Branch:** `data` (the generated, one-directory-per-case form of `src/*.yaml`)
- **Commit:** `6ad3d2c62885d82fc349026c136ef560838fdf3d`
- **Generated from `main` commit:** `da267a5c4782e7361e82889e76c0dc7df0e1e870`
- **Retrieved:** 2026-07-24
- **Vendored into:** `testdata/yaml-test-suite/<case id>/`

The YAML Test Suite is the canonical, language-agnostic YAML conformance corpus:
the same cases are used to score PyYAML, libyaml, js-yaml, SnakeYAML, and
go-yaml at <https://matrix.yaml.info/>.

## License / attribution

The YAML Test Suite is distributed under the MIT license, Copyright (c) 2020
Ingy döt Net. The vendored case files here are unmodified copies. Full license
text: <https://github.com/yaml/yaml-test-suite/blob/main/License>.

```
Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## What was vendored

Upstream (at the commit above) contains **402** cases, counting the numbered
sub-cases (`UKK6/00`, `UKK6/01`, …) that upstream splits out of a single source
file. This port vendors **373** of them (92.8%).

Per case directory only four upstream files are copied:

| file      | purpose here                                                     |
|-----------|------------------------------------------------------------------|
| `in.yaml` | the input fed to `Decoder.Decode`                                |
| `in.json` | expected value stream, deep-compared after numeric normalization |
| `error`   | marker: the input MUST fail to parse                             |
| `===`     | the human-readable case label, used in the subtest name          |

`test.event`, `out.yaml`, and `emit.yaml` were **not** vendored. `test.event` is
the suite's parser event-stream DSL; asserting against it would require a
public streaming-event API, which this package's contract (`Marshal`,
`Unmarshal`, `Decoder`, `Encoder`, `Node`) does not expose. `out.yaml` /
`emit.yaml` encode one particular emitter's whitespace and quoting choices,
which are not normative for round-tripping.

### Included (373)

**279 value cases** — have `in.json` and no `error` marker. Each YAML document is
decoded into an `any` and deep-compared with the corresponding JSON value:

```
229Q 26DV 27NA 2AUY 2EBW 2G84/02 2G84/03 2LFX 2SXE 2XXW 33X3 35KP
36F6 3ALJ 3GZX 3MYT 3R3P 3RLN/00 3RLN/01 3RLN/02 3RLN/03 3RLN/04 3RLN/05 3UYS
4CQQ 4GC6 4MUZ/00 4MUZ/01 4MUZ/02 4Q9F 4QFQ 4RWC 4UYU 4V8U 4WA9 4ZYM
52DL 54T7 565N 57H4 58MP 5BVJ 5C5M 5GBF 5KJE 5MUD 5NYZ 5T43
5TYM 5WE3 652Z 65WH 6BCT 6CA3 6CK3 6FWR 6H3V 6HB6 6JQW 6JWB
6KGN 6LVF 6SLA 6VJK 6WLZ 6WPF 6XDY 6ZKB 735Y 74H7 753E 7A4E
7BMT 7BUB 7FWL 7T8X 7TMG 7W2P 7Z25 7ZZ5 82AN 87E4 8CWC 8G76
8KB6 8MK2 8QBE 8UDB 8XYN 93JH 93WF 96L6 96NN/00 96NN/01 98YD 9BXH
9DXL 9FMG 9J7A 9KAX 9MQT/00 9SA2 9SHH 9TFX 9U5K 9WXW 9YRD A2M4
A6F9 A984 AB8U AVM7 AZ63 AZW3 B3HG BEC7 BU8L C2DT C4HZ CC74
CN3R CPZ3 CT4Q CUP7 D83L D88J D9TU DBG4 DC7X DE56/00 DE56/01 DE56/02
DE56/03 DE56/04 DE56/05 DHP8 DK3J DK95/00 DK95/02 DK95/03 DK95/04 DK95/05 DK95/07 DK95/08
DWX9 E76Z EHF6 EX5H EXG3 F2C7 F3CP F6MC F8F9 FBC9 FP8R FQ7F
FTA2 FUP4 G4RS G992 GH63 H2RW H3Z8 HM87/00 HM87/01 HMK4 HMQ5 HS5T
HWV9 J3BT J5UC J7PZ J7VC J9HZ JEF9/00 JEF9/01 JEF9/02 JHB9 JQ4R JR7V
JS2J JTV5 K3WX K4SU K527 K54U K858 KH5V/00 KH5V/01 KH5V/02 KMK3 KSS4
L24T/00 L24T/01 L383 L94M L9U5 LE5A LP6E LQZ7 M29M M5C3 M6YH M7A3
M7NX M9B4 MJS9 MUS6/02 MUS6/03 MUS6/04 MUS6/05 MUS6/06 MXS3 MYW6 MZX3 NAT4
NB6Z NJ66 NP9H P2AD P76L P94K PBJ2 PRH3 PUW8 Q5MG Q88A Q8AD
QF4Y QT73 R4YG R52L RLU9 RR7F RTP8 RZT7 S4JQ S4T7 S7BG S9E8
SKE5 SM9W/00 SSW6 SYW4 T26H T4YY T5N4 TE2A TL85 TS54 U3C3 U3XV
U9NS UDM2 UDR7 UGM3 UKK6/01 UT92 UV7Q V55R VJP3/01 W42U W4TN W5VH
WZ62 X8DW XLQ9 XV9V Y2GN Y79Y/001 Y79Y/002 Y79Y/010 YD5X Z67P Z9M4 ZF4X
ZH7C ZK9H ZWK4
```

**94 error cases** — carry an `error` marker; decoding the stream must return a
non-nil error:

```
236B 2CMS 2G84/00 2G84/01 3HFZ 4EJS 4H7K 4HVU 4JVG 55WF 5LLU 5TRB
5U3A 62EZ 6JTT 6S55 7LBH 7MNF 8XDJ 9C9N 9CWY 9HCY 9JBA 9KBC
9MAG 9MMA 9MQT/01 B63P BD7L BF9H BS4K C2SP CML9 CQ3W CTN5 CVW2
CXX2 D49Q DK4H DK95/01 DK95/06 DMG6 EB22 EW3V G5U8 G7JE G9HC GDY7
GT5M H7J7 H7TQ HRE5 HU3P JKF3 JY7Z KS4U LHL4 MUS6/00 MUS6/01 N4JP
N782 P2EQ Q4CL QB6E QLJ7 RHX7 RXY3 S4GJ S98Z SF5V SR86 SU5Z
SU74 SY6V T833 TD5N U44R U99R VJP3/00 W9L4 X4QW Y79Y/000 Y79Y/003 Y79Y/004
Y79Y/005 Y79Y/006 Y79Y/007 Y79Y/008 Y79Y/009 YJV2 ZCZ6 ZL4Z ZVH3 ZXT5
```

Three of the error cases (`9MQT/01`, `DK95/01`, `DK95/06`) also ship an
`in.json`; upstream keeps it for reference but the `error` marker is normative,
so the harness treats them as error cases.

### Excluded (29)

Every excluded case is one that has **neither** `in.json` **nor** an `error`
marker — i.e. the input is valid YAML but its value is not expressible as JSON
(complex/non-scalar mapping keys, tag-only or anchor-only empty nodes, duplicate
or empty keys whose JSON rendering would be ambiguous), so there is nothing to
deep-compare against without an event-stream API. They were dropped because the
harness would have no assertion to make, not because this port fails them:

```
2JQS 4ABK 4FJ6 6BFJ 6M2F 6PBE 9MMW CFD4 DFF7 FH7J FRK4 KK5P
LX3P M2N8/00 M2N8/01 M5DY NHX8 NKF9 PW8X Q9WF RZP5 S3PD SBG9 SM9W/01
UKK6/00 UKK6/02 V9D5 X38W XW4D
```

Nothing else was dropped: every upstream case with an expected value or an
expected failure is vendored and run.

## Harness

`upstream_parity_test.go` walks this directory. The numeric normalization rule
(YAML ints and floats are both compared as `float64`, matching `encoding/json`'s
single numeric type) is documented on `normalize` there, along with the
`knownGaps` allowlist that keeps CI green while still measuring and logging the
true score.
