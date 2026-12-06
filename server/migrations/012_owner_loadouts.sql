ALTER TABLE inventory DROP CONSTRAINT inventory_user_id_fkey;
ALTER TABLE inventory RENAME COLUMN user_id TO owner_id;
ALTER TABLE inventory ALTER COLUMN owner_id TYPE text USING owner_id::text;

ALTER TABLE equipped_tuning DROP CONSTRAINT equipped_tuning_user_id_fkey;
ALTER TABLE equipped_tuning RENAME COLUMN user_id TO owner_id;
ALTER TABLE equipped_tuning ALTER COLUMN owner_id TYPE text USING owner_id::text;

ALTER TABLE equipped_cosmetics DROP CONSTRAINT equipped_cosmetics_user_id_fkey;
ALTER TABLE equipped_cosmetics RENAME COLUMN user_id TO owner_id;
ALTER TABLE equipped_cosmetics ALTER COLUMN owner_id TYPE text USING owner_id::text;

ALTER TABLE equipped_parts DROP CONSTRAINT equipped_parts_user_id_fkey;
ALTER TABLE equipped_parts RENAME COLUMN user_id TO owner_id;
ALTER TABLE equipped_parts ALTER COLUMN owner_id TYPE text USING owner_id::text;

ALTER TABLE cab_plates DROP CONSTRAINT cab_plates_user_id_fkey;
ALTER TABLE cab_plates RENAME COLUMN user_id TO owner_id;
ALTER TABLE cab_plates ALTER COLUMN owner_id TYPE text USING owner_id::text;

ALTER TABLE personas DROP CONSTRAINT personas_user_id_fkey;
ALTER TABLE personas RENAME COLUMN user_id TO owner_id;
ALTER TABLE personas ALTER COLUMN owner_id TYPE text USING owner_id::text;
