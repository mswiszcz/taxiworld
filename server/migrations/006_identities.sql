CREATE TABLE user_identities (
  provider text NOT NULL,
  external_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, external_id)
);

ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
