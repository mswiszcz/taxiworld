import {
  clientMessageSchema,
  isPartyMessage,
  type ClientMessage,
  type GameplayMessage,
} from "@taxiworld/shared";

export const BAD_PROTOCOL_MESSAGE = "Message does not match the protocol";

export type RawRoute = { message: GameplayMessage } | { bad: string };

function parseFastInput(obj: Record<string, unknown>): ClientMessage | null {
  const { seq, throttle, steer, handbrake, nitro, viewTick } = obj;
  if (
    typeof seq !== "number" ||
    !Number.isInteger(seq) ||
    seq < 0 ||
    typeof throttle !== "number" ||
    !Number.isFinite(throttle) ||
    throttle < -1 ||
    throttle > 1 ||
    typeof steer !== "number" ||
    !Number.isFinite(steer) ||
    steer < -1 ||
    steer > 1 ||
    typeof handbrake !== "boolean" ||
    typeof nitro !== "boolean" ||
    (viewTick !== undefined &&
      (typeof viewTick !== "number" || !Number.isFinite(viewTick) || viewTick < 0))
  ) {
    return null;
  }
  return {
    t: "input",
    seq,
    throttle,
    steer,
    handbrake,
    nitro,
    ...(viewTick !== undefined && { viewTick }),
  };
}

export function parseClientMessage(raw: string): ClientMessage | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  if (json !== null && typeof json === "object" && (json as { t?: unknown }).t === "input") {
    return parseFastInput(json as Record<string, unknown>);
  }
  const parsed = clientMessageSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export function routeRawGameplay(raw: string): RawRoute {
  const message = parseClientMessage(raw);
  if (!message) return { bad: BAD_PROTOCOL_MESSAGE };
  if (message.t === "hello") return { bad: "Already joined" };
  if (isPartyMessage(message)) return { bad: "Not in a party" };
  return { message };
}
