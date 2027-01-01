# Socket.IO example

This project uses `goported.com/socketio v0.6.0` to run a Socket.IO server
and Go clients on a temporary loopback port. The clients exchange events,
join rooms and disconnect automatically.

## Run the example

From the repository root, run

```sh
cd examples/socket.io
GOWORK=off go mod download
GOWORK=off go run .
```

The example prints `ok` or `FAIL` for each check and exits with a nonzero
status if a check fails. The clients only contact the local test server.

## Acknowledgements

The client handles `ping` and replies with `pong` and the sequence ID.
The server checks both the blocking and callback forms of this exchange.

The client has no handler for `nobody-listens`. After 300 milliseconds,
`Socket.EmitAck` returns `socketio.ErrAckTimeout`. The example uses
`errors.Is` to check that specific error and `Socket.PendingAcks` to
confirm the server removed the pending callback.

## What it demonstrates

| Feature | API exercised |
| --- | --- |
| Events with arguments | `Socket.On` / `Socket.Emit`, `Client.On` / `Client.Emit` |
| Per-socket state | `Socket.Set` / `Get` / `GetString` / `Data` |
| Client → server ack | `Client.EmitWithAck`, handler returning `[]any` |
| Server → client ack | `Socket.EmitAck` (blocking), `Socket.EmitWithAck` (callback), `Socket.PendingAcks` |
| Binary payloads | `[]byte` args in both directions, as ACK payloads and mixed with text args |
| Catch-all | `Socket.OnAny`, `Socket.ListenersAny` |
| Namespaces | `Server.Of`, `Namespace.OnConnection`, `Namespace.Name`, `Namespace.FetchSockets` |
| Connection middleware | `Namespace.Use` gating on `Socket.Auth()`, rejection surfacing as a `Dial` error |
| Rooms | `Socket.Join`, `Socket.Rooms`, `Namespace.SocketsInRoom`, `Server.SocketsJoin` / `SocketsLeave` |
| Broadcasting | `Server.To(room).Emit` (all members), `Socket.To(room).Emit` and `Socket.Broadcast().Emit` (sender excluded — asserted negatively) |
| Server-to-server events | `Server.OnServerEvent`, `Server.ServerSideEmit` |
| Disconnect | `Socket.OnDisconnect`, `Client.Close`, `Server.DisconnectSockets`, client-side `"disconnect"` event |
| Shutdown | `Server.Close` |
