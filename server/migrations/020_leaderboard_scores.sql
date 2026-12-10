CREATE TABLE leaderboard_scores (
  city text NOT NULL,
  period_key text NOT NULL,
  owner_id text NOT NULL,
  display_name text NOT NULL,
  car text NOT NULL,
  money numeric(10, 2) NOT NULL,
  fares int NOT NULL,
  grade text NOT NULL,
  played_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (city, period_key, owner_id)
);

CREATE INDEX leaderboard_scores_rank_idx
  ON leaderboard_scores (city, period_key, money DESC, played_at ASC);
