CREATE TABLE wallets (
  owner_id text PRIMARY KEY,
  coins integer NOT NULL DEFAULT 0 CHECK (coins >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE wallet_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id text NOT NULL,
  delta integer NOT NULL,
  reason text NOT NULL,
  ref text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, reason, ref)
);

CREATE TABLE inventory (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  item text NOT NULL,
  acquired_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item)
);

CREATE TABLE equipped_tuning (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  car text NOT NULL,
  slot text NOT NULL,
  item text NOT NULL,
  PRIMARY KEY (user_id, car, slot)
);

CREATE TABLE equipped_cosmetics (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind text NOT NULL,
  item text NOT NULL,
  PRIMARY KEY (user_id, kind)
);

CREATE TABLE challenge_progress (
  owner_id text NOT NULL,
  period_key text NOT NULL,
  goal_id text NOT NULL,
  progress numeric(12, 2) NOT NULL DEFAULT 0,
  completed_at timestamptz,
  PRIMARY KEY (owner_id, period_key, goal_id)
);

CREATE TABLE shift_metrics (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id text NOT NULL,
  guest boolean NOT NULL,
  city text NOT NULL,
  session_shift integer NOT NULL,
  duration_seconds integer NOT NULL,
  money numeric(10, 2) NOT NULL,
  fares integer NOT NULL,
  poaches integer NOT NULL,
  tips integer NOT NULL,
  tip_money numeric(10, 2) NOT NULL,
  carrying_seconds real NOT NULL,
  contested_pickups integer NOT NULL,
  crowd_avg real NOT NULL,
  played_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, played_at, session_shift)
);

CREATE INDEX shift_metrics_played_at_idx ON shift_metrics (played_at);

CREATE TABLE client_metrics (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id text NOT NULL,
  guest boolean NOT NULL,
  kind text NOT NULL,
  value_ms integer NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE owner_aliases (
  guest_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
