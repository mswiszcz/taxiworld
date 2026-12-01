# cp-inputs: the server must not drop player inputs

Read `cp-common.md` first. Base SHA: see dispatch message. Ports: server 3158, client 5258.

Found by cp-traffic: `server/src/game/simulation.ts` `applyInput` overwrites `cab.input` with the latest message. When two input messages arrive within one server tick, the earlier one is never simulated, while the client predicted both ticks. A latency probe showed periodic ~1 m corrections from this. Read `docs/architecture/Protocol.md`, `docs/architecture/Client.md` (prediction/reconcile), `docs/architecture/Server.md` (tick loop), `client/src/net/prediction.ts` (how inputs are sent, seq, replay after ack), the client send loop (find where `InputMessage` is sent and how often: per frame or per tick), `shared/src/protocol.ts` InputMessage, and the snapshot ack field (lastInputSeq).

Goal: the server simulates the same input sequence the client predicted, so a well-connected client sees no corrections on a straight drive with no contacts. Design is yours (an input queue per cab consumed one per tick with a small bounded buffer and a catch-up/drop policy when it grows; or tick-tagged inputs). Keep it bounded against a hostile client (cap the queue, drop the oldest, never simulate more than N extra inputs per tick), keep the existing rejections (parked, held, old seq), keep `hop`/`dash` edge triggers from being lost when inputs merge or drop, and keep the ack meaning consistent with what the client replays.

Measure before/after with a temporary node probe (real Simulation + client predictor, simulated jitter 0–30 ms, RTT 120 ms): max and mean correction on a straight drive and a slalom; report the numbers; delete the probe.

Tests: behaviour tests for every rule (two inputs in one tick are both simulated in order; queue cap drops the oldest; a hop in a dropped input still fires; acked seq matches the last simulated input). ≤ 40-char names, contexts start with when/with/without. Break each rule once and report which test went red.

Fence: `server/src/game/simulation.ts` (input handling and the per-tick consumption only; other workers may touch traffic and customers code elsewhere in the file — keep your hunks small), its tests, `client/src/net/*` only if the client side must change (tell me why), `shared/src/protocol.ts` only if the message shape must change (tell me why), docs Protocol.md / Server.md / Client.md sections on inputs.
