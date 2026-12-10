import { decodeBinarySnapshot, type ClientRequest, type ServerMessage } from "@taxiworld/shared";

const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8000;

export const CLOSE_REPLACED = 4409;
export const CLOSE_PARTY_REJECTED = 4404;
export const CLOSE_CAR_LOCKED = 4403;
const TERMINAL_CLOSES: ReadonlySet<number> = new Set([
  CLOSE_REPLACED,
  CLOSE_PARTY_REJECTED,
  CLOSE_CAR_LOCKED,
]);
export const ANOTHER_TAB_NOTICE = "You're playing in another tab.";
export const CAR_LOCKED_NOTICE = "You don't own that cab";

export function reconnectDelay(attempt: number): number {
  return Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
}

export function jitteredReconnectDelay(
  attempt: number,
  random: () => number = Math.random,
): number {
  const cap = reconnectDelay(attempt);
  return Math.round(cap * (0.5 + random() * 0.5));
}

export type ConnectionStatus =
  | { kind: "connecting" }
  | { kind: "open" }
  | { kind: "reconnecting"; retryAt: number }
  | { kind: "closed" };

export interface GameSocketHandlers {
  hello: () => ClientRequest;
  message: (message: ServerMessage) => void;
  status: (status: ConnectionStatus) => void;
  ended?: (code: number) => void;
}

export class GameSocket {
  private socket: WebSocket | undefined;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(
    private readonly url: string,
    private readonly handlers: GameSocketHandlers,
  ) {
    this.connect();
  }

  send(message: ClientRequest): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  close(): void {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.socket?.close();
    this.handlers.status({ kind: "closed" });
  }

  private connect(): void {
    this.handlers.status({ kind: "connecting" });
    const socket = new WebSocket(this.url);
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    socket.addEventListener("open", () => {
      this.attempt = 0;
      this.handlers.status({ kind: "open" });
      const hello = this.handlers.hello();
      const request =
        hello.t === "hello" && hello.binary === undefined ? { ...hello, binary: true } : hello;
      socket.send(JSON.stringify(request));
    });
    socket.addEventListener("message", (event) => {
      let message: ServerMessage;
      if (event.data instanceof ArrayBuffer) {
        try {
          message = decodeBinarySnapshot(event.data);
        } catch (error) {
          console.error("Unparseable binary snapshot", error);
          return;
        }
      } else if (typeof event.data === "string") {
        try {
          message = JSON.parse(event.data) as ServerMessage;
        } catch (error) {
          console.error("Unparseable server message", error);
          return;
        }
      } else {
        return;
      }
      this.handlers.message(message);
    });
    socket.addEventListener("close", (event) => this.closed(event.code));
  }

  private closed(code: number): void {
    if (this.stopped) return;
    if (TERMINAL_CLOSES.has(code)) {
      this.stopped = true;
      this.handlers.status({ kind: "closed" });
      this.handlers.ended?.(code);
      return;
    }
    const delay = jitteredReconnectDelay(this.attempt++);
    this.handlers.status({ kind: "reconnecting", retryAt: performance.now() + delay });
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }
}
