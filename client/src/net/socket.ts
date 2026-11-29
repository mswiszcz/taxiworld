import type { ClientMessage, ServerMessage } from "@taxiworld/shared";

const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8000;

export const CLOSE_REPLACED = 4409;
export const CLOSE_PARTY_REJECTED = 4404;
const TERMINAL_CLOSES: ReadonlySet<number> = new Set([CLOSE_REPLACED, CLOSE_PARTY_REJECTED]);
export const ANOTHER_TAB_NOTICE = "You're playing in another tab.";

export function reconnectDelay(attempt: number): number {
  return Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
}

export type ConnectionStatus =
  | { kind: "connecting" }
  | { kind: "open" }
  | { kind: "reconnecting"; retryAt: number }
  | { kind: "closed" };

export interface GameSocketHandlers {
  hello: () => ClientMessage;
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

  send(message: ClientMessage): void {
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
    this.socket = socket;
    socket.addEventListener("open", () => {
      this.attempt = 0;
      this.handlers.status({ kind: "open" });
      socket.send(JSON.stringify(this.handlers.hello()));
    });
    socket.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data) as ServerMessage;
      } catch (error) {
        console.error("Unparseable server message", error);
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
    const delay = reconnectDelay(this.attempt++);
    this.handlers.status({ kind: "reconnecting", retryAt: performance.now() + delay });
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }
}

export function gameSocketUrl(location: Location): string {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${location.host}/ws`;
}
