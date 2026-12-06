import type { Vec2 } from "@taxiworld/shared";
import type { SlicePlots } from "../plots.ts";
import { clipSpans, type Quad, type Span } from "../quads.ts";
import { profileQuads, type Profile, type ProfileFinish } from "./ledges.ts";

const COURSE_OUT = 0.2;

export function steppedCornice(profile: Profile, height: number): Profile {
  const [, top] = profile.at(-1)!;
  return [
    ...profile.slice(0, -1),
    [COURSE_OUT, top],
    [COURSE_OUT, top + height],
    [0, top + height],
    [0, top],
  ];
}

export function corniceQuads(
  ring: readonly Vec2[],
  spans: readonly Span[][],
  base: number,
  section: Profile,
  finish: ProfileFinish,
  { plots }: SlicePlots,
): Quad[] {
  const raised = plots.flatMap(({ look, spans: own }) =>
    look.course > 0
      ? [{ height: look.course, spans: spans.map((open, i) => clipSpans(open, own[i]!)) }]
      : [],
  );
  const level = spans.map((open, i) =>
    raised.reduce((kept, { spans: steps }) => withoutSpans(kept, steps[i]!), [...open]),
  );
  return [
    ...profileQuads(ring, level, base, section, finish),
    ...raised.flatMap(({ height, spans: steps }) =>
      profileQuads(
        ring,
        steps,
        base,
        steppedCornice(section, height),
        finish,
        undefined,
        () => true,
      ),
    ),
  ];
}

function withoutSpans(current: readonly Span[], removed: readonly Span[]): Span[] {
  return removed.reduce<Span[]>(
    (kept, [low, high]) =>
      clipSpans(kept, [
        [0, low],
        [high, 1],
      ]),
    [...current],
  );
}
