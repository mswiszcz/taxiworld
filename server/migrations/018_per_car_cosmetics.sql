ALTER TABLE equipped_cosmetics ADD COLUMN car text NOT NULL DEFAULT 'cabbie';
ALTER TABLE equipped_cosmetics DROP CONSTRAINT equipped_cosmetics_pkey;
ALTER TABLE equipped_cosmetics ADD PRIMARY KEY (owner_id, car, kind);
ALTER TABLE equipped_cosmetics ALTER COLUMN car DROP DEFAULT;
