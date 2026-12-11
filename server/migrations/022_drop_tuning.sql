DROP TABLE IF EXISTS equipped_tuning;
DELETE FROM inventory WHERE item IN (
  'torqueCam', 'longGears', 'stiffSprings', 'softDampers',
  'streetSlicks', 'driftCompound', 'bullBar', 'carbonPanels',
  'shortShift', 'coilovers', 'semiSlicks', 'rollCage'
);
