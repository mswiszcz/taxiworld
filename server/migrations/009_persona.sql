ALTER TABLE shifts DROP COLUMN driver;

WITH tops (outfit, top) AS (
  VALUES
    ('outfitNavyBlazer', 'top_blazer'),
    ('outfitTweedBrown', 'top_tweed_jacket'),
    ('outfitHiVis', 'top_hivis'),
    ('outfitOxfordRed', 'top_oxford')
)
INSERT INTO inventory (user_id, item, acquired_at)
SELECT inventory.user_id, tops.top, inventory.acquired_at
FROM inventory JOIN tops ON tops.outfit = inventory.item
ON CONFLICT DO NOTHING;

DELETE FROM inventory
WHERE item IN ('outfitNavyBlazer', 'outfitTweedBrown', 'outfitHiVis', 'outfitOxfordRed');

DELETE FROM equipped_cosmetics WHERE kind = 'outfit';

CREATE TABLE personas (
  user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  persona text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
