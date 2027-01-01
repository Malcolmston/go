# Portfolio API gap audit

Baseline: aggregator [`7cb99ef93f34`](https://github.com/Malcolmston/go/commit/7cb99ef93f345a5da077bf13c123104e68f08621), 106 pinned Go repositories. This is an evidence-based triage of committed reports and inventories, not a fresh run of every upstream. README and API-deviation documents at each pin were reviewed. Export counts are deduplicated names in generated Go documentation (including subpackages); they are **not** estimates of compatibility. The snapshot is intentionally retained even as submodule pins change.

## How to read the audit

- **Case evidence** is the stored parity artifact, which may be older than the current submodule and sometimes refers to a released Go version. A matched test only establishes that one tested input matched.
- **API inventory** counts classified coverage-table rows, sometimes grouping multiple APIs or overloads. It is not an exact upstream symbol count. A dash means the inventory is absent, not that zero gaps exist.
- The original used for the test is shown explicitly. Puppeteer's stored tests compare HTML/HTTP libraries rather than real browser automation; React CLI is a Go-native tool and has no single equivalent upstream.
- Where case counts do not reconcile, do not compute a new percentage; rerun the original + current Go pin before interpreting the score.
- P0: React/CLI (requested), invalid or missing critical oracle; P1: substantial documented missing rows or failing cases; P2: insufficient inventory or inconsistent artifact; P3: smaller documented backlog. P3 is NOT a claim of completeness.

## Highest-priority work

| Library | Major gap / next action |
|---|---|
| React | Separate SSR parity from DOM/hydration, event/lifecycle, scheduler/concurrency, streaming and server-component semantics. Do not treat SSR case parity as full React parity. |
| React CLI | Nest under React as a submodule; compare against ecosystem capabilities (scaffold, dev server, production build, refresh, asset pipeline, diagnostics) instead of claiming npm API equivalence. |
| Puppeteer | Browser automation is largely absent. Choose and document the real browser-runtime scope and replace indirect parity with actual Puppeteer tests for ordinary browser operations. |
| D3 | No baseline parity report; create pinned upstream export inventory and differential tests for the existing non-DOM packages, then assess selections, transitions, drag/zoom and browser-related scope. |
| Pandas | DataFrame/Series index, null, alignment, aggregation, dtype, joining and I/O gaps; prioritize common operations and compare directly to pinned pandas. |
| SQLite | SQL functions, query semantics and schema/transaction behavior; document intentionally unsupported extension surfaces. |
| Redis | Command families and data structure semantics; distinguish local engine/library from full upstream server. |
| Express | Router and middleware semantics, request/response methods, overloads and legacy API; score current Go version against original. |
| PDFKit | Core document creation, text/layout, images, font and vector semantics; investigate high mismatch rate. |
| Other scoped ports | MathJS, date-fns, SciPy, scikit-learn, NetworkX and others require full original inventory independent of successful subset cases. |

## All repositories

Missing/diff/untested are **inventory rows**. Cases show matches/total, with reported mismatches and deviations separately. See [machine-readable snapshot](../data/port-gap-audit.json) for source pins, flags and gap examples.

| Priority | Library | Recorded matches / cases | Mismatches | Deviations | Missing | Differs | Untested | Upstream oracle |
|---|---|---:|---:|---:|---:|---:|---:|---|
| P0 | [puppeteer](https://github.com/malcolmston/puppeteer/tree/b6aa2da3cfd3a801e5bf346868be5e6705ee3f99) | 185 / 197 | 5 | 7 | 281 | 19 | 64 | cheerio@1.0.0 + tough-cookie@5.1.2 + node WHATWG fetch/URL |
| P0 | [react](https://github.com/Malcolmston/react/tree/158259ad5f31668285fbc43c8253730157b373e9) | 481 / 483 | 0 | 2 | 14 | 2 | 37 | react@19.2.7 react-dom@19.2.7 |
| P0 | [d3](https://github.com/Malcolmston/d3/tree/dd640623dfcf733a06d73768a3ad3991e7583727) | — / — | — | — | — | — | — | — |
| P0 | [reactcli](https://github.com/Malcolmston/reactcli/tree/7b689d3acfd8e21b603a0ddf8845bd2dbc5d80d2) | — / — | — | — | — | — | — | — |
| P1 | [pandas](https://github.com/malcolmston/pandas/tree/7e369bc2c66a15e893478a03a18a0db89f77cc99) | 174 / 217 | 42 | 1 | 492 | 19 | 35 | pandas==2.3.3 |
| P1 | [sqlite](https://github.com/malcolmston/sqlite/tree/29ebed23b84d03b0df22ea684a47f3f2433087bd) | 296 / 428 | 132 | 0 | 299 | 4 | 0 | sqlite3@3.45.3 |
| P1 | [redis](https://github.com/malcolmston/redis/tree/f74bee2b991630edd57743e45eec837d3ea256ac) | 62 / 93 | 31 | 0 | 203 | 13 | 0 | redis-server@8.2.2 |
| P1 | [express](https://github.com/malcolmston/express/tree/06bf52c03d6cb1d39c77967d07458b74c3c802a0) | 182 / 184 | 2 | 1 | 104 | 29 | 67 | express@4.21.2 |
| P1 | [pdfkit](https://github.com/malcolmston/pdfkit/tree/857c462c84f5f55ea6a25874c5b31323768bf030) | 8 / 119 | 111 | 0 | 81 | 36 | 3 | pdfkit@0.15.1 |
| P1 | [axios](https://github.com/malcolmston/axios/tree/0020139f7726aebd21e6c657615719e5180e10ae) | 149 / 151 | 0 | 2 | 61 | 28 | 18 | axios@1.7.9 |
| P1 | [moment](https://github.com/malcolmston/moment/tree/e5d96a99ef23352663d943276eec62bfeef71c08) | 1621 / 1731 | 105 | 5 | 53 | 22 | 18 | moment@2.30.1 |
| P1 | [handlebars](https://github.com/malcolmston/handlebars/tree/be93e3763eefc4413b213d93143b295334823f19) | 207 / 236 | 29 | 0 | 35 | 6 | 3 | handlebars@4.7.8 |
| P1 | [jq](https://github.com/Malcolmston/jq/tree/4c89e2668008d1c803337582ef6540d620f484d5) | 503 / 574 | 58 | 13 | 32 | 21 | 0 | jq@1.7.1 |
| P1 | [quartz](https://github.com/malcolmston/quartz/tree/f2c1d7b7b70a28764325729cace1e6c626951889) | 158 / 225 | 67 | 0 | 30 | 21 | 15 | org.quartz-scheduler:quartz@2.5.0 |
| P1 | [fastmcp](https://github.com/malcolmston/fastmcp/tree/4993d577624c2d43f3bea0b1df71125a8c3ef857) | 55 / 110 | 55 | 0 | 30 | 17 | 21 | fastmcp@3.4.6 |
| P1 | [migrate](https://github.com/malcolmston/migrate/tree/6246c60865e10797ef4851d0b7f0f93e862d8558) | 44 / 86 | 42 | 0 | 22 | 30 | 12 | rails/rails activerecord@8.0.2 (sqlite3 gem 2.7.4, SQLite backend) |
| P1 | [rrule](https://github.com/Malcolmston/rrule/tree/59c285c332cd64468cf0482efac4ec4461ca6cd3) | 224 / 261 | 37 | 0 | 21 | 12 | 5 | python-dateutil@2.9.0.post0 |
| P1 | [matplotlib](https://github.com/malcolmston/matplotlib/tree/1b42add0376469daff62831b0fde7fe02d6530a6) | 61 / 103 | 42 | 0 | 17 | 23 | 15 | matplotlib@3.10.0 |
| P1 | [sharp](https://github.com/malcolmston/sharp/tree/e874a7b0b3f8c834a7b5c8d318b34441f36ed097) | 213 / 327 | 114 | 0 | 15 | 30 | 4 | sharp@0.33.5 |
| P1 | [chalk](https://github.com/malcolmston/chalk/tree/24c7532d7d7dcb17695643f1b16de863f3f9f1f8) | 578 / 680 | 96 | 6 | 13 | 15 | 5 | chalk@5.3.0 |
| P1 | [lucene](https://github.com/malcolmston/lucene/tree/f6877e27465896ecbfe6e22b4efbcfb873f05977) | 179 / 237 | 58 | 0 | 13 | 25 | 11 | lucene@9.11.1 |
| P1 | [oban](https://github.com/malcolmston/oban/tree/7147ddc015945aaed90fd4c9816605e1c9347721) | 136 / 165 | 29 | 0 | 12 | 7 | 67 | oban@2.23.1 |
| P1 | [yaml](https://github.com/Malcolmston/yaml/tree/c8ede97a2b6bb9c9a3cf2435d1b270491c056a9c) | 990 / 1071 | 74 | 7 | 11 | 25 | 30 | yaml@2.6.1+yaml-test-suite@da267a5c4782e7361e82889e76c0dc7df0e1e870 |
| P1 | [jest](https://github.com/malcolmston/jest/tree/fc19c60ec8b32cdc373f6a89998c44a3d78ad6e0) | 311 / 369 | 31 | 27 | 10 | 12 | 3 | expect@29.7.0 + jest-mock@29.7.0 (group-specific pins) |
| P1 | [algebra](https://github.com/malcolmston/algebra/tree/16fe1b04fc99b2e1a92ebe51cb562aadaac595a1) | 265 / 292 | 27 | — | 10 | 12 | 2 | sympy@1.14.0 |
| P1 | [liveview](https://github.com/malcolmston/liveview/tree/f162453b8ae0d84741acb709a3f843a0e3654dbc) | 69 / 94 | 25 | 0 | 9 | 6 | 67 | phoenix_live_view@1.2.9 |
| P1 | [prisma](https://github.com/malcolmston/prisma/tree/7e292b5c8fee174de8cf96df2a2fe1159d7b1946) | 81 / 112 | 31 | 0 | 7 | 4 | 4 | prisma@5.22.0 |
| P1 | [morgan](https://github.com/malcolmston/morgan/tree/f2c1517c661f23c36bfd01b158ca8d0de7e22eda) | 66 / 98 | 32 | — | 3 | 14 | 2 | morgan@1.10.0 |
| P1 | [opencv](https://github.com/malcolmston/opencv/tree/77c72ed89ee2ab67729d1199a4e4e2773d7489e8) | 582 / 751 | 168 | 1 | 0 | 62 | 0 | opencv-python@4.11.0 |
| P2 | [socket.io](https://github.com/malcolmston/socketio/tree/26a4323709033ad56f2f17d2940585a9823bcada) | 160 / 165 | 5 | 5 | 44 | 27 | 16 | engine.io-parser@5.2.3; socket.io-parser@4.2.7; socket.io@4.8.1 + socket.io-client@4.8.1 |
| P2 | [nodemailer](https://github.com/malcolmston/nodemailer/tree/2fceaf1d9680134b568397ced742176342d656bf) | 0 / 86 | 8 | 0 | 27 | 19 | 17 | nodemailer@6.9.16 |
| P2 | [ajv](https://github.com/Malcolmston/ajv/tree/6c74cde140fe434e4160820924c1058972e35cba) | 98 / 98 | 0 | 0 | — | — | — | ajv@8.21.0 |
| P2 | [bigjs](https://github.com/Malcolmston/bigjs/tree/af5b74856496fabc5ab506d65e87ae2f9fca7a68) | 236 / 236 | 0 | 0 | — | — | — | big.js@7.0.1 |
| P2 | [bignumber](https://github.com/Malcolmston/bignumber/tree/59a7447a44b6ffddb33d19a88103bf9f57c5b177) | 245 / 245 | 0 | 0 | — | — | — | bignumber.js@11.2.0 |
| P2 | [camelcase](https://github.com/Malcolmston/camelcase/tree/177c1be91e41d9c292ce81b444f9c32d5029e59c) | 61 / 61 | 0 | 0 | — | — | — | camelcase@10.0.1 |
| P2 | [chroma](https://github.com/Malcolmston/chroma/tree/7b18334dc9757c22f943e6824a34c7883f99e789) | 147 / 147 | 0 | 0 | — | — | — | chroma-js@3.3.2 |
| P2 | [color](https://github.com/Malcolmston/color/tree/fc2d6d3d2c0bf710192438ebb6fa9209f9f1f19d) | 166 / 166 | 0 | 0 | — | — | — | color@5.0.3 |
| P2 | [cronparser](https://github.com/Malcolmston/cronparser/tree/7bed1892a8dc25cbd35b8ba7b99f4a2f8a947ddb) | 48 / 48 | 0 | 0 | — | — | — | cron-parser@5.12.1 |
| P2 | [csstree](https://github.com/Malcolmston/csstree/tree/9fc8df469b2f6f4497db56246579fdd46085aef1) | 96 / 96 | 0 | 0 | — | — | — | css-tree@3.2.1 |
| P2 | [datefns](https://github.com/Malcolmston/datefns/tree/55d4576642d9470b2bd29121bf54db9aa24e6d23) | 112 / 112 | 0 | 0 | — | — | — | date-fns@4.4.0 |
| P2 | [dayjs](https://github.com/Malcolmston/dayjs/tree/78dbd6af11de9fc86609ca9ea2bbd8ad08af0e8a) | 112 / 112 | 0 | 0 | — | — | — | dayjs@1.11.23 |
| P2 | [decamelize](https://github.com/Malcolmston/decamelize/tree/01a61cb918d46f34cc10da3ffd1a4ad1d40b73f3) | 73 / 73 | 0 | 0 | — | — | — | decamelize@7.0.0 |
| P2 | [decimal](https://github.com/Malcolmston/decimal/tree/8fe27c051a6d8be6977da788ea8663cdbdcf98a8) | 231 / 232 | 0 | 1 | — | — | — | decimal.js@10.6.0 |
| P2 | [diff](https://github.com/Malcolmston/diff/tree/010b66011f593f09cbe32cd1098e92b6908af3e0) | 33 / 33 | 0 | 0 | — | — | — | diff@10.0.1 |
| P2 | [docx](https://github.com/Malcolmston/docx/tree/72d2d8958363d26cf41a0ccd8ca53cdf89ec5ec6) | 58 / 58 | 0 | 0 | — | — | — | docx@9.24.0 |
| P2 | [dotenv](https://github.com/Malcolmston/dotenv/tree/321f7576e4e2944a0258efb0a2614aba6babd62a) | 37 / 37 | 0 | 0 | — | — | — | dotenv@18.0.10 |
| P2 | [ejs](https://github.com/Malcolmston/ejs/tree/03218fa22a160547691e6e5e732c1fc1404dfb16) | 33 / 33 | 0 | 0 | — | — | — | ejs@7.0.2 |
| P2 | [eventemitter3](https://github.com/Malcolmston/eventemitter3/tree/4443fc937173117224af536143060b5a433d1743) | 17 / 17 | 0 | 0 | — | — | — | eventemitter3@5.0.4 |
| P2 | [exceljs](https://github.com/Malcolmston/exceljs/tree/85b6c96e3622083f9d1a313cdb5c7f69dde54d7e) | 42 / 42 | 0 | 0 | — | — | — | exceljs@4.4.0 |
| P2 | [fflate](https://github.com/Malcolmston/fflate/tree/fd4f9b9a133de1333d20ef7cbc4da58afa4658aa) | 191 / 191 | 0 | 0 | — | — | — | fflate@0.8.4 |
| P2 | [filesize](https://github.com/Malcolmston/filesize/tree/9b5eb8d8bb24216c85ca0ba577bf34f8aedf8e2b) | 57 / 57 | 0 | 0 | — | — | — | filesize@11.0.45 |
| P2 | [fractionjs](https://github.com/Malcolmston/fractionjs/tree/74fb2187360fa82d218be7215b870d05d79b2126) | 75 / 75 | 0 | 0 | — | — | — | fraction.js@5.3.4 |
| P2 | [glob](https://github.com/Malcolmston/glob/tree/ad3ae2e9a1ddbc1cac8949675bf55546e7cecd03) | 28 / 28 | 0 | 0 | — | — | — | glob@15.0.21 |
| P2 | [graphql](https://github.com/Malcolmston/graphql/tree/c0d55cae1cfcfa340dace2955aed6595802805ff) | 45 / 45 | 0 | 0 | — | — | — | graphql@16.11.0 |
| P2 | [he](https://github.com/Malcolmston/he/tree/bf9fc85280ce2a9d7015a8d4a3078940f23d6c4e) | 75 / 75 | 0 | 0 | — | — | — | he@2.0.0 |
| P2 | [humanize-duration](https://github.com/Malcolmston/humanize-duration/tree/0399d599cd2f4acdd286ffbb4d9c74ee9ef03538) | 55 / 55 | 0 | 0 | — | — | — | humanize-duration@3.36.1 |
| P2 | [icaljs](https://github.com/Malcolmston/icaljs/tree/1d3c3035ad33b31786a13cf82d34fdc7908104e2) | 31 / 31 | 0 | 0 | — | — | — | ical.js@2.2.1 |
| P2 | [ini](https://github.com/Malcolmston/ini/tree/02affddbd00f9c14afd5c908553d4e910aff7d3b) | 45 / 45 | 0 | 0 | — | — | — | ini@7.0.0 |
| P2 | [joi](https://github.com/Malcolmston/joi/tree/ccf9964f7844f76341dda16eef00ba3c645e4671) | 71 / 71 | 0 | 0 | — | — | — | joi@18.3.2 |
| P2 | [json5](https://github.com/Malcolmston/json5/tree/ddb09eed2fa069256d5c54c6276cb5af011a2215) | 54 / 54 | 0 | 0 | — | — | — | json5@2.2.3 |
| P2 | [jsonata](https://github.com/Malcolmston/jsonata/tree/8bc3f41194d4f6eed6f171d6bf6abdba646da86c) | 100 / 100 | 0 | 0 | — | — | — | jsonata@2.2.1 |
| P2 | [jsonc](https://github.com/Malcolmston/jsonc/tree/177f0e9d9790bbc1b236019d2574d068958c891c) | 37 / 44 | 0 | 7 | — | — | — | jsonc-parser@3.3.1 |
| P2 | [jszip](https://github.com/Malcolmston/jszip/tree/089127a883a5b0a94216aa603b22998ac4f84cde) | 48 / 48 | 0 | 0 | — | — | — | jszip@3.10.2 |
| P2 | [liquidjs](https://github.com/Malcolmston/liquidjs/tree/bc327a8ce45d7815c03b3c92c598d0aaa512a678) | 48 / 48 | 0 | 0 | — | — | — | liquidjs@10.31.2 |
| P2 | [lrucache](https://github.com/Malcolmston/lrucache/tree/4aeb7a9ebc2037ed102e2e05de8efca423b0e0f4) | 22 / 22 | 0 | 0 | — | — | — | lru-cache@11.6.9 |
| P2 | [luxon](https://github.com/Malcolmston/luxon/tree/c61f119731c3803945edb69751c19c328d8f9c07) | 112 / 112 | 0 | 0 | — | — | — | luxon@3.7.2 |
| P2 | [mathjs](https://github.com/Malcolmston/mathjs/tree/fb1476276a1c46bbbc41b1c46a936ef54e7e3862) | 124 / 124 | 0 | 0 | — | — | — | mathjs@15.3.0 |
| P2 | [micromatch](https://github.com/Malcolmston/micromatch/tree/ba24c5b098be232a32b4a5b0f666b3ea96d60919) | 36 / 36 | 0 | 0 | — | — | — | micromatch@4.0.8 |
| P2 | [minimatch](https://github.com/Malcolmston/minimatch/tree/15cf4ed6584656ad9d92964bb1db3d7c224dd0e4) | 90 / 90 | 0 | 0 | — | — | — | minimatch@11.0.33 |
| P2 | [mitt](https://github.com/Malcolmston/mitt/tree/7a4b1508ed596a3af2468a3e7869dd524d1ad278) | 20 / 20 | 0 | 0 | — | — | — | mitt@3.0.1 |
| P2 | [mustache](https://github.com/Malcolmston/mustache/tree/34ab13178d8fc960bc3b3ee07f63d83f73100629) | 38 / 38 | 0 | 0 | — | — | — | mustache@4.2.0 |
| P2 | [nanoid](https://github.com/Malcolmston/nanoid/tree/774b84fe763afb58e1cb20eb857f80b2ccc02972) | 32 / 32 | 0 | 0 | — | — | — | nanoid@6.0.2 |
| P2 | [networkx](https://github.com/Malcolmston/networkx/tree/a44ffc373a233ad76d5e2263b8a01de0ae0e5865) | 49 / 49 | 0 | 0 | — | — | — | networkx@3.4.2 |
| P2 | [nunjucks](https://github.com/Malcolmston/nunjucks/tree/8ffb441e1e3be5f58683fffe674ac186c019ae15) | 47 / 47 | 0 | 0 | — | — | — | nunjucks@3.2.5 |
| P2 | [pako](https://github.com/Malcolmston/pako/tree/190255a32c7aaa4eacf8bc40e7987b41c50d5b3d) | 182 / 182 | 0 | 0 | — | — | — | pako@3.0.3 |
| P2 | [papaparse](https://github.com/Malcolmston/papaparse/tree/7e441475f50e2e9bfa8817bc516d446b886e1038) | 41 / 41 | 0 | 0 | — | — | — | papaparse@5.7.2 |
| P2 | [plimit](https://github.com/Malcolmston/plimit/tree/cd0685d1b13f67ab2e49e68a098fe2f18769d233) | 33 / 33 | 0 | 0 | — | — | — | p-limit@7.3.3 |
| P2 | [prettybytes](https://github.com/Malcolmston/prettybytes/tree/30f98f96029f4b7a100ba1cc3fa81b28ca13b385) | 68 / 68 | 0 | 0 | — | — | — | pretty-bytes@7.2.0 |
| P2 | [querystring](https://github.com/Malcolmston/querystring/tree/58fc518c760cc22ec9e137b4fcd455085a078899) | 36 / 36 | 0 | 0 | — | — | — | query-string@10.0.1 |
| P2 | [quicklru](https://github.com/Malcolmston/quicklru/tree/661ffd002e99fee0a70d08296ce2966e96caf375) | 23 / 23 | 0 | 0 | — | — | — | quick-lru@8.0.0 |
| P2 | [simple-statistics](https://github.com/Malcolmston/simple-statistics/tree/afba82b2182a585843662bde41d271d9e83b2bf4) | 179 / 179 | 0 | 0 | — | — | — | simple-statistics@8.0.1 |
| P2 | [superstruct](https://github.com/Malcolmston/superstruct/tree/cf50f95320c626ac6ffdf3e76b508b7ef41580fb) | 71 / 71 | 0 | 0 | — | — | — | superstruct@2.0.2 |
| P2 | [tar](https://github.com/Malcolmston/tar/tree/766dad59c4217f38b3b624473610dbae79867b4b) | 24 / 24 | 0 | 0 | — | — | — | tar@8.2.4 |
| P2 | [turndown](https://github.com/Malcolmston/turndown/tree/2a506e0a2ce9536ba9a394652263b64cd68cb06a) | 53 / 53 | 0 | 0 | — | — | — | turndown@7.2.5 |
| P2 | [uuid](https://github.com/Malcolmston/uuid/tree/027a1e7b8a2a927a8ff03535f6cf10fabd9ed0b0) | 50 / 50 | 0 | 0 | — | — | — | uuid@14.0.3 |
| P2 | [validator](https://github.com/Malcolmston/validator/tree/d0da210bf870bb42865a33d47d1287db799509c7) | 118 / 118 | 0 | 0 | — | — | — | validator@13.15.35 |
| P2 | [yup](https://github.com/Malcolmston/yup/tree/81053fe766a1f252055f814bddf80fedf8faf9c4) | 71 / 71 | 0 | 0 | — | — | — | yup@1.7.1 |
| P3 | [lodash](https://github.com/malcolmston/lodash/tree/0c9af22cff8d75b1b8c48c657213fdb592b0adeb) | 586 / 624 | 16 | 22 | 31 | 31 | 4 | lodash@4.17.21 |
| P3 | [streamlit](https://github.com/malcolmston/streamlit/tree/feeff9aefebc2803bda0747b5e23c66d433bc556) | 40 / 55 | 15 | 0 | 30 | 15 | 32 | streamlit==1.61.1 |
| P3 | [sled](https://github.com/malcolmston/sled/tree/8996ed3ed3d447ef6b69f399a7edf5c04c34ea60) | 64 / 70 | 1 | 5 | 26 | 8 | 19 | sled@0.34.7 |
| P3 | [passport](https://github.com/malcolmston/passport/tree/17a79b96436e4d63c9e13af918b81b495dbe67e1) | 72 / 74 | 0 | 2 | 25 | 8 | 15 | passport@0.7.0+passport-local@1.0.0+passport-http@0.3.0+passport-http-bearer@1.0.1 |
| P3 | [jose](https://github.com/Malcolmston/jose/tree/7d6813cb4228e2ab2f3bd3699a0b49c079de1a6b) | 151 / 157 | 6 | 0 | 20 | 9 | 15 | jose@5.9.6 |
| P3 | [gltf](https://github.com/malcolmston/gltf/tree/84677d83f1579a2ffbab7038149fff235c43af34) | 98 / 101 | 3 | 0 | 14 | 0 | 1 | @gltf-transform/core@4.2.1+gltf-validator@2.0.0-dev.3.10 |
| P3 | [markdown](https://github.com/Malcolmston/markdown/tree/e597cfb639f377facc1f7ee45f27a2485f292ad8) | 683 / 701 | 18 | 0 | 13 | 3 | 0 | commonmark@0.31.2 |
| P3 | [sequelize](https://github.com/malcolmston/sequelize/tree/a4ca8d8123f0d5b4cdf6091f3bb98882acb30a38) | 58 / 61 | 0 | 3 | 10 | 2 | 31 | sequelize@6.37.8 |
| P3 | [cheerio](https://github.com/malcolmston/cheerio/tree/e28861e2678c39a4e752160c050a1d041a2ea906) | 306 / 317 | 2 | 9 | 9 | 15 | 17 | cheerio@1.0.0 |
| P3 | [jwt](https://github.com/malcolmston/jwt/tree/d7bb224ee789fdb6380b79384aea47b8d0a5bd60) | 143 / 155 | 9 | 3 | 6 | 9 | 6 | jsonwebtoken@9.0.2 |
| P3 | [numpy](https://github.com/malcolmston/numpy/tree/23b80c08e1d83899b87f37bd0e900218dd3b858c) | 286 / 301 | 11 | 4 | 0 | 13 | 5 | numpy@2.2.6 |
| P3 | [commander](https://github.com/Malcolmston/commander/tree/3b1d7b98a279811e9672ff79747128a27be16ff4) | 78 / 78 | 0 | 0 | 0 | 0 | 0 | commander@14.0.3 |
| P3 | [jsonpatch](https://github.com/Malcolmston/jsonpatch/tree/83d16efb8ed072980801c539e865c315c081dafb) | 124 / 146 | 0 | 22 | 0 | 3 | 0 | fast-json-patch@3.1.1 |
| P3 | [scipy](https://github.com/Malcolmston/scipy/tree/118c6a20af1c75a31236a1e277cf0234a29dc9cb) | 75 / 81 | 0 | 6 | 0 | 4 | 0 | scipy@1.17.0 |
| P3 | [sklearn](https://github.com/Malcolmston/sklearn/tree/a05408c6a8b426b085c06b79132cead0caa870d9) | 47 / 48 | 0 | 1 | 0 | 1 | 0 | scikit-learn@1.8.0 |
| P3 | [toml](https://github.com/Malcolmston/toml/tree/1ab24f1e8887b025228370d8ad9d6190d16adb3d) | 77 / 82 | 0 | 5 | 0 | 1 | 0 | Python tomllib 3.12.16 |
| P3 | [turf](https://github.com/Malcolmston/turf/tree/6639b6f5e36ce6e52617d6df7491871292391a90) | 77 / 78 | 0 | 1 | 0 | 1 | 0 | @turf/turf@7.5.1 |
| P3 | [xmlparser](https://github.com/Malcolmston/xmlparser/tree/76a7b34fa8f636149b1c3339f1ee1a960032b200) | 71 / 78 | 0 | 7 | 0 | 2 | 0 | fast-xml-parser@5.12.2 |
| P3 | [zod](https://github.com/Malcolmston/zod/tree/d5ba46aa2b8590e116d387e70fe834edf1b2c393) | 147 / 147 | 0 | 0 | 0 | 0 | 0 | zod@4.6.7 |

## Repeatable audit

From a checkout with submodules initialized, run `python3 scripts/api-gap-audit.py` to regenerate a current JSON inventory into `data/port-gap-current.json`. This reports measured artifacts separately from API inventories and flags missing evidence or changed pins. Run each original-backed parity suite against the current Go gitlink before treating the case counts as current. React CLI is discovered under either the old root path or the nested React submodule.

## Direct original export discovery

The on-demand `original-export-discovery` workflow installs exact npm originals from the committed harness lockfiles, or exact package pins from scoped Node reports when no dedicated lockfile exists. Run `node scripts/audit-upstream-exports.mjs mathjs datefns react` locally with npm and Node available. The [sample](../data/upstream-export-sample.json) reflects actual MathJS 15.3.0, date-fns 4.4.0, React 19.2.7 and react-dom 19.2.7 exports and their public prototype names. For a scoped report without a lockfile, transitive dependencies are resolved afresh; the direct package remains pinned. Indirect oracles are excluded. Name differences are **candidate gaps**, not verified missing APIs or behavioral parity. The probe does not execute exported functions or getters, and it does not enumerate deep/subpath exports. The workflow has read-only repository permissions, disables install scripts and keeps downloads in temporary directories.
