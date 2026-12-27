import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, SemConexao, token, type Usuario } from './api';
import { ESPECIAIS } from './avisos';
import { comFila, estoqueComFila, GUARDAVEIS, guardadas, guardar, tirar, type Guardada } from './fila';

export { atencao, cedo, especial, inicio, minutos, prioridade, urgente, CONFERENCIA, INSPECAO, COLETA, SERVICOS } from './avisos';

// Itens vêm do servidor (o admin edita na tela Usuários).
export type Estoque = { andar: string; item: string; minimo: number; contado: number | null; contadoEm: string | null; contadoPor: string | null };
export type Catalogo = { ENXOVAL: string[]; EMPRESTIMO: string[]; COPA: string[]; FRIGOBAR: string[]; CARDAPIO: ItemCardapio[] };
export type ItemCardapio = { nome: string; escolhas: string[]; opcionais: string[]; emFalta: boolean; faltaEm: string | null; faltaPor: string | null };
export type LinhaRS = { item: string; opcoes: string[]; qtd: number };
export const entregaveis = (c: Catalogo) => [...c.ENXOVAL, ...c.EMPRESTIMO, ...c.COPA];
export const rouparia = (c: Catalogo) => [...c.ENXOVAL, ...c.EMPRESTIMO];
export const IMPEDIMENTOS = { NP: 'Está NP (Pedir liberação)', ESTOQUE: 'Sem estoque', NAO_ATENDEU: 'Não atendeu' } as const;
export const MOTIVOS_CANCELAR = ['Hóspede desistiu', 'Lançado errado', 'Já foi atendido']; // iguais aos do servidor (regras.ts)

export type Qtds = Record<string, number>;
export type Status = 'AGUARDANDO' | 'EM_PREPARO' | 'EM_ROTA' | 'BLOQUEADO_NP' | 'PARCIAL' | 'INDISPONIVEL' | 'ENTREGUE' | 'CONFERIDO' | 'CANCELADO' | 'LIBERADA';
export type Pedido = {
  id: number; setor: 'GOVERNANCA' | 'ROOM_SERVICE' | 'LAVANDERIA'; agendadoPara: number | null; uh: string; itens: Qtds; novos: string[]; obs: string; status: Status;
  operadorId: number | null; operador: string | null; motivo: string | null;
  entregues: Qtds | null; consumo: Qtds | null; porOperador: boolean; cobrado: boolean; arquivado: boolean;
  criadoEm: number; finalizadoEm: number | null; extras: Qtds | null;
  balcao: boolean; emLimpeza: boolean; solicitante: string;
};
// Como vem do servidor: datas em texto.
export type PedidoCru = Omit<Pedido, 'criadoEm' | 'finalizadoEm' | 'agendadoPara'> & { criadoEm: string; finalizadoEm: string | null; agendadoPara: string | null };
export const lerPedido = (p: PedidoCru): Pedido => ({
  ...p, criadoEm: Date.parse(p.criadoEm), finalizadoEm: p.finalizadoEm ? Date.parse(p.finalizadoEm) : null, agendadoPara: p.agendadoPara ? Date.parse(p.agendadoPara) : null,
});

export type Acao =
  | { tipo: 'lancar' | 'registrar'; uh: string; itens: Qtds; obs: string; balcao?: boolean }
  | { tipo: 'lancarRS'; uh: string; pedido: LinhaRS[]; obs: string; hora: string }
  | { tipo: 'trocarUh'; id: number; uh: string }
  | { tipo: 'assumir' | 'desfazer' | 'devolver' | 'cobrar' | 'np' | 'autorizar' | 'arquivar' | 'limpeza' | 'liberar' | 'preparar' | 'sair'; id: number }
  | { tipo: 'entregar'; id: number; extras?: Qtds; por?: number }
  | { tipo: 'cancelar'; id: number; motivo: string }
  | { tipo: 'addItem' | 'recolher'; id: number; item: string }
  | { tipo: 'indisponivel'; id: number; motivo: string }
  | { tipo: 'parcial'; id: number; entregues: Qtds; motivo: string }
  | { tipo: 'conferir'; id: number; consumo: Qtds };

type Store = { estoque: Estoque[]; catalogo: Catalogo; limites: Qtds; pedidos: Pedido[]; agora: number; usuario: Usuario; d: (a: Acao) => Promise<boolean>; erro: string; fecharErro: () => void; online: boolean;
  fila: Guardada[]; descartar: (chave: string) => void; contar: (andar: string, item: string, qual: 'contado' | 'minimo', valor: number) => Promise<string> };
const Ctx = createContext<Store | null>(null);

export function Provider({ usuario, children }: { usuario: Usuario; children: ReactNode }) {
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [limites, setLimites] = useState<Qtds>({});
  const [estoque, setEstoque] = useState<Estoque[]>([]);
  const [catalogo, setCatalogo] = useState<Catalogo>({ ENXOVAL: [], EMPRESTIMO: [], COPA: [], FRIGOBAR: [], CARDAPIO: [] });
  const [agora, setAgora] = useState(Date.now());
  const [erro, setErro] = useState('');
  const [online, setOnline] = useState(true);

  const [fila, setFila] = useState<Guardada[]>([]);
  const pedida = useRef(0), mostrada = useRef(0);
  const enviando = useRef<Promise<number> | null>(null);

  const carregar = useCallback(async () => {
    const vez = ++pedida.current;
    type Foto = [PedidoCru[], Qtds, Catalogo, Estoque[]];
    const mostrar = ([lista, lim, cat, est]: Foto) => { setLimites(lim); setCatalogo(cat); setEstoque(est); setPedidos(lista.map(lerPedido)); };
    const dados: Foto = await Promise.all([
      api<PedidoCru[]>('/pedidos'), api<Qtds>('/limites'), api<Catalogo>('/itens'), api<Estoque[]>('/estoque'),
    ]).catch((e) => {
      if (vez > mostrada.current) setOnline(false);
      // Abriu já sem conexão: mostra a última fila que este aparelho viu.
      const foto = !mostrada.current && JSON.parse(localStorage.getItem('foto') ?? 'null');
      if (foto?.id === usuario.id) mostrar(foto.dados);
      throw e;
    });
    setOnline(true);
    esvaziar();
    // Resposta atrasada não pode apagar da tela um pedido que chegou depois dela.
    if (vez < mostrada.current) return;
    mostrada.current = vez;
    mostrar(dados);
    try { localStorage.setItem('foto', JSON.stringify({ id: usuario.id, dados })); } catch { /* sem espaço: só não abre offline */ }
  }, []);

  // Envia o que ficou guardado, na ordem. Se a conexão cair no meio, o resto espera a próxima vez.
  const esvaziar = useCallback(async () => {
    if (enviando.current) return;
    enviando.current = (async () => {
      let enviadas = 0;
      for (;;) {
        const g = (await guardadas(usuario.id)).find((g) => !g.erro);
        if (!g) return enviadas;
        try { await api(g.caminho, { ...g.corpo, chave: g.chave, idade: Date.now() - g.em }); await tirar(g.chave); }
        catch (e) {
          if (e instanceof SemConexao) return enviadas;
          await guardar({ ...g, erro: (e as Error).message });
        }
        enviadas++;
      }
    })().catch(() => 0);
    const enviadas = await enviando.current;
    enviando.current = null;
    // Primeiro a fila nova do servidor, depois tira o que estava guardado: senão o pedido voltaria ao estado antigo por um instante.
    if (enviadas) await carregar().catch(() => {});
    setFila(await guardadas(usuario.id).catch(() => []));
  }, [carregar]);

  // Tenta enviar; sem conexão, guarda. Com coisa na frente entra na fila também: entregar não pode chegar antes de assumir.
  async function gravar(caminho: string, corpo: Record<string, unknown>, nome: string, chave: string) {
    try {
      if (!online || fila.some((g) => !g.erro)) throw new SemConexao();
      await api(caminho, { ...corpo, chave });
      return 'enviado';
    } catch (e) {
      if (!(e instanceof SemConexao)) throw e;
      await guardar({ chave, usuario: usuario.id, em: Date.now(), caminho, corpo, nome }).catch(() => { throw e; }); // navegador sem armazenamento: dá o erro, como antes
      setFila(await guardadas(usuario.id));
      setOnline(false); // o envio logo abaixo desmente se for o caso
      esvaziar();
      return 'guardado';
    }
  }
  const contar = (andar: string, item: string, qual: 'contado' | 'minimo', valor: number) =>
    gravar('/estoque', { andar, item, [qual]: valor }, `${nomeAndar(andar)}, ${item}`, novaChave());
  const descartar = (chave: string) => { setFila((f) => f.filter((g) => g.chave !== chave)); tirar(chave).catch(() => {}); };

  useEffect(() => {
    guardadas(usuario.id).then(setFila).catch(() => {}); // ficou da última vez que o sistema foi fechado
    carregar().catch(() => {});
    // O servidor avisa qualquer mudança; o EventSource reconecta sozinho se o Wi-Fi cair.
    const ev = new EventSource(`/api/eventos?token=${token()}`);
    ev.onmessage = () => carregar().catch(() => {});
    ev.onopen = () => { setOnline(true); carregar().catch(() => {}); };
    ev.onerror = () => setOnline(false);
    const i = setInterval(() => setAgora(Date.now()), 1000);
    // Wi-Fi que cai sem avisar deixa o EventSource "aberto" e mudo: confere a cada 30 s e quando a tela volta a ser vista.
    const c = setInterval(() => carregar().catch(() => {}), 30_000);
    const voltou = () => { if (!document.hidden) carregar().catch(() => {}); };
    document.addEventListener('visibilitychange', voltou);
    return () => { ev.close(); clearInterval(i); clearInterval(c); document.removeEventListener('visibilitychange', voltou); };
  }, [carregar]);

  // Mesma ação de novo logo depois de uma falha leva a mesma chave: se a primeira gravou e só a resposta se perdeu, o servidor não repete.
  const falhou = useRef({ acao: '', chave: '', em: 0 });
  function chaveDe(a: Acao) {
    const acao = JSON.stringify(a), f = falhou.current;
    if (f.acao === acao && Date.now() - f.em < 5 * MIN) return f.chave;
    return novaChave();
  }

  // O erro fica na tela até a pessoa fechar ou tentar de novo: recusa que some sozinha passa batida.
  async function d(a: Acao) {
    setErro('');
    const chave = chaveDe(a);
    falhou.current.acao = '';
    const [caminho, corpo] = envio(a);
    try {
      let foi = 'enviado';
      if (a.tipo in GUARDAVEIS) foi = await gravar(caminho, corpo, 'uh' in a ? a.uh : pedidos?.find((p) => p.id === a.id)?.uh ?? '', chave);
      else await api(caminho, { ...corpo, chave });
      // Já gravou: falha ao atualizar a tela não pode virar erro, senão a pessoa lança de novo.
      if (foi === 'enviado') await carregar().catch(() => {});
      return true;
    } catch (e) {
      falhou.current = { acao: JSON.stringify(a), chave, em: Date.now() };
      setErro((e as Error).message);
      return false;
    }
  }

  // A fila sem o que já foi feito aqui e ainda não chegou ao servidor confundiria: mostra como vai ficar.
  const vistos = useMemo(() => pedidos && comFila(pedidos, fila, usuario), [pedidos, fila, usuario]);
  const estoqueVisto = useMemo(() => estoqueComFila(estoque, fila, usuario), [estoque, fila, usuario]);

  // Sem a primeira carga não dá para dizer "nenhum pedido".
  if (!vistos) return <p role="status" className="p-6 text-center font-semibold">{online ? 'Carregando pedidos…' : 'Sem conexão com o servidor. Tentando de novo…'}</p>;

  return <Ctx.Provider value={{ estoque: estoqueVisto, catalogo, limites, pedidos: vistos, agora, usuario, d, erro, fecharErro: () => setErro(''), online, fila, descartar, contar }}>{children}</Ctx.Provider>;
}

const novaChave = () => [...crypto.getRandomValues(new Uint32Array(4))].map((n) => n.toString(36)).join('-'); // randomUUID só existe com HTTPS

// Ação da tela → endereço e corpo do envio.
function envio(a: Acao): [string, Record<string, unknown>] {
  if (a.tipo === 'lancar' || a.tipo === 'registrar' || a.tipo === 'lancarRS') {
    const { tipo, ...corpo } = a;
    return ['/pedidos', { ...corpo, porOperador: tipo === 'registrar', setor: tipo === 'lancarRS' ? 'ROOM_SERVICE' : undefined }];
  }
  const { id, ...corpo } = a as Extract<Acao, { id: number }>;
  return [`/pedidos/${id}/acao`, corpo];
}

export const useStore = () => useContext(Ctx)!;

// Lista que só uma tela usa: busca ao abrir e de novo a cada mudança avisada pelo servidor. lista null = ainda carregando;
// antiga = a lista mostrada ainda é da busca anterior (carregando ou sem rede).
export function useLista<T>(caminho: string) {
  const { pedidos } = useStore();
  const [r, setR] = useState<{ caminho: string; lista: T[] } | null>(null);
  useEffect(() => {
    let vale = true; // resposta de uma busca que já mudou não pode aparecer por cima da nova
    api<T[]>(caminho).then((lista) => { if (vale) setR({ caminho, lista }); }).catch(() => {});
    return () => { vale = false; };
  }, [caminho, pedidos]);
  return { lista: r?.lista ?? null, antiga: r?.caminho !== caminho };
}

// ---- regras de tela ----
const MIN = 60_000;

export function cronometro(p: Pedido, agora: number) {
  const s = Math.max(0, Math.floor((agora - p.criadoEm) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const duracao = (min: number) => (min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.floor(min / 1440)} d`);

// "12:40 · há 6 min"; pedido de outro dia mostra também a data.
export function haQuanto(quando: number, agora: number) {
  const q = new Date(quando), min = Math.max(0, Math.floor((agora - quando) / MIN));
  const hora = q.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dia = q.toDateString() === new Date(agora).toDateString() ? '' : `${q.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} `;
  const passou = min < 1 ? 'agora' : `há ${duracao(min)}`;
  return `${dia}${hora} · ${passou}`;
}

// "14:30" ou "28/12 07:00"
export const horaMarcada = (p: Pedido, agora: number) => haQuanto(p.agendadoPara!, agora).split(' · ')[0];

export const descrever = (q: Qtds) =>
  Object.entries(q).filter(([, n]) => n > 0).map(([nome, n]) => (ESPECIAIS.includes(nome) ? nome : `${n} ${nome}`)).join(' • ');

// UH 1328 (ou andar "13") → Prédio 1 · 3º andar.
export const nomeAndar = (uh: string) => `Prédio ${uh[0]} · ${uh[1]}º andar`;

// Soma o que o operador precisa pegar na copa para os pedidos em rota (serviço não é item a levar).
export function resumoCopa(pedidos: Pedido[], operadorId: number) {
  const total: Qtds = {};
  for (const p of pedidos)
    if (p.status === 'EM_ROTA' && p.operadorId === operadorId)
      for (const [nome, n] of Object.entries(p.itens)) if (!ESPECIAIS.includes(nome)) total[nome] = (total[nome] ?? 0) + n;
  return total;
}
