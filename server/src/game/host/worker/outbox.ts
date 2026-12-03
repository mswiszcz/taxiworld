import type { ServerMessage } from "@taxiworld/shared";
import type { WorldClient } from "../../world.ts";
import type { ConnectionId, FromWorkerBatch, FromWorkerItem } from "../protocol.ts";

export interface MessagePortLike {
  postMessage(value: unknown): void;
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
    this.port.postMessage(batch);
  }
}

export class PortClient implements WorldClient {
  constructor(
    private readonly cid: ConnectionId,
    private readonly outbox: Outbox,
  ) {}

  send(message: ServerMessage): void {
    this.outbox.push({
      t: "frame",
      cid: this.cid,
      json: JSON.stringify(message),
      drop: message.t === "snapshot",
    });
  }
}
