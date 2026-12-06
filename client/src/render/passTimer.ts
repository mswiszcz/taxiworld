import type { WebGLRenderer } from "three";

export type PassName = "scene" | "gtao" | "bloom" | "output";
export type PassTimes = Partial<Record<PassName, number>>;

export interface PassTiming {
  time(pass: PassName, draw: () => void): void;
}

export const UNTIMED: PassTiming = { time: (_, draw) => draw() };

interface TimerQuery {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

const MAX_PENDING = 64;

export class PassTimer implements PassTiming {
  private readonly pending: { pass: PassName; query: WebGLQuery }[] = [];
  private readonly latest: PassTimes = {};

  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly extension: TimerQuery,
  ) {}

  static create(renderer: WebGLRenderer): PassTimer | undefined {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const extension = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerQuery | null;
    return extension ? new PassTimer(gl, extension) : undefined;
  }

  get times(): PassTimes {
    this.collect();
    return { ...this.latest };
  }

  time(pass: PassName, draw: () => void): void {
    this.collect();
    const query = this.gl.createQuery();
    this.gl.beginQuery(this.extension.TIME_ELAPSED_EXT, query);
    draw();
    this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
    this.pending.push({ pass, query });
    if (this.pending.length > MAX_PENDING) this.gl.deleteQuery(this.pending.shift()!.query);
  }

  private collect(): void {
    const gl = this.gl;
    if (gl.getParameter(this.extension.GPU_DISJOINT_EXT)) {
      for (const { query } of this.pending.splice(0)) gl.deleteQuery(query);
      return;
    }
    while (this.pending.length > 0) {
      const { pass, query } = this.pending[0]!;
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
      this.latest[pass] = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
      gl.deleteQuery(query);
      this.pending.shift();
    }
  }
}
