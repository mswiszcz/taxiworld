import { decodeBinarySnapshot, type ServerMessage } from "@taxiworld/shared";
import type { HostClient, LostReason } from "../game/host/types.ts";

export function hostRecorder() {
  const messages: ServerMessage[] = [];
  const bad: string[] = [];
  const lost: LostReason[] = [];
  const client: HostClient = {
    send: (message) => messages.push(message),
    sendEncoded: (data) =>
      messages.push(
        typeof data === "string" ? (JSON.parse(data) as ServerMessage) : decodeBinarySnapshot(data),
      ),
    badMessage: (text) => bad.push(text),
    lost: (reason) => lost.push(reason),
  };
  return { messages, bad, lost, client };
}
