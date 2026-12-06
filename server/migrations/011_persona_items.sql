WITH first_items (piece, item) AS (
  VALUES
    ('hat_flat_cap', 'hat_flat_cap_brown'),
    ('hat_cap_plain', 'hat_cap_plain_blue'),
    ('hat_beanie', 'hat_beanie_teal'),
    ('hat_cap_checker', 'hat_cap_checker_red'),
    ('glasses_rimmed', 'glasses_rimmed_black'),
    ('glasses_sunglasses', 'glasses_sunglasses_black'),
    ('glasses_heart', 'glasses_heart_pink'),
    ('top_tshirt', 'top_tshirt_white'),
    ('top_tank', 'top_tank_white'),
    ('top_open_shirt', 'top_open_shirt_red'),
    ('top_hoodie', 'top_hoodie_purple'),
    ('top_bomber', 'top_bomber_olive'),
    ('top_crop_jacket', 'top_crop_jacket_yellow'),
    ('top_crop_star', 'top_crop_star_white'),
    ('top_blazer', 'top_blazer_navy'),
    ('top_tweed_jacket', 'top_tweed_jacket_brown'),
    ('top_hivis', 'top_hivis_grey'),
    ('top_oxford', 'top_oxford_red'),
    ('bottom_jeans', 'bottom_jeans_blue'),
    ('bottom_chinos', 'bottom_chinos_beige'),
    ('bottom_denim_shorts', 'bottom_denim_shorts_light'),
    ('bottom_cargo', 'bottom_cargo_khaki'),
    ('bottom_pleated_skirt', 'bottom_pleated_skirt_red'),
    ('shoes_sneakers', 'shoes_sneakers_white'),
    ('shoes_boots', 'shoes_boots_black'),
    ('shoes_dress', 'shoes_dress_brown'),
    ('shoes_lightning', 'shoes_lightning_red'),
    ('gloves_fingerless', 'gloves_fingerless_black'),
    ('bag_backpack', 'bag_backpack_orange'),
    ('bag_shopping', 'bag_shopping_yellow')
)
INSERT INTO inventory (user_id, item, acquired_at)
SELECT inventory.user_id, first_items.item, inventory.acquired_at
FROM inventory JOIN first_items ON first_items.piece = inventory.item
ON CONFLICT DO NOTHING;

DELETE FROM inventory
WHERE item IN (
  'hat_flat_cap',
  'hat_cap_plain',
  'hat_beanie',
  'hat_cap_checker',
  'glasses_rimmed',
  'glasses_sunglasses',
  'glasses_heart',
  'top_tshirt',
  'top_tank',
  'top_open_shirt',
  'top_hoodie',
  'top_bomber',
  'top_crop_jacket',
  'top_crop_star',
  'top_blazer',
  'top_tweed_jacket',
  'top_hivis',
  'top_oxford',
  'bottom_jeans',
  'bottom_chinos',
  'bottom_denim_shorts',
  'bottom_cargo',
  'bottom_pleated_skirt',
  'shoes_sneakers',
  'shoes_boots',
  'shoes_dress',
  'shoes_lightning',
  'gloves_fingerless',
  'bag_backpack',
  'bag_shopping'
);

DELETE FROM personas;
