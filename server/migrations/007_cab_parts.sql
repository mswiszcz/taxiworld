CREATE TABLE equipped_parts (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  car text NOT NULL,
  slot text NOT NULL,
  item text NOT NULL,
  PRIMARY KEY (user_id, car, slot)
);

CREATE TABLE cab_plates (
  user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  plate text NOT NULL
);
