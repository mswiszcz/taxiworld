import { LESSON_IDS, isLessonId, type LessonId, type LessonStars } from "@taxiworld/shared";
import type { Pool } from "pg";
import type { Queryable } from "./transaction.ts";

export class SchoolRepository {
  constructor(private readonly pool: Pool) {}

  async stars(ownerId: string): Promise<LessonStars> {
    const { rows } = await this.pool.query<{ lesson_id: string; stars: number }>(
      "SELECT lesson_id, stars FROM school_stars WHERE owner_id = $1",
      [ownerId],
    );
    const stars = Object.fromEntries(LESSON_IDS.map((id) => [id, 0])) as LessonStars;
    for (const row of rows) if (isLessonId(row.lesson_id)) stars[row.lesson_id] = row.stars;
    return stars;
  }

  async record(client: Queryable, ownerId: string, lesson: LessonId, stars: number): Promise<void> {
    await client.query(
      `INSERT INTO school_stars (owner_id, lesson_id, stars) VALUES ($1, $2, $3)
       ON CONFLICT (owner_id, lesson_id) DO UPDATE SET
         stars = GREATEST(school_stars.stars, EXCLUDED.stars),
         updated_at = now()`,
      [ownerId, lesson, stars],
    );
  }

  async transferOwner(client: Queryable, fromOwner: string, toOwner: string): Promise<void> {
    await client.query(
      `INSERT INTO school_stars (owner_id, lesson_id, stars)
       SELECT $2, lesson_id, stars FROM school_stars WHERE owner_id = $1
       ON CONFLICT (owner_id, lesson_id) DO UPDATE SET
         stars = GREATEST(school_stars.stars, EXCLUDED.stars),
         updated_at = now()`,
      [fromOwner, toOwner],
    );
    await client.query("DELETE FROM school_stars WHERE owner_id = $1", [fromOwner]);
  }
}
