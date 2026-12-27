import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, token, type Usuario } from './api';

export { atencao, urgente } from './avisos';

export const CONFERENCIA = 'Conferência Frigobar';
// Itens vêm do servidor (o admin edita na tela Usuários).
export type Estoque = { andar: string; item: string; minimo: number; contado: number | null; contadoEm: string | null; contadoPor: string | null };
export type Catalogo = { ENXOVAL: string[]; COPA: string[]; FRIGOBAR: string[] };
export const IMPEDIMENTOS = { NP: 'Está NP (Pedir liberação)', ESTOQUE: 'Sem estoque', NAO_ATENDEU: 'Não atendeu' } as const;

export type Qtds = Record<string, number>;
export type Status = 'AGUARDANDO' | 'EM_ROTA' | 'BLOQUEADO_NP' | 'PARCIAL' | 'INDISPONIVEL' | 'ENTREGUE' | 'CONFERIDO';
export type Pedido = {
  id: number; uh: string; itens: Qtds; novos: string[]; obs: string; status: Status;
  operadorId: number | null; operador: string | null; motivo: string | null;
  entregues: Qtds | null; consumo: Qtds | null; porOperador: boolean; cobrado: boolean; arquivado: boolean;
  criadoEm: number; finalizadoEm: number | null;
};

export type Acao =
  | { tipo: 'lancar' | 'registrar'; uh: string; itens: Qtds; obs: string }
  | { tipo: 'assumir' | 'entregar' | 'desfazer' | 'devolver' | 'cobrar' | 'np' | 'autorizar' | 'arquivar'; id: number }
  | { tipo: 'addItem'; id: number; item: string }
  | { tipo: 'indisponivel'; id: number; motivo: string }
  | { tipo: 'parcial'; id: number; entregues: Qtds; motivo: string }
  | { tipo: 'conferir'; id: number; consumo: Qtds };

type Store = { estoque: Estoque[]; catalogo: Catalogo; limites: Qtds; pedidos: Pedido[]; agora: number; usuario: Usuario; d: (a: Acao) => Promise<boolean>; erro: string; fecharErro: () => void; online: boolean };
const Ctx = createContext<Store | null>(null);

export function Provider({ usuario, children }: { usuario: Usuario; children: ReactNode }) {
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [limites, setLimites] = useState<Qtds>({});
  const [estoque, setEstoque] = useState<Estoque[]>([]);
  const [catalogo, setCatalogo] = useState<Catalogo>({ ENXOVAL: [], COPA: [], FRIGOBAR: [] });
  const [agora, setAgora] = useState(Date.now());
  const [erro, setErro] = useState('');
  const [online, setOnline] = useState(true);

  const pedida = useRef(0), mostrada = useRef(0);

  const carregar = useCallback(async () => {
    const vez = ++pedida.current;
    const [lista, lim, cat, est] = await Promise.all([
      api<(Omit<Pedido, 'criadoEm' | 'finalizadoEm'> & { criadoEm: string; finalizadoEm: string | null })[]>('/pedidos'), api<Qtds>('/limites'), api<Catalogo>('/itens'), api<Estoque[]>('/estoque'),
    ]).catch((e) => { if (vez > mostrada.current) setOnline(false); throw e; });
    setOnline(true);
    // Resposta atrasada não pode apagar da tela um pedido que chegou depois dela.
    if (vez < mostrada.current) return;
    mostrada.current = vez;
    setLimites(lim);
    setCatalogo(cat);
    setEstoque(est);
    setPedidos(lista.map((p) => ({ ...p, criadoEm: Date.parse(p.criadoEm), finalizadoEm: p.finalizadoEm ? Date.parse(p.finalizadoEm) : null })));
  }, []);

  useEffect(() => {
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

  // O erro fica na tela até a pessoa fechar ou tentar de novo: recusa que some sozinha passa batida.
  async function d(a: Acao) {
    setErro('');
    try {
      if (a.tipo === 'lancar' || a.tipo === 'registrar') {
        const { tipo, ...corpo } = a;
        await api('/pedidos', { ...corpo, porOperador: tipo === 'registrar' });
      } else {
        const { id, ...corpo } = a as Extract<Acao, { id: number }>;
        await api(`/pedidos/${id}/acao`, corpo);
      }
      // Já gravou: falha ao atualizar a tela não pode virar erro, senão a pessoa lança de novo.
      await carregar().catch(() => {});
      return true;
    } catch (e) {
      setErro((e as Error).message);
      return false;
    }
  }

  // Sem a primeira carga não dá para dizer "nenhum pedido".
  if (!pedidos) return <p role="status" className="p-6 text-center font-semibold">{online ? 'Carregando pedidos…' : 'Sem conexão com o servidor. Tentando de novo…'}</p>;

  return <Ctx.Provider value={{ estoque, catalogo, limites, pedidos, agora, usuario, d, erro, fecharErro: () => setErro(''), online }}>{children}</Ctx.Provider>;
}

export const useStore = () => useContext(Ctx)!;

// ---- regras de tela ----
const MIN = 60_000;
export const ehConferencia = (p: Pedido) => CONFERENCIA in p.itens;

export function cronometro(p: Pedido, agora: number) {
  const s = Math.max(0, Math.floor((agora - p.criadoEm) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// "12:40 · há 6 min"; pedido de outro dia mostra também a data.
export function haQuanto(quando: number, agora: number) {
  const q = new Date(quando), min = Math.max(0, Math.floor((agora - quando) / MIN));
  const hora = q.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dia = q.toDateString() === new Date(agora).toDateString() ? '' : `${q.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} `;
  const passou = min < 1 ? 'agora' : min < 60 ? `há ${min} min` : min < 1440 ? `há ${Math.floor(min / 60)} h ${min % 60} min` : `há ${Math.floor(min / 1440)} d`;
  return `${dia}${hora} · ${passou}`;
}

export const descrever = (q: Qtds) =>
  Object.entries(q).filter(([, n]) => n > 0).map(([nome, n]) => (nome === CONFERENCIA ? nome : `${n} ${nome}`)).join(' • ');

// UH 1328 (ou andar "13") → Prédio 1 · 3º andar.
export const nomeAndar = (uh: string) => `Prédio ${uh[0]} · ${uh[1]}º andar`;

// Soma o que o operador precisa pegar na copa para os pedidos em rota (conferência não é item a levar).
export function resumoCopa(pedidos: Pedido[], operadorId: number) {
  const total: Qtds = {};
  for (const p of pedidos)
    if (p.status === 'EM_ROTA' && p.operadorId === operadorId)
      for (const [nome, n] of Object.entries(p.itens)) if (nome !== CONFERENCIA) total[nome] = (total[nome] ?? 0) + n;
  return total;
}
