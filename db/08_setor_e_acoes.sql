-- Setor de cada pedido, quem fez cada ação e chave contra envio repetido. Só acrescenta.
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS setor TEXT NOT NULL DEFAULT 'GOVERNANCA' CHECK (setor IN ('GOVERNANCA', 'ROOM_SERVICE', 'LAVANDERIA'));
UPDATE pedidos SET setor = 'LAVANDERIA' WHERE itens ? 'Coleta de roupa para lavar';

CREATE TABLE IF NOT EXISTS pedido_acoes (
  id BIGSERIAL PRIMARY KEY,
  pedido_id INT NOT NULL REFERENCES pedidos(id),
  usuario_id INT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL,
  detalhe TEXT,
  em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pedido_acoes_pedido ON pedido_acoes (pedido_id);

-- Cada envio do celular leva uma chave: se a rede cair depois de gravar, tentar de novo não grava outra vez.
CREATE TABLE IF NOT EXISTS envios (chave TEXT PRIMARY KEY, em TIMESTAMPTZ NOT NULL DEFAULT now());
