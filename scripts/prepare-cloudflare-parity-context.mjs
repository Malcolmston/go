// Create small, deterministic build contexts for the existing seven fixed
// oracle runtimes. No Vercel snapshots/credentials are copied into images.
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
const runtime = process.argv[2];
const base = {
 node:'node:24-bookworm', python:'python:3.12-bookworm',
 java:'eclipse-temurin:21-jdk-jammy', ruby:'ruby:3.3-bookworm',
 rust:'rust:1.85-bookworm', elixir:'elixir:1.18.4-otp-25',
 c:'golang:1.25.2-bookworm',
};
if (!Object.hasOwn(base,runtime)) throw Error('Expected a supported fixed oracle runtime');
const rows=JSON.parse(await readFile('data/cloudflare-parity-pins.json','utf8'));
const row=rows.find(r=>r.runtime===runtime);
if(!row||!/^[a-f0-9]{40}$/.test(row.sourceCommit))throw Error('Missing pinned runtime');
const verified=Object.fromEntries(Object.entries(row.verified).map(([id,m])=>{
 if(!/^[a-z0-9][a-z0-9.-]*$/.test(id)||!/^[a-f0-9]{40}$/.test(m.gitSha)||!/^[a-f0-9]{40}$/.test(m.oracleTree)) throw Error('Invalid harness pin');
 return [id,{gitSha:m.gitSha,oracleTree:m.oracleTree,goModule:m.goModule,upstream:m.upstream}];
}));
const context=resolve(process.argv[3]||'.cloudflare-parity-'+runtime);
await mkdir(context,{recursive:true});
await copyFile('docker/cloudflare-parity/prepare.py',join(context,'prepare.py'));
// The pinned source predates the sandbox driver. Build with the current reviewed tooling,
// without replacing any library or oracle files in the pinned checkout.
await copyFile('scripts/live-parity/sandbox_driver.py',join(context,'sandbox_driver.py'));
await copyFile('scripts/run-live-parity.py',join(context,'run-live-parity.py'));
await writeFile(join(context,'manifest.json'),JSON.stringify({runtime,sourceCommit:row.sourceCommit,verified},null,2)+'\n');
const packages={
 node:'python3 git ca-certificates build-essential',
 python:'git ca-certificates build-essential libgl1 libglib2.0-0',
 java:'python3 git ca-certificates maven build-essential',
 ruby:'python3 git ca-certificates build-essential sqlite3 libsqlite3-dev',
 rust:'python3 git ca-certificates build-essential',
 elixir:'python3 git ca-certificates build-essential',
 c:'python3 git ca-certificates build-essential tcl libssl-dev curl gzip tar',
};
const extras={
 ruby:'RUN gem install bundler -v 2.7.2 --no-document\n',
 c:String.raw`RUN set -eu; tmp=$(mktemp -d); cd "$tmp"; \
 curl -fsSLO https://github.com/jqlang/jq/releases/download/jq-1.7.1/jq-linux-amd64; \
 curl -fsSLO https://github.com/jqlang/jq/releases/download/jq-1.7.1/sha256sum.txt; \
 grep 'jq-linux-amd64$' sha256sum.txt | sha256sum -c -; install -m755 jq-linux-amd64 /usr/local/bin/jq; \
 curl -fsSL https://sqlite.org/2024/sqlite-autoconf-3450300.tar.gz -o sqlite.tar.gz; \
 echo 'b2809ca53124c19c60f42bf627736eae011afdcc205bb48270a5ee9a38191531  sqlite.tar.gz' | sha256sum -c -; \
 tar -xzf sqlite.tar.gz; (cd sqlite-autoconf-3450300 && ./configure --prefix=/usr/local && make -j2 && make install); \
 curl -fsSL https://download.redis.io/releases/redis-8.2.2.tar.gz -o redis.tar.gz; \
 echo '4e340e8e822a82114b6fb0f7ca581b749fa876e31e36e9fbcb75416bec9d0608  redis.tar.gz' | sha256sum -c -; \
 tar -xzf redis.tar.gz; (cd redis-8.2.2 && make -j2 MALLOC=libc BUILD_TLS=no redis-server && install -m755 src/redis-server /usr/local/bin/); \
 cd /; rm -rf "$tmp"
`,
};
const dockerfile=`# syntax=docker/dockerfile:1
FROM golang:1.25.2-bookworm AS go
FROM ${base[runtime]}
COPY --from=go /usr/local/go /usr/local/go
ENV PATH=/usr/local/go/bin:$PATH GOPATH=/go GOWORK=off GOMAXPROCS=2
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ${packages[runtime]} && rm -rf /var/lib/apt/lists/*
${extras[runtime]||''}COPY manifest.json /opt/ported-manifest.json
COPY prepare.py /opt/prepare.py
COPY sandbox_driver.py run-live-parity.py /opt/parity-tools/
WORKDIR /opt
RUN python3 /opt/prepare.py
RUN --network=none python3 /opt/prepare.py --offline
WORKDIR /opt/goported
ENTRYPOINT ["sleep","infinity"]
`;
await writeFile(join(context,'Dockerfile'),dockerfile);
console.log('Prepared fixed',runtime,'context:',Object.keys(verified).length,'harnesses');
