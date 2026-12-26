CREATE TABLE usuarios (
  id SERIAL PRIMARY KEY,
  nome TEXT NOT NULL,
  login TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  papel TEXT NOT NULL CHECK (papel IN ('ADMIN', 'RECEPCAO', 'OPERADOR', 'LAVANDERIA')),
  trocar_senha BOOLEAN NOT NULL DEFAULT true,
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE sessoes (
  token TEXT PRIMARY KEY,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_em TIMESTAMPTZ NOT NULL
);
CREATE TABLE pedidos (
  id SERIAL PRIMARY KEY,
  uh TEXT NOT NULL,
  itens JSONB NOT NULL DEFAULT '{}',
  novos JSONB NOT NULL DEFAULT '[]',
  obs TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'AGUARDANDO'
    CHECK (status IN ('AGUARDANDO','EM_ROTA','BLOQUEADO_NP','PARCIAL','INDISPONIVEL','ENTREGUE','CONFERIDO')),
  operador_id INT REFERENCES usuarios(id),
  motivo TEXT,
  entregues JSONB,
  consumo JSONB,
  por_operador BOOLEAN NOT NULL DEFAULT false,
  cobrado BOOLEAN NOT NULL DEFAULT false,
  arquivado BOOLEAN NOT NULL DEFAULT false,
  criado_por INT NOT NULL REFERENCES usuarios(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  finalizado_em TIMESTAMPTZ
);
CREATE INDEX pedidos_fila ON pedidos (criado_em) WHERE NOT arquivado;
