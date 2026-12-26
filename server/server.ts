import express from 'express';
import pg from 'pg';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import type { Request, Response, NextFunction } from 'express';
import { aplicar, ANDARES, catalogo, excedeLimite, validarEstoque, CONFERENCIA, validarNovo, validarNovaSenha, Recusa, SENHA_PADRAO, type Acao, type Papel, type Pedido, type Qtds } from './regras.ts';

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://hotel:hotel@localhost:5434/hotel' });
const app = express();
app.use(express.json({ limit: '20kb' }));

type Usuario = { id: number; nome: string; login: string; papel: Papel; trocarSenha: boolean };
const usuarioDe = (res: Response) => res.locals.usuario as Usuario;

// ---- senha (scrypt, sem dependência) ----
const scryptAsync = promisify(scrypt) as (s: string, salt: string, n: number) => Promise<Buffer>;
async function hash(senha: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await scryptAsync(senha, salt, 64)).toString('hex')}`;
}
async function confere(senha: string, guardado: string) {
  const [salt, h] = guardado.split(':');
  const calc = await scryptAsync(senha, salt, 64);
  return timingSafeEqual(calc, Buffer.from(h, 'hex'));
}

// ---- tempo real (SSE) ----
// shortcut: clientes em memória, só funciona com 1 instância do servidor; usar Redis pub/sub se escalar.
const clientes = new Set<Response>();
const avisar = () => { for (const c of clientes) c.write('data: mudou\n\n'); };

// ---- login ----
// shortcut: limite de tentativas em memória (zera ao reiniciar); suficiente para 1 servidor.
const tentativas = new Map<string, { n: number; ate: number }>();
const BLOQUEIO_MS = 15 * 60_000;

app.post('/api/login', async (req, res) => {
  const login = String(req.body?.login ?? '').trim().toLowerCase();
  const senha = String(req.body?.senha ?? '');
  const t = tentativas.get(login);
  if (t && t.n >= 5 && t.ate > Date.now()) return res.status(429).json({ erro: 'Muitas tentativas. Aguarde 15 minutos.' });

  const { rows: [u] } = await db.query('SELECT * FROM usuarios WHERE login = $1 AND ativo', [login]);
  if (!u || !(await confere(senha, u.senha_hash))) {
    tentativas.set(login, { n: (t && t.ate > Date.now() ? t.n : 0) + 1, ate: Date.now() + BLOQUEIO_MS });
    return res.status(401).json({ erro: 'Usuário ou senha incorretos' });
  }
  tentativas.delete(login);
  const token = randomBytes(24).toString('hex');
  await db.query("INSERT INTO sessoes (token, usuario_id, expira_em) VALUES ($1, $2, now() + interval '30 days')", [token, u.id]);
  res.json({ token, usuario: { id: u.id, nome: u.nome, login: u.login, papel: u.papel, trocarSenha: u.trocar_senha } });
});

async function exigeLogin(req: Request, res: Response, next: NextFunction) {
  // EventSource não envia cabeçalho, por isso aceita ?token= também.
  const token = req.get('authorization')?.replace('Bearer ', '') || String(req.query.token ?? '');
  const { rows: [u] } = await db.query(
    `SELECT u.id, u.nome, u.login, u.papel, u.trocar_senha AS "trocarSenha" FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token = $1 AND s.expira_em > now() AND u.ativo`,
    [token],
  );
  if (!u) return res.status(401).json({ erro: 'Faça login' });
  // Com a senha padrão, só deixa trocar a senha ou sair.
  if (u.trocarSenha && !['/senha', '/sair', '/eu'].includes(req.path)) return res.status(403).json({ erro: 'Troque a senha padrão' });
  res.locals.usuario = u;
  res.locals.token = token;
  next();
}
app.use('/api', exigeLogin);

app.get('/api/eu', (_req, res) => res.json(usuarioDe(res)));

app.post('/api/sair', async (_req, res) => {
  await db.query('DELETE FROM sessoes WHERE token = $1', [res.locals.token]);
  res.json({ ok: true });
});

app.post('/api/senha', async (req, res) => {
  const u = usuarioDe(res);
  const atual = String(req.body?.atual ?? ''), nova = String(req.body?.nova ?? '');
  const { rows: [r] } = await db.query('SELECT senha_hash FROM usuarios WHERE id = $1', [u.id]);
  if (!(await confere(atual, r.senha_hash))) return res.status(400).json({ erro: 'Senha atual incorreta' });
  const erro = validarNovaSenha(nova);
  if (erro) return res.status(400).json({ erro });
  await db.query('UPDATE usuarios SET senha_hash = $1, trocar_senha = false WHERE id = $2', [await hash(nova), u.id]);
  // Derruba as outras sessões desse usuário.
  await db.query('DELETE FROM sessoes WHERE usuario_id = $1 AND token <> $2', [u.id, res.locals.token]);
  res.json({ ...u, trocarSenha: false });
});

// ---- admin: usuários ----
function exigeAdmin(_req: Request, res: Response, next: NextFunction) {
  if (usuarioDe(res).papel !== 'ADMIN') return res.status(403).json({ erro: 'Só o administrador' });
  next();
}
const PAPEIS: Papel[] = ['ADMIN', 'RECEPCAO', 'OPERADOR', 'LAVANDERIA'];

app.get('/api/usuarios', exigeAdmin, async (_req, res) => {
  const { rows } = await db.query('SELECT id, nome, login, papel, ativo, trocar_senha AS "trocarSenha" FROM usuarios ORDER BY ativo DESC, nome');
  res.json(rows);
});

app.post('/api/usuarios', exigeAdmin, async (req, res) => {
  const nome = String(req.body?.nome ?? '').trim().slice(0, 60);
  const login = String(req.body?.login ?? '').trim().toLowerCase();
  const papel = req.body?.papel as Papel;
  if (!nome) return res.status(400).json({ erro: 'Informe o nome' });
  if (!/^[a-z0-9._-]{3,30}$/.test(login)) return res.status(400).json({ erro: 'Login: 3 a 30 letras minúsculas, números, ponto ou traço' });
  if (!PAPEIS.includes(papel)) return res.status(400).json({ erro: 'Papel inválido' });
  try {
    await db.query('INSERT INTO usuarios (nome, login, papel, senha_hash) VALUES ($1, $2, $3, $4)', [nome, login, papel, await hash(SENHA_PADRAO)]);
  } catch (e: any) {
    if (e.code === '23505') return res.status(409).json({ erro: 'Esse login já existe' });
    throw e;
  }
  res.status(201).json({ ok: true });
});

app.post('/api/usuarios/:id/:acao', exigeAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (id === usuarioDe(res).id) return res.status(400).json({ erro: 'Use "Trocar senha" para a sua própria conta' });
  const sql: Record<string, [string, unknown[]]> = {
    resetar: ['UPDATE usuarios SET senha_hash = $2, trocar_senha = true WHERE id = $1', [await hash(SENHA_PADRAO)]],
    desativar: ['UPDATE usuarios SET ativo = false WHERE id = $1', []],
    ativar: ['UPDATE usuarios SET ativo = true WHERE id = $1', []],
  };
  const q = sql[req.params.acao];
  if (!q) return res.status(404).json({ erro: 'Ação inválida' });
  const { rowCount } = await db.query(q[0], [id, ...q[1]]);
  if (!rowCount) return res.status(404).json({ erro: 'Usuário não encontrado' });
  if (req.params.acao !== 'ativar') await db.query('DELETE FROM sessoes WHERE usuario_id = $1', [id]);
  res.json({ ok: true });
});

// ---- pedidos ----
const SELECT = `
  SELECT p.id, p.uh, p.itens, p.novos, p.obs, p.status, p.operador_id AS "operadorId", o.nome AS operador,
         p.motivo, p.entregues, p.consumo, p.por_operador AS "porOperador", p.cobrado, p.arquivado,
         p.criado_em AS "criadoEm", p.finalizado_em AS "finalizadoEm"
  FROM pedidos p LEFT JOIN usuarios o ON o.id = p.operador_id`;

app.get('/api/pedidos', async (_req, res) => {
  // Fila: tudo que não foi arquivado; entregas comuns só as de hoje (lista "Entregues hoje" da recepção).
  const { rows } = await db.query(
    `${SELECT} WHERE NOT p.arquivado AND (p.status <> 'ENTREGUE' OR p.por_operador
       OR (p.finalizado_em AT TIME ZONE 'America/Sao_Paulo')::date = (now() AT TIME ZONE 'America/Sao_Paulo')::date)
     ORDER BY p.criado_em`,
  );
  res.json(rows);
});

// ---- limite por item, por UH, por dia ----
type Cliente = pg.PoolClient;
async function checarLimite(c: Cliente, uh: string, novos: Qtds) {
  // Trava a UH até o fim da transação: dois lançamentos juntos não furam o limite.
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`uh:${uh}`]);
  const { rows: lim } = await c.query('SELECT item, limite_dia FROM limites');
  // "Hoje" no fuso do hotel, não em UTC.
  const { rows: ja } = await c.query(
    `SELECT k AS item, SUM(v::int)::int AS n FROM pedidos, jsonb_each_text(itens) AS e(k, v)
     WHERE uh = $1 AND status <> 'INDISPONIVEL' AND NOT por_operador
       AND (criado_em AT TIME ZONE 'America/Sao_Paulo')::date = (now() AT TIME ZONE 'America/Sao_Paulo')::date
     GROUP BY k`,
    [uh],
  );
  const msg = excedeLimite(
    Object.fromEntries(ja.map((r) => [r.item, r.n])), novos, Object.fromEntries(lim.map((r) => [r.item, r.limite_dia])),
  );
  if (msg) throw new Recusa(msg);
}

async function transacao<T>(fn: (c: Cliente) => Promise<T>) {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

app.get('/api/limites', async (_req, res) => {
  const { rows } = await db.query('SELECT item, limite_dia FROM limites');
  res.json(Object.fromEntries(rows.map((r) => [r.item, r.limite_dia])));
});

app.post('/api/limites', exigeAdmin, async (req, res) => {
  const item = String(req.body?.item ?? '');
  const limite = req.body?.limite;
  if (![...catalogo.ENXOVAL, ...catalogo.COPA].includes(item)) return res.status(400).json({ erro: 'Item inválido' });
  if (limite === null) await db.query('DELETE FROM limites WHERE item = $1', [item]);
  else if (Number.isInteger(limite) && limite >= 1 && limite <= 50)
    await db.query('INSERT INTO limites (item, limite_dia) VALUES ($1, $2) ON CONFLICT (item) DO UPDATE SET limite_dia = $2', [item, limite]);
  else return res.status(400).json({ erro: 'Limite deve ser de 1 a 50, ou vazio para sem limite' });
  res.json({ ok: true });
});

// ---- catálogo de itens (admin) ----
async function carregarCatalogo() {
  const { rows } = await db.query('SELECT nome, grupo FROM itens WHERE ativo ORDER BY ordem');
  const { rows: fr } = await db.query('SELECT nome FROM itens_frigobar WHERE ativo ORDER BY ordem');
  catalogo.ENXOVAL = rows.filter((r) => r.grupo === 'ENXOVAL').map((r) => r.nome);
  catalogo.COPA = rows.filter((r) => r.grupo === 'COPA').map((r) => r.nome);
  catalogo.FRIGOBAR = fr.map((r) => r.nome);
}

app.get('/api/itens', (_req, res) => { res.json(catalogo); });

// Criar, reativar ou desativar. Não apaga: pedidos antigos continuam com o nome.
app.post('/api/itens', exigeAdmin, async (req, res) => {
  const nome = String(req.body?.nome ?? '').trim().replace(/\s+/g, ' ');
  const grupo = req.body?.grupo;
  const ativo = req.body?.ativo !== false;
  if (!nome || nome.length > 40) return res.status(400).json({ erro: 'Nome deve ter de 1 a 40 letras' });
  if (nome === CONFERENCIA) return res.status(400).json({ erro: 'Nome reservado' });
  if (grupo === 'FRIGOBAR')
    await db.query('INSERT INTO itens_frigobar (nome, ativo) VALUES ($1, $2) ON CONFLICT (nome) DO UPDATE SET ativo = $2', [nome, ativo]);
  else if (grupo === 'ENXOVAL' || grupo === 'COPA') {
    const { rows: [ja] } = await db.query('SELECT grupo FROM itens WHERE nome = $1', [nome]);
    if (ja && ja.grupo !== grupo) return res.status(409).json({ erro: `"${nome}" já existe em ${ja.grupo === 'ENXOVAL' ? 'Enxoval' : 'Copa'}` });
    await db.query('INSERT INTO itens (nome, grupo, ativo) VALUES ($1, $2, $3) ON CONFLICT (nome) DO UPDATE SET ativo = $3', [nome, grupo, ativo]);
  } else return res.status(400).json({ erro: 'Grupo inválido' });
  await carregarCatalogo();
  avisar();
  res.json({ ok: true });
});

// ---- rouparia por andar ----
app.get('/api/estoque', async (_req, res) => {
  const { rows } = await db.query(
    `SELECT e.andar, e.item, e.minimo, e.contado, e.contado_em AS "contadoEm", u.nome AS "contadoPor"
     FROM estoque_andar e LEFT JOIN usuarios u ON u.id = e.contado_por`,
  );
  res.json(rows);
});

app.post('/api/estoque', async (req, res) => {
  const u = usuarioDe(res);
  const e = validarEstoque(req.body, u);
  if (e.campo === 'minimo')
    await db.query('INSERT INTO estoque_andar (andar, item, minimo) VALUES ($1, $2, $3) ON CONFLICT (andar, item) DO UPDATE SET minimo = $3', [e.andar, e.item, e.valor]);
  else
    await db.query(
      `INSERT INTO estoque_andar (andar, item, contado, contado_em, contado_por) VALUES ($1, $2, $3, now(), $4)
       ON CONFLICT (andar, item) DO UPDATE SET contado = $3, contado_em = now(), contado_por = $4`,
      [e.andar, e.item, e.valor, u.id],
    );
  avisar();
  res.json({ ok: true });
});

// Copia os mínimos de um andar para todos os outros (não mexe nas contagens).
app.post('/api/estoque/copiar', exigeAdmin, async (req, res) => {
  const andar = String(req.body?.andar ?? '');
  if (!ANDARES.includes(andar)) return res.status(400).json({ erro: 'Andar inválido' });
  const { rowCount } = await db.query(
    `INSERT INTO estoque_andar (andar, item, minimo)
     SELECT destino, e.item, e.minimo FROM estoque_andar e, unnest($2::text[]) AS destino
     WHERE e.andar = $1 AND e.item = ANY($3) AND destino <> $1
     ON CONFLICT (andar, item) DO UPDATE SET minimo = EXCLUDED.minimo`,
    [andar, ANDARES, catalogo.ENXOVAL],
  );
  avisar();
  res.json({ ok: true, copiados: rowCount });
});

app.post('/api/pedidos', async (req, res) => {
  const u = usuarioDe(res);
  const n = validarNovo(req.body, u);
  await transacao(async (c) => {
    // Registro no corredor já foi entregue: não passa pelo limite.
    if (!n.porOperador) await checarLimite(c, n.uh, n.itens);
    await c.query(
      `INSERT INTO pedidos (uh, itens, obs, criado_por, por_operador, status, operador_id, finalizado_em)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [n.uh, n.itens, n.obs, u.id, n.porOperador, n.porOperador ? 'ENTREGUE' : 'AGUARDANDO', n.porOperador ? u.id : null, n.porOperador ? new Date() : null],
    );
  });
  avisar();
  res.status(201).json({ ok: true });
});

const COLUNAS: Record<string, string> = {
  status: 'status', operadorId: 'operador_id', motivo: 'motivo', entregues: 'entregues', consumo: 'consumo',
  cobrado: 'cobrado', arquivado: 'arquivado', itens: 'itens', novos: 'novos', finalizadoEm: 'finalizado_em',
};

app.post('/api/pedidos/:id/acao', async (req, res) => {
  const u = usuarioDe(res);
  await transacao(async (cliente) => {
    // FOR UPDATE: duas pessoas tocando ao mesmo tempo não passam juntas.
    const { rows: [p] } = await cliente.query(`${SELECT} WHERE p.id = $1 FOR UPDATE OF p`, [Number(req.params.id)]);
    if (!p) throw new Recusa('Pedido não encontrado', 404);
    const mudanca = aplicar(p as Pedido, req.body as Acao, u);
    if (req.body.tipo === 'addItem') await checarLimite(cliente, p.uh, { [req.body.item]: 1 });
    const campos = Object.keys(mudanca);
    const valores = campos.map((c) => {
      const v = (mudanca as any)[c];
      return v !== null && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v;
    });
    await cliente.query(
      `UPDATE pedidos SET ${campos.map((c, i) => `${COLUNAS[c]} = $${i + 2}`).join(', ')} WHERE id = $1`,
      [p.id, ...valores],
    );
  });
  avisar();
  res.json({ ok: true });
});

app.get('/api/eventos', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  clientes.add(res);
  req.on('close', () => clientes.delete(res));
});

app.use((e: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (e instanceof Recusa) return res.status(e.status).json({ erro: e.message });
  console.error(e);
  res.status(500).json({ erro: 'Erro interno' });
});

// Em produção, serve o frontend compilado.
app.use(express.static(fileURLToPath(new URL('../web/dist', import.meta.url))));

// Primeiro uso: cria o admin com a senha padrão (obrigado a trocar no primeiro login).
const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM usuarios');
if (n === 0) {
  await db.query("INSERT INTO usuarios (nome, login, papel, senha_hash) VALUES ('Administrador', 'admin', 'ADMIN', $1)", [await hash(SENHA_PADRAO)]);
  console.log(`Usuário "admin" criado com a senha padrão ${SENHA_PADRAO}`);
}

await carregarCatalogo();
const porta = Number(process.env.PORT ?? 4000);
app.listen(porta, () => console.log(`API em http://localhost:${porta}`));
