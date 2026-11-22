import type { Pool } from "pg";

export interface User {
  id: string;
  username: string;
}

export interface UserWithPassword extends User {
  passwordHash: string;
}

const UNIQUE_VIOLATION = "23505";

export class UserRepository {
  constructor(private readonly pool: Pool) {}

  async create(username: string, passwordHash: string): Promise<User | null> {
    try {
      const { rows } = await this.pool.query<User>(
        `INSERT INTO users (username, username_lower, password_hash) VALUES ($1, $2, $3)
         RETURNING id, username`,
        [username, username.toLowerCase(), passwordHash],
      );
      return rows[0] ?? null;
    } catch (error) {
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) return null;
      throw error;
    }
  }

  async findByUsername(username: string): Promise<UserWithPassword | null> {
    const { rows } = await this.pool.query<UserWithPassword>(
      `SELECT id, username, password_hash AS "passwordHash" FROM users WHERE username_lower = $1`,
      [username.toLowerCase()],
    );
    return rows[0] ?? null;
  }

  async findById(id: string): Promise<User | null> {
    const { rows } = await this.pool.query<User>("SELECT id, username FROM users WHERE id = $1", [
      id,
    ]);
    return rows[0] ?? null;
  }
}
