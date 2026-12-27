-- Room Service: perfil, etapa "em preparo", hora marcada e cardápio próprio. Pedidos antigos não mudam.
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_papel_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_papel_check CHECK (papel IN ('ADMIN', 'RECEPCAO', 'OPERADOR', 'LAVANDERIA', 'ROOM_SERVICE'));

ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_status_check;
ALTER TABLE pedidos ADD CONSTRAINT pedidos_status_check
  CHECK (status IN ('AGUARDANDO','EM_PREPARO','EM_ROTA','BLOQUEADO_NP','PARCIAL','INDISPONIVEL','ENTREGUE','CONFERIDO','CANCELADO','LIBERADA'));
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS agendado_para TIMESTAMPTZ;

-- Tabela própria: o cardápio pode ter nomes iguais aos da governança. As variações entram no nome do item do pedido: "Chá (Quente, Para viagem)".
CREATE TABLE IF NOT EXISTS cardapio (
  nome TEXT PRIMARY KEY CHECK (length(nome) BETWEEN 1 AND 40),
  escolhas TEXT[] NOT NULL DEFAULT '{}',  -- precisa escolher exatamente uma
  opcionais TEXT[] NOT NULL DEFAULT '{}', -- quantas quiser
  ativo BOOLEAN NOT NULL DEFAULT true,
  em_falta BOOLEAN NOT NULL DEFAULT false,
  falta_por INT REFERENCES usuarios(id),
  falta_em TIMESTAMPTZ
);
