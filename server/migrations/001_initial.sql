CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  username_lower text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE shifts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  city text NOT NULL,
  car text NOT NULL,
  driver text NOT NULL,
  money numeric(10, 2) NOT NULL,
  fares integer NOT NULL,
  duration_seconds integer NOT NULL,
  played_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX shifts_best_per_user_idx ON shifts (city, user_id, money DESC, played_at);
