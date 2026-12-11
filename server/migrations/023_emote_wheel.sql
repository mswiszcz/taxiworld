CREATE TABLE emote_wheels (
  owner_id text PRIMARY KEY,
  slots text[] NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
