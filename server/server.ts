import express from 'express';
import pg from 'pg';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import type { Request, Response, NextFunction } from 'express';
import { aplicar, ANDARES, cardapio, catalogo, entregaveis, excedeLimite, momento, rouparia, separar, setorDe, validarBusca, validarEstoque, ESPECIAIS, INSPECAO, validarItemCardapio, validarNovo, validarNovaSenha, validarRS, VISIVEIS, Recusa, SENHA_PADRAO, type Acao, type Papel, type Pedido, type Qtds } from './regras.ts';
import { inscricaoValida, mandar, novasChaves, type Inscricao, type Vapid } from './push.ts';
import { avisosNovos, ESPECIAIS as SEM_QTD, type Tela } from '../web/src/avisos.ts';

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://hotel:hotel@localhost:5434/hotel' });
// Sem isto, reiniciar o banco derruba o servidor; o pool reconecta sozinho.
db.on('error', (e) => console.error('banco:', e.message));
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
const avisar = (autor?: number, pedido?: number) => { for (const c of clientes) c.write('data: mudou\n\n'); vigiar(autor, pedido); };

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
// Para saber se está de pé (Docker, monitoramento). Sem login e sem dados.
app.get('/health', async (_req, res) => {
  await db.query('SELECT 1').then(() => res.json({ ok: true }), () => res.status(503).json({ ok: false, erro: 'banco fora do ar' }));
});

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
const PAPEIS = Object.keys(VISIVEIS) as Papel[];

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
// Quem pode aparecer em "Entregue por". Só nome: a lista completa de usuários é do admin.
const ENTREGA = "ativo AND papel IN ('OPERADOR', 'ADMIN')";
app.get('/api/operadores', async (_req, res) => {
  if (!['OPERADOR', 'ADMIN'].includes(usuarioDe(res).papel)) return res.status(403).json({ erro: 'Sem permissão' });
  const { rows } = await db.query(`SELECT id, nome FROM usuarios WHERE ${ENTREGA} ORDER BY nome`);
  res.json(rows);
});

const SELECT = `
  SELECT p.id, p.uh, p.itens, p.novos, p.obs, p.status, p.operador_id AS "operadorId", o.nome AS operador,
         p.extras, p.entregue_por AS "entreguePor", p.baixado_por AS "baixadoPor",
         p.balcao, p.em_limpeza AS "emLimpeza", p.recolhidos, p.setor, p.agendado_para AS "agendadoPara", s.nome AS solicitante,
         p.motivo, p.entregues, p.consumo, p.por_operador AS "porOperador", p.cobrado, p.arquivado,
         p.criado_em AS "criadoEm", p.finalizado_em AS "finalizadoEm"
  FROM pedidos p JOIN usuarios s ON s.id = p.criado_por LEFT JOIN usuarios o ON o.id = COALESCE(p.entregue_por, p.operador_id)`;

app.get('/api/pedidos', async (_req, res) => {
  // Fila: tudo que não foi arquivado; entregas comuns só as de hoje (lista "Entregues hoje" da recepção).
  res.json(await filaDe(usuarioDe(res).papel));
});
async function filaDe(papel: Papel) {
  const { rows } = await db.query(
    `${SELECT} WHERE NOT p.arquivado AND p.setor = ANY($1) AND (p.status <> 'ENTREGUE' OR p.por_operador
       OR (p.finalizado_em AT TIME ZONE 'America/Sao_Paulo')::date = (now() AT TIME ZONE 'America/Sao_Paulo')::date)
     ORDER BY p.criado_em`,
    [VISIVEIS[papel]],
  );
  return rows;
}

// ---- avisos com a tela apagada (Web Push) ----
let vapid: Vapid;
const TELA: Record<Papel, Tela> = { ADMIN: 'recepcao', RECEPCAO: 'recepcao', OPERADOR: 'operador', LAVANDERIA: 'lavanderia', ROOM_SERVICE: 'roomservice' };
let foto: Parameters<typeof avisosNovos>[0] | null = null; // null: acabou de ligar, só observa
let vez = Promise.resolve();
// Compara a fila de antes com a de agora pelas mesmas regras do som na tela. Uma de cada vez, para não avisar em dobro.
function vigiar(autor?: number, pedido?: number) {
  vez = vez.then(async () => {
    const pedidos = (await filaDe('ADMIN')).map((p) => ({ ...p, criadoEm: +p.criadoEm, agendadoPara: p.agendadoPara && +p.agendadoPara }));
    const antes = foto;
    foto = { pedidos, agora: Date.now() };
    if (!antes) return;
    const { rows } = await db.query(
      `SELECT i.endpoint, i.p256dh, i.auth, u.id, u.papel FROM inscricoes i JOIN sessoes s ON s.token = i.token JOIN usuarios u ON u.id = s.usuario_id
       WHERE s.expira_em > now() AND u.ativo`,
    );
    for (const i of rows)
      for (const a of avisosNovos(antes, foto, TELA[i.papel as Papel], i.id)) {
        if (i.id === autor && a.id === pedido) continue; // quem fez a ação já sabe
        const p = pedidos.find((x) => x.id === a.id)!;
        // Sem a observação: ela pode ter o nome do hóspede, e isto aparece na tela bloqueada.
        const texto = Object.entries(p.itens).map(([k, n]) => (SEM_QTD.includes(k) ? k : `${n} ${k}`)).join(' • ').slice(0, 300);
        empurrar(i, { id: `p${a.id}`, titulo: `${a.grave ? 'URGENTE · ' : ''}${p.uh}: ${a.texto}`, texto, grave: a.grave });
      }
  }).catch((e) => console.error('avisos:', e.message));
}
// Não espera: serviço de aviso lento ou sem internet não pode atrasar a fila.
const empurrar = (i: Inscricao, aviso: object) =>
  mandar(i, aviso, vapid).then((vale) => vale || db.query('DELETE FROM inscricoes WHERE endpoint = $1', [i.endpoint]))
    .catch((e) => console.error('push:', e.message));

app.get('/api/push', (_req, res) => { res.json({ chave: vapid.publica }); });

app.post('/api/push', async (req, res) => {
  const i = { endpoint: req.body?.endpoint, p256dh: req.body?.keys?.p256dh, auth: req.body?.keys?.auth };
  if (!inscricaoValida(i)) return res.status(400).json({ erro: 'Este navegador não é aceito para avisos' });
  await db.query(
    `INSERT INTO inscricoes (endpoint, p256dh, auth, token) VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE SET p256dh = $2, auth = $3, token = $4`,
    [i.endpoint, i.p256dh, i.auth, res.locals.token],
  );
  res.json({ ok: true });
});

app.post('/api/push/desligar', async (_req, res) => {
  await db.query('DELETE FROM inscricoes WHERE token = $1', [res.locals.token]);
  res.json({ ok: true });
});

// Dá tempo de apagar a tela.
app.post('/api/push/teste', async (_req, res) => {
  const { rows } = await db.query('SELECT endpoint, p256dh, auth FROM inscricoes WHERE token = $1', [res.locals.token]);
  setTimeout(() => { for (const i of rows) empurrar(i, { id: 'teste', titulo: 'Funcionou', texto: 'Os pedidos vão chegar assim.', grave: false }); }, 10_000);
  res.json({ ok: rows.length > 0 });
});

// Aba Entregues: tudo que já terminou, de qualquer dia. Vem 1 a mais que o que a tela mostra, para ela saber que há mais.
app.get('/api/historico', async (req, res) => {
  const b = validarBusca(req.query, usuarioDe(res));
  const { rows } = await db.query(
    `${SELECT}
     WHERE p.finalizado_em IS NOT NULL
       AND ($1::date IS NULL OR (p.finalizado_em >= $1::date::timestamp AT TIME ZONE 'America/Sao_Paulo'
                             AND p.finalizado_em < ($1::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo'))
       AND ($2 = '' OR p.uh ~ ('^' || $2 || '[0-9]{3}$'))
       AND ($3::text[] IS NULL OR p.status = ANY($3)) AND ($4::text[] IS NULL OR p.itens ?| $4)
       AND p.setor = ANY($6)
       AND unaccent(concat_ws(' ', p.uh, p.obs, p.motivo, s.nome, o.nome, (SELECT string_agg(k, ' ') FROM jsonb_object_keys(
             p.itens || COALESCE(p.extras, '{}') || COALESCE(p.entregues, '{}') || COALESCE(p.consumo, '{}')) AS k)))
           ILIKE ALL (SELECT unaccent(x) FROM unnest($5::text[]) AS x)
     ORDER BY p.finalizado_em DESC LIMIT 101`,
    [b.dia, b.predio, b.status, b.itens, b.palavras, b.setores],
  );
  res.json(rows);
});

// Quem fez o quê e quando, na ordem.
app.get('/api/pedidos/:id/acoes', async (req, res) => {
  const { rows } = await db.query(
    `SELECT a.tipo, a.detalhe, a.em, u.nome AS quem FROM pedido_acoes a JOIN usuarios u ON u.id = a.usuario_id JOIN pedidos p ON p.id = a.pedido_id
     WHERE a.pedido_id = $1 AND p.setor = ANY($2) ORDER BY a.id`,
    [Number(req.params.id) || 0, VISIVEIS[usuarioDe(res).papel]],
  );
  res.json(rows);
});

// Equipamento emprestado que ainda está na UH.
app.get('/api/emprestimos', async (_req, res) => {
  const { rows } = await db.query(
    `SELECT p.id, p.uh, k AS item, sum(v::int)::int AS qtd, p.finalizado_em AS em, o.nome AS operador
     FROM pedidos p LEFT JOIN usuarios o ON o.id = COALESCE(p.entregue_por, p.operador_id)
     CROSS JOIN LATERAL (
       SELECT * FROM jsonb_each_text(CASE p.status WHEN 'PARCIAL' THEN COALESCE(p.entregues, '{}') ELSE p.itens END)
       UNION ALL SELECT * FROM jsonb_each_text(COALESCE(p.extras, '{}'))
     ) AS x(k, v)
     JOIN itens i ON i.nome = k AND i.grupo = 'EMPRESTIMO'
     WHERE p.status IN ('ENTREGUE', 'PARCIAL') AND p.setor <> 'ROOM_SERVICE' AND NOT p.recolhidos ? k
     GROUP BY p.id, k, o.nome ORDER BY p.uh, p.finalizado_em`,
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
     WHERE uh = $1 AND status NOT IN ('INDISPONIVEL', 'CANCELADO') AND NOT por_operador AND setor <> 'ROOM_SERVICE'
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
  if (!entregaveis().includes(item)) return res.status(400).json({ erro: 'Item inválido' });
  if (limite === null) await db.query('DELETE FROM limites WHERE item = $1', [item]);
  else if (Number.isInteger(limite) && limite >= 1 && limite <= 50)
    await db.query('INSERT INTO limites (item, limite_dia) VALUES ($1, $2) ON CONFLICT (item) DO UPDATE SET limite_dia = $2', [item, limite]);
  else return res.status(400).json({ erro: 'Limite deve ser de 1 a 50, ou vazio para sem limite' });
  avisar();
  res.json({ ok: true });
});

// ---- catálogo de itens (admin) ----
async function carregarCatalogo() {
  const { rows } = await db.query('SELECT nome, grupo FROM itens WHERE ativo ORDER BY ordem, nome DESC');
  const { rows: fr } = await db.query('SELECT nome FROM itens_frigobar WHERE ativo ORDER BY ordem');
  for (const g of ['ENXOVAL', 'EMPRESTIMO', 'COPA'] as const) catalogo[g] = rows.filter((r) => r.grupo === g).map((r) => r.nome);
  catalogo.FRIGOBAR = fr.map((r) => r.nome);
  const { rows: rs } = await db.query(
    `SELECT c.nome, c.escolhas, c.opcionais, c.em_falta AS "emFalta", c.falta_em AS "faltaEm", u.nome AS "faltaPor"
     FROM cardapio c LEFT JOIN usuarios u ON u.id = c.falta_por WHERE c.ativo ORDER BY unaccent(lower(c.nome))`,
  );
  cardapio.splice(0, Infinity, ...rs);
}

app.get('/api/itens', (_req, res) => { res.json({ ...catalogo, CARDAPIO: cardapio }); });

// ---- cardápio do Room Service ----
// Criar, alterar as opções ou tirar das telas. Como nos itens, nunca apaga.
app.post('/api/cardapio', exigeAdmin, async (req, res) => {
  const c = validarItemCardapio(req.body);
  await db.query(
    `INSERT INTO cardapio (nome, escolhas, opcionais, ativo) VALUES ($1, $2, $3, $4)
     ON CONFLICT (nome) DO UPDATE SET escolhas = $2, opcionais = $3, ativo = $4`,
    [c.nome, c.escolhas, c.opcionais, c.ativo],
  );
  await carregarCatalogo();
  avisar();
  res.json({ ok: true });
});

app.post('/api/cardapio/falta', async (req, res) => {
  const u = usuarioDe(res);
  if (!['ROOM_SERVICE', 'RECEPCAO', 'ADMIN'].includes(u.papel)) return res.status(403).json({ erro: 'Sem permissão' });
  const { rowCount } = await db.query('UPDATE cardapio SET em_falta = $2, falta_por = $3, falta_em = now() WHERE nome = $1 AND ativo',
    [String(req.body?.nome ?? ''), req.body?.emFalta === true, u.id]);
  if (!rowCount) return res.status(404).json({ erro: 'Item fora do cardápio' });
  await carregarCatalogo();
  avisar();
  res.json({ ok: true });
});

// Criar, reativar ou desativar. Não apaga: pedidos antigos continuam com o nome.
app.post('/api/itens', exigeAdmin, async (req, res) => {
  const nome = String(req.body?.nome ?? '').trim().replace(/\s+/g, ' ');
  const grupo = req.body?.grupo;
  const ativo = req.body?.ativo !== false;
  if (!nome || nome.length > 40) return res.status(400).json({ erro: 'Nome deve ter de 1 a 40 letras' });
  if (ESPECIAIS.includes(nome)) return res.status(400).json({ erro: 'Nome reservado' });
  if (grupo === 'FRIGOBAR')
    await db.query('INSERT INTO itens_frigobar (nome, ativo) VALUES ($1, $2) ON CONFLICT (nome) DO UPDATE SET ativo = $2', [nome, ativo]);
  else if (grupo === 'ENXOVAL' || grupo === 'COPA' || grupo === 'EMPRESTIMO') {
    const { rows: [ja] } = await db.query('SELECT grupo FROM itens WHERE nome = $1', [nome]);
    if (ja && ja.grupo !== grupo) return res.status(409).json({ erro: `"${nome}" já existe em ${{ ENXOVAL: 'Enxoval', COPA: 'Copa', EMPRESTIMO: 'Kit Bebê' }[ja.grupo as string]}` });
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

// Item que faltou numa entrega e ainda não foi contado de novo naquele andar.
app.get('/api/faltas', async (_req, res) => {
  const { rows } = await db.query(
    `SELECT DISTINCT ON (left(p.uh, 2), k) left(p.uh, 2) AS andar, k AS item, p.uh, p.finalizado_em AS em
     FROM pedidos p CROSS JOIN jsonb_object_keys(p.itens) AS k LEFT JOIN estoque_andar e ON e.andar = left(p.uh, 2) AND e.item = k
     WHERE p.motivo = 'Sem estoque' AND p.setor <> 'ROOM_SERVICE' AND (p.status = 'INDISPONIVEL'
         OR p.status = 'PARCIAL' AND COALESCE((p.entregues->>k)::int, 0) < (p.itens->>k)::int) AND left(p.uh, 2) = ANY($1) AND k = ANY($2)
       AND (e.contado_em IS NULL OR e.contado_em < p.finalizado_em)
     ORDER BY 1, 2, p.finalizado_em DESC`,
    [ANDARES, rouparia()],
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
      `INSERT INTO estoque_andar (andar, item, contado, contado_em, contado_por) VALUES ($1, $2, $3, $5, $4)
       ON CONFLICT (andar, item) DO UPDATE SET contado = $3, contado_em = $5, contado_por = $4
       WHERE estoque_andar.contado_em IS NULL OR estoque_andar.contado_em <= $5`, // contagem guardada sem conexão não apaga uma mais nova
      [e.andar, e.item, e.valor, u.id, momento(req.body?.idade)],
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
    [andar, ANDARES, rouparia()],
  );
  avisar();
  res.json({ ok: true, copiados: rowCount });
});

// true = este envio já foi gravado antes (a resposta se perdeu na rede). Vale na mesma transação: se ela falhar, a chave não fica.
async function repetido(c: Cliente, chave: unknown) {
  if (typeof chave !== 'string' || !chave || chave.length > 64) return false; // tela antiga ainda aberta não manda
  const { rowCount } = await c.query('INSERT INTO envios (chave) VALUES ($1) ON CONFLICT DO NOTHING', [chave]);
  return !rowCount;
}
const anotar = (c: Cliente, pedido: number, usuario: number, tipo: string, detalhe: string | null = null, em = new Date()) => {
  // Chegou atrasada da fila do celular: fica registrado, para a hora não parecer digitada depois.
  const atraso = Date.now() - em.getTime() > 60_000 ? `sem conexão, chegou às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}` : null;
  return c.query('INSERT INTO pedido_acoes (pedido_id, usuario_id, tipo, detalhe, em) VALUES ($1, $2, $3, $4, $5)',
    [pedido, usuario, tipo, [detalhe, atraso].filter(Boolean).join(' · ') || null, em]);
};

app.post('/api/pedidos', async (req, res) => {
  const u = usuarioDe(res);
  const rs = req.body?.setor === 'ROOM_SERVICE';
  const n = rs ? validarRS(req.body, u) : validarNovo(req.body, u);
  const em = momento(n.porOperador ? req.body?.idade : 0);
  await transacao(async (c) => {
    if (await repetido(c, req.body?.chave)) return;
    // Registro no corredor já foi entregue: não passa pelo limite. Room Service não tem limite.
    if (!n.porOperador && !rs) await checarLimite(c, n.uh, n.itens);
    for (const itens of separar(n.itens)) {
      const { rows: [p] } = await c.query(
        `INSERT INTO pedidos (uh, itens, obs, criado_por, por_operador, status, operador_id, finalizado_em, balcao, setor, criado_em, agendado_para)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $12,
           -- Hora que já passou é de amanhã; a folga de 10 min cobre quem digitou devagar.
           (SELECT CASE WHEN quando > now() - interval '10 min' THEN quando ELSE quando + interval '1 day' END
            FROM (SELECT ((now() AT TIME ZONE 'America/Sao_Paulo')::date + $11::time) AT TIME ZONE 'America/Sao_Paulo' AS quando) h))
         RETURNING id`,
        [n.uh, itens, n.obs, u.id, n.porOperador, n.porOperador ? 'ENTREGUE' : 'AGUARDANDO', n.porOperador ? u.id : null, n.porOperador ? em : null,
          n.balcao && INSPECAO in itens, rs ? 'ROOM_SERVICE' : setorDe(itens), n.hora, em],
      );
      await anotar(c, p.id, u.id, n.porOperador ? 'registrar' : 'lancar', n.hora && `agendado para ${n.hora}`, em);
    }
  });
  avisar();
  res.status(201).json({ ok: true });
});

const COLUNAS: Record<string, string> = {
  uh: 'uh',
  status: 'status', operadorId: 'operador_id', motivo: 'motivo', entregues: 'entregues', consumo: 'consumo',
  cobrado: 'cobrado', arquivado: 'arquivado', itens: 'itens', novos: 'novos', finalizadoEm: 'finalizado_em',
  extras: 'extras', entreguePor: 'entregue_por', baixadoPor: 'baixado_por', emLimpeza: 'em_limpeza', recolhidos: 'recolhidos',
};

app.post('/api/pedidos/:id/acao', async (req, res) => {
  const u = usuarioDe(res);
  await transacao(async (cliente) => {
    if (await repetido(cliente, req.body?.chave)) return;
    // FOR UPDATE: duas pessoas tocando ao mesmo tempo não passam juntas.
    const { rows: [p] } = await cliente.query(`${SELECT} WHERE p.id = $1 FOR UPDATE OF p`, [Number(req.params.id)]);
    if (!p) throw new Recusa('Pedido não encontrado', 404);
    const em = momento(req.body.idade, p.criadoEm.getTime());
    const mudanca = aplicar(p as Pedido, req.body as Acao, u, em);
    if (mudanca.uh && p.setor !== 'ROOM_SERVICE') await checarLimite(cliente, mudanca.uh, p.itens);
    if (req.body.tipo === 'addItem') await checarLimite(cliente, p.uh, { [req.body.item]: 1 });
    let detalhe: string | null = mudanca.motivo ?? (['addItem', 'recolher'].includes(req.body.tipo) ? req.body.item : mudanca.uh ? `${p.uh} → ${mudanca.uh}` : null);
    if (req.body.tipo === 'entregar' && req.body.por != null) {
      const { rows: [o] } = await cliente.query(`SELECT nome FROM usuarios WHERE id = $1 AND ${ENTREGA}`, [req.body.por]);
      if (!o) throw new Recusa('Operador não encontrado', 400);
      if (req.body.por !== u.id) detalhe = `quem levou: ${o.nome}`;
    }
    const campos = Object.keys(mudanca);
    const valores = campos.map((c) => {
      const v = (mudanca as any)[c];
      return v !== null && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v;
    });
    await cliente.query(
      `UPDATE pedidos SET ${campos.map((c, i) => `${COLUNAS[c]} = $${i + 2}`).join(', ')} WHERE id = $1`,
      [p.id, ...valores],
    );
    await anotar(cliente, p.id, u.id, req.body.tipo, detalhe, em);
  });
  avisar(u.id, Number(req.params.id));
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

// Aplica os db/*.sql que este banco ainda não tem, na ordem. Um só erro desfaz todos e o servidor não sobe.
await transacao(async (c) => {
  await c.query("SELECT pg_advisory_xact_lock(hashtext('migracoes'))");
  await c.query('CREATE TABLE IF NOT EXISTS migracoes (arquivo TEXT PRIMARY KEY, em TIMESTAMPTZ NOT NULL DEFAULT now())');
  const { rows } = await c.query('SELECT arquivo FROM migracoes');
  const pasta = new URL('../db/', import.meta.url);
  for (const arquivo of readdirSync(pasta).filter((a) => a.endsWith('.sql')).sort()) {
    if (rows.some((r) => r.arquivo === arquivo)) continue;
    await c.query(readFileSync(new URL(arquivo, pasta), 'utf8'));
    await c.query('INSERT INTO migracoes (arquivo) VALUES ($1)', [arquivo]);
    console.log(`Banco atualizado: ${arquivo}`);
  }
});

// Primeiro uso: cria o admin com a senha padrão (obrigado a trocar no primeiro login).
const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM usuarios');
if (n === 0) {
  await db.query("INSERT INTO usuarios (nome, login, papel, senha_hash) VALUES ('Administrador', 'admin', 'ADMIN', $1)", [await hash(SENHA_PADRAO)]);
  console.log(`Usuário "admin" criado com a senha padrão ${SENHA_PADRAO}`);
}

await db.query('INSERT INTO vapid (publica, privada) SELECT $1, $2 ON CONFLICT DO NOTHING', Object.values(novasChaves()));
vapid = (await db.query('SELECT publica, privada FROM vapid')).rows[0];
vigiar();
setInterval(() => vigiar(), 30_000); // atraso e hora marcada acontecem sem ninguém tocar em nada

await carregarCatalogo();
const porta = Number(process.env.PORT ?? 4000);
// O Express 5 entrega o erro aqui (ex.: porta ocupada); sem isto ele diria que ligou.
app.listen(porta, (e) => {
  if (e) throw e;
  console.log(`API em http://localhost:${porta}`);
});

// HTTPS quando houver certificado na pasta. O HTTP continua, para ninguém ficar de fora na mudança.
const pasta = process.env.CERTIFICADO;
if (pasta && existsSync(`${pasta}/fullchain.pem`)) {
  const ler = () => ({ cert: readFileSync(`${pasta}/fullchain.pem`), key: readFileSync(`${pasta}/privkey.pem`) });
  try {
    const seguro = createServer(ler(), app).listen(3443, () => console.log('HTTPS na porta 3443'));
    // O certificado é renovado a cada 2 ou 3 meses: relê sem precisar reiniciar.
    setInterval(() => { try { seguro.setSecureContext(ler()); } catch (e) { console.error('certificado:', (e as Error).message); } }, 12 * 3_600_000);
  } catch (e) { console.error('HTTPS não ligou, confira o certificado:', (e as Error).message); }
}
