CREATE TABLE wheel_spins (
  owner_id TEXT NOT NULL,
  day TEXT NOT NULL,
  free_used BOOLEAN NOT NULL DEFAULT false,
  ad_spins INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (owner_id, day)
);
