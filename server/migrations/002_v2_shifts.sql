ALTER TABLE shifts ADD COLUMN poaches integer NOT NULL DEFAULT 0;
ALTER TABLE shifts ADD COLUMN grade text NOT NULL DEFAULT 'E';

CREATE INDEX shifts_city_played_at_idx ON shifts (city, played_at);
