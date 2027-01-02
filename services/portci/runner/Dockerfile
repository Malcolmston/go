# Build with --platform=linux/amd64 from the GoPorted repository root.
FROM golang:1.25.2-bookworm AS build
ENV GOTOOLCHAIN=local GOWORK=off GOCACHE=/seed GOENV=off GOTELEMETRY=off
WORKDIR /build
COPY services/release-publisher/stage/go.mod services/release-publisher/stage/go.sum ./
RUN go mod download
COPY services/release-publisher/stage/main.go ./
RUN go build -mod=readonly -o /stage . && \
    go build testing net/http net/http/httptest encoding/json && \
    chmod -R a+rX /seed && rm -rf /usr/local/go/test /usr/local/go/doc /usr/local/go/api /usr/local/go/pkg/tool/linux_amd64/trace

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates python3 python3-yaml git libseccomp2 gcc libc6-dev && \
    rm -rf /var/lib/apt/lists/*
ENV PATH=/usr/local/go/bin:/usr/bin:/bin PYTHONDONTWRITEBYTECODE=1
COPY --from=build /usr/local/go/ /usr/local/go/
COPY --from=build /stage /usr/local/bin/portci-stage
COPY --from=build /seed/ /seed/
WORKDIR /opt/portci
COPY services/git-edge/hosted-repos.json git-edge/hosted-repos.json
COPY services/release-publisher/source.py release-publisher/source.py
COPY tools/portci/language.py ./
COPY services/portci/runner/server.py services/portci/runner/offline.py services/portci/runner/test_runner.py ./
RUN test "$(go env GOVERSION)" = go1.25.2 && python3 -c "import server, test_runner"
EXPOSE 8080
CMD ["/usr/bin/python3","-u","/opt/portci/server.py"]
