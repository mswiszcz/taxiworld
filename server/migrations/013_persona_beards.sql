DELETE FROM inventory
WHERE item IN (
  'bag_backpack_orange',
  'bag_backpack_blue',
  'bag_backpack_black',
  'bag_shopping_yellow',
  'bag_shopping_pink',
  'bag_shopping_white'
);

DELETE FROM personas;
