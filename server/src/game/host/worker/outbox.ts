import { encodeBinarySnapshot, type ServerMessage } from "@taxiworld/shared";
import type { Transferable } from "node:worker_threads";
import type { WorldClient } from "../../world.ts";
import type { ConnectionId, FromWorkerBatch, FromWorkerItem } from "../protocol.ts";

export interface MessagePortLike {
  postMessage(value: unknown, transferList?: readonly Transferable[]): void;
  on(event: "message", listener: (value: unknown) => void): unknown;
}

export class Outbox {
  private items: FromWorkerItem[] = [];

  constructor(private readonly port: MessagePortLike) {}

  push(item: FromWorkerItem): void {
    if (this.items.length === 0) queueMicrotask(() => this.flush());
    this.items.push(item);
  }

  private flush(): void {
    const batch: FromWorkerBatch = { t: "batch", sentAt: Date.now(), items: this.items };
    this.items = [];
    const transfers: Transferable[] = [];
    for (const item of batch.items) {
      if (item.t === "binFrame") transfers.push(item.bytes.buffer);
    }
    if (transfers.length > 0) this.port.postMessage(batch, transfers);
    else this.port.postMessage(batch);
  }
}

export class PortClient implements WorldClient {
  constructor(
    private readonly cid: ConnectionId,
    private readonly outbox: Outbox,
    private readonly binary = false,
  ) {}

  send(message: ServerMessage): void {
    if (this.binary && message.t === "snapshot") {
      this.outbox.push({
        t: "binFrame",
        cid: this.cid,
        bytes: encodeBinarySnapshot(message),
        drop: true,
      });
      return;
    }
    this.outbox.push({
      t: "frame",
      cid: this.cid,
      json: JSON.stringify(message),
      drop: message.t === "snapshot",
    });
  }
}
