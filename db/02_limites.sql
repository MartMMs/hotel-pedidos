-- Máximo que uma UH pode pedir de cada item por dia. Item sem linha aqui não tem limite.
CREATE TABLE IF NOT EXISTS limites (
  item TEXT PRIMARY KEY,
  limite_dia INT NOT NULL CHECK (limite_dia BETWEEN 1 AND 50)
);
INSERT INTO limites (item, limite_dia) VALUES
  ('Edredom', 2), ('Cobertor', 2), ('Travesseiro', 4), ('Berço', 1), ('Grade de Cama', 1),
  ('Toalha Banho', 6), ('Toalha Rosto', 6), ('Toalha Piso', 4),
  ('Água s/ Gás', 6), ('Água c/ Gás', 6), ('Cápsula Café', 10)
ON CONFLICT DO NOTHING;
