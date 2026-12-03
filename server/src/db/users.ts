import type { Pool } from "pg";
import type { Queryable } from "./transaction.ts";

export interface User {
  id: string;
  username: string;
}

export interface UserWithPassword extends User {
  passwordHash: string | null;
}

export type IdentityProvider = "crazygames";

const UNIQUE_VIOLATION = "23505";

export class UserRepository {
  constructor(private readonly pool: Pool) {}

  async create(
    username: string,
    passwordHash: string | null,
    client: Queryable = this.pool,
  ): Promise<User | null> {
    const { rows } = await client.query<User>(
      `INSERT INTO users (username, username_lower, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (username_lower) DO NOTHING
       RETURNING id, username`,
      [username, username.toLowerCase(), passwordHash],
    );
    return rows[0] ?? null;
  }

  async rename(id: string, username: string): Promise<boolean> {
    try {
      const { rowCount } = await this.pool.query(
        "UPDATE users SET username = $2, username_lower = $3 WHERE id = $1",
        [id, username, username.toLowerCase()],
      );
      return rowCount === 1;
    } catch (error) {
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) return false;
      throw error;
    }
  }

  async alias(client: Queryable, guestId: string, userId: string): Promise<void> {
    await client.query("INSERT INTO owner_aliases (guest_id, user_id) VALUES ($1, $2)", [
      guestId,
      userId,
    ]);
  }

  async aliasOf(client: Queryable, guestId: string): Promise<string | null> {
    const { rows } = await client.query<{ user_id: string }>(
      "SELECT user_id FROM owner_aliases WHERE guest_id = $1",
      [guestId],
    );
    return rows[0]?.user_id ?? null;
  }

  async findByIdentity(
    client: Queryable,
    provider: IdentityProvider,
    externalId: string,
  ): Promise<User | null> {
    const { rows } = await client.query<User>(
      `SELECT users.id, users.username FROM user_identities
       JOIN users ON users.id = user_identities.user_id
       WHERE provider = $1 AND external_id = $2`,
      [provider, externalId],
    );
    return rows[0] ?? null;
  }

  async linkIdentity(
    client: Queryable,
    provider: IdentityProvider,
    externalId: string,
    userId: string,
  ): Promise<void> {
    await client.query(
      "INSERT INTO user_identities (provider, external_id, user_id) VALUES ($1, $2, $3)",
      [provider, externalId, userId],
    );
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
