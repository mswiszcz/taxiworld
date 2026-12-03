import {
  clientMessageSchema,
  isPartyMessage,
  type ClientMessage,
  type GameplayMessage,
} from "@taxiworld/shared";

export const BAD_PROTOCOL_MESSAGE = "Message does not match the protocol";

export type RawRoute = { message: GameplayMessage } | { bad: string };

export function parseClientMessage(raw: string): ClientMessage | null {
  try {
    const parsed = clientMessageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function routeRawGameplay(raw: string): RawRoute {
  const message = parseClientMessage(raw);
  if (!message) return { bad: BAD_PROTOCOL_MESSAGE };
  if (message.t === "hello") return { bad: "Already joined" };
  if (isPartyMessage(message)) return { bad: "Not in a party" };
  return { message };
}
