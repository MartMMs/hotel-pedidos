-- Avisos com a tela apagada. Um registro por aparelho, preso à sessão: sair, trocar a senha ou ser desativado apaga junto.
CREATE TABLE IF NOT EXISTS inscricoes (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  token TEXT NOT NULL REFERENCES sessoes(token) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS inscricoes_token ON inscricoes (token);

-- Par de chaves VAPID, criado pelo servidor no primeiro uso. Trocar obriga todos a ativar os avisos de novo.
CREATE TABLE IF NOT EXISTS vapid (unico BOOLEAN PRIMARY KEY DEFAULT true CHECK (unico), publica TEXT NOT NULL, privada TEXT NOT NULL);
