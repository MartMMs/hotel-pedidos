// Regras de negócio puras (sem banco), para poder testar.
export const CONFERENCIA = 'Conferência Frigobar';
// Catálogo ativo. O servidor recarrega do banco (tabelas itens e itens_frigobar); estes valores servem aos testes.
export const catalogo = {
  ENXOVAL: ['Toalha Banho', 'Toalha Rosto', 'Toalha Piso', 'Edredom', 'Cobertor', 'Travesseiro', 'Berço', 'Grade de Cama'],
  COPA: ['Água s/ Gás', 'Água c/ Gás', 'Cápsula Café'],
  FRIGOBAR: ['Água s/ Gás', 'Kit Kat', 'Fini', 'Snickers', 'Kinder Ovo', 'Outro'],
};
const entregaveis = () => [...catalogo.ENXOVAL, ...catalogo.COPA];
export const MOTIVOS_INDISPONIVEL = ['Sem estoque', 'Não atendeu'];

export const SENHA_PADRAO = '@Mudar123';

export type Papel = 'ADMIN' | 'RECEPCAO' | 'OPERADOR' | 'LAVANDERIA';
export type Qtds = Record<string, number>;
export type Status = 'AGUARDANDO' | 'EM_ROTA' | 'BLOQUEADO_NP' | 'PARCIAL' | 'INDISPONIVEL' | 'ENTREGUE' | 'CONFERIDO';
export type Pedido = {
  id: number; uh: string; itens: Qtds; novos: string[]; obs: string; status: Status;
  operadorId: number | null; motivo: string | null; entregues: Qtds | null; consumo: Qtds | null;
  porOperador: boolean; cobrado: boolean; arquivado: boolean; finalizadoEm: Date | null;
};
export type Usuario = { id: number; papel: Papel };
export type Acao =
  | { tipo: 'assumir' | 'entregar' | 'desfazer' | 'devolver' | 'cobrar' | 'np' | 'autorizar' | 'arquivar' }
  | { tipo: 'addItem'; item: string }
  | { tipo: 'indisponivel'; motivo: string }
  | { tipo: 'parcial'; entregues: Qtds; motivo: string }
  | { tipo: 'conferir'; consumo: Qtds };

export class Recusa extends Error {
  status: number;
  constructor(msg: string, status = 409) { super(msg); this.status = status; }
}

const ABERTOS: Status[] = ['AGUARDANDO', 'EM_ROTA', 'BLOQUEADO_NP'];
const RETORNO: Status[] = ['PARCIAL', 'INDISPONIVEL', 'CONFERIDO'];
const DESFAZER_MS = 30_000; // a tela mostra 5 s; a folga cobre rede lenta

const recepcao = (u: Usuario) => u.papel === 'RECEPCAO' || u.papel === 'ADMIN';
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

export function validarNovo(corpo: any, u: Usuario) {
  const porOperador = corpo?.porOperador === true;
  if (porOperador ? !operador(u) : !recepcao(u)) throw new Recusa('Sem permissão', 403);
  const uh = String(corpo?.uh ?? '').trim();
  // Recepção lança só UH; o operador pode registrar área comum (ex.: Copa Baby).
  if (porOperador ? !uh || uh.length > 40 : !/^\d{4}$/.test(uh)) throw new Recusa(porOperador ? 'Informe a UH ou área' : 'UH deve ter 4 dígitos', 400);
  const obs = String(corpo?.obs ?? '').trim().slice(0, 200);
  const itens = validarQtds(corpo?.itens ?? {}, porOperador ? entregaveis() : [...entregaveis(), CONFERENCIA], true);
  if (!Object.keys(itens).length && !obs) throw new Recusa('Escolha um item ou escreva a observação', 400);
  return { uh, obs, itens, porOperador };
}

// Devolve só os campos que mudam; lança Recusa se a ação não vale para este pedido ou usuário.
export function aplicar(p: Pedido, a: Acao, u: Usuario, agora = new Date()): Partial<Pedido> {
  const meu = p.operadorId === u.id;
  const exige = (ok: boolean, msg: string) => { if (!ok) throw new Recusa(msg); };
  const exigePapel = (ok: boolean) => { if (!ok) throw new Recusa('Sem permissão', 403); };

  switch (a.tipo) {
    case 'assumir':
      exigePapel(operador(u));
      exige(p.status === 'AGUARDANDO', 'Outra pessoa já assumiu este pedido');
      return { status: 'EM_ROTA', operadorId: u.id };
    case 'entregar':
      exigePapel(operador(u));
      exige(p.status === 'EM_ROTA' && meu, 'Este pedido não está com você');
      exige(!(CONFERENCIA in p.itens), 'Conferência de frigobar se conclui enviando o consumo');
      return { status: 'ENTREGUE', finalizadoEm: agora };
    case 'desfazer':
      exigePapel(operador(u));
      exige(meu && ['ENTREGUE', ...RETORNO].includes(p.status) && !p.porOperador, 'Nada para desfazer');
      exige(!!p.finalizadoEm && agora.getTime() - p.finalizadoEm.getTime() < DESFAZER_MS, 'Tempo para desfazer acabou');
      return { status: 'EM_ROTA', finalizadoEm: null, entregues: null, consumo: null, motivo: null };
    case 'devolver': // quem assumiu foi embora ou não vai conseguir: outro operador pode pegar
      exigePapel(recepcao(u));
      exige(p.status === 'EM_ROTA', 'O pedido não está com nenhum operador');
      return { status: 'AGUARDANDO', operadorId: null };
    case 'cobrar':
      exigePapel(recepcao(u));
      exige(ABERTOS.includes(p.status), 'Pedido já finalizado');
      return { cobrado: true };
    case 'np':
      exigePapel(operador(u));
      exige(p.status === 'AGUARDANDO' || (p.status === 'EM_ROTA' && meu), 'Este pedido não está com você');
      return { status: 'BLOQUEADO_NP', operadorId: u.id };
    case 'autorizar':
      exigePapel(recepcao(u));
      exige(p.status === 'BLOQUEADO_NP', 'Pedido não está bloqueado');
      return { status: p.operadorId ? 'EM_ROTA' : 'AGUARDANDO' };
    case 'arquivar':
      exigePapel(recepcao(u));
      exige(RETORNO.includes(p.status) || p.porOperador, 'Pedido ainda em aberto');
      return { arquivado: true };
    case 'addItem':
      exigePapel(recepcao(u));
      exige(ABERTOS.includes(p.status), 'Pedido já finalizado');
      exige(entregaveis().includes(a.item), 'Item inválido');
      exige((p.itens[a.item] ?? 0) < 50, 'Quantidade máxima atingida');
      return { itens: { ...p.itens, [a.item]: (p.itens[a.item] ?? 0) + 1 }, novos: [...new Set([...p.novos, a.item])] };
    case 'indisponivel':
      exigePapel(operador(u));
      exige(p.status === 'AGUARDANDO' || (p.status === 'EM_ROTA' && meu), 'Este pedido não está com você');
      exige(MOTIVOS_INDISPONIVEL.includes(a.motivo), 'Motivo inválido');
      return { status: 'INDISPONIVEL', motivo: a.motivo, operadorId: u.id, finalizadoEm: agora };
    case 'parcial': {
      exigePapel(operador(u));
      exige(p.status === 'EM_ROTA' && meu, 'Este pedido não está com você');
      const motivo = String(a.motivo ?? '').trim().slice(0, 200);
      exige(!!motivo, 'Informe o motivo');
      return { status: 'PARCIAL', entregues: validarQtds(a.entregues, [...entregaveis(), ...Object.keys(p.itens).filter((i) => i !== CONFERENCIA)], true), motivo, finalizadoEm: agora };
    }
    case 'conferir':
      exigePapel(operador(u));
      exige(p.status === 'EM_ROTA' && meu, 'Este pedido não está com você');
      exige(CONFERENCIA in p.itens, 'Pedido não é conferência de frigobar');
      return { status: 'CONFERIDO', consumo: validarQtds(a.consumo, catalogo.FRIGOBAR, true), finalizadoEm: agora };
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
  if (!catalogo.ENXOVAL.includes(item)) throw new Recusa('Item inválido', 400);
  if (!Number.isInteger(valor) || valor < 0 || valor > 500) throw new Recusa('Quantidade deve ser de 0 a 500', 400);
  return { andar, item, campo: campo as 'minimo' | 'contado', valor: valor as number };
}

export function validarNovaSenha(nova: string) {
  if (nova.length < 8) return 'A senha precisa ter pelo menos 8 caracteres';
  if (nova === SENHA_PADRAO) return 'Escolha uma senha diferente da padrão';
  return null;
}
