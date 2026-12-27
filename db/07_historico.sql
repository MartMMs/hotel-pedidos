-- Aba Entregues: busca sem diferenciar acento e filtro por dia.
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE INDEX IF NOT EXISTS pedidos_finalizado ON pedidos (finalizado_em DESC);
