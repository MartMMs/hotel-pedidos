-- Kit Bebê com controle de devolução, itens novos, inspeção de UH e serviços. Pedidos antigos não mudam.
ALTER TABLE itens DROP CONSTRAINT IF EXISTS itens_grupo_check;
ALTER TABLE itens ADD CONSTRAINT itens_grupo_check CHECK (grupo IN ('ENXOVAL', 'COPA', 'EMPRESTIMO'));
UPDATE itens SET grupo = 'EMPRESTIMO' WHERE nome IN ('Berço', 'Grade de Cama');
INSERT INTO itens (nome, grupo, ordem) VALUES
  ('Travesseiro Padrão', 'ENXOVAL', 6), ('Travesseiro Baixo', 'ENXOVAL', 6), ('Lençol', 'ENXOVAL', 5),
  ('Sabonete Líquido', 'ENXOVAL', 16), ('Banheira', 'EMPRESTIMO', 8)
ON CONFLICT DO NOTHING;

-- Travesseiro vira Padrão e Baixo, cada um com o limite que já valia. O nome antigo fica nos pedidos antigos.
INSERT INTO limites (item, limite_dia)
  SELECT novo, limite_dia FROM limites, unnest(ARRAY['Travesseiro Padrão', 'Travesseiro Baixo']) AS novo WHERE item = 'Travesseiro'
ON CONFLICT DO NOTHING;
INSERT INTO limites (item, limite_dia) VALUES ('Banheira', 1) ON CONFLICT DO NOTHING;
UPDATE itens SET ativo = false WHERE nome = 'Travesseiro';

ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS balcao BOOLEAN NOT NULL DEFAULT false;     -- hóspede esperando na recepção (inspeção)
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS em_limpeza BOOLEAN NOT NULL DEFAULT false; -- inspeção: a UH ainda está sendo limpa
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS recolhidos JSONB NOT NULL DEFAULT '{}';    -- empréstimo devolvido: {"Berço": {"por": 3, "em": "..."}}
ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_status_check;
ALTER TABLE pedidos ADD CONSTRAINT pedidos_status_check
  CHECK (status IN ('AGUARDANDO','EM_ROTA','BLOQUEADO_NP','PARCIAL','INDISPONIVEL','ENTREGUE','CONFERIDO','CANCELADO','LIBERADA'));
