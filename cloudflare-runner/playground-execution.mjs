// Fixed command. User source is transferred as files, never interpolated here.
// The microVM, not a Linux UID, is the isolation boundary. No network, secrets,
// mounts or shared writable state enter the job.
export const RUN = String.raw`set -eu
cd /opt/ace/project
chown -R 65534:65534 /opt/ace/project
chmod a+w /opt/ace/cache /opt/ace/cache/[0-9a-f][0-9a-f]
ulimit -c 0
ulimit -n 512
ulimit -u 128
ulimit -f 131072
set +e
timeout -k 1s 30s setpriv --reuid=65534 --regid=65534 --clear-groups \
  --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs \
  env -i HOME=/tmp PATH=/usr/local/go/bin:/usr/bin:/bin \
  GOPATH=/go GOCACHE=/opt/ace/cache GOTOOLCHAIN=local GOWORK=off GOFLAGS='-mod=readonly -p=1' \
  GOPROXY=off GOSUMDB=off GOMAXPROCS=2 CGO_ENABLED=0 \
  sh -c 'go build -o /tmp/example . && exec /tmp/example' \
  </dev/null > /tmp/ace-out 2> /tmp/ace-err
result=$?
head -c 32768 /tmp/ace-out
if [ "$(stat -c %s /tmp/ace-out)" -gt 32768 ]; then printf '\n[output truncated]\n'; fi
head -c 16384 /tmp/ace-err >&2
if [ "$(stat -c %s /tmp/ace-err)" -gt 16384 ]; then printf '\n[errors truncated]\n' >&2; fi
exit "$result"`;

