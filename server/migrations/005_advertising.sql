CREATE TABLE advertisers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  company text NOT NULL,
  balance_micros bigint NOT NULL DEFAULT 0 CHECK (balance_micros >= 0),
  terms_accepted_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE advertiser_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  advertiser_id uuid NOT NULL REFERENCES advertisers (id) ON DELETE RESTRICT,
  delta_micros bigint NOT NULL,
  reason text NOT NULL CHECK (reason IN ('topup', 'impressions', 'refund')),
  ref text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (advertiser_id, reason, ref)
);

CREATE TABLE ad_creatives (
  id text PRIMARY KEY,
  advertiser_id uuid NOT NULL REFERENCES advertisers (id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('billboard', 'post', 'wall')),
  name text NOT NULL,
  image bytea NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'pulled')),
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ad_creatives_status_idx ON ad_creatives (status, created_at);

CREATE TABLE ad_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advertiser_id uuid NOT NULL REFERENCES advertisers (id) ON DELETE RESTRICT,
  name text NOT NULL,
  markets text[] NOT NULL DEFAULT '{}',
  starts_on date NOT NULL,
  ends_on date,
  budget_micros bigint NOT NULL CHECK (budget_micros > 0),
  daily_budget_micros bigint CHECK (daily_budget_micros > 0),
  cpm_pence integer NOT NULL CHECK (cpm_pence > 0),
  spent_micros bigint NOT NULL DEFAULT 0 CHECK (spent_micros >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE TABLE ad_campaign_creatives (
  campaign_id uuid NOT NULL REFERENCES ad_campaigns (id) ON DELETE CASCADE,
  creative_id text NOT NULL REFERENCES ad_creatives (id) ON DELETE CASCADE,
  PRIMARY KEY (campaign_id, creative_id)
);

CREATE TABLE ad_impressions_daily (
  campaign_id uuid NOT NULL REFERENCES ad_campaigns (id) ON DELETE CASCADE,
  market text NOT NULL,
  day date NOT NULL,
  impressions bigint NOT NULL DEFAULT 0,
  cost_micros bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (campaign_id, market, day)
);

CREATE TABLE ad_topups (
  checkout_session text PRIMARY KEY,
  advertiser_id uuid NOT NULL REFERENCES advertisers (id) ON DELETE RESTRICT,
  amount_pence integer NOT NULL CHECK (amount_pence > 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'expired')),
  payment_intent text,
  refunded_pence integer NOT NULL DEFAULT 0 CHECK (refunded_pence >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  CHECK (refunded_pence <= amount_pence)
);

CREATE TABLE ad_refund_parts (
  request_id uuid NOT NULL,
  checkout_session text NOT NULL REFERENCES ad_topups (checkout_session) ON DELETE RESTRICT,
  advertiser_id uuid NOT NULL REFERENCES advertisers (id) ON DELETE RESTRICT,
  amount_pence integer NOT NULL CHECK (amount_pence > 0),
  sent_at timestamptz,
  PRIMARY KEY (request_id, checkout_session)
);
