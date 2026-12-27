import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { descrever, duracao, horaMarcada, especial, lerPedido, useLista, useStore, type Pedido, type PedidoCru } from './store';
import { BotaoPassos, Passos } from './Passos';
import { campo } from './ui';

const MAXIMO = 100; // o servidor manda 1 a mais quando há mais
const FILTROS = {
  Setor: [['roomservice', 'Room Service'], ['governanca', 'Governança'], ['lavanderia', 'Lavanderia']],
  Situação: [['entregues', 'Entregues'], ['parciais', 'Parciais'], ['indisponiveis', 'Não entregues'], ['cancelados', 'Cancelados']],
  Tipo: [['frigobar', 'Frigobar'], ['inspecao', 'Inspeção de UH'], ['servicos', 'Serviços']],
};
const SP = { timeZone: 'America/Sao_Paulo' } as const;
const isoDia = (t: number) => new Date(t).toLocaleDateString('sv', SP); // 2026-12-27
const nomeDia = (t: number) => new Date(t).toLocaleDateString('pt-BR', { ...SP, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
const hora = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { ...SP, hour: '2-digit', minute: '2-digit' });

function resultado(p: Pedido) {
  if (p.porOperador) return 'Registrado no corredor';
  switch (p.status) {
    case 'PARCIAL': return 'Entrega parcial';
    case 'INDISPONIVEL': return especial(p) ? 'Não feito' : 'Não entregue';
    case 'CANCELADO': return 'Cancelado';
    case 'CONFERIDO': return 'Conferido';
    case 'LIBERADA': return 'Liberada';
    default: return especial(p) ? 'Feito' : 'Entregue';
  }
}

// Tudo que já terminou, de hoje ou de outros dias, com busca.
export function Historico() {
  const { agora, usuario } = useStore();
  // O servidor só manda o que o perfil pode ver; aqui some o filtro que daria sempre vazio.
  const filtros = Object.entries(FILTROS).flatMap(([grupo, ops]) => (usuario.papel === 'ROOM_SERVICE' ? (grupo === 'Situação' ? [[grupo, ops] as const] : [])
    : [[grupo, usuario.papel === 'OPERADOR' ? ops.filter(([v]) => v !== 'roomservice') : ops] as const]));
  const [texto, setTexto] = useState('');
  const [busca, setBusca] = useState('');
  const [periodo, setPeriodo] = useState('hoje'); // hoje | ontem | todos | 2026-12-27
  const [predio, setPredio] = useState('');
  const [situacao, setSituacao] = useState('');
  useEffect(() => { const t = setTimeout(() => setBusca(texto.trim()), 250); return () => clearTimeout(t); }, [texto]);

  const hoje = isoDia(agora), ontem = isoDia(agora - 86_400_000);
  const dia = periodo === 'hoje' ? hoje : periodo === 'ontem' ? ontem : periodo === 'todos' ? '' : periodo;
  const { lista, antiga } = useLista<PedidoCru>(`/historico?${new URLSearchParams({ q: busca, dia, predio, situacao })}`);
  const mostrados = (lista ?? []).slice(0, MAXIMO).map(lerPedido);
  const dias = new Map<string, Pedido[]>();
  for (const p of mostrados) dias.set(nomeDia(p.finalizadoEm!), [...(dias.get(nomeDia(p.finalizadoEm!)) ?? []), p]);

  const chip = (ativo: boolean) => `min-h-11 rounded-lg border px-3 text-sm font-semibold ${ativo ? 'border-tinta bg-tinta text-fundo' : 'border-zinc-300 text-zinc-600 hover:border-tinta hover:text-tinta'}`;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-col gap-2 pb-3 pt-3">
        <label className="relative block">
          <span className="sr-only">Buscar nos entregues</span>
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="UH, item, observação ou pessoa" autoComplete="off" className={`${campo} min-h-12 w-full !pl-10 text-base`} />
        </label>
        <div role="group" aria-label="Período" className="flex gap-2">
          {[['hoje', 'Hoje'], ['ontem', 'Ontem'], ['todos', 'Todos']].map(([v, nome]) => <button key={v} onClick={() => setPeriodo(v)} aria-pressed={periodo === v} className={chip(periodo === v)}>{nome}</button>)}
          <input type="date" aria-label="Escolher o dia" value={dia} max={hoje} onChange={(e) => setPeriodo(e.target.value || 'hoje')} className={`${campo} min-w-0 flex-1 !px-2 text-sm sm:max-w-44`} />
        </div>
        <div className="flex gap-2">
          {['1', '2'].map((n) => <button key={n} onClick={() => setPredio(predio === n ? '' : n)} aria-pressed={predio === n} className={`${chip(predio === n)} shrink-0`}>Prédio {n}</button>)}
          <select aria-label="Setor, situação ou tipo" value={situacao} onChange={(e) => setSituacao(e.target.value)} className={`${campo} min-w-0 flex-1 !px-2 text-sm sm:max-w-56`}>
            <option value="">Todos os pedidos</option>
            {filtros.map(([grupo, ops]) => <optgroup key={grupo} label={grupo}>{ops.map(([v, nome]) => <option key={v} value={v}>{nome}</option>)}</optgroup>)}
          </select>
        </div>
      </div>

      <div aria-busy={antiga} className={antiga && lista ? 'opacity-50' : ''}>
        <p role="status" className="mb-2 text-sm text-zinc-600">
          {!lista ? 'Carregando…' : lista.length > MAXIMO ? `Mostrando os ${MAXIMO} mais recentes. Escolha um dia ou busque para ver outros.`
            : !lista.length ? 'Nenhum pedido encontrado com esses filtros.' : `${lista.length} ${lista.length === 1 ? 'pedido' : 'pedidos'}`}
        </p>
        {[...dias].map(([nome, ps]) => (
          <section key={nome} className="mb-5">
            <h2 className="mb-2 text-sm font-bold first-letter:uppercase">{nome}</h2>
            <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg bg-superficie text-sm">{ps.map((p) => <Linha key={p.id} p={p} />)}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function Linha({ p }: { p: Pedido }) {
  const [passos, setPassos] = useState(false);
  const fim = p.finalizadoEm!, min = Math.floor((fim - p.criadoEm) / 60_000);
  const itens = descrever(p.itens), nome = resultado(p);
  const falhou = p.status === 'INDISPONIVEL' || p.status === 'CANCELADO', ruim = falhou || p.status === 'PARCIAL';
  const outroDia = isoDia(p.criadoEm) !== isoDia(fim) ? `${new Date(p.criadoEm).toLocaleDateString('pt-BR', { ...SP, day: '2-digit', month: '2-digit' })} ` : '';
  return (
    <li className="flex gap-3 py-2.5 pl-3 pr-1">
      <span className={`w-14 shrink-0 break-words font-bold tabular-nums ${p.uh.length > 4 ? '' : 'text-lg leading-6'}`}>{p.uh}</span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-base font-semibold leading-6">{itens || p.obs}{p.extras && <> + {descrever(p.extras)} (extra)</>}</p>
        {p.obs && itens && <p className="break-words text-zinc-600">{p.obs}</p>}
        {p.status === 'PARCIAL' && <p>Entregue: <b>{descrever(p.entregues ?? {}) || 'nada'}</b></p>}
        {p.status === 'CONFERIDO' && <p>Consumo: <b>{descrever(p.consumo ?? {}) || 'nenhum'}</b></p>}
        <p className="tabular-nums">
          {!p.porOperador && <>Pedido {outroDia}{hora(p.criadoEm)} · </>}<b className={ruim ? 'text-sangue' : ''}>{nome}</b> {hora(fim)}
          {p.agendadoPara ? <> · agendado para {horaMarcada(p, fim)}</> : !p.porOperador && <> · {min < 1 ? 'menos de 1 min' : duracao(min)}</>}{p.motivo && <> · {p.motivo}</>}
        </p>
        <p className="text-zinc-600">
          {[!p.porOperador && `Pedido por ${p.solicitante}`, p.operador && (falhou ? `Estava com ${p.operador}` : `${p.porOperador ? 'Registrado' : nome === 'Feito' ? 'Feito' : p.status === 'CONFERIDO' ? 'Conferido' : p.status === 'LIBERADA' ? 'Liberado' : 'Entregue'} por ${p.operador}`)].filter(Boolean).join(' · ')}
        </p>
        {passos && <Passos id={p.id} />}
      </div>
      <BotaoPassos uh={p.uh} aberto={passos} alternar={() => setPassos(!passos)} />
    </li>
  );
}
