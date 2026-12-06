import {
  SCHOOL,
  TICK_DT,
  advanceLessonRun,
  createCarState,
  speedOf,
  startLessonRun,
  stepCar,
  wrapAngle,
  type CarSpec,
  type CarState,
  type CollisionWorld,
  type DriveInput,
  type Lesson,
  type LessonEvent,
  type LessonRun,
  type StepResult,
} from "@taxiworld/shared";
import { PropMirror } from "../game/propMirror.ts";
import type { Pose } from "../net/interpolation.ts";

export const MAX_STEPS_PER_FRAME = 5;
export const GO_SECONDS = 0.7;

export interface LessonListener {
  step?: (result: StepResult, speedBefore: number, car: Readonly<CarState>) => void;
  event?: (event: LessonEvent) => void;
  done?: (run: LessonRun) => void;
}

export class LessonSession {
  private readonly props: PropMirror;
  private state: CarState;
  private previous: CarState;
  private current: LessonRun;
  private clock = 0;
  private accumulator = 0;
  paused = false;

  constructor(
    private readonly lesson: Lesson,
    private readonly spec: CarSpec,
    private readonly world: CollisionWorld,
    private readonly listener: LessonListener = {},
  ) {
    this.props = new PropMirror(world);
    this.props.reset([]);
    this.state = this.startCar();
    this.previous = { ...this.state };
    this.current = startLessonRun(lesson);
  }

  get car(): Readonly<CarState> {
    return this.state;
  }

  get run(): Readonly<LessonRun> {
    return this.current;
  }

  get started(): boolean {
    return this.clock >= SCHOOL.countdownSeconds;
  }

  get countdown(): number | null {
    if (!this.started) return SCHOOL.countdownSeconds - Math.floor(this.clock);
    return this.clock < SCHOOL.countdownSeconds + GO_SECONDS ? 0 : null;
  }

  frame(seconds: number, sample: () => DriveInput): void {
    if (this.current.done || this.paused) return;
    const dt = Math.min(Math.max(0, seconds), TICK_DT * MAX_STEPS_PER_FRAME);
    const wasStarted = this.started;
    this.clock += dt;
    if (!this.started) return;
    this.accumulator += wasStarted ? dt : this.clock - SCHOOL.countdownSeconds;
    while (this.accumulator >= TICK_DT && !this.current.done) {
      this.accumulator -= TICK_DT;
      this.tick(sample());
    }
    if (this.current.done) this.accumulator = 0;
  }

  retry(): void {
    this.props.reset([]);
    this.state = this.startCar();
    this.previous = { ...this.state };
    this.current = startLessonRun(this.lesson);
    this.clock = 0;
    this.accumulator = 0;
  }

  pose(): Pose {
    const blend = this.accumulator / TICK_DT;
    const from = this.previous;
    const to = this.state;
    return {
      x: from.x + (to.x - from.x) * blend,
      y: from.y + (to.y - from.y) * blend,
      z: from.z + (to.z - from.z) * blend,
      heading: from.heading + wrapAngle(to.heading - from.heading) * blend,
    };
  }

  private tick(input: DriveInput): void {
    this.previous = { ...this.state };
    const speedBefore = speedOf(this.state);
    const result = stepCar(this.state, input, this.spec, this.world, TICK_DT);
    this.listener.step?.(result, speedBefore, this.state);
    const event = advanceLessonRun(this.current, this.previous, this.state, result, TICK_DT);
    if (event) this.listener.event?.(event);
    if (this.current.done) this.listener.done?.(this.current);
  }

  private startCar(): CarState {
    const { position, heading } = this.lesson.start;
    return createCarState(position, heading, this.world);
  }
}
