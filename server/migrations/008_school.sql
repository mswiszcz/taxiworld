CREATE TABLE school_stars (
  owner_id text NOT NULL,
  lesson_id text NOT NULL,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 3),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, lesson_id)
);
