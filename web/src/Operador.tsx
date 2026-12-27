import { useState } from 'react';
import { ArrowLeft, Baby, CheckCheck, CircleAlert, Package, Plus, Shirt, X } from 'lucide-react';
import { Cancelado, Card, Toast, type Feito } from './Card';
import { Emprestimos } from './Emprestimos';
import { Lavanderia } from './Lavanderia';
import { Historico } from './Historico';
import { Chips } from './Chips';
import {
  CONFERENCIA, INSPECAO, descrever, entregaveis, nomeAndar, prioridade, resumoCopa, useStore, type Pedido, type Qtds,
} from './store';
import { botao, botaoForte, campo, useVoltar } from './ui';

const atalho = `${botao} flex-col !gap-0.5 !px-1 py-1.5`;
const PREDIOS = [['', 'Todos'], ['1', 'Prédio 1'], ['2', 'Prédio 2']] as const;

export function Operador() {
  const { pedidos: todos, agora, usuario } = useStore();
  const pedidos = todos.filter((p) => p.setor !== 'ROOM_SERVICE'); // o admin recebe todos
  const [predio, setPredio] = useState('');
  const [desfazer, setDesfazer] = useState<Feito | null>(null);
  const [registrando, setRegistrando] = useState(false);
  const [pagina, setPagina] = useState<'entregues' | 'rouparia' | 'emprestimos' | null>(null);
  useVoltar(!!pagina, () => setPagina(null));
  useVoltar(registrando, () => setRegistrando(false));

  const meu = (p: Pedido) => p.operadorId === usuario.id;
  const minhaFila = pedidos.filter((p) => p.status === 'AGUARDANDO' || (p.status === 'EM_ROTA' && meu(p)));
  const noPredio = (p: Pedido, qual = predio) => p.uh.startsWith(qual);
  const visiveis = minhaFila.filter((p) => noPredio(p));
  const cancelados = pedidos.filter((p) => p.status === 'CANCELADO' && meu(p));
  const colegas = pedidos.filter((p) => p.status === 'EM_ROTA' && !meu(p) && !(CONFERENCIA in p.itens) && !(INSPECAO in p.itens) && noPredio(p));
  const topo = visiveis.filter((p) => prioridade(p, agora) < 3).sort((a, b) => prioridade(a, agora) - prioridade(b, agora) || a.criadoEm - b.criadoEm);
  const grupos = new Map<string, Pedido[]>();
  for (const p of visiveis.filter((p) => prioridade(p, agora) === 3).sort((a, b) => a.uh.localeCompare(b.uh)))
    grupos.set(nomeAndar(p.uh), [...(grupos.get(nomeAndar(p.uh)) ?? []), p]);
  const copa = descrever(resumoCopa(pedidos, usuario.id));
  const aguardandoNP = pedidos.filter((p) => p.status === 'BLOQUEADO_NP' && p.operadorId === usuario.id).length;

  if (pagina)
    return (
      <div className="mx-auto flex h-[calc(100dvh-3.5rem)] w-full max-w-md flex-col bg-fundo">
        <button onClick={() => setPagina(null)} className="flex min-h-12 items-center gap-2 border-b border-zinc-200 px-4 py-3 font-semibold">
          <ArrowLeft size={20} /> Voltar aos pedidos
        </button>
        <div className={`flex-1 overflow-y-auto pb-6 ${pagina === 'rouparia' ? '' : 'px-3'}`}>{pagina === 'entregues' ? <Historico /> : pagina === 'emprestimos' ? <Emprestimos completo /> : <Lavanderia />}</div>
      </div>
    );

  return (
    <div className="relative mx-auto flex h-[calc(100dvh-3.5rem)] w-full max-w-md flex-col overflow-hidden bg-fundo">
      {copa && (
        <div className="flex items-start gap-2 bg-tinta px-4 py-3 text-fundo">
          <Package size={20} className="mt-0.5 shrink-0" />
          <p className="font-semibold">Levar: {copa}</p>
        </div>
      )}
      <div className="flex-1 overflow-y-auto px-3 pb-6 pt-3">
        <p className="mb-2 text-sm text-zinc-600">
          {visiveis.length} {visiveis.length === 1 ? 'pedido' : 'pedidos'}
          {aguardandoNP > 0 && <span className="font-semibold text-ambar"> · {aguardandoNP} aguardando liberação NP</span>}
        </p>
        <div className="mb-3 grid grid-cols-3 gap-2">
          <button onClick={() => setPagina('entregues')} className={atalho}><CheckCheck size={18} />Entregues</button>
          <button onClick={() => setPagina('rouparia')} className={atalho}><Shirt size={18} />Rouparia</button>
          <button onClick={() => setPagina('emprestimos')} className={atalho}><Baby size={18} />Empréstimos</button>
        </div>
        <div role="group" aria-label="Filtrar por prédio" className="mb-3 grid grid-cols-3 gap-2">
          {PREDIOS.map(([v, nome]) => (
            <button key={v} onClick={() => setPredio(v)} aria-pressed={predio === v}
              className={`min-h-11 rounded-lg border px-2 text-sm font-semibold ${predio === v ? 'border-tinta bg-tinta text-fundo' : 'border-zinc-300 text-zinc-600'}`}>
              {nome} <span className="font-normal tabular-nums">{minhaFila.filter((p) => noPredio(p, v)).length}</span>
            </button>
          ))}
        </div>
        {cancelados.map((p) => <Cancelado key={p.id} p={p} />)}
        {topo.length > 0 && <Grupo titulo="Prioridade" pedidos={topo} aoEntregar={setDesfazer} />}
        {[...grupos].map(([titulo, ps]) => <Grupo key={titulo} titulo={titulo} pedidos={ps} aoEntregar={setDesfazer} />)}
        {visiveis.length === 0 && (
          <p className="mt-16 flex flex-col items-center gap-2 text-center text-zinc-600"><CheckCheck size={32} />{minhaFila.length ? `Nada no Prédio ${predio}. Há pedidos no outro prédio.` : <>Nenhum pedido para entregar agora.<br />Os novos aparecem aqui sozinhos.</>}</p>
        )}
        {colegas.length > 0 && (
          <details className="mt-6 border-t border-zinc-200">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-zinc-600">Com colegas ({colegas.length})</summary>
            <ul className="flex flex-col gap-2">{colegas.map((p) => <Card key={p.id} p={p} aoEntregar={setDesfazer} />)}</ul>
          </details>
        )}
      </div>

      {!registrando && (
        <div className="border-t border-zinc-200 p-2">
          <button onClick={() => setRegistrando(true)} className={`${botao} min-h-12 w-full`}><Plus size={18} />Registrar entrega no corredor</button>
        </div>
      )}
      {registrando && <Registro fechar={() => setRegistrando(false)} />}
      {desfazer && <Toast feito={desfazer} fechar={() => setDesfazer(null)} />}
    </div>
  );
}

function Grupo({ titulo, pedidos, aoEntregar }: { titulo: string; pedidos: Pedido[]; aoEntregar: (f: Feito) => void }) {
  return (
    <section className="mb-4">
      <h2 className={`mb-2 flex items-center gap-1.5 text-sm font-bold ${titulo === 'Prioridade' ? 'text-sangue' : ''}`}>{titulo === 'Prioridade' && <CircleAlert size={16} />}{titulo}</h2>
      <ul className="flex flex-col gap-2">
        {pedidos.map((p) => <Card key={p.id} p={p} aoEntregar={aoEntregar} />)}
      </ul>
    </section>
  );
}

// Botão "+": entrega feita direto no corredor ou reposição de área comum.
function Registro({ fechar }: { fechar: () => void }) {
  const { d, catalogo } = useStore();
  const [local, setLocal] = useState('');
  const [itens, setItens] = useState<Qtds>({});
  const [obs, setObs] = useState('');
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const falta = !local.trim() ? 'Digite a UH ou a área' : !Object.keys(itens).length && !obs.trim() ? 'Escolha um item ou escreva uma observação' : '';

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (falta) return setTentou(true);
    setEnviando(true);
    if (await d({ tipo: 'registrar', uh: local.trim(), itens, obs: obs.trim() })) fechar();
    else setEnviando(false);
  }

  return (
    <form onSubmit={enviar} role="dialog" aria-label="Registrar no corredor" onKeyDown={(e) => { if (e.key === 'Escape') fechar(); }}
      className="absolute inset-x-0 bottom-0 z-10 flex max-h-[90%] flex-col gap-3 overflow-y-auto rounded-t-2xl border-t-2 border-tinta bg-fundo p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Registrar no corredor</h2>
        <button type="button" onClick={fechar} aria-label="Fechar" className="-mr-2 grid h-11 w-11 place-items-center rounded-lg active:bg-zinc-200"><X /></button>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">UH ou área
        <input value={local} onChange={(e) => setLocal(e.target.value)} placeholder="1527 ou Copa Baby" autoComplete="off" autoFocus
          aria-invalid={tentou && !local.trim()} className={`${campo} min-h-14 text-2xl font-bold tabular-nums placeholder:font-normal`} />
      </label>
      <Chips itens={entregaveis(catalogo)} valor={itens} mudar={setItens} />
      <label className="flex flex-col gap-1 text-sm font-semibold">Observação (opcional)
        <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: repus fraldas" autoComplete="off" className={`${campo} min-h-12 text-base font-normal`} />
      </label>
      {tentou && falta && <p role="alert" className="flex items-center gap-1.5 text-sm font-semibold text-sangue"><CircleAlert size={16} />{falta}</p>}
      <button disabled={enviando} className={`${botaoForte} min-h-14 shrink-0 text-lg`}>{enviando ? 'Registrando…' : 'Registrar'}</button>
    </form>
  );
}
