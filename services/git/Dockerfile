FROM golang:1.25-bookworm AS build
WORKDIR /src
COPY go.mod main.go proxy.go ./
RUN CGO_ENABLED=0 go build -trimpath -o /out/git-host .

FROM golang:1.25-bookworm
RUN useradd --system --uid 10001 --create-home goported && mkdir -p /var/lib/goported-git && chown goported:goported /var/lib/goported-git
COPY --from=build /out/git-host /usr/local/bin/git-host
ENV GIT_DATA_DIR=/var/lib/goported-git GIT_LISTEN=0.0.0.0:8080
USER goported
EXPOSE 8080
ENTRYPOINT ["git-host"]
