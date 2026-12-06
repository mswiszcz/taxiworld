import type { LessonId, LessonResultResponse } from "@taxiworld/shared";
import type { LessonSave } from "../game/school.ts";

export interface LessonOutcome {
  lesson: LessonId;
  score: number | null;
  stars: number;
}

export interface LessonSaverDeps {
  post: (lesson: LessonId, score: number) => Promise<LessonResultResponse>;
  saved: (response: LessonResultResponse) => void;
  sessionExpired: (error: unknown) => boolean;
}

type SaveView = (save: LessonSave) => void;

export class LessonSaver {
  private pending: { lesson: LessonId; score: number } | undefined;
  private view: SaveView | undefined;
  private generation = 0;
  private current: LessonSave = { status: "none" };

  constructor(private readonly deps: LessonSaverDeps) {}

  get save(): LessonSave {
    return this.current;
  }

  begin(outcome: LessonOutcome, view: SaveView): void {
    this.detach();
    this.view = view;
    this.show({ status: "none" }, this.generation);
    if (outcome.stars <= 0 || outcome.score === null) return;
    this.pending = { lesson: outcome.lesson, score: outcome.score };
    this.send();
  }

  saveAgain(): void {
    if (this.current.status === "failed") this.send();
  }

  detach(): void {
    this.generation += 1;
    this.view = undefined;
    this.pending = undefined;
    this.current = { status: "none" };
  }

  private send(): void {
    const pending = this.pending;
    if (!pending) return;
    const generation = this.generation;
    this.show({ status: "saving" }, generation);
    this.deps.post(pending.lesson, pending.score).then(
      (response) => {
        this.deps.saved(response);
        this.show({ status: "saved", paid: response.paid }, generation);
      },
      (error: unknown) => {
        if (generation !== this.generation) return;
        if (!this.deps.sessionExpired(error)) this.show({ status: "failed" }, generation);
      },
    );
  }

  private show(save: LessonSave, generation: number): void {
    if (generation !== this.generation) return;
    this.current = save;
    this.view?.(save);
  }
}
