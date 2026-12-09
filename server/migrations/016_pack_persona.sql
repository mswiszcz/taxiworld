DELETE FROM inventory
WHERE item LIKE 'hair\_%' ESCAPE '\'
   OR item LIKE 'beard\_%' ESCAPE '\'
   OR item LIKE 'hat\_%' ESCAPE '\'
   OR item LIKE 'glasses\_%' ESCAPE '\'
   OR item LIKE 'top\_%' ESCAPE '\'
   OR item LIKE 'bottom\_%' ESCAPE '\'
   OR item LIKE 'shoes\_%' ESCAPE '\'
   OR item LIKE 'gloves\_%' ESCAPE '\';

DELETE FROM personas;
