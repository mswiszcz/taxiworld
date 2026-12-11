CREATE TABLE login_streaks (
  owner_id text PRIMARY KEY,
  day_index integer NOT NULL DEFAULT 0 CHECK (day_index BETWEEN 0 AND 6),
  last_claimed_date text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rush_pass_progress (
  owner_id text NOT NULL,
  season_id text NOT NULL,
  xp integer NOT NULL DEFAULT 0 CHECK (xp >= 0),
  premium_unlocked boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, season_id)
);

CREATE TABLE rush_pass_claims (
  owner_id text NOT NULL,
  season_id text NOT NULL,
  tier integer NOT NULL CHECK (tier BETWEEN 1 AND 30),
  track text NOT NULL CHECK (track IN ('free', 'premium')),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, season_id, tier, track)
);

CREATE TABLE hot_shift_scores (
  day text NOT NULL,
  owner_id text NOT NULL,
  display_name text NOT NULL,
  car text NOT NULL,
  money numeric(10, 2) NOT NULL,
  fares integer NOT NULL,
  grade text NOT NULL,
  attempts integer NOT NULL DEFAULT 1,
  played_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, owner_id)
);

CREATE INDEX hot_shift_scores_rank_idx
  ON hot_shift_scores (day, money DESC, played_at ASC);

CREATE TABLE hot_shift_medals (
  day text NOT NULL,
  owner_id text NOT NULL,
  medal text NOT NULL,
  awarded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, owner_id, medal)
);
