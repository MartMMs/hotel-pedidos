-- Rouparia de cada andar: quanto deve ter (mínimo, o admin define) e quanto tinha na última contagem.
-- andar = 2 primeiros dígitos da UH (13 = Prédio 1, 3º andar).
CREATE TABLE IF NOT EXISTS estoque_andar (
  andar TEXT NOT NULL CHECK (andar ~ '^[12][1-6]$'),
  item TEXT NOT NULL,
  minimo INT NOT NULL DEFAULT 0 CHECK (minimo BETWEEN 0 AND 500),
  contado INT CHECK (contado BETWEEN 0 AND 500),
  contado_em TIMESTAMPTZ,
  contado_por INT REFERENCES usuarios(id),
  PRIMARY KEY (andar, item)
);
