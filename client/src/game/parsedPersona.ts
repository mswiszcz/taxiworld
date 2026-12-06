import {
  PERSONA_PIECE_IDS,
  defaultPersona,
  personaSchema,
  sanitisePersona,
  type Persona,
} from "@taxiworld/shared";

const ANY_PIECE: ReadonlySet<string> = new Set(PERSONA_PIECE_IDS);
const decoded = new Map<string, Persona>();

/**
 * A persona string decoded once per distinct value, for drawing. Ownership is the server's check;
 * only out-of-range values are corrected. A string that does not parse draws the default.
 */
export function parsedPersona(text: string): Persona {
  let persona = decoded.get(text);
  if (!persona) {
    const parsed = personaSchema.safeParse(text);
    persona = parsed.success ? sanitisePersona(parsed.data, ANY_PIECE) : defaultPersona("male");
    decoded.set(text, persona);
  }
  return persona;
}
