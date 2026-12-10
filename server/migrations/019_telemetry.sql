ALTER TABLE client_metrics ADD COLUMN IF NOT EXISTS meta text;

CREATE INDEX IF NOT EXISTS client_metrics_kind_at_idx ON client_metrics (kind, at);
CREATE INDEX IF NOT EXISTS shift_metrics_owner_played_idx ON shift_metrics (owner_id, played_at);
