-- Catálogo editável pelo admin. Item desativado some das telas, mas pedidos antigos continuam mostrando o nome.
CREATE TABLE IF NOT EXISTS itens (
  nome TEXT PRIMARY KEY CHECK (length(nome) BETWEEN 1 AND 40),
  grupo TEXT NOT NULL CHECK (grupo IN ('ENXOVAL', 'COPA')),
  ativo BOOLEAN NOT NULL DEFAULT true,
  ordem SERIAL
);
INSERT INTO itens (nome, grupo) VALUES
  ('Toalha Banho', 'ENXOVAL'), ('Toalha Rosto', 'ENXOVAL'), ('Toalha Piso', 'ENXOVAL'), ('Edredom', 'ENXOVAL'),
  ('Cobertor', 'ENXOVAL'), ('Travesseiro', 'ENXOVAL'), ('Berço', 'ENXOVAL'), ('Grade de Cama', 'ENXOVAL'),
  ('Água s/ Gás', 'COPA'), ('Água c/ Gás', 'COPA'), ('Cápsula Café', 'COPA')
ON CONFLICT DO NOTHING;
-- Frigobar (consumo na conferência) tem nomes que podem repetir os da copa, por isso tabela própria.
CREATE TABLE IF NOT EXISTS itens_frigobar (
  nome TEXT PRIMARY KEY CHECK (length(nome) BETWEEN 1 AND 40),
  ativo BOOLEAN NOT NULL DEFAULT true,
  ordem SERIAL
);
INSERT INTO itens_frigobar (nome) VALUES ('Água s/ Gás'), ('Kit Kat'), ('Fini'), ('Snickers'), ('Kinder Ovo'), ('Outro')
ON CONFLICT DO NOTHING;
