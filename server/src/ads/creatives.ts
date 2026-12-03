import { randomBytes } from "node:crypto";
import {
  AD_CREATIVE_ID,
  UPLOADED_CREATIVE_PREFIX,
  type AdSlotKind,
  type AdminCreativeView,
  type CreativeStatus,
  type CreativeView,
} from "@taxiworld/shared";
import type { Pool } from "pg";

export interface CreativeImage {
  advertiserId: string;
  status: CreativeStatus;
  image: Buffer;
}

export type StatusChange = CreativeView | "missing" | "wrongState";

interface CreativeRow {
  id: string;
  kind: AdSlotKind;
  name: string;
  status: CreativeStatus;
  review_note: string | null;
  created_at: Date;
}

interface AdminCreativeRow extends CreativeRow {
  advertiser_id: string;
  company: string;
  email: string;
}

const CREATIVE_COLUMNS = "id, kind, name, status, review_note, created_at";

export function isCreativeId(id: string): boolean {
  return id.startsWith(UPLOADED_CREATIVE_PREFIX) && AD_CREATIVE_ID.test(id);
}

function toView(row: CreativeRow): CreativeView {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    status: row.status,
    reviewNote: row.review_note,
    createdAt: row.created_at.toISOString(),
  };
}

export class AdCreativeRepository {
  constructor(private readonly pool: Pool) {}

  async create(input: {
    advertiserId: string;
    kind: AdSlotKind;
    name: string;
    image: Buffer;
  }): Promise<CreativeView> {
    const id = `${UPLOADED_CREATIVE_PREFIX}${randomBytes(12).toString("hex")}`;
    const { rows } = await this.pool.query<CreativeRow>(
      `INSERT INTO ad_creatives (id, advertiser_id, kind, name, image)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${CREATIVE_COLUMNS}`,
      [id, input.advertiserId, input.kind, input.name, input.image],
    );
    return toView(rows[0]!);
  }

  async listForAdvertiser(advertiserId: string): Promise<CreativeView[]> {
    const { rows } = await this.pool.query<CreativeRow>(
      `SELECT ${CREATIVE_COLUMNS} FROM ad_creatives
       WHERE advertiser_id = $1 ORDER BY created_at DESC, id DESC`,
      [advertiserId],
    );
    return rows.map(toView);
  }

  async image(id: string): Promise<CreativeImage | null> {
    return this.findImage(id, null);
  }

  async approvedImage(id: string): Promise<Buffer | null> {
    const found = await this.findImage(id, "approved");
    return found?.image ?? null;
  }

  async listByStatus(status: CreativeStatus): Promise<AdminCreativeView[]> {
    const { rows } = await this.pool.query<AdminCreativeRow>(
      `SELECT c.id, c.kind, c.name, c.status, c.review_note, c.created_at,
              a.id AS advertiser_id, a.company, a.email
       FROM ad_creatives c JOIN advertisers a ON a.id = c.advertiser_id
       WHERE c.status = $1 ORDER BY c.created_at ASC, c.id ASC`,
      [status],
    );
    return rows.map((row) => ({
      ...toView(row),
      advertiserId: row.advertiser_id,
      company: row.company,
      email: row.email,
    }));
  }

  async setStatus(
    id: string,
    from: readonly CreativeStatus[],
    to: CreativeStatus,
    note: string | null,
  ): Promise<StatusChange> {
    if (!isCreativeId(id)) return "missing";
    const { rows } = await this.pool.query<CreativeRow>(
      `UPDATE ad_creatives SET status = $3, review_note = $4, reviewed_at = now()
       WHERE id = $1 AND status = ANY($2) RETURNING ${CREATIVE_COLUMNS}`,
      [id, from, to, note],
    );
    if (rows[0]) return toView(rows[0]);
    const { rowCount } = await this.pool.query("SELECT 1 FROM ad_creatives WHERE id = $1", [id]);
    return rowCount === 0 ? "missing" : "wrongState";
  }

  private async findImage(
    id: string,
    status: CreativeStatus | null,
  ): Promise<CreativeImage | null> {
    if (!isCreativeId(id)) return null;
    const { rows } = await this.pool.query<{
      advertiser_id: string;
      status: CreativeStatus;
      image: Buffer;
    }>(
      `SELECT advertiser_id, status, image FROM ad_creatives
       WHERE id = $1 AND ($2::text IS NULL OR status = $2)`,
      [id, status],
    );
    const row = rows[0];
    if (!row) return null;
    return { advertiserId: row.advertiser_id, status: row.status, image: row.image };
  }
}
