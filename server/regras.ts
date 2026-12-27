// Regras de negócio puras (sem banco), para poder testar.
export const CONFERENCIA = 'Conferência Frigobar';
export const INSPECAO = 'Inspeção de UH';
export const COLETA = 'Coleta de roupa para lavar'; // aparece também para a Lavanderia
export const SERVICOS = ['Trancar/destrancar porta conjugada', 'Solicitar mensageiro', COLETA];
// Não são item a levar: um por pedido, cada um no seu pedido.
export const ESPECIAIS = [CONFERENCIA, INSPECAO, ...SERVICOS];
// Catálogo ativo. O servidor recarrega do banco (tabelas itens e itens_frigobar); estes valores servem aos testes.
export const catalogo = {
  ENXOVAL: ['Toalha Banho', 'Toalha Rosto', 'Toalha Piso', 'Edredom', 'Cobertor', 'Travesseiro'],
  COPA: ['Água s/ Gás', 'Água c/ Gás', 'Cápsula Café'],
  EMPRESTIMO: ['Berço', 'Grade de Cama', 'Banheira'],
  FRIGOBAR: ['Água s/ Gás', 'Kit Kat', 'Fini', 'Snickers', 'Kinder Ovo', 'Outro'],
};
export const entregaveis = () => [...catalogo.ENXOVAL, ...catalogo.EMPRESTIMO, ...catalogo.COPA];
// O que se conta na rouparia dos andares.
export const rouparia = () => [...catalogo.ENXOVAL, ...catalogo.EMPRESTIMO];
export type Setor = 'GOVERNANCA' | 'ROOM_SERVICE' | 'LAVANDERIA';
// Quais pedidos cada perfil recebe do servidor.
export const VISIVEIS: Record<Papel, Setor[]> = {
  ADMIN: ['GOVERNANCA', 'ROOM_SERVICE', 'LAVANDERIA'], RECEPCAO: ['GOVERNANCA', 'ROOM_SERVICE', 'LAVANDERIA'],
  OPERADOR: ['GOVERNANCA', 'LAVANDERIA'], LAVANDERIA: ['LAVANDERIA'], ROOM_SERVICE: ['ROOM_SERVICE'],
};
// Ação feita sem conexão chega depois com `idade`: há quantos ms aconteceu. Assim o relógio errado do celular não entra na conta.
export function momento(idade: unknown, desde = 0, agora = Date.now()) {
  const ms = typeof idade === 'number' && idade > 0 ? Math.min(idade, 12 * 3_600_000) : 0;
  return new Date(Math.max(agora - ms, desde));
}
export const setorDe = (itens: Qtds): Setor => (COLETA in itens ? 'LAVANDERIA' : 'GOVERNANCA');
export const MOTIVOS_INDISPONIVEL = ['Sem estoque', 'Não atendeu'];
export const MOTIVOS_CANCELAR = ['Hóspede desistiu', 'Lançado errado', 'Já foi atendido'];

export const SENHA_PADRAO = '@Mudar123';

export type Papel = 'ADMIN' | 'RECEPCAO' | 'OPERADOR' | 'LAVANDERIA' | 'ROOM_SERVICE';
export type Qtds = Record<string, number>;
export type Status = 'AGUARDANDO' | 'EM_PREPARO' | 'EM_ROTA' | 'BLOQUEADO_NP' | 'PARCIAL' | 'INDISPONIVEL' | 'ENTREGUE' | 'CONFERIDO' | 'CANCELADO' | 'LIBERADA';
export type Pedido = {
  id: number; setor: Setor; uh: string; itens: Qtds; novos: string[]; obs: string; status: Status;
  operadorId: number | null; motivo: string | null; entregues: Qtds | null; consumo: Qtds | null;
  porOperador: boolean; cobrado: boolean; arquivado: boolean; finalizadoEm: Date | null;
  extras: Qtds | null; entreguePor: number | null; baixadoPor: number | null;
  balcao: boolean; emLimpeza: boolean; recolhidos: Record<string, { por: number; em: Date }>;
};
export type Usuario = { id: number; papel: Papel };
export type Acao =
  | { tipo: 'assumir' | 'desfazer' | 'devolver' | 'cobrar' | 'np' | 'autorizar' | 'arquivar' | 'limpeza' | 'liberar' | 'preparar' | 'sair' }
  | { tipo: 'trocarUh'; uh: string }
  | { tipo: 'entregar'; extras?: Qtds; por?: number } // por: quem levou, se não foi quem está dando a baixa
  | { tipo: 'cancelar'; motivo: string }
  | { tipo: 'addItem' | 'recolher'; item: string }
  | { tipo: 'indisponivel'; motivo: string }
  | { tipo: 'parcial'; entregues: Qtds; motivo: string }
  | { tipo: 'conferir'; consumo: Qtds };

export class Recusa extends Error {
  status: number;
  constructor(msg: string, status = 409) { super(msg); this.status = status; }
}

const ABERTOS: Status[] = ['AGUARDANDO', 'EM_PREPARO', 'EM_ROTA', 'BLOQUEADO_NP'];
const RETORNO: Status[] = ['PARCIAL', 'INDISPONIVEL', 'CONFERIDO', 'LIBERADA'];
const DESFAZER_MS = 30_000; // a tela mostra 5 s; a folga cobre rede lenta

const recepcao = (u: Usuario) => u.papel === 'RECEPCAO' || u.papel === 'ADMIN';
const roomService = (u: Usuario) => u.papel === 'ROOM_SERVICE' || u.papel === 'ADMIN';
const operador = (u: Usuario) => u.papel === 'OPERADOR' || u.papel === 'ADMIN';

export function validarQtds(q: unknown, permitidos: string[], vazioOk = false): Qtds {
  if (typeof q !== 'object' || q === null || Array.isArray(q)) throw new Recusa('Itens inválidos', 400);
  const r: Qtds = {};
  for (const [k, v] of Object.entries(q)) {
    if (!permitidos.includes(k)) throw new Recusa(`Item desconhecido: ${k}`, 400);
    if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 50) throw new Recusa(`Quantidade inválida: ${k}`, 400);
    if ((v as number) > 0) r[k] = v as number;
  }
  if (!vazioOk && !Object.keys(r).length) throw new Recusa('Escolha ao menos um item', 400);
  return r;
}

const RECEPCAO = 'Recepção'; // destino de Room Service para quem espera no balcão
function exigeUh(uh: string) {
  if (!/^\d{4}$/.test(uh)) throw new Recusa('UH deve ter 4 dígitos', 400);
  if (!/^[12][1-6]/.test(uh)) throw new Recusa(`UH ${uh} não existe: prédio 1 ou 2, andar 1 a 6`, 400);
}

export function validarNovo(corpo: any, u: Usuario) {
  const porOperador = corpo?.porOperador === true;
  if (porOperador ? !operador(u) : !recepcao(u)) throw new Recusa('Sem permissão', 403);
  const uh = String(corpo?.uh ?? '').trim();
  // Recepção lança só UH; o operador pode registrar área comum (ex.: Copa Baby). 4 números é sempre UH.
  if (porOperador && (!uh || uh.length > 40)) throw new Recusa('Informe a UH ou área', 400);
  if (!porOperador || /^\d{4}$/.test(uh)) exigeUh(uh);
  const obs = String(corpo?.obs ?? '').trim().slice(0, 200);
  const itens = validarQtds(corpo?.itens ?? {}, porOperador ? entregaveis() : [...entregaveis(), ...ESPECIAIS], true);
  if (!Object.keys(itens).length && !obs) throw new Recusa('Escolha um item ou escreva a observação', 400);
  return { uh, obs, itens, porOperador, balcao: corpo?.balcao === true && INSPECAO in itens, hora: null as string | null };
}

// ---- Room Service ----
export type ItemCardapio = { nome: string; escolhas: string[]; opcionais: string[]; emFalta: boolean };
// O servidor recarrega do banco, como o catálogo.
export const cardapio: ItemCardapio[] = [];

// Cada linha escolhida vira um nome com as variações: {"Chá (Quente, Para viagem)": 2}.
export function validarRS(corpo: any, u: Usuario) {
  if (!recepcao(u)) throw new Recusa('Sem permissão', 403);
  const uh = String(corpo?.uh ?? '').trim();
  if (uh !== RECEPCAO) exigeUh(uh);
  const obs = String(corpo?.obs ?? '').trim().slice(0, 200);
  const hora = String(corpo?.hora ?? '');
  if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new Recusa('Hora inválida', 400);
  const linhas = corpo?.pedido ?? [];
  if (!Array.isArray(linhas) || linhas.length > 30) throw new Recusa('Itens inválidos', 400);
  const itens: Qtds = {};
  for (const l of linhas) {
    const c = cardapio.find((x) => x.nome === l?.item);
    if (!c) throw new Recusa(`Item fora do cardápio: ${l?.item}`, 400);
    if (c.emFalta) throw new Recusa(`${c.nome} está em falta`);
    const opcoes: unknown[] = Array.isArray(l.opcoes) ? l.opcoes : [], todas = [...c.escolhas, ...c.opcionais];
    if (opcoes.some((o) => !todas.includes(o as string))) throw new Recusa(`Opção inválida em ${c.nome}`, 400);
    if (c.escolhas.length && c.escolhas.filter((o) => opcoes.includes(o)).length !== 1) throw new Recusa(`${c.nome}: escolha ${c.escolhas.join(' ou ')}`, 400);
    const chave = opcoes.length ? `${c.nome} (${todas.filter((o) => opcoes.includes(o)).join(', ')})` : c.nome;
    const n = (itens[chave] ?? 0) + l.qtd;
    if (!Number.isInteger(l.qtd) || l.qtd < 1 || n > 50) throw new Recusa(`Quantidade inválida: ${c.nome}`, 400);
    itens[chave] = n;
  }
  if (!Object.keys(itens).length && !obs) throw new Recusa('Escolha um item ou escreva a observação', 400);
  return { uh, obs, itens, porOperador: false, balcao: false, hora: hora || null };
}

export function validarItemCardapio(corpo: any) {
  const limpo = (t: unknown) => String(t ?? '').trim().replace(/\s+/g, ' ');
  const nome = limpo(corpo?.nome);
  if (!nome || nome.length > 40) throw new Recusa('Nome deve ter de 1 a 40 letras', 400);
  if (ESPECIAIS.includes(nome)) throw new Recusa('Nome reservado', 400);
  const lista = (l: unknown) => (Array.isArray(l) ? l.map(limpo).filter(Boolean) : []);
  const escolhas = lista(corpo?.escolhas), opcionais = lista(corpo?.opcionais), todas = [...escolhas, ...opcionais];
  if (todas.length > 20 || todas.some((o) => o.length > 30 || o.includes(','))) throw new Recusa('Opções: até 20, com até 30 letras cada', 400);
  if (new Set(todas).size !== todas.length) throw new Recusa('Há uma opção repetida', 400);
  if (escolhas.length === 1) throw new Recusa('A escolha obrigatória precisa de pelo menos 2 opções', 400);
  return { nome, escolhas, opcionais, ativo: corpo?.ativo !== false };
}

// Um lançamento vira um pedido com os itens e um para cada serviço: cada um vai para quem faz e termina do seu jeito.
export function separar(itens: Qtds): Qtds[] {
  const levar = Object.fromEntries(Object.entries(itens).filter(([i]) => !ESPECIAIS.includes(i)));
  const servicos = ESPECIAIS.filter((i) => i in itens).map((i) => ({ [i]: 1 }));
  return Object.keys(levar).length || !servicos.length ? [levar, ...servicos] : servicos;
}

// Devolve só os campos que mudam; lança Recusa se a ação não vale para este pedido ou usuário.
export function aplicar(p: Pedido, a: Acao, u: Usuario, agora = new Date()): Partial<Pedido> {
  const rs = p.setor === 'ROOM_SERVICE';
  // No Room Service quem prepara nem sempre é quem leva: o pedido é da equipe toda.
  const meu = rs || p.operadorId === u.id;
  // Lavanderia só mexe na coleta de roupa.
  const executa = rs ? roomService(u) : operador(u) || (u.papel === 'LAVANDERIA' && COLETA in p.itens);
  const especial = ESPECIAIS.some((i) => i in p.itens);
  const exige = (ok: boolean, msg: string) => { if (!ok) throw new Recusa(msg); };
  const exigePapel = (ok: boolean) => { if (!ok) throw new Recusa('Sem permissão', 403); };

  // Celular com a tela atrasada: diz o que houve, em vez de "não está com você".
  exige(p.status !== 'CANCELADO' || a.tipo === 'arquivar', 'A recepção cancelou este pedido');

  switch (a.tipo) {
    case 'assumir':
      exigePapel(executa && !rs);
      exige(p.status === 'AGUARDANDO', 'Outra pessoa já assumiu este pedido');
      return { status: 'EM_ROTA', operadorId: u.id };
    case 'preparar':
      exigePapel(executa && rs);
      exige(p.status === 'AGUARDANDO', 'Outra pessoa já começou este pedido');
      return { status: 'EM_PREPARO', operadorId: u.id };
    case 'sair':
      exigePapel(executa && rs);
      exige(p.status === 'EM_PREPARO', 'Este pedido não está em preparo');
      return { status: 'EM_ROTA', operadorId: u.id };
    case 'trocarUh': {
      exigePapel(recepcao(u));
      exige(ABERTOS.includes(p.status), 'Pedido já finalizado');
      const uh = String(a.uh ?? '').trim();
      if (!(rs && uh === RECEPCAO)) exigeUh(uh);
      exige(uh !== p.uh, 'O pedido já é desta UH');
      return { uh };
    }
    case 'entregar': {
      exigePapel(executa);
      const por = a.por ?? null;
      exige(por === null || Number.isInteger(por), 'Operador inválido');
      // Dizer quem entregou permite dar baixa no pedido de um colega; sem isso, só no próprio.
      exige(p.status === 'EM_ROTA' && (meu || por !== null), rs ? 'Este pedido não saiu para entrega' : 'Este pedido não está com você');
      exige(!(CONFERENCIA in p.itens), 'Conferência de frigobar se conclui enviando o consumo');
      exige(!(INSPECAO in p.itens), 'Inspeção se conclui com "Pode liberar"');
      const extras = validarQtds(a.extras ?? {}, entregaveis(), true);
      return { status: 'ENTREGUE', finalizadoEm: agora, extras: Object.keys(extras).length ? extras : null, entreguePor: por ?? u.id, baixadoPor: u.id };
    }
    case 'desfazer':
      exigePapel(executa);
      exige((p.baixadoPor ?? p.operadorId) === u.id && ['ENTREGUE', ...RETORNO].includes(p.status) && !p.porOperador, 'Nada para desfazer');
      exige(!!p.finalizadoEm && agora.getTime() - p.finalizadoEm.getTime() < DESFAZER_MS, 'Tempo para desfazer acabou');
      // arquivado: a recepção pode ter dado Ciente nesse meio tempo; sem isto o pedido sumiria de todas as telas.
      return { status: rs && p.motivo === 'Sem estoque' && p.status === 'INDISPONIVEL' ? 'EM_PREPARO' : 'EM_ROTA', arquivado: false, finalizadoEm: null, entregues: null, consumo: null, motivo: null, extras: null, entreguePor: null, baixadoPor: null };
    case 'devolver': // quem assumiu foi embora ou não vai conseguir: outro operador pode pegar
      exigePapel(recepcao(u) || (executa && meu));
      exige(p.status === 'EM_ROTA' || p.status === 'EM_PREPARO', 'O pedido não está com nenhum operador');
      return { status: 'AGUARDANDO', operadorId: null, emLimpeza: false };
    case 'cancelar':
      exigePapel(recepcao(u));
      exige(ABERTOS.includes(p.status), 'Pedido já finalizado');
      exige(MOTIVOS_CANCELAR.includes(a.motivo), 'Motivo inválido');
      // Com alguém: fica na tela dessa pessoa até ela tocar em Ciente. Sem ninguém: já sai da fila.
      return { status: 'CANCELADO', motivo: a.motivo, finalizadoEm: agora, arquivado: !p.operadorId };
    case 'cobrar':
      exigePapel(recepcao(u));
      exige(ABERTOS.includes(p.status), 'Pedido já finalizado');
      return { cobrado: true };
    case 'np':
      exigePapel(executa && !rs);
      exige(p.status === 'AGUARDANDO' || (p.status === 'EM_ROTA' && meu), 'Este pedido não está com você');
      return { status: 'BLOQUEADO_NP', operadorId: u.id };
    case 'autorizar':
      exigePapel(recepcao(u));
      exige(p.status === 'BLOQUEADO_NP', 'Pedido não está bloqueado');
      return { status: p.operadorId ? 'EM_ROTA' : 'AGUARDANDO' };
    case 'arquivar':
      if (p.status === 'CANCELADO') {
        exigePapel(executa && meu);
        return { arquivado: true };
      }
      exigePapel(recepcao(u));
      exige(RETORNO.includes(p.status) || p.porOperador, 'Pedido ainda em aberto');
      return { arquivado: true };
    case 'addItem':
      exigePapel(recepcao(u));
      exige(ABERTOS.includes(p.status), 'Pedido já finalizado');
      exige(!especial && !rs, 'Lance o item em outro pedido');
      exige(entregaveis().includes(a.item), 'Item inválido');
      exige((p.itens[a.item] ?? 0) < 50, 'Quantidade máxima atingida');
      return { itens: { ...p.itens, [a.item]: (p.itens[a.item] ?? 0) + 1 }, novos: [...new Set([...p.novos, a.item])] };
    case 'indisponivel':
      exigePapel(executa);
      exige(p.status === 'AGUARDANDO' || ((p.status === 'EM_ROTA' || p.status === 'EM_PREPARO') && meu), 'Este pedido não está com você');
      exige(MOTIVOS_INDISPONIVEL.includes(a.motivo), 'Motivo inválido');
      return { status: 'INDISPONIVEL', motivo: a.motivo, operadorId: u.id, finalizadoEm: agora };
    case 'parcial': {
      exigePapel(rs ? executa : operador(u));
      exige(p.status === 'EM_ROTA' && meu, 'Este pedido não está com você');
      exige(!especial, 'Este pedido não tem entrega parcial');
      const motivo = String(a.motivo ?? '').trim().slice(0, 200);
      exige(!!motivo, 'Informe o motivo');
      return { status: 'PARCIAL', entregues: validarQtds(a.entregues, [...entregaveis(), ...Object.keys(p.itens).filter((i) => i !== CONFERENCIA)], true), motivo, finalizadoEm: agora };
    }
    case 'conferir':
      exigePapel(operador(u));
      exige(p.status === 'EM_ROTA' && meu, 'Este pedido não está com você');
      exige(CONFERENCIA in p.itens, 'Pedido não é conferência de frigobar');
      return { status: 'CONFERIDO', consumo: validarQtds(a.consumo, catalogo.FRIGOBAR, true), finalizadoEm: agora };
    case 'limpeza':
    case 'liberar':
      exigePapel(operador(u));
      exige(p.status === 'EM_ROTA' && meu, 'Este pedido não está com você');
      exige(INSPECAO in p.itens, 'Pedido não é inspeção');
      // Em limpeza avisa a recepção, mas o pedido continua com a pessoa até a UH poder ser liberada.
      return a.tipo === 'limpeza' ? { emLimpeza: true } : { status: 'LIBERADA', finalizadoEm: agora };
    case 'recolher': {
      exigePapel(recepcao(u) || operador(u));
      const levado = { ...(p.status === 'PARCIAL' ? p.entregues : p.status === 'ENTREGUE' ? p.itens : null), ...p.extras };
      exige(!!levado[a.item], 'Este item não foi entregue neste pedido');
      exige(!(a.item in p.recolhidos), 'Item já recolhido');
      return { recolhidos: { ...p.recolhidos, [a.item]: { por: u.id, em: agora } } };
    }
    default:
      throw new Recusa('Ação inválida', 400);
  }
}

// Devolve a mensagem de recusa se algum item passar do limite do dia, ou null.
export function excedeLimite(jaPedido: Qtds, novos: Qtds, limites: Qtds): string | null {
  for (const [item, n] of Object.entries(novos)) {
    const limite = limites[item];
    const ja = jaPedido[item] ?? 0;
    if (limite !== undefined && ja + n > limite)
      return `Limite de ${item}: ${limite} por dia nesta UH (já pedidos hoje: ${ja})`;
  }
  return null;
}

// Rouparia por andar: 2 prédios × 6 andares. O andar é o começo da UH (1328 → "13").
export const ANDARES = ['1', '2'].flatMap((p) => ['1', '2', '3', '4', '5', '6'].map((a) => p + a));

// Contagem: quem circula nos andares (operador, lavanderia) ou admin. Mínimo: só admin.
export function validarEstoque(corpo: any, u: Usuario) {
  const andar = String(corpo?.andar ?? '');
  const item = String(corpo?.item ?? '');
  const campo = corpo?.minimo !== undefined ? 'minimo' : 'contado';
  const valor = corpo?.[campo];
  if (campo === 'minimo' ? u.papel !== 'ADMIN' : !['ADMIN', 'OPERADOR', 'LAVANDERIA'].includes(u.papel)) throw new Recusa('Sem permissão', 403);
  if (!ANDARES.includes(andar)) throw new Recusa('Andar inválido', 400);
  if (!rouparia().includes(item)) throw new Recusa('Item inválido', 400);
  if (!Number.isInteger(valor) || valor < 0 || valor > 500) throw new Recusa('Quantidade deve ser de 0 a 500', 400);
  return { andar, item, campo: campo as 'minimo' | 'contado', valor: valor as number };
}

// Filtros da aba Entregues. status/itens/setor nulos = qualquer um.
const SITUACOES: Record<string, { status: Status[] | null; itens: string[] | null; setor?: Setor }> = {
  '': { status: null, itens: null },
  roomservice: { status: null, itens: null, setor: 'ROOM_SERVICE' },
  governanca: { status: null, itens: null, setor: 'GOVERNANCA' },
  lavanderia: { status: null, itens: null, setor: 'LAVANDERIA' },
  entregues: { status: ['ENTREGUE', 'PARCIAL'], itens: null },
  parciais: { status: ['PARCIAL'], itens: null },
  indisponiveis: { status: ['INDISPONIVEL'], itens: null },
  cancelados: { status: ['CANCELADO'], itens: null },
  frigobar: { status: null, itens: [CONFERENCIA] },
  inspecao: { status: null, itens: [INSPECAO] },
  servicos: { status: null, itens: SERVICOS },
};

export function validarBusca(q: any, u: Usuario) {
  if (u.papel === 'LAVANDERIA') throw new Recusa('Sem permissão', 403);
  const dia = String(q?.dia ?? ''), predio = String(q?.predio ?? ''), situacao = String(q?.situacao ?? '');
  // Ida e volta pega data que não existe (31/02).
  if (dia && (!/^\d{4}-\d\d-\d\d$/.test(dia) || !(new Date(`${dia}T00:00Z`).getTime() > 0) || new Date(`${dia}T00:00Z`).toISOString().slice(0, 10) !== dia)) throw new Recusa('Data inválida', 400);
  if (!['', '1', '2'].includes(predio)) throw new Recusa('Prédio inválido', 400);
  if (!Object.hasOwn(SITUACOES, situacao)) throw new Recusa('Situação inválida', 400);
  const { status, itens, setor } = SITUACOES[situacao];
  // Cada palavra precisa aparecer em algum lugar do pedido; % e _ digitados valem como texto.
  const palavras = String(q?.q ?? '').slice(0, 80).split(/\s+/).filter(Boolean).map((p) => `%${p.replace(/[\\%_]/g, '\\$&')}%`);
  return { dia: dia || null, predio, palavras, status, itens, setores: VISIVEIS[u.papel].filter((s) => !setor || s === setor) };
}

export function validarNovaSenha(nova: string) {
  if (nova.length < 8) return 'A senha precisa ter pelo menos 8 caracteres';
  if (nova === SENHA_PADRAO) return 'Escolha uma senha diferente da padrão';
  return null;
}
