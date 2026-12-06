import type { LessonId } from "./school.ts";

export type LessonStars = Record<LessonId, number>;

export interface SchoolState {
  stars: LessonStars;
}

export interface LessonResultRequest {
  lesson: LessonId;
  score: number;
}

export interface LessonResultResponse {
  stars: LessonStars;
  paid: number;
  coins: number;
}
