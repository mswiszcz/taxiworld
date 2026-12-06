CREATE TABLE passport_stamps (
  owner_id text NOT NULL,
  city text NOT NULL,
  landmark_id text NOT NULL,
  gold boolean NOT NULL DEFAULT false,
  stamped_at timestamptz NOT NULL DEFAULT now(),
  gold_at timestamptz,
  PRIMARY KEY (owner_id, city, landmark_id)
);
