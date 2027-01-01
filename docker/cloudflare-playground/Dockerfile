# Build only the repository's pinned example projects, with verified modules.
# No submitted code, credentials, or runtime secrets belong in this image.
FROM --platform=$BUILDPLATFORM golang:1.25.2-bookworm AS cache
ARG TARGETARCH
ENV GOTOOLCHAIN=local GOWORK=off CGO_ENABLED=0 GOOS=linux GOPATH=/go GOCACHE=/opt/ace/cache GOMAXPROCS=2
COPY projects/ /opt/ace/modules/
RUN set -eu; mkdir -p /opt/ace/cache; export GOARCH="$TARGETARCH"; \
    for project in /opt/ace/modules/*; do \
      cd "$project"; id="$(basename "$project")"; \
      go mod download && go build -mod=readonly -o /dev/null .; \
      if [ "$id" = reactcli ]; then go build -mod=readonly -o /dev/null goported.com/reactcli; fi; \
      printf '%s ok\n' "$id"; \
    done; \
    find /go/pkg/mod/cache/download -name '*.zip' -delete; \
    du -sh /go/pkg/mod /opt/ace/cache

FROM --platform=$TARGETPLATFORM golang:1.25.2-bookworm
COPY --from=cache /go/pkg/mod /go/pkg/mod
COPY --from=cache /opt/ace/cache /opt/ace/cache
ENV GOTOOLCHAIN=local GOWORK=off GOPROXY=off GOSUMDB=off CGO_ENABLED=0 GOMAXPROCS=2 GOPATH=/go GOCACHE=/opt/ace/cache
WORKDIR /opt/ace/project
# The container is not an Internet-facing command server.
ENTRYPOINT ["sleep","infinity"]
