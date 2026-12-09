CREATE TABLE owner_progress (
  owner_id text PRIMARY KEY,
  rep integer NOT NULL DEFAULT 0 CHECK (rep >= 0),
  shifts integer NOT NULL DEFAULT 0 CHECK (shifts >= 0),
  fares integer NOT NULL DEFAULT 0 CHECK (fares >= 0),
  money integer NOT NULL DEFAULT 0 CHECK (money >= 0),
  best_grade text NOT NULL DEFAULT 'E',
  drifts integer NOT NULL DEFAULT 0 CHECK (drifts >= 0),
  shaves integer NOT NULL DEFAULT 0 CHECK (shaves >= 0),
  air_times integer NOT NULL DEFAULT 0 CHECK (air_times >= 0),
  poaches integer NOT NULL DEFAULT 0 CHECK (poaches >= 0),
  smashes integer NOT NULL DEFAULT 0 CHECK (smashes >= 0),
  speedy integer NOT NULL DEFAULT 0 CHECK (speedy >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
