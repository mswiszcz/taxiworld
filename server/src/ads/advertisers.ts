import type { Pool } from "pg";
import { z } from "zod";

export interface AdvertiserRecord {
  id: string;
  email: string;
  company: string;
  passwordHash: string;
  balanceMicros: number;
  createdAt: Date;
}

interface AdvertiserRow {
  id: string;
  email: string;
  company: string;
  password_hash: string;
  balance_micros: string;
  created_at: Date;
}

const UNIQUE_VIOLATION = "23505";
const COLUMNS = "id, email, company, password_hash, balance_micros, created_at";
const uuidSchema = z.uuid();

function toRecord(row: AdvertiserRow): AdvertiserRecord {
  return {
    id: row.id,
    email: row.email,
    company: row.company,
    passwordHash: row.password_hash,
    balanceMicros: Number(row.balance_micros),
    createdAt: row.created_at,
  };
}

export class AdvertiserRepository {
  constructor(private readonly pool: Pool) {}

  async create(input: {
    email: string;
    passwordHash: string;
    company: string;
  }): Promise<AdvertiserRecord | null> {
    try {
      const { rows } = await this.pool.query<AdvertiserRow>(
        `INSERT INTO advertisers (email, password_hash, company, terms_accepted_at)
         VALUES ($1, $2, $3, now()) RETURNING ${COLUMNS}`,
        [input.email, input.passwordHash, input.company],
      );
      return rows[0] ? toRecord(rows[0]) : null;
    } catch (error) {
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) return null;
      throw error;
    }
  }

  async findByEmail(email: string): Promise<AdvertiserRecord | null> {
    const { rows } = await this.pool.query<AdvertiserRow>(
      `SELECT ${COLUMNS} FROM advertisers WHERE email = $1`,
      [email],
    );
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async findById(id: string): Promise<AdvertiserRecord | null> {
    if (!uuidSchema.safeParse(id).success) return null;
    const { rows } = await this.pool.query<AdvertiserRow>(
      `SELECT ${COLUMNS} FROM advertisers WHERE id = $1`,
      [id],
    );
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async list(): Promise<AdvertiserRecord[]> {
    const { rows } = await this.pool.query<AdvertiserRow>(
      `SELECT ${COLUMNS} FROM advertisers ORDER BY created_at DESC, id DESC`,
    );
    return rows.map(toRecord);
  }
}
