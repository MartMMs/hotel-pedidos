-- Cancelar pedido, item extra entregue na hora e quem entregou. Só acrescenta: nenhum pedido antigo muda.
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS extras JSONB;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS entregue_por INT REFERENCES usuarios(id); -- quem levou; operador_id continua sendo quem assumiu
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS baixado_por INT REFERENCES usuarios(id);  -- quem tocou em ENTREGUE
ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_status_check;
ALTER TABLE pedidos ADD CONSTRAINT pedidos_status_check
  CHECK (status IN ('AGUARDANDO','EM_ROTA','BLOQUEADO_NP','PARCIAL','INDISPONIVEL','ENTREGUE','CONFERIDO','CANCELADO'));
