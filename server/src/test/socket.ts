import type { ServerMessage } from "@taxiworld/shared";
import WebSocket from "ws";

export type Received<T extends ServerMessage["t"]> = Extract<ServerMessage, { t: T }>;

export interface SocketClient {
  socket: WebSocket;
  next<T extends ServerMessage["t"]>(
    t: T,
    matches?: (message: Received<T>) => boolean,
  ): Promise<Received<T>>;
  closed: Promise<number>;
  send(message: unknown): void;
}

export async function connectSocket(
  url: string,
  options?: WebSocket.ClientOptions,
): Promise<SocketClient> {
  const socket = new WebSocket(url, options);
  const inbox: ServerMessage[] = [];
  const waiters: (() => void)[] = [];
  socket.on("message", (data) => {
    inbox.push(JSON.parse(data.toString()) as ServerMessage);
    waiters.splice(0).forEach((wake) => wake());
  });
  const closed = new Promise<number>((resolve) => socket.on("close", (code) => resolve(code)));
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  return {
    socket,
    closed,
    send: (message) => socket.send(typeof message === "string" ? message : JSON.stringify(message)),
    next: async <T extends ServerMessage["t"]>(
      t: T,
      matches: (message: Received<T>) => boolean = () => true,
    ) => {
      for (;;) {
        const index = inbox.findIndex(
          (message) => message.t === t && matches(message as Received<T>),
        );
        if (index >= 0) return inbox.splice(index, 1)[0] as Received<T>;
        await new Promise<void>((wake) => waiters.push(wake));
      }
    },
  };
}
